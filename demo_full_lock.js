/*
 * 2.2.3 (chỉ bản Demo) — NÚT BẢN FULL CHỈ ĐỂ XEM.
 * Dựng lại đúng vị trí / hình dáng các nút chỉ có ở bản Full (ĐẨY PAGE LÊN SERVER HÀNG LOẠT, Lấy khách từ server,
 * GỬI RANDOM, Cài đặt mật khẩu, Nội dung + ảnh / video từ server) nhưng KHÔNG có mã xử lý của bản Full:
 *  - mỗi phần tử mang data-armkt-full-lock="<chức năng>", id riêng armkt_demo_lock_* (không trùng nút thật);
 *  - di chuột: dòng "Chức năng dành cho bản Full"; bấm: popup giới thiệu + NÂNG CẤP BẢN FULL / LIÊN HỆ ZALO / ĐỂ SAU;
 *  - không tự bật popup, chỉ khi khách bấm; mỗi chức năng báo máy chủ tối đa 1 lần / 60 giây (demo_lock_click).
 * Khi chưa đăng nhập Facebook, facebook_login_button_lock_patch.js khóa mọi nút như bản Full — giữ nguyên.
 * 2.2.4: popup = tiêu đề phẳng (ô khóa vàng + dòng CHỈ CÓ Ở BẢN FULL) + bảng so sánh Demo / Full + 1 nút NÂNG CẤP rộng,
 *  LIÊN HỆ ZALO / ĐỂ SAU dạng chữ; chỉ khóa nút GỬI RANDOM (không cả khối 4) và đưa nút TIẾP TỤC (#btn_next_step, mã của Demo)
 *  vào khối 4: có khách → hiện TIẾP TỤC, chưa có khách → hiện GỬI RANDOM khóa; đóng popup trả focus về nút chính (không về −/+).
 * 2.2.5: thêm thẻ 3 Lọc danh sách theo ngày nhắn tin (demo_date_filter.js) → Lấy khách từ server / Gửi đánh số 4 / 5.
 * 3.2.0: popup gọn lại — đầu 34px một dòng, mọi nút chung một hàng dưới cùng; cửa sổ thấp thì phần chữ tự cuộn, đầu và nút luôn thấy.
 */
