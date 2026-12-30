/* 2.3.8: GIAO DIỆN SÁNG / TỐI CỦA TIỆN ÍCH.
 * - Công tắc SÁNG | TỐI trên thanh đầu, cạnh nút ẨN TIỆN ÍCH; lưu chrome.storage.local (khóa armkt_addon_theme_v1).
 * - Bản Full: web làm việc (Cài đặt → Giao diện tiện ích) gửi chế độ cho cả tài khoản qua addon_control_poll;
 *   control_poll_background.js ghi vào cùng khóa khi web đổi (server_ts mới). Đổi ở đâu sau cùng thì dùng chế độ đó.
 * - Bật tối = thuộc tính html[data-armkt-theme="dark"]. CSS tối chỉ đổi màu, không đổi bố cục:
 *     + css/armkt-theme-dark.css: sinh sẵn từ CSS của tiện ích bằng chính bộ đổi màu dưới đây (node js/armkt_theme_content.js).
 *     + <style> tiện ích tự chèn lúc chạy: đổi màu tại chỗ, chỉ các quy tắc nhắm vào phần tử của tiện ích.
 *     + màu ghi trực tiếp (style="...") trong khung tiện ích: đổi khi tối, trả lại nguyên gốc khi sáng.
 * Không đụng tới giao diện Facebook. */
