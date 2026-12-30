importScripts('build_stamp.js'); // 2.9.8: mã bản dựng (tự sinh) — nạp đầu tiên
importScripts('armkt_diag_hub.js'); // 2.2.9: CHẨN ĐOÁN TIỆN ÍCH (chỉ gửi máy chủ AutoRMKT) — trước mọi tệp để bắt được lỗi
importScripts('addon-reload-background.js');
importScripts('scan-recovery-background.js');
importScripts('extension-lifecycle-background.js');
importScripts('maintenance-status.js');
importScripts(chrome.runtime.getURL('js/commerce-license.js'));
// ====== AutoRMKT TâmLAG - Background Wrapper ======
// Mục tiêu: GIỮ NGUYÊN toàn bộ logic gốc trong js/background.js, chỉ bọc thêm phần keepalive
// để tránh Service Worker của MV3 biết "ngủ" khi bạn chuyển sang ứng dụng khác / tab khác.
//
// Lưu ý:
// - File gốc: js/background.js (GIỮ NGUYÊN)
// - Patch keepalive: js/keepalive_patch.js (THÊM MỚI)
// - Offscreen document: offscreen.html + js/offscreen.js (THÊM MỚI)
//
// Không sửa/đụng vào mã gốc để tránh phát sinh lỗi.
//
// Fix lỗi Status code: 15 / importScripts fail:
// - importScripts() trong worker dùng đường dẫn tương đối theo vị trí file worker.
//   Vì worker nằm trong thư mục /js nên importScripts('js/background.js') sẽ thành /js/js/background.js.
// - Dùng chrome.runtime.getURL(...) để luôn trỏ đúng về root của extension.

// 2.7.0: Identity handler must be ready even when campaign startup is delayed.
importScripts(chrome.runtime.getURL('js/client_identity_background.js'));
importScripts(chrome.runtime.getURL('js/profile_identity_background.js'));
// Demo: no warehouse transport.

importScripts(chrome.runtime.getURL('js/facebook_identity_local.js'));

// Load toàn bộ background gốc (obfuscated) trước
importScripts(chrome.runtime.getURL('js/inbox_scan_protocol.js'));
importScripts(chrome.runtime.getURL('js/facebook_actor_guard.js'));
importScripts(chrome.runtime.getURL('js/background.js'));

// Sau đó bật keepalive
importScripts(chrome.runtime.getURL('js/keepalive_patch.js'));

// Xóa lịch sử PAGE trong background để thao tác không bị ngắt khi tải lại Facebook.

// Điều phối toàn bộ hàng đợi gửi tin trong background, không phụ thuộc tab có đang hiển thị.
importScripts(chrome.runtime.getURL('js/campaign_video_background.js')); // 2.1.5: video gửi tin
importScripts(chrome.runtime.getURL('js/background_campaign_engine.js'));
// Not included in Demo: control_poll_background.js

// ====== AutoRMKT TâmLAG - Scan Success Notification (PATCH) ======
// BẢN SỬA 2026-08-20: Khi nhận tín hiệu quét xong tự nhiên, ngoài notification Chrome còn gửi cảnh báo QUÉT XONG lên PHP.
// Tên hồ sơ Chrome không được Chrome Extension API cung cấp trực tiếp.
// Addon lưu một tên riêng trong chrome.storage.local của từng hồ sơ Chrome.
// Ví dụ: "RMKT - Quét Thành Công".

const AutoRMKT_PROFILE_NAME_KEY_ = 'armkt_chrome_profile_name';
const AutoRMKT_DEFAULT_PROFILE_NAME_ = '';

const AutoRMKT_SCAN_ALERT_URL_ = 'https://autormkt.click/';
const AutoRMKT_SCAN_ALERT_KEY_ = 'COMMERCE_TOKEN_REQUIRED';

function AutoRMKT_cleanScanAlertText_(value, maxLength) {
  return String(value == null ? '' : value)
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, Math.max(1, Number(maxLength) || 200));
}

async function AutoRMKT_sendScanCompletedAlert_(msg) {
  return {ok:true,skipped:true,localOnly:true,reason:'demo_local_only'};
}

function AutoRMKT_normalizeProfileName_(value) {
  return String(value == null ? '' : value)
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
}

