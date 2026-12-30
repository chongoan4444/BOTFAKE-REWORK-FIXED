/* =========================================================
 * AutoRMKT TâmLAG v2.0.4 - LƯU TOÀN BỘ CÀI ĐẶT BƯỚC 3
 *
 * BẢN SỬA 2026-08-25:
 * - Toàn bộ ô cài đặt có thể chỉnh tại Bước 3 được chụp vào chrome.storage.local
 *   để giữ nguyên cho lần mở/chạy sau của đúng hồ sơ Chrome.
 * - Bao gồm: cảnh báo lỗi đăng nhập qua email, BẮT BUỘC GỬI KÈM ẢNH,
 *   thời gian thử lại ảnh, 2 khoảng tự động tạm dừng/tiếp tục và Tên hồ sơ Chrome.
 * - Vẫn giữ nguyên các khóa/cơ chế lưu riêng đang có; bản chụp này là lớp khôi phục
 *   bổ sung, không thay đổi cách background thực thi lịch, retry hoặc chiến dịch.
 * - Chỉ lưu thay đổi trực tiếp từ người dùng để dữ liệu render/heartbeat của
 *   chiến dịch cũ không thể vô tình ghi đè cài đặt dành cho lần sau.
 * - BẢN SỬA 25/08/2026: khôi phục cài đặt khi mở lại addon không được reset
 *   mốc đếm ngược imageRetryAt của chiến dịch đang paused + image_error.
 * - BẢN SỬA 25/08/2026: Tên hồ sơ Chrome có cơ chế lưu riêng nên lớp snapshot Bước 3
 *   không còn được phép ghi ngược/xóa khóa armkt_chrome_profile_name khi khôi phục.
 *   Tránh trường hợp sau lỗi đăng nhập/checkpoint, snapshot rỗng làm mất tên hồ sơ đã lưu.
 * ========================================================= */