(function (root) {
  'use strict';

  var ATTR = 'data-armkt-theme';
  var DARK_PREFIX = 'html[' + ATTR + '="dark"]';
  var STORAGE_KEY = 'armkt_addon_theme_v1';

  // Bảng màu tối dùng chung với web làm việc và Tool.
  var BG = {'#fdf0cf':'#3a2e17','#fbfdfd':'#152731','#e7f5f1':'#15392f','#e9eff1':'#22363f','#f1fbf7':'#15392f','#edf3f5':'#22363f','#fbfcfd':'#1a313c','#e6ecee':'#22363f','#eef9f3':'#15392f','#f3f6f7':'#1b2f39','#fbfcfc':'#152731','#ffffff':'#12232d','#f1f5f6':'#172b36','#eef3f4':'#172b36','#f6f9fa':'#152731','#eef1f4':'#0c1820','#fff0f1':'#3a1f26','#fff6e5':'#3a2e17','#d3efe3':'#15392f','#fffaf0':'#33291a','#dbeeee':'#173238','#f5f8f9':'#152731','#f8fafb':'#152731','#e2e9eb':'#22363f','#eaf6f1':'#15392f','#ecf8f3':'#15392f','#fdecee':'#3a1f26','#fef3f2':'#3a1f26','#e8f0fe':'#1b2c45','#eef4ff':'#1b2c45','#f0f6ff':'#1b2c45','#fffbeb':'#33291a','#fef9c3':'#33291a','#fff8e9':'#33291a','#fff7ed':'#33291a','#fef2f2':'#3a1f26','#f0fdf4':'#15392f','#ecfdf5':'#15392f','#f8f9fa':'#152731','#f9fafb':'#152731','#f3f4f6':'#172b36','#e9ecef':'#22363f'};
  var BD = {'#e2e9eb':'#293d48','#d2dde0':'#2f4652','#d7dee1':'#2f4652','#f2c4c7':'#713d47','#f5dfba':'#6b5228','#b9c9cd':'#3b5361','#d3efe3':'#24564a','#dbeeee':'#2b4b52','#c7d6da':'#3b5361','#cbd5e1':'#3b5361','#ffffff':'#2f4652','#dee2e6':'#2f4652','#ced4da':'#3b5361','#e5e7eb':'#2f4652','#d1d5db':'#3b5361','#b5dfc9':'#24564a','#ecd39e':'#6b5228','#f1cf8d':'#6b5228'};
  var TX = {'#0f2530':'#e4edf1','#334c58':'#c3d3da','#62767f':'#98adb8','#8a9ba2':'#7f97a3','#7b9097':'#7f97a3','#9fb0b6':'#7f97a3','#0b8a6f':'#62cfaa','#065f4c':'#62cfaa','#08745d':'#62cfaa','#0b6e58':'#62cfaa','#c0343c':'#f39ca6','#a32830':'#f39ca6','#d64550':'#f39ca6','#1d5fc4':'#8ab4f8','#174ea6':'#8ab4f8','#8a5a00':'#f2c27a','#a86a0c':'#f2c27a','#b45309':'#f2c27a','#0f4150':'#9fd6dc','#0b2530':'#e4edf1','#212529':'#e4edf1','#495057':'#c3d3da','#6c757d':'#98adb8','#000000':'#e4edf1','#333333':'#e4edf1','#80521a':'#f2c27a','#76551a':'#f2c27a'};
  var NAMED = {white: '#ffffff', black: '#000000'};

  function toHex6(c) {
    c = String(c || '').toLowerCase();
    if (NAMED[c]) return NAMED[c];
    var m = c.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
    if (m) return m[1].length === 3 ? '#' + m[1].replace(/./g, '$&$&') : c;
    m = c.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+%?)\s*)?\)$/);
    if (m) {
      if (m[4] !== undefined && parseFloat(m[4]) < (m[4].indexOf('%') >= 0 ? 50 : 0.5)) return '';
      return '#' + [m[1], m[2], m[3]].map(function (v) { var h = Math.max(0, Math.min(255, +v)).toString(16); return h.length < 2 ? '0' + h : h; }).join('');
    }
    return '';
  }
  function rgbOf(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
  function hexOf(a) { return '#' + a.map(function (v) { var h = Math.round(v).toString(16); return h.length < 2 ? '0' + h : h; }).join(''); }
  function avg(a) { return (a[0] + a[1] + a[2]) / 3; }

  // Đổi một màu: kind = bg (nền) | bd (viền) | tx (chữ). Trả '' nếu giữ nguyên.
  function mapColor(raw, kind) {
    var h = toHex6(raw);
    if (!h) return '';
    var table = kind === 'bg' ? BG : kind === 'bd' ? BD : TX;
    if (table[h]) return table[h];
    var c = rgbOf(h), a = avg(c);
    if (kind === 'bg') {
      if (a < 200) return '';
      var base = [0x12, 0x23, 0x2d], k = 0.16;
      return hexOf([0, 1, 2].map(function (i) { return base[i] * (1 - k) + c[i] * k * 0.55; }));
    }
    if (kind === 'bd') return a > 190 ? '#2f4652' : '';
    if (a > 150) return '';
    if (a < 70) return '#e4edf1';
    return hexOf(c.map(function (v) { return v + (255 - v) * 0.5; }));
  }

  var COLOR_TOKEN = /#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b|rgba?\([^()]*\)|\b(?:white|black)\b/g;
  function mapValue(val, kind) {
    return String(val).replace(COLOR_TOKEN, function (tok) { return mapColor(tok, kind) || tok; });
  }

  var PROP = /^(background(?:-color|-image)?|border(?:-(?:top|bottom|left|right))?(?:-color)?|outline(?:-color)?|color|box-shadow|fill|stroke|caret-color|accent-color|--[\w-]+)$/i;
  // Trả giá trị tối cho một khai báo, hoặc null nếu không đổi.
  function mapDecl(prop, val) {
    var p = String(prop).trim().toLowerCase();
    if (!PROP.test(p)) return null;
    var out;
    if (p.indexOf('--') === 0) return null;
    if (p.indexOf('background') === 0) {
      if (/gradient/i.test(val) && /#0b2530|#0f4150|#123a46|#1d6b73/i.test(val)) return null; // thanh đầu giữ nguyên
      out = mapValue(val, 'bg');
    } else if (p.indexOf('border') === 0 || p.indexOf('outline') === 0) out = mapValue(val, 'bd');
    else if (p === 'box-shadow') out = String(val).replace(/rgba\((11|15),\s*(37|23),\s*(48|42),/g, 'rgba(0,0,0,');
    else if (p === 'accent-color') return null;
    else out = mapValue(val, 'tx');
    return out !== val ? out : null;
  }

  // ---- Chuyển một khối CSS sáng thành CSS tối, chỉ cho phần tử của tiện ích ----
  var ADDON_TOKEN = /myModalABC|fchat|armkt|autormkt|select2|#step_\d|#ketqua/i;
  function splitTop(s) {
    var out = [], depth = 0, cur = '', q = '';
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (q) { cur += ch; if (ch === q) q = ''; continue; }
      if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
      if (ch === '(' || ch === '[') depth++;
      else if (ch === ')' || ch === ']') depth--;
      if (ch === ',' && depth === 0) { out.push(cur); cur = ''; continue; }
      cur += ch;
    }
    out.push(cur);
    return out;
  }
  function normSel(p) { return String(p).replace(/\s+/g, ' ').replace(/\s*([>+~])\s*/g, '$1').trim(); }
  var skipSet = null;
  function scopePart(part) {
    var p = part.trim();
    if (skipSet && skipSet[normSel(p)]) return null; // đã có CSS tối viết tay
    if (/armkt_reopen_addon_button|armkt-reopen-addon/.test(p)) return null; // 2.1.6: nút thu nhỏ "Mở lại AutoRMKT" có CSS tối viết tay riêng (Mẫu A) — không tự chuyển màu sáng
    if (!p || /data-bs-theme|\.dark-mode|data-armkt-theme|prefers-color-scheme/i.test(p)) return null;
    if (!ADDON_TOKEN.test(p) && p.indexOf('#') < 0) return null;
    if (/^:root\b/i.test(p)) return null;
    if (/^html(?![\w-])/i.test(p)) return DARK_PREFIX + p.slice(4);
    return DARK_PREFIX + ' ' + p;
  }
  function parseBlock(css, out) {
    var pos = 0, n = css.length;
    while (pos < n) {
      var j = css.indexOf('{', pos);
      if (j < 0) break;
      var sel = css.slice(pos, j).trim();
      if (sel.charAt(0) === '@') {
        var depth = 1, k = j + 1;
        while (k < n && depth) { var c = css.charAt(k); if (c === '{') depth++; else if (c === '}') depth--; k++; }
        if (/^@(media|supports)/i.test(sel)) {
          var inner = [];
          parseBlock(css.slice(j + 1, k - 1), inner);
          if (inner.length) out.push(sel + '{' + inner.join('') + '}');
        }
        pos = k; continue;
      }
      var e = css.indexOf('}', j);
      if (e < 0) break;
      var body = css.slice(j + 1, e);
      pos = e + 1;
      var decls = [];
      body.split(';').forEach(function (d) {
        var c = d.indexOf(':');
        if (c < 0) return;
        var prop = d.slice(0, c).trim(), val = d.slice(c + 1).trim();
        if (!prop || !val) return;
        var mapped = mapDecl(prop, val);
        if (mapped !== null) decls.push(prop + ':' + mapped);
        else if (PROP.test(prop) && prop.indexOf('--') !== 0) decls.push(prop + ':' + val); // giữ đúng thứ tự cascade
      });
      if (!decls.length) continue;
      var parts = splitTop(sel).map(scopePart).filter(Boolean);
      if (!parts.length) continue;
      // Ghi lại mọi quy tắc có màu (kể cả màu giữ nguyên) để bộ chọn mạnh hơn ở CSS sáng vẫn thắng như cũ.
      out.push(parts.join(',') + '{' + decls.join(';') + '}');
    }
    return out;
  }
  // Bộ chọn đã có CSS tối viết tay (html[data-armkt-theme=dark] X) thì không sinh thêm cho X.
  function handwrittenDark(css) {
    var set = {}, re = /html\[data-armkt-theme=["']?dark["']?\]\s*([^{},]+)/g, m;
    while ((m = re.exec(css))) set[normSel(m[1])] = 1;
    return set;
  }
  function convert(css) {
    css = String(css || '').replace(/\/\*[\s\S]*?\*\//g, '');
    skipSet = handwrittenDark(css);
    try { return parseBlock(css, []).join('\n'); } finally { skipSet = null; }
  }

  var api = { convert: convert, mapColor: mapColor, mapDecl: mapDecl, STORAGE_KEY: STORAGE_KEY, ATTR: ATTR };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  root.__armktTheme = api;
  if (typeof document === 'undefined' || typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return;
  if (root.__armktThemeLoaded) return;
  root.__armktThemeLoaded = true;

  // ---- Chạy trong trang ----
  /* 2.3.5: chưa chọn thì mặc định TỰ ĐỘNG (SÁNG 6:00–18:00, TỐI 18:00–6:00). */
  var mode = (function () { var h = new Date().getHours(); return h >= 6 && h < 18 ? 'light' : 'dark'; })();
  /* 2.7.8: lựa chọn của người dùng: light | dark | auto. 2.8.0: auto = theo GIỜ — SÁNG từ 6:00 đến trước 18:00, còn lại TỐI (giờ trên máy). */
  var pref = 'auto';
  function normPref(v) { return v === 'light' || v === 'dark' || v === 'auto' ? v : 'auto'; }
  var AUTO_LIGHT_FROM = 6, AUTO_DARK_FROM = 18;
  function autoMode() { var h = new Date().getHours(); return h >= AUTO_LIGHT_FROM && h < AUTO_DARK_FROM ? 'light' : 'dark'; }
  function effective(p) { return p === 'auto' ? autoMode() : (p === 'light' ? 'light' : 'dark'); }
  var RUNTIME_ID = 'armkt-theme-dark-runtime';
  var ROOT_SEL = '#myModalABC,[id^="armkt"],[id^="autoRMKT"],[class*="armkt-"],[class*="autoRMKT-"],.select2-container';
  var styleCache = typeof WeakMap === 'function' ? new WeakMap() : null;
  var inlineSaved = typeof WeakMap === 'function' ? new WeakMap() : null;
  var touched = [];
  var observer = null, sweepTimer = 0, ensureTimer = 0;

  function isDark() { return mode === 'dark'; }

  function applyAttr() {
    var html = document.documentElement;
    if (html && html.getAttribute(ATTR) !== mode) html.setAttribute(ATTR, mode);
  }

  // <style> của tiện ích chèn lúc chạy → một <style> tối gom chung.
  function rebuildRuntimeStyles() {
    var out = [];
    var list = document.getElementsByTagName('style');
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el.id === RUNTIME_ID) continue;
      var text = el.textContent || '';
      var hit = styleCache && styleCache.get(el);
      if (!hit || hit.text !== text) {
        hit = { text: text, css: text && ADDON_TOKEN.test(text) ? convert(text) : '' };
        if (styleCache) styleCache.set(el, hit);
      }
      if (hit.css) out.push(hit.css);
    }
    var css = out.join('\n');
    var tag = document.getElementById(RUNTIME_ID);
    if (!tag) {
      tag = document.createElement('style');
      tag.id = RUNTIME_ID;
      (document.head || document.documentElement).appendChild(tag);
    }
    if (tag.textContent !== css) tag.textContent = css;
  }

  var INLINE_PROPS = [['background-color', 'bg'], ['color', 'tx'], ['border-color', 'bd'], ['border-top-color', 'bd'], ['border-bottom-color', 'bd'], ['border-left-color', 'bd'], ['border-right-color', 'bd']];
  function mapInline(el) {
    var st = el.style;
    if (!st || !inlineSaved) return;
    var saved = inlineSaved.get(el);
    for (var i = 0; i < INLINE_PROPS.length; i++) {
      var prop = INLINE_PROPS[i][0], cur = st.getPropertyValue(prop);
      if (!cur) continue;
      if (saved && saved[prop] && saved[prop].dark === cur) continue; // màu tối do mình ghi
      var dark = mapColor(cur, INLINE_PROPS[i][1]);
      if (!dark) continue;
      if (!saved) { saved = {}; inlineSaved.set(el, saved); touched.push(el); }
      saved[prop] = { light: cur, prio: st.getPropertyPriority(prop), dark: '' };
      st.setProperty(prop, dark, 'important');
      saved[prop].dark = st.getPropertyValue(prop);
    }
  }
  function restoreInline() {
    if (!inlineSaved) return;
    touched.forEach(function (el) {
      var saved = inlineSaved.get(el);
      if (!saved) return;
      Object.keys(saved).forEach(function (prop) {
        var s = saved[prop];
        if (el.style.getPropertyValue(prop) === s.dark) el.style.setProperty(prop, s.light, s.prio);
      });
      inlineSaved.delete(el);
    });
    touched = [];
  }
  function sweepInline() {
    var roots = document.querySelectorAll(ROOT_SEL);
    for (var i = 0; i < roots.length; i++) {
      var r = roots[i];
      if (r.hasAttribute('style')) mapInline(r);
      var els = r.querySelectorAll('[style]');
      for (var j = 0; j < els.length; j++) mapInline(els[j]);
    }
    if (touched.length > 400) touched = touched.filter(function (el) { return el.isConnected; });
  }

  var stylesDirty = true;
  function sweep() {
    sweepTimer = 0;
    if (!isDark()) return;
    if (stylesDirty) { stylesDirty = false; try { rebuildRuntimeStyles(); } catch (_) {} }
    try { sweepInline(); } catch (_) {}
  }
  function scheduleSweep(delay) {
    if (sweepTimer || !isDark()) return;
    sweepTimer = setTimeout(sweep, delay == null ? 120 : delay);
  }

  function relevant(records) {
    for (var i = 0; i < records.length; i++) {
      var r = records[i], t = r.target;
      if (r.type === 'attributes') { if (t && t.closest && t.closest(ROOT_SEL)) return true; continue; }
      if (t && t.nodeName === 'STYLE') { if (t.id !== RUNTIME_ID) return 'style'; continue; }
      var add = r.addedNodes, hit = false;
      for (var j = 0; j < add.length; j++) {
        var n = add[j];
        if (n.nodeType !== 1) continue;
        if (n.nodeName === 'STYLE') { if (n.id !== RUNTIME_ID) return 'style'; continue; }
        if (n.firstElementChild && n.getElementsByTagName('style').length && (n.closest(ROOT_SEL) || n.querySelector(ROOT_SEL))) return 'style';
        if (n.closest(ROOT_SEL) || (n.firstElementChild && n.querySelector(ROOT_SEL))) hit = true;
      }
      if (hit) return true;
    }
    return false;
  }
  function startObserver() {
    if (observer || typeof MutationObserver !== 'function') return;
    observer = new MutationObserver(function (records) {
      if (!isDark()) return;
      var r = relevant(records);
      if (!r) return;
      if (r === 'style') stylesDirty = true;
      scheduleSweep();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true, characterData: false, attributes: true, attributeFilter: ['style'] });
  }
  function stopObserver() { if (observer) { observer.disconnect(); observer = null; } }

  // ---- Công tắc SÁNG | TỐI ----
  var SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  var AUTO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17a8.5 8.5 0 0 0 0-17z" fill="currentColor"/></svg>';
  var MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
  function syncSwitch() {
    var btns = document.querySelectorAll('.armkt-theme-switch [data-armkt-theme-set]');
    for (var i = 0; i < btns.length; i++) {
      var on = btns[i].getAttribute('data-armkt-theme-set') === pref;
      btns[i].classList.toggle('is-on', on);
      btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }
  function ensureSwitch() {
    applyAttr();
    var host = document.querySelector('#myModalABC .armkt-header-version-actions');
    if (!host || host.querySelector('.armkt-theme-switch')) return;
    var wrap = document.createElement('span');
    wrap.className = 'armkt-theme-switch';
    wrap.setAttribute('role', 'group');
    wrap.setAttribute('aria-label', 'Giao diện tiện ích');
    wrap.innerHTML = '<button type="button" data-armkt-theme-set="auto" title="Tự động theo giờ: SÁNG 6:00–18:00, TỐI 18:00–6:00">' + AUTO + '<span>TỰ ĐỘNG</span></button>'
      + '<button type="button" data-armkt-theme-set="light" title="Giao diện sáng">' + SUN + '<span>SÁNG</span></button>'
      + '<button type="button" data-armkt-theme-set="dark" title="Giao diện tối">' + MOON + '<span>TỐI</span></button>';
    wrap.addEventListener('click', function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest('[data-armkt-theme-set]') : null;
      if (!b) return;
      ev.preventDefault(); ev.stopPropagation();
      setLocal(b.getAttribute('data-armkt-theme-set'));
    }, true);
    var hide = host.querySelector('#armkt_hide_addon_button');
    host.insertBefore(wrap, hide || null);
    syncSwitch();
  }

  function setMode(next) {
    next = next === 'dark' ? 'dark' : 'light';
    var changed = next !== mode;
    mode = next;
    applyAttr();
    syncSwitch();
    if (!changed) return;
    if (isDark()) { stylesDirty = true; startObserver(); sweep(); }
    else {
      stopObserver();
      if (sweepTimer) { clearTimeout(sweepTimer); sweepTimer = 0; }
      var tag = document.getElementById(RUNTIME_ID);
      if (tag) tag.textContent = '';
      restoreInline();
    }
  }

  function setPref(next) {
    pref = normPref(next);
    setMode(effective(pref));
    syncSwitch();
  }

  function setLocal(next) {
    next = normPref(next);
    setPref(next);
    try {
      chrome.storage.local.get(STORAGE_KEY, function (res) {
        var cur = (res && res[STORAGE_KEY]) || {};
        var val = { mode: next, server_ts: +cur.server_ts || 0, source: 'addon', updated_at: Date.now() };
        var o = {}; o[STORAGE_KEY] = val;
        try { chrome.storage.local.set(o); } catch (_) {}
      });
    } catch (_) {}
  }

  try {
    chrome.storage.local.get(STORAGE_KEY, function (res) {
      var v = res && res[STORAGE_KEY];
      setPref(v && v.mode);
    });
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area !== 'local' || !changes[STORAGE_KEY]) return;
      var v = changes[STORAGE_KEY].newValue;
      setPref(v && v.mode);
    });
  } catch (_) {}
  /* 2.8.0: TỰ ĐỘNG theo giờ — kiểm tra lại mỗi 30 giây, tới 6:00 / 18:00 thì tự đổi. */
  setInterval(function () { if (pref === 'auto' && effective('auto') !== mode) setMode(effective('auto')); }, 30000);

  applyAttr();
  // 2.4.9: mặc định TỐI → bật bộ đổi màu ngay từ đầu (setMode chỉ chạy khi chế độ đổi).
  if (isDark()) { startObserver(); scheduleSweep(0); }
  ensureSwitch();
  ensureTimer = setInterval(function () {
    try { ensureSwitch(); } catch (_) {}
    if (isDark()) scheduleSweep(0);
  }, 1500);
})(typeof globalThis !== 'undefined' ? globalThis : this);

