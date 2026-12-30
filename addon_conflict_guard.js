/*
 * 2.7.1: CẢNH BÁO XUNG ĐỘT TIỆN ÍCH.
 * Giao diện AutoRMKT được gắn thẳng vào trang Facebook với ID cố định (myModalABC, btn_send_message…), kế thừa từ bộ mã
 * FB Auto. Một tiện ích khác cùng gốc (hoặc bất kỳ tiện ích nào tìm nút theo các ID này) có thể đổi chữ / icon nút của
 * AutoRMKT và nuốt lần bấm → khách bấm GỬI TIN NHẮN mà không có gì xảy ra, Chẩn đoán cũng không ghi gì.
 * Lớp này chỉ ĐỌC trang, không chặn / không sửa thao tác nào. Coi là xung đột khi có dấu hiệu mã AutoRMKT không tự tạo ra:
 *  - 1 trong các ID chính của AutoRMKT xuất hiện từ 2 lần trên trang (mã AutoRMKT không nhân bản các phần tử này);
 *  - nút GỬI TIN NHẮN / TIẾP TỤC GỬI ở PHẦN 2 không còn icon máy bay giấy hoặc chữ gốc (mã AutoRMKT không đổi nội dung 2 nút này).
 * Khi phát hiện: thẻ XUNG ĐỘT TIỆN ÍCH ở vùng thông báo (vẽ bởi notice_cards_mau2.js) + 1 dòng Chẩn đoán (loại "alert").
 * Hết dấu hiệu (khách tắt tiện ích kia, tải lại) thì thẻ tự ẩn.
 */
(function () {
  'use strict';
  if (window.__armktAddonConflictGuard) return;
  window.__armktAddonConflictGuard = true;

  var CARD_ID = 'armkt_addon_conflict';
  var IDS = ['myModalABC', 'btn_send_message', 'btn_continue_send_message_step_2', 'btn_next_step', 'step_1_container',
    'step_2_container', 'step_3_container', 'list_customer', 'page_select', 'fchat_ai_scan', 'armkt_unified_scan_button', 'armkt_notice_zone'];
  /* nét đầu của icon máy bay giấy trong popup.html (2 nút gửi ở PHẦN 2 dùng chung) */
  var PLANE = 'M18.3334 1.66699L9.16675 10.8337';
  var BUTTONS = [['btn_send_message', 'gửi tin nhắn', 'GỬI TIN NHẮN'], ['btn_continue_send_message_step_2', 'tiếp tục gửi', 'TIẾP TỤC GỬI']];
  var FIREFOX = (function () { try { return /^moz-extension:/i.test(chrome.runtime.getURL('')); } catch (_) { return false; } })();
  var lastKey = '', noted = {};

  function norm(t) { return String(t || '').replace(/\s+/g, ' ').trim().toLowerCase(); }
  function count(id) { try { return document.querySelectorAll('[id="' + id + '"]').length; } catch (_) { return 0; } }

  function findings() {
    var out = [];
    IDS.forEach(function (id) { var n = count(id); if (n > 1) out.push({ key: 'dup:' + id, text: 'ID "' + id + '" có ' + n + ' bản trên trang' }); });
    BUTTONS.forEach(function (b) {
      var el = document.getElementById(b[0]);
      if (!el) return;
      var hasPlane = false;
      try { hasPlane = Array.prototype.some.call(el.querySelectorAll('svg path'), function (p) { return String(p.getAttribute('d') || '').indexOf(PLANE) === 0; }); } catch (_) {}
      var text = norm(el.textContent);
      if (!hasPlane || text.indexOf(b[1]) < 0) out.push({ key: 'btn:' + b[0], text: 'Nút ' + b[2] + ' bị đổi thành "' + (String(el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40) || '(trống)') + '"' });
    });
    return out;
  }

  function render(list) {
    var zone = document.getElementById('armkt_notice_zone');
    var card = document.getElementById(CARD_ID);
    if (!list.length) { if (card) card.hidden = true; return; }
    if (!zone) return;
    if (!card) { card = document.createElement('div'); card.id = CARD_ID; card.setAttribute('role', 'alert'); }
    if (card.parentNode !== zone || zone.firstChild !== card) zone.insertBefore(card, zone.firstChild);
    var msg = 'Một tiện ích khác trên trình duyệt đang can thiệp vào AutoRMKT nên nút có thể không chạy. '
      + 'Mở ' + (FIREFOX ? 'about:addons' : 'chrome://extensions') + ', tắt các tiện ích khác (giữ AutoRMKT), rồi tải lại Facebook (F5). • '
      + list.map(function (f) { return f.text; }).join(' • ');
    if (card.textContent !== msg) card.textContent = msg;
    card.hidden = false;
  }

  function check() {
    var list;
    try { list = findings(); } catch (_) { return; }
    var key = list.map(function (f) { return f.key; }).join('|');
    if (key === lastKey && (!list.length || document.getElementById(CARD_ID))) return;
    lastKey = key;
    try { render(list); } catch (_) {}
    list.forEach(function (f) {
      if (noted[f.key]) return;
      noted[f.key] = 1;
      try { globalThis.__armktDiagHub && globalThis.__armktDiagHub.note('alert', 'Xung đột tiện ích khác: ' + f.text); } catch (_) {}
    });
  }

  /* Kiểm tra nhẹ (đếm vài ID + đọc 2 nút) mỗi 1,5 giây và ngay SAU lần bấm vào khung tiện ích.
     Không kiểm tra lúc đang nhấn: chèn thẻ giữa lúc nhấn và nhả chuột làm khung dịch chuyển → mất lần bấm (vd nút QUÉT). */
  setInterval(check, 1500);
  document.addEventListener('pointerdown', function (e) { try { if (e.target && e.target.closest && e.target.closest('#myModalABC')) setTimeout(check, 600); } catch (_) {} }, true);
})();
