/* =========================================================
 * AutoRMKT TâmLAG - 2.9.2: KHUNG BÁO DỪNG Ở ĐẦU PHẦN 1
 * Sau khi dừng vì LỖI ẢNH / LỖI ĐĂNG NHẬP / CHECK POINT và đã trả khách chưa gửi về server, chiến dịch
 * bị xóa nên tiện ích chỉ còn chữ ĐANG DỪNG. Khung này đọc THÔNG BÁO DỪNG do background lưu
 * (armkt_stop_notice_v1) + gợi ý giờ tự GỬI RANDOM lại do máy chủ gửi kèm lần hỏi lệnh (armkt_stop_hint_v1).
 * Chỉ hiển thị: không đổi luồng gửi/quét, không tạo lệnh, không đụng dữ liệu khách.
 * Tự ẩn khi bấm ✕, khi chiến dịch / quét mới bắt đầu, hoặc sau 24 giờ.
 * ========================================================= */
(function () {
  'use strict';
  if (window.__armktStopNoticePatchLoaded) return;
  window.__armktStopNoticePatchLoaded = true;

  var NOTICE_KEY = 'armkt_stop_notice_v1';
  var IMGN_KEY = 'armkt_image_error_notice_v1'; /* 2.6.5: trạng thái lệnh ĐÓNG HỒ SƠ khi lỗi ảnh (background ghi) */
  var HINT_KEY = 'armkt_stop_hint_v1';
  var ACTION_STATUS = 'ARMKT_BG_CAMPAIGN_STATUS_V2';
  var BOX_ID = 'armkt_stop_notice_box';
  var MAX_AGE_MS = 24 * 3600 * 1000;
  var HINT_FRESH_MS = 3 * 60 * 1000;
  var notice = null, hint = null, imgNotice = null, lastHtml = '';

  var ICON = {
    warn: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5 2.5 20h19L12 3.5z"/><path d="M12 10v4.5M12 17.4v.1"/></svg>',
    lock: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg>',
    x: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    up: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V6M6.5 11 12 5.5 17.5 11"/></svg>',
    clock: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7.5V12l3 2"/></svg>',
    info: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.1"/></svg>'
  };

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad(n) { return n < 10 ? '0' + n : String(n); }
  function hm(ms) {
    /* 2.6.2: giờ đầy đủ HH:MM:SS DD/MM/YYYY. */
    var d = new Date(ms);
    return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()) + ' ' + pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear();
  }
  function left(ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    return pad(h) + ':' + pad(m) + ':' + pad(x);
  }
  function durationLabel(min) {
    min = Math.max(0, Number(min) || 0);
    if (!min) return '';
    return min % 60 === 0 ? (min / 60) + ' GIỜ' : min + ' PHÚT';
  }

  function ensureStyle() {
    if (document.getElementById('armkt_stop_notice_style')) return;
    var st = document.createElement('style');
    st.id = 'armkt_stop_notice_style';
    st.textContent = [
      '#' + BOX_ID + '{display:flex;gap:12px;align-items:flex-start;margin:0 0 12px;padding:12px 14px;border-radius:12px;border:1px solid #fbe2bd;border-left:4px solid #b45309;background:#fff6e8;color:#14323a;font-size:13px;line-height:1.5;text-align:left;animation:armktStopIn .25s ease-out}',
      '#' + BOX_ID + '.is-err{border-color:#f6cfc9;border-left-color:#b42318;background:#fdeeec}',
      '#' + BOX_ID + ' .sn-ic{flex:none;width:32px;height:32px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:#b45309;color:#fff}',
      '#' + BOX_ID + '.is-err .sn-ic{background:#b42318}',
      '#' + BOX_ID + ' .sn-main{min-width:0;flex:1}',
      '#' + BOX_ID + ' .sn-t{font-weight:700;color:#8a4108}',
      '#' + BOX_ID + '.is-err .sn-t{color:#8f1d14}',
      '#' + BOX_ID + ' .sn-why{margin:2px 0 6px;word-break:break-word}',
      '#' + BOX_ID + ' .sn-row{display:flex;gap:7px;align-items:flex-start;font-size:12.5px;margin-top:3px}',
      '#' + BOX_ID + ' .sn-row svg{flex:none;margin-top:2px;color:#647a82}',
      '#' + BOX_ID + ' .sn-row b,#' + BOX_ID + ' .sn-next b{font-weight:700}',
      '#' + BOX_ID + ' .sn-next{display:inline-flex;gap:8px;align-items:flex-start;margin-top:8px;padding:6px 11px;border-radius:9px;background:#fff;border:1px solid #dfe8ea;font-size:12.5px}',
      '#' + BOX_ID + ' .sn-next svg{flex:none;margin-top:2px}',
      '#' + BOX_ID + ' .sn-next.is-off{color:#647a82}',
      '#' + BOX_ID + ' .sn-cd{font-variant-numeric:tabular-nums;color:#0b7a63;font-weight:700}',
      '#' + BOX_ID + ' .sn-x{flex:none;align-self:flex-start;margin-left:auto;border:0;background:transparent;color:#647a82;cursor:pointer;padding:2px;border-radius:6px;line-height:0}',
      '#' + BOX_ID + ' .sn-x:hover{color:#14323a}',
      '#' + BOX_ID + ' .sn-x:focus{outline:none}',
      '#' + BOX_ID + ' .sn-x:focus-visible{outline:2px solid #1d5fa8;outline-offset:1px}',
      'html[data-armkt-theme=dark] #' + BOX_ID + '{border-color:#4a3a1c;border-left-color:#f0a44b;background:#2e2414;color:#dbe7ea}',
      'html[data-armkt-theme=dark] #' + BOX_ID + '.is-err{border-color:#4d2621;border-left-color:#f08a7e;background:#331a18}',
      'html[data-armkt-theme=dark] #' + BOX_ID + ' .sn-ic{background:#f0a44b;color:#2e2414}',
      'html[data-armkt-theme=dark] #' + BOX_ID + '.is-err .sn-ic{background:#f08a7e;color:#331a18}',
      'html[data-armkt-theme=dark] #' + BOX_ID + ' .sn-t{color:#f6c88d}',
      'html[data-armkt-theme=dark] #' + BOX_ID + '.is-err .sn-t{color:#f5b3aa}',
      'html[data-armkt-theme=dark] #' + BOX_ID + ' .sn-row svg,html[data-armkt-theme=dark] #' + BOX_ID + ' .sn-x,html[data-armkt-theme=dark] #' + BOX_ID + ' .sn-next.is-off{color:#8fa5ad}',
      'html[data-armkt-theme=dark] #' + BOX_ID + ' .sn-x:hover{color:#dbe7ea}',
      'html[data-armkt-theme=dark] #' + BOX_ID + ' .sn-next{background:#132630;border-color:#26404c}',
      'html[data-armkt-theme=dark] #' + BOX_ID + ' .sn-cd{color:#43c3a0}',
      /* 2.6.5: dòng TRẠNG THÁI ĐÓNG HỒ SƠ (nhãn bo 7px + câu giải thích); khung hẹp thì nhãn nằm trên. */
      '#' + BOX_ID + ' .sn-main{container-type:inline-size}',
      '#' + BOX_ID + ' .sn-close{display:flex;gap:8px;align-items:flex-start;margin-top:8px;padding:7px 10px;border-radius:9px;border:1px solid #dfe8ea;background:#fff;font-size:12.5px}',
      '#' + BOX_ID + ' .sn-close .sn-tag{flex:none;display:inline-block;padding:1px 7px;border-radius:7px;font-size:11.5px;font-weight:700;letter-spacing:.02em;margin-top:1px;white-space:nowrap}',
      '#' + BOX_ID + ' .sn-close .sn-tx{min-width:0;word-break:break-word}',
      '#' + BOX_ID + ' .sn-close b{font-weight:700}',
      '#' + BOX_ID + ' .sn-tag.t-sent{background:#e3effb;color:#1d5fa8}',
      '#' + BOX_ID + ' .sn-tag.t-retry{background:#fdecd3;color:#8a4108}',
      '#' + BOX_ID + ' .sn-tag.t-done{background:#dcf3ec;color:#0b7a63}',
      '#' + BOX_ID + ' .sn-tag.t-off{background:#e9eef0;color:#4b5f66}',
      '#' + BOX_ID + ' .sn-tag.t-no{background:#fbe1dd;color:#8f1d14}',
      'html[data-armkt-theme=dark] #' + BOX_ID + ' .sn-close{background:#132630;border-color:#26404c}',
      'html[data-armkt-theme=dark] #' + BOX_ID + ' .sn-tag.t-sent{background:#16314a;color:#8cc3f5}',
      'html[data-armkt-theme=dark] #' + BOX_ID + ' .sn-tag.t-retry{background:#45321a;color:#f6c88d}',
      'html[data-armkt-theme=dark] #' + BOX_ID + ' .sn-tag.t-done{background:#123a31;color:#43c3a0}',
      'html[data-armkt-theme=dark] #' + BOX_ID + ' .sn-tag.t-off{background:#22343c;color:#b5c6cc}',
      'html[data-armkt-theme=dark] #' + BOX_ID + ' .sn-tag.t-no{background:#45201c;color:#f5b3aa}',
      '@container (max-width:420px){#' + BOX_ID + ' .sn-close{flex-direction:column;gap:4px}}',
      '@media (max-width:760px){#' + BOX_ID + '{gap:10px;padding:10px 12px}#' + BOX_ID + ' .sn-ic{width:28px;height:28px}#' + BOX_ID + ' .sn-next{display:flex}}',
      '@keyframes armktStopIn{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(st);
  }

  function valid(n) {
    return n && n.v === 1 && !n.dismissed && n.kind && Number(n.at) > 0 && Date.now() - Number(n.at) < MAX_AGE_MS;
  }

  function nextHtml(n) {
    if (n.kind !== 'image_error') return '';
    var h = hint && hint.v === 1 && hint.kind === 'image_error' && Date.now() - Number(hint.received_at || 0) < HINT_FRESH_MS ? hint : null;
    if (!h) return ''; // tiện ích Demo / máy chủ cũ: không đoán giờ.
    if (h.auto) {
      var next = Number(h.next_ts || 0) * 1000;
      if (next > Date.now()) {
        return '<div class="sn-next">' + ICON.clock + '<span>Máy chủ tự GỬI RANDOM lại lúc <b>' + esc(hm(next)) + '</b> · còn <span class="sn-cd" data-armkt-next="' + next + '">' + esc(left(next - Date.now())) + '</span>' +
          (h.threshold_label ? ' (ngưỡng ' + esc(h.threshold_label) + ')' : '') + '. Không cần bấm gì.</span></div>';
      }
      return '<div class="sn-next">' + ICON.clock + '<span>Đã đến giờ — máy chủ sẽ tự GỬI RANDOM lại trong ít phút tới. Không cần bấm gì.</span></div>';
    }
    var min = Number(n.retryMinutes || 0) || Number(h.retry_minutes || 0);
    var after = min ? Number(n.at) + min * 60000 : 0;
    return '<div class="sn-next is-off">' + ICON.clock + '<span>Tự động GỬI RANDOM hồ sơ lỗi ảnh đang TẮT. Bấm <b>GỬI RANDOM</b> hoặc chạy từ web' +
      (after > Date.now() ? ' sau <b>' + esc(hm(after)) + '</b>' : '') + '.</span></div>';
  }

  /* 2.6.5: dòng TRẠNG THÁI ĐÓNG HỒ SƠ — đọc kết quả lệnh ĐÓNG do background lưu cho đúng lần lỗi ảnh này. */
  function closeHtml(n) {
    if (n.kind !== 'image_error') return '';
    var ni = imgNotice;
    if (!ni || !ni.close) return '';
    if (n.campaignId && ni.campaignId) { if (String(ni.campaignId) !== String(n.campaignId)) return ''; }
    else if (Math.abs(Number(ni.at || 0) - Number(n.at || 0)) > 15 * 60000) return '';
    var msg = String(ni.closeMessage || '').trim().replace(/[.\s]+$/, '');
    var cd = function (to) { return '<span class="sn-cd" data-armkt-cd="' + Number(to) + '">' + esc(left(Number(to) - Date.now())) + '</span>'; };
    var tag, tx;
    if (ni.close === 'queued') {
      var until = Number(ni.closeWatchUntil) || 0, sent = until ? until - 90000 : Number(ni.updatedAt) || Date.now();
      tag = ['t-sent', 'ĐÃ GỬI LỆNH ĐÓNG'];
      tx = 'Đã gửi lệnh đóng hồ sơ cho Tool lúc <b>' + esc(hm(sent)) + '</b>.' +
        (until ? ' Tool không đóng thì tiện ích tự thoát hồ sơ sau ' + cd(until) + '.' : '');
    } else if (ni.close === 'retrying') {
      var next = Number(ni.closeNextAt) || 0, tries = Math.max(1, Number(ni.closeAttempt) || 1);
      tag = ['t-retry', 'ĐANG THỬ LẠI'];
      tx = (/Chưa trả được khách chưa gửi về server/i.test(msg) ? 'Chưa đóng hồ sơ: máy chủ chưa xác nhận đã nhận lại khách chưa gửi.'
        : 'Chưa gửi được lệnh đóng hồ sơ' + (msg ? ': <b>' + esc(msg) + '</b>' : '') + '.') +
        ' Thử lại mỗi 1 phút tới khi được · đã thử <b>' + tries + ' lần</b>' + (next ? ' · lần tới sau ' + cd(next) : '') + '.';
    } else if (ni.close === 'self_closing') {
      /* 2.6.9: đang đóng / gỡ kẹt — chỉ ghi ĐÃ TỰ THOÁT khi trình duyệt đã đóng thật. */
      tag = ['t-sent', 'ĐANG TỰ THOÁT'];
      tx = 'Tiện ích đang tự thoát hồ sơ từ <b>' + esc(hm(Number(ni.closeAt) || Number(ni.updatedAt) || Date.now())) + '</b>' + (msg ? ' (' + esc(msg) + ')' : '') + '.';
    } else if (ni.close === 'close_stuck') {
      tag = ['t-no', 'KHÔNG ĐÓNG ĐƯỢC'];
      tx = 'Hồ sơ bị kẹt, tiện ích đã thử đóng nhưng cửa sổ vẫn còn (<b>' + esc(hm(Number(ni.closeAt) || Number(ni.updatedAt) || Date.now())) + '</b>' + (msg ? ' · ' + esc(msg) : '') + ').' +
        ' Trong cửa sổ hồ sơ bấm <b>Shift + Esc</b> → chọn thẻ Facebook → <b>Kết thúc quy trình</b>, rồi đóng hồ sơ.';
    } else if (ni.close === 'self_closed') {
      tag = ['t-done', 'ĐÃ TỰ THOÁT'];
      tx = 'Tiện ích đã tự thoát hồ sơ lúc <b>' + esc(hm(Number(ni.closeAt) || Number(ni.updatedAt) || Date.now())) + '</b>' + (msg ? ' (' + esc(msg) + ')' : '') + '.';
    } else if (ni.close === 'resolved') {
      tag = ['t-done', 'ĐÃ ĐÓNG'];
      tx = 'Hồ sơ đã đóng / mở lại sau lỗi.';
    } else if (ni.close === 'disabled') {
      tag = ['t-off', 'KHÔNG ĐÓNG'];
      tx = 'Không đóng hồ sơ: cài đặt <b>ĐÓNG HỒ SƠ KHI LỖI GỬI ẢNH</b> của sản phẩm đang tắt.';
    } else if (ni.close === 'skipped') {
      tag = ['t-no', 'CHƯA ĐÓNG'];
      tx = 'Chưa đóng hồ sơ' + (msg ? ': ' + esc(msg) : '') + '.' + (/TÊN HỒ SƠ/.test(msg) ? ' Đặt tên hồ sơ trong tiện ích rồi đóng bằng tay.' : '');
    } else if (ni.close === 'failed') {
      tag = ['t-no', 'CHƯA ĐÓNG'];
      tx = 'Không gửi được lệnh đóng hồ sơ' + (msg ? ': ' + esc(msg) : '') + '.';
    } else return '';
    return '<div class="sn-close"><span class="sn-tag ' + tag[0] + '">' + tag[1] + '</span><span class="sn-tx">' + tx + '</span></div>';
  }

  function build(n) {
    var err = n.kind === 'login' || n.kind === 'checkpoint';
    var label = n.kind === 'image_error' ? 'LỖI ẢNH' : (n.kind === 'checkpoint' ? 'CHECK POINT' : 'LỖI ĐĂNG NHẬP');
    var why = String(n.message || '').trim();
    if (!why || /Đã bàn giao đủ khách|đang dừng chiến dịch để|đang bàn giao khách/i.test(why) || (n.kind === 'checkpoint' && !/check\s*-?\s*point|xác minh/i.test(why))) { // 3.1.8
      why = n.kind === 'image_error' ? 'Facebook không nhận ảnh gửi kèm.' : (n.kind === 'checkpoint' ? 'Facebook yêu cầu xác minh tài khoản.' : 'Phiên đăng nhập Facebook đã hết.');
    }
    var rows = [];
    var cnt = Math.max(0, Number(n.returnedCount) || 0);
    rows.push([ICON.up, 'Đã trả <b>' + cnt.toLocaleString('vi-VN') + ' khách</b> chưa gửi về server (KHO KHÁCH).']);
    if (n.kind === 'image_error' && Number(n.retryMinutes) > 0) {
      var until = Number(n.at) + Number(n.retryMinutes) * 60000;
      if (until > Date.now()) rows.push([ICON.info, 'Nút GỬI RANDOM bấm tay khóa tới <b>' + esc(hm(until)) + '</b> (Thời gian thử lại ' + esc(durationLabel(n.retryMinutes)) + ').']);
    }
    if (n.kind === 'login') rows.push([ICON.info, 'Nếu đang BẬT tự đăng nhập lại, tiện ích tự đăng nhập rồi chạy tiếp; nếu không, đăng nhập Facebook rồi chạy lại.']);
    if (n.kind === 'checkpoint') rows.push([ICON.info, 'Không tự GỬI RANDOM. Xác minh tài khoản xong bấm <b>THỬ LẠI ĐĂNG NHẬP</b> trên web.']);
    var html = '<span class="sn-ic">' + (err ? ICON.lock : ICON.warn) + '</span><div class="sn-main">' +
      '<div class="sn-t">Đã dừng lúc ' + esc(hm(Number(n.at))) + ' vì ' + label + '</div>' +
      '<div class="sn-why">' + esc(why) + '</div>' +
      rows.map(function (r) { return '<div class="sn-row">' + r[0] + '<span>' + r[1] + '</span></div>'; }).join('') +
      closeHtml(n) + nextHtml(n) + '</div><button type="button" class="sn-x" aria-label="Ẩn thông báo" title="Ẩn thông báo">' + ICON.x + '</button>';
    return { html: html, err: err };
  }

  function render() {
    var box = document.getElementById(BOX_ID);
    if (!valid(notice)) { if (box) box.remove(); lastHtml = ''; return; }
    var anchor = document.getElementById('armkt_result_profile_display_step_1');
    /* 2.0.1: thẻ "Đã dừng lúc … vì …" nằm trong vùng thông báo chung, NGAY TRÊN dòng tên Via / Link (chỗ tự cuộn tới). */
    var zone = document.getElementById('armkt_notice_zone');
    if (!zone && (!anchor || !anchor.parentNode)) return;
    ensureStyle();
    var b = build(notice);
    if (!box) {
      box = document.createElement('div');
      box.id = BOX_ID;
      box.setAttribute('role', 'status');
      box.addEventListener('click', function (e) {
        if (!e.target.closest || !e.target.closest('.sn-x')) return;
        if (notice) { notice.dismissed = true; save(notice); }
        box.remove(); lastHtml = '';
      });
      lastHtml = '';
    }
    if (zone) { if (box.parentNode !== zone || box.nextElementSibling) zone.appendChild(box); }
    else if (box.previousElementSibling !== anchor) anchor.parentNode.insertBefore(box, anchor.nextSibling);
    box.classList.toggle('is-err', b.err);
    if (b.html !== lastHtml) { box.innerHTML = b.html; lastHtml = b.html; }
  }

  function tick() {
    var cds = document.querySelectorAll('#' + BOX_ID + ' [data-armkt-cd]');
    for (var i = 0; i < cds.length; i++) cds[i].textContent = left((Number(cds[i].getAttribute('data-armkt-cd')) || 0) - Date.now());
    var cd = document.querySelector('#' + BOX_ID + ' .sn-cd[data-armkt-next]');
    if (cd) {
      var next = Number(cd.getAttribute('data-armkt-next')) || 0;
      if (next <= Date.now()) { lastHtml = ''; render(); }
      else cd.textContent = left(next - Date.now());
    }
  }

  function save(n) { try { Promise.resolve(chrome.storage.local.set({ [NOTICE_KEY]: n })).catch(function () {}); } catch (_) {} }
  function clearNotice() { notice = null; try { Promise.resolve(chrome.storage.local.remove(NOTICE_KEY)).catch(function () {}); } catch (_) {} render(); }

  function load() {
    try {
      chrome.storage.local.get([NOTICE_KEY, HINT_KEY, IMGN_KEY], function (v) {
        try { void chrome.runtime.lastError; } catch (_) {}
        notice = v && v[NOTICE_KEY] || null;
        hint = v && v[HINT_KEY] || null;
        imgNotice = v && v[IMGN_KEY] || null;
        render();
      });
    } catch (_) {}
  }

  /* Chiến dịch mới chạy / bắt đầu quét sau lúc dừng → khung cũ hết giá trị. */
  function checkStatus() {
    if (!valid(notice)) { render(); return; }
    try {
      chrome.runtime.sendMessage({ action: ACTION_STATUS }, function (s) {
        try { void chrome.runtime.lastError; } catch (_) {}
        if (!s || typeof s !== 'object' || !notice) return;
        var at = Number(notice.at) || 0;
        var runningNew = s.exists && ['running', 'preparing'].indexOf(String(s.status || '')) >= 0 && (Number(s.startedAt) || 0) >= at - 1000;
        var sr = s.scanRuntime || {};
        var scanningNew = String(sr.status || '') === 'scanning' && (Number(sr.updatedAt) || 0) > at;
        if (runningNew || scanningNew) clearNotice(); else render();
      });
    } catch (_) {}
  }

  try {
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area !== 'local') return;
      if (changes[NOTICE_KEY]) { notice = changes[NOTICE_KEY].newValue || null; lastHtml = ''; render(); }
      if (changes[HINT_KEY]) { hint = changes[HINT_KEY].newValue || null; render(); }
      if (changes[IMGN_KEY]) { imgNotice = changes[IMGN_KEY].newValue || null; render(); }
    });
  } catch (_) {}

  load();
  setInterval(tick, 1000);
  setInterval(checkStatus, 4000);
  /* PHẦN 1 có thể được dựng sau khi script chạy → thử gắn lại vài lần đầu. */
  var tries = 0, t = setInterval(function () { render(); if (++tries > 20 || document.getElementById(BOX_ID) || !valid(notice)) clearInterval(t); }, 1500);
})();
