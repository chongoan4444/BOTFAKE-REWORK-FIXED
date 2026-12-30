// ====== AutoRMKT TâmLAG - Send Success Popup Patch ======
// Mục tiêu (theo yêu cầu):
// - Khi GỬI TIN NHẮN xong (UI hiển thị nút "Gửi chiến dịch mới"),
//   hiển thị popup "GỬI THÀNH CÔNG".
// - Popup này KHÁC CSS so với popup "QUÉT THÀNH CÔNG" (scan_notify_patch.js)
//   để dễ phân biệt 2 phần.
//
// Nguyên tắc:
// - Không sửa logic gốc trong js/script.js (obfuscated)
// - Chỉ quan sát DOM để biết thời điểm gửi xong

(function () {
  const BTN_NEW_CAMPAIGN_ID = 'btn_create_new_campaign';
  // "Tiếp tục gửi" có thể xuất hiện ở step 2 hoặc step 3 (tùy luồng)
  // Theo yêu cầu mới: chỉ hiện popup "GỬI THÀNH CÔNG" khi:
  // - Nút "Gửi chiến dịch mới" xuất hiện
  // - Và KHÔNG xuất hiện nút "Tiếp tục gửi" (step 2/3 đều phải ẩn)
  const BTN_CONTINUE_STEP_2_ID = 'btn_continue_send_message_step_2';
  const BTN_CONTINUE_STEP_3_ID = 'btn_continue_send_message_step_3';
  const OVERLAY_ID = 'autoRMKTSendSuccessOverlay';
  const STYLE_ID = 'autoRMKTSendSuccessStyle';

  // Trạng thái nội bộ để tránh popup lặp vô hạn
  let lastVisible = false;
  let attached = false;

  function isHidden(el) {
    return !el || el.classList.contains('d-none') || el.style.display === 'none';
  }

  function isFinalSendDoneState() {
    const btnNew = document.getElementById(BTN_NEW_CAMPAIGN_ID);
    if (isHidden(btnNew)) return false;

    const btnContinue2 = document.getElementById(BTN_CONTINUE_STEP_2_ID);
    const btnContinue3 = document.getElementById(BTN_CONTINUE_STEP_3_ID);

    // Chỉ được coi là "xong" khi cả 2 nút "Tiếp tục gửi" đều không hiện.
    // (Nếu nút không tồn tại trong DOM thì xem như không xuất hiện.)
    return isHidden(btnContinue2) && isHidden(btnContinue3);
  }

  function ensureStyleOnce() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    // CSS mới để phân biệt với popup "QUÉT THÀNH CÔNG"
    // - Box nền xanh nhạt + viền xanh + badge check
    style.textContent = `
      #${OVERLAY_ID}{position:fixed;inset:0;background:rgba(0,0,0,.18);display:flex;align-items:center;justify-content:center;z-index:2147483647;}
      #${OVERLAY_ID} .autoRMKT-send-box{background:#E6F4FF;color:#0B2B46;min-width:280px;max-width:92vw;padding:18px 22px;border-radius:14px;font-weight:800;font-size:18px;line-height:1.3;box-shadow:0 12px 40px rgba(0,0,0,.22);position:relative;text-align:center;border:2px solid #04B8DC;}
      #${OVERLAY_ID} .autoRMKT-send-close{position:absolute;top:8px;right:10px;border:none;background:transparent;font-size:18px;cursor:pointer;line-height:1;color:#0B2B46;opacity:.85;}
      #${OVERLAY_ID} .autoRMKT-send-close:hover{opacity:1;}
      #${OVERLAY_ID} .autoRMKT-send-badge{display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:999px;background:#04B8DC;color:#fff;font-weight:900;margin:0 auto 10px auto;}
      #${OVERLAY_ID} .autoRMKT-send-text{margin-top:2px;}
    `;
    document.documentElement.appendChild(style);
  }

  function dispatchSendSuccessEvent() {
    try {
      window.dispatchEvent(new CustomEvent('armkt_send_success'));
    } catch (e) {
      // ignore
    }
  }

  // Luôn hiển thị popup GỬI THÀNH CÔNG cho cả chiến dịch chạy thủ công
  // và chiến dịch nhận lệnh CHẠY TIẾP từ PHP. Đồng thời xóa các cờ ẩn
  // còn sót lại từ phiên bản addon cũ để chúng không ảnh hưởng lần gửi sau.
  function clearLegacyRemoteContinueSuppressFlags() {
    window.__armktSuppressNextSendSuccessPopup = false;
    try { sessionStorage.removeItem('armkt_suppress_next_send_success_popup_v1'); } catch (e) {}
  }

  function showSendSuccessPopup() {
    try {
      // Cả chiến dịch chạy trực tiếp từ addon và chiến dịch CHẠY TIẾP từ PHP
      // đều hiển thị cùng popup hoàn tất.
      clearLegacyRemoteContinueSuppressFlags();
      const old = document.getElementById(OVERLAY_ID);
      if (old) old.remove();

      ensureStyleOnce();

      const overlay = document.createElement('div');
      overlay.id = OVERLAY_ID;

      const box = document.createElement('div');
      box.className = 'autoRMKT-send-box';

      const close = document.createElement('button');
      close.className = 'autoRMKT-send-close';
      close.type = 'button';
      close.textContent = '×';

      const badge = document.createElement('div');
      badge.className = 'autoRMKT-send-badge';
      badge.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/></svg>'; // 6.5.9: icon máy bay giấy

      const txt = document.createElement('div');
      txt.className = 'autoRMKT-send-text';
      txt.textContent = 'GỬI THÀNH CÔNG';

      box.appendChild(close);
      box.appendChild(badge);
      box.appendChild(txt);
      // 2.8.8: dòng kết quả đọc từ 4 ô số trên giao diện — thân popup không còn trống (bản Demo / bộ CHẠY TIẾP đã dừng).
      try {
        const num = (id) => { const el = document.getElementById(id); const v = el ? String(el.textContent || '').replace(/\D/g, '') : ''; return v === '' ? null : Number(v); };
        const sent = num('fchat_ai_number_send'), total = num('fchat_ai_number_total'), ok = num('fchat_ai_number_success'), bad = num('fchat_ai_number_failure');
        if (ok !== null || bad !== null) {
          if (bad) txt.textContent = ok ? 'GỬI XONG · CÓ LỖI' : 'KHÔNG GỬI ĐƯỢC KHÁCH NÀO';
          const sum = document.createElement('div');
          sum.className = 'autoRMKT-send-summary';
          sum.textContent = (sent !== null && total ? 'Đã gửi xong ' + sent.toLocaleString('vi-VN') + '/' + total.toLocaleString('vi-VN') + ' · ' : '') + 'Thành công ' + (ok || 0).toLocaleString('vi-VN') + ' · Lỗi ' + (bad || 0).toLocaleString('vi-VN');
          box.appendChild(sum);
          // 2.8.9: bộ đối chiếu biên nhận (bản Full) đã có dòng kết quả riêng (.crs-lead) → ẩn dòng này để không lặp chữ.
          const syncSum = () => { sum.style.display = box.querySelector('.crs-lead') ? 'none' : ''; };
          try { new MutationObserver(syncSum).observe(box, { childList: true, subtree: true }); } catch (e) {}
          if (bad && window.__armktSendFailReason) {
            const why = document.createElement('div');
            why.className = 'autoRMKT-send-reason';
            why.textContent = 'Lỗi gặp nhiều nhất: ' + window.__armktSendFailReason;
            box.appendChild(why);
          }
        }
      } catch (e) {}
      overlay.appendChild(box);
      (document.body || document.documentElement).appendChild(overlay);

      const cleanup = () => {
        try {
          overlay.remove();
        } catch (e) {}
        document.removeEventListener('keydown', onKey, true);
      };

      const onKey = (ev) => {
        if (ev && ev.key === 'Escape') cleanup();
      };

      overlay.addEventListener(
        'click',
        (e) => {
          if (e && e.target === overlay) cleanup();
        },
        true
      );
      close.addEventListener('click', cleanup, true);
      document.addEventListener('keydown', onKey, true);

      // Thông báo cho các patch khác biết rằng chiến dịch đã GỬI THÀNH CÔNG.
      dispatchSendSuccessEvent();
    } catch (e) {
      // Im lặng để không ảnh hưởng luồng chính.
    }
  }

  function attachObserver() {
    if (attached) return true;

    const btn = document.getElementById(BTN_NEW_CAMPAIGN_ID);
    if (!btn) return false;

    // Init state: theo yêu cầu mới, trạng thái "xong" là tổ hợp điều kiện
    // (nút mới chiến dịch hiện + không có nút tiếp tục gửi)
    lastVisible = isFinalSendDoneState();

    const obs = new MutationObserver(() => {
      const done = isFinalSendDoneState();

      // Khi chuyển từ chưa-xong -> xong => hiển thị popup
      if (done && !lastVisible) {
        showSendSuccessPopup();
      }
      // Chiến dịch mới đã chạy → tắt hộp kết quả của chiến dịch trước.
      if (!done && document.getElementById('armkt_result_status')?.classList.contains('armkt-status-running')) document.getElementById(OVERLAY_ID)?.remove();

      lastVisible = done;
    });

    // Observe toàn document để bắt được cả thay đổi của 2 nút "Tiếp tục gửi"
    // (vì có thể chúng được show/hide mà không tác động trực tiếp lên btn_create_new_campaign)
    obs.observe(document.documentElement || document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['class', 'style'],
    });
    attached = true;
    return true;
  }

  function init() {
    clearLegacyRemoteContinueSuppressFlags();
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      if (attachObserver() || tries > 240) {
        clearInterval(timer);
      }
    }, 250);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