/* 2.0.8: GIAO DIỆN TỐI — nút có màu của tiện ích đồng bộ kiểu nút LƯU trên web (nền trong mờ theo đúng màu gốc của nút
 * + viền cùng màu + chữ sáng). Giữ màu gốc từng nút (xanh / đỏ / vàng / tím…); nút xám trung tính và nút đã trong suốt giữ nguyên.
 * Chỉ áp cho nút nằm trong giao diện tiện ích (#myModalABC, phần tử id / class "armkt…"), không đụng nút của Facebook. */
/* 2.9.4: CHẠY SAU LƯỢT DÀN TRANG. Đo / tô nút ngay lúc Facebook đang chèn ảnh tải trước (<link rel=preload>) bắt Chrome dàn lại
 * cả trang trong vùng riêng của tiện ích → Chrome không dùng được ảnh đã tải trước, tải lại và ghi cảnh báo "A preload for … is not
 * used because it is a cross-world-for-csp resource mismatch" (trang Extensions › Errors). ResizeObserver báo NGAY SAU bước dàn
 * trang của trình duyệt → lúc đó bố cục đã xong, đọc kích thước không bắt dàn lại trang Facebook. Thẻ đang ẩn (không vẽ) thì chờ
 * đến khi hiện lại; trình duyệt không báo trong 3 giây thì chạy như cũ. Không đổi cách đo / căn / tô. */