(function () {
  'use strict';

  if (window.__armktStep3SettingsPersistPatchLoaded) return;
  window.__armktStep3SettingsPersistPatchLoaded = true;
  // 25/08/2026: BẮT BUỘC ẢNH + retry + lịch hằng ngày đã chuyển sang PHP theo SẢN PHẨM.
  // Tên hồ sơ Chrome có patch lưu riêng; không khôi phục snapshot Bước 3 cũ để tránh ghi đè cấu hình PHP.
  return;

  var STORAGE_KEY = 'armkt_step3_settings_persist_v1';
  var REQUIRE_IMAGE_LOCAL_KEY = 'armkt_require_image_with_photo';
  var RETRY_LOCAL_KEY = 'armkt_image_retry_minutes';
  var REQUIRE_IMAGE_BG_KEY = 'armkt_require_image_with_photo_v1';
  var LOGIN_EMAIL_BG_KEY = 'armkt_login_email_alert_enabled_v1';
  var PROFILE_NAME_KEY = 'armkt_chrome_profile_name';
  var ACTION_REQUIRE_IMAGE_SET = 'ARMKT_BG_CAMPAIGN_REQUIRE_IMAGE_SET_V1';

  var CONTROL_IDS = [
    'login_email_alert_switch',
    'require_image_switch',
    'armkt_image_retry_minutes',
    'armkt_schedule_enabled_1',
    'armkt_schedule_pause_1',
    'armkt_schedule_resume_1',
    'armkt_schedule_enabled_2',
    'armkt_schedule_pause_2',
    'armkt_schedule_resume_2',
    'armkt_chrome_profile_name_step_3'
  ];

  var boundElements = new WeakSet();
  var restoreComplete = false;
  var restoreInProgress = false;
  var saveTimer = null;
  var initialSnapshotTimer = null;

  function byId(id) {
    return document.getElementById(id);
  }

  function normalizeRetryMinutes(value) {
    var parsed = parseInt(value, 10);
    if (!Number.isFinite(parsed)) parsed = 120;
    return Math.min(2880, Math.max(15, parsed));
  }

  function normalizeTime(value, fallback) {
    value = String(value || '');
    return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : fallback;
  }

  function normalizeProfileName(value) {
    return String(value == null ? '' : value)
      .replace(/[\u0000-\u001F\u007F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40);
  }

  function readCurrentSnapshot() {
    var login = byId('login_email_alert_switch');
    var requireImage = byId('require_image_switch');
    var retry = byId('armkt_image_retry_minutes');
    var enabled1 = byId('armkt_schedule_enabled_1');
    var pause1 = byId('armkt_schedule_pause_1');
    var resume1 = byId('armkt_schedule_resume_1');
    var enabled2 = byId('armkt_schedule_enabled_2');
    var pause2 = byId('armkt_schedule_pause_2');
    var resume2 = byId('armkt_schedule_resume_2');
    var profile = byId('armkt_chrome_profile_name_step_3');

    if (!login || !requireImage || !retry || !enabled1 || !pause1 || !resume1 ||
        !enabled2 || !pause2 || !resume2 || !profile) {
      return null;
    }

    return {
      version: 1,
      // Email đăng nhập luôn bật phía addon; PHP là nơi duy nhất quyết định bật/tắt email.
      loginEmailAlertEnabled: true,
      requireImageEnabled: !!requireImage.checked,
      imageRetryMinutes: normalizeRetryMinutes(retry.value),
      dailySchedule: {
        periods: [
          {
            enabled: !!enabled1.checked,
            pauseTime: normalizeTime(pause1.value, '22:00'),
            resumeTime: normalizeTime(resume1.value, '06:00')
          },
          {
            enabled: !!enabled2.checked,
            pauseTime: normalizeTime(pause2.value, '14:00'),
            resumeTime: normalizeTime(resume2.value, '17:00')
          }
        ]
      },
      profileName: normalizeProfileName(profile.value),
      updatedAt: Date.now()
    };
  }

  function saveSnapshotNow() {
    if (restoreInProgress) return;
    var snapshot = readCurrentSnapshot();
    if (!snapshot) return;

    try {
      chrome.storage.local.set({ [STORAGE_KEY]: snapshot });
    } catch (_) {}
  }

  function scheduleSave(delay) {
    if (restoreInProgress) return;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      saveTimer = null;
      saveSnapshotNow();
    }, Math.max(0, Number(delay) || 0));
  }

  function dispatchChange(element) {
    if (!element) return;
    try { element.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
    try { element.dispatchEvent(new Event('change', { bubbles: true })); } catch (_) {}
  }

  function applySnapshot(snapshot) {
    if (!snapshot || typeof snapshot !== 'object') return false;
    var login = byId('login_email_alert_switch');
    var requireImage = byId('require_image_switch');
    var retry = byId('armkt_image_retry_minutes');
    var enabled1 = byId('armkt_schedule_enabled_1');
    var pause1 = byId('armkt_schedule_pause_1');
    var resume1 = byId('armkt_schedule_resume_1');
    var enabled2 = byId('armkt_schedule_enabled_2');
    var pause2 = byId('armkt_schedule_pause_2');
    var resume2 = byId('armkt_schedule_resume_2');
    var profile = byId('armkt_chrome_profile_name_step_3');

    if (!login || !requireImage || !retry || !enabled1 || !pause1 || !resume1 ||
        !enabled2 || !pause2 || !resume2 || !profile) {
      return false;
    }

    restoreInProgress = true;
    try {
      // Công tắc này đã ẩn khỏi giao diện; luôn giữ BẬT phía addon.
      login.checked = true;
      if (typeof snapshot.requireImageEnabled === 'boolean') {
        requireImage.checked = snapshot.requireImageEnabled;
      }
      if (snapshot.imageRetryMinutes != null) {
        retry.value = String(normalizeRetryMinutes(snapshot.imageRetryMinutes));
      }

      var periods = snapshot.dailySchedule && Array.isArray(snapshot.dailySchedule.periods)
        ? snapshot.dailySchedule.periods : [];
      var p1 = periods[0] || {};
      var p2 = periods[1] || {};
      if (typeof p1.enabled === 'boolean') enabled1.checked = p1.enabled;
      pause1.value = normalizeTime(p1.pauseTime, pause1.value || '22:00');
      resume1.value = normalizeTime(p1.resumeTime, resume1.value || '06:00');
      if (typeof p2.enabled === 'boolean') enabled2.checked = p2.enabled;
      pause2.value = normalizeTime(p2.pauseTime, pause2.value || '14:00');
      resume2.value = normalizeTime(p2.resumeTime, resume2.value || '17:00');

      // Tên hồ sơ Chrome được chrome_profile_name_patch.js quản lý độc lập.
      // Không lấy profileName trong snapshot Bước 3 ghi ngược vào ô/khóa chính,
      // vì snapshot có thể được chụp lúc trang đăng nhập/checkpoint vừa render và rỗng.

      // Giữ tương thích với toàn bộ code cũ đang đọc localStorage.
      try { localStorage.setItem(REQUIRE_IMAGE_LOCAL_KEY, requireImage.checked ? '1' : '0'); } catch (_) {}
      try { localStorage.setItem(RETRY_LOCAL_KEY, String(normalizeRetryMinutes(retry.value))); } catch (_) {}

      // Đồng bộ các khóa nền riêng đang được background sử dụng.
      try {
        chrome.storage.local.set({
          [LOGIN_EMAIL_BG_KEY]: true,
          [REQUIRE_IMAGE_BG_KEY]: !!requireImage.checked
        });
      } catch (_) {}

      // Cho các patch hiện có nhận đúng giá trị đã khôi phục và tự đồng bộ
      // lịch/background theo cơ chế vốn có của addon. Riêng ô thời gian thử lại
      // KHÔNG dispatch input/change khi khôi phục, vì listener cũ coi đó là yêu
      // cầu đổi mốc chờ và có thể reset imageRetryAt từ đầu.
      [login, requireImage, enabled1, pause1, resume1, enabled2, pause2, resume2]
        .forEach(dispatchChange);

      try {
        chrome.runtime.sendMessage({
          action: ACTION_REQUIRE_IMAGE_SET,
          requireImage: !!requireImage.checked,
          imageRetryMinutes: normalizeRetryMinutes(retry.value),
          updateRetryMinutes: true,
          resetImageRetryCountdown: false
        }, function () { void chrome.runtime.lastError; });
      } catch (_) {}
    } finally {
      // Để các listener đồng bộ vừa dispatch chạy xong trước khi cho phép lưu lại.
      setTimeout(function () {
        restoreInProgress = false;
        restoreComplete = true;
        scheduleSave(250);
      }, 0);
    }

    return true;
  }

  function restoreSnapshot() {
    if (restoreComplete || restoreInProgress) return;
    if (!CONTROL_IDS.every(function (id) { return !!byId(id); })) return;

    try {
      chrome.storage.local.get(STORAGE_KEY, function (result) {
        if (restoreComplete || restoreInProgress) return;
        var snapshot = result && result[STORAGE_KEY];
        if (snapshot && typeof snapshot === 'object') {
          applySnapshot(snapshot);
          return;
        }

        // Lần đầu nâng cấp: chờ các patch cũ nạp xong giá trị đang có rồi
        // chụp lại làm cấu hình mặc định cho những lần mở sau.
        restoreComplete = true;
        if (initialSnapshotTimer) clearTimeout(initialSnapshotTimer);
        initialSnapshotTimer = setTimeout(function () {
          initialSnapshotTimer = null;
          saveSnapshotNow();
        }, 1800);
      });
    } catch (_) {
      restoreComplete = true;
    }
  }

  function bindControls() {
    CONTROL_IDS.forEach(function (id) {
      var element = byId(id);
      if (!element || boundElements.has(element)) return;
      boundElements.add(element);

      function onUserEdit(event) {
        // Chỉ coi thao tác thật của người dùng là thay đổi cài đặt dành cho lần sau.
        // Các Event do code tự dispatch để render state sẽ không ghi đè snapshot.
        if (event && event.isTrusted !== true) return;
        scheduleSave(element.type === 'text' || element.type === 'number' || element.type === 'time' ? 250 : 0);
      }

      element.addEventListener('input', onUserEdit, false);
      element.addEventListener('change', onUserEdit, false);
      element.addEventListener('blur', function (event) {
        if (event && event.isTrusted === true) scheduleSave(0);
      }, false);
    });

    restoreSnapshot();
  }

  bindControls();
  try {
    new MutationObserver(bindControls).observe(document.documentElement, { childList: true, subtree: true });
  } catch (_) {}
  setTimeout(bindControls, 500);
  setTimeout(bindControls, 1500);
})();
