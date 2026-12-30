/* Scheduled maintenance is a transient server state, never a revoked activation.
 * 5.4.4 (web): maintenance_kind=pancake_sync = web làm việc đang ĐỒNG BỘ THẺ PANCAKE → cùng cơ chế (khóa, THU GỌN, 60 giây kiểm tra lại, xong tự chạy tiếp),
 * chỉ đổi chữ + màu xanh dương + biểu tượng thẻ (lớp data-armkt-maint-kind="pancake"). */
(() => {
 'use strict';
 if(globalThis.ArmktMaintenance)return;
 const worker=globalThis.__armktFirefoxBackground===true||typeof document==='undefined';
 const MESSAGE='ARMKT_MAINTENANCE_STATE_V1',GET_STATE='ARMKT_MAINTENANCE_GET_V1',CLEAR_STATE='ARMKT_MAINTENANCE_CLEAR_V1';let previousFocus=null;let state={active:false,until:0,message:'',kind:''},flight=false;
 /* 2.5.3: THU GỌN popup bảo trì để tự xử lý CHECK POINT / xác minh trên Facebook. Bảo trì chỉ khóa tiện ích, không khóa Facebook:
  * thu gọn = bỏ lớp phủ cả trang, popup thành 1 nhãn nhỏ góc dưới trái (bấm XEM để mở lại), chỉ chặn thao tác trên giao diện AutoRMKT.
  * Tự thu gọn khi đang ở trang checkpoint / đăng nhập / xác minh của Facebook hoặc tiện ích đang đánh dấu CHECK POINT.
  * Lựa chọn THU GỌN / XEM nhớ theo thẻ (sessionStorage) tới khi hết bảo trì. */
 const VIEW_KEY='armkt-maint-view-v1',CP_KEY='armkt_facebook_checkpoint_v1';
 const VERIFY_PATH=/^\/(checkpoint|two_step_verification|two_factor|login|recover|auth_platform|confirmemail|device-based)(?:[/?#.]|$)/i;
 const ADDON_UI='#myModalABC,#armkt_login_recovery_progress,[id^="armkt"],[class*="armkt"],[id^="fchat"],[class*="fchat"],[data-armkt]';
 let cpFlag=false,lastPath='';
 const view=v=>{try{if(v===undefined)return sessionStorage.getItem(VIEW_KEY)||'';if(v)sessionStorage.setItem(VIEW_KEY,v);else sessionStorage.removeItem(VIEW_KEY);}catch(_){}return '';};
 function collapsed(){
  const v=view();if(v==='collapsed')return true;if(v==='expanded')return false;
  let verify=false;try{verify=VERIFY_PATH.test(location.pathname);}catch(_){}
  return verify||cpFlag;
 }
 /* 3.1.0: popup / lớp phủ / nhãn bảo trì chỉ hiện ở thẻ AutoRMKT (URL ?ref=automkt-tamlag hoặc thẻ đang có giao diện AutoRMKT #myModalABC).
  * Thẻ Facebook thường không hiện gì; nếu có phần giao diện AutoRMKT thì vẫn khóa riêng phần đó (như lúc THU GỌN). */
 let lastEntry=false;
 function entry(){try{if(new URL(location.href).searchParams.get('ref')==='automkt-tamlag')return true;}catch(_){}return !!document.getElementById('myModalABC');}
 function quiet(){return !entry()||collapsed();}
 function setView(v){view(v);render();}
 function badge(){
  let b=document.getElementById('armkt-maintenance-badge');
  if(!b){b=document.createElement('button');b.type='button';b.id='armkt-maintenance-badge';b.setAttribute('data-armkt-maint-ui','');b.setAttribute('aria-label','Server đang bảo trì — bấm để xem');
   const i=document.createElement('span');i.className='armkt-maint-b-ic';i.textContent='⚙';const t=document.createElement('span');t.className='armkt-maint-b-t';const main=document.createElement('span');main.className='armkt-maint-b-m';main.textContent='SERVER BẢO TRÌ';const sub=document.createElement('span');sub.className='armkt-maint-b-s';sub.textContent=' · TIỆN ÍCH TẠM KHÓA';t.append(main,sub);const x=document.createElement('span');x.className='armkt-maint-b-x';x.textContent='XEM';
   b.append(i,t,x);b.addEventListener('click',()=>setView('expanded'));document.documentElement.append(b);}
  /* 5.4.4: nhãn thu gọn theo loại khóa. */
  const pk=state.kind==='pancake_sync';
  if(b.getAttribute('data-kind')!==(pk?'pancake':'')){
   if(pk)b.setAttribute('data-kind','pancake');else b.removeAttribute('data-kind');
   const m=b.querySelector('.armkt-maint-b-m');if(m)m.textContent=pk?'ĐỒNG BỘ THẺ PANCAKE':'SERVER BẢO TRÌ';
   const ic=b.querySelector('.armkt-maint-b-ic');if(ic){if(pk)ic.innerHTML=TAG_SVG;else ic.textContent='⚙';}
   b.setAttribute('aria-label',pk?'Đang đồng bộ thẻ Pancake — bấm để xem':'Server đang bảo trì — bấm để xem');
  }
  return b;
 }
 const TAG_SVG='<svg width="15" height="15" viewBox="0 0 14 14" aria-hidden="true"><path d="M12.3 7.7 7.7 12.3a1 1 0 0 1-1.4 0L1.8 7.8V1.8h6l4.5 4.5a1 1 0 0 1 0 1.4Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><circle cx="4.6" cy="4.6" r="1" fill="currentColor"/></svg>';
 function render(){
  if(worker)return;
  let box=document.getElementById('armkt-maintenance-notice');
  const pk=state.kind==='pancake_sync';
  if(box&&(box.getAttribute('data-armkt-maint-kind')||'')!==(pk?'pancake':'')){box.remove();box=null;} // 5.4.4: đổi loại khóa → dựng lại thẻ (màu / chữ)
  let overlay=document.getElementById('armkt-maintenance-overlay');
  try{lastPath=location.pathname;}catch(_){}
  lastEntry=entry();
  if(!state.active||!lastEntry||collapsed()){
   box?.remove();overlay?.remove();
   if(previousFocus?.isConnected)try{previousFocus.focus({preventScroll:true});}catch(_){}
   previousFocus=null;
   if(!state.active||!lastEntry){document.getElementById('armkt-maintenance-badge')?.remove();if(!state.active)view(null);return;}
   badge();return;
  }
  document.getElementById('armkt-maintenance-badge')?.remove();
  if(!overlay){overlay=document.createElement('div');overlay.id='armkt-maintenance-overlay';overlay.setAttribute('aria-hidden','true');document.documentElement.append(overlay);}
  if(!box){box=document.createElement('section');box.id='armkt-maintenance-notice';box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');box.setAttribute('aria-labelledby','armkt-maintenance-title');box.setAttribute('aria-describedby','armkt-maintenance-detail');box.setAttribute('aria-live','polite');box.tabIndex=-1;
   const icon=document.createElement('span');icon.className='armkt-maint-icon';icon.textContent='⚙';
   if(pk)box.setAttribute('data-armkt-maint-kind','pancake');
   const content=document.createElement('div');const title=document.createElement('strong');title.id='armkt-maintenance-title';title.textContent=pk?'ĐANG ĐỒNG BỘ THẺ PANCAKE':'SERVER ĐANG BẢO TRÌ';
   const detail=document.createElement('p');detail.id='armkt-maintenance-detail';detail.className='armkt-maint-detail';const note=document.createElement('small');note.textContent=pk?'Tiện ích tạm khóa GỬI / QUÉT trong lúc đồng bộ. Giữ nguyên dữ liệu và vị trí gửi; lệnh GỬI / QUÉT (kể cả TỰ ĐỘNG CHẠY TIẾP, lịch) được giữ lại. Tự kiểm tra lại mỗi 60 giây; xong tự mở khóa và chạy tiếp.':'Tiện ích đang tạm khóa thao tác. Giữ nguyên dữ liệu và vị trí gửi. Tự kiểm tra lại mỗi 30 giây; tự mở khóa khi hết bảo trì.';
   const actions=document.createElement('div');actions.className='armkt-maint-actions';const hide=document.createElement('button');hide.type='button';hide.className='armkt-maint-hide';hide.setAttribute('data-armkt-maint-ui','');hide.textContent='THU GỌN ĐỂ DÙNG FACEBOOK';hide.addEventListener('click',()=>setView('collapsed'));actions.append(hide);
   content.append(title,detail,note);box.append(icon,content,actions);document.documentElement.append(box);previousFocus=document.activeElement;box.focus({preventScroll:true});
  }
  let text=state.message||(pk?'Kho khách đang cập nhật thẻ Pancake.':'Hệ thống đang bảo trì. Vui lòng chờ.');
  if(state.until>0&&!/dự kiến/i.test(text))text+=' Dự kiến xong: '+new Date(state.until*1000).toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false,timeZone:'Asia/Ho_Chi_Minh'})+' '+new Date(state.until*1000).toLocaleDateString('vi-VN',{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'Asia/Ho_Chi_Minh'})+'.';
  box.querySelector('.armkt-maint-detail').textContent=text;
 }
 function set(next,broadcast=true){
  const was=state.active===true;const changed=JSON.stringify(next)!==JSON.stringify(state);state=next;render();if(state.active)schedule();
  /* 3.0.9: trang tự kiểm (status 200) thấy đã hết bảo trì / đồng bộ → báo nền xóa trạng thái cũ. Trước đây nền giữ "đang đồng bộ 15%"
   * tới khi chính nền hỏi lại máy chủ → F5 thẻ Facebook hiện lại popup cũ ~1 giây rồi mới tắt. broadcast=false (tin từ nền) không báo ngược. */
  if(!worker&&broadcast&&was&&!state.active)try{Promise.resolve(chrome.runtime.sendMessage({action:CLEAR_STATE})).catch(()=>{});}catch(_){}
  /* 2.0.5: báo cho trang biết bảo trì bật / tắt (commerce-license.js hiện lại giao diện AutoRMKT ngay khi hết bảo trì). */
  if(!worker&&changed)try{globalThis.dispatchEvent(new CustomEvent('armkt-maintenance-change',{detail:{active:!!state.active}}));}catch(_){}
  if(worker&&broadcast&&changed&&chrome.tabs?.query){
   Promise.resolve(chrome.tabs.query({url:['https://*.facebook.com/*','https://facebook.com/*','https://*.instagram.com/*']})).then(tabs=>Promise.all(tabs.map(tab=>Promise.resolve(chrome.tabs.sendMessage(tab.id,{action:MESSAGE,state})).catch(()=>{})))).catch(()=>{});
  }
 }
 /* 3.1.0: đang khóa thì nền và từng thẻ tự hỏi lại máy chủ: bảo trì / cập nhật mỗi 30 giây (máy chủ báo Retry-After 30), đồng bộ Pancake giữ 60 giây
  * (trước: chỉ thẻ hỏi, 60 giây).
  * Máy chủ đã trả lời mà không phải bảo trì / lỗi mạng (kể cả lỗi quyền, hết hạn, hạ gói) = hết bảo trì → mở khóa ngay.
  * Trước đây chỉ mở khi status thành công: lỗi quyền làm popup kẹt mãi, nền kẹt "đang bảo trì" thì bỏ qua lệnh từ web làm việc. */
 let recheckTimer=0;
 const answered=e=>e?.maintenance!==true&&e?.transient!==true&&(Number(e?.httpStatus)>0||!!e?.errorCode||e?.armktAccountDeleted===true);
 function schedule(){if(recheckTimer||!state.active)return;recheckTimer=setTimeout(()=>{recheckTimer=0;recheck().finally(schedule);},state.kind==='pancake_sync'?60000:30000);}
 async function recheck(){
  if(!state.active||flight||!globalThis.ArmktCommerce?.api)return;flight=true;
  try{const result=await globalThis.ArmktCommerce.api('status');observe(result,200,true);}
  catch(e){if(state.active&&answered(e))set({active:false,until:0,message:'',kind:''});}
  finally{flight=false;}
 }
 function observe(result,status,checked=false){
  if(status===503&&result?.maintenance===true)set({active:true,until:Number(result.until)||0,message:String(result.message||'Server đang bảo trì.'),kind:String(result.maintenance_kind||'').slice(0,40)});
  else if(state.active&&checked&&status===200&&result?.ok===true)set({active:false,until:0,message:'',kind:''});
 }
 globalThis.ArmktMaintenance={observe,active:()=>state.active,kind:()=>state.active?String(state.kind||''):''};
 if(chrome.runtime?.onMessage)chrome.runtime.onMessage.addListener((m,sender,reply)=>{
  if(sender.id!==chrome.runtime.id)return false;
  if(worker&&m?.action===GET_STATE){reply(state);return false;}
  if(worker&&m?.action===CLEAR_STATE){if(state.active)set({active:false,until:0,message:'',kind:''});return false;} // 3.0.9: trang đã thấy status 200
  if(m?.action===MESSAGE&&!worker&&typeof m.state?.active==='boolean')set({active:m.state.active,until:Number(m.state.until)||0,message:String(m.state.message||''),kind:String(m.state.kind||'')},false);
  return false;
 });
 const originalFetch=globalThis.fetch.bind(globalThis);
 globalThis.fetch=async function(input,init){
  const response=await originalFetch(input,init);
  try {const u=new URL(typeof input==='string'?input:input.url);if((response.status===503||state.active&&response.status===200)&&u.protocol==='https:'&&(u.hostname==='autormkt.com'||u.hostname==='autormkt.click'||u.hostname.endsWith('.autormkt.click'))&&String(response.headers.get('Content-Type')).includes('application/json'))observe(await response.clone().json(),response.status,/\/(?:api|commerce-api)\.php$/.test(u.pathname)&&u.searchParams.get('action')==='status');}catch(_){}
  return response;
 };
 if(!worker){
  // Capture runs before addon handlers: block pointer, keyboard shortcuts, text editing,
  // drag/drop and form submit without altering any control's own disabled state or value.
  // <html>/<body> có thể mang lớp armkt-* (armkt-idle-open…) → chỉ xét từ phần tử được bấm lên tới dưới <body>.
  function addonUi(t){for(let n=t;n&&n!==document.body&&n!==document.documentElement;n=n.parentElement){try{if(n.matches(ADDON_UI))return true;}catch(_){return false;}}return false;}
  function blockInteraction(event){
   if(!state.active)return;
   const t=event.target&&event.target.nodeType===1?event.target:event.target?.parentElement;
   if(t?.closest?.('[data-armkt-maint-ui]'))return; // nút THU GỌN / nhãn XEM của chính popup bảo trì
   /* 3.2.0: cửa sổ quá thấp → lăn chuột / vuốt được trong phần chữ của chính popup; đã tới đầu / cuối thì chặn như cũ (không cuộn trang phía sau). */
   if(/^(?:wheel|touch)/.test(event.type)){const b=t?.closest?.('#armkt-maintenance-notice .ask-b'),du=b?b.scrollHeight-b.clientHeight:0;if(du>1&&(event.type!=='wheel'||(event.deltaY<0?b.scrollTop>0:b.scrollTop<du-1))){event.stopImmediatePropagation();return;}}
   // Thu gọn: Facebook dùng bình thường (gỡ CHECK POINT…); chỉ giao diện AutoRMKT vẫn khóa (trừ nút ẨN TIỆN ÍCH).
   if(quiet()&&!(addonUi(t)&&!t.closest('.armkt-hide-addon-button')))return;
   event.preventDefault();event.stopImmediatePropagation();
  }
  for(const type of ['click','dblclick','auxclick','contextmenu','pointerdown','pointerup','mousedown','mouseup','touchstart','touchend','keydown','keypress','keyup','beforeinput','paste','cut','drop','dragstart','submit','wheel'])
   globalThis.addEventListener(type,blockInteraction,{capture:true,passive:false});
  function keepMaintenanceFocus(event){
   if(!state.active||quiet())return;
   // Stop both native focus and focusin before Bootstrap/jQuery's modal trap.
   // Otherwise two dialogs can refocus each other recursively during a long pause.
   event.stopImmediatePropagation();
   const notice=document.getElementById('armkt-maintenance-notice');
   // 2.8.3: cửa sổ nhận focus thì event.target là window (không phải Node) → contains() ném TypeError; chỉ so khi là Node.
   const tg=event.target instanceof Node?event.target:null;
   if(notice&&!(tg&&notice.contains(tg))&&!notice.contains(document.activeElement))notice.focus({preventScroll:true});
  }
  globalThis.addEventListener('focus',keepMaintenanceFocus,true);
  globalThis.addEventListener('focusin',keepMaintenanceFocus,true);
  try{Promise.resolve(chrome.storage.local.get(CP_KEY)).then(d=>{cpFlag=!!(d&&d[CP_KEY]&&Number(d[CP_KEY].at));if(state.active)render();}).catch(()=>{});}catch(_){}
  try{chrome.storage.onChanged.addListener((ch,area)=>{if(area!=='local'||!ch[CP_KEY])return;const v=ch[CP_KEY].newValue;cpFlag=!!(v&&Number(v.at));if(state.active)render();});}catch(_){}
  setInterval(()=>{try{if(state.active&&(location.pathname!==lastPath||entry()!==lastEntry))render();}catch(_){}},2000); // Facebook đổi trang không tải lại / giao diện AutoRMKT vừa dựng
  // A newly opened tab must inherit maintenance even if the worker's state is unchanged.
  /* 3.0.9: thẻ mới nhận trạng thái khóa từ nền thì hỏi máy chủ trước (dùng chung lượt status của commerce-license.js), còn khóa mới hiện popup:
   * máy chủ còn khóa → 503 tự hiện popup với chữ mới nhất; đã hết khóa → không hiện, báo nền xóa; lỗi mạng → hiện trạng thái của nền như cũ. */
  async function inherit(current){
   for(let i=0;i<30&&!globalThis.ArmktCommerce?.api;i++)await new Promise(r=>setTimeout(r,100));
   if(!globalThis.ArmktCommerce?.api){set(current,false);return;}
   try{await globalThis.ArmktCommerce.api('status');if(!state.active)Promise.resolve(chrome.runtime.sendMessage({action:CLEAR_STATE})).catch(()=>{});}
   catch(e){if(!state.active&&e?.maintenance!==true&&e?.transient===true)set(current,false);else if(!state.active&&answered(e))Promise.resolve(chrome.runtime.sendMessage({action:CLEAR_STATE})).catch(()=>{});}
  }
  try{Promise.resolve(chrome.runtime.sendMessage({action:GET_STATE})).then(current=>{
   if(current?.active===true)inherit(current);
  }).catch(()=>{});}catch(_){}

 }
})();
