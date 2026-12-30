/*
 * 2.2.5 (chỉ bản Demo) — LỌC DANH SÁCH THEO NGÀY NHẮN TIN (Mẫu B: lọc sau khi quét).
 * Thẻ 3 đặt ngay dưới "Danh sách khách hàng" (thẻ 2); Lấy khách từ server / Gửi (demo_full_lock.js) thành 4 / 5.
 * - Mỗi dòng #list_customer do engine quét ghi dạng "uid|tên|HH:MM DD/MM/YYYY" (lần khách nhắn PAGE gần nhất, giờ Việt Nam,
 *   script.js _0x140fb8). Bộ lọc chỉ đọc phần ngày DD/MM/YYYY của trường thứ 3, không đổi dữ liệu / giao thức / khóa lưu danh sách.
 * - Số ngày trừ từ hôm nay: 0–3650, mặc định 10 → Đến ngày = hôm nay − N (đổi Đến ngày thì N tự tính lại).
 *   Từ ngày mặc định 01/01/2000. Giữ khách có ngày trong [Từ ngày, Đến ngày] (tính cả 2 đầu).
 * - Dòng không có ngày hợp lệ (dán tay chỉ UID…) được GIỮ NGUYÊN và báo riêng — không âm thầm xóa khách.
 * - Chỉ lọc khi bấm LỌC DANH SÁCH; không lọc khi đang QUÉT (#fchat_ai_scan = 1) hoặc đang GỬI (#fchat_ai_sending = 1).
 * - HOÀN TÁC trả lại đúng danh sách trước khi lọc, chỉ khi danh sách chưa bị đổi sau lần lọc (giữ trong bộ nhớ trang).
 * - Cài đặt (bật/tắt, số ngày, Từ ngày) lưu chrome.storage.local "armkt_demo_date_filter_v1".
 * 3.2.3: quét xong / dừng quét thì tự bỏ khách ĐÃ GỬI ở PAGE đó mà chưa nhắn lại (sổ "armkt_demo_sent_v1" do background_campaign_engine.js
 * ghi), kể cả khi bộ lọc ngày đang TẮT. Tin cuối của khách muộn hơn lúc gửi (chừa 5 phút lệch giờ máy) = đã nhắn lại → giữ. LẤY LẠI trả về đủ.
 */
