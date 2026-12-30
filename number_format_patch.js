/* =========================================================
 * AutoRMKT TâmLAG - Định dạng số theo chuẩn Việt Nam
 * - Bước 2: 13566 -> 13.566 trong ô Giới hạn số lượng tin nhắn gửi đi.
 * - Bước 1: định dạng số lượng Danh sách khách hàng.
 * - Bước 3: định dạng các bộ đếm Đã gửi / Tổng / Thành công / Lỗi.
 * - Chỉ thay đổi cách hiển thị; giá trị gửi thực tế vẫn được đọc chính xác.
 * ========================================================= */
(function () {
  'use strict';

  if (window.__armktNumberFormatPatchLoaded) return;
  window.__armktNumberFormatPatchLoaded = true;

  const COUNTER_IDS = [
    'coutInbox',
    'fchat_ai_number_send',
    'fchat_ai_number_total',
    'fchat_ai_number_success',
    'fchat_ai_number_failure'
  ];

  function parseInteger(value) {
    const digits = String(value == null ? '' : value).replace(/[^0-9]/g, '');
    return digits ? Number.parseInt(digits, 10) : 0;
  }

  function formatInteger(value) {
    return parseInteger(value).toLocaleString('vi-VN');
  }

  function formatCounter(element) {
    if (!element) return;
    const formatted = formatInteger(element.textContent);
    if (element.textContent !== formatted) element.textContent = formatted;
  }

  function bindCounter(element) {
    if (!element || element.__armktNumberFormatBound) return;
    element.__armktNumberFormatBound = true;
    formatCounter(element);

    const observer = new MutationObserver(() => formatCounter(element));
    observer.observe(element, {
      childList: true,
      subtree: true,
      characterData: true
    });
    element.__armktNumberFormatObserver = observer;
  }

  function bindAll() {
    COUNTER_IDS.forEach((id) => bindCounter(document.getElementById(id)));
  }

  const observer = new MutationObserver(bindAll);

  function start() {
    const root = document.documentElement || document.body;
    if (!root) {
      setTimeout(start, 50);
      return;
    }
    observer.observe(root, { childList: true, subtree: true });
    bindAll();
  }

  start();
})();
