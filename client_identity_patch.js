/* VERSION 2.7.0: Read the persisted ID directly using the storage callback.
 * No page-generated ID or stale Facebook localStorage fallback. Background is
 * only needed to initialise a missing ID or recover a failed direct read.
 */
(() => {
  'use strict';
  if (window.__armktGetStatusClientId) return;
  const KEY = 'armkt_status_client_id_v1';
  let flight = null;
  const alive = () => { try { return !!chrome.runtime.id; } catch (_) { return false; } };
  const clean = value => String(value == null ? '' : value).trim().slice(0,180).replace(/[^a-zA-Z0-9_.:-]/g,'_');

  function readSaved() {
    return new Promise((resolve, reject) => {
      let finished = false;
      const finish = (error, id) => {
        if (finished) return;
        finished = true; clearTimeout(timer);
        if (error) reject(error); else resolve(id);
      };
      const timer = setTimeout(() => finish(new Error('ID_DIRECT_READ_TIMEOUT: Chưa đọc được bộ nhớ tiện ích.')), 2200);
      try {
        chrome.storage.local.get(KEY, saved => {
          const error = chrome.runtime.lastError;
          finish(error ? new Error(error.message) : null, clean(saved && saved[KEY]));
        });
      } catch (error) { finish(error); }
    });
  }

  function readFromBackground() {
    return new Promise((resolve, reject) => {
      let finished = false;
      const finish = (error, id) => {
        if (finished) return;
        finished = true; clearTimeout(timer);
        if (error) reject(error); else resolve(id);
      };
      const timer = setTimeout(() => finish(new Error('ID_BACKGROUND_TIMEOUT: Background chưa trả Client ID; vui lòng thử lại.')), 7000);
      try {
        chrome.runtime.sendMessage({action:'ARMKT_STATUS_CLIENT_ID_GET_V1'}, response => {
          const error = chrome.runtime.lastError;
          if (error) { finish(new Error('ID_BACKGROUND_CHANNEL: ' + error.message)); return; }
          const id = clean(response && response.clientId);
          if (response?.ok !== true || !id) {
            finish(new Error(response?.error || 'ID_SAVE_UNCONFIRMED: Chưa xác nhận Client ID đã lưu.')); return;
          }
          finish(null, id);
        });
      } catch (error) { finish(error); }
    });
  }

  window.__armktGetStatusClientId = function () {
    if (flight) return flight;
    flight = (async () => {
      for (let attempt = 1; attempt <= 3; attempt++) {
        if (!alive()) throw new Error('Tiện ích vừa thay đổi. Tải lại thẻ Facebook rồi thử lại.');
        try {
          let id = '';
          try { id = await readSaved(); } catch (_) {
            if (!alive()) throw new Error('Tiện ích vừa thay đổi. Tải lại thẻ Facebook rồi thử lại.');
          }
          if (!id) id = await readFromBackground();
          window.__armktStatusClientId = id;
          try { localStorage.setItem('armkt_status_client_id_v1_mirror', id); } catch (_) {}
          return id;
        } catch (error) {
          if (attempt === 3 || !alive()) throw error;
          await new Promise(resolve => setTimeout(resolve,500));
        }
      }
    })().finally(() => { flight = null; });
    return flight;
  };
})();
