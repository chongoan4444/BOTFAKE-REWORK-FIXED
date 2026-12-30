/* VERSION 2.3.0: Phối hợp khóa nút theo từng nguyên nhân, không lưu chồng disabled tạm. */
/**
 * BẢN SỬA 2026-10-15 - v2.1.1: Nút ẨN ADDON (#armkt_hide_addon_button) luôn là ngoại lệ
 * của khóa Facebook chưa đăng nhập/checkpoint. Người dùng vẫn có thể ẩn giao diện addon khi
 * Facebook mất phiên; toàn bộ nút thao tác gửi/quét khác tiếp tục bị khóa như trước.
 */
/**
 * BẢN SỬA 2026-08-25: Khi Facebook chưa đăng nhập, hết phiên hoặc đang checkpoint,
 * vô hiệu hóa toàn bộ nút thao tác trong addon. Khóa được bật theo kết quả tải Fanpage
 * (armkt:pages-loaded notLoggedIn=true) và tự gỡ khi Facebook đăng nhập hợp lệ trở lại.
 * Chỉ khôi phục thuộc tính disabled cho những nút mà patch này đã tự khóa; không phá
 * trạng thái disabled vốn có do các luồng Bước 1/2/3 hoặc chiến dịch đang chạy quản lý.
 */
