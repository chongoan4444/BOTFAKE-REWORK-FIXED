/**
 * ========================================================================
 * AutoRMKT TâmLAG v2.0.4 - ẨN ADDON (3.7.3: ẩn ngay, nút Mở lại kéo thả được)
 *
 * Chức năng:
 * - Luôn bảo đảm nút "ẨN ADDON" hiển thị ngay bên phải phiên bản v2.0.4
 *   mỗi khi người dùng mở addon, kể cả khi phần tiêu đề được tải hoặc vẽ lại.
 * - Nút luôn hoạt động, không bị cơ chế khóa nút khi tải PAGE vô hiệu hóa.
 * - 3.7.3: bấm ẨN ADDON là ẩn ngay, không hỏi xác nhận.
 * - 3.7.3: nút Mở lại kéo thả được; vị trí lưu trong chrome.storage.local.
 * - Chỉ ẩn giao diện addon, không xóa dữ liệu, không dừng hoặc thay đổi chiến dịch.
 * - Dọn lớp nền modal để trang Facebook tiếp tục thao tác bình thường.
 * - Sau khi ẩn, hiển thị nút nổi "Mở lại AutoRMKT" để mở lại đúng giao diện cũ.
 * - Mở lại không tải lại trang, không đổi bước và không ảnh hưởng chiến dịch.
 *
 * Sửa lỗi treo giao diện:
 * - Không theo dõi thuộc tính style/class rồi tự ghi lại chính các thuộc tính đó.
 *   Cách cũ có thể tạo vòng lặp MutationObserver liên tục khiến addon chỉ xoay
 *   vòng tải mà chưa kịp hiển thị.
 * - Observer mới chỉ theo dõi việc thêm/xóa node; việc mở modal được bắt bằng
 *   sự kiện Bootstrap và một bộ kiểm tra định kỳ nhẹ.
 * ========================================================================
 */
