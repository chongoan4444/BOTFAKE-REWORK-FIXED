/* =========================================================
 * AutoRMKT TâmLAG v2.0.4 - Tự khớp ID PAGE sau khi tải xong Fanpage
 *
 * Yêu cầu:
 * - Nếu #page_id_input đã có ID, KHÔNG khớp ngay lúc danh sách PAGE còn tải.
 * - Chờ #page_select tải xong toàn bộ option rồi mới chọn PAGE có ID tương ứng.
 * - Không thay thế/xóa danh sách option; chỉ chọn đúng option đã có.
 * - Nếu danh sách PAGE bị nạp lại, tự khớp lại sau lần tải mới.
 * ========================================================= */
(function () {
  'use strict';

  const INPUT_ID = 'page_id_input';
  const SELECT_ID = 'page_select';
  const COUNT_ID = 'page_total_count';
  const observedInputs = new WeakSet();
  const observedSelects = new WeakSet();

  let debounceTimer = null;
  let lastAppliedKey = '';

  function text(value) {
    return String(value == null ? '' : value).trim();
  }

  function getUi() {
    return {
      input: document.getElementById(INPUT_ID),
      select: document.getElementById(SELECT_ID),
      count: document.getElementById(COUNT_ID),
    };
  }

  function pageDropdownIsOpen(select) {
    if (window.__armktPageSelectDropdownOpen === true) return true;
    try {
      const $ = window.jQuery || window.$;
      if ($ && select && $(select).next('.select2-container').hasClass('select2-container--open')) {
        return true;
      }
    } catch (_) {}
    return !!document.querySelector('#myModalABC .select2-container--open');
  }

  function isLoadingOption(option) {
    if (!option) return false;
    const value = text(option.value);
    const label = text(option.textContent).toLocaleLowerCase('vi-VN');
    return !value && (label.includes('đang tải') || label.includes('loading'));
  }

  function isPageListLoaded(select) {
    if (!select || !select.options || !select.options.length) return false;

    const options = Array.from(select.options);
    if (options.some(isLoadingOption)) return false;

    // Phải có ít nhất một PAGE thật. Option placeholder rỗng không được tính.
    return options.some((option) => !!text(option.value));
  }

  function findPageOption(select, pageId) {
    if (!select || !select.options || !pageId) return null;
    return Array.from(select.options).find(
      (option) => text(option.value) === pageId
    ) || null;
  }

  function buildListSignature(select) {
    if (!select || !select.options) return '';
    const values = Array.from(select.options)
      .map((option) => text(option.value))
      .filter(Boolean);
    return `${values.length}:${values.join('|')}`;
  }

  function dispatchSelectionEvents(select) {
    try { select.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
    try { select.dispatchEvent(new Event('change', { bubbles: true })); } catch (_) {}
  }

  function tryMatchAfterLoaded() {
    const { input, select } = getUi();
    if (!input || !select) return false;

    // Không tự kéo PAGE về ID cũ trong khi người dùng đang mở dropdown.
    // Vòng fallback 1 giây trước đây có thể làm danh sách vừa mở đã tự đóng.
    if (pageDropdownIsOpen(select)) return false;

    const pageId = text(input.value);
    if (!pageId) {
      lastAppliedKey = '';
      return false;
    }

    // Điểm quan trọng: tuyệt đối không khớp khi danh sách vẫn đang tải.
    if (!isPageListLoaded(select)) return false;

    const option = findPageOption(select, pageId);
    if (!option) return false;

    const signature = buildListSignature(select);
    const applyKey = `${pageId}::${signature}`;

    // Danh sách này đã được khớp đúng ID rồi thì không phát change lặp lại.
    if (select.value === pageId && lastAppliedKey === applyKey) return true;

    select.value = pageId;
    option.selected = true;
    lastAppliedKey = applyKey;
    dispatchSelectionEvents(select);
    return true;
  }

  function scheduleMatch(delay) {
    if (debounceTimer !== null) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      tryMatchAfterLoaded();
    }, Number.isFinite(delay) ? Math.max(0, delay) : 180);
  }

  function attachInput(input) {
    if (!input || observedInputs.has(input)) return;
    observedInputs.add(input);

    // Property .value không tạo mutation attribute, vì vậy phải nghe input/change.
    input.addEventListener('input', () => {
      lastAppliedKey = '';
      scheduleMatch(180);
    }, true);
    input.addEventListener('change', () => {
      lastAppliedKey = '';
      scheduleMatch(180);
    }, true);
  }

  function attachSelect(select) {
    if (!select || observedSelects.has(select)) return;
    observedSelects.add(select);

    const observer = new MutationObserver(() => {
      // Mỗi lần danh sách được html()/append() lại, chờ yên 180ms rồi mới khớp.
      lastAppliedKey = '';
      scheduleMatch(180);
    });

    observer.observe(select, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['value'],
    });
  }

  function scan() {
    const { input, select } = getUi();
    if (input) attachInput(input);
    if (select) attachSelect(select);
    scheduleMatch(180);
  }

  function start() {
    const root = document.documentElement || document.body;
    if (!root) {
      setTimeout(start, 50);
      return;
    }

    new MutationObserver(scan).observe(root, {
      childList: true,
      subtree: true,
    });

    // Cho các patch khác chủ động yêu cầu khớp nhưng vẫn phải qua điều kiện tải xong.
    document.addEventListener('armkt:request-page-id-match', () => {
      lastAppliedKey = '';
      scheduleMatch(180);
    }, true);

    scan();

    // Fallback cho trường hợp code khác gán input.value trực tiếp mà không trigger event.
    setInterval(() => {
      const { input, select } = getUi();
      if (input) attachInput(input);
      if (select) attachSelect(select);
      if (input && text(input.value) && select && isPageListLoaded(select)) {
        tryMatchAfterLoaded();
      }
    }, 1000);
  }

  start();
})();