(() => {
  'use strict';
  if (window.__armktDemoDateFilter) return;
  window.__armktDemoDateFilter = true;

  const KEY = 'armkt_demo_date_filter_v1';
  const DAY = 86400000, DAYS_DEF = 10, DAYS_MAX = 3650, FROM_DEF = '01/01/2000';
  const $ = (id) => document.getElementById(id);
  const pad = (n) => (n < 10 ? '0' : '') + n;
  const num = (n) => { try { return Number(n || 0).toLocaleString('vi-VN'); } catch (_) { return String(n || 0); } };

  /* Ngày hôm nay theo giờ Việt Nam (khớp giờ ghi trong danh sách). */
  function todayVN() {
    try {
      const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
      return new Date(+p.year, +p.month - 1, +p.day);
    } catch (_) { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  }
  const d0 = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const fmt = (d) => pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear();
  const key = (d) => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  function parse(s) {
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(s || '').trim()); if (!m) return null;
    const d = new Date(+m[3], +m[2] - 1, +m[1]);
    return d.getDate() === +m[1] && d.getMonth() === +m[2] - 1 && +m[3] >= 1970 ? d : null;
  }
  /* Ngày nhắn tin của 1 dòng danh sách → số YYYYMMDD, hoặc 0 nếu không có. */
  function lineDay(line) {
    const parts = line.split('|'); if (parts.length < 3) return 0;
    const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})\s*$/.exec(parts[parts.length - 1]); if (!m) return 0;
    return +m[3] * 10000 + +m[2] * 100 + +m[1];
  }

  const TODAY = () => todayVN();
  const minus = (n) => { const t = TODAY(); return new Date(t.getFullYear(), t.getMonth(), t.getDate() - n); };
  const st = { on: true, days: DAYS_DEF, from: parse(FROM_DEF), to: null, undo: null, result: null };
  st.to = minus(st.days);
  /* Trang mở qua 0 giờ: đang theo số ngày → tính lại Đến ngày; khách tự chọn Đến ngày → giữ ngày đó, tính lại số ngày. */
  let lastDay = key(TODAY()), toPicked = false;
  function rollDay() {
    const k = key(TODAY()); if (k === lastDay) return; lastDay = k;
    if (st.days === null || !st.to) return;
    if (!toPicked) st.to = minus(st.days); else st.days = Math.min(DAYS_MAX, Math.round((TODAY() - st.to) / DAY));
  }

  function save() {
    try { chrome.storage.local.set({ [KEY]: { on: st.on, days: st.days, from: st.from ? fmt(st.from) : FROM_DEF } }); } catch (_) {}
  }
  function load(cb) {
    try {
      chrome.storage.local.get(KEY, (r) => {
        void chrome.runtime.lastError;
        const v = r && r[KEY];
        if (v && typeof v === 'object') {
          st.on = v.on !== false;
          const n = parseInt(v.days, 10); st.days = Number.isFinite(n) && n >= 0 && n <= DAYS_MAX ? n : DAYS_DEF;
          st.from = parse(v.from) || parse(FROM_DEF);
          st.to = minus(st.days);
        }
        cb();
      });
    } catch (_) { cb(); }
  }

  const CAL = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>';
  const FUN = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5h18l-7 8v6l-4-2v-4z"/></svg>';
  const ARROW = '<svg class="armkt-df-arrow" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

  function cardHtml() {
    return '<div class="armkt-vo-card1 armkt-df-card" id="armkt_df_card"><div class="armkt-vo-take-head"><span class="armkt-vo-n" aria-hidden="true">3</span><b>Lọc danh sách theo ngày nhắn tin</b><span class="armkt-vo-pill">lọc khách đã quét</span>'
      + '<label class="armkt-df-sw on" id="armkt_df_sw" title="Bật / tắt lọc theo ngày"><i></i><span>BẬT</span></label></div>'
      + '<div class="armkt-df-body" id="armkt_df_body"><div class="armkt-df-days"><span class="lb">Số ngày trừ từ hôm nay</span>'
      + '<span class="armkt-df-nw"><span class="armkt-df-num"><button type="button" data-step="-1" aria-label="Bớt 1 ngày">−</button><input type="text" id="armkt_df_days" inputmode="numeric" maxlength="4" autocomplete="off" aria-label="Số ngày trừ từ hôm nay"><button type="button" data-step="1" aria-label="Thêm 1 ngày">+</button></span><span class="u">NGÀY</span></span>'
      + '<span class="hint">0–' + DAYS_MAX + ', mặc định ' + DAYS_DEF + ' · 0 = tính cả hôm nay · <b>Đến ngày</b> tự đổi theo số ngày</span></div>'
      + '<div class="armkt-df-row"><label class="armkt-df-field"><span>Từ ngày</span><span class="armkt-df-date" data-k="from"><input type="text" id="armkt_df_from" inputmode="numeric" maxlength="10" placeholder="dd/mm/yyyy" autocomplete="off"><button type="button" tabindex="-1" aria-label="Chọn ngày">' + CAL + '</button></span></label>' + ARROW
      + '<label class="armkt-df-field"><span>Đến ngày</span><span class="armkt-df-date" data-k="to"><input type="text" id="armkt_df_to" inputmode="numeric" maxlength="10" placeholder="dd/mm/yyyy" autocomplete="off"><button type="button" tabindex="-1" aria-label="Chọn ngày">' + CAL + '</button></span></label>'
      + '<button type="button" class="armkt-df-go" id="armkt_df_go">' + FUN + 'LỌC DANH SÁCH</button></div>'
      + '<div class="armkt-df-err" id="armkt_df_err"></div><div class="armkt-df-sum" id="armkt_df_sum"></div></div>'
      + '<div class="armkt-vo-take-note">Ngày nhắn tin = lần khách nhắn PAGE gần nhất (lưu lúc quét). Khách ngoài khoảng ngày bị bỏ khỏi Danh sách khách hàng; bấm HOÀN TÁC để lấy lại.</div></div>';
  }

  const listEl = () => $('list_customer');
  const busy = () => String(($('fchat_ai_scan') || {}).value || '') === '1' || String(($('fchat_ai_sending') || {}).value || '') === '1';
  const lines = (v) => String(v == null ? '' : v).replace(/\r\n?/g, '\n').split('\n').filter((l) => l.trim());

  const SENT_KEY = 'armkt_demo_sent_v1', SENT_SLACK = 300000;
  const scanning = () => String(($('fchat_ai_scan') || {}).value || '') === '1';
  const pageNow = () => String(($('page_select') || {}).value || '').replace(/\D/g, '');
  let sentPages = {}, sent = null; // sent = { n, page, before, after }: lần bỏ khách đã gửi gần nhất
  try {
    chrome.storage.local.get(SENT_KEY, (r) => { void chrome.runtime.lastError; sentPages = (r && r[SENT_KEY] && r[SENT_KEY].pages) || {}; });
    chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c[SENT_KEY]) sentPages = (c[SENT_KEY].newValue && c[SENT_KEY].newValue.pages) || {}; });
  } catch (_) {}
  /* Giờ tin cuối của 1 dòng "uid|tên|HH:MM DD/MM/YYYY" (giờ Việt Nam) → ms, không có thì 0. */
  function lineMs(line) {
    const m = /(\d{1,2}):(\d{2}) (\d{1,2})\/(\d{1,2})\/(\d{4})\s*$/.exec(line);
    return m ? Date.UTC(+m[5], +m[4] - 1, +m[3], +m[1] - 7, +m[2]) : 0;
  }
  function dropSent(pageId) {
    const page = String(pageId || pageNow()).replace(/\D/g, ''), book = sentPages[page], list = listEl();
    sent = null; window.__armktDemoSentDropped = 0;
    if (!book || !list || scanning()) return;
    const before = String(list.value || ''), keep = []; let n = 0;
    for (const l of lines(before)) { const at = Number(book[l.split('|')[0].trim()]); if (at > 0 && !(lineMs(l) > at + SENT_SLACK)) n++; else keep.push(l); }
    if (!n) return;
    writeList(keep.join('\n'));
    sent = { n, page, before, after: String(list.value || '') }; window.__armktDemoSentDropped = n;
    paint();
  }
  function paintSent(cur) {
    if (sent && (busy() || sent.page !== pageNow())) sent = null;
    let note = $('armkt_df_sent');
    if (!sent) { if (note) note.remove(); return; }
    if (!note) { note = document.createElement('div'); note.id = 'armkt_df_sent'; note.className = 'armkt-df-sum'; $('armkt_df_body').insertAdjacentElement('afterend', note); }
    const html = '<span class="k drop">Đã bỏ ' + num(sent.n) + ' khách</span><span>đã gửi ở PAGE này, chưa nhắn lại</span>' + (cur === sent.after ? '<a id="armkt_df_sent_back" role="button" tabindex="0">LẤY LẠI</a>' : '');
    if (note.dataset.h !== html) { note.dataset.h = html; note.innerHTML = html; }
  }
  function takeSentBack() { if (!sent || busy()) return; const v = sent.before; sent = null; window.__armktDemoSentDropped = 0; writeList(v); paint(); }
  window.addEventListener('armkt_scan_finished_native', (e) => dropSent(e && e.detail && e.detail.pageId));
  window.addEventListener('armkt_scan_interrupted', (e) => { const p = e && e.detail && e.detail.pageId; setTimeout(() => dropSent(p), 0); });
  document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('#fchat_ai_stop_scan')) setTimeout(() => dropSent(''), 0); }, true);

  let cache = { v: null, k: '', r: null };
  function count() {
    const v = listEl() ? String(listEl().value || '') : '', ck = validNow() ? key(st.from) + '-' + key(st.to) : '';
    if (cache.v === v && cache.k === ck) return cache.r; // danh sách lớn (100.000 dòng): không tách lại khi không đổi
    const ls = lines(v); let inR = 0, none = 0;
    if (!ck) { cache = { v, k: ck, r: { total: ls.length, inR: 0, none: 0 } }; return cache.r; }
    const a = key(st.from), b = key(st.to);
    for (const l of ls) { const k = lineDay(l); if (!k) none++; else if (k >= a && k <= b) inR++; }
    cache = { v, k: ck, r: { total: ls.length, inR, none } }; return cache.r;
  }
  function validNow() { return st.days !== null && !!st.from && !!st.to && st.from <= st.to && st.to <= TODAY(); }
  function errText() {
    if (st.days === null) return 'Số ngày trừ từ hôm nay phải từ 0 đến ' + DAYS_MAX + '.';
    if (!st.from || !st.to) return 'Nhập đủ Từ ngày và Đến ngày theo dạng dd/mm/yyyy.';
    if (st.from > st.to) return 'Từ ngày phải trước hoặc bằng Đến ngày.';
    if (st.to > TODAY()) return 'Đến ngày không được sau hôm nay (' + fmt(TODAY()) + ').';
    return '';
  }
  const label = () => fmt(st.from) + ' – ' + fmt(st.to);
  const skipTxt = () => st.days > 0 ? ' · bỏ khách nhắn trong ' + st.days + ' ngày gần đây (từ ' + fmt(minus(st.days - 1)) + ')' : ' · tính cả hôm nay';

  function paint() {
    const card = $('armkt_df_card'); if (!card) return;
    rollDay();
    const f = $('armkt_df_from'), t = $('armkt_df_to'), dn = $('armkt_df_days');
    if (document.activeElement !== f) f.value = st.from ? fmt(st.from) : '';
    if (document.activeElement !== t) t.value = st.to ? fmt(st.to) : '';
    if (document.activeElement !== dn) dn.value = st.days === null ? '' : String(st.days);
    dn.parentNode.classList.toggle('bad', st.days === null);
    const sw = $('armkt_df_sw'); sw.classList.toggle('on', st.on); sw.lastChild.textContent = st.on ? 'BẬT' : 'TẮT';
    $('armkt_df_body').classList.toggle('off', !st.on);
    const msg = errText(), e = $('armkt_df_err'); e.textContent = msg; e.classList.toggle('on', !!msg);
    const list = listEl(), cur = list ? String(list.value || '') : '';
    if (st.undo && cur !== st.undo.after) { st.undo = null; st.result = null; } // danh sách đã đổi (quét lại, sửa tay…) → hết HOÀN TÁC
    paintSent(cur);
    const isBusy = busy();
    lockGo(!st.on || !!msg || isBusy || !lines(cur).length);
    const sum = $('armkt_df_sum');
    if (st.result) {
      const r = st.result;
      sum.innerHTML = '<span class="k keep">Giữ ' + num(r.keep) + ' khách</span><span class="k drop">Loại ' + num(r.drop) + ' khách</span><span>nhắn tin ngoài <b>' + r.label + '</b>' + (r.none ? ' · ' + num(r.none) + ' khách không có ngày nhắn tin (giữ nguyên)' : '') + '</span>' + (st.undo ? '<a id="armkt_df_undo" role="button" tabindex="0">HOÀN TÁC</a>' : '');
    } else if (isBusy) {
      sum.innerHTML = '<span>Đang quét / đang gửi — lọc sau khi xong.</span>';
    } else {
      const c = count();
      sum.innerHTML = '<span>Danh sách hiện có <b>' + num(c.total) + '</b> khách' + (st.on && !msg && c.total ? ' · <b>' + num(c.inR) + '</b> khách nhắn tin trong <b>' + label() + '</b>' + skipTxt() + (c.none ? ' · ' + num(c.none) + ' khách không có ngày (giữ nguyên)' : '') : '') + '.</span>';
    }
    let tag = $('armkt_df_tag');
    const badge = $('coutInbox');
    if (!tag && badge && badge.parentNode) { tag = document.createElement('span'); tag.className = 'armkt-df-tag'; tag.id = 'armkt_df_tag'; badge.insertAdjacentElement('afterend', tag); }
    if (tag) { tag.style.display = st.result && st.undo ? '' : 'none'; tag.innerHTML = FUN + (st.result ? st.result.label : ''); }
  }

  /* Khóa nút LỌC qua bộ khóa chung (button_lock_state_patch.js): không gỡ nhầm khóa "Facebook chưa đăng nhập" của luồng khác. */
  let goLocked = false;
  function lockGo(on) {
    const go = $('armkt_df_go'); if (!go || on === goLocked) return;
    goLocked = on;
    const L = window.__armktButtonLocks;
    if (L) { if (on) L.acquire(go, 'demo-date-filter', true); else L.release(go, 'demo-date-filter'); }
    else go.disabled = on;
  }

  function setDays(n) { toPicked = false; st.days = n; if (n !== null) st.to = minus(n); else st.to = null; st.result = st.undo ? st.result : null; save(); paint(); }
  function setDate(k, d) {
    st[k] = d;
    if (k === 'to') toPicked = !!d;
    if (k === 'to' && d) { const n = Math.round((TODAY() - d0(d)) / DAY); if (n >= 0 && n <= DAYS_MAX) st.days = n; }
    save(); paint();
  }

  function writeList(value) {
    const list = listEl(); if (!list) return;
    list.value = value;
    try { list.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
    try { list.dispatchEvent(new Event('change', { bubbles: true })); } catch (_) {}
    const badge = $('coutInbox'); if (badge) badge.textContent = num(lines(value).length);
  }
  function runFilter() {
    rollDay();
    if (!st.on || errText() || busy()) { paint(); return; }
    const list = listEl(); if (!list) return;
    const before = String(list.value || ''), ls = lines(before), a = key(st.from), b = key(st.to);
    const keep = []; let drop = 0, none = 0;
    for (const l of ls) { const k = lineDay(l); if (!k) { none++; keep.push(l); } else if (k >= a && k <= b) keep.push(l); else drop++; }
    const after = keep.join('\n');
    writeList(after);
    st.undo = { before, after: String(list.value || '') };
    st.result = { keep: keep.length, drop, none, label: label() };
    paint();
  }
  function undo() {
    if (!st.undo || busy()) return;
    const prev = st.undo.before; st.undo = null; st.result = null;
    writeList(prev); paint();
  }

  /* ---------- lịch ---------- */
  let cal = null, calKey = null, calMonth = null;
  function closeCal() { if (cal) { cal.parentNode.classList.remove('open'); cal.remove(); cal = null; } }
  function openCal(box) {
    closeCal(); calKey = box.getAttribute('data-k');
    const cur = st[calKey] || TODAY(); calMonth = new Date(cur.getFullYear(), cur.getMonth(), 1);
    cal = document.createElement('div'); cal.className = 'armkt-df-cal'; box.appendChild(cal); box.classList.add('open'); drawCal();
  }
  function drawCal() {
    const y = calMonth.getFullYear(), m = calMonth.getMonth(), today = TODAY();
    let h = '<div class="hd"><button type="button" data-nav="-12" title="Năm trước">«</button><button type="button" data-nav="-1" title="Tháng trước">‹</button><b>Tháng ' + (m + 1) + ' / ' + y + '</b><button type="button" data-nav="1" title="Tháng sau">›</button><button type="button" data-nav="12" title="Năm sau">»</button></div><div class="gr">';
    for (const x of ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']) h += '<span>' + x + '</span>';
    const off = (new Date(y, m, 1).getDay() + 6) % 7;
    for (let i = 0; i < 42; i++) {
      const d = new Date(y, m, 1 - off + i), c = [];
      if (d.getMonth() !== m) c.push('mu');
      if (st.from && st.to && d > st.from && d < st.to) c.push('in');
      if ((st.from && +d === +st.from) || (st.to && +d === +st.to)) c.push('sel');
      if (+d === +today) c.push('td');
      h += '<button type="button" class="' + c.join(' ') + '" data-d="' + d.getTime() + '"' + (d > today ? ' disabled' : '') + '>' + d.getDate() + '</button>';
    }
    cal.innerHTML = h + '</div><div class="ft"><a data-today="1">Hôm nay</a><a data-close="1">Đóng</a></div>';
  }

  function bind(card) {
    card.addEventListener('click', (e) => {
      const t = e.target;
      const stp = t.closest('[data-step]');
      if (stp) { setDays(Math.max(0, Math.min(DAYS_MAX, (st.days === null ? DAYS_DEF : st.days) + (+stp.getAttribute('data-step'))))); return; }
      if (t.closest('#armkt_df_sw')) { e.preventDefault(); st.on = !st.on; save(); paint(); return; }
      if (cal && cal.contains(t)) {
        e.preventDefault(); e.stopPropagation();
        const nav = t.closest('[data-nav]'); if (nav) { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + (+nav.getAttribute('data-nav')), 1); drawCal(); return; }
        if (t.closest('[data-close]')) { closeCal(); return; }
        const pickEl = t.closest('[data-d]');
        const picked = pickEl && !pickEl.disabled ? new Date(+pickEl.getAttribute('data-d')) : (t.closest('[data-today]') ? TODAY() : null);
        if (picked) { const k = calKey; setDate(k, picked); const next = k === 'from' ? card.querySelector('.armkt-df-date[data-k="to"]') : null; closeCal(); if (next) openCal(next); }
        return;
      }
      const calBtn = t.closest('.armkt-df-date button');
      if (calBtn) { e.preventDefault(); const box = calBtn.parentNode; if (cal && cal.parentNode === box) closeCal(); else openCal(box); return; }
      if (!t.closest('.armkt-df-date')) closeCal();
      const go = t.closest('#armkt_df_go'); if (go) { if (!go.disabled) runFilter(); return; }
      if (t.closest('#armkt_df_undo')) { undo(); return; }
      if (t.closest('#armkt_df_sent_back')) takeSentBack();
    });
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && cal) { e.stopPropagation(); closeCal(); }
      if ((e.key === 'Enter' || e.key === ' ') && e.target.id === 'armkt_df_undo') { e.preventDefault(); undo(); }
      if ((e.key === 'Enter' || e.key === ' ') && e.target.id === 'armkt_df_sent_back') { e.preventDefault(); takeSentBack(); }
    });
    card.addEventListener('input', (e) => {
      const el = e.target;
      if (el.id === 'armkt_df_days') { const v = el.value.replace(/\D/g, '').slice(0, 4); el.value = v; setDays(v !== '' && +v <= DAYS_MAX ? +v : null); return; }
      if (el.id !== 'armkt_df_from' && el.id !== 'armkt_df_to') return;
      const v = el.value.replace(/\D/g, '').slice(0, 8); let o = v.slice(0, 2);
      if (v.length > 2) o += '/' + v.slice(2, 4); if (v.length > 4) o += '/' + v.slice(4);
      el.value = o;
      setDate(el.id === 'armkt_df_from' ? 'from' : 'to', parse(o));
    });
    card.addEventListener('focusout', () => setTimeout(paint, 0));
  }
  document.addEventListener('click', (e) => { if (cal && !(e.target.closest && e.target.closest('.armkt-df-date'))) closeCal(); }, true);

  function build() {
    const s1 = $('step_1_container'); if (!s1 || $('armkt_df_card')) return;
    const cust = s1.querySelector(':scope > .armkt-section-customers'); if (!cust) return;
    const t = document.createElement('template'); t.innerHTML = cardHtml(); const card = t.content.firstElementChild;
    cust.insertAdjacentElement('afterend', card);
    goLocked = false; bind(card); paint();
  }

  let ready = false, timer = 0;
  load(() => {
    ready = true; build();
    new MutationObserver(() => { if (!timer) timer = setTimeout(() => { timer = 0; if (!$('armkt_df_card')) build(); }, 150); }).observe(document.documentElement, { childList: true, subtree: true });
    // Cập nhật số khách / trạng thái quét – gửi (danh sách đổi không phát sự kiện ở mọi luồng).
    setInterval(() => { if (ready && $('armkt_df_card') && document.visibilityState === 'visible') { const f = document.activeElement; if (!f || !$('armkt_df_card').contains(f)) paint(); } }, 1500);
  });
})();
