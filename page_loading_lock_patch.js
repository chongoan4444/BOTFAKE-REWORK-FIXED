/* VERSION 2.3.0: Phối hợp khóa nút theo từng nguyên nhân, không lưu chồng disabled tạm. */
/* =========================================================
 * AutoRMKT TâmLAG v2.0.4 - Khóa toàn bộ nút khi đang tải PAGE
 *
 * Yêu cầu:
 * - Trong lúc "Fanpage gửi đi" còn ĐANG TẢI..., mọi nút trong addon
 *   đều không thể bấm.
 * - Sau khi danh sách PAGE tải xong, các nút trở lại đúng trạng thái
 *   thực tế do logic gốc quản lý; các nút vốn đã disabled vẫn tiếp tục disabled.
 * - Áp dụng cả các nút được tạo/hiện ra sau khi popup đã mở.
 * - Nút ẨN ADDON luôn hoạt động kể cả khi danh sách PAGE đang tải.
 *
 * FIX:
 * - Nếu #page_select đã có PAGE thật thì phải coi là tải xong ngay, không phụ
 *   thuộc nhãn tổng PAGE còn đang hiển thị chậm ở trạng thái ĐANG TẢI....
 * - Không ghi đè thuộc tính disabled của nút. Việc khóa tạm thời dùng CSS,
 *   aria-disabled, tabindex và chặn sự kiện capture để không làm mất trạng thái
 *   enable/disable mà các chức năng gốc cập nhật trong lúc tải PAGE.
 * ========================================================= */