(function () {
  'use strict';
  if (window.__armktAfterLayout) return;
  var queue = [], el = null, ro = null, fb = 0;
  function flush() {
    clearTimeout(fb); fb = 0;
    try { if (ro && el) ro.unobserve(el); } catch (e) {}
    var list = queue; queue = [];
    for (var i = 0; i < list.length; i++) { try { list[i](); } catch (e) {} }
  }
  function arm() {
    if (!queue.length || fb) return;
    if (document.hidden) return; /* chạy khi thẻ hiện lại (visibilitychange) */
    if (typeof ResizeObserver !== 'function' || !document.documentElement) { fb = setTimeout(flush, 0); return; }
    if (!el || !el.isConnected) {
      el = document.createElement('i'); el.setAttribute('aria-hidden', 'true'); el.id = 'armkt-after-layout';
      el.style.cssText = 'position:fixed;left:-20px;top:-20px;width:1px;height:1px;visibility:hidden;pointer-events:none;contain:strict';
      document.documentElement.appendChild(el);
    }
    if (!ro) ro = new ResizeObserver(function () { if (queue.length) flush(); });
    try { ro.unobserve(el); ro.observe(el); } catch (e) {}
    fb = setTimeout(flush, 3000);
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) arm(); });
  window.__armktAfterLayout = function (fn) { queue.push(fn); arm(); };
})();

