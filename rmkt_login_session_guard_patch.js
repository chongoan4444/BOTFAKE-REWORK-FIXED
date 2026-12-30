/* VERSION 2.3.0: Phối hợp khóa nút theo từng nguyên nhân, không lưu chồng disabled tạm. */
/*
 * BẢN SỬA 2026-10-15 - v2.1.1: Nút ẨN ADDON (#armkt_hide_addon_button) là ngoại lệ
 * của khóa hồ sơ OUT. OUT vẫn khóa toàn bộ thao tác gửi/quét như trước và vẫn chỉ cho
 * ĐẨY LÊN SERVER + ẨN ADDON hoạt động; việc ẩn chỉ thay đổi giao diện, không chạy chiến dịch.
 */
/*
 * BẢN SỬA 2026-10-12: Khi TÊN HỒ SƠ CHROME có chứa chữ OUT (không phân biệt hoa/thường),
 * vô hiệu hóa TOÀN BỘ nút thao tác bên trong giao diện AutoRMKT, chừa nút ĐẨY LÊN SERVER
 * (#btn_push_customers_server) và ẨN ADDON (#armkt_hide_addon_button).
 * - Chỉ khóa các nút thuộc #myModalABC, tuyệt đối không khóa nút của Facebook ở ngoài addon.
 * - Giữ nguyên ô nhập Tên hồ sơ Chrome để có thể sửa/bỏ chữ OUT; khi tên không còn OUT thì tự gỡ khóa.
 * - Theo dõi cả DOM, chrome.storage.local và thay đổi động của giao diện để nút tạo mới về sau cũng bị khóa.
 * - Giữ trạng thái disabled vốn có của từng nút trước khi khóa; khi gỡ OUT chỉ khôi phục đúng trạng thái trước đó.
 * - Bổ sung lớp chặn click ở capture phase để không có thao tác nút nào lọt qua trong thời gian hồ sơ OUT.
 * - Không thay đổi logic gửi tin, quét khách, lọc, random, kho khách server hoặc các chức năng khác.
 */
/*
 * BẢN SỬA 2026-09-16: Không còn bất kỳ khóa LỖI ĐĂNG NHẬP/CHECKPOINT theo phiên cũ.
 * File này chỉ còn chặn thao tác gửi khi TÊN HỒ SƠ CHROME chứa chữ OUT (không phân biệt hoa/thường).
 * Lỗi đăng nhập hiện tại được xử lý theo trạng thái thực tế của Facebook/addon và không lưu khóa sang lần chạy sau.
 */
/*
 * Chỉ coi là hồ sơ OUT khi OUT là chữ riêng ở CUỐI tên (đúng chữ tiện ích tự gắn), "Youtube 01" không bị khóa.
 * ĐỔI TÊN và CÀI ĐẶT MẬT KHẨU cũng là ngoại lệ để người dùng còn đường gỡ khóa.
 */
