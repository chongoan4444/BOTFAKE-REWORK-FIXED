/* 2.7.0: Phép đọc màn hình đăng nhập, không click, không dựa vào cookie cũ.
 * Loại trừ DOM AutoRMKT để tên/mật khẩu/nút thử lại của addon không tự kích hoạt.
 */
function armktFacebookLoginGateProbe() {
  const norm=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D').replace(/\s+/g,' ').trim().toLowerCase();
  const shown=e=>{
    if(!e || e.closest('#myModalABC,#armkt_login_recovery_progress,[hidden],[aria-hidden="true"]') || !e.getClientRects().length)return false;
    for(let n=e;n;n=n.parentElement){const css=getComputedStyle(n);if(css.display==='none'||css.visibility==='hidden')return false;}
    return true;
  };
  const nodes=selector=>Array.from(document.querySelectorAll(selector)).filter(shown);
  const path=location.pathname;
  // 5.4.6: nút "Bỏ qua" / "Skip" được kiểm tra ĐẦU TIÊN — có nút này thì KHÔNG coi là 2FA/CAPTCHA/xác minh (luồng đăng nhập sẽ bấm Bỏ qua).
  const skipNorm=['bo qua','skip'];
  const skipShown=nodes('button,[role="button"],input[type="submit"],input[type="button"],a,[role="link"],[tabindex],span,div').some(e=>{
    const t=[e.getAttribute('aria-label'),e.innerText,e.value].map(norm);
    if(!t.some(v=>skipNorm.includes(v)))return false;
    const c=e.closest('button,[role="button"],input[type="submit"],input[type="button"],a,[role="link"],[tabindex]')||e;
    return !c.disabled&&!c.closest('[aria-disabled="true"],[disabled],[inert]');
  });
  if(skipShown)return {kind:'skipPrompt',ready:document.readyState!=='loading',idleEntry:false};
  if(/\/(?:checkpoint|two_step_verification|challenge)(?:[/?]|$)/i.test(path) || nodes('input[autocomplete="one-time-code"],input[name="approvals_code"],input[name="captcha_response"],iframe[src*="captcha"],iframe[src*="recaptcha"],iframe[src*="hcaptcha"]').length)
    return {kind:'challenge',ready:document.readyState!=='loading'};
  const labels=e=>[e.getAttribute('aria-label'),e.innerText,e.textContent,e.value].map(norm);
  const buttons=nodes('button,[role="button"],a,[role="link"],input[type="submit"]');
  const has=names=>buttons.some(e=>labels(e).some(t=>names.includes(t)));
  const password=nodes('input[type="password"]').length>0;
  const continueButton=has(['tiep tuc','continue','continue as']);
  const switchProfile=has(['dung trang ca nhan khac','use another profile','dang nhap bang tai khoan khac','log into another account','use another account']);
  const loginForm=nodes('form[action*="login"],input[name="email"],input[name="pass"]').length>0;
  const loginPath=/\/(?:login|login.php)(?:[/?]|$)/i.test(path);
  const createAccount=has(['tao tai khoan moi','create new account']);
  const gate=(password&&(loginForm||loginPath||has(['dang nhap','log in','login']))) ||
    (continueButton&&(switchProfile||createAccount)) || (loginPath&&(loginForm||continueButton));
  const entry=new URL(location.href).searchParams.get('ref')==='automkt-tamlag';
  const step=document.getElementById('step_1_container'),list=document.getElementById('list_customer');
  const stepVisible=!!step&&step.getClientRects().length>0&&getComputedStyle(step).display!=='none'&&!step.classList.contains('d-none');
  // Chỉ tự mở lại khi bước 1 trống; không làm mất danh sách người dùng đang nhập.
  const idleEntry=entry&&!!document.getElementById('myModalABC')&&stepVisible&&!!list&&!String(list.value||'').trim();
  return {kind:gate?'loginGate':'other',ready:document.readyState!=='loading',idleEntry};
}

