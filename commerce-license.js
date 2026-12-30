/*
 * AutoRMKT TâmLAG — PHẦN MỀM ĐỘC QUYỀN. Bảo lưu mọi quyền.
 * Cấm sửa đổi, gỡ bỏ hoặc vượt qua kiểm tra quyền sử dụng, hạn mức Demo, hàng chờ máy chủ.
 * Mọi bản sửa đổi để dùng trái phép vi phạm điều khoản sử dụng và luật sở hữu trí tuệ.
 * Proprietary software. All rights reserved. Modifying, removing or bypassing the license checks,
 * Demo usage limits or server queue in this code is prohibited and violates the terms of use.
 */
/* AutoRMKT Commerce 3.3.0 — shared by extension worker and isolated content scripts. */
/*
 * 3.7.3: Việt hóa lỗi kỹ thuật "Extension context invalidated." của Chrome (addon vừa được tải lại/cập nhật
 * trong khi tab Facebook vẫn chạy phiên cũ). Chỉ áp dụng trong vùng riêng (isolated world) của addon:
 * mọi chỗ addon ghi chữ lên giao diện bằng textContent/innerText đều được thay bằng hướng dẫn rõ ràng.
 * Không ảnh hưởng mã của Facebook và không đổi cách xử lý lỗi.
 */
