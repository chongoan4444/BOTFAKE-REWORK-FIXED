/* 5.2.0: TẢI LẠI TẤT CẢ — lệnh 'fast' cho hồ sơ vừa được tool mở: tải lại ngay, không chờ trang / không chờ lưu dữ liệu.
 * 4.5.4: a visible notification after the new runtime is confirmed (or when the profile is skipped as busy);
 * discarded (sleeping) Facebook tabs run no script and no longer count as busy.
 * 4.5.5 (protocol 3): mode 'force' reloads an OPEN profile even while it scans/sends, after the same save-and-drain
 * checkpoint as closed profiles; recovery is not suppressed, so the interrupted scan restarts after the reload.
 * 4.4.11: open profiles require idle; initially closed profiles checkpoint active work before reload. A durable ticket proves the new runtime. */
(() => {
 'use strict';if(globalThis.ArmktAddonReloadGate)return;
 const KEY='armkt_addon_reload_ticket_v1',SESSION='armkt_addon_reload_session_v1',ALARM='armkt_addon_reload_poll_v1';
 const bootAt=Date.now(); // 5.1.9: 2 phút đầu sau khi hồ sơ mở hỏi server mỗi 2 giây để nhận lệnh TẢI LẠI ngay.
 const boot=crypto.randomUUID(),browser=chrome.runtime.getURL('').startsWith('moz-extension:')?'firefox':'chrome';
 let held=true,flight=false,ticket=null,timer=null,observed=false,stopped=false;
const drains=m=>m==='closed'||m==='force';
 const terminal=p=>['none','missing','complete','cancelled','expired','busy','failed'].includes(p);
 const gate={ready:null,held:()=>held,suppressRecovery:()=>held&&ticket?.mode==='closed',assertAllowed:async()=>{await gate.ready;if(held)throw Object.assign(new Error('Tool đang tải lại tiện ích. Chờ hoàn tất rồi thao tác.'),{armktRetryable:false});}};
 globalThis.ArmktAddonReloadGate=gate;
 gate.ready=(async()=>{ticket=(await chrome.storage.local.get(KEY))[KEY]||null;held=!!ticket&&ticket.deadline>Date.now();if(ticket&&!held){await chrome.storage.local.remove(KEY);ticket=null;}})().catch(()=>{held=true;stopped=true;});
 chrome.runtime.onInstalled.addListener(()=>{observed=true;wake();});
 function domProbe(lock,quiesce=false){
   const root=document.documentElement;
   if(lock)root.dataset.armktAddonReloadLock=lock;else delete root.dataset.armktAddonReloadLock;
   if(!window.__armktAddonReloadDomFence){window.__armktAddonReloadDomFence=true;document.addEventListener('click',e=>{if(e.isTrusted&&document.documentElement.dataset.armktAddonReloadLock&&e.target.closest?.('#myModalABC button,#myModalABC input,#myModalABC select')){e.preventDefault();e.stopImmediatePropagation();}},true);}
   if(quiesce){
     // Preserve the active PAGE journal for a restart from its beginning next time.
     window.__armktExtensionReloadRequired=true;
     const flag=document.getElementById('fchat_ai_scan');if(flag)flag.value='0';
     document.getElementById('fchat_ai_stop_scan')?.click();
     window.dispatchEvent(new CustomEvent('armkt:extension-context-invalidated'));
   }
   const value=id=>document.getElementById(id)?.value;
   const loading=Array.from(document.querySelectorAll('#myModalABC .spinner-border,#myModalABC .fchat_ai_loading_send,#myModalABC [aria-busy="true"]')).some(n=>n.getClientRects().length>0);
   const busy=loading||value('fchat_ai_scan')==='1'||value('fchat_ai_sending')==='1'||window.ArmktRecovery?.busy?.()||window.ArmktScanRecovery?.ownsRecovery?.()||window.__armktAutoScanContinue?.isBusy?.()||window.__armktServerCustomerQueueApi?.isBusy?.()||Object.values(window.__armktWebCommandBusy||{}).some(t=>Date.now()-t<600000); // 2.7.6: đang làm lệnh QUÉT RANDOM / GỬI RANDOM từ web
   return {busy:!!busy};
 }
 function notify(title,message){
   try{const api=globalThis.browser?.notifications||chrome.notifications;if(!api)return;
    const r=api.create('armkt-addon-reload-'+Date.now(),{type:'basic',iconUrl:chrome.runtime.getURL('icon/icon.png'),title,message});if(r&&r.catch)r.catch(()=>{});}catch(_){}
 }
 async function tabsState(lock,quiesce=false){
   // A discarded tab has no running page script, so it cannot be scanning or sending.
   const tabs=(await chrome.tabs.query({url:['https://*.facebook.com/*','https://facebook.com/*','https://*.instagram.com/*']})).filter(tab=>!tab.discarded);
   const results=await Promise.all(tabs.map(async tab=>{
    let t;try{return await Promise.race([(async()=>{
     const values=chrome.scripting?.executeScript?await chrome.scripting.executeScript({target:{tabId:tab.id},func:domProbe,args:[lock,quiesce]}):await chrome.tabs.executeScript(tab.id,{code:'('+domProbe.toString()+')('+JSON.stringify(lock)+','+JSON.stringify(quiesce)+')'});
     const r=values?.[0]?.result??values?.[0];return {busy:r?.busy!==false};
    })(),new Promise(resolve=>{t=setTimeout(()=>resolve({busy:true}),2500);})]);}catch(_){return {busy:true};}finally{clearTimeout(t);}
   }));return results.some(r=>r.busy);
 }
 function backgroundBusy(){const state=globalThis.__armktLoginRecoveryEngine?.reloadState?.();return !state||state.processing||state.recipientFlights||state.commerceBusy||['running','preparing'].includes(state.status)||state.scan==='scanning'||state.pendingRecovery;}
 async function inspect(lock=''){
   await globalThis.__armktLoginRecoveryEngine?.ready;
   if(backgroundBusy())return true;
   const data=await chrome.storage.local.get(null);
   if(['scanning','recovering','interrupted'].includes(data.armkt_scan_recovery_v1?.status))return true;
   if(['running','waiting','paused'].includes(data.armkt_page_catalog_job_v1?.state))return true;
   for(const [key,j] of Object.entries(data))if(key.startsWith('armkt_scan_filter_pending_v1_')&&j?.id&&j.stage!=='complete')return true;
   for(const [key,j] of Object.entries(data))if(key.startsWith('armkt_scan_push_pending_v1_')&&j?.id&&(!j.result||j.transition&&!['started','complete'].includes(j.transition.stage)))return true;
   return tabsState(lock);
 }
 async function context(){const x=await chrome.storage.local.get(['armkt_chrome_profile_name','armkt_status_client_id_v1','armkt_commerce_activation_v1']);const a=x.armkt_commerce_activation_v1;
   if(!a?.token||a.blocked||a.accountDeleted||!x.armkt_chrome_profile_name||!x.armkt_status_client_id_v1)return null;
   return {profile_name:x.armkt_chrome_profile_name,client_id:x.armkt_status_client_id_v1,browser,boot,token:a.token};
 }
 async function call(ctx,busy,extra={}){
   const result=await ArmktCommerce.api('addon_reload',{profile_name:ctx.profile_name,client_id:ctx.client_id,browser,boot,busy,protocol:4,...extra});
   const current=await context();if(!current||current.token!==ctx.token||current.client_id!==ctx.client_id||current.profile_name!==ctx.profile_name)throw Error('Danh tính đã thay đổi.');return result;
 }
 async function checkpointClosed(){
   await globalThis.__armktLoginRecoveryEngine?.ready;
   const engine=globalThis.__armktLoginRecoveryEngine;
   if(typeof engine?.prepareToolReload!=='function')throw Error('Cần cập nhật tiện ích trước khi tải lại hồ sơ đang đóng.');
   await tabsState(ticket.command_id,true);
   const end=Date.now()+35000;
   while(true){
     const state=await engine.prepareToolReload();
     if(state?.ready===true)return;
     if(Date.now()>=end)throw Error('Chưa lưu xong kết quả đang xử lý. Hồ sơ được giữ mở để tránh mất dữ liệu.');
     await new Promise(resolve=>setTimeout(resolve,250));
   }
 }
 /* 6.5.3: hồ sơ ĐANG MỞ — nhớ thẻ Facebook đang dùng (ưu tiên thẻ đang mở bảng tiện ích, rồi thẻ đang hiển thị) để sau khi
  * tải lại chỉ F5 đúng thẻ đó và đóng mọi thẻ khác, giữ nguyên cửa sổ (tool không phải mở cửa sổ mới). */
 function panelProbe(){const m=document.getElementById('myModalABC');return !!(m&&m.getClientRects().length>0);}
 async function pickKeepTab(exclude){
   try{
     const tabs=(await chrome.tabs.query({url:['https://*.facebook.com/*','https://facebook.com/*']})).filter(t=>!t.discarded&&t.id!==exclude);
     if(!tabs.length)return null;
     const scored=await Promise.all(tabs.map(async tab=>{let panel=false,t;try{panel=await Promise.race([(async()=>{
       const v=chrome.scripting?.executeScript?await chrome.scripting.executeScript({target:{tabId:tab.id},func:panelProbe}):await chrome.tabs.executeScript(tab.id,{code:'('+panelProbe.toString()+')()'});
       const r=v?.[0]?.result??v?.[0];return r===true;})(),new Promise(res=>{t=setTimeout(()=>res(false),1500);})]);}catch(_){}finally{clearTimeout(t);}
       return {id:tab.id,score:(panel?2:0)+(tab.active?1:0)};}));
     scored.sort((a,b)=>b.score-a.score);return scored[0].id;
   }catch(_){return null;}
 }
 async function tidyTabs(keep){
   let tab=null;if(keep!=null){try{tab=await chrome.tabs.get(keep);}catch(_){}}
   const all=await chrome.tabs.query({});
   // Không có thẻ Facebook (hoặc thẻ đã nhớ đã bị đóng): dùng thẻ đang hiển thị, chuyển sang Facebook — vẫn giữ nguyên cửa sổ.
   const fresh=!tab;if(fresh)tab=all.find(t=>t.active)||all[0]||null;
   if(!tab)throw Error('Hồ sơ không còn thẻ nào.');
   const others=all.filter(t=>t.id!==tab.id).map(t=>t.id);
   await chrome.tabs.update(tab.id,fresh?{url:'https://www.facebook.com/?ref=automkt-tamlag',active:true}:{active:true});
   if(others.length)await chrome.tabs.remove(others);
   if(!fresh)await chrome.tabs.reload(tab.id);
 }
 async function clear(){held=false;ticket=null;await chrome.storage.local.remove(KEY);await chrome.storage.session?.remove(SESSION);await tabsState('').catch(()=>{});}
 function arm(){clearTimeout(timer);if(stopped)return;timer=setTimeout(()=>poll().catch(()=>{}),held?1000:(Date.now()-bootAt<120000?2000:15000+Math.floor(Math.random()*2000)));}
 function wake(){clearTimeout(timer);timer=setTimeout(()=>poll().catch(()=>{}),50);}
 async function poll(){
   if(flight)return;flight=true;try{
    await gate.ready;if(stopped)return;const ctx=await context();if(!ctx){if(ticket)await clear();held=false;return;}
    if(ticket&&ticket.deadline<Date.now()){await clear();return;}
    const busy=ticket?.fast?false:await inspect(held?ticket?.command_id||'checking':'');
    if(ticket&&ticket.token!==ctx.token){await clear();return;}
    const extra={};
    if(ticket&&ticket.phase==='called'&&ticket.boot!==boot&&!ticket.confirmed){
      const session=chrome.storage.session?(await chrome.storage.session.get(SESSION))[SESSION]:null;
      // An ordinary MV3 worker wake preserves session storage and is not a reload.
      if(observed||session!==ticket.nonce){extra.event=busy&&!drains(ticket.mode)?'busy':'ready';extra.command_id=ticket.command_id;extra.nonce=ticket.nonce;}
    }
    let result=await call(ctx,busy,extra);
    if(ticket&&terminal(result.phase)){await clear();return;}
    if(result.phase==='pending'&&!ticket){
      if(!drains(result.mode)&&(busy||backgroundBusy())){await call(ctx,true,{event:'busy',command_id:result.command_id});notify('AutoRMKT chưa tải lại tiện ích','Hồ sơ '+ctx.profile_name+' đang quét/gửi hoặc còn việc chờ, nên tool bỏ qua. Dừng việc đang chạy rồi thử lại.');return;}
      held=true;ticket={mode:result.mode==='closed'?'closed':result.mode==='force'?'force':'open',command_id:result.command_id,nonce:crypto.randomUUID().replaceAll('-',''),boot,token:ctx.token,deadline:Date.now()+100000,confirmed:false,phase:'intent',fast:result.fast===true&&result.mode==='closed'&&Date.now()-bootAt<90000};
      await chrome.storage.local.set({[KEY]:ticket});
    }
    if(ticket?.phase==='intent'&&['pending','prepared'].includes(result.phase)){
      held=true;if(drains(ticket.mode)&&!ticket.fast)await checkpointClosed(); // 5.2.0: lệnh 'fast' (hồ sơ vừa mở, chưa chạy việc gì) tải lại ngay
      const occupied=drains(ticket.mode)?false:await inspect(ticket.command_id);
      if(occupied){const id=ticket.command_id;await clear();await call(ctx,true,{event:'busy',command_id:id});return;}
      if(result.phase==='pending')result=await call(ctx,false,{event:'prepared',command_id:ticket.command_id,nonce:ticket.nonce});
      if(result.phase!=='prepared'||result.nonce!==ticket.nonce){await clear();return;}
      if(!drains(ticket.mode)&&await inspect(ticket.command_id)){const id=ticket.command_id;await clear();await call(ctx,true,{event:'busy',command_id:id});return;}
      if(ticket.mode!=='closed'&&ticket.keepTab==null)ticket.keepTab=await pickKeepTab(); // 6.5.3
      ticket.boot=boot;ticket.phase='called';await chrome.storage.local.set({[KEY]:ticket});if(chrome.storage.session)await chrome.storage.session.set({[SESSION]:ticket.nonce});
      /* 2.6.8: tự tải lại có chủ đích → Chẩn đoán không ghi "Chạy nền khởi động lại" */await chrome.storage.local.set({armkt_planned_reload_v1:{at:Date.now()}}).catch(()=>{});try{chrome.runtime.reload();}catch(_){await call(ctx,false,{event:'failed',command_id:ticket.command_id});await clear();}return;
    }
    if(ticket&&['ready','closing','close_ready'].includes(result.phase)){
      const firstConfirm=!ticket.confirmed;
      ticket.confirmed=true;await chrome.storage.local.set({[KEY]:ticket});held=true;
      /* 5.2.2: tool đã hiện kết quả trong popup tiến trình góc phải — không bật thông báo Windows che popup. */if(false&&firstConfirm)notify('AutoRMKT đã tải lại tiện ích','Hồ sơ '+ctx.profile_name+' đang chạy tiện ích v'+chrome.runtime.getManifest().version+'. Nhấn F5 trên tab Facebook trước khi thao tác tiếp'+(ticket.mode==='force'?'; việc gửi đang chạy đã tạm dừng và lưu tiến độ, bấm Tiếp tục khi sẵn sàng.':'.'));
      if(busy&&!drains(ticket.mode)){await call(ctx,true,{event:'busy',command_id:ticket.command_id});await clear();return;}
      // 6.5.3: tool chờ tiện ích dọn thẻ (tidy=pending): F5 đúng thẻ đã nhớ + đóng mọi thẻ khác, rồi báo 'tidied'.
      if(result.phase==='ready'&&result.tidy==='pending'&&ticket.mode!=='closed'){
        if(!ticket.tidyDone){await tidyTabs(ticket.keepTab);ticket.tidyDone=true;await chrome.storage.local.set({[KEY]:ticket});}
        await call(ctx,false,{event:'tidied',command_id:ticket.command_id});
      }
      if(result.phase==='closing'&&ticket.mode==='closed'&&!ticket.fast)await checkpointClosed();
      if(result.phase==='closing')await call(ctx,false,{event:'close_ready',command_id:ticket.command_id});
    }
   }catch(_){/* Keep the reload fence until a matching completion/cancellation or ticket deadline. */}
   finally{flight=false;arm();}
 }
 chrome.alarms.onAlarm.addListener(a=>{if(a.name===ALARM)wake();});chrome.alarms.create(ALARM,{periodInMinutes:0.5});
 gate.poll=poll;gate.inspect=inspect;wake();
 /* 5.2.4: TẢI LẠI TẤT CẢ (TỰ ĐỘNG) — tool mở hồ sơ thẳng vào https://www.facebook.com/?ref=automkt-tamlag&armkt_reload=<mã>.
  * Tiện ích vừa khởi động thấy thẻ có mã (ngay khi trang bắt đầu tải, không chờ trang/PAGE/server) là chrome.runtime.reload() luôn.
  * Bản mới sau khi tải lại mở thẻ reloaded.html có tiêu đề "AutoRMKT-RELOAD-OK <mã>" để tool xác nhận qua tiêu đề cửa sổ.
  * Mỗi mã chỉ tải lại 1 lần (lưu trong storage.local), không thể lặp tải lại. */
 const MARK_KEY='armkt_reload_marker_v1',markRe=/[?&]armkt_reload=([a-f0-9]{32})(?:[&#]|$)/;
 let markFlight=false;
 /* 5.2.7: 2 giây sau khi mở thẻ xác nhận (đủ để tool đọc tiêu đề): đổi thẻ có mã thành facebook.com/?ref=automkt-tamlag sạch và
  * đóng mọi thẻ khác của hồ sơ (thẻ xác nhận, cửa sổ khôi phục phiên) → tool chỉ việc đóng cửa sổ, không phải mở thêm cửa sổ Facebook. */
 async function cleanAfterConfirm(markerTabId){
   try{
     // 5.3.3: giữ thẻ xác nhận 4 giây (2 giây đôi khi chưa đủ để tool đọc tiêu đề).
     await new Promise(r=>setTimeout(r,3000)); // 5.5.3: giữ thẻ xác nhận 3 giây (theo yêu cầu)
     // 2.0.6: hồ sơ ĐANG MỞ (Tool mở mã tải lại thành THẺ MỚI trong cửa sổ đang dùng) → giữ thẻ Facebook người dùng đang dùng
     // (ưu tiên thẻ mở bảng tiện ích, rồi thẻ đang hiện), F5 thẻ đó, đóng thẻ có mã + thẻ xác nhận + thẻ khác. Không có thẻ Facebook
     // nào khác (hồ sơ vừa được mở thẳng vào mã) → như cũ: đổi thẻ có mã thành facebook.com/?ref=automkt-tamlag.
     const keep=await pickKeepTab(markerTabId);
     const tabs=await chrome.tabs.query({});
     const markerWin=((tabs||[]).find(t=>t.id===markerTabId)||{}).windowId;
     // Chỉ giữ thẻ cùng cửa sổ với thẻ có mã (thẻ khôi phục phiên ở cửa sổ khác khi Tool mở hồ sơ đang đóng thì không giữ).
     if(keep!=null&&(tabs||[]).some(t=>t.id===keep&&t.windowId===markerWin)){
       await chrome.tabs.update(keep,{active:true});
       const rest=(tabs||[]).filter(t=>t.id!==keep).map(t=>t.id);
       if(rest.length)await chrome.tabs.remove(rest);
       await chrome.tabs.reload(keep);
       return;
     }
     await chrome.tabs.update(markerTabId,{url:'https://www.facebook.com/?ref=automkt-tamlag',active:true});
     const others=(tabs||[]).filter(t=>t.id!==markerTabId).map(t=>t.id);
     if(others.length)await chrome.tabs.remove(others);
   }catch(_){}
 }
 /* 6.5.5: TẢI LẠI THỦ CÔNG hồ sơ ĐANG MỞ — tool chuyển thẻ Tiện ích sang facebook.com/robots.txt?ref=automkt-tamlag&armkt_tidy=<mã>.
  * Tiện ích giữ thẻ Facebook đang dùng, mở thẻ xác nhận "AutoRMKT-RELOAD-OK <mã>" cho tool đọc tiêu đề, 3 giây sau đóng mọi thẻ khác
  * và F5 thẻ đó (không có thẻ Facebook: dùng chính thẻ có mã, chuyển về Facebook). Mỗi mã chỉ xử lý 1 lần. */
 /* 3.0.1: dọn thẻ khi Tool MỞ HỒ SƠ (&armkt_quiet=1) chỉ khi trình duyệt VỪA KHỞI ĐỘNG hồ sơ (runtime.onStartup ≤ 2 phút).
  * Hồ sơ đang chạy sẵn mà Tool nhận nhầm là đang đóng → KHÔNG đóng thẻ nào (thẻ đang gửi tin giữ nguyên), chỉ bỏ thẻ có mã. */
 const START_KEY='armkt_browser_start_v1';let browserStartAt=0;
 try{chrome.runtime.onStartup.addListener(()=>{browserStartAt=Date.now();try{chrome.storage.session?.set({[START_KEY]:browserStartAt});}catch(_){}});}catch(_){}
 async function freshBrowser(){
   for(let i=0;i<12;i++){
     let at=browserStartAt;
     if(!at){try{at=Number((await chrome.storage.session?.get(START_KEY))?.[START_KEY])||0;}catch(_){}}
     if(at)return Date.now()-at<120000;
     await new Promise(r=>setTimeout(r,250));
   }
   return false;
 }
 const TIDY_KEY='armkt_reload_tidy_v1',tidyRe=/[?&]armkt_tidy=([a-f0-9]{32})(?:[&#]|$)/;
 let tidyFlight=false;
 async function checkTidy(tab){
   const m=tidyRe.exec(String(tab?.pendingUrl||tab?.url||''));
   if(!m||tidyFlight)return;
   tidyFlight=true;
   try{
     const id=m[1];
     if(((await chrome.storage.local.get(TIDY_KEY))[TIDY_KEY]||{}).id===id)return;
     await chrome.storage.local.set({[TIDY_KEY]:{id,at:Date.now()}});
     // 6.7.9: &armkt_keep=self (TẮT PHÁT VIDEO của tool) — giữ CHÍNH thẻ có mã, chuyển về facebook.com/?ref=automkt-tamlag, đóng mọi thẻ khác; không F5 thẻ nào.
     const keepSelf=/[?&]armkt_keep=self(?:[&#]|$)/.test(String(tab?.pendingUrl||tab?.url||''));
     const keep=keepSelf?null:await pickKeepTab(tab.id);
     // 3.0.0: &armkt_quiet=1 (Tool MỞ HỒ SƠ đang đóng) — không có gì được tải lại nên không mở thẻ xác nhận "đã tải lại tiện ích":
     // dọn ngay (giữ chính thẻ có mã), rồi sau 3 giây quét thêm 1 lần các thẻ Chrome khôi phục muộn. Không có dấu: như cũ.
     const quiet=keepSelf&&/[?&]armkt_quiet=1(?:[&#]|$)/.test(String(tab?.pendingUrl||tab?.url||''));
     if(quiet&&!(await freshBrowser())){
       const rest=(await chrome.tabs.query({})).filter(t=>t.id!==tab.id);
       if(rest.length)await chrome.tabs.remove(tab.id).catch(()=>{});
       else await chrome.tabs.update(tab.id,{url:'https://www.facebook.com/?ref=automkt-tamlag',active:true});
       return;
     }
     if(quiet){
       await chrome.tabs.update(tab.id,{url:'https://www.facebook.com/?ref=automkt-tamlag',active:true});
       for(let pass=0;pass<2;pass++){
         if(pass)await new Promise(r=>setTimeout(r,3000));
         const rest=(await chrome.tabs.query({})).filter(t=>t.id!==tab.id).map(t=>t.id);
         if(rest.length)await chrome.tabs.remove(rest).catch(()=>{});
       }
       return;
     }
     await chrome.tabs.create({windowId:tab.windowId,url:chrome.runtime.getURL('reloaded.html#'+id),active:true});
     await new Promise(r=>setTimeout(r,3000));
     const all=await chrome.tabs.query({});
     const keepId=!keepSelf&&keep!=null&&all.some(t=>t.id===keep)?keep:tab.id;
     await chrome.tabs.update(keepId,keepId===tab.id?{url:'https://www.facebook.com/?ref=automkt-tamlag',active:true}:{active:true});
     const others=all.filter(t=>t.id!==keepId).map(t=>t.id);
     if(others.length)await chrome.tabs.remove(others);
     if(keepId!==tab.id)await chrome.tabs.reload(keepId);
   }catch(_){}finally{tidyFlight=false;}
 }
 /* 2.7.6: có thẻ Facebook nào đang làm lệnh QUÉT RANDOM / GỬI RANDOM từ web không (thẻ không trả lời / lỗi = không bận, để mã tải lại của
  * TẢI LẠI TẤT CẢ lúc hồ sơ vừa mở vẫn chạy ngay). */
 function webCommandProbe(){try{return Object.values(window.__armktWebCommandBusy||{}).some(t=>Date.now()-t<600000);}catch(_){return false;}}
 async function webCommandBusy(){
   try{
     const tabs=(await chrome.tabs.query({url:['https://*.facebook.com/*','https://facebook.com/*']})).filter(t=>!t.discarded);
     const found=await Promise.all(tabs.map(async t=>{let timer;try{return await Promise.race([(async()=>{
       const v=chrome.scripting?.executeScript?await chrome.scripting.executeScript({target:{tabId:t.id},func:webCommandProbe}):await chrome.tabs.executeScript(t.id,{code:'('+webCommandProbe.toString()+')()'});
       return (v?.[0]?.result??v?.[0])===true;})(),new Promise(res=>{timer=setTimeout(()=>res(false),1500);})]);}catch(_){return false;}finally{clearTimeout(timer);}}));
     return found.some(Boolean);
   }catch(_){return false;}
 }
 async function checkMarker(tab){
   const m=markRe.exec(String(tab?.pendingUrl||tab?.url||''));
   if(!m||markFlight)return;
   markFlight=true;
   try{
     const id=m[1],st=(await chrome.storage.local.get(MARK_KEY))[MARK_KEY]||null;
     if(st&&st.id===id){
       if(!st.confirmed){
         st.confirmed=true;st.confirmedAt=Date.now();await chrome.storage.local.set({[MARK_KEY]:st});
         await chrome.tabs.create({windowId:tab.windowId,url:chrome.runtime.getURL('reloaded.html#'+id),active:true});
         cleanAfterConfirm(tab.id);
       }
       return;
     }
     /* 2.7.6: thẻ Facebook đang làm lệnh QUÉT RANDOM / GỬI RANDOM từ web (từ lúc nhận lệnh tới khi bắt đầu quét / gửi) → KHÔNG tải lại
      * theo mã (trước đây tải lại ngay, giết đúng lệnh vừa nhận nên web chờ mãi). Ghi mã là đã bỏ qua để không tải lại muộn; đóng thẻ có mã
      * nếu cửa sổ còn thẻ khác. Tool không thấy xác nhận trong 25 giây thì giữ nguyên cửa sổ đang dùng. */
     if(await webCommandBusy()){
       await chrome.storage.local.set({[MARK_KEY]:{id,at:Date.now(),confirmed:true,skipped:'web_command',tabId:tab.id,windowId:tab.windowId}});
       try{const same=(await chrome.tabs.query({windowId:tab.windowId})).filter(t=>t.id!==tab.id);if(same.length)await chrome.tabs.remove(tab.id);}catch(_){}
       return;
     }
     // 5.5.2: nhớ THẺ chứa mã (Facebook có thể xóa tham số armkt_reload khỏi địa chỉ trong lúc tiện ích khởi động lại).
     // 2.1.0: ghi bản đang chạy (thẻ xác nhận so bản mới / cũ); Firefox: hỏi bản mới trước để tải lại là lên bản mới luôn.
     let from='';try{from=String(chrome.runtime.getManifest()?.version||'');}catch(_){}
     await chrome.storage.local.set({[MARK_KEY]:{id,at:Date.now(),confirmed:false,tabId:tab.id,windowId:tab.windowId,from}});
     try{await globalThis.ArmktBuildCheck?.firefoxUpdateCheck?.();}catch(_){}
     await chrome.storage.local.set({armkt_planned_reload_v1:{at:Date.now()}}).catch(()=>{}); // 2.6.8
     chrome.runtime.reload();
   }catch(_){}finally{markFlight=false;}
 }
 try{
   chrome.tabs.onUpdated.addListener((id,info,tab)=>{if(info.url||info.status==='loading'){checkMarker(tab);checkTidy(tab);}});
   chrome.tabs.onCreated.addListener(tab=>{checkMarker(tab);});
   Promise.resolve(chrome.tabs.query({})).then(tabs=>{(tabs||[]).forEach(tab=>{checkMarker(tab);checkTidy(tab);});}).catch(()=>{});
   // 5.5.2: vừa khởi động lại vì mã tải lại mà địa chỉ thẻ đã mất mã → vẫn xác nhận theo THẺ đã nhớ (trong 2 phút).
   (async()=>{
     try{
       await new Promise(r=>setTimeout(r,1500));
       const st=(await chrome.storage.local.get(MARK_KEY))[MARK_KEY]||null;
       if(!st||st.confirmed||!st.id||Date.now()-Number(st.at||0)>120000||markFlight)return;
       let tab=null;
       if(Number.isInteger(st.tabId)){try{tab=await chrome.tabs.get(st.tabId);}catch(_){}}
       if(!tab)return;
       markFlight=true;
       try{
         const fresh=(await chrome.storage.local.get(MARK_KEY))[MARK_KEY]||null;
         if(!fresh||fresh.confirmed||fresh.id!==st.id)return;
         fresh.confirmed=true;fresh.confirmedAt=Date.now();await chrome.storage.local.set({[MARK_KEY]:fresh});
         await chrome.tabs.create({windowId:tab.windowId,url:chrome.runtime.getURL('reloaded.html#'+st.id),active:true});
         cleanAfterConfirm(tab.id);
       }finally{markFlight=false;}
     }catch(_){}
   })();
 }catch(_){}
})();
