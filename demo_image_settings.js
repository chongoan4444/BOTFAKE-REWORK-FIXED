/* AutoRMKT Demo 3.3.0: profile-local image preferences, independent of PHP and campaigns. */
(() => {
  'use strict';
  if (!globalThis.ArmktCommerce?.demo || globalThis.ArmktDemoImageSettings) return;
  const KEY = 'armkt_demo_image_settings_v1';
  const BOOL_KEY = 'armkt_require_image_with_photo_v1';
  const RETRY_KEY = 'armkt_demo_image_retry_minutes_v1';
  const bound = new WeakSet();
  let value = null, pendingPatch = {}, revision = 0, pendingJobs = 0;
  let writeTail = Promise.resolve(), lastWrite = Promise.resolve();
  let statusText = 'Đang tải cài đặt…';
  const minutes = raw => Math.min(2880, Math.max(15, Number.isFinite(parseInt(raw, 10)) ? parseInt(raw, 10) : 180));
  const local = key => {try {return localStorage.getItem(key);} catch (_) {return null;}};
  function normalize(raw) {
    return {version:1, requireImage:raw.requireImage === true, imageRetryMinutes:minutes(raw.imageRetryMinutes)};
  }
  function mirror() {
    if (!value) return;
    try {
      localStorage.setItem('armkt_require_image_with_photo', value.requireImage ? '1' : '0');
      localStorage.setItem('armkt_image_retry_minutes', String(value.imageRetryMinutes));
    } catch (_) {}
  }
  function paint() {
    const toggle = document.getElementById('require_image_switch');
    const retry = document.getElementById('armkt_image_retry_minutes');
    if (value) {
      if (toggle) toggle.checked = value.requireImage;
      if (retry && document.activeElement !== retry) retry.value = String(value.imageRetryMinutes);
      document.getElementById('armkt_require_image_card')?.classList.toggle('is-disabled', !value.requireImage);
    }
    const status = document.getElementById('armkt_image_retry_setting_status');
    if (status && status.textContent !== statusText) status.textContent = statusText;
  }
  const ready = chrome.storage.local.get([KEY, BOOL_KEY, RETRY_KEY, 'armkt_step3_settings_persist_v1']).then(saved => {
    const canonical = saved[KEY], snapshot = saved.armkt_step3_settings_persist_v1 || {};
    if (canonical?.version === 1 && typeof canonical.requireImage === 'boolean') {
      value = normalize(canonical);
    } else {
      const oldBool = local('armkt_require_image_with_photo');
      value = normalize({
        requireImage:typeof saved[BOOL_KEY] === 'boolean' ? saved[BOOL_KEY]
          : typeof snapshot.requireImageEnabled === 'boolean' ? snapshot.requireImageEnabled
          : ['1','true','on'].includes(oldBool),
        imageRetryMinutes:saved[RETRY_KEY] ?? snapshot.imageRetryMinutes ?? local('armkt_image_retry_minutes') ?? 180
      });
    }
    value = normalize({...value, ...pendingPatch});
    pendingPatch = {};
    mirror();
    statusText = pendingJobs ? 'Đang lưu cài đặt…' : 'Cài đặt được lưu riêng trên hồ sơ Chrome này.';
    paint();
    return {...value};
  });
  // Report read failures without overwriting unread preferences with defaults.
  ready.catch(() => {statusText = 'Không đọc được cài đặt. Tải lại tiện ích rồi thử lại.'; paint();});

  function applyToCampaign(snapshot, resetRetryCountdown) {
    return new Promise((resolve, reject) => {
      try {
        chrome.runtime.sendMessage({
          action:'ARMKT_BG_CAMPAIGN_REQUIRE_IMAGE_SET_V1',
          requireImage:snapshot.requireImage, imageRetryMinutes:snapshot.imageRetryMinutes,
          updateRetryMinutes:resetRetryCountdown, resetImageRetryCountdown:resetRetryCountdown
        }, response => {
          const error = chrome.runtime.lastError;
          if (error || !response?.ok) reject(new Error('Đã lưu, nhưng chưa áp dụng được vào chiến dịch. Tải lại tiện ích rồi thử lại.'));
          else resolve();
        });
      } catch (_) {reject(new Error('Đã lưu, nhưng chưa kết nối được tiến trình nền.'));}
    });
  }
  function save(patch, resetRetryCountdown = false) {
    if (value && Object.entries(patch).every(([key, next]) => value[key] === next)) return lastWrite;
    pendingPatch = {...pendingPatch, ...patch};
    if (value) {value = normalize({...value, ...patch}); mirror();}
    const editRevision = ++revision;
    pendingJobs++;
    statusText = 'Đang lưu cài đặt…'; paint();
    const job = writeTail.then(async () => {
      await ready;
      const snapshot = {...value};
      await chrome.storage.local.set({[KEY]:snapshot, [BOOL_KEY]:snapshot.requireImage, [RETRY_KEY]:snapshot.imageRetryMinutes});
      await applyToCampaign(snapshot, resetRetryCountdown);
      if (editRevision === revision) {
        statusText = 'Đã lưu • Thử lại sau ' + snapshot.imageRetryMinutes + ' phút.';
        paint();
      }
    });
    lastWrite = job;
    writeTail = job.catch(error => {
      if (editRevision === revision) {
        statusText = error.message?.startsWith('Đã lưu') ? error.message : 'Không lưu được cài đặt. Hãy thử lại hoặc tải lại tiện ích.';
        paint();
      }
    }).finally(() => {pendingJobs--;});
    return job;
  }
  function bind() {
    const toggle = document.getElementById('require_image_switch');
    const retry = document.getElementById('armkt_image_retry_minutes');
    if (toggle && !bound.has(toggle)) {
      bound.add(toggle);
      toggle.addEventListener('change', event => {
        if (event.isTrusted !== true) return;
        if (!toggle.checked) document.getElementById('autoRMKTImageErrorOverlay')?.remove();
        save({requireImage:toggle.checked}).catch(() => {});
      });
    }
    if (retry && !bound.has(retry)) {
      bound.add(retry);
      const commit = event => {
        if (event.isTrusted !== true) return;
        const raw = String(retry.value).trim();
        if (!raw || !Number.isFinite(Number(raw))) return;
        const next = minutes(raw);
        if (event.type !== 'input') retry.value = String(next);
        save({imageRetryMinutes:next}, true).catch(() => {});
      };
      for (const type of ['input','change','blur']) retry.addEventListener(type, commit);
      retry.addEventListener('keydown', event => {
        if (event.key !== 'Enter') return;
        event.preventDefault(); commit(event); retry.blur();
      });
    }
    paint();
  }
  globalThis.ArmktDemoImageSettings = {
    ready,
    current:() => value ? {...value} : null,
    read:async () => {
      await ready;
      for (;;) {
        const pending = lastWrite;
        await pending;
        if (pending === lastWrite) return {...value};
      }
    }
  };
  chrome.storage.onChanged?.addListener((changes, area) => {
    const incoming = changes[KEY]?.newValue;
    if (area !== 'local' || pendingJobs || !value || incoming?.version !== 1 || typeof incoming.requireImage !== 'boolean') return;
    value = normalize(incoming); mirror();
    statusText = 'Cài đặt được lưu riêng trên hồ sơ Chrome này.'; paint();
  });
  bind();
  new MutationObserver(bind).observe(document.documentElement, {childList:true, subtree:true});
})();
