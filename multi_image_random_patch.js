/* =========================================================
 * AutoRMKT TâmLAG v2.0.4 - CHỌN NHIỀU ẢNH, RANDOM 1 ẢNH/LẦN GỬI
 *
 * Mục tiêu:
 * - Bảo đảm #image_file luôn cho phép chọn nhiều ảnh.
 * - Chỉ chấp nhận từng ảnh có dung lượng nhỏ hơn 1 MB.
 * - Nếu có ảnh từ 1 MB trở lên: tự loại ảnh đó khỏi FileList, giữ lại các
 *   ảnh hợp lệ và hiển thị rõ tên + dung lượng ảnh bị từ chối.
 * - Hiển thị chính xác số ảnh hợp lệ đã chọn ở Bước 2.
 * - Mỗi khách chỉ được gửi 1 ảnh ngẫu nhiên; phần random thực hiện trong
 *   background_campaign_engine.js để vẫn hoạt động khi cửa sổ/tab bị che.
 * - Dọn Object URL của ảnh xem trước cũ trước khi chọn/khôi phục bộ ảnh mới,
 *   tránh giữ bộ nhớ không cần thiết khi đổi ảnh nhiều lần.
 *
 * Lưu ý:
 * - Không thay đổi cơ chế xem trước ảnh gốc trong js/script.js.
 * - Tối đa 7 ảnh; xóa riêng từng ảnh và lưu lại qua luồng change gốc.
 * - File không có MIME type vẫn được chấp nhận nếu có phần mở rộng ảnh thông dụng.
 * - Quy tắc là nhỏ hơn 1 MB, vì vậy ảnh đúng 1 MB cũng không được chấp nhận.
 * ========================================================= */