async function AutoRMKT_getStoredProfileName_(requestedProfileName) {
  // BẢN SỬA 2026-08-22: Ưu tiên tên hồ sơ mà content script gửi đúng tại
  // thời điểm phát sinh thông báo. Storage chỉ dùng dự phòng, vì tên vừa nhập
  // có thể chưa kịp debounce lưu hoặc storage vẫn còn giá trị cũ.
  const requested = AutoRMKT_normalizeProfileName_(requestedProfileName);
  if (requested && !/^chrome\s*1$/i.test(requested)) return requested;

  try {
    const result = await chrome.storage.local.get(AutoRMKT_PROFILE_NAME_KEY_);
    const stored = AutoRMKT_normalizeProfileName_(result && result[AutoRMKT_PROFILE_NAME_KEY_]);
    if (stored) return stored;
  } catch (e) {}

  return AutoRMKT_DEFAULT_PROFILE_NAME_;
}

async function AutoRMKT_showScanSuccessNotification_(requestedProfileName) {
  const profileName = await AutoRMKT_getStoredProfileName_(requestedProfileName);
  const content = profileName ? `${profileName} - Quét Thành Công` : 'Quét Thành Công';

  const iconUrl = (() => {
    try {
      return chrome.runtime.getURL('icon/icon.png');
    } catch (e) {
      return 'icon/icon.png';
    }
  })();

  const notifId = `armkt_scan_ok_${Date.now()}`;

  try {
    await chrome.notifications.create(notifId, {
      type: 'basic',
      iconUrl,
      title: 'AutoRMKT TâmLAG',
      message: content,
      priority: 2,
    });
  } catch (e) {
    // Không làm ảnh hưởng luồng quét nếu notification bị chặn.
  }
}

async function AutoRMKT_showServerPushSuccessNotification_(requestedProfileName) {
  const profileName = await AutoRMKT_getStoredProfileName_(requestedProfileName);
  const content = profileName ? `${profileName} - Đã Đẩy Lên Server` : 'Đã Đẩy Lên Server';

  const iconUrl = (() => {
    try {
      return chrome.runtime.getURL('icon/icon.png');
    } catch (e) {
      return 'icon/icon.png';
    }
  })();

  // Xóa các thông báo Quét Thành Công còn đang hiển thị trước khi tạo thông báo mới.
  try {
    const activeNotifications = await chrome.notifications.getAll();
    const notificationIds = Object.keys(activeNotifications || {});
    await Promise.all(notificationIds
      .filter((id) => String(id).indexOf('armkt_scan_ok_') === 0)
      .map((id) => chrome.notifications.clear(id)));
  } catch (e) {}

  const notifId = `armkt_server_push_ok_${Date.now()}`;
  try {
    await chrome.notifications.create(notifId, {
      type: 'basic',
      iconUrl,
      title: 'AutoRMKT TâmLAG',
      message: content,
      priority: 2,
    });
  } catch (e) {
    // Không làm ảnh hưởng kết quả đẩy dữ liệu nếu notification bị chặn.
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && (msg.action === 'ARMT_SCAN_SUCCESS_NOTIFY_V2' || msg.action === 'SCAN_SUCCESS_NOTIFY')) {
    Promise.all([
      AutoRMKT_showScanSuccessNotification_(msg.profileName),
      AutoRMKT_sendScanCompletedAlert_(msg)
    ])
      .then((results) => sendResponse && sendResponse({ ok: true, scan_alert: results[1] || null }))
      .catch(() => sendResponse && sendResponse({ ok: false }));
    return true;
  }

  if (msg && msg.action === 'ARMT_SERVER_PUSH_SUCCESS_NOTIFY_V1') {
    AutoRMKT_showServerPushSuccessNotification_(msg.profileName)
      .then(() => sendResponse && sendResponse({ ok: true }))
      .catch(() => sendResponse && sendResponse({ ok: false }));
    return true;
  }

  return false;
});

/* =========================================================
 * AutoRMKT TâmLAG v2.0.4 - RELIABLE BACKGROUND TIMER (SW)
 *
 * Timer của vòng gửi được đặt trong service worker thay vì trong trang
 * Facebook để tránh Chrome bóp setTimeout khi cửa sổ bị che/tab ở nền.
 * Task được lưu chrome.storage.local để tự khôi phục nếu service worker reload.
 * ========================================================= */
