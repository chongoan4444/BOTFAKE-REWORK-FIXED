// ====== HIỂN THỊ VÀ SAO CHÉP TÊN VIA / LINK VIA TRÊN FANPAGE ======
// Dùng dữ liệu Facebook identity đã được addon lưu; không sửa logic quét hay gửi tin.
(() => {
  'use strict';
  const KEYS = ['armkt_facebook_name_v1', 'armkt_facebook_url_v1', 'armkt_facebook_uid_v1'];
  let last = {};
  /* 3.7.3: cùng một kiểu thông báo với "ĐÃ COPY ID PAGE" (script.js) và tên hồ sơ Chrome: viên xanh nhạt giữa mép trên. */
  function toast(message, failed) {
    try {
      const toastId = 'armkt_copy_success_toast';
      const previous = document.getElementById(toastId) || document.getElementById('armkt_via_copy_toast');
      if (previous) previous.remove();
      const el = document.createElement('div');
      el.id = toastId;
      el.textContent = String(message || 'Đã sao chép');
      el.style.cssText = [
        'position:fixed', 'top:14px', 'left:50%', 'transform:translateX(-50%)', 'z-index:2147483647',
        'max-width:90vw', 'padding:10px 14px', 'border-radius:10px', 'font-size:14px', 'font-weight:700',
        'line-height:1.3', 'text-align:center', 'box-shadow:0 8px 24px rgba(0,0,0,.18)',
        failed ? 'background:#FEF2F2' : 'background:#ECFDF5',
        failed ? 'color:#991B1B' : 'color:#065F46',
        failed ? 'border:1px solid #FCA5A5' : 'border:1px solid #6EE7B7'
      ].join(';');
      (document.body || document.documentElement).appendChild(el);
      setTimeout(() => { try { el.remove(); } catch (_) {} }, 2200);
    } catch (_) {
      // Thông báo không được làm ảnh hưởng chức năng copy.
    }
  }
  function urlFromIdentity(data) {
    const uid = String(data[KEYS[2]] || '').trim();
    const raw = String(data[KEYS[1]] || '').trim();
    if (raw) {
      try {
        const url = new URL(raw);
        const hostname = url.hostname.toLowerCase();
        if (url.protocol === 'https:' && (hostname === 'facebook.com' || hostname.endsWith('.facebook.com'))) return url.href;
      } catch (_) {}
    }
    return uid ? 'https://www.facebook.com/profile.php?id=' + encodeURIComponent(uid) : '';
  }
  // Ưu tiên ảnh thực tế trong nút tài khoản ở góc trên bên phải Facebook.
  // Nút này thường không phải thẻ <a>, vì vậy không được yêu cầu ảnh phải nằm trong link hồ sơ.
  function realAvatarFromFacebook() {
    const name = String(last[KEYS[0]] || '').trim();
    const uid = String(last[KEYS[2]] || '').trim();
    const link = urlFromIdentity(last);
    let profilePath = '';
    try { profilePath = new URL(link).pathname.replace(/\/$/, '').toLowerCase(); } catch (_) {}
    const candidates = [];
    // Avatar Facebook trên thanh điều hướng được vẽ bằng <svg><image xlink:href="...">,
    // không phải thẻ <img>. Lấy URL ảnh gốc từ SVG của nút tài khoản góc phải.
    for (const image of document.querySelectorAll('svg image')) {
      if (image.closest('#armkt_via_identity, #myModalABC, #armkt-modal')) continue;
      const svg = image.closest('svg');
      if (!svg) continue;
      const rect = svg.getBoundingClientRect();
      if (rect.width < 18 || rect.width > 85 || rect.height < 18 || rect.height > 85) continue;
      if (rect.top < -2 || rect.bottom > 110 || rect.right < window.innerWidth - 200 || rect.right > window.innerWidth + 2) continue;
      const button = svg.closest('[role="button"], button');
      const label = [svg.getAttribute('aria-label'), button && button.getAttribute('aria-label')].filter(Boolean).join(' ');
      // Ưu tiên SVG có nhãn "Trang cá nhân của bạn" như trên giao diện Facebook.
      const isAccountAvatar = /trang cá nhân của bạn|your profile|tài khoản của bạn|your account|account|profile/i.test(label);
      if (!isAccountAvatar && !button) continue;
      const src = image.getAttribute('href') || image.getAttribute('xlink:href') ||
        image.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ||
        (image.href && image.href.baseVal) || '';
      if (!/^(https?:|data:image\/|blob:)/i.test(src)) continue;
      candidates.push({src, score: isAccountAvatar ? 1000 : 200, right: rect.right});
    }
    // Một số giao diện Facebook vẫn dùng <img> thông thường.
    for (const img of document.querySelectorAll('img')) {
      if (img.closest('#armkt_via_identity, #myModalABC, #armkt-modal, [id^="armkt_"]')) continue;
      const src = img.currentSrc || img.src || img.getAttribute('data-src') || '';
      if (!/^(https?:|data:image\/|blob:)/i.test(src) || img.naturalWidth === 0) continue;
      const rect = img.getBoundingClientRect();
      if (rect.width < 18 || rect.width > 85 || rect.height < 18 || rect.height > 85) continue;
      if (rect.top < -2 || rect.bottom > 110 || rect.right < window.innerWidth - 200 || rect.right > window.innerWidth + 2) continue;
      const parent = img.closest('a[href], [role="button"], button, [aria-label]');
      const label = (parent && (parent.getAttribute('aria-label') || parent.textContent) || '').trim();
      const anchor = img.closest('a[href]');
      let match = false;
      if (anchor) {
        try {
          const u = new URL(anchor.getAttribute('href'), location.href);
          const path = u.pathname.replace(/\/$/, '').toLowerCase();
          match = /(^|\.)facebook\.com$/i.test(u.hostname) &&
            ((uid && (u.searchParams.get('id') === uid || path === '/' + uid)) ||
             (profilePath && profilePath !== '/' && path === profilePath));
        } catch (_) {}
      }
      // Nút hồ sơ chính của Facebook thường nằm ở vị trí ngoài cùng bên phải thanh đầu trang.
      const accountLabel = /tài khoản|account|your profile|trang cá nhân/i.test(label);
      const matchingName = Boolean(name && label.toLocaleLowerCase().includes(name.toLocaleLowerCase()));
      const score = (match ? 100 : 0) + (accountLabel ? 40 : 0) + (matchingName ? 30 : 0) + rect.right / window.innerWidth * 10;
      candidates.push({src, score, right:rect.right});
    }
    candidates.sort((a,b) => b.score - a.score || b.right - a.right);
    return candidates.length ? candidates[0].src : '';
  }
  function render() {
    const nameButton = document.getElementById('armkt_via_name_copy');
    const linkButton = document.getElementById('armkt_via_link_copy');
    if (!nameButton || !linkButton) return;
    const name = String(last[KEYS[0]] || '').trim();
    const link = urlFromIdentity(last);
    const avatar = document.getElementById('armkt_via_avatar');
    const fallback = document.getElementById('armkt_via_avatar_fallback');
    if (avatar && fallback) {
      const avatarUrl = realAvatarFromFacebook();
      if (avatarUrl && avatar.dataset.avatarUrl !== avatarUrl) {
        avatar.dataset.avatarUrl = avatarUrl;
        avatar.hidden = true;
        fallback.hidden = false;
        avatar.src = avatarUrl;
      } else if (!avatarUrl && !avatar.dataset.avatarUrl) {
        avatar.hidden = true;
        fallback.hidden = false;
      }
    }
    if (nameButton.textContent !== (name || 'Chưa có dữ liệu')) nameButton.textContent = name || 'Chưa có dữ liệu';
    // Chỉ rút gọn đường dẫn khi HIỂN THỊ; dữ liệu sao chép vẫn là URL đầy đủ.
    let displayLink = link;
    if (link) {
      try {
        const parsed = new URL(link);
        displayLink = parsed.pathname.replace(/\/+$/, '') || '/';
        if (parsed.pathname === '/profile.php') displayLink += parsed.search;
      } catch (_) {}
    }
    if (linkButton.textContent !== (displayLink || 'Chưa có dữ liệu')) linkButton.textContent = displayLink || 'Chưa có dữ liệu';
    nameButton.dataset.copyValue = name;
    linkButton.dataset.copyValue = link;
    nameButton.disabled = !name;
    linkButton.disabled = !link;
  }
  // Nếu Facebook không cho tải ảnh, giữ biểu tượng avatar dự phòng.
  document.addEventListener('load', (event) => {
    if (event.target.id !== 'armkt_via_avatar') return;
    event.target.hidden = false;
    const fallback = document.getElementById('armkt_via_avatar_fallback');
    if (fallback) fallback.hidden = true;
  }, true);
  document.addEventListener('error', (event) => {
    if (event.target.id !== 'armkt_via_avatar') return;
    event.target.hidden = true;
    const fallback = document.getElementById('armkt_via_avatar_fallback');
    if (fallback) fallback.hidden = false;
  }, true);
  function load() {
    try {
      chrome.storage.local.get(KEYS, (values) => {
        if (chrome.runtime.lastError) return;
        last = values || {};
        render();
      });
    } catch (_) {}
  }
  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    const input = document.createElement('textarea');
    input.value = text;
    input.style.cssText = 'position:fixed;top:-9999px;left:-9999px';
    document.body.appendChild(input);
    input.select();
    const success = document.execCommand('copy');
    input.remove();
    return success ? Promise.resolve() : Promise.reject(new Error('Copy failed'));
  }
  document.addEventListener('click', (event) => {
    const button = event.target.closest && event.target.closest('#armkt_via_name_copy, #armkt_via_link_copy');
    if (!button) return;
    const value = button.dataset.copyValue || '';
    if (!value) return;
    const label = button.id === 'armkt_via_name_copy' ? 'TÊN VIA' : 'LINK VIA';
    copy(value).then(() => toast('ĐÃ COPY ' + label + ': ' + value), () => toast('KHÔNG THỂ COPY ' + label, true));
  });
  // Facebook có thể tải avatar sau khi addon mở; chỉ đọc DOM, không ghi đè ảnh thật bằng ảnh Graph mặc định.
  setInterval(() => { if (document.getElementById('armkt_via_avatar')) render(); }, 3000);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && KEYS.some(key => Object.prototype.hasOwnProperty.call(changes, key))) load();
  });
  // Chỉ cập nhật khi vùng Via vừa được chèn vào DOM; tránh vòng lặp MutationObserver.
  const observer = new MutationObserver(() => {
    const button = document.getElementById('armkt_via_name_copy');
    if (button && button.dataset.copyValue === undefined) render();
  });
  function start() {
    observer.observe(document.body, {childList:true, subtree:true});
    load();
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start, {once:true});
})();