(function AutoRMKTRmktLoginSessionGuardPatch() {
  'use strict';

  if (window.__armktRmktLoginSessionGuardInstalled) return;
  window.__armktRmktLoginSessionGuardInstalled = true;

  var SEND_NOW_ID = 'btn_send_now_step_1';
  var NEXT_ID = 'btn_next_step';
  var SEND_MESSAGE_ID = 'btn_send_message';
  var CONTINUE_STEP2_ID = 'btn_continue_send_message_step_2';
  var CONTINUE_STEP3_ID = 'btn_continue_send_message_step_3';
  var PUSH_SERVER_ID = 'btn_push_customers_server';
  var HIDE_ADDON_ID = 'armkt_hide_addon_button';
  var ADDON_ROOT_ID = 'myModalABC';
  var PROFILE_STORAGE_KEY = 'armkt_chrome_profile_name';
  var OUT_LOCK_ATTRIBUTE = 'data-armkt-out-guard-locked';
  var OUT_PREVIOUS_DISABLED_ATTRIBUTE = 'data-armkt-out-guard-prev-disabled';
  var OUT_LOCK_CLASS = 'armkt-out-profile-button-locked';
  var outLockActive = false;
  var lastKnownProfileName = '';
  var refreshTimer = 0;
  var mutationObserver = null;

  function clean(value) {
    return String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  }

  function isVisible(element) {
    if (!element || !element.isConnected) return false;
    if (element.classList && element.classList.contains('d-none')) return false;
    try {
      var style = window.getComputedStyle(element);
      if (style.display === 'none' || style.visibility === 'hidden') return false;
    } catch (_) {}
    return true;
  }

  function isStep1Visible() {
    var step1 = document.getElementById('step_1_container');
    if (step1) return isVisible(step1);
    return isVisible(document.getElementById(NEXT_ID));
  }

  function getAddonRoot() {
    return document.getElementById(ADDON_ROOT_ID);
  }

  function isAddonButton(element) {
    if (!element || !element.closest) return false;
    var root = getAddonRoot();
    return !!root && root.contains(element) && element.tagName === 'BUTTON';
  }

  function isPushServerButton(element) {
    return !!element && element.id === PUSH_SERVER_ID;
  }

  function isOutGuardExemptButton(element) {
    return !!element && (element.id === PUSH_SERVER_ID || element.id === HIDE_ADDON_ID || element.matches('.armkt-auto-login-retry,.armkt-auto-login-stop,.armkt-profile-options-link') || !!element.closest('.armkt-theme-switch')); // 2.3.8: công tắc SÁNG | TỐI
  }

  function getDomProfileName() {
    return window.ArmktProfileIdentity ? window.ArmktProfileIdentity.getName() : "";
  }

  function getStoredProfileName() {
    return new Promise(function (resolve) {
      try {
        chrome.storage.local.get({ armkt_chrome_profile_name: '' }, function (result) {
          resolve(clean(result && result[PROFILE_STORAGE_KEY]));
        });
      } catch (_) {
        resolve('');
      }
    });
  }

  async function getProfileName() {
    var fromDom = getDomProfileName();
    return fromDom || await getStoredProfileName();
  }

  function profileContainsOut(profileName) {
    return /(?:^|\s)OUT$/i.test(clean(profileName));
  }

  function blockOutProfile(profileName) {
    window.alert(
      'KHÔNG ĐƯỢC PHÉP GỬI\n\n' +
      'Tên hồ sơ: ' + profileName + '\n' +
      'Hồ sơ có chứa chữ OUT nên tiện ích không cho phép gửi tin nhắn.'
    );
  }

  function ensureOutLockStyle() {
    if (document.getElementById('armkt_out_profile_button_lock_style')) return;
    var style = document.createElement('style');
    style.id = 'armkt_out_profile_button_lock_style';
    style.textContent =
      '#' + ADDON_ROOT_ID + ' button.' + OUT_LOCK_CLASS + ' {' +
      'opacity:0.45!important;' +
      'cursor:not-allowed!important;' +
      'filter:grayscale(0.35)!important;' +
      '}' +
      '#' + ADDON_ROOT_ID + ' #' + PUSH_SERVER_ID + ' {' +
      'opacity:1;' +
      'cursor:pointer;' +
      'filter:none;' +
      '}';
    try {
      (document.head || document.documentElement).appendChild(style);
    } catch (_) {}
  }

  function rememberAndDisableButton(button) {
    if (!button || isOutGuardExemptButton(button)) return;

    var originalDisabled = window.__armktButtonLocks.acquire(button, 'profile-out', true);
    if (button.getAttribute(OUT_LOCK_ATTRIBUTE) !== '1') {
      button.setAttribute(OUT_PREVIOUS_DISABLED_ATTRIBUTE, originalDisabled ? '1' : '0');
      button.setAttribute(OUT_LOCK_ATTRIBUTE, '1');
    }
    if (button.classList) button.classList.add(OUT_LOCK_CLASS);
  }

  function restoreButton(button) {
    if (!button || button.getAttribute(OUT_LOCK_ATTRIBUTE) !== '1') return;

    window.__armktButtonLocks.release(button, 'profile-out');

    if (button.classList) button.classList.remove(OUT_LOCK_CLASS);
    button.removeAttribute(OUT_LOCK_ATTRIBUTE);
    button.removeAttribute(OUT_PREVIOUS_DISABLED_ATTRIBUTE);
  }

  function applyOutButtonLock(profileName) {
    var root = getAddonRoot();
    if (!root) return;

    ensureOutLockStyle();
    lastKnownProfileName = clean(profileName) || lastKnownProfileName;
    outLockActive = true;

    Array.prototype.slice.call(root.querySelectorAll('button')).forEach(function (button) {
      if (isOutGuardExemptButton(button)) {
        /* ĐẨY LÊN SERVER và ẨN ADDON luôn là ngoại lệ: guard OUT không khóa hai nút này. */
        window.__armktButtonLocks.release(button, 'profile-out');
        if (button.classList) button.classList.remove(OUT_LOCK_CLASS);
        button.removeAttribute(OUT_LOCK_ATTRIBUTE);
        button.removeAttribute(OUT_PREVIOUS_DISABLED_ATTRIBUTE);
        return;
      }
      rememberAndDisableButton(button);
    });
  }

  function releaseOutButtonLock() {
    var root = getAddonRoot();
    outLockActive = false;
    lastKnownProfileName = '';
    if (!root) return;

    Array.prototype.slice.call(root.querySelectorAll('button[' + OUT_LOCK_ATTRIBUTE + '="1"]')).forEach(function (button) {
      restoreButton(button);
    });
  }

  async function refreshOutLock() {
    refreshTimer = 0;
    var profileName = await getProfileName();
    if (profileName && profileContainsOut(profileName)) {
      applyOutButtonLock(profileName);
    } else {
      releaseOutButtonLock();
    }
  }

  function scheduleRefreshOutLock(delay) {
    if (refreshTimer) window.clearTimeout(refreshTimer);
    refreshTimer = window.setTimeout(function () {
      void refreshOutLock();
    }, Math.max(0, Number(delay) || 0));
  }

  function installDynamicButtonWatcher() {
    var root = getAddonRoot();
    if (!root || mutationObserver) return;

    mutationObserver = new MutationObserver(function (mutations) {
      if (!outLockActive) return;

      var shouldReapply = false;
      mutations.some(function (mutation) {
        if (mutation.type === 'childList' && mutation.addedNodes && mutation.addedNodes.length) {
          shouldReapply = true;
          return true;
        }
        if (mutation.type === 'attributes') {
          var target = mutation.target;
          if (isAddonButton(target) && !isOutGuardExemptButton(target)) {
            if (!target.disabled || target.getAttribute(OUT_LOCK_ATTRIBUTE) !== '1') {
              shouldReapply = true;
              return true;
            }
          }
        }
        return false;
      });

      if (shouldReapply) {
        window.setTimeout(function () {
          if (outLockActive) applyOutButtonLock(lastKnownProfileName);
        }, 0);
      }
    });

    try {
      mutationObserver.observe(root, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['disabled']
      });
    } catch (_) {}
  }

  /*
   * Lớp chặn tổng: hồ sơ OUT không được chạy bất kỳ nút nào trong addon,
   * kể cả khi một patch khác tạm thời gỡ thuộc tính disabled. Ngoại lệ duy nhất
   * là #btn_push_customers_server và #armkt_hide_addon_button để vẫn có thể ĐẨY LÊN SERVER / ẨN ADDON.
   */
  document.addEventListener('click', function (event) {
    var button = event && event.target && event.target.closest
      ? event.target.closest('#' + ADDON_ROOT_ID + ' button')
      : null;
    if (!button || isOutGuardExemptButton(button)) return;

    if (outLockActive || button.getAttribute(OUT_LOCK_ATTRIBUTE) === '1') {
      event.preventDefault();
      event.stopPropagation();
      if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
      return;
    }
  }, true);

  document.addEventListener('input', function (event) {
    var target = event && event.target;
    if (!target || !target.classList || !target.classList.contains('armkt-chrome-profile-name')) return;

    var typedName = clean(target.value);
    if (typedName && profileContainsOut(typedName)) {
      applyOutButtonLock(typedName);
    } else {
      /* Đợi đồng bộ giữa 3 ô tên hồ sơ rồi kiểm tra lại toàn bộ trước khi gỡ khóa. */
      scheduleRefreshOutLock(0);
    }
  }, true);

  document.addEventListener('change', function (event) {
    var target = event && event.target;
    if (!target || !target.classList || !target.classList.contains('armkt-chrome-profile-name')) return;
    scheduleRefreshOutLock(0);
  }, true);

  try {
    chrome.storage.onChanged.addListener(function (changes, areaName) {
      if (areaName !== 'local' || !changes || !changes[PROFILE_STORAGE_KEY]) return;
      var newProfileName = clean(changes[PROFILE_STORAGE_KEY].newValue);
      if (newProfileName && profileContainsOut(newProfileName)) {
        applyOutButtonLock(newProfileName);
      } else {
        scheduleRefreshOutLock(0);
      }
    });
  } catch (_) {}

  /*
   * Giữ nguyên lớp chặn thao tác gửi cũ bên dưới để tương thích với các luồng
   * đã có. Trong bản mới, lớp khóa toàn bộ nút ở trên sẽ chặn trước; phần này
   * vẫn được giữ nguyên để không làm mất cơ chế kiểm tra OUT trước đây.
   */
  document.addEventListener('click', function (event) {
    var target = event && event.target && event.target.closest
      ? event.target.closest(
          '#' + SEND_NOW_ID + ',#' + NEXT_ID +
          ',#' + SEND_MESSAGE_ID + ',#' + CONTINUE_STEP2_ID + ',#' + CONTINUE_STEP3_ID
        )
      : null;
    if (!target) return;

    if (target.getAttribute('data-armkt-out-guard-bypass-once') === '1') {
      target.removeAttribute('data-armkt-out-guard-bypass-once');
      return;
    }

    /* Hai nút PHẦN 1 chỉ kiểm tra khi PHẦN 1 đang hiển thị; các nút gửi/tiếp tục ở PHẦN 2-3 luôn kiểm tra. */
    if ((target.id === SEND_NOW_ID || target.id === NEXT_ID) && !isStep1Visible()) return;

    var domProfileName = getDomProfileName();
    if (domProfileName) {
      if (!profileContainsOut(domProfileName)) return;
      event.preventDefault();
      event.stopPropagation();
      if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
      blockOutProfile(domProfileName);
      return;
    }

    /* Nếu DOM chưa kịp render tên hồ sơ, chặn click tạm thời trong lúc đọc tên đã lưu để tránh lọt hồ sơ OUT. */
    event.preventDefault();
    event.stopPropagation();
    if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();

    void getProfileName().then(function (profileName) {
      if (profileName && profileContainsOut(profileName)) {
        blockOutProfile(profileName);
        return;
      }
      /* Không phải OUT: phát lại click một lần bằng cờ riêng trên nút để đi qua listener capture này. */
      if (!target || !target.isConnected) return;
      target.setAttribute('data-armkt-out-guard-bypass-once', '1');
      try { target.click(); } catch (_) {}
    });
  }, true);

  function initializeOutButtonGuard() {
    installDynamicButtonWatcher();
    scheduleRefreshOutLock(0);

    /* Nếu popup/addon được chèn DOM muộn, thử gắn watcher lại nhưng không thay đổi luồng khác. */
    if (!getAddonRoot()) {
      var retryCount = 0;
      var retryTimer = window.setInterval(function () {
        retryCount += 1;
        if (getAddonRoot() || retryCount >= 40) {
          window.clearInterval(retryTimer);
          installDynamicButtonWatcher();
          scheduleRefreshOutLock(0);
        }
      }, 250);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeOutButtonGuard, { once: true });
  } else {
    initializeOutButtonGuard();
  }

})();
