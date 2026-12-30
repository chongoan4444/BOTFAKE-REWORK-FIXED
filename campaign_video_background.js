/* 2.1.5: VIDEO GỬI TIN — nền tiện ích giữ video (tối đa 1 video, TỐI ĐA 3 MB) theo 3 ngăn trong IndexedDB của tiện ích:
 *  - 'local'   : video người dùng tự chọn ở Bước 2 (bản Demo, hoặc bản Full khi TẮT lấy từ server);
 *  - 'server'  : video tải từ web làm việc (bản Full, BẬT lấy nội dung + ảnh / video từ server);
 *  - 'campaign': bản chép cố định lúc BẮT ĐẦU chiến dịch — đổi video giữa chừng không làm lệch chiến dịch đang chạy.
 * Facebook không cho dùng lại mã video giữa các khách → background_campaign_engine.js tải video lên lại cho TỪNG khách. */
(() => {
  'use strict';
  if (globalThis.ArmktCampaignVideo) return;
  const MAX_BYTES = 3 * 1024 * 1024; // được bằng 3 MB
  const TYPES = ['video/mp4', 'video/quicktime', 'video/webm'];
  const META_KEY = 'armkt_campaign_video_meta_v1', ACTIVE_KEY = 'armkt_campaign_video_active_v1';
  const DB = 'armkt_campaign_video', STORE = 'v', SLOTS = ['local', 'server', 'campaign'];
  const pending = {};
  function db() {
    return new Promise((res, rej) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
  }
  async function idb(mode, fn) {
    const d = await db();
    try {
      return await new Promise((res, rej) => {
        const tx = d.transaction(STORE, mode), q = fn(tx.objectStore(STORE));
        tx.oncomplete = () => res(q && 'result' in q ? q.result : undefined); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error);
      });
    } finally { d.close(); }
  }
  function cleanMeta(meta, size) {
    const type = String(meta && meta.type || '').toLowerCase() === 'video/x-m4v' ? 'video/mp4' : String(meta && meta.type || '').toLowerCase();
    return { key: String(meta && meta.key || '').slice(0, 300), name: String(meta && meta.name || 'video.mp4').slice(0, 255), type: TYPES.indexOf(type) >= 0 ? type : 'video/mp4', size: Number(size) || 0, at: Date.now() };
  }
  async function get(slot) {
    if (SLOTS.indexOf(slot) < 0) return null;
    const row = await idb('readonly', st => st.get(slot)).catch(() => null);
    return row && row.blob instanceof Blob && row.blob.size > 0 && row.blob.size <= MAX_BYTES ? row : null;
  }
  async function metaAll() { try { return (await chrome.storage.local.get(META_KEY))[META_KEY] || {}; } catch (_) { return {}; } }
  async function put(slot, blob, meta) {
    await idb('readwrite', st => st.put({ blob, meta }, slot));
    if (slot !== 'campaign') { const all = await metaAll(); all[slot] = meta; await chrome.storage.local.set({ [META_KEY]: all }); }
  }
  async function del(slot) {
    await idb('readwrite', st => st.delete(slot)).catch(() => {});
    if (slot !== 'campaign') { const all = await metaAll(); delete all[slot]; await chrome.storage.local.set({ [META_KEY]: all }); }
  }
  async function activeSlot() { try { return (await chrome.storage.local.get(ACTIVE_KEY))[ACTIVE_KEY] === 'server' ? 'server' : 'local'; } catch (_) { return 'local'; } }
  /** Lúc BẮT ĐẦU / cập nhật Bước 2 của chiến dịch: chép video của ngăn đang dùng sang ngăn 'campaign'. */
  async function attachToCampaign(campaign) {
    if (!campaign) return null;
    const row = await get(await activeSlot());
    if (!row) { campaign.video = null; await del('campaign'); return null; }
    await idb('readwrite', st => st.put({ blob: row.blob, meta: row.meta }, 'campaign'));
    campaign.video = { key: row.meta.key, name: row.meta.name, type: row.meta.type, size: row.blob.size };
    return campaign.video;
  }
  async function getCampaignBlob(campaign) {
    if (!campaign || !campaign.video) return null;
    const row = await get('campaign');
    return row && row.meta && row.meta.key === campaign.video.key ? row : null;
  }
  function b64ToBytes(b64) { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
  chrome.runtime.onMessage.addListener((m, sender, reply) => {
    if (!m || typeof m.action !== 'string' || m.action.indexOf('armkt_cvideo_') !== 0) return false;
    (async () => {
      const slot = m.slot === 'server' ? 'server' : 'local';
      if (m.action === 'armkt_cvideo_state') return { ok: true, meta: await metaAll(), active: await activeSlot() };
      if (m.action === 'armkt_cvideo_active') { await chrome.storage.local.set({ [ACTIVE_KEY]: slot }); return { ok: true }; }
      if (m.action === 'armkt_cvideo_has') { const row = await get(slot); return { ok: true, has: !!row, key: row ? row.meta.key : '' }; }
      if (m.action === 'armkt_cvideo_begin') {
        const size = Number(m.size) || 0;
        if (size <= 0 || size > MAX_BYTES) return { ok: false, error: 'Video tối đa 3 MB.' };
        pending[slot] = { meta: cleanMeta(m, size), size, parts: [], got: 0 };
        return { ok: true };
      }
      if (m.action === 'armkt_cvideo_chunk') {
        const p = pending[slot]; if (!p) return { ok: false, error: 'Mất phiên chuyển video, hãy chọn lại.' };
        const bytes = b64ToBytes(String(m.b64 || '')); p.parts[Number(m.idx) || 0] = bytes; p.got += bytes.length;
        if (p.got > p.size) { delete pending[slot]; return { ok: false, error: 'Dữ liệu video không khớp dung lượng.' }; }
        return { ok: true };
      }
      if (m.action === 'armkt_cvideo_commit') {
        const p = pending[slot]; delete pending[slot];
        if (!p || p.got !== p.size) return { ok: false, error: 'Video chuyển chưa đủ, hãy chọn lại.' };
        const blob = new Blob(p.parts, { type: p.meta.type });
        await put(slot, blob, p.meta);
        return { ok: true, meta: p.meta };
      }
      if (m.action === 'armkt_cvideo_clear') { delete pending[slot]; await del(slot); return { ok: true }; }
      return { ok: false, error: 'Lệnh video không hợp lệ.' };
    })().then(reply, e => reply({ ok: false, error: String(e && e.message || e) }));
    return true;
  });
  globalThis.ArmktCampaignVideo = { attachToCampaign, getCampaignBlob, activeSlot, MAX_BYTES };
})();
