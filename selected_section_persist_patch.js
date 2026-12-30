/* VERSION 2.5.4: Bước 3 trống (không còn chiến dịch) tự về Bước 1 sau F5.
   VERSION 2.5.3: Khóa snapshot PAGE/khách khi khởi chạy; chỉ ACK RANDOM sau xác nhận background. */
/**
 * AutoRMKT TâmLAG v2.0.4 - GHI NHỚ PHẦN ĐANG XEM KHI TẢI LẠI TRANG
 *
 * Mục đích:
 * - Đang ở Bước 1 / Bước 2 / Bước 3 thì tự ghi nhớ đúng bước đó.
 * - Tải lại Facebook (F5) sẽ tự mở lại đúng bước vừa xem.
 * - Ở Bước 3, tab Thành công / Lỗi / Chưa gửi cũng được ghi nhớ và khôi phục.
 * - BẢN SỬA 2026-08-22: Nếu chiến dịch đang ở trạng thái Đang chạy khi F5, ưu tiên mở thẳng Bước 3 dù trước đó đang xem Bước 1/Bước 2.
 * - Dùng sessionStorage để mỗi tab Facebook tự nhớ trạng thái riêng, tránh các tab RMKT ảnh hưởng nhau.
 * - Không thay đổi dữ liệu chiến dịch, danh sách khách, nội dung, ảnh hoặc logic gửi tin.
 */
