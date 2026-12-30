/* 2.9.8: TIỆN ÍCH CHẠY MÃ CŨ — so mã bản dựng đang chạy (globalThis.ARMKT_BUILD_ID, nạp từ js/build_stamp.js lúc nền khởi động)
 * với build-id.txt trên đĩa (đọc lại mỗi lần, cache:'no-store'). Lệch = tệp tiện ích đã được thay nhưng trình duyệt chưa nạp lại.
 * Khi lệch: chờ tem trên đĩa đứng yên ≥ 60 giây (tránh lúc đang chép dở) → chỉ tải lại khi RẢNH (không chạy / chuẩn bị chiến dịch,
 * không quét, không còn việc chờ — dùng đúng bộ kiểm tra của luồng TẢI LẠI TIỆN ÍCH), lưu trạng thái qua prepareToolReload()
 * (đường lưu của Tool) → chrome.runtime.reload(). Tối đa 1 lần / 10 phút; tải lại 2 lần liên tiếp vẫn lệch thì thôi, chỉ báo về máy chủ.
 * Sau khi bản mới chạy: tải lại (F5) các thẻ Facebook để bỏ content script cũ. Không lấy / trả khách, không đụng biên nhận. */
(() => {
  'use strict';
  if (globalThis.ArmktBuildCheck) return;
  const KEY = 'armkt_build_check_v1', ALARM = 'armkt_build_check_v1', RE = /^[a-f0-9]{12}$/;
  const PERIOD = 5 * 60000, MIN_GAP = 10 * 60000, STABLE = 60000, MAX_FAIL = 2, RETRY = 60000, START_DELAY = 20000;
  const FB_URLS = ['https://*.facebook.com/*', 'https://facebook.com/*'];
  const mem = RE.test(String(globalThis.ARMKT_BUILD_ID || '')) ? String(globalThis.ARMKT_BUILD_ID) : '';
  let disk = '', st = null, flight = null, timer = null, debounce = null, lastCheck = 0;
  /* 3.0.1: trình duyệt VỪA khởi động hồ sơ (runtime.onStartup) → không có ai đang chép tệp dở: chỉ chờ tem đứng yên 10 giây
   * thay vì 60 giây, để tải lại TRƯỚC khi chiến dịch / tải danh sách PAGE bắt đầu (lúc đó thành bận, phải chờ rất lâu). */
  let bootAt = 0;
  const stableMs = () => (bootAt && now() - bootAt < 180000 ? 10000 : STABLE);
  const now = () => Date.now();
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  async function load() {
    if (st) return st;
    try { const v = (await chrome.storage.local.get(KEY))?.[KEY]; st = v && typeof v === 'object' ? v : {}; } catch (_) { st = {}; }
    return st;
  }
  async function save() { try { await chrome.storage.local.set({ [KEY]: st }); } catch (_) {} }
  async function readDisk() {
    try {
      const r = await fetch(chrome.runtime.getURL('build-id.txt'), { cache: 'no-store' });
      if (!r.ok) return '';
      const t = String(await r.text()).trim();
      return RE.test(t) ? t : '';
    } catch (_) { return ''; }
  }
  /* Bận = đúng điều kiện luồng TẢI LẠI TIỆN ÍCH coi là bận (chiến dịch chạy / chuẩn bị, quét, phục hồi, đẩy khách dở, thẻ đang gửi...). */
  async function busy() {
    const gate = globalThis.ArmktAddonReloadGate;
    if (!gate || typeof gate.inspect !== 'function') return true;
    try { await gate.ready; } catch (_) {}
    if (typeof gate.held === 'function' && gate.held()) return true; // Tool đang tải lại tiện ích
    try { return !!(await gate.inspect('')); } catch (_) { return true; }
  }
  async function persist() {
    const engine = globalThis.__armktLoginRecoveryEngine;
    try { await engine?.ready; } catch (_) {}
    if (typeof engine?.prepareToolReload !== 'function') return false;
    const end = now() + 35000;
    for (;;) {
      let s = null; try { s = await engine.prepareToolReload(); } catch (_) {}
      if (s?.ready === true) return true;
      if (now() >= end) return false;
      await sleep(250);
    }
  }
  function schedule(ms) {
    clearTimeout(timer);
    timer = setTimeout(() => { timer = null; check('timer').catch(() => {}); }, Math.max(1000, Math.min(ms, 15 * 60000)));
  }
  async function reloadTabs() {
    await sleep(3000); // để luồng "vừa cập nhật" (extension-lifecycle) chạy xong trước
    const gate = globalThis.ArmktAddonReloadGate;
    try { await gate?.ready; } catch (_) {}
    if (gate?.held?.()) return 0; // luồng TẢI LẠI TIỆN ÍCH của Tool tự lo thẻ
    let tabs = [];
    try { tabs = await chrome.tabs.query({ url: FB_URLS }); } catch (_) {}
    let n = 0;
    for (const t of tabs || []) {
      if (!Number.isInteger(t?.id) || t.discarded) continue; // thẻ ngủ chạy content script mới khi mở lại
      if (/[?&]armkt_(reload|tidy)=/.test(String(t.pendingUrl || t.url || ''))) continue;
      try { await chrome.tabs.reload(t.id); n++; } catch (_) {}
    }
    return n;
  }
  function fail(d) {
    st.fails = Math.max(0, Number(st.fails) || 0) + 1;
    if (st.fails >= MAX_FAIL) { st.gave_up = true; st.gave_up_disk = d; }
  }
  /* Lần chạy đầu sau khi tự tải lại: bản mới đã nạp → F5 thẻ Facebook; vẫn bản cũ → tính 1 lần thất bại. */
  async function afterStart() {
    await load();
    /* 2.1.0: vừa tự cài bản Firefox mới lúc rảnh → F5 thẻ Facebook như tải lại mã cũ; vẫn bản cũ thì để lần sau thử lại. */
    const fx = st.fx_reload;
    if (fx && typeof fx === 'object') {
      st.fx_reload = null;
      if (VRE.test(VER) && cmpVer(VER, fx.from) > 0) { await updSet(null); st.fx_updated = { from: fx.from, to: VER, at: now() }; await save(); st.tabs_reloaded = await reloadTabs(); }
      await save();
    }
    const d = await readDisk(); if (d) disk = d; // báo về máy chủ ngay từ lần hỏi lệnh đầu
    const p = st.pending;
    if (!p || typeof p !== 'object') return;
    st.pending = null;
    if (mem && (mem === p.to || (d && mem === d))) {
      st.fails = 0; st.gave_up = false; st.reloaded = { build: mem, at: now() };
      await save();
      st.tabs_reloaded = await reloadTabs();
      await save();
    } else {
      fail(d || String(p.to || ''));
      await save();
    }
  }
  /* 2.1.0 (tiện ích): FIREFOX TỰ CẬP NHẬT — manifest có gecko.update_url (https://autormkt.com/firefox-updates.php) → Firefox
   * tự tìm XPI mới đã tải lên máy chủ (≈ mỗi ngày; 2.1.2: tiện ích tự hỏi thêm mỗi 1 giờ — fxPeriodicCheck). Có listener onUpdateAvailable nên Firefox KHÔNG cài ngay giữa chiến dịch:
   * ghi bản chờ cài, chỉ cài (runtime.reload) lúc RẢNH — cùng bộ kiểm tra bận + lưu trạng thái Tool như tải lại mã cũ ở trên.
   * TẢI LẠI TIỆN ÍCH gọi firefoxUpdateCheck() trước khi tải lại để lên bản mới ngay. Chrome (thư mục giải nén): không chạy. */
  const RT = globalThis.browser?.runtime || chrome.runtime;
  const FX = (() => { try { return typeof RT?.requestUpdateCheck === 'function' && !!chrome.runtime.getManifest()?.browser_specific_settings?.gecko?.update_url; } catch (_) { return false; } })();
  const VER = (() => { try { return String(chrome.runtime.getManifest()?.version || ''); } catch (_) { return ''; } })();
  const UPD_KEY = 'armkt_fx_update_v1', VRE = /^\d{1,5}(?:\.\d{1,5}){1,3}$/;
  /* 2.1.2 (tiện ích): Firefox chỉ tự hỏi bản mới ≈ 24 giờ / lần → tiện ích tự hỏi (runtime.requestUpdateCheck) mỗi 1 giờ.
   * Có bản mới: Firefox tải XPI về rồi báo onUpdateAvailable → ghi bản chờ cài → chỉ cài lúc RẢNH (applyUpdate). Mốc lần hỏi lưu
   * trong storage (qua tiện ích ngủ / khởi động lại). Chrome (thư mục giải nén): FX = false, không chạy. */
  const FX_EVERY = 3600000;
  let fxAsking = false;
  async function fxPeriodicCheck() {
    if (!FX || fxAsking) return;
    await load();
    const last = Number(st.fx_checked_at || 0), gap = now() - last;
    if (last && gap >= 0 && gap < FX_EVERY) return;
    fxAsking = true;
    st.fx_checked_at = now(); await save();
    try { await Promise.race([RT.requestUpdateCheck(), sleep(15000)]); } catch (_) {} finally { fxAsking = false; }
  }
  let updWaiters = [];
  function cmpVer(a, b) {
    const x = String(a || '').split('.').map(n => parseInt(n, 10) || 0), y = String(b || '').split('.').map(n => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0 ? 1 : -1; }
    return 0;
  }
  async function updGet() { try { const v = (await chrome.storage.local.get(UPD_KEY))?.[UPD_KEY]; return v && typeof v === 'object' ? v : null; } catch (_) { return null; } }
  async function updSet(v) { try { if (v) await chrome.storage.local.set({ [UPD_KEY]: v }); else await chrome.storage.local.remove(UPD_KEY); } catch (_) {} }
  if (FX) {
    try {
      RT.onUpdateAvailable.addListener(d => {
        const v = String(d?.version || '');
        updGet().then(old => updSet({ version: v, from: VER, at: now(), tried_at: Number(old?.tried_at) || 0, tries: Number(old?.tries) || 0 })).catch(() => {}).finally(() => {
          const w = updWaiters; updWaiters = []; w.forEach(f => { try { f(v); } catch (_) {} });
          schedule(START_DELAY);
        });
      });
    } catch (_) {}
  }
  /* Có bản chờ cài: chỉ cài lúc RẢNH, tối đa 1 lần / 10 phút; 3 lần vẫn chưa lên bản thì giãn ra 6 giờ (không tải lại liên tục). */
  async function applyUpdate(u) {
    const tries = Math.max(0, Number(u.tries) || 0), gapNeed = tries >= 3 ? 6 * 3600000 : MIN_GAP;
    const gap = now() - Number(u.tried_at || 0);
    if (gap >= 0 && gap < gapNeed) { schedule(gapNeed - gap + 1000); return { state: 'update_throttled' }; }
    if (await busy()) { schedule(RETRY); return { state: 'update_deferred' }; }
    if (!(await persist())) { schedule(RETRY); return { state: 'update_deferred' }; }
    if (await busy()) { schedule(RETRY); return { state: 'update_deferred' }; }
    await updSet({ ...u, tried_at: now(), tries: tries + 1 });
    st.fx_reload = { from: VER, to: String(u.version || ''), at: now() }; await save();
    await chrome.storage.local.set({armkt_planned_reload_v1:{at:Date.now()}}).catch(()=>{}); // 2.6.8: tải lại có chủ đích (Chẩn đoán bỏ qua)
    try { chrome.runtime.reload(); } catch (_) { st.fx_reload = null; await save(); return { state: 'reload_error' }; }
    return { state: 'updating' };
  }
  /* TẢI LẠI TIỆN ÍCH (mã tải lại từ Tool / web): hỏi Firefox có bản mới không (≤ 6 giây); có thì chờ Firefox tải xong
   * (onUpdateAvailable, ≤ 10 giây) để runtime.reload() ngay sau đó lên bản mới. Không có / Firefox từ chối → tải lại như cũ. */
  async function firefoxUpdateCheck(checkMs = 6000, waitMs = 10000) {
    if (!FX) return { status: 'unsupported', version: VER };
    let res = null;
    try { res = await Promise.race([RT.requestUpdateCheck(), sleep(checkMs).then(() => null)]); } catch (_) {}
    const status = String((Array.isArray(res) ? res[0] : res?.status) || 'timeout');
    if (status !== 'update_available') return { status, version: VER };
    const pending = await updGet();
    if (pending && VRE.test(String(pending.version || '')) && cmpVer(pending.version, VER) > 0) return { status: 'ready', version: String(pending.version) };
    const v = await Promise.race([new Promise(r => updWaiters.push(r)), sleep(waitMs).then(() => '')]);
    return { status: v ? 'ready' : 'downloading', version: v || String((Array.isArray(res) ? res[1]?.version : res?.version) || '') };
  }
  async function run() {
    await load();
    lastCheck = now();
    if (FX) {
      const u = await updGet();
      if (u && VRE.test(String(u.version || '')) && cmpVer(u.version, VER) > 0) return applyUpdate(u);
      if (u) await updSet(null); // đã lên bản đó (hoặc bản ghi hỏng)
    }
    if (!mem) return { state: 'no_stamp' };
    const d = await readDisk();
    if (!d) return { state: 'no_disk' };
    disk = d;
    if (d === mem) {
      if (st.seen || st.gave_up || st.fails) { st.seen = null; st.gave_up = false; st.fails = 0; await save(); }
      return { state: 'current' };
    }
    if (st.gave_up && st.gave_up_disk === d) return { state: 'gave_up' };
    if (st.gave_up) { st.gave_up = false; st.fails = 0; } // tệp trên đĩa lại đổi → thử lại từ đầu
    if (!st.seen || st.seen.disk !== d || st.seen.mem !== mem) {
      st.seen = { disk: d, mem, at: now() }; await save(); schedule(stableMs() + 1000);
      return { state: 'seen' };
    }
    if (now() - Number(st.seen.at || 0) < stableMs()) { schedule(Number(st.seen.at) + stableMs() - now() + 1000); return { state: 'settling' }; }
    const gap = now() - Number(st.last_reload_ts || 0);
    if (gap >= 0 && gap < MIN_GAP) { schedule(MIN_GAP - gap + 1000); return { state: 'throttled' }; }
    if (await busy()) { st.deferred_ts = now(); await save(); schedule(RETRY); return { state: 'deferred' }; }
    if (!(await persist())) { st.deferred_ts = now(); await save(); schedule(RETRY); return { state: 'deferred' }; }
    if (await busy()) { st.deferred_ts = now(); await save(); schedule(RETRY); return { state: 'deferred' }; }
    st.last_reload_ts = now(); st.pending = { from: mem, to: d, at: now() }; st.seen = null;
    await save();
    await chrome.storage.local.set({armkt_planned_reload_v1:{at:Date.now()}}).catch(()=>{}); // 2.6.8
    try { chrome.runtime.reload(); } catch (_) { st.pending = null; fail(d); await save(); return { state: 'reload_error' }; }
    return { state: 'reloading' };
  }
  function check(reason) {
    if (flight) return flight;
    flight = run().catch(() => ({ state: 'error' })).finally(() => { flight = null; });
    return flight;
  }
  const started = (async () => { try { await afterStart(); } catch (_) {} })();
  setTimeout(() => { started.then(() => check('start')).then(() => fxPeriodicCheck()).catch(() => {}); }, START_DELAY);
  try {
    chrome.alarms.onAlarm.addListener(a => {
      if (a?.name !== ALARM) return;
      started.then(() => { if ((st && st.seen) || now() - lastCheck >= PERIOD) check('alarm'); }).catch(() => {});
      started.then(() => fxPeriodicCheck()).catch(() => {});
    });
    chrome.alarms.create(ALARM, { periodInMinutes: 1 });
  } catch (_) {}
  try { chrome.runtime.onStartup?.addListener(() => { bootAt = now(); started.then(() => check('startup')).catch(() => {}); }); } catch (_) {}
  /* Hồ sơ / thẻ Facebook vừa mở xong → kiểm tra (gộp trong 10 giây, cách lần trước ≥ 30 giây). */
  try {
    chrome.tabs.onUpdated.addListener((id, info, tab) => {
      if (info?.status !== 'complete' || !/^https:\/\/([^/]+\.)?facebook\.com\//i.test(String(tab?.url || ''))) return;
      clearTimeout(debounce);
      debounce = setTimeout(() => { if (now() - lastCheck >= 30000) started.then(() => check('tab')).catch(() => {}); }, 10000);
    });
  } catch (_) {}
  globalThis.ArmktBuildCheck = {
    check, started, firefoxUpdateCheck,
    /* Gửi kèm addon_control_poll: bản đang chạy, bản trên đĩa (rỗng = chưa đọc được), số lần tải lại không ăn. */
    report: () => ({ build: mem, disk, kind: String(globalThis.ARMKT_BUILD_KIND || ''), fails: Math.max(0, Number(st?.fails) || 0), gave_up: !!st?.gave_up }),
  };
})();
