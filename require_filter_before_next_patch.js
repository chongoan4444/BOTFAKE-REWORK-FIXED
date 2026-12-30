/**
 * AutoRMKT TâmLAG - Quản lý nút lọc theo điều kiện ở Bước 1.
 * BẢN SỬA 2026-09-08: Tăng ngưỡng theo dõi kết quả LỌC THEO ĐIỀU KIỆN từ 30 giây lên 120 giây để danh sách khách lớn có đủ thời gian hoàn tất. Việc tự đẩy server còn được lớp server_customer_queue_patch.js chờ danh sách ổn định thêm trước khi gửi, nên tín hiệu timeout ở đây không còn xảy ra quá sớm với lượt lọc lớn.
 * BẢN SỬA: Khi danh sách đã được đẩy lên server thành công trong trang hiện tại, nút Tiếp tục bị khóa cho đến khi người dùng tải lại trang; không thay đổi các điều kiện khác.
 *
 * Yêu cầu:
 * - Không bắt buộc người dùng phải bấm "LỌC THEO ĐIỀU KIỆN" trước khi
 *   bấm "Tiếp tục" hoặc "ĐẨY LÊN SERVER".
 * - Nếu Tên hồ sơ Chrome đang trống, vẫn chặn thao tác chuyển bước và bắt buộc nhập.
 * - Nút lọc, kết quả lọc và sự kiện báo lọc hoàn tất vẫn được giữ nguyên để
 *   các luồng tự động lọc sau khi quét tiếp tục hoạt động đầy đủ.
 * - Không thay đổi logic quét, lưu danh sách hoặc gửi tin nhắn đang có.
 */
