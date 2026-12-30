/* AutoRMKT: an invalid extension context is terminal until this document reloads. */
(() => {
  'use strict';
  if (globalThis.ArmktExtensionLifecycle || typeof document === 'undefined') return;
  const PROBE = 'ARMKT_EXTENSION_CONTEXT_PROBE_V1';
  const HELLO = 'ARMKT_EXTENSION_CONTEXT_READY_V1';
  const INVALID = /extension context invalidated|extension has been unloaded/i;
  let deletedRequired = false;
  const deletedMessage = 'Tài khoản AutoRMKT đã bị xóa. Quyền sử dụng đã chấm dứt. Tiện ích đã dừng thao tác. Vui lòng liên hệ hỗ trợ AutoRMKT để được hỗ trợ.';
  let autoReloading = false, blocked = false, fullRequired = false, watch = null, observer = null;
  const message = 'Tiện ích vừa được cập nhật hoặc tải lại. Trang này vẫn đang dùng phiên cũ. Tải lại trang để mở tiện ích và tiếp tục chiến dịch từ tiến độ đã lưu.';
  const fullMessage = 'Tài khoản đã được nâng cấp lên Full. Bản Demo đã dừng chiến dịch và khóa thao tác. Hãy cài và chạy tiện ích AutoRMKT Full để tiếp tục sử dụng.';
  function validContext() {
    try { return !!chrome.runtime.id && !!chrome.runtime.getManifest().version; } catch (_) { return false; }
  }
  function svg(path) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    node.setAttribute('viewBox', '0 0 24 24');node.setAttribute('aria-hidden', 'true');node.setAttribute('focusable', 'false');
    const p = document.createElementNS(node.namespaceURI, 'path');p.setAttribute('d', path);node.append(p);return node;
  }
  function isReloadMessage(value) {
    return /tài khoản (?:AutoRMKT )?đã bị xóa|extension context invalidated|extension has been unloaded|tiện ích vừa được (?:tải lại hoặc cập nhật|cập nhật hoặc tải lại)/i.test(String(value?.message || value || ''));
  }
  function removeReloadDuplicates() {
    const capacity=document.getElementById('armkt-capacity-notice');
    if(capacity&&isReloadMessage(capacity.textContent))capacity.remove();
    const inline=document.getElementById('armkt_global_notification');
    if(inline&&isReloadMessage(inline.textContent)){
      inline.classList.add('d-none');
      if(inline.style.getPropertyValue('display')!=='none'||inline.style.getPropertyPriority('display')!=='important')inline.style.setProperty('display','none','important');
    }
  }
  function render() {
    if (!blocked || autoReloading) return;
    // Old contexts may still append their legacy banner after this notice opens.
    removeReloadDuplicates();
    const existing = document.getElementById('armkt-extension-reload-overlay');
    if (existing) { keepVisible(existing);return; }
    const overlay = document.createElement('div');overlay.id = 'armkt-extension-reload-overlay';
    const box = document.createElement('section');box.id = 'armkt-extension-reload-notice';box.tabIndex = -1;
    box.setAttribute('role', 'alertdialog');box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-labelledby', 'armkt-extension-reload-title');box.setAttribute('aria-describedby', 'armkt-extension-reload-detail');
    const head = document.createElement('header');const icon = document.createElement('span');icon.className = 'armkt-reload-icon';
    icon.append(svg(deletedRequired ? 'm12 3 8 4v5c0 5-8 9-8 9s-8-4-8-9V7z M9 9l6 6M15 9l-6 6' : 'M20 7v5h-5M4 17v-5h5M6 7a7 7 0 0 1 12-1l2 6M4 12l2 6a7 7 0 0 0 12-1'));
    const title = document.createElement('h2');title.id = 'armkt-extension-reload-title';title.textContent = deletedRequired ? 'Tài khoản đã bị xóa' : fullRequired ? 'Cần cài tiện ích Full' : 'Cần tải lại tiện ích';head.append(icon, title);
    const body = document.createElement('div');body.className = 'armkt-reload-body';
    const detail = document.createElement('p');detail.id = 'armkt-extension-reload-detail';detail.textContent = deletedRequired ? deletedMessage : fullRequired ? fullMessage : message;
    const safe = document.createElement('p');safe.className = 'armkt-reload-safe';
    safe.append(svg('m12 3 8 4v5c0 5-8 9-8 9s-8-4-8-9V7z M8 12l3 3 5-6'));
    const text = document.createElement('span');text.textContent = deletedRequired ? 'Mã kích hoạt cũ không còn hiệu lực. Danh sách và tiến độ lưu trên thiết bị được giữ nguyên.' : fullRequired ? 'Tiến độ, danh sách và ảnh đã lưu trong bản Demo được giữ nguyên. Không cần gỡ bản Demo để tải bản Full.' : 'Phiên cũ đã bị khóa thao tác. Không xóa dữ liệu hay yêu cầu kích hoạt lại.';safe.append(text);
    const actions = document.createElement('div');actions.className = 'armkt-reload-actions';
    const button = document.createElement('button');button.type = 'button';button.className = 'armkt-reload-button';
    button.append(svg(deletedRequired ? 'M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7A8.4 8.4 0 0 1 4 11.5a8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9H13a8.5 8.5 0 0 1 8 8v.5z' : 'M20 7v5h-5M4 17v-5h5M6 7a7 7 0 0 1 12-1l2 6M4 12l2 6a7 7 0 0 0 12-1'),document.createTextNode(deletedRequired ? 'Liên hệ hỗ trợ AutoRMKT' : fullRequired ? 'Tải tiện ích Full' : 'Tải lại trang'));
    button.addEventListener('click', () => { if (deletedRequired) window.open('https://autormkt.com', '_blank', 'noopener,noreferrer'); else if (fullRequired) window.open('https://autormkt.com/?page=downloads', '_blank', 'noopener,noreferrer'); else location.reload(); });
    const hint = document.createElement('small');hint.textContent = deletedRequired ? 'Bộ phận hỗ trợ AutoRMKT sẽ kiểm tra tình trạng tài khoản và hướng dẫn tiếp.' : fullRequired ? 'Chọn đúng bản Full cho Chrome hoặc Firefox, kích hoạt hồ sơ rồi mở lại tab Facebook.' : 'Hoặc nhấn F5. Sau khi mở lại, kiểm tra kết quả rồi bấm Tiếp tục.';
    actions.append(button, hint);body.append(detail, safe);box.append(head, body, actions);overlay.append(box);document.documentElement.append(overlay);
    if (fullRequired && !deletedRequired) fullVideo();
    keepVisible(overlay);
    button.focus({preventScroll:true});
  }
  /* 3.0.7 (Mẫu B): thẻ video nhỏ trong hộp "Cần cài tiện ích Full" — ảnh bìa + tên + thời lượng, bấm mở YouTube ở thẻ mới (không nhúng khung,
   * không phụ thuộc Facebook cho nhúng). Video do máy chủ trả kèm lệnh status (commerce-license.js lưu armkt_full_video_v1); chưa có / bị gỡ → không có thẻ.
   * Ảnh bìa không tải được → giữ nền màu + nút phát. */
  const FULL_VIDEO_KEY = 'armkt_full_video_v1';
  function fullVideoCard(v) {
    const card = document.createElement('button');card.type = 'button';card.className = 'armkt-reload-vcard';card.setAttribute('data-armkt-full-video', v.yt);
    const thumb = document.createElement('span');thumb.className = 'armkt-reload-vthumb';
    const img = document.createElement('img');img.alt = '';img.referrerPolicy = 'no-referrer';img.decoding = 'async';
    img.addEventListener('error', () => img.remove(), {once:true});img.src = 'https://i.ytimg.com/vi/' + v.yt + '/hqdefault.jpg';
    const play = document.createElement('span');play.className = 'armkt-reload-vplay';thumb.append(img, play);
    if (v.dur) { const dur = document.createElement('span');dur.className = 'armkt-reload-vdur';dur.textContent = v.dur;thumb.append(dur); }
    const tx = document.createElement('span');tx.className = 'armkt-reload-vtx';
    const k = document.createElement('span');k.className = 'armkt-reload-vk';k.textContent = 'VIDEO HƯỚNG DẪN';
    const t = document.createElement('span');t.className = 'armkt-reload-vt';t.textContent = v.title || 'Cài và kích hoạt bản Full AutoRMKT';
    const m = document.createElement('span');m.className = 'armkt-reload-vm';m.textContent = (v.dur ? v.dur + ' · ' : '') + 'bấm để xem trên YouTube ↗';
    tx.append(k, t, m);card.append(thumb, tx);
    card.addEventListener('click', () => { window.open('https://www.youtube.com/watch?v=' + encodeURIComponent(v.yt), '_blank', 'noopener,noreferrer'); });
    return card;
  }
  function fullVideoSet(v) {
    const box = document.getElementById('armkt-extension-reload-notice'), safe = box?.querySelector('.armkt-reload-safe');
    if (!safe || !fullRequired || deletedRequired) return;
    const old = box.querySelector('.armkt-reload-vcard');
    const ok = v && typeof v === 'object' && /^[A-Za-z0-9_-]{11}$/.test(String(v.yt || ''));
    if (!ok) { old?.remove();return; }
    if (old?.getAttribute('data-armkt-full-video') === v.yt && old.querySelector('.armkt-reload-vt')?.textContent === (v.title || 'Cài và kích hoạt bản Full AutoRMKT')) return;
    const card = fullVideoCard({yt:String(v.yt), title:String(v.title || '').slice(0, 120), dur:String(v.dur || '').slice(0, 10)});
    if (old) old.replaceWith(card); else safe.before(card);
  }
  function fullVideo() {
    try { chrome.storage.local.get(FULL_VIDEO_KEY, r => { void chrome.runtime.lastError;fullVideoSet(r?.[FULL_VIDEO_KEY]); }); } catch (_) {}
  }
  try { chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && changes[FULL_VIDEO_KEY]) fullVideoSet(changes[FULL_VIDEO_KEY].newValue); }); } catch (_) {}
  // 5.2.8: popup "Cần tải lại tiện ích" không được ẩn/hiện. Sau khi tải lại tiện ích, CSS của phiên cũ có thể bị gỡ và
  // giao diện cũ có thể chèn lớp phủ khác lên trên → trước đây popup lúc hiện lúc mất. Nay: CSS nằm ngay trong popup,
  // popup ở top layer (popover) và được kiểm tra lại mỗi 200 ms cho tới khi trang được tải lại.
  // 3.2.0: kiểu gọn — đầu 34px một dòng, hàng nút nằm ngoài phần cuộn nên luôn thấy; cửa sổ thấp (xét theo chiều cao) thì bớt khoảng cách.
  // Bộ chọn có 2 ID để thắng luật cũ cùng tên ở css/extension-reload.css (Firefox xếp tệp css của tiện ích sau thẻ style này). Firefox chưa có text-box: nhích chữ tiêu đề lên cho đúng tâm.
  const STYLE_TEXT = "html #armkt-extension-reload-overlay{position:fixed!important;inset:0!important;z-index:2147483647!important;display:flex!important;align-items:center!important;justify-content:center!important;padding:16px!important;box-sizing:border-box!important;background:rgba(7,28,37,.6)!important;backdrop-filter:blur(3px);overflow:auto!important;margin:0!important;border:0!important;width:100%!important;height:100%!important;max-width:none!important;max-height:none!important;color:inherit!important;opacity:1!important;visibility:visible!important}#armkt-extension-reload-overlay::backdrop{display:none!important}#armkt-extension-reload-notice{--reload-surface:#fff;--reload-ink:#17343e;--reload-muted:#617981;--reload-line:#d7e5e7;--reload-soft:#fff7e8;--reload-safe:#81560e;--vid-line:#cfe0e3;--vid-cap:#f4f9fa}html[data-armkt-theme=dark] #armkt-extension-reload-notice{--reload-surface:#12252f;--reload-ink:#e3eef2;--reload-muted:#a5bbc4;--reload-line:#29424d;--reload-soft:#3a2e19;--reload-safe:#f2ce8d;--vid-line:#2c4753;--vid-cap:#0f2029}#armkt-extension-reload-overlay #armkt-extension-reload-notice{box-sizing:border-box!important;display:flex!important;flex-direction:column!important;width:min(440px,100%)!important;max-height:100%!important;margin:auto!important;padding:0!important;overflow:hidden!important;border:1px solid var(--reload-line)!important;border-radius:12px!important;background:var(--reload-surface)!important;color:var(--reload-ink)!important;box-shadow:0 14px 44px #071c2542!important;text-align:left!important;outline:none!important;font:13.5px/1.45 Inter,\"Segoe UI\",system-ui,sans-serif!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice *{box-sizing:border-box!important;font-family:inherit!important;text-transform:none!important;letter-spacing:normal!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice header{display:flex!important;align-items:center!important;flex:none!important;gap:8px!important;min-height:34px!important;margin:0!important;padding:7px 12px!important;background:linear-gradient(100deg,#0b2530,#155865)!important;color:#fff!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice h2{margin:0!important;padding:0!important;min-width:0!important;font-size:15px!important;line-height:1.3!important;font-weight:700!important;color:#fff!important;overflow-wrap:anywhere!important;text-box:trim-both cap alphabetic!important}@supports (-moz-appearance:none) and (not (text-box:trim-both cap alphabetic)){#armkt-extension-reload-overlay #armkt-extension-reload-notice h2{position:relative!important;top:-.07em!important}}#armkt-extension-reload-overlay #armkt-extension-reload-notice svg{display:block!important;width:16px!important;height:16px!important;flex:none!important;fill:none!important;stroke:currentColor!important;stroke-width:1.8!important;stroke-linecap:round!important;stroke-linejoin:round!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-icon{display:grid!important;place-items:center!important;flex:none!important;width:auto!important;height:auto!important;border:0!important;border-radius:0!important;background:none!important;color:#ffd580!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-icon svg{width:18px!important;height:18px!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-body{flex:0 1 auto!important;min-height:0!important;padding:10px 12px 0!important;overflow:auto!important;scrollbar-width:thin!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice p{margin:0!important;font-size:13.5px!important;line-height:1.45!important;color:var(--reload-ink)!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-safe{display:flex!important;align-items:flex-start!important;gap:7px!important;margin-top:8px!important;padding:6px 9px!important;border:1px solid #e9cc94!important;border-radius:8px!important;background:var(--reload-soft)!important;color:var(--reload-safe)!important;font-size:12.5px!important;line-height:1.4!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-safe svg{width:14px!important;height:14px!important;margin-top:2px!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-actions{display:flex!important;flex-flow:row wrap!important;align-items:center!important;flex:none!important;gap:6px 8px!important;margin:0!important;padding:10px 12px 12px!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-button{appearance:none!important;display:inline-flex!important;align-items:center!important;justify-content:center!important;gap:6px!important;flex:none!important;width:auto!important;min-height:32px!important;margin:0!important;padding:4px 12px!important;border:1px solid #08755e!important;border-radius:8px!important;background:#0a866b!important;color:#fff!important;font-size:13px!important;font-weight:700!important;line-height:1.25!important;cursor:pointer!important;box-shadow:none!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-button:hover{background:#076b55!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-button:focus-visible{outline:2px solid #70d8b3!important;outline-offset:2px!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice small{display:block!important;flex:1 1 150px!important;min-width:0!important;color:var(--reload-muted)!important;font-size:12px!important;line-height:1.4!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-vcard{appearance:none!important;display:flex!important;align-items:center!important;gap:9px!important;width:100%!important;min-height:0!important;margin:8px 0 0!important;padding:5px 8px!important;border:1px solid var(--vid-line)!important;border-radius:8px!important;background:var(--vid-cap)!important;color:inherit!important;text-align:left!important;font:inherit!important;cursor:pointer!important;box-shadow:none!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-vcard:hover{border-color:#0a9879!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-vcard:focus-visible{outline:3px solid #70d8b3!important;outline-offset:-3px!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-vthumb{position:relative!important;display:block!important;flex:none!important;width:72px!important;aspect-ratio:16/9!important;border-radius:6px!important;overflow:hidden!important;background:radial-gradient(circle at 78% 12%,#2f8f80 0,transparent 42%),linear-gradient(135deg,#0b2530,#155865)!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-vthumb img{position:absolute!important;inset:0!important;display:block!important;width:100%!important;height:100%!important;max-width:none!important;margin:0!important;border:0!important;object-fit:cover!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-vplay{position:absolute!important;left:50%!important;top:50%!important;width:46px!important;height:32px!important;transform:translate(-50%,-50%) scale(.54)!important;border-radius:9px!important;background:#e62117!important;box-shadow:0 6px 18px #0006!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-vplay::after{content:\"\"!important;position:absolute!important;left:18px!important;top:9px!important;border-left:12px solid #fff!important;border-top:7px solid transparent!important;border-bottom:7px solid transparent!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-vdur{display:none!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-vtx{display:flex!important;flex-wrap:wrap!important;align-items:baseline!important;gap:0 8px!important;flex:1 1 auto!important;min-width:0!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-vk{font-size:11px!important;font-weight:700!important;letter-spacing:.04em!important;line-height:1.4!important;color:#0a866b!important}html[data-armkt-theme=dark] #armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-vk{color:#5fd0ac!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-vt{order:-1!important;flex:1 0 100%!important;font-size:13px!important;font-weight:700!important;line-height:1.3!important;color:var(--reload-ink)!important;overflow-wrap:anywhere!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-vm{font-size:12px!important;line-height:1.4!important;color:var(--reload-muted)!important}@media(max-height:420px){html #armkt-extension-reload-overlay{padding:8px!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice{border-radius:10px!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice header{padding:7px 10px!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice h2{font-size:14px!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-icon svg{width:16px!important;height:16px!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-body{padding:8px 10px 0!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice p{font-size:13px!important;line-height:1.4!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-safe{margin-top:6px!important;font-size:12px!important;line-height:1.35!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-actions{padding:8px 10px 10px!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-button{min-height:30px!important;padding:3px 11px!important;font-size:12.5px!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice small{font-size:11.5px!important;line-height:1.35!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-vcard{margin-top:6px!important;padding:4px 7px!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-vthumb{width:54px!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-vplay{transform:translate(-50%,-50%) scale(.42)!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-vt{font-size:12.5px!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-vm{font-size:11.5px!important}}@media(max-height:300px){html #armkt-extension-reload-overlay{padding:6px!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice{width:min(480px,100%)!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-body{padding-top:5px!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice p{line-height:1.35!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-safe{margin-top:4px!important;padding:0!important;border:0!important;background:none!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-actions{padding:6px 10px 7px!important}#armkt-extension-reload-overlay #armkt-extension-reload-notice .armkt-reload-vcard{margin-top:5px!important}}";
  function keepVisible(overlay) {
    if (!overlay) return;
    if (!overlay.querySelector('style[data-armkt-reload-style]')) {
      const style = document.createElement('style');style.setAttribute('data-armkt-reload-style', '1');style.textContent = STYLE_TEXT;overlay.prepend(style);
    }
    const root = document.documentElement;
    const topLayer = typeof overlay.showPopover === 'function';
    if (overlay.parentNode !== root || (!topLayer && root.lastElementChild !== overlay)) root.append(overlay);
    if (overlay.hidden) overlay.hidden = false;
    if (overlay.inert) overlay.inert = false;
    if (overlay.style.length) overlay.removeAttribute('style');
    if (topLayer) {
      if (overlay.getAttribute('popover') !== 'manual') overlay.setAttribute('popover', 'manual');
      try { if (!overlay.matches(':popover-open')) overlay.showPopover(); } catch (_) {}
    }
  }
  let guard = null;
  function guardOverlay() {
    if (guard !== null) return;
    guard = setInterval(() => { if (blocked) render(); else { clearInterval(guard);guard = null; } }, 200);
  }
  /* 5.4.5: thẻ AutoRMKT (facebook.com/?ref=automkt-tamlag) phiên tiện ích cũ hết hiệu lực (tiện ích vừa cập nhật / tải lại) thì TỰ
   * TẢI LẠI TRANG ngay, KHÔNG hiện popup "Cần tải lại tiện ích" (popup này bị giao diện cũ gỡ/gắn liên tục → nhấp nháy). Chiến dịch đã
   * lưu tiến độ trước khi tải lại. Chống lặp: tối đa 1 lần / 15 giây (lần sau trong 15 giây thì hiện popup như cũ). */
  function autoReloadEntryPage() {
    try {
      if (deletedRequired || fullRequired) return false;
      if (new URL(location.href).searchParams.get('ref') !== 'automkt-tamlag') return false;
      // 6.9.6: tải lại tiện ích → trang tự F5 có thể chạy trước khi bản mới khởi động xong, trang vừa tải lại lại mất kết nối lần nữa.
      // Bản cũ chỉ cho tự F5 1 lần / 15 giây nên lần 2 hiện bảng bắt bấm tay. Nay: chờ 1,2 giây cho tiện ích khởi động, tự F5 tối đa
      // 3 lần trong 60 giây; quá 3 lần mới hiện bảng (vẫn chống lặp tải lại vô hạn).
      const key = 'armkt_extension_auto_reload_at', countKey = 'armkt_extension_auto_reload_n';
      const last = Number(sessionStorage.getItem(key) || 0), now = Date.now();
      if (now - last < 4000) return true; // phiên kia (cũ/mới) vừa hẹn tải lại: không hiện popup, chờ trang tải lại
      let count = now - last > 60000 ? 0 : Number(sessionStorage.getItem(countKey) || 0);
      if (count >= 3) return false;
      count += 1;
      sessionStorage.setItem(key, String(now));sessionStorage.setItem(countKey, String(count));
      setTimeout(() => { try { location.reload(); } catch (_) {} }, count === 1 ? 1200 : 2500);
      return true;
    } catch (_) { return false; }
  }
  function requireReload() {
    if (blocked) { if (!autoReloading) render();return; }
    blocked = true;globalThis.__armktExtensionReloadRequired = true;
    if (watch !== null) { clearInterval(watch);watch = null; }
    // The old bridge stops its UI clocks/polls without deleting editor/campaign state.
    try { window.dispatchEvent(new CustomEvent('armkt:extension-context-invalidated')); } catch (_) {}
    if (autoReloadEntryPage()) { autoReloading = true;return; }
    render();guardOverlay();observer = new MutationObserver(render);observer.observe(document.documentElement, {childList:true});
  }
  function requireFull() {
    // Stop the real content scan before the terminal focus/click fence is installed.
    if (!fullRequired) {
      const scan=document.getElementById('fchat_ai_scan');if(scan)scan.value='0';
      document.getElementById('fchat_ai_stop_scan')?.click();
    }
    if (!fullRequired) { fullRequired = true;document.getElementById('armkt-extension-reload-overlay')?.remove(); }
    document.getElementById('armkt-capacity-notice')?.remove();
    requireReload();
  }
  function requireDeleted(){
    if(!deletedRequired){
      // Stop the native scan before the modal installs its capture/focus fence.
      const flag=document.getElementById('fchat_ai_scan');if(flag)flag.value='0';
      document.getElementById('fchat_ai_stop_scan')?.click();
      deletedRequired=true;document.getElementById('armkt-extension-reload-overlay')?.remove();
    }
    requireReload();
  }
  function check() { if (!blocked && !validContext()) requireReload();return !blocked; }
  globalThis.ArmktExtensionLifecycle = {active:() => blocked, check, requireReload, requireDeleted, requireFull, isReloadMessage, message};
  function capture(event) {
    if (!blocked) return;
    // Browser-window focus events target Window, not a DOM Node. Leave them alone.
    const target = event.target;
    if (!(target instanceof Node)) return;
    const box = document.getElementById('armkt-extension-reload-notice');
    if (box?.contains(target)) {
      if (event.type === 'keydown' && event.key === 'Tab') { event.preventDefault();event.stopImmediatePropagation();const bs = [...box.querySelectorAll('button')], i = bs.indexOf(document.activeElement);bs[(i + (event.shiftKey ? bs.length - 1 : 1)) % bs.length]?.focus(); } // 3.0.7: Tab đi vòng thẻ video ↔ nút chính
      if (event.type === 'keydown' && event.key === 'Escape') {event.preventDefault();event.stopImmediatePropagation();}
      if (event.type === 'focus' || event.type === 'focusin') event.stopImmediatePropagation();
      return;
    }
    // Keep browser shortcuts (F5/Ctrl+R) available; block old addon handlers.
    if (event.type === 'keydown' && (event.key === 'F5' || (event.ctrlKey && event.key.toLowerCase() === 'r'))) return;
    event.preventDefault();event.stopImmediatePropagation();
    if (event.type === 'focus' || event.type === 'focusin' || event.type === 'keydown') box?.querySelector('.armkt-reload-button')?.focus({preventScroll:true});
  }
  for (const type of ['click','dblclick','pointerdown','mousedown','keydown','submit','focus','focusin']) window.addEventListener(type, capture, true);
  window.addEventListener('error', event => { if (INVALID.test(String(event.error?.message || event.message || ''))) { event.preventDefault();requireReload(); } });
  window.addEventListener('unhandledrejection', event => { if (event.reason?.armktExtensionReloadRequired || INVALID.test(String(event.reason?.message || event.reason || ''))) { event.preventDefault();requireReload(); } });
  document.addEventListener('visibilitychange', check);window.addEventListener('focus', check);
  try {
    chrome.runtime.onMessage.addListener((request, sender, reply) => {
      if (request?.action === 'ARMKT_FULL_ADDON_REQUIRED_V1') { requireFull();reply?.({ok:true});return false; }
      if(request?.action==='ARMKT_ACCOUNT_DELETED_V1'&&sender.id===chrome.runtime.id){requireDeleted();reply?.({ok:true});return false;}
      if (request?.action !== PROBE) return false;
      const ready = check();reply({armktLifecycleReady:ready,version:ready ? chrome.runtime.getManifest().version : ''});return false;
    });
  } catch (_) { requireReload(); }
  if(globalThis.__armktForceAccountDeleted){requireDeleted();return;}
  if (globalThis.__armktForceFullAddon) { requireFull();return; }
  if (globalThis.__armktForceExtensionReload || !validContext()) { requireReload();return; }
  // A service worker sleeping/waking does not invalidate runtime.id; no Port disconnect heuristic.
  watch = setInterval(check, 1000);
  try { chrome.runtime.sendMessage({action:HELLO}, () => {
    const error = chrome.runtime.lastError;
    if (error && INVALID.test(error.message || '')) requireReload();
  }); } catch (error) { if (INVALID.test(String(error?.message || error))) requireReload(); }
})();
