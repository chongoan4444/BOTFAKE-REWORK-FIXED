/* Durable per-profile scan ownership. Only scan metadata is stored here. */
(() => {
  'use strict';
  if(globalThis.ArmktScanRecoveryBackground)return;
  const KEY='armkt_scan_recovery_v1', ACTION='ARMKT_SCAN_RECOVERY_V1';
  const active=j=>j&&['scanning','recovering','interrupted'].includes(j.status);
  const page=v=>/^\d{5,30}$/.test(String(v||''))?String(v):'';
  const supported=url=>/^https:\/\/([^/]+\.)?facebook\.com\//i.test(url||'');
  let chain=Promise.resolve();
  async function identity(){
    const a=(await chrome.storage.local.get('armkt_commerce_activation_v1')).armkt_commerce_activation_v1;
    if(!a?.token||a.blocked||a.accountDeleted)return '';
    const raw=new TextEncoder().encode(String(a.token));
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw))).map(x=>x.toString(16).padStart(2,'0')).join('');
  }
  async function ownerTab(j){
    if(!Number.isInteger(j?.tabId))return false;
    const tab=await chrome.tabs.get(j.tabId).catch(()=>null);
    return !!tab&&supported(tab.url||tab.pendingUrl);
  }
  /* 3.2.4: thẻ còn mở chưa chắc còn giữ lượt quét (đã tải lại, sang trang khác, bị trình duyệt cho ngủ) → hỏi thẳng thẻ đó.
   * Thẻ đang bận chưa kịp trả lời thì coi như còn giữ, để hai thẻ không cùng quét. */
  async function ownerAlive(j){
    if(!await ownerTab(j))return false;
    return new Promise(resolve=>{
      const wait=setTimeout(()=>resolve(true),1500);
      const done=alive=>{clearTimeout(wait);resolve(alive);};
      chrome.tabs.sendMessage(j.tabId,{action:ACTION,mode:'owner'},{frameId:0}).then(r=>done(!r?.doc||r.doc===j.doc),()=>done(false));
    });
  }
  async function handle(m,sender){
    const id=sender.tab.id, fingerprint=await identity();
    let j=(await chrome.storage.local.get(KEY))[KEY]||null;
    const own=()=>!j||j.tabId===id;
    const save=async()=>{await chrome.storage.local.set({[KEY]:j});return {ok:true,journal:j,mine:true,tabId:id};};
    if(m.mode==='state')return {ok:true,journal:j,tabId:id,mine:!active(j)||j.tabId===id||!await ownerAlive(j),identityChanged:!!j&&j.activation!==fingerprint};
    if(!fingerprint)return {ok:false,message:'Chưa xác nhận được quyền sử dụng. Mở Tùy chọn và kiểm tra kích hoạt.'};
    if(m.mode==='begin'){
      await globalThis.ArmktAddonReloadGate?.assertAllowed();
      if(j?.doc===String(m.doc||'')&&j.status==='paused'&&Number(m.intentAt)<=j.updatedAt)return {ok:false,message:'Lượt quét đã được dừng. Bấm QUÉT khi muốn bắt đầu lượt mới.'};
      if(!page(m.pageId))return {ok:false,message:'PAGE chưa hợp lệ để lưu lượt quét.'};
      if(active(j)&&j.activation===fingerprint&&!own()&&await ownerAlive(j))return {ok:false,message:'Hồ sơ đang có lượt quét ở tab Facebook khác. Hãy dùng tab đang quét.'};
      if(m.recoveryRun&&(!active(j)||j.runId!==m.recoveryRun||j.activation!==fingerprint))return {ok:false,message:'Lượt quét đã thay đổi; chưa tự phát lệnh quét lại.'};
      j={version:1,runId:crypto.randomUUID(),pageId:page(m.pageId),pageName:String(m.pageName||'').slice(0,500),status:'scanning',activation:fingerprint,tabId:id,doc:String(m.doc||''),mode:m.random===true?'random':'normal',startedAt:Date.now(),updatedAt:Date.now()};
      const response=await save();
      try{await globalThis.ArmktAddonReloadGate?.assertAllowed();}catch(e){j.status='paused';j.reason='Đang tải lại tiện ích; chưa phát lệnh quét.';j.updatedAt=Date.now();await save();throw e;}
      return response;
    }
    if(!j||j.activation!==fingerprint)return {ok:false,message:'Phiên kích hoạt đã thay đổi. Hãy kiểm tra rồi chủ động quét lại.'};
    if(m.mode==='pauseOwned'&&own()&&j.doc===String(m.doc||'')){j.status='paused';j.reason=String(m.reason||'Dừng thủ công.').slice(0,800);j.updatedAt=Date.now();return save();}
    if(m.runId!==j.runId)return {ok:false,message:'Lượt quét cũ không còn hiệu lực.'};
    if(m.mode==='claim'){
      if(!active(j))return {ok:false,message:'Lượt quét đã dừng hoặc hoàn tất.'};
      if(!own()&&await ownerAlive(j))return {ok:false,message:'PAGE này đang được quét ở tab Facebook khác.'};
      j={...j,tabId:id,doc:String(m.doc||''),status:'recovering',updatedAt:Date.now()};return save();
    }
    if(!own()||j.doc!==String(m.doc||''))return {ok:false,message:'Tab này không còn giữ lượt quét.'};
    if(m.mode==='touch'){if(!active(j))return {ok:false};j.updatedAt=Date.now();return save();}
    if(['pause','complete','interrupt'].includes(m.mode)){
      j.status=m.mode==='complete'?'completed':m.mode==='interrupt'?'interrupted':'paused';j.reason=String(m.reason||'').slice(0,800);j.updatedAt=Date.now();return save();
    }
    return {ok:false,message:'Thao tác lưu lượt quét không hợp lệ.'};
  }
  chrome.runtime.onMessage.addListener((m,s,reply)=>{
    if(m?.action!==ACTION)return false;
    if(s.id!==chrome.runtime.id||!s.tab||s.frameId>0||!supported(s.tab.url||s.tab.pendingUrl)){reply({ok:false});return false;}
    const job=chain.catch(()=>{}).then(()=>handle(m,s));chain=job.catch(()=>{});
    job.then(reply,()=>reply({ok:false,message:'Chưa lưu được lượt quét. Hãy kiểm tra bộ nhớ tiện ích rồi thử lại.'}));return true;
  });
  async function recoverInstalledTab(){
    await globalThis.ArmktAddonReloadGate?.ready;
    if(globalThis.ArmktAddonReloadGate?.suppressRecovery())return null;
    let j=(await chrome.storage.local.get(KEY))[KEY];
    // Upgrade compatibility: the old marker has no tab ID. Inspect DOM metadata,
    // never guess an arbitrary Facebook tab when more than one is open.
    if(!j){
      const m=(await chrome.storage.local.get('armkt_scan_reload_pause_v1')).armkt_scan_reload_pause_v1;
      const fingerprint=await identity();
      if(m?.state==='scanning'&&page(m.pageId)&&fingerprint){
        const candidates=await chrome.tabs.query({url:['https://*.facebook.com/*','https://facebook.com/*']});
        const matches=[];
        const inspect=(wanted)=>{
          const p=String(document.getElementById('page_select')?.value||document.getElementById('page_id_input')?.value||'').replace(/\D+/g,'');
          const scanning=document.getElementById('fchat_ai_scan')?.value==='1'||document.getElementById('armkt_unified_scan_button')?.dataset.scanState==='scanning';
          let random=false;try{const x=JSON.parse(localStorage.getItem('armkt_random_scan_resume_v1')||'null');random=x?.page_id===wanted&&Date.now()-Number(x.started_at)<7200000;}catch(_){}
          return {active:scanning&&p===wanted,random};
        };
        for(const tab of candidates){
          try{
            const rows=chrome.scripting?.executeScript?await chrome.scripting.executeScript({target:{tabId:tab.id},func:inspect,args:[m.pageId]}):await chrome.tabs.executeScript(tab.id,{code:'('+inspect.toString()+')('+JSON.stringify(m.pageId)+')'});
            const result=rows?.[0]?.result??rows?.[0];if(result?.active)matches.push({tab,random:result.random});
          }catch(_){}
        }
        if(matches.length===1){j={version:1,runId:crypto.randomUUID(),pageId:m.pageId,pageName:String(m.pageName||''),status:'scanning',activation:fingerprint,tabId:matches[0].tab.id,doc:'legacy-upgrade',mode:matches[0].random?'random':'normal',startedAt:Date.now(),updatedAt:Date.now()};await chrome.storage.local.set({[KEY]:j});}
      }
    }
    if(!active(j)||j.activation!==await identity()||!await ownerTab(j))return null;
    await chrome.tabs.reload(j.tabId);return j.tabId;
  }
  globalThis.ArmktScanRecoveryBackground={key:KEY,recoverInstalledTab};
  // Firefox background pages have their own installed handler. Chrome uses the
  // lifecycle handler after fencing its old campaign/content contexts.
  if(chrome.runtime.getURL('').startsWith('moz-extension:'))chrome.runtime.onInstalled.addListener(d=>{
    if(d.reason!=='install')chain.catch(()=>{}).then(recoverInstalledTab).catch(()=>{});
  });
})();
