/* VERSION 2.7.0: Register identity before the campaign engine. Callback-based,
 * bounded storage operations cannot leave all tabs awaiting one stale Promise.
 * Only this service creates IDs; page code only reads the saved primary key.
 */
(() => {
  'use strict';
  if (globalThis.__armktClientIdentityV2) return;
  const KEY = 'armkt_status_client_id_v1';
  const KEYS = [KEY, 'armkt_client_id', 'armkt_session_alert_client_id', 'client_id', 'armkt_random_take_request_v2'];
  const clean = value => String(value == null ? '' : value).trim().slice(0, 180).replace(/[^a-zA-Z0-9_.:-]/g, '_');
  let cached = '', candidate = '', flight = null;

  function storageCall(method, values) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (error, result) => {
        if (settled) return;
        settled = true; clearTimeout(timer);
        if (error) reject(error); else resolve(result);
      };
      const timer = setTimeout(() => finish(new Error(method === 'get'
        ? 'ID_READ_TIMEOUT: Bộ nhớ tiện ích chưa trả Client ID; có thể thử lại.'
        : 'ID_SAVE_TIMEOUT: Chưa xác nhận lưu Client ID; giữ nguyên lượt lấy khách.')), 2000);
      try {
        chrome.storage.local[method](values, result => {
          const error = chrome.runtime.lastError;
          finish(error ? new Error('ID_STORAGE_ERROR: ' + error.message) : null, result);
        });
      } catch (error) { finish(error); }
    });
  }

  function get() {
    if (cached) return Promise.resolve(cached);
    if (flight) return flight.promise;
    const job = {};
    flight = job;
    job.promise = (async () => {
      const saved = await storageCall('get', KEYS);
      const primary = clean(saved && saved[KEY]);
      if (primary) { cached = primary; return primary; }
      const pending = clean(saved && saved.armkt_random_take_request_v2?.payload?.client_id);
      const legacy = clean(saved && saved.armkt_client_id) || clean(saved && saved.armkt_session_alert_client_id) || clean(saved && saved.client_id);
      // Reuse a candidate if a previous write timed out; never generate a second ID blindly.
      let id = pending || legacy || candidate;
      if (!id) {
        try { id = 'armkt_' + crypto.randomUUID(); }
        catch (_) { id = 'armkt_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2,14); }
      }
      candidate = id;
      await storageCall('set', {[KEY]: id});
      const verified = await storageCall('get', KEY);
      const persisted = clean(verified && verified[KEY]);
      if (!persisted) throw new Error('ID_SAVE_UNCONFIRMED: Chưa xác nhận Client ID đã lưu; hãy thử lại.');
      cached = persisted;
      return persisted;
    })().finally(() => { if (flight === job) flight = null; });
    return job.promise;
  }

  globalThis.__armktClientIdentityV2 = Object.freeze({get});
  if (chrome.storage.onChanged) chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && Object.prototype.hasOwnProperty.call(changes, KEY)) {
      // Do not satisfy a request from an unverified write. A later get re-reads storage.
      cached = '';
    }
  });

  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (message?.action !== 'ARMKT_STATUS_CLIENT_ID_GET_V1') return false;
    if (sender.id !== chrome.runtime.id || !sender.tab || sender.frameId > 0 ||
        !/^https:\/\/([a-z0-9-]+\.)*facebook\.com\//i.test(sender.tab.url || '')) return false;
    let replied = false;
    const send = result => {
      if (replied) return; replied = true;
      try { reply(result); } catch (_) { /* The requesting tab may have closed. */ }
    };
    get().then(clientId => send({ok:true, clientId}), error => {
      const message = String(error && error.message || 'Không đọc được Client ID đã lưu.');
      console.warn('[AutoRMKT Client ID]', message);
      send({ok:false, error:message});
    });
    return true;
  });
})();
