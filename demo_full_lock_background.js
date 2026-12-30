/* 2.2.3 (chỉ bản Demo): trang Facebook báo khách bấm nút bản Full (demo_full_lock.js) → ghi lượt về máy chủ
 * (lệnh demo_lock_click, thiết bị đã kích hoạt) và trả lại link NÂNG CẤP / ZALO để popup hiển thị. Chưa kích hoạt / lỗi mạng: bỏ qua. */
(() => {
  'use strict';
  const KEYS = ['page_push', 'take_server', 'send_random', 'server_content', 'auto_login'];
  chrome.runtime.onMessage.addListener((m, sender, send) => {
    if (!m || m.type !== 'armkt_demo_full_lock') return;
    if (!KEYS.includes(m.feature) || !globalThis.ArmktCommerce || typeof globalThis.ArmktCommerce.api !== 'function') { send({ ok: false }); return; }
    globalThis.ArmktCommerce.api('demo_lock_click', { feature: m.feature })
      .then((r) => send({ ok: true, contact: r && r.contact && typeof r.contact === 'object' ? r.contact : null }))
      .catch(() => send({ ok: false }));
    return true;
  });
})();
