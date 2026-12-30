/* 2.8.0: distinguish the active Facebook actor from the signed-in personal account.
 * A different actor can be a PAGE or an additional profile; do not label it PAGE
 * without an explicit Page type/flag. Zero managed PAGEs alone is never evidence.
 */
(() => {
  'use strict';
  const uid=value=>/^\d+$/.test(String(value||'').trim())?String(value).trim():'';
  function evaluate(input={}) {
    const data=input.currentUserData&&typeof input.currentUserData==='object'?input.currentUserData:{};
    const nested=data.actor&&typeof data.actor==='object'?data.actor:{};
    const accountId=uid(input.accountId)||uid(data.ACCOUNT_ID);
    const cookieActor=uid(input.actorCookieId);
    const candidates=[cookieActor,uid(data.ACTOR_ID),uid(data.actor_id),uid(nested.id),uid(data.USER_ID),uid(data.id)];
    const actorId=candidates.find(id=>id&&accountId&&id!==accountId)||candidates.find(Boolean)||accountId;
    const explicitPage=[data.IS_PAGE,data.is_page,data.isPage,data.IS_PAGE_ACCOUNT,nested.is_page].some(v=>v===true||v===1||v==='1') || [data.__typename,data.ACTOR_TYPE,data.actor_type,data.type,nested.__typename,nested.type,input.actorType].some(v=>String(v||'').toLowerCase()==='page');
    const switched=!!(accountId&&actorId&&accountId!==actorId);
    const blocked=explicitPage||switched;
    return {blocked,actorType:explicitPage?'page':switched?'alternate':accountId?'user':'unknown',accountId,actorId,
      reason:explicitPage?'explicit_page':switched?'actor_differs_from_account':'',
      message:explicitPage?'Bạn đang sử dụng Facebook với tư cách PAGE. Hãy chuyển về trang cá nhân chính rồi tải lại AutoRMKT. Hồ sơ và danh sách PAGE chưa được cập nhật lên server.':switched?'Facebook đang hoạt động bằng PAGE hoặc hồ sơ phụ khác tài khoản cá nhân chính. Hãy chuyển về trang cá nhân chính rồi tải lại AutoRMKT. Hồ sơ và danh sách PAGE chưa được cập nhật lên server.':''};
  }
  globalThis.__armktActorIdentityGuard={evaluate};

  /* 2.9.0 (cách B, người dùng chọn): vừa mở AutoRMKT mà Facebook đang dùng PAGE / hồ sơ phụ (cookie i_user khác c_user)
   * → tự chuyển về tài khoản cá nhân: nền xóa cookie i_user của facebook.com, trang tải lại rồi báo 1 dòng.
   * Mỗi thẻ tối đa 1 lần / 3 phút để không lặp; không chuyển được (không có i_user, Facebook vẫn báo PAGE) → giữ thông báo cũ. */
  const SWITCH='ARMKT_FB_SWITCH_PERSONAL_V1';
  const api=typeof chrome!=='undefined'?chrome:null;
  const NOTICE='armkt_actor_switch_notice_v1';
  if(api&&api.cookies&&typeof api.cookies.remove==='function'&&api.runtime&&api.runtime.onMessage){
    const call=(fn,arg)=>new Promise(resolve=>{try{fn.call(api.cookies,arg,value=>{void api.runtime.lastError;resolve(value);});}catch(_){resolve(null);}});
    /* Xóa cookie i_user (đang dùng PAGE / hồ sơ phụ) của facebook.com trong kho cookie storeId (bỏ trống = kho mặc định). Giữ c_user / xs. */
    async function switchPersonal(storeId){
      const store=storeId?{storeId}:{};
      const get=async name=>{const c=await call(api.cookies.get,Object.assign({url:'https://www.facebook.com/',name},store));return uid(c&&c.value);};
      const account=await get('c_user'),actor=await get('i_user');
      if(!account)return {ok:false,changed:false,reason:'logged_out'};
      if(!actor||actor===account)return {ok:false,changed:false,reason:'no_actor_cookie'};
      const list=(await call(api.cookies.getAll,Object.assign({name:'i_user'},store))||[]).filter(c=>/(^|\.)facebook\.com$/i.test(String(c.domain||'').replace(/^\./,'')));
      for(const c of list)await call(api.cookies.remove,{url:'https://'+String(c.domain||'').replace(/^\./,'')+(c.path||'/'),name:'i_user',storeId:c.storeId});
      const left=await get('i_user');
      return {ok:!left||left===account,changed:list.length>0,accountId:account,actorId:actor};
    }
    const noteSwitched=()=>{try{api.storage&&api.storage.local&&api.storage.local.set({[NOTICE]:{at:Date.now()}});}catch(_){}};
    /* 2.9.1: bấm biểu tượng tiện ích (background.js) gọi hàm này TRƯỚC khi mở / chuyển sang thẻ AutoRMKT. */
    globalThis.__armktFbSwitchPersonal=async storeId=>{try{const r=await switchPersonal(storeId);if(r.ok&&r.changed)noteSwitched();return r;}catch(error){return {ok:false,changed:false,reason:String(error&&error.message||error)};}};
    api.runtime.onMessage.addListener((message,sender,sendResponse)=>{
      if(!message||message.action!==SWITCH)return false;
      switchPersonal(sender&&sender.tab&&sender.tab.cookieStoreId||'').then(sendResponse,error=>sendResponse({ok:false,changed:false,reason:String(error&&error.message||error)}));
      return true;
    });
    /* 2.9.1: đang dùng PAGE thì Facebook đổi facebook.com/?ref=automkt-tamlag sang /professional_dashboard/ và làm MẤT ?ref → bảng AutoRMKT
     * không mở, bước kiểm tra lúc tải PAGE không bao giờ chạy. Vì vậy bắt ngay lúc thẻ BẮT ĐẦU mở địa chỉ AutoRMKT (Tool mở hồ sơ, tải lại thẻ,
     * mở thẻ mới): còn cookie i_user → xóa rồi mở lại đúng địa chỉ đó. Mỗi thẻ tối đa 1 lần / 3 phút (Facebook đặt lại i_user thì thôi, không lặp). */
    if(api.tabs&&api.tabs.onUpdated){
      const recent=new Map(),busy=new Set();
      const entryUrl=raw=>{try{const u=new URL(String(raw||''));return u.protocol==='https:'&&/^(www\.|web\.)?facebook\.com$/i.test(u.hostname)&&u.pathname==='/'&&u.searchParams.get('ref')==='automkt-tamlag'?u.href:'';}catch(_){return '';}};
      const watch=(tabId,raw,storeId)=>{
        const url=entryUrl(raw);
        if(!url||!Number.isInteger(tabId)||busy.has(tabId)||Date.now()-(recent.get(tabId)||0)<180000)return;
        busy.add(tabId);
        switchPersonal(storeId||'').then(r=>{
          if(!r.ok||!r.changed)return;
          recent.set(tabId,Date.now());noteSwitched();
          try{api.tabs.update(tabId,{url},()=>void api.runtime.lastError);}catch(_){}
        }).catch(()=>{}).finally(()=>busy.delete(tabId));
      };
      api.tabs.onUpdated.addListener((tabId,info,tab)=>{if(info&&(info.url||info.status==='loading'))watch(tabId,tab&&tab.pendingUrl||info.url||tab&&tab.url,tab&&tab.cookieStoreId);});
      if(api.tabs.onCreated)api.tabs.onCreated.addListener(tab=>{if(tab)watch(tab.id,tab.pendingUrl||tab.url,tab.cookieStoreId);});
      if(api.tabs.onRemoved)api.tabs.onRemoved.addListener(tabId=>{recent.delete(tabId);busy.delete(tabId);});
      /* Thẻ CÓ SẴN mở địa chỉ AutoRMKT (Tool mở hồ sơ, gõ địa chỉ, F5) rồi bị Facebook chuyển trang: Chrome chỉ báo địa chỉ cuối cho tabs.onUpdated
       * → nghe yêu cầu mở trang lúc gửi đi (webRequest chỉ để xem, không chặn / không sửa) để thấy đúng địa chỉ gốc ?ref=automkt-tamlag. */
      try{if(api.webRequest&&api.webRequest.onBeforeRequest)api.webRequest.onBeforeRequest.addListener(d=>{if(d&&d.tabId>=0)watch(d.tabId,d.url,d.cookieStoreId);},{urls:['https://www.facebook.com/*','https://facebook.com/*','https://web.facebook.com/*'],types:['main_frame']});}catch(_){}
    }
  } else if(typeof document!=='undefined'&&api&&api.runtime&&typeof api.runtime.sendMessage==='function'){
    const KEY='armkt_actor_switch_v1',WAIT=180000;let pending=false,fails=[],switchDismissed=false;
    const SWITCH_NOTE='Đã tự chuyển Facebook về tài khoản cá nhân';
    const START_BUTTONS='#armkt_unified_scan_button,#search_customer,#continue_search_customer,#btn_take_3000_customers,#btn_send_now_step_1,#btn_send_random_step_1,#btn_next_step,#btn_send_message';
    const read=()=>{try{return JSON.parse(sessionStorage.getItem(KEY)||'null');}catch(_){return null;}};
    const write=v=>{try{if(v)sessionStorage.setItem(KEY,JSON.stringify(v));else sessionStorage.removeItem(KEY);}catch(_){}};
    const failed=()=>{pending=false;const list=fails;fails=[];list.forEach(fn=>{try{fn();}catch(_){}});};
    /* true = đang / sẽ tự chuyển (không hiện popup); false = vừa thử trong 3 phút hoặc không gửi được → hiện thông báo cũ. */
    globalThis.__armktActorAutoSwitch=function(actor,onFail){
      if(typeof onFail==='function')fails.push(onFail);
      if(pending)return true;
      const last=read();
      if(last&&Date.now()-Number(last.at||0)<WAIT){if(last.done)write({at:last.at,done:false});fails=[];return false;}
      pending=true;write({at:Date.now(),done:false});
      try{api.runtime.sendMessage({action:SWITCH},result=>{
        void api.runtime.lastError;
        if(result&&result.ok&&result.changed){write({at:Date.now(),done:true});
          /* Bảng AutoRMKT chỉ tự mở ở địa chỉ ?ref=automkt-tamlag: giữ địa chỉ đó để tải lại xong bảng mở lại ngay. */
          try{if(new URL(location.href).searchParams.get('ref')==='automkt-tamlag')location.reload();else location.replace(location.origin+'/?ref=automkt-tamlag');}catch(_){}return;}
        failed();
      });}catch(_){fails=[];pending=false;return false;}
      return true;
    };
    document.addEventListener('armkt:pages-loaded',event=>{
      const d=event&&event.detail||{};
      if(d.error_code==='FACEBOOK_PAGE_ACTOR'||(d.actor_identity&&d.actor_identity.blocked)){globalThis.__armktActorAutoSwitch(d.actor_identity||null);return;}
      if(d.success===false)return;
      const show=()=>setTimeout(()=>{try{if(!switchDismissed&&document.getElementById('armkt_global_notification')&&typeof window.__armktShowInlineNotification==='function')window.__armktShowInlineNotification(SWITCH_NOTE+' (trước đó đang dùng PAGE / hồ sơ phụ). Tên via và danh sách PAGE đã tải lại.','success');}catch(_){}},300);
      /* Chỉ báo khi bảng AutoRMKT có ô thông báo (#armkt_global_notification); không có thì bỏ qua, tránh hộp alert của trình duyệt. */
      const last=read();
      if(last&&last.done){write(null);try{api.storage.local.remove(NOTICE);}catch(_){}show();return;}
      /* 2.9.1: nền đã chuyển lúc mở thẻ (bấm biểu tượng / Tool mở hồ sơ) → dấu ở storage, báo 1 lần trong 3 phút. */
      try{api.storage.local.get(NOTICE,res=>{void api.runtime.lastError;const n=res&&res[NOTICE];if(!n||Date.now()-Number(n.at||0)>WAIT)return;api.storage.local.remove(NOTICE);show();});}catch(_){}
    },true);
    /* 3.1.5: bấm QUÉT / GỬI (nút bắt đầu) → ẩn hẳn thông báo "Đã tự chuyển…": thẻ THÀNH CÔNG cũ không hiện lại sau DỪNG QUÉT,
     * QUÉT BỊ GIÁN ĐOẠN hay quét xong. Thông báo khác (lỗi, kết quả mới) không bị đụng tới. */
    window.addEventListener('click',event=>{
      const b=event.target&&event.target.closest&&event.target.closest(START_BUTTONS);if(!b)return;
      switchDismissed=true;
      try{const n=document.getElementById('armkt_global_notification');const t=n&&n.querySelector('span');
        if(n&&t&&String(t.textContent||'').indexOf(SWITCH_NOTE)===0){n.classList.add('d-none');n.classList.remove('armkt-nc-stale');n.removeAttribute('data-armkt-owner-step');}}catch(_){}
    },true);
  }
})();
