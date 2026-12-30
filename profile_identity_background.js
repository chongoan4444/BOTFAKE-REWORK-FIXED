/* 3.7.3: one options-only writer; the authority commits names and the 60s cooldown. */
(() => {
 'use strict';
 const KEY='armkt_profile_identity_v1',NAME='armkt_chrome_profile_name',PENDING='armkt_profile_rename_pending_v1';
 let chain=Promise.resolve(),replacementPending=null;
 const clean=v=>String(v||'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim();
 const local=()=>chrome.storage.local.get([KEY,NAME,PENDING,'armkt_bg_campaign_state_v2']);
 /* 3.0.0: so sánh tên như lúc lưu: bỏ ký tự điều khiển, gộp khoảng trắng, không phân biệt hoa/thường. "X OUT" khác "X"
  * (lưu "X" là bỏ đuôi OUT như 2.9.3). Đổi tên lỗi tạm thời (mất mạng / server 5xx / chờ 60 giây) thì giữ yêu cầu và tự gửi lại
  * kể cả khi hồ sơ đang CHECK POINT / LỖI ĐĂNG NHẬP / TẠM DỪNG (lúc đó tiện ích không gửi heartbeat nên web không tự cập nhật). */
 const RETRY_ALARM='armkt_profile_rename_retry_v1',RETRY_MAX_MS=86400000;
 const nameKey=v=>clean(String(v||'').normalize('NFC')).toLocaleLowerCase('vi');
 const unchangedError=()=>Object.assign(Error('Tên hồ sơ không thay đổi — nhập tên mới rồi bấm Lưu tên hồ sơ.'),{errorCode:'PROFILE_NAME_UNCHANGED'});
 const retryable=e=>e?.transient===true||Number(e?.httpStatus)>=500||Number(e?.httpStatus)===429||e?.errorCode==='PROFILE_RENAME_COOLDOWN';
 function scheduleRetry(){try{chrome.alarms?.create(RETRY_ALARM,{delayInMinutes:1,periodInMinutes:1});}catch(_){}}
 function stopRetry(){try{chrome.alarms?.clear(RETRY_ALARM);}catch(_){}}
 async function sendRename(pending){
  const before=await local(),result=await ArmktCommerce.api('profile_rename',pending);
  await commit(result.profile_identity,before[KEY]?.name);await chrome.storage.local.set({[NAME]:result.profile_identity.name});await chrome.storage.local.remove(PENDING);stopRetry();
  return result.profile_identity;
 }
 async function deliver(pending){
  try{return await sendRename(pending);}
  catch(e){
   if(retryable(e)){await chrome.storage.local.set({[PENDING]:{...pending,retry:true,since:pending.since||Date.now()}});scheduleRetry();e.message=String(e.message||'')+' Tiện ích sẽ tự gửi lại tên hồ sơ lên máy chủ.';e.renameQueued=true;}
   throw e;
  }
 }
 async function retryPending(){
  const saved=await local(),pending=saved[PENDING];
  if(!pending?.retry){stopRetry();return null;}
  if(Date.now()-Number(pending.since||0)>RETRY_MAX_MS){await chrome.storage.local.remove(PENDING);stopRetry();return null;}
  try{return await sendRename(pending);}
  catch(e){if(!retryable(e)){await chrome.storage.local.remove(PENDING);stopRetry();}throw e;}
 }
 function idle(saved,allowPaused=false){const c=saved.armkt_bg_campaign_state_v2;if(c&&(c.processing||['running','preparing'].includes(c.status)||(!allowPaused&&c.status==='paused')))throw Error('Hồ sơ đang gửi/quét hoặc đang hoàn tất thao tác dừng. Chờ dừng hẳn rồi đổi tên.');}
 async function commit(identity,old){
  if(!identity||!identity.name||!identity.client_id)throw Error('Server chưa xác nhận tên hồ sơ. Cập nhật server và kiểm tra lại.');
  const saved=await local(),wasOut=String(saved[NAME]||'')===(old||saved[KEY]?.name)+' OUT';
  await chrome.storage.local.set({[KEY]:identity,[NAME]:identity.name+(wasOut?' OUT':'')});
  return identity;
 }
 async function synchronize(withAccount=false){
  const saved=await local(),client=await globalThis.__armktClientIdentityV2.get();
  if(!saved[KEY]&&saved[NAME])idle(saved,true);
  const result=await ArmktCommerce.api('profile_identity',{client_id:client,current_name:saved[NAME]||'',...(withAccount?{account:true}:{})});
  if(saved[KEY]&&result.profile_identity?.name!==saved[KEY].name)idle(saved,true);
  const identity=await commit(result.profile_identity,saved[KEY]?.name||String(saved[NAME]||'').replace(/ OUT$/,''));
  /* 2.3.6: chỉ trang KÍCH HOẠT hỏi thêm khung tài khoản (họ tên, email, gói, ảnh); các lần đồng bộ khác giữ nguyên. */
  return withAccount?{identity,account:result.account&&typeof result.account==='object'?result.account:null}:identity;
 }
 function askReplacement(result,payload){
  const nonce=crypto.randomUUID();replacementPending={nonce,expires:Date.now()+120000,payload:{...payload,replacement_token:result.replacement_token}};
  return {confirmationRequired:true,nonce,profiles:result.profiles,workspace:result.workspace,total:result.total};
 }
 async function nameHint(message){
  const pick=r=>({state:String(r?.state||''),hints:Array.isArray(r?.hints)?r.hints.slice(0,20).map(h=>({name:clean(h?.name).slice(0,120),machine:clean(h?.machine).slice(0,60),dir:clean(h?.dir).slice(0,120)})).filter(h=>h.name):[],current:clean(r?.current).slice(0,120)});
  const page=/^[a-z0-9]{6,32}$/.test(String(message.page||''))?String(message.page):'',browser=chrome.runtime.getManifest().browser_specific_settings?.gecko?'Firefox':'Chrome';
  if(message.action==='ARMKT_PROFILE_NAME_HINT_SELF')return pick(await ArmktCommerce.api('profile_name_hint',{browser,page}));
  const code=String(message.code||'').trim().toUpperCase();
  if(!/^[A-F0-9]{16}$/.test(code))throw Error('Mã kích hoạt phải đủ 16 ký tự.');
  const ids=await chrome.storage.local.get('armkt_commerce_device_id');
  return pick(await ArmktCommerce.api('activate_name_hint',{code,device_id:String(ids.armkt_commerce_device_id||''),client_id:await globalThis.__armktClientIdentityV2.get(),browser,page},true));
 }
 async function execute(message){
  if(message.action==='ARMKT_PROFILE_IDENTITY_GET')return await synchronize(true);
  if(message.action==='ARMKT_PROFILE_ACTIVATE_CANCEL'){
   if(replacementPending?.nonce===message.nonce)replacementPending=null;
   return {cancelled:true};
  }
  if(['ARMKT_PROFILE_ACTIVATE','ARMKT_PROFILE_ACTIVATE_CONFIRM'].includes(message.action)){
   let payload;
   if(message.action==='ARMKT_PROFILE_ACTIVATE_CONFIRM'){
    const pending=replacementPending;replacementPending=null;
    if(!pending||pending.nonce!==message.nonce||pending.expires<=Date.now())throw Error('Xác nhận đã hết hạn. Bấm Kích hoạt tiện ích để kiểm tra lại; mã chưa được sử dụng.');
    payload=pending.payload;
   }else{
    replacementPending=null;
    const label=clean(message.name),code=String(message.code||'').trim().toUpperCase();
    if(!label||label.length>40)throw Error('Tên hồ sơ phải từ 1 đến 40 ký tự.');
    if(!/^[A-F0-9]{16}$/.test(code))throw Error('Mã kích hoạt phải đủ 16 ký tự.');
    const ids=await chrome.storage.local.get('armkt_commerce_device_id');let id=ids.armkt_commerce_device_id;
    if(!id){id=crypto.randomUUID().replaceAll('-','');await chrome.storage.local.set({armkt_commerce_device_id:id});}
    payload={code,label,kind:'addon',edition:ArmktCommerce.demo?'demo':'full',device_id:id,client_id:await globalThis.__armktClientIdentityV2.get(),browser:chrome.runtime.getManifest().browser_specific_settings?.gecko?'Firefox':'Chrome'};
    let preview;
    try{preview=await ArmktCommerce.api('activate_preview',payload,true);}
    catch(e){if(e.httpStatus===404||e.httpStatus===403&&!e.errorCode&&/Operation not allowed|API không tồn tại|API không hợp lệ/.test(e.message))throw Error('Cập nhật tiện ích lên bản mới nhất (tải tại autormkt.com › Tải & kích hoạt) rồi kích hoạt lại. Mã chưa được sử dụng.');throw e;}
    if(preview.confirmation_required)return askReplacement(preview,payload);
    if(preview.preview_ok!==true)throw Error('Máy chủ chưa hỗ trợ kiểm tra hồ sơ. Cập nhật tiện ích lên bản mới nhất (tải tại autormkt.com › Tải & kích hoạt); mã chưa được sử dụng.');
   }
   return ArmktCommerce.withProfileActivation(async()=>{
    if(payload.replacement_token){
     const engine=globalThis.__armktLoginRecoveryEngine;
     if(engine?.pauseForReactivation){const paused=await engine.pauseForReactivation();if(!paused?.ready)throw Error('Đang hoàn tất yêu cầu cũ. Chờ vài giây rồi kích hoạt lại; mã chưa được sử dụng.');}
    }
    const result=await ArmktCommerce.api('activate',payload,true);
    if(result.confirmation_required)return askReplacement(result,payload);
    if(typeof result.token!=='string'||!/^[a-f0-9]{64}$/.test(result.token))throw Error('Server chưa trả phiên kích hoạt hợp lệ.');
    // Persist the consumed credential first, even if identity synchronization later fails.
    await chrome.storage.local.set({[ArmktCommerce.KEY]:{token:result.token,device_id:payload.device_id,workspace:result.workspace,grant:result.grant,refreshed:Date.now(),blocked:false}});
    try{
     if(result.replacement_applied){const saved=await local();await chrome.storage.local.set({armkt_profile_replacement_backup_v1:{at:Date.now(),identity:saved[KEY],campaign:saved.armkt_bg_campaign_state_v2},[NAME]:payload.label});await chrome.storage.local.remove(KEY);}
     // 4.5.3: the credential is already saved; a slow name sync must not hold the options page or the queue.
     const sync=synchronize();sync.catch(()=>{});
     let syncTimer=0;
     const identity=await Promise.race([sync,new Promise((_,reject)=>{syncTimer=setTimeout(()=>reject(Error('Máy chủ phản hồi chậm khi đồng bộ tên hồ sơ.')),12000);})]).finally(()=>clearTimeout(syncTimer));
     return {identity,activationSaved:true,replacementApplied:!!result.replacement_applied,replacementNotice:result.replacement_applied?'Đã thay thế hồ sơ cũ và vô hiệu hóa kích hoạt cũ. Tải lại tab Facebook (F5), kiểm tra dữ liệu và chủ động chạy lại khi cần.':''};
    }catch(e){return {activationSaved:true,pendingIdentity:true,message:'Kích hoạt thành công. Máy chủ chưa nhận tên hồ sơ: '+e.message+' Bấm Kiểm tra lại để đồng bộ tên hồ sơ.'};}
   });
  }
  const saved=await local();idle(saved,message.action==='ARMKT_PROFILE_NAME_SAVE');
  const identity=await synchronize(),client=identity.client_id;
  if(message.action==='ARMKT_PROFILE_NAME_SAVE'){
   const name=clean(message.name);if(!name||name.length>40)throw Error('Tên hồ sơ phải từ 1 đến 40 ký tự.');
   /* 2.9.3: người dùng tự lưu tên ở trang kích hoạt = dùng đúng tên vừa nhập, bỏ đuôi OUT tự gắn khi lỗi đăng nhập.
    * Trước đây lưu tên trùng tên trên server thì bỏ qua → đuôi OUT còn nguyên; đổi tên khác thì OUT bị gắn lại.
    * 3.0.0: tên không đổi so với tên tiện ích đang dùng → không gửi gì. Lưu đúng tên trên server để bỏ OUT cũng gửi lên server
    * (trước đây chỉ đổi trong tiện ích nên dòng trạng thái trên web vẫn giữ tên "… OUT" khi hồ sơ đang dừng). */
   const cur=await local();
   if(nameKey(name)===nameKey(cur[NAME]||identity.name))throw unchangedError();
   if(Number(message.revision)!==Number(identity.revision))throw Error('Tên hồ sơ vừa thay đổi ở trang khác. Kiểm tra lại trước khi lưu.');
   let pending=cur[PENDING];
   if(!pending||pending.name!==name||pending.revision!==identity.revision){pending={name,revision:identity.revision,client_id:client,request_id:crypto.randomUUID()};await chrome.storage.local.set({[PENDING]:pending});}
   if(name===identity.name)await chrome.storage.local.set({[NAME]:identity.name});
   return {identity:await deliver(pending)};
  }
  throw Error('Thao tác không hợp lệ.');
 }
 // Reconcile an existing activation when the worker restarts, without changing a running legacy campaign.
 chrome.storage.local.get(ArmktCommerce.KEY).then(saved=>{
  if(!/^[a-f0-9]{64}$/.test(saved[ArmktCommerce.KEY]?.token||''))return;
  const job=chain.catch(()=>{}).then(()=>synchronize());chain=job;job.catch(()=>{});
  const retry=chain.catch(()=>{}).then(()=>ArmktCommerce.withProfileRename(retryPending));chain=retry;retry.catch(()=>{});
 }).catch(()=>{});
 try{chrome.alarms?.onAlarm.addListener(alarm=>{
  if(alarm?.name!==RETRY_ALARM)return;
  const job=chain.catch(()=>{}).then(()=>ArmktCommerce.withProfileRename(retryPending));chain=job;job.catch(()=>{});
 });}catch(_){}
 chrome.runtime.onMessage.addListener((message,sender,reply)=>{
  if(sender.id!==chrome.runtime.id)return false;
  /* 2.8.2: TÊN HỒ SƠ TỪ TOOL (profile-name-hint.js) — hỏi riêng, không xếp hàng sau kích hoạt / đổi tên; chỉ trang kích hoạt được hỏi. */
  if(message?.action==='ARMKT_PROFILE_NAME_HINT'||message?.action==='ARMKT_PROFILE_NAME_HINT_SELF'){
   if((sender.url||'').split(/[?#]/)[0]!==chrome.runtime.getURL('commerce-options.html')){reply({ok:false,error:'Chỉ dùng tại trang kích hoạt.'});return false;}
   nameHint(message).then(r=>reply({ok:true,...r}),e=>reply({ok:false,error:e.message,errorCode:e.errorCode||''}));return true;
  }
  if(message?.action==='ARMKT_PROFILE_OPTIONS_OPEN'){
   chrome.runtime.openOptionsPage().then(()=>reply({ok:true}),e=>reply({ok:false,error:e.message}));return true;
  }
  if(!['ARMKT_PROFILE_IDENTITY_GET','ARMKT_PROFILE_NAME_SAVE','ARMKT_PROFILE_ACTIVATE','ARMKT_PROFILE_ACTIVATE_CONFIRM','ARMKT_PROFILE_ACTIVATE_CANCEL'].includes(message?.action))return false;
  if((sender.url||'').split(/[?#]/)[0]!==chrome.runtime.getURL('commerce-options.html')){reply({ok:false,error:'Chỉ đổi tên tại trang kích hoạt.'});return false;}
  const job=chain.catch(()=>{}).then(()=>message.action==='ARMKT_PROFILE_NAME_SAVE'?ArmktCommerce.withProfileRename(()=>execute(message)):execute(message));chain=job;
  job.then(r=>reply({ok:true,...r}),e=>reply({ok:false,error:e.message,errorCode:e.errorCode||'',queued:e.renameQueued===true}));return true;
 });
})();
