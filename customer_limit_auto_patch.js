/* =========================================================
 * AutoRMKT TâmLAG - Tự điền giới hạn gửi theo danh sách khách hàng
 *
 * Yêu cầu:
 * - #limit_message_sent luôn được tự điền bằng đúng số dòng khách hàng
 *   hợp lệ trong #list_customer khi chuyển sang Bước 2.
 * - Không để dữ liệu giới hạn cũ đã lưu ghi đè lên số lượng hiện tại.
 * - Vẫn cho phép người dùng sửa thủ công sau khi đã vào Bước 2.
 * ========================================================= */
(function () {
  'use strict';

  const LIST_SELECTOR = '#list_customer';
  const LIMIT_SELECTOR = '#limit_message_sent';
  const STEP2_SELECTOR = '#step_2_container';
  const NEXT_SELECTOR = '#btn_next_step';
  const COUNT_BADGE_SELECTOR = '#coutInbox';

  let popupRoot = null;
  let listElement = null;
  let limitElement = null;
  let step2Element = null;
  let badgeElement = null;
  let lastAutoCount = null;
  let scheduledTimers = [];

  function parseFormattedInteger(value) {
    const digits = String(value == null ? '' : value).replace(/[^0-9]/g, '');
    return digits ? Number.parseInt(digits, 10) : 0;
  }

  function formatInteger(value) {
    const number = parseFormattedInteger(value);
    return number > 0 ? number.toLocaleString('vi-VN') : '';
  }

  function formatLimitInput(input, preserveCaret) {
    if (!input) return;

    const oldValue = String(input.value || '');
    const caret = typeof input.selectionStart === 'number' ? input.selectionStart : oldValue.length;
    const digitsBeforeCaret = oldValue.slice(0, caret).replace(/[^0-9]/g, '').length;
    const formatted = formatInteger(oldValue);

    if (input.value !== formatted) input.value = formatted;

    if (preserveCaret && document.activeElement === input && typeof input.setSelectionRange === 'function') {
      let nextCaret = 0;
      let seenDigits = 0;
      while (nextCaret < formatted.length && seenDigits < digitsBeforeCaret) {
        if (/\d/.test(formatted.charAt(nextCaret))) seenDigits += 1;
        nextCaret += 1;
      }
      try { input.setSelectionRange(nextCaret, nextCaret); } catch (_) {}
    }
  }

  function countCustomers() {
    const list = document.querySelector(LIST_SELECTOR);
    if (!list) return 0;

    return String(list.value || '')
      .split(/\r?\n/)
      .reduce((total, line) => total + (String(line || '').trim() ? 1 : 0), 0);
  }

  function isStep2Visible() {
    const step2 = document.querySelector(STEP2_SELECTOR);
    if (!step2) return false;
    return !step2.classList.contains('d-none') && step2.offsetParent !== null;
  }

  function dispatchValueEvents(element) {
    try {
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
    } catch (_) {}
  }

  function syncLimit(options) {
    const settings = options || {};
    const force = settings.force === true;
    const onlyWhenStep2 = settings.onlyWhenStep2 === true;

    const limit = document.querySelector(LIMIT_SELECTOR);
    if (!limit) return false;
    if (onlyWhenStep2 && !isStep2Visible()) return false;

    const count = countCustomers();
    if (count <= 0) {
      if (force && limit.value !== '') {
        limit.value = '';
        lastAutoCount = 0;
        dispatchValueEvents(limit);
      }
      return false;
    }

    const desired = formatInteger(count);
    if (force || limit.value === '' || parseFormattedInteger(limit.value) === Number(lastAutoCount)) {
      if (limit.value !== desired) {
        limit.value = desired;
        dispatchValueEvents(limit);
      }
      lastAutoCount = count;
      return true;
    }

    return false;
  }

  function clearScheduledSyncs() {
    scheduledTimers.forEach((timer) => clearTimeout(timer));
    scheduledTimers = [];
  }

  function scheduleStep2Sync() {
    clearScheduledSyncs();

    // Chạy nhiều nhịp ngắn để luôn thực hiện sau phần khôi phục dữ liệu Bước 2.
    [0, 80, 180, 350, 700].forEach((delay) => {
      scheduledTimers.push(setTimeout(() => {
        syncLimit({ force: true, onlyWhenStep2: false });
      }, delay));
    });
  }

  function attachPopupListeners() {
    const currentRoot = document.querySelector('#fchat_ai_extension') || document.querySelector('#myModalABC');
    if (!currentRoot || currentRoot === popupRoot) return;

    popupRoot = currentRoot;
    listElement = document.querySelector(LIST_SELECTOR);
    limitElement = document.querySelector(LIMIT_SELECTOR);
    step2Element = document.querySelector(STEP2_SELECTOR);
    badgeElement = document.querySelector(COUNT_BADGE_SELECTOR);

    if (listElement && !listElement.__armktLimitCountBound) {
      listElement.__armktLimitCountBound = true;
      listElement.addEventListener('input', () => {
        // Danh sách thay đổi ở Bước 1: cập nhật sẵn giá trị cho Bước 2.
        syncLimit({ force: true, onlyWhenStep2: false });
      }, true);
      listElement.addEventListener('change', () => {
        syncLimit({ force: true, onlyWhenStep2: false });
      }, true);
    }

    if (limitElement && !limitElement.__armktThousandsBound) {
      limitElement.__armktThousandsBound = true;
      limitElement.setAttribute('inputmode', 'numeric');
      limitElement.setAttribute('autocomplete', 'off');

      limitElement.addEventListener('input', () => {
        formatLimitInput(limitElement, true);
      }, true);
      limitElement.addEventListener('change', () => {
        formatLimitInput(limitElement, false);
      }, true);
      limitElement.addEventListener('blur', () => {
        formatLimitInput(limitElement, false);
      }, true);

      formatLimitInput(limitElement, false);
    }

    if (step2Element && !step2Element.__armktLimitStepObserver) {
      const stepObserver = new MutationObserver(() => {
        if (isStep2Visible()) scheduleStep2Sync();
      });
      stepObserver.observe(step2Element, {
        attributes: true,
        attributeFilter: ['class', 'style']
      });
      step2Element.__armktLimitStepObserver = stepObserver;
    }

    if (badgeElement && !badgeElement.__armktLimitBadgeObserver) {
      // Quá trình quét gốc cập nhật textarea bằng .val() nhưng có thể không phát
      // sự kiện input. Badge số khách hàng luôn thay đổi nên dùng nó làm tín hiệu.
      const badgeObserver = new MutationObserver(() => {
        syncLimit({ force: true, onlyWhenStep2: false });
      });
      badgeObserver.observe(badgeElement, {
        childList: true,
        subtree: true,
        characterData: true
      });
      badgeElement.__armktLimitBadgeObserver = badgeObserver;
    }

    // Điền sẵn ngay khi popup vừa được nạp lại và đã có danh sách khách hàng.
    syncLimit({ force: true, onlyWhenStep2: false });
  }

  document.addEventListener('click', (event) => {
    const target = event.target && event.target.closest
      ? event.target.closest(NEXT_SELECTOR)
      : null;
    if (!target) return;

    // Lấy số khách hàng ngay tại thời điểm bấm "Tiếp tục".
    scheduleStep2Sync();
  }, true);

  const documentObserver = new MutationObserver(() => {
    attachPopupListeners();
  });

  function start() {
    const root = document.documentElement || document.body;
    if (!root) {
      setTimeout(start, 50);
      return;
    }

    documentObserver.observe(root, {
      childList: true,
      subtree: true
    });

    attachPopupListeners();
  }

  start();
})();