/* 5.0.9: PHẦN 3 — logo PAGE bên trái 2 dòng "ID - Tên PAGE" và "Đang dừng/Đang chạy: ... - Còn ...".
 * Logo đặt nổi (absolute) trong khối kết quả nên KHÔNG làm đổi chiều cao 2 dòng; ảnh lấy từ data-image của PAGE
 * trong danh sách PAGE PHẦN 1. Không đủ chỗ bên trái hoặc không có ảnh thì ẩn logo. */
(function () {
  'use strict';
  if (window.__armktStep3PageLogo) return;
  window.__armktStep3PageLogo = true;
  var SIZE = 34, GAP = 8;
  function step3() { return document.getElementById('step_3_container'); }
  function parts() {
    var c = step3(); if (!c) return null;
    var line1 = c.querySelector('#ketqua'); if (!line1 || !line1.parentElement) return null;
    var box = line1.parentElement, line2 = line1.nextElementSibling;
    var idNode = c.querySelector('#result_id_page_copy');
    return { box: box, line1: line1, line2: line2, id: String(idNode && idNode.textContent || '').replace(/\D+/g, '') };
  }
  /* 5.5.4: nhớ logo theo ID PAGE — sau khi tải lại trang, PHẦN 3 hiện trước khi danh sách PAGE PHẦN 1 kịp nạp. */
  var CACHE_KEY = 'armkt_step3_page_logo_cache_v1';
  function cacheRead() { try { var v = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (_) { return {}; } }
  function cacheSave(id, src) {
    try {
      var all = cacheRead(); if (all[id] && all[id].s === src) return;
      all[id] = { s: src, t: Date.now() };
      var keys = Object.keys(all); if (keys.length > 300) keys.sort(function (a, b) { return all[a].t - all[b].t; }).slice(0, keys.length - 300).forEach(function (k) { delete all[k]; });
      localStorage.setItem(CACHE_KEY, JSON.stringify(all));
    } catch (_) {}
  }
  function avatarFor(id) {
    if (!id) return '';
    var select = document.getElementById('page_select');
    if (select) for (var i = 0; i < select.options.length; i++) {
      var o = select.options[i];
      if (String(o.value || '').replace(/\D+/g, '') === id) { var src = String(o.getAttribute('data-image') || ''); if (/^https:\/\//i.test(src)) { cacheSave(id, src); return src; } break; }
    }
    var hit = cacheRead()[id];
    return hit && /^https:\/\//i.test(String(hit.s || '')) ? String(hit.s) : '';
  }
  function textLeft(el) {
    if (!el) return Infinity;
    try { var r = document.createRange(); r.selectNodeContents(el); var rects = r.getClientRects(), m = Infinity; for (var i = 0; i < rects.length; i++) if (rects[i].width > 0) m = Math.min(m, rects[i].left); return m; } catch (_) { return Infinity; }
  }
  var scheduled = 0;
  /* 5.6.5: luôn chừa cột trái 46px cho logo (cách 1) — 2 dòng lùi vào, logo không bao giờ bị ẩn vì tên PAGE dài. */
  function setLogoSpace(p, on) {
    if (p.box.classList.contains('armkt-step3-logo-on') !== on) p.box.classList.toggle('armkt-step3-logo-on', on);
  }
  function place() {
    scheduled = 0;
    var p = parts(); if (!p) return;
    var img = p.box.querySelector(':scope > img.armkt-step3-page-logo');
    var src = avatarFor(p.id);
    var visible = !!(src && p.box.offsetParent !== null && p.line1.offsetHeight);
    if (!visible) { if (img) img.style.display = 'none'; setLogoSpace(p, false); return; }
    if (!img) {
      img = document.createElement('img');
      img.className = 'armkt-step3-page-logo';
      img.alt = ''; img.referrerPolicy = 'no-referrer'; img.decoding = 'async';
      img.setAttribute('aria-hidden', 'true');
      img.style.cssText = 'position:absolute;width:' + SIZE + 'px;height:' + SIZE + 'px;border-radius:50%;object-fit:cover;box-shadow:0 0 0 1px rgba(15,37,48,.14);background:#fff;pointer-events:none;display:none;z-index:1';
      img.addEventListener('error', function () { img.style.display = 'none'; img.dataset.failed = img.src; schedule(); });
      if (getComputedStyle(p.box).position === 'static') p.box.style.position = 'relative';
      p.box.appendChild(img);
    }
    if (img.getAttribute('src') !== src) { img.dataset.failed = ''; img.setAttribute('src', src); }
    if (img.dataset.failed && img.dataset.failed === img.src) { img.style.display = 'none'; setLogoSpace(p, false); return; }
    setLogoSpace(p, true);
    var boxRect = p.box.getBoundingClientRect();
    var head = p.line2 ? (p.line2.querySelector('.heading') || p.line2) : null;
    var top = p.line1.getBoundingClientRect().top;
    var bottom = head ? head.getBoundingClientRect().bottom : p.line1.getBoundingClientRect().bottom;
    var lineLeft = p.line1.getBoundingClientRect().left - boxRect.left;
    img.style.left = Math.round(Math.max(4, lineLeft)) + 'px';
    img.style.top = Math.round((top + bottom) / 2 - boxRect.top - SIZE / 2) + 'px';
    img.style.display = 'block';
  }
  function schedule() { if (!scheduled) scheduled = requestAnimationFrame(place); }
  new MutationObserver(function (records) {
    for (var i = 0; i < records.length; i++) { var t = records[i].target; if (t && t.classList && t.classList.contains('armkt-step3-page-logo')) continue; schedule(); return; }
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'data-image'] });
  window.addEventListener('resize', schedule);
  schedule();
})();

/* 5.5.4: bấm Tên hồ sơ (PHẦN 3 "Hồ sơ: ..." và ô Tên hồ sơ Chrome) để sao chép, có thông báo giống "ĐÃ COPY ID PAGE". */
(function () {
  'use strict';
  if (window.__armktProfileNameCopy) return;
  window.__armktProfileNameCopy = true;
  var SEL = '#myModalABC .armkt-result-profile-name, #myModalABC .armkt-profile-name-value';
  function toast(message, failed) {
    try {
      var old = document.getElementById('armkt_copy_success_toast'); if (old) old.remove();
      var el = document.createElement('div'); el.id = 'armkt_copy_success_toast'; el.textContent = message;
      el.style.cssText = 'position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:2147483647;max-width:90vw;padding:10px 14px;border-radius:10px;font-size:14px;font-weight:700;line-height:1.3;text-align:center;box-shadow:0 8px 24px rgba(0,0,0,.18);'
        + (failed ? 'background:#FEF2F2;color:#991B1B;border:1px solid #FCA5A5' : 'background:#ECFDF5;color:#065F46;border:1px solid #6EE7B7');
      (document.body || document.documentElement).appendChild(el);
      setTimeout(function () { try { el.remove(); } catch (_) {} }, 2200);
    } catch (_) {}
  }
  function copy(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).catch(function () { return legacy(text); });
    return legacy(text);
  }
  function legacy(text) {
    return new Promise(function (resolve, reject) {
      var area = document.createElement('textarea'); area.value = text; area.setAttribute('readonly', '');
      area.style.cssText = 'position:fixed;opacity:0;left:-9999px'; document.body.appendChild(area); area.select();
      var ok = false; try { ok = document.execCommand('copy'); } catch (_) {}
      area.remove(); ok ? resolve() : reject(new Error('copy'));
    });
  }
  document.addEventListener('click', function (event) {
    var node = event.target instanceof Element ? event.target.closest(SEL) : null;
    if (!node) return;
    var name = String(node.textContent || '').replace(/\s+/g, ' ').trim();
    if (!name || name === 'Chưa nhập' || name === 'Chưa đặt tên') return;
    event.preventDefault(); event.stopPropagation();
    copy(name).then(function () { toast('ĐÃ COPY TÊN HỒ SƠ: ' + name); }, function () { toast('KHÔNG THỂ COPY TÊN HỒ SƠ', true); });
  }, true);
  try {
    var style = document.createElement('style'); style.id = 'armkt_profile_name_copy_style';
    style.textContent = SEL.split(',').map(function (s) { return s.trim() + '{cursor:copy}'; }).join('') + '#myModalABC .armkt-result-profile-name:hover,#myModalABC .armkt-profile-name-value:hover{text-decoration:underline dotted}';
    (document.head || document.documentElement).appendChild(style);
  } catch (_) {}
  try { document.querySelectorAll(SEL).forEach(function (n) { n.title = 'Bấm để sao chép Tên hồ sơ'; }); } catch (_) {}
})();

/* 2.9.1: TÊN VIA / LINK VIA còn trống — lần tải danh sách PAGE đầu tiên Facebook không trả tên tài khoản (hay gặp khi hồ sơ
 * vừa được tool mở để QUÉT RANDOM) → tự đọc lại tên tài khoản từ trang chủ Facebook, không cần F5.
 * Chỉ nhận đúng tài khoản đang đăng nhập (cookie c_user), KHÔNG nhận khi dùng Facebook dưới tư cách Trang (có i_user hoặc
 * USER_ID/ACCOUNT_ID khác c_user). Không ghi đè tên đã có; tối đa 6 lần thử đọc trang chủ mỗi lần mở trang.
 * 2.9.7: thêm bản dự phòng tên/link Via theo UID (armkt_facebook_identity_cache_v1, không bị reset QUÉT RANDOM xóa).
 * Tên/link Via bị xóa vì bất kỳ lý do nào mà vẫn đúng tài khoản đang đăng nhập → khôi phục ngay từ bản dự phòng;
 * chưa có bản dự phòng thì đọc lại trang chủ Facebook sau khoảng 3 giây (không chờ 60 giây như trước). */
(() => {
  'use strict';
  if (window.__armktViaIdentityRefreshInstalled) return;
  window.__armktViaIdentityRefreshInstalled = true;
  const KEYS = ['armkt_facebook_name_v1', 'armkt_facebook_url_v1', 'armkt_facebook_uid_v1'];
  const CACHE_KEY = 'armkt_facebook_identity_cache_v1';
  const CACHE_MAX = 5;
  const BAD = ['facebook','meta','home','trang chủ','profile','trang cá nhân','menu','account','tài khoản','see profile','xem trang cá nhân','chưa có dữ liệu'];
  const MAX_TRIES = 6;
  let tries = 0, busy = false, timer = 0;
  const pageFetch = (typeof content !== 'undefined' && content && typeof content.fetch === 'function') ? content.fetch.bind(content) : window.fetch.bind(window);
  function cookie(name) {
    try { const m = document.cookie.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)')); return m ? decodeURIComponent(m[1]) : ''; } catch (_) { return ''; }
  }
  function cleanName(value) {
    const text = String(value || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
    return text.length >= 2 && text.length <= 120 && !BAD.includes(text.toLocaleLowerCase('vi-VN')) ? text : '';
  }
  const cleanUid = (value) => /^\d{5,}$/.test(String(value || '').trim()) ? String(value).trim() : '';
  const validUrl = (value) => /^https:\/\/(?:[\w-]+\.)?facebook\.com\//i.test(String(value || '')) ? String(value) : '';
  const profileUrl = (uid) => 'https://www.facebook.com/profile.php?id=' + encodeURIComponent(uid);
  function readStored() {
    return new Promise((resolve) => {
      try { chrome.storage.local.get(KEYS.concat(CACHE_KEY), (values) => { void chrome.runtime.lastError; resolve(values || {}); }); } catch (_) { resolve({}); }
    });
  }
  function writeStored(values) {
    return new Promise((resolve) => {
      try { chrome.storage.local.set(values, () => { void chrome.runtime.lastError; resolve(); }); } catch (_) { resolve(); }
    });
  }
  function cacheOf(values) {
    const cache = values && values[CACHE_KEY];
    return cache && typeof cache === 'object' && !Array.isArray(cache) ? cache : {};
  }
  /* 2.9.7: ghi bản dự phòng mỗi khi có đủ tên + UID; giữ tối đa 5 tài khoản gần nhất. */
  async function remember(values) {
    const name = cleanName(values[KEYS[0]]), uid = cleanUid(values[KEYS[2]]);
    if (!name || !uid) return;
    const url = validUrl(values[KEYS[1]]) || profileUrl(uid);
    const cache = cacheOf(values), hit = cache[uid];
    if (hit && hit.name === name && hit.url === url) return;
    const next = Object.assign({}, cache);
    next[uid] = {name, url, t: Date.now()};
    Object.keys(next).sort((a, b) => (Number(next[b] && next[b].t) || 0) - (Number(next[a] && next[a].t) || 0)).slice(CACHE_MAX).forEach((k) => { delete next[k]; });
    await writeStored({[CACHE_KEY]: next});
  }
  /* 2.9.7: chỉ khôi phục cho đúng UID đang đăng nhập; UID đang lưu (nếu có) phải trùng. */
  async function restoreFromCache(values, uid) {
    const hit = cacheOf(values)[uid], name = cleanName(hit && hit.name);
    if (!name) return false;
    const nowUid = cleanUid(values[KEYS[2]]);
    if (nowUid && nowUid !== uid) return false;
    const keepUrl = nowUid === uid ? validUrl(values[KEYS[1]]) : '';
    const url = keepUrl && !/\/profile\.php\?/i.test(keepUrl) ? keepUrl : (validUrl(hit.url) || keepUrl || profileUrl(uid));
    await writeStored({[KEYS[0]]: name, [KEYS[1]]: url, [KEYS[2]]: uid});
    return true;
  }
  function setNote(text) { const button = document.getElementById('armkt_via_name_copy'); if (button) button.title = text || ''; }
  function parse(html, uid) {
    const at = html.indexOf('"CurrentUserInitialData"');
    if (at < 0) return null;
    const block = html.slice(at, at + 4000);
    const pick = (key) => {
      const m = block.match(new RegExp('"' + key + '"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"'));
      if (!m) return '';
      try { return JSON.parse('"' + m[1] + '"'); } catch (_) { return m[1]; }
    };
    const account = pick('ACCOUNT_ID'), user = pick('USER_ID');
    if ((account && account !== uid) || (user && user !== uid)) return {actor: true};
    const name = cleanName(pick('NAME'));
    return name ? {name} : null;
  }
  async function attempt() {
    if (busy || !document.getElementById('armkt_via_name_copy')) return;
    const stored = await readStored();
    if (cleanName(stored[KEYS[0]])) { setNote(''); await remember(stored); return; }
    const uid = cleanUid(cookie('c_user'));
    if (!uid) { setNote('Chưa có tên Via: Facebook chưa đăng nhập.'); return; }
    if (cookie('i_user')) { setNote('Chưa có tên Via: Facebook đang dùng dưới tư cách Trang.'); return; }
    if (await restoreFromCache(stored, uid)) { setNote(''); return; }
    if (tries >= MAX_TRIES) return;
    busy = true; tries++;
    try {
      const response = await pageFetch('https://www.facebook.com/', {credentials: 'include', cache: 'no-store'});
      const got = parse(await response.text(), uid);
      if (!got) { setNote('Chưa có tên Via: Facebook chưa trả tên tài khoản; tiện ích tự thử lại.'); return; }
      if (got.actor) { setNote('Chưa có tên Via: Facebook đang dùng dưới tư cách Trang.'); return; }
      const now = await readStored();
      if (cleanName(now[KEYS[0]])) return;
      const nowUid = cleanUid(now[KEYS[2]]);
      if (nowUid && nowUid !== uid) return;
      const keepUrl = nowUid === uid && validUrl(now[KEYS[1]]);
      await writeStored({[KEYS[0]]: got.name, [KEYS[1]]: keepUrl ? now[KEYS[1]] : profileUrl(uid), [KEYS[2]]: uid});
      setNote('');
    } catch (_) {
      setNote('Chưa có tên Via: chưa đọc được trang Facebook; tiện ích tự thử lại.');
    } finally { busy = false; }
  }
  function schedule(ms) { clearTimeout(timer); timer = setTimeout(() => { attempt().catch(() => {}); }, ms); }
  document.addEventListener('armkt:pages-loaded', () => schedule(5000));
  /* 2.9.7: có tên → cập nhật bản dự phòng; tên vừa bị xóa → khôi phục/đọc lại sau ~3 giây, đếm lại số lần thử. */
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !KEYS.some((key) => Object.prototype.hasOwnProperty.call(changes, key))) return;
      readStored().then((values) => {
        if (cleanName(values[KEYS[0]])) return remember(values);
        const lost = changes[KEYS[0]] && cleanName(changes[KEYS[0]].oldValue);
        if (lost) { tries = 0; schedule(3000); }
      }).catch(() => {});
    });
  } catch (_) {}
  setInterval(() => { attempt().catch(() => {}); }, 60000);
  schedule(15000);
})();
