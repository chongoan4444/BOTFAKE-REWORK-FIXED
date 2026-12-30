/* =========================================================
 * AutoRMKT TâmLAG v2.0.4 - Khóa thao tác khác khi đang QUÉT
 * BẢN SỬA 2026-08-27 (v2):
 * - Không chỉ dựa vào thuộc tính disabled vì các patch khác có thể bật lại nút.
 * - Chặn trực tiếp sự kiện người dùng ở capture phase trước khi handler của nút chạy.
 * - Khi đang QUÉT, chỉ cho phép nút gộp DỪNG và nút DỪNG gốc hoạt động.
 * - Các button/link thao tác khác được làm mờ và không nhận pointer.
 * - Khi DỪNG hoặc quét hoàn tất, tự mở khóa ngay để luồng tự LỌC -> ĐẨY SERVER
 *   sau khi quét xong vẫn chạy bình thường.
 * ========================================================= */
(function () {
  'use strict';

  const ROOT_ID = 'fchat_ai_extension';
  const UNIFIED_ID = 'armkt_unified_scan_button';
  const SEARCH_ID = 'search_customer';
  const STOP_ID = 'fchat_ai_stop_scan';
  const CONTINUE_ID = 'continue_search_customer';
  const SCAN_FLAG_ID = 'fchat_ai_scan';
  const LOCK_CLASS = 'armkt-scan-interaction-locked';
  /* Nút trên thẻ thông báo vẫn bấm được khi đang quét: ✕ đóng thẻ, QUÉT ĐẦY ĐỦ (tự dừng lượt đang quét rồi quét lại cả PAGE). */
  const NOTICE_CLOSE = '.armkt-nc .nc-qbs-full, .armkt-nc .nc-x, #armkt_close_global_notification, #armkt_stop_notice_box .sn-x';

  let lastKnownLocked = false;
  let scanCompletedAt = 0;
  let refreshTimer = null;

  function byId(id) {
    return document.getElementById(id);
  }

  function classVisible(el) {
    return !!el && !el.classList.contains('d-none');
  }

  function spinnerVisible(button) {
    if (!button) return false;
    const spinner = button.querySelector('.fchat_ai_loading_send');
    return classVisible(spinner);
  }

  function nativeScanEvidence() {
    const flag = byId(SCAN_FLAG_ID);
    const stop = byId(STOP_ID);
    const search = byId(SEARCH_ID);
    const cont = byId(CONTINUE_ID);

    const flagRunning = String(flag && flag.value ? flag.value : '') === '1';
    const stopRunning = classVisible(stop);
    const spinnerRunning = spinnerVisible(search) || spinnerVisible(cont);

    return {
      flagRunning: flagRunning,
      stopRunning: stopRunning,
      spinnerRunning: spinnerRunning,
      running: flagRunning || stopRunning || spinnerRunning
    };
  }

  function isScanning() {
    const native = nativeScanEvidence();

    // Sự kiện quét hoàn tất phải mở khóa ngay để patch tự lọc/tự đẩy server
    // có thể click nút của nó trong cùng nhịp event, kể cả nút gộp chưa kịp đổi state.
    if (
      scanCompletedAt > 0 &&
      Date.now() - scanCompletedAt < 2500 &&
      !native.flagRunning &&
      !native.spinnerRunning
    ) {
      return false;
    }

    // 2.2.4: nút gộp đã là QUÉT TIẾP (người dùng đã DỪNG, cờ quét = 0) → mở khóa ngay, dù vòng xoay / nút DỪNG gốc
    // còn hiện trong lúc chờ phản hồi cũ của Facebook (thẻ CHỜ PHẢN HỒI). Trước đây nút báo QUÉT TIẾP mà các nút khác vẫn mờ.
    const unifiedNow = byId(UNIFIED_ID);
    if (!native.flagRunning && String(unifiedNow && unifiedNow.getAttribute('data-scan-state') || '') === 'paused') return false;

    if (native.running) return true;

    const unified = byId(UNIFIED_ID);
    return String(unified && unified.getAttribute('data-scan-state') || '') === 'scanning';
  }

  function isAllowedDuringScan(target) {
    if (!target || !target.closest) return false;
    // 2.2.4: nút ✕ đóng thông báo (thẻ CẦN CHÚ Ý / THÀNH CÔNG / ĐÃ DỪNG) luôn bấm được — chỉ ẩn thông báo, không đụng lượt quét.
    return !!target.closest('#' + UNIFIED_ID + ', #' + STOP_ID + ', ' + NOTICE_CLOSE);
  }

  function findBlockedControl(target) {
    if (!target || !target.closest) return null;
    return target.closest(
      '#' + ROOT_ID + ' button,' +
      '#' + ROOT_ID + ' a,' +
      '#' + ROOT_ID + ' [role="button"],' +
      '#' + ROOT_ID + ' input[type="button"],' +
      '#' + ROOT_ID + ' input[type="submit"],' +
      '#' + ROOT_ID + ' input[type="reset"]'
    );
  }

  function blockUserAction(event) {
    // Chỉ chặn thao tác thật từ chuột/bàn phím của người dùng.
    // click() nội bộ của addon (isTrusted=false) vẫn phải chạy để sau khi quét xong
    // có thể tự LỌC THEO ĐIỀU KIỆN -> tự ĐẨY LÊN SERVER.
    if (event && event.isTrusted === false) return;
    if (!isScanning()) return;
    if (isAllowedDuringScan(event && event.target)) return;

    const control = findBlockedControl(event && event.target);
    if (!control) return;

    try { event.preventDefault(); } catch (_) {}
    try { event.stopImmediatePropagation(); } catch (_) {
      try { event.stopPropagation(); } catch (__) {}
    }
    try { control.blur(); } catch (_) {}
  }

  function setVisualLock(locked) {
    const root = byId(ROOT_ID);
    if (!root) return;

    root.classList.toggle(LOCK_CLASS, !!locked);
    const flag = locked ? '1' : '0';
    if (root.getAttribute('data-armkt-scan-interaction-locked') !== flag) root.setAttribute('data-armkt-scan-interaction-locked', flag);

    // aria-disabled chỉ để thể hiện trạng thái giao diện/trợ năng.
    // Không dùng disabled làm cơ chế khóa chính vì code khác có thể ghi đè.
    const controls = root.querySelectorAll('button, a, [role="button"], input[type="button"], input[type="submit"], input[type="reset"]');
    controls.forEach(function (control) {
      if (!control || control.id === UNIFIED_ID || control.id === STOP_ID || control.matches(NOTICE_CLOSE)) return;
      if (locked) {
        if (!control.hasAttribute('data-armkt-scan-lock-prev-aria')) {
          const oldAria = control.getAttribute('aria-disabled');
          control.setAttribute('data-armkt-scan-lock-prev-aria', oldAria === null ? '__NULL__' : oldAria);
        }
        if (control.getAttribute('aria-disabled') !== 'true') control.setAttribute('aria-disabled', 'true');
        if (!control.classList.contains('armkt-scan-user-locked')) control.classList.add('armkt-scan-user-locked');
      } else if (control.classList.contains('armkt-scan-user-locked')) {
        const oldAria = control.getAttribute('data-armkt-scan-lock-prev-aria');
        if (oldAria === '__NULL__' || oldAria === null) control.removeAttribute('aria-disabled');
        else control.setAttribute('aria-disabled', oldAria);
        control.removeAttribute('data-armkt-scan-lock-prev-aria');
        control.classList.remove('armkt-scan-user-locked');
      }
    });
  }

  function refreshLock(force) {
    const locked = isScanning();
    if (force || locked !== lastKnownLocked) {
      lastKnownLocked = locked;
      setVisualLock(locked);
    } else if (locked) {
      // DOM có thể được patch khác dựng lại trong lúc quét, nên quét lại control
      // để nút mới sinh ra cũng nhận trạng thái khóa/mờ.
      setVisualLock(true);
    }
  }

  function scheduleRefresh(delay) {
    if (refreshTimer !== null) clearTimeout(refreshTimer);
    refreshTimer = setTimeout(function () {
      refreshTimer = null;
      refreshLock(true);
    }, Math.max(0, Number(delay) || 0));
  }

  // Chặn từ capture phase để chạy TRƯỚC tất cả listener click của addon.
  ['pointerdown', 'mousedown', 'touchstart', 'click', 'dblclick'].forEach(function (name) {
    document.addEventListener(name, blockUserAction, true);
  });

  // Chặn Enter/Space nếu focus đang nằm trên một nút khác từ trước lúc bắt đầu quét.
  document.addEventListener('keydown', function (event) {
    if (!event || (event.key !== 'Enter' && event.key !== ' ' && event.code !== 'Space')) return;
    blockUserAction(event);
  }, true);

  // Khi bắt đầu QUÉT/QUÉT TIẾP, xóa dấu hoàn tất cũ và khóa ngay.
  document.addEventListener('click', function (event) {
    const target = event && event.target && event.target.closest ? event.target.closest('button') : null;
    if (!target) return;

    if (target.id === SEARCH_ID || target.id === CONTINUE_ID) {
      scanCompletedAt = 0;
      scheduleRefresh(0);
      scheduleRefresh(80);
      return;
    }

    if (target.id === UNIFIED_ID) {
      const stateBefore = String(target.getAttribute('data-scan-state') || '');
      if (stateBefore !== 'scanning') scanCompletedAt = 0;
      scheduleRefresh(0);
      scheduleRefresh(80);
      scheduleRefresh(250);
      return;
    }

    if (target.id === STOP_ID) {
      scheduleRefresh(0);
      scheduleRefresh(80);
    }
  }, false);

  // Mở khóa ngay tại đúng tín hiệu hoàn tất mà patch tự lọc đang nghe.
  window.addEventListener('armkt_scan_complete', function () {
    scanCompletedAt = Date.now();
    lastKnownLocked = false;
    setVisualLock(false);
    scheduleRefresh(50);
    scheduleRefresh(250);
  }, true);

  // Theo dõi thay đổi state/spinner/DOM để khóa không bị mất khi patch khác render lại.
  const observer = new MutationObserver(function () {
    scheduleRefresh(0);
  });

  function start() {
    try {
      observer.observe(document.documentElement, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['class', 'value', 'data-scan-state']
      });
    } catch (_) {}

    refreshLock(true);
    window.setInterval(function () {
      refreshLock(false);
    }, 300);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
})();
