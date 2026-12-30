/*
 * 2.1.3: THÔNG BÁO KIỂU MẪU 2 — vùng thông báo phía trên dòng Via / Link (dùng chung PHẦN 1, 2, 3) và thông báo chung.
 * Lớp HIỂN THỊ thuần: các đoạn mã cũ vẫn ghi thông báo như trước (nội dung, lúc hiện / ẩn, thứ tự, nút giữ nguyên).
 * File này đọc nội dung từng thông báo rồi vẽ lại thành thẻ Mẫu 2 NGAY TRONG thẻ đó: nhãn trạng thái · ID PAGE · tên PAGE
 * (bấm để sao chép) · số khách lớn hoặc tiêu đề ngắn + lời nhắn · vòng đếm ngược xoay mượt · chi tiết / số liệu / nút.
 * Nút trên thẻ mới bấm vào chính nút cũ. Không đọc được mẫu câu thì vẫn hiện nguyên chữ trong khung Mẫu 2.
 * Không dựng lại thẻ mỗi giây: chỉ cập nhật phần đổi; vòng đếm chạy theo khung hình.
 * Dòng "Đang quét: x giờ y phút z giây" phía trên Danh sách khách hàng được ẩn; thời gian quét hiện ngay trên thẻ quét
 * (đọc từ chính dòng đó nên vẫn đồng bộ với runtime quét của background).
 */