(function AutoRMKT_installHideAddonButton() {
  'use strict';

  var BUTTON_ID = 'armkt_hide_addon_button';
  var REOPEN_BUTTON_ID = 'armkt_reopen_addon_button';
  var MODAL_ID = 'myModalABC';
  var ACTIONS_CLASS = 'armkt-header-version-actions';
  var observer = null;
  var ensureTimer = null;
  var ensureQueued = false;
  var ensuring = false;
  var hiddenByUser = false;
  var reopenStatusTimer = null;
  var reopenLastState = null;
  var ACTION_STATUS = 'ARMKT_BG_CAMPAIGN_STATUS_V2';
  var REOPEN_POS_KEY = 'armkt_reopen_button_pos_v1';
  var DRAG_THRESHOLD = 5;
  var reopenPos = null;
  var reopenPosLoaded = false;
  var dragState = null;
  var suppressReopenClick = false;

  function createHideButton() {
    var button = document.createElement('button');
    button.type = 'button';
    button.id = BUTTON_ID;
    button.className = 'armkt-hide-addon-button';
    button.title = 'Ẩn tiện ích';
    button.setAttribute('aria-label', 'Ẩn tiện ích');
    button.textContent = 'ẨN TIỆN ÍCH';
    return button;
  }



  function createReopenButton() {
    var button = document.createElement('button');
    button.type = 'button';
    button.id = REOPEN_BUTTON_ID;
    button.className = 'armkt-reopen-addon-button';
    button.title = 'Bấm để mở lại tiện ích · Kéo để di chuyển';
    button.setAttribute('aria-label', 'Mở lại tiện ích AutoRMKT TâmLAG');
    button.innerHTML = ''
      + '<span class="armkt-reopen-addon-icon" aria-hidden="true">↗</span>'
      + '<span class="armkt-reopen-addon-content">'
      +   '<span class="armkt-reopen-addon-title">Mở lại AutoRMKT</span>'
      +   '<span class="armkt-reopen-addon-status armkt-status-stopped">Đang dừng: 0 giây</span>'
      + '</span>';
    return button;
  }

  function getOrCreateReopenButton() {
    var button = document.getElementById(REOPEN_BUTTON_ID);
    if (!button) {
      button = createReopenButton();
      (document.body || document.documentElement).appendChild(button);
    }

    button.disabled = false;
    button.removeAttribute('disabled');
    button.removeAttribute('aria-disabled');
    button.removeAttribute('tabindex');
    return button;
  }

  function formatElapsedTime(valueMs) {
    var totalSeconds = Math.max(0, Math.floor((Number(valueMs) || 0) / 1000));
    var seconds = totalSeconds % 60;
    /* 2.2.1: dạng xx:xx:xx */
    var totalMinutes = Math.floor(totalSeconds / 60);
    var minutes = totalMinutes % 60;
    var hours = Math.floor(totalMinutes / 60);
    return String(hours).padStart(2, '0') + ':' + String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0');
  }

  function renderReopenCampaignState(state) {
    var button = getOrCreateReopenButton();
    var statusElement = button.querySelector('.armkt-reopen-addon-status');
    if (!statusElement) return;

    state = state || {};
    var normalizedStatus = String(state.status || '').toLowerCase();
    var isRunning = state.exists === true && (normalizedStatus === 'running' || normalizedStatus === 'preparing');
    var elapsedMs = Math.max(0, Number(state.elapsedMs) || 0);

    statusElement.textContent = (isRunning ? 'Đang chạy: ' : 'Đang dừng: ') + formatElapsedTime(elapsedMs);
    statusElement.classList.remove('armkt-status-running', 'armkt-status-stopped');
    statusElement.classList.add(isRunning ? 'armkt-status-running' : 'armkt-status-stopped');
    button.classList.toggle('armkt-campaign-running', isRunning);
  }

  function refreshReopenCampaignState() {
    if (!hiddenByUser || !window.chrome || !chrome.runtime || !chrome.runtime.sendMessage) return;

    try {
      chrome.runtime.sendMessage({ action: ACTION_STATUS }, function (response) {
        if (chrome.runtime.lastError) return;
        reopenLastState = response || { exists: false, status: 'paused', elapsedMs: 0 };
        renderReopenCampaignState(reopenLastState);
      });
    } catch (error) {
      // Không để lỗi đọc trạng thái ảnh hưởng việc mở lại addon.
    }
  }

  function startReopenStatusTimer() {
    if (reopenStatusTimer) return;
    refreshReopenCampaignState();
    reopenStatusTimer = window.setInterval(refreshReopenCampaignState, 1000);
  }

  function stopReopenStatusTimer() {
    if (!reopenStatusTimer) return;
    window.clearInterval(reopenStatusTimer);
    reopenStatusTimer = null;
  }

  function setImportant(button, name, value) {
    try { button.style.setProperty(name, value, 'important'); } catch (error) {}
  }

  /* Giữ nút trong khung nhìn; trả về vị trí đã chỉnh. */
  function clampReopenPos(button, pos) {
    var width = button.offsetWidth || 230;
    var height = button.offsetHeight || 58;
    var maxLeft = Math.max(4, window.innerWidth - width - 4);
    var maxTop = Math.max(4, window.innerHeight - height - 4);
    return {
      left: Math.round(Math.min(Math.max(4, Number(pos.left) || 0), maxLeft)),
      top: Math.round(Math.min(Math.max(4, Number(pos.top) || 0), maxTop))
    };
  }

  function applyReopenPos(button) {
    if (!button || !reopenPos) return;
    var pos = clampReopenPos(button, reopenPos);
    setImportant(button, 'left', pos.left + 'px');
    setImportant(button, 'top', pos.top + 'px');
    setImportant(button, 'right', 'auto');
    setImportant(button, 'bottom', 'auto');
    setImportant(button, 'transform', 'none');
    button.classList.add('armkt-reopen-moved');
  }

  function loadReopenPos(callback) {
    if (reopenPosLoaded) { callback(); return; }
    reopenPosLoaded = true;
    try {
      chrome.storage.local.get(REOPEN_POS_KEY, function (items) {
        var saved = items && items[REOPEN_POS_KEY];
        if (!chrome.runtime.lastError && saved && isFinite(saved.left) && isFinite(saved.top)) {
          reopenPos = { left: Number(saved.left), top: Number(saved.top) };
        }
        callback();
      });
    } catch (error) { callback(); }
  }

  function saveReopenPos() {
    if (!reopenPos) return;
    try {
      var data = {};
      data[REOPEN_POS_KEY] = { left: reopenPos.left, top: reopenPos.top };
      chrome.storage.local.set(data, function () { void chrome.runtime.lastError; });
    } catch (error) {}
  }

  function onReopenPointerDown(event) {
    var button = event.target && event.target.closest ? event.target.closest('#' + REOPEN_BUTTON_ID) : null;
    if (!button || (event.button !== undefined && event.button !== 0)) return;
    var rect = button.getBoundingClientRect();
    dragState = { id: event.pointerId, button: button, startX: event.clientX, startY: event.clientY,
      offsetX: event.clientX - rect.left, offsetY: event.clientY - rect.top, moved: false };
    try { button.setPointerCapture(event.pointerId); } catch (error) {}
  }

  function onReopenPointerMove(event) {
    if (!dragState || event.pointerId !== dragState.id) return;
    var button = dragState.button;
    if (!dragState.moved) {
      if (Math.abs(event.clientX - dragState.startX) < DRAG_THRESHOLD && Math.abs(event.clientY - dragState.startY) < DRAG_THRESHOLD) return;
      dragState.moved = true;
      button.classList.add('armkt-reopen-dragging');
      setImportant(button, 'transition', 'none');
    }
    event.preventDefault();
    reopenPos = clampReopenPos(button, { left: event.clientX - dragState.offsetX, top: event.clientY - dragState.offsetY });
    applyReopenPos(button);
  }

  function onReopenPointerUp(event) {
    if (!dragState || event.pointerId !== dragState.id) return;
    var state = dragState;
    dragState = null;
    try { state.button.releasePointerCapture(event.pointerId); } catch (error) {}
    if (!state.moved) return;
    state.button.classList.remove('armkt-reopen-dragging');
    state.button.style.removeProperty('transition');
    saveReopenPos();
    // Lần thả chuột sau khi kéo không được tính là bấm mở lại addon.
    suppressReopenClick = true;
    window.setTimeout(function () { suppressReopenClick = false; }, 350);
  }

  function showReopenButton() {
    if (!hiddenByUser) return;
    var button = getOrCreateReopenButton();
    button.classList.add('armkt-is-visible');
    button.setAttribute('aria-hidden', 'false');
    loadReopenPos(function () { applyReopenPos(button); });
    renderReopenCampaignState(reopenLastState || { exists: false, status: 'paused', elapsedMs: 0 });
    startReopenStatusTimer();
  }

  function hideReopenButton() {
    stopReopenStatusTimer();
    var button = document.getElementById(REOPEN_BUTTON_ID);
    if (!button) return;
    button.classList.remove('armkt-is-visible');
    button.setAttribute('aria-hidden', 'true');
  }

  function restoreModalFallback(modal) {
    if (!modal) return;

    modal.style.display = 'block';
    modal.removeAttribute('aria-hidden');
    modal.setAttribute('aria-modal', 'true');
    modal.classList.add('show');

    document.body.classList.add('modal-open');
    document.body.style.overflow = 'hidden';

    var backdrop = document.querySelector('.modal-backdrop');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.className = 'modal-backdrop fade show';
      document.body.appendChild(backdrop);
    } else {
      backdrop.classList.add('show');
    }
  }

  async function showAddon() {
    try { await ArmktCommerce.requireUiAccess({openActivation:true}); } catch (_) { return; }
    var modal = document.getElementById(MODAL_ID);
    if (!modal) return;

    hiddenByUser = false;
    hideReopenButton();

    try {
      if (window.jQuery && typeof window.jQuery.fn.modal === 'function') {
        window.jQuery(modal).modal('show');
      } else {
        restoreModalFallback(modal);
      }
    } catch (error) {
      restoreModalFallback(modal);
    }

    window.setTimeout(function () {
      ensureHideButtonVisible();

      // BẢN SỬA 2026-08-26: báo cho background_campaign_content.js biết addon
      // vừa được mở lại. Nếu chiến dịch đang TẠM DỪNG THEO LỊCH hoặc vẫn đang
      // chạy, patch kia sẽ nạp lại dữ liệu bền vững và mở đúng Bước 3.
      try {
        document.dispatchEvent(new CustomEvent('armkt:addon-reopened', {
          detail: { source: 'hide_addon_reopen' }
        }));
      } catch (error) {}

      var firstFocusable = modal.querySelector('#' + BUTTON_ID + ', button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])');
      if (firstFocusable && typeof firstFocusable.focus === 'function') {
        try { firstFocusable.focus({ preventScroll: true }); } catch (error) { firstFocusable.focus(); }
      }
    }, 80);
  }

  /*
   * BẢN SỬA 2026-10-15 - v2.0.8: Không khóa cứng phần tử phiên bản ở v2.0.6 nữa.
   * Nhận mọi chuỗi vX.Y.Z và đồng bộ nội dung từ manifest để các lần tăng version sau
   * không bị tình trạng manifest đã mới nhưng popup vẫn hiển thị version cũ.
   */
  function findVersionElement(header) {
    if (!header) return null;

    var manifestVersion = '';
    try { manifestVersion = String(chrome.runtime.getManifest().version || '').trim(); } catch (error) {}

    var candidates = header.querySelectorAll('p, span, div');
    for (var i = 0; i < candidates.length; i += 1) {
      var text = String(candidates[i].textContent || '').trim();
      if (/^v\d+\.\d+\.\d+$/i.test(text)) {
        if (manifestVersion) candidates[i].textContent = 'v' + manifestVersion;
        return candidates[i];
      }
    }

    return null;
  }

  function unlockButton(button) {
    if (!button) return;

    button.disabled = false;
    button.removeAttribute('disabled');
    button.removeAttribute('aria-disabled');
    button.removeAttribute('tabindex');
    button.classList.remove('disabled', 'armkt-page-loading-locked');

    // Chỉ ghi style khi giá trị thực tế chưa đúng để tránh phát sinh mutation thừa.
    if (button.style.display !== 'inline-flex') button.style.display = 'inline-flex';
    if (button.style.visibility !== 'visible') button.style.visibility = 'visible';
    if (button.style.opacity !== '1') button.style.opacity = '1';
    if (button.style.pointerEvents !== 'auto') button.style.pointerEvents = 'auto';
  }

  function ensureHideButtonVisible() {
    if (ensuring) return;
    ensuring = true;

    try {
      var modal = document.getElementById(MODAL_ID);
      if (!modal) return;

      var header = modal.querySelector('.card-header');
      if (!header) return;

      var actions = header.querySelector('.' + ACTIONS_CLASS);
      var versionElement = null;

      if (!actions) {
        versionElement = findVersionElement(header);
        if (!versionElement || !versionElement.parentNode) return;

        actions = document.createElement('div');
        actions.className = ACTIONS_CLASS;
        versionElement.parentNode.insertBefore(actions, versionElement);
        actions.appendChild(versionElement);
      }

      var button = actions.querySelector('#' + BUTTON_ID) || document.getElementById(BUTTON_ID);
      if (!button) {
        button = createHideButton();
        actions.appendChild(button);
      } else if (button.parentNode !== actions) {
        actions.appendChild(button);
      }

      if (actions.style.display !== 'flex') actions.style.display = 'flex';
      if (actions.style.visibility !== 'visible') actions.style.visibility = 'visible';
      if (actions.style.opacity !== '1') actions.style.opacity = '1';
      unlockButton(button);
    } finally {
      ensuring = false;
    }
  }

  function queueEnsure() {
    if (ensureQueued) return;
    ensureQueued = true;
    window.requestAnimationFrame(function () {
      ensureQueued = false;
      ensureHideButtonVisible();
    });
  }

  function cleanupModalUi() {
    try {
      document.body.classList.remove('modal-open');
      document.body.style.removeProperty('padding-right');
      document.body.style.removeProperty('overflow');

      var backdrops = document.querySelectorAll('.modal-backdrop');
      for (var i = 0; i < backdrops.length; i += 1) {
        if (backdrops[i] && backdrops[i].parentNode) {
          backdrops[i].parentNode.removeChild(backdrops[i]);
        }
      }
    } catch (error) {
      // Không để lỗi dọn giao diện ảnh hưởng chức năng chính của addon.
    }
  }

  function hideAddon() {
    hiddenByUser = true;
    var modal = document.getElementById(MODAL_ID);
    if (!modal) return;

    try {
      if (window.jQuery && typeof window.jQuery.fn.modal === 'function') {
        window.jQuery(modal).modal('hide');
      } else {
        modal.classList.remove('show');
        modal.setAttribute('aria-hidden', 'true');
        modal.style.display = 'none';
      }
    } catch (error) {
      modal.classList.remove('show');
      modal.setAttribute('aria-hidden', 'true');
      modal.style.display = 'none';
    }

    window.setTimeout(function () {
      cleanupModalUi();
      showReopenButton();
    }, 50);
    window.setTimeout(function () {
      cleanupModalUi();
      showReopenButton();
    }, 250);
  }

  function handleClick(event) {
    var reopenButton = event.target && event.target.closest
      ? event.target.closest('#' + REOPEN_BUTTON_ID)
      : null;
    if (reopenButton) {
      event.preventDefault();
      event.stopImmediatePropagation();
      event.stopPropagation();
      if (suppressReopenClick) { suppressReopenClick = false; return; }
      showAddon();
      return;
    }

    var button = event.target && event.target.closest
      ? event.target.closest('#' + BUTTON_ID)
      : null;
    if (!button) return;

    event.preventDefault();
    event.stopImmediatePropagation();
    event.stopPropagation();

    // 3.7.3: ẩn ngay, không hỏi xác nhận (chỉ ẩn giao diện, không đụng dữ liệu/chiến dịch).
    hideAddon();
  }

  function installVisibilityWatcher() {
    ensureHideButtonVisible();

    if (!observer && document.documentElement) {
      observer = new MutationObserver(function (mutations) {
        // Chỉ phản ứng khi DOM có node được thêm/xóa. Tuyệt đối không quan sát
        // style/class để tránh callback tự kích hoạt lại vô hạn.
        for (var i = 0; i < mutations.length; i += 1) {
          if (mutations[i].addedNodes.length || mutations[i].removedNodes.length) {
            queueEnsure();
            break;
          }
        }
      });
      observer.observe(document.documentElement, {
        childList: true,
        subtree: true
      });
    }

    if (!ensureTimer) {
      ensureTimer = window.setInterval(ensureHideButtonVisible, 1500);
    }
  }

  document.addEventListener('click', handleClick, true);
  document.addEventListener('pointerdown', onReopenPointerDown, true);
  document.addEventListener('pointermove', onReopenPointerMove, true);
  document.addEventListener('pointerup', onReopenPointerUp, true);
  document.addEventListener('pointercancel', onReopenPointerUp, true);
  window.addEventListener('resize', function () {
    var button = document.getElementById(REOPEN_BUTTON_ID);
    if (button && reopenPos && button.classList.contains('armkt-is-visible')) applyReopenPos(button);
  });
  document.addEventListener('DOMContentLoaded', installVisibilityWatcher, { once: true });
  document.addEventListener('shown.bs.modal', function (event) {
    if (event && event.target && event.target.id === MODAL_ID) {
      hiddenByUser = false;
      hideReopenButton();
    }
    queueEnsure();
  }, true);
  document.addEventListener('hidden.bs.modal', function (event) {
    if (hiddenByUser && event && event.target && event.target.id === MODAL_ID) {
      showReopenButton();
    }
  }, true);
  document.addEventListener('armkt:pages-loaded', queueEnsure, true);

  if (document.readyState !== 'loading') {
    installVisibilityWatcher();
  }
})();