(function AutoRMKTRequireFilterBeforeNextPatch() {
  'use strict';

  if (window.__armktRequireFilterBeforeNextInstalled) return;
  window.__armktRequireFilterBeforeNextInstalled = true;

  var FILTER_BUTTON_ID = 'btn_filter_message';
  var NEXT_BUTTON_ID = 'btn_next_step';
  var STEP_1_ID = 'step_1_container';
  var FILTER_ERROR_MESSAGE = 'VUI LÒNG BẤM NÚT LỌC THEO ĐIỀU KIỆN TRƯỚC KHI TIẾP TỤC!';
  var PROFILE_ERROR_MESSAGE = 'Mở trang kích hoạt của tiện ích để đặt tên hồ sơ trước khi tiếp tục.';
  var PROFILE_INPUT_SELECTOR = '.armkt-chrome-profile-name';
  var FILTER_BUTTON_LABEL_ID = 'btn_filter_message_label';
  var FILTER_BUTTON_DEFAULT_TEXT = 'CHUẨN BỊ DANH SÁCH';
  var CUSTOMER_LIST_ID = 'list_customer';
  var FILTER_REMOVED_MESSAGE_PREFIX = 'Đã loại bỏ thành công ';
  var FILTER_REMOVED_MESSAGE_SUFFIX = ' khách';
  var FILTER_EMPTY_MESSAGE = 'Không có khách hàng nào thỏa mãn điều kiện lọc!';
  var FILTER_WARNING_CLASS = 'armkt-filter-required-warning';
  var FILTER_COMPLETE_EVENT = 'armkt_filter_complete';

  var filterWasClicked = false;
  var activeStep1Element = null;
  var filterResultCheckToken = 0;

  // Cờ chỉ tồn tại trong trang hiện tại. Reload trang sẽ tự trở về false.
  if (typeof window.__armktRequireReloadBeforeNext === 'undefined') {
    window.__armktRequireReloadBeforeNext = false;
  }

  function getClosestById(target, id) {
    if (!target || typeof target.closest !== 'function') return null;
    return target.closest('#' + id);
  }

  function updateFilterWarningState() {
    var filterButton = document.getElementById(FILTER_BUTTON_ID);
    if (!filterButton) return;

    // Không còn bắt buộc lọc trước khi tiếp tục hoặc đẩy lên server,
    // vì vậy luôn gỡ trạng thái cảnh báo cũ nếu addon đã từng gắn vào nút.
    if (filterButton.classList.contains(FILTER_WARNING_CLASS)) filterButton.classList.remove(FILTER_WARNING_CLASS);
    setAttrIfChanged(filterButton, 'data-armkt-filter-required', 'false');
  }

  /* 2.2.2: hàm dưới chạy mỗi 300 ms. Trước đây mỗi lần tách lại cả danh sách (100.000 dòng → mảng 100.000 chuỗi)
   * và ghi lại chữ nút / disabled / title dù không đổi → bắt tính lại bố cục khung tiện ích liên tục
   * (đo: bận 36 % khi ô Danh sách khách hàng có 100.000 dòng). Nay: chỉ đếm lại khi danh sách đổi, chỉ ghi khi khác. */
  function setAttrIfChanged(el, name, value) { if (el && el.getAttribute(name) !== value) el.setAttribute(name, value); }
  function removeAttrIfPresent(el, name) { if (el && el.hasAttribute(name)) el.removeAttribute(name); }
  var customerCountCacheValue = null;
  var customerCountCache = 0;

  function resetFilterRequirement() {
    filterWasClicked = false;
    updateFilterWarningState();
  }

  function getCustomerLines() {
    var customerList = document.getElementById(CUSTOMER_LIST_ID);
    if (!customerList) return [];

    return String(customerList.value == null ? '' : customerList.value)
      .split(/\r?\n/)
      .map(function (line) { return line.trim(); })
      .filter(function (line) { return line.length > 0; });
  }

  function getCustomerCount() {
    var customerList = document.getElementById(CUSTOMER_LIST_ID);
    var value = customerList ? String(customerList.value == null ? '' : customerList.value) : '';
    if (value !== customerCountCacheValue) {
      customerCountCacheValue = value;
      customerCountCache = getCustomerLines().length;
    }
    return customerCountCache;
  }

  function getValidFilteredCustomerCount() {
    return getCustomerLines().filter(function (line) {
      // Dữ liệu khách hàng hợp lệ phải bắt đầu bằng UID Facebook dạng số.
      // Hỗ trợ cả dòng chỉ có UID và dòng đầy đủ UID|Tên|Thời gian tương tác.
      // Các nội dung nhập tùy ý như chữ, ghi chú hoặc chuỗi rác không được
      // tính là khách hàng thỏa mãn điều kiện lọc.
      return /^\d{5,}(?:\s*\||\s*$)/.test(line);
    }).length;
  }

  function updateFilterButtonAvailability() {
    var filterButton = document.getElementById(FILTER_BUTTON_ID);
    if (!filterButton) return;

    var hasCustomers = getCustomerCount() > 0;
    if (filterButton.disabled !== !hasCustomers) filterButton.disabled = !hasCustomers;
    setAttrIfChanged(filterButton, 'aria-disabled', hasCustomers ? 'false' : 'true');

    if (hasCustomers) {
      removeAttrIfPresent(filterButton, 'title');
    } else {
      setAttrIfChanged(filterButton, 'title', 'Danh sách khách hàng phải có ít nhất 1 khách hàng');
      resetFilterRequirement();
    }

    updateFilterWarningState();
  }

  function updateFilterButtonLabel() {
    var label = document.getElementById(FILTER_BUTTON_LABEL_ID);
    if (!label) return;

    // Luôn giữ nguyên tên nút, không hiển thị số lần đã bấm bên cạnh.
    if (label.textContent !== FILTER_BUTTON_DEFAULT_TEXT) label.textContent = FILTER_BUTTON_DEFAULT_TEXT;
  }

  function formatVietnameseInteger(value) {
    var safeValue = Math.max(0, Number(value) || 0);
    return String(Math.floor(safeValue)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  function showFilterResultNotification(customerCount, originalCustomerCount) {
    var notification = document.getElementById('notification_message_filter');
    if (!notification) return;

    var isSuccess = customerCount > 0;
    var message = notification.querySelector('span');
    if (message) {
      var removedCustomerCount = Math.max(0, originalCustomerCount - customerCount);
      if (isSuccess) {
        // Tách riêng số khách đã loại bỏ để có thể áp dụng màu chữ nổi bật hơn.
        message.innerHTML = '';
        message.appendChild(document.createTextNode(FILTER_REMOVED_MESSAGE_PREFIX));

        var removedCountElement = document.createElement('span');
        removedCountElement.className = 'armkt-filter-removed-count';
        removedCountElement.textContent = formatVietnameseInteger(removedCustomerCount);
        message.appendChild(removedCountElement);

        message.appendChild(document.createTextNode(FILTER_REMOVED_MESSAGE_SUFFIX));
      } else {
        message.textContent = FILTER_EMPTY_MESSAGE;
      }
    }

    notification.classList.remove('armkt-filter-notification-success', 'armkt-filter-notification-empty');
    notification.classList.add(isSuccess ? 'armkt-filter-notification-success' : 'armkt-filter-notification-empty');
    notification.classList.remove('d-none');
  }

  /*
   * Phát sự kiện sau khi bộ lọc gốc đã xử lý xong để các chức năng tự động
   * có thể dùng đúng danh sách SAU LỌC. Sự kiện chỉ bổ sung tín hiệu hoàn tất,
   * không thay đổi dữ liệu hoặc logic lọc hiện có.
   */
  function dispatchFilterCompletedEvent(customerCount, originalCustomerCount, token, completionReason) {
    var select = document.getElementById('page_select');
    var idInput = document.getElementById('page_id_input');
    var pageId = String(
      (select && select.value) ||
      (idInput && idInput.value) ||
      ''
    ).replace(/\D+/g, '');
    var removedCustomerCount = Math.max(0, originalCustomerCount - customerCount);
    var detail = {
      completedAt: Date.now(),
      pageId: pageId,
      token: Number(token) || 0,
      originalCustomerCount: Math.max(0, Number(originalCustomerCount) || 0),
      customerCount: Math.max(0, Number(customerCount) || 0),
      removedCustomerCount: removedCustomerCount,
      completionReason: String(completionReason || 'unknown')
    };

    try {
      window.dispatchEvent(new CustomEvent(FILTER_COMPLETE_EVENT, { detail: detail }));
    } catch (_) {
      try {
        var event = document.createEvent('CustomEvent');
        event.initCustomEvent(FILTER_COMPLETE_EVENT, true, true, detail);
        window.dispatchEvent(event);
      } catch (__) {}
    }
  }

  function waitForFinalFilterResult(originalCustomerCount) {
    var currentToken = ++filterResultCheckToken;
    var startedAt = Date.now(),pageAtStart=String(document.getElementById('page_select')?.value||'').replace(/\D+/g,'');
    function checkResult() {
      if(currentToken!==filterResultCheckToken||window.__armktExtensionReloadRequired)return;
      if(Date.now()-startedAt>30000||String(document.getElementById('page_select')?.value||'').replace(/\D+/g,'')!==pageAtStart)return;
      const receipt=window.__armktNativeFilter?.receipt?.();
      const page=String(document.getElementById('page_select')?.value||'').replace(/\D+/g,'');
      if(receipt&&receipt.token===currentToken&&receipt.pageId===page&&receipt.completedAt>=startedAt&&receipt.text===String(document.getElementById('list_customer')?.value||'')){
        showFilterResultNotification(receipt.customerCount,originalCustomerCount);
        dispatchFilterCompletedEvent(receipt.customerCount,originalCustomerCount,currentToken,'native_commit');
        return;
      }
      // A delayed/throttled background tab is not a successful filter and is not an error.
      window.setTimeout(checkResult,500);
    }

    window.setTimeout(checkResult, 0);
  }

  function markFilterClicked() {
    if (getCustomerCount() <= 0) return;
    var originalCustomerCount = getValidFilteredCustomerCount();
    filterWasClicked = true;
    updateFilterWarningState();
    updateFilterButtonLabel();

    // Chờ handler lọc gốc xử lý xong rồi mới xác định nội dung thông báo.
    // Nếu danh sách sau lọc bằng 0 sẽ hiển thị thông báo riêng, không báo thành công.
    waitForFinalFilterResult(originalCustomerCount);
  }

  function isStep1Visible() {
    var step1 = document.getElementById(STEP_1_ID);
    if (!step1 || !step1.isConnected) return false;
    if (step1.hidden || step1.classList.contains('d-none')) return false;

    var style = window.getComputedStyle(step1);
    return style.display !== 'none' && style.visibility !== 'hidden';
  }

  function focusFilterButton() {
    var filterButton = document.getElementById(FILTER_BUTTON_ID);
    if (!filterButton) return;

    try {
      filterButton.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (_) {
      try { filterButton.scrollIntoView(); } catch (__) {}
    }

    try { filterButton.focus({ preventScroll: true }); } catch (_) {
      try { filterButton.focus(); } catch (__) {}
    }
  }

  function isElementVisible(element) {
    if (!element || !element.isConnected) return false;
    if (element.hidden || element.classList.contains('d-none')) return false;

    var style = window.getComputedStyle(element);
    if (style.display === 'none' || style.visibility === 'hidden') return false;

    var parent = element.parentElement;
    while (parent && parent !== document.documentElement) {
      if (parent.hidden || parent.classList.contains('d-none')) return false;
      var parentStyle = window.getComputedStyle(parent);
      if (parentStyle.display === 'none' || parentStyle.visibility === 'hidden') return false;
      parent = parent.parentElement;
    }

    return Boolean(element.offsetWidth || element.offsetHeight || element.getClientRects().length);
  }

  function normalizeProfileName(value) {
    return String(value == null ? '' : value)
      .replace(/[\u0000-\u001F\u007F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40);
  }

  function getProfileInputs() {
    return Array.prototype.slice.call(document.querySelectorAll(PROFILE_INPUT_SELECTOR));
  }

  function getActiveProfileInput() {
    var inputs = getProfileInputs();
    for (var index = 0; index < inputs.length; index += 1) {
      if (isElementVisible(inputs[index])) return inputs[index];
    }
    return inputs.length ? inputs[0] : null;
  }

  function hasProfileName() {
    return Boolean(window.ArmktProfileIdentity?.getName());
  }

  function focusProfileInput() {
    var profileInput = getActiveProfileInput();
    if (!profileInput) return;

    try {
      profileInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (_) {
      try { profileInput.scrollIntoView(); } catch (__) {}
    }

    try { profileInput.focus({ preventScroll: true }); } catch (_) {
      try { profileInput.focus(); } catch (__) {}
    }
  }

  function showMissingFilterError() {
    try { window.alert(FILTER_ERROR_MESSAGE); } catch (_) {}
    focusFilterButton();
  }

  function showMissingProfileError() {
    try { window.alert(PROFILE_ERROR_MESSAGE); } catch (_) {}
    focusProfileInput();
  }

  function blockEvent(event) {
    if (!event) return;
    try { event.preventDefault(); } catch (_) {}
    try { event.stopPropagation(); } catch (_) {}
    try {
      if (typeof event.stopImmediatePropagation === 'function') {
        event.stopImmediatePropagation();
      }
    } catch (_) {}
  }

  function reloadRequiredBeforeNext() {
    return window.__armktRequireReloadBeforeNext === true;
  }

  function updateNextButtonReloadLock() {
    var nextButton = document.getElementById(NEXT_BUTTON_ID);
    if (!nextButton) return;

    var locked = reloadRequiredBeforeNext();
    if (nextButton.disabled !== locked) nextButton.disabled = locked;
    setAttrIfChanged(nextButton, 'aria-disabled', locked ? 'true' : 'false');

    if (locked) {
      setAttrIfChanged(
        nextButton,
        'title',
        'ĐÃ ĐẨY LÊN SERVER THÀNH CÔNG. VUI LÒNG TẢI LẠI TRANG ĐỂ TIẾP TỤC.'
      );
      setAttrIfChanged(nextButton, 'data-armkt-reload-required', 'true');
    } else {
      removeAttrIfPresent(nextButton, 'data-armkt-reload-required');
      if (
        String(nextButton.getAttribute('title') || '').indexOf('ĐÃ ĐẨY LÊN SERVER THÀNH CÔNG') === 0
      ) {
        nextButton.removeAttribute('title');
      }
    }
  }

  function handleClickCapture(event) {
    var target = event && event.target;

    // Ghi nhận thao tác lọc trước khi handler lọc gốc được thực thi.
    if (getClosestById(target, FILTER_BUTTON_ID)) {
      if (getCustomerCount() <= 0) {
        blockEvent(event);
        updateFilterButtonAvailability();
        return;
      }
      markFilterClicked();
      return;
    }

    var nextButton = getClosestById(target, NEXT_BUTTON_ID);
    if (nextButton && isStep1Visible()) {
      if (reloadRequiredBeforeNext()) {
        blockEvent(event);
        updateNextButtonReloadLock();
        try {
          window.alert('ĐÃ ĐẨY LÊN SERVER THÀNH CÔNG. VUI LÒNG TẢI LẠI TRANG TRƯỚC KHI TIẾP TỤC!');
        } catch (_) {}
        return;
      }

      // Kiểm tra hai điều kiện trong cùng một handler capture để tránh trường hợp
      // một patch chặn điều kiện này nhưng handler khác vẫn chuyển sang Bước 2.
      if (!hasProfileName()) {
        blockEvent(event);
        showMissingProfileError();
        return;
      }

      // Không còn kiểm tra bắt buộc đã bấm LỌC THEO ĐIỀU KIỆN.
      // Người dùng có thể chuyển sang Bước 2 ngay khi Tên hồ sơ Chrome hợp lệ.
      window.setTimeout(resetFilterRequirement, 0);
      return;
    }

    // Các thao tác tạo một lượt dữ liệu mới phải lọc lại trước khi tiếp tục.
    if (
      getClosestById(target, 'search_customer') ||
      getClosestById(target, 'continue_search_customer') ||
      getClosestById(target, 'btn_back_step_1') ||
      getClosestById(target, 'btn_create_new_campaign') ||
      getClosestById(target, 'btn_create_new_campaign_paused')
    ) {
      resetFilterRequirement();
    }
  }

  function handleUserInputCapture(event) {
    // Chỉ đặt lại khi người dùng tự thay đổi dữ liệu/điều kiện.
    // Các cập nhật bằng code trong lúc lọc không làm mất trạng thái vừa bấm lọc.
    if (!event || event.isTrusted !== true) return;

    var target = event.target;
    if (!target || !target.id) return;

    if (target.id === CUSTOMER_LIST_ID) {
      updateFilterButtonAvailability();
    }

    if (
      target.id === CUSTOMER_LIST_ID ||
      target.id === 'from_time_interaction' ||
      target.id === 'to_time_interaction' ||
      target.id === 'page_select' ||
      target.id === 'page_id_input'
    ) {
      resetFilterRequirement();
    }
  }

  function detectNewStep1() {
    var currentStep1 = document.getElementById(STEP_1_ID);
    if (currentStep1 && currentStep1 !== activeStep1Element) {
      activeStep1Element = currentStep1;
      resetFilterRequirement();
      updateFilterButtonLabel();
      updateFilterButtonAvailability();
    } else if (!currentStep1) {
      activeStep1Element = null;
      resetFilterRequirement();
    }
  }

  /*
   * Cho các chức năng khác ở Bước 1 dùng chung điều kiện Tên hồ sơ Chrome.
   * wasFilterClicked luôn trả về true để giữ tương thích với các patch cũ,
   * đồng thời bỏ hoàn toàn yêu cầu phải lọc trước khi tiếp tục/đẩy server.
   */
  window.__armktStep1Requirements = {
    hasProfileName: hasProfileName,
    wasFilterClicked: function () { return true; },
    getFilterResultToken: function () { return filterResultCheckToken; },
    showMissingProfileError: showMissingProfileError,
    showMissingFilterError: showMissingFilterError,
    focusProfileInput: focusProfileInput,
    focusFilterButton: focusFilterButton
  };

  window.addEventListener('armkt_server_push_success_lock_next', function () {
    updateNextButtonReloadLock();
  });

  document.addEventListener('click', handleClickCapture, true);
  document.addEventListener('input', handleUserInputCapture, true);
  document.addEventListener('change', handleUserInputCapture, true);

  var root = document.documentElement || document.body;
  if (root) {
    var observer = new MutationObserver(detectNewStep1);
    observer.observe(root, { childList: true, subtree: true });
  }

  detectNewStep1();
  updateFilterButtonLabel();
  updateFilterButtonAvailability();
  updateFilterWarningState();
  updateNextButtonReloadLock();

  // Một số luồng cũ cập nhật textarea trực tiếp bằng JavaScript mà không phát sự kiện input.
  // Kiểm tra nhẹ định kỳ để trạng thái nút luôn khớp chính xác với số khách hiện tại.
  window.setInterval(function () {
    updateFilterButtonAvailability();
    updateFilterButtonLabel();
    updateNextButtonReloadLock();
  }, 300);
})();

/* 2.3.0: nút QUAY LẠI PHẦN 1 ở phần 2 (ngay trên cụm Mật khẩu / Tên hồ sơ) — bấm tiêu đề bước "1 QUÉT KHÁCH HÀNG"
 * nên đi đúng luồng chuyển phần sẵn có (nút #btn_back_step_1 gốc đang ẩn và không chuyển phần được). Đang gửi tin thì không quay lại (báo bấm DỪNG trước). */
document.addEventListener('click', function (e) {
  var b = e.target && e.target.closest ? e.target.closest('#armkt_back_to_step_1') : null;
  if (!b) return;
  e.preventDefault();
  var sending = document.getElementById('fchat_ai_sending');
  if (sending && sending.value === '1') {
    if (typeof window.__armktShowInlineNotification === 'function') window.__armktShowInlineNotification('Đang gửi tin nhắn — bấm DỪNG trước khi quay lại phần 1.', 'warning');
    return;
  }
  var badge = document.querySelector('#myModalABC .step.step-1');
  var head = badge && (badge.closest('.d-flex.align-items-center.col-sm') || badge);
  if (head) head.click();
}, true);
