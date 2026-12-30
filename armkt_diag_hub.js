/* 2.3.1: + mã yêu cầu, tên lệnh, mất mạng, nội dung máy chủ trả về, chuỗi gọi hàm, việc đang làm (đọc là biết lỗi do đâu).
 * 2.2.9: CHẨN ĐOÁN TIỆN ÍCH — chỉ gửi về máy chủ AutoRMKT (autormkt.com), KHÔNG hiện cho khách, không ghi tệp.
 * - Nơi giữ hàng đợi: phần chạy nền (worker Chrome / trang nền Firefox) — 1 nơi ghi duy nhất, chrome.storage.local
 *   (giữ khi worker ngủ / tab tải lại). Trang Facebook gửi từng dòng sang bằng chrome.runtime.sendMessage.
 * - Ghi: lỗi JS của tiện ích (không ghi lỗi của Facebook), gọi máy chủ AutoRMKT lỗi (mất mạng / 401 / 403 / 429 / 5xx),
 *   hộp báo lỗi hiện cho khách, quét / gửi bị dừng, trang đơ ≥ 1,5 giây (kèm việc đang làm + mức bộ nhớ tab; số giây ở trường ms để cùng kiểu đơ ra cùng MÃ LỖI), bộ nhớ tab cao,
 *   trang tải lại khi đang quét / gửi, phần chạy nền khởi động lại khi đang làm việc.
 * - Cùng loại + cùng nội dung trong 5 phút → 1 dòng có số lần (lần đơ thì mỗi lần 1 dòng). Tối đa 200 dòng chờ.
 * - Gửi kèm lệnh status ở autormkt.com (commerce-license.js) tối đa 40 dòng / lượt; máy chủ trả diag_saved mới xóa.
 * - Che giá trị sau token / bearer / grant / password; bỏ phần ?… của đường dẫn; dãy số dài (UID / PAGE) chỉ giữ 4 số cuối.
 * Tên toàn cục __armktDiagHub (không đụng __armktDiag của CHẨN ĐOÁN QUÉT gửi web làm việc). */
