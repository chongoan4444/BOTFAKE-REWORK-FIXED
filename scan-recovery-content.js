/* Resume an interrupted scan of its saved PAGE where the saved list ends (from the beginning when the saved data does not match). Never send. */
(() => {
  'use strict';
  if(window.ArmktScanRecovery)return;
  const ACTION='ARMKT_SCAN_RECOVERY_V1', doc=crypto.randomUUID(), byId=id=>document.getElementById(id);
  const active=j=>j&&['scanning','recovering','interrupted'].includes(j.status);
  const pid=v=>String(v||'').replace(/\D+/g,'');
  let journal=null, booting=true, recovering=false, stopped=false, flight=null, timer=null, retry=0, token='', selecting=false, nativeLaunch=null, completedPage='';
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  function rpc(data){return new Promise((resolve,reject)=>{
    let done=false;const t=setTimeout(()=>finish(null),8000);
    function finish(r){if(done)return;done=true;clearTimeout(t);r?.ok?resolve(r):reject(new Error(r?.message||'Bộ nhớ lượt quét chưa phản hồi.'));}
    try{chrome.runtime.sendMessage({action:ACTION,doc,...data},r=>{const e=chrome.runtime.lastError;finish(e?null:r);});}catch(_){finish(null);}
  });}
  function isRandomPage(pageId){try{const m=JSON.parse(localStorage.getItem('armkt_random_scan_resume_v1')||'null');return pid(m?.page_id)===pid(pageId)&&Number(m?.started_at)>0&&Date.now()-Number(m.started_at)<7200000;}catch(_){return false;}}
  function info(pageId){const select=byId('page_select'),o=Array.from(select?.options||[]).find(o=>pid(o.value)===pid(pageId));return {pageId:pid(pageId),pageName:String(o?.textContent||'').slice(0,500)};}
  // 4.5.8: thông báo khôi phục nằm ngay dưới hàng nút ĐẨY LÊN SERVER / LẤY KHÁCH HÀNG / LẤY KHÁCH CHƯA GỬI, không đè lên ô danh sách khách.
  function placeNotice(box){
    if(!box)return;
    // 4.7.6: thông báo nằm trong vùng thông báo chung phía trên dòng tên Via / Link (đứng đầu vùng).
    const zone=byId('armkt_notice_zone');
    const tools=byId('armkt_server_customer_tools');
    const anchor=zone||tools?.parentNode?null:(byId('list_customer')?.parentNode||byId('step_1_container'));
    if((zone||tools?.parentNode||anchor)&&byId('myModalABC')?.classList.contains('show')){
      box.classList.remove('armkt-scan-recovery-floating');
      if(zone){if(box.parentNode!==zone||box.previousElementSibling)zone.prepend(box);}
      else if(tools?.parentNode){if(box.previousElementSibling!==tools)tools.after(box);}
      else if(anchor!==box&&box.parentNode!==anchor)anchor.append(box);
    }else{box.classList.add('armkt-scan-recovery-floating');if(box.parentNode!==document.documentElement)document.documentElement.append(box);}
  }
  function forceStep1(){
    for(const n of [1,2,3])byId('step_'+n+'_container')?.classList.toggle('d-none',n!==1);
    document.querySelectorAll('.step').forEach(e=>e.classList.toggle('active',e.classList.contains('step-1')));
  }
  function readable(value){const text=String(value?.message||value||'');return window.ArmktCommerce?.customerMessage?.(text)||(/failed to fetch|networkerror|load failed/i.test(text)?'Chưa kết nối được Facebook hoặc máy chủ. Danh sách đang lưu được giữ nguyên.':/[^\x00-\x7f]/.test(text)?text:'Tiện ích chưa phản hồi; dữ liệu lượt quét được giữ nguyên.');}
  function notice(message,state='waiting'){
    message=readable(message);
    let box=byId('armkt_scan_recovery_notice');
    if(!box){box=document.createElement('div');box.id='armkt_scan_recovery_notice';box.className='armkt-scan-recovery';box.setAttribute('role','status');box.setAttribute('aria-live','polite');
      const text=document.createElement('span');text.className='armkt-scan-recovery-text';box.append(text);
      const again=document.createElement('button');again.type='button';again.textContent='Thử lại ngay';again.onclick=retryRecovery;
      const stop=document.createElement('button');stop.type='button';stop.textContent='Dừng khôi phục';stop.onclick=()=>cancel('Đã dừng khôi phục theo yêu cầu.',true);box.append(again,stop);
      (byId('step_1_container')||document.body).append(box);}
    placeNotice(box);box.dataset.state=state;box.querySelector('span').textContent=message;
    box.querySelectorAll('button').forEach(b=>b.hidden=state==='running'||state==='complete');box.dataset.bootWait='';
  }
  function cleanMarker(){const s=window.__armktScanStateStore;if(s?.get('armkt_scan_reload_pause_v1')?.state==='scanning')s.remove('armkt_scan_reload_pause_v1');}
  async function mutate(mode,reason){if(!journal)return;const runId=journal.runId;try{const r=await rpc({mode,runId,reason});if(journal?.runId===runId)journal=r.journal;}catch(_){} }
  const count=n=>Number(n).toLocaleString('vi-VN');
  /* 3.2.4: thôi khôi phục mà vẫn giữ khách đã quét: nút thành QUÉT TIẾP. '' = bản lưu không dùng được. */
  function keepScanned(){const n=window.__armktScanResume?.pause(journal?.pageId);return n==null?'':' Đã giữ '+count(n)+' khách, bấm QUÉT TIẾP để quét tiếp từ chỗ dừng.';}
  async function cancel(reason,keep){
    stopped=true;recovering=false;booting=false;token='';clearTimeout(timer);
    const kept=keep&&!elsewhere?keepScanned():'';notice(reason+kept,'paused');
    try{const r=await rpc({mode:'pauseOwned',reason});journal=r.journal||journal;}catch(_){}
    if(!kept&&!elsewhere)cleanMarker();
  }
  /* 3.2.4: thẻ Facebook thường (không mở khung AutoRMKT) không nhận lượt quét, để dành cho thẻ AutoRMKT. Mở khung ở thẻ này thì kiểm tra ngay. */
  const entry=(()=>{try{return new URL(location.href).searchParams.get('ref')==='automkt-tamlag';}catch(_){return false;}})();
  const hasPanel=()=>entry||!!byId('myModalABC');
  let waitPanel=false;
  /* 3.2.4: lượt quét đang ở thẻ Facebook khác: hỏi lại 5 giây/lần. Thẻ đó đóng hoặc bỏ lượt quét (3 lần hỏi liền, để thẻ đang F5 kịp
   * nhận lại) → thẻ này quét tiếp; lượt quét đã xong / đã dừng → gỡ thông báo. */
  let elsewhere=false,otherTimer=0,otherGone=0;
  function waitOther(){
    elsewhere=true;recovering=false;booting=false;token='';otherGone=0;clearTimeout(timer);clearTimeout(otherTimer);
    notice('PAGE '+journal.pageId+' đang được quét ở tab Facebook khác. Tab đó đóng thì tab này tự quét tiếp.','paused');
    otherTimer=setTimeout(checkOther,5000);
  }
  async function checkOther(){
    let state=null;try{state=await rpc({mode:'state'});}catch(_){}
    if(!elsewhere)return;
    if(state&&(!active(state.journal)||state.identityChanged)){elsewhere=false;journal=state.journal;if(!stopped)byId('armkt_scan_recovery_notice')?.remove();return;}
    otherGone=state?.mine?otherGone+1:0;
    if(otherGone>=3){elsewhere=false;if(!stopped){booting=true;boot();}return;}
    otherTimer=setTimeout(checkOther,5000);
  }
  async function beforeStart(pageId){
    if(token&&(!recovering||stopped||pid(pageId)!==journal?.pageId))throw new Error('Lượt khôi phục đã thay đổi.');
    const random=isRandomPage(pageId);
    const expectedToken=token, recoveryRun=recovering?journal?.runId:'';
    const r=await rpc({mode:'begin',...info(pageId),random,recoveryRun,intentAt:Date.now()});
    if(expectedToken&&expectedToken!==token){try{await rpc({mode:'pauseOwned',reason:'Đã dừng khôi phục.'});}catch(_){}throw new Error('Lượt khôi phục đã được dừng.');}
    window.ArmktCommerce?.clearError('scan_journal');journal=r.journal;nativeLaunch=null;completedPage='';elsewhere=false;clearTimeout(otherTimer);if(!recovering){stopped=false;if(byId('armkt_scan_recovery_notice'))notice("Đang quét PAGE "+pid(pageId)+".","running");}return true;
  }
  async function clearScanOnly(pageId){
    const store=window.__armktScanStateStore;await store?.ready;
    if(typeof window.__armktResetNativeScanStateForNewPage!=='function')throw new Error('Bộ quét chưa sẵn sàng.');
    window.__armktAutoScanListResetGuard={active:true,pageId,until:Date.now()+15000};
    window.__armktResetNativeScanStateForNewPage(pageId);
    window.__armktScanCheckpointFallback=null;
    for(const key of ['next_url','armkt_active_scan_snapshot_v1','armkt_scan_reload_pause_v1']){await store?.remove(key);try{localStorage.removeItem(key);}catch(_){}}
    await new Promise((resolve,reject)=>{try{chrome.storage.local.remove(['armkt_step1_customer_list_persist_v1'],()=>{chrome.runtime.lastError?reject(new Error('Chưa dọn được dữ liệu lượt quét cũ.')):resolve();});}catch(e){reject(e);}});
    const flag=byId('fchat_ai_scan');if(flag)flag.value='0';
    for(const id of ['list_customer','list_tag'])if(byId(id))byId(id).value='';
    if(byId('coutInbox'))byId('coutInbox').textContent='0';
    chrome.runtime.sendMessage({action:'ARMKT_BG_SCAN_RUNTIME_SET_V1',status:'idle',pageId,scannedCount:0},()=>{void chrome.runtime.lastError;});
  }
  function checkCancel(){if(stopped||!recovering)throw new Error('Đã dừng khôi phục.');}
  async function restart(){
    checkCancel();if(window.__armktExtensionReloadRequired||window.ArmktExtensionLifecycle?.active())throw new Error('Đang chờ trang dùng phiên tiện ích mới.');
    const target=journal.pageId;
    // A durable begin may have committed even if its acknowledgement was lost.
    // Refresh the journal before retrying, while preserving PAGE/activation ownership.
    const current=await rpc({mode:'state'});checkCancel();
    if(current.identityChanged)throw new Error('Phiên kích hoạt đã thay đổi. Hãy kiểm tra Tùy chọn.');
    if(current.journal?.pageId!==target||!active(current.journal)){
      stopped=true;recovering=false;token='';
      notice('Lượt quét đã thay đổi, đã dừng hoặc đã hoàn tất. Không tự phát lại lượt cũ.','paused');return;
    }
    journal=current.journal;
    if(!current.mine){waitOther();return;}
    notice('Đang khôi phục PAGE '+target+'…');
    const r=await rpc({mode:'claim',runId:journal.runId});journal=r.journal;elsewhere=false;clearTimeout(otherTimer);checkCancel();
    /* 3.2.4: quét tiếp từ danh sách đã lưu cùng điểm quét của nó; bản lưu không khớp mới quét lại từ đầu để không sót khách. */
    await window.__armktScanStateStore?.refresh?.();checkCancel();
    const saved=window.__armktScanResume?.count(target);
    notice('Đang khôi phục PAGE '+target+(saved==null?' • Sẽ quét lại từ đầu.':' • Sẽ quét tiếp từ '+count(saved)+' khách đã quét.'));
    forceStep1();
    const select=byId('page_select'),option=Array.from(select?.options||[]).find(o=>pid(o.value)===target);
    if(!option)throw new Error('Đang chờ PAGE '+target+' xuất hiện trong danh sách của hồ sơ.');
    if(!window.ArmktCommerce?.guard)throw new Error('Đang chờ kiểm tra quyền sử dụng.');
    await window.ArmktCommerce.guard();checkCancel();
    if(journal.mode==='random'&&typeof window.__armktVerifyScanRecoveryPage==='function')await window.__armktVerifyScanRecoveryPage(target);
    checkCancel();selecting=true;
    try{select.value=option.value;select.dispatchEvent(new Event('change',{bubbles:true}));if(window.jQuery)window.jQuery(select).trigger('change');
      const input=byId('page_id_input');if(input){input.value=target;input.dispatchEvent(new Event('change',{bubbles:true}));}}finally{selecting=false;}
    window.__armktAutoScanListResetGuard=null;
    const kept=window.__armktScanResume?.apply(target);
    if(kept==null)await clearScanOnly(target);
    checkCancel();
    if(pid(select.value)!==target)throw new Error('PAGE đã thay đổi trước khi quét lại.');
    const search=byId(kept==null?'search_customer':'continue_search_customer');if(!search||search.disabled)throw new Error('Nút QUÉT chưa sẵn sàng. Đang chờ Facebook và cấu hình tải xong.');
    window.__armktAutoScanListResetGuard=null;
    const resumed=kept==null?'Đã khôi phục • Đang quét lại từ đầu PAGE '+target+'.':'Đã khôi phục • Đang quét tiếp PAGE '+target+' từ '+count(kept)+' khách đã quét.';
    token=crypto.randomUUID();const expected=token;search.click();
    const until=Date.now()+18000;
    while(Date.now()<until){if(stopped)throw new Error('Đã dừng khôi phục.');if(nativeLaunch?.pageId===target&&nativeLaunch.runId===journal?.runId){recovering=false;booting=false;token='';retry=0;notice(completedPage===target?'Đã quét xong PAGE '+target+'.':resumed,completedPage===target?'complete':'running');window.dispatchEvent(new CustomEvent('armkt_scan_recovered',{detail:{pageId:target}}));return;}checkCancel();if(expected!==token)throw new Error('Lượt khôi phục đã thay đổi.');
      if(byId('fchat_ai_scan')?.value==='1'&&journal?.doc===doc&&journal.status==='scanning'){
        recovering=false;booting=false;token='';retry=0;notice(resumed,'running');
        window.dispatchEvent(new CustomEvent('armkt_scan_recovered',{detail:{pageId:target}}));return;
      }await sleep(150);
    }
    throw Object.assign(new Error('Chưa xác nhận được lượt quét. Đang chờ Facebook/quyền sử dụng rồi tự thử lại.'),{noStart:true});
  }
  async function retryRecovery(){
    if(flight)return;clearTimeout(timer);stopped=false;retry=0;
    if(!journal){bootTries=0;clearTimeout(bootTimer);booting=true;boot();return;}
    if(journal.status==='paused'){
      try{const r=await rpc({mode:'begin',...info(journal.pageId),random:journal.mode==='random',intentAt:Date.now()});journal=r.journal;}
      catch(e){notice(readable(e.message||'Chưa khôi phục được lượt quét.'),'paused');return;}
    }
    recovering=true;attempt();
  }
  let noStartCount=0;
  function reloadForFreshSession(){
    try{
      const key='armkt_scan_recovery_reload_v1',last=Number(sessionStorage.getItem(key)||0);
      if(Date.now()-last<180000)return false;
      sessionStorage.setItem(key,String(Date.now()));
    }catch(_){return false;}
    notice('Đang tải lại trang Facebook để dùng phiên đăng nhập mới, rồi quét tiếp PAGE '+(journal?.pageId||'')+'…');
    setTimeout(()=>location.reload(),900);return true;
  }
  let retryTick=0; /* 5.9.7: đồng hồ đếm lùi thật tới lần thử lại kế tiếp. */
  function attempt(){
    if(flight||stopped||!recovering)return;
    clearTimeout(timer);clearInterval(retryTick);
    flight=restart().catch(e=>{
      token='';window.__armktAutoScanListResetGuard=null;
      if(stopped)return;
      // 4.5.8: sau khi đăng nhập lại, trang AutoRMKT cũ còn giữ phiên Facebook cũ nên nút QUÉT không chạy được và lượt khôi phục
      // thử mãi. Hai lần liên tiếp không bắt đầu quét được thì tự F5 trang một lần (tối đa 1 lần/3 phút); lượt quét đã lưu
      // tiếp tục khôi phục sau khi tải lại.
      if(e?.noStart){noStartCount++;if(noStartCount>=2&&reloadForFreshSession())return;}else noStartCount=0;
      const delay=[3000,7000,15000,30000][Math.min(retry++,3)];
      const base=readable(e.message||'Chưa khôi phục được lượt quét.'),due=Date.now()+delay;clearInterval(retryTick);
      const paintRetry=()=>{if(stopped||!recovering){clearInterval(retryTick);return;}const left=Math.max(0,Math.ceil((due-Date.now())/1000));notice(base+(left>0?' Tự thử lại sau '+left+' giây.':' Đang thử lại…'));if(left<=0)clearInterval(retryTick);};
      paintRetry();retryTick=setInterval(paintRetry,1000);
      timer=setTimeout(attempt,delay);
    }).finally(()=>{flight=null;});
  }
  async function boot(){
    if(!hasPanel()){waitPanel=true;booting=false;return;}
    try{
      await window.__armktScanStateStore?.ready;
      const state=await rpc({mode:'state'});journal=state.journal;clearBootWait();
      if(state.identityChanged&&active(journal)){booting=false;stopped=true;notice('Phiên kích hoạt đã thay đổi. Kiểm tra Tùy chọn rồi chủ động quét lại.','paused');return;}
      if(!journal){const m=window.__armktScanStateStore?.get('armkt_scan_reload_pause_v1');if(m?.state==='scanning'&&pid(m.pageId)){const r=await rpc({mode:'begin',...info(m.pageId),random:isRandomPage(m.pageId)});journal=r.journal;}}
      if(!active(journal)){booting=false;if(journal?.status==='completed')cleanMarker();return;}
      if(!state.mine){waitOther();return;}
      recovering=true;booting=false;attempt();
    }catch(e){booting=false;bootFail(e);}
  }
  // 2.4.5: phần nền tiện ích bận (vd. đang gửi tin) nên chưa trả lời lúc mở trang → tự thử lại âm thầm (3s, 6s, 12s, 24s, 30s, 30s),
  // chỉ hiện thẻ khi có dấu hiệu đang có lượt quét dở; hết lượt thử mới báo dừng như cũ. Trước đây báo dừng ngay và đứng im.
  let bootTries=0,bootTimer=0;
  function bootFail(e){
    bootTries++;
    if(!stopped&&bootTries<=6){
      const m=window.__armktScanStateStore?.get?.('armkt_scan_reload_pause_v1');
      if(m?.state==='scanning'&&pid(m.pageId)){notice('Đang chờ tiện ích sẵn sàng để khôi phục PAGE '+pid(m.pageId)+'… Tự thử lại (lần '+bootTries+'/6).');const b=byId('armkt_scan_recovery_notice');if(b)b.dataset.bootWait='1';}
      clearTimeout(bootTimer);bootTimer=setTimeout(()=>{if(stopped||recovering)return;booting=true;boot();},Math.min(30000,3000*Math.pow(2,bootTries-1)));
      return;
    }
    notice(readable(e?.message||'Chưa đọc được lượt quét đã lưu.')+' Hãy kiểm tra kết nối tiện ích rồi tải lại trang.','paused');
  }
  function clearBootWait(){bootTries=0;clearTimeout(bootTimer);const b=byId('armkt_scan_recovery_notice');if(b&&b.dataset.bootWait==='1')b.remove();}
  window.ArmktScanRecovery={
    beforeStart,nativeStarted:pageId=>{if(journal?.pageId===pid(pageId))nativeLaunch={pageId:pid(pageId),runId:journal.runId};},wasStarted:pageId=>!!nativeLaunch&&nativeLaunch.pageId===pid(pageId),ownsRecovery:()=>booting||recovering,heldElsewhere:()=>elsewhere,startToken:()=>token,isCurrent:t=>!t||t===token&&!stopped,
    pause:reason=>{if(window.__armktExtensionReloadRequired)return;stopped=true;recovering=false;token='';clearTimeout(timer);if(byId('armkt_scan_recovery_notice'))notice(reason||'Đã dừng quét.','paused');rpc({mode:'pauseOwned',reason:reason||'Dừng thủ công.'}).then(r=>{journal=r.journal||journal;}).catch(()=>{});},
    interrupted:reason=>{if(!window.__armktExtensionReloadRequired){mutate('interrupt',reason);if(byId('armkt_scan_recovery_notice'))notice('Lượt quét bị gián đoạn: '+String(reason||'Chưa lấy được dữ liệu từ Facebook.')+' PAGE đã được lưu.','paused');}},
    completed:pageId=>{if(journal?.pageId===pid(pageId)){completedPage=pid(pageId);recovering=false;token='';clearTimeout(timer);mutate('complete','Quét xong.');if(byId('armkt_scan_recovery_notice'))notice('Đã quét xong PAGE '+pid(pageId)+'.','complete');}},
    cancel
  };
  try{chrome.runtime.onMessage.addListener((m,sender,reply)=>{if(m?.action===ACTION&&m.mode==='owner')reply({doc});});}catch(_){} // 3.2.4: phần nền hỏi thẻ này còn giữ lượt quét không
  document.addEventListener('click',e=>{
    const b=e.target.closest?.('button');if(!(booting||recovering)||!b||b.closest('#armkt_scan_recovery_notice'))return;
    if(b.id==='fchat_ai_stop_scan')return;
    const isScan=['search_customer','continue_search_customer','armkt_unified_scan_button'].includes(b.id);
    if(token&&(b.id==='search_customer'||b.id==='continue_search_customer'))return;
    if(isScan||b.closest('#myModalABC')){e.preventDefault();e.stopImmediatePropagation();notice('Đang khôi phục PAGE đang quét. Có thể bấm Dừng khôi phục nếu muốn thao tác thủ công.');}
  },true);
  new MutationObserver(()=>{placeNotice(byId('armkt_scan_recovery_notice'));if(waitPanel&&hasPanel()){waitPanel=false;booting=true;boot();}}).observe(document.documentElement,{childList:true,subtree:true});
  document.addEventListener('armkt:user-page-selected',e=>{if(!selecting&&recovering&&pid(e.detail?.pageId)!==journal?.pageId)cancel('Đã dừng khôi phục do bạn đổi PAGE.');},true);
  window.addEventListener('armkt_scan_complete',e=>window.ArmktScanRecovery.completed(e.detail?.pageId));
  setInterval(()=>{if(journal&&byId('fchat_ai_scan')?.value==='1'&&!window.__armktExtensionReloadRequired)mutate('touch');},10000);
  boot();
})();
