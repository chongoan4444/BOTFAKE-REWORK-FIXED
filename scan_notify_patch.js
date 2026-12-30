// ====== AutoRMKT TâmLAG - Scan Notify Patch ======
// Mục tiêu (theo yêu cầu):
// - Khi "QUÉT KHÁCH HÀNG" đang quét: spinner (xoáy xoáy) trong nút #search_customer sẽ hiện (bỏ class d-none)
// - Khi quét xong: spinner sẽ ẩn (thêm class d-none)
// - Ngay thời điểm spinner ẩn (sau khi đã từng hiện) => gửi message lên background để hiện thông báo:
//   "Quét Thành Công"
//
// Nguyên tắc:
// - Không đụng logic gốc trong js/script.js (obfuscated)
// - Chỉ quan sát DOM để biết thời điểm "quét xong"
// - BẢN SỬA 2026-08-20: Khi quét xong tự nhiên, gửi thêm tín hiệu để background đẩy cảnh báo QUÉT XONG lên PHP; bấm Dừng không gửi cảnh báo.

(function () {
  // BẢN SỬA 2026-08-27: QUÉT mới chạy spinner trong #search_customer, còn
  // QUÉT TIẾP (đặc biệt sau F5/tải lại trang) chạy spinner riêng trong
  // #continue_search_customer. Phải theo dõi CẢ HAI; nếu chỉ nhìn spinner QUÉT
  // thì lượt quét tiếp vẫn chạy tới cuối nhưng không phát armkt_scan_complete,
  // khiến luồng tự LỌC THEO ĐIỀU KIỆN + ĐẨY LÊN SERVER không được kích hoạt.
  const SPINNER_SELECTORS = [
    '#search_customer .fchat_ai_loading_send',
    '#continue_search_customer .fchat_ai_loading_send'
  ];
  const STOP_BTN_ID = 'fchat_ai_stop_scan';

  let wasSpinning = false; // đã từng thấy spinner hiện trong một lần QUÉT thật
  let ignoreNextFinish = false; // nếu user bấm Dừng thì bỏ qua lần spinner ẩn kế tiếp
  let attached = false;

  // PATCH 2026-07-10:
  // Chỉ công nhận quét khi người dùng thực sự bấm QUÉT/QUÉT TIẾP.
  // Trước đây spinner có thể nhấp nháy khi Fanpage được tải lại, làm phát sinh
  // armkt_scan_complete giả và lưu danh sách khách hàng cũ sang PAGE vừa chọn.
  let explicitScanArmed = false;
  let explicitScanPageId = '';
  let explicitScanRunId = 0,explicitScanIdentity='';
  let explicitScanArmedAt = 0;

  function getSelectedPageIdForScan() {
    try {
      const select = document.getElementById('page_select');
      const input = document.getElementById('page_id_input');
      const selected = String(select && select.value ? select.value : '').trim();
      const inputId = String(input && input.value ? input.value : '').trim();
      return selected || inputId;
    } catch (_) {
      return '';
    }
  }

  function armExplicitScanFromClick(event) {
    try {
      const raw = event && event.target;
      const button = raw && raw.closest ? raw.closest('button') : raw;
      const id = button && button.id ? button.id : '';
      if (id !== 'search_customer' && id !== 'continue_search_customer') return;

      const pageId = getSelectedPageIdForScan();
      if (!pageId) return;

      explicitScanArmed = true;
      explicitScanPageId = pageId;
      explicitScanRunId += 1;explicitScanIdentity=crypto.randomUUID();
      explicitScanArmedAt = Date.now();
      wasSpinning = false;
      ignoreNextFinish = false;
    } catch (_) {}
  }

  document.addEventListener('click', armExplicitScanFromClick, true);
  window.addEventListener('armkt_scan_interrupted',()=>{ignoreNextFinish=true;explicitScanArmed=false;explicitScanPageId='';wasSpinning=false;});

  function getScanSpinners() {
    const result = [];
    SPINNER_SELECTORS.forEach((selector) => {
      const spinner = document.querySelector(selector);
      if (spinner && result.indexOf(spinner) === -1) result.push(spinner);
    });
    return result;
  }

  function isHidden(el) {
    return !el || el.classList.contains('d-none');
  }

  function hookStopButtonOnce() {
    const btn = document.getElementById(STOP_BTN_ID);
    if (!btn || btn.__autoRMKTStopHooked) return;
    btn.__autoRMKTStopHooked = true;
    btn.addEventListener(
      'click',
      () => {
        ignoreNextFinish = true;
        explicitScanArmed = false;
        explicitScanPageId = '';
        wasSpinning = false;
        setTimeout(() => {
          ignoreNextFinish = false;
        }, 1500);
      },
      true
    );
  }

  function getSelectedPageNameForScan() {
    try {
      const select = document.getElementById('page_select');
      if (!select) return '';
      const option = select.options && select.selectedIndex >= 0 ? select.options[select.selectedIndex] : null;
      return String(option && option.textContent ? option.textContent : '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 200);
    } catch (_) {
      return '';
    }
  }

  // BẢN SỬA 2026-08-22: Thông báo Chrome QUÉT THÀNH CÔNG phải luôn ưu tiên
  // Tên hồ sơ Chrome đang hiển thị trên addon. Storage chỉ là phương án dự phòng
  // để tránh mất tên nếu người dùng vừa sửa tên nhưng debounce lưu chưa kịp chạy.
  function getCurrentProfileNameForScanNotify() {
    return window.ArmktProfileIdentity ? window.ArmktProfileIdentity.getName() : "";
  }

  function notifyScanSuccess(pageId, runId, completedAt) {
    try {
      const currentProfileName = getCurrentProfileNameForScanNotify();
      chrome.storage.local.get({ armkt_chrome_profile_name: '' }, (result) => {
        try {
          const storedProfileName = String(
            result && result.armkt_chrome_profile_name
              ? result.armkt_chrome_profile_name
              : ''
          ).replace(/\s+/g, ' ').trim().slice(0, 40);
          const profileName = currentProfileName || storedProfileName;

          chrome.runtime.sendMessage({
            action: 'ARMT_SCAN_SUCCESS_NOTIFY_V2',
            profileName,
            pageId: String(pageId || '').trim(),
            pageName: getSelectedPageNameForScan(),
            runId: Number(runId) || 0,
          scanId:explicitScanIdentity,
            completedAt: Math.max(0, Number(completedAt) || Date.now())
          });
        } catch (e) {}
      });
    } catch (e) {
      // Im lặng để không ảnh hưởng luồng quét.
    }
  }

  // Phát sự kiện quét hoàn tất cho các chức năng đồng bộ còn lại.
  let lastCompleteDispatch = { pageId: '', at: 0 };
  function dispatchScanCompletedEvent(pageId, runId) {
    lastCompleteDispatch = { pageId: String(pageId || '').trim(), at: Date.now() };
    try {
      window.dispatchEvent(new CustomEvent('armkt_scan_complete', {
        detail: {
          completedAt: Date.now(),
          pageId: String(pageId || '').trim(),
          runId: Number(runId) || 0,
          scanId:explicitScanIdentity,
          source: 'explicit_scan'
        }
      }));
    } catch (e) {
      try {
        const event = document.createEvent('Event');
        event.initEvent('armkt_scan_complete', true, true);
        window.dispatchEvent(event);
      } catch (_) {}
    }
  }

  // Khi quét tự chạy đến hết dữ liệu, không còn lý do hiển thị hai nút
  // điều khiển Dừng / Quét Tiếp. Chỉ ẩn ở trạng thái hoàn tất tự nhiên;
  // trường hợp người dùng chủ động bấm Dừng vẫn giữ nút Quét Tiếp như cũ.
  function hideScanControlButtonsAfterFinish() {
    try {
      const stopButton = document.getElementById('fchat_ai_stop_scan');
      const continueButton = document.getElementById('continue_search_customer');

      if (stopButton) stopButton.classList.add('d-none');
      if (continueButton) continueButton.classList.add('d-none');
    } catch (e) {
      // Không ảnh hưởng luồng quét gốc nếu DOM vừa được thay thế.
    }
  }

  // ===== Popup "QUÉT THÀNH CÔNG" (theo yêu cầu mới) =====
  // - Hiển thị ngay khi spinner ẩn (quét xong)
    // - Có thể tắt bằng click ra ngoài / nút đóng / phím Esc
function showScanSuccessPopup(message) {
  // Popup dùng chung cho QUÉT THÀNH CÔNG và ĐÃ ĐẨY LÊN SERVER.
  // Khi đẩy tự động hoàn tất, popup cũ được xóa rồi dựng lại với nội dung mới.
  const OVERLAY_ID = 'autoRMKTScanSuccessOverlay';
  const STYLE_ID = 'autoRMKTScanSuccessStyle';
  const popupMessage = String(message || 'QUÉT THÀNH CÔNG').trim() || 'QUÉT THÀNH CÔNG';
  const isServerPushSuccess = popupMessage.replace(/\s+/g, ' ').trim().indexOf('ĐÃ ĐẨY LÊN SERVER') === 0;

  try {
    // Xóa popup cũ nếu còn
    const old = document.getElementById(OVERLAY_ID);
    if (old) old.remove();

    // Inject CSS 1 lần
    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement('style');
      style.id = STYLE_ID;
      style.textContent = `
        #${OVERLAY_ID}{position:fixed;inset:0;background:rgba(0,0,0,.18);font-family:"Segoe UI",Arial,sans-serif;display:flex;align-items:center;justify-content:center;z-index:2147483647;}
        #${OVERLAY_ID} .autoRMKT-scan-box{background:#ecfdf5;color:#065f46;min-width:280px;max-width:92vw;padding:18px 22px;border-radius:14px;font-weight:800;font-size:18px;line-height:1.3;box-shadow:0 12px 40px rgba(0,0,0,.22);position:relative;text-align:center;border:2px solid #10b981;}
        #${OVERLAY_ID} .autoRMKT-scan-box.is-server-push-success{background:#f5f3ff;color:#5b21b6;border-color:#8b5cf6;}
        html[data-armkt-theme=dark] #${OVERLAY_ID} .autoRMKT-scan-box{background:#12382d;color:#baf3d9;border-color:#52bf95;}
        html[data-armkt-theme=dark] #${OVERLAY_ID} .autoRMKT-scan-box.is-server-push-success{background:#2b2344;color:#ddd0ff;border-color:#8b6fbc;}
        #${OVERLAY_ID} .autoRMKT-scan-close{position:absolute;top:8px;right:10px;border:none;background:transparent;font-size:18px;cursor:pointer;line-height:1;color:#0B2B46;opacity:.85;}
        #${OVERLAY_ID} .autoRMKT-scan-box.is-server-push-success .autoRMKT-scan-close{color:#5b21b6;}
        #${OVERLAY_ID} .autoRMKT-scan-close:hover{opacity:1;}
        #${OVERLAY_ID} .autoRMKT-scan-badge{display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:999px;background:#10b981;color:#fff;font-weight:900;margin:0 auto 10px auto;}
        #${OVERLAY_ID} .autoRMKT-scan-box.is-server-push-success .autoRMKT-scan-badge{background:#8b5cf6;}
        #${OVERLAY_ID} .autoRMKT-scan-text{margin-top:2px;}
        #${OVERLAY_ID} .autoRMKT-scan-detail{margin-top:9px;font-size:13px;font-weight:500;line-height:1.6;}
        html[data-armkt-theme=dark] #${OVERLAY_ID} .ask-b button{background:rgba(24,163,131,.16)!important;border:1px solid rgba(95,208,178,.55)!important;color:#7fe0c6!important;}
      `;
      document.documentElement.appendChild(style);
    }

    // Tạo DOM popup
    const overlay = document.createElement('div');
    overlay.id = OVERLAY_ID;

    const box = document.createElement('div');
    box.className = 'autoRMKT-scan-box' + (isServerPushSuccess ? ' is-server-push-success' : '');

    const close = document.createElement('button');
    close.className = 'autoRMKT-scan-close';
    close.type = 'button';
    close.textContent = '×';

    const badge = document.createElement('div');
    badge.className = 'autoRMKT-scan-badge';
    badge.innerHTML = isServerPushSuccess ? '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 14.9A7 7 0 1 1 15.7 8h1.8a4.5 4.5 0 0 1 2.5 8.2"/><path d="M12 12v9"/><path d="m16 16-4-4-4 4"/></svg>' : '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/><path d="m8 11 2 2 4-4"/></svg>'; // 6.5.9

    const txt = document.createElement('div');
    txt.className = 'autoRMKT-scan-text';
    txt.textContent = popupMessage;

    // Popup ĐÃ ĐẨY LÊN SERVER là popup bắt buộc: không có nút đóng.
    // Popup QUÉT THÀNH CÔNG vẫn giữ nút đóng như cũ.
    if (!isServerPushSuccess) {
      box.appendChild(close);
    }
    box.appendChild(badge);
    box.appendChild(txt);
    const found=String((document.getElementById('list_customer')||{}).value||'').split('\n').filter((line)=>line.trim()).length;
    const detail=document.createElement('div');detail.className='autoRMKT-scan-detail';const dropped=Number(window.__armktDemoSentDropped)||0,sentText='Đã bỏ '+dropped.toLocaleString('vi-VN')+' khách đã gửi, chưa nhắn lại.'; /* 3.2.3: demo_date_filter.js */
    detail.textContent=(found?'Quét được '+found.toLocaleString('vi-VN')+' khách. '+(dropped?sentText+' ':'')+'Bấm TIẾP TỤC để soạn tin.':dropped?'PAGE này không có khách mới. '+sentText:'PAGE này chưa có khách nào nhắn tin.');box.appendChild(detail);

    if (isServerPushSuccess) {
      const reloadButton = document.createElement('button'); /* 3.1.8 */
      reloadButton.type = 'button';
      reloadButton.textContent = 'TẢI LẠI TRANG';
      reloadButton.addEventListener('click', () => location.reload());
      box.appendChild(reloadButton);
    }

    overlay.appendChild(box);

    (document.body || document.documentElement).appendChild(overlay);

    // Close handlers
    const cleanup = () => {
      try {
        overlay.remove();
      } catch (e) {}
      document.removeEventListener('keydown', onKey, true);
    };

    const onKey = (ev) => {
      if (ev && ev.key === 'Escape') cleanup();
    };

    // Chỉ popup QUÉT THÀNH CÔNG được phép đóng bằng click ngoài / nút × / Esc.
    // Popup ĐÃ ĐẨY LÊN SERVER phải tồn tại cho đến khi người dùng tải lại trang.
    if (!isServerPushSuccess) {
      overlay.addEventListener(
        'click',
        (e) => {
          if (e && e.target === overlay) cleanup();
        },
        true
      );

      close.addEventListener('click', cleanup, true);
      document.addEventListener('keydown', onKey, true);
    }

    // Auto-ẩn (nếu muốn):
    // setTimeout(cleanup, 1600);
  } catch (e) {
    // im lặng để không ảnh hưởng luồng chính
  }
}

  /*
   * Sau khi luồng tự động đẩy khách hàng lên PHP thành công:
   * - Xóa popup QUÉT THÀNH CÔNG đang mở (nếu còn).
   * - Hiển thị lại đúng một popup với nội dung ĐÃ ĐẨY LÊN SERVER.
   * - Thêm nút TẢI LẠI TRANG và không cho đóng popup cho đến khi tải lại trang.
   * - Gửi tín hiệu cho background thay thông báo Chrome tương ứng.
   */
  function showServerPushSuccessPopup() {
    showScanSuccessPopup('ĐÃ ĐẨY LÊN SERVER');
  }

  function notifyServerPushSuccess() {
    try {
      const currentProfileName = getCurrentProfileNameForScanNotify();
      chrome.storage.local.get({ armkt_chrome_profile_name: '' }, (result) => {
        try {
          const storedProfileName = String(
            result && result.armkt_chrome_profile_name
              ? result.armkt_chrome_profile_name
              : ''
          ).replace(/\s+/g, ' ').trim().slice(0, 40);
          const profileName = currentProfileName || storedProfileName;

          chrome.runtime.sendMessage({
            action: 'ARMT_SERVER_PUSH_SUCCESS_NOTIFY_V1',
            profileName
          });
        } catch (e) {}
      });
    } catch (e) {
      // Im lặng để không ảnh hưởng luồng tự động đẩy khách hàng.
    }
  }

  // API nhỏ để file server_customer_queue_patch.js chỉ gọi sau khi PHP xác nhận thành công.
  window.__armktScanNotifyPopup = {
    showScanSuccess: function () { showScanSuccessPopup('QUÉT THÀNH CÔNG'); },
    showServerPushSuccess: showServerPushSuccessPopup,
    notifyServerPushSuccess: notifyServerPushSuccess
  };


  /* 2.9.8: lõi quét báo "quét xong thật" (Facebook đã trả hết danh sách). Nếu sau 3 giây bộ theo dõi vòng xoay vẫn
   * chưa phát armkt_scan_complete cho PAGE này (thiếu cú bấm QUÉT trong 10 giây, lỡ gắn bộ theo dõi, hoặc còn cờ bỏ qua
   * từ lần gián đoạn trước) thì tự phát đúng 1 lần → tự LỌC → ĐẨY LÊN SERVER → báo QUÉT XONG → TỰ ĐỘNG QUÉT TIẾP / HẾT PAGE
   * chạy như lượt quét bình thường. Không phát nếu đã có lượt quét mới bắt đầu hoặc kết quả không còn là "quét xong". */
  window.addEventListener('armkt_scan_finished_native', function (event) {
    const pageId = String(event && event.detail && event.detail.pageId || '').trim();
    const finishedAt = Number(event && event.detail && event.detail.at) || Date.now();
    if (!pageId) return;
    setTimeout(function () {
      try {
        if (lastCompleteDispatch.pageId === pageId && lastCompleteDispatch.at >= finishedAt - 1000) return;
        const outcome = window.__armktScanOutcome;
        if (!outcome || outcome.state !== 'completed' || String(outcome.pageId) !== pageId) return;
        const flag = document.getElementById('fchat_ai_scan');
        if (flag && String(flag.value) === '1') return;
        explicitScanArmed = false;
        explicitScanPageId = '';
        wasSpinning = false;
        ignoreNextFinish = false;
        explicitScanRunId += 1;
        explicitScanIdentity = crypto.randomUUID();
        const runId = explicitScanRunId;
        hideScanControlButtonsAfterFinish();
        dispatchScanCompletedEvent(pageId, runId);
        if (window.__armktServerCustomerQueueApi) {
          const overlay = document.getElementById('autoRMKTScanSuccessOverlay');
          if (overlay) overlay.remove();
        } else showScanSuccessPopup('ĐÃ QUÉT XONG');
        notifyScanSuccess(pageId, runId, finishedAt);
      } catch (_) {}
    }, 3000);
  });

  function attachObserver() {
    if (attached) return true;

    const spinners = getScanSpinners();
    if (!spinners.length) return false;

    hookStopButtonOnce();

    // Trạng thái ban đầu của spinner không được coi là một lần quét.
    // Chỉ click QUÉT/QUÉT TIẾP mới được phép arm quá trình theo dõi.
    wasSpinning = false;

    const obs = new MutationObserver(() => {
      hookStopButtonOnce();

      // QUÉT và QUÉT TIẾP dùng hai spinner khác nhau. Một lượt được xem là đang
      // chạy khi ÍT NHẤT một spinner quét đang hiện; chỉ xem là kết thúc khi TẤT
      // CẢ spinner đã ẩn trở lại. Nhờ vậy F5 -> QUÉT TIẾP vẫn phát đúng sự kiện
      // hoàn tất giống hệt một lượt QUÉT mới.
      const currentSpinners = getScanSpinners();
      const anyVisible = currentSpinners.some((spinner) => !isHidden(spinner));

      // Trạng thái chuyển: tất cả ẩn -> có spinner hiện (bắt đầu quét).
      // Spinner chỉ hợp lệ nếu vừa có click QUÉT/QUÉT TIẾP trong thời gian gần đây.
      if (anyVisible && !wasSpinning) {
        const armedRecently = explicitScanArmed && (Date.now() - explicitScanArmedAt < 10000);
        if (!armedRecently) return;
        wasSpinning = true;
        return;
      }

      // Trạng thái chuyển: đã từng có spinner hiện -> tất cả spinner ẩn (kết thúc quét).
      if (!anyVisible && wasSpinning) {
        wasSpinning = false;
        if (ignoreNextFinish || !explicitScanArmed || !explicitScanPageId) {
          explicitScanArmed = false;
          explicitScanPageId = '';
          return;
        }

        const outcome=window.__armktScanOutcome;
        if(!outcome || outcome.state!=='completed' || String(outcome.pageId)!==String(explicitScanPageId)){
          explicitScanArmed=false;explicitScanPageId='';return;
        }
        const completedPageId = explicitScanPageId;
        const completedRunId = explicitScanRunId;
        explicitScanArmed = false;
        explicitScanPageId = '';

        hideScanControlButtonsAfterFinish();
        const completedAt = Date.now();
        dispatchScanCompletedEvent(completedPageId, completedRunId);
        if(window.__armktServerCustomerQueueApi){
          // The automatic filter/upload status remains visible without a blocking success modal.
          document.getElementById('autoRMKTScanSuccessOverlay')?.remove();
        }else showScanSuccessPopup('ĐÃ QUÉT XONG');
        notifyScanSuccess(completedPageId, completedRunId, completedAt);
      }
    });

    spinners.forEach((spinner) => {
      obs.observe(spinner, { attributes: true, attributeFilter: ['class'] });
    });
    attached = true;
    return true;
  }

  function init() {
    // Popup/modal có thể được inject trễ, nên poll nhẹ.
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      if (attachObserver() || tries > 120) {
        clearInterval(timer);
      }
    }, 500);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
