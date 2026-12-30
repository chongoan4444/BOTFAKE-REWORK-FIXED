/* =========================================================
 * AutoRMKT TâmLAG v2.0.4 - RELIABLE BACKGROUND TIMER (CONTENT)
 *
 * Mục đích:
 * - Không dùng setTimeout của trang Facebook cho vòng gửi chính.
 * - Khi cửa sổ Chrome bị che, thu nhỏ hoặc tab chuyển nền, Chrome có thể
 *   bóp timer của trang. File này chuyển việc chờ sang background của addon.
 * - Khi đủ thời gian, background gửi sự kiện trở lại đúng tab để chạy lượt kế.
 *
 * Phạm vi:
 * - Chỉ thay bộ hẹn giờ của vòng gửi tin nhắn.
 * - Không thay nội dung, thứ tự, điều kiện gửi hoặc dữ liệu khách hàng.
 * ========================================================= */
(function () {
  'use strict';

  if (window.__armktReliableTimerContentLoaded) return;
  window.__armktReliableTimerContentLoaded = true;

  var callbacks = new Map();
  var sequence = 0;

  function createToken() {
    sequence += 1;
    return [
      'armkt',
      Date.now().toString(36),
      sequence.toString(36),
      Math.random().toString(36).slice(2, 10)
    ].join('_');
  }

  function runCallback(token, source) {
    var item = callbacks.get(token);
    if (!item || item.done) return false;

    item.done = true;
    callbacks.delete(token);

    if (item.fallbackTimer) {
      try { clearTimeout(item.fallbackTimer); } catch (ignored) {}
    }

    try {
      item.callback();
    } catch (error) {
      try { console.error('[AutoRMKT] Lỗi chạy lượt gửi kế tiếp:', error); } catch (ignored) {}
    }

    return true;
  }

  function scheduleReliableTimer(callback, delayMs) {
    if (typeof callback !== 'function') return null;

    var delay = Number(delayMs);
    if (!Number.isFinite(delay) || delay < 0) delay = 0;
    delay = Math.min(delay, 24 * 60 * 60 * 1000);

    var token = createToken();
    var handle = {
      __armktReliableTimer: true,
      token: token,
      done: false,
      nativeTimer: null
    };

    var item = {
      callback: callback,
      delay: delay,
      createdAt: Date.now(),
      done: false,
      fallbackTimer: null,
      handle: handle
    };

    callbacks.set(token, item);

    // Fallback chỉ chạy khi background thực sự không phản hồi.
    // Cộng thêm 15 giây để không thể chạy trùng với timer background bình thường.
    item.fallbackTimer = setTimeout(function () {
      runCallback(token, 'content-fallback');
    }, Math.max(delay + 15000, 20000));

    try {
      chrome.runtime.sendMessage({
        action: 'ARMKT_RELIABLE_TIMER_SET_V1',
        token: token,
        delayMs: delay,
        createdAt: item.createdAt
      }, function (response) {
        var failed = false;
        try {
          failed = !!chrome.runtime.lastError || !response || response.ok !== true;
        } catch (ignored) {
          failed = true;
        }

        if (!failed) return;

        // Background không nhận được yêu cầu: quay về timer thường ngay,
        // vẫn giữ fallback chống mất lượt.
        var current = callbacks.get(token);
        if (!current || current.done || current.handle.nativeTimer) return;
        current.handle.nativeTimer = setTimeout(function () {
          runCallback(token, 'native-emergency');
        }, delay);
      });
    } catch (error) {
      handle.nativeTimer = setTimeout(function () {
        runCallback(token, 'native-emergency');
      }, delay);
    }

    return handle;
  }

  function clearReliableTimer(handle) {
    if (!handle) return;

    // Tương thích nếu nơi gọi truyền timer thường.
    if (!handle.__armktReliableTimer) {
      try { clearTimeout(handle); } catch (ignored) {}
      return;
    }

    var token = String(handle.token || '');
    var item = callbacks.get(token);

    if (item) {
      item.done = true;
      callbacks.delete(token);
      if (item.fallbackTimer) {
        try { clearTimeout(item.fallbackTimer); } catch (ignored) {}
      }
      if (item.handle && item.handle.nativeTimer) {
        try { clearTimeout(item.handle.nativeTimer); } catch (ignored) {}
      }
    }

    try {
      chrome.runtime.sendMessage({
        action: 'ARMKT_RELIABLE_TIMER_CANCEL_V1',
        token: token
      }, function () {
        try { void chrome.runtime.lastError; } catch (ignored) {}
      });
    } catch (ignored) {}
  }

  try {
    chrome.runtime.onMessage.addListener(function (message) {
      if (!message) return false;

      // Heartbeat do background gửi khi đang có chiến dịch. Sự kiện extension
      // giúp tab Facebook tiếp tục nhận việc ngay cả khi cửa sổ bị che.
      if (message.action === 'ARMKT_RELIABLE_TIMER_HEARTBEAT_V1') return false;

      if (message.action !== 'ARMKT_RELIABLE_TIMER_FIRE_V1') return false;
      var token = String(message.token || '');
      runCallback(token, 'background');
      return false;
    });
  } catch (ignored) {}

  window.__armktScheduleReliableTimer = scheduleReliableTimer;
  window.__armktClearReliableTimer = clearReliableTimer;
})();
