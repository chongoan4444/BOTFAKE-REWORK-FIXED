/* =========================================================
 * BẢN SỬA 2026-10-12: KHÓA QUYỀN SỞ HỮU DANH SÁCH KHÁCH KHI ĐANG QUÉT.
 *
 * Lỗi đã xử lý:
 * - PAGE mới đã reset về 0 nhưng một callback/snapshot/module cũ ghi lại nguyên
 *   danh sách PAGE trước vào #list_customer sau khi lượt QUÉT mới đã bắt đầu.
 *
 * Nguyên tắc:
 * - Khi #fchat_ai_scan = 1, chỉ engine quét gốc được quyền thay đổi value của
 *   #list_customer thông qua window.__armktWithNativeScanListWrite().
 * - Mọi ghi trực tiếp khác (snapshot F5, campaign cũ, persist cũ, callback cũ...)
 *   bị bỏ qua trong thời gian đang quét.
 * - Khi không quét, textarea hoạt động bình thường như code cũ.
 * - Bộ đếm #coutInbox trong lúc quét luôn được đối chiếu với số dòng thực tế,
 *   tránh trường hợp danh sách đã 0 nhưng badge vẫn giữ số khách PAGE trước.
 * ========================================================= */
(function () {
  'use strict';

  var writeDepth = 0;
  var installed = new WeakSet();

  function byId(id) { return document.getElementById(id); }
  function isScanning() {
    var flag = byId('fchat_ai_scan');
    return String(flag && flag.value || '') === '1';
  }
  function countLines(value) {
    return String(value == null ? '' : value)
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .reduce(function (n, line) { return String(line || '').trim() ? n + 1 : n; }, 0);
  }
  function formatCount(n) {
    try { return Number(n || 0).toLocaleString('vi-VN'); } catch (_) { return String(n || 0); }
  }

  window.__armktWithNativeScanListWrite = function (fn) {
    writeDepth += 1;
    try { return typeof fn === 'function' ? fn() : undefined; }
    finally { writeDepth = Math.max(0, writeDepth - 1); }
  };

  function install(textarea) {
    if (!textarea || installed.has(textarea)) return;
    var proto = Object.getPrototypeOf(textarea);
    var desc = proto && Object.getOwnPropertyDescriptor(proto, 'value');
    if (!desc || typeof desc.get !== 'function' || typeof desc.set !== 'function') return;

    try {
      Object.defineProperty(textarea, 'value', {
        configurable: true,
        enumerable: desc.enumerable,
        get: function () { return desc.get.call(this); },
        set: function (nextValue) {
          var next = String(nextValue == null ? '' : nextValue);
          var current = String(desc.get.call(this) || '');
          if (isScanning() && writeDepth <= 0 && next !== current) {
            /* Ghi ngoài engine trong lúc quét: bỏ hoàn toàn. */
            return;
          }
          desc.set.call(this, nextValue);
        }
      });
      installed.add(textarea);
    } catch (_) {}
  }

  /* 2.2.2: QUÉT NHIỀU KHÁCH KHÔNG GIẬT.
   * Chẩn đoán (đo trên Chromium với 108.000 dòng ≈ 5,9 MB): mỗi lần engine quét ghi lại #list_customer
   * khi ô đang HIỆN, trình duyệt dàn lại toàn bộ chữ mất ~1,2–1,6 giây (ô đang ẩn: ~0,07 giây) → Facebook đứng
   * từng nhịp suốt lúc quét. Thêm: sync() chạy ở MỌI thay đổi DOM của Facebook và mỗi lần tách lại 5,9 MB chữ.
   * Cách sửa (chỉ đổi hiển thị, không đổi dữ liệu / giao thức):
   * - Khi ĐANG QUÉT và danh sách ≥ LITE_MIN dòng: ẩn tạm khung ô (dữ liệu vẫn nằm nguyên trong #list_customer,
   *   mọi luồng đọc/ghi .val() không đổi), hiện khung gọn: số khách + 5 khách vừa quét. Hết quét → hiện lại ô như cũ.
   * - sync() bỏ qua khi nội dung không đổi; gọi từ MutationObserver được gộp (tối đa ~4 lần/giây). */
  var LITE_MIN = 3000;
  var lastCountValue = null;
  var lastCount = 0;
  var liteHost = null;
  var liteView = null;
  var liteValue = null;

  function tailLines(value, n) {
    var out = [];
    var end = value.length;
    while (out.length < n && end > 0) {
      var nl = value.lastIndexOf('\n', end - 1);
      var line = value.slice(nl + 1, end).replace(/\r$/, '');
      if (line.trim()) out.unshift(line);
      if (nl < 0) break;
      end = nl;
    }
    return out;
  }

  function ensureLiteStyle() {
    if (byId('armkt_scan_lite_style')) return;
    var st = document.createElement('style');
    st.id = 'armkt_scan_lite_style';
    /* 2.7.7: dòng tiêu đề khung gọn xếp flex (như khung kết quả #armkt_result_lite_view) → cao theo nút XEM ĐẦY ĐỦ,
     * nút không còn nổi (float + margin âm) đè vạch dưới tiêu đề / dòng ghi chú. */
    st.textContent = ''
      + '.armkt-scan-lite-hidden{display:none!important}'
      + '#armkt_scan_lite_view{margin:0 0 8px;border:1px solid #d6e3e8;border-radius:8px;background:#f7fafb;color:#20343c;font-size:12.5px;line-height:1.5;overflow:hidden}'
      + '#armkt_scan_lite_view .asl-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;border-bottom:1px solid #e3ecef;font-weight:600}'
      + '#armkt_scan_lite_view .asl-head b{font-weight:700;color:#0f7a63;font-variant-numeric:tabular-nums}'
      + '#armkt_scan_lite_view .asl-note{padding:4px 10px 0;color:#5b7380;font-size:11.5px}'
      + '#armkt_scan_lite_view .asl-rows{margin:0;padding:4px 10px 6px;font:12px/1.55 ui-monospace,Consolas,monospace;white-space:pre;overflow:hidden;text-overflow:ellipsis;color:#20343c}'
      + 'html[data-armkt-theme="dark"] #armkt_scan_lite_view{background:rgba(255,255,255,.04);border-color:rgba(255,255,255,.14);color:#d6e4e9}'
      + 'html[data-armkt-theme="dark"] #armkt_scan_lite_view .asl-head{border-bottom-color:rgba(255,255,255,.1)}'
      + 'html[data-armkt-theme="dark"] #armkt_scan_lite_view .asl-head b{color:#7fe0c6}'
      + 'html[data-armkt-theme="dark"] #armkt_scan_lite_view .asl-note{color:#93a8b0}'
      + 'html[data-armkt-theme="dark"] #armkt_scan_lite_view .asl-rows{color:#d6e4e9}'
      + '#armkt_scan_lite_view .asl-full{flex:0 0 auto;padding:1px 10px;border:1px solid #20343c;border-radius:6px;background:transparent;color:#20343c;font-size:11.5px;font-weight:600;line-height:1.6;cursor:pointer}'
      + '#armkt_scan_lite_view .asl-full:hover{background:rgba(15,122,99,.08)}'
      + '#armkt_scan_lite_view .asl-full[hidden]{display:none}'
      + 'html[data-armkt-theme="dark"] #armkt_scan_lite_view .asl-full{border-color:rgba(95,208,178,.55);color:#7fe0c6}'
      + 'html[data-armkt-theme="dark"] #armkt_scan_lite_view .asl-full:hover{background:rgba(24,163,131,.16)}';
    (document.head || document.documentElement).appendChild(st);
  }

  function liteOff() {
    if (liteHost) liteHost.classList.remove('armkt-scan-lite-hidden');
    var badge = byId('coutInbox');
    if (badge) badge.classList.remove('armkt-scan-lite-hidden');
    liteHost = null;
    liteValue = null;
    if (liteView && liteView.parentNode) liteView.parentNode.removeChild(liteView);
  }

  /* 2.2.2 (bổ sung): đo thêm cho thấy ô ≥ 100.000 dòng ĐANG HIỆN làm MỌI thay đổi nhỏ trên trang tốn kém (phần 1 đứng
   * yên vẫn bận ~80 %; ẩn ô → 0 %). Vì vậy khung gọn áp cả khi KHÔNG quét: danh sách ≥ LITE_MIN dòng → khung gọn + nút
   * XEM ĐẦY ĐỦ (mở ô đầy đủ khi cần xem/sửa). Không thu gọn khi người dùng đang gõ trong ô. Đang quét luôn thu gọn. */
  var liteForceFull = false;
  var liteMode = '';
  function liteOn(list, value, count, scanning) {
    var host = list.closest('.form-group') || list.parentNode;
    if (!host || !host.parentNode) return;
    ensureLiteStyle();
    if (liteHost && liteHost !== host) liteHost.classList.remove('armkt-scan-lite-hidden');
    liteHost = host;
    if (!host.classList.contains('armkt-scan-lite-hidden')) host.classList.add('armkt-scan-lite-hidden');
    /* Khung gọn đã có số khách → ẩn ô số vàng cạnh "Danh sách khách hàng" (chỉ ẩn hiển thị, #coutInbox vẫn là bộ đếm cho các luồng khác). */
    var badge = byId('coutInbox');
    if (badge && !badge.classList.contains('armkt-scan-lite-hidden')) badge.classList.add('armkt-scan-lite-hidden');
    if (!liteView) {
      liteView = document.createElement('div');
      liteView.id = 'armkt_scan_lite_view';
      liteView.innerHTML = '<div class="asl-head"><span><span data-asl-title></span> · <b data-asl-count></b> khách</span>'
        + '<button type="button" class="asl-full" data-asl-full>XEM ĐẦY ĐỦ</button></div>'
        + '<div class="asl-note" data-asl-note></div>'
        + '<pre class="asl-rows" data-asl-rows></pre>';
      liteView.querySelector('[data-asl-full]').addEventListener('click', function (event) {
        event.preventDefault();
        event.stopPropagation();
        if (isScanning()) return;
        liteForceFull = true;
        liteOff();
      });
    }
    if (liteView.previousSibling !== host || liteView.parentNode !== host.parentNode) host.parentNode.insertBefore(liteView, host.nextSibling);
    var mode = scanning ? 'scan' : 'idle';
    if (liteValue === value && liteMode === mode) return;
    liteValue = value;
    liteMode = mode;
    var set = function (sel, txt) { var el = liteView.querySelector(sel); if (el && el.textContent !== txt) el.textContent = txt; };
    set('[data-asl-title]', scanning ? 'Đang quét' : 'Danh sách khách hàng');
    set('[data-asl-count]', formatCount(count));
    set('[data-asl-note]', scanning
      ? 'Khách vừa quét (danh sách đầy đủ ẩn tạm để Facebook không giật; ĐẨY LÊN SERVER / TẢI .TXT vẫn dùng đủ danh sách):'
      : '5 khách đầu danh sách (danh sách lớn được thu gọn để Facebook không giật; ĐẨY LÊN SERVER / TẢI .TXT vẫn dùng đủ danh sách; bấm XEM ĐẦY ĐỦ để xem / sửa):');
    set('[data-asl-rows]', (scanning ? tailLines(value, 5) : headLines(value, 5)).join('\n') || (scanning ? 'Đang chờ khách đầu tiên…' : ''));
    var full = liteView.querySelector('[data-asl-full]');
    if (full && full.hidden !== scanning) full.hidden = scanning;
  }

  function headLines(value, n) {
    var out = [], start = 0, len = value.length;
    while (out.length < n && start < len) {
      var nl = value.indexOf('\n', start);
      if (nl < 0) nl = len;
      var line = value.slice(start, nl).replace(/\r$/, '');
      if (line.trim()) out.push(line);
      start = nl + 1;
    }
    return out;
  }

  function sync() {
    var list = byId('list_customer');
    if (list) install(list);
    if (!list) { if (liteHost || liteView) liteOff(); return; }
    var scanning = isScanning();

    var value = String(list.value == null ? '' : list.value);
    if (value !== lastCountValue) { lastCount = countLines(value); lastCountValue = value; }
    var count = lastCount;
    if (scanning || count < LITE_MIN) liteForceFull = false;
    var focused = document.activeElement === list;
    /* 2.2.3: ĐANG QUÉT luôn dùng khung gọn ngay từ khách đầu tiên. Trước đây chỉ bật khi ≥ LITE_MIN dòng nên giữa
     * lượt quét (vượt 3.000 khách) ô danh sách tự đổi từ ô cũ sang khung gọn. Hết quét: < LITE_MIN dòng → ô đầy đủ như cũ. */
    if (scanning || (count >= LITE_MIN && !liteForceFull && !focused)) liteOn(list, value, count, scanning);
    else if (liteHost || liteView) liteOff();
    if (!scanning) return;

    /* Trong lúc QUÉT, badge phải bằng đúng số dòng thực tế đang thuộc lượt này. */
    var badge = byId('coutInbox');
    if (badge) {
      var shown = String(badge.textContent || '').replace(/\D+/g, '');
      var shownNumber = shown ? Number(shown) || 0 : 0;
      if (shownNumber !== count) badge.textContent = formatCount(count);
    }
  }

  function start() {
    var root = document.documentElement || document.body;
    if (!root) { setTimeout(start, 50); return; }
    sync();
    var syncTimer = null;
    new MutationObserver(function () {
      if (syncTimer !== null) return;
      syncTimer = setTimeout(function () { syncTimer = null; sync(); }, 250);
    }).observe(root, { childList: true, subtree: true });
    setInterval(sync, 400);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