(function () {
  'use strict';
  if (window.__armktDarkTint) return; window.__armktDarkTint = true;
  var ROOTS = '#myModalABC,[id^="armkt"],[class*="armkt-"]';
  var BTN = 'button,.btn,input[type="button"],input[type="submit"]';
  var CSS = 'html[data-armkt-theme="dark"] .armkt-tint:not(#armkt-x1):not(#armkt-x2):not(#armkt-x3):not(#armkt-x4){background:rgba(var(--armkt-tint),.16)!important;background-image:none!important;border-color:rgba(var(--armkt-tint),.55)!important;color:var(--armkt-tint-ink)!important;box-shadow:none!important;text-shadow:none!important}'
    + 'html[data-armkt-theme="dark"] .armkt-tint:not(#armkt-x1):not(#armkt-x2):not(#armkt-x3):not(#armkt-x4):hover:not(:disabled){background:rgba(var(--armkt-tint),.26)!important;border-color:rgba(var(--armkt-tint),.8)!important}'
    + 'html[data-armkt-theme="dark"] .armkt-tint:not(#armkt-x1):not(#armkt-x2):not(#armkt-x3):not(#armkt-x4) *{color:inherit!important}';
  function dark() { var h = document.documentElement; return !!h && h.getAttribute('data-armkt-theme') === 'dark'; }
  function style() {
    if (document.getElementById('armkt-dark-tint-css')) return;
    var s = document.createElement('style'); s.id = 'armkt-dark-tint-css'; s.textContent = CSS;
    (document.head || document.documentElement).appendChild(s);
  }
  function rgba(str) {
    var m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?\s*\)/.exec(str || '');
    return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]] : null;
  }
  function sig(b) { return b.className.replace(/\barmkt-tint\b/g, '').trim() + '|' + (b.disabled ? 1 : 0); }
  function untint(b) { b.classList.remove('armkt-tint'); b.style.removeProperty('--armkt-tint'); b.style.removeProperty('--armkt-tint-ink'); }
  function tint(b) {
    if (b.classList.contains('armkt-remove-selected-image') && b.classList.contains('armkt-tint')) untint(b); /* 2.3.0: nút × xóa ảnh có màu viết tay (đỏ) — không tô nhạt */
    if (b.classList.contains('armkt-remove-selected-image')) return;
    if (b.id === 'armkt_reopen_addon_button') { if (b.classList.contains('armkt-tint')) untint(b); return; } /* 2.1.6: nút thu nhỏ có màu tối Mẫu A viết tay — không tô */
    if (b.id === 'armkt-maintenance-badge' || b.id === 'armkt-access-chip') { if (b.classList.contains('armkt-tint')) untint(b); return; } /* 2.8.1: nhãn khóa thu gọn nổi trên Facebook có màu tối viết tay (maintenance-status.css) — tô nền trong mờ thì chữ Facebook hiện xuyên qua */
    var s = sig(b);
    if (b.__armktTintSig === s) return;
    untint(b);
    b.__armktTintSig = sig(b);
    var cs = getComputedStyle(b);
    var c = rgba(cs.backgroundColor);
    if ((!c || c[3] < 0.85) && /gradient/.test(cs.backgroundImage)) c = rgba(cs.backgroundImage);
    if (!c || c[3] < 0.85) return;
    var mx = Math.max(c[0], c[1], c[2]), mn = Math.min(c[0], c[1], c[2]);
    if (mx - mn < 28) return;
    /* Giữ sắc màu gốc, nâng độ sáng (kênh lớn nhất = 230) để nút màu tối vẫn rõ trên nền tối; chữ = màu đó pha 30% trắng. */
    var f = 230 / Math.max(mx, 1), br = c.slice(0, 3).map(function (v) { return Math.min(255, Math.round(v * f)); });
    var ink = br.map(function (v) { return Math.round(v + (255 - v) * 0.3); });
    b.style.setProperty('--armkt-tint', br.join(','));
    b.style.setProperty('--armkt-tint-ink', 'rgb(' + ink.join(',') + ')');
    b.classList.add('armkt-tint');
    b.__armktTintSig = sig(b);
  }
  function scan() {
    var on = dark();
    if (on) style();
    var roots = document.querySelectorAll(ROOTS), seen = new Set();
    for (var i = 0; i < roots.length; i++) {
      var r = roots[i]; if (seen.has(r)) continue;
      var list = r.matches(BTN) ? [r] : [];
      list = list.concat(Array.prototype.slice.call(r.querySelectorAll(BTN)));
      for (var j = 0; j < list.length; j++) {
        var b = list[j]; if (seen.has(b)) continue; seen.add(b);
        if (on) tint(b); else if (b.classList.contains('armkt-tint')) { untint(b); b.__armktTintSig = ''; }
      }
    }
  }
  var t = 0;
  function soon() { if (!t) t = setTimeout(function () { var go = function () { t = 0; try { scan(); } catch (e) {} }; if (window.__armktAfterLayout) window.__armktAfterLayout(go); else go(); }, 60); } /* 2.9.4: sau lượt dàn trang */
  try { new MutationObserver(soon).observe(document.documentElement, { attributes: true, attributeFilter: ['data-armkt-theme'] }); } catch (e) {}
  setInterval(function () { if (dark() || document.querySelector('.armkt-tint')) soon(); }, 900);
  soon();
})();

