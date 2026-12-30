/* VERSION 2.7.6: Scan cursor/snapshot/reload marker use shared extension storage, independent of page quota. */
/* =========================================================
 * BẢN SỬA 2026-10-12: FIX F5 TRONG QUÉT RANDOM — nếu phát hiện marker armkt_random_scan_resume_v1, luồng F5 chung không tự xử lý PAGE như quét thường nữa mà chuyển quyền cho scan_random_remote_command_patch. Addon reset như mới, giữ TÊN HỒ SƠ + CLIENT ID, chọn lại đúng PAGE RANDOM và tự QUÉT RANDOM lại từ đầu.
 * BẢN SỬA 2026-10-12: FIX F5 KHÔNG QUÉT LẠI — khi lượt QUÉT đang chạy bị gián đoạn do người dùng tải lại trang, addon chỉ dùng chính lần tải lại đó để khởi động lại. Sau khi giao diện sẵn sàng, addon RESET NHƯ MỚI tại chỗ, giữ TÊN HỒ SƠ + CLIENT ID, giữ đúng PAGE đang quét, KHÔNG tự window.location.reload() lần thứ hai; sau reset tự chọn lại đúng PAGE và bấm QUÉT mới. Nhờ vậy không còn hiện tượng tải lại 2 lần rồi đứng im không tự động quét.
 * BẢN SỬA 2026-10-12: Nếu lượt QUÉT đang chạy bị gián đoạn do F5/tải lại trang, không giữ dữ liệu cũ và không hiện QUÉT TIẾP nữa. Addon tự RESET NHƯ ADDON MỚI bằng cùng cơ chế của QUÉT RANDOM, giữ lại TÊN HỒ SƠ + CLIENT ID kỹ thuật tối thiểu, xóa toàn bộ storage/cache/runtime cũ rồi tự tải lại trang một lần để giao diện trở về trạng thái sạch.
 * BẢN SỬA 2026-10-12: Snapshot lượt quét chỉ được khôi phục khi PAGE hiện tại vẫn đúng PAGE snapshot và không có lượt QUÉT mới đang chạy; callback chrome.storage trả muộn không được ghi danh sách cũ vào PAGE mới.
 * BẢN SỬA 2026-10-12: Đồng bộ scanned_count thực tế khi #coutInbox/#list_customer thay đổi trong lúc ĐANG QUÉT để background có dữ liệu mới gửi PHP; không thay đổi logic quét gốc.
 * BẢN SỬA v2.0.4: Xóa hoàn toàn giao diện XEM LẠI CHƯA GỬI ĐÃ LƯU và các luồng lưu lịch sử cục bộ liên quan để giảm dung lượng/tác vụ nền; không thay đổi danh sách Chưa gửi ở Bước 3 hoặc đồng bộ khách chưa gửi lên PHP.
 * AutoRMKT TâmLAG v2.0.4 - Gộp QUÉT / DỪNG / QUÉT TIẾP
 *
 * Mục tiêu:
 * - Giao diện chỉ hiển thị một nút điều khiển quét duy nhất.
 * - Trạng thái ban đầu: QUÉT.
 * - Khi đang quét: nút đổi thành DỪNG và vẫn dừng đúng luồng quét gốc.
 * - Khi đã dừng: nút đổi thành QUÉT TIẾP và vẫn tiếp tục đúng dữ liệu cũ.
 * - Khi quét hoàn tất tự nhiên: nút tự trở về QUÉT.
 * - BẢN SỬA 2026-08-22: Khi đang quét, hiển thị "Đang quét: xx giờ xx phút xx giây" ngay trên Danh sách khách hàng; thời gian lấy từ runtime quét độc lập trong background để đồng bộ với PHP.
 * - BẢN SỬA 2026-08-22: Nếu tải lại/điều hướng trang trong lúc đang QUÉT, tự coi như DỪNG tại đúng thời điểm rời trang; khi addon mở lại sẽ hiện QUÉT TIẾP nếu còn next_url, giữ danh sách đã quét và đồng hồ tiếp tục cộng khi bấm QUÉT TIẾP.
 * - BẢN SỬA 2026-08-22: Khi mở lại addon sau đúng trường hợp quét bị ngắt bởi F5/tải lại trang, hiện popup cảnh báo một lần để nhắc bấm QUÉT TIẾP; không hiện popup nếu người dùng chủ động bấm DỪNG.
 * - BẢN SỬA 2026-08-22: Khi DỪNG/QUÉT TIẾP, đồng hồ đổi nhãn thành "Đang dừng: xx giờ xx phút xx giây" và thời gian đứng yên; khi bấm QUÉT TIẾP đổi lại "Đang quét" và tiếp tục cộng từ thời gian đã dừng. Màu trạng thái đồng bộ Bước 3: đang quét xanh, đang dừng đỏ.
 * - BẢN SỬA 2026-08-22: QUÉT TIẾP chỉ thuộc PAGE đang quét dở. Nếu đang dừng PAGE cũ rồi người dùng chọn PAGE khác, tự bỏ phiên quét dở/con trỏ next_url cũ, reset đồng hồ + danh sách quét và đưa nút về QUÉT để PAGE mới được xử lý như lượt quét mới.
 * - BẢN SỬA 2026-08-22: Giữ một snapshot TẠM của Danh sách khách hàng cho đúng lượt quét đang dở. Khi F5/tải lại nhiều lần trên cùng PAGE, addon tự khôi phục lại danh sách trước khi cho QUÉT TIẾP; snapshot bị xóa khi quét xong hoặc chuyển sang PAGE mới, không khôi phục chức năng lịch sử XEM LẠI CHƯA GỬI ĐÃ LƯU.
 * - BẢN SỬA 2026-08-22: Cảnh báo "LƯỢT QUÉT VỪA BỊ DỪNG DO TẢI LẠI TRANG" tiếp tục hiển thị ở MỖI LẦN tải lại khi lượt quét vẫn đang dừng chờ QUÉT TIẾP; chỉ xóa dấu cảnh báo khi người dùng QUÉT TIẾP, chủ động DỪNG ở một lượt quét đang chạy, đổi PAGE hoặc quét kết thúc.
 * - BẢN SỬA 2026-08-27: Khi đang QUÉT, khóa toàn bộ nút khác để tránh thao tác nhầm; chỉ nút gộp DỪNG vẫn hoạt động. Khi dừng hoặc quét xong, các nút được khôi phục đúng trạng thái trước đó.
 *
 * Nguyên tắc an toàn:
 * - Không sửa hoặc thay thế logic quét trong js/script.js.
 * - Ba nút gốc vẫn được giữ trong DOM nhưng ẩn khỏi giao diện.
 * - Nút mới chỉ chuyển tiếp thao tác đến đúng nút gốc theo trạng thái.
 * - Mọi patch đang nghe click trên #search_customer,
 *   #fchat_ai_stop_scan và #continue_search_customer vẫn hoạt động nguyên vẹn.
 * ========================================================= */