(function () {
  'use strict';

  var ROOT_SELECTOR = '#fchat_ai, #fchat-ai, .fchat-ai, #app_fchat_ai, .armkt-addon-root';
  var LOCK_ATTR = 'data-armkt-login-lock-added';
  var PREV_ATTR = 'data-armkt-login-lock-prev-disabled';
  var ALWAYS_ACTIVE_BUTTON_ID = 'armkt_hide_addon_button';
  var loginLocked = true; // An toàn mặc định: chờ kết quả kiểm tra đăng nhập.
  var observer = null;

  function getAddonRoot() {
    var candidates = document.querySelectorAll(ROOT_SELECTOR);
    for (var i = 0; i < candidates.length; i++) {
      if (candidates[i] && candidates[i].querySelector && candidates[i].querySelector('#page_select')) {
        return candidates[i];
      }
    }
    var pageSelect = document.getElementById('page_select');
    if (pageSelect) {
      return pageSelect.closest('.modal-content') || pageSelect.closest('.modal') || pageSelect.parentElement;
    }
    return null;
  }

  function isAlwaysActiveControl(el) {
    // 2.3.8: công tắc SÁNG | TỐI chỉ đổi màu, luôn bấm được.
    return !!(el && (el.id === ALWAYS_ACTIVE_BUTTON_ID || (el.closest && el.closest('.armkt-theme-switch'))));
  }

  // ĐỔI TÊN, CÀI ĐẶT MẬT KHẨU, THỬ LẠI / DỪNG ĐĂNG NHẬP là đường gỡ khóa nên vẫn bấm được khi Facebook mất phiên.
  function isUnlockPathControl(el) {
    return !!(el && el.matches && el.matches('.armkt-profile-options-link,.armkt-auto-login-retry,.armkt-auto-login-stop'));
  }

  function buttonNodes(root) {
    if (!root || !root.querySelectorAll) return [];
    return root.querySelectorAll('button, input[type="button"], input[type="submit"], input[type="reset"], [role="button"], a.btn');
  }

  function lockOne(el) {
    if (!el || el.nodeType !== 1 || isAlwaysActiveControl(el) || isUnlockPathControl(el)) return;
    if (el.getAttribute(LOCK_ATTR) === '1') return;

    var wasDisabled = window.__armktButtonLocks.acquire(el, 'facebook-login', true);
    el.setAttribute(PREV_ATTR, wasDisabled ? '1' : '0');
    el.setAttribute(LOCK_ATTR, '1');

    el.classList.add('armkt-login-disabled-control');
  }

  function unlockOne(el) {
    if (!el || el.nodeType !== 1 || el.getAttribute(LOCK_ATTR) !== '1') return;
    window.__armktButtonLocks.release(el, 'facebook-login');

    el.classList.remove('armkt-login-disabled-control');
    el.removeAttribute(LOCK_ATTR);
    el.removeAttribute(PREV_ATTR);
  }

  function applyLockState() {
    var root = getAddonRoot();
    if (!root) return;
    var nodes = buttonNodes(root);
    for (var i = 0; i < nodes.length; i++) {
      if (isAlwaysActiveControl(nodes[i])) {
        unlockOne(nodes[i]);
        try { nodes[i].disabled = false; } catch (_) {}
        nodes[i].removeAttribute('disabled');
        nodes[i].removeAttribute('aria-disabled');
        nodes[i].classList.remove('armkt-login-disabled-control');
        continue;
      }
      if (loginLocked) lockOne(nodes[i]);
      else unlockOne(nodes[i]);
    }
    root.classList.toggle('armkt-facebook-login-locked', loginLocked);
    root.setAttribute('data-armkt-facebook-login-locked', loginLocked ? '1' : '0');
  }

  function setLocked(locked) {
    loginLocked = !!locked;
    applyLockState();
  }

  function inferFromSelect() {
    var select = document.getElementById('page_select');
    if (!select) return;
    var text = String(select.options && select.options.length ? select.options[select.selectedIndex >= 0 ? select.selectedIndex : 0].textContent : select.textContent || '');
    var notLoggedIn = /vui lòng đăng nhập facebook|đăng nhập facebook|checkpoint|login|phiên.*hết|hết phiên/i.test(text);
    var loadedValidPages = !!(select.options && Array.prototype.some.call(select.options, function (opt) {
      return String(opt.value || '').trim() !== '';
    }));

    if (notLoggedIn) setLocked(true);
    else if (loadedValidPages) setLocked(false);
  }

  document.addEventListener('armkt:pages-loaded', function (event) {
    var detail = event && event.detail ? event.detail : {};
    if (detail.notLoggedIn === true) {
      setLocked(true);
      return;
    }
    if (detail.success === true) {
      setLocked(false);
      return;
    }
    // Lỗi tải Fanpage không phải lỗi đăng nhập: không khóa toàn bộ addon.
    if (detail.success === false && detail.notLoggedIn === false) {
      setLocked(false);
    }
  }, true);

  // Chặn cả các control kiểu <a class="btn"> hoặc role=button không hỗ trợ disabled native.
  document.addEventListener('click', function (event) {
    if (!loginLocked) return;
    var root = getAddonRoot();
    if (!root || !root.contains(event.target)) return;
    var target = event.target && event.target.closest
      ? event.target.closest('button, input[type="button"], input[type="submit"], input[type="reset"], [role="button"], a.btn')
      : null;
    if (!target || !root.contains(target) || isAlwaysActiveControl(target) || isUnlockPathControl(target)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  function ensureStyle() {
    if (document.getElementById('armkt-facebook-login-lock-style')) return;
    var style = document.createElement('style');
    style.id = 'armkt-facebook-login-lock-style';
    style.textContent = [
      '.armkt-facebook-login-locked .armkt-login-disabled-control{',
      '  cursor:not-allowed!important;',
      '  opacity:.48!important;',
      '  filter:grayscale(.18);',
      '}',
      '.armkt-facebook-login-locked a.armkt-login-disabled-control{',
      '  pointer-events:none!important;',
      '}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(style);
  }

  ensureStyle();

  observer = new MutationObserver(function () {
    applyLockState();
    inferFromSelect();
  });
  observer.observe(document.documentElement || document.body, { childList: true, subtree: true });

  // Khóa ngay khi addon vừa render; sau đó kết quả GET_PAGE_LIST sẽ quyết định mở khóa.
  applyLockState();
  setTimeout(inferFromSelect, 0);
  setTimeout(inferFromSelect, 500);
  setTimeout(inferFromSelect, 1500);
})();
