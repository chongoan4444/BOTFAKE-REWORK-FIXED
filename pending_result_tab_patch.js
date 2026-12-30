/**
 * AutoRMKT TâmLAG v2.0.4 - TAB CHƯA GỬI Ở BƯỚC 3
 * BẢN RÚT GỌN: Chỉ giữ chuyển tab Thành công / Lỗi / Chưa gửi và COPY danh sách đang xem.
 * Đã loại bỏ hoàn toàn XEM LẠI CHƯA GỬI ĐÃ LƯU ở Bước 1 cùng toàn bộ lịch sử/chunk/storage phụ liên quan.
 * Danh sách Chưa gửi thực tế vẫn do background_campaign_content.js cập nhật như trước.
 */
(function () {
  'use strict';

  if (window.__armktPendingResultTabPatchLoaded) return;
  window.__armktPendingResultTabPatchLoaded = true;

  function byId(id) {
    return document.getElementById(id);
  }

  function showTab(tab) {
    Promise.resolve().then(function () { if (typeof window.__armktUpdateResultDownloadButton === 'function') window.__armktUpdateResultDownloadButton(); });
    /* 2.2.2: đổi thẻ → áp khung gọn ngay trong microtask (trước khi vẽ) để ô lớn không bị dàn chữ lần nào. */
    liteForceFull = {};
    Promise.resolve().then(liteSync);
    ['success', 'failure', 'pending'].forEach(function (name) {
      var card = byId(name === 'pending' ? 'armkt_message_pending' : 'fchat_id_message_' + name);
      if (card) card.setAttribute('aria-pressed', String(name === tab));
    });
    var successTab = byId('message_success');
    var failureTab = byId('message_failure');
    var pendingTab = byId('message_pending');
    var successBox = byId('list_customer_sending_success');
    var failureBox = byId('list_customer_sending_failure');
    var pendingBox = byId('list_customer_sending_pending');

    [successTab, failureTab, pendingTab].forEach(function (el) {
      if (el) el.classList.remove('active');
    });
    [successBox, failureBox, pendingBox].forEach(function (el) {
      if (el) el.classList.add('d-none');
    });

    if (tab === 'failure') {
      if (failureTab) failureTab.classList.add('active');
      if (failureBox) failureBox.classList.remove('d-none');
      return;
    }
    if (tab === 'pending') {
      if (pendingTab) pendingTab.classList.add('active');
      if (pendingBox) pendingBox.classList.remove('d-none');
      return;
    }
    if (successTab) successTab.classList.add('active');
    if (successBox) successBox.classList.remove('d-none');
  }

  function currentText() {
    var successBox = byId('list_customer_sending_success');
    var failureBox = byId('list_customer_sending_failure');
    var pendingBox = byId('list_customer_sending_pending');
    if (successBox && !successBox.classList.contains('d-none')) return successBox.value || '';
    if (failureBox && !failureBox.classList.contains('d-none')) return failureBox.value || '';
    if (pendingBox && !pendingBox.classList.contains('d-none')) return pendingBox.value || '';
    return '';
  }

  // 3.7.3: ô "Chưa gửi: N" cạnh Thành công / Lỗi. Đếm đúng số dòng đang có trong danh sách Chưa gửi
  // (background_campaign_content.js ghi bằng .value nên không có sự kiện input; kiểm tra lại mỗi 500ms).
  // Chỉ đọc danh sách, không đổi dữ liệu chiến dịch.
  var lastPendingText = null;
  function updatePendingCount() {
    var box = byId('list_customer_sending_pending');
    var out = byId('armkt_number_pending');
    if (!out) return;
    var text = box ? String(box.value || '') : '';
    if (text === lastPendingText) return;
    lastPendingText = text;
    var count = 0;
    text.split(/\r?\n/).forEach(function (line) { if (line.trim()) count += 1; });
    out.textContent = count.toLocaleString('vi-VN');
  }
  updatePendingCount();
  window.setInterval(updatePendingCount, 500);

  // Summary cards use the same result selector as the tabs; campaign data is untouched.
  var summarySelector = '#fchat_id_message_success, #fchat_id_message_failure, #armkt_message_pending';
  function selectSummary(event) {
    var card = event.target && event.target.closest ? event.target.closest(summarySelector) : null;
    if (!card || !card.closest('#step_3_container')) return;
    if (event.type === 'keydown' && event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    showTab(card.id === 'armkt_message_pending' ? 'pending' : card.id === 'fchat_id_message_failure' ? 'failure' : 'success');
  }
  document.addEventListener('click', selectSummary, true);
  document.addEventListener('keydown', selectSummary, true);

  document.addEventListener('click', function (event) {
    var target = event.target && event.target.closest ? event.target.closest('#message_success, #message_failure, #message_pending, #btn_copy_customer') : null;
    if (!target) return;

    if (target.id === 'message_success') {
      event.preventDefault();
      event.stopImmediatePropagation();
      showTab('success');
      return;
    }
    if (target.id === 'message_failure') {
      event.preventDefault();
      event.stopImmediatePropagation();
      showTab('failure');
      return;
    }
    if (target.id === 'message_pending') {
      event.preventDefault();
      event.stopImmediatePropagation();
      showTab('pending');
      return;
    }
    if (target.id === 'btn_copy_customer') {
      event.preventDefault();
      event.stopImmediatePropagation();
      var text = currentText();
      var toast = window.__armktResultListToast;
      var notify = function (message, error) { if (typeof toast === 'function') toast(message, error); };
      if (!text.trim()) { notify('Danh sách đang trống, không có dữ liệu để sao chép.', true); return; }
      try {
        if (!navigator.clipboard || !navigator.clipboard.writeText) throw new Error('Clipboard unavailable');
        navigator.clipboard.writeText(text).then(function () {
          notify('Đã sao chép danh sách.', false);
        }, function () {
          notify('Không thể sao chép. Hãy cho phép truy cập clipboard rồi thử lại.', true);
        });
      } catch (_) {
        notify('Không thể sao chép. Hãy cho phép truy cập clipboard rồi thử lại.', true);
      }
    }
  }, true);

  /* 2.2.2: GỬI 100.000+ KHÁCH KHÔNG GIẬT (PHẦN 3).
   * Chẩn đoán (đo trên Chromium, 100.000 khách): mỗi khách gửi đi background_campaign_content.js ghi lại 3 ô
   * Thành công / Lỗi / Chưa gửi 3 lần (lên lịch, đang gửi, kết quả). Ô ĐANG HIỆN có ~100.000 dòng → trình duyệt
   * dàn lại toàn bộ chữ ~1,3 giây mỗi lần (ô ẩn: ~0,02 giây). Thẻ Chưa gửi luôn có cỡ đó; thẻ Thành công lớn dần.
   * Cách sửa (chỉ hiển thị): khi chiến dịch ĐANG GỬI (#fchat_ai_sending = 1) và ô đang xem ≥ LITE_MIN dòng →
   * ẩn tạm khung ô (dữ liệu vẫn nằm nguyên trong textarea → COPY / TẢI .TXT lấy đủ), hiện khung gọn: số khách +
   * 5 dòng đầu (Thành công / Lỗi: mới nhất; Chưa gửi: sắp gửi) + nút XEM ĐẦY ĐỦ. Tạm dừng / gửi xong → hiện lại ô. */
  var LITE_MIN = 3000;
  var LITE_BOXES = ['list_customer_sending_success', 'list_customer_sending_failure', 'list_customer_sending_pending'];
  var LITE_LABEL = { list_customer_sending_success: 'Thành công', list_customer_sending_failure: 'Lỗi', list_customer_sending_pending: 'Chưa gửi' };
  var LITE_NOTE = {
    list_customer_sending_success: '5 khách vừa gửi thành công',
    list_customer_sending_failure: '5 khách lỗi mới nhất',
    list_customer_sending_pending: '5 khách sắp gửi'
  };
  var liteForceFull = {};
  var liteCache = { id: '', value: null, count: 0 };
  var liteView = null;
  var liteHiddenWrap = null;

  function liteCount(v) {
    var n = 0, start = 0, len = v.length;
    while (start < len) {
      var nl = v.indexOf('\n', start);
      if (nl < 0) nl = len;
      for (var i = start; i < nl; i++) {
        var c = v.charCodeAt(i);
        if (c !== 32 && c !== 9 && c !== 13 && c !== 160) { n += 1; break; }
      }
      start = nl + 1;
    }
    return n;
  }

  function liteHead(v, n) {
    var out = [], start = 0, len = v.length;
    while (out.length < n && start < len) {
      var nl = v.indexOf('\n', start);
      if (nl < 0) nl = len;
      var line = v.slice(start, nl).replace(/\r$/, '');
      if (line.trim()) out.push(line);
      start = nl + 1;
    }
    return out;
  }

  function liteSending() {
    var s = byId('fchat_ai_sending');
    return String(s && s.value || '') === '1';
  }

  function liteVisibleBox() {
    for (var i = 0; i < LITE_BOXES.length; i++) {
      var el = byId(LITE_BOXES[i]);
      if (el && !el.classList.contains('d-none')) return el;
    }
    return null;
  }

  function liteStyle() {
    if (byId('armkt_result_lite_style')) return;
    var st = document.createElement('style');
    st.id = 'armkt_result_lite_style';
    st.textContent = ''
      + '.armkt-result-lite-hidden{display:none!important}'
      + '#armkt_result_lite_view{margin:0 0 8px;border:1px solid #d6e3e8;border-radius:8px;background:#f7fafb;color:#20343c;font-size:12.5px;line-height:1.5;overflow:hidden}'
      + '#armkt_result_lite_view .arl-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;border-bottom:1px solid #e3ecef;font-weight:600}'
      + '#armkt_result_lite_view .arl-head b{font-weight:700;color:#0f7a63;font-variant-numeric:tabular-nums}'
      + '#armkt_result_lite_view .arl-full{flex:0 0 auto;padding:2px 10px;border:1px solid #20343c;border-radius:6px;background:transparent;color:#20343c;font-size:11.5px;font-weight:600;line-height:1.6;cursor:pointer}'
      + '#armkt_result_lite_view .arl-full:hover{background:rgba(15,122,99,.08)}'
      + '#armkt_result_lite_view .arl-note{padding:4px 10px 0;color:#5b7380;font-size:11.5px}'
      + '#armkt_result_lite_view .arl-rows{margin:0;padding:4px 10px 6px;font:12px/1.55 ui-monospace,Consolas,monospace;white-space:pre;overflow:hidden;text-overflow:ellipsis;color:#20343c}'
      + 'html[data-armkt-theme="dark"] #armkt_result_lite_view{background:rgba(255,255,255,.04);border-color:rgba(255,255,255,.14);color:#d6e4e9}'
      + 'html[data-armkt-theme="dark"] #armkt_result_lite_view .arl-head{border-bottom-color:rgba(255,255,255,.1)}'
      + 'html[data-armkt-theme="dark"] #armkt_result_lite_view .arl-head b{color:#7fe0c6}'
      + 'html[data-armkt-theme="dark"] #armkt_result_lite_view .arl-full{border-color:rgba(95,208,178,.55);color:#7fe0c6}'
      + 'html[data-armkt-theme="dark"] #armkt_result_lite_view .arl-full:hover{background:rgba(24,163,131,.16)}'
      + 'html[data-armkt-theme="dark"] #armkt_result_lite_view .arl-note{color:#93a8b0}'
      + 'html[data-armkt-theme="dark"] #armkt_result_lite_view .arl-rows{color:#d6e4e9}';
    (document.head || document.documentElement).appendChild(st);
  }

  function liteOff() {
    if (liteHiddenWrap) liteHiddenWrap.classList.remove('armkt-result-lite-hidden');
    liteHiddenWrap = null;
    if (liteView && liteView.parentNode) liteView.parentNode.removeChild(liteView);
  }

  /* 2.2.2 (bổ sung): áp cả khi KHÔNG gửi (tạm dừng / gửi xong): ô ≥ LITE_MIN dòng đang hiện làm mọi thay đổi nhỏ trên trang
   * tốn kém (đo phần 1: ẩn ô → bận 0 %). Đổi trạng thái gửi / đổi thẻ → về lại khung gọn; XEM ĐẦY ĐỦ mở ô khi cần. */
  var liteLastSending = null;
  function liteSync() {
    var box = liteVisibleBox();
    var sending = liteSending();
    if (sending !== liteLastSending) { liteLastSending = sending; liteForceFull = {}; }
    if (!box || liteForceFull[box.id]) { liteOff(); return; }
    var value = String(box.value || '');
    if (liteCache.id !== box.id || liteCache.value !== value) {
      liteCache = { id: box.id, value: value, count: liteCount(value) };
    }
    if (liteCache.count < LITE_MIN) { liteOff(); return; }
    var wrap = box.closest('.armkt-numbered-textarea-wrap') || box;
    if (!wrap.parentNode) return;
    liteStyle();
    if (liteHiddenWrap && liteHiddenWrap !== wrap) liteHiddenWrap.classList.remove('armkt-result-lite-hidden');
    if (!wrap.classList.contains('armkt-result-lite-hidden')) wrap.classList.add('armkt-result-lite-hidden');
    liteHiddenWrap = wrap;
    if (!liteView) {
      liteView = document.createElement('div');
      liteView.id = 'armkt_result_lite_view';
      liteView.innerHTML = '<div class="arl-head"><span><span data-arl-state></span><span data-arl-label></span> <b data-arl-count></b> khách</span>'
        + '<button type="button" class="arl-full" data-arl-full>XEM ĐẦY ĐỦ</button></div>'
        + '<div class="arl-note" data-arl-note></div><pre class="arl-rows" data-arl-rows></pre>';
      liteView.querySelector('[data-arl-full]').addEventListener('click', function (event) {
        event.preventDefault();
        event.stopPropagation();
        var id = liteView.getAttribute('data-arl-box') || '';
        if (id) liteForceFull[id] = true;
        liteOff();
      });
    }
    if (liteView.previousSibling !== wrap || liteView.parentNode !== wrap.parentNode) wrap.parentNode.insertBefore(liteView, wrap.nextSibling);
    var sig = (sending ? 's' : 'i') + '|' + box.id + '|' + liteCache.count + '|' + value.length + '|' + value.slice(0, 400);
    if (liteView.getAttribute('data-arl-sig') === sig) return;
    liteView.setAttribute('data-arl-sig', sig);
    liteView.setAttribute('data-arl-box', box.id);
    var set = function (sel, txt) { var el = liteView.querySelector(sel); if (el && el.textContent !== txt) el.textContent = txt; };
    set('[data-arl-state]', sending ? 'Đang gửi · ' : '');
    set('[data-arl-label]', LITE_LABEL[box.id] || '');
    set('[data-arl-count]', liteCache.count.toLocaleString('vi-VN'));
    set('[data-arl-note]', (LITE_NOTE[box.id] || '') + ' (danh sách lớn được thu gọn để Facebook không giật; COPY / TẢI .TXT vẫn lấy đủ; bấm XEM ĐẦY ĐỦ để mở ô đầy đủ):');
    set('[data-arl-rows]', liteHead(value, 5).join('\n'));
  }

  window.setInterval(liteSync, 400);
})();