(function () {
  'use strict';
  if (window.__armktNoticeCards) return; window.__armktNoticeCards = true;

  var HOSTS = '#armkt_notice_zone > #armkt_scan_progress, #armkt_notice_zone > #armkt_scan_recovery_notice, #armkt_notice_zone > .armkt-recovery-box, '
    + '#armkt_notice_zone > #armkt_retry_countdown_summary, #armkt_notice_zone > #armkt_server_customer_status, '
    + '#armkt_notice_zone > #armkt_auto_scan_push_success_banner, #armkt_notice_zone > #armkt_connection_recovery_status, '
    + '#armkt_notice_zone > #armkt_run_conflict_countdown, #armkt_notice_zone > .armkt-resume-countdown, #myModalABC #armkt_global_notification, '
    + '#armkt_notice_zone > #armkt_continue_wait_notice, #armkt_notice_zone > #armkt_addon_conflict'; /* 2.7.1: + thẻ xung đột tiện ích */
  var C = 2 * Math.PI * 19;
  var IC = {
    ok: '<path d="m5 12 4 4 10-10"/>', err: '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>',
    warn: '<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16.5h.01"/>', info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5h.01"/>',
    down: '<path d="M12 4v12m-5-5 5 5 5-5M5 20h14"/>', up: '<path d="M12 20V8m-5 5 5-5 5 5M5 4h14"/>',
    retry: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>', pause: '<path d="M9 5v14M15 5v14"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    wifi: '<path d="M2 8.5a15 15 0 0 1 20 0M5 12a10 10 0 0 1 14 0M8.5 15.5a5 5 0 0 1 7 0"/><path d="M12 19h.01"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', empty: '<path d="M4 7h16l-1.5 12a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2Z"/><path d="M9 7V5a3 3 0 0 1 6 0v2"/>'
  };
  var esc = function (t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var svg = function (k) { return '<svg class="nc-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (IC[k] || IC.info) + '</svg>'; };
  var clean = function (t) { return String(t || '').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim(); };
  var num = function (s) { var n = Number(String(s || '').replace(/[.,\s]/g, '')); return isFinite(n) ? n : null; };
  var fmt = function (n) { return Number(n).toLocaleString('vi-VN'); };
  /* 2.2.1: vòng đếm dạng phút:giây (00:45, 01:15); từ 1 giờ: 01:02:03 */
  var mmss = function (s) { s = Math.max(0, Math.ceil(s)); var p2 = function (n) { return String(n).padStart(2, '0'); }; return s >= 3600 ? p2(Math.floor(s / 3600)) + ':' + p2(Math.floor(s % 3600 / 60)) + ':' + p2(s % 60) : p2(Math.floor(s / 60)) + ':' + p2(s % 60); };
  /* 2.2.4: mọi đồng hồ ĐẾM NGƯỢC trong thông báo chỉ hiện số giây (25), không dạng 00:25. */
  var secOnly = function (s) { return String(Math.max(0, Math.ceil(s))); };
  var mmss2 = function (s) { s = Math.max(0, Math.ceil(s)); return s >= 3600 ? mmss(s) : String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }; /* 2.2.1: từ 1 giờ dạng 01:02:03 */
  var secs = function (t) {
    var m = /(\d+):(\d{2}):(\d{2})(?!\d)/.exec(t); if (m) return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
    m = /(\d+):(\d{2})(?!\d)/.exec(t); if (m) return Number(m[1]) * 60 + Number(m[2]);
    m = /(\d+)\s*giây/i.exec(t); return m ? Number(m[1]) : null;
  };
  var pageName = function (id) {
    if (!id) return '';
    try {
      var o = document.querySelector('#page_select option[value="' + id + '"]');
      var t = clean(o && o.textContent); var i = t.indexOf(' - ');
      return i >= 0 ? t.slice(i + 3) : '';
    } catch (e) { return ''; }
  };
  /* 2.1.6: ảnh PAGE lấy từ danh sách PAGE tiện ích đã tải (#page_select option[data-image]); chỉ nhận https */
  var pageImg = function (id) {
    if (!id) return '';
    try { var o = document.querySelector('#page_select option[value="' + id + '"]'); var u = String(o && o.getAttribute('data-image') || '').trim(); return /^https:\/\//i.test(u) ? u : ''; } catch (e) { return ''; }
  };
  var pageOf = function (text) { var m = /PAGE\s+(\d{6,})/.exec(text); return m ? m[1] : ''; };
  var split = function (t) { /* tiêu đề ngắn + lời nhắn */
    t = clean(t).replace(/\n/g, ' ');
    var i = t.search(/[.!:]\s|\s•\s/);
    if (t.length <= 70 || i < 0 || i > 110) return { title: t, note: '' };
    return { title: t.slice(0, i + (t[i] === ' ' ? 0 : 1)).replace(/\s*•$/, ''), note: t.slice(i + 1).replace(/^[•\s]+/, '') };
  };
  var ownText = function (el) { var s = ''; el.childNodes.forEach(function (n) { if (n.nodeType === 3) s += n.nodeValue; }); return clean(s); };
  var hostButtons = function (el, sel) { return Array.prototype.filter.call(el.querySelectorAll(sel || ':scope > button, :scope button'), function (b) { return !b.closest('.armkt-nc'); }); };
  var visibleBtn = function (b) { return !b.hidden && !b.classList.contains('d-none') && b.style.display !== 'none'; };

  /* ===== đọc từng loại thông báo → mô tả thẻ ===== */
  function specOf(el) {
    var sp = specOf0(el);
    if (sp && (el.id === 'armkt_scan_progress' || el.id === 'armkt_scan_recovery_notice')) sp.clock = 1;
    return sp;
  }
  /* 2.1.9: QUÉT BỔ SUNG — 4 đoạn (đọc sau khi gửi · nhảy qua khoảng đã gửi · đọc trước khi gửi · tới mốc lần quét trước). */
  var hm = function (ms) { var d = new Date(Number(ms) || 0); return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()) + ' ' + pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear(); };
  function qbsHtml(q, page) {
    var seg = Number(q.seg) || 1, done = seg >= 4, skip = Number(q.a) > 0, rows = [];
    var st = function (i) { return done || seg > i ? 'is-done' : (seg === i ? 'is-on' : 'is-wait'); };
    var res = function (i, n) { var c = st(i); return c === 'is-wait' ? 'Chờ' : (c === 'is-on' ? '<span class="nc-sp"></span>+' + fmt(n) : '+' + fmt(n)); };
    if (skip) {
      rows.push(['1', 'Khách nhắn sau khi gửi xong', 'Bây giờ → ' + hm(q.b), res(1, q.n1), st(1)]);
      rows.push(['2', 'Nhảy qua khoảng đã gửi RMKT', hm(q.b) + ' → ' + hm(q.a), seg >= 3 ? 'Bỏ qua' : 'Chờ', seg >= 3 ? 'is-skip' : 'is-wait']);
      rows.push(['3', 'Khách nhắn trước khi gửi', hm(q.a) + ' → ' + hm(q.stop), res(3, q.n3), st(3)]);
    } else {
      rows.push(['1', 'Khách nhắn sau lần quét trước', 'Bây giờ → ' + hm(q.stop), res(1, q.n1), seg >= 4 ? 'is-done' : 'is-on']);
    }
    rows.push(['✓', 'Tới mốc lần quét trước', hm(q.stop) + ' · coi là quét xong', done ? 'XONG' : 'Chờ', done ? 'is-done' : 'is-wait']);
    var bar = rows.map(function (r, i) { return '<i class="' + r[4] + '" style="flex:' + (skip ? [1, 2, 1, .5][i] : [3, .5][i]) + '"></i>'; }).join('');
    var read = (Number(q.r1) || 0) + (Number(q.r3) || 0);
    var foot = done
      ? 'Kho cũ <b>' + fmt(q.old || 0) + '</b> + đọc thêm <b>' + fmt(q.count || 0) + '</b> · máy chủ gộp, bỏ trùng'
      : 'Đã đọc <b>' + fmt(read) + '</b> cuộc' + (q.skipped ? ' · bỏ qua <b>' + fmt(q.skipped) + '</b>' : '');
    return '<div class="nc-qbs-bar">' + bar + '</div>'
      + rows.map(function (r) { return '<div class="nc-qbs-row ' + r[4] + '"><span class="nc-qbs-n">' + esc(r[0]) + '</span><span class="nc-qbs-t">' + esc(r[1]) + '</span><span class="nc-qbs-rg">' + esc(r[2]) + '</span><span class="nc-qbs-res">' + r[3] + '</span></div>'; }).join('')
      + '<div class="nc-qbs-foot"><span>' + foot + '</span><button type="button" class="nc-btn nc-qbs-full" data-qbs-full="' + esc(page) + '" title="Quét lại toàn bộ hộp thư của PAGE này">QUÉT ĐẦY ĐỦ</button></div>';
  }
  function specOf0(el) {
    var id = el.id || '', st = el.getAttribute('data-state') || '', t, m, s, p;
    if (id === 'armkt_scan_progress') {
      var sq = specScan(el, st);
      var q = null; try { q = JSON.parse(el.getAttribute('data-qbs') || 'null'); } catch (e) { q = null; }
      if (sq && q && q.mode === 'incremental') {
        var seg = Number(q.seg) || 1, skip = Number(q.a) > 0;
        sq.qbs = qbsHtml(q, sq.page || q.page || '');
        if (st === 'completed') { sq.pill = 'BỔ SUNG XONG'; sq.note = 'Tới mốc lần quét trước'; }
        else if (st === 'loading') {
          sq.pill = skip ? 'BỔ SUNG ' + (seg >= 3 ? 3 : 1) + '/3' : 'QUÉT BỔ SUNG';
          sq.note = seg >= 3 ? 'Khách nhắn trước khi gửi' : (skip ? 'Khách nhắn sau khi gửi xong' : 'Khách nhắn sau lần quét trước');
        }
      }
      return sq;
    }
    return specRest(el, id, st);
  }
  function specScan(el, st) {
    var t, m, p;
    {
      t = ownText(el); p = pageOf(t) || String((window.__armktScanOutcome || {}).pageId || '');
      var cnt = (m = /([\d.]+)\s*khách/.exec(t)) ? num(m[1]) : null;
      if (st === 'retrying') {
        m = /Thử lại\s+(\d+\/\d+)\s+sau\s+(\d+)\s*giây/i.exec(t);
        return { tone: 'warn', pill: 'THỬ LẠI' + (m ? ' ' + m[1] : ''), page: p, big: cnt, unit: 'khách', note: t.split(' • ')[0], ring: m ? { s: Number(m[2]), max: Number(m[2]), key: t } : null, icon: 'retry' };
      }
      /* 2.7.1: bấm DỪNG lúc đang chờ Facebook trả phần tiếp theo → không còn quay CHỜ PHẢN HỒI mãi */
      if (st === 'stopped') return { tone: 'warn', pill: 'ĐÃ DỪNG QUÉT', page: p, big: cnt, unit: cnt != null ? 'khách' : '', title: cnt == null ? t : '', note: 'Bấm QUÉT TIẾP để quét tiếp', icon: 'pause' };
      if (st === 'waiting_network') return { tone: 'warn', pill: 'CHỜ KẾT NỐI', page: p, big: cnt, unit: cnt != null ? 'khách' : '', title: cnt == null ? t : '', note: cnt != null ? t : '', icon: 'wifi' };
      if (st === 'interrupted') {
        var lines = t.split('\n'), head = lines[0].replace(/^QUÉT BỊ GIÁN ĐOẠN\s*•\s*/i, '');
        return { tone: 'err', pill: 'GIÁN ĐOẠN', page: p, big: cnt, unit: cnt != null ? 'khách' : '', title: cnt == null ? head : '', note: cnt != null ? head : '', rows: lines.slice(1), icon: 'err' };
      }
      if (st === 'completed') return { tone: 'ok', pill: 'QUÉT XONG', page: p, big: cnt, unit: 'khách', note: 'Facebook đã trả hết danh sách', icon: 'ok' };
      if (/^Đã nhận thêm dữ liệu/i.test(t)) return { tone: 'info', pill: 'ĐÃ NHẬN', spin: 1, page: p, big: cnt, unit: 'khách', note: 'Lấy phần tiếp theo', icon: 'down' };
      if ((m = /tối đa\s+(\d+)\s*giây/i.exec(t))) return { tone: 'wait', pill: 'CHỜ PHẢN HỒI', spin: 1, page: p, big: cnt, unit: 'khách', note: 'Đang lấy phần tiếp theo', ring: { s: Number(m[1]), max: Number(m[1]), key: t, fixed: 1 } };
      return { tone: 'wait', pill: 'ĐANG QUÉT', spin: 1, page: p, big: cnt, unit: cnt != null ? 'khách' : '', title: cnt == null ? t : '', note: cnt != null ? 'Đang lấy danh sách' : '', icon: 'retry' };
    }
  }
  function specRest(el, id, st) {
    var t, m, s, p;
    if (id === 'armkt_addon_conflict') { /* 2.7.1: addon_conflict_guard.js */
      var cp = ownText(el).split(' • ');
      return { tone: 'err', pill: 'XUNG ĐỘT TIỆN ÍCH', title: 'Một tiện ích khác đang can thiệp vào AutoRMKT', note: (cp[0] || '').replace(/^Một tiện ích khác trên trình duyệt đang can thiệp vào AutoRMKT nên nút có thể không chạy\.\s*/, ''), rows: cp.slice(1), icon: 'warn' };
    }
    if (id === 'armkt_scan_recovery_notice') {
      t = clean((el.querySelector('.armkt-scan-recovery-text') || {}).textContent); p = pageOf(t);
      var close = clean((el.querySelector('.armkt-sr-close-note') || {}).textContent), rows = [];
      if (close) rows.push((s = secs(close)) != null ? [close.replace(/\s*sau\s+\d+\s*giây/i, ''), secOnly(s) + ' giây'] : close);
      s = secs(t); var btns = hostButtons(el).filter(visibleBtn);
      var tx = split(t);
      if (st === 'running') return { tone: 'wait', pill: 'ĐANG KHÔI PHỤC', spin: 1, page: p, title: tx.title, note: tx.note, rows: rows, icon: 'retry', btns: btns };
      if (st === 'complete') return { tone: 'ok', pill: 'ĐÃ QUÉT XONG', page: p, title: tx.title, note: tx.note, rows: rows, icon: 'ok', btns: btns };
      if (st === 'paused') {
        var blocked = /^Dừng khôi phục PAGE|không cho quét|bị chặn|QUÉT XONG nên/i.test(t);
        return { tone: blocked ? 'err' : 'warn', pill: blocked ? 'DỪNG KHÔI PHỤC' : 'ĐÃ DỪNG', page: p, title: tx.title.replace(/^Dừng khôi phục PAGE \d+:\s*/, ''), note: tx.note, rows: rows, icon: blocked ? 'lock' : 'pause', btns: btns };
      }
      if (s != null) return { tone: 'warn', pill: 'CHỜ THỬ LẠI', page: p, title: tx.title.replace(/\s*Tự thử lại sau \d+ giây\.?$/i, ''), note: tx.note.replace(/\s*Tự thử lại sau \d+ giây\.?$/i, ''), ring: { s: s, key: 'sr' }, rows: rows, btns: btns };
      return { tone: 'wait', pill: 'ĐANG CHỜ', spin: 1, page: p, title: tx.title, note: tx.note, rows: rows, icon: 'clock', btns: btns };
    }
    if (el.classList.contains('armkt-recovery-box')) {
      var btns2 = hostButtons(el).filter(visibleBtn);
      t = clean(Array.prototype.filter.call(el.childNodes, function (n) { return !(n.nodeType === 1 && (n.tagName === 'BUTTON' || n.classList.contains('armkt-nc') || n.querySelector && n.querySelector('button'))); }).map(function (n) { return n.textContent; }).join(' '));
      p = pageOf(t);
      if (id === 'armkt_auto_scan_transition_notice') {
        var tx2 = split(t), can = btns2.length > 0;
        return { tone: can ? 'warn' : 'err', pill: can ? 'TẠM DỪNG' : 'BỊ CHẶN', page: p, title: tx2.title, note: tx2.note, icon: can ? 'pause' : 'lock', btns: btns2 };
      }
      s = secs(t);
      var label = t.split(/\s[·—(]|\s\(/)[0].replace(/\s*Tự thử lại.*$/i, '');
      var why = (m = /\(([^)]*)\)/.exec(t)) ? m[1] : ((m = /—\s*([^·]*)/.exec(t)) ? m[1].trim() : '');
      return { tone: 'warn', pill: 'TỰ THỬ LẠI', page: p, meta: p ? '' : 'Đang giữ lượt xử lý', title: label || t, note: why, ring: s != null ? { s: s, key: label } : null, icon: 'retry', btns: btns2 };
    }
    if (id === 'armkt_retry_countdown_summary') {
      t = ownText(el); var rr = t.split('\n').filter(Boolean).map(function (r) {
        var parts = r.split(' • '), lab = parts[0], rest = parts.slice(1).join(' • ');
        var ss = secs(rest); return [lab + (rest && ss == null && !/Đã đến hạn/i.test(rest) ? ' · ' + rest : ''), ss != null ? secOnly(ss) + ' giây' : (/Đã đến hạn/i.test(rest) ? 'Đã đến hạn' : '')];
      });
      return { tone: 'warn', pill: 'ĐANG TỰ THỬ LẠI', meta: rr.length + ' việc đang chờ', title: 'Tiện ích đang tự thử lại, không cần bấm gì', rows: rr, icon: 'retry', btns: hostButtons(el).filter(visibleBtn) }; /* 3.1.8: nút HỦY CHỜ */
    }
    if (id === 'armkt_server_customer_status') {
      t = ownText(el); var ls = t.split('\n').filter(Boolean), first = ls[0] || '', chips = [], other = [];
      if (/^CHƯA LẤY KHÁCH • /.test(first)) return { tone: 'warn', pill: 'CHƯA LẤY KHÁCH', title: first.replace(/^CHƯA LẤY KHÁCH • /, ''), note: ls.slice(1).join(' '), icon: 'warn', close: el.querySelector(':scope > .armkt-status-close') }; /* 3.2.5: thiếu chữ / ảnh / video */
      ls.slice(1).forEach(function (l) {
        if (/^[^:•]{2,40}:\s*[\d.]+/.test(l) && l.indexOf(' • ') >= 0 || /^(Còn trên server|Nhận|Đã nạp|Hồ sơ):/i.test(l)) l.split(' • ').forEach(function (seg) { var mm = /^(.{2,40}?):\s*(.+)$/.exec(seg.trim()); if (mm) chips.push([mm[1], mm[2]]); else other.push(seg); });
        else other.push(l);
      });
      var tone = el.classList.contains('is-error') ? 'err' : (el.classList.contains('is-success') || el.classList.contains('is-server-success')) ? 'ok' : 'wait';
      s = secs(first); p = pageOf(t);
      var pill = tone === 'ok' ? 'THÀNH CÔNG' : tone === 'err' ? 'LỖI' : /^Đang|ĐANG/.test(first) ? 'ĐANG XỬ LÝ' : 'THÔNG BÁO';
      var tx3 = split(first);
      return { tone: tone, pill: pill, spin: tone === 'wait' && /^Đang|ĐANG/.test(first) ? 1 : 0, page: p, title: tx3.title, note: tx3.note, rows: other, chips: chips, ring: s != null && /sau\s+\d+\s*giây/i.test(first) ? { s: s, key: 'st' } : null, icon: tone === 'ok' ? 'ok' : tone === 'err' ? 'err' : 'info', btns: hostButtons(el, ':scope > button, .armkt-filter-retry').filter(visibleBtn) };
    }
    if (id === 'armkt_auto_scan_push_success_banner') {
      t = ownText(el); s = secs(t);
      return { tone: 'ok', pill: 'ĐẨY THÀNH CÔNG', page: pageOf(t) || String((window.__armktScanOutcome || {}).pageId || ''), spin: s == null ? 1 : 0, title: s != null ? 'Sẽ quét PAGE tiếp theo' : 'Đang chuyển sang PAGE tiếp theo', ring: s != null ? { s: s, max: 3, key: 'ps' } : null, icon: 'ok' };
    }
    if (id === 'armkt_connection_recovery_status') {
      t = clean((el.querySelector('.armkt-connection-recovery-message') || {}).textContent); p = pageOf(t);
      var btns3 = hostButtons(el).filter(visibleBtn), head2 = t.split(' • '), pl = head2.length > 1 && head2[0].length <= 60 && head2[0] === head2[0].toUpperCase() ? head2.shift() : (btns3.length ? 'MẤT KẾT NỐI' : 'BỊ CHẶN');
      var body = head2.join(' • '), tx4 = split(body); s = secs(body);
      return { tone: btns3.length ? 'warn' : 'err', pill: pl.replace(/\s*\(.*$/, '').slice(0, 40), page: p, title: tx4.title, note: tx4.note, ring: s != null && btns3.length ? { s: s, key: 'cr' } : null, icon: btns3.length ? 'wifi' : 'lock', btns: btns3 };
    }
    if (id === 'armkt_run_conflict_countdown') {
      t = ownText(el); s = secs(t);
      return { tone: 'info', pill: 'CHỜ LƯỢT CŨ', title: 'Tự TIẾP TỤC GỬI khi lượt chạy cũ hết hạn', ring: s != null ? { s: s, max: 120, key: 'rc' } : null, spin: s == null ? 1 : 0, icon: 'clock' };
    }
    if (id === 'armkt_continue_wait_notice') { /* 2.5.4: CHẠY TIẾP đang chờ (lý do) / chưa tự gửi được — remote_continue_command_patch_v2.js */
      t = ownText(el); var tx7 = split(t), failed = el.getAttribute('data-kind') === 'failed';
      return { tone: failed ? 'warn' : 'wait', pill: failed ? 'CHƯA TỰ GỬI ĐƯỢC' : 'CHẠY TIẾP ĐANG CHỜ', spin: failed ? 0 : 1, title: tx7.title, note: tx7.note, icon: failed ? 'warn' : 'clock' };
    }
    if (el.classList.contains('armkt-resume-countdown')) {
      t = ownText(el); s = secs(t);
      var reload = /tải lại/i.test(t), lan = (m = /lần\s+(\d+\/\d+)/.exec(t)) ? m[1] : '';
      var pg = (m = /\(PAGE\s+([^)]+)\)/.exec(t)) ? m[1] : '', pid = /^\d{6,}$/.test(pg) ? pg : '';
      return { tone: 'info', pill: reload ? 'TỰ TIẾP TỤC' + (lan ? ' ' + lan : '') : 'TỰ CHẠY TIẾP', page: pid, meta: pid ? '' : (pg ? 'PAGE ' + pg : ''), title: reload ? 'Tiện ích vừa tải lại' : 'Chiến dịch đang dở được tự chạy tiếp', note: reload ? 'Tự TIẾP TỤC GỬI' : 'Gửi khách kế tiếp', ring: s != null ? { s: s, key: el.id } : null, spin: s == null ? 1 : 0, icon: 'retry' };
    }
    if (id === 'armkt_global_notification') {
      var sp = el.querySelector(':scope > span'); t = clean(sp ? sp.textContent : ownText(el));
      var okk = el.classList.contains('armkt-filter-notification-success'), ll = t.split('\n').filter(Boolean), tx5 = split(ll[0] || '');
      return { tone: okk ? 'ok' : 'err', pill: okk ? 'THÀNH CÔNG' : 'CẦN CHÚ Ý', title: tx5.title, note: tx5.note, rows: ll.slice(1), icon: okk ? 'ok' : 'warn', close: el.querySelector('#armkt_close_global_notification') };
    }
    return null;
  }

  /* ===== vẽ / cập nhật thẻ (chỉ phần đổi) ===== */
  function setHTML(node, html) { if (node.__h !== html) { node.innerHTML = html; node.__h = html; } }
  function card(el) {
    var c = el.__armktNc;
    if (!c) {
      c = document.createElement('div'); c.className = 'armkt-nc';
      c.innerHTML = '<div class="nc-r1"><span class="nc-pill"></span><span class="nc-meta"></span><span class="nc-time" hidden></span></div><div class="nc-pg"></div><div class="nc-r2"></div><div class="nc-side"></div><div class="nc-more"></div><div class="nc-qbs"></div><div class="nc-chips"></div><div class="nc-acts"></div>';
      el.__armktNc = c;
    }
    if (!c.querySelector('.nc-pg')) { var pg0 = document.createElement('div'); pg0.className = 'nc-pg'; c.insertBefore(pg0, c.querySelector('.nc-r2')); }
    if (c.parentNode !== el) el.appendChild(c);
    return c;
  }
  function render(el) {
    var sp; try { sp = specOf(el); } catch (e) { sp = null; }
    if (!sp) return unhost(el);
    /* 2.1.7: nhớ loại thẻ + lúc thẻ thành THÀNH CÔNG để chỉ giữ việc hiện tại (xem currentOnly). */
    if (sp.tone === 'ok' && el.__armktTone !== 'ok') el.__armktOkAt = Date.now();
    el.__armktTone = sp.tone; el.__armktSp = sp;
    /* classList.add/remove luôn ghi lại thuộc tính class (kể cả không đổi) → sinh bản ghi thay đổi → vẽ lại liên tục; chỉ ghi khi cần */
    if (!el.classList.contains('armkt-nc-host')) el.classList.add('armkt-nc-host');
    var c = card(el);
    /* 2.2.0: thẻ tiến trình quét = Mẫu C — thanh đầu (nhãn + giờ quét) + bảng ID PAGE / TÊN PAGE (bấm để sao chép, tên dài xuống dòng). */
    /* 2.2.2 (mẫu F): mọi thẻ thông báo dùng dải màu đầu thẻ (icon + nhãn) như thẻ đang quét; thẻ đang quét giữ đồng hồ trong dải. */
    c.className = 'armkt-nc k-' + sp.tone + (sp.close ? ' has-x' : '') + (sp.clock ? ' has-clock is-c' : ' is-c is-s');
    if (sp.clock) clockStart(); else c.querySelector('.nc-time').hidden = true;
    setHTML(c.querySelector('.nc-pill'), (sp.spin ? '<span class="nc-sp"></span>' : '') + esc(sp.pill));
    var name = sp.page ? pageName(sp.page) : '';
    /* 2.1.6: mọi thẻ có PAGE → ảnh PAGE + tên (1 dòng, dài thì “…” trước vòng giây) + ID bên dưới; bấm tên / ID để sao chép. Không có ảnh → chữ cái đầu. */
    setHTML(c.querySelector('.nc-meta'), sp.page ? '' : (sp.meta ? '<span class="nc-t">' + esc(sp.meta) + '</span>' : ''));
    var pgEl = c.querySelector('.nc-pg'), img = sp.page ? pageImg(sp.page) : '';
    if (pgEl.classList.contains('nc-pa') !== !!sp.page) pgEl.classList.toggle('nc-pa', !!sp.page);
    var letter = (name || 'P').replace(/^[^0-9A-Za-zÀ-ỹ]+/, '').charAt(0).toUpperCase() || 'P';
    setHTML(pgEl, sp.page ? '<span class="nc-av" aria-hidden="true"><b>' + esc(letter) + '</b>' + (img ? '<img src="' + esc(img) + '" alt="" referrerpolicy="no-referrer" decoding="async">' : '') + '</span>'
      + '<span class="nc-pn">' + (name ? '<button type="button" class="nc-cp nc-nm" data-copy="' + esc(name) + '" title="' + esc(name) + ' — bấm để sao chép tên PAGE">' + esc(name) + '</button>' : '')
      + '<button type="button" class="nc-cp nc-id" data-copy="' + esc(sp.page) + '" title="Bấm để sao chép ID PAGE">' + (name ? 'ID ' : 'PAGE ') + esc(sp.page) + '</button></span>' : '');
    setHTML(c.querySelector('.nc-r2'), sp.big != null
      ? '<span class="nc-big">' + esc(fmt(sp.big)) + '</span>' + (sp.unit ? '<span class="nc-u">' + esc(sp.unit) + '</span>' : '') + (sp.note ? '<span class="nc-note">· ' + esc(sp.note) + '</span>' : '')
      : '<span class="nc-ttl">' + esc(sp.title || '') + '</span>' + (sp.note ? '<span class="nc-note nc-wrap">' + esc(sp.note) + '</span>' : ''));
    c.querySelector('.nc-r2').classList.toggle('is-title', sp.big == null);
    /* vòng đếm: giữ mốc hết giờ, chỉ chỉnh lại khi lệch > 1,5 giây (không giật) */
    var side = c.querySelector('.nc-side'), r = sp.ring;
    if (r) {
      var now = Date.now(), st = el.__armktRing || {};
      if (r.fixed) { if (st.key !== r.key) st = { key: r.key, due: now + r.s * 1000, max: r.max }; }
      else {
        var due = now + r.s * 1000, max = r.max || 0;
        if (st.key !== r.key || !st.due || Math.abs(due - st.due) > 1500) { if (!max) max = (st.key === r.key && st.max && r.s <= st.max) ? st.max : Math.max(1, r.s); st = { key: r.key, due: due, max: max }; }
      }
      el.__armktRing = st;
      if (!side.querySelector('.nc-ring')) side.innerHTML = '<div class="nc-ring"><svg viewBox="0 0 46 46"><circle cx="23" cy="23" r="19" fill="none" class="nc-track" stroke-width="4"/><circle class="nc-prog" cx="23" cy="23" r="19" fill="none" stroke-width="4" stroke-linecap="round" stroke-dasharray="' + C + '"/></svg><b class="nc-rt"></b></div>', side.__h = '';
      side.__ring = st; ringLoop();
    } else {
      el.__armktRing = null; side.__ring = null;
      setHTML(side, '<span class="nc-badge">' + svg(sp.icon) + '</span>');
    }
    setHTML(c.querySelector('.nc-more'), (sp.rows || []).map(function (row) { return Array.isArray(row) ? '<div class="nc-row cd"><span>' + esc(row[0]) + '</span><em>' + esc(row[1]) + '</em></div>' : '<div class="nc-row">' + esc(row) + '</div>'; }).join(''));
    var qb = c.querySelector('.nc-qbs'); if (!qb) { qb = document.createElement('div'); qb.className = 'nc-qbs'; c.insertBefore(qb, c.querySelector('.nc-chips')); }
    setHTML(qb, sp.qbs || '');
    setHTML(c.querySelector('.nc-chips'), (sp.chips || []).map(function (ch) { return '<span class="nc-chip">' + esc(ch[0]) + ' <b>' + esc(ch[1]) + '</b></span>'; }).join(''));
    /* nút: bấm nút mới = bấm nút cũ (giữ nguyên chức năng) */
    var acts = c.querySelector('.nc-acts'), list = sp.btns || [], sig = list.map(function (b) { return clean(b.textContent) + (b.disabled ? '#d' : ''); }).join('|') + (sp.close ? '|x' : '');
    if (acts.__sig !== sig) {
      acts.__sig = sig; acts.innerHTML = '';
      list.forEach(function (b, i) {
        var n = document.createElement('button'); n.type = 'button'; n.className = 'nc-btn' + (i === 0 ? ' pri' : ''); n.textContent = clean(b.textContent); n.disabled = !!b.disabled;
        n.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); try { b.click(); } catch (e) {} });
        acts.appendChild(n);
      });
      if (sp.close) {
        var x = document.createElement('button'); x.type = 'button'; x.className = 'nc-x'; x.setAttribute('aria-label', 'Ẩn thông báo'); x.title = 'Ẩn thông báo'; x.textContent = '✕';
        x.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); try { sp.close.dispatchEvent(new MouseEvent('click', { bubbles: true })); } catch (e) {} });
        acts.appendChild(x);
      }
    }
    c.classList.toggle('no-acts', !list.length);
  }
  function unhost(el) { el.__armktSp = null; el.__armktTone = ''; if (el.classList.contains('armkt-nc-stale')) el.classList.remove('armkt-nc-stale'); if (el.classList.contains('armkt-nc-host')) el.classList.remove('armkt-nc-host'); if (el.__armktNc && el.__armktNc.parentNode === el) el.removeChild(el.__armktNc); }

  /* ===== thời gian đang quét (thay dòng "Đang quét: …") ===== */
  var clockIv = 0;
  var pad = function (n) { return String(n).padStart(2, '0'); };
  function clockTick() {
    var spots = document.querySelectorAll('#myModalABC .armkt-nc.has-clock .nc-time');
    if (!spots.length) { clearInterval(clockIv); clockIv = 0; return; }
    var row = document.getElementById('armkt_scan_elapsed_row'), v = document.getElementById('armkt_scan_elapsed_time'), st = document.getElementById('armkt_scan_elapsed_status');
    var txt = '', m = row && v && !row.classList.contains('d-none') && (/(\d+)\s*giờ\s*(\d+)\s*phút\s*(\d+)\s*giây/.exec(v.textContent || '') || /(\d+):(\d{2}):(\d{2})/.exec(v.textContent || '')); /* 2.2.1: đọc cả dạng xx:xx:xx */
    if (m) txt = pad(m[1]) + ':' + pad(m[2]) + ':' + pad(m[3]);
    var paused = !!(st && /dừng/i.test(st.textContent || ''));
    var html = txt ? svg('clock') + '<span>Đã quét ' + esc(txt) + '</span>' : '';
    var shown = false; /* thẻ khôi phục quét + thẻ tiến trình cùng hiện → chỉ ghi thời gian ở thẻ đầu tiên đang thấy */
    spots.forEach(function (el) {
      var on = !!txt && !shown && el.closest('.armkt-nc-host').getClientRects().length > 0; if (on) shown = true;
      if (el.__h !== html) { el.innerHTML = html; el.__h = html; }
      if (el.hidden === on) el.hidden = !on;
      if (el.classList.contains('is-paused') !== paused) el.classList.toggle('is-paused', paused);
      el.title = paused ? 'Đang dừng quét — thời gian đã quét' : 'Thời gian đang quét';
    });
  }
  function clockStart() { if (!clockIv) clockIv = setInterval(clockTick, 500); setTimeout(clockTick, 0); }

  /* ===== vòng đếm xoay mượt ===== */
  var looping = false;
  function ringLoop() {
    if (looping) return; looping = true;
    var tick = function () {
      var rings = document.querySelectorAll('#myModalABC .armkt-nc .nc-side'), any = false, now = Date.now();
      rings.forEach(function (side) {
        var st = side.__ring; if (!st) return; any = true;
        var rem = (st.due - now) / 1000, frac = Math.max(0, Math.min(1, rem / (st.max || 1)));
        var pr = side.querySelector('.nc-prog'), tx = side.querySelector('.nc-rt');
        if (pr) pr.style.strokeDashoffset = String(C * (1 - frac));
        var label = rem > 0 ? secOnly(rem) : '…'; if (tx && tx.textContent !== label) { tx.textContent = label; tx.classList.toggle('is-long', label.length > 3); }
      });
      if (any) requestAnimationFrame(tick); else looping = false;
    };
    requestAnimationFrame(tick);
  }

  /* ===== theo dõi (chỉ trong khung tiện ích, gom theo khung hình) ===== */
  var dirty = new Set(), queued = false, root = null, busy = false;
  function syncAll() {
    queued = false; busy = true;
    try {
      var hosts = root ? root.querySelectorAll(HOSTS) : [];
      hosts.forEach(function (el) { dirty.add(el); });
      dirty.forEach(function (el) {
        if (!el.isConnected) return;
        if (!el.matches(HOSTS)) { unhost(el); return; }
        try { render(el); } catch (e) {}
      });
      dirty.clear();
      try { currentOnly(hosts); } catch (e) {}
    } finally { busy = false; }
  }
  /* 2.1.7: vùng thông báo CHỈ HIỆN VIỆC HIỆN TẠI (chỉ đổi hiển thị, không đổi luồng): thẻ kết quả của bước trước
   * (THÀNH CÔNG, ĐẨY THÀNH CÔNG, QUÉT XONG… — loại "ok", không có nút) tự ẩn khi đã có việc đang diễn ra (ĐANG QUÉT,
   * CHỜ PHẢN HỒI, ĐANG XỬ LÝ…); không có việc nào đang chạy thì chỉ giữ thẻ kết quả mới nhất. Thẻ cần xử lý
   * (lỗi, TẠM DỪNG có nút, mất kết nối, gián đoạn…) luôn giữ tới khi mã cũ tự ẩn hoặc người dùng bấm. */
  function shownByOwner(el) { return el.isConnected && !el.hidden && !el.classList.contains('d-none') && el.style.display !== 'none'; }
  /* 2.7.1: thẻ quét chỉ hiện ở PHẦN 1 (CSS cuối styles.css ẩn ở PHẦN 2 / 3) → ở PHẦN 2 / 3 không tính là việc đang chạy. */
  function scanOffPart1(el) {
    if (el.id !== 'armkt_scan_progress' && el.id !== 'armkt_scan_recovery_notice') return false;
    var s1 = document.getElementById('step_1_container');
    return !!s1 && (s1.classList.contains('d-none') || s1.style.display === 'none');
  }
  function currentOnly(hosts) {
    var res = [], active = false, all = [];
    Array.prototype.forEach.call(hosts, function (el) {
      all.push(el);
      var sp = el.__armktSp; if (!sp || !shownByOwner(el) || scanOffPart1(el)) return;
      var acts = (sp.btns || []).length > 0;
      if (sp.tone === 'ok' && !acts) res.push(el);
      else if (sp.tone === 'wait' || sp.tone === 'info') active = true;
    });
    var keep = null;
    if (!active) res.forEach(function (el) { if (!keep || (el.__armktOkAt || 0) >= (keep.__armktOkAt || 0)) keep = el; });
    all.forEach(function (el) {
      var stale = res.indexOf(el) >= 0 && el !== keep;
      if (el.classList.contains('armkt-nc-stale') !== stale) el.classList.toggle('armkt-nc-stale', stale);
    });
  }
  function schedule() { if (!queued) { queued = true; requestAnimationFrame(syncAll); setTimeout(function () { if (queued) syncAll(); }, 400); } }
  /* chỉ quan tâm vùng thông báo + thông báo chung (đồng hồ, bảng khác trong khung tiện ích đổi liên tục → bỏ qua) */
  var WATCH = '#armkt_notice_zone, #armkt_global_notification';
  var touches = function (n) { return n.nodeType === 1 && (n.matches(WATCH) || n.querySelector(WATCH)); };
  function onMut(records) {
    if (busy) return;
    for (var i = 0; i < records.length; i++) {
      var r = records[i], t = r.target, el = t.nodeType === 1 ? t : t.parentElement;
      if (!el || el.closest('.armkt-nc')) continue; /* thay đổi bên trong thẻ của mình */
      if (el.closest(WATCH)) {
        var h = el.closest('.armkt-nc-host'); if (h) dirty.add(h);
        schedule();
      } else if (r.type === 'childList' && Array.prototype.some.call(r.addedNodes, touches)) schedule();
    }
  }
  function attach() {
    var m = document.getElementById('myModalABC'); if (!m || m === root) return;
    root = m; style();
    new MutationObserver(onMut).observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['data-state', 'data-qbs', 'class', 'hidden', 'style', 'disabled'] });
    schedule();
  }
  var tries = 0, iv = setInterval(function () { attach(); if (root || ++tries > 600) clearInterval(iv); }, 1000); attach();
  document.addEventListener('click', function (ev) {
    var f = ev.target && ev.target.closest && ev.target.closest('.armkt-nc .nc-qbs-full');
    if (f) { ev.preventDefault(); ev.stopPropagation(); try { if (typeof window.__armktQbsFull === 'function') window.__armktQbsFull(f.getAttribute('data-qbs-full') || ''); } catch (e) {} return; }
    var b = ev.target && ev.target.closest && ev.target.closest('.armkt-nc .nc-cp'); if (!b) return;
    ev.preventDefault(); ev.stopPropagation(); var t = b.getAttribute('data-copy') || '';
    var done = function () { b.classList.add('ok'); setTimeout(function () { b.classList.remove('ok'); }, 1200); };
    try { if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(done, function () {}); else { var a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(a); a.select(); document.execCommand('copy'); a.remove(); done(); } } catch (e) {}
  }, true);

  /* ===== giao diện (sáng / tối) ===== */
  function style() {
    if (document.getElementById('armkt-nc-style')) return;
    var Z = '#myModalABC .armkt-nc-host', N = '#myModalABC .armkt-nc', D = 'html[data-armkt-theme="dark"] #myModalABC .armkt-nc';
    /* nút trong thẻ: CSS cũ của từng thông báo (vd. #armkt_scan_recovery_notice button{…!important}) và nút IN HOA toàn tiện ích
     * cũng áp vào đây → tăng độ ưu tiên (2 id giả) + !important cho màu / chữ */
    var X = ':not(#armkt-nc-a):not(#armkt-nc-b)';
    var PM = function (d) { return 'url("data:image/svg+xml,' + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.6' stroke-linecap='round' stroke-linejoin='round'>" + d + '</svg>') + '")'; };
    var css = ''
      + Z + '{background:transparent!important;background-image:none!important;border:0!important;padding:0!important;box-shadow:none!important;font-size:0!important;line-height:0!important;color:transparent!important;min-height:0!important;text-align:left!important;animation:none!important;white-space:normal!important;display:block}'
      + Z + '[hidden],' + Z + '.d-none{display:none!important}'
      + Z + '.armkt-nc-stale:not(#armkt-nc-s1):not(#armkt-nc-s2){display:none!important}'
      + Z + '::before,' + Z + '::after{display:none!important;content:none!important}'
      /* thẻ chiếm đủ chiều ngang dù khung cũ là flex (thông báo chung: flex + span{flex:1}); vẫn ẩn được bằng style display:none */
      + Z + ':not([hidden]):not(.d-none):not([style*="display: none"]):not([style*="display:none"]){display:block!important}'
      + N + ' span{flex:0 1 auto;white-space:inherit}'
      + N + ' .nc-note.nc-wrap{flex:1 1 100%}'
      + Z + '>:not(.armkt-nc){display:none!important}'
      + N + '{--k:#0f766e;--kb:#ecf8f5;--kl:#bfe3d8;--card:#fff;--line:#e3ecee;--ink:#0f2530;--mut:#5b7380;--soft:#f5f9fa;--track:#e6eef0;position:relative;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:3px 12px;align-items:center;padding:8px 12px;border:1px solid var(--line);border-left:4px solid var(--k);border-radius:11px;background:var(--card);min-height:62px;font-size:13px;line-height:1.45;color:var(--ink);text-align:left;white-space:normal;box-sizing:border-box}'
      + N + '.k-wait{--k:#0f766e;--kb:#ecf8f5;--kl:#bfe3d8}' + N + '.k-info{--k:#1d4ed8;--kb:#eef3ff;--kl:#c9d7fb}' + N + '.k-warn{--k:#a16207;--kb:#fff7e6;--kl:#f2dcae}' + N + '.k-err{--k:#b42318;--kb:#fef1f0;--kl:#f5c9c4}' + N + '.k-ok{--k:#15803d;--kb:#e9f7ef;--kl:#bfe5cd}'
      + D + '{--card:#152329;--line:#2a3d45;--ink:#e4edf1;--mut:#9fb3bb;--soft:#182a31;--track:#22343c}'
      + D + '.k-wait{--k:#5fd0bd;--kb:#123330;--kl:#285a52}' + D + '.k-info{--k:#90baff;--kb:#18284a;--kl:#33507f}' + D + '.k-warn{--k:#edc376;--kb:#33291a;--kl:#6b512b}' + D + '.k-err{--k:#f39ca5;--kb:#3a1f22;--kl:#6e353b}' + D + '.k-ok{--k:#62cfaa;--kb:#15392f;--kl:#2a5a49}'
      + N + ' .nc-r1{display:flex;align-items:center;gap:8px;min-width:0}'
      + N + ' .nc-pg:empty{display:none}'
      + N + '.is-c{padding:0 0 8px;overflow:hidden}'
      + N + '.is-c .nc-r1{grid-column:1/-1;padding:6px 12px;background:var(--kb);border-bottom:1px solid var(--kl)}'
      + N + '.is-c .nc-meta{display:none}'
      + N + '.is-c .nc-time{color:var(--k);font-weight:700}'
      + N + '.is-c .nc-pg{grid-column:1;grid-row:2;display:grid;grid-template-columns:auto minmax(0,1fr);gap:3px 10px;align-items:start;padding:8px 0 0 12px;min-width:0;font-size:12.5px;line-height:1.4}'
      /* 2.0.0: hàng PAGE rỗng (thẻ ĐÃ DỪNG khôi phục, không có PAGE) phải ẩn — luật trên mạnh hơn .nc-pg:empty nên trước đây vẫn chiếm chỗ, đẩy tiêu đề xuống + vòng tròn lệch */
      + N + '.is-c .nc-pg:empty{display:none}'
      + N + '.is-c .nc-pg:empty~.nc-side{grid-row:2/span 4;align-self:center;margin-top:6px}' + N + '.is-c .nc-pg:empty~.nc-more,' + N + '.is-c .nc-pg:empty~.nc-qbs,' + N + '.is-c .nc-pg:empty~.nc-chips,' + N + '.is-c .nc-pg:empty~.nc-acts{grid-column:1}'
      + N + '.is-c .nc-k{color:var(--ink)!important;font-size:10.5px;font-weight:700;letter-spacing:.05em;white-space:nowrap;line-height:1.4;padding-top:1.5px}'
      + N + '.is-c .nc-v{min-width:0;white-space:normal;overflow-wrap:anywhere}'
      + N + '.is-c .nc-pg .nc-cp{display:inline;white-space:normal;overflow-wrap:anywhere;color:var(--ink)!important}'
      /* 2.2.3: chữ thẻ đang quét màu đậm (đen ở giao diện sáng, sáng ở giao diện tối) cho dễ đọc */
      + N + '.is-c .nc-v,' + N + '.is-c .nc-u,' + N + '.is-c .nc-note,' + N + '.is-c .nc-big{color:var(--ink)!important}'
      + N + '.is-c .nc-pg .nc-id{font-weight:700}' + N + '.is-c .nc-pg .nc-nm{font-weight:600}'
      /* 2.2.4: nhãn ID PAGE / TÊN PAGE màu nhạt hơn, giá trị (bấm để sao chép) màu đậm nhất — tối: trắng; không bị làm mờ khi nút bị khóa */
      + N + X + '.is-c .nc-k{color:var(--mut)!important}'
      + N + X + '.is-c .nc-pg .nc-cp{color:var(--ink)!important;opacity:1!important;filter:none!important}'
      + D + X + '.is-c .nc-pg .nc-cp{color:#fff!important}'
      + N + '.is-c .nc-side{grid-row:2;grid-column:2;margin:8px 12px 0 0}'
      + N + '.is-c .nc-pg:empty~.nc-side{grid-row:2/4}'
      + N + '.is-c .nc-r2{grid-column:1/-1;margin:6px 12px 0;padding-top:5px;border-top:1px dashed var(--line)}'
      + N + '.is-c .nc-pg:empty~.nc-r2{grid-column:1;margin-top:8px;padding-top:0;border-top:0}'
      + N + '.is-c .nc-more,' + N + '.is-c .nc-qbs,' + N + '.is-c .nc-chips,' + N + '.is-c .nc-acts{margin-left:12px;margin-right:12px}'
      + N + '.is-c.has-x .nc-r1{padding-right:34px}' + N + '.is-c.has-x .nc-side{margin-right:12px}'
      + N + ' .nc-pill{display:inline-flex;align-items:center;gap:5px;height:20px;padding:0 8px;border-radius:999px;background:var(--kb);border:1px solid var(--kl);color:var(--k);font-size:10.5px;font-weight:700;letter-spacing:.05em;white-space:nowrap;flex:none}'
      + N + ' .nc-meta{display:flex;align-items:baseline;gap:4px;min-width:0;font-size:12px;color:var(--mut);white-space:nowrap;overflow:hidden}'
      + N + ' .nc-meta .nc-t{overflow:hidden;text-overflow:ellipsis}'
      + N + ' .nc-cp{all:unset;cursor:copy;border-radius:4px;padding:0 2px;margin:0 -2px;border-bottom:1px dashed transparent}'
      + N + ' .nc-cp' + X + '{text-transform:none!important;outline:none!important;box-shadow:none!important;background:transparent;font:inherit!important;letter-spacing:normal!important;min-height:0!important;height:auto!important;line-height:inherit!important}'
      + N + ' .nc-cp:hover,' + N + ' .nc-cp:focus-visible{background:var(--soft);border-bottom-color:var(--mut)}'
      + N + ' .nc-cp.ok' + X + '{background:var(--kb)!important;color:var(--k)!important}'
      + N + ' .nc-id{color:var(--ink);font-weight:600;font-variant-numeric:tabular-nums;flex:none}'
      + N + ' .nc-nm{display:block;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
      + N + ' .nc-time{margin-left:auto;flex:none;display:inline-flex;align-items:center;gap:4px;padding-left:6px;font-size:12px;font-weight:600;color:var(--mut);font-variant-numeric:tabular-nums;white-space:nowrap}'
      + N + ' .nc-time[hidden]{display:none}'
      + N + ' .nc-time .nc-ic{width:13px;height:13px}'
      + N + ' .nc-time.is-paused{color:#b42318}' + D + ' .nc-time.is-paused{color:#f39ca5}'
      + '#myModalABC #armkt_scan_elapsed_row{display:none!important}'
      + N + ' .nc-r2{display:flex;align-items:baseline;gap:6px;min-width:0;white-space:nowrap;overflow:hidden}'
      + N + ' .nc-r2.is-title{white-space:normal;flex-wrap:wrap}'
      + N + ' .nc-big{font-size:21px;font-weight:700;line-height:1.1;font-variant-numeric:tabular-nums}'
      + N + ' .nc-u{font-size:12.5px;color:var(--mut)}'
      + N + ' .nc-ttl{font-size:14px;font-weight:700;line-height:1.35}'
      + N + ' .nc-note{font-size:12px;color:var(--mut);overflow:hidden;text-overflow:ellipsis}'
      + N + ' .nc-note.nc-wrap{white-space:normal;width:100%}'
      + N + ' .nc-side{grid-row:1/3;grid-column:2;width:46px;height:46px;position:relative;display:grid;place-items:center}'
      + N + ' .nc-ring{position:relative;width:46px;height:46px;display:grid;place-items:center}'
      + N + ' .nc-ring svg{position:absolute;inset:0;width:46px;height:46px;transform:rotate(-90deg)}'
      + N + ' .nc-track{stroke:var(--track)}' + N + ' .nc-prog{stroke:var(--k)}'
      + N + ' .nc-rt{position:relative;font-size:11.5px;font-weight:700;color:var(--k);font-variant-numeric:tabular-nums}'
      + N + ' .nc-rt:not(.is-long){font-size:13px}'
      + N + ' .nc-rt.is-long{font-size:8.5px;letter-spacing:-.2px}'
      + N + ' .nc-badge{display:grid;place-items:center;width:40px;height:40px;border-radius:50%;background:var(--kb);border:1px solid var(--kl);color:var(--k)}'
      + N + ' .nc-ic{width:19px;height:19px}'
      + N + ' .nc-more:empty,' + N + ' .nc-chips:empty,' + N + '.no-acts:not(.has-x) .nc-acts{display:none}'
      + N + ' .nc-more{grid-column:1/-1;display:flex;flex-direction:column;gap:4px;margin-top:4px;padding-top:6px;border-top:1px dashed var(--line);font-size:12.5px;line-height:1.45}'
      + N + ' .nc-row{display:flex;gap:6px;align-items:baseline}'
      + N + ' .nc-row::before{content:"";flex:none;width:5px;height:5px;border-radius:50%;background:var(--k);transform:translateY(-2px)}'
      + N + ' .nc-row.cd{justify-content:space-between}' + N + ' .nc-row.cd::before{display:none}'
      + N + ' .nc-row.cd em{font-style:normal;font-weight:700;font-variant-numeric:tabular-nums;color:var(--k);white-space:nowrap}'
      + N + ' .nc-qbs:empty{display:none}'
      + N + ' .nc-qbs{grid-column:1/-1;display:flex;flex-direction:column;gap:3px;margin-top:5px;padding-top:6px;border-top:1px dashed var(--line)}'
      + N + ' .nc-qbs-bar{display:flex;gap:3px;height:5px;margin-bottom:2px}'
      + N + ' .nc-qbs-bar i{display:block;border-radius:3px;background:var(--track)}'
      + N + ' .nc-qbs-bar i.is-done{background:var(--k)}' + N + ' .nc-qbs-bar i.is-on{background:var(--k);opacity:.5}'
      + N + ' .nc-qbs-bar i.is-skip{background:repeating-linear-gradient(135deg,var(--track) 0 4px,transparent 4px 7px);box-shadow:inset 0 0 0 1px var(--line)}'
      + N + ' .nc-qbs-row{display:grid;grid-template-columns:16px minmax(0,1fr) auto auto;gap:6px;align-items:center;min-height:19px;padding:1px 6px;border:1px solid transparent;border-radius:6px;font-size:11.5px;line-height:1.3;color:var(--ink)}'
      + N + ' .nc-qbs-row.is-on{border-color:var(--kl);background:var(--kb)}'
      + N + ' .nc-qbs-row.is-wait{opacity:.55}'
      + N + ' .nc-qbs-row.is-skip .nc-qbs-res{color:var(--mut);font-weight:600}'
      + N + ' .nc-qbs-n{display:grid;place-items:center;width:16px;height:16px;border-radius:50%;background:var(--soft);border:1px solid var(--line);font-size:9.5px;font-weight:700;color:var(--mut)}'
      + N + ' .nc-qbs-row.is-done .nc-qbs-n,' + N + ' .nc-qbs-row.is-on .nc-qbs-n{background:var(--k);border-color:var(--k);color:#fff}'
      + D + ' .nc-qbs-row.is-done .nc-qbs-n,' + D + ' .nc-qbs-row.is-on .nc-qbs-n{color:#0d1a20}'
      + N + ' .nc-qbs-t{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
      + N + ' .nc-qbs-rg{font-size:11px;color:var(--mut);white-space:nowrap;font-variant-numeric:tabular-nums}'
      + N + ' .nc-qbs-res{display:inline-flex;align-items:center;gap:4px;font-weight:700;color:var(--k);white-space:nowrap;font-variant-numeric:tabular-nums}'
      /* 2.6.2: giờ đủ "HH:MM:SS DD/MM/YYYY" dài hơn → thẻ hẹp (≤520px, vd. mobile 390px) đưa khoảng giờ xuống dòng dưới tên đoạn. */
      + N + ' .nc-qbs{container-type:inline-size}'
      + '@container (max-width:520px){' + N + ' .nc-qbs-row{grid-template-columns:16px minmax(0,1fr) auto;row-gap:0;padding:2px 6px}'
      + N + ' .nc-qbs-n{grid-column:1;grid-row:1}' + N + ' .nc-qbs-t{grid-column:2;grid-row:1}' + N + ' .nc-qbs-res{grid-column:3;grid-row:1}'
      + N + ' .nc-qbs-rg{grid-column:2/4;grid-row:2;white-space:normal}}'
      + N + ' .nc-qbs-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:2px;font-size:11.5px;color:var(--mut)}'
      + N + ' .nc-qbs-foot b{color:var(--ink);font-weight:700;font-variant-numeric:tabular-nums}'
      + N + ' .nc-qbs-full' + X + '{height:24px!important;min-height:24px!important;padding:0 10px!important;font-size:10.5px!important;flex:none}'
      + N + ' .nc-chips{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:5px;margin-top:4px}'
      + N + ' .nc-chip{display:inline-flex;gap:4px;align-items:baseline;padding:2px 8px;border-radius:7px;background:var(--soft);border:1px solid var(--line);font-size:11.5px;color:var(--mut);white-space:nowrap}'
      + N + ' .nc-chip b{color:var(--ink);font-weight:700;font-variant-numeric:tabular-nums}'
      + N + ' .nc-acts{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}'
      + N + ' .nc-btn' + X + '{display:inline-flex!important;align-items:center;justify-content:center;height:30px!important;min-height:30px!important;padding:0 12px!important;border-radius:7px!important;border:1px solid var(--kl)!important;background:var(--card)!important;color:var(--k)!important;font-size:11.5px!important;font-weight:700!important;line-height:1!important;font-family:inherit;letter-spacing:.03em;text-transform:uppercase!important;cursor:pointer;margin:0!important;box-shadow:none!important;width:auto!important}'
      + N + ' .nc-btn.pri' + X + '{background:var(--k)!important;border-color:var(--k)!important;color:#fff!important}'
      + N + ' .nc-btn' + X + ':disabled{opacity:.55;cursor:default}'
      + D + ' .nc-btn' + X + '{background:#12232d!important;border-color:#2f4652!important;color:#c3d3da!important}'
      + D + ' .nc-btn.pri' + X + '{background:rgba(24,163,131,.16)!important;border-color:rgba(95,208,178,.55)!important;color:#7fe0c6!important}'
      + D + ' .nc-btn.pri' + X + ':hover:not(:disabled){background:rgba(24,163,131,.26)!important;border-color:rgba(95,208,178,.75)!important;color:#9bead4!important}'
      + D + ' .nc-btn' + X + ':not(.pri):hover:not(:disabled){border-color:#46616d!important;color:#e4edf1!important}'
      + N + ' .nc-x' + X + '{position:absolute!important;background:transparent!important;border:0!important;box-shadow:none!important;min-height:0!important}'
      + N + ' .nc-x{position:absolute;top:6px;right:6px;width:22px;height:22px;display:grid;place-items:center;border:0;border-radius:6px;background:transparent;color:var(--mut);cursor:pointer;font-size:14px;line-height:1;padding:0}'
      + N + '.has-x .nc-r1{padding-right:22px}' + N + '.has-x .nc-side{margin-right:18px}'
      + N + ' .nc-sp{width:10px;height:10px;border-radius:50%;border:1.6px solid currentColor;border-right-color:transparent;animation:armktNcSpin .9s linear infinite;flex:none;box-sizing:border-box}'
      + '@keyframes armktNcSpin{to{transform:rotate(360deg)}}@media (prefers-reduced-motion:reduce){' + N + ' .nc-sp{animation:none}}'
      /* 2.1.6: khối PAGE có ảnh — tên trên (1 dòng …), ID dưới; nằm cột trái cạnh vòng giây */
      + N + ' .nc-pg.nc-pa,' + N + '.is-c .nc-pg.nc-pa{display:flex;align-items:center;gap:10px;grid-column:1;min-width:0;line-height:1.3}'
      + N + ' .nc-pg.nc-pa{padding:6px 0 2px}' + N + '.is-c .nc-pg.nc-pa{padding:8px 0 0 12px}'
      + N + ' .nc-pg.nc-pa~.nc-side{grid-row:1/4}' + N + '.is-c .nc-pg.nc-pa~.nc-side{grid-row:2;align-self:center}'
      + N + ' .nc-av{position:relative;flex:none;width:38px;height:38px;border-radius:50%;overflow:hidden;display:grid;place-items:center;background:linear-gradient(135deg,#0b8a6f,#2bb08c);box-shadow:0 0 0 2px var(--card),0 0 0 3px var(--kl)}'
      + N + ' .nc-av b{color:#fff;font-size:15px;font-weight:600;line-height:1}'
      + N + ' .nc-av img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border:0;display:block}'
      + N + ' .nc-pn{display:flex;flex-direction:column;min-width:0;flex:1 1 auto;gap:1px}'
      + N + ' .nc-pg.nc-pa .nc-cp{display:block;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;overflow-wrap:normal;opacity:1!important;filter:none!important}'
      + N + ' .nc-pg.nc-pa .nc-nm' + X + '{font-size:14px!important;font-weight:600!important;line-height:1.3!important;color:var(--ink)!important}'
      + N + ' .nc-pg.nc-pa .nc-id' + X + '{font-size:12px!important;font-weight:500!important;line-height:1.3!important;color:var(--mut)!important;font-variant-numeric:tabular-nums}'
      + D + ' .nc-pg.nc-pa .nc-nm,' + D + '.is-c .nc-pg.nc-pa .nc-nm{color:var(--ink)!important}' + D + ' .nc-pg.nc-pa .nc-id,' + D + '.is-c .nc-pg.nc-pa .nc-id{color:var(--mut)!important}'
      /* 2.2.2 (mẫu F): viên nhãn cao 30px, icon 15px theo loại (! lỗi/tạm dừng · ✓ thành công · i thông tin), chữ 12px; trong dải đầu thẻ thì thành chữ + icon trên nền dải */
      + N + ' .nc-pill{height:30px;padding:0 12px;border-radius:8px;font-size:12px;letter-spacing:.06em;gap:8px;line-height:1}'
      + N + ' .nc-pill::before{content:"";flex:none;width:15px;height:15px;background:currentColor;-webkit-mask:var(--pm) center/contain no-repeat;mask:var(--pm) center/contain no-repeat}'
      + N + ' .nc-pill:has(.nc-sp)::before{display:none}'
      + N + '.k-err,' + N + '.k-warn{--pm:' + PM(IC.warn) + '}' + N + '.k-ok{--pm:' + PM(IC.ok) + '}' + N + '.k-info,' + N + '.k-wait{--pm:' + PM(IC.info) + '}'
      + N + '.is-c .nc-pill{height:auto;padding:0;border:0;background:transparent}'
      + N + '.is-c .nc-r1{min-height:34px;box-sizing:border-box;padding-top:0;padding-bottom:0}'
      + N + '.is-s.has-x .nc-x{top:6px}'
      + N + '.is-s .nc-pg:empty~.nc-r2{margin-top:10px}' + N + '.is-s .nc-side{margin-top:10px}'
      + N + '.is-s .nc-meta{display:flex;margin-left:auto;padding-right:4px}' + N + '.is-s.has-x .nc-meta{padding-right:22px}'
      /* thẻ ĐÃ DỪNG (lỗi ảnh / đăng nhập / checkpoint) giữ cấu trúc riêng, chỉ đổi khung cho đồng bộ */
      + '#myModalABC #armkt_stop_notice_box{border-radius:11px!important;border-left-width:4px!important;box-shadow:none!important}';
    var s = document.createElement('style'); s.id = 'armkt-nc-style'; s.textContent = css;
    (document.head || document.documentElement).appendChild(s);
  }
})();
