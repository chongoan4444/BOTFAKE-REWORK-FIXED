/*
 * 2.7.2: KHÓA AUTORMKT KHI HỒ SƠ ĐANG BẬT TIỆN ÍCH XUNG ĐỘT ĐÃ BIẾT (Mẫu A — khóa toàn màn hình).
 * Zoo Inbox Tool dùng chung bộ mã FB Auto: gắn bộ bắt sự kiện jQuery lên document cho 37 ID trùng với bảng AutoRMKT
 * (btn_send_message, page_select, list_customer…). Bấm GỬI TIN thì nó khóa nút trước → jQuery bỏ qua bộ bắt của AutoRMKT
 * → không gửi; đổi PAGE thì nó xóa trắng danh sách khách. Không sửa được từ phía AutoRMKT nên bắt khách tắt nó.
 * Dò không cần thêm quyền: tiện ích đó công khai icon cho mọi trang → tải được = đang bật trên hồ sơ này.
 * Luồng: trang + bảng AutoRMKT tải xong → dò 1 lần → có thì phủ khóa toàn màn, dừng chiến dịch đang chạy (lệnh TẠM DỪNG
 * thủ công sẵn có), ghi 1 dòng Chẩn đoán (alert). Trong lúc khóa: 2 giây dò lại + dừng lại nếu có lệnh chạy; dò không
 * thấy nữa → hộp xanh "ĐÃ TẮT" chỉ còn nút TẢI LẠI FACEBOOK (phần tiện ích kia đã chèn vào trang chỉ mất khi tải lại).
 * Chỉ Chrome (Firefox mỗi máy một mã tiện ích ngẫu nhiên, không dò được theo cách này).
 * 2.7.3: lần dò thấy đầu tiên giữ luôn icon vừa tải (đổi sang data:) để hiện LOGO THẬT của tiện ích đó trong hộp khóa;
 * giữ cả sau khi đã tắt (lúc đó không tải lại được). Ảnh lỗi / không có → quay về chữ cái đầu như cũ.
 * 2.7.4: dò THEO TÊN qua nền (addon_conflict_lock_background.js, chrome.management): mọi tiện ích đang bật có tên chứa
 * "auto inbox" / "zoo inbox" (vd Auto Inbox Plus, Facebook Auto Inbox) hoặc ID đã biết. Không hỏi được nền → dò icon theo ID như cũ.
 * Hộp khóa liệt kê được nhiều tiện ích, mỗi cái 1 nút MỞ TRANG TẮT; chỉ chuyển hộp xanh khi TẤT CẢ đã tắt.
 * 3.2.0: hộp gọn lại — đầu 34px một dòng, nút + dòng chờ chung hàng dưới cùng; cửa sổ thấp thì các bước viết nối nhau, phần chữ
 * tự cuộn, đầu và nút luôn thấy. Bỏ dòng ID tiện ích; hộp đỏ bỏ dòng phụ ở đầu và "Phát hiện lúc" (hộp xanh vẫn còn).
 */
