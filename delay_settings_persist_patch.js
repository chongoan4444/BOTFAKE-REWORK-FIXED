/* =========================================================
 * AutoRMKT TâmLAG v2.0.4 - LƯU + KHÓA KHOẢNG CÁCH GỬI TIN NHẮN
 *
 * BẢN SỬA 2026-09-09:
 * - Sửa lỗi "Khoảng cách gửi giữa các tin nhắn (giây)" nhảy qua nhiều giá trị
 *   trung gian rồi mới trở về giá trị người dùng đã lưu.
 * - Nguyên nhân: addon có nhiều lớp restore Phần 2 cùng gán #from_time/#to_time
 *   ở các thời điểm khác nhau.
 * - Cơ chế mới:
 *   1) Cụm delay được giữ ẩn trong thời gian rất ngắn khi đọc cấu hình.
 *   2) Nạp đúng giá trị ưu tiên từ chrome.storage.local.
 *   3) Khóa hai input khỏi các phép gán value bằng JavaScript từ những lớp restore cũ.
 *   4) Thao tác gõ/sửa thật của người dùng vẫn hoạt động bình thường và được lưu ngay.
 *   5) Khi người dùng sửa, giá trị khóa cũng đổi theo giá trị mới.
 * - Không thay đổi logic random delay, gửi tin, nội dung, ảnh hay chiến dịch nền.
 * - BẢN SỬA 2026-09-16: Giá trị mặc định khi chưa từng lưu được đổi từ 2-4 giây thành 1-3 giây; cấu hình người dùng đã lưu vẫn được giữ nguyên.
 * - 2.2.7 (02/12/2026): mặc định 5-10 giây. Cặp mặc định cũ được lưu tự động (1-3 / 2-4 / 8-10, chưa có cờ user) chuyển sang 5-10;
 *   giá trị người dùng tự gõ (cờ user) giữ nguyên.
 * ========================================================= */
