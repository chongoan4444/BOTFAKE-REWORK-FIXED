/* 3.2.0 (chỉ bản Demo): THẺ MỜI ĐĂNG KÝ ở góc dưới phải Facebook.
 * - Chưa gửi khách nào: mở Facebook 3 giây thì hiện, mỗi ngày 1 lần (ngày theo giờ Việt Nam).
 * - Đã gửi hết khách Demo: mở Facebook là hiện. ĐỂ SAU / × / Esc → 24 giờ sau nhắc lại, trong lúc đó góc dưới có nhãn HẾT LƯỢT DEMO để mở lại.
 * - Đang gửi dở: không hiện. Đang quét / gửi, bảng tiện ích đang mở, trang đăng nhập / xác minh, tiện ích đang báo việc khác: tự nhường.
 * Số khách và giá là kết quả status gần nhất của tài khoản (commerce-license.js lưu armkt_demo_status_v1, nền hỏi mỗi 30 giây).
 * Kết quả đã cũ (vừa mở trình duyệt) thì trang hỏi thêm đúng 1 lần. Chỉ hiển thị, không ra lệnh cho lượt quét / gửi. */
(() => {
  'use strict';
  const C = globalThis.ArmktCommerce;
  if (!C?.demo || globalThis.__armktDemoInvite || !/^(www\.|web\.)?facebook\.com$/i.test(location.hostname)) return;
  globalThis.__armktDemoInvite = true;

  const STATUS = 'armkt_demo_status_v1', SAVED = 'armkt_demo_invite_v1', CARD = 'armkt-demo-invite', CHIP = 'armkt-demo-invite-chip', LOCK = 'armkt-demo-invite';
  const ENTRY = 'https://www.facebook.com/?ref=automkt-tamlag', PLANS = 'https://autormkt.com/?page=billing';
  const DAY = 86400000, STALE = 180000;
  const VERIFY = /^\/(checkpoint|two_step_verification|two_factor|login|recover|auth_platform|confirmemail|device-based|dialog|v\d+\.\d+|sharer|plugins)(?:[/?#.]|$)/i;
  const QUIET = ['armkt_status_corner_popup', 'armkt_reopen_addon_button', CARD, CHIP]; // luôn có trên trang, không phải tiện ích đang báo việc khác

  let active = false, status = null, saved = {}; // đã kích hoạt · kết quả status gần nhất · {day, later, closed, at} của hồ sơ này
  let card = null, chip = null, opening = false, asked = false, seenAt = 0, timer = 0;

  const byId = id => document.getElementById(id);
  const visible = el => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const vnDay = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  const snoozed = () => { const left = Number(saved.later || 0) - Date.now(); return left > 0 && left <= DAY; };
  // commerce-license.js vừa gọi tải lại trang này (kích hoạt xong, hết bảo trì): để trang mới hiện
  const leaving = () => { try { return Number(sessionStorage.getItem('armkt_ui_recover_reload_at') || 0) - performance.timeOrigin > 1000; } catch (_) { return false; } };
  const runState = () => byId('armkt_status_corner_popup')?.getAttribute('data-armkt-state') || ''; // ô góc đã hỏi nền mỗi 1,5 giây

  async function load() {
    const d = await chrome.storage.local.get([C.KEY, STATUS, SAVED]), a = d[C.KEY], since = Number(a?.refreshed) || 0, known = active && status;
    const own = r => r && r.at >= since ? r : null; // có từ trước lần kích hoạt gần nhất = của tài khoản cũ
    active = !!(a?.token && !a.accountDeleted); status = own(d[STATUS]); saved = own(d[SAVED]) || {};
    if (!known) seenAt = 0; // trang mở từ trước khi kích hoạt: tính 3 giây từ lúc biết tài khoản
  }
  function save(patch) { saved = { ...saved, ...patch, at: Date.now() }; chrome.storage.local.set({ [SAVED]: saved }).catch(() => {}); }

  /* new = chưa gửi khách nào · out = đã gửi hết · '' = không mời (đang gửi dở, đã lên bản thuê, chưa kích hoạt, quá 3 phút chưa hỏi được máy chủ). */
  function kind() {
    if (!active || status?.edition !== 'demo' || !(status.quota > 0) || Math.abs(Date.now() - status.at) > STALE) return '';
    return status.used <= 0 ? 'new' : status.used >= status.quota ? 'out' : '';
  }
  const due = k => k === 'new' ? saved.day !== vnDay() && runState() !== 'paused' : k === 'out' && !snoozed();
  function fresh(ms) {
    if (status && Math.abs(Date.now() - status.at) <= ms) return true;
    if (!asked) { asked = true; C.api('status').catch(() => {}); } // kết quả về qua storage.onChanged
    return false;
  }

  /* 0 = được hiện · 1 = tiện ích đang báo việc khác, trang đăng nhập / xác minh · 2 = khách đang dùng tiện ích (quét, gửi, mở bảng). */
  function busy() {
    const run = runState(), reopen = visible(byId('armkt_reopen_addon_button'));
    if (run === 'running' || run === 'scanning' || document.querySelector('.modal.show')
      || (!reopen && new URLSearchParams(location.search).get('ref') === 'automkt-tamlag')) return 2;
    if (!run || leaving() || globalThis.ArmktMaintenance?.active() || globalThis.ArmktExtensionLifecycle?.active() || document.documentElement.hasAttribute('data-armkt-ui-held')) return 1;
    if (VERIFY.test(location.pathname) || !/(?:^|;\s*)c_user=\d+/.test(document.cookie) || document.querySelector('input[name="pass"],form#login_form,form[action*="/login"]')) return 1;
    return [...document.documentElement.children, ...(document.body?.children || [])].some(el => !QUIET.includes(el.id) && /armkt|autormkt/i.test(el.id + ' ' + (el.getAttribute('class') || '')) && visible(el)) ? 1 : 0;
  }

  function icon(d) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', d); s.append(p); return s;
  }
  function node(tag, cls, ...kids) { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...kids); return n; }
  function button(cls, label, run) { const b = node('button', cls, label); b.type = 'button'; b.addEventListener('click', run); return b; }
  function build(k) {
    const n = v => Number(v).toLocaleString('vi-VN'), plans = () => { window.open(PLANS, '_blank', 'noopener,noreferrer'); };
    const x = button('adi-x', icon('M18 6 6 18M6 6l12 12'), dismiss); x.setAttribute('aria-label', 'Đóng');
    const box = node('div', ''); box.id = CARD; box.setAttribute('role', 'region'); box.setAttribute('aria-label', 'Thông báo AutoRMKT');
    if (k === 'new') box.append(
      node('div', 'adi-t', icon('M21 3 10 14M21 3l-7 18-4-7-7-4z'), node('span', '', 'Còn ' + n(status.quota) + ' khách gửi thử'), x),
      node('div', 'adi-b', node('p', '', 'Bạn chưa gửi khách nào. Chọn PAGE, quét khách rồi bấm GỬI, không mất phí.')),
      node('div', 'adi-n', button('adi-c', 'GỬI THỬ NGAY', openPanel), button('', 'XEM GÓI THUÊ', plans)));
    else {
      const list = node('ul', '', ...['Không giới hạn số khách gửi', 'Điều khiển nhiều Via, nhiều PAGE từ web', 'Tự đăng nhập lại, tự chạy lại, tự đổi PAGE', 'Tool quản lý hồ sơ trên Windows']
        .map(t => node('li', '', icon('m5 12 5 5 9-10'), node('span', '', t))));
      const price = status.price > 0 ? [', từ ', node('span', 'adi-g', n(status.price) + 'đ/tháng')] : [];
      box.append(
        node('div', 'adi-t', icon('M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 12l3 3 5-6'), node('span', '', 'Đã dùng hết ' + n(status.quota) + ' khách Demo'), x),
        node('div', 'adi-b', node('p', '', 'Gửi tiếp cho khách còn lại với bản thuê', ...price, ':'), list),
        node('div', 'adi-n', button('adi-c', 'ĐĂNG KÝ BẢN THUÊ', plans), button('', 'ĐỂ SAU', dismiss)));
    }
    return box;
  }

  /* Lấy được chỗ thì chạy run và giữ chỗ tới khi run gọi done.
   * Firefox chỉ giữ khi nhận Promise của chính trang (Promise của tiện ích bị từ chối, 2 thẻ Facebook sẽ cùng hiện). */
  function holding(run) {
    const out = typeof exportFunction === 'function' ? fn => exportFunction(fn, window) : fn => fn;
    return out(lock => new window.Promise(out(done => { if (lock) run(done).catch(() => done()); else done(); })));
  }
  /* Cùng lúc chỉ 1 thẻ Facebook hiện thẻ mời: giữ chỗ bằng navigator.locks (đóng / tải lại trang là trình duyệt tự nhả).
   * Bấm nhãn HẾT LƯỢT DEMO ở thẻ Facebook nào thì mở ở đó, thẻ mời đang mở ở nơi khác tự đóng. */
  async function open(byHand) {
    if (opening || card) return;
    opening = true;
    try {
      await navigator.locks.request(LOCK, byHand ? { steal: true } : { ifAvailable: true }, holding(async done => {
        await load(); // thẻ Facebook khác có thể vừa hiện hoặc vừa bấm ĐỂ SAU
        const k = kind();
        if (!k || !(byHand || due(k))) { done(); return; }
        card = { box: build(k), kind: k, at: Date.now(), done }; opening = false;
        showChip(false); document.documentElement.append(card.box); document.addEventListener('keydown', onKey, true);
      }));
    } catch (_) {}
    opening = false; close();
  }
  function close() {
    if (!card) return;
    const c = card; card = null; c.box.remove(); document.removeEventListener('keydown', onKey, true); c.done();
  }
  function dismiss() { // ĐỂ SAU
    if (!card) return;
    const now = Date.now(); save(card.kind === 'out' ? { later: now + DAY, closed: now } : { day: vnDay(), closed: now });
    close(); tick();
  }
  function onKey(e) {
    if (e.key !== 'Escape' || !card || card.box.hidden) return;
    const t = e.target, inside = t instanceof Node && card.box.contains(t);
    // Đang gõ, hoặc Facebook đang mở hộp / menu riêng: Esc là của Facebook.
    if (!inside && (t?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t?.tagName || '') || document.querySelector('[role="dialog"],[role="menu"],[role="listbox"]'))) return;
    if (inside) e.stopPropagation();
    dismiss();
  }
  function openPanel() { // GỬI THỬ NGAY
    dismiss();
    const reopen = byId('armkt_reopen_addon_button');
    if (visible(reopen)) { reopen.click(); return; }
    const here = () => location.assign(ENTRY);
    try { chrome.runtime.sendMessage({ action: 'ARMKT_DEMO_OPEN_PANEL_V1' }, r => { void chrome.runtime.lastError; if (!r?.ok) here(); }); } catch (_) { here(); }
  }
  function showChip(on) {
    if (on && !chip) { chip = button('', 'HẾT LƯỢT DEMO', () => open(true)); chip.id = CHIP; }
    if (on && !chip.isConnected) document.documentElement.append(chip); else if (!on) chip?.remove();
    document.documentElement.toggleAttribute('data-armkt-demo-chip', on); // nhãn thay chỗ ô trạng thái ở góc
  }

  function tick() {
    if (!chrome.runtime?.id) { clearInterval(timer); close(); showChip(false); return; } // tiện ích vừa cập nhật / tải lại
    const k = kind();
    if (card && (k !== card.kind || saved.closed > card.at)) close();
    if (document.hidden) return;
    seenAt ||= Date.now();
    if (active) fresh(60000);
    if (!card && k !== 'out' && !due(k)) { showChip(false); return; }
    // Đo sau lượt dàn trang của trình duyệt (armkt_theme_content.js), không bắt Facebook dàn lại trang.
    (window.__armktAfterLayout || (fn => fn()))(() => {
      const now = kind(), rest = busy();
      if (card) {
        card.box.hidden = !!rest;
        const used = rest === 2 && card.kind === 'new'; // đã vào dùng tiện ích: thôi mời gửi thử
        if (used || (card.kind === 'new' && !rest && !card.seen && Date.now() - card.at >= 1500)) { card.seen = true; save({ day: vnDay() }); } // trang tải lại ngay lúc thẻ vừa bật thì chưa tính là đã hiện hôm nay
        if (used) close();
      }
      showChip(!rest && !card && !opening && now === 'out' && snoozed());
      if (rest || card || opening || !due(now) || !fresh(now === 'new' ? 10000 : 60000) || (now === 'new' && Date.now() - seenAt < 2500)) return; // nhịp 1 giây → hiện ở giây thứ 3
      open(false);
    });
  }

  chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && (changes[C.KEY] || changes[STATUS] || changes[SAVED])) load().then(tick).catch(() => {}); });
  document.addEventListener('visibilitychange', tick);
  load().then(tick).catch(() => {});
  timer = setInterval(tick, 1000);
})();
