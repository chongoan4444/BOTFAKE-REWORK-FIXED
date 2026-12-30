/**
 * AutoRMKT TâmLAG - Chuẩn hóa đầu/cuối danh sách khách hàng.
 *
 * Áp dụng cho:
 * - #list_customer: Danh sách khách hàng ở Bước 1.
 * - 2.5.5: ba ô kết quả Bước 3 (Thành công / Lỗi / Chưa gửi) — chỉ cắt dòng trống đầu/cuối, không phát sự kiện.
 *
 * Quy tắc:
 * - Đổi CRLF/CR thành LF.
 * - Xóa khoảng trắng, tab, BOM, ký tự zero-width, ký tự điều khiển và
 *   toàn bộ dòng trống chỉ ở ĐẦU/CUỐI.
 * - Không thay đổi dữ liệu hợp lệ hoặc dòng nằm giữa danh sách.
 */
(function () {
  'use strict';

  const MAIN_SELECTOR = '#list_customer';
  const TARGET_SELECTOR = [MAIN_SELECTOR, '#list_customer_sending_success', '#list_customer_sending_failure', '#list_customer_sending_pending'].join(', ');
  const running = new WeakSet();
  const lastSeen = new WeakMap();
  let normalizeTimer = null;

  /**
   * Lưu ý: dùng regex literal để \s được hiểu đúng là whitespace.
   * Bản trước dựng RegExp từ string nhưng chỉ ghi "\s" thành "s",
   * khiến dòng trống và ký tự xuống dòng không được loại bỏ.
   */
  function normalizeOuterCustomerText(value) {
    let text = String(value == null ? '' : value).replace(/\r\n?/g, '\n');

    // Các ký tự chỉ được phép xóa ở mép ngoài của toàn bộ nội dung.
    const outerNoise = /^[\s\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u00A0\u1680\u180E\u2000-\u200F\u2028\u2029\u202F\u205F\u2060\u3000\uFEFF]+|[\s\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u00A0\u1680\u180E\u2000-\u200F\u2028\u2029\u202F\u205F\u2060\u3000\uFEFF]+$/gu;
    return text.replace(outerNoise, '');
  }

  // Dùng chung cho script gốc và các patch khác.
  window.__armktNormalizeCustomerListOuter = normalizeOuterCustomerText;

  function setElementValue(element, normalized, notify) {
    if (!element || running.has(element)) return false;

    const raw = String(element.value == null ? '' : element.value);
    if (raw === normalized) {
      lastSeen.set(element, raw);
      return false;
    }

    running.add(element);
    try {
      const active = document.activeElement === element;
      const start = active && typeof element.selectionStart === 'number'
        ? element.selectionStart
        : null;
      const end = active && typeof element.selectionEnd === 'number'
        ? element.selectionEnd
        : null;
      const normalizedRawStart = normalizeOuterCustomerText(raw.slice(0, start == null ? 0 : start));
      const nextPosition = normalizedRawStart.length;

      element.value = normalized;
      lastSeen.set(element, normalized);

      if (active && start !== null && end !== null) {
        const selectionLength = Math.max(0, end - start);
        const nextStart = Math.min(normalized.length, nextPosition);
        const nextEnd = Math.min(normalized.length, nextStart + selectionLength);
        try { element.setSelectionRange(nextStart, nextEnd); } catch (_) {}
      }

      if (notify && element.matches(MAIN_SELECTOR)) {
        element.dispatchEvent(new Event('input', { bubbles: true }));
        element.dispatchEvent(new Event('change', { bubbles: true }));
      }
    } finally {
      running.delete(element);
    }

    return true;
  }

  function normalizeElement(element, notify) {
    if (!element) return false;
    const raw = String(element.value == null ? '' : element.value);
    return setElementValue(element, normalizeOuterCustomerText(raw), notify);
  }

  function normalizeAll(notifyMain) {
    document.querySelectorAll(TARGET_SELECTOR).forEach((element) => {
      const current = String(element.value == null ? '' : element.value);
      const previous = lastSeen.get(element);
      /* 2.2.2: nội dung không đổi kể từ lần chuẩn hóa trước thì đã chuẩn → bỏ qua (danh sách 100.000+ dòng
       * không phải chạy lại regex trên vài MB chữ mỗi 200 ms / mỗi thay đổi DOM của Facebook). */
      if (previous === current) return;
      const normalized = normalizeOuterCustomerText(current);

      if (previous !== current || normalized !== current) {
        setElementValue(element, normalized, notifyMain);
      }
    });
  }

  function scheduleNormalize(notifyMain, delay) {
    if (normalizeTimer !== null) clearTimeout(normalizeTimer);
    normalizeTimer = setTimeout(() => {
      normalizeTimer = null;
      normalizeAll(notifyMain);
    }, Number(delay) || 0);
  }

  // Dữ liệu người dùng nhập/dán.
  document.addEventListener('input', (event) => {
    const target = event.target;
    if (target && target.matches && target.matches(TARGET_SELECTOR)) {
      scheduleNormalize(false, 0);
    }
  }, true);

  document.addEventListener('change', (event) => {
    const target = event.target;
    if (target && target.matches && target.matches(TARGET_SELECTOR)) {
      normalizeElement(target, true);
    }
  }, true);

  document.addEventListener('paste', (event) => {
    const target = event.target;
    if (target && target.matches && target.matches(TARGET_SELECTOR)) {
      scheduleNormalize(true, 0);
    }
  }, true);

  document.addEventListener('blur', (event) => {
    const target = event.target;
    if (target && target.matches && target.matches(TARGET_SELECTOR)) {
      normalizeElement(target, true);
    }
  }, true);

  // Chuẩn hóa trước các thao tác có đọc/lưu/copy/chuyển bước.
  document.addEventListener('click', (event) => {
    const button = event.target && event.target.closest
      ? event.target.closest([
          '#btn_continue_send_message_step_2',
          '#btn_next_step',
          '#search_customer',
          '#continue_search_customer',
          '#btn_send_message',
        ].join(', '))
      : null;

    if (button) normalizeAll(true);
  }, true);

  // jQuery .val() không phát input/change. Poll ngắn để bắt dữ liệu vừa quét,
  // hoặc vừa được script gốc thay trực tiếp.
  setInterval(() => normalizeAll(true), 200);

  const observer = new MutationObserver(() => scheduleNormalize(false, 0));
  function start() {
    const root = document.documentElement || document.body;
    if (!root) {
      setTimeout(start, 50);
      return;
    }

    observer.observe(root, { childList: true, subtree: true });
    normalizeAll(true);
  }

  start();
})();