(() => {
  'use strict';
  if (typeof document === 'undefined' || typeof Node === 'undefined' || typeof HTMLElement === 'undefined' || globalThis.ArmktFriendlyError) return;
  const FRIENDLY = 'TIỆN ÍCH VỪA ĐƯỢC TẢI LẠI HOẶC CẬP NHẬT. Trang Facebook này vẫn đang dùng phiên tiện ích cũ nên không kết nối được. Hãy tải lại trang Facebook (F5) rồi mở tiện ích và chạy lại.';
  const friendly = value => (typeof value === 'string' && /extension context invalidated/i.test(value)) ? FRIENDLY : value;
  globalThis.ArmktFriendlyError = friendly;
  for (const [proto, prop] of [[Node.prototype, 'textContent'], [HTMLElement.prototype, 'innerText']]) {
    const descriptor = Object.getOwnPropertyDescriptor(proto, prop);
    if (!descriptor || typeof descriptor.set !== 'function' || !descriptor.configurable) continue;
    Object.defineProperty(proto, prop, {
      configurable: true, enumerable: descriptor.enumerable, get: descriptor.get,
      set(value) { return descriptor.set.call(this, friendly(value)); }
    });
  }
  /*
   * 3.7.3: Chrome ghi mọi console.error / lỗi chưa bắt của tab cũ vào trang chrome://extensions ("Lỗi").
   * Riêng lỗi "Extension context invalidated" (tab Facebook đang chạy phiên addon cũ): không ghi thành lỗi,
   * chỉ hiện một lần thông báo tiếng Việt yêu cầu F5. Mọi lỗi khác vẫn được báo như cũ.
   */
  const isInvalidated = value => /extension context invalidated/i.test(String((value && value.message) || value || ''));
  let told = false;
  const tell = () => {
    if (globalThis.ArmktExtensionLifecycle) { globalThis.ArmktExtensionLifecycle.requireReload();return; }
    if (told) return;
    told = true;
    try {
      const show = globalThis.__armktShowInlineNotification;
      if (typeof show === 'function' && document.getElementById('armkt_global_notification')) show(FRIENDLY, 'error');
    } catch (_) {}
  };
  if (typeof console !== 'undefined' && typeof console.error === 'function') {
    const originalError = console.error;
    console.error = function (...args) {
      if (args.some(isInvalidated)) { tell(); try { console.debug('[AutoRMKT]', FRIENDLY); } catch (_) {} return; }
      return originalError.apply(this, args);
    };
  }
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('unhandledrejection', event => { if (isInvalidated(event.reason)) { event.preventDefault(); tell(); } });
    window.addEventListener('error', event => { if (isInvalidated(event.error || event.message)) { event.preventDefault(); tell(); } });
  }
})();
(() => {
  'use strict';
  if (globalThis.ArmktCommerce) return;
  const BASE = 'https://autormkt.com';
  const KEY = 'armkt_commerce_activation_v1';
  const demo = chrome.runtime.getManifest().name.includes('Demo');
  /* 2.1.3: lệnh status gửi tới autormkt.com kèm phiên bản tiện ích (loại trình duyệt, số bản, chu kỳ phát hành, cách cài) để trang tài khoản
   * và máy chủ biết từng hồ sơ đã tự cập nhật chưa. Nằm trong nội dung JSON (không thêm header) nên máy chủ cũ vẫn nhận bình thường. */
  const ARMKT_RELEASE_EPOCH=6;
  let armktInstallKind='';
  try{
    if(chrome.management&&typeof chrome.management.getSelf==='function'){
      chrome.management.getSelf(info=>{void chrome.runtime.lastError;const t=String(info?.installType||'');armktInstallKind=t==='development'?'development':(['normal','sideload','admin'].includes(t)?'normal':(t?'other':''));if(armktInstallKind)chrome.storage.local.set({armkt_install_type_v1:armktInstallKind}).catch(()=>{});});
    }else chrome.storage.local.get('armkt_install_type_v1').then(r=>{armktInstallKind=String(r?.armkt_install_type_v1||'');}).catch(()=>{});
  }catch(_){}
  /* 3.2.6: máy chủ trả mã báo riêng của hồ sơ (bye) ở lệnh status / activate. Khách bấm Gỡ tiện ích thì trình duyệt tự mở trang
   * autormkt.com hỏi lý do và máy chủ biết hồ sơ này đã gỡ (tắt tiện ích thì trình duyệt không mở). Mã không phải khóa kích hoạt, không có tên hồ sơ.
   * Firefox quên trang này mỗi lần khởi động lại nên lúc nạp nền đọc lại mã đã lưu; nơi khác (thẻ Facebook) nhận mã thì nền nhận qua storage. */
  const BYE_KEY='armkt_bye_v1',BYE_RE=/^[a-f0-9]{32,64}\.[a-f0-9]{24}$/;
  function armktByeApply(code){
    try{if(typeof chrome.runtime.setUninstallURL!=='function'||!BYE_RE.test(String(code||'')))return;const r=chrome.runtime.setUninstallURL(BASE+'/?page=da-go&ma='+code);r?.catch?.(()=>{});}catch(_){}
  }
  function armktByeSave(action,result){
    if((action!=='status'&&action!=='activate')||!BYE_RE.test(String(result?.bye||'')))return;
    armktByeApply(result.bye);try{chrome.storage.local.get(BYE_KEY).then(r=>{if(r?.[BYE_KEY]!==result.bye)return chrome.storage.local.set({[BYE_KEY]:result.bye});}).catch(()=>{});}catch(_){}
  }
  try{
    if(typeof chrome.runtime.setUninstallURL==='function'){
      chrome.storage.local.get(BYE_KEY).then(r=>armktByeApply(r?.[BYE_KEY])).catch(()=>{});
      chrome.storage.onChanged.addListener((c,area)=>{if(area==='local'&&c[BYE_KEY])armktByeApply(c[BYE_KEY].newValue);});
    }
  }catch(_){}
  function withClientInfo(action,endpoint,body){
    if(action!=='status'||endpoint!==BASE+'/api.php')return body;
    const m=chrome.runtime.getManifest();
    return {...body,client:{kind:m.browser_specific_settings?'firefox':'chrome',version:String(m.version||''),epoch:ARMKT_RELEASE_EPOCH,install:armktInstallKind,edition:demo?'demo':'full'}};
  }
  const nativeFetch = globalThis.fetch.bind(globalThis);
  const settings = {ok:true,product_id:'demo',product_name:'DEMO',require_image:false,image_retry_minutes:180,push_unsent_on_image_error:false,push_unsent_on_login_error:false,auto_login_recovery_enabled:false,daily_schedule:{periods:[]}};
  function offlineIndicator(result){
    if(typeof document==='undefined'||typeof location==='undefined'||!/(^|\.)facebook\.com$/.test(location.hostname))return;
    let box=document.getElementById('armkt-offline-info');
    if(!result.offline){if(box)box.hidden=true;return;}
    if(!document.body)return;if(!box){box=document.createElement('aside');box.id='armkt-offline-info';box.setAttribute('role','status');document.body.appendChild(box);}
    const d=new Date(Number(result.offline_until)*1000),p=n=>String(n).padStart(2,'0'),when=p(d.getHours())+':'+p(d.getMinutes())+':'+p(d.getSeconds())+' '+p(d.getDate())+'/'+p(d.getMonth()+1)+'/'+d.getFullYear();
    box.textContent='Đang dùng quyền dự phòng tại hosting · Có hiệu lực đến '+when;box.hidden=false;
  }
  function customerMessage(value){
    const raw=String(value?.message||value||'').trim();if(!raw||raw==='—'||raw==='-')return raw;
    const labels={"extension_reload": "Cần tải lại Facebook", "reactivation": "Chờ kích hoạt lại", "account_deleted": "Tài khoản đã bị xóa", "license": "Cần kiểm tra quyền sử dụng", "network_error": "Mất kết nối mạng", "profile_product": "Sản phẩm của hồ sơ đã thay đổi", "image_error": "Lỗi gửi ảnh", "facebook_session": "Cần đăng nhập lại Facebook", "facebook_rate_limit": "Facebook đang giới hạn gửi", "manual": "Dừng thủ công", "schedule": "Tạm dừng theo lịch", "checkpoint": "Facebook yêu cầu xác minh", "auth_device_revoked": "Phiên kích hoạt đã bị thu hồi hoặc thay thế. Vào Tải & kích hoạt, tạo mã mới rồi kích hoạt lại.", "auth_account_deleted": "Tài khoản đã bị xóa. Liên hệ hỗ trợ AutoRMKT để được hỗ trợ.", "auth_header_invalid": "Kích hoạt đang lưu không hợp lệ. Tạo mã mới và kích hoạt lại.", "license_expired": "Gói thuê đã hết hạn. Yêu cầu gia hạn rồi kiểm tra lại.", "license_suspended": "Tài khoản đang bị khóa. Liên hệ hỗ trợ AutoRMKT để được hỗ trợ.", "profile_name_taken": "Tên hồ sơ đã tồn tại. Chọn tên khác hoặc xác nhận thay thế khi kích hoạt.", "profile_rename_cooldown": "Chưa hết thời gian chờ đổi tên. Chờ một lúc rồi thử lại.", "activation_code_used": "Mã kích hoạt đã được dùng. Tạo mã mới trong Tải & kích hoạt.", "activation_code_expired": "Mã kích hoạt đã hết hạn. Tạo mã mới trong Tải & kích hoạt.", "activation_code_invalid": "Mã kích hoạt không hợp lệ. Kiểm tra lại mã và loại tiện ích."};
    if(labels[raw.toLowerCase()])return labels[raw.toLowerCase()];
    if(/extension context invalidated|extension has been unloaded|\bextension_reload\b/i.test(raw))return 'Tiện ích vừa được cập nhật hoặc tải lại. Tải lại Facebook (F5), mở tiện ích và kiểm tra dữ liệu rồi bấm Tiếp tục.';
    if(/failed to fetch|networkerror|err_network|request timed out|timeouterror|signal is aborted|aborterror/i.test(raw))return 'Chưa kết nối được máy chủ. Kiểm tra Internet, chờ một lúc rồi thử lại; dữ liệu đang lưu được giữ nguyên.';
    if(/typeerror|referenceerror|syntaxerror|cannot read properties|is not a function/i.test(raw))return 'Tiện ích gặp lỗi xử lý. Cập nhật tiện ích, tải lại Facebook (F5) rồi thử lại. Nếu vẫn lỗi, liên hệ hỗ trợ.';
    if(/^[A-Za-z][A-Za-z0-9_.:-]*$/.test(raw))return 'Chưa thực hiện được thao tác. Kiểm tra kết nối và thử lại; nếu vẫn lỗi, liên hệ hỗ trợ.';
    const text=raw.replace(/\b[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+\b/g,code=>labels[code.toLowerCase()]||'lỗi xử lý');
    return /[À-ỹĐđ]/.test(text)?text:'Chưa thực hiện được thao tác. Kiểm tra kết nối và thử lại; nếu vẫn lỗi, liên hệ hỗ trợ.';
  }
  function problem(message) {const e=new Error(message);e.armktLicenseError=true;return e;}
  const FULL_MESSAGE = 'Tài khoản đã được nâng cấp lên Full. Hãy cài và chạy tiện ích AutoRMKT Full để tiếp tục sử dụng.';
  let fullRequired = false, fullStopFlight = null;
  function fullError() { const error=problem(FULL_MESSAGE);error.armktFullAddonRequired=true;return error; }
  /* 3.0.7: lệnh status khi tài khoản đã lên Full trả kèm video hướng dẫn (full_video, chỗ "Tiện ích Demo › Hộp Cần cài tiện ích Full")
   * → lưu để hộp "Cần cài tiện ích Full" (extension-lifecycle-content.js) hiện thẻ video; không có video thì xóa → hộp như cũ. */
  function saveFullVideo(v) {
    try {
      const ok=v&&typeof v==='object'&&/^[A-Za-z0-9_-]{11}$/.test(String(v.yt||''));
      const val=ok?{yt:String(v.yt),title:String(v.title||'').slice(0,120),dur:/^(\d{1,2}:)?\d{1,3}:\d{2}$/.test(String(v.dur||''))?String(v.dur):''}:null;
      (val?chrome.storage.local.set({armkt_full_video_v1:val}):chrome.storage.local.remove('armkt_full_video_v1')).catch?.(()=>{});
    } catch (_) {}
  }
  function blockDemoForFull() {
    const error=fullError();fullRequired=true;
    if (!worker) {
      setUiAccess(false);accessClose();
      const flag=document.getElementById('fchat_ai_scan');if(flag)flag.value='0';
      document.getElementById('fchat_ai_stop_scan')?.click();
      globalThis.ArmktExtensionLifecycle?.requireFull();
      if (!fullStopFlight) fullStopFlight = new Promise(resolve=>{
        try { chrome.runtime.sendMessage({action:'ARMKT_FULL_ADDON_REQUIRED_V1'},()=>{void chrome.runtime.lastError;resolve();}); } catch (_) {resolve();}
      });
    } else if (!fullStopFlight) {
      // Invalidate campaign generation synchronously. Never await the lease queue
      // here: this may be called from inside its acquire/heartbeat request.
      const pause=denied(error);
      fullStopFlight=(async()=>{
        await pause;
        const state=await sessionState();state.scanAt=0;await saveRun();
        syncActivity();
        const tabs=await chrome.tabs.query({url:['https://*.facebook.com/*','https://facebook.com/*','https://www.instagram.com/*']}).catch(()=>[]);
        await Promise.allSettled(tabs.map(tab=>chrome.tabs.sendMessage(tab.id,{action:'ARMKT_FULL_ADDON_REQUIRED_V1'})));
        await Promise.allSettled(tabs.map(tab=>globalThis.ArmktExtensionLifecycleBackground?.showFull(tab.id)));
        try { await chrome.runtime.sendMessage({action:'ARMKT_FULL_ADDON_REQUIRED_V1'}); } catch (_) {}
      })().catch(()=>{});
    }
    return error;
  }
  const DELETED_MESSAGE = 'Tài khoản AutoRMKT đã bị xóa. Quyền sử dụng đã chấm dứt. Vui lòng liên hệ hỗ trợ AutoRMKT để được hỗ trợ.';
  let accountDeleted=false, deletedStopFlight=null;
  function deletedError(){const e=problem(DELETED_MESSAGE);e.armktAccountDeleted=true;e.errorCode='AUTH_ACCOUNT_DELETED';e.httpStatus=401;return e;}
  function blockAccountDeleted(credential=null){
    const first=!accountDeleted;accountDeleted=true;const error=deletedError();
    // Pause before the first await. This function can run inside the lease queue:
    // never await that queue, saveRun's fingerprint or another license request here.
    const pause=worker&&first?Promise.resolve(denied(error)).catch(()=>{}):Promise.resolve();
    if(!worker){
      const flag=document.getElementById('fchat_ai_scan');if(flag)flag.value='0';
      if(!deletedStopFlight)document.getElementById('fchat_ai_stop_scan')?.click();
      setUiAccess(false);globalThis.ArmktExtensionLifecycle?.requireDeleted();
    }
    if(!deletedStopFlight)deletedStopFlight=(async()=>{
      if(credential?.token){const current=(await chrome.storage.local.get(KEY))[KEY];
        if(current?.token===credential.token&&!current.accountDeleted)await chrome.storage.local.set({[KEY]:{...current,blocked:true,accountDeleted:true}});
      }
      await pause;
      if(worker){
        if(runState){runState.scanAt=0;runState.held=false;runState.last=0;await chrome.storage.session.set({[RUN_SESSION]:{...runState}});}
        await chrome.alarms.clear(RUN_ALARM);
        const tabs=await chrome.tabs.query({url:['https://*.facebook.com/*','https://facebook.com/*','https://www.instagram.com/*']}).catch(()=>[]);
        await Promise.allSettled(tabs.map(tab=>chrome.tabs.sendMessage(tab.id,{action:'ARMKT_ACCOUNT_DELETED_V1'})));
        await Promise.allSettled(tabs.map(tab=>globalThis.ArmktExtensionLifecycleBackground?.showDeleted(tab.id)));
      }else{
        try{await chrome.runtime.sendMessage({action:'ARMKT_ACCOUNT_DELETED_V1'});}catch(_){}
      }
    })().catch(()=>{});
    return error;
  }
  async function credentials() {
    const saved = await chrome.storage.local.get(KEY);
    const data = saved[KEY];
    if(data?.accountDeleted||accountDeleted)throw blockAccountDeleted(data);
    if (!data?.token) throw problem('Chưa kích hoạt AutoRMKT. Mở Tùy chọn tiện ích và nhập mã kích hoạt từ tài khoản của bạn.');
    if(typeof data.token!=='string'||!/^[a-f0-9]{64}$/.test(data.token))throw problem('Phiên kích hoạt đang lưu không hợp lệ. Tạo mã mới trên autormkt.com để kích hoạt lại.');
    return data;
  }
  /*
   * 3.7.3: server chập chờn/chậm. Lỗi tạm thời (mất kết nối, quá 15 giây, server trả trang lỗi hoặc 5xx) được đánh dấu
   * transient và tự thử lại 2 lần (sau 1,5 giây và 4 giây, tổng tối đa ~30 giây) với các lệnh lặp lại an toàn:
   * status, run_acquire, run_heartbeat, run_release và permit (server nhận biết permit theo mã lượt gửi, không tính hai lần).
   * Không thử lại activate (mã kích hoạt chỉ dùng một lần). Lỗi do tài khoản (hết hạn, khóa, hết lượt…) không đổi.
   */
  const RETRY_ACTIONS=['status','run_acquire','run_heartbeat','run_release','permit','demo_queue_push','demo_queue_take','demo_queue_done']; // 3.1.2: hàng chờ Demo đẩy / lấy phiếu / báo xong đều lặp lại an toàn
  const RETRY_DELAYS=[1500,4000],RETRY_BUDGET_MS=30000;
  async function api(action,body={},anonymous=false) {
    if(fullRequired && action!=='run_release')throw fullError();
    if(accountDeleted&&!anonymous)throw deletedError();
    const started=Date.now();
    /* 2.6.7: lượt sẽ được thử lại thì lỗi mạng của từng lần không ghi Chẩn đoán lỗi (trước đây 1 lần chập chờn đã tự khỏi vẫn thành 1 dòng
       "Failed to fetch"); chỉ ghi 1 dòng khi hết mọi lần thử mà vẫn không kết nối được. */
    const retryable=!anonymous&&RETRY_ACTIONS.includes(action); // 2.6.8: cả lượt làm mới quyền (status ở autormkt.com) bên trong cũng im — trước đây lỗi tạm bị bỏ qua vẫn thành 1 dòng
    for(let attempt=0;;attempt++){
      try{return await apiOnce(action,body,anonymous,false,false,retryable);}
      catch(e){
        if(demo && Number(e?.httpStatus)===426 && ['permit','run_acquire','run_heartbeat'].includes(action)) await apiOnce('status');
        if(e?.maintenance===true)throw e;
        const delay=RETRY_DELAYS[attempt];
        if(e?.transient!==true||!RETRY_ACTIONS.includes(action)||delay===undefined||Date.now()-started+delay>RETRY_BUDGET_MS){
          if(retryable&&e?.transient===true&&e?.netError)try{globalThis.__armktDiagHub?.note('net',e.netTarget+' → '+e.netError+' · đã thử '+(attempt+1)+' lần trong '+Math.round((Date.now()-started)/1000)+' giây');}catch(_){}
          throw e;
        }
        await new Promise(resolve=>setTimeout(resolve,delay));
      }
    }
  }
  async function apiOnce(action,body={},anonymous=false,forcePortal=false,routeRetried=false,diagQuiet=false) {
    if(demo&&!['activate','activate_preview','status','run_acquire','run_heartbeat','run_release','permit','demo_queue_push','demo_queue_take','demo_queue_done','profile_identity','profile_rename','demo_lock_click','activate_name_hint','profile_name_hint'].includes(action))throw problem('Bản Demo chỉ kết nối máy chủ để xác thực quyền và hạn mức.');
    const headers={'Content-Type':'application/json'};let endpoint=BASE+'/api.php',saved=null;
    if(!anonymous){
      saved=await credentials();
      if(!demo&&!forcePortal&&!['profile_identity','profile_rename','profile_name_hint','addon_reload','addon_workspace_prepare'].includes(action)){
        if(!saved.grant||!saved.workspace||saved.blocked||Date.now()-Number(saved.refreshed||0)>300000&&Date.now()-Number(saved.refreshAttempt||0)>=60000){
          try{await apiOnce('status',{},false,true,false,diagQuiet);}catch(e){if(!e.transient||e.maintenance||!saved.grant||saved.blocked)throw e;await chrome.storage.local.set({[KEY]:{...saved,refreshAttempt:Date.now()}});}
          saved=await credentials();
        }
        if(!/^https:\/\/[a-z][a-z0-9-]{1,38}[a-z0-9]\.autormkt\.click$/.test(saved.workspace||'')||typeof saved.grant!=='string')throw problem('Chưa có quyền dự phòng. Kết nối autormkt.com để đồng bộ lần đầu.');
        endpoint=saved.workspace+'/commerce-api.php';headers['X-Armkt-Grant']=saved.grant;
      }
      headers.Authorization='Bearer '+saved.token;headers['X-Armkt-Authorization']=headers.Authorization;
    }
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
    let httpStatus=0;
    try {
      /* 2.2.9: CHẨN ĐOÁN TIỆN ÍCH đi kèm lệnh status ở autormkt.com (chỉ máy chủ AutoRMKT xem). */
      const diagPack=(!anonymous&&action==='status'&&endpoint===BASE+'/api.php'&&globalThis.__armktDiagHub)?await globalThis.__armktDiagHub.take().catch(()=>null):null;
      const sendBody=withClientInfo(action,endpoint,body);if(diagPack&&diagPack.ev&&diagPack.ev.length)sendBody.diag={m:'',ev:diagPack.ev};
      const response=await nativeFetch(endpoint+'?action='+action,{method:'POST',headers,body:JSON.stringify(sendBody),signal:controller.signal,credentials:'omit',redirect:'error',cache:'no-store',armktDiagQuiet:diagQuiet});
      httpStatus=response.status;
      const result=await response.json();
      if(diagPack&&diagPack.ids&&diagPack.ids.length&&response.ok&&result&&result.ok===true&&result.diag_saved!=null)globalThis.__armktDiagHub.ack(diagPack.ids);
      if(!response.ok||result.ok!==true){const e=problem(result.message||'Không xác nhận được quyền sử dụng.');e.httpStatus=response.status;e.errorCode=result.error_code||'';e.armktAccountDeleted=e.errorCode==='AUTH_ACCOUNT_DELETED';e.action=action;e.maintenance=response.status===503&&result.maintenance===true;e.until=Number(result.until)||0;e.reason=e.maintenance?(String(result.maintenance_kind||'')==='pancake_sync'?'Đang đồng bộ thẻ Pancake':'Server đang bảo trì'):undefined;e.transient=e.maintenance||response.status>=500&&!result.error_code;throw e;}
      if(demo&&action==='status')try{const l=result.license||{};chrome.storage.local.set({armkt_demo_status_v1:{edition:String(l.edition||''),quota:Number(l.quota)||0,used:Number(result.used)||0,price:Number(result.price_from)||0,at:Date.now()}}).catch(()=>{});}catch(_){} /* 3.2.0: thẻ mời đăng ký (demo_invite_card.js) đọc lại, không hỏi thêm máy chủ */
      if(demo && action!=='run_release' && (result.license?.edition==='full'||result.edition==='full')){saveFullVideo(result.full_video);throw blockDemoForFull();}
      if(!anonymous&&demo===false&&result.license?.edition==='demo')throw Object.assign(problem('Tài khoản đã chuyển về gói Demo nên bản Full tạm dừng. Gia hạn hoặc nâng cấp ở Gói thuê & gia hạn trên autormkt.com rồi bấm Kiểm tra lại, hoặc cài bản Demo để dùng tiếp.'),{errorCode:'LICENSE_EDITION_DEMO'}); /* 2.3.6: mã riêng để trang KÍCH HOẠT báo đúng hạ gói */
      if(fullRequired && action!=='run_release')throw fullError();
      if(accountDeleted&&!anonymous)throw deletedError();
      offlineIndicator(result);
      armktByeSave(action,result);
      if(!anonymous&&forcePortal&&!demo){
        if(typeof result.grant!=='string'||!/^https:\/\/[a-z][a-z0-9-]{1,38}[a-z0-9]\.autormkt\.click$/.test(result.workspace||''))throw problem('Máy chủ AutoRMKT chưa trả đủ thông tin quyền sử dụng. Thử lại sau ít phút hoặc liên hệ hỗ trợ AutoRMKT.');
        await chrome.storage.local.set({[KEY]:{...saved,workspace:result.workspace,grant:result.grant,refreshed:Date.now(),blocked:false}});
      }
      return result;
    }catch(e){
      if(e.armktLicenseError){
        if(e.armktAccountDeleted)throw blockAccountDeleted(saved);if(e.maintenance||(!e.transient&&e.httpStatus>=400))offlineIndicator({offline:false});
        if(!anonymous&&!demo&&!forcePortal&&!routeRetried&&[401,403,404,426].includes(Number(e.httpStatus))){try{await apiOnce('status',{},false,true,false,diagQuiet);return await apiOnce(action,body,false,false,true,diagQuiet);}catch(refreshError){if(refreshError.maintenance||!refreshError.transient)throw refreshError;throw e;}}
        if(forcePortal&&saved&&(!e.transient||e.maintenance))await chrome.storage.local.set({[KEY]:{...saved,blocked:true}});
        throw e;
      }
      // 3.7.3: nêu rõ lý do — hết thời gian chờ, server trả trang lỗi (không phải JSON), hoặc không kết nối được.
      const reason=e?.name==='AbortError'?'Server cấp phép không phản hồi sau 15 giây'
        :httpStatus?'Server cấp phép đang lỗi (HTTP '+httpStatus+')'
        :'Không kết nối được server cấp phép (mất mạng hoặc server đang tạm dừng)';
      const err=problem(reason+'. Đã giữ nguyên vị trí gửi; kiểm tra mạng rồi thử lại.');
      err.transient=true;err.reason=reason;err.httpStatus=httpStatus;err.action=action;
      if(!httpStatus){try{const u=new URL(endpoint);err.netTarget=u.hostname+u.pathname+' action='+action;}catch(_){err.netTarget='action='+action;}err.netTarget+=(/^[a-z0-9]{6,16}$/.test(String(e?.armktRid||''))?' [yc:'+e.armktRid+']':'');err.netError=e?.name==='AbortError'?'hết thời gian chờ (huỷ sau 15 giây)':String(e?.message||e||'lỗi mạng').slice(0,120);} /* 2.6.7: + mã yêu cầu lần thử cuối */
      throw err;
    }
    finally{clearTimeout(timer);}
  }
  async function permit(campaign,item) {
    const bytes=new TextEncoder().encode(String(item.uid));
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');
    await guard();
    if(fullRequired)throw fullError();
    return api('permit',{owner:await runOwner(),operation:String(campaign.id)+':'+campaign.index,recipient_hash:hash});
  }
  /*
   * 3.1.2: HÀNG CHỜ DEMO (máy chủ giữ UID của lượt gửi Demo). Cùng cách bản Full đẩy khách: lúc bắt đầu gửi, tiện ích chụp danh sách
   * của lượt vào nhật ký (campaign.demoQueue, lưu cùng chiến dịch), đẩy TỪNG PHẦN ≤ 12 KB với mã lượt dq_… + dấu vân tay SHA-256.
   * Mỗi phần có biên nhận; đẩy lại đúng mã không nhập trùng; mất mạng / F5 / phần nền ngủ / TẠM DỪNG giữa chừng → lần sau đẩy tiếp
   * phần còn thiếu với cùng mã. Đủ phần → máy chủ giữ phần trong hạn mức (+20%), tiện ích GIẤU UID của phần đó; mỗi khách LẤY PHIẾU
   * (máy chủ trả UID, trừ hạn mức như permit cũ, hỏi lại cùng vị trí trả đúng khách cũ) kèm báo xong khách trước; KẾT THÚC / lượt mới
   * lấy lại khách chưa gửi để hiện lại ở PHẦN 1. Quét không đẩy gì: dừng quét giữa chừng không tạo lượt.
   */
  const DQ_LINE=700,DQ_MAX=5000,DQ_CHUNK_BYTES=12000,DQ_ID=/^dq_[a-f0-9]{32}$/;
  const dqEncoder=new TextEncoder();
  async function dqHash(text){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',dqEncoder.encode(text))),n=>n.toString(16).padStart(2,'0')).join('');}
  function dqLine(raw){let s=String(raw==null?'':raw);if(typeof s.toWellFormed==='function')s=s.toWellFormed();return s.replace(/[\x00-\x1F\x7F]+/g,' ').trim().slice(0,DQ_LINE).replace(/[\uD800-\uDBFF]$/,'').trim();}
  function dqCustomerLine(item){const raw=String(item&&item.raw||''),cut=raw.indexOf('|');return dqLine(String(item&&item.uid||'').trim()+(cut>=0?raw.slice(cut):''));}
  function dqChunks(lines){const out=[];let part=[],size=2;for(const line of lines){const n=dqEncoder.encode(JSON.stringify(line)).length+1;if(part.length&&size+n>DQ_CHUNK_BYTES){out.push(part);part=[];size=2;}part.push(line);size+=n;}if(part.length)out.push(part);return out;}
  function dqError(message,status,transient){const e=problem(message);e.httpStatus=status||0;if(transient){e.transient=true;e.reason='Máy chủ chưa nhận đủ danh sách lượt gửi Demo';}return e;}
  function dqMasked(item){return !!(item&&item.dqMasked===true);}
  /* Giấu UID của phần máy chủ đang giữ (sửa tại chỗ: mọi tham chiếu tới khách đều thấy bản đã giấu). */
  function dqMask(campaign){
    const q=campaign&&campaign.demoQueue;if(!q||q.state!=='ready')return 0;let n=0;
    for(let i=0;i<q.kept;i++){const at=q.base+i,it=campaign.customers[at];if(!it||dqMasked(it))continue;
      const name=String(it.name||''),date=String(it.date||'');Object.assign(it,{raw:'#'+at+'|'+name+(date?'|'+date:''),uid:'',name,date,dqMasked:true});n++;}
    return n;
  }
  /* Điền lại khách máy chủ trả về (KẾT THÚC / lượt mới). Trả số khách điền lại và số khách đã giấu mà máy chủ không còn giữ. */
  function dqRestore(campaign,rows){
    const q=campaign&&campaign.demoQueue;let restored=0,lost=0;if(!q)return {restored,lost};
    const byAt=new Map();for(const r of Array.isArray(rows)?rows:[]){const pos=Number(r&&r.pos);if(Number.isInteger(pos)&&pos>=0)byAt.set(q.base+pos,String(r.line||''));}
    for(let at=0;at<campaign.customers.length;at++){const it=campaign.customers[at];if(!dqMasked(it))continue;const line=byAt.get(at);
      const parts=String(line||'').split('|'),uid=String(parts.shift()||'').trim();
      if(!line||!uid){lost++;continue;}
      Object.assign(it,{raw:line,uid,name:it.name||String(parts.shift()||'').trim(),dqMasked:false});restored++;}
    return {restored,lost};
  }
  async function demoQueuePush(campaign,save,stopped){
    const total=Math.min(Math.max(0,Number(campaign.limit)||0),campaign.customers.length),base=Math.max(0,Number(campaign.index)||0);
    let q=campaign.demoQueue;
    const slice=at=>campaign.customers.slice(at,Math.min(total,at+DQ_MAX));
    if(q&&q.state==='pushing'&&q.base===base){
      const lines=slice(q.base).slice(0,q.count).map(dqCustomerLine);
      if(lines.length!==q.count||await dqHash(lines.join('\n'))!==q.fp)q=null; // danh sách đổi (không xảy ra khi chạy bình thường) → lượt đẩy mới
    }else q=null;
    if(!q){
      const items=slice(base);
      if(!items.length)return {ready:false};
      if(items.some(dqMasked))throw dqError('Hàng chờ Demo của lượt gửi này đã tự xóa (quá 3 ngày không chạy, hết hạn mức hoặc tài khoản đã đổi gói). Quét lại PAGE rồi bấm GỬI để tạo lượt mới.',410);
      const lines=items.map(dqCustomerLine);
      q={v:1,id:'dq_'+crypto.randomUUID().replaceAll('-',''),base,count:lines.length,fp:await dqHash(lines.join('\n')),total:dqChunks(lines).length,next:0,state:'pushing',restarts:0,doneOut:[]};
      campaign.demoQueue=q;await save();
    }
    const chunks=dqChunks(slice(q.base).slice(0,q.count).map(dqCustomerLine));
    if(chunks.length!==q.total)throw dqError('Danh sách lượt gửi Demo đã thay đổi. Bấm KẾT THÚC rồi bấm GỬI lại.',409);
    let sweeps=0;
    while(q.state==='pushing'){
      if(stopped())return {aborted:true};
      if(q.next>=q.total){if(++sweeps>1)throw dqError('Máy chủ chưa nhận đủ danh sách lượt gửi Demo. Đã giữ nguyên vị trí gửi; tiện ích tự thử lại.',0,true);q.next=0;}
      await guard();if(fullRequired)throw fullError();
      const r=await api('demo_queue_push',{owner:await runOwner(),upload_id:q.id,fingerprint:q.fp,campaign_id:String(campaign.id||'').slice(0,80),page_id:String(campaign.pageId||'').replace(/\D+/g,'').slice(0,30),
        total_count:q.count,total_chunks:q.total,chunk_index:q.next,lines:chunks[q.next]});
      if(r.upload_protocol!==1||r.upload_id!==q.id)throw dqError('Máy chủ chưa sẵn sàng hàng chờ Demo. Đã giữ nguyên vị trí gửi; tiện ích tự thử lại.',0,true);
      if(r.restart===true){if(++q.restarts>2)throw dqError('Máy chủ nhận danh sách lượt gửi Demo bị lệch nhiều lần. Bấm KẾT THÚC rồi bấm GỬI lại.',409);q.next=0;await save();continue;}
      if(r.completed===true){
        Object.assign(q,{state:'ready',next:q.total,kept:Math.max(0,Math.min(q.count,Number(r.kept_count)||0)),quota:Math.max(0,Number(r.quota)||0),exhausted:r.quota_exhausted===true});
        dqMask(campaign);await save();return {ready:true};
      }
      q.next+=1;await save();
    }
    return {ready:q.state==='ready'};
  }
  /* Lấy phiếu cho khách ở vị trí hiện tại (đẩy danh sách trước nếu cần). Trả {aborted} khi chiến dịch dừng giữa lúc đẩy, {done} khi máy chủ đã xong vị trí này. */
  async function demoQueueTicket(campaign,item,save,stopped){
    const index=Math.max(0,Number(campaign.index)||0);
    let q=campaign.demoQueue;
    if(!q||q.state!=='ready'||index<q.base||index>=q.base+q.kept){
      const pushed=await demoQueuePush(campaign,save,stopped);
      if(pushed.aborted)return {aborted:true};
      q=campaign.demoQueue;
      if(!q||q.state!=='ready')throw dqError('Chưa tạo được hàng chờ Demo cho lượt gửi này. Thử lại sau ít phút.',409);
      if(index>=q.base+q.kept)throw q.exhausted
        ?dqError('Đã dùng hết hạn mức '+Number(q.quota||0).toLocaleString('vi-VN')+' khách Demo. Vui lòng nâng cấp.',402)
        :dqError('Máy chủ chưa giữ được khách nào cho lượt gửi này. Thử lại sau ít phút.',409);
    }
    await guard();if(fullRequired)throw fullError();
    const pos=index-q.base,done=(Array.isArray(q.doneOut)?q.doneOut:[]).filter(p=>p!==pos).slice(0,100);
    const r=await api('demo_queue_take',{owner:await runOwner(),upload_id:q.id,pos,operation:String(campaign.id)+':'+index,done});
    if(r.take_protocol!==1)throw dqError('Máy chủ chưa sẵn sàng hàng chờ Demo. Đã giữ nguyên vị trí gửi; tiện ích tự thử lại.',0,true);
    if(done.length){q.doneOut=q.doneOut.filter(p=>!done.includes(p));await save();}
    if(r.done===true)return {done:true};
    const line=String(r.line||''),parts=line.split('|'),uid=String(parts.shift()||'').trim();
    if(!uid)throw dqError('Máy chủ trả khách không hợp lệ cho lượt gửi Demo. Bấm KẾT THÚC rồi bấm GỬI lại.',409);
    if(!dqMasked(item)&&String(item.uid||'').trim()&&String(item.uid).trim()!==uid)throw dqError('Danh sách lượt gửi trên máy chủ không khớp với tiện ích. Bấm KẾT THÚC rồi quét lại PAGE và bấm GỬI.',409);
    Object.assign(item,{raw:line,uid,name:item.name||String(parts.shift()||'').trim(),dqMasked:false,dqPos:pos,dqId:q.id});
    return {line};
  }
  /* Ghi nhận đã xử lý xong 1 khách (gửi thành công hoặc lỗi): gửi kèm phiếu kế tiếp / lúc kết thúc. */
  function demoQueueProcessed(campaign,item){
    const q=campaign&&campaign.demoQueue;if(!q||!item||item.dqId!==q.id||!Number.isInteger(item.dqPos))return;
    q.doneOut=Array.isArray(q.doneOut)?q.doneOut:[];if(!q.doneOut.includes(item.dqPos))q.doneOut.push(item.dqPos);if(q.doneOut.length>300)q.doneOut=q.doneOut.slice(-300);
  }
  /* KẾT THÚC / xong lượt / lượt mới: máy chủ trả lại khách từ vị trí fromIndex rồi khóa lượt (tự xóa sau 10 phút). */
  async function demoQueueClose(campaign,fromIndex){
    const q=campaign&&campaign.demoQueue;if(!q||!DQ_ID.test(String(q.id||'')))return {gone:true,lines:[],restored:0,lost:0};
    const r=await api('demo_queue_done',{upload_id:q.id,close:true,return_from:Math.max(0,(Number(fromIndex)||0)-q.base),positions:(Array.isArray(q.doneOut)?q.doneOut:[]).slice(0,100)});
    if(r.done_protocol!==1)throw dqError('Máy chủ chưa sẵn sàng hàng chờ Demo. Thử lại sau ít phút.',0,true);
    const lines=Array.isArray(r.lines)?r.lines:[];
    return {gone:r.gone===true,lines,...dqRestore(campaign,lines)};
  }
  function isServer(input) {
    try {const url=new URL(typeof input==='string'?input:input.url);
      return (url.protocol==='https:' && (url.hostname==='autormkt.click' || url.hostname.endsWith('.autormkt.click')) && ['/','/legacy.php','/nhan-canhbao-login.php'].includes(url.pathname));
    }catch{return false;}
  }
  // Demo only: business data stays in this Chrome profile. Licensing uses the
  // private nativeFetch inside api(), never the public business transport.
  function demoNetworkBlocked(input) {
    if(!demo)return false;
    try {
      const raw=typeof input==='string'||input instanceof URL?String(input):input.url;
      const url=/^[a-z][a-z0-9+.-]*:/i.test(raw)?new URL(raw):new URL(raw,typeof location!=='undefined'?location.href:chrome.runtime.getURL('/'));
      if(['data:','blob:','chrome-extension:'].includes(url.protocol))return false;
      const host=url.hostname;
      return !['facebook.com','fbcdn.net','fbsbx.com','instagram.com','cdninstagram.com'].some(domain=>host===domain||host.endsWith('.'+domain));
    }catch{return true;}
  }
  function demoBusinessResponse(input,body) {
    const type=new URLSearchParams(typeof body==='string'?body:String(body||'')).get('request_type');
    if(isServer(input)&&type==='product_runtime_settings_get')return new Response(JSON.stringify(settings),{status:200,headers:{'Content-Type':'application/json'}});
    if(isServer(input)&&type==='profile_product_context_get')return new Response(JSON.stringify({ok:true,bound:false,allowed:true,localOnly:true}),{status:200,headers:{'Content-Type':'application/json'}});
    return new Response(JSON.stringify({ok:false,localOnly:true,error:'DEMO_LOCAL_ONLY',message:'Bản Demo không kết nối kho khách, nội dung hoặc trạng thái PHP.'}),{status:403,headers:{'Content-Type':'application/json'}});
  }

  globalThis.fetch=async function(input,init={}) {
    if(fullRequired)throw fullError();
    if(demoNetworkBlocked(input)){
      let body=init.body;
      if(body==null&&typeof Request!=='undefined'&&input instanceof Request&& !['GET','HEAD'].includes(input.method))body=await input.clone().text();
      return demoBusinessResponse(input,body);
    }
    if(!isServer(input))return nativeFetch(input,init);
    if(accountDeleted)throw deletedError();
    const request=input instanceof Request ? input : new Request(input,init);
    const method=init.method||request.method;
    if(demo){
      const body=init.body!=null?String(init.body):((method==='GET'||method==='HEAD')?'':await request.clone().text());
      const type=new URLSearchParams(body).get('request_type');
      if(type==='product_runtime_settings_get')return new Response(JSON.stringify(settings),{status:200,headers:{'Content-Type':'application/json'}});
      if(type==='profile_product_context_get')return new Response(JSON.stringify({ok:true,bound:false,allowed:true}),{status:200,headers:{'Content-Type':'application/json'}});
      return new Response(JSON.stringify({ok:false,message:'Chức năng này thuộc bản chính thức. Vui lòng nâng cấp tại autormkt.com.'}),{status:403,headers:{'Content-Type':'application/json'}});
    }
    const credential=await credentials();const headers=new Headers(init.headers||request.headers);headers.set('Authorization','Bearer '+credential.token);if(credential.grant)headers.set('X-Armkt-Grant',credential.grant);headers.set('X-Armkt-Authorization',headers.get('Authorization'));headers.set('X-Armkt-Run-Owner',await runOwner());
    return nativeFetch(input,{...init,headers,credentials:'omit'});
  };
  // Existing jQuery paths retain native XHR; attach credentials only to our exact endpoints.
  if(typeof XMLHttpRequest!=='undefined'){
    const open=XMLHttpRequest.prototype.open,send=XMLHttpRequest.prototype.send,abort=XMLHttpRequest.prototype.abort;
    XMLHttpRequest.prototype.open=function(method,url,...rest){this.__armktServer=isServer(String(url));this.__armktDemoBlocked=demoNetworkBlocked(String(url));this.__armktAborted=false;return open.call(this,method,url,...rest);};
    XMLHttpRequest.prototype.abort=function(){this.__armktAborted=true;return abort.call(this);};
    XMLHttpRequest.prototype.send=function(body){
      if(this.__armktDemoBlocked){
        Promise.resolve().then(()=>{if(this.__armktAborted)return;abort.call(this);this.dispatchEvent(new Event('error'));this.dispatchEvent(new Event('loadend'));});return;
      }
      if(fullRequired){abort.call(this);this.dispatchEvent(new Event('error'));this.dispatchEvent(new Event('loadend'));return;}
      if(!this.__armktServer)return send.call(this,body);
      if(!this.__armktMaintenanceListener&&typeof this.addEventListener==='function'){this.__armktMaintenanceListener=true;this.addEventListener('load',()=>{try{globalThis.ArmktMaintenance?.observe(JSON.parse(this.responseText),this.status);}catch(_){}});}
      Promise.all([credentials(),runOwner()]).then(([data,owner])=>{if(!this.__armktAborted){this.setRequestHeader('Authorization','Bearer '+data.token);if(data.grant)this.setRequestHeader('X-Armkt-Grant',data.grant);this.setRequestHeader('X-Armkt-Authorization','Bearer '+data.token);this.setRequestHeader('X-Armkt-Run-Owner',owner);send.call(this,body);}})
        .catch(()=>{abort.call(this);this.dispatchEvent(new Event('error'));this.dispatchEvent(new Event('loadend'));});
    };
  }

  if(demo&&typeof navigator!=='undefined'&&typeof navigator.sendBeacon==='function'){
    const beacon=navigator.sendBeacon.bind(navigator);
    try{navigator.sendBeacon=(url,data)=>demoNetworkBlocked(url)?false:beacon(url,data);}catch(_){}
  }

  // A browser session owns a lease. storage.session survives worker restarts,
  // but is not copied with a profile's persistent extension files.
  const worker=typeof document==='undefined';
  const RUN_SESSION='armkt_run_session_v1', RUN_ALARM='armkt_commerce_capacity_v1';
  let showRunError=()=>{},clearRunError=()=>{};
  let scanStartCheck=async()=>{};
  let runState=null, stateFlight=null, leaseChain=Promise.resolve(), activity=()=>false, denied=async()=>{};
  function serialize(job){const p=leaseChain.catch(()=>{}).then(job);leaseChain=p.catch(()=>{});return p;}
  const RUN_RELOAD_CHECKPOINT='armkt_reload_run_checkpoint_v1';
  async function activationFingerprint(){const saved=await credentials();const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(saved.token));return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');}
  async function sessionState(){
    if(runState)return runState;
    if(!stateFlight)stateFlight=(async()=>{if(!chrome.storage.session)throw problem('Cần cập nhật Chrome để quản lý lượt chạy an toàn.');const data=await chrome.storage.session.get(RUN_SESSION);runState=data[RUN_SESSION];if(!runState){
      const checkpoint=(await chrome.storage.local.get(RUN_RELOAD_CHECKPOINT))[RUN_RELOAD_CHECKPOINT];
      const recoverable=checkpoint?.held===true&&/^[a-f0-9]{32}$/.test(checkpoint.owner||'');
      const fingerprint=recoverable?await activationFingerprint():'';
      runState=recoverable&&checkpoint.activation===fingerprint
        ?{owner:checkpoint.owner,held:true,last:0,scanAt:0}
        :{owner:crypto.randomUUID().replaceAll('-',''),held:false,last:0,scanAt:0};
    }return runState;})();
    return stateFlight;
  }
  let runSaveChain=Promise.resolve();
  function saveRun(){
    const snapshot={...runState};
    const task=runSaveChain.catch(()=>{}).then(async()=>{
      const checkpoint={owner:snapshot.owner,held:!!snapshot.held,activation:await activationFingerprint()};
      await chrome.storage.local.set({[RUN_RELOAD_CHECKPOINT]:checkpoint});
      await chrome.storage.session.set({[RUN_SESSION]:snapshot});
    });
    runSaveChain=task;return task;
  }
  function toWorker(op,force=false){return new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Object.assign(problem('Tiến trình kiểm tra lượt chạy chưa phản hồi; đang chờ kết nối.'),{transient:true})),50000);chrome.runtime.sendMessage({action:'ARMKT_COMMERCE_RUN_V1',op,force:force===true},result=>{clearTimeout(timer);if(chrome.runtime.lastError||!result?.ok){const e=problem(result?.message||'Không kết nối được tiến trình nền.');if(result?.transient===true||chrome.runtime.lastError)e.transient=true;if(result?.errorCode==='AUTH_ACCOUNT_DELETED'||result?.armktAccountDeleted)blockAccountDeleted();e.errorCode=result?.errorCode;e.armktAccountDeleted=result?.armktAccountDeleted===true;if(result?.armktFullAddonRequired){e.armktFullAddonRequired=true;blockDemoForFull();}reject(e);}else resolve(result.result);});});}
  async function runOwner(){if(!worker)return toWorker('owner');return (await sessionState()).owner;}
  async function guard(force=false){
    if(accountDeleted)throw deletedError();
    if(!worker)return toWorker('guard',force).then(result=>{globalThis.ArmktCommerce?.clearError('scan_access');return result;});
    return serialize(async()=>{if(fullRequired)throw fullError();const s=await sessionState();if(!force&&s.held&&Date.now()-s.last<10000)return {granted:true};if(demo)await api('status');const r=await api('run_acquire',{owner:s.owner});try{await globalThis.ArmktAddonReloadGate?.assertAllowed();}catch(e){api('run_release',{owner:s.owner}).catch(()=>{});throw e;}s.held=true;s.last=Date.now();await saveRun();await chrome.alarms.create(RUN_ALARM,{periodInMinutes:0.5});return r;});
  }
  // Rename shares the lease queue: a resume/scan cannot acquire a run until
  // the authority and local identity have both committed the new name.
  async function withProfileRename(job){
    if(!worker)throw problem('Chỉ đổi tên tại trang kích hoạt.');
    await globalThis.__armktLoginRecoveryEngine?.ready;
    return serialize(async()=>{
      const s=await sessionState();
      if(activeNow()||s.held)throw problem('Hồ sơ đang gửi/quét hoặc đang hoàn tất thao tác dừng. Chờ dừng hẳn rồi đổi tên.');
      return job();
    });
  }
  // Activation replaces credentials; it is not a rename. Only a fresh terminal
  // rejection can retire a stale busy flag. A temporary outage proves nothing.
  async function withProfileActivation(job){
    if(!worker)throw problem('Chỉ kích hoạt tại trang Tùy chọn tiện ích.');
    const engine=globalThis.__armktLoginRecoveryEngine;
    await engine?.ready;
    return serialize(async()=>{
      const raw=(await chrome.storage.local.get(KEY))[KEY];
      if(raw?.accountDeleted||accountDeleted)throw deletedError();
      let retired=!raw?.token||typeof raw.token!=='string'||!/^[a-f0-9]{64}$/.test(raw.token);
      if(!retired){
        try{await apiOnce('status',{},false,true);}
        catch(error){
          if(!['AUTH_DEVICE_REVOKED','AUTH_HEADER_INVALID'].includes(error?.errorCode))throw error;
          retired=true;
        }
      }
      let s;
      try{s=await sessionState();}
      catch(error){
        if(!retired)throw error;
        runState={owner:crypto.randomUUID().replaceAll('-',''),held:false,last:0,scanAt:0};stateFlight=Promise.resolve(runState);s=runState;
      }
      const stored=(await chrome.storage.local.get('armkt_bg_campaign_state_v2')).armkt_bg_campaign_state_v2;
      const busy=activeNow()||s.held||stored&&(stored.processing||['running','preparing'].includes(stored.status));
      if(busy&&!retired)throw problem('Hồ sơ vẫn đang chạy với kích hoạt còn hiệu lực. Dừng gửi/quét trên tab Facebook rồi mới kích hoạt lại.');
      let paused=false;
      if(retired){
        const tabs=await chrome.tabs.query({url:['https://www.facebook.com/*','https://web.facebook.com/*']}).catch(()=>[]);
        await Promise.allSettled(tabs.map(tab=>chrome.tabs.sendMessage(tab.id,{action:'ARMKT_COMMERCE_STOP_V1',message:'Kích hoạt cũ đã hết hiệu lực. Chiến dịch được giữ tạm dừng để kích hoạt lại.'})));
        if(engine?.pauseForReactivation){
          const state=await engine.pauseForReactivation();
          if(!state?.ready)throw problem('Đang hoàn tất yêu cầu cũ trước khi kích hoạt lại. Danh sách và tiến độ đã được giữ. Chờ vài giây rồi bấm Kích hoạt tiện ích lại; mã mới chưa được sử dụng.');
          paused=state.applied===true;
        }else if(busy)throw problem('Chưa tải xong bộ quản lý chiến dịch. Tải lại tiện ích, giữ nguyên dữ liệu rồi thử kích hoạt lại.');
        s.scanAt=0;s.scanTab=0;s.held=false;s.last=0;
        await chrome.storage.session.set({[RUN_SESSION]:{...s}});
        await chrome.storage.local.remove(RUN_RELOAD_CHECKPOINT);
      }
      const result=await job();
      if(paused)return {...result,reactivationPaused:true,resumeNotice:'Đã giữ nguyên chiến dịch và tiến độ cũ ở trạng thái tạm dừng. Tải lại tab Facebook (F5), kiểm tra dữ liệu rồi bấm Tiếp tục khi muốn chạy lại.'};
      return result;
    });
  }
  async function scanActivity(running,tabId){const s=await sessionState();s.scanAt=running?Date.now():0;s.scanTab=running?(tabId||s.scanTab||0):0;await saveRun();if(!running)syncActivity();}
  function activeNow(){return activity()||(runState?.scanAt>0&&Date.now()-runState.scanAt<90000);}
  function syncActivity(){
    if(!worker)return;
    return serialize(async()=>{const s=await sessionState();if(!s.held||activeNow())return;try{await api('run_release',{owner:s.owner});}finally{s.held=false;s.last=0;await saveRun();}}).catch(()=>{});
  }
  async function capacityFailure(error){
    if(error?.armktAccountDeleted){blockAccountDeleted();return;}
    if(error?.armktFullAddonRequired){blockDemoForFull();return;}
    await denied(error);
    const tabs=await chrome.tabs.query({url:['https://www.facebook.com/*','https://web.facebook.com/*']}).catch(()=>[]);
    await Promise.all(tabs.map(tab=>chrome.tabs.sendMessage(tab.id,{action:'ARMKT_COMMERCE_STOP_V1',message:error.message}).catch(()=>{})));
    const s=await sessionState();s.scanAt=0;await saveRun();syncActivity();
  }
  if(worker&&chrome.runtime.onMessage){
    chrome.runtime.onMessage.addListener((message,sender,reply)=>{
      if(message?.action!=='ARMKT_COMMERCE_RUN_V1')return false;
      if(sender.id!==chrome.runtime.id){reply({ok:false,message:'Nguồn gọi không hợp lệ.'});return false;}
      const job=message.op==='owner'?runOwner():message.op==='guard'?guard(message.force===true):Promise.reject(problem('Thao tác không hợp lệ.'));
      job.then(result=>reply({ok:true,result}),async e=>{reply({ok:false,message:e.message,maintenance:e?.maintenance===true,until:e?.until,reason:e?.reason,httpStatus:e?.httpStatus,transient:e?.transient===true,errorCode:e?.errorCode,armktAccountDeleted:e?.armktAccountDeleted===true,armktFullAddonRequired:e?.armktFullAddonRequired===true});if(message.op==='guard'&&e?.transient!==true)await capacityFailure(e);});return true;
    });
    chrome.alarms.onAlarm.addListener(alarm=>{
      if(alarm.name!==RUN_ALARM)return;
      serialize(async()=>{if(demo){const saved=await chrome.storage.local.get(KEY);if(saved[KEY]?.token){try{await api('status');}catch(e){if(e?.armktFullAddonRequired)return;}}}if(fullRequired)return;const s=await sessionState();if(!s.held)return;if(s.scanAt&&s.scanTab&&!await chrome.tabs.get(s.scanTab).catch(()=>null)){s.scanAt=0;}if(!activeNow()){try{await api('run_release',{owner:s.owner});}finally{s.scanAt=0;s.held=false;s.last=0;await saveRun();}return;}
        try{await api('run_heartbeat',{owner:s.owner});s.last=Date.now();await saveRun();}
        catch(e){
          // 3.7.3: server chập chờn → chạy tiếp, lần sau tự gia hạn/xin lại lượt (server giữ lượt 120 giây).
          if(e?.transient===true)return;
          // Lượt đã hết hạn sau thời gian mất kết nối dài → xin lại một lần; từ chối thật (hết lượt, khóa, hết hạn) vẫn dừng như cũ.
          if(Number(e?.httpStatus)===409){try{await api('run_acquire',{owner:s.owner});s.last=Date.now();await saveRun();return;}catch(e2){if(e2?.transient===true)return;await capacityFailure(e2);return;}}
          await capacityFailure(e);
        }
      }).catch(()=>{});
    });
    chrome.alarms.create(RUN_ALARM,{periodInMinutes:0.5});
  }
  /* 3.0.8: 6 lỗi làm tiện ích bị chặn hẳn (chưa kích hoạt · cần kích hoạt lại · gói thuê hết hạn · tài khoản về gói Demo ·
   * tài khoản bị khóa · cần cập nhật tiện ích) → hộp giữa trang cùng kiểu hộp "Cần cài tiện ích Full", thay khung vàng
   * #armkt-capacity-notice. ĐỂ SAU / ĐÓNG → nhãn nhỏ góc phải (bấm mở lại); F5 vẫn hiện lại khi chưa xử lý xong.
   * Có quyền lại (setUiAccess(true)) → tự đóng. Lỗi tạm thời (mạng, máy chủ bận, lượt chạy…) vẫn dùng khung vàng. */
  const ACCESS_OVERLAY='armkt-access-overlay',ACCESS_CHIP='armkt-access-chip',ACCESS_SITE='https://autormkt.com/?page=';
  let accessOpen='',accessLater='',demoOutAt=0; /* 3.1.7: demoOutAt = lúc máy chủ báo hết hạn mức Demo, 0 = còn lượt */
  function accessKind(value){
    const t=String(value?.message||value||'');
    if(/đã dùng hết hạn mức .*khách demo/i.test(t))return 'demo_quota';
    if(/^chưa kích hoạt autormkt\b/i.test(t))return 'activate';
    if(/phiên kích hoạt (?:đã bị thu hồi|đang lưu không hợp lệ|không đúng định dạng)|kích hoạt (?:cũ đã hết hiệu lực|đang lưu không hợp lệ)|\bauth_device_revoked\b|\bauth_header_invalid\b/i.test(t))return 'reactivate';
    if(/gói thuê đã hết hạn|\blicense_expired\b/i.test(t))return 'expired';
    if(/đã chuyển về gói demo nên bản full tạm dừng/i.test(t))return 'downgraded';
    if(/tài khoản (?:đã|đang) bị khóa|\blicense_suspended\b/i.test(t))return 'suspended';
    if(/demo đang chờ duyệt/i.test(t))return 'pending';
    if(/cập nhật tiện ích(?: \/ tool)? lên bản mới nhất|cập nhật tiện ích để chạy qua không gian riêng|bộ xác nhận máy đã được bỏ|server chưa nhận được phiên kích hoạt/i.test(t))return 'update';
    return '';
  }
  function accessSpec(kind){
    let firefox=false;try{firefox=/^moz-extension:/i.test(chrome.runtime.getURL(''));}catch(_){}
    const code='Tạo mã cho '+(firefox?'Firefox':'Chrome'),keep='Danh sách và tiến độ đang lưu trong tiện ích được giữ nguyên.';
    const later=['later','ĐỂ SAU'],check=['check','KIỂM TRA LẠI'],billing=['billing','GIA HẠN Ở AUTORMKT.COM ↗'];
    return {
      activate:{icon:'key',title:'Kích hoạt AutoRMKT',pill:'CHƯA KÍCH HOẠT',text:'Hồ sơ trình duyệt này chưa nhập mã kích hoạt nên AutoRMKT chưa chạy được. Làm 3 bước:',
        steps:[['Vào ',['autormkt.com › Tải & kích hoạt'],', bấm ',[code],'.'],['Bấm ',['MỞ TRANG KÍCH HOẠT'],', dán mã, bấm ',['Kích hoạt tiện ích'],'.'],['Tải lại Facebook (F5) là dùng được.']],
        note:'Mỗi mã kích hoạt chỉ dùng được 1 lần. Hồ sơ khác cần mã khác.',buttons:[['open','MỞ TRANG KÍCH HOẠT'],later],small:'Chưa có tài khoản? Đăng ký miễn phí ở autormkt.com.'},
      reactivate:{icon:'key',title:'Kích hoạt lại AutoRMKT',pill:'CẦN KÍCH HOẠT LẠI',text:'Phiên kích hoạt của hồ sơ này đã bị thu hồi, thay thế hoặc không còn hợp lệ (ví dụ: đã thu hồi ở Hồ sơ / máy tính, hoặc kích hoạt hồ sơ cùng tên ở máy khác).',
        steps:[['Vào ',['autormkt.com › Tải & kích hoạt'],', bấm ',[code],' để lấy mã mới.'],['Bấm ',['MỞ TRANG KÍCH HOẠT'],', dán mã, bấm ',['Kích hoạt tiện ích'],'.'],['Tải lại Facebook (F5) rồi bấm Tiếp tục.']],
        note:keep,buttons:[['open','MỞ TRANG KÍCH HOẠT'],later]},
      expired:{icon:'calendar',title:'Gói thuê đã hết hạn',pill:'HẾT HẠN',text:'Gói thuê của tài khoản đã hết hạn nên AutoRMKT tạm dừng trên hồ sơ này.',
        steps:[['Vào ',['autormkt.com › Gói thuê & gia hạn'],', tạo yêu cầu gia hạn và thanh toán.'],['Khi gói được cấp lại, bấm ',['KIỂM TRA LẠI'],'.']],
        note:keep,buttons:[billing,check,later]},
      downgraded:{icon:'calendar',title:'Tài khoản đã về gói Demo',pill:'BẢN FULL TẠM DỪNG',text:'Tài khoản đã chuyển về gói Demo nên bản Full tạm dừng.',
        steps:[['Gia hạn hoặc nâng cấp ở ',['autormkt.com › Gói thuê & gia hạn'],', rồi bấm ',['KIỂM TRA LẠI'],'.'],['Hoặc cài bản Demo để dùng tiếp với hạn mức Demo.']],
        note:keep,buttons:[billing,check,later]},
      demo_quota:{icon:'lock',title:'Đã hết lượt Demo',pill:'HẾT LƯỢT',text:'Tài khoản Demo đã dùng hết '+(uiLastResult?.license?.quota?Number(uiLastResult.license.quota).toLocaleString('vi-VN')+' khách':'số khách')+' được gửi thử nên AutoRMKT tạm dừng.',
        steps:[['Vào ',['autormkt.com › Gói thuê & gia hạn'],', chọn gói Full và thanh toán.'],['Khi gói được cấp, tiện ích tự hướng dẫn cài bản Full để gửi tiếp.']],
        note:'Khách chưa gửi không bị tính lượt.',buttons:[['billing','NÂNG CẤP Ở AUTORMKT.COM ↗'],later]},
      suspended:{icon:'lock',title:'Tài khoản đang bị khóa',pill:'BỊ KHÓA',text:'Tài khoản AutoRMKT đang bị khóa nên tiện ích tạm dừng. Liên hệ hỗ trợ AutoRMKT để được mở lại.',
        steps:[],note:keep,buttons:[check,['later','ĐÓNG']]},
      pending:{icon:'calendar',title:'Demo đang chờ duyệt',pill:'CHỜ DUYỆT',text:'Tài khoản Demo đang chờ AutoRMKT duyệt nên tiện ích tạm dừng. Liên hệ hỗ trợ AutoRMKT kèm email đăng ký để được duyệt nhanh.',
        steps:[],note:keep,buttons:[check,later]},
      update:{icon:'download',title:'Cần cập nhật tiện ích',pill:'BẢN CŨ',text:'Bản tiện ích này đã cũ, máy chủ không nhận nữa.',
        steps:[['Vào ',['autormkt.com › Tải & kích hoạt'],', tải bản mới nhất (máy có Tool AutoRMKT thì Tool tự cập nhật).'],[firefox?'Cài bản mới đè lên bản cũ, rồi tải lại Facebook (F5).':'Giải nén đè vào thư mục tiện ích cũ, rồi tải lại Facebook (F5).']],
        note:'Kích hoạt, danh sách và tiến độ được giữ nguyên khi cập nhật.',buttons:[['downloads','TẢI BẢN MỚI Ở AUTORMKT.COM ↗'],later]}
    }[kind]||null;
  }
  const ACCESS_ICONS={key:'M4 15a4 4 0 1 0 8 0a4 4 0 1 0-8 0M10.8 12.2 20 3M16 7l3 3M14 9l2 2',calendar:'M6 5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM8 3v4M16 3v4M4 10h16M9 15h6',
    lock:'M7 10h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2zM8 10V7a4 4 0 0 1 8 0v3',download:'M12 4v11M7 10l5 5 5-5M5 20h14',
    open:'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',safe:'M12 3 4 6v6c0 4.5 3.4 8.1 8 9 4.6-.9 8-4.5 8-9V6l-8-3zM9 12l2 2 4-4'};
  /* 3.2.0: hộp quyền kiểu gọn — đầu 34px một dòng, dòng báo + hàng nút nằm ngoài phần cuộn nên luôn thấy; cửa sổ thấp (xét theo chiều cao) thì bớt khoảng cách. Firefox chưa có text-box: nhích chữ tiêu đề lên cho đúng tâm. */
  const ACCESS_STYLE="#armkt-access-overlay{position:fixed!important;inset:0!important;z-index:2147483646!important;display:flex!important;align-items:center!important;justify-content:center!important;margin:0!important;padding:16px!important;border:0!important;width:100%!important;height:100%!important;max-width:none!important;max-height:none!important;box-sizing:border-box!important;background:rgba(7,28,37,.55)!important;overflow:auto!important;color:inherit!important;opacity:1!important;visibility:visible!important}#armkt-access-overlay::backdrop{display:none!important}#armkt-access-notice{--ac-surface:#fff;--ac-ink:#17343e;--ac-muted:#617981;--ac-line:#d7e5e7;--ac-step:#e3f3ef;--ac-step-ink:#08755e;--ac-note:#fff7e8;--ac-note-ink:#81560e;--ac-note-line:#e9cc94;--ac-sec:#fff;--ac-sec-ink:#0a6c57;--ac-sec-line:#9fd3c5;box-sizing:border-box!important;display:flex!important;flex-direction:column!important;width:min(460px,100%)!important;max-height:100%!important;margin:auto!important;padding:0!important;overflow:hidden!important;border:1px solid var(--ac-line)!important;border-radius:12px!important;background:var(--ac-surface)!important;color:var(--ac-ink)!important;box-shadow:0 14px 44px #071c2542!important;text-align:left!important;outline:none!important;font:13.5px/1.45 Inter,\"Segoe UI\",system-ui,sans-serif!important}html[data-armkt-theme=dark] #armkt-access-notice{--ac-surface:#12252f;--ac-ink:#e3eef2;--ac-muted:#a5bbc4;--ac-line:#29424d;--ac-step:#123b33;--ac-step-ink:#7fe0c3;--ac-note:#3a2e19;--ac-note-ink:#f2ce8d;--ac-note-line:#6b5426;--ac-sec:#0f2029;--ac-sec-ink:#8fe3c9;--ac-sec-line:#2f5a52}#armkt-access-notice *{box-sizing:border-box!important;font-family:inherit!important;text-transform:none!important;letter-spacing:normal!important}#armkt-access-notice header{display:flex!important;align-items:center!important;flex:none!important;gap:8px!important;min-height:34px!important;margin:0!important;padding:7px 12px!important;background:linear-gradient(100deg,#0b2530,#155865)!important;color:#fff!important}#armkt-access-notice h2{flex:1 1 auto!important;min-width:0!important;margin:0!important;padding:0!important;font-size:15px!important;line-height:1.3!important;font-weight:700!important;color:#fff!important;overflow-wrap:anywhere!important;text-box:trim-both cap alphabetic!important}@supports (-moz-appearance:none) and (not (text-box:trim-both cap alphabetic)){#armkt-access-notice h2{position:relative!important;top:-.07em!important}}#armkt-access-notice svg{display:block!important;flex:none!important;width:16px!important;height:16px!important;fill:none!important;stroke:currentColor!important;stroke-width:1.9!important;stroke-linecap:round!important;stroke-linejoin:round!important}#armkt-access-notice .armkt-access-icon{display:grid!important;place-items:center!important;flex:none!important;color:#ffd580!important}#armkt-access-notice .armkt-access-icon svg{width:18px!important;height:18px!important}#armkt-access-notice .armkt-access-pill{flex:none!important;display:inline-block!important;padding:0 7px!important;border-radius:7px!important;background:#ffd58026!important;color:#ffd580!important;font-size:11px!important;font-weight:700!important;letter-spacing:.03em!important;line-height:18px!important;white-space:nowrap!important}#armkt-access-notice .armkt-access-body{flex:0 1 auto!important;min-height:0!important;padding:10px 12px 0!important;overflow:auto!important;scrollbar-width:thin!important}#armkt-access-notice p{margin:0!important;padding:0!important;color:var(--ac-ink)!important;font-size:13.5px!important;line-height:1.45!important}#armkt-access-notice ol{list-style:none!important;display:grid!important;gap:4px!important;margin:7px 0 0!important;padding:0!important;counter-reset:acs!important}#armkt-access-notice li{counter-increment:acs!important;position:relative!important;display:block!important;margin:0!important;padding:0 0 0 25px!important;font-size:13px!important;line-height:1.4!important;color:var(--ac-ink)!important;list-style:none!important}#armkt-access-notice li::before{content:counter(acs)!important;position:absolute!important;left:0!important;top:0!important;width:18px!important;height:18px!important;border-radius:6px!important;display:grid!important;place-items:center!important;background:var(--ac-step)!important;color:var(--ac-step-ink)!important;font-size:11px!important;font-weight:700!important;line-height:1!important}#armkt-access-notice b{font-weight:700!important;color:inherit!important}#armkt-access-notice .armkt-access-note{display:flex!important;gap:7px!important;align-items:flex-start!important;margin-top:8px!important;padding:6px 9px!important;border:1px solid var(--ac-note-line)!important;border-radius:8px!important;background:var(--ac-note)!important;color:var(--ac-note-ink)!important;font-size:12.5px!important;line-height:1.4!important}#armkt-access-notice .armkt-access-note svg{margin-top:2px!important;width:14px!important;height:14px!important}#armkt-access-notice .armkt-access-note span{color:inherit!important}#armkt-access-notice .armkt-access-msg{flex:none!important;padding:8px 12px 0!important;font-size:12.5px!important;line-height:1.4!important;color:var(--ac-muted)!important}#armkt-access-notice .armkt-access-msg:empty{display:none!important}#armkt-access-notice .armkt-access-actions{display:flex!important;flex:none!important;flex-wrap:wrap!important;align-items:center!important;gap:6px 8px!important;margin:0!important;padding:10px 12px 12px!important}#armkt-access-notice button{appearance:none!important;display:inline-flex!important;align-items:center!important;justify-content:center!important;gap:6px!important;max-width:100%!important;min-height:32px!important;margin:0!important;padding:4px 12px!important;border-radius:8px!important;font:inherit!important;font-size:13px!important;font-weight:700!important;line-height:1.25!important;cursor:pointer!important;white-space:normal!important;box-shadow:none!important;text-transform:none!important}#armkt-access-notice button.armkt-access-primary{border:1px solid #08755e!important;background:#0a866b!important;color:#fff!important}#armkt-access-notice button.armkt-access-primary:hover{background:#076b55!important}html[data-armkt-theme=dark] #armkt-access-notice button.armkt-access-primary{border-color:#70d8b3!important;background:#134a3f!important;color:#8fe3c9!important}html[data-armkt-theme=dark] #armkt-access-notice button.armkt-access-primary:hover{background:#185a4c!important}#armkt-access-notice button.armkt-access-secondary{border:1px solid var(--ac-sec-line)!important;background:var(--ac-sec)!important;color:var(--ac-sec-ink)!important}#armkt-access-notice button:disabled{opacity:.6!important;cursor:default!important}#armkt-access-notice button:focus-visible{outline:2px solid #70d8b3!important;outline-offset:2px!important}#armkt-access-notice small{flex:1 1 150px!important;display:block!important;color:var(--ac-muted)!important;font-size:12px!important;line-height:1.4!important}@media(max-height:420px){#armkt-access-overlay{padding:8px!important}#armkt-access-notice{border-radius:10px!important}#armkt-access-notice header{padding:7px 10px!important}#armkt-access-notice h2{font-size:14px!important}#armkt-access-notice .armkt-access-icon svg{width:16px!important;height:16px!important}#armkt-access-notice .armkt-access-body{padding:8px 10px 0!important}#armkt-access-notice p{font-size:13px!important;line-height:1.4!important}#armkt-access-notice ol{gap:3px!important;margin-top:5px!important}#armkt-access-notice li{font-size:12.5px!important;line-height:1.35!important}#armkt-access-notice .armkt-access-note{margin-top:6px!important;font-size:12px!important;line-height:1.35!important}#armkt-access-notice .armkt-access-msg{padding:6px 10px 0!important;font-size:12px!important;line-height:1.35!important}#armkt-access-notice .armkt-access-actions{padding:8px 10px 10px!important}#armkt-access-notice button{min-height:30px!important;padding:3px 11px!important;font-size:12.5px!important}#armkt-access-notice small{font-size:11.5px!important;line-height:1.35!important}}@media(max-height:300px){#armkt-access-overlay{padding:6px!important}#armkt-access-notice{width:min(480px,100%)!important}#armkt-access-notice .armkt-access-body{padding-top:5px!important}#armkt-access-notice p{line-height:1.35!important}#armkt-access-notice ol{gap:2px!important;margin-top:4px!important}#armkt-access-notice li{line-height:1.3!important}#armkt-access-notice li::before{width:16px!important;height:16px!important;border-radius:5px!important}#armkt-access-notice .armkt-access-note{margin-top:4px!important;padding:0!important;border:0!important;background:none!important}#armkt-access-notice .armkt-access-msg{padding-top:4px!important}#armkt-access-notice .armkt-access-actions{padding:6px 10px 7px!important}}#armkt-access-chip{position:fixed!important;z-index:2147483645!important;right:16px!important;bottom:76px!important;left:auto!important;top:auto!important;display:flex!important;align-items:center!important;gap:7px!important;margin:0!important;padding:7px 11px!important;border:1px solid #e9b664!important;border-radius:7px!important;background:#fff1d6!important;color:#8a5208!important;font:700 12px/1.4 Inter,\"Segoe UI\",system-ui,sans-serif!important;letter-spacing:.02em!important;text-transform:none!important;cursor:pointer!important;box-shadow:0 6px 18px #0002!important}html[data-armkt-theme=dark] #armkt-access-chip{background:#3a2e19!important;color:#f2ce8d!important;border-color:#6b5426!important}#armkt-access-chip svg{display:block!important;flex:none!important;width:15px!important;height:15px!important;fill:none!important;stroke:currentColor!important;stroke-width:1.9!important;stroke-linecap:round!important;stroke-linejoin:round!important}#armkt-access-chip span{color:inherit!important;opacity:.8!important}#armkt-access-chip:focus-visible{outline:3px solid #70d8b3!important;outline-offset:3px!important}";
  function accessSvg(name){
    const node=document.createElementNS('http://www.w3.org/2000/svg','svg');node.setAttribute('viewBox','0 0 24 24');node.setAttribute('aria-hidden','true');node.setAttribute('focusable','false');
    const p=document.createElementNS(node.namespaceURI,'path');p.setAttribute('d',ACCESS_ICONS[name]||'');node.append(p);return node;
  }
  function accessStyle(){
    if(document.getElementById('armkt-access-style'))return;
    const style=document.createElement('style');style.id='armkt-access-style';style.textContent=ACCESS_STYLE;document.documentElement.appendChild(style);
  }
  function accessClose(){
    accessOpen='';accessLater='';demoOutAt=0;
    document.getElementById(ACCESS_OVERLAY)?.remove();document.getElementById(ACCESS_CHIP)?.remove();
  }
  function accessChip(kind){
    const spec=accessSpec(kind);if(!spec)return;
    document.getElementById(ACCESS_OVERLAY)?.remove();accessOpen='';accessStyle();
    let chip=document.getElementById(ACCESS_CHIP);
    if(!chip){chip=document.createElement('button');chip.type='button';chip.id=ACCESS_CHIP;chip.addEventListener('click',()=>accessShow(chip.dataset.kind,true));document.documentElement.appendChild(chip);}
    chip.dataset.kind=kind;chip.replaceChildren(accessSvg(spec.icon),document.createTextNode(spec.pill+' '));
    const more=document.createElement('span');more.textContent='· MỞ';chip.append(more);chip.title=spec.title;
  }
  async function accessRecheck(kind,button,msg){
    button.disabled=true;msg.textContent='Đang kiểm tra lại với máy chủ…';
    try{await requireUiAccess();accessClose();restoreAddonUi();}
    catch(error){
      button.disabled=false;
      const next=accessKind(error);
      if(next&&next!==kind){accessShow(next,true);return;}
      msg.textContent=next?'Máy chủ vẫn báo: '+customerMessage(error?.message||error):customerMessage(error?.message||error);
    }
  }
  function accessShow(kind,force=false){
    const spec=accessSpec(kind);if(!spec)return false;
    if(globalThis.ArmktExtensionLifecycle?.active?.())return true;
    document.getElementById('armkt-capacity-notice')?.remove();
    if(!force&&accessLater===kind){accessChip(kind);return true;}
    if(accessOpen===kind&&document.getElementById(ACCESS_OVERLAY))return true;
    accessStyle();document.getElementById(ACCESS_OVERLAY)?.remove();document.getElementById(ACCESS_CHIP)?.remove();
    accessOpen=kind;accessLater='';
    const overlay=document.createElement('div');overlay.id=ACCESS_OVERLAY;overlay.dataset.kind=kind;
    const box=document.createElement('section');box.id='armkt-access-notice';box.tabIndex=-1;
    box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');box.setAttribute('aria-labelledby','armkt-access-title');
    const head=document.createElement('header');const icon=document.createElement('span');icon.className='armkt-access-icon';icon.append(accessSvg(spec.icon));
    const title=document.createElement('h2');title.id='armkt-access-title';title.textContent=spec.title;
    const pill=document.createElement('span');pill.className='armkt-access-pill';pill.textContent=spec.pill;head.append(icon,title,pill);
    const body=document.createElement('div');body.className='armkt-access-body';
    const text=document.createElement('p');text.className='armkt-access-text';text.textContent=spec.text;body.append(text);
    if(spec.steps.length){
      const list=document.createElement('ol');
      for(const step of spec.steps){const li=document.createElement('li');for(const part of step){if(Array.isArray(part)){const b=document.createElement('b');b.textContent=part[0];li.append(b);}else li.append(document.createTextNode(part));}list.append(li);}
      body.append(list);
    }
    const note=document.createElement('p');note.className='armkt-access-note';const noteText=document.createElement('span');noteText.textContent=spec.note;note.append(accessSvg('safe'),noteText);
    const msg=document.createElement('p');msg.className='armkt-access-msg';msg.setAttribute('role','status');
    const actions=document.createElement('div');actions.className='armkt-access-actions';
    spec.buttons.forEach(([act,label],i)=>{
      const button=document.createElement('button');button.type='button';button.dataset.armktAccess=act;button.className=i===0?'armkt-access-primary':'armkt-access-secondary';
      if(act==='open')button.append(accessSvg('open'));button.append(document.createTextNode(label));
      button.addEventListener('click',event=>{
        event.preventDefault();event.stopPropagation();
        if(act==='open'){msg.textContent='Đã mở trang kích hoạt ở thẻ mới. Kích hoạt xong, tải lại Facebook (F5).';openActivation().catch(()=>{});}
        else if(act==='billing'||act==='downloads')window.open(ACCESS_SITE+(act==='billing'?'billing':'downloads'),'_blank','noopener,noreferrer');
        else if(act==='check')accessRecheck(kind,button,msg);
        else{accessLater=kind;accessChip(kind);}
      });
      actions.append(button);
    });
    if(spec.small){const small=document.createElement('small');small.textContent=spec.small;actions.append(small);}
    body.append(note);box.append(head,body,msg,actions);overlay.append(box);
    overlay.addEventListener('focusin',event=>event.stopPropagation()); /* 3.1.7: bảng tiện ích đang mở không kéo con trỏ ra khỏi hộp → Esc, Tab dùng được */
    overlay.addEventListener('keydown',event=>{
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();accessLater=kind;accessChip(kind);return;}
      if(event.key!=='Tab')return;
      const items=[...box.querySelectorAll('button:not(:disabled)')];if(!items.length)return;
      const at=items.indexOf(document.activeElement);event.preventDefault();event.stopPropagation();
      items[(at+(event.shiftKey?-1:1)+items.length)%items.length].focus();
    });
    document.documentElement.appendChild(overlay);
    if(typeof overlay.showPopover==='function'){overlay.setAttribute('popover','manual');try{overlay.showPopover();}catch(_){}}
    box.querySelector('button')?.focus({preventScroll:true});
    return true;
  }
  if(!worker){
    function clearCapacityError(scope){const box=document.getElementById('armkt-capacity-notice');if(box?.dataset.scope===scope)box.remove();}
    function showCapacityError(message,options={}){
      const lifecycle=globalThis.ArmktExtensionLifecycle;
      if(fullRequired||String(message).includes(FULL_MESSAGE)){lifecycle?.requireFull();return;}
      if(accountDeleted||String(message).includes('Tài khoản AutoRMKT đã bị xóa')){lifecycle?.requireDeleted();return;}
      if(lifecycle?.isReloadMessage(message)){lifecycle.requireReload();return;}
      if(globalThis.ArmktMaintenance?.active())return;
      const kind=accessKind(message);
      if(kind==='demo_quota'){
        demoOutAt=Date.now();
        const license=uiLastResult?.license,quota=Number(String(message).match(/hạn mức ([\d.]+)/i)?.[1].replace(/\D/g,''))||license?.quota;
        if(license)uiLastResult={...uiLastResult,license:{...license,quota},used:quota,remaining:0};
        demoQuotaChanged();
      }
      if(accessShow(kind,options.interactive===true))return; /* 3.0.8: lỗi chặn hẳn → hộp Mẫu C */
      document.getElementById('armkt-capacity-notice')?.remove();const box=document.createElement('div');box.id='armkt-capacity-notice';box.dataset.scope=options.scope||'general';box.setAttribute('role','alert');
      const text=document.createElement('span');text.textContent=customerMessage(message);const close=document.createElement('button');close.textContent='Đóng';close.type='button';close.onclick=()=>box.remove();box.append(text,close);document.documentElement.appendChild(box);
    }
    showRunError=showCapacityError;clearRunError=clearCapacityError;
    function stopScan(message){const flag=document.getElementById('fchat_ai_scan');if(flag)flag.value='0';document.getElementById('fchat_ai_stop_scan')?.click();showCapacityError(message);}
    chrome.runtime.onMessage.addListener((m)=>{if(m?.action==='ARMKT_COMMERCE_STOP_V1')stopScan(m.message);return false;});
    const replay=new WeakSet();let checking=false,startSince=0,startOkAt=0,slowTimer=0;
    /* 3.2.3: bấm QUÉT / QUÉT TIẾP → nút đổi chữ ngay trong lúc hỏi máy chủ (unified_scan_button_patch.js); 12 giây chưa trả lời thì báo mạng chậm. */
    function setChecking(on){
      checking=on;clearTimeout(slowTimer);globalThis.__armktScanStartChecking=on;document.dispatchEvent(new CustomEvent('armkt_scan_start_checking'));if(!on)return;
      if(Date.now()-startOkAt>1500)startSince=Date.now();
      slowTimer=setTimeout(()=>{if(checking&&!document.querySelector('.armkt-network-wait')&&!Array.from(document.querySelectorAll('.armkt-nc .nc-pill')).some(p=>p.textContent==='CHỜ KẾT NỐI'))
        showCapacityError('Mạng đang chậm, máy chủ chưa trả lời. Tiện ích vẫn đang chờ để bắt đầu quét, không cần bấm lại.',{scope:'scan_start'});},Math.max(0,12000-(Date.now()-startSince)));
    }
    let scanStartOutcome={id:0,status:'idle'};
    globalThis.__armktScanStartOutcome=()=>({...scanStartOutcome});
    globalThis.__armktScanStartFailed=e=>{scanStartOutcome={...scanStartOutcome,status:'failed',message:e?.message||'Chưa bắt đầu quét.',retryable:e?.transient===true||e?.armktRetryable===true};};
    document.addEventListener('click',event=>{
      const button=event.target.closest?.('button');if(!button)return;
      if(replay.has(button)){replay.delete(button);return;}
      const start=['search_customer','continue_search_customer'].includes(button.id)||button.id==='armkt_unified_scan_button'&&button.dataset.scanState!=='scanning';
      if(!start||button.disabled)return;event.preventDefault();event.stopImmediatePropagation();if(checking)return;setChecking(true);
      scanStartOutcome={id:scanStartOutcome.id+1,status:'pending',page:String(document.getElementById('page_select')?.value||'')};
      const scanRestartToken=window.ArmktScanRecovery?.startToken()||"";
      const scanStartPage=String(document.getElementById('page_select')?.value||''),scanStartProfile=window.ArmktProfileIdentity?.getName();
      const validStart=()=>button.isConnected&&!button.disabled&&scanStartPage===String(document.getElementById('page_select')?.value||'')&&scanStartProfile===window.ArmktProfileIdentity?.getName()&&(!scanRestartToken||window.ArmktScanRecovery?.isCurrent(scanRestartToken))&&!window.__armktExtensionReloadRequired;
      const checkStart=()=>Promise.resolve().then(()=>scanStartCheck(button)).then(()=>guard());
      const preflight=globalThis.ArmktRecovery&&!window.ArmktScanRecovery?.ownsRecovery()?ArmktRecovery.run(checkStart,{scope:'scan_start_network',network:true,valid:validStart,count:()=>String(document.getElementById('list_customer')?.value||'').split(/\r?\n/).filter(s=>s.trim()).length,onStop:()=>document.getElementById('fchat_ai_stop_scan')?.click()}):checkStart();
      preflight.then(()=>{
        // The unified button synchronously clicks the native scan control.
        // Release this gate before replay, so that nested start is not dropped.
        // Each start still passes guard(), including the native scan handler.
        setChecking(false);startOkAt=Date.now();scanStartOutcome={...scanStartOutcome,status:'allowed'};clearCapacityError('scan_start');
        if(button.isConnected&&!button.disabled&&scanStartPage===String(document.getElementById('page_select')?.value||'')&&scanStartProfile===window.ArmktProfileIdentity?.getName()&&(!scanRestartToken||window.ArmktScanRecovery?.isCurrent(scanRestartToken))){
          replay.add(button);
          try{button.click();}finally{replay.delete(button);}
        }
      },e=>{setChecking(false);clearCapacityError('scan_start');globalThis.__armktScanStartFailed(e);if(!e?.armktCancelled)showCapacityError(e.message,{scope:'scan_start'});});
    },true);
    // 4.4.11: a temporary guard failure holds the next batch; never turn it into manual Stop.
    let scanGuardOkAt=Date.now();
    setInterval(()=>{if(document.getElementById('fchat_ai_scan')?.value==='1')guard().then(()=>{scanGuardOkAt=Date.now();window.__armktScanGuardBlocked=false;},e=>{if(e?.transient===true){window.__armktScanGuardBlocked=true;return;}stopScan(e.message);});else scanGuardOkAt=Date.now();},25000);
  }

  // UI access never uses an activation flag or a successful download as proof.
  // Opening checks status on the server; it does not acquire a running slot.
  /* 3.1.7: số lượt Demo máy chủ báo gần nhất — dòng "Demo còn X / Y khách" (commerce-demo-ui.js) đọc ở đây. */
  function demoQuota(){const r=uiLastResult,quota=Number(r?.license?.quota);return r?.license?.edition==='demo'&&quota>0&&r.remaining!=null?{quota,remaining:Math.max(0,Number(r.remaining)||0)}:null;}
  function demoQuotaChanged(){if(!worker)document.dispatchEvent(new CustomEvent('armkt_demo_quota_changed'));}
  let uiFlight=null, uiAllowed=false, uiVerifiedAt=0, optionsOpenedAt=0;
  function hasUiAccess(){return uiAllowed&&Date.now()-uiVerifiedAt<35000;}
  function setUiAccess(allowed){
    uiAllowed=allowed;uiVerifiedAt=allowed?Date.now():0;
    if(worker)return;
    if(allowed&&!(demoOutAt&&(accessOpen||accessLater)==='demo_quota'))accessClose(); /* 3.0.8: có quyền lại → đóng hộp Mẫu C / nhãn góc (3.1.7: hộp hết lượt Demo chỉ đóng khi còn lượt lại) */
    document.documentElement.setAttribute('data-armkt-commerce-access',allowed?'allowed':'locked');
    const modal=document.getElementById('myModalABC');
    if(modal){
      modal.inert=!allowed;
      /* 2.5.6: quyền dùng xác nhận lại được → HIỆN LẠI NGAY bảng tiện ích đã bị khóa ẩn (đúng trạng thái đang có, kể cả khi đang gửi / quét).
       * Trước đây phải chờ tải lại trang, mà đang gửi thì không tải lại → chạy mà không thấy tiện ích (chỉ còn nút góc ĐANG CHẠY). */
      if(allowed&&uiHiddenByLock)reshowLockedModal(modal);
      if(!allowed){
        const wasShown=modal.classList.contains('show');
        if(wasShown){modal.classList.remove('show');uiHiddenByLock=true;}modal.setAttribute('aria-hidden','true');
        if(uiHiddenByLock&&!document.documentElement.hasAttribute('data-armkt-ui-held'))document.documentElement.setAttribute('data-armkt-ui-held','1'); /* 2.5.6: nút góc ghi "Tiện ích tạm ẩn" — chỉ đặt khi chưa có (đặt lại cùng giá trị vẫn kích MutationObserver → lặp vô hạn) */
        if(modal.style.display!=='none')modal.style.display='none';
        if(wasShown&&!document.querySelector('.modal.show:not(#myModalABC)')){
          document.querySelectorAll('.modal-backdrop').forEach(node=>node.remove());
          document.body?.classList.remove('modal-open');
          if(document.body?.style.overflow==='hidden')document.body.style.overflow='';
        }
      }
    }
  }
  async function openActivation(){
    if(worker){
      if(Date.now()-optionsOpenedAt<2000)return;
      optionsOpenedAt=Date.now();await chrome.runtime.openOptionsPage();return;
    }
    return new Promise(resolve=>{const timer=setTimeout(resolve,4000);chrome.runtime.sendMessage({action:'ARMKT_COMMERCE_OPEN_ACTIVATION_V1'},()=>{clearTimeout(timer);void chrome.runtime.lastError;resolve();});});
  }
  // 3.7.3: server chập chờn không đóng cửa sổ addon nếu lần xác nhận thành công gần nhất trong vòng 10 phút.
  const UI_GRACE_MS=600000;let uiLastOkAt=0,uiLastResult=null;
  /* 2.1.8: trang đang QUÉT / GỬI / khôi phục / đẩy khách → lỗi kiểm tra quyền TẠM THỜI không được khóa giao diện, dừng quét hay tải lại trang. */
  function armktPageBusy(){if(worker)return false;try{const v=id=>document.getElementById(id)?.value;return v('fchat_ai_scan')==='1'||v('fchat_ai_sending')==='1'||!!window.ArmktRecovery?.busy?.()||!!window.ArmktScanRecovery?.ownsRecovery?.()||!!window.__armktAutoScanContinue?.isBusy?.()||!!window.__armktServerCustomerQueueApi?.isBusy?.();}catch(_){return false;}}
  let licenseHoldDiagAt=0;
  function licenseDiagDetail(error){const age=uiLastOkAt?Math.round((Date.now()-uiLastOkAt)/1000)+' giây':'chưa có';const modal=document.getElementById('myModalABC');return ' · lần xác nhận được gần nhất cách đây '+age+' · giao diện '+(modal?.classList.contains('show')?'đang hiện':'đang ẩn/thu nhỏ')+' · '+(armktPageBusy()?'ĐANG QUÉT/GỬI':'đang rảnh')+(error?.httpStatus?' · HTTP '+error.httpStatus:'')+(error?.maintenance===true?' · bảo trì':'')+(error?.action?' · '+error.action:'');}
  async function requireUiAccess({openActivation:interactive=false}={}){
    const askedAt=Date.now();
    if(!uiFlight)uiFlight=api('status').then(result=>{
      if(!['demo','full'].includes(result.license?.edition))throw problem('Server chưa xác nhận quyền sử dụng hợp lệ.');
      if(askedAt>demoOutAt&&Number(result.remaining)>0)demoOutAt=0;
      uiLastOkAt=Date.now();uiLastResult=result;setUiAccess(true);demoQuotaChanged();return result;
    }).catch(error=>{
      if(error?.maintenance===true&&uiLastResult){setUiAccess(true);return uiLastResult;}
      if(error?.transient===true&&uiLastResult&&Date.now()-uiLastOkAt<UI_GRACE_MS){setUiAccess(true);return uiLastResult;}
      if(error?.transient===true&&uiLastResult&&armktPageBusy()){setUiAccess(true);if(Date.now()-licenseHoldDiagAt>300000){licenseHoldDiagAt=Date.now();try{window.__armktDiag&&window.__armktDiag('license_hold','Kiểm tra quyền lỗi TẠM THỜI quá 10 phút nhưng đang quét/gửi → GIỮ NGUYÊN, chạy tiếp: '+String(error.message||'')+licenseDiagDetail(error));}catch(_){}}return uiLastResult;}
      setUiAccess(false);
      /* 6.8.7: lỗi TẠM THỜI (server cấp phép chậm / mất mạng / bảo trì) → tự kiểm tra lại, không chờ người bấm. */
      if(!worker&&(error?.transient===true||error?.maintenance===true))scheduleUiRecovery();
      else if(!worker&&uiHiddenByLock&&accessKind(error)){ /* vừa ẩn bảng vì mất quyền → hiện hộp lý do; khóa / chờ duyệt / hết hạn thì tự hỏi lại, có quyền lại là bảng tự hiện */
        showRunError(error.message);
        if(/^(?:suspended|pending|expired|downgraded)$/.test(accessKind(error)))scheduleUiRecovery();
      }
      throw error;
    }).finally(()=>{uiFlight=null;});
    try{return await uiFlight;}catch(error){
      if(interactive && !error?.armktFullAddonRequired){
        if(!worker)showRunError(error.message,{interactive:true});
        /* 3.0.8: trên Facebook, lỗi chặn hẳn đã có hộp Mẫu C (nút MỞ TRANG KÍCH HOẠT) → không tự mở thêm thẻ trang kích hoạt. */
        if(error?.maintenance!==true&&!error?.armktAccountDeleted&&(worker||!accessKind(error)))await openActivation().catch(()=>{});
      }
      throw error;
    }
  }
  chrome.runtime.onMessage.addListener((request,sender,reply)=>{
    if(request?.action!=='ARMKT_FULL_ADDON_REQUIRED_V1'||sender.id!==chrome.runtime.id)return false;
    blockDemoForFull();reply?.({ok:true});return false;
  });
  /* 6.8.7: TỰ PHỤC HỒI khi kiểm tra quyền lỗi tạm thời. Thử lại sau 15 → 30 → 60 → 120 giây (rồi cứ 2 phút một lần) đến khi
   * xác nhận được. Xác nhận lại được: mở khóa giao diện; nếu bảng addon chưa từng được chèn vào trang (trang tải đúng lúc lỗi)
   * hoặc đang mở thì bị khóa ẩn đi → tự tải lại trang để addon hiện lại và chạy tiếp. Chống lặp: tối đa 1 lần tải lại / 2 phút.
   * Trang kích hoạt kiểm tra được quyền thì báo các tab Facebook kiểm tra lại ngay (ARMKT_COMMERCE_ACCESS_RECHECK_V1). */
  var uiRecoverTimer=0,uiRecoverStep=0,uiHiddenByLock=false;
  function scheduleUiRecovery(){
    if(worker||uiRecoverTimer||accountDeleted)return;
    const waits=[15000,30000,60000,120000],wait=waits[Math.min(uiRecoverStep,waits.length-1)];uiRecoverStep++;
    uiRecoverTimer=setTimeout(()=>{uiRecoverTimer=0;requireUiAccess().then(()=>restoreAddonUi(),()=>{});},wait);
  }
  function reshowLockedModal(modal){
    uiHiddenByLock=false;if(document.documentElement.hasAttribute('data-armkt-ui-held'))document.documentElement.removeAttribute('data-armkt-ui-held');
    try{
      modal.style.display='block';modal.removeAttribute('aria-hidden');modal.setAttribute('aria-modal','true');modal.classList.add('show');
      if(document.body){document.body.classList.add('modal-open');document.body.style.overflow='hidden';
        if(!document.querySelector('.modal-backdrop')){const b=document.createElement('div');b.className='modal-backdrop fade show';document.body.appendChild(b);}}
    }catch(_){}
    try{window.__armktDiag&&window.__armktDiag('ui_restore','Quyền dùng xác nhận lại được → hiện lại giao diện tiện ích (không tải lại trang)');}catch(_){}
  }
  function restoreAddonUi(){
    if(worker)return;
    uiRecoverStep=0;clearTimeout(uiRecoverTimer);uiRecoverTimer=0;
    if(document.getElementById('myModalABC')&&!uiHiddenByLock)return;
    let last=0;try{last=Number(sessionStorage.getItem('armkt_ui_recover_reload_at')||0);}catch(_){}
    /* 2.0.5: vừa tải lại trong 2 phút → KHÔNG bỏ cuộc (trước đây giao diện mất hẳn tới khi bấm F5); hẹn thử lại khi hết 2 phút. */
    if(armktPageBusy()){clearTimeout(uiRecoverTimer);uiRecoverTimer=setTimeout(()=>{uiRecoverTimer=0;restoreAddonUi();},60000);return;} /* 2.1.8: đợi quét / gửi xong mới tải lại */
    if(Date.now()-last<120000){clearTimeout(uiRecoverTimer);uiRecoverTimer=setTimeout(()=>{uiRecoverTimer=0;restoreAddonUi();},Math.max(5000,120000-(Date.now()-last)+1000));return;}
    try{sessionStorage.setItem('armkt_ui_recover_reload_at',String(Date.now()));}catch(_){}
    location.reload();
  }
  if(worker){
    chrome.runtime.onMessage.addListener((message,sender,reply)=>{
      if(message?.action!=='ARMKT_COMMERCE_OPEN_ACTIVATION_V1')return false;
      if(sender.id!==chrome.runtime.id){reply({ok:false});return false;}
      openActivation().then(()=>reply({ok:true}),()=>reply({ok:false}));return true;
    });
  }else{
    const style=document.createElement('style');style.id='armkt-commerce-ui-lock';
    style.textContent='html:not([data-armkt-commerce-access="allowed"]) #myModalABC,html:not([data-armkt-commerce-access="allowed"]) #armkt_reopen_addon_button{display:none!important;pointer-events:none!important}';
    document.documentElement.appendChild(style);setUiAccess(false);
    chrome.runtime.onMessage.addListener((message,sender)=>{
      if(message?.action!=='ARMKT_COMMERCE_ACCESS_RECHECK_V1'||sender.id!==chrome.runtime.id)return false;
      if(!hasUiAccess())requireUiAccess().then(()=>restoreAddonUi(),()=>{});
      return false;
    });
    /* 2.0.5: HẾT BẢO TRÌ (popup bảo trì vừa ẩn) → kiểm tra quyền và hiện lại giao diện AutoRMKT NGAY, không chờ nhịp phục hồi 15–120 giây. */
    globalThis.addEventListener('armkt-maintenance-change',event=>{
      if(event?.detail?.active!==false||uiAllowed||accountDeleted)return;
      uiRecoverStep=0;clearTimeout(uiRecoverTimer);uiRecoverTimer=0;
      requireUiAccess().then(()=>restoreAddonUi(),()=>{});
    });
    // A legacy recovery/show path cannot make a locked modal interactive.
    if(typeof MutationObserver!=='undefined')new MutationObserver(()=>{
      if(!uiAllowed)setUiAccess(false);
    }).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['class','style']});
    setInterval(()=>{
      if(globalThis.ArmktMaintenance?.active())return;
      const modal=document.getElementById('myModalABC');
      if(uiAllowed&&modal?.classList.contains('show'))requireUiAccess().catch(error=>{
        /* 2.1.8: lỗi TẠM THỜI (mạng, chậm 15 giây, 5xx) hoặc bảo trì KHÔNG dừng quét — chỉ máy chủ từ chối thật mới dừng. */
        if(error?.transient===true||error?.maintenance===true){try{window.__armktDiag&&window.__armktDiag('license_hold','Kiểm tra quyền định kỳ lỗi TẠM THỜI → KHÔNG dừng quét: '+String(error&&error.message||error)+licenseDiagDetail(error));}catch(_){}return;}
        try{window.__armktDiag&&window.__armktDiag('stop_reason','Kiểm tra quyền sử dụng định kỳ bị TỪ CHỐI → dừng quét: '+String(error&&error.message||error)+licenseDiagDetail(error));}catch(_){}
        const flag=document.getElementById('fchat_ai_scan');if(flag)flag.value='0';
        document.getElementById('fchat_ai_stop_scan')?.click();showRunError(error.message);
      });
    },30000);
  }
  chrome.runtime.onMessage.addListener((m,sender,reply)=>{
    if(m?.action!=='ARMKT_ACCOUNT_DELETED_V1'||sender.id!==chrome.runtime.id)return false;
    if(worker){api('status').then(()=>reply?.({ok:false}),e=>reply?.({ok:!!e.armktAccountDeleted}));return true;}
    blockAccountDeleted();return false;
  });
  chrome.storage.onChanged?.addListener((changes,area)=>{
    if(area==='local'&&changes[KEY]?.oldValue?.token!==changes[KEY]?.newValue?.token&&changes[KEY]){accountDeleted=false;deletedStopFlight=null;}
    if(area==='local'&&changes[KEY]&&(changes[KEY].oldValue?.token!==changes[KEY].newValue?.token||changes[KEY].newValue?.blocked===true)){uiLastOkAt=0;uiLastResult=null;setUiAccess(false);}
  });

  globalThis.ArmktCommerce={customerMessage,configureScanAccess:check=>{if(typeof check!=='function')throw new TypeError('Scan access check must be a function');scanStartCheck=check;},demo,api,permit,demoQueue:{ticket:demoQueueTicket,processed:demoQueueProcessed,close:demoQueueClose,isMasked:dqMasked},assertActive:()=>api('status'),settings,KEY,requireUiAccess,hasUiAccess,demoQuota,showError:(message,options)=>showRunError(message,options),clearError:scope=>clearRunError(scope),withProfileRename,withProfileActivation,guard,runOwner,scanActivity,syncActivity,configureRuns:(getActivity,onDenied)=>{activity=getActivity;denied=onDenied;if(accountDeleted)Promise.resolve(denied(deletedError())).catch(()=>{});}};
})();