(function () {
  'use strict';

  const MODAL_ID = 'myModalABC';
  const PAGE_SELECT_ID = 'page_select';
  const PAGE_COUNT_ID = 'page_total_count';
  const LOCK_CLASS = 'armkt-page-loading-locked';
  const ALWAYS_ACTIVE_BUTTON_ID = 'armkt_hide_addon_button';
  const savedState = new WeakMap();
  let currentLocked = null;
  let scheduled = null;


  function clean(value) {
    return String(value == null ? '' : value).trim();
  }

  function getModal() {
    return document.getElementById(MODAL_ID);
  }

  function getPageSelect() {
    return document.getElementById(PAGE_SELECT_ID);
  }

  function getPageCount() {
    return document.getElementById(PAGE_COUNT_ID);
  }

  function optionIsLoading(option) {
    if (!option) return false;
    const value = clean(option.value);
    const text = clean(option.textContent).toLocaleLowerCase('vi-VN');
    return !value && (text.includes('đang tải') || text.includes('loading'));
  }

  function realPageOptions(select) {
    if (!select || !select.options) return [];
    return Array.from(select.options).filter(function (option) {
      return clean(option.value).length > 0;
    });
  }

  function pageListIsLoading() {
    const select = getPageSelect();
    const count = getPageCount();

    // Popup chưa dựng xong: coi như vẫn đang tải để nút vừa xuất hiện được khóa ngay.
    if (!select) return true;

    const options = Array.from(select.options || []);

    // PAGE thật đã có trong native select nghĩa là dữ liệu đã tải xong. Đây là
    // nguồn xác định chính xác nhất và phải được ưu tiên hơn badge tổng PAGE,
    // vì badge có thể cập nhật chậm hơn vài nhịp MutationObserver/Select2.
    if (realPageOptions(select).length > 0) return false;

    // Còn placeholder Đang tải Fanpage... thì quá trình tải chưa hoàn tất.
    if (options.some(optionIsLoading)) return true;

    // Có option kết quả nhưng không có PAGE thật, ví dụ "Không tìm thấy Fanpage",
    // "Vui lòng đăng nhập Facebook" hoặc "Không tải được danh sách Fanpage",
    // thì đây vẫn là trạng thái đã kết thúc tải và phải mở lại các nút.
    // 5.2.8: option tạm (vd. "Chọn Fanpage") giữa hai nhịp render KHÔNG phải kết thúc: badge còn ĐANG TẢI thì vẫn coi là đang tải.
    if (options.length > 0) {
      const finished = options.some(function (option) {
        const text = clean(option.textContent).toLocaleLowerCase('vi-VN');
        return /không|vui lòng|lỗi|error|đăng nhập|login|no page/.test(text);
      });
      if (finished) return false;
      const badge = clean(count && count.textContent).toLocaleLowerCase('vi-VN');
      return badge.includes('đang tải') || badge.includes('loading');
    }

    // Trường hợp select đang tạm rỗng giữa hai nhịp render, dùng badge làm tín hiệu phụ.
    const countText = clean(count && count.textContent).toLocaleLowerCase('vi-VN');
    return countText.includes('đang tải') || countText.includes('loading');
  }

  function isAlwaysActiveControl(control) {
    // 2.3.8: công tắc SÁNG | TỐI chỉ đổi màu, luôn bấm được.
    return !!(control && (control.id === ALWAYS_ACTIVE_BUTTON_ID || (control.closest && control.closest('.armkt-theme-switch'))));
  }

  function rememberAndLock(control) {
    if (!control || control.nodeType !== 1 || isAlwaysActiveControl(control)) return;

    if (!savedState.has(control)) {
      savedState.set(control, {
        tabIndexAttr: control.getAttribute('tabindex'),
      });
    }

    // Không gán control.disabled = true. Logic gốc vẫn được quyền cập nhật trạng
    // thái disabled trong lúc tải, sau đó sẽ được giữ đúng khi mở khóa.
    window.__armktButtonLocks.acquire(control, 'page-loading', false);
    // 3.1.9: chỉ ghi khi thật sự đổi. classList.add / remove ghi lại thuộc tính class kể cả khi không đổi gì, mà tệp này lại theo dõi
    // class → tự gọi lại chính mình hàng chục lần mỗi giây.
    if (control.getAttribute('tabindex') !== '-1') control.setAttribute('tabindex', '-1');
    if (!control.classList.contains(LOCK_CLASS)) control.classList.add(LOCK_CLASS);
  }

  function restoreControl(control) {
    if (!control) return;

    const state = savedState.get(control);
    if (state) {
      if (state.tabIndexAttr === null) control.removeAttribute('tabindex');
      else control.setAttribute('tabindex', state.tabIndexAttr);

      savedState.delete(control);
    }

    window.__armktButtonLocks.release(control, 'page-loading');
    // Chỉ gỡ khóa PAGE; các khóa đăng nhập / OUT còn lại tiếp tục giữ nút.
    if (control.classList.contains(LOCK_CLASS)) control.classList.remove(LOCK_CLASS);
  }

  function getAllActionButtons(modal) {
    if (!modal) return [];
    return Array.from(modal.querySelectorAll(
      'button, input[type="button"], input[type="submit"], input[type="reset"], a[href], [role="button"]'
    )).filter(function (control) {
      // Nút ẨN ADDON phải luôn hoạt động, kể cả khi danh sách PAGE đang tải.
      return !isAlwaysActiveControl(control);
    });
  }

  function setControlDisabled(control, disabled) {
    if (!control) return;
    if ('disabled' in control) control.disabled = !!disabled;
    if (disabled) control.setAttribute('aria-disabled', 'true');
    else control.removeAttribute('aria-disabled');
  }


  function updatePageCountFallback(detail) {
    const select = getPageSelect();
    const count = getPageCount();
    if (!select || !count) return;

    const realCount = realPageOptions(select).length;
    const detailTotal = Number(detail && detail.total);
    const total = realCount > 0
      ? realCount
      : Number.isFinite(detailTotal) && detailTotal > 0
        ? detailTotal
        : 0;

    if (total <= 0 && pageListIsLoading()) return;
    const text = total.toLocaleString('vi-VN') + ' PAGE';
    if (count.textContent !== text) count.textContent = text;
    if (count.classList.contains('is-loading')) count.classList.remove('is-loading');
  }

  // 3.7.3: popup tiến trình phủ kín phần thân addon (cả 3 phần) trong lúc tải danh sách PAGE.
  // Không có nút đóng; phần thân được đặt inert để không bấm/gõ/Tab vào được. Thanh tiêu đề
  // (ẨN ADDON) nằm ngoài vùng phủ nên vẫn dùng được như trước.
  const OVERLAY_ID = 'armkt_pages_loading_overlay';
  const SLOW_AFTER_MS = 45000;
  let loadingSince = 0;
  let slowTimer = null;
  // 5.2.6: popup phủ kín chỉ hiện ở LẦN TẢI ĐẦU; các lần tải lại sau (đồng bộ hồ sơ/sản phẩm) chỉ khóa nút + badge ĐANG TẢI,
  // không phủ kín lại → hết cảnh popup hiện – ẩn – hiện.
  let pagesLoadedOnce = false;
  // 5.2.8: chỉ tắt popup khi danh sách PAGE đã có PAGE thật, hoặc đã hết "đang tải" liên tục ≥ 600 ms
  // (sự kiện tải xong đầu tiên có thể đến trước khi danh sách thật được dựng → trước đây tắt rồi bật lại popup).
  const HIDE_STABLE_MS = 600;
  let notLoadingSince = 0;
  // 5.2.8b: lần tải đầu, khi CHƯA có PAGE thật, popup chỉ tắt sau khi đã nhận sự kiện "tải xong" của lượt tải hiện tại
  // và danh sách đứng yên ≥ 1,5 giây (hoặc đứng yên ≥ 8 giây nếu sự kiện không tới) → không còn hiện – ẩn – hiện giữa hai lượt tải.
  const NO_PAGE_STABLE_MS = 1500;
  const NO_EVENT_FALLBACK_MS = 8000;
  let loadedEventSeen = false;
  const OVERLAY_MAX_MS = 30000;
  let overlayCapTimer = null;
  /* 5.7.1: popup hiện DỨT KHOÁT tới khi tải xong. overlayWanted = đang cần hiện; nếu logic gốc vẽ lại phần thân và xóa mất
   * popup, MutationObserver gắn lại NGAY (microtask, trước khi trình duyệt vẽ khung hình) thay vì chờ nhịp kiểm tra 250 ms
   * → hết cảnh popup ẩn/hiện liên tục. Đăng xuất phải đúng liên tục ≥ 1,5 giây mới tắt popup (một nhịp chập chờn không tắt). */
  let overlayWanted = false;
  let loggedOutSince = 0;
  const LOGGED_OUT_STABLE_MS = 1500;
  function keepOverlay() {
    if (!overlayWanted) return;
    const body = getBody();
    if (!body) return;
    const overlay = document.getElementById(OVERLAY_ID);
    if (overlay && overlay.parentNode === body && body.classList.contains('armkt-pages-loading-body')) return;
    ensureOverlay(body);
    body.classList.add('armkt-pages-loading-body');
    if (!body.inert) body.inert = true;
  }
  function loggedInForOverlay() {
    if (facebookLoggedIn()) { loggedOutSince = 0; return true; }
    if (!loggedOutSince) loggedOutSince = Date.now();
    // Popup đang hiện: giữ thêm tối đa 1,5 giây để chắc chắn đã đăng xuất thật; chưa hiện thì không bật khi đang đăng xuất.
    if (overlayWanted && Date.now() - loggedOutSince < LOGGED_OUT_STABLE_MS) { scheduleApply(LOGGED_OUT_STABLE_MS - (Date.now() - loggedOutSince) + 30); return true; }
    return false;
  }
  function facebookLoggedIn() {
    try {
      if (!/(?:^|;\s*)c_user=\d+/.test(String(document.cookie || ''))) return false;
      return !document.querySelector('input[name="pass"], form[action*="/login"], #login_form');
    } catch (_) { return true; }
  }

  function getBody() {
    return document.getElementById('fchat_ai_extension');
  }

  function ensureOverlay(body) {
    let overlay = document.getElementById(OVERLAY_ID);
    if (overlay && overlay.parentNode === body) return overlay;
    if (overlay) overlay.remove();
    overlay = document.createElement('div');
    overlay.id = OVERLAY_ID;
    overlay.className = 'armkt-pages-loading-overlay';
    overlay.setAttribute('role', 'alertdialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-live', 'polite');
    overlay.setAttribute('aria-label', 'Đang tải danh sách PAGE');
    const box = document.createElement('div');
    box.className = 'armkt-pages-loading-box';
    const spinner = document.createElement('div');
    spinner.className = 'armkt-pages-loading-spinner';
    spinner.setAttribute('aria-hidden', 'true');
    const title = document.createElement('div');
    title.className = 'armkt-pages-loading-title';
    title.textContent = 'ĐANG TẢI DANH SÁCH PAGE…';
    const bar = document.createElement('div');
    bar.className = 'armkt-pages-loading-bar';
    bar.setAttribute('aria-hidden', 'true');
    bar.appendChild(document.createElement('span'));
    const note = document.createElement('div');
    note.className = 'armkt-pages-loading-note';
    note.textContent = 'Vui lòng chờ. Tiện ích sẽ mở để thao tác ngay khi tải xong.';
    box.append(spinner, title, bar, note);
    overlay.appendChild(box);
    body.appendChild(overlay);
    return overlay;
  }

  function setSlowNote(overlay, slow) {
    const note = overlay && overlay.querySelector('.armkt-pages-loading-note');
    if (!note) return;
    overlay.classList.toggle('is-slow', !!slow);
    note.textContent = slow
      ? 'Tải lâu hơn bình thường. Kiểm tra mạng và đăng nhập Facebook; nếu vẫn chờ, tải lại trang (F5).'
      : 'Vui lòng chờ. Tiện ích sẽ mở để thao tác ngay khi tải xong.';
  }

  function showLoadingOverlay(show) {
    const body = getBody();
    if (!body) return;
    if (show) {
      overlayWanted = true;
      const overlay = ensureOverlay(body);
      if (!loadingSince) loadingSince = Date.now();
      setSlowNote(overlay, Date.now() - loadingSince >= SLOW_AFTER_MS);
      if (slowTimer === null) {
        slowTimer = setTimeout(function () {
          slowTimer = null;
          if (currentLocked) setSlowNote(document.getElementById(OVERLAY_ID), true);
        }, Math.max(0, SLOW_AFTER_MS - (Date.now() - loadingSince)));
      }
      if (!body.classList.contains('armkt-pages-loading-body')) body.classList.add('armkt-pages-loading-body');
      if (!body.inert) {
        const active = document.activeElement;
        if (active && body.contains(active) && typeof active.blur === 'function') active.blur();
        body.inert = true;
      }
      return;
    }
    overlayWanted = false;
    loadingSince = 0;
    if (slowTimer !== null) { clearTimeout(slowTimer); slowTimer = null; }
    if (body.classList.contains('armkt-pages-loading-body')) body.classList.remove('armkt-pages-loading-body');
    if (body.inert) body.inert = false;
    const overlay = document.getElementById(OVERLAY_ID);
    if (overlay) overlay.remove();
  }

  function applyLockState(force) {
    const modal = getModal();
    if (!modal) return;

    const shouldLock = typeof force === 'boolean' ? force : pageListIsLoading();
    const buttons = getAllActionButtons(modal);

    if (shouldLock) {
      if (!modal.classList.contains('armkt-pages-loading')) modal.classList.add('armkt-pages-loading');
      modal.setAttribute('data-armkt-pages-loading', '1');
      buttons.forEach(rememberAndLock);
      // Chỉ một lượt tải MỚI (đang mở khóa → khóa lại) mới cần chờ sự kiện "tải xong" mới.
      if (currentLocked === false) loadedEventSeen = false;
      notLoadingSince = 0;
      currentLocked = true;
      // 5.4.1: Facebook đang ĐĂNG XUẤT thì không phủ popup (danh sách không thể tải được); popup lần đầu tự tắt sau tối đa 30 giây
      // (nút vẫn khóa + badge ĐANG TẢI tới khi tải xong).
      if (!pagesLoadedOnce && loadingSince && Date.now() - loadingSince >= OVERLAY_MAX_MS) pagesLoadedOnce = true;
      if (!pagesLoadedOnce && loggedInForOverlay()) {
        showLoadingOverlay(true);
        if (overlayCapTimer === null) overlayCapTimer = setTimeout(function () { overlayCapTimer = null; scheduleApply(0); }, OVERLAY_MAX_MS + 50);
      } else if (document.getElementById(OVERLAY_ID)) showLoadingOverlay(false);
    } else {
      if (modal.classList.contains('armkt-pages-loading')) modal.classList.remove('armkt-pages-loading');
      modal.removeAttribute('data-armkt-pages-loading');
      buttons.forEach(restoreControl);
      const hasRealPages = realPageOptions(getPageSelect()).length > 0;
      if (!notLoadingSince) notLoadingSince = Date.now();
      const idleFor = Date.now() - notLoadingSince;
      const needIdle = pagesLoadedOnce ? HIDE_STABLE_MS : loadedEventSeen ? NO_PAGE_STABLE_MS : NO_EVENT_FALLBACK_MS;
      if (hasRealPages || idleFor >= needIdle) {
        showLoadingOverlay(false);
        // 5.4.0: lần tải đầu đã KẾT THÚC (kể cả "Vui lòng đăng nhập" / không có PAGE) thì các lần tải lại sau chỉ khóa nút +
        // badge ĐANG TẢI, không phủ popup nữa → hết cảnh popup "Đang tải danh sách PAGE" hiện liên tục khi Facebook đăng xuất.
        pagesLoadedOnce = true;
      }
      else scheduleApply(needIdle - idleFor + 20);
      if (hasRealPages) pagesLoadedOnce = true;
    }

    currentLocked = shouldLock;
  }

  function scheduleApply(delay) {
    if (scheduled !== null) clearTimeout(scheduled);
    scheduled = setTimeout(function () {
      scheduled = null;
      applyLockState();
    }, Number.isFinite(delay) ? Math.max(0, delay) : 30);
  }

  // Chặn an toàn ở capture phase để các handler gốc không chạy nếu một nút
  // vừa được tạo nhưng MutationObserver chưa kịp gắn class khóa.
  document.addEventListener('click', function (event) {
    const modal = getModal();
    if (!modal || !modal.contains(event.target)) return;
    if (!pageListIsLoading()) return;

    const target = event.target && event.target.closest
      ? event.target.closest('button, input[type="button"], input[type="submit"], input[type="reset"], a[href], [role="button"]')
      : null;
    if (!target || isAlwaysActiveControl(target)) return;

    event.preventDefault();
    event.stopImmediatePropagation();
    event.stopPropagation();
  }, true);

  document.addEventListener('keydown', function (event) {
    if (!event || (event.key !== 'Enter' && event.key !== ' ')) return;
    const modal = getModal();
    if (!modal || !modal.contains(event.target)) return;
    if (!pageListIsLoading()) return;

    const target = event.target && event.target.closest
      ? event.target.closest('button, input[type="button"], input[type="submit"], input[type="reset"], a[href], [role="button"]')
      : null;
    if (!target || isAlwaysActiveControl(target)) return;

    event.preventDefault();
    event.stopImmediatePropagation();
    event.stopPropagation();
  }, true);

  document.addEventListener('armkt:pages-loaded', function (event) {
    // Sự kiện này chỉ được phát khi request danh sách PAGE đã kết thúc.
    // Cập nhật badge dự phòng và mở khóa ngay, sau đó kiểm tra lại vài nhịp
    // để Select2 và các patch khác kịp hoàn tất việc render.
    loadedEventSeen = true;
    updatePageCountFallback(event && event.detail);
    applyLockState();

    setTimeout(function () {
      updatePageCountFallback(event && event.detail);
      applyLockState();
    }, 120);

    setTimeout(function () {
      updatePageCountFallback(event && event.detail);
      applyLockState();
    }, 320);

  }, true);


  function start() {
    const root = document.documentElement || document.body;
    if (!root) {
      setTimeout(start, 50);
      return;
    }

    const observer = new MutationObserver(function () {
      keepOverlay();
      scheduleApply(20);
    });
    observer.observe(root, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      // Không theo dõi disabled để tránh tự tạo vòng lặp và không can thiệp
      // vào trạng thái disabled do các chức năng gốc đang quản lý.
      attributeFilter: ['class', 'value', 'selected'],
    });

    scheduleApply(0);
    setInterval(function () {
      const loading = pageListIsLoading();
      if (loading || currentLocked !== loading) applyLockState(loading);
      else {
        updatePageCountFallback();
        }
    }, 250);
  }

  start();
})();
