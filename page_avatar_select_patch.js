/* =========================================================
 * AutoRMKT TâmLAG v2.0.4 - Fanpage dropdown có avatar + tìm kiếm
 *
 * - Hiển thị avatar cho PAGE đang chọn và danh sách xổ xuống.
 * - Cho phép tìm theo tên PAGE hoặc ID PAGE.
 * - Tìm kiếm không phân biệt chữ hoa/thường và dấu tiếng Việt.
 * - Tự focus ô tìm kiếm khi mở danh sách.
 * - Native #page_select vẫn được giữ nguyên để toàn bộ logic quét/gửi cũ,
 *   lưu lựa chọn và tự khớp ID PAGE tiếp tục dùng đúng PAGE ID.
 * ========================================================= */
(function () {
  'use strict';

  const SELECT_ID = 'page_select';
  const SEARCH_PLACEHOLDER = 'Nhập tên hoặc ID PAGE...';
  const attached = new WeakSet();
  let scanTimer = null;
  let pendingRefreshSelect = null;

  /*
   * Khi dropdown đang mở, tuyệt đối không destroy/dựng lại Select2.
   * Việc dựng lại giữa một cú click là nguyên nhân làm danh sách Fanpage
   * vừa hiện đã tự đóng, đặc biệt khi modal đã được cuộn xuống.
   */
  function isSelect2Open(select) {
    if (!select) return false;
    try {
      const $ = getJQuery();
      if ($) {
        const $select = $(select);
        const $container = $select.next('.select2-container');
        if ($container.hasClass('select2-container--open')) return true;
      }
    } catch (_) {}

    try {
      return !!document.querySelector(
        '#myModalABC .select2-container--open, ' +
        '.armkt-page-select-dropdown-host .select2-container--open'
      );
    } catch (_) {
      return false;
    }
  }

  function getJQuery() {
    return window.jQuery || window.$ || null;
  }

  function normalizeSearchText(value) {
    return String(value == null ? '' : value)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLocaleLowerCase('vi-VN')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function formatPageOption(state) {
    const $ = getJQuery();
    if (!$) return state && state.text ? state.text : '';
    if (!state || !state.element) return state && state.text ? state.text : '';

    const text = String(state.text || '').trim();
    const image = String($(state.element).attr('data-image') || '').trim();

    const $row = $('<span class="armkt-page-select2-option"></span>');
    if (image) {
      const $img = $('<img class="armkt-page-select2-avatar" alt="">');
      $img.attr('src', image);
      $img.on('error', function () {
        $(this).hide();
      });
      $row.append($img);
    } else {
      $row.append('<span class="armkt-page-select2-avatar armkt-page-select2-avatar-placeholder"></span>');
    }

    $('<span class="armkt-page-select2-text"></span>').text(text).appendTo($row);
    return $row;
  }

  function pageMatcher(params, data) {
    const term = normalizeSearchText(params && params.term);
    if (!term) return data;
    if (!data) return null;

    const option = data.element || null;
    const id = String(data.id || (option && option.value) || '');
    const text = String(data.text || (option && option.textContent) || '');
    const extraSearch = option ? String(option.getAttribute('data-search') || '') : '';
    const searchable = normalizeSearchText([id, text, extraSearch].join(' '));

    return searchable.includes(term) ? data : null;
  }

  function prepareSearchInput($select) {
    const $ = getJQuery();
    if (!$) return;

    let attempt = 0;
    const focusSearch = function () {
      const $search = $('#myModalABC .select2-container--open .select2-search--dropdown .select2-search__field').last();
      if (!$search.length) {
        attempt += 1;
        if (attempt <= 10) setTimeout(focusSearch, 30);
        return;
      }

      $search
        .prop('disabled', false)
        .prop('readOnly', false)
        .attr('placeholder', SEARCH_PLACEHOLDER)
        .attr('autocomplete', 'off')
        .attr('spellcheck', 'false')
        .attr('inputmode', 'search')
        .attr('aria-label', 'Tìm kiếm Fanpage theo tên hoặc ID');

      // Chặn phím nổi bọt sang Facebook nhưng vẫn để Select2 nhận input tại ô hiện tại.
      $search.off('.armktPageSearch');
      $search.on('keydown.armktPageSearch keyup.armktPageSearch keypress.armktPageSearch', function (event) {
        event.stopPropagation();
      });
      $search.on('mousedown.armktPageSearch click.armktPageSearch', function (event) {
        event.stopPropagation();
        try { this.focus({ preventScroll: true }); } catch (_) { try { this.focus(); } catch (__) {} }
      });

      try {
        $search.trigger('focus');
        if ($search[0]) $search[0].focus({ preventScroll: true });
      } catch (_) {
        try { if ($search[0]) $search[0].focus(); } catch (__) {}
      }
    };

    setTimeout(focusSearch, 0);
  }

  function refresh(select) {
    const $ = getJQuery();
    if (!$ || !$.fn || typeof $.fn.select2 !== 'function' || !select) return;

    // Dropdown đang mở thì hoãn refresh đến sự kiện select2:close.
    if (isSelect2Open(select)) {
      pendingRefreshSelect = select;
      return;
    }

    const $select = $(select);
    const currentValue = String($select.val() || '');

    try {
      $select.off('.armktPageSelect');
      if ($select.hasClass('select2-hidden-accessible')) {
        $select.select2('destroy');
      }
    } catch (_) {}

    try {
      // Select2 mặc định gắn dropdown thẳng vào <body>. Trong Bootstrap modal,
      // cơ chế focus trap sẽ kéo focus ra khỏi ô tìm kiếm nên người dùng nhìn
      // thấy ô nhưng không thể gõ.
      //
      // Không gắn vào toàn bộ #myModalABC vì modal có thể đã cuộn. Khi đó
      // Select2 tính sai vị trí, dropdown chồng lên vùng vừa click và tự đóng.
      // Gắn vào đúng khung Fanpage để vị trí luôn bám theo ô chọn khi cuộn.
      const $pageControlParent = $select.closest('.armkt-page-select-control');
      const $modalParent = $('#myModalABC');
      const select2Options = {
        width: '100%',
        minimumResultsForSearch: 0,
        templateResult: formatPageOption,
        templateSelection: formatPageOption,
        matcher: pageMatcher,
        language: {
          inputTooShort: function () { return SEARCH_PLACEHOLDER; },
          noResults: function () { return 'Không tìm thấy Fanpage phù hợp'; },
          searching: function () { return 'Đang tìm...'; },
          loadingMore: function () { return 'Đang tải thêm...'; }
        }
      };

      if ($pageControlParent.length) {
        $pageControlParent.addClass('armkt-page-select-dropdown-host');
        select2Options.dropdownParent = $pageControlParent;
      } else if ($modalParent.length) {
        select2Options.dropdownParent = $modalParent;
      }

      $select.select2(select2Options);

      // Giữ lại PAGE đang chọn khi Select2 được dựng lại sau khi danh sách tải xong.
      if (currentValue && $select.find('option[value="' + CSS.escape(currentValue) + '"]').length) {
        $select.val(currentValue);
      }
      $select.trigger('change.select2');

      $select.on('select2:opening.armktPageSelect', function () {
        // Đánh dấu từ trước khi dropdown dựng xong để các patch đồng bộ khác
        // không kịp phát change.select2 trong cùng cú click.
        window.__armktPageSelectDropdownOpen = true;
      });

      $select.on('select2:open.armktPageSelect', function () {
        window.__armktPageSelectDropdownOpen = true;
        prepareSearchInput($select);
      });

      $select.on('select2:close.armktPageSelect', function () {
        window.__armktPageSelectDropdownOpen = false;
        if (pendingRefreshSelect === select) {
          pendingRefreshSelect = null;
          scheduleRefresh(select, 80);
        }
      });

      attached.add(select);
    } catch (_) {}
  }

  function scheduleRefresh(select, delay) {
    if (scanTimer !== null) clearTimeout(scanTimer);
    scanTimer = setTimeout(function () {
      scanTimer = null;
      const targetSelect = select || document.getElementById(SELECT_ID);
      if (isSelect2Open(targetSelect)) {
        pendingRefreshSelect = targetSelect;
        return;
      }
      refresh(targetSelect);
    }, Number.isFinite(delay) ? Math.max(0, delay) : 80);
  }

  function attach(select) {
    if (!select || attached.has(select)) return;

    const observer = new MutationObserver(function () {
      // Chờ script gốc append xong toàn bộ PAGE rồi mới dựng lại dropdown.
      scheduleRefresh(select, 100);
    });
    observer.observe(select, {
      childList: true,
      subtree: true,
      attributes: true,
      // Chỉ dựng lại khi dữ liệu PAGE/avatar thực sự đổi. Thay đổi value hoặc
      // selected khi người dùng chọn PAGE không được destroy dropdown.
      attributeFilter: ['data-image', 'data-search']
    });

    select.addEventListener('change', function () {
      const $ = getJQuery();
      if ($ && $.fn && typeof $.fn.select2 === 'function') {
        try { $(select).trigger('change.select2'); } catch (_) {}
      }
    }, true);

    attached.add(select);
    scheduleRefresh(select, 50);
  }

  function scan() {
    const select = document.getElementById(SELECT_ID);
    if (select) attach(select);
  }

  // Hàm này được script lấy PAGE gọi ngay sau khi append xong toàn bộ option.
  window.__armktRefreshPageSelect = function (select) {
    scheduleRefresh(select || document.getElementById(SELECT_ID), 30);
  };

  function start() {
    const root = document.documentElement || document.body;
    if (!root) {
      setTimeout(start, 50);
      return;
    }

    new MutationObserver(scan).observe(root, { childList: true, subtree: true });
    scan();
  }

  start();
})();
