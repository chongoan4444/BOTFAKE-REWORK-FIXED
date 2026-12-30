/* =========================================================
 * AutoRMKT TâmLAG v2.0.4 - Đồng bộ Fanpage tự nạp trước khi QUÉT
 *
 * Lỗi cũ:
 * - Danh sách PAGE được append bằng code nên PAGE đầu tiên có thể chỉ được
 *   trình duyệt hiển thị, nhưng chưa phát đủ change/select như chọn thủ công.
 * - #page_id_input có thể đang giữ ID của phiên/lịch sử cũ và khác PAGE nhìn
 *   thấy trong Fanpage gửi đi.
 * - Bấm QUÉT lần đầu vì vậy có thể dùng sai trạng thái và trả về 0 khách hàng.
 *
 * Cách sửa:
 * 1) Chờ danh sách PAGE tải hoàn tất.
 * 2) Nếu ID input tồn tại trong danh sách thì chọn đúng PAGE đó.
 * 3) Nếu không, dùng PAGE đang chọn/option thật đầu tiên và đồng bộ vào ID input.
 * 4) Phát đầy đủ input/change + cập nhật Select2 như thao tác chọn thủ công.
 * 5) Ngay trước nút QUÉT, chạy đồng bộ lần cuối để không còn race condition.
 * 6) Bắt cả sự kiện Select2/jQuery để PAGE chọn thủ công không bị tự nhảy lại PAGE cũ.
 * 7) BẢN SỬA: Lưu PAGE/Fanpage được người dùng chọn gần nhất vào chrome.storage.local;
 *    khi mở lại addon, chờ danh sách PAGE tải xong rồi tự chọn lại đúng PAGE đã lưu.
 *    Nếu PAGE cũ không còn tồn tại thì giữ nguyên cơ chế chọn PAGE hiện có.
 * 8) BẢN SỬA 2026-08-22: Khi người dùng thực sự đổi PAGE, phát sự kiện nội bộ kèm ID PAGE mới để
 *    trạng thái QUÉT TIẾP của PAGE cũ được hủy và PAGE mới luôn bắt đầu bằng nút QUÉT.
 * ========================================================= */
