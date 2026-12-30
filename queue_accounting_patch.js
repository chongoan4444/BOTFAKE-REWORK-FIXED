/* 2.5.8: giữ mã phiếu cấp theo PAGE/UID; lưu riêng từng phiếu để không đè chéo. */
(() => {
  'use strict';
  window.__armktRememberQueueGrant = async function(result) {
    if (!result || !/^grant_[a-f0-9]{32}$/.test(String(result.allocation_id || ''))) return;
    const id=String(result.allocation_id), page=String(result.page_id || '').replace(/\D/g,'');
    if (!page || !Array.isArray(result.customers)) return;
    // Bước 1 biết danh sách sắp hiện thuộc phiếu nào; GỬI RANDOM / CHẠY TIẾP tự giữ khách tới khi chiến dịch nhận.
    if (result.customers.length && window.__armktStep1ListTaken) window.__armktStep1ListTaken(id, page, result.customers, !!(result.command_id || window.__armktRandomLaunchPreparing));
    const key='armkt_queue_grant_v1_'+id;
    const existing=(await chrome.storage.local.get(key))[key];
    if (existing) return;
    await chrome.storage.local.set({[key]:{id,pageId:page,customers:result.customers.slice(),receivedAt:Date.now()}});
  };
})();