(function () {
  'use strict';

  if (window.__armktMultiImageRandomPatchLoaded) return;
  window.__armktMultiImageRandomPatchLoaded = true;

  var IMAGE_EXTENSION_RE = /\.(?:avif|bmp|gif|heic|heif|jpe?g|png|svg|webp)$/i;
  var MAX_IMAGE_SIZE_BYTES = 1024 * 1024;
  var MAX_IMAGE_COUNT = 7;
  var filteringOversizedFiles = false;

  function byId(id) {
    return document.getElementById(id);
  }

  function isImageFile(file) {
    if (!file || Number(file.size) <= 0) return false;
    var type = String(file.type || '').toLowerCase();
    var name = String(file.name || '');
    return type.indexOf('image/') === 0 || IMAGE_EXTENSION_RE.test(name);
  }

  function isValidImageFile(file) {
    return isImageFile(file) && Number(file.size) < MAX_IMAGE_SIZE_BYTES;
  }

  function formatFileSize(bytes) {
    var size = Math.max(0, Number(bytes) || 0);
    if (size >= 1024 * 1024) {
      return (size / (1024 * 1024)).toLocaleString('vi-VN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      }) + ' MB';
    }
    return (size / 1024).toLocaleString('vi-VN', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 1
    }) + ' KB';
  }

  function showOversizeError(files) {
    if (!Array.isArray(files) || files.length === 0) return;

    var lines = files.map(function (file) {
      return '- ' + String(file && file.name || 'Ảnh không xác định') +
        ' (' + formatFileSize(file && file.size) + ')';
    });
    var message = 'CHỈ CHO PHÉP ẢNH NHỎ HƠN 1 MB\n\n' +
      'Đã loại bỏ ' + files.length.toLocaleString('vi-VN') +
      ' ảnh có dung lượng từ 1 MB trở lên:\n' + lines.join('\n');

    setTimeout(function () {
      try {
        if (typeof window.__armktShowInlineNotification === 'function') {
          window.__armktShowInlineNotification(message, 'error');
        } else {
          alert(message);
        }
      } catch (_) {}
    }, 0);
  }

  function removeOversizedFiles(input) {
    if (!input || !input.files || filteringOversizedFiles) return [];

    var files = Array.from(input.files);
    var oversized = files.filter(function (file) {
      return isImageFile(file) && Number(file.size) >= MAX_IMAGE_SIZE_BYTES;
    });
    if (oversized.length === 0) return [];

    filteringOversizedFiles = true;
    try {
      if (typeof DataTransfer !== 'undefined') {
        var transfer = new DataTransfer();
        files.forEach(function (file) {
          if (oversized.indexOf(file) === -1) transfer.items.add(file);
        });
        input.files = transfer.files;
      } else {
        // Chrome hiện hỗ trợ DataTransfer. Nhánh dự phòng xóa toàn bộ để bảo
        // đảm ảnh quá dung lượng tuyệt đối không thể đi tiếp vào luồng gửi.
        input.value = '';
      }
    } catch (_) {
      try { input.value = ''; } catch (__) {}
    } finally {
      filteringOversizedFiles = false;
    }

    showOversizeError(oversized);
    return oversized;
  }

  function limitImageCount(input) {
    if (!input || !input.files || input.files.length <= MAX_IMAGE_COUNT) return;
    var files = Array.from(input.files).filter(isValidImageFile);
    var transfer = new DataTransfer();
    files.slice(0, MAX_IMAGE_COUNT).forEach(function (file) { transfer.items.add(file); });
    input.files = transfer.files;
    if (files.length > MAX_IMAGE_COUNT) {
      setTimeout(function () {
        var message = 'Chỉ được chọn tối đa 7 ảnh. Đã giữ 7 ảnh đầu tiên; các ảnh vượt giới hạn không được thêm.';
        if (typeof window.__armktShowInlineNotification === 'function') window.__armktShowInlineNotification(message, 'error');
        else alert(message);
      }, 0);
    }
  }

  function addRemoveButtons() {
    var preview = byId('upload_preview');
    if (!preview) return;
    Array.from(preview.querySelectorAll('img')).forEach(function (img, index) {
      if (img.closest('.armkt-selected-image')) return;
      var item = document.createElement('span');
      item.className = 'armkt-selected-image';
      img.parentNode.insertBefore(item, img);
      item.appendChild(img);
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'armkt-remove-selected-image';
      button.textContent = '×';
      button.title = 'Xóa ảnh ' + (index + 1);
      button.setAttribute('aria-label', button.title);
      button.addEventListener('click', function (event) {
        event.preventDefault();
        event.stopPropagation();
        var input = byId('image_file');
        if (!input) return;
        var transfer = new DataTransfer();
        Array.from(input.files || []).forEach(function (file, i) {
          if (i !== index) transfer.items.add(file);
        });
        input.files = transfer.files;
        input.dispatchEvent(new CustomEvent('change', { bubbles: true, detail: { armktImageEdit: true } }));
      });
      item.appendChild(button);
    });
  }

  function revokeOldPreviewUrls() {
    var preview = byId('upload_preview');
    if (!preview) return;
    var images = preview.querySelectorAll('img[src^="blob:"]');
    for (var i = 0; i < images.length; i += 1) {
      try { URL.revokeObjectURL(images[i].src); } catch (_) {}
    }
  }

  // 3.7.3: cách gửi ảnh (ngẫu nhiên 1 ảnh / tất cả ảnh). Ghi nhớ trên trình duyệt này.
  var IMAGE_SEND_MODE_KEY = 'armkt_image_send_mode_v1';

  function currentImageSendMode() {
    var checked = document.querySelector('[name="armkt_image_send_mode"]:checked');
    return checked && checked.value === 'all' ? 'all' : 'random';
  }

  function restoreImageSendMode() {
    var saved = '';
    try { saved = String(localStorage.getItem(IMAGE_SEND_MODE_KEY) || ''); } catch (_) {}
    if (saved !== 'all' && saved !== 'random') return;
    var input = byId(saved === 'all' ? 'armkt_image_send_mode_all' : 'armkt_image_send_mode_random');
    if (input) input.checked = true;
  }

  function updateStatus() {
    addRemoveButtons();
    var input = byId('image_file');
    var status = byId('armkt_multi_image_status');
    if (!input || !status) return;

    input.multiple = true;
    input.setAttribute('multiple', 'multiple');

    var files = input.files ? Array.from(input.files) : [];
    var validCount = files.filter(isValidImageFile).length;
    var oversizedCount = files.filter(function (file) {
      return isImageFile(file) && Number(file.size) >= MAX_IMAGE_SIZE_BYTES;
    }).length;
    var otherInvalidCount = Math.max(0, files.length - validCount - oversizedCount);

    // 2.2.6: 1 dòng chung cho ảnh / video (video do campaign_video_content.js giữ, tính 1 trong 7 tệp).
    var api = window.__armktCampaignVideo;
    var video = api && typeof api.info === 'function' ? api.info() : null;
    var all = currentImageSendMode() === 'all';
    var n = function (v) { return Number(v || 0).toLocaleString('vi-VN'); };
    var text = '', state = 'ready';
    status.dataset.imageCount = String(validCount);

    if (files.length === 0 && !video) {
      text = 'Chọn tối đa 7 tệp: ảnh dưới 1 MB, 1 video tối đa 3 MB (video tính 1 tệp) • ' +
        (all ? 'Mỗi khách nhận tất cả ảnh / video.' : 'Mỗi khách random 1 ảnh / video.');
      state = 'idle';
    } else if (oversizedCount > 0 || otherInvalidCount > 0) {
      var details = [];
      if (oversizedCount > 0) details.push(n(oversizedCount) + ' ảnh từ 1 MB trở lên');
      if (otherInvalidCount > 0) details.push(n(otherInvalidCount) + ' tệp rỗng hoặc không phải ảnh / video');
      text = 'Đã chọn ' + n(validCount) + ' ảnh hợp lệ' + (video ? ' + 1 video' : '') + '; ' + details.join(', ') + ' sẽ không được gửi.';
      state = 'warning';
    } else if (video && validCount + 1 > 7) {
      text = 'Đang có ' + n(validCount) + ' ảnh + 1 video = ' + n(validCount + 1) + ' tệp (vượt 7). Khi gửi chỉ dùng 6 ảnh đầu + video. Hãy bỏ bớt ' + n(validCount + 1 - 7) + ' ảnh.';
      state = 'warning';
    } else {
      var parts = [];
      if (validCount > 0) parts.push(n(validCount) + ' ảnh dưới 1 MB');
      if (video) parts.push('1 video' + (video.locked ? ' từ server' : '') + ' (' + video.mb + ')');
      text = 'Đã chọn ' + parts.join(' + ') + ' = ' + n(validCount + (video ? 1 : 0)) + ' / 7 tệp • ';
      if (all) {
        text += video
          ? 'Mỗi khách sẽ được gửi video trước, rồi nội dung' + (validCount ? ' + ' + n(validCount) + ' ảnh' : '') + '.'
          : 'Mỗi khách sẽ được gửi tất cả ' + n(validCount) + ' ảnh trong 1 tin.';
      } else {
        text += video && validCount ? 'Mỗi khách sẽ được gửi ngẫu nhiên 1 tệp (ảnh hoặc video).'
          : (video ? 'Mỗi khách sẽ được gửi video.' : 'Mỗi khách sẽ được gửi ngẫu nhiên 1 ảnh.');
      }
    }
    if (status.textContent !== text) status.textContent = text;
    if (status.dataset.state !== state) status.dataset.state = state;
  }
  window.__armktMultiImageStatus = function () { try { updateStatus(); } catch (_) {} };

  // Capture chạy trước handler xem trước gốc: giải phóng URL của bộ ảnh cũ và
  // lọc ảnh quá dung lượng trước khi js/script.js tạo preview hoặc lưu trạng thái.
  document.addEventListener('change', function (event) {
    var target = event && event.target;
    if (!target || target.id !== 'image_file') return;
    revokeOldPreviewUrls();
    removeOversizedFiles(target);
    limitImageCount(target);
  }, true);

  // Bubble chạy sau handler gốc để trạng thái phản ánh đúng FileList cuối cùng.
  document.addEventListener('change', function (event) {
    var target = event && event.target;
    if (!target || target.id !== 'image_file') return;
    setTimeout(updateStatus, 0);
  }, false);

  document.addEventListener('change', function (event) {
    var target = event && event.target;
    if (!target || target.name !== 'armkt_image_send_mode') return;
    try { localStorage.setItem(IMAGE_SEND_MODE_KEY, currentImageSendMode()); } catch (_) {}
    updateStatus();
  }, false);

  function init() {
    var input = byId('image_file');
    if (!input) {
      setTimeout(init, 150);
      return;
    }
    restoreImageSendMode();
    input.multiple = true;
    input.setAttribute('multiple', 'multiple');
    removeOversizedFiles(input);
    limitImageCount(input);
    updateStatus();

    // step2_persist_patch.js có thể khôi phục FileList sau khi DOM đã sẵn sàng.
    // Theo dõi vùng preview để cập nhật lại số ảnh mà không phát sinh change giả.
    var preview = byId('upload_preview');
    if (preview && !preview.__armktMultiImageObserver) {
      preview.__armktMultiImageObserver = new MutationObserver(function () {
        setTimeout(updateStatus, 0);
      });
      preview.__armktMultiImageObserver.observe(preview, { childList: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
