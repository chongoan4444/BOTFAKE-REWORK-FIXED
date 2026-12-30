/* AutoRMKT TâmLAG v2.0.4 - Hiển thị tổng PAGE thực tế cạnh tiêu đề. */
(function () {
  'use strict';

  const observedSelects = new WeakSet();
  let updateTimer = null;

  function getElements() {
    return {
      select: document.getElementById('page_select'),
      count: document.getElementById('page_total_count'),
      // BẢN SỬA 17/09/2026: Badge số PAGE đặt sau Tên hồ sơ Chrome ở Bước 3. BẢN SỬA BỔ SUNG: badge chỉ hiện số, không có dấu ngoặc.
      // Đồng bộ badge ở cả 3 bước, giữ nguyên ID riêng của badge Bước 3.
      resultProfileCounts: document.querySelectorAll('.armkt-result-profile-page-count'),
    };
  }

  function uniquePageCount(select) {
    if (!select || !select.options) return 0;
    const ids = new Set();
    for (const option of Array.from(select.options)) {
      const id = String(option.value || '').trim();
      if (id) ids.add(id);
    }
    return ids.size;
  }

  function hasLoadingOption(select) {
    if (!select || !select.options || !select.options.length) return false;
    return Array.from(select.options).some((option) => {
      const text = String(option.textContent || '').toLocaleLowerCase('vi-VN');
      const value = String(option.value || '').trim();
      return !value && (text.includes('đang tải') || text.includes('loading'));
    });
  }

  function isLoading(select) {
    if (!select) return true;

    // Chỉ cần đã có một PAGE thật là tải xong, kể cả Select2/badge đang cập nhật chậm.
    if (uniquePageCount(select) > 0) return false;

    if (hasLoadingOption(select)) return true;

    // Có option kết quả rỗng như "Không tìm thấy Fanpage" hoặc cảnh báo đăng nhập
    // nghĩa là request đã kết thúc, không tiếp tục hiển thị ĐANG TẢI....
    if (select.options && select.options.length > 0) return false;

    return true;
  }

  /* 2.2.2: chỉ ghi khi chữ thật sự đổi. Trước đây updateNow() luôn ghi lại textContent → MutationObserver(root)
   * của chính file này bắt được → scan() → updateNow() lại → vòng lặp tự kích hàng trăm lần/giây; mỗi vòng
   * bắt trình duyệt tính lại bố cục khung tiện ích (đo: trang bận 93 % khi ô Danh sách khách hàng có 100.000 dòng). */
  function setTextIfChanged(el, text) { if (el && el.textContent !== text) el.textContent = text; }
  function setTitleIfChanged(el, text) { if (el && el.title !== text) el.title = text; }
  function setLoadingClass(el, loading) { if (el && el.classList.contains('is-loading') !== !!loading) el.classList.toggle('is-loading', !!loading); }

  function updateNow(forcedTotal) {
    const { select, count } = getElements();
    const { resultProfileCounts } = getElements();
    if (!select || !count) return;

    const actualTotal = uniquePageCount(select);
    const numericForcedTotal = Number(forcedTotal);
    const total = actualTotal > 0
      ? actualTotal
      : Number.isFinite(numericForcedTotal) && numericForcedTotal > 0
        ? numericForcedTotal
        : 0;

    // BẢN SỬA 17/09/2026:
    // - Bước 1 giữ nguyên cách hiển thị "36 PAGE".
    // - Bước 3 hiển thị cùng số lượng PAGE ngay sau Tên hồ sơ Chrome theo dạng badge "36", không có dấu ngoặc.
    // Hai badge dùng chung nguồn dữ liệu page_select để luôn khớp nhau.
    if (total > 0) {
      setTextIfChanged(count, `${total.toLocaleString('vi-VN')} PAGE`);
      setLoadingClass(count, false);

      resultProfileCounts.forEach((resultProfileCount) => {
        setTextIfChanged(resultProfileCount, `${total.toLocaleString('vi-VN')}`);
        setTitleIfChanged(resultProfileCount, `${total.toLocaleString('vi-VN')} PAGE`);
        setLoadingClass(resultProfileCount, false);
      });
      return;
    }

    const loading = isLoading(select);
    setTextIfChanged(count, loading ? 'ĐANG TẢI...' : '0 PAGE');
    setLoadingClass(count, loading);

    resultProfileCounts.forEach((resultProfileCount) => {
      setTextIfChanged(resultProfileCount, loading ? '...' : '0');
      setTitleIfChanged(resultProfileCount, loading ? 'Đang tải số lượng PAGE' : '0 PAGE');
      setLoadingClass(resultProfileCount, loading);
    });
  }

  function scheduleUpdate(delay, forcedTotal) {
    if (updateTimer !== null) clearTimeout(updateTimer);
    updateTimer = setTimeout(() => {
      updateTimer = null;
      updateNow(forcedTotal);
    }, Number.isFinite(delay) ? Math.max(0, delay) : 60);
  }

  function attach(select) {
    if (!select || observedSelects.has(select)) return;
    observedSelects.add(select);

    const observer = new MutationObserver(() => scheduleUpdate(0));
    observer.observe(select, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['value', 'selected'],
    });
    select.addEventListener('change', () => scheduleUpdate(0), true);
  }

  function scan() {
    const { select } = getElements();
    if (select) attach(select);
    scheduleUpdate(0);
  }

  document.addEventListener('armkt:pages-loaded', function (event) {
    const detailTotal = event && event.detail ? event.detail.total : undefined;

    // Cập nhật ngay khi request kết thúc và kiểm tra lại sau khi Select2 dựng xong.
    updateNow(detailTotal);
    scheduleUpdate(60, detailTotal);
    setTimeout(() => updateNow(detailTotal), 180);
    setTimeout(() => updateNow(detailTotal), 400);
  }, true);

  function start() {
    const root = document.documentElement || document.body;
    if (!root) {
      setTimeout(start, 50);
      return;
    }

    new MutationObserver(scan).observe(root, { childList: true, subtree: true });
    scan();
    setInterval(scan, 500);
  }

  start();
})();