(function () {
  'use strict';

  const UNIFIED_BUTTON_ID = 'armkt_unified_scan_button';
  const SEARCH_BUTTON_ID = 'search_customer';
  const STOP_BUTTON_ID = 'fchat_ai_stop_scan';
  const CONTINUE_BUTTON_ID = 'continue_search_customer';
  const SCAN_FLAG_ID = 'fchat_ai_scan';
  const ACTION_SCAN_RUNTIME_SET = 'ARMKT_BG_SCAN_RUNTIME_SET_V1';
  const RELOAD_PAUSE_MARKER_KEY = 'armkt_scan_reload_pause_v1';
  const ACTIVE_SCAN_SNAPSHOT_KEY = 'armkt_active_scan_snapshot_v1';
  const RANDOM_SCAN_RESUME_KEY = 'armkt_random_scan_resume_v1';

  function readRandomScanResumeMarker() {
    try {
      const raw = localStorage.getItem(RANDOM_SCAN_RESUME_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      const pageId = String(data && data.page_id || '').replace(/\D+/g, '');
      const startedAt = Math.max(0, Number(data && data.started_at) || 0);
      if (!pageId || !startedAt || Date.now() - startedAt > 2 * 60 * 60 * 1000) return null;
      return { pageId: pageId, commandId: String(data && data.command_id || ''), startedAt: startedAt };
    } catch (_) { return null; }
  }

  const attachedButtons = new WeakSet();
  const observedElements = new WeakSet();
  let currentState = 'idle';
  let lastActionAt = 0;
  let syncTimer = null;
  let forcedState = null;
  let forcedStateAt = 0;
  let lastReportedState = '';
  let lastReportedScannedCount = -1;
  let lastReportedAt = 0;
  let scanElapsedBaseMs = 0;
  let scanElapsedRunStartedAt = 0;
  let scanElapsedTimer = null;
  let reloadRestorePending = false;
  let reloadInterruptedWarningShown = false;
  let reloadFactoryResetInProgress = false;
  let suppressReloadPauseMarker = false;
  let lastSnapshotSignature = '';
  let lastSnapshotSavedAt = 0;

  function formatScanElapsedTime(valueMs) {
    const totalSeconds = Math.max(0, Math.floor((Number(valueMs) || 0) / 1000));
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    /* 2.2.1: dạng xx:xx:xx — thẻ quét (notice_cards_mau2.js) đọc được cả dạng này lẫn dạng cũ */
    return String(hours).padStart(2, '0') + ':' + String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0');
  }

  function getLocalScanElapsedMs() {
    let elapsed = Math.max(0, Number(scanElapsedBaseMs) || 0);
    if (currentState === 'scanning' && scanElapsedRunStartedAt > 0) {
      elapsed += Math.max(0, Date.now() - scanElapsedRunStartedAt);
    }
    return elapsed;
  }

  function renderScanElapsedTime() {
    const row = byId('armkt_scan_elapsed_row');
    const status = byId('armkt_scan_elapsed_status');
    const value = byId('armkt_scan_elapsed_time');
    if (!row || !value) return;

    // Hiển thị đồng hồ ở cả lúc đang QUÉT và lúc đã DỪNG/đang chờ QUÉT TIẾP.
    // - scanning: nhãn "Đang quét", màu xanh như Đang chạy ở Bước 3.
    // - paused: nhãn "Đang dừng", màu đỏ như Đang dừng ở Bước 3; thời gian đứng yên.
    // Khi QUÉT TIẾP, nhãn tự đổi lại Đang quét và thời gian tiếp tục cộng.
    // Chỉ ẩn khi trạng thái trở về idle (chưa có lượt quét hoặc lượt quét đã kết thúc).
    const hasScanSession = currentState === 'scanning' || currentState === 'paused';
    setClassIf(row, 'd-none', !hasScanSession);
    if (row.style.display !== (hasScanSession ? '' : 'none')) row.style.display = hasScanSession ? '' : 'none';

    if (!hasScanSession) return;
    if (status) {
      const isPaused = currentState === 'paused';
      setTextIfChanged(status, isPaused ? 'Đang dừng' : 'Đang quét');
      setClassIf(status, 'armkt-scan-status-stopped', isPaused);
      setClassIf(status, 'armkt-scan-status-running', !isPaused);
    }
    setTextIfChanged(value, formatScanElapsedTime(getLocalScanElapsedMs()));
  }

  function syncScanElapsedRuntime(runtime) {
    if (!runtime || typeof runtime !== 'object') return;
    scanElapsedBaseMs = Math.max(0, Number(runtime.elapsedMs) || 0);
    scanElapsedRunStartedAt = Math.max(0, Number(runtime.runStartedAt) || 0);
    renderScanElapsedTime();
  }

  function ensureScanElapsedTimer() {
    if (scanElapsedTimer !== null) return;
    scanElapsedTimer = window.setInterval(renderScanElapsedTime, 250);
  }


  function selectedPageInfo() {
    const select = byId('page_select');
    if (!select) return { pageId: '', pageName: '' };
    const option = select.options && select.selectedIndex >= 0 ? select.options[select.selectedIndex] : null;
    const rawValue = String(select.value || (option && option.value) || '');
    const rawText = String((option && option.textContent) || '').trim();
    const valueId = (rawValue.match(/\d{5,}/) || [])[0] || '';
    const textId = (rawText.match(/\d{5,}/) || [])[0] || '';
    const pageId = valueId || textId;
    const pageName = rawText
      .replace(new RegExp('^\\s*' + (pageId || '') + '\s*[-–—:]?\s*'), '')
      .trim();
    return { pageId: pageId, pageName: pageName || rawText };
  }


  /*
   * Đếm đúng số khách đã quét trong Bước 1.
   * - #coutInbox là bộ đếm gốc được logic quét cập nhật liên tục.
   * - #list_customer là dữ liệu thực tế và được dùng làm phương án dự phòng.
   * Lấy số lớn hơn để tránh thời điểm một trong hai phần tử chưa kịp đồng bộ DOM.
   */
  let scannedCountCacheValue = null;
  let scannedCountCache = 0;
  function getScannedCustomerCount() {
    let badgeCount = 0;
    const badge = byId('coutInbox');
    if (badge) {
      const digits = String(badge.textContent || '').replace(/\D+/g, '');
      badgeCount = digits ? Math.max(0, Number(digits) || 0) : 0;
    }

    let listCount = 0;
    const textarea = byId('list_customer');
    if (textarea) {
      /* 2.2.2: đếm lại chỉ khi danh sách đổi (100.000 dòng tách lại mỗi lần ~10 ms). */
      const listValue = String(textarea.value || '');
      if (listValue !== scannedCountCacheValue) {
        scannedCountCacheValue = listValue;
        scannedCountCache = listValue
          .replace(/\r\n?/g, '\n')
          .split('\n')
          .reduce(function (count, line) {
            return String(line || '').trim() ? count + 1 : count;
          }, 0);
      }
      listCount = scannedCountCache;
    }

    return Math.max(badgeCount, listCount);
  }

  function reportScanRuntime(state, force) {
    const normalized = state === 'scanning' ? 'scanning' : (state === 'paused' ? 'paused' : 'idle');
    /* Vừa bấm QUÉT, còn hỏi máy chủ thì chưa tính là đang quét: không báo, để Lịch sử không có dòng DỪNG TAY 0 khách. */
    if (normalized === 'scanning' && String((byId(SCAN_FLAG_ID) || {}).value || '') !== '1') return;
    if (normalized !== 'scanning' && heldElsewhere()) return;
    const scannedCount = normalized === 'scanning' || normalized === 'paused'
      ? getScannedCustomerCount()
      : 0;
    const nowMs = Date.now();
    const sameState = normalized === lastReportedState;
    const countChanged = scannedCount !== lastReportedScannedCount;

    /*
     * Chỉ đồng bộ số đếm nội bộ sang service worker để heartbeat 60 giây kế tiếp
     * có scanned_count mới nhất. Thao tác này không gửi request trực tiếp tới PHP.
     * Giới hạn tần suất đồng bộ DOM để không phát sinh quá nhiều message nội bộ.
     */
    if (!force && sameState) {
      if (countChanged && nowMs - lastReportedAt < 2000) return;
      if (!countChanged && nowMs - lastReportedAt < 25000) return;
    }

    lastReportedState = normalized;
    lastReportedScannedCount = scannedCount;
    lastReportedAt = nowMs;
    const page = selectedPageInfo();
    try {
      chrome.runtime.sendMessage({
        action: ACTION_SCAN_RUNTIME_SET,
        status: normalized,
        pageId: page.pageId,
        pageName: page.pageName,
        scannedCount: scannedCount
      }, function (response) {
        // Đọc lastError để Chrome không in cảnh báo khi service worker vừa ngủ.
        if (chrome.runtime.lastError) return;
        if (response && response.ok && response.scanRuntime) syncScanElapsedRuntime(response.scanRuntime);
      });
    } catch (_) {
      // Không làm ảnh hưởng luồng quét gốc nếu background đang khởi động lại.
    }
  }

  function byId(id) {
    return document.getElementById(id);
  }


  function readNextUrlData() {
    try {
      const parsed = window.__armktScanStateStore
        ? window.__armktScanStateStore.get('next_url') : window.__armktScanCheckpointFallback;
      return parsed && parsed.page_id && (parsed.before_call || (parsed.retry_start===true && parsed.before_call==null)) ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  /*
   * Snapshot TẠM cho đúng lượt quét đang dở.
   * Đây KHÔNG phải lịch sử \"XEM LẠI CHƯA GỬI ĐÃ LƯU\": chỉ giữ đúng một bản
   * của textarea Bước 1 để F5 nhiều lần không làm mất danh sách đang quét.
   */
  function readActiveScanSnapshot() {
    try {
      if(window.__armktScanStateStore)return window.__armktScanStateStore.get(ACTIVE_SCAN_SNAPSHOT_KEY);
      const raw = localStorage.getItem(ACTIVE_SCAN_SNAPSHOT_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || Number(data.version) !== 1) return null;
      return data;
    } catch (_) {
      return null;
    }
  }

  /* 3.2.4: thẻ Facebook khác của hồ sơ này đang giữ lượt quét → thẻ này không đụng bản lưu và trạng thái quét dùng chung. */
  function heldElsewhere() { return window.ArmktScanRecovery?.heldElsewhere?.() === true; }

  /* Chỉ xóa khi thẻ này đang có bản lưu: thẻ đứng yên không xóa mất bản lưu của thẻ đang quét. */
  function removeStored(key) {
    const store = window.__armktScanStateStore;
    if (store.get(key) != null && !heldElsewhere()) store.remove(key);
  }

  function clearActiveScanSnapshot() {
    if(window.__armktScanStateStore){removeStored(ACTIVE_SCAN_SNAPSHOT_KEY);lastSnapshotSignature='';lastSnapshotSavedAt=0;return;}
    try { localStorage.removeItem(ACTIVE_SCAN_SNAPSHOT_KEY); } catch (_) {}
    try {
      if (chrome && chrome.storage && chrome.storage.local) {
        chrome.storage.local.remove([ACTIVE_SCAN_SNAPSHOT_KEY], function () {
          try { void chrome.runtime.lastError; } catch (_) {}
        });
      }
    } catch (_) {}
    lastSnapshotSignature = '';
    lastSnapshotSavedAt = 0;
  }

  function scanLines(text) {
    return String(text || '').split(/\r?\n/).map(function (line) { return line.trim(); }).filter(Boolean);
  }

  function lineKey(line) { return String(line == null ? '' : line).split('|')[0].trim(); }

  /* Khách trong bản lưu, trừ khách đã giao cho chiến dịch (GỬI NGAY lúc đang dừng quét): F5 / QUÉT TIẾP không đưa lại để khỏi nhận tin lần hai. */
  function savedScanLines(saved) {
    const given = new Set(saved.given || []);
    return scanLines(saved.listText).filter(function (line) { return !given.has(lineKey(line)); });
  }

  /* 3.2.4: bản lưu dùng được để quét tiếp: danh sách và điểm quét chụp cùng lúc (cursor), đúng PAGE, đúng lượt quét của điểm dừng mới nhất.
   * next_url ghi mỗi phần còn danh sách ghi thưa hơn, nên quét tiếp từ next_url sau khi bị tắt ngang là sót khách. Không khớp → null. */
  function resumableSnapshot(pageId) {
    const saved = readActiveScanSnapshot(), latest = readNextUrlData(), at = saved && saved.cursor;
    const page = String(pageId || '').replace(/\D+/g, '');
    if (!page || !latest || !at || !at.before_call) return null;
    if ([saved.pageId, at.page_id, latest.page_id].some(function (id) { return String(id || '') !== page; })) return null;
    if (String(at.qbs && at.qbs.startedMs || '') !== String(latest.qbs && latest.qbs.startedMs || '')) return null;
    const lines = scanLines(saved.listText).length;
    return lines > 0 && lines >= Math.max(0, Number(saved.scannedCount) || 0) ? saved : null;
  }

  window.__armktScanResume = {
    /* Số khách sẽ được giữ khi quét tiếp; null = phải quét lại từ đầu. */
    count: function (pageId) { const saved = resumableSnapshot(pageId); return saved ? savedScanLines(saved).length : null; },
    /* Đưa danh sách + điểm quét đã lưu trở lại để bấm QUÉT TIẾP. */
    apply: function (pageId) {
      const saved = resumableSnapshot(pageId), page = String(pageId || '').replace(/\D+/g, '');
      if (!saved || typeof window.__armktResetNativeScanStateForNewPage !== 'function') return null;
      const kept = savedScanLines(saved).length;
      window.__armktResetNativeScanStateForNewPage(page);
      if (kept && (!applyActiveScanSnapshot(saved, page) || scanLines((byId('list_customer') || {}).value).length !== kept)) return null;
      window.__armktScanStateStore.set('next_url', saved.cursor);
      return kept;
    },
    /* Thôi tự khôi phục: nút thành QUÉT TIẾP, danh sách giữ nguyên. */
    pause: function (pageId) {
      const saved = resumableSnapshot(pageId);
      if (!saved || heldElsewhere()) return null;
      window.__armktScanStateStore.set(RELOAD_PAUSE_MARKER_KEY, {
        version: 1, state: 'paused', pageId: String(saved.pageId), pageName: saved.pageName || '',
        scannedCount: Math.max(0, Number(saved.scannedCount) || 0), pauseAt: saved.updatedAt, updatedAt: saved.updatedAt
      });
      restorePausedAfterReloadIfNeeded();
      return savedScanLines(saved).length;
    }
  };

  // back = true: chiến dịch đã hủy, khách chưa gửi trở lại danh sách.
  window.__armktScanListGiven = function (customers, back) {
    const store = window.__armktScanStateStore, saved = readActiveScanSnapshot();
    if (!store || !saved || !Array.isArray(customers) || String(saved.pageId || '') !== String(selectedPageInfo().pageId || '')) return;
    const given = new Set(saved.given || []);
    customers.forEach(function (item) {
      const key = lineKey(item && item.raw != null ? item.raw : item);
      if (back) given.delete(key); else if (key) given.add(key);
    });
    store.set(ACTIVE_SCAN_SNAPSHOT_KEY, Object.assign({}, saved, { given: Array.from(given) }));
  };

  function writeActiveScanSnapshot(force) {
    try {
      if (window.__armktAutoScanListResetGuard && window.__armktAutoScanListResetGuard.active) return false;
      if (heldElsewhere()) return false;
      const page = selectedPageInfo();
      const nextData = readNextUrlData();
      const pageId = String(page.pageId || (nextData && nextData.page_id) || '').replace(/\D+/g, '');
      if (!pageId) return false;

      const list = byId('list_customer');
      const text = list ? String(list.value || '') : '';
      const count = getScannedCustomerCount();
      const existing = readActiveScanSnapshot();

      // Sau F5 DOM có thể vừa dựng lại và textarea đang rỗng. Tuyệt đối không lấy
      // giá trị rỗng đó ghi đè snapshot không rỗng của cùng PAGE.
      if (!text.trim() && existing && String(existing.pageId || '') === pageId && String(existing.listText || '').trim()) {
        return false;
      }
      if (!text.trim() && count <= 0) return false;

      // Đang dừng quét mà ô danh sách bị thay bằng khách khác (LẤY KHÁCH TỪ SERVER): giữ bản lưu khách đã quét, QUÉT TIẾP sẽ đưa lại.
      if (currentState === 'paused' && existing && String(existing.pageId || '') === pageId && String(existing.listText || '').trim()) {
        const saved = scanLines(existing.listText), shown = scanLines(text);
        const savedSet = new Set(saved), shownSet = new Set(shown);
        if (shown.some(function (line) { return !savedSet.has(line); }) && saved.some(function (line) { return !shownSet.has(line); })) {
          if (existing.replaced !== true && window.__armktScanStateStore) window.__armktScanStateStore.set(ACTIVE_SCAN_SNAPSHOT_KEY, Object.assign({}, existing, { replaced: true }));
          return false;
        }
      }

      const signature = pageId + '|' + text.length + '|' + count + '|' + text.slice(-120);
      const now = Date.now();
      if (!force && signature === lastSnapshotSignature && now - lastSnapshotSavedAt < 5000) return false;
      if (!force && now - lastSnapshotSavedAt < 900) return false;

      const payload = {
        version: 1,
        pageId: pageId,
        pageName: page.pageName || '',
        listText: text,
        scannedCount: count,
        given: existing && String(existing.pageId || '') === pageId && existing.given || [],
        cursor: nextData && String(nextData.page_id) === pageId ? nextData : null,
        updatedAt: now
      };
      let savedSomewhere = false;
      try {
        if(window.__armktScanStateStore){window.__armktScanStateStore.set(ACTIVE_SCAN_SNAPSHOT_KEY,payload);savedSomewhere=true;}
      } catch (_) {
        // Danh sách rất lớn có thể vượt quota localStorage. Bản sao chrome.storage.local
        // bên dưới vẫn được dùng làm dự phòng và extension đã có unlimitedStorage.
      }
      try {
        if (!window.__armktScanStateStore && chrome && chrome.storage && chrome.storage.local) {
          chrome.storage.local.set({ [ACTIVE_SCAN_SNAPSHOT_KEY]: payload }, function () {
            try { void chrome.runtime.lastError; } catch (_) {}
          });
          savedSomewhere = true;
        }
      } catch (_) {}
      if (savedSomewhere) {
        lastSnapshotSignature = signature;
        lastSnapshotSavedAt = now;
      }
      return savedSomewhere;
    } catch (_) {
      return false;
    }
  }

  function applyActiveScanSnapshot(snapshot, expectedPageId) {
    try {
      if (!snapshot || Number(snapshot.version) !== 1) return false;
      if (window.__armktAutoScanListResetGuard && window.__armktAutoScanListResetGuard.active) return false;
      const scanFlag = byId(SCAN_FLAG_ID);
      if (String(scanFlag && scanFlag.value || '') === '1') return false;
      const wanted = String(expectedPageId || '').replace(/\D+/g, '');
      const savedPageId = String(snapshot.pageId || '').replace(/\D+/g, '');
      const currentPageId = String(selectedPageInfo().pageId || '').replace(/\D+/g, '');
      if (!wanted || !savedPageId || wanted !== savedPageId || currentPageId !== wanted) return false;

      const sent = (snapshot.given || []).length > 0;
      const text = sent ? savedScanLines(snapshot).join('\n') : String(snapshot.listText || '');
      if (!text.trim()) return false;

      const list = byId('list_customer');
      if (!list) return false;

      const currentText = String(list.value || '');
      if (currentText.trim() && currentText.length >= text.length) return true;

      list.value = text;
      try { list.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
      try { list.dispatchEvent(new Event('change', { bubbles: true })); } catch (_) {}

      const savedCount = Math.max(0, Number(snapshot.scannedCount) || 0);
      const lineCount = text.replace(/\r\n?/g, '\n').split('\n').reduce(function (n, line) {
        return String(line || '').trim() ? n + 1 : n;
      }, 0);
      const finalCount = sent ? lineCount : Math.max(savedCount, lineCount);
      const count = byId('coutInbox');
      if (count) count.textContent = String(finalCount);

      lastSnapshotSignature = savedPageId + '|' + text.length + '|' + finalCount + '|' + text.slice(-120);
      lastSnapshotSavedAt = Math.max(0, Number(snapshot.updatedAt) || Date.now());
      return true;
    } catch (_) {
      return false;
    }
  }

  function restoreActiveScanSnapshotFromChrome(expectedPageId) {
    const store=window.__armktScanStateStore;
    if(store){
      const generation=window.__armktScanOutcome&&window.__armktScanOutcome.generation;
      store.ready.then(()=>{
        if(generation!==(window.__armktScanOutcome&&window.__armktScanOutcome.generation))return;
        if(applyActiveScanSnapshot(store.get(ACTIVE_SCAN_SNAPSHOT_KEY),expectedPageId)){renderScanElapsedTime();reportScanRuntime(currentState,true);}
      });return;
    }
    try {
      if (!chrome || !chrome.storage || !chrome.storage.local) return;
      chrome.storage.local.get([ACTIVE_SCAN_SNAPSHOT_KEY], function (data) {
        if (chrome.runtime && chrome.runtime.lastError) return;
        const snapshot = data && data[ACTIVE_SCAN_SNAPSHOT_KEY];
        if (applyActiveScanSnapshot(snapshot, expectedPageId)) {
          renderScanElapsedTime();
          reportScanRuntime(currentState, true);
        }
      });
    } catch (_) {}
  }

  function restoreActiveScanSnapshot(expectedPageId) {
    const snapshot = readActiveScanSnapshot();
    if (applyActiveScanSnapshot(snapshot, expectedPageId)) return true;

    // localStorage có thể không chứa được danh sách rất lớn; thử bản sao duy nhất
    // trong chrome.storage.local. Hàm này bất đồng bộ nhưng vẫn khôi phục ngay sau khi DOM sẵn sàng.
    restoreActiveScanSnapshotFromChrome(expectedPageId);
    return false;
  }

  function readReloadPauseMarker() {
    try {
      if(window.__armktScanStateStore)return window.__armktScanStateStore.get(RELOAD_PAUSE_MARKER_KEY);
      const raw = localStorage.getItem(RELOAD_PAUSE_MARKER_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || Number(data.version) !== 1) return null;
      return data;
    } catch (_) {
      return null;
    }
  }

  function writeReloadPauseMarker(state, pauseAt) {
    if (heldElsewhere()) return;
    try {
      const page = selectedPageInfo();
      const marker = {
        version: 1,
        state: state === 'scanning' ? 'scanning' : 'paused',
        pageId: page.pageId,
        pageName: page.pageName,
        scannedCount: getScannedCustomerCount(),
        pauseAt: Math.max(0, Number(pauseAt) || 0),
        updatedAt: Date.now()
      };
      if(window.__armktScanStateStore)window.__armktScanStateStore.set(RELOAD_PAUSE_MARKER_KEY,marker);
    } catch (_) {}
  }

  function clearReloadPauseMarker() {
    if(window.__armktScanStateStore){removeStored(RELOAD_PAUSE_MARKER_KEY);return;}
    try { localStorage.removeItem(RELOAD_PAUSE_MARKER_KEY); } catch (_) {}
  }

  function pausedSessionPageId() {
    const marker = readReloadPauseMarker();
    const nextData = readNextUrlData();
    const markerId = String(marker && marker.pageId || '').replace(/\D+/g, '');
    const nextId = String(nextData && nextData.page_id || '').replace(/\D+/g, '');
    // 2.2.4 (Demo): ưu tiên PAGE của điểm quét dở (next_url) — marker bị renderState('paused') ghi lại
    // mỗi 300 ms theo PAGE đang hiện ở ô chọn, nên khi ô chọn tự đổi (dán ID PAGE khác) marker đã mang ID mới.
    return nextId || markerId;
  }

  function resetNativeScanControlsForNewPage() {
    const scanFlag = byId(SCAN_FLAG_ID);
    const searchButton = byId(SEARCH_BUTTON_ID);
    const stopButton = byId(STOP_BUTTON_ID);
    const continueButton = byId(CONTINUE_BUTTON_ID);

    if (scanFlag) {
      try { scanFlag.value = '0'; } catch (_) {}
    }
    if (searchButton) {
      searchButton.classList.remove('d-none');
      const spinner = searchButton.querySelector('.fchat_ai_loading_send');
      if (spinner) spinner.classList.add('d-none');
    }
    if (stopButton) stopButton.classList.add('d-none');
    if (continueButton) {
      continueButton.classList.add('d-none');
      const spinner = continueButton.querySelector('.fchat_ai_loading_send');
      if (spinner) spinner.classList.add('d-none');
    }
  }

  function resetScanDisplayForNewPage() {
    const list = byId('list_customer');
    const count = byId('coutInbox');
    if (list) {
      try { list.value = ''; } catch (_) {}
      try { list.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
      try { list.dispatchEvent(new Event('change', { bubbles: true })); } catch (_) {}
    }
    if (count) count.textContent = '0';
  }

  function closeReloadInterruptedWarningPopup() {
    try {
      const overlay = document.getElementById('armkt_scan_reload_warning_overlay');
      if (overlay) overlay.remove();
    } catch (_) {}
  }

  function abandonPausedScanForDifferentPage(newPageId, allowEmpty) {
    const nextPageId = String(newPageId || '').replace(/\D+/g, '');
    if (!nextPageId && !allowEmpty) return false;

    // Chỉ reset khi đang có một phiên quét dở/QUÉT TIẾP và PAGE mới thực sự khác PAGE đó.
    const oldPageId = pausedSessionPageId();
    const hasPausedSession = currentState === 'paused' || !!readReloadPauseMarker() || !!readNextUrlData();
    if (!hasPausedSession || !oldPageId || oldPageId === nextPageId) return false;

    try { if(window.__armktScanStateStore)window.__armktScanStateStore.remove('next_url');window.__armktScanCheckpointFallback=null;localStorage.removeItem('next_url'); } catch (_) {}
    clearReloadPauseMarker();
    clearActiveScanSnapshot();
    reloadRestorePending = false;
    reloadInterruptedWarningShown = false;
    closeReloadInterruptedWarningPopup();

    scanElapsedBaseMs = 0;
    scanElapsedRunStartedAt = 0;
    lastReportedState = '';
    lastReportedScannedCount = -1;
    lastReportedAt = 0;
    forcedState = 'idle';
    forcedStateAt = Date.now();

    resetNativeScanControlsForNewPage();
    resetScanDisplayForNewPage();
    byId('armkt_scan_progress')?.remove(); // lượt dở đã bỏ → không mời QUÉT TIẾP nữa
    renderState('idle');
    reportScanRuntime('idle', true);
    scheduleSync(0);
    scheduleSync(120);
    return true;
  }

  function reportPausedForUnload(pauseAt) {
    const page = selectedPageInfo();
    try {
      chrome.runtime.sendMessage({
        action: ACTION_SCAN_RUNTIME_SET,
        status: 'paused',
        pageId: page.pageId,
        pageName: page.pageName,
        scannedCount: getScannedCustomerCount(),
        pauseAt: Math.max(0, Number(pauseAt) || Date.now()),
        source: 'page_unload'
      }, function () {
        try { void chrome.runtime.lastError; } catch (_) {}
      });
    } catch (_) {}
  }

  function markReloadAsPaused() {
    if (suppressReloadPauseMarker) return;
    if (currentState !== 'scanning') return;
    // localStorage là đồng bộ nên chốt snapshot ngay trước khi trang bị hủy.
    writeActiveScanSnapshot(true);
    const pauseAt = Date.now();
    writeReloadPauseMarker('scanning', pauseAt);
    reportPausedForUnload(pauseAt);
  }

  function resetAddonLikeNewAfterReloadInterruption() {
    if (reloadFactoryResetInProgress) return;
    reloadFactoryResetInProgress = true;
    suppressReloadPauseMarker = true;
    reloadRestorePending = false;

    // Nếu đây là QUÉT RANDOM bị F5 thì không dùng PAGE đang hiển thị sau reload
    // (có thể đã trở về PAGE mặc định). Giao toàn bộ việc reset + chọn đúng PAGE RANDOM
    // + tự bấm QUÉT cho patch QUÉT RANDOM bằng marker bền vững.
    const randomResumeMarker = readRandomScanResumeMarker();
    if (randomResumeMarker && randomResumeMarker.pageId) {
      clearReloadPauseMarker();
      clearActiveScanSnapshot();
      currentState = 'idle';
      forcedState = 'idle';
      forcedStateAt = Date.now();
      try { renderState('idle'); } catch (_) {}

      (async function () {
        const waitStartedAt = Date.now();
        while (typeof window.__armktResumeInterruptedRandomScan !== 'function' && Date.now() - waitStartedAt < 20000) {
          await new Promise(function (resolve) { setTimeout(resolve, 80); });
        }
        try {
          if (typeof window.__armktResumeInterruptedRandomScan === 'function') {
            await window.__armktResumeInterruptedRandomScan();
          }
        } catch (_) {
        } finally {
          reloadFactoryResetInProgress = false;
          suppressReloadPauseMarker = false;
        }
      })();
      return;
    }

    // Ghi nhớ PAGE đang quét TRƯỚC KHI reset. Sau reset sẽ chọn lại đúng PAGE này
    // và bắt đầu một lượt QUÉT MỚI hoàn toàn, không dùng next_url/snapshot cũ.
    const interruptedPage = selectedPageInfo();
    const interruptedPageId = String(interruptedPage && interruptedPage.pageId || '').replace(/\D+/g, '');

    // Xóa ngay dấu QUÉT DỞ để chính lần tải lại hiện tại không bị xử lý lặp.
    clearReloadPauseMarker();
    clearActiveScanSnapshot();

    currentState = 'idle';
    forcedState = 'idle';
    forcedStateAt = Date.now();
    try { renderState('idle'); } catch (_) {}

    // Nếu popup cũ đã kịp dựng thì gỡ ngay, vì bản này tự reset + tự quét lại.
    try {
      const oldOverlay = document.getElementById('armkt_scan_reload_warning_overlay');
      if (oldOverlay) oldOverlay.remove();
    } catch (_) {}

    (async function () {
      const startedAt = Date.now();
      while (typeof window.__armktFactoryResetAddonLikeNew !== 'function' && Date.now() - startedAt < 15000) {
        await new Promise(function (resolve) { setTimeout(resolve, 80); });
      }

      try {
        if (typeof window.__armktFactoryResetAddonLikeNew === 'function') {
          // Truyền PAGE hiện tại để snapshot trắng sau reset thuộc đúng PAGE sẽ quét lại.
          await window.__armktFactoryResetAddonLikeNew(interruptedPageId);
        } else {
          // Fallback chỉ dọn dữ liệu lượt quét; tuyệt đối không xóa TÊN HỒ SƠ/CLIENT ID.
          try { if(window.__armktScanStateStore)window.__armktScanStateStore.remove('next_url');window.__armktScanCheckpointFallback=null;localStorage.removeItem('next_url'); } catch (_) {}
          clearReloadPauseMarker();
          clearActiveScanSnapshot();
          try { sessionStorage.clear(); } catch (_) {}
        }
      } catch (_) {
        try { if(window.__armktScanStateStore)window.__armktScanStateStore.remove('next_url');window.__armktScanCheckpointFallback=null;localStorage.removeItem('next_url'); } catch (_) {}
        clearReloadPauseMarker();
        clearActiveScanSnapshot();
      }

      // Chờ PHẦN 1 + danh sách PAGE + nút QUÉT dựng xong trên CHÍNH lần F5 hiện tại.
      // Không window.location.reload() thêm lần thứ hai nữa.
      const readyStartedAt = Date.now();
      let select = null;
      let search = null;
      let option = null;
      while (Date.now() - readyStartedAt < 20000) {
        select = byId('page_select');
        search = byId(SEARCH_BUTTON_ID);
        if (select && select.options && select.options.length && search) {
          if (interruptedPageId) {
            option = Array.prototype.slice.call(select.options).find(function (item) {
              return String(item && item.value || '').replace(/\D+/g, '') === interruptedPageId ||
                String(item && item.textContent || '').match(new RegExp('(^|\\D)' + interruptedPageId + '(\\D|$)'));
            }) || null;
            if (option) break;
          } else {
            option = select.options[select.selectedIndex >= 0 ? select.selectedIndex : 0] || null;
            if (option) break;
          }
        }
        await new Promise(function (resolve) { setTimeout(resolve, 120); });
      }

      try {
        if (select && option) {
          select.value = option.value;
          option.selected = true;
          try { select.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
          try { select.dispatchEvent(new Event('change', { bubbles: true })); } catch (_) {}
          try { if (window.jQuery) window.jQuery(select).trigger('change'); } catch (_) {}
        }

        const pageInput = byId('page_id_input');
        if (pageInput && interruptedPageId) {
          pageInput.value = interruptedPageId;
          try { pageInput.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
          try { pageInput.dispatchEvent(new Event('change', { bubbles: true })); } catch (_) {}
        }

        // Hook RESET NHƯ MỚI bật guard để callback cũ không ghi dữ liệu trở lại.
        // Đến đây PAGE đã được chọn lại, nên mở guard trước khi bắt đầu lượt quét mới.
        try { window.__armktAutoScanListResetGuard = null; } catch (_) {}

        clearReloadPauseMarker();
        clearActiveScanSnapshot();
        currentState = 'idle';
        forcedState = 'idle';
        forcedStateAt = Date.now();
        reloadFactoryResetInProgress = false;
        suppressReloadPauseMarker = false;
        try { renderState('idle'); } catch (_) {}

        // Cho các patch PAGE/ID đồng bộ một nhịp rồi bấm đúng nút QUÉT gốc.
        await new Promise(function (resolve) { setTimeout(resolve, 350); });
        search = byId(SEARCH_BUTTON_ID);
        if (search && !search.disabled) {
          search.click();
        }
      } catch (_) {
        // Nếu không tự bấm được thì vẫn phải nhả khóa để người dùng có thể QUÉT thủ công.
        try { window.__armktAutoScanListResetGuard = null; } catch (_) {}
        reloadFactoryResetInProgress = false;
        suppressReloadPauseMarker = false;
      }
    })();
  }

  /*
   * Popup chỉ dành cho trường hợp lượt quét đang chạy bị ngắt bởi F5/tải lại trang.
   * Không dùng window.alert() vì addon hiện có patch chuyển alert thành banner nội bộ;
   * yêu cầu này cần một popup cảnh báo nổi bật ngay khi mở lại addon.
   */
  function showReloadInterruptedWarningPopup() {
    if (reloadInterruptedWarningShown) return;
    reloadInterruptedWarningShown = true;

    const OVERLAY_ID = 'armkt_scan_reload_warning_overlay';
    const STYLE_ID = 'armkt_scan_reload_warning_style';

    try {
      const old = document.getElementById(OVERLAY_ID);
      if (old) old.remove();

      if (!document.getElementById(STYLE_ID)) {
        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = `
          #${OVERLAY_ID}{position:fixed;inset:0;background:rgba(0,0,0,.24);display:flex;align-items:center;justify-content:center;z-index:2147483647;padding:18px;box-sizing:border-box;}
          #${OVERLAY_ID} .armkt-reload-warning-box{position:relative;width:min(460px,92vw);background:#fff7ed;border:2px solid #f59e0b;border-radius:14px;box-shadow:0 14px 42px rgba(0,0,0,.24);padding:20px 22px 18px;text-align:center;color:#7c2d12;}
          #${OVERLAY_ID} .armkt-reload-warning-icon{display:inline-flex;align-items:center;justify-content:center;width:42px;height:42px;border-radius:999px;background:#f59e0b;color:#fff;font-size:25px;font-weight:900;line-height:1;margin-bottom:10px;}
          #${OVERLAY_ID} .armkt-reload-warning-title{font-size:18px;font-weight:800;line-height:1.3;margin:0 0 8px;}
          #${OVERLAY_ID} .armkt-reload-warning-text{font-size:15px;font-weight:500;line-height:1.45;margin:0;}
          #${OVERLAY_ID} .armkt-reload-warning-text strong{font-weight:800;color:#b45309;}
          #${OVERLAY_ID} .armkt-reload-warning-close{margin-top:15px;border:1px solid #d97706;background:#f59e0b;color:#fff;border-radius:7px;padding:8px 18px;font-size:14px;font-weight:700;cursor:pointer;}
          #${OVERLAY_ID} .armkt-reload-warning-close:hover{background:#d97706;border-color:#b45309;}
        `;
        document.documentElement.appendChild(style);
      }

      const overlay = document.createElement('div');
      overlay.id = OVERLAY_ID;

      const box = document.createElement('div');
      box.className = 'armkt-reload-warning-box';

      const icon = document.createElement('div');
      icon.className = 'armkt-reload-warning-icon';
      icon.textContent = '!';

      const title = document.createElement('div');
      title.className = 'armkt-reload-warning-title';
      title.textContent = 'LƯỢT QUÉT VỪA BỊ DỪNG DO TẢI LẠI TRANG';

      const text = document.createElement('div');
      text.className = 'armkt-reload-warning-text';
      text.innerHTML = 'Dữ liệu đã quét được giữ lại. Hãy bấm <strong>QUÉT TIẾP</strong> để tiếp tục từ vị trí đang dở.';

      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'armkt-reload-warning-close';
      close.textContent = 'ĐÃ HIỂU';

      box.appendChild(icon);
      box.appendChild(title);
      box.appendChild(text);
      box.appendChild(close);
      overlay.appendChild(box);
      (document.body || document.documentElement).appendChild(overlay);

      const cleanup = function () {
        try { overlay.remove(); } catch (_) {}
        document.removeEventListener('keydown', onKey, true);
      };
      const onKey = function (event) {
        if (event && event.key === 'Escape') cleanup();
      };

      close.addEventListener('click', cleanup, false);
      overlay.addEventListener('click', function (event) {
        if (event && event.target === overlay) cleanup();
      }, false);
      document.addEventListener('keydown', onKey, true);
    } catch (_) {}
  }

  /* Tải lại trang: ô PAGE có đúng PAGE của lượt quét dở rồi mới hiện lại được khách đã quét (Facebook trả danh sách PAGE chậm thì chờ).
   * Lấy PAGE theo điểm quét dở, không theo dấu tạm dừng: ô PAGE còn trống thì dấu đó bị ghi rỗng mỗi 300 ms. false = còn phải chờ. */
  let listRestorePage = '';
  function restorePendingList() {
    if (!listRestorePage) return true;
    if (String((byId(SCAN_FLAG_ID) || {}).value || '') === '1' || pausedSessionPageId() !== listRestorePage) { listRestorePage = ''; return true; }
    if (String(selectedPageInfo().pageId || '').replace(/\D+/g, '') !== listRestorePage) return false;
    const pageId = listRestorePage;
    listRestorePage = '';
    restoreActiveScanSnapshot(pageId);
    return true;
  }

  /* Ô danh sách đã bị thay lúc dừng quét: đưa khách đã quét trở lại, khách đang có trong ô xếp sau. false = chưa đưa lại được. */
  function putBackScannedList() {
    const saved = readActiveScanSnapshot();
    if (!saved || saved.replaced !== true) return true;
    const pageId = pausedSessionPageId(), list = byId('list_customer');
    if (!list || !pageId || String(saved.pageId || '') !== pageId || String(selectedPageInfo().pageId || '') !== pageId) return false;
    const lines = savedScanLines(saved), known = new Set(lines);
    const text = lines.concat(scanLines(list.value).filter(function (line) { return !known.has(line); })).join('\n');
    list.value = text;
    try { list.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
    try { list.dispatchEvent(new Event('change', { bubbles: true })); } catch (_) {}
    if (scanLines(list.value).length < lines.length) return false;
    if (window.__armktScanStateStore) window.__armktScanStateStore.set(ACTIVE_SCAN_SNAPSHOT_KEY, Object.assign({}, saved, { listText: text, replaced: false, updatedAt: Date.now() }));
    return true;
  }

  function showScanListNotice(text) {
    const api = window.__armktServerCustomerQueueApi;
    if (api && typeof api.showStatus === 'function') api.showStatus(text, 'info');
    else { try { window.alert(text); } catch (_) {} }
  }

  function restorePausedAfterReloadIfNeeded() {
    if(window.ArmktScanRecovery?.ownsRecovery())return true;
    if(heldElsewhere()){reloadRestorePending=false;return false;}
    if(window.__armktScanStateStore&&!window.__armktScanStateStore.loaded){reloadRestorePending=true;return true;}
    if(String((byId(SCAN_FLAG_ID)||{}).value||'')==='1'){reloadRestorePending=false;return false;}
    const marker = readReloadPauseMarker();
    if (!marker) { reloadRestorePending = false; return false; }
    const interruptedByReload = !window.ArmktScanRecovery && marker.state === 'scanning' && Math.max(0, Number(marker.pauseAt) || 0) > 0;

    // Từ bản 2026-10-12: QUÉT đang chạy mà bị F5/tải lại = bỏ hoàn toàn lượt cũ,
    // RESET addon như mới rồi tải lại sạch; không khôi phục snapshot và không hiện QUÉT TIẾP.
    if (interruptedByReload) {
      resetAddonLikeNewAfterReloadInterruption();
      return true;
    }

    // Chỉ cho QUÉT TIẾP khi luồng quét gốc còn con trỏ next_url hợp lệ.
    // Nếu không còn con trỏ thì xóa dấu khôi phục để tránh hiện nút QUÉT TIẾP giả.
    const nextData = readNextUrlData();
    if (!nextData) {
      clearReloadPauseMarker();
      clearActiveScanSnapshot();
      reloadRestorePending = false;
      return false;
    }

    // Khôi phục danh sách trước khi hiện QUÉT TIẾP. Nhờ vậy F5 lần 2, lần 3...
    // vẫn nhìn thấy toàn bộ khách đã lưu của đúng PAGE đang quét dở.
    const pausedPageId = String(marker.pageId || nextData.page_id || '').replace(/\D+/g, '');
    const resumable = resumableSnapshot(pausedPageId);
    if (resumable) window.__armktScanStateStore.set('next_url', resumable.cursor); // 3.2.4: điểm quét đi đúng cặp với danh sách đang hiện lại
    listRestorePage = pausedPageId;
    restorePendingList();

    const scanFlag = byId(SCAN_FLAG_ID);
    if (scanFlag) {
      try { scanFlag.value = '0'; } catch (_) {}
    }

    forcedState = 'paused';
    forcedStateAt = Date.now();
    renderState('paused');

    const page = selectedPageInfo();
    const pageId = page.pageId || String(marker.pageId || '');
    const pageName = page.pageName || String(marker.pageName || '');
    try {
      chrome.runtime.sendMessage({
        action: ACTION_SCAN_RUNTIME_SET,
        status: 'paused',
        pageId: pageId,
        pageName: pageName,
        scannedCount: Math.max(getScannedCustomerCount(), Number(marker.scannedCount) || 0),
        pauseAt: Math.max(0, Number(marker.pauseAt) || Number(marker.updatedAt) || Date.now()),
        source: 'reload_restore'
      }, function (response) {
        if (chrome.runtime.lastError) return;
        if (response && response.ok && response.scanRuntime) syncScanElapsedRuntime(response.scanRuntime);
      });
    } catch (_) {}
    reloadRestorePending = false;
    return true;
  }

  function classIsVisible(element) {
    return !!element && !element.classList.contains('d-none');
  }

  function spinnerIsVisible(button) {
    if (!button) return false;
    const spinner = button.querySelector('.fchat_ai_loading_send');
    return classIsVisible(spinner);
  }

  /* 2.2.2: chỉ ghi DOM khi giá trị thật sự đổi. Trước đây renderState()/renderScanElapsedTime() luôn ghi lại
   * chữ nút, title, class… → MutationObserver(root) của chính file này bắt được → scheduleSync(0) → renderState()
   * lại → vòng lặp tự kích liên tục (đo: trang bận 94 % khi ô Danh sách khách hàng có 100.000 dòng). */
  function setTextIfChanged(el, text) { if (el && el.textContent !== text) el.textContent = text; }
  function setAttrIfChanged(el, name, value) { if (el && el.getAttribute(name) !== value) el.setAttribute(name, value); }
  function setClassIf(el, cls, on) { if (el && el.classList.contains(cls) !== !!on) el.classList.toggle(cls, !!on); }

  function setElementHidden(element, hidden) {
    if (!element) return;
    element.classList.toggle('d-none', !!hidden);
  }

  /*
   * BẢN SỬA 2026-08-27: Trong lúc ĐANG QUÉT chỉ cho phép thao tác nút DỪNG
   * (nút gộp #armkt_unified_scan_button). Tất cả button khác trong addon bị
   * disabled tạm thời để tránh đổi PAGE, lọc, đẩy server, chuyển bước... khi
   * luồng quét chưa kết thúc. Khi QUÉT kết thúc hoặc chuyển sang ĐANG DỪNG,
   * trạng thái disabled ban đầu của từng nút được khôi phục chính xác.
   */
  /*
   * BẢN SỬA 2026-08-27 (v2): Không dùng thuộc tính disabled để khóa nút nữa.
   * Một số patch khác có thể ghi đè disabled, và disabled cũng có thể chặn luôn
   * click tự động LỌC -> ĐẨY SERVER ngay khi quét hoàn tất. Việc chặn thao tác
   * người dùng được chuyển sang scan_interaction_lock_patch.js ở capture phase.
   */
  function setOtherButtonsLocked(locked) {
    // Giữ hàm để không thay đổi các điểm gọi cũ trong renderState().
    // Patch khóa v2 tự theo dõi data-scan-state và trạng thái quét gốc.
    void locked;
  }

  function normalizeButtonClasses(button, state) {
    if (!button) return;

    setClassIf(button, 'btn-danger', state === 'scanning');
    setClassIf(button, 'btn-continue', state === 'paused');
    setClassIf(button, 'btn-info', state !== 'scanning' && state !== 'paused');
  }

  function renderState(state) {
    if(window.ArmktScanRecovery?.ownsRecovery())return;
    const button = byId(UNIFIED_BUTTON_ID);
    if (!button) return;

    const nextState = state === 'scanning' || state === 'paused' ? state : 'idle';
    currentState = nextState;
    if (nextState === 'scanning') {
      writeReloadPauseMarker('scanning', 0);
      writeActiveScanSnapshot(false);
    } else if (nextState === 'paused') {
      /*
       * Nếu trạng thái dừng này được khôi phục từ F5/tải lại trang thì GIỮ NGUYÊN
       * marker state=scanning + pauseAt>0. Nhờ vậy nếu người dùng chưa bấm QUÉT TIẾP
       * mà lại F5 lần 2, lần 3... addon vẫn nhận ra đây là cùng một lượt quét bị
       * gián đoạn bởi tải lại và tiếp tục hiện popup cảnh báo ở mỗi lần vào lại.
       *
       * Trường hợp người dùng chủ động bấm DỪNG không có pauseAt>0 trên marker
       * scanning, nên vẫn ghi marker paused như cũ và KHÔNG hiện popup do F5 giả.
       */
      const existingReloadMarker = readReloadPauseMarker();
      const keepReloadInterruptedMarker = !!(
        existingReloadMarker &&
        existingReloadMarker.state === 'scanning' &&
        Math.max(0, Number(existingReloadMarker.pauseAt) || 0) > 0
      );
      if (!keepReloadInterruptedMarker) {
        writeReloadPauseMarker('paused', Date.now());
      }
      writeActiveScanSnapshot(true);
    } else if (!reloadRestorePending && (!window.__armktScanStateStore || window.__armktScanStateStore.loaded)) {
      clearReloadPauseMarker();
      // Quét kết thúc tự nhiên sẽ xóa next_url trong code gốc; khi đó snapshot
      // tạm cũng hết nhiệm vụ và được dọn để addon luôn nhẹ.
      if (!readNextUrlData()) clearActiveScanSnapshot();
    }
    ensureScanElapsedTimer();
    renderScanElapsedTime();
    setAttrIfChanged(button, 'data-scan-state', nextState);
    reportScanRuntime(nextState, false);
    normalizeButtonClasses(button, nextState);

    // Trong lúc quét chỉ để nút gộp DỪNG hoạt động. Ngay khi dừng/quét xong,
    // mở lại các nút và trả đúng trạng thái disabled vốn có trước lúc khóa.
    setOtherButtonsLocked(nextState === 'scanning');

    const searchIcon = button.querySelector('.armkt-unified-scan-search-icon');
    const stopIcon = button.querySelector('.armkt-unified-scan-stop-icon');
    const spinner = button.querySelector('.armkt-unified-scan-spinner');
    const label = button.querySelector('.armkt-unified-scan-label');

    if (nextState === 'scanning') {
      setElementHidden(searchIcon, true);
      setElementHidden(stopIcon, false);
      setElementHidden(spinner, false);
      setTextIfChanged(label, 'DỪNG');
      setAttrIfChanged(button, 'title', 'Dừng quét khách hàng');
      setAttrIfChanged(button, 'aria-label', 'Dừng quét khách hàng');
      return;
    }

    const checkingStart = window.__armktScanStartChecking === true; // 3.2.3: vừa bấm, đang hỏi máy chủ
    setElementHidden(searchIcon, checkingStart);
    setElementHidden(stopIcon, true);
    setElementHidden(spinner, !checkingStart);
    if (checkingStart) {
      setTextIfChanged(label, 'KIỂM TRA…'); // 3.2.7: nút rộng cố định 132px, chữ dài hơn bị tràn ra ngoài nút
      setAttrIfChanged(button, 'title', 'Đang hỏi máy chủ trước khi quét');
      setAttrIfChanged(button, 'aria-label', 'Đang hỏi máy chủ trước khi quét');
      return;
    }

    if (nextState === 'paused') {
      setTextIfChanged(label, 'QUÉT TIẾP');
      setAttrIfChanged(button, 'title', 'Tiếp tục quét khách hàng');
      setAttrIfChanged(button, 'aria-label', 'Tiếp tục quét khách hàng');
      return;
    }

    setTextIfChanged(label, 'QUÉT');
    setAttrIfChanged(button, 'title', 'Quét khách hàng');
    setAttrIfChanged(button, 'aria-label', 'Quét khách hàng');
  }

  function deriveStateFromNativeControls() {
    const searchButton = byId(SEARCH_BUTTON_ID);
    const stopButton = byId(STOP_BUTTON_ID);
    const continueButton = byId(CONTINUE_BUTTON_ID);
    const scanFlag = byId(SCAN_FLAG_ID);

    const stopVisible = classIsVisible(stopButton);
    const continueVisible = classIsVisible(continueButton);
    const searchSpinnerVisible = spinnerIsVisible(searchButton);
    const continueSpinnerVisible = spinnerIsVisible(continueButton);
    const scanFlagIsRunning = String(scanFlag && scanFlag.value ? scanFlag.value : '') === '1';

    // Trạng thái do chính nút gộp vừa thực hiện được ưu tiên hơn DOM gốc.
    // Một số luồng quét dừng thật nhưng spinner/nút DỪNG gốc chưa đổi class ngay,
    // khiến bộ đồng bộ cũ ghi đè QUÉT TIẾP trở lại thành DỪNG.
    if (forcedState === 'paused') {
      if (!scanFlagIsRunning) return 'paused';
      // Chỉ bỏ khóa khi luồng quét đã thực sự chạy lại.
      forcedState = null;
    }

    if (forcedState === 'scanning') {
      // Còn chờ máy chủ trả lời cách quét thì nút vẫn là DỪNG.
      if (scanFlagIsRunning || window.__armktQbsFetching || (window.__armktScanStartOutcome?.().status === 'pending') || Date.now() - forcedStateAt < 1500) return 'scanning';
      forcedState = null;
    }

    // Khi người dùng bấm DỪNG, handler gốc đổi #fchat_ai_scan về 0 và
    // hiện nút QUÉT TIẾP ngay lập tức, nhưng spinner của nút QUÉT gốc có thể
    // vẫn còn hiện trong DOM. Phải ưu tiên trạng thái dừng thực tế này trước
    // spinner, nếu không nút gộp sẽ bị đồng bộ ngược từ QUÉT TIẾP về DỪNG.
    if (!scanFlagIsRunning && continueVisible && !stopVisible) {
      return 'paused';
    }

    if (stopVisible || searchSpinnerVisible || continueSpinnerVisible) {
      return 'scanning';
    }

    if (continueVisible && !stopVisible) {
      return 'paused';
    }

    // Trong vài mili-giây đầu sau khi bấm QUÉT/QUÉT TIẾP, handler gốc có thể
    // chưa kịp đổi class của spinner. Giữ trạng thái đang quét trong nhịp này
    // để nút không nhấp nháy về QUÉT rồi mới chuyển sang DỪNG.
    if (
      currentState === 'scanning' &&
      scanFlagIsRunning &&
      Date.now() - lastActionAt < 1200
    ) {
      return 'scanning';
    }

    return 'idle';
  }

  function syncState() {
    if(window.ArmktScanRecovery?.ownsRecovery())return;
    const button = byId(UNIFIED_BUTTON_ID);
    if (!button) return;
    restorePendingList();
    renderState(deriveStateFromNativeControls());
  }

  function scheduleSync(delay) {
    if (syncTimer !== null) clearTimeout(syncTimer);
    syncTimer = setTimeout(function () {
      syncTimer = null;
      syncState();
    }, Number.isFinite(delay) ? Math.max(0, delay) : 0);
  }

  function clickNativeButton(button) {
    if (!button || button.disabled) return false;
    try {
      button.click();
      return true;
    } catch (_) {
      return false;
    }
  }

  function handleUnifiedClick(event) {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }

    const button = byId(UNIFIED_BUTTON_ID);
    if (!button || button.disabled || button.getAttribute('aria-disabled') === 'true') return;

    syncState();
    lastActionAt = Date.now();

    if (currentState === 'scanning') {
      const notStarted = String((byId(SCAN_FLAG_ID) || {}).value || '') !== '1' && !readNextUrlData(); // mới chuẩn bị, chưa quét khách nào
      if (clickNativeButton(byId(STOP_BUTTON_ID))) {
        if (notStarted) { // không có gì để QUÉT TIẾP → nút về QUÉT
          byId(CONTINUE_BUTTON_ID)?.classList.add('d-none');
          forcedState = null;
          renderState('idle');
          if (window.__armktServerCustomerQueueApi) showScanListNotice('Đã dừng, chưa quét khách nào. Bấm QUÉT để quét PAGE này.');
          return;
        }
        forcedState = 'paused';
        forcedStateAt = Date.now();
        renderState('paused');
        scheduleSync(0);
        scheduleSync(120);
        scheduleSync(600);
      }
      return;
    }

    if (currentState === 'paused') {
      if (!restorePendingList()) {
        showScanListNotice('Đang chờ Facebook trả danh sách PAGE để hiện lại khách đã quét. Chờ vài giây rồi bấm QUÉT TIẾP.');
        return;
      }
      if (!putBackScannedList()) {
        showScanListNotice('Chưa hiện lại được khách đã quét. Chọn đúng PAGE đang quét dở rồi bấm QUÉT TIẾP.');
        return;
      }
      if (clickNativeButton(byId(CONTINUE_BUTTON_ID))) {
        forcedState = 'scanning';
        forcedStateAt = Date.now();
        renderState('scanning');
        scheduleSync(0);
        scheduleSync(120);
        scheduleSync(600);
      }
      return;
    }

    // BẢN SỬA 2026-08-22: Bắt buộc nhập Tên hồ sơ Chrome trước khi bắt đầu
    // một lượt QUÉT mới. Dùng chung điều kiện/popup với nút Tiếp tục và
    // ĐẨY LÊN SERVER để không tạo thêm một cơ chế kiểm tra tên riêng.
    // Không áp dụng khi bấm DỪNG; QUÉT TIẾP của phiên đang dở vẫn giữ nguyên.
    const step1Requirements = window.__armktStep1Requirements;
    const hasProfileName = step1Requirements && typeof step1Requirements.hasProfileName === 'function'
      ? step1Requirements.hasProfileName()
      : Boolean(window.ArmktProfileIdentity?.getName());

    if (!hasProfileName) {
      if (step1Requirements && typeof step1Requirements.showMissingProfileError === 'function') {
        step1Requirements.showMissingProfileError();
      } else {
        try { window.alert('Mở trang kích hoạt của tiện ích để đặt tên hồ sơ trước khi quét.'); } catch (_) {}
        const profileInput = Array.from(document.querySelectorAll('.armkt-chrome-profile-name')).find((input) =>
          Boolean(input && (input.offsetWidth || input.offsetHeight || input.getClientRects().length))
        ) || document.querySelector('.armkt-chrome-profile-name');
        if (profileInput) {
          try { profileInput.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (_) {}
          try { profileInput.focus({ preventScroll: true }); } catch (_) { try { profileInput.focus(); } catch (__) {} }
        }
      }
      forcedState = null;
      forcedStateAt = 0;
      renderState('idle');
      return;
    }

    // Bắt đầu một lượt QUÉT mới thật sự: bỏ snapshot của lượt cũ trước khi
    // handler gốc tạo next_url mới. Không áp dụng cho QUÉT TIẾP.
    clearActiveScanSnapshot();
    clearReloadPauseMarker();
    if (clickNativeButton(byId(SEARCH_BUTTON_ID))) {
      forcedState = 'scanning';
      forcedStateAt = Date.now();
      // Nếu PAGE chưa hợp lệ, handler gốc sẽ không bắt đầu quét; lần đồng bộ
      // kế tiếp sẽ tự đưa nút về QUÉT. Nếu hợp lệ, nút chuyển ngay sang DỪNG.
      renderState('scanning');
      scheduleSync(0);
      scheduleSync(120);
      scheduleSync(600);
    }
  }

  function handleNativeControlClick(event) {
    const target = event && event.target && event.target.closest
      ? event.target.closest('button')
      : null;
    if (!target) return;

    if (target.id === SEARCH_BUTTON_ID || target.id === CONTINUE_BUTTON_ID) {
      forcedState = 'scanning';
      forcedStateAt = Date.now();
    } else if (target.id === STOP_BUTTON_ID) {
      forcedState = 'paused';
      forcedStateAt = Date.now();
    }
  }

  function attachUnifiedButton(button) {
    if (!button || attachedButtons.has(button)) return;
    attachedButtons.add(button);
    button.addEventListener('click', handleUnifiedClick, false);
    syncState();
  }

  function observeStateElement(element) {
    if (!element || observedElements.has(element)) return;
    observedElements.add(element);

    const observer = new MutationObserver(function () {
      scheduleSync(0);
    });
    observer.observe(element, {
      attributes: true,
      attributeFilter: ['class', 'disabled', 'aria-disabled', 'value'],
      childList: true,
      subtree: true,
    });
  }

  function scanDom() {
    const unifiedButton = byId(UNIFIED_BUTTON_ID);
    if (unifiedButton) attachUnifiedButton(unifiedButton);

    observeStateElement(byId(SEARCH_BUTTON_ID));
    observeStateElement(byId(STOP_BUTTON_ID));
    observeStateElement(byId(CONTINUE_BUTTON_ID));
    observeStateElement(byId(SCAN_FLAG_ID));
    /*
     * Bộ đếm và textarea là nguồn scanned_count thực tế. Theo dõi trực tiếp hai vùng này
     * để số khách mới được đồng bộ sang service worker ngay trong lúc quét.
     */
    observeStateElement(byId('coutInbox'));
    observeStateElement(byId('list_customer'));
  }

  function start() {
    const root = document.documentElement || document.body;
    if (!root) {
      setTimeout(start, 50);
      return;
    }

    new MutationObserver(function () {
      scanDom();
      scheduleSync(0);
    }).observe(root, { childList: true, subtree: true });

    document.addEventListener('click', handleNativeControlClick, true);
    document.addEventListener('armkt_scan_start_checking', syncState);
    document.addEventListener('input', function (event) {
      const target = event && event.target;
      if (currentState !== 'scanning' || !target || target.id !== 'list_customer') return;
      reportScanRuntime('scanning', false);
    }, true);
    document.addEventListener('armkt:user-page-selected', function (event) {
      const pageId = event && event.detail ? event.detail.pageId : '';
      abandonPausedScanForDifferentPage(pageId);
    }, true);
    // 2.2.4 (Demo): đang QUÉT TIẾP mà người dùng tự gõ / sửa ô ID PAGE thành ID khác PAGE đang quét dở
    // → bỏ lượt quét dở, nút về QUÉT để quét lại từ đầu (trước đây chỉ đổi khi chọn PAGE ở danh sách).
    // Chỉ nhận thao tác gõ thật (isTrusted); mã tự đồng bộ ô ID không kích hoạt. Chờ 400 ms sau phím cuối.
    let pageInputTimer = 0;
    document.addEventListener('input', function (event) {
      const target = event && event.target;
      if (!target || target.id !== 'page_id_input' || !event.isTrusted) return;
      clearTimeout(pageInputTimer);
      pageInputTimer = setTimeout(function () {
        if (currentState === 'scanning') return;
        const typed = String(target.value || '').replace(/\D+/g, '');
        if (typed === pausedSessionPageId()) return;
        abandonPausedScanForDifferentPage(typed, true);
      }, 400);
    }, true);
    try { window.addEventListener('pagehide', markReloadAsPaused, true); } catch (_) {}
    try { window.addEventListener('beforeunload', markReloadAsPaused, true); } catch (_) {}
    reloadRestorePending = !!readReloadPauseMarker();
    scanDom();
    if(window.__armktScanStateStore)window.__armktScanStateStore.ready.then(()=>{
      if(currentState==='scanning'||String((byId(SCAN_FLAG_ID)||{}).value||'')==='1'){reloadRestorePending=false;return;}
      reloadRestorePending=!!readReloadPauseMarker();restorePausedAfterReloadIfNeeded();scheduleSync(0);
    });

    // DOM của addon được dựng bất đồng bộ. Thử khôi phục vài nhịp để sau F5
    // nút gộp chắc chắn về QUÉT TIẾP thay vì QUÉT.
    [0, 120, 500, 1200].forEach(function (delay) {
      setTimeout(function () {
        if (!restorePausedAfterReloadIfNeeded()) scheduleSync(0);
      }, delay);
    });

    setInterval(syncState, 300);
    // Chụp nhẹ snapshot duy nhất của lượt quét đang chạy. Chỉ ghi khi nội dung thay đổi,
    // nên không tạo lịch sử nhiều bản và không làm nặng storage như tính năng đã xóa.
    setInterval(function () {
      if (currentState === 'scanning') writeActiveScanSnapshot(false);
    }, 1500);
    // Báo lặp khi đang quét để service worker vừa khởi động lại vẫn khôi phục
    // đúng trạng thái, đồng thời giữ PAGE đang quét luôn mới trên server.
    setInterval(function () {
      reportScanRuntime(currentState, true);
    }, 30000);
  }

  start();
})();
