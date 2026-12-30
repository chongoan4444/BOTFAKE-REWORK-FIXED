/**
 * AutoRMKT TâmLAG - phím tắt Enter cho các nút thao tác chính.
 *
 * Quy tắc chính xác theo từng bước:
 * - Bước 1 (QUÉT KHÁCH HÀNG): Enter = Tiếp tục sang nhập nội dung.
 * - Bước 2 (GỬI TIN NHẮN): Enter = Gửi tin nhắn.
 * - Bước 3 (XEM KẾT QUẢ) đang chạy: Enter = Tạm dừng gửi tin.
 * - Bước 3 (XEM KẾT QUẢ) đang tạm dừng: Enter = Tiếp tục gửi.
 *
 * Lưu ý:
 * - Hai thao tác Tạm dừng/Tiếp tục chỉ được chạy tại Bước 3.
 * - Enter trong ô nội dung vẫn thực hiện nút chính; Shift+Enter dùng để xuống dòng.
 * - Không chiếm Enter khi Select2 đang mở hoặc có popup xác nhận phụ đang hiển thị.
 */
(function AutoRMKTEnterShortcutPatch() {
  'use strict';

  if (window.__armktEnterShortcutInstalled) return;
  window.__armktEnterShortcutInstalled = true;

  var lastTriggeredAt = 0;
  var CLICK_LOCK_MS = 650;

  function isElementVisible(element) {
    if (!element || !element.isConnected) return false;
    if (element.hidden || element.classList.contains('d-none')) return false;

    var style = window.getComputedStyle(element);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    if (Number(style.opacity) === 0) return false;

    // Phải kiểm tra cả chuỗi cha vì button có thể không mang d-none nhưng step cha đang ẩn.
    var parent = element.parentElement;
    while (parent && parent !== document.documentElement) {
      if (parent.hidden || parent.classList.contains('d-none')) return false;
      var parentStyle = window.getComputedStyle(parent);
      if (parentStyle.display === 'none' || parentStyle.visibility === 'hidden') return false;
      parent = parent.parentElement;
    }

    return element.getClientRects().length > 0;
  }

  function isButtonUsable(button) {
    if (!isElementVisible(button)) return false;
    if (button.disabled) return false;
    if (button.getAttribute('aria-disabled') === 'true') return false;
    if (button.classList.contains('disabled')) return false;
    return true;
  }

  function isAddonOpen() {
    var modal = document.getElementById('myModalABC');
    if (modal) return isElementVisible(modal);

    // Dự phòng cho trường hợp giao diện vừa được chèn nhưng modal cha chưa gắn ID.
    return Boolean(
      isElementVisible(document.getElementById('step_1_container')) ||
      isElementVisible(document.getElementById('step_2_container')) ||
      isElementVisible(document.getElementById('step_3_container'))
    );
  }

  function isStepVisible(stepId) {
    return isElementVisible(document.getElementById(stepId));
  }

  function firstUsableButton(ids) {
    for (var i = 0; i < ids.length; i += 1) {
      var button = document.getElementById(ids[i]);
      if (isButtonUsable(button)) return button;
    }
    return null;
  }

  function getPrimaryActionButton() {
    // BƯỚC 3: Tạm dừng/Tiếp tục chỉ được xử lý tại XEM KẾT QUẢ.
    if (isStepVisible('step_3_container')) {
      return firstUsableButton([
        'btn_pause_send_message',
        'btn_continue_send_message_step_3'
      ]);
    }

    // BƯỚC 2: chỉ Gửi tin nhắn. Không gọi nút Tiếp tục gửi của Step 2.
    if (isStepVisible('step_2_container')) {
      return firstUsableButton(['btn_send_message']);
    }

    // Demo luôn qua Phần 2 để người dùng nhập và kiểm tra nội dung.
    if (isStepVisible('step_1_container')) {
      return firstUsableButton(['btn_next_step']);
    }

    return null;
  }

  function select2IsOpen() {
    return Boolean(document.querySelector('.select2-container--open'));
  }

  function isNativeSelectTarget(target) {
    if (!target || target.nodeType !== Node.ELEMENT_NODE) return false;
    return String(target.tagName || '').toLowerCase() === 'select';
  }

  function hasBlockingDialog() {
    // #myModalABC là cửa sổ chính của addon, không phải popup chặn phím Enter.
    // Chỉ chặn popup KHÁC khi popup đó thực sự đang hiển thị.
    var dialogs = document.querySelectorAll('.modal.show, [role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"], .ask');
    for (var i = 0; i < dialogs.length; i += 1) {
      var dialog = dialogs[i];
      if (!dialog || dialog.id === 'myModalABC') continue;
      if (isElementVisible(dialog)) return true;
    }

    var imageErrorOverlay = document.getElementById('autoRMKTImageErrorOverlay');
    if (imageErrorOverlay && isElementVisible(imageErrorOverlay)) return true;

    return false;
  }

  function handleEnterShortcut(event) {
    if (!event) return;
    if (event.key !== 'Enter' && event.code !== 'Enter' && event.code !== 'NumpadEnter') return;
    if (event.repeat || event.isComposing || event.keyCode === 229) return;
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    if (!isAddonOpen()) return;
    if (select2IsOpen() || isNativeSelectTarget(event.target)) return;
    if (hasBlockingDialog()) return;

    var actionButton = getPrimaryActionButton();
    if (!actionButton) return;

    var now = Date.now();
    if (now - lastTriggeredAt < CLICK_LOCK_MS) {
      event.preventDefault();
      event.stopPropagation();
      if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
      return;
    }

    lastTriggeredAt = now;
    event.preventDefault();
    event.stopPropagation();
    if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();

    // requestAnimationFrame giúp click diễn ra sau khi trình duyệt hoàn tất keydown hiện tại,
    // tránh Facebook/Bootstrap thay đổi focus làm mất thao tác click.
    window.requestAnimationFrame(function () {
      try {
        if (isButtonUsable(actionButton)) actionButton.click();
      } catch (error) {
        // Không để lỗi phím tắt ảnh hưởng luồng chính của addon.
      }
    });
  }

  // Gắn ở window capture để nhận Enter trước các handler của Facebook.
  // Không gắn đồng thời document nhằm tránh một lần Enter bị xử lý hai lần.
  window.addEventListener('keydown', handleEnterShortcut, true);
})();
