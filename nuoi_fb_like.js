/* 2.3.1: NUÔI TỰ ĐỘNG — lướt bảng tin Facebook có THÍCH NGẪU NHIÊN vài bài.
 * Chỉ chạy ở thẻ Tool mở để nuôi (https://www.facebook.com/?armkt_nuoi=1 — Tool 2.5.2); thẻ Facebook thường, thẻ quét / gửi không đụng.
 * Mỗi lần lướt: thích 0–3 bài đang hiện giữa màn hình, cách nhau 20–60 giây; tối đa 15 bài / hồ sơ / ngày.
 * Chỉ bấm nút "Thích" của BÀI VIẾT (không bấm nút thích bình luận, không bỏ thích, không bình luận, không nhắn tin, không chia sẻ).
 * Người dùng đang rê chuột / bấm trong cửa sổ, hoặc trang đang quét / gửi → bỏ qua. Không gửi dữ liệu đi đâu.
 * 2.3.2: XEM VIDEO NGẪU NHIÊN — thẻ nuôi ở trang video (facebook.com/watch/?armkt_nuoi=1, Tool 2.5.3): tự phát video đang hiện
 * (giữ TẮT TIẾNG), xem 20–90 giây rồi cuộn tới video kế tiếp phía dưới; hết video thì cuộn xuống cho Facebook tải thêm. */
(() => {
  'use strict';
  if (window.top !== window || window.__armktNuoiLike) return;
  window.__armktNuoiLike = true;
  if (!/(^|\.)facebook\.com$/i.test(location.hostname)) return;
  const FLAG = 'armkt_nuoi_like_v1', DAY_KEY = 'armkt_nuoi_like_day_v1', DAY_MAX = 15, ACTIVE_MS = 20 * 60000;
  const rand = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));
  let on = false;
  try {
    if (new URLSearchParams(location.search).get('armkt_nuoi') === '1') sessionStorage.setItem(FLAG, String(Date.now()));
    const at = +(sessionStorage.getItem(FLAG) || 0);
    on = at > 0 && Date.now() - at < ACTIVE_MS;
  } catch (_) {}
  if (!on) return;

  const busy = () => { try {
    return document.getElementById('fchat_ai_scan')?.value === '1' || document.getElementById('fchat_ai_sending')?.value === '1';
  } catch (_) { return true; } };
  let userAt = 0;
  ['mousemove', 'mousedown', 'touchstart'].forEach(t => addEventListener(t, e => { if (e.isTrusted) userAt = Date.now(); }, { passive: true, capture: true }));

  /* 2.3.2: trang video — phát lần lượt từng video (tắt tiếng), mỗi video 20–90 giây. */
  if (/^\/watch(\/|$)/i.test(location.pathname)) {
    const vStart = Date.now(), seen = new WeakSet();
    let cur = null, until = 0;
    const shown = v => { const r = v.getBoundingClientRect(); return r.width > 120 && r.height > 80 && r.bottom > 60 && r.top < innerHeight - 60; };
    const play = v => { try { v.muted = true; const p = v.play(); if (p && p.catch) p.catch(() => {}); } catch (_) {} };
    const vtick = () => {
      const now = Date.now();
      if (now - vStart > ACTIVE_MS) return;
      if (!busy() && now - userAt > 15000) {
        if (cur && cur.isConnected && !cur.ended && now < until) {
          if (cur.paused) play(cur);
        } else {
          if (cur) seen.add(cur);
          const list = [...document.querySelectorAll('video')].filter(v => !seen.has(v));
          const next = list.find(shown) || list.find(v => v.getBoundingClientRect().top > 0);
          if (next) {
            try { next.scrollIntoView({ block: 'center' }); } catch (_) {}
            cur = next; until = now + rand(20, 90) * 1000; play(next);
          } else {
            cur = null; scrollBy(0, Math.round((innerHeight || 800) * 0.8));
          }
        }
      }
      setTimeout(vtick, 3000);
    };
    setTimeout(vtick, rand(5, 9) * 1000);
  }

  const LIKE = new Set(['thích', 'like']);
  const started = Date.now();
  // Lượt này: 25% không thích bài nào, còn lại 1–3 bài.
  let want = Math.random() < 0.25 ? 0 : rand(1, 3), done = 0, nextAt = started + rand(12, 30) * 1000;
  if (!want) return;
  const tried = new WeakSet();

  const today = () => { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
  const store = (() => { try { return chrome.storage.local; } catch (_) { return null; } })();
  const dayGet = () => new Promise(res => { try { store.get(DAY_KEY, o => { const v = o && o[DAY_KEY]; res(v && v.d === today() ? (v.n | 0) : 0); }); } catch (_) { res(DAY_MAX); } });
  const dayAdd = n => { try { store.set({ [DAY_KEY]: { d: today(), n } }); } catch (_) {} };

  const label = el => String(el.getAttribute('aria-label') || '').trim().toLowerCase();
  // Nút Thích của bài viết: role=button, aria-label đúng "Thích" / "Like" (đã thích thì Facebook đổi thành "Gỡ Thích" / "Remove Like"),
  // nằm trong bảng tin, không nằm trong khung bình luận (bài viết lồng bài viết), đang hiện ở khoảng giữa màn hình.
  const candidates = () => {
    const out = [], h = innerHeight || 800;
    document.querySelectorAll('[role="feed"] [role="button"][aria-label], [role="main"] [role="article"] [role="button"][aria-label]').forEach(el => {
      if (tried.has(el) || !LIKE.has(label(el)) || el.getAttribute('aria-pressed') === 'true') return;
      const art = el.closest('[role="article"]');
      if (art && art.parentElement && art.parentElement.closest('[role="article"]')) return; // bình luận
      if (el.closest('[role="dialog"], [role="complementary"], [role="banner"], [role="navigation"]')) return;
      const r = el.getBoundingClientRect();
      if (r.width < 20 || r.height < 12 || r.top < h * 0.15 || r.bottom > h * 0.85) return;
      out.push(el);
    });
    return out;
  };
  const liked = el => { const l = label(el); return !el.isConnected ? false : (!LIKE.has(l) || el.getAttribute('aria-pressed') === 'true'); };

  const tick = async () => {
    const now = Date.now();
    if (done >= want || now - started > ACTIVE_MS) return;
    if (now >= nextAt && !busy() && now - userAt > 15000) {
      const list = candidates();
      // Mỗi lần thấy bài: khoảng 1/3 cơ hội thích, chọn ngẫu nhiên trong các bài đang hiện.
      if (list.length && Math.random() < 0.35) {
        const n = await dayGet();
        if (n >= DAY_MAX) return;
        const el = list[rand(0, list.length - 1)];
        tried.add(el);
        try { el.click(); } catch (_) {}
        await new Promise(r => setTimeout(r, 2500));
        if (liked(el)) { done += 1; dayAdd(n + 1); }
        nextAt = Date.now() + rand(20, 60) * 1000;
      } else {
        nextAt = now + rand(3, 8) * 1000;
      }
    }
    setTimeout(tick, 2000);
  };
  setTimeout(tick, 2000);
})();