(function () {
  'use strict';
  if (window.__armktAddonConflictLock) return;
  window.__armktAddonConflictLock = true;
  try { if (/^moz-extension:/i.test(chrome.runtime.getURL(''))) return; } catch (_) { return; }
  if (window.top !== window) return;

  var KNOWN = [{ id: 'gdclpofiddpjpinlgfanehngcbjdmcfa', name: 'Zoo Inbox Tool', path: 'icon/icon.png' }];
  var ROOT_ID = 'armkt_conflict_lock';
  var ACTION_STATUS = 'ARMKT_BG_CAMPAIGN_STATUS_V2', ACTION_PAUSE = 'ARMKT_BG_CAMPAIGN_PAUSE_V2';
  var OPEN_ACTION = 'ARMKT_CONFLICT_LOCK_OPEN_V1', SCAN_ACTION = 'ARMKT_CONFLICT_LOCK_SCAN_V1';
  var items = [], stage = 0, detectedAt = '', lastCheckAt = '', timer = 0, logos = {};

  function two(n) { return (n < 10 ? '0' : '') + n; }
  function stamp() { var d = new Date(); return two(d.getHours()) + ':' + two(d.getMinutes()) + ':' + two(d.getSeconds()) + ' ' + two(d.getDate()) + '/' + two(d.getMonth() + 1) + '/' + d.getFullYear(); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function probe(ext) {
    var ctl = typeof AbortController === 'function' ? new AbortController() : null;
    var t = setTimeout(function () { try { ctl && ctl.abort(); } catch (_) {} }, 4000);
    return fetch('chrome-extension://' + ext.id + '/' + ext.path, { cache: 'no-store', signal: ctl ? ctl.signal : undefined })
      .then(function (r) {
        if (!r.ok) return false;
        if (logos[ext.id]) return true;
        return r.blob().then(toDataUrl).then(function (u) { if (/^data:image\//.test(u)) logos[ext.id] = u; return true; }, function () { return true; });
      }, function () { return false; })
      .then(function (ok) { clearTimeout(t); return ok; });
  }
  function toDataUrl(blob) {
    return new Promise(function (resolve, reject) {
      if (!blob || !blob.size || blob.size > 512 * 1024) { reject(); return; }
      var fr = new FileReader();
      fr.onload = function () { resolve(String(fr.result || '')); };
      fr.onerror = reject;
      fr.readAsDataURL(blob);
    });
  }
  function probeKnown() {
    return Promise.all(KNOWN.map(probe)).then(function (res) {
      return KNOWN.filter(function (k, i) { return res[i]; }).map(function (k) { return { id: k.id, name: k.name }; });
    });
  }
  /* Danh sách tiện ích xung đột đang bật: [{id, name}] (rỗng = không có). */
  function detect() {
    return send({ action: SCAN_ACTION }).then(function (r) {
      if (!r || !r.ok || !Array.isArray(r.list)) return probeKnown();
      var list = r.list.filter(function (e) { return e && /^[a-p]{32}$/.test(String(e.id || '')); }).map(function (e) {
        if (!logos[e.id] && /^data:image\//.test(String(e.icon || ''))) logos[e.id] = String(e.icon);
        return { id: String(e.id), name: String(e.name || e.id).slice(0, 80) };
      });
      /* tiện ích đã biết có icon công khai: lấy logo thật nếu nền chưa đọc được */
      return Promise.all(list.map(function (e) {
        var k = KNOWN.filter(function (x) { return x.id === e.id; })[0];
        return k && !logos[e.id] ? probe(k) : null;
      })).then(function () { return list; });
    });
  }
  function merge(list) {
    items.forEach(function (it) { it.on = false; });
    list.forEach(function (e) {
      var it = items.filter(function (x) { return x.id === e.id; })[0];
      if (!it) { it = { id: e.id, name: e.name }; items.push(it); }
      it.on = true; it.name = e.name || it.name;
    });
  }
  function anyOn() { return items.some(function (it) { return it.on; }); }

  function send(msg) {
    return new Promise(function (resolve) {
      try { chrome.runtime.sendMessage(msg, function (r) { void chrome.runtime.lastError; resolve(r || null); }); } catch (_) { resolve(null); }
    });
  }
  /* Dừng chiến dịch đang chạy bằng đúng lệnh TẠM DỪNG thủ công (không tự chạy lại); khách bấm CHẠY TIẾP sau khi gỡ khóa. */
  function pauseRunning() {
    return send({ action: ACTION_STATUS }).then(function (r) {
      var st = r && (r.state || r);
      if (st && st.status === 'running') return send({ action: ACTION_PAUSE });
    });
  }

  var CSS = '#' + ROOT_ID + '{position:fixed;inset:0;z-index:2147483647;background:rgba(15,23,32,.58);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;font:13.5px/1.45 Inter,"Segoe UI",system-ui,sans-serif;color:#1c2733}'
    + '#' + ROOT_ID + ' *{box-sizing:border-box}'
    + '#' + ROOT_ID + ' .acl-box{display:flex;flex-direction:column;width:440px;max-width:100%;max-height:100%;overflow:hidden;background:#fff;border:1px solid #e2e7ec;border-radius:12px;box-shadow:0 14px 44px rgba(0,0,0,.3)}'
    + '#' + ROOT_ID + ' .acl-h{display:flex;flex:none;gap:8px;align-items:center;min-height:34px;padding:7px 12px;background:linear-gradient(100deg,#4c0b0b,#931c1c 55%,#cc4747);color:#fff}'
    + '#' + ROOT_ID + ' .acl-ico{flex:none}'
    + '#' + ROOT_ID + ' .acl-ico svg{display:block;width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}'
    + '#' + ROOT_ID + ' .acl-h b{min-width:0;font-size:15px;font-weight:700;line-height:1.3;overflow-wrap:anywhere;text-box:trim-both cap alphabetic}'
    + '#' + ROOT_ID + ' .acl-b{flex:0 1 auto;min-height:0;padding:10px 12px 0;overflow:auto;scrollbar-width:thin}'
    + '#' + ROOT_ID + ' .acl-b p{margin:0 0 8px;font-size:inherit;line-height:inherit;overflow-wrap:anywhere}'
    + '#' + ROOT_ID + ' .acl-b p.acl-n{margin-bottom:3px;font-size:12.5px;line-height:1.35;color:#5d6b79}'
    + '#' + ROOT_ID + ' .acl-ext{display:flex;gap:9px;align-items:center;border:1px solid #e2e7ec;border-radius:8px;padding:6px 9px;background:#f6f8fa;margin-bottom:8px}'
    + '#' + ROOT_ID + ' .acl-ei{width:26px;height:26px;border-radius:7px;background:#f59e0b;color:#fff;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;flex:none;overflow:hidden}'
    + '#' + ROOT_ID + ' .acl-ei.acl-logo{background:#fff;border:1px solid #e2e7ec}'
    + '#' + ROOT_ID + ' .acl-ei img{width:100%;height:100%;object-fit:contain;display:block;margin:0;padding:0;border:0;max-width:none}'
    + '#' + ROOT_ID + ' .acl-en{min-width:0;flex:1}'
    + '#' + ROOT_ID + ' .acl-en b{display:block;font-size:13px;font-weight:700;line-height:1.3;overflow-wrap:anywhere}'
    + '#' + ROOT_ID + ' .acl-list{display:grid;gap:5px;margin-bottom:8px}'
    + '#' + ROOT_ID + ' .acl-list .acl-ext{margin-bottom:0;flex-wrap:wrap}'
    + '#' + ROOT_ID + ' .acl-list .acl-en{flex:1 1 130px}'
    + '#' + ROOT_ID + ' .acl-ext.acl-off .acl-pill{color:#17804a;background:#e6f6ec;border-color:#b7e2c7}'
    + '#' + ROOT_ID + ' button.acl-row-btn{flex:none;min-height:26px;padding:2px 9px;font-size:12px}'
    + '#' + ROOT_ID + ' .acl-pill{font:700 11px/1 Inter,sans-serif;padding:4px 7px;border-radius:7px;border:1px solid #f3c2c2;color:#c62828;background:#fdecec;white-space:nowrap}'
    + '#' + ROOT_ID + ' ol{counter-reset:acl;display:grid;gap:4px;margin:0;padding:0;list-style:none}'
    + '#' + ROOT_ID + ' li{counter-increment:acl;position:relative;margin:0;padding:0 0 0 25px;font-size:13px;line-height:1.4}'
    + '#' + ROOT_ID + ' li::before{content:counter(acl);position:absolute;left:0;top:0;display:grid;place-items:center;width:18px;height:18px;border-radius:6px;background:#e3f3ef;color:#08755e;font-size:11px;font-weight:700;line-height:1}'
    + '#' + ROOT_ID + ' li.acl-done{color:#5d6b79;text-decoration:line-through}'
    + '#' + ROOT_ID + ' li.acl-done::before{background:#17804a;color:#fff}'
    + '#' + ROOT_ID + ' .acl-btns{display:flex;flex:none;flex-wrap:wrap;align-items:center;gap:6px 8px;padding:10px 12px 12px}'
    + '#' + ROOT_ID + ' button{flex:0 1 auto;max-width:100%;font:700 13px/1.25 Inter,sans-serif;border-radius:8px;padding:4px 12px;cursor:pointer;border:1px solid #0d4a52;background:#0d4a52;color:#fff;text-transform:none;letter-spacing:0;margin:0;min-height:32px;height:auto;overflow-wrap:anywhere}'
    + '#' + ROOT_ID + ' button.acl-g{background:#fff;color:#1c2733;border-color:#cfd7df}'
    + '#' + ROOT_ID + ' button[disabled]{opacity:.45;cursor:not-allowed}'
    + '#' + ROOT_ID + ' .acl-i{flex:1 1 200px;min-width:0;font-size:12px;line-height:1.4;color:#5d6b79;overflow-wrap:anywhere}'
    + '#' + ROOT_ID + ' .acl-wait{display:flex;gap:6px}'
    + '#' + ROOT_ID + ' .acl-dot{width:7px;height:7px;margin-top:5px;border-radius:50%;background:#d49b00;flex:none;animation:armktAclBlink 1s infinite}'
    + '#' + ROOT_ID + '.acl-ok .acl-h{background:linear-gradient(100deg,#053d2c,#057556 55%,#2f9f78)}'
    + '#' + ROOT_ID + '.acl-ok .acl-pill{color:#17804a;background:#e6f6ec;border-color:#b7e2c7}'
    + '#' + ROOT_ID + '.acl-ok .acl-dot{background:#17804a;animation:none}'
    + '@keyframes armktAclBlink{50%{opacity:.25}}'
    /* giao diện tối của AutoRMKT (armkt_theme_content.js) */
    + 'html[data-armkt-theme="dark"] #' + ROOT_ID + '{background:rgba(0,0,0,.64);color:#e3e9ef}'
    + 'html[data-armkt-theme="dark"] #' + ROOT_ID + ' .acl-box{background:#161d24;border-color:#26313b}'
    + 'html[data-armkt-theme="dark"] #' + ROOT_ID + ' .acl-h{background:linear-gradient(100deg,#2a0707,#5a1414 55%,#8e2f2f)}'
    + 'html[data-armkt-theme="dark"] #' + ROOT_ID + ' .acl-b p.acl-n,html[data-armkt-theme="dark"] #' + ROOT_ID + ' .acl-i,html[data-armkt-theme="dark"] #' + ROOT_ID + ' li.acl-done{color:#93a1ae}'
    + 'html[data-armkt-theme="dark"] #' + ROOT_ID + ' .acl-ext{background:#1b242c;border-color:#26313b}'
    + 'html[data-armkt-theme="dark"] #' + ROOT_ID + ' li::before{background:#123b33;color:#7fe0c3}'
    + 'html[data-armkt-theme="dark"] #' + ROOT_ID + ' li.acl-done::before{background:#1f7158;color:#fff}'
    + 'html[data-armkt-theme="dark"] #' + ROOT_ID + ' .acl-ei.acl-logo{border-color:#34424e}'
    + 'html[data-armkt-theme="dark"] #' + ROOT_ID + ' .acl-ext.acl-off .acl-pill{color:#7fe0a6;background:rgba(46,160,67,.15);border-color:rgba(127,224,166,.38)}'
    + 'html[data-armkt-theme="dark"] #' + ROOT_ID + ' .acl-pill{color:#ff8a80;background:rgba(229,57,53,.13);border-color:rgba(255,138,128,.38)}'
    + 'html[data-armkt-theme="dark"] #' + ROOT_ID + ' button{background:rgba(24,163,131,.16);border-color:rgba(95,208,178,.55);color:#7fe0c6}'
    + 'html[data-armkt-theme="dark"] #' + ROOT_ID + ' button.acl-g{background:#1b242c;color:#e3e9ef;border-color:#34424e}'
    + 'html[data-armkt-theme="dark"] #' + ROOT_ID + '.acl-ok .acl-h{background:linear-gradient(100deg,#03231a,#064a37 55%,#1f7158)}'
    + 'html[data-armkt-theme="dark"] #' + ROOT_ID + '.acl-ok .acl-pill{color:#7fe0a6;background:rgba(46,160,67,.15);border-color:rgba(127,224,166,.38)}'
    + 'html[data-armkt-theme="dark"] #' + ROOT_ID + '.acl-ok .acl-dot{background:#7fe0a6}'
    /* cửa sổ thấp (hồ sơ thu nhỏ): đầu và nút luôn thấy, các bước viết nối nhau, phần chữ tự cuộn nếu vẫn thiếu chỗ */
    + '@media(max-height:420px){'
    + '#' + ROOT_ID + '{padding:8px;font-size:13px;line-height:1.4}'
    + '#' + ROOT_ID + ' .acl-box{border-radius:10px}'
    + '#' + ROOT_ID + ' .acl-h{padding:7px 10px}'
    + '#' + ROOT_ID + ' .acl-ico svg{width:16px;height:16px}'
    + '#' + ROOT_ID + ' .acl-h b{font-size:14px}'
    + '#' + ROOT_ID + ' .acl-b{padding:8px 10px 0}'
    + '#' + ROOT_ID + ' .acl-b p{margin-bottom:6px}'
    + '#' + ROOT_ID + ' .acl-b p.acl-n{font-size:12px}'
    + '#' + ROOT_ID + ' .acl-ext{padding:4px 8px;margin-bottom:6px}'
    + '#' + ROOT_ID + ' .acl-ei{width:22px;height:22px}'
    + '#' + ROOT_ID + ' .acl-list{gap:4px;margin-bottom:6px}'
    + '#' + ROOT_ID + ' ol{gap:3px}'
    + '#' + ROOT_ID + ' li{font-size:12.5px;line-height:1.35}'
    + '#' + ROOT_ID + ' .acl-btns{padding:8px 10px 10px}'
    + '#' + ROOT_ID + ' button{min-height:30px;padding:3px 11px;font-size:12.5px}'
    + '#' + ROOT_ID + ' .acl-i{font-size:11.5px;line-height:1.35}'
    + '}'
    + '@media(max-height:300px){'
    + '#' + ROOT_ID + '{padding:6px;line-height:1.35}'
    + '#' + ROOT_ID + ' .acl-box{width:480px}'
    + '#' + ROOT_ID + ' .acl-b{padding-top:5px}'
    + '#' + ROOT_ID + ' .acl-b p{margin-bottom:4px}'
    + '#' + ROOT_ID + ' .acl-b p.acl-n{margin-bottom:1px}'
    + '#' + ROOT_ID + ' .acl-b>.acl-ext,#' + ROOT_ID + ' .acl-list .acl-ei,#' + ROOT_ID + ' .acl-list .acl-ext:not(.acl-off) .acl-pill{display:none}'
    + '#' + ROOT_ID + ' .acl-list{grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:4px 6px;margin-bottom:4px}'
    + '#' + ROOT_ID + ' .acl-list .acl-ext{flex-wrap:nowrap;gap:6px;padding:2px 3px 2px 8px}'
    + '#' + ROOT_ID + ' .acl-list .acl-en b{font-size:12px}'
    + '#' + ROOT_ID + ' button.acl-row-btn{min-height:22px;padding:1px 7px;font-size:11px}'
    + '#' + ROOT_ID + ' ol{display:block}'
    + '#' + ROOT_ID + ' li{display:inline;padding:0;line-height:1.45}'
    + '#' + ROOT_ID + ' li::before{display:inline;position:static;padding:1px 5px;margin-right:4px;border-radius:5px}'
    + '#' + ROOT_ID + ' li+li::before{margin-left:6px}'
    + '#' + ROOT_ID + ' li.acl-done{text-decoration:none}'
    + '#' + ROOT_ID + ' .acl-btns{padding:6px 10px 7px}'
    + '#' + ROOT_ID + ' .acl-i>div{display:inline}'
    + '#' + ROOT_ID + ' .acl-i>div+div::before{content:" · "}'
    + '#' + ROOT_ID + ' .acl-dot{display:inline-block;margin:0 5px 0 0;vertical-align:1px}'
    + '}';

  function ensureStyle() {
    if (document.getElementById(ROOT_ID + '_css')) return;
    var st = document.createElement('style');
    st.id = ROOT_ID + '_css';
    st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }

  var ICON_STOP = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M12 7.5V13M12 16.4h.01"></path></svg>';
  var ICON_DONE = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="m8 12.3 2.8 2.7 5.2-5.7"></path></svg>';
  function extRow(it, withBtn) {
    var logo = logos[it.id] || '', letter = esc(String(it.name).charAt(0).toUpperCase());
    return '<div class="acl-ext' + (it.on ? '' : ' acl-off') + '" data-acl-id="' + esc(it.id) + '"><div class="acl-ei' + (logo ? ' acl-logo' : '') + '" data-acl-letter="' + letter + '">'
      + (logo ? '<img alt="" src="' + esc(logo) + '">' : letter) + '</div><div class="acl-en"><b>' + esc(it.name)
      + '</b></div><span class="acl-pill">' + (it.on ? 'ĐANG BẬT' : 'ĐÃ TẮT') + '</span>'
      + (withBtn && it.on ? '<button type="button" class="acl-row-btn" data-acl="open" data-id="' + esc(it.id) + '">MỞ TRANG TẮT</button>' : '') + '</div>';
  }
  function html() {
    if (items.length > 1) return htmlMany();
    var found = items[0], n = esc(found.name);
    var ext = extRow(found, false);
    if (stage === 1) {
      return '<div class="acl-box" role="alertdialog" aria-modal="true"><div class="acl-h"><div class="acl-ico">' + ICON_STOP + '</div><b>PHẢI TẮT TIỆN ÍCH XUNG ĐỘT</b></div>'
        + '<div class="acl-b"><p>Hồ sơ Chrome này đang bật <b>' + n + '</b>. Tiện ích này dùng chung nút với AutoRMKT: bấm GỬI TIN sẽ không chạy, đổi PAGE có thể xóa mất danh sách khách. AutoRMKT tạm khóa cho tới khi anh/chị tắt nó.</p>'
        + ext + '<ol><li>Bấm <b>MỞ TRANG TẮT ' + n.toUpperCase() + '</b>.</li><li>Gạt công tắc <b>On</b> sang tắt (không cần gỡ).</li><li>Quay lại đây, bấm <b>TẢI LẠI FACEBOOK</b>.</li></ol></div>'
        + '<div class="acl-btns"><button type="button" data-acl="open" data-id="' + esc(found.id) + '">MỞ TRANG TẮT ' + n.toUpperCase() + '</button><button type="button" class="acl-g" disabled>TẢI LẠI FACEBOOK</button>'
        + '<div class="acl-i"><div class="acl-wait"><span class="acl-dot"></span><span>Đang chờ tắt ' + n + '… tự kiểm tra lại mỗi 2 giây</span></div>'
        + '<div>Cần dùng ' + n + '? Hãy mở nó ở một hồ sơ Chrome khác.</div></div></div></div>';
    }
    return '<div class="acl-box" role="alertdialog" aria-modal="true"><div class="acl-h"><div class="acl-ico">' + ICON_DONE + '</div><b>ĐÃ TẮT ' + n.toUpperCase() + '</b></div>'
      + '<div class="acl-b"><p class="acl-n">Còn 1 bước: tải lại Facebook</p><p>Đã tắt ' + n + '. Tải lại Facebook để gỡ hẳn phần tiện ích đó còn sót trong trang, sau đó AutoRMKT dùng bình thường.</p>'
      + ext + '<ol><li class="acl-done">Bấm MỞ TRANG TẮT ' + n.toUpperCase() + '.</li><li class="acl-done">Gạt công tắc On sang tắt.</li><li>Bấm <b>TẢI LẠI FACEBOOK</b>.</li></ol></div>'
      + '<div class="acl-btns"><button type="button" data-acl="reload">TẢI LẠI FACEBOOK</button>'
      + '<div class="acl-i"><div class="acl-wait"><span class="acl-dot"></span><span>Đã kiểm tra lúc ' + esc(lastCheckAt) + ': ' + n + ' không còn bật</span></div>'
      + '<div>Phát hiện lúc ' + esc(detectedAt) + '</div></div></div></div>';
  }
  function htmlMany() {
    var on = items.filter(function (it) { return it.on; }).length, rows = items.map(function (it) { return extRow(it, true); }).join('');
    if (stage === 1) {
      return '<div class="acl-box" role="alertdialog" aria-modal="true"><div class="acl-h"><div class="acl-ico">' + ICON_STOP + '</div><b>PHẢI TẮT TIỆN ÍCH XUNG ĐỘT</b></div>'
        + '<div class="acl-b"><p>Hồ sơ Chrome này đang bật <b>' + on + ' tiện ích</b> dùng chung nút với AutoRMKT: bấm GỬI TIN sẽ không chạy, đổi PAGE có thể xóa mất danh sách khách. AutoRMKT tạm khóa cho tới khi anh/chị tắt hết.</p>'
        + '<div class="acl-list">' + rows + '</div><ol><li>Bấm <b>MỞ TRANG TẮT</b> ở từng tiện ích.</li><li>Gạt công tắc <b>On</b> sang tắt (không cần gỡ).</li><li>Tắt hết thì bấm <b>TẢI LẠI FACEBOOK</b>.</li></ol></div>'
        + '<div class="acl-btns"><button type="button" class="acl-g" disabled>TẢI LẠI FACEBOOK</button>'
        + '<div class="acl-i"><div class="acl-wait"><span class="acl-dot"></span><span>Còn ' + on + ' / ' + items.length + ' tiện ích đang bật… tự kiểm tra lại mỗi 2 giây</span></div>'
        + '<div>Cần dùng các tiện ích này? Hãy mở chúng ở một hồ sơ Chrome khác.</div></div></div></div>';
    }
    return '<div class="acl-box" role="alertdialog" aria-modal="true"><div class="acl-h"><div class="acl-ico">' + ICON_DONE + '</div><b>ĐÃ TẮT ' + items.length + ' TIỆN ÍCH XUNG ĐỘT</b></div>'
      + '<div class="acl-b"><p class="acl-n">Còn 1 bước: tải lại Facebook</p><p>Đã tắt hết. Tải lại Facebook để gỡ hẳn phần các tiện ích đó còn sót trong trang, sau đó AutoRMKT dùng bình thường.</p>'
      + '<div class="acl-list">' + rows + '</div><ol><li class="acl-done">Bấm MỞ TRANG TẮT ở từng tiện ích.</li><li class="acl-done">Gạt công tắc On sang tắt.</li><li>Bấm <b>TẢI LẠI FACEBOOK</b>.</li></ol></div>'
      + '<div class="acl-btns"><button type="button" data-acl="reload">TẢI LẠI FACEBOOK</button>'
      + '<div class="acl-i"><div class="acl-wait"><span class="acl-dot"></span><span>Đã kiểm tra lúc ' + esc(lastCheckAt) + ': không còn tiện ích xung đột nào bật</span></div>'
      + '<div>Phát hiện lúc ' + esc(detectedAt) + '</div></div></div></div>';
  }

  function render() {
    ensureStyle();
    var root = document.getElementById(ROOT_ID);
    if (!root) {
      root = document.createElement('div');
      root.id = ROOT_ID;
      root.addEventListener('click', function (e) {
        var b = e.target && e.target.closest && e.target.closest('[data-acl]');
        if (!b) return;
        if (b.getAttribute('data-acl') === 'open') send({ action: OPEN_ACTION, id: b.getAttribute('data-id') || '' });
        else if (b.getAttribute('data-acl') === 'reload') location.reload();
      });
    }
    root.className = stage === 2 ? 'acl-ok' : '';
    var h = html();
    if (root.__aclHtml !== h) {
      var body = root.querySelector('.acl-b'), top = body ? body.scrollTop : 0;
      root.innerHTML = h; root.__aclHtml = h; fallbackLogo(root);
      if (top) root.querySelector('.acl-b').scrollTop = top; /* vẽ lại mỗi 2 giây: giữ chỗ đang cuộn */
    }
    if (root.parentNode !== document.documentElement) document.documentElement.appendChild(root);
  }

  /* Trang chặn ảnh data: (CSP) hoặc ảnh hỏng → bỏ logo, hiện lại chữ cái đầu. */
  function fallbackLogo(root) {
    Array.prototype.forEach.call(root.querySelectorAll('.acl-ei img'), function (img) {
      var off = function () {
        var box = img.parentNode, row = box && box.closest('[data-acl-id]');
        if (!box) return;
        if (row) delete logos[row.getAttribute('data-acl-id')];
        box.className = 'acl-ei';
        box.textContent = box.getAttribute('data-acl-letter') || '';
        root.__aclHtml = '';
      };
      if (img.complete && !img.naturalWidth) off(); else img.addEventListener('error', off, { once: true });
    });
  }

  /* Khi đang khóa: không cho phím tắt (Enter gửi tin…) và thao tác ngoài hộp tới AutoRMKT / Facebook. */
  function guard(e) {
    if (!stage) return;
    var root = document.getElementById(ROOT_ID);
    if (root && e.target && root.contains(e.target)) return;
    e.stopImmediatePropagation();
    if (e.cancelable) e.preventDefault();
  }
  ['keydown', 'keypress', 'keyup', 'click', 'pointerdown', 'mousedown', 'submit'].forEach(function (t) { window.addEventListener(t, guard, true); });

  function tick() {
    detect().then(function (list) {
      lastCheckAt = stamp();
      merge(list);
      if (anyOn()) { stage = 1; pauseRunning(); } else stage = 2;
      render();
    });
  }

  function lock(list) {
    merge(list); stage = 1; detectedAt = stamp(); lastCheckAt = detectedAt;
    render();
    pauseRunning();
    try {
      globalThis.__armktDiagHub && globalThis.__armktDiagHub.note('alert', 'Khóa AutoRMKT: hồ sơ đang bật tiện ích xung đột ' + list.map(function (e) { return '"' + e.name + '" (ID ' + e.id + ')'; }).join(', ') + ' — cần tắt rồi tải lại Facebook');
    } catch (_) {}
    timer = setInterval(tick, 2000);
  }

  /* Dò sau khi trang và bảng AutoRMKT đã tải xong (chờ #myModalABC tối đa 30 giây). */
  function start() {
    var t0 = Date.now();
    (function wait() {
      if (!document.getElementById('myModalABC') && Date.now() - t0 < 30000) { setTimeout(wait, 500); return; }
      setTimeout(function () { detect().then(function (list) { if (list.length && !stage) lock(list); }); }, 1200);
    })();
  }
  if (document.readyState === 'complete') start(); else window.addEventListener('load', start, { once: true });
})();
