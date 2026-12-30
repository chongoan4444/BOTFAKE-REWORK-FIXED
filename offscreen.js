// ====== AutoRMKT TâmLAG - Offscreen KeepAlive ======
// Offscreen document sẽ ping về background SW theo chu kỳ.
// Mục tiêu: tránh SW bị "ngủ" khi bạn chuyển app/tab.
//
// Lưu ý: offscreen không có UI, chạy nền.
(() => {
  const PING_INTERVAL_MS = 10000; // 10s: giữ service worker hoạt động ổn định cho bộ hẹn giờ gửi nền

  // Dùng Port (runtime.connect) để giữ Service Worker "sống" ổn định hơn so với chỉ sendMessage.
  // - Port mở lâu sẽ giữ SW active lâu hơn.
  // - Vẫn gửi ping định kỳ để reset idle timer.
  const PORT_NAME = 'CLH_KEEPALIVE_PORT_V1';
  let g_port = null;

  function connectPort() {
    try {
      if (g_port) return g_port;
      g_port = chrome.runtime.connect({ name: PORT_NAME });

      // Nếu SW bị reload/port bị rớt, tự reconnect
      g_port.onDisconnect.addListener(() => {
        g_port = null;
        setTimeout(connectPort, 1000);
      });

      return g_port;
    } catch (e) {
      g_port = null;
      return null;
    }
  }

  function ping() {
    try {
      const p = connectPort();
      if (p) {
        p.postMessage({ type: 'KEEPALIVE_PING', t: Date.now(), via: 'port' });
        return;
      }
    } catch (e) {
      // ignore và fallback xuống sendMessage bên dưới
    }

    // Fallback nếu Port không khả dụng (policy/phiên bản Chrome):
    try {
      chrome.runtime.sendMessage({ type: 'KEEPALIVE_PING', t: Date.now(), via: 'sendMessage' }, () => {
        // ignore response/errors
      });
    } catch (e) {
      // ignore
    }
  }

  // ping ngay và lặp
  ping();
  setInterval(() => { lastPingAt = Date.now(); ping(); }, PING_INTERVAL_MS);

  // 5.0.2: thêm "đồng hồ báo thức riêng" — luồng phụ Worker đếm 10 giây rồi báo về đây để ping.
  // Nhịp setInterval ở trên vẫn giữ làm dự phòng. Hai nhịp cùng chạy chỉ là ping thừa vô hại;
  // chặn ping dày hơn 5 giây để không gửi trùng liên tục.
  let lastPingAt = Date.now();
  const pingOnce = () => { const now = Date.now(); if (now - lastPingAt < 5000) return; lastPingAt = now; ping(); };
  try {
    const heartbeat = new Worker('js/keepalive_heartbeat_worker.js');
    heartbeat.onmessage = pingOnce;
    heartbeat.onerror = () => {};
  } catch (e) {
    // Không tạo được Worker: vẫn còn nhịp setInterval + alarm 1 phút.
  }
})();
