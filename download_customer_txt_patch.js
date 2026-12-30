/* =========================================================
 * AutoRMKT TâmLAG v2.0.4 - TẢI DANH SÁCH KHÁCH HÀNG RA TXT
 *
 * Chức năng:
 * 1) Nút "TẢI VỀ .TXT" bên phải "LẤY UID" tải toàn bộ nội dung
 *    của #list_customer.
 * 2) Nút biểu tượng tải xuống bên phải nút COPY tại XEM KẾT QUẢ
 *    tải đúng tab Thành công / Lỗi / Chưa gửi đang xem.
 * 3) Tên file lấy theo đúng tên Fanpage đang hiển thị tại
 *    "Fanpage gửi đi". Chỉ thay các ký tự Windows không cho phép
 *    trong tên file để tránh lỗi tải xuống.
 * 4) Nội dung xuất UTF-8 có BOM để tiếng Việt hiển thị đúng khi mở
 *    bằng Notepad/Excel và dùng xuống dòng CRLF trên Windows.
 * ========================================================= */
(function () {
  'use strict';

  if (window.__armktDownloadCustomerTxtPatchLoaded) return;
  window.__armktDownloadCustomerTxtPatchLoaded = true;

  var PAGE_CONTEXT_KEY = 'armkt_txt_download_page_context_v1';
  var TOAST_ID = 'armkt_txt_download_toast';
  var pollTimer = null;

  function cleanText(value) {
    return String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  }

  function getCurrentPageContext() {
    var select = document.getElementById('page_select');
    var input = document.getElementById('page_id_input');
    var pageId = '';
    var pageName = '';

    if (select) {
      pageId = cleanText(select.value);
      if (select.selectedIndex >= 0 && select.options && select.options[select.selectedIndex]) {
        pageName = cleanText(select.options[select.selectedIndex].textContent);
      }
    }

    if (!pageId && input) pageId = cleanText(input.value);

    if (!pageName || /^(đang tải fanpage|chọn fanpage|không có fanpage)/i.test(pageName)) {
      pageName = pageId ? ('PAGE ' + pageId) : 'DANH SÁCH KHÁCH HÀNG';
    }

    return {
      pageId: pageId,
      pageName: pageName,
      savedAt: Date.now()
    };
  }

  function saveCurrentPageContext() {
    var context = getCurrentPageContext();
    if (!context.pageName) return context;

    try {
      localStorage.setItem(PAGE_CONTEXT_KEY, JSON.stringify(context));
    } catch (_) {
      // Không để lỗi lưu ngữ cảnh ảnh hưởng chức năng chính của addon.
    }
    return context;
  }

  function readSavedPageContext() {
    try {
      var raw = localStorage.getItem(PAGE_CONTEXT_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || !cleanText(parsed.pageName)) return null;
      return {
        pageId: cleanText(parsed.pageId),
        pageName: cleanText(parsed.pageName),
        savedAt: Number(parsed.savedAt) || 0
      };
    } catch (_) {
      return null;
    }
  }

  function getPageContextForDownload(useCampaignContext) {
    if (useCampaignContext) {
      var saved = readSavedPageContext();
      if (saved && saved.pageName) return saved;
    }
    return getCurrentPageContext();
  }

  function sanitizeFileBaseName(name) {
    var result = cleanText(name)
      .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '-')
      .replace(/[. ]+$/g, '')
      .trim();

    if (!result) result = 'DANH SÁCH KHÁCH HÀNG';

    // Windows giới hạn đường dẫn/tên file; giữ đủ dài nhưng tránh lỗi tải.
    if (result.length > 180) result = result.slice(0, 180).replace(/[. ]+$/g, '');
    return result;
  }

  function buildFileName(context) {
    var baseName = sanitizeFileBaseName(context && context.pageName);
    return /\.txt$/i.test(baseName) ? baseName : (baseName + '.txt');
  }

  function normalizeTextareaContent(value) {
    var text = String(value == null ? '' : value).replace(/\r\n?/g, '\n');
    // Chỉ bỏ dòng trống ở đầu/cuối; giữ nguyên dữ liệu từng khách ở giữa.
    text = text.replace(/^\n+|\n+$/g, '');
    return text;
  }

  function showToast(message, isError) {
    try {
      var old = document.getElementById(TOAST_ID);
      if (old) old.remove();

      var toast = document.createElement('div');
      toast.id = TOAST_ID;
      toast.textContent = message;
      toast.setAttribute('role', isError ? 'alert' : 'status');
      toast.setAttribute('aria-live', isError ? 'assertive' : 'polite');
      toast.style.cssText = [
        'position:fixed',
        'top:14px',
        'left:50%',
        'transform:translateX(-50%)',
        'z-index:2147483647',
        'max-width:90vw',
        'padding:10px 14px',
        'border-radius:10px',
        'font-size:14px',
        'font-weight:700',
        'line-height:1.3',
        'box-shadow:0 8px 24px rgba(0,0,0,.18)',
        'background:' + (isError ? '#FEF2F2' : '#ECFDF5'),
        'color:' + (isError ? '#991B1B' : '#065F46'),
        'border:1px solid ' + (isError ? '#FCA5A5' : '#6EE7B7')
      ].join(';');

      (document.body || document.documentElement).appendChild(toast);
      window.setTimeout(function () {
        try { toast.remove(); } catch (_) {}
      }, 2200);
    } catch (_) {
      // Không ảnh hưởng luồng chính nếu toast không thể hiển thị.
    }
  }

  window.__armktResultListToast = showToast;

  function downloadTextFile(text, context) {
    var normalized = normalizeTextareaContent(text);
    if (!normalized) {
      showToast('Danh sách khách hàng đang trống, không có dữ liệu để tải.', true);
      return false;
    }

    var windowsText = normalized.replace(/\n/g, '\r\n');
    var fileName = buildFileName(context || getCurrentPageContext());
    var blob = new Blob(['\uFEFF', windowsText], { type: 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var anchor = document.createElement('a');

    anchor.href = url;
    anchor.download = fileName;
    anchor.style.display = 'none';
    (document.body || document.documentElement).appendChild(anchor);
    anchor.click();
    anchor.remove();

    window.setTimeout(function () {
      try { URL.revokeObjectURL(url); } catch (_) {}
    }, 1500);

    showToast('ĐÃ TẢI FILE: ' + fileName, false);
    return true;
  }

  function activeResult() {
    var labels = {success:'Thành công',failure:'Lỗi',pending:'Chưa gửi'};
    for (var name of ['success','failure','pending']) {
      var tab = document.getElementById('message_' + name);
      var box = document.getElementById('list_customer_sending_' + name);
      if (tab && box && tab.classList.contains('active') && !box.classList.contains('d-none')) return {name:name,label:labels[name],box:box};
    }
    return null;
  }

  function updatePendingDownloadButton() {
    var button = document.getElementById('btn_download_pending_txt');
    if (!button) return;
    var result = activeResult();
    button.classList.toggle('d-none', !result);
    button.disabled = !result || !normalizeTextareaContent(result.box.value);
    button.title = result ? 'Tải danh sách ' + result.label + ' (.txt)' : 'Tải danh sách (.txt)';
    button.setAttribute('aria-label', button.title);
  }

  window.__armktUpdateResultDownloadButton = updatePendingDownloadButton;

  function updateStep1DownloadButton() {
    var button = document.getElementById('btn_download_customer_txt');
    var textarea = document.getElementById('list_customer');
    if (!button || !textarea) return;
    button.disabled = !normalizeTextareaContent(textarea.value);
  }

  function updateButtons() {
    updateStep1DownloadButton();
    updatePendingDownloadButton();
  }

  function handleDocumentClick(event) {
    var target = event.target && event.target.closest ? event.target.closest('button, a') : null;
    if (!target) return;

    if (target.id === 'btn_download_customer_txt') {
      event.preventDefault();
      var step1Textarea = document.getElementById('list_customer');
      var step1Context = saveCurrentPageContext();
      // Tên tệp theo PAGE của danh sách, không theo PAGE đang chọn; không rõ của PAGE nào thì không ghi tên PAGE.
      if (window.__armktStep1ListPage) {
        var listPage = window.__armktStep1ListPage(step1Textarea ? step1Textarea.value : '');
        if (!listPage || !listPage.pageId) step1Context = { pageId: '', pageName: 'DANH SÁCH KHÁCH HÀNG' };
        else if (listPage.pageId !== step1Context.pageId) step1Context = { pageId: listPage.pageId, pageName: listPage.pageName && listPage.pageName !== listPage.pageId ? listPage.pageId + ' - ' + listPage.pageName : 'PAGE ' + listPage.pageId };
      }
      downloadTextFile(step1Textarea ? step1Textarea.value : '', step1Context);
      return;
    }

    if (target.id === 'btn_download_pending_txt') {
      event.preventDefault();
      var result = activeResult();
      if (!result) return;
      var context = getPageContextForDownload(true);
      if (result.name !== 'pending') context = Object.assign({}, context, {pageName:context.pageName + ' - ' + result.label});
      downloadTextFile(result.box.value, context);
      return;
    }

    // Ghi nhớ Fanpage sở hữu danh sách trước khi chuyển bước hoặc bắt đầu gửi.
    // Nhờ đó tên file của "Chưa gửi" vẫn đúng ngay cả khi giao diện được render lại.
    if (
      target.id === 'search_customer' ||
      target.id === 'continue_search_customer' ||
      target.id === 'btn_filter_message' ||
      target.id === 'btn_next_step' ||
      target.id === 'btn_send_message' ||
      target.id === 'btn_continue_send_message_step_2'
    ) {
      saveCurrentPageContext();
      return;
    }
  }

  function handleDocumentChange(event) {
    var target = event.target;
    if (!target) return;

    if (target.id === 'page_select' || target.id === 'page_id_input') {
      // Chỉ cập nhật ngữ cảnh khi đang ở bước 1 để không ghi đè tên PAGE
      // của chiến dịch hiện tại trong lúc đang xem kết quả.
      var step1 = document.getElementById('step_1_container');
      if (step1 && !step1.classList.contains('d-none')) saveCurrentPageContext();
    }

    if (
      target.id === 'list_customer' ||
      target.id === 'list_customer_sending_pending'
    ) {
      updateButtons();
    }
  }

  function startPolling() {
    if (pollTimer) return;
    pollTimer = window.setInterval(updateButtons, 500);
  }

  document.addEventListener('click', handleDocumentClick, true);
  document.addEventListener('input', handleDocumentChange, true);
  document.addEventListener('change', handleDocumentChange, true);

  // popup.html được chèn động vào Facebook nên theo dõi DOM để cập nhật ngay
  // khi các nút/tab vừa xuất hiện hoặc vừa đổi trạng thái.
  var observer = new MutationObserver(function () {
    updateButtons();
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true
  });

  startPolling();
  updateButtons();
})();
