(() => {
 'use strict';
 // Never enable the old PHP source, even after upgrading an existing profile.
 try{localStorage.setItem('armkt_step2_use_server_content_images','0');}catch(_){}
 window.__armktServerStep2ConfigActive=false;
 const ids=['armkt_server_customer_tools','armkt_server_customer_status','btn_push_customers_server','btn_take_3000_customers','btn_take_unsent_customers','btn_send_now_step_1','btn_send_random_step_1'];
 const premium=/^(GỬI RANDOM|LẤY KHÁCH TỪ SERVER|ĐẨY LÊN SERVER|LẤY TỪ SERVER|QUÉT RANDOM|TỰ ĐỘNG QUÉT TIẾP|TỰ ĐỘNG ĐĂNG NHẬP)/i;
 function apply(){
   for(const id of ids)document.getElementById(id)?.remove();
   for(const button of document.querySelectorAll('button,input[type="button"]')){
     const text=(button.textContent||button.value||'').replace(/\s+/g,' ').trim();
     if(premium.test(text)&&!button.closest('[data-armkt-full-lock]'))button.remove(); /* 2.2.3: giữ nút khóa bản Full (demo_full_lock.js) */
   }
   const messages=document.getElementById('messages');
   if(messages){messages.required=true;messages.placeholder='Nhập nội dung tin nhắn của bạn (bắt buộc)';}
 }

 /* 3.1.7: "Demo còn X / Y khách" cạnh số khách ở Bước 1 và dưới các ô số ở Bước 3. Chỉ hiện số máy chủ trả về, không tự trừ.
  * Bấm GỬI mà danh sách dài hơn số lượt còn lại → ghi thêm sẽ gửi bao nhiêu ("khách mới" vì khách đã tính lượt gửi lại không tốn lượt). */
 const num=value=>Number(value).toLocaleString('vi-VN');
 let askedAt=0,run={};
 function showDemoLeft(){
   const q=globalThis.ArmktCommerce?.demoQuota?.();
   const places={1:document.getElementById('armkt_df_tag')||document.getElementById('coutInbox'),3:document.getElementById('fchat_id_message_sent')?.parentElement};
   for(const step of ['1','3']){
     const place=places[step];let node=document.querySelector('[data-armkt-demo-left="'+step+'"]');
     if(!q||!place){node?.remove();continue;}
     if(!node){node=document.createElement(step==='1'?'span':'div');node.dataset.armktDemoLeft=step;const pill=document.createElement('span');pill.className='armkt-demo-left';node.append(pill,document.createTextNode(''));}
     if(place.nextElementSibling!==node)place.after(node);
     const pill=node.firstChild,text='Demo còn '+num(q.remaining)+' / '+num(q.quota)+' khách';
     const more=step==='3'&&run.left>0&&run.total>run.left?'Danh sách '+num(run.total)+' khách: sẽ gửi '+num(run.left)+' khách mới':'';
     if(pill.textContent!==text)pill.textContent=text;
     if(node.lastChild.data!==more)node.lastChild.data=more;
     pill.classList.toggle('is-out',!q.remaining);
   }
 }
 async function refreshDemoLeft(){askedAt=Date.now();try{await ArmktCommerce.requireUiAccess();}catch(_){}return globalThis.ArmktCommerce?.demoQuota?.()?.remaining;}
 if(!window.__armktDemoLeftReady){
   window.__armktDemoLeftReady=true;
   document.addEventListener('armkt_demo_quota_changed',showDemoLeft);
   document.addEventListener('click',event=>{
     if(!event.target.closest?.('#btn_send_message,#btn_continue_send_message_step_2'))return;
     const mine=run={};refreshDemoLeft().then(left=>{mine.left=left;showDemoLeft();});
   },true);
   chrome.runtime.onMessage.addListener(message=>{
     if(message?.action!=='ARMKT_BG_CAMPAIGN_EVENT_V2')return false;
     const type=message.eventType,ended=type==='done'||type==='paused';
     if(type==='started'&&!run.total)run.total=Number(message.state?.total)||0;
     if(type==='done'||(type==='paused'&&message.state?.pauseReason==='license'))run={};
     if(ended||(type==='result'&&Date.now()-askedAt>10000))refreshDemoLeft();
     showDemoLeft();return false;
   });
 }
 /* Ngoặc { } trộn chữ bị thiếu, thừa hoặc lồng nhau: nhãn vàng dưới ô nội dung, bấm GỬI TIN NHẮN thì hỏi lại. Cách đếm giống ô soạn trên web làm việc
  * (braceFault trong message-content-counter.js). Trả về chỗ lệch, '' là đủ ngoặc. */
 function braceFault(text){
   const t=String(text||''),re=/[{}]/g;let open=-1,at=-1,m;
   while(at<0&&(m=re.exec(t))){
     if(m[0]==='{'){if(open>=0)at=open;else open=m.index;}
     else if(open>=0)open=-1;
     else if(!/(^|\s)[:;=]-?$/.test(t.slice(Math.max(0,m.index-3),m.index))||/\S/.test(t.charAt(m.index+1)))at=m.index;
   }
   if(at<0)at=open;
   return at<0?'':'“'+(at>12?'…':'')+t.slice(Math.max(0,at-12),at+24).replace(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/g,'').replace(/\s+/g,' ').trim()+(at+24<t.length?'…':'')+'”';
 }
 function showBrace(){
   const box=document.getElementById('messages');let row=document.getElementById('armkt_demo_brace');
   if(!box||!braceFault(box.value)){row?.remove();return;}
   if(row)return;
   row=document.createElement('div');row.id='armkt_demo_brace';row.style.marginTop='6px';
   const pill=document.createElement('span');pill.className='armkt-demo-left is-out';pill.textContent='⚠ Ngoặc { } bị lệch';
   row.append(pill);box.after(row);
 }
 let braceAsk=null,braceOk=false;
 function closeBraceAsk(){braceAsk?.remove();braceAsk=null;document.getElementById('messages')?.focus();}
 function askBrace(button,fault){
   braceAsk?.remove();
   braceAsk=document.createElement('div');braceAsk.className='armkt-demo-lock-overlay';braceAsk.setAttribute('role','presentation');
   braceAsk.innerHTML='<div class="armkt-demo-lock-dialog" role="dialog" aria-modal="true" aria-labelledby="armkt_demo_brace_title"><div class="armkt-demo-lock-head"><h3 id="armkt_demo_brace_title">Ngoặc { } bị lệch, vẫn gửi?</h3></div>'
     +'<div class="armkt-demo-lock-body"><p></p></div><div class="armkt-demo-lock-acts"><button type="button" class="armkt-demo-lock-up">KHÔNG, SỬA LẠI</button><button type="button">VẪN GỬI</button></div></div>';
   braceAsk.querySelector('p').textContent='Chỗ '+fault+' có dấu ngoặc bị thiếu, thừa hoặc lồng nhau. Khách có thể nhận sai chữ hoặc thấy cả dấu ngoặc.';
   const [fix,send]=braceAsk.querySelectorAll('button');
   fix.addEventListener('click',closeBraceAsk);
   send.addEventListener('click',()=>{closeBraceAsk();braceOk=true;try{button.click();}finally{braceOk=false;}});
   (document.getElementById('myModalABC')||document.body).append(braceAsk);fix.focus();
 }
 if(!window.__armktDemoBraceReady){
   window.__armktDemoBraceReady=true;
   for(const type of ['input','change'])document.addEventListener(type,event=>{if(event.target?.id==='messages')showBrace();},true);
   window.addEventListener('click',event=>{ // trước mọi hàm khác đang nghe nút GỬI TIN NHẮN
     const button=event.target?.closest?.('#btn_send_message,#btn_continue_send_message_step_2'),fault=button&&!button.disabled&&!braceOk&&braceFault(document.getElementById('messages')?.value);
     if(!fault)return;
     event.preventDefault();event.stopImmediatePropagation();askBrace(button,fault);
   },true);
   window.addEventListener('keydown',event=>{if(braceAsk&&event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();closeBraceAsk();}},true);
 }
 let timer;new MutationObserver(()=>{clearTimeout(timer);timer=setTimeout(()=>{apply();showDemoLeft();showBrace();},150);}).observe(document.documentElement,{childList:true,subtree:true});apply();showDemoLeft();
})();