(() => {
  'use strict';
  if (window.__armktDemoFullLock) return;
  window.__armktDemoFullLock = true;

  const FEATURES = {
    page_push: { label: 'ĐẨY PAGE LÊN SERVER HÀNG LOẠT', desc: 'Đẩy toàn bộ PAGE của hồ sơ lên máy chủ trong một lần để quản lý tập trung trên web làm việc.', pts: ['Chọn nhiều PAGE, đẩy một lần', 'Xem PAGE của mọi hồ sơ trên một màn hình', 'Chia khách cho nhiều hồ sơ, không gửi trùng'] },
    take_server: { label: 'LẤY KHÁCH TỪ SERVER', desc: 'Lấy 1–5.000 khách chưa gửi từ kho trên máy chủ cho PAGE đang chọn, không cần quét lại.', pts: ['Kho khách lưu trên máy chủ, đổi máy không mất', 'Nhiều hồ sơ cùng lấy, không trùng khách', 'Biết khách đã gửi, chưa gửi, lỗi'] },
    send_random: { label: 'GỬI RANDOM', desc: 'Tự chọn ngẫu nhiên PAGE còn khách trên máy chủ, tự điền và gửi liên tục.', pts: ['Chạy tự động trên nhiều hồ sơ', 'Tự chuyển PAGE khi hết khách', 'Tạm dừng khi Facebook giới hạn rồi chạy tiếp'] },
    server_content: { label: 'NỘI DUNG + ẢNH / VIDEO TỪ SERVER', desc: 'Soạn nội dung, ảnh, video một lần trên web làm việc, mọi hồ sơ tự dùng chung.', pts: ['Sửa một chỗ, mọi hồ sơ cập nhật', 'Có lịch sử nội dung và ảnh', 'Không phải chép tay sang từng hồ sơ'] },
    auto_login: { label: 'TỰ ĐỘNG ĐĂNG NHẬP LẠI', desc: 'Lưu mật khẩu Facebook để tiện ích tự đăng nhập lại khi bị đăng xuất và chạy tiếp.', pts: ['Tự đăng nhập lại khi Facebook đăng xuất', 'Chạy tiếp chiến dịch đang dở', 'Ít phải trông máy hơn'] }
  };
  const HOVER = 'Chức năng dành cho bản Full — bấm để xem chi tiết';
  const CONTACT_KEY = 'armkt_demo_lock_contact_v1';
  const ICON = {
    lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="10.5" width="16" height="10" rx="2"></rect><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"></path></svg>',
    up: '<svg class="armkt-btn-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4"></path><path d="m7 9 5-5 5 5"></path><path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"></path></svg>',
    take: '<svg class="armkt-btn-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M19 8v6"></path><path d="m16.5 11.5 2.5 2.5 2.5-2.5"></path></svg>',
    random: '<svg class="armkt-btn-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M16 3h5v5"></path><path d="M4 20 21 3"></path><path d="M21 16v5h-5"></path><path d="m15 15 6 6"></path><path d="M4 4l5 5"></path></svg>',
    pw: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="10.5" width="16" height="10" rx="2"></rect><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"></path><path d="M12 14.5v2"></path></svg>',
    x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18"></path><path d="m6 6 12 12"></path></svg>',
    ok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 5 5 9-10"></path></svg>',
    chat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"></path></svg>'
  };
  const tag = '<em class="armkt-full-tag">' + ICON.lock + 'FULL</em>'; // em: luật chung của tiện ích ép mọi span/b trong nút kế thừa cỡ chữ
  const mark = (el, key) => { el.setAttribute('data-armkt-full-lock', key); el.setAttribute('aria-disabled', 'true'); el.title = HOVER; return el; };
  const html = (s) => { const t = document.createElement('template'); t.innerHTML = s.trim(); return t.content.firstElementChild; };

  function pill(n) { return '<span class="armkt-vo-n" aria-hidden="true">' + n + '</span>'; }
  function addPill(el, n) { if (el && !el.querySelector(':scope > .armkt-vo-n')) el.insertAdjacentHTML('afterbegin', pill(n)); }

  function passwordGroup() {
    const g = html('<div class="armkt-profile-password-group armkt-demo-lock-pw"><label class="armkt-facebook-password-label">Mật khẩu<button type="button" class="btn btn-sm armkt-profile-options-link armkt-facebook-password-options">' + ICON.pw + '<span>Cài đặt mật khẩu</span>' + tag + '</button></label><span class="armkt-facebook-password-state" data-state="unsaved">Chưa lưu</span></div>');
    mark(g.querySelector('button'), 'auto_login');
    return g;
  }

  function build() {
    const s1 = document.getElementById('step_1_container');
    if (s1) {
      const head = document.getElementById('ketqua'), card1 = head && head.parentElement;
      if (card1 && card1.parentElement === s1) {
        card1.classList.add('armkt-vo-card1', 'armkt-vo-pagecard');
        addPill(head, 1);
        if (!document.getElementById('armkt_demo_lock_page_push')) {
          const row = html('<div class="armkt-catalog-open-row"><button type="button" id="armkt_demo_lock_page_push" class="armkt-catalog-open">' + ICON.up + '<span class="armkt-catalog-open-label">ĐẨY PAGE LÊN SERVER HÀNG LOẠT</span>' + tag + '</button></div>');
          mark(row.querySelector('button'), 'page_push');
          head.insertAdjacentElement('afterend', row);
        }
      }
      const cust = s1.querySelector(':scope > .armkt-section-customers');
      if (cust) { cust.classList.add('armkt-vo-card1'); addPill(cust.querySelector(':scope > label'), 2); }
      const anchor = document.getElementById('filter_box');
      if (anchor && anchor.parentElement === s1 && !document.getElementById('armkt_demo_lock_take')) {
        const take = html('<div class="armkt-server-customer-tools armkt-vo-take armkt-demo-lock-card" id="armkt_demo_lock_take"><div class="armkt-vo-take-head">' + pill(4) + '<b>Lấy khách từ server</b><span class="armkt-vo-pill">tối đa 5.000 / lần</span>' + tag + '</div>'
          + '<div class="armkt-server-take-group"><label class="armkt-vo-take-label" for="armkt_demo_lock_take_limit">Số khách mỗi lần</label><span class="armkt-vo-step"><button type="button" class="armkt-vo-dec" aria-label="Bớt 100 khách">−</button><input type="text" id="armkt_demo_lock_take_limit" class="form-control armkt-server-take-limit" value="500" readonly tabindex="-1" aria-label="Số khách hàng cần lấy"><button type="button" class="armkt-vo-inc" aria-label="Thêm 100 khách">+</button></span>'
          + '<button type="button" class="btn armkt-server-btn armkt-server-take-btn" id="armkt_demo_lock_take_btn">' + ICON.take + 'LẤY 500 KHÁCH HÀNG TỪ SERVER</button></div>'
          + '<div class="armkt-vo-take-note">Bấm − / + đổi 100 khách mỗi lần; gõ số tùy ý từ 1 đến 5.000.</div></div>');
        mark(take, 'take_server');
        const send = html('<div class="d-flex mt-3 armkt-vo-card1 armkt-vo-send armkt-demo-lock-card" id="armkt_demo_lock_send"><div class="armkt-vo-send-head">' + pill(5) + 'Gửi</div><button class="btn btn-primary" id="armkt_demo_lock_random" type="button">' + ICON.random + '<span>GỬI RANDOM</span>' + tag + '</button></div>');
        mark(send.querySelector('#armkt_demo_lock_random'), 'send_random'); // 2.2.4: chỉ khóa nút, khối 4 còn chứa TIẾP TỤC
        anchor.insertAdjacentElement('afterend', take);
        take.insertAdjacentElement('afterend', send);
      }
    }
    for (const id of ['armkt_chrome_profile_setting', 'armkt_chrome_profile_setting_step_2']) {
      const row = document.getElementById(id);
      if (!row || row.querySelector('.armkt-demo-lock-pw')) continue;
      // Giống bản Full (auto_login_recovery_content.js): cụm Mật khẩu bên trái, cụm Tên hồ sơ (giữ nguyên phần tử cũ) bên phải.
      let group = row.querySelector(':scope > .armkt-profile-name-group');
      if (!group) { group = document.createElement('div'); group.className = 'armkt-profile-name-group'; while (row.firstChild) group.append(row.firstChild); row.append(group); }
      row.insertBefore(passwordGroup(), group);
    }
    nextIntoSend();
    const s2 = document.getElementById('step_2_container');
    if (s2 && !document.getElementById('armkt_demo_lock_content')) {
      const c = html('<div id="armkt_demo_lock_content" class="armkt-demo-lock-src armkt-demo-lock-card"><span class="armkt-demo-lock-switch" aria-hidden="true"><i></i></span><b>LẤY NỘI DUNG + ẢNH / VIDEO TỪ SERVER</b><span class="armkt-demo-lock-src-state">TẮT</span>' + tag + '<span class="armkt-demo-lock-src-note">Nguồn: nội dung bạn nhập bên dưới (bản Demo)</span></div>');
      mark(c, 'server_content');
      const after = document.getElementById('armkt_result_profile_display_step_2');
      if (after && after.parentElement === s2) after.insertAdjacentElement('afterend', c); else s2.insertAdjacentElement('afterbegin', c);
    }
  }

  /* 2.2.4: nút TIẾP TỤC (của Demo, bấm được) nằm trong khối 4 — có danh sách khách thì thay chỗ GỬI RANDOM khóa. */
  function syncSend() {
    const send = document.getElementById('armkt_demo_lock_send'), next = document.getElementById('btn_next_step');
    if (send) send.classList.toggle('is-next', !!(next && send.contains(next) && !next.classList.contains('d-none')));
  }
  function nextIntoSend() {
    const send = document.getElementById('armkt_demo_lock_send'), next = document.getElementById('btn_next_step');
    if (!send || !next) return;
    if (!send.contains(next)) {
      const home = next.parentElement;
      send.appendChild(next);
      if (home && home !== send && !home.children.length) home.classList.add('armkt-demo-next-home');
    }
    if (!next.__armktDemoObs) { next.__armktDemoObs = true; new MutationObserver(syncSend).observe(next, { attributes: true, attributeFilter: ['class'] }); }
    syncSend();
  }

  /* ===== Popup giới thiệu chức năng ===== */
  let box = null, last = null, contact = null;
  const fallbackBase = (() => { try { const h = (chrome.runtime.getManifest().host_permissions || []).find(x => !/facebook|instagram/.test(x)); return h ? h.replace(/\/\*$/, '') : 'https://autormkt.com'; } catch (_) { return 'https://autormkt.com'; } })();
  const safeUrl = (u) => { try { const x = new URL(String(u || '')); return /^https:$/.test(x.protocol) ? x.href : ''; } catch (_) { return ''; } };
  try { chrome.storage.local.get(CONTACT_KEY, (r) => { if (r && r[CONTACT_KEY]) contact = r[CONTACT_KEY]; }); } catch (_) {}

  function paintContact() {
    if (!box) return;
    const up = box.querySelector('[data-act="upgrade"]'), za = box.querySelector('[data-act="zalo"]');
    up.dataset.url = safeUrl(contact && contact.upgrade) || (fallbackBase + '/?page=billing');
    const z = safeUrl(contact && contact.zalo) || safeUrl(contact && contact.messenger);
    za.hidden = !z; za.dataset.url = z;
    za.querySelector('span').textContent = contact && safeUrl(contact.zalo) ? 'LIÊN HỆ ZALO' : 'NHẮN TIN TƯ VẤN';
    za.title = contact && contact.zalo_phone ? 'Zalo ' + contact.zalo_phone : '';
  }
  function closeBox() { if (!box) return; box.remove(); box = null; if (last && last.focus) try { last.focus({ preventScroll: true }); } catch (_) {} }
  function openBox(key, from) {
    const f = FEATURES[key]; if (!f) return;
    closeBox(); last = from;
    box = html('<div class="armkt-demo-lock-overlay" role="presentation"><div class="armkt-demo-lock-dialog" role="dialog" aria-modal="true" aria-labelledby="armkt_demo_lock_title">'
      + '<div class="armkt-demo-lock-head"><span class="armkt-demo-lock-ic">' + ICON.lock + '</span><h3 id="armkt_demo_lock_title"></h3><small>CHỈ CÓ Ở BẢN FULL</small><button type="button" class="armkt-demo-lock-x" data-act="close" aria-label="Đóng">' + ICON.x + '</button></div>'
      + '<div class="armkt-demo-lock-body"><p></p><table class="armkt-demo-lock-cmp"><thead><tr><th>Chức năng</th><th>Demo</th><th>Full</th></tr></thead><tbody></tbody></table></div>'
      + '<div class="armkt-demo-lock-acts"><button type="button" class="armkt-demo-lock-up" data-act="upgrade">' + ICON.up + 'NÂNG CẤP BẢN FULL</button>'
      + '<button type="button" class="armkt-demo-lock-zalo" data-act="zalo" hidden>' + ICON.chat + '<span>LIÊN HỆ ZALO</span></button><button type="button" class="armkt-demo-lock-later" data-act="close">ĐỂ SAU</button></div></div></div>');
    box.querySelector('h3').textContent = f.label;
    box.querySelector('.armkt-demo-lock-body p').textContent = f.desc;
    const tb = box.querySelector('tbody');
    for (const p of f.pts) { const tr = document.createElement('tr'); tr.innerHTML = '<td></td><td class="is-no">' + ICON.x + '</td><td class="is-ok">' + ICON.ok + '</td>'; tr.firstChild.textContent = p; tb.appendChild(tr); }
    box.addEventListener('click', (e) => {
      if (e.target === box) return closeBox();
      const b = e.target.closest('[data-act]'); if (!b) return;
      if (b.dataset.act === 'close') return closeBox();
      if (b.dataset.url) { window.open(b.dataset.url, '_blank', 'noopener'); closeBox(); }
    });
    paintContact();
    // Đặt trong khung tiện ích (#myModalABC) để bẫy focus của hộp thoại tiện ích không kéo focus ra khỏi popup.
    (document.getElementById('myModalABC') || document.body).appendChild(box);
    box.querySelector('[data-act="upgrade"]').focus();
    report(key);
  }

  const sent = {};
  function report(key) {
    if (sent[key] && Date.now() - sent[key] < 60000) return;
    sent[key] = Date.now();
    try {
      chrome.runtime.sendMessage({ type: 'armkt_demo_full_lock', feature: key }, (r) => {
        void chrome.runtime.lastError;
        if (r && r.ok && r.contact && typeof r.contact === 'object') {
          contact = r.contact; paintContact();
          try { chrome.storage.local.set({ [CONTACT_KEY]: contact }); } catch (_) {}
        }
      });
    } catch (_) {}
  }

  // Bấm vào phần tử khóa: chặn mọi xử lý khác, mở popup (chỉ khi khách tự bấm).
  document.addEventListener('click', (e) => {
    const el = e.target && e.target.closest && e.target.closest('[data-armkt-full-lock]');
    if (!el) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!e.isTrusted) return;
    // Khối Lấy khách khóa cả khối: trả focus về nút LẤY KHÁCH, không về −/+ (2.2.4: tránh viền "đang nhập" sáng sau khi đóng popup).
    openBox(el.getAttribute('data-armkt-full-lock'), el.tagName === 'BUTTON' ? el : (el.querySelector('#armkt_demo_lock_take_btn') || el.querySelector('button')));
  }, true);

  document.addEventListener('keydown', (e) => { if (box && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeBox(); } }, true);

  // 2.2.4: dựng ngay trong cùng lượt khi bảng tiện ích vừa có mà các khối khóa chưa có (tránh hiện 1 khúc rồi mới hiện nốt).
  // Trước đây chỉ hẹn 150 ms và hẹn lại mỗi lần trang Facebook đổi DOM, nên có lúc trễ cả giây.
  const missing = () => !!document.getElementById('step_1_container') && (!document.getElementById('armkt_demo_lock_page_push') || !document.getElementById('armkt_demo_lock_take') || !document.getElementById('armkt_demo_lock_send'));
  let timer = 0;
  new MutationObserver(() => {
    if (missing()) { try { build(); } catch (e) {} }
    if (!timer) timer = setTimeout(() => { timer = 0; build(); }, 150);
  }).observe(document.documentElement, { childList: true, subtree: true });
  build();
})();