/* Đồng bộ luồng đăng nhập Auto Login Facebook TâmLAG 1.0.4; loại trừ giao diện AutoRMKT. */
// Hàm chạy trong isolated world; không đưa mật khẩu vào log hoặc postMessage.
function armktAutoLoginPageStep(action, password) {
  const norm=s=>(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[\u200b-\u200f\u2060\ufeff]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D').replace(/\s+/g,' ').trim().toLowerCase();
  const visible=e=>!!e && !e.closest('#myModalABC,#armkt_login_recovery_progress') && e.getClientRects().length>0 && getComputedStyle(e).visibility!=='hidden' && getComputedStyle(e).display!=='none';
  const all=(q,r=document)=>[...r.querySelectorAll(q)].filter(visible);
  const enabled=e=>!e.disabled&&!e.closest('[aria-disabled="true"],[disabled],[inert]');
  const buttons=r=>all('button,[role="button"],input[type="submit"]',r).filter(enabled);
  const labels=e=>[e.getAttribute('aria-label'),e.innerText,e.value,e.textContent,
    (e.getAttribute('aria-labelledby')||'').split(/\s+/).map(id=>document.getElementById(id)?.textContent||'').join(' ')];
  const matches=(e,names)=>labels(e).some(t=>names.includes(norm(t)));
  const find=(names,r=document)=>buttons(r).find(e=>matches(e,names));
  const findSkip=()=>{
    const selector='button,[role="button"],input[type="submit"],input[type="button"],a,[role="link"],[tabindex]';
    const direct=all(selector).find(e=>enabled(e)&&matches(e,['bo qua','skip']));
    if(direct)return direct;
    // Một số giao diện render chữ trong span/div và gắn sự kiện ở cha.
    for(const e of all('span,div')){
      if(!matches(e,['bo qua','skip']))continue;
      const candidate=e.closest(selector)||e;
      if(visible(candidate)&&enabled(candidate))return candidate;
    }
    return null;
  };
  const target=(e,kind)=>{
    e.scrollIntoView({block:'center',inline:'center',behavior:'instant'});
    const b=e.getBoundingClientRect(), x=b.left+b.width/2,y=b.top+b.height/2;
    const hit=document.elementFromPoint(x,y);
    if(!hit || !(e===hit||e.contains(hit)))return {kind:kind==='skipped'?'skipCovered':'covered'};
    return {kind,click:{x,y}};
  };
  const pw=all('input[type="password"]').find(enabled);
  const txt=norm(document.body?.innerText);
  const skip=findSkip(); // 5.4.6: luôn kiểm tra Bỏ qua đầu tiên (kể cả khi trang còn ô mật khẩu)
  // Ưu tiên xử lý nút Bỏ qua trước khi kiểm tra checkpoint, 2FA/CAPTCHA hoặc cảnh báo.
  if(skip){
    if(action==='inspect')return {kind:'skipPrompt'};
    if(action==='dismissAfterSkip')return {kind:'skipPending',dialog:true};
    if(action==='dismiss')return target(skip,'skipped');
    if(action==='continue'||action==='password')return {kind:'skipPrompt'};
  }
  // Khi không có Bỏ qua, giữ nguyên kiểm tra yêu cầu xác minh.
  const requiredChallenge=all('input[autocomplete="one-time-code"],input[name="approvals_code"],input[name="captcha_response"],iframe[src*="captcha"],iframe[src*="recaptcha"],iframe[src*="hcaptcha"]').length>0;
  // 2.3.5: "Xác nhận bạn là người thật" là CHECK POINT dù trang có nút Tiếp tục.
  const verificationPage=/\/checkpoint|\/two_step_verification|\/challenge/.test(location.pathname) || /nhap ma xac thuc|nhap ma bao mat|enter.*authentication code|xac thuc hai yeu to|xac nhan ban la nguoi that|confirm (that )?you'?re (a )?human/.test(txt);
  // Nút Bỏ qua do Facebook cung cấp có thể xuất hiện trên trang thông báo tùy chọn.
  // Không giải mã, không điền hay vượt qua bước xác minh bắt buộc.
  // v2.3.9: hộp thoại thông thường được bỏ qua khi đã đăng nhập; không vượt checkpoint/cảnh báo bảo mật.
  const securityWarning=all('[role="alert"],[role="dialog"],dialog,[aria-modal="true"],main h1,main h2').some(e=>/checkpoint|xac minh|bat thuong|tam khoa|tu dong|automated|suspended|verification|security check|temporarily blocked/.test(norm(e.textContent)));
  if(requiredChallenge || verificationPage || securityWarning)return {kind:'challenge'};
  const wrong=/mat khau.*khong (dung|chinh xac)|incorrect password|wrong password|sai mat khau/.test(txt);
  const auth=all('[role="navigation"] a[href*="/friends"],a[href*="/messages/t/"],[role="feed"],[aria-label="Tài khoản"],[aria-label="Account"]').length>0;
  if(wrong&&pw)return {kind:'wrong'};
  // 2.4.6: KHÔNG BAO GIỜ tự bấm "Tiếp tục" trên trang /checkpoint/ (bước xác minh của Facebook) — dừng như CHECK POINT.
  const checkpointPath=/^\/checkpoint(?:\/|$)/i.test(location.pathname);
  if(action==='continue') {
    if(pw)return {kind:'password'};
    if(auth)return {kind:'auth'};
    if(checkpointPath)return {kind:'challenge'};
    const b=find(['tiep tuc','continue']);
    if(b)return target(b,'clicked');
    return {kind:'waiting'};
  }
  if(action==='password') {
    if(auth&&!pw)return {kind:'auth'};
    if(!pw)return {kind:checkpointPath?'challenge':(find(['tiep tuc','continue'])?'retryContinue':'waiting')};
    // Chỉ tìm Đăng nhập trong popup/form chứa đúng ô mật khẩu.
    const root=pw.closest('[role="dialog"],dialog,form')||document;
    const b=find(['dang nhap','log in','login'],root);
    if(!b)return {kind:'waiting'};
    pw.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(pw,password);
    pw.dispatchEvent(new Event('input',{bubbles:true}));
    pw.dispatchEvent(new Event('change',{bubbles:true}));
    return target(b,'submitted');
  }
  if(action==='dismiss'||action==='dismissAfterSkip') {
    // Một lần bấm mỗi giây, chỉ nút có nhãn rõ ràng trong hộp thoại.
    const scopes=all('[role="dialog"],dialog,[aria-modal="true"]');
    // Đã nhận diện đăng nhập: chỉ báo trạng thái để mở AutoRMKT, không cần đóng hộp thoại.
    if(auth&&!pw)return {kind:'auth',dialog:scopes.length>0};
    for(const d of scopes){
      if(d.querySelector('input[type="password"],input[autocomplete="one-time-code"]'))continue;
      const b=find(['dong','close','luc khac','not now','dong y','agree','chap nhan','accept','ok','okay','cho phep tat ca cookie','allow all cookies','accept all cookies'],d);
      if(b)return target(b,'dismissed');
    }
    return {kind:pw?'password':auth?'auth':'waiting',dialog:scopes.length>0};
  }
  return {kind:pw?'password':auth?'auth':'waiting'};
}
