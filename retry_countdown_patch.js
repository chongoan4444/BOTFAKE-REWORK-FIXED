/* 2.5.9: Đếm ngược cục bộ theo deadline THỰC của các luồng thử lại.
 * Chỉ đọc storage ban đầu + onChanged. Tick 1 giây chỉ cập nhật chữ, không gọi PHP/runtime.
 * Không tạo retry, đổi lịch hoặc tự tiếp tục các trường hợp đã dừng thủ công.
 */
(() => {
  'use strict';
  if (window.__armktRetryCountdownV1) return;
  const CAMPAIGN='armkt_bg_campaign_state_v2', LOGIN='armkt_auto_login_recovery_v1';
  const TAKE='armkt_random_take_request_v2', PENDING='armkt_random_start_pending_v1', RATE='armkt_rate_limit_recovery_pending_v1';
  const PROFILE='armkt_chrome_profile_name', IMGN='armkt_image_error_notice_v1';
  const keys=[CAMPAIGN,LOGIN,TAKE,PENDING,RATE,PROFILE,IMGN], cache={}, changed=new Set();
  let timer=null,disposed=false,rateWait=null;
  function seconds(at,now) { return Math.max(0,Math.ceil((Number(at)-now)/1000)); }
  // 6.9.2: từ 60 giây trở lên hiện mm:ss.
  /* 2.4.2: thời gian khóa GỬI RANDOM hiện dạng giờ/phút (trước đây 250:05 dễ nhầm là giờ trong ngày). */
  /* 2.2.1: đếm ngược dạng xx:xx:xx */
  function fmtLock(left) { left=Math.max(0,Math.ceil(left)); const p2=n=>String(n).padStart(2,'0'); return p2(Math.floor(left/3600))+':'+p2(Math.floor(left%3600/60))+':'+p2(left%60); }
  function hmOf(ts) { const d=new Date(Number(ts)); return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'); }
  function fmtWait(left) { return fmtLock(left); }
  function items(data,now=Date.now(),rate=rateWait) {
    const out=[], c=data[CAMPAIGN], r=data[LOGIN], take=data[TAKE], pending=data[PENDING];
    function add(id,label,at,wait='Đã đến hạn • Đang chờ tiến trình kiểm tra để thử lại…',step=false) {
      if (!(Number(at)>0)) return;
      const left=seconds(at,now);
      const head=step&&label==='BƯỚC ĐĂNG NHẬP'?'':label.charAt(0)+label.slice(1).toLocaleLowerCase('vi')+' • ';
      out.push({id,label,at:Number(at),seconds:left,text:label+' • '+(left>0?(step?'Còn '+fmtWait(left)+' đến bước tiếp theo':'Tự thử lại sau '+fmtWait(left)):wait),
        compact:head+(left>0?(step?'Bước tiếp theo sau '+fmtWait(left):'Tự thử lại sau '+fmtWait(left)):'Đang chờ kiểm tra để thử lại…')});
    }
    if(c?.status==='paused') {
      if(c.pauseReason==='network_error')add('network','KẾT NỐI / XÁC NHẬN SẢN PHẨM',c.dueAt);
      if(c.pauseReason==='facebook_session' && c.loginReturnStatus==='retry_wait')add('login_return','TRẢ KHÁCH / XÁC NHẬN BIÊN NHẬN',c.loginReturnRetryAt);
      if(c.pauseReason==='facebook_rate_limit' && c.rateLimitReturnStatus==='failed')
        add('rate_return','TRẢ KHÁCH KHI FACEBOOK GIỚI HẠN',c.rateLimitReturnRetryAt);
      // 6.9.6: đang trả khách thì nói rõ lần thử; quá 90 giây không có phản hồi = lượt bị gián đoạn, tiện ích tự thử lại.
      if(c.pauseReason==='facebook_rate_limit' && c.rateLimitReturnStatus==='pushing') {
        const left=seconds(c.rateLimitReturnRetryAt,now), last=Math.max(Number(c.rateLimitReturnStartedAt)||0,Number(c.rateLimitReturnTouchAt)||0);
        const n=Math.max(1,Number(c.rateLimitReturnAttempt)||1), stale=last>0&&now-last>=90000;
        const body=left>0?'Thử lại lần '+(n+1)+'/4 sau '+fmtWait(left):(stale?'Lượt trả khách bị gián đoạn • tiện ích đang tự thử lại':'Đang trả khách chưa gửi về server (lần '+n+'/4)…');
        out.push({id:'rate_return',label:'TRẢ KHÁCH KHI FACEBOOK GIỚI HẠN',at:Number(c.rateLimitReturnRetryAt)||now,seconds:left,
          text:'TRẢ KHÁCH KHI FACEBOOK GIỚI HẠN • '+body,compact:'Trả khách khi Facebook giới hạn • '+body});
      }
      // 6.9.2: hiện lý do server chưa nhận khách thay vì chỉ có đồng hồ lặp lại.
      const rr=out[out.length-1], why=String(c.rateLimitReturnError||'').trim();
      if(rr&&rr.id==='rate_return'&&why&&c.rateLimitReturnStatus==='failed')rr.text+='\nLý do: '+why;
    }
    const loginActive=r&&!['done','blocked','stopped'].includes(r.stage);
    if(loginActive) {
      let label='BƯỚC ĐĂNG NHẬP',at=r.until,step=true;
      if(r.stage==='login_retry'){label='THỬ LẠI ĐĂNG NHẬP';step=false;}
      else if(r.stage==='prepare'){label='KIỂM TRA BÀN GIAO KHÁCH';step=false;}
      else if(r.stage==='wait_ui' && r.localResume===true && Number(r.localResumeRetryAt)>0){label='KHÔI PHỤC KHÁCH CHƯA GỬI';at=r.localResumeRetryAt;step=false;}
      else if(r.stage==='wait_ui' && Number(r.randomRetryAt)>0){label='GỬI RANDOM SAU ĐĂNG NHẬP';at=r.randomRetryAt;step=false;}
      if(['prepare','opening_rmkt','wait_ui','login_retry','continue','password','dismiss'].includes(r.stage))add('login',label,at,undefined,step);
    }
    // Pending launch ưu tiên hơn ticket lấy khách; không hiện hai đồng hồ cho cùng lượt.
    const sending=c&&['running','preparing','paused'].includes(c.status);
    // 6.9.6: kết quả LỖI GỬI ẢNH gần nhất ở PHẦN 1: đã trả khách, lệnh đóng hồ sơ, thời gian khóa GỬI RANDOM bấm tay.
    const ni=data[IMGN];
    // 2.0.1: bỏ dải "LỖI GỬI ẢNH lúc … • Hồ sơ đã đóng…" ở PHẦN 1 — trùng với thẻ "Đã dừng lúc … vì LỖI ẢNH" ngay bên dưới.
    if(false && !sending && ni && Number(ni.at)>0 && now-Number(ni.at)<6*3600000) {
      const hm=new Date(Number(ni.at)), t=String(hm.getHours()).padStart(2,'0')+':'+String(hm.getMinutes()).padStart(2,'0');
      const closeText={queued:'Đã gửi lệnh đóng hồ sơ cho Tool (Tool cần đang CHẠY SERVER)',
        disabled:'Không đóng hồ sơ: cài đặt ĐÓNG HỒ SƠ KHI LỖI GỬI ẢNH của sản phẩm đang tắt',
        retrying:'Chưa gửi được lệnh đóng hồ sơ • đang thử lại (lần '+(Number(ni.closeAttempt)||1)+'/3)',
        failed:'Không gửi được lệnh đóng hồ sơ'+(ni.closeMessage?': '+ni.closeMessage:'')+' • kiểm tra Tool trên máy',
        skipped:'Chưa đóng hồ sơ'+(ni.closeMessage?' ('+ni.closeMessage+')':'')}[ni.close]||'';
      const back=ni.unresolved?'Server chưa nhận lại khách, khách vẫn giữ trong hồ sơ':'Đã trả '+(Number(ni.returned)||0)+' khách về server';
      const lockLeft=seconds(ni.cooldownUntil,now);
      if(lockLeft>0||(now-Number(ni.at)<30*60000)) out.push({id:'image_notice',label:'LỖI GỬI ẢNH',at:Number(ni.cooldownUntil)||Number(ni.at),seconds:lockLeft,
        text:'LỖI GỬI ẢNH lúc '+t+' • '+back+(closeText?' • '+closeText:'')+(lockLeft>0?'\nGỬI RANDOM bấm tay mở lại sau '+fmtLock(lockLeft)+' (lúc '+hmOf(ni.cooldownUntil)+') • lệnh từ web vẫn chạy':''),
        compact:'Lỗi gửi ảnh lúc '+t+(lockLeft>0?' • GỬI RANDOM mở lại lúc '+hmOf(ni.cooldownUntil):'')});
    }
    const profile=String(data[PROFILE]||'').trim();
    if(!sending && !loginActive && profile && !/(?:^|\s)OUT$/i.test(profile)) {
      if(pending?.retryAt>0 && !pending.loginRecoveryId)add('random_launch','KHÔI PHỤC LƯỢT GỬI RANDOM',pending.retryAt);
      else if(take && take.status!=='blocked' && !take.ownerIncident && !take.result && take.retryAt>0)
        add('random_take','LẤY KHÁCH GỬI RANDOM',take.retryAt);
      else if(data[RATE] && rate && rate.taskId===String(data[RATE].id||''))
        add('rate_random','GỬI RANDOM PAGE KHÁC',rate.at);
    }
    return out;
  }
  function dispose() {
    if(disposed)return;disposed=true;clearInterval(timer);
    try{chrome.storage.onChanged.removeListener(storageChanged);}catch(_){}
    window.removeEventListener('armkt:rate-random-retry-countdown',rateChanged);
    document.querySelectorAll('[data-armkt-retry-countdowns]').forEach(el=>el.remove());
  }
  function alive(){if(disposed)return false;try{if(chrome.runtime.id)return true;}catch(_){}dispose();return false;}
  function paint(host,rows,id,compact=false) {
    let box=document.getElementById(id);
    if(!host || !rows.length){box?.remove();return;}
    if(!box&&compact){box=document.createElement('div');box.id=id;box.dataset.armktRetryCountdowns='1';box.className='armkt-login-progress-countdown';
      box.setAttribute('aria-label','Thời gian tự thử lại');const slot=host.querySelector('.armkt-login-progress-text');slot?slot.after(box):host.append(box);}
    if(!box){box=document.createElement('div');box.id=id;box.dataset.armktRetryCountdowns='1';
      box.style.cssText='margin:8px 0;padding:8px 10px;border:1px solid #f4ca64;border-radius:7px;background:#fffbeb;color:#854d0e;font-size:13px;line-height:1.5;white-space:pre-line;overflow-wrap:anywhere;';
      box.setAttribute('aria-label','Thời gian tự thử lại');host.prepend(box);}
    const text=rows.map(row=>compact?row.compact:row.text).join('\n');if(box.textContent!==text)box.textContent=text;
  }
  // 4.7.6: đồng hồ thử lại hiện trong vùng thông báo chung phía trên dòng tên Via / Link.
  function byId_zone(){return document.getElementById('armkt_notice_zone');}
  function render(){
    if(!alive())return;
    const rows=items(cache),modal=document.getElementById('myModalABC');
    paint(byId_zone()||modal?.querySelector('.modal-body')||modal,rows,'armkt_retry_countdown_summary');
    // Khi Facebook đang ở trang đăng nhập, dùng ngay panel tiến trình sẵn có.
    const panel=document.getElementById('armkt_login_recovery_progress');
    paint(panel,rows.filter(row=>row.id==='login'||row.id==='login_return'),'armkt_login_retry_countdown_summary',true);
  }
  function storageChanged(changes,area){if(area!=='local'||!alive())return;for(const key of keys)if(changes[key]){changed.add(key);cache[key]=changes[key].newValue;}render();}
  function rateChanged(event){rateWait=event?.detail||null;render();}
  window.__armktRetryCountdownV1={items,seconds,dispose};
  try {
    chrome.storage.onChanged.addListener(storageChanged);
    window.addEventListener('armkt:rate-random-retry-countdown',rateChanged);
    chrome.storage.local.get(keys).then(saved=>{if(!alive())return;for(const key of keys)if(!changed.has(key))cache[key]=saved[key];render();}).catch(()=>{});
    timer=setInterval(render,1000);
  }catch(_){dispose();}
})();