/* 2.0.9: CĂN ICON THEO TÂM CHỮ HOA trong nút của tiện ích (phông mỗi máy khác nhau làm chữ cao / thấp hơn icon 0,5–2px).
 * Đo ngay trong nút: tạm bọc chữ + mốc chân chữ (trả nguyên trong cùng lượt), chiều cao chữ hoa đo bằng canvas ở cỡ 100px;
 * dịch icon (svg / i / img đứng trực tiếp trong nút) bằng thuộc tính translate. Chỉ nút của giao diện tiện ích. */
(function () {
  'use strict';
  if (window.__armktIcAlign) return; window.__armktIcAlign = true;
  var ROOTS = '#myModalABC,[id^="armkt"],[class*="armkt-"]';
  var BTN = 'button,.btn,[role="button"]';
  var caps = {};
  function capOf(cs) {
    var k = cs.fontWeight + '|' + cs.fontSize + '|' + cs.fontFamily;
    if (k in caps) return caps[k];
    var v = 0;
    try { var c = document.createElement('canvas').getContext('2d'); c.font = cs.fontWeight + ' 100px ' + cs.fontFamily; v = (c.measureText('H').actualBoundingBoxAscent || 0) * parseFloat(cs.fontSize) / 100; } catch (e) {}
    caps[k] = v; return v;
  }
  function textNode(b) { var w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT); for (var n = w.nextNode(); n; n = w.nextNode()) if (n.textContent.trim() && !(n.parentElement && n.parentElement.closest('svg'))) return n; return null; }
  var own = false;
  /* 2.2.2: run() chạy mỗi 2,5 giây qua mọi nút; mỗi nút bọc/gỡ chữ để đo → trình duyệt dàn lại bố cục mỗi nút
   * (đo: đứng tới 1,7 giây/lượt khi ô Danh sách khách hàng có 100.000 dòng). Nút không đổi class / chữ / kích thước
   * so với lần căn trước thì bỏ qua — kết quả căn vẫn y như cũ. */
  var alignSig = new WeakMap();
  function align(b) {
    var s = b.className + '|' + b.textContent + '|' + b.offsetWidth + 'x' + b.offsetHeight + '|' + (document.fonts && document.fonts.status || '');
    if (alignSig.get(b) === s) return;
    alignSig.set(b, s);
    alignNow(b);
  }
  function alignNow(b) {
    var icon = null;
    for (var i = 0; i < b.children.length; i++) { var ch = b.children[i]; if (/^(svg|i|img)$/i.test(ch.tagName)) { icon = ch; break; } }
    if (!icon) return;
    var br = b.getBoundingClientRect(); if (br.height < 2) return;
    var tn = textNode(b); if (!tn) return;
    var cap = capOf(getComputedStyle(tn.parentElement)); if (!(cap > 0)) return;
    var parent = tn.parentNode, next = tn.nextSibling, wrap = document.createElement('span'), mk = document.createElement('span');
    mk.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
    own = true;
    var base = NaN, lines = 0;
    try { parent.insertBefore(wrap, tn); wrap.appendChild(tn); wrap.appendChild(mk); lines = wrap.getClientRects().length; base = mk.getBoundingClientRect().top; }
    finally { if (next && next.parentNode === parent) parent.insertBefore(tn, next); else parent.insertBefore(tn, wrap); wrap.remove(); }
    if (!(base > -1e6) || lines !== 1) return;
    var cur = parseFloat(icon.getAttribute('data-armkt-ic-dy') || '0') || 0;
    var ir = icon.getBoundingClientRect(); if (ir.height < 2) return;
    var dy = Math.round(((base - cap / 2) - ((ir.top + ir.bottom) / 2 - cur)) * 4) / 4;
    if (Math.abs(dy) > 6) return;
    if (dy === cur) return;
    icon.setAttribute('data-armkt-ic-dy', String(dy));
    icon.style.translate = dy ? ('0 ' + dy + 'px') : '';
  }
  var t = 0;
  function run() { t = 0; own = true; try { var roots = document.querySelectorAll(ROOTS), seen = new Set(); for (var i = 0; i < roots.length; i++) { var list = roots[i].matches(BTN) ? [roots[i]] : []; list = list.concat(Array.prototype.slice.call(roots[i].querySelectorAll(BTN))); for (var j = 0; j < list.length; j++) { if (seen.has(list[j])) continue; seen.add(list[j]); try { align(list[j]); } catch (e) {} } } } finally { setTimeout(function () { own = false; }, 0); } }
  function soon(d) { if (!t) t = setTimeout(function () { if (window.__armktAfterLayout) window.__armktAfterLayout(run); else requestAnimationFrame(run); }, d || 80); } /* 2.9.4: đo nút sau lượt dàn trang */
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { soon(0); }).catch(function () {});
  document.addEventListener('click', function () { soon(120); }, true);
  window.addEventListener('resize', function () { soon(200); });
  setInterval(function () { if (!own && document.querySelector('#myModalABC')) soon(0); }, 2500);
  soon(300);
})();