(function () {
  'use strict';

  if (window.__armktDelaySettingsPersistPatchLoaded) return;
  window.__armktDelaySettingsPersistPatchLoaded = true;

  var STORAGE_KEY = 'armkt_user_message_delay_v1';
  var DEFAULT_PAIR = { from: '5', to: '10' }; /* 2.2.7 */
  var savedByUser = false;
  function isOldDefault(pair) { return !!pair && ((pair.from === '1' && pair.to === '3') || (pair.from === '2' && pair.to === '4') || (pair.from === '8' && pair.to === '10')); }
  var LEGACY_FROM_KEY = 'clh_step2_delay_from';
  var LEGACY_TO_KEY = 'clh_step2_delay_to';

  var restoreValue = null;
  var loaded = false;
  var inputsLocked = false;
  var allowProgrammaticWrite = false;

  var nativeValueDescriptor = null;
  try {
    nativeValueDescriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  } catch (_) {}

  function byId(id) {
    return document.getElementById(id);
  }

  function cleanNumber(value) {
    var text = String(value == null ? '' : value).trim();
    if (!/^\d+$/.test(text)) return '';
    var number = parseInt(text, 10);
    if (!Number.isFinite(number) || number < 0) return '';
    return String(number);
  }

  function normalizePair(fromValue, toValue) {
    var from = cleanNumber(fromValue);
    var to = cleanNumber(toValue);
    if (!from || !to) return null;

    var fromNumber = parseInt(from, 10);
    var toNumber = parseInt(to, 10);
    if (fromNumber > toNumber) {
      var temp = from;
      from = to;
      to = temp;
    }

    return { from: from, to: to };
  }

  function syncLegacyStorage(pair) {
    if (!pair) return;
    try { localStorage.setItem(LEGACY_FROM_KEY, pair.from); } catch (_) {}
    try { localStorage.setItem(LEGACY_TO_KEY, pair.to); } catch (_) {}
  }

  function nativeGetValue(input) {
    try {
      if (nativeValueDescriptor && nativeValueDescriptor.get) {
        return nativeValueDescriptor.get.call(input);
      }
    } catch (_) {}
    return input.getAttribute('value') || '';
  }

  function nativeSetValue(input, value) {
    if (!input) return;
    allowProgrammaticWrite = true;
    try {
      if (nativeValueDescriptor && nativeValueDescriptor.set) {
        nativeValueDescriptor.set.call(input, String(value));
      } else {
        input.setAttribute('value', String(value));
      }
    } catch (_) {
      try { input.setAttribute('value', String(value)); } catch (_) {}
    } finally {
      allowProgrammaticWrite = false;
    }
  }

  function readUiPair() {
    var fromInput = byId('from_time');
    var toInput = byId('to_time');
    if (!fromInput || !toInput) return null;
    return normalizePair(nativeGetValue(fromInput), nativeGetValue(toInput));
  }

  function saveStoragePair(pair, byUser) {
    if (!pair) return;
    if (byUser) savedByUser = true;
    restoreValue = pair;
    syncLegacyStorage(pair);
    try {
      var payload = {};
      payload[STORAGE_KEY] = {
        from: pair.from,
        to: pair.to,
        user: savedByUser,
        updatedAt: Date.now()
      };
      chrome.storage.local.set(payload);
    } catch (_) {}
  }

  function dispatchValueEvents(element) {
    if (!element) return;
    try { element.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
    try { element.dispatchEvent(new Event('change', { bubbles: true })); } catch (_) {}
  }

  function applySavedPair(dispatchEvents) {
    if (!restoreValue) return false;

    var fromInput = byId('from_time');
    var toInput = byId('to_time');
    if (!fromInput || !toInput) return false;

    var changedFrom = String(nativeGetValue(fromInput) || '') !== restoreValue.from;
    var changedTo = String(nativeGetValue(toInput) || '') !== restoreValue.to;

    if (changedFrom) nativeSetValue(fromInput, restoreValue.from);
    if (changedTo) nativeSetValue(toInput, restoreValue.to);
    syncLegacyStorage(restoreValue);

    if (dispatchEvents) {
      if (changedFrom) dispatchValueEvents(fromInput);
      if (changedTo) dispatchValueEvents(toInput);
    }
    return true;
  }

  function lockOneInput(input, key) {
    if (!input || !nativeValueDescriptor || !nativeValueDescriptor.get || !nativeValueDescriptor.set) return false;
    if (input.__armktDelayValueLocked) return true;

    try {
      Object.defineProperty(input, 'value', {
        configurable: true,
        enumerable: nativeValueDescriptor.enumerable,
        get: function () {
          return nativeValueDescriptor.get.call(this);
        },
        set: function (nextValue) {
          var next = String(nextValue == null ? '' : nextValue);

          // Chỉ cho patch này ghi trực tiếp khi đang áp cấu hình đúng.
          if (allowProgrammaticWrite) {
            nativeValueDescriptor.set.call(this, next);
            return;
          }

          // Sau khi nạp xong, mọi script restore cũ chỉ được "gán" đúng giá trị
          // hiện tại. Gán giá trị khác sẽ bị bỏ qua nên UI không còn nhảy số.
          if (loaded && restoreValue) {
            var expected = key === 'from' ? restoreValue.from : restoreValue.to;
            if (next !== String(expected)) return;
          }

          nativeValueDescriptor.set.call(this, next);
        }
      });
      input.__armktDelayValueLocked = true;
      return true;
    } catch (_) {
      return false;
    }
  }

  function installInputLocks() {
    var fromInput = byId('from_time');
    var toInput = byId('to_time');
    if (!fromInput || !toInput) return false;

    var okFrom = lockOneInput(fromInput, 'from');
    var okTo = lockOneInput(toInput, 'to');
    inputsLocked = !!(okFrom && okTo);
    return inputsLocked;
  }

  function revealDelayGroup() {
    var group = byId('armkt_message_delay_group');
    if (group) group.classList.add('armkt-delay-ready');
  }

  function finalizeUi() {
    if (!loaded || !restoreValue) return false;
    if (!byId('from_time') || !byId('to_time')) return false;

    // Gán đúng trước, sau đó mới khóa và mới hiện UI.
    applySavedPair(false);
    installInputLocks();
    applySavedPair(true);
    revealDelayGroup();
    return true;
  }

  function loadSavedPair() {
    try {
      chrome.storage.local.get(STORAGE_KEY, function (result) {
        var saved = result && result[STORAGE_KEY];
        var pair = saved && normalizePair(saved.from, saved.to);
        savedByUser = !!(saved && saved.user);

        // Nâng cấp lần đầu: ưu tiên localStorage cũ trước giá trị mặc định trên HTML.
        if (!pair) {
          var legacyFrom = '';
          var legacyTo = '';
          try { legacyFrom = localStorage.getItem(LEGACY_FROM_KEY) || ''; } catch (_) {}
          try { legacyTo = localStorage.getItem(LEGACY_TO_KEY) || ''; } catch (_) {}
          pair = normalizePair(legacyFrom, legacyTo);
        }
        if (!pair) pair = readUiPair();
        if (!pair || (!savedByUser && isOldDefault(pair))) pair = { from: DEFAULT_PAIR.from, to: DEFAULT_PAIR.to };

        restoreValue = pair;
        loaded = true;
        saveStoragePair(pair);

        // popup có thể vừa được chèn vào DOM hoặc chèn trễ vài nhịp; thử đến khi có input.
        var attempts = 0;
        var timer = setInterval(function () {
          attempts++;
          if (finalizeUi() || attempts >= 40) {
            clearInterval(timer);
            if (attempts >= 40) revealDelayGroup();
          }
        }, 25);
      });
    } catch (_) {
      restoreValue = { from: DEFAULT_PAIR.from, to: DEFAULT_PAIR.to };
      loaded = true;
      finalizeUi();
    }
  }

  // User typing thay đổi native value trực tiếp, không đi qua phép gán JS của các restore cũ.
  // Khi event thật phát sinh, cập nhật nguồn khóa theo đúng giá trị mới.
  function onDelayUserEvent(event) {
    var target = event && event.target;
    if (!target || (target.id !== 'from_time' && target.id !== 'to_time')) return;
    if (event.isTrusted !== true) return;
    // Gõ 0 hoặc số âm: rời ô thì đổi về 1 ngay trên ô, đúng số tiện ích sẽ dùng.
    if (event.type === 'change' && !(parseInt(nativeGetValue(target), 10) >= 1)) nativeSetValue(target, '1');

    var pair = readUiPair();
    if (!pair) return;
    saveStoragePair(pair, true);
  }

  document.addEventListener('input', onDelayUserEvent, true);
  document.addEventListener('change', onDelayUserEvent, true);
  document.addEventListener('blur', onDelayUserEvent, true);

  // Nếu DOM popup bị dựng lại, khóa lại node input mới trước khi hiển thị.
  var observer = new MutationObserver(function () {
    if (!loaded || !restoreValue) return;
    var fromInput = byId('from_time');
    var toInput = byId('to_time');
    if (!fromInput || !toInput) return;
    if (!fromInput.__armktDelayValueLocked || !toInput.__armktDelayValueLocked) {
      finalizeUi();
    }
  });

  try {
    observer.observe(document.documentElement || document, { childList: true, subtree: true });
  } catch (_) {}

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadSavedPair, { once: true });
  } else {
    loadSavedPair();
  }
})();