(function () {
  'use strict';
  const G = globalThis;
  if (G.__armktDiagHub) return;
  const EXT = (() => { try { return chrome.runtime.getURL(''); } catch (_) { return ''; } })();
  const IS_HUB = typeof location !== 'undefined' && /^(chrome|moz)-extension:$/.test(location.protocol);
  const KEY = 'armkt_diag_queue_v1', MAX = 200, SEND_MAX = 40, SEND_BYTES = 6000, DEDUP_MS = 300000;
  const KINDS = ['crash', 'lag', 'net', 'server', 'alert', 'scan', 'reload', 'worker', 'mem'];
  const MSG = 'armkt_diag_v1';

  function clean(text) {
    let s = String(text == null ? '' : text).replace(/[\r\n\t]+/g, ' ');
    s = s.replace(/(bearer|token|grant|password|authorization|alert_key|mật khẩu)(\s*[:=]\s*|\s+)[^\s,;]+/gi, '$1$2***');
    s = s.replace(/(https?:\/\/[^\s?#"']+)[?#][^\s"']*/g, '$1');
    s = s.replace(/\b\d{9,}\b/g, m => '…' + m.slice(-4));
    s = s.replace(/\s{2,}/g, ' ').trim();
    return (s || '(không có nội dung)').slice(0, 300);
  }

  /* ---------- Hàng đợi (chỉ ở phần chạy nền) ---------- */
  let chain = Promise.resolve();
  const serial = fn => (chain = chain.then(fn, fn));
  const load = async () => { try { const r = await chrome.storage.local.get(KEY); return Array.isArray(r && r[KEY]) ? r[KEY] : []; } catch (_) { return []; } };
  const save = async q => { try { await chrome.storage.local.set({ [KEY]: q }); } catch (_) {} };

  function hubNote(ev) {
    return serial(async () => {
      if (!ev || KINDS.indexOf(ev.k) < 0) return;
      const q = await load(); const now = Date.now();
      if (ev.k !== 'lag') {
        /* 2.3.1: so nội dung bỏ phần [yc:MÃ YÊU CẦU] (mỗi lần gọi 1 mã) — giữ mã mới nhất để Chẩn đoán lỗi tra. */
        const base = m => String(m || '').replace(/\s*\[yc:[a-z0-9]+\]/g, '');
        const same = q.find(x => x.k === ev.k && base(x.msg) === base(ev.msg) && now - (x.at || 0) < DEDUP_MS);
        if (same) { same.n = (same.n || 1) + 1; same.msg = ev.msg; await save(q); return; }
      }
      q.push({ id: now.toString(36) + Math.random().toString(36).slice(2, 7), at: now, t: Math.floor(now / 1000), k: ev.k, n: 1, sentN: 0,
        ms: Math.max(0, Math.min(600000, Math.round(+ev.ms || 0))), cpu: -1, msg: ev.msg, ...(Array.isArray(ev.c) && ev.c.length ? { c: ev.c.slice(-10) } : {}) });
      while (q.length > MAX) q.shift();
      await save(q);
    });
  }
  function hubTake() {
    return serial(async () => {
      const q = await load(); const ev = [], ids = [];
      /* 2.4.1 (test khách N2): giới hạn cả số byte — 40 lỗi dài (~17 KB) vượt giới hạn 16 KB của cổng khách → lệnh kiểm quyền bị từ chối 413
         và gửi lại mãi đúng gói đó. Phần còn lại gửi ở lần kiểm quyền sau. */
      let bytes = 0; const enc = typeof TextEncoder === 'function' ? new TextEncoder() : null;
      for (const x of q) {
        if (x.sentN === x.n) continue; if (ev.length >= SEND_MAX) break;
        const item = { t: x.t, k: x.k, n: x.n, ms: x.ms, cpu: x.cpu, msg: x.msg, ...(x.c ? { c: x.c } : {}) }; const s = JSON.stringify(item); const b = (enc ? enc.encode(s).length : s.length * 3) + 1;
        if (ev.length && bytes + b > SEND_BYTES) break;
        bytes += b; ev.push(item); ids.push([x.id, x.n]);
      }
      return { ev, ids };
    });
  }
  function hubAck(ids) {
    return serial(async () => {
      if (!Array.isArray(ids) || !ids.length) return;
      const q = await load(); const map = new Map(ids); const now = Date.now();
      for (const x of q) if (map.has(x.id)) x.sentN = map.get(x.id);
      // Đã gửi đủ và quá cửa sổ gộp 5 phút thì bỏ khỏi máy.
      await save(q.filter(x => !(x.sentN === x.n && now - (x.at || 0) > DEDUP_MS)));
    });
  }
  const hubPending = () => load().then(q => q.filter(x => x.sentN !== x.n).length);

  /* ---------- API dùng chung (trang Facebook gửi sang phần chạy nền) ---------- */
  function send(op, data) {
    return new Promise(res => {
      try { chrome.runtime.sendMessage({ action: MSG, op, data }, r => { void chrome.runtime.lastError; res(r); }); } catch (_) { res(null); }
    });
  }
  /* 3.2.4: kèm khoảng 10 nút của TIỆN ÍCH vừa bấm trước khi lỗi. Không ghi thao tác trên Facebook; chỉ ghi tên nút có trong LABELS hoặc mã nút (id)
   * trong mã nguồn, chữ khác (tên khách, tên PAGE…) ghi "(mục)". */
  const CKEY = 'armkt_diag_clicks', OWN = '#myModalABC,[id^="armkt"],[class*="armkt"]';
  const LABELS = /^(QUÉT|QUÉT TIẾP|DỪNG|DỪNG QUÉT|TẠM DỪNG|TIẾP TỤC|GỬI NGAY|GỬI TIN NHẮN|GỬI RANDOM|QUÉT RANDOM|QUAY LẠI|TRẢ VỀ KHO|LẤY KHÁCH CHƯA GỬI|ĐẨY LÊN SERVER|TẢI LẠI TỪ SERVER|THỬ LẠI|THỬ LẠI NGAY|DỪNG KHÔI PHỤC|KHỚP|ĐÓNG|HỦY|ĐỒNG Ý|XÁC NHẬN|ĐÃ HIỂU|SÁNG|TỐI|TỰ ĐỘNG|ẨN TIỆN ÍCH|CÀI ĐẶT MẬT KHẨU|ĐỔI TÊN|THỬ LẠI ĐĂNG NHẬP|DỪNG ĐĂNG NHẬP|TIẾP TỤC GỬI|TẠM DỪNG GỬI TIN|GỬI CHIẾN DỊCH MỚI)$/i;
  let clicks = [];
  const lastClicks = () => { const now = Date.now(); return clicks.filter(x => now - x[1] < 600000).map(x => [x[0], Math.round((now - x[1]) / 1000)]); };
  if (!IS_HUB) {
    try { const c = JSON.parse(sessionStorage.getItem(CKEY) || '[]'); if (Array.isArray(c)) clicks = c.filter(Array.isArray); } catch (_) {}
    G.addEventListener('click', e => {
      try {
        const b = e.isTrusted && e.target && e.target.closest && e.target.closest('button,a[href],select,summary,[role="button"],input[type="checkbox"],input[type="radio"]');
        const own = b && b.closest(OWN);
        if (!own || own === document.body || own === document.documentElement) return;
        const t = String(b.textContent || '').replace('Loading...', '').replace(/\s+/g, ' ').replace(/[!.…]+ *$/, '').trim();
        clicks = clicks.concat([[LABELS.test(t) ? t : (String(b.id || '').replace(/\d{4,}/g, '#').slice(0, 60) || '(mục)'), Date.now()]]).slice(-10);
        sessionStorage.setItem(CKEY, JSON.stringify(clicks));
      } catch (_) {}
    }, true);
  }
  function note(kind, msg, ms) {
    try {
      const ev = { k: String(kind), msg: clean(msg), ms: +ms || 0, c: lastClicks() };
      if (IS_HUB) hubNote(ev); else send('note', ev);
    } catch (_) {}
  }
  const take = () => IS_HUB ? hubTake() : send('take').then(r => (r && Array.isArray(r.ev) ? r : { ev: [], ids: [] }));
  const ack = ids => IS_HUB ? hubAck(ids) : send('ack', ids);
  G.__armktDiagHub = { note, take, ack, clean };

  /* 2.3.1: chuỗi gọi hàm (tối đa 3 dòng trong tiện ích, bỏ dòng đầu đã ghi) + việc trang đang làm (quét / gửi) để đọc là biết lỗi ở đâu. */
  const frames = (stack, skip) => { try { const all = (String(stack || '').match(/(?:chrome|moz)-extension:\/\/[^/]+\/([^\s):]+:\d+)/g) || []).map(x => x.replace(/^(?:chrome|moz)-extension:\/\/[^/]+\//, ''));
    const list = all.slice(skip || 0, (skip || 0) + 3); return list.length ? ' ← ' + list.join(' ← ') : ''; } catch (_) { return ''; } };
  const doing = () => { try { const w = typeof busyWhat === 'function' ? busyWhat() : ''; return w ? ' · đang ' + w : ''; } catch (_) { return ''; } };
  /* ---------- Lỗi JS của tiện ích ---------- */
  const fromExt = s => !!EXT && typeof s === 'string' && s.indexOf(EXT) >= 0;
  const shortFile = s => String(s || '').replace(EXT, '').slice(0, 80);
  try {
    G.addEventListener('error', e => {
      try {
        if (!e || (!IS_HUB && !fromExt(e.filename) && !fromExt(e.error && e.error.stack))) return;
        note('crash', (e.message || (e.error && e.error.message) || 'Lỗi JS') + ' @ ' + shortFile(e.filename) + ':' + (e.lineno || 0) + ':' + (e.colno || 0) + frames(e.error && e.error.stack, 1) + doing());
      } catch (_) {}
    }, true);
    G.addEventListener('unhandledrejection', e => {
      try {
        const r = e && e.reason; const stack = r && r.stack ? String(r.stack) : '';
        if (!IS_HUB && !fromExt(stack)) return;
        const where = (stack.match(/(?:chrome|moz)-extension:\/\/[^/]+\/([^\s):]+:\d+)/) || [])[1] || '';
        note('crash', 'Promise lỗi: ' + (r && r.message ? r.message : String(r)) + (where ? ' @ ' + where : '') + frames(stack, 1) + doing());
      } catch (_) {}
    });
  } catch (_) {}

  /* ---------- Gọi máy chủ AutoRMKT lỗi (không ghi request của Facebook) ---------- */
  /* 2.3.1: mỗi lệnh POST tới máy chủ AutoRMKT gắn MÃ YÊU CẦU (?_rid=…, không đổi nội dung gửi, không thêm header nên không phát sinh
   * preflight CORS). Máy chủ ghi mã + giờ nhận + thời gian xử lý; Chẩn đoán lỗi tra mã để biết máy chủ có nhận không / chậm ở bước nào /
   * hay nghẽn ở mạng · Cloudflare. Dòng lỗi ghi thêm tên lệnh (request_type), máy đang mất mạng, nội dung máy chủ trả về
   * (mã lỗi riêng như LICENSE_EXPIRED; trang lỗi 52x của Cloudflare) và việc trang đang làm. */
  const OUR = /(^|\.)autormkt\.(com|click)$/i;
  const ridNew = () => { let r = ''; for (let i = 0; i < 8; i++) r += '0123456789abcdefghijklmnopqrstuvwxyz'[Math.floor(Math.random() * 36)]; return r; };
  const reqType = body => { try {
      if (!body) return '';
      if (typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams) return body.get('request_type') || body.get('action') || '';
      if (typeof FormData !== 'undefined' && body instanceof FormData) return String(body.get('request_type') || body.get('action') || '');
      if (typeof body === 'string') { const m = body.match(/(?:^|&)request_type=([a-z0-9_]{1,60})/i) || body.match(/"request_type"\s*:\s*"([a-z0-9_]{1,60})"/i) || body.match(/"action"\s*:\s*"([a-z0-9_]{1,60})"/i); return m ? m[1] : ''; }
    } catch (_) {} return ''; };
  const offline = () => { try { return typeof navigator !== 'undefined' && navigator.onLine === false ? ' · máy đang mất mạng' : ''; } catch (_) { return ''; } };
  const bodyHint = text => { try {
      const t = String(text || '');
      const cf = t.match(/error code:\s*(5\d\d)/i);
      if (cf) return ' · Cloudflare error code ' + cf[1];
      try { const j = JSON.parse(t); const code = j && (j.error || j.code || j.reason); const msg = j && (j.message || j.msg);
        if (code || msg) return ' · ' + [code, msg].filter(Boolean).join(': ').slice(0, 140); } catch (_) {}
      if (/cloudflare/i.test(t) && /<title>/i.test(t)) { const ti = t.match(/<title>([^<]{1,100})<\/title>/i); return ' · Cloudflare: ' + (ti ? ti[1].trim() : 'trang lỗi'); }
      const plain = t.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      return plain ? ' · ' + plain.slice(0, 120) : '';
    } catch (_) { return ''; } };
  try {
    const orig = G.fetch;
    if (typeof orig === 'function') {
      G.fetch = function (input, init) {
        let url = ''; try { url = typeof input === 'string' ? input : (input && input.url) || String(input || ''); } catch (_) {}
        let host = '', path = ''; try { const u = new URL(url, typeof location !== 'undefined' ? location.href : undefined); host = u.hostname; path = u.pathname + (u.searchParams.get('action') ? ' action=' + u.searchParams.get('action') : ''); } catch (_) {}
        if (!OUR.test(host)) return orig.apply(G, arguments);
        let args = arguments, rid = '';
        try {
          const method = String((init && init.method) || (input && typeof input === 'object' && input.method) || 'GET').toUpperCase();
          if (method === 'POST' && (typeof input === 'string' || (typeof URL !== 'undefined' && input instanceof URL))) {
            const u = new URL(String(input), typeof location !== 'undefined' ? location.href : undefined);
            rid = ridNew(); u.searchParams.set('_rid', rid);
            args = [u.href].concat(Array.prototype.slice.call(arguments, 1));
          }
        } catch (_) { args = arguments; rid = ''; }
        const rt = reqType(init && init.body);
        const label = host + path + (rid ? ' [yc:' + rid + ']' : '') + (rt ? ' ' + rt : '');
        const p = orig.apply(G, args);
        return p.then(r => {
          try {
            const st = r && r.status;
            if (st >= 500 || st === 401 || st === 403 || st === 429) {
              const head = label + ' → HTTP ' + st;
              r.clone().text().then(t => note('server', head + bodyHint(t) + doing()), () => note('server', head + doing()));
            }
          } catch (_) {}
          return r;
        }, err => {
          /* 2.6.7: lượt cấp phép còn được thử lại (commerce-license.js) → không ghi lần lỗi này; hết lượt thử mới ghi 1 dòng. */
          if (init && init.armktDiagQuiet === true) { try { if (rid && err && typeof err === 'object') err.armktRid = rid; } catch (_) {} throw err; }
          try { note('net', label + ' → ' + (err && err.name === 'AbortError' ? 'hết thời gian chờ (huỷ sau 15 giây)' : (err && err.message ? err.message : String(err))) + offline() + doing()); } catch (_) {}
          throw err;
        });
      };
    }
  } catch (_) {}

  if (IS_HUB) {
    /* Trang Facebook gửi sang. Chỉ trả lời đúng lệnh của mình, không đụng các lệnh khác. */
    try {
      chrome.runtime.onMessage.addListener((m, sender, reply) => {
        if (!m || m.action !== MSG || sender.id !== chrome.runtime.id) return false;
        if (m.op === 'note') { hubNote(m.data); return false; }
        if (m.op === 'take') { hubTake().then(r => reply(r), () => reply({ ev: [], ids: [] })); return true; }
        if (m.op === 'ack') { hubAck(m.data).then(() => reply({ ok: true }), () => reply({ ok: false })); return true; }
        return false;
      });
    } catch (_) {}
    /* Còn dòng chưa gửi mà chưa có lệnh status nào → 10 phút tự gửi 1 lần. */
    try {
      chrome.alarms.get('armkt_diag_flush', a => { void chrome.runtime.lastError; if (!a) chrome.alarms.create('armkt_diag_flush', { periodInMinutes: 10 }); });
      chrome.alarms.onAlarm.addListener(a => {
        if (!a || a.name !== 'armkt_diag_flush') return;
        hubPending().then(n => { if (n > 0 && G.ArmktCommerce && typeof G.ArmktCommerce.api === 'function') G.ArmktCommerce.api('status').catch(() => {}); });
      });
    } catch (_) {}
    /* Phần chạy nền khởi động lại trong lúc trang đang quét / gửi (trang báo "đang chạy" < 90 giây trước). */
    try {
      /* 2.6.8: tiện ích tự tải lại có chủ đích (lệnh tải lại của Tool / web, tự lên mã mới) ghi armkt_planned_reload_v1 ngay trước
         chrome.runtime.reload() → không phải lỗi, không ghi. */
      chrome.storage.local.get(['armkt_diag_busy_v1', 'armkt_planned_reload_v1']).then(r => {
        const b = r && r.armkt_diag_busy_v1, pl = r && r.armkt_planned_reload_v1;
        if (pl) chrome.storage.local.remove('armkt_planned_reload_v1').catch(() => {});
        if (pl && Date.now() - (pl.at || 0) < 90000) return;
        if (b && Date.now() - (b.at || 0) < 90000) note('worker', 'Phần chạy nền tiện ích khởi động lại khi đang ' + (b.what || 'làm việc'));
      }).catch(() => {});
    } catch (_) {}
    return;
  }

  /* ---------- Trên trang Facebook ---------- */
  function busyWhat() {
    try {
      if (document.getElementById('fchat_ai_scan')?.value === '1') return 'quét khách';
      if (document.getElementById('fchat_ai_sending')?.value === '1') return 'gửi tin';
    } catch (_) {}
    return '';
  }
  const heapMb = () => { try { return performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : -1; } catch (_) { return -1; } };

  /* Trang tải lại khi đang quét / gửi. */
  try {
    const prev = JSON.parse(sessionStorage.getItem('armkt_diag_busy') || 'null');
    const nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
    if (prev && Date.now() - prev.at < 60000) note('reload', 'Trang Facebook ' + (nav && nav.type === 'reload' ? 'tải lại' : 'chuyển trang') + ' khi đang ' + prev.what);
  } catch (_) {}

  /* Đo đơ: nhịp 0,5 giây khi tab đang hiện; đến trễ ≥ 1,5 giây = trang bị khoá. */
  let last = Date.now(), memNoteAt = 0, busySeen = 0, wasVis = false;
  setInterval(() => {
    const now = Date.now(), gap = now - last; last = now;
    let what = busyWhat();
    try {
      if (what) { if (now - busySeen > 20000) { busySeen = now; sessionStorage.setItem('armkt_diag_busy', JSON.stringify({ at: now, what })); try { chrome.storage.local.set({ armkt_diag_busy_v1: { at: now, what } }); } catch (_) {} } }
      else if (busySeen) { busySeen = 0; sessionStorage.removeItem('armkt_diag_busy'); }
    } catch (_) {}
    /* Tab ở nền bị trình duyệt bóp timer → chỉ tính đơ khi cả lần trước lẫn lần này tab đều đang hiện. */
    const vis = document.visibilityState === 'visible', both = vis && wasVis; wasVis = vis;
    if (!both) return;
    const mb = heapMb(), gb = mb >= 1024 ? ' · bộ nhớ tab trên ' + String(Math.floor(mb / 512) / 2).replace('.', ',') + ' GB' : '';
    /* Nội dung không chứa số giây / số MB chính xác để cùng một kiểu đơ ra cùng MÃ LỖI; thời gian đơ nằm ở trường ms. */
    if (gap >= 2000 && gap <= 600000) note('lag', 'Trang Facebook đơ · ' + (what ? 'đang ' + what : 'không chạy việc') + gb, gap - 500);
    if (mb >= 1536 && now - memNoteAt > 1800000) { memNoteAt = now; note('mem', 'Bộ nhớ tab Facebook cao' + gb + (what ? ' · đang ' + what : '')); }
  }, 500);

  /* Hộp báo lỗi hiện cho khách + chẩn đoán quét dừng / lỗi: bọc khi các hàm đó được tạo (nạp sau tệp này). */
  /* Bản vá nạp sau có thể bọc lại hàm đã bọc → chỉ lớp ngoài cùng ghi (không đếm đôi). */
  let tries = 0, inAlert = 0, inScan = 0;
  const wrapTimer = setInterval(() => {
    tries++;
    try {
      const w = G.window || G;
      if (typeof w.__armktShowInlineNotification === 'function' && !w.__armktShowInlineNotification.__armktDiag) {
        const o = w.__armktShowInlineNotification;
        const f = function (message, type) { try { if (!inAlert && type === 'error') note('alert', message); } catch (_) {} inAlert++; try { return o.apply(this, arguments); } finally { inAlert--; } };
        f.__armktDiag = true; w.__armktShowInlineNotification = f;
      }
      if (typeof w.__armktDiag === 'function' && !w.__armktDiag.__armktHub) {
        const o2 = w.__armktDiag;
        const f2 = function (kind, msg) { try { if (!inScan && /^(stop_reason|random_fail|recovery_drop|license_hold)$/.test(String(kind))) note('scan', kind + ': ' + msg); } catch (_) {} inScan++; try { return o2.apply(this, arguments); } finally { inScan--; } };
        f2.__armktHub = true; w.__armktDiag = f2;
      }
    } catch (_) {}
    if (tries >= 120) clearInterval(wrapTimer);
  }, 1000);
})();
