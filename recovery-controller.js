/* 4.4.11: retry safe server operations; cancellation is scoped and reasoned.
 * A normal entitlement refresh must never cancel a scan transition.
 * This controller never retries a Facebook send. */
(() => {
 'use strict';
 const transient=e=>e?.armktRetryable===true||e?.transient===true||e?.retryable===true||['AbortError','TimeoutError'].includes(e?.name)||e instanceof TypeError&&/fetch|network|load/i.test(String(e.message));
 const messages={
  user:'Bạn đã dừng chờ thao tác này. Bấm thử lại khi muốn tiếp tục.',
  context:'PAGE hoặc hồ sơ đã thay đổi. Đã dừng thao tác cũ để tránh xử lý nhầm dữ liệu.',
  identity:'Phiên kích hoạt hoặc hồ sơ đã thay đổi. Đã dừng thao tác cũ; kiểm tra hồ sơ rồi chủ động chạy lại.',
  access:'Quyền sử dụng cần được kiểm tra lại. Đã dừng thao tác; mở Tùy chọn tiện ích để xem hướng dẫn.',
  reload:'Tiện ích vừa được tải lại. Nhấn F5 để mở phiên mới và kiểm tra tiến độ.'
 };
 const cancelled=(reason='context')=>Object.assign(new Error(messages[reason]||messages.context),{armktCancelled:true,armktCancelReason:reason});
 const tasks=new Set(),listeners=new Set();
 function cancel(scope,reason='user'){
  for(const task of tasks)if(!scope||task.scope===scope){task.reason=reason;task.stopped=true;task.wake?.();}
  for(const listener of listeners)try{listener({scope:scope||null,reason});}catch(_){}
 }
 function error(response,data){const e=new Error(data?.message||'Server chưa phản hồi hợp lệ.');e.httpStatus=response.status;e.armktRetryable=[408,425,429].includes(response.status)||response.status>=500;e.errorCode=data?.error_code||data?.error||'';return e;}
 /* 5.3.9: dòng "Đang chờ server · Tự thử lại" kèm nguyên nhân lần lỗi trước (mã HTTP + gợi ý), nhìn là biết lỗi ở đâu. */
 const httpHints={408:'máy chủ chờ yêu cầu quá lâu',425:'máy chủ báo yêu cầu quá sớm',429:'bị giới hạn tần suất — quá nhiều yêu cầu',500:'lỗi PHP trên máy chủ',502:'cổng/proxy lỗi — Apache/PHP không trả lời đúng',503:'máy chủ quá tải hoặc tạm từ chối',504:'máy chủ xử lý quá lâu',520:'Cloudflare: máy chủ trả phản hồi lạ',521:'Cloudflare: Apache/XAMPP đang tắt hoặc từ chối kết nối',522:'Cloudflare: quá thời gian nối về máy chủ — mạng/tường lửa/máy ngủ',523:'Cloudflare: không tới được máy chủ',524:'Cloudflare: PHP xử lý quá 100 giây',530:'Cloudflare: không tìm thấy máy chủ gốc/Tunnel'};
 function describe(e){
  if(!e)return '';const status=Number(e.httpStatus)||0;
  /* 2.7.8: PAGES_BUSY không phải máy chủ quá tải — các PAGE còn lại đang bị hồ sơ khác quét/giữ chỗ; quá 5 phút liên tục (2.8.1) thì coi như HẾT PAGE. */
  if(e.errorCode==='PAGES_BUSY'){const mins=e.busySince>0?Math.floor(Math.max(0,Date.now()-e.busySince)/60000):0;return ' — Các PAGE còn lại đang được hồ sơ khác quét/giữ chỗ · đã chờ '+(mins<1?'dưới 1':mins)+' phút / tối đa 5 phút';}
  if(status)return ' (HTTP '+status+' – '+(httpHints[status]||(status>=500?'lỗi phía máy chủ':'máy chủ từ chối'))+')';
  if(['AbortError','TimeoutError'].includes(e.name))return ' (máy chủ phản hồi quá chậm)';
  if(e instanceof TypeError)return ' (không kết nối được máy chủ — mất mạng hoặc máy chủ tắt)';
  return '';
 }
 /* 3.1.8: mất mạng lúc quét = MỘT thẻ trong vùng thông báo, cùng kiểu thẻ quét: câu chính cho khách, mã lỗi ở dòng nhỏ. Trước đây là khung nổi
  * đè lên bảng và lặp với thẻ CHỜ KẾT NỐI (thẻ đó nay ẩn trong lúc chờ — script.js). */
 const lostWhat=e=>typeof navigator!=='undefined'&&navigator.onLine===false?'Internet':/^Facebook/.test(e?.armktDetail||'')?'Facebook':'máy chủ';
 function networkCard(scope,retry,stop){
  const zone=typeof document!=='undefined'&&document.getElementById('armkt_notice_zone');if(!zone)return null;
  const box=document.createElement('div'),scan=document.getElementById('armkt_scan_progress'),page=scope==='scan_network'&&scan?.__armktNc?.querySelector('.nc-pg'); /* __armktNc: thẻ quét do notice_cards_mau2.js dựng */
  box.className='armkt-nc k-warn is-c is-s';box.setAttribute('role','status');box.setAttribute('aria-live','polite');
  box.innerHTML='<div class="nc-r1"><span class="nc-pill">CHỜ KẾT NỐI</span><span class="nc-meta"></span></div>'+(page&&page.textContent.includes(window.__armktScanOutcome?.pageId)?page.outerHTML:'<div class="nc-pg"></div>')
   +'<div class="nc-r2 is-title"><span class="nc-ttl"></span><span class="nc-note nc-wrap"></span></div>'
   +'<div class="nc-side"><span class="nc-badge"><svg class="nc-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 8.5a15 15 0 0 1 20 0M5 12a10 10 0 0 1 14 0M8.5 15.5a5 5 0 0 1 7 0"/><path d="M12 19h.01"/></svg></span></div><div class="nc-acts"></div>';
  const img=box.querySelector('.nc-av img');if(img)img.onerror=()=>img.remove(); /* mất mạng nên ảnh PAGE có thể không tải được → còn chữ cái đầu */
  for(const [text,fn] of [['Thử kết nối lại',retry],['Dừng quét',stop]]){const b=document.createElement('button');b.type='button';b.className='nc-btn'+(fn===retry?' pri':'');b.textContent=text;b.style.cssText='pointer-events:auto!important;opacity:1!important;cursor:pointer!important';b.__armktRun=fn;box.lastChild.append(b);}
  if(scan?.parentNode===zone)scan.after(box);else zone.prepend(box);
  const full=document.getElementById('armkt-capacity-notice');if(full?.dataset.scope==='scan_start')full.remove();
  return box;
 }
 async function run(operation,options={}){
  const task={scope:options.scope||'default',stopped:false,reason:'context',wake:null};tasks.add(task);let attempt=0,box,label,statusShown=false; /* 2.6.5: câu đếm ngược chỉ hiện trong khung chờ, dòng trạng thái ghi ngắn 1 lần (không lặp 2 thông báo). */
  const valid=()=>!task.stopped&&(!options.valid||options.valid());
  const ensure=()=>{if(!valid())throw cancelled(task.stopped?task.reason:options.invalidReason||'context');};
  const stop=()=>{cancel(task.scope,'user');options.onStop?.();};
  try{
   for(;;){ensure();
    try{const result=await operation();ensure();return result;}
    catch(e){if(task.stopped||!valid())ensure();if(e?.armktCancelled||!transient(e))throw e;task.lastError=e;
     const seconds=(options.network?[5,10,20,30,60]:[15,30,60])[Math.min(attempt++,options.network?4:2)];const until=Date.now()+seconds*1000+Math.random()*1500;
     if(options.network&&(box=box||networkCard(options.scope,()=>task.wake?.(),stop))){
      const code=[e.errorCode,/HTTP \d+/.exec(e.armktDetail||e.message||'')?.[0]].filter(Boolean).join(' · '),count=Number(options.count?.()||0),note=box.querySelector('.nc-note');
      if(note){box.querySelector('.nc-meta').textContent=count?'Đã giữ '+count.toLocaleString('vi-VN')+' khách':'';note.textContent=code?'Mã lỗi: '+code:'';note.title=e.armktDetail||e.message||'';label=box.querySelector('.nc-ttl');}
     }
     if(typeof document!=='undefined'&&!box){
      box=document.createElement('div');box.className='armkt-recovery-box'+(options.network?' armkt-network-wait':'');box.setAttribute('role','status');box.setAttribute('aria-live','polite');
      if(options.network){const title=document.createElement('strong');title.className='armkt-network-title';title.textContent='ĐANG CHỜ KẾT NỐI ĐỂ QUÉT TIẾP';box.append(title);}
      label=document.createElement('span');box.append(label);
      /* 2.8.0: khung chờ server không còn nút THỬ LẠI NGAY / DỪNG CHỜ (tự thử lại theo đếm ngược); khung chờ mạng giữ nút. */
      if(options.network)for(const [text,fn] of [[options.network?'Thử kết nối lại':'Thử lại ngay',()=>task.wake?.()],[options.network?'Dừng quét':'Dừng chờ',stop]]){const b=document.createElement('button');b.type='button';b.textContent=text;b.addEventListener('click',fn);box.append(b);}
      const zone=!options.network&&document.getElementById('armkt_notice_zone');const host=options.host?.()||zone||document.getElementById('myModalABC')||document.body;if(host===zone)box.classList.add('armkt-recovery-in-zone');host.append(box);/* 4.8.4: thông báo chờ server (vd. Đang tải nội dung và ảnh PHP) nằm trong vùng thông báo phía trên tên Via / Link. */
      if(options.network)document.getElementById('armkt-capacity-notice')?.dataset.scope==='scan_start'&&document.getElementById('armkt-capacity-notice').remove();
     }
     await new Promise(resolve=>{let interval;const done=()=>{clearInterval(interval);task.wake=null;resolve();};task.wake=done;
      const tick=()=>{const left=Math.max(0,Math.ceil((until-Date.now())/1000));const text=options.network?'Mất kết nối '+lostWhat(task.lastError)+', đang thử lại lần '+attempt+' (sau\u00a0'+left+'\u00a0giây)':((options.label||'Đang chờ server')+describe(task.lastError)+' · Tự thử lại sau '+left+' giây. Đang giữ lượt xử lý để thử lại.');if(label)label.textContent=text;if(!label)options.status?.(text);else if(!statusShown){statusShown=true;options.status?.((options.label||'Đang chờ server')+'… (xem khung chờ)');}if(!left||!valid())done();};interval=setInterval(tick,1000);tick();});
    }
   }
  }finally{tasks.delete(task);box?.remove();}
 }
 const clean=v=>String(v||'').replace(/\s+/g,' ').trim();
 function storageChange(changes,area){
  if(area!=='local')return;
  const a=changes.armkt_commerce_activation_v1;
  if(a){const old=a.oldValue||{},next=a.newValue||{};
   // refreshed/grant/refreshAttempt are maintenance fields, not a new identity.
   if(next.blocked===true||next.accountDeleted===true)cancel(null,'access');
   else if(['token','device_id','workspace'].some(key=>clean(old[key])!==clean(next[key])))cancel(null,'identity');
  }
  const name=changes.armkt_chrome_profile_name;
  if(name&&clean(name.oldValue)!==clean(name.newValue))cancel(null,'identity');
 }
 globalThis.ArmktRecovery={busy:()=>tasks.size>0,run,error,transient,cancel,cancelled,onCancel:fn=>{listeners.add(fn);return()=>listeners.delete(fn);}};
 try{chrome.storage.onChanged.addListener(storageChange);}catch(_){}
 if(typeof window!=='undefined'){
  window.addEventListener('online',()=>{for(const task of tasks)task.wake?.();});
  /* 3.1.8: đang quét thì scan_interaction_lock_patch.js chặn mọi nút trong khung (nghe ở document); hai nút của thẻ chờ mạng vẫn phải bấm được → nghe trước, ở window. */
  for(const type of ['pointerdown','mousedown','touchstart','keydown','click'])window.addEventListener(type,e=>{const act=e.target?.closest?.('.armkt-nc button')?.__armktRun;if(!act)return;e.stopImmediatePropagation();if(type==='click')act();},true);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)for(const task of tasks)if(task.scope==='scan_network'||task.scope==='scan_start_network')task.wake?.();});
  window.addEventListener('armkt:extension-context-invalidated',()=>cancel(null,'reload'));
 }
})();