(function () {
  'use strict';

  if (window.__armktSelectedSectionPersistPatchLoaded) return;
  window.__armktSelectedSectionPersistPatchLoaded = true;

  var STEP_KEY = 'armkt_selected_main_step_v1';
  var RESULT_TAB_KEY = 'armkt_selected_result_tab_v1';
  var initialized = false;
  var applyingRestore = false;
  var lastStep = null;
  var lastResultTab = null;
  var forcedRunningStep3 = false;

  // A real navigation choice wins over every delayed F5/campaign restore.
  document.addEventListener('click', function (event) {
    var target = event.target && event.target.closest ? event.target : null;
    if (!target) return;
    var header = target.closest('#myModalABC .d-flex.align-items-center.col-sm');
    var badge = header && header.querySelector('.step.step-1, .step.step-2, .step.step-3');
    var button = target.closest('button');
    var step = badge ? (badge.classList.contains('step-1') ? '1' : badge.classList.contains('step-2') ? '2' : '3') : null;
    if (!step && button) step = {btn_next_step:'2',btn_back_step_1:'1',btn_back_step_2:'2'}[button.id];
    if (!step) return;
    window.__armktUserSelectedMainStep = step;
    lastStep = step;
    safeSet(STEP_KEY, step);
  }, true);

  function byId(id) {
    return document.getElementById(id);
  }

  function safeGet(key) {
    try {
      return sessionStorage.getItem(key);
    } catch (_) {
      return null;
    }
  }

  function safeSet(key, value) {
    try {
      sessionStorage.setItem(key, String(value));
    } catch (_) {}
  }

  function isShown(el) {
    if (!el || !el.isConnected) return false;
    if (el.hidden || el.classList.contains('d-none')) return false;
    var style = window.getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden';
  }


  function isCampaignRunningNow() {
    // BẢN SỬA 2026-08-26: Không chỉ ĐANG CHẠY hay LỖI ẢNH. Mọi chiến dịch
    // còn tồn tại mà background_campaign_content.js vừa nối lại (đặc biệt
    // paused + pauseReason=schedule) phải ưu tiên Bước 3 khi mở lại addon.
    // Cờ này chỉ dùng cho giai đoạn khôi phục, người dùng vẫn có thể chủ động
    // bấm sang Bước 1/Bước 2 sau khi giao diện đã ổn định.
    if (window.__armktForceStep3OnOpen === true) return true;

    var statusElement = byId('armkt_result_status');
    if (!statusElement) return false;

    // background_campaign_content.js gắn class này khi status = running/preparing.
    if (statusElement.classList.contains('armkt-status-running')) return true;

    // Dự phòng nếu class chưa kịp đồng bộ nhưng text đã đổi.
    return String(statusElement.textContent || '').trim().toLowerCase() === 'đang chạy';
  }

  function forceStep3WhenRunning() {
    if (window.__armktUserSelectedMainStep) return false;
    if (forcedRunningStep3 || !isCampaignRunningNow()) return false;

    applyingRestore = true;
    var restored = restoreMainStep('3');
    var savedResultTab = safeGet(RESULT_TAB_KEY);
    if (restored && savedResultTab) restoreResultTab(savedResultTab);
    applyingRestore = false;

    if (!restored) return false;

    forcedRunningStep3 = true;
    lastStep = '3';
    lastResultTab = savedResultTab || detectCurrentResultTab();
    safeSet(STEP_KEY, '3');
    return true;
  }

  function detectCurrentStep() {
    if (isShown(byId('step_3_container'))) return '3';
    if (isShown(byId('step_2_container'))) return '2';
    if (isShown(byId('step_1_container'))) return '1';
    return null;
  }

  function detectCurrentResultTab() {
    var pending = byId('message_pending');
    var failure = byId('message_failure');
    var success = byId('message_success');

    if (pending && pending.classList.contains('active')) return 'pending';
    if (failure && failure.classList.contains('active')) return 'failure';
    if (success && success.classList.contains('active')) return 'success';
    return null;
  }

  function saveCurrentSelection() {
    if (applyingRestore || !initialized) return;

    var step = detectCurrentStep();
    if (step && step !== lastStep) {
      lastStep = step;
      safeSet(STEP_KEY, step);
    }

    if (step === '3') {
      var resultTab = detectCurrentResultTab();
      if (resultTab && resultTab !== lastResultTab) {
        lastResultTab = resultTab;
        safeSet(RESULT_TAB_KEY, resultTab);
      }
    }
  }

  function setOnlyActiveStep(step) {
    ['1', '2', '3'].forEach(function (n) {
      var badge = document.querySelector('.step.step-' + n);
      if (badge) badge.classList.toggle('active', n === step);
    });
  }

  /* 2.5.4: F5 khi không còn chiến dịch nào mà phần đang nhớ là Bước 3 (trống, chỉ còn ID/tên PAGE cũ) → về Bước 1.
     Bước 3 còn kết quả (đã gửi / lỗi / chưa gửi) hoặc người dùng tự chọn bước thì giữ nguyên. */
  function step3LooksEmpty() {
    var ids = ['list_customer_sending_success', 'list_customer_sending_failure', 'list_customer_sending_pending'];
    for (var i = 0; i < ids.length; i++) {
      var box = byId(ids[i]);
      if (box && String(box.value || box.textContent || '').trim()) return false;
    }
    var total = byId('fchat_ai_number_total');
    var digits = total ? String(total.textContent || '').replace(/\D/g, '') : '';
    return !digits || Number(digits) === 0;
  }

  function leaveEmptyStep3() {
    if (window.__armktUserSelectedMainStep || window.__armktHasActiveBackgroundCampaign === true) return false;
    if (window.__armktSendNowStep1Running || window.__armktRandomLaunchPreparing) return false;
    if (detectCurrentStep() !== '3' && safeGet(STEP_KEY) !== '3') return false;
    if (!step3LooksEmpty()) return false;
    safeSet(STEP_KEY, '1');
    window.__armktForceStep3OnOpen = false;
    if (detectCurrentStep() === '3') {
      applyingRestore = true;
      var moved = restoreMainStep('1');
      applyingRestore = false;
      if (moved) lastStep = '1';
    }
    return true;
  }

  function restoreMainStep(step) {
    if (window.__armktSendNowStep1Running || window.__armktRandomLaunchPreparing) return false;
    if (step !== '1' && step !== '2' && step !== '3') return false;

    var step1 = byId('step_1_container');
    var step2 = byId('step_2_container');
    var step3 = byId('step_3_container');
    if (!step1 || !step2 || !step3) return false;

    step1.classList.toggle('d-none', step !== '1');
    step2.classList.toggle('d-none', step !== '2');
    step3.classList.toggle('d-none', step !== '3');
    setOnlyActiveStep(step);
    return true;
  }

  function restoreResultTab(tab) {
    if (tab !== 'success' && tab !== 'failure' && tab !== 'pending') return false;

    var successTab = byId('message_success');
    var failureTab = byId('message_failure');
    var pendingTab = byId('message_pending');
    var successBox = byId('list_customer_sending_success');
    var failureBox = byId('list_customer_sending_failure');
    var pendingBox = byId('list_customer_sending_pending');

    if (!successTab || !failureTab || !pendingTab || !successBox || !failureBox || !pendingBox) {
      return false;
    }

    [successTab, failureTab, pendingTab].forEach(function (el) {
      el.classList.remove('active');
    });
    [successBox, failureBox, pendingBox].forEach(function (el) {
      el.classList.add('d-none');
    });

    if (tab === 'failure') {
      failureTab.classList.add('active');
      failureBox.classList.remove('d-none');
    } else if (tab === 'pending') {
      pendingTab.classList.add('active');
      pendingBox.classList.remove('d-none');
    } else {
      successTab.classList.add('active');
      successBox.classList.remove('d-none');
    }
    return true;
  }

  function restoreSelection() {
    if (window.__armktUserSelectedMainStep) return true;
    var savedStep = safeGet(STEP_KEY);
    var savedResultTab = safeGet(RESULT_TAB_KEY);
    if (!savedStep) savedStep = '1';

    // Nếu chiến dịch nền đã khôi phục và đang chạy, F5 phải vào thẳng Bước 3.
    if (isCampaignRunningNow()) {
      savedStep = '3';
      forcedRunningStep3 = true;
      safeSet(STEP_KEY, '3');
    }

    applyingRestore = true;
    var restored = restoreMainStep(savedStep);
    if (restored && savedStep === '3' && savedResultTab) {
      restoreResultTab(savedResultTab);
    }
    applyingRestore = false;

    if (restored) {
      lastStep = savedStep;
      lastResultTab = savedResultTab || detectCurrentResultTab();

      // 2.1.3: BỎ "TỰ CUỘN KHI VÀO ADDON" (2026-08-25). Mới mở tiện ích thì giữ ở ĐẦU bảng (logo, đồng hồ, các bước 1-2-3).
      // Trước đây mỗi lần khôi phục phần đang mở lại cuộn tới ô Hồ sơ → ở Phần 1 khung bị kéo xuống cuối (video zB36FSPSuI).
      // Chiến dịch đang chạy mở lại thẳng Phần 3 vẫn được background_campaign_content.js cuộn tới Hồ sơ như cũ.
    }
    return restored;
  }

  function startObserver() {
    if (initialized) return;
    initialized = true;

    /* 2.2.2: gom lại (tối đa ~3 lần/giây). Trước đây chạy NGAY ở mọi thay đổi class/style của cả trang, mỗi lần
     * getComputedStyle() 3 khung bước → bắt tính lại style liên tục (đo: ~6,7 giây/10 giây khi ô Danh sách khách
     * hàng có 100.000 dòng). Chỉ dùng để nhớ bước đang mở sau F5 nên trễ 0,3 giây không ảnh hưởng. */
    var saveSelectionTimer = null;
    var observer = new MutationObserver(function () {
      if (saveSelectionTimer !== null) return;
      saveSelectionTimer = setTimeout(function () {
        saveSelectionTimer = null;
        saveCurrentSelection();
      }, 300);
    });
    observer.observe(document.documentElement || document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'hidden']
    });

    // Trạng thái chiến dịch nền có thể về sau vài trăm ms sau F5.
    // Theo dõi riêng nhãn trạng thái để chỉ ép sang Bước 3 đúng một lần khi phát hiện Đang chạy.
    var resultStatus = byId('armkt_result_status');
    if (resultStatus) {
      var runningObserver = new MutationObserver(function () {
        if (forceStep3WhenRunning()) {
          try { runningObserver.disconnect(); } catch (_) {}
        }
      });
      runningObserver.observe(resultStatus, {
        attributes: true,
        attributeFilter: ['class'],
        childList: true,
        characterData: true,
        subtree: true
      });
      forceStep3WhenRunning();
      setTimeout(function () {
        try { runningObserver.disconnect(); } catch (_) {}
      }, 10000);
    }

    document.addEventListener('click', function () {
      setTimeout(saveCurrentSelection, 0);
      setTimeout(saveCurrentSelection, 80);
      setTimeout(saveCurrentSelection, 250);
    }, true);
  }

  // Khi background vừa khôi phục một campaign đang chạy/tạm dừng, ép Bước 3
  // ngay lập tức và ghi lại sessionStorage. Nhờ vậy các lượt restore trễ của
  // chính patch này không thể kéo giao diện về Bước 1 từ giá trị cũ.
  try {
    document.addEventListener('armkt:active-campaign-ui-restored', function (event) {
      var detail = event && event.detail ? event.detail : {};
      if (detail.active !== true || window.__armktUserSelectedMainStep) return;
      window.__armktForceStep3OnOpen = true;
      forcedRunningStep3 = false;
      safeSet(STEP_KEY, '3');
      forceStep3WhenRunning();
    }, false);

    document.addEventListener('armkt:background-campaign-restore-ready', function (event) {
      var detail = event && event.detail ? event.detail : {};
      if (detail.active !== true && !window.__armktUserSelectedMainStep) {
        // 2.5.4: không có chiến dịch → Bước 3 trống không được giữ lại sau F5.
        [0, 700, 2700].forEach(function (delay) { setTimeout(leaveEmptyStep3, delay); });
        return;
      }
      if (detail.active !== true || window.__armktUserSelectedMainStep) return;
      safeSet(STEP_KEY, '3');
      if (window.__armktForceStep3OnOpen === true) {
        forcedRunningStep3 = false;
        forceStep3WhenRunning();
      }
    }, false);
  } catch (_) {}

  function boot() {
    var attempts = 0;
    var timer = setInterval(function () {
      attempts += 1;
      var hasUi = byId('step_1_container') && byId('step_2_container') && byId('step_3_container');
      if (!hasUi) {
        if (attempts >= 80) clearInterval(timer);
        return;
      }

      // Chờ các patch cũ nạp trạng thái xong rồi mới khôi phục lựa chọn cuối cùng.
      if (attempts < 8) return;

      restoreSelection();
      clearInterval(timer);

      // Một số dữ liệu chiến dịch được nạp bất đồng bộ sau khi popup xuất hiện.
      // Nhắc lại khôi phục vài lần để F5 luôn quay về đúng phần người dùng đang xem.
      [500, 1200, 2200].forEach(function (delay) {
        setTimeout(function () {
          restoreSelection();
        }, delay);
      });

      setTimeout(function () {
        startObserver();
        saveCurrentSelection();
      }, 2400);
    }, 100);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
