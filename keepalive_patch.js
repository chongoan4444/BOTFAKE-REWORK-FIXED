// ====== AutoRMKT TâmLAG - KEEPALIVE PATCH (MV3 Service Worker) ======
// Vấn đề:
// - Manifest V3 dùng Service Worker (event-driven) nên khi bạn để addon chạy rồi chuyển sang app khác,
//   Chrome có thể "tạm dừng" SW => addon tự dừng / chạy lúc được lúc không.
//
// Giải pháp (an toàn, ít đụng chạm code gốc):
// 1) Tạo Offscreen Document để có một context "sống" ổn định.
// 2) Offscreen gửi ping định kỳ về SW để SW không bị ngủ quá lâu.
// 3) Fallback: dùng chrome.alarms tạo nhịp wake-up mỗi 1 phút nếu offscreen không khả dụng.
//
// Tất cả phần này độc lập, không phụ thuộc vào code gốc.

(() => {
  const OFFSCREEN_URL = 'offscreen.html';
  const ALARM_NAME = 'clh_keepalive_alarm_v1';

  function logKeepalive(...args) {
    // Giữ log tối giản để tránh spam console
    // console.log('[AutoRMKT KeepAlive]', ...args);
  }

  async function hasOffscreenDocument() {
    try {
      if (!chrome.offscreen || !chrome.offscreen.hasDocument) return false;
      const has = await chrome.offscreen.hasDocument();
      return !!has;
    } catch (e) {
      return false;
    }
  }

  async function ensureOffscreenDocument() {
    try {
      if (!chrome.offscreen || !chrome.offscreen.createDocument) {
        return false;
      }

      const has = await hasOffscreenDocument();
      if (has) return true;

      // Lý do/justification bắt buộc theo API
      await chrome.offscreen.createDocument({
        url: OFFSCREEN_URL,
        reasons: ['WORKERS', 'BLOBS'], // 5.0.2: offscreen chạy luồng phụ Worker giữ nhịp 10 giây
        justification: 'Keep MV3 service worker alive for continuous automation while user switches apps/tabs.'
      });

      logKeepalive('Offscreen created');
      return true;
    } catch (e) {
      // Nếu đã tồn tại hoặc bị chặn bởi policy, sẽ rơi vào fallback alarms
      logKeepalive('Offscreen create failed', e);
      return false;
    }
  }

  function ensureAlarmFallback() {
    try {
      if (!chrome.alarms) return;

      // Tạo alarm định kỳ để SW có event và "thức"
      chrome.alarms.get(ALARM_NAME, (existing) => {
        if (chrome.runtime.lastError) {
          return;
        }
        if (existing) return;

        chrome.alarms.create(ALARM_NAME, { periodInMinutes: 1 });
        logKeepalive('Alarm fallback created');
      });
    } catch (e) {
      // ignore
    }
  }

  async function initKeepalive() {
    const ok = await ensureOffscreenDocument();
    if (!ok) {
      ensureAlarmFallback();
    } else {
      // vẫn tạo alarm nhẹ để tự phục hồi nếu offscreen bị đóng bất thường
      ensureAlarmFallback();
    }
  }

  // Wake-up handler (fallback)
  if (chrome.alarms && chrome.alarms.onAlarm) {
    chrome.alarms.onAlarm.addListener((alarm) => {
      if (!alarm || alarm.name !== ALARM_NAME) return;
      // Event giữ SW hoạt động và đồng thời tạo checkpoint dự phòng.
      try {
        if (typeof globalThis.__armktCampaignRuntimePulse === 'function') {
          globalThis.__armktCampaignRuntimePulse(Date.now());
        }
      } catch (e) {}

      // Đồng thời thử tự phục hồi offscreen nếu bị mất
      initKeepalive();
    });
  }

  // ====== KEEPALIVE PORT HANDLER ======
  // Offscreen sẽ mở 1 Port (runtime.connect) để giữ SW hoạt động ổn định hơn.
  // Chỉ xử lý port có name đúng, không ảnh hưởng các port khác của code gốc.
  const KEEPALIVE_PORT_NAME = 'CLH_KEEPALIVE_PORT_V1';
  if (chrome.runtime && chrome.runtime.onConnect) {
    chrome.runtime.onConnect.addListener((port) => {
      try {
        if (!port || port.name !== KEEPALIVE_PORT_NAME) return;

        // No-op: giữ port sống. Chỉ cần lắng nghe message để reset idle timer.
        port.onMessage.addListener((msg) => {
          // BẢN SỬA 27/08/2026: chuyển nhịp keepalive 10 giây cho campaign engine
          // để lưu checkpoint đồng hồ gần nhất. Khi hồ sơ Chrome bị đóng đột ngột,
          // thời gian đóng sẽ không bị cộng vào "Đang chạy" / "Còn".
          try {
            if (typeof globalThis.__armktCampaignRuntimePulse === 'function') {
              globalThis.__armktCampaignRuntimePulse(msg && msg.t ? msg.t : Date.now());
            }
          } catch (e) {}

          // Nếu cần response: có thể postMessage lại, nhưng hiện tại không bắt buộc.
        });

        port.onDisconnect.addListener(() => {
          // Offscreen sẽ tự reconnect
        });
      } catch (e) {
        // ignore
      }
    });
  }



  // Ping handler từ offscreen
  if (chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
      if (msg && msg.type === 'KEEPALIVE_PING') {
        try {
          if (typeof globalThis.__armktCampaignRuntimePulse === 'function') {
            globalThis.__armktCampaignRuntimePulse(msg && msg.t ? msg.t : Date.now());
          }
        } catch (e) {}
        sendResponse && sendResponse({ ok: true, t: Date.now() });
        return; // sync response
      }
      // allow other handlers in code gốc hoạt động bình thường
      return false;
    });
  }

  // Khi extension khởi động / cài đặt / update
  if (chrome.runtime && chrome.runtime.onStartup) {
    chrome.runtime.onStartup.addListener(() => {
      initKeepalive();
    });
  }
  if (chrome.runtime && chrome.runtime.onInstalled) {
    chrome.runtime.onInstalled.addListener(() => {
      initKeepalive();
    });
  }

  // Chạy ngay khi SW load
  initKeepalive();
})();