(function () {
  'use strict';

  const SELECT_ID = 'page_select';
  const INPUT_ID = 'page_id_input';
  const SCAN_BUTTON_ID = 'search_customer';
  const NEW_CAMPAIGN_BUTTON_IDS = new Set(['btn_create_new_campaign', 'btn_create_new_campaign_paused']);
  const LAST_PAGE_STORAGE_KEY = 'armkt_last_selected_page_v1';
  const observedSelects = new WeakSet();
  const observedInputs = new WeakSet();
  let timer = null;
  let syncing = false;
  let lastSignature = '';
  let restoringLastPage = false;
  let newCampaignRestoreToken = 0;

  function clean(value) {
    return String(value == null ? '' : value).trim();
  }

  function getUi() {
    return {
      select: document.getElementById(SELECT_ID),
      input: document.getElementById(INPUT_ID),
    };
  }

  function pageDropdownIsOpen(select) {
    if (window.__armktPageSelectDropdownOpen === true) return true;
    try {
      const $ = window.jQuery || window.$;
      if ($ && select) {
        const $container = $(select).next('.select2-container');
        if ($container.hasClass('select2-container--open')) return true;
      }
    } catch (_) {}
    return !!document.querySelector('#myModalABC .select2-container--open');
  }

  function realOptions(select) {
    if (!select || !select.options) return [];
    return Array.from(select.options).filter(function (option) {
      return !!clean(option.value);
    });
  }

  function isLoaded(select) {
    if (!select || !select.options || !select.options.length) return false;
    const options = Array.from(select.options);
    const stillLoading = options.some(function (option) {
      const value = clean(option.value);
      const label = clean(option.textContent).toLocaleLowerCase('vi-VN');
      return !value && (label.includes('đang tải') || label.includes('loading'));
    });
    return !stillLoading && realOptions(select).length > 0;
  }

  function findOption(select, pageId) {
    const id = clean(pageId);
    if (!id || !select || !select.options) return null;
    return Array.from(select.options).find(function (option) {
      return clean(option.value) === id;
    }) || null;
  }

  function emitNative(element, type) {
    if (!element) return;
    try { element.dispatchEvent(new Event(type, { bubbles: true })); } catch (_) {}
  }

  function notifyUserSelectedPage(pageId) {
    const id = clean(pageId);
    if (!id) return;
    try {
      document.dispatchEvent(new CustomEvent('armkt:user-page-selected', {
        detail: { pageId: id }
      }));
    } catch (_) {}
  }

  function saveLastSelectedPage(pageId) {
    const id = clean(pageId);
    if (!id || !chrome || !chrome.storage || !chrome.storage.local) return;
    try {
      chrome.storage.local.set({
        [LAST_PAGE_STORAGE_KEY]: {
          page_id: id,
          saved_at: Date.now(),
        }
      });
    } catch (_) {}
  }

  function readLastSelectedPage() {
    return new Promise(function (resolve) {
      try {
        if (!chrome || !chrome.storage || !chrome.storage.local) {
          resolve('');
          return;
        }
        chrome.storage.local.get([LAST_PAGE_STORAGE_KEY], function (data) {
          if (chrome.runtime && chrome.runtime.lastError) {
            resolve('');
            return;
          }
          const saved = data && data[LAST_PAGE_STORAGE_KEY];
          resolve(clean(saved && typeof saved === 'object' ? saved.page_id : saved));
        });
      } catch (_) {
        resolve('');
      }
    });
  }

  async function restoreLastSelectedPage() {
    if (restoringLastPage) return false;

    const ui = getUi();
    const select = ui.select;
    const input = ui.input;
    if (!select || !input || !isLoaded(select)) return false;
    if (pageDropdownIsOpen(select)) return false;

    restoringLastPage = true;
    syncing = true;
    try {
      const pageId = await readLastSelectedPage();
      if (!pageId) return false;

      const option = findOption(select, pageId);
      if (!option) return false;

      const oldSelectId = clean(select.value);
      if (!selectPage(select, pageId)) return false;
      setInputValue(input, pageId);

      // Phát sự kiện giống một lựa chọn bình thường để mọi patch khác nhận đúng PAGE.
      // Listener lưu PAGE chỉ ghi khi thao tác là của người dùng nên đoạn khôi phục này
      // không tự ghi đè storage hoặc tạo vòng lặp.
      if (oldSelectId !== pageId) {
        emitNative(select, 'input');
        emitNative(select, 'change');
      }
      updateSelect2(select);
      lastSignature = buildSignature(select, input);

      setTimeout(function () {
        try { updateSelect2(select); } catch (_) {}
      }, 80);
      return true;
    } finally {
      syncing = false;
      restoringLastPage = false;
    }
  }



  function restoreSpecificPage(pageId) {
    const id = clean(pageId);
    if (!id) return false;

    const ui = getUi();
    const select = ui.select;
    const input = ui.input;
    if (!select || !input || !isLoaded(select)) return false;
    if (pageDropdownIsOpen(select)) return false;

    const option = findOption(select, id);
    if (!option) return false;

    syncing = true;
    try {
      const oldSelectId = clean(select.value);
      const oldInputId = clean(input.value);

      if (!selectPage(select, id)) return false;
      setInputValue(input, id);

      // Phát đủ sự kiện để script gốc, Select2 và các patch lưu trạng thái
      // cùng nhận đúng PAGE vừa chạy ở chiến dịch trước.
      if (oldSelectId !== id) {
        emitNative(select, 'input');
        emitNative(select, 'change');
      }
      updateSelect2(select);
      lastSignature = buildSignature(select, input);

      // Nếu input vốn đã đúng nhưng Select2 bị render chậm, vẫn cập nhật lại
      // phần hiển thị sau một nhịp.
      if (oldInputId === id) {
        setTimeout(function () {
          try { updateSelect2(select); } catch (_) {}
        }, 80);
      }
      return true;
    } finally {
      syncing = false;
    }
  }

  function keepPageAfterNewCampaign(pageId) {
    const id = clean(pageId);
    if (!id) return;

    // Mỗi lần bấm chỉ giữ một chuỗi restore mới nhất. Chuỗi nhịp này che phủ
    // khoảng thời gian ACTION_CANCEL trả về, Bước 3 bị dọn và Bước 1 hiện lại.
    const token = ++newCampaignRestoreToken;
    const delays = [0, 80, 180, 350, 700, 1200, 2000, 3200];

    delays.forEach(function (delay) {
      setTimeout(function () {
        if (token !== newCampaignRestoreToken) return;
        restoreSpecificPage(id);
      }, delay);
    });
  }

  function updateSelect2(select) {
    // Không phát change.select2 khi người dùng đang mở danh sách, vì sự kiện
    // này có thể làm Select2 đóng ngay sau cú click mở dropdown.
    if (pageDropdownIsOpen(select)) return;
    try {
      const $ = window.jQuery || window.$;
      if (!$ || !$.fn || typeof $.fn.select2 !== 'function') return;
      const $select = $(select);
      // Chỉ báo riêng cho Select2 cập nhật phần hiển thị. Sự kiện change
      // nghiệp vụ đã được phát bằng dispatchEvent ở synchronize().
      $select.trigger('change.select2');
    } catch (_) {}
  }

  function setInputValue(input, pageId) {
    if (!input) return false;
    const id = clean(pageId);
    if (!id || clean(input.value) === id) return false;
    input.value = id;
    emitNative(input, 'input');
    emitNative(input, 'change');
    return true;
  }

  function selectPage(select, pageId) {
    const option = findOption(select, pageId);
    if (!option) return false;

    Array.from(select.options).forEach(function (item) {
      item.selected = item === option;
    });
    select.value = clean(option.value);
    return clean(select.value) === clean(option.value);
  }

  function buildSignature(select, input) {
    const options = realOptions(select).map(function (option) {
      return clean(option.value);
    });
    return [options.join('|'), clean(select && select.value), clean(input && input.value)].join('::');
  }

  function synchronize(reason, forceEvents) {
    if (syncing) return '';

    const ui = getUi();
    const select = ui.select;
    const input = ui.input;
    if (!select || !input || !isLoaded(select)) return '';

    // Người dùng đang chọn Fanpage thì hoãn mọi đồng bộ tự động. Chỉ sau khi
    // dropdown đóng/sự kiện select phát ra mới cập nhật ID PAGE.
    if (pageDropdownIsOpen(select)) return clean(select.value);

    const options = realOptions(select);
    if (!options.length) return '';

    syncing = true;
    try {
      const inputId = clean(input.value);
      const selectedId = clean(select.value);
      const inputOption = findOption(select, inputId);
      const selectedOption = findOption(select, selectedId);

      // Khi người dùng đang nhập một ID chưa có trong danh sách, giữ nguyên để
      // họ còn có thể bấm KHỚP; không tự đổi ngược về PAGE khác sau 220ms.
      if ((reason === 'input-changed' || reason === 'requested-match') && inputId && !inputOption) {
        return '';
      }

      // Khi vừa tải xong, ưu tiên ID đã khôi phục nếu ID đó thực sự có trong
      // danh sách PAGE. Nếu không có, dùng PAGE đang chọn hoặc PAGE thật đầu tiên.
      // Ngay trước khi QUÉT, PAGE đang nhìn thấy/chọn phải thắng ID cũ
      // trong input. Ở các thời điểm khôi phục/tải danh sách, ID input hợp lệ
      // vẫn được ưu tiên để tự chọn đúng PAGE đã lưu.
      const preferSelected = reason === 'before-scan';
      const targetId = preferSelected
        ? (selectedOption
            ? clean(selectedOption.value)
            : inputOption
              ? clean(inputOption.value)
              : clean(options[0].value))
        : (inputOption
            ? clean(inputOption.value)
            : selectedOption
              ? clean(selectedOption.value)
              : clean(options[0].value));

      if (!targetId) return '';

      const oldSelectId = clean(select.value);
      const selected = selectPage(select, targetId);
      if (!selected) return '';

      // Khi PAGE vừa tải nhưng ID cũ không nằm trong danh sách, chưa xóa ID
      // đó ngay. Riêng lúc bấm QUÉT thì đồng bộ dứt điểm theo PAGE đang thấy.
      const preserveUnmatchedInput = !!(inputId && !inputOption && reason !== 'before-scan');
      if (!preserveUnmatchedInput) setInputValue(input, targetId);

      const signature = buildSignature(select, input);
      if (forceEvents || oldSelectId !== targetId || signature !== lastSignature) {
        emitNative(select, 'input');
        emitNative(select, 'change');
        updateSelect2(select);
      }
      lastSignature = signature;

      // Select2 có thể được dựng lại trễ hơn danh sách PAGE. Cập nhật thêm một
      // nhịp sau để phần nhìn thấy và native select luôn cùng một ID.
      setTimeout(function () {
        try { updateSelect2(select); } catch (_) {}
      }, 80);

      return targetId;
    } finally {
      syncing = false;
    }
  }

  function schedule(delay, reason, forceEvents) {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(function () {
      timer = null;
      synchronize(reason || 'scheduled', !!forceEvents);
    }, Number.isFinite(delay) ? Math.max(0, delay) : 180);
  }

  function syncSelectedPageToInput(select, selectedPageId) {
    if (syncing || !select) return;

    const ui = getUi();
    const selectedId = clean(selectedPageId || select.value);
    if (!selectedId || !findOption(select, selectedId)) return;

    // Select2 phát sự kiện change bằng jQuery. Sự kiện này không phải lúc nào
    // cũng đi qua addEventListener() của DOM, nên phải đồng bộ trực tiếp tại
    // cả nhánh native và nhánh jQuery. Nếu không, #page_id_input vẫn giữ ID cũ
    // và page_id_auto_match_patch.js sẽ kéo dropdown quay lại PAGE cũ sau đó.
    if (clean(select.value) !== selectedId) selectPage(select, selectedId);
    if (ui.input) setInputValue(ui.input, selectedId);
    lastSignature = buildSignature(select, ui.input);
  }

  function attachSelect(select) {
    if (!select || observedSelects.has(select)) return;
    observedSelects.add(select);

    const observer = new MutationObserver(function () {
      lastSignature = '';
      schedule(220, 'options-mutated', true);
    });
    observer.observe(select, {
      childList: true,
      subtree: true,
      // Không theo dõi value/selected vì đây là thay đổi lựa chọn bình thường,
      // không phải danh sách PAGE được nạp lại.
    });

    // Trường hợp native select phát change.
    select.addEventListener('change', function (event) {
      syncSelectedPageToInput(select, select.value);
      // Chỉ lưu change thật do người dùng thao tác. Các patch nội bộ dùng
      // dispatchEvent() có isTrusted=false nên không thể ghi nhầm PAGE tự chọn.
      if (event && event.isTrusted) {
        newCampaignRestoreToken += 1; // Người dùng vừa tự chọn PAGE: bỏ lịch kéo về PAGE của chiến dịch cũ.
        saveLastSelectedPage(select.value);
        notifyUserSelectedPage(select.value);
      }
    }, true);

    // Trường hợp người dùng chọn PAGE trong Select2. jQuery .trigger('change')
    // có thể không gọi listener native ở trên, vì vậy phải nghe riêng Select2.
    try {
      const $ = window.jQuery || window.$;
      if ($) {
        const $select = $(select);
        $select.off('.armktPageSelectionReady');
        $select.on('select2:opening.armktPageSelectionReady', function () {
          window.__armktPageSelectDropdownOpen = true;
          if (timer !== null) {
            clearTimeout(timer);
            timer = null;
          }
        });
        $select.on('select2:close.armktPageSelectionReady', function () {
          window.__armktPageSelectDropdownOpen = false;
        });
        $select.on(
          'select2:select.armktPageSelectionReady change.armktPageSelectionReady',
          function (event) {
            if (syncing) return;
            const eventId = clean(
              event && event.params && event.params.data
                ? event.params.data.id
                : select.value
            );
            syncSelectedPageToInput(select, eventId);
            if (event && event.type === 'select2:select') {
              newCampaignRestoreToken += 1;
              saveLastSelectedPage(eventId);
              notifyUserSelectedPage(eventId);
            }
          }
        );
      }
    } catch (_) {}
  }

  function attachInput(input) {
    if (!input || observedInputs.has(input)) return;
    observedInputs.add(input);

    const onInputChanged = function () {
      if (syncing) return;
      lastSignature = '';
      schedule(220, 'input-changed', true);
    };
    input.addEventListener('input', onInputChanged, true);
    input.addEventListener('change', onInputChanged, true);
  }

  function scanDom() {
    const ui = getUi();
    if (ui.select) attachSelect(ui.select);
    if (ui.input) attachInput(ui.input);
  }

  document.addEventListener('armkt:pages-loaded', function () {
    lastSignature = '';
    // Danh sách PAGE đã tải xong mới đọc storage và khôi phục. Làm như vậy
    // tránh trường hợp option chưa có khiến addon rơi về PAGE đầu tiên.
    setTimeout(async function () {
      const restored = await restoreLastSelectedPage();
      schedule(restored ? 80 : 180, restored ? 'last-page-restored' : 'pages-loaded', true);
    }, 40);
  }, true);

  document.addEventListener('armkt:request-page-id-match', function () {
    lastSignature = '';
    schedule(240, 'requested-match', true);
  }, true);

  // Capture chạy trước delegated click handler trong script.js/background_campaign_content.js.
  // Nhờ đó PAGE được chụp lại trước khi QUÉT hoặc trước khi chiến dịch cũ bị ACTION_CANCEL.
  document.addEventListener('click', function (event) {
    const rawTarget = event && event.target;
    if (!rawTarget || !rawTarget.closest) return;

    const scanButton = rawTarget.closest('#' + SCAN_BUTTON_ID);
    if (scanButton) {
      synchronize('before-scan', true);
      // Bấm QUÉT cũng là một mốc chắc chắn PAGE hiện tại chính là PAGE người dùng muốn.
      // Lưu lại lần nữa để trường hợp Select2 không phát đủ sự kiện vẫn khôi phục đúng.
      const ui = getUi();
      if (ui.select && clean(ui.select.value)) saveLastSelectedPage(ui.select.value);
      return;
    }

    const newCampaignButton = rawTarget.closest('button');
    if (!newCampaignButton || !NEW_CAMPAIGN_BUTTON_IDS.has(newCampaignButton.id)) return;

    /*
     * BẢN SỬA 17/09/2026: Luồng CHẠY TIẾP TỰ ĐỘNG cũng phải bấm nút
     * GỬI CHIẾN DỊCH MỚI để quay từ Bước 3 về Bước 1. Đây KHÔNG phải thao tác
     * người dùng muốn giữ PAGE cũ. Trước đây listener này vẫn chụp PAGE cũ và
     * keepPageAfterNewCampaign() ép khôi phục PAGE đó trong 0..3200ms; ngay sau
     * đó remote_continue_command_patch.js vừa chọn PAGE đích thì bị timer này
     * kéo ngược về PAGE cũ, dẫn tới lỗi "Fanpage đã thay đổi trước khi tải...".
     * Cờ dưới đây chỉ bỏ cơ chế giữ PAGE cũ cho đúng cú click nội bộ của CHẠY
     * TIẾP; khi người dùng tự bấm GỬI CHIẾN DỊCH MỚI thì hành vi cũ giữ nguyên.
     */
    if (window.__armktAutoContinueReturningToStep1 === true) return;

    // FIX 2026-09-17:
    // Khi bấm "Gửi chiến dịch mới", background_campaign_content.js hủy campaign rồi
    // quay về Bước 1. Trong khoảng này các patch restore Bước 2/ID PAGE có thể chạy
    // lệch nhịp và kéo dropdown về PAGE đầu tiên hoặc PAGE cũ khác. Chụp PAGE đang
    // chạy NGAY TRƯỚC ACTION_CANCEL, lưu bền vững và ép khôi phục qua vài nhịp sau
    // khi Bước 1 hiện lại. Không phụ thuộc event.isTrusted của Select2.
    const ui = getUi();
    const pageId = clean(ui.select && ui.select.value) || clean(ui.input && ui.input.value);
    if (!pageId) return;

    saveLastSelectedPage(pageId);
    keepPageAfterNewCampaign(pageId);
  }, true);

  // Dự phòng cho F5/Ctrl+R hoặc nút tải lại trình duyệt: ghi lại PAGE đang
  // hiển thị ngay trước khi document bị rời. Luồng ĐẨY LÊN SERVER đã lưu sớm
  // hơn nên đây chỉ là lớp bảo vệ bổ sung cho các kiểu reload khác.
  window.addEventListener('pagehide', function () {
    try {
      const ui = getUi();
      if (ui.select && clean(ui.select.value)) saveLastSelectedPage(ui.select.value);
    } catch (_) {}
  }, true);

  function start() {
    const root = document.documentElement || document.body;
    if (!root) {
      setTimeout(start, 50);
      return;
    }
    new MutationObserver(scanDom).observe(root, { childList: true, subtree: true });
    scanDom();
    setTimeout(async function () {
      const restored = await restoreLastSelectedPage();
      schedule(restored ? 80 : 500, restored ? 'initial-last-page-restored' : 'initial', true);
    }, 120);
  }

  start();
})();