(() => {
  'use strict';

  const ACTION_SET = 'ARMKT_RELIABLE_TIMER_SET_V1';
  const ACTION_CANCEL = 'ARMKT_RELIABLE_TIMER_CANCEL_V1';
  const ACTION_FIRE = 'ARMKT_RELIABLE_TIMER_FIRE_V1';
  const STORAGE_KEY = 'armkt_reliable_timer_tasks_v1';
  const ALARM_PREFIX = 'armkt_reliable_timer_v1:';
  const MAX_DELAY_MS = 24 * 60 * 60 * 1000;
  const RETRY_DELAY_MS = 3000;
  const MAX_DELIVERY_RETRIES = 20;

  const tasks = new Map();
  let saveChain = Promise.resolve();

  function cleanToken(value) {
    return String(value == null ? '' : value).replace(/[^a-zA-Z0-9_\-:.]/g, '').slice(0, 160);
  }

  function alarmName(token) {
    return ALARM_PREFIX + token;
  }

  function serializeTasks() {
    return Array.from(tasks.values()).map((entry) => ({
      token: entry.token,
      tabId: entry.tabId,
      frameId: entry.frameId,
      dueAt: entry.dueAt,
      createdAt: entry.createdAt,
      retries: entry.retries || 0
    }));
  }

  function persistTasks() {
    saveChain = saveChain
      .catch(() => {})
      .then(() => chrome.storage.local.set({ [STORAGE_KEY]: serializeTasks() }))
      .catch(() => {});
    return saveChain;
  }

  function clearNativeTimer(entry) {
    if (!entry || !entry.timeoutId) return;
    try { clearTimeout(entry.timeoutId); } catch (ignored) {}
    entry.timeoutId = null;
  }

  function clearAlarm(token) {
    try { chrome.alarms.clear(alarmName(token)); } catch (ignored) {}
  }

  function deleteTask(token) {
    const entry = tasks.get(token);
    if (entry) clearNativeTimer(entry);
    tasks.delete(token);
    clearAlarm(token);
    persistTasks();
  }

  function setTabNonDiscardable(tabId) {
    if (!Number.isInteger(tabId)) return;
    try {
      chrome.tabs.update(tabId, { autoDiscardable: false }, () => {
        try { void chrome.runtime.lastError; } catch (ignored) {}
      });
    } catch (ignored) {}
  }

  function deliverTask(token) {
    const entry = tasks.get(token);
    if (!entry || entry.delivering) return;

    clearNativeTimer(entry);
    entry.delivering = true;

    const options = Number.isInteger(entry.frameId) ? { frameId: entry.frameId } : undefined;
    const message = {
      action: ACTION_FIRE,
      token: entry.token,
      dueAt: entry.dueAt,
      firedAt: Date.now()
    };

    const done = () => {
      const runtimeError = chrome.runtime.lastError;
      const current = tasks.get(token);
      if (!current) return;

      current.delivering = false;

      if (!runtimeError) {
        deleteTask(token);
        return;
      }

      current.retries = (current.retries || 0) + 1;
      if (current.retries > MAX_DELIVERY_RETRIES) {
        deleteTask(token);
        return;
      }

      // Tab đang tải lại hoặc renderer tạm đóng băng: thử giao lại.
      current.timeoutId = setTimeout(() => deliverTask(token), RETRY_DELAY_MS);
      persistTasks();
    };

    try {
      if (options) chrome.tabs.sendMessage(entry.tabId, message, options, done);
      else chrome.tabs.sendMessage(entry.tabId, message, done);
    } catch (error) {
      entry.delivering = false;
      entry.retries = (entry.retries || 0) + 1;
      if (entry.retries > MAX_DELIVERY_RETRIES) {
        deleteTask(token);
      } else {
        entry.timeoutId = setTimeout(() => deliverTask(token), RETRY_DELAY_MS);
        persistTasks();
      }
    }
  }

  function armTask(entry) {
    clearNativeTimer(entry);

    const remaining = Math.max(0, entry.dueAt - Date.now());
    entry.timeoutId = setTimeout(() => deliverTask(entry.token), remaining);

    // Alarm là lớp dự phòng nếu service worker bị Chrome khởi động lại.
    try {
      chrome.alarms.create(alarmName(entry.token), { when: entry.dueAt });
    } catch (ignored) {}

    setTabNonDiscardable(entry.tabId);
  }

  function wakeScheduledTabs() {
    const tabIds = new Set();
    for (const entry of tasks.values()) {
      if (Number.isInteger(entry.tabId)) tabIds.add(entry.tabId);
    }

    for (const tabId of tabIds) {
      try {
        chrome.tabs.sendMessage(tabId, {
          action: 'ARMKT_RELIABLE_TIMER_HEARTBEAT_V1',
          at: Date.now()
        }, () => {
          try { void chrome.runtime.lastError; } catch (ignored) {}
        });
      } catch (ignored) {}
    }
  }

  function addTask(rawTask) {
    const token = cleanToken(rawTask && rawTask.token);
    const tabId = Number(rawTask && rawTask.tabId);
    if (!token || !Number.isInteger(tabId)) return false;

    const old = tasks.get(token);
    if (old) clearNativeTimer(old);

    const now = Date.now();
    let dueAt = Number(rawTask && rawTask.dueAt);
    if (!Number.isFinite(dueAt)) dueAt = now;
    dueAt = Math.min(Math.max(dueAt, now), now + MAX_DELAY_MS);

    const entry = {
      token,
      tabId,
      frameId: Number.isInteger(rawTask.frameId) ? rawTask.frameId : 0,
      createdAt: Number(rawTask.createdAt) || now,
      dueAt,
      retries: Number(rawTask.retries) || 0,
      delivering: false,
      timeoutId: null
    };

    tasks.set(token, entry);
    armTask(entry);
    persistTasks();
    return true;
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message && message.type === 'KEEPALIVE_PING') {
      wakeScheduledTabs();
      return false;
    }

    if (!message || (message.action !== ACTION_SET && message.action !== ACTION_CANCEL)) {
      return false;
    }

    const token = cleanToken(message.token);
    const senderTabId = sender && sender.tab ? sender.tab.id : null;

    if (message.action === ACTION_CANCEL) {
      const existing = tasks.get(token);
      if (existing && (senderTabId == null || existing.tabId === senderTabId)) {
        deleteTask(token);
      }
      sendResponse && sendResponse({ ok: true });
      return false;
    }

    const delayMsRaw = Number(message.delayMs);
    const delayMs = Number.isFinite(delayMsRaw)
      ? Math.min(Math.max(0, delayMsRaw), MAX_DELAY_MS)
      : 0;

    const ok = addTask({
      token,
      tabId: senderTabId,
      frameId: sender && Number.isInteger(sender.frameId) ? sender.frameId : 0,
      createdAt: Number(message.createdAt) || Date.now(),
      dueAt: Date.now() + delayMs,
      retries: 0
    });

    sendResponse && sendResponse({ ok, token, dueAt: Date.now() + delayMs });
    return false;
  });

  if (chrome.alarms && chrome.alarms.onAlarm) {
    chrome.alarms.onAlarm.addListener((alarm) => {
      if (!alarm || typeof alarm.name !== 'string' || !alarm.name.startsWith(ALARM_PREFIX)) return;
      const token = alarm.name.slice(ALARM_PREFIX.length);
      if (tasks.has(token)) deliverTask(token);
    });
  }

  if (chrome.tabs && chrome.tabs.onRemoved) {
    chrome.tabs.onRemoved.addListener((tabId) => {
      let changed = false;
      for (const [token, entry] of tasks.entries()) {
        if (entry.tabId !== tabId) continue;
        clearNativeTimer(entry);
        clearAlarm(token);
        tasks.delete(token);
        changed = true;
      }
      if (changed) persistTasks();
    });
  }

  async function restoreTasks() {
    try {
      const stored = await chrome.storage.local.get(STORAGE_KEY);
      const list = Array.isArray(stored && stored[STORAGE_KEY]) ? stored[STORAGE_KEY] : [];
      for (const item of list) {
        addTask(item);
      }
    } catch (ignored) {}
  }

  restoreTasks();
})();

// VERSION 2.2.4: persistent login + RANDOM recovery, isolated per Chrome profile.
importScripts(chrome.runtime.getURL('js/auto_login_page.js'));
// Not included in Demo: auto_login_recovery_background.js

chrome.runtime.onInstalled.addListener(details => { if (details.reason === 'install') chrome.runtime.openOptionsPage(); });
importScripts('build_check_background.js'); // 2.9.8: tự tải lại khi tiện ích chạy mã cũ (rảnh mới tải)
// 2.2.3 (Demo): ghi lượt bấm nút bản Full + trả link nâng cấp / Zalo cho popup.
importScripts('demo_full_lock_background.js');
// 2.7.2: mở trang tắt tiện ích xung đột đã biết (hộp khóa addon_conflict_lock.js).
importScripts('addon_conflict_lock_background.js');
