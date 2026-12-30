/**
 * AutoRMKT TâmLAG - Hiển thị các thông báo alert() bằng banner trong addon.
 *
 * Mục tiêu:
 * - Thay thế hộp thoại alert() mặc định của trình duyệt bằng thông báo nội bộ.
 * - Giữ nguyên nội dung message gốc để không làm đổi logic hiện tại.
 * - Áp dụng cho các luồng đang gọi window.alert()/alert() trong popup/content script.
 * - Sử dụng cùng phong cách hiển thị như thông báo lọc khách hàng.
 */
(function AutoRMKTInlineAlertNotificationPatch() {
  'use strict';

  if (window.__armktInlineAlertNotificationInstalled) return;
  window.__armktInlineAlertNotificationInstalled = true;

  var GLOBAL_NOTIFICATION_ID = 'armkt_global_notification';
  var GLOBAL_NOTIFICATION_CLOSE_ID = 'armkt_close_global_notification';
  var SUCCESS_CLASS = 'armkt-filter-notification-success';
  var ERROR_CLASS = 'armkt-filter-notification-empty';
  var originalAlert = typeof window.alert === 'function' ? window.alert.bind(window) : null;
  var lastVisibleStep = null;
  // 3.7.3: khung thông báo chung và ô trạng thái kho khách (dưới ĐẨY LÊN SERVER / LẤY KHÁCH HÀNG).
  var STEP_SCOPED_NOTICE_IDS = [GLOBAL_NOTIFICATION_ID, 'armkt_server_customer_status'];

  function getNotificationElement() {
    return document.getElementById(GLOBAL_NOTIFICATION_ID);
  }

  // Xác định phần đang hiển thị để mỗi thông báo chỉ thuộc về đúng phần đã tạo ra nó.
  function getVisibleStep() {
    for (var step = 1; step <= 3; step += 1) {
      var container = document.getElementById('step_' + step + '_container');
      if (!container || container.classList.contains('d-none')) continue;

      var style = null;
      try { style = window.getComputedStyle(container); } catch (_) {}
      if (!style || (style.display !== 'none' && style.visibility !== 'hidden')) {
        return step;
      }
    }
    return null;
  }

  // Ẩn thông báo của phần trước ngay khi chuyển sang phần kế tiếp.
  function hideNotificationsFromPreviousStep() {
    var currentStep = getVisibleStep();
    if (currentStep == null) return;

    /*
     * 3.7.3: mọi thông báo dạng băng của addon thuộc về phần đang hiển thị lúc nó xuất hiện.
     * Thông báo hiện ra mà chưa ghi phần (do code khác ghi thẳng vào) sẽ được ghi phần hiện tại;
     * chuyển sang phần khác thì tự tắt và không hiện lại khi quay về.
     */
    STEP_SCOPED_NOTICE_IDS.forEach(function (id) {
      var notice = document.getElementById(id);
      if (!notice) return;
      if (notice.classList.contains('d-none')) { notice.removeAttribute('data-armkt-owner-step'); return; }
      var ownerStep = Number(notice.getAttribute('data-armkt-owner-step') || 0);
      if (!ownerStep) { notice.setAttribute('data-armkt-owner-step', String(currentStep)); return; }
      if (ownerStep !== currentStep) {
        notice.classList.add('d-none');
        notice.removeAttribute('data-armkt-owner-step');
      }
    });

    // Thông báo lọc là thông báo riêng của phần 1.
    if (currentStep !== 1) {
      var filterNotification = document.getElementById('notification_message_filter');
      if (filterNotification) filterNotification.classList.add('d-none');
    }

    lastVisibleStep = currentStep;
  }

  function installStepNotificationGuard() {
    function bindObservers() {
      for (var step = 1; step <= 3; step += 1) {
        var container = document.getElementById('step_' + step + '_container');
        if (!container || container.__armktNotificationStepObserved) continue;

        var observer = new MutationObserver(function () {
          window.setTimeout(hideNotificationsFromPreviousStep, 0);
        });
        observer.observe(container, { attributes: true, attributeFilter: ['class', 'style'] });
        container.__armktNotificationStepObserved = true;
      }

      lastVisibleStep = getVisibleStep();
      hideNotificationsFromPreviousStep();
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', bindObservers, { once: true });
    } else {
      bindObservers();
    }

    /*
     * 3.7.3: popup.html được chèn vào trang SAU khi script này chạy nên observer lúc khởi động thường chưa gắn được.
     * Kiểm tra nhẹ mỗi 300ms: gắn observer khi các phần đã có và tắt thông báo của phần cũ.
     */
    window.setInterval(function () {
      try { bindObservers(); } catch (_) {}
    }, 300);

    // Chạy sau sự kiện click để bắt cả những luồng chuyển phần bằng code gốc hoặc các patch khác.
    document.addEventListener('click', function () {
      window.setTimeout(function () {
        var currentStep = getVisibleStep();
        if (currentStep !== lastVisibleStep) hideNotificationsFromPreviousStep();
      }, 0);
    }, true);
  }

  function normalizeMessage(message) {
    var text = String(message == null ? '' : message)
      .replace(/\r\n?/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    /*
     * Khi Chrome vừa tải lại/cập nhật extension nhưng tab Facebook hiện tại
     * vẫn đang giữ content script của phiên addon cũ, Chrome trả về lỗi kỹ thuật
     * "Extension context invalidated.". Đổi riêng lỗi này thành hướng dẫn rõ ràng
     * cho người dùng; không thay đổi cách xử lý của các lỗi khác.
     */
    if (/extension context invalidated/i.test(text)) {
      return 'TIỆN ÍCH VỪA ĐƯỢC TẢI LẠI HOẶC CẬP NHẬT. Trang Facebook này vẫn đang dùng phiên tiện ích cũ nên không kết nối được. Hãy tải lại trang Facebook (F5) rồi mở tiện ích và chạy lại.';
    }

    return text;
  }

  function detectType(message) {
    var text = normalizeMessage(message).toLowerCase();
    if (!text) return 'error';

    var successKeywords = [
      'thành công',
      'đã lưu',
      'đã sao chép',
      'hoàn tất',
      'hoàn thành'
    ];

    var errorKeywords = [
      'không',
      'vui lòng',
      'lỗi',
      'hết',
      'chưa',
      'thử lại',
      'tạm dừng',
      'xác minh',
      'đăng nhập lại',
      'không tìm thấy'
    ];

    for (var i = 0; i < errorKeywords.length; i += 1) {
      if (text.indexOf(errorKeywords[i]) !== -1) return 'error';
    }

    for (var j = 0; j < successKeywords.length; j += 1) {
      if (text.indexOf(successKeywords[j]) !== -1) return 'success';
    }

    return 'error';
  }

  function ensureNotificationReady() {
    var notification = getNotificationElement();
    if (!notification) return null;

    if (!notification.__armktCloseBound) {
      var closeButton = document.getElementById(GLOBAL_NOTIFICATION_CLOSE_ID);
      if (closeButton) {
        closeButton.addEventListener('click', function () {
          notification.classList.add('d-none');
        });
        notification.__armktCloseBound = true;
      }
    }

    return notification;
  }

  function scrollNotificationIntoView(notification) {
    if (!notification) return;
    try {
      notification.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (_) {
      try { notification.scrollIntoView(); } catch (__) {}
    }
  }

  function showInlineNotification(message, forcedType) {
    var lifecycle = globalThis.ArmktExtensionLifecycle;
    if (lifecycle && lifecycle.isReloadMessage(message)) { lifecycle.requireReload();return; }
    var notification = ensureNotificationReady();
    var finalMessage = normalizeMessage(message) || 'Đã có thông báo từ tiện ích.';
    var type = forcedType === 'success' || forcedType === 'error'
      ? forcedType
      : detectType(finalMessage);

    if(type==='error'&&globalThis.ArmktCommerce?.customerMessage)finalMessage=globalThis.ArmktCommerce.customerMessage(finalMessage);
    if (!notification) {
      if (originalAlert) originalAlert(finalMessage);
      return;
    }

    var messageElement = notification.querySelector('span');
    if (messageElement) {
      messageElement.textContent = finalMessage;
    }

    notification.classList.remove(SUCCESS_CLASS, ERROR_CLASS, 'd-none');
    notification.classList.add(type === 'success' ? SUCCESS_CLASS : ERROR_CLASS);

    var currentStep = getVisibleStep();
    if (currentStep != null) {
      notification.setAttribute('data-armkt-owner-step', String(currentStep));
      lastVisibleStep = currentStep;
    }
    scrollNotificationIntoView(notification);
  }

  window.__armktShowInlineNotification = showInlineNotification;

  window.alert = function armktInlineAlert(message) {
    showInlineNotification(message, null);
  };

  installStepNotificationGuard();
})();
