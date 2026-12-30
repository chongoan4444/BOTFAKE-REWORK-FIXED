/* =========================================================
 * AutoRMKT TâmLAG - POPUP TRẠNG THÁI GÓC PHẢI DƯỚI
 * BẢN SỬA 2026-08-24
 *
 * Mục tiêu:
 * - Hiển thị một popup nền mờ cố định ở góc dưới bên phải trang Facebook.
 * - Popup chỉ phản ánh trạng thái hiện tại của addon, không thay đổi luồng quét,
 *   luồng gửi, dữ liệu khách hàng, cài đặt hay các popup/thông báo sẵn có.
 * - Trạng thái được đọc trực tiếp từ background campaign engine để vẫn chính
 *   xác khi chiến dịch đang chạy nền hoặc trang Facebook vừa được tải lại.
 * - Popup không nhận click (pointer-events: none) nên không che thao tác Facebook.
 * ========================================================= */
(function () {
  'use strict';

  if (window.__armktStatusCornerPopupPatchLoaded) return;
  window.__armktStatusCornerPopupPatchLoaded = true;

  var ACTION_STATUS = 'ARMKT_BG_CAMPAIGN_STATUS_V2';
  var ACTION_EVENT = 'ARMKT_BG_CAMPAIGN_EVENT_V2';
  var POPUP_ID = 'armkt_status_corner_popup';
  var POLL_INTERVAL_MS = 1500;
  var lastState = null;
  var pollTimer = null;

  function formatNumber(value) {
    var number = Math.max(0, Number(value) || 0);
    try { return number.toLocaleString('vi-VN'); } catch (_) { return String(number); }
  }

  function formatDuration(ms) {
    var totalSeconds = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    var hours = Math.floor(totalSeconds / 3600);
    var minutes = Math.floor((totalSeconds % 3600) / 60);
    var seconds = totalSeconds % 60;

    /* 2.2.1: thời lượng dạng xx:xx:xx */
    return String(hours).padStart(2, '0') + ':' + String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0');
  }

  function ensurePopup() {
    var popup = document.getElementById(POPUP_ID);
    if (popup) return popup;

    popup = document.createElement('div');
    popup.id = POPUP_ID;
    popup.setAttribute('aria-live', 'polite');
    popup.style.cssText = [
      'position:fixed',
      'right:24px',
      'bottom:7px',
      'z-index:2147483646',
      'width:max-content',
      'min-width:0',
      'max-width:min(430px, calc(100vw - 28px))',
      'padding:6px 8px',
      'border:1px solid rgba(255,255,255,.16)',
      'border-radius:5px',
      'background:#fff',
      '-webkit-backdrop-filter:none',
      'backdrop-filter:none',
      'box-shadow:0 3px 12px rgba(0,0,0,.10)',
      'color:#000',
      'font-family:Arial,Helvetica,sans-serif',
      'font-size:12px',
      'line-height:1.2',
      'letter-spacing:.01em',
      'pointer-events:none',
      'user-select:none',
      'opacity:1',
      'text-align:center',
      'display:flex',
      'flex-direction:column',
      'align-items:center',
      'justify-content:center'
    ].join(';');

    popup.innerHTML = '' +
      '<div data-armkt-status-title style="font-weight:400;font-size:12px;line-height:1.2;white-space:nowrap;display:block;width:100%;text-align:center;align-self:center">ĐANG KIỂM TRA</div>' +
      '<div data-armkt-status-detail style="margin-top:1px;color:rgba(0,0,0,.78);font-size:11px;line-height:1.2;white-space:nowrap;display:none;width:100%;text-align:center;align-self:center"></div>';
    /* 2.5.6: giao diện tiện ích đang bị khóa ẩn (chờ máy chủ xác nhận quyền dùng) → ghi rõ trên nút góc, tự mất khi hiện lại. */
    popup.insertAdjacentHTML('beforeend', '<div data-armkt-status-held style="display:none">Tiện ích tạm ẩn · tự hiện lại khi máy chủ xác nhận</div>');
    if (!document.getElementById('armkt_status_held_css')) {
      var heldCss = document.createElement('style');
      heldCss.id = 'armkt_status_held_css';
      heldCss.textContent = '#armkt_status_corner_popup [data-armkt-status-held]{margin-top:3px;width:100%;font-size:11px;font-weight:600;line-height:1.25;white-space:normal;text-align:left;color:#f6c768}' +
        'html:not([data-armkt-theme="dark"]) #armkt_status_corner_popup [data-armkt-status-held]{color:#9a6400}';
      (document.head || document.documentElement).appendChild(heldCss);
    }

    (document.body || document.documentElement).appendChild(popup);
    return popup;
  }

  function getPauseLabel(state) {
    var reason = String(state && state.pauseReason || '').toLowerCase();
    var error = String(state && state.lastError || '').toLowerCase();
    var combined = reason + ' ' + error;

    if (reason === 'extension_reload') return 'TIỆN ÍCH VỪA TẢI LẠI';
    if (reason === 'reactivation') return 'CHỜ BẠN TIẾP TỤC';
    if (reason === 'facebook_rate_limit') return 'TẠM DỪNG - FACEBOOK GIỚI HẠN';
    if (reason === 'license') return /hàng chờ demo .*đã tự xóa/.test(error) ? 'CẦN QUÉT LẠI PAGE' : /đã dùng hết hạn mức/.test(error) ? 'ĐÃ HẾT LƯỢT DEMO' : 'CẦN KIỂM TRA QUYỀN'; // 3.1.7
    if (reason === 'account_deleted') return 'TÀI KHOẢN ĐÃ BỊ XÓA';
    if (reason === 'profile_product') return 'SẢN PHẨM ĐÃ THAY ĐỔI';
    if (reason === 'schedule') return 'TẠM DỪNG THEO LỊCH';
    if (reason === 'daily_limit') return 'TẠM DỪNG - ĐỦ GIỚI HẠN HÔM NAY'; // 6.3.1
    if (reason === 'image_error') return 'TẠM DỪNG - LỖI ẢNH / VIDEO';
    if (reason === 'network_error' && globalThis.ArmktMaintenance && typeof globalThis.ArmktMaintenance.kind === 'function' && globalThis.ArmktMaintenance.kind() === 'pancake_sync') return 'TẠM DỪNG - ĐỒNG BỘ THẺ'; // 5.4.4 (web)
    if (reason === 'network_error' && ((globalThis.ArmktMaintenance && typeof globalThis.ArmktMaintenance.active === 'function' && globalThis.ArmktMaintenance.active()) || /bảo trì/.test(error))) return 'TẠM DỪNG - SERVER BẢO TRÌ';
    if (reason === 'network_error') return 'TẠM DỪNG - MẤT MẠNG';
    if (reason === 'facebook_session' || /đăng nhập|dang nhap|checkpoint|login|session|phiên|phien/.test(combined)) {
      return (state && state.checkpoint === true) || /check\s*-?\s*point/.test(error) ? 'TẠM DỪNG - CHECK POINT' : 'TẠM DỪNG - LỖI ĐĂNG NHẬP'; // 3.1.8
    }
    return 'TẠM DỪNG';
  }

  function describeState(state) {
    state = state || {};
    var scan = state.scanRuntime || {};
    var scanStatus = String(scan.status || '').toLowerCase();
    var campaignStatus = String(state.status || '').toLowerCase();

    // Khi không có chiến dịch gửi đang chạy, ưu tiên trạng thái quét khách hàng.
    if (campaignStatus !== 'running' && scanStatus === 'scanning') {
      var scanParts = [];
      if (Number(scan.scannedCount) > 0) scanParts.push(formatNumber(scan.scannedCount) + ' khách');
      if (Number(scan.elapsedMs) >= 0) scanParts.push(formatDuration(scan.elapsedMs));
      return { title: 'ĐANG QUÉT', detail: scanParts.join(' • ') };
    }

    if (campaignStatus === 'running') {
      var total = Math.max(0, Number(state.total) || 0);
      var index = Math.max(0, Number(state.index) || 0);
      var runningParts = [];
      if (total > 0) runningParts.push(formatNumber(Math.min(index, total)) + '/' + formatNumber(total) + ' khách');
      if (Number(state.elapsedMs) >= 0) runningParts.push(formatDuration(state.elapsedMs));
      return { title: 'ĐANG CHẠY', detail: runningParts.join(' • ') };
    }

    if (campaignStatus === 'paused') {
      var pausedParts = [];
      var pausedTotal = Math.max(0, Number(state.total) || 0);
      var pausedIndex = Math.max(0, Number(state.index) || 0);
      if (pausedTotal > 0) pausedParts.push(formatNumber(Math.min(pausedIndex, pausedTotal)) + '/' + formatNumber(pausedTotal) + ' khách');
      if (Number(state.elapsedMs) >= 0) pausedParts.push(formatDuration(state.elapsedMs));
      return { title: '' + getPauseLabel(state), detail: pausedParts.join(' • ') };
    }

    if (campaignStatus === 'done' || campaignStatus === 'completed') {
      var doneTotal = Math.max(0, Number(state.total) || 0);
      var doneParts = [];
      if (doneTotal > 0) doneParts.push(formatNumber(doneTotal) + '/' + formatNumber(doneTotal) + ' khách');
      if (Number(state.elapsedMs) >= 0) doneParts.push(formatDuration(state.elapsedMs));
      return { title: 'ĐÃ XONG', detail: doneParts.join(' • ') };
    }

    if (scanStatus === 'paused') {
      var scanPausedParts = [];
      if (Number(scan.scannedCount) > 0) scanPausedParts.push(formatNumber(scan.scannedCount) + ' khách');
      if (Number(scan.elapsedMs) >= 0) scanPausedParts.push(formatDuration(scan.elapsedMs));
      return { title: 'ĐANG DỪNG QUÉT', detail: scanPausedParts.join(' • ') };
    }

    return { title: 'ĐANG DỪNG', detail: '' };
  }

  /* 5.7.1: TẠM DỪNG THEO LỊCH hiện POPUP giữa màn hình thay cho ô góc phải (ô góc tạm ẩn khi popup đang mở).
   * Popup cho biết hồ sơ/PAGE, số khách đã gửi và giờ tự chạy tiếp theo lịch; bấm ✕ (6.8.1, thay ĐÃ HIỂU) để đóng (ô góc hiện lại).
   * Chiến dịch chạy tiếp / kết thúc / dừng vì lý do khác → popup tự ẩn. Chỉ hiển thị, không ra lệnh cho chiến dịch. */
  var SCHEDULE_POPUP_ID = 'armkt_schedule_pause_popup';
  var SCHEDULE_KEY = 'armkt_bg_daily_pause_schedule_v1';
  var CAMPAIGN_KEY = 'armkt_bg_campaign_state_v2';
  var scheduleInfo = { key: '', resumeTime: '', profile: '' };
  var scheduleLookupKey = '';
  var scheduleTick = null;

  function isSchedulePause(state) {
    return !!(state && state.exists && String(state.status || '').toLowerCase() === 'paused' && String(state.pauseReason || '').toLowerCase() === 'schedule') || isDailyLimitWait(state);
  }
  /* 6.3.1: GIỚI HẠN KHÁCH GỬI MỖI NGÀY — cùng khung popup: chiến dịch tạm dừng vì đủ số (daily_limit) hoặc đã xong mà hôm nay đã đủ số
   * (lệnh CHẠY TIẾP được máy chủ giữ tới 00:00). Đang chạy / đang quét thì không hiện. */
  function isDailyLimitWait(state) {
    if (!state) return false;
    var st = String(state.status || '').toLowerCase();
    if (state.exists && st === 'paused' && String(state.pauseReason || '').toLowerCase() === 'daily_limit') return true;
    var scanning = state.scanRuntime && String(state.scanRuntime.status || '').toLowerCase() === 'scanning';
    return !scanning && st !== 'running' && st !== 'paused' && !!(state.dailyLimit && state.dailyLimit.enabled && state.dailyLimit.reached);
  }
  function dailyLimitResumeDate(state) {
    var at = Number(state && state.dailyLimitResumeAt) || Number(state && state.dailyLimit && state.dailyLimit.resumeAt) || 0;
    return at > 0 ? new Date(at) : null;
  }
  // Mỗi lần tạm dừng một khóa riêng: thời gian đã chạy (elapsedMs) đứng yên trong lúc tạm dừng, đổi sau khi chạy tiếp.
  function schedulePauseKey(state) {
    if (isDailyLimitWait(state)) return 'dl|' + String(state.campaignId || '') + '|' + String((dailyLimitResumeDate(state) || new Date(0)).getTime()); // 6.3.1
    return String(state.campaignId || '') + '|' + Math.floor((Number(state.elapsedMs) || 0) / 1000);
  }
  function dismissedKey() { try { return sessionStorage.getItem('armkt_schedule_popup_dismissed_v1') || ''; } catch (_) { return ''; } }
  function setDismissed(key) { try { sessionStorage.setItem('armkt_schedule_popup_dismissed_v1', key); } catch (_) {} }

  function loadScheduleInfo(key) {
    if (scheduleLookupKey === key) return;
    scheduleLookupKey = key;
    try {
      chrome.storage.local.get([SCHEDULE_KEY, CAMPAIGN_KEY, 'armkt_chrome_profile_name'], function (data) {
        try { void chrome.runtime.lastError; } catch (_) {}
        data = data || {};
        var periods = data[SCHEDULE_KEY] && Array.isArray(data[SCHEDULE_KEY].periods) ? data[SCHEDULE_KEY].periods : [];
        var active = data[CAMPAIGN_KEY] && Array.isArray(data[CAMPAIGN_KEY].schedulePausePeriods) ? data[CAMPAIGN_KEY].schedulePausePeriods : [];
        var times = active.map(function (i) { return periods[i] && periods[i].resumeTime; }).filter(function (t) { return /^\d{2}:\d{2}$/.test(String(t || '')); });
        scheduleInfo = { key: key, resumeTime: times.length ? times[0] : '', profile: String(data.armkt_chrome_profile_name || '').trim() };
        if (lastState && isSchedulePause(lastState)) renderSchedulePopup(lastState);
      });
    } catch (_) {}
  }

  /* 2.6.2: giờ chạy lại đầy đủ "HH:MM:SS DD/MM/YYYY" + còn lại "HH:MM:SS" (thay "13:30 · còn 1g5p").
   * Lịch chỉ lưu "HH:MM": mốc là hôm nay, đã qua (quá 5 phút) thì là ngày mai — vừa tới giờ thì giữ "còn 00:00:00"
   * trong lúc chiến dịch chuyển sang chạy, không nhảy lên ~24 giờ. */
  function resumeAt(hhmm) {
    var m = /^(\d{2}):(\d{2})$/.exec(String(hhmm || ''));
    if (!m) return null;
    var now = new Date(), at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Number(m[1]), Number(m[2]), 0, 0);
    if (at.getTime() + 300000 <= now.getTime()) at.setDate(at.getDate() + 1);
    return at;
  }
  function pad2(n) { return n < 10 ? '0' + n : String(n); }
  function fullClock(d) {
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()) + ' ' + pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear();
  }
  function untilClock(d) {
    var s = Math.max(0, Math.ceil((d - Date.now()) / 1000));
    return pad2(Math.floor(s / 3600)) + ':' + pad2(Math.floor(s % 3600 / 60)) + ':' + pad2(s % 60);
  }

  function ensureSchedulePopup() {
    var box = document.getElementById(SCHEDULE_POPUP_ID);
    if (box) return box;
    /* 2.6.3: giao diện tối — giữ thanh tiêu đề nâu, thân popup + chip đổi sang nền tối (trước đây thân luôn trắng). */
    if (!document.getElementById('armkt_schedule_popup_dark_css')) {
      var darkCss = document.createElement('style');
      darkCss.id = 'armkt_schedule_popup_dark_css';
      darkCss.textContent = 'html[data-armkt-theme=dark] #armkt_schedule_pause_popup{background:#13232c!important;border-color:#2d4350!important;color:#e4edf1!important;box-shadow:0 18px 44px -18px rgba(0,0,0,.7)!important}' +
        'html[data-armkt-theme=dark] #armkt_schedule_pause_popup [data-sp-sep]{color:#3c5260!important}html[data-armkt-theme=dark] #armkt_schedule_pause_popup [data-sp-page]{color:#a9bcc5!important}' +
        'html[data-armkt-theme=dark] #armkt_schedule_pause_popup [data-sp-resume]{background:#2a2016!important;border-color:#5a4128!important;color:#f3d3ae!important}' +
        'html[data-armkt-theme=dark] #armkt_schedule_pause_popup [data-sp-chip=sent]{background:#1b2d37!important;border-color:#2d4350!important;color:#b7c7cf!important}html[data-armkt-theme=dark] #armkt_schedule_pause_popup [data-sp-chip=sent] b{color:#e4edf1!important}' +
        'html[data-armkt-theme=dark] #armkt_schedule_pause_popup [data-sp-chip=ok]{background:#0f2e26!important;border-color:#1f5a48!important;color:#5fe3b6!important}' +
        'html[data-armkt-theme=dark] #armkt_schedule_pause_popup [data-sp-chip=fail]{background:#3a1717!important;border-color:#6b2a2a!important;color:#ff9b94!important}' +
        'html[data-armkt-theme=dark] #armkt_schedule_pause_popup [data-sp-chip=track]{background:#22343e!important}html[data-armkt-theme=dark] #armkt_schedule_pause_popup [data-sp-bar]{background:#c08a52!important}' +
        /* 3.2.0: chữ tiêu đề đúng giữa đầu hộp (mép chữ hoa), chiều cao đầu hộp giữ nguyên */
        '@supports (text-box:trim-both cap alphabetic){#armkt_schedule_pause_popup [data-sp-title]{line-height:1.3;text-box:trim-both cap alphabetic;padding:calc((1.3em - 1cap)/2 + 2px) 0;margin:-2px 0}}' +
        '@supports not (text-box:trim-both cap alphabetic){#armkt_schedule_pause_popup [data-sp-title]{position:relative;top:-.07em}}'; /* Firefox, Chrome cũ: chữ thấp hơn tâm khoảng 1px */
      (document.head || document.documentElement).appendChild(darkCss);
    }
    box = document.createElement('div');
    box.id = SCHEDULE_POPUP_ID;
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-live', 'polite');
    /* 6.0.1: luôn ở CHÍNH GIỮA cửa sổ (cả chiều dọc), không vượt quá chiều cao cửa sổ nhỏ (nội dung tự cuộn);
     * dùng font hệ thống đủ dấu tiếng Việt (Segoe UI / Roboto) thay Inter để chữ có dấu không bị lỗi. */
    /* 6.8.1: popup GỌN (~98px) để cửa sổ hồ sơ nhỏ không bị che: header mỏng chứa giờ chạy lại + nút ✕ (thay ĐÃ HIỂU),
     * hồ sơ + PAGE một dòng (tên dài cắt "…", rê chuột xem đủ ID - tên), số liệu dạng nhãn + thanh tiến độ. */
    box.style.cssText = 'position:fixed;z-index:2147483646;left:50%;top:50%;transform:translate(-50%,-50%);width:min(400px,calc(100vw - 16px));' +
      'max-height:calc(100vh - 16px);overflow:auto;overscroll-behavior:contain;' +
      'background:#fff;border:1px solid #e2e8f0;border-radius:12px;box-shadow:0 18px 44px -18px rgba(15,23,42,.45);' +
      'font-family:"Segoe UI",Roboto,"Helvetica Neue",Arial,"Noto Sans",sans-serif;color:#0f2b36;text-align:left';
    var chip = 'display:inline-flex;align-items:center;gap:4px;padding:1px 8px;border-radius:7px;white-space:nowrap;';
    box.innerHTML =
      '<div style="display:flex;align-items:center;gap:8px;padding:7px 8px 7px 12px;background:linear-gradient(100deg,#4a2f16 0%,#6f4622 55%,#9a6a3c 100%);color:#fff">' +
        '<span style="flex:0 0 auto;display:inline-flex;width:22px;height:22px;border-radius:7px;background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.22);box-sizing:border-box;align-items:center;justify-content:center"><svg width="10" height="10" viewBox="0 0 14 14" aria-hidden="true"><rect x="2.5" y="2" width="3.2" height="10" rx="1" fill="#fff"/><rect x="8.3" y="2" width="3.2" height="10" rx="1" fill="#fff"/></svg></span>' +
        '<div data-sp-title style="font-family:inherit;font-weight:700;font-size:13px;letter-spacing:.05em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;color:#fff7ec">TẠM DỪNG THEO LỊCH</div>' +
        '<button type="button" data-sp-ok title="Đã hiểu – ẩn popup. Khách chưa gửi được giữ nguyên; popup tự đóng khi chiến dịch chạy tiếp." aria-label="Đã hiểu" style="flex:0 0 auto;margin-left:auto;width:22px;height:22px;border:0;border-radius:6px;background:rgba(255,255,255,.12);color:#fff;font-family:inherit;font-size:14px;line-height:22px;padding:0;cursor:pointer">✕</button>' +
      '</div>' +
      '<div style="padding:7px 12px 9px;font-size:12.5px;line-height:1.45">' +
        '<div style="display:flex;align-items:center;gap:6px;min-width:0">' +
          '<b data-sp-profile style="font-weight:700;white-space:nowrap"></b>' +
          '<span data-sp-sep style="color:#b6c6cb">|</span>' +
          '<span data-sp-tag style="flex:0 0 auto;padding:0 6px;border-radius:5px;background:#8a5a2e;color:#fff;font-size:10px;font-weight:700;letter-spacing:.04em">PAGE</span>' +
          '<span data-sp-page style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#37555f"></span>' +
        '</div>' +
        /* 2.6.2: giờ chạy lại đủ "HH:MM:SS DD/MM/YYYY" + "còn HH:MM:SS" quá dài cho chip trên thanh tiêu đề → một dòng riêng ở thân popup. */
        '<div data-sp-resume style="display:block;margin-top:5px;padding:2px 8px;border-radius:7px;background:#f6efe6;border:1px solid #ead9c4;color:#6f4622;font-size:11.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums;width:fit-content;max-width:100%;box-sizing:border-box"></div>' +
        '<div data-sp-progress style="display:flex;align-items:center;gap:5px;margin-top:5px;font-size:11.5px">' +
          '<span data-sp-chip="sent" style="' + chip + 'background:#eef3f5;border:1px solid #d6e4e8;color:#37555f">Đã gửi <b data-sp-sent style="font-weight:700;color:#0f2b36"></b></span>' +
          '<span data-sp-chip="ok" title="Thành công" style="' + chip + 'background:#e8f7f1;border:1px solid #bfe6d6;color:#0b6e58">✓ <b data-sp-ok-count style="font-weight:700"></b></span>' +
          '<span data-sp-chip="fail" title="Lỗi" style="' + chip + 'background:#fdf0f0;border:1px solid #f3c9c9;color:#b42318">✕ <b data-sp-fail style="font-weight:700"></b></span>' +
          '<span data-sp-chip="track" style="flex:1;min-width:24px;height:4px;border-radius:4px;background:#e5eef0;overflow:hidden;margin-left:4px"><span data-sp-bar style="display:block;width:0;height:100%;background:#8a5a2e"></span></span>' +
        '</div>' +
      '</div>';
    box.querySelector('[data-sp-ok]').addEventListener('click', function () {
      setDismissed(scheduleInfo.key || (lastState ? schedulePauseKey(lastState) : ''));
      hideSchedulePopup();
    });
    (document.body || document.documentElement).appendChild(box);
    return box;
  }

  function setCornerHidden(hidden) {
    var corner = document.getElementById(POPUP_ID);
    if (corner) corner.style.visibility = hidden ? 'hidden' : '';
  }

  function hideSchedulePopup() {
    var box = document.getElementById(SCHEDULE_POPUP_ID);
    if (box) box.remove();
    if (scheduleTick) { clearInterval(scheduleTick); scheduleTick = null; }
    setCornerHidden(false);
  }

  function renderSchedulePopup(state) {
    if (!isSchedulePause(state)) { scheduleLookupKey = ''; hideSchedulePopup(); return; }
    var key = schedulePauseKey(state);
    if (dismissedKey() === key) { hideSchedulePopup(); return; }
    loadScheduleInfo(key);
    var box = ensureSchedulePopup();
    var total = Math.max(0, Number(state.total) || 0), index = Math.max(0, Number(state.index) || 0);
    box.querySelector('[data-sp-profile]').textContent = scheduleInfo.profile ? String(scheduleInfo.profile) : 'Chiến dịch gửi tin';
    var pageFull = state.pageName ? String(state.pageName) : '';
    var pm = /^(\d{5,})\s+-\s+([\s\S]+)$/.exec(pageFull);
    var pageEl = box.querySelector('[data-sp-page]');
    pageEl.textContent = pm ? pm[2] : pageFull;
    pageEl.title = pageFull;
    box.querySelector('[data-sp-sep]').style.display = pageFull ? '' : 'none';
    box.querySelector('[data-sp-tag]').style.display = pageFull ? '' : 'none';
    var prog = box.querySelector('[data-sp-progress]');
    prog.style.display = total > 0 ? 'flex' : 'none';
    if (total > 0) {
      var sent = Math.min(index, total);
      box.querySelector('[data-sp-sent]').textContent = formatNumber(sent) + '/' + formatNumber(total);
      box.querySelector('[data-sp-ok-count]').textContent = formatNumber(state.successCount);
      box.querySelector('[data-sp-fail]').textContent = formatNumber(state.failureCount);
      box.querySelector('[data-sp-bar]').style.width = Math.round(sent * 100 / total) + '%';
    }
    var resume = box.querySelector('[data-sp-resume]');
    var titleEl = box.querySelector('[data-sp-title]');
    if (isDailyLimitWait(state)) { // 6.3.1: ĐÃ ĐỦ GIỚI HẠN HÔM NAY
      var dl = state.dailyLimit || {};
      var dlAt = dailyLimitResumeDate(state);
      var dlSent = Number(dl.sent) || Number(state.dailyLimitSent) || 0, dlLimit = Number(dl.limit) || Number(state.dailyLimitCount) || 0;
      if (titleEl) { titleEl.textContent = 'ĐÃ ĐỦ GIỚI HẠN HÔM NAY'; titleEl.title = 'Đã gửi thành công ' + formatNumber(dlSent) + ' / ' + formatNumber(dlLimit) + ' khách hôm nay (giới hạn gửi mỗi ngày).'; }
      resume.textContent = (dlLimit > 0 ? 'Hôm nay ' + formatNumber(dlSent) + ' / ' + formatNumber(dlLimit) + ' khách · ' : '') + (dlAt ? 'gửi tiếp ' + fullClock(dlAt) + ' · còn ' + untilClock(dlAt) : 'gửi tiếp lúc 00:00');
      resume.title = 'Đã gửi đủ giới hạn khách thành công của hôm nay. Khách chưa gửi được giữ nguyên' + (dlAt ? '; tự gửi tiếp lúc ' + fullClock(dlAt) : '') + '.';
      resume.style.whiteSpace = 'normal'; // dòng dài (số khách + giờ + đếm ngược) xuống hàng, không cắt mất đếm ngược
    } else {
    resume.style.whiteSpace = 'nowrap';
    if (titleEl) { titleEl.textContent = 'TẠM DỪNG THEO LỊCH'; titleEl.title = ''; }
    var at = scheduleInfo.key === key ? resumeAt(scheduleInfo.resumeTime) : null;
    resume.textContent = at
      ? 'Chạy lại ' + fullClock(at) + ' · còn ' + untilClock(at)
      : 'Chạy lại khi hết giờ dừng';
    resume.title = at ? 'Tự chạy tiếp lúc ' + fullClock(at) + ' (còn ' + untilClock(at) + ')' : 'Tự chạy tiếp khi hết giờ tạm dừng theo lịch.';
    }
    setCornerHidden(true);
    /* 2.6.2: đếm ngược theo giây → làm mới mỗi giây (trước 30 giây) khi popup đang hiện. */
    if (!scheduleTick) scheduleTick = setInterval(function () { if (lastState && isSchedulePause(lastState)) renderSchedulePopup(lastState); else hideSchedulePopup(); }, 1000);
  }

  function render(state) {
    lastState = state || {};
    var popup = ensurePopup();
    var view = describeState(lastState);
    var title = popup.querySelector('[data-armkt-status-title]');
    var detail = popup.querySelector('[data-armkt-status-detail]');

    var t = String(view.title || '');
    popup.setAttribute('data-armkt-state', t.indexOf('ĐANG CHẠY') === 0 ? 'running' : t.indexOf('ĐANG QUÉT') === 0 ? 'scanning' : t.indexOf('TẠM DỪNG') === 0 ? 'paused' : t.indexOf('ĐÃ XONG') === 0 ? 'done' : 'idle');
    if (title) title.textContent = view.title;
    if (detail) {
      detail.textContent = view.detail || '';
      detail.style.display = view.detail ? 'block' : 'none';
    }
    var held = popup.querySelector('[data-armkt-status-held]');
    if (held) held.style.display = document.documentElement.hasAttribute('data-armkt-ui-held') ? 'block' : 'none';
    try { renderSchedulePopup(lastState); } catch (_) {}
  }

  function requestStatus() {
    try {
      chrome.runtime.sendMessage({ action: ACTION_STATUS }, function (response) {
        try { void chrome.runtime.lastError; } catch (_) {}
        if (response && typeof response === 'object') render(response);
        else if (!lastState) render({ exists: false });
      });
    } catch (_) {
      if (!lastState) render({ exists: false });
    }
  }

  function startPolling() {
    if (pollTimer) clearInterval(pollTimer);
    requestStatus();
    pollTimer = setInterval(requestStatus, POLL_INTERVAL_MS);
  }

  // Nhận sự kiện gửi ngay lập tức để popup đổi trạng thái không phải chờ vòng poll.
  try {
    chrome.runtime.onMessage.addListener(function (message) {
      if (!message || message.action !== ACTION_EVENT || !message.state) return false;
      /* 2.7.3: mỗi lần tạm dừng theo lịch MỚI (kể cả ngay sau khi bấm TIẾP TỤC trong giờ tạm dừng — cùng mã chiến dịch và thời gian
       * đã chạy như lần trước) phải hiện lại popup TẠM DỪNG THEO LỊCH, dù trước đó đã bấm ✕ ẩn popup. */
      if (message.state.automaticSchedule && message.state.scheduleAction === 'pause') {
        try { sessionStorage.removeItem('armkt_schedule_popup_dismissed_v1'); } catch (_) {}
      }
      render(message.state);
      return false;
    });
  } catch (_) {}

  try {
    var heldSeen = null; // chỉ vẽ lại khi cờ thật sự đổi (tránh vòng lặp với bộ theo dõi của commerce-license.js)
    new MutationObserver(function () {
      var now = document.documentElement.hasAttribute('data-armkt-ui-held');
      if (now === heldSeen) return;
      heldSeen = now;
      var held = document.querySelector('#' + POPUP_ID + ' [data-armkt-status-held]');
      if (held) held.style.display = now ? 'block' : 'none';
    })
      .observe(document.documentElement, { attributes: true, attributeFilter: ['data-armkt-ui-held'] });
  } catch (_) {}

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      ensurePopup();
      startPolling();
    }, { once: true });
  } else {
    ensurePopup();
    startPolling();
  }
})();

/* =========================================================
 * 2.1.0: POPUP TỰ ĐÓNG HỒ SƠ RẢNH (đếm ngược 10 giây)
 * - Nền (control_poll_background.js) gửi ARMKT_IDLE_CLOSE_POPUP_V1 op=show kèm deadline; popup chỉ hiển thị theo deadline đó
 *   (thẻ bị ẩn / trình duyệt hãm bộ hẹn giờ vẫn đúng giờ vì nền tự đếm).
 * - GIỮ HỒ SƠ MỞ, hoặc người dùng bấm / gõ phím trên trang (sự kiện thật) → keep. ĐÓNG NGAY → close.
 * - Màu theo popup NUÔI HỒ SƠ trên web: đầu popup nâu chuyển đậm → nhạt như ĐỒNG HỒ THỜI GIAN CHẠY RMKT; có bản tối
 *   (html[data-armkt-theme=dark]). Cửa sổ hồ sơ nhỏ: popup tự gọn, không vượt quá cửa sổ.
 * Chỉ khung chính của thẻ; không đụng luồng gửi / quét.
 * ========================================================= */
(function () {
  'use strict';
  if (window.top !== window || window.__armktIdleClosePopupLoaded) return;
  window.__armktIdleClosePopupLoaded = true;

  var ID = 'armkt_idle_close_popup', CSS_ID = 'armkt_idle_close_css', C = 157.08;
  var cur = null, tick = null, hideTimer = null;
  var P = '#' + ID;
  var CSS = [
    P + '{all:initial;position:fixed;z-index:2147483646;left:50%;top:50%;transform:translate(-50%,-50%);width:min(400px,calc(100vw - 16px));max-height:calc(100vh - 16px);overflow:auto;overscroll-behavior:contain;box-sizing:border-box;',
    '--c:#8a5a2e;--soft:#f7efe6;--ink:#6f4622;background:#fff;border:1px solid #e2e8f0;border-radius:12px;box-shadow:0 18px 44px -18px rgba(15,23,42,.45);',
    'font-family:"Segoe UI",Roboto,"Helvetica Neue",Arial,"Noto Sans",sans-serif;color:#0f172a;text-align:left;line-height:1.45}',
    P + ' *{box-sizing:border-box;font-family:inherit}',
    P + ' .aic-h{display:flex;align-items:center;gap:9px;padding:8px 10px 8px 12px;color:#fff;background:linear-gradient(100deg,#4a2f16 0%,#6f4622 55%,#9a6a3c 100%)}',
    P + ' .aic-ic{flex:0 0 auto;display:inline-flex;width:26px;height:26px;border-radius:8px;background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.22);align-items:center;justify-content:center}',
    P + ' .aic-t{font-weight:700;font-size:13.5px;letter-spacing:.05em;white-space:nowrap;color:#fff7ec}',
    '@supports (text-box:trim-both cap alphabetic){' + P + ' .aic-t{text-box:trim-both cap alphabetic;padding:calc((1.45em - 1cap)/2) 0}}@supports not (text-box:trim-both cap alphabetic){' + P + ' .aic-t{position:relative;top:-.07em}}', /* 3.2.0: chữ đúng giữa đầu hộp, chiều cao giữ nguyên */
    P + ' .aic-pill{margin-left:auto;padding:2px 9px;border-radius:7px;background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.22);color:#fff;font-size:11.5px;font-weight:600;white-space:nowrap}',
    P + ' .aic-b{padding:8px 12px 11px;font-size:12.5px}',
    P + ' .aic-row{display:flex;align-items:center;gap:6px;min-width:0}',
    P + ' .aic-row b{font-weight:700;white-space:nowrap}',
    P + ' .aic-sep{color:#cbd5e1}',
    P + ' .aic-tag{flex:0 0 auto;padding:0 6px;border-radius:5px;background:var(--c);color:#fff;font-size:10px;font-weight:700;letter-spacing:.04em}',
    P + ' .aic-page{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#475569}',
    P + ' .aic-main{display:flex;align-items:center;gap:12px;margin-top:9px}',
    P + ' .aic-ring{position:relative;flex:0 0 auto;width:58px;height:58px}',
    P + ' .aic-ring svg{display:block;width:100%;height:100%;transform:rotate(-90deg)}',
    P + ' .aic-trk{stroke:var(--soft)}',
    P + ' .aic-val{stroke:var(--c);transition:stroke-dashoffset .25s linear,stroke .3s}',
    P + ' .aic-ring.is-warn .aic-val{stroke:#b45309}',
    P + ' .aic-num{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;font-weight:700;font-size:20px;line-height:1;color:var(--ink)}',
    P + ' .aic-num small{font-size:9.5px;font-weight:600;color:#64748b;margin-top:2px}',
    P + ' .aic-why{font-size:12px;color:#475569}',
    P + ' .aic-why b{color:#0f172a;font-weight:700}',
    P + ' .aic-chips{display:flex;flex-wrap:wrap;gap:5px;margin-top:5px}',
    P + ' .aic-chip{display:inline-flex;align-items:center;padding:1px 8px;border-radius:7px;white-space:nowrap;font-size:11px;background:#f8fafc;border:1px solid #e2e8f0;color:#475569}',
    P + ' .aic-act{display:flex;gap:8px;margin-top:10px}',
    P + ' .aic-btn{flex:1;height:30px;margin:0;padding:0 8px;border-radius:8px;font-size:12px;font-weight:700;letter-spacing:.02em;cursor:pointer;line-height:28px}',
    P + ' .aic-keep{border:1px solid var(--c);background:var(--c);color:#fff}',
    P + ' .aic-keep:hover{background:#74491f}',
    P + ' .aic-now{border:1px solid #e2e8f0;background:#fff;color:#475569}',
    P + ' .aic-now:hover{background:#f8fafc}',
    P + ' .aic-note{margin-top:7px;font-size:11px;color:#64748b}',
    P + '.is-done .aic-act{display:none}',
    'html[data-armkt-theme=dark] ' + P + '{--c:#dcb07f;--soft:#2a2015;--ink:#dcb07f;background:#12232d;border-color:#293d48;color:#e4edf1}',
    'html[data-armkt-theme=dark] ' + P + ' .aic-h{background:linear-gradient(100deg,#2a1c0e 0%,#4a3219 55%,#7a5530 100%)}',
    'html[data-armkt-theme=dark] ' + P + ' .aic-tag{color:#16141a}',
    'html[data-armkt-theme=dark] ' + P + ' .aic-keep{background:rgba(24,163,131,.16);border-color:rgba(95,208,178,.55);color:#7fe0c6}',
    'html[data-armkt-theme=dark] ' + P + ' .aic-keep:hover{background:rgba(24,163,131,.26)}',
    'html[data-armkt-theme=dark] ' + P + ' .aic-row b,html[data-armkt-theme=dark] ' + P + ' .aic-why b{color:#e4edf1}',
    'html[data-armkt-theme=dark] ' + P + ' .aic-page,html[data-armkt-theme=dark] ' + P + ' .aic-why,html[data-armkt-theme=dark] ' + P + ' .aic-num small,html[data-armkt-theme=dark] ' + P + ' .aic-note{color:#98adb8}',
    'html[data-armkt-theme=dark] ' + P + ' .aic-sep{color:#3b5260}',
    'html[data-armkt-theme=dark] ' + P + ' .aic-ring.is-warn .aic-val{stroke:#e8a23a}',
    'html[data-armkt-theme=dark] ' + P + ' .aic-chip{background:#16232a;border-color:#293d48;color:#98adb8}',
    'html[data-armkt-theme=dark] ' + P + ' .aic-now{background:#16232a;border-color:#293d48;color:#98adb8}',
    /* cửa sổ hồ sơ nhỏ (xếp lưới): gọn dần, luôn còn số đếm + 2 nút */
    '@media (max-height:330px){' + P + ' .aic-note,' + P + ' .aic-chips{display:none}' + P + ' .aic-b{padding:6px 10px 8px}' + P + ' .aic-main{margin-top:6px;gap:9px}' + P + ' .aic-ring{width:44px;height:44px}' + P + ' .aic-num{font-size:16px}' + P + ' .aic-act{margin-top:7px}' + P + ' .aic-btn{height:26px;line-height:24px;font-size:11.5px}}',
    '@media (max-height:250px){' + P + ' .aic-row{display:none}' + P + ' .aic-why{font-size:11.5px}}',
    '@media (max-width:360px){' + P + ' .aic-pill,' + P + ' .aic-page{display:none}}',
    /* 2.0.8: popup TỰ ĐÓNG HỒ SƠ đang hiện → ẩn các popup thông báo trước đó (GỬI THÀNH CÔNG / chờ lệnh CHẠY TIẾP, PAGE HẾT KHÁCH,
     * KHÔNG TÌM THẤY PAGE, QUÉT XONG, chờ Facebook giới hạn) để không đè lên; popup tắt (giữ mở / đã đóng) thì chúng hiện lại. */
    'html.armkt-idle-open #autoRMKTSendSuccessOverlay,html.armkt-idle-open #autoRMKTServerEmptyOverlay,html.armkt-idle-open #autoRMKTPageNotFoundOverlay,' +
      'html.armkt-idle-open #autoRMKTScanSuccessOverlay,html.armkt-idle-open #armkt_auto_scan_exhausted_overlay,html.armkt-idle-open #autoRMKTRateLimitWaitOverlay{display:none!important}'
  ].join('\n');

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmt(n) { try { return Math.max(0, Number(n) || 0).toLocaleString('vi-VN'); } catch (_) { return String(n || 0); } }
  function ensureCss() {
    if (document.getElementById(CSS_ID)) return;
    var st = document.createElement('style'); st.id = CSS_ID; st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }
  function box() { return document.getElementById(ID); }
  function stopUserWatch() { document.removeEventListener('pointerdown', onUser, true); document.removeEventListener('keydown', onUser, true); }
  function remove() { clearInterval(tick); tick = null; clearTimeout(hideTimer); hideTimer = null; stopUserWatch(); var b = box(); if (b) b.remove(); cur = null; try { document.documentElement.classList.remove('armkt-idle-open'); } catch (_) {} }
  function send(result) {
    if (!cur || cur.decided) return;
    cur.decided = true; stopUserWatch();
    try { chrome.runtime.sendMessage({ action: 'ARMKT_IDLE_CLOSE_DECIDE_V1', offer_id: cur.offer_id, result: result }, function () { void chrome.runtime.lastError; }); } catch (_) {}
    showResult(result === 'close' ? 'close' : 'keep', '');
  }
  function onUser(e) {
    if (!e || e.isTrusted === false) return;
    var b = box(); if (b && e.target && b.contains(e.target)) return;
    send('keep');
  }
  function showResult(result, detail) {
    var b = box(); if (!b) return;
    clearInterval(tick); tick = null; stopUserWatch();
    b.classList.add('is-done');
    var why = b.querySelector('[data-aic-why]'), pill = b.querySelector('[data-aic-pill]'), note = b.querySelector('[data-aic-note]');
    if (result === 'close') {
      if (why) why.innerHTML = '<b>Đang đóng hồ sơ…</b> Máy chủ kiểm tra lại rồi gửi lệnh đóng cho Tool AutoRMKT.';
      if (pill) pill.textContent = 'Đang đóng…';
      if (note) note.textContent = 'Nếu hồ sơ vẫn mở là máy chủ thấy hồ sơ không còn rảnh.';
    } else {
      if (why) why.innerHTML = result === 'keep' ? 'Đã <b>giữ hồ sơ mở</b>. Vẫn rảnh thêm 2 phút thì sẽ hỏi lại.'
        : (result === 'busy' ? 'Tiện ích đang <b>CHẠY / QUÉT</b> — giữ hồ sơ mở.' : 'Không đóng: <b>' + esc(detail || 'đang mất kết nối / máy chủ bảo trì') + '</b>.');
      if (pill) pill.textContent = 'Đã hủy';
      if (note) note.textContent = 'Popup tự ẩn sau vài giây.';
    }
    clearTimeout(hideTimer);
    hideTimer = setTimeout(remove, result === 'close' ? 8000 : 3500);
  }
  function paint() {
    var b = box(); if (!b || !cur) return;
    var left = Math.max(0, Math.ceil((cur.deadline - Date.now()) / 1000));
    var total = Math.max(1, cur.seconds);
    var num = b.querySelector('[data-aic-num]'), sec = b.querySelector('[data-aic-sec]'), val = b.querySelector('[data-aic-val]'), ring = b.querySelector('[data-aic-ring]'), pill = b.querySelector('[data-aic-pill]');
    if (num) num.textContent = String(left);
    if (sec) sec.textContent = String(left);
    if (val) val.style.strokeDashoffset = (C * (1 - left / total)).toFixed(2);
    if (ring) ring.classList.toggle('is-warn', left <= 3);
    if (pill) pill.textContent = left > 0 ? 'Đóng sau ' + left + ' giây' : 'Đang đóng…';
  }
  function show(m) {
    if (!m || !m.offer_id || !(Number(m.deadline) > Date.now())) return;
    if (cur && cur.offer_id === m.offer_id) return;
    remove(); ensureCss();
    cur = { offer_id: String(m.offer_id), deadline: Number(m.deadline), seconds: Math.max(1, Number(m.seconds) || 10), decided: false };
    var b = document.createElement('div');
    b.id = ID; b.setAttribute('role', 'alertdialog'); b.setAttribute('aria-live', 'assertive'); b.setAttribute('aria-label', 'Tự đóng hồ sơ');
    var page = m.page_id ? '<span class="aic-sep">|</span><span class="aic-tag">PAGE</span><span class="aic-page" title="' + esc(m.page_id + (m.page_name ? ' - ' + m.page_name : '')) + '">' + esc(m.page_id + (m.page_name ? ' - ' + m.page_name : '')) + '</span>' : '';
    b.innerHTML =
      '<div class="aic-h"><span class="aic-ic"><svg width="13" height="13" viewBox="0 0 14 14" aria-hidden="true"><path d="M7 1.6v5" stroke="#fff" stroke-width="1.9" stroke-linecap="round"/><path d="M4.1 3.6a4.6 4.6 0 1 0 5.8 0" fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round"/></svg></span>' +
        '<div class="aic-t">TỰ ĐÓNG HỒ SƠ</div><span class="aic-pill" data-aic-pill></span></div>' +
      '<div class="aic-b">' +
        '<div class="aic-row"><b>' + esc(m.profile || '') + '</b>' + page + '</div>' +
        '<div class="aic-main"><div class="aic-ring" data-aic-ring><svg viewBox="0 0 58 58" aria-hidden="true"><circle class="aic-trk" cx="29" cy="29" r="25" fill="none" stroke-width="5"/><circle class="aic-val" data-aic-val cx="29" cy="29" r="25" fill="none" stroke-width="5" stroke-linecap="round" stroke-dasharray="157.08" stroke-dashoffset="0"/></svg>' +
          '<div class="aic-num"><span data-aic-num></span><small>giây</small></div></div>' +
          '<div><div class="aic-why" data-aic-why>Tiện ích <b>không chạy, không quét</b>' + (m.idle_since_at ? ' từ ' + esc(m.idle_since_at) : '') + ' (' + esc(Math.max(2, Number(m.idle_minutes) || 2)) + ' phút). Hồ sơ sẽ <b>tự đóng</b> sau <b data-aic-sec></b> giây.</div>' +
          '<div class="aic-chips"><span class="aic-chip">Hồ sơ do máy chủ mở</span>' + (Number(m.sent) > 0 ? '<span class="aic-chip">Đã gửi ' + esc(fmt(m.sent)) + '</span>' : '') + '</div></div></div>' +
        '<div class="aic-act"><button type="button" class="aic-btn aic-keep" data-aic-keep title="Không đóng; vẫn rảnh thêm 2 phút thì hỏi lại">GIỮ HỒ SƠ MỞ</button><button type="button" class="aic-btn aic-now" data-aic-now>ĐÓNG NGAY</button></div>' +
        '<div class="aic-note" data-aic-note>Bấm vào trang / bắt đầu CHẠY hoặc QUÉT cũng giữ hồ sơ mở.</div>' +
      '</div>';
    (document.body || document.documentElement).appendChild(b);
    try { document.documentElement.classList.add('armkt-idle-open'); } catch (_) {}
    b.querySelector('[data-aic-keep]').addEventListener('click', function () { send('keep'); });
    b.querySelector('[data-aic-now]').addEventListener('click', function () { send('close'); });
    paint();
    tick = setInterval(paint, 250);
    setTimeout(function () { if (cur && !cur.decided) { document.addEventListener('pointerdown', onUser, true); document.addEventListener('keydown', onUser, true); } }, 600);
  }

  try {
    chrome.runtime.onMessage.addListener(function (m) {
      if (!m || m.action !== 'ARMKT_IDLE_CLOSE_POPUP_V1') return false;
      if (m.op === 'show') show(m);
      else if (m.op === 'result' && cur && cur.offer_id === String(m.offer_id || '')) { cur.decided = true; showResult(String(m.result || ''), String(m.detail || '')); }
      return false;
    });
  } catch (_) {}
  // Thẻ vừa tải lại giữa lúc đếm ngược: hỏi nền để hiện tiếp đúng giờ còn lại.
  try { chrome.runtime.sendMessage({ action: 'ARMKT_IDLE_CLOSE_STATE_V1' }, function (r) { void chrome.runtime.lastError; if (r && r.op === 'show') show(r); }); } catch (_) {}
})();

/* =========================================================
 * 2.0.4 (tiện ích): KHOÁC GIAO DIỆN CHUNG CHO POPUP (đồng bộ theo popup TỰ ĐÓNG HỒ SƠ)
 * - Không viết lại các hàm dựng popup cũ (nhiều tệp, nhiều bản Demo / Firefox khác nhau). Khi một popup quen biết được gắn vào trang,
 *   bộ này SẮP XẾP LẠI chính các phần tử của nó: đầu popup màu chuyển đậm → nhạt (biểu tượng + tiêu đề + nút ✕ cũ), thân popup
 *   (các dòng cũ, nút cũ). Phần tử được DI CHUYỂN, không sao chép → mọi sự kiện, đếm ngược, cập nhật chữ của mã cũ vẫn chạy.
 * - Phần tử mà mã cũ thêm vào sau (vd. dòng "Tự kiểm tra lệnh CHẠY TIẾP…") tự được đưa vào thân popup.
 * - Màu theo bảng trong demo: giữ màu cũ, màu cũ khó nhìn thì đổi tông đậm (xanh dương, tím, cam đất, hổ phách, đỏ, hồng đỏ,
 *   xanh lá, chàm, xanh ngọc, xám xanh). Có bản tối (html[data-armkt-theme=dark]).
 * - Lỗi trong bộ khoác không làm hỏng popup: popup giữ nguyên giao diện cũ.
 * ========================================================= */
(function () {
  'use strict';
  if (window.top !== window || window.__armktPopupSkinLoaded) return;
  window.__armktPopupSkinLoaded = true;

  var ICON = {
    check: '<path d="M3 7.5l2.6 2.6L11 4.6" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
    send: '<path d="M2 7l10-4.5L8.2 12 6.6 8.2z" fill="none" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/>',
    db: '<ellipse cx="7" cy="3.6" rx="4.3" ry="1.7" fill="none" stroke="#fff" stroke-width="1.4"/><path d="M2.7 3.6v6.6c0 .9 1.9 1.7 4.3 1.7s4.3-.8 4.3-1.7V3.6M2.7 6.9c0 .9 1.9 1.7 4.3 1.7s4.3-.8 4.3-1.7" fill="none" stroke="#fff" stroke-width="1.4"/>',
    search: '<circle cx="6" cy="6" r="3.6" fill="none" stroke="#fff" stroke-width="1.6"/><path d="M8.7 8.7L12 12" stroke="#fff" stroke-width="1.7" stroke-linecap="round"/>',
    clock: '<circle cx="7" cy="7" r="5" fill="none" stroke="#fff" stroke-width="1.5"/><path d="M7 4.2V7l2 1.4" fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round"/>',
    img: '<rect x="1.8" y="2.6" width="10.4" height="8.8" rx="1.6" fill="none" stroke="#fff" stroke-width="1.4"/><path d="M3.6 9.6l2.3-2.6 1.8 1.8 1.3-1.2 1.6 2" fill="none" stroke="#fff" stroke-width="1.3" stroke-linejoin="round"/>',
    lock: '<rect x="3" y="6.2" width="8" height="5.8" rx="1.3" fill="none" stroke="#fff" stroke-width="1.5"/><path d="M4.9 6.2V4.6a2.1 2.1 0 0 1 4.2 0v1.6" fill="none" stroke="#fff" stroke-width="1.5"/>',
    alert: '<path d="M7 2.2l5.2 9.2H1.8z" fill="none" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/><path d="M7 5.8v2.6" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/><circle cx="7" cy="10.1" r=".85" fill="#fff"/>',
    pause: '<rect x="3.3" y="2.6" width="2.6" height="8.8" rx=".9" fill="#fff"/><rect x="8.1" y="2.6" width="2.6" height="8.8" rx=".9" fill="#fff"/>',
    tag: '<path d="M12.3 7.7 7.7 12.3a1 1 0 0 1-1.4 0L1.8 7.8V1.8h6l4.5 4.5a1 1 0 0 1 0 1.4Z" fill="none" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/><circle cx="4.6" cy="4.6" r="1" fill="#fff"/>',
    gear: '<circle cx="7" cy="7" r="2" fill="none" stroke="#fff" stroke-width="1.5"/><path d="M7 1.6v1.6M7 10.8v1.6M1.6 7h1.6M10.8 7h1.6M3.2 3.2l1.1 1.1M9.7 9.7l1.1 1.1M3.2 10.8l1.1-1.1M9.7 4.3l1.1-1.1" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/>'
  };
  /* Popup quen biết: sel = phần tử ngoài cùng (lớp nền) · box = thẻ popup trong đó (bỏ trống = chính sel) · title = tiêu đề
   * ('text' = dòng chữ đầu tiên nằm trực tiếp trong thẻ) · close = nút ✕ cũ · hide = biểu tượng tròn cũ · dissolve = khối đầu cũ
   * · gon = kiểu gọn (3.2.0). */
  var RECIPES = [
    { sel: '#autoRMKTSendSuccessOverlay', box: '.autoRMKT-send-box', title: '.autoRMKT-send-text', close: '.autoRMKT-send-close', hide: '.autoRMKT-send-badge', pal: 'blue', icon: 'send' },
    { sel: '#autoRMKTServerEmptyOverlay', box: '.autoRMKT-server-empty-box', title: '.autoRMKT-server-empty-text', close: '.autoRMKT-server-empty-close', hide: '.autoRMKT-server-empty-badge', pal: 'violet', icon: 'db' },
    { sel: '#autoRMKTPageNotFoundOverlay', box: '.autoRMKT-page-not-found-box', title: '.autoRMKT-page-not-found-title', close: 'button', hide: '.autoRMKT-page-not-found-badge', pal: 'rust', icon: 'search' },
    { sel: '#autoRMKTRateLimitWaitOverlay', box: '.armkt-rw-box', title: '.armkt-rw-title', close: '.armkt-rw-close', hide: '.armkt-rw-badge', pal: 'amber', icon: 'clock' },
    { sel: '#armkt-img-confirm', box: '.cf-box', title: '.cf-title', hide: '.cf-ic', dissolve: '.cf-head', pal: 'red', icon: 'img', gon: true },
    { sel: '#autoRMKTImageErrorOverlay', box: '.box,.autoRMKT-imgerr-box', title: '.autoRMKT-imgerr-text', titleText: true, close: '.autoRMKT-imgerr-close,:scope>button', hide: '.armkt-pop-icon,.autoRMKT-imgerr-badge', pal: 'red', icon: 'img' },
    { sel: '#autoRMKTLoginErrorPushOverlay', box: '.box', titleText: true, close: ':scope>button', hide: '.armkt-pop-icon', pal: 'red', icon: 'lock' },
    { sel: '#autoRMKTFacebookSessionOverlay', box: '.armkt-session-box', title: '.armkt-session-title', pal: 'red', icon: 'pause', wide: true },
    { sel: '#armktInvalidViaBackdrop', box: '[role=alertdialog]', title: '#armktInvalidViaTitle', dissolve: '.armkt-identity-error-header', hideFirstOfDissolve: true, pal: 'red', icon: 'alert', gon: true },
    { sel: '#autoRMKTScanSuccessOverlay', box: '.autoRMKT-scan-box', title: '.autoRMKT-scan-text', close: '.autoRMKT-scan-close', hide: '.autoRMKT-scan-badge', pal: 'green', icon: 'check' },
    { sel: '#armkt_auto_scan_exhausted_overlay', box: ':scope>div', titleIndex: 1, hideIndex: 0, pal: 'teal', icon: 'check' },
    { sel: '#armkt-maintenance-notice', title: '#armkt-maintenance-title', hide: '.armkt-maint-icon', pal: 'slate', icon: 'gear', gon: true, standalone: true }
  ];
  var SEL_ALL = RECIPES.map(function (r) { return r.sel; }).join(',');
  var P = '.ask';
  var PAL = {
    blue: ['#0c2d57', '#1d4f91', '#3d7fcf', '#1d5aa6', '#e8f0fb', '#174a87', '#08182e', '#123462', '#285a96', '#8fb9ec', '#14263b'],
    violet: ['#2e1065', '#5b21b6', '#8a63d2', '#6d3fc0', '#f1ecfb', '#5b21b6', '#1a0b3b', '#3a1a75', '#5f43a0', '#bba3ee', '#231a38'],
    indigo: ['#1e1b4b', '#3f3a9e', '#6f68d4', '#4a43b8', '#ecebfa', '#3a3494', '#121031', '#28246a', '#4a449c', '#a9a4f0', '#1c1b36'],
    rust: ['#4a1a06', '#8a3412', '#c25a26', '#a8431a', '#fbeee6', '#8a3412', '#2a0f05', '#55210c', '#88401b', '#f0a37a', '#33190e'],
    amber: ['#43280a', '#7a4a0e', '#b07a1c', '#935f0f', '#fbf2e2', '#7a4a0e', '#251606', '#4a2d09', '#7a5216', '#e6b968', '#2e2412'],
    red: ['#4c0b0b', '#931c1c', '#cc4747', '#b42323', '#fdeeee', '#991b1b', '#2a0707', '#5a1414', '#8e2f2f', '#f19a9a', '#341a1a'],
    rose: ['#4c0519', '#9f1239', '#d4486c', '#b3164a', '#fdeef2', '#9f1239', '#2a030e', '#5e0b23', '#93304d', '#f39ab4', '#351822'],
    green: ['#053d2c', '#057556', '#2f9f78', '#077a5a', '#e8f7f1', '#05634a', '#03231a', '#064a37', '#1f7158', '#7fdcb8', '#123a2f'],
    teal: ['#042f2e', '#0f6b65', '#2b9a92', '#0f766e', '#e6f6f4', '#0f5f59', '#021c1b', '#0a4643', '#1f6f69', '#7ed9cf', '#123634'],
    slate: ['#0b2530', '#10414d', '#155865', '#3f4f66', '#eef1f5', '#334155', '#0b2530', '#10414d', '#155865', '#b4c2d6', '#1c2633'] /* 3.2.0: đầu hộp SERVER ĐANG BẢO TRÌ cùng màu hộp quyền / xung đột tiện ích */
  };
  function palCss(name, v) {
    return P + '[data-ask-pal=' + name + ']{--ask-h1:' + v[0] + ';--ask-h2:' + v[1] + ';--ask-h3:' + v[2] + ';--ask-c:' + v[3] + ';--ask-soft:' + v[4] + ';--ask-ink:' + v[5] + '}' +
      'html[data-armkt-theme=dark] ' + P + '[data-ask-pal=' + name + ']{--ask-h1:' + v[6] + ';--ask-h2:' + v[7] + ';--ask-h3:' + v[8] + ';--ask-c:' + v[9] + ';--ask-soft:' + v[10] + ';--ask-ink:' + v[9] + '}';
  }
  var DARK = 'html[data-armkt-theme=dark] ';
  /* 3.2.0: KIỂU GỌN cho các hộp từng bị cắt ở cửa sổ thu nhỏ + hộp SERVER ĐANG BẢO TRÌ / ĐỒNG BỘ THẺ PANCAKE: đầu 34px, thân tự cuộn, hàng
   * nút luôn nằm trong hộp. .ask-gon do công thức (gon) hoặc CHƯA ĐỐI CHIẾU ĐƯỢC (remote_continue_command_patch_v2.js) gắn;
   * hộp LỖI GỬI ẢNH chỉ gọn khi đang hiện khung trả khách (.armkt-ir-box). #armkt-x: tăng độ ưu tiên, không có phần tử này. */
  var G0 = P + ':is(.ask-gon,:has(.armkt-ir-box:not([style*=none])))', G = G0.slice(0, -1) + ',#armkt-x)', GB = G + ' .ask-b';
  var CSS = Object.keys(PAL).map(function (k) { return palCss(k, PAL[k]); }).join('') +
    /* Đã ĐẨY LÊN SERVER (cùng popup QUÉT, lớp is-server-push-success) → màu chàm */
    P + '.is-server-push-success{--ask-h1:#1e1b4b;--ask-h2:#3f3a9e;--ask-h3:#6f68d4;--ask-c:#4a43b8;--ask-soft:#ecebfa;--ask-ink:#3a3494}' +
    DARK + P + '.is-server-push-success{--ask-h1:#121031;--ask-h2:#28246a;--ask-h3:#4a449c;--ask-c:#a9a4f0;--ask-soft:#1c1b36;--ask-ink:#a9a4f0}' +
    SEL_ALL.split(',').filter(function (s) { return s !== '#armkt-maintenance-notice'; }).join(',') + '{background:rgba(15,23,42,.38)!important}' +
    P + '{display:block!important;box-sizing:border-box!important;width:min(400px,calc(100vw - 16px))!important;min-width:0!important;max-width:calc(100vw - 16px)!important;max-height:calc(100vh - 16px)!important;overflow:auto!important;' +
      'padding:0!important;margin:0!important;background:#fff!important;color:#0f172a!important;border:1px solid #e2e8f0!important;border-radius:12px!important;' +
      'box-shadow:0 18px 44px -18px rgba(15,23,42,.45)!important;text-align:left!important;font:400 12.5px/1.45 "Segoe UI",Roboto,"Helvetica Neue",Arial,"Noto Sans",sans-serif!important;text-transform:none!important;letter-spacing:0!important}' +
    P + '.ask-wide{width:min(560px,calc(100vw - 16px))!important}' +
    P + ' *{font-family:inherit!important;text-transform:none!important}' +
    P + ' .ask-h{display:flex!important;align-items:center;gap:9px;min-width:0;padding:8px 10px 8px 12px!important;margin:0!important;color:#fff!important;background:linear-gradient(100deg,var(--ask-h1) 0%,var(--ask-h2) 55%,var(--ask-h3) 100%)!important;border:0!important;position:sticky;top:0;z-index:1}' +
    P + ' .ask-ic{flex:0 0 auto;display:inline-flex!important;width:26px;height:26px;border-radius:8px;background:rgba(255,255,255,.16)!important;border:1px solid rgba(255,255,255,.22)!important;align-items:center;justify-content:center}' +
    P + ' .ask-t{flex:1 1 auto;min-width:0;color:#fff9f0!important;font-size:13.5px!important;font-weight:700!important;letter-spacing:.05em!important;line-height:1.3!important;text-align:left!important}' +
    P + ' .ask-t *{color:inherit!important;font-size:inherit!important;font-weight:inherit!important;letter-spacing:inherit!important;margin:0!important;line-height:inherit!important;text-align:left!important;background:transparent!important}' +
    P + ' .ask-t, ' + P + ' .ask-t *{text-transform:uppercase!important}' +
    /* 3.2.0: chữ tiêu đề đúng giữa đầu hộp (cắt khoảng trống trên / dưới chữ hoa rồi bù đều hai phía → chiều cao đầu hộp giữ nguyên) */
    '@supports (text-box:trim-both cap alphabetic){' + P + ' .ask-t{text-box:trim-both cap alphabetic;padding:calc((1.3em - 1cap)/2) 0!important}}' +
    '@supports not (text-box:trim-both cap alphabetic){' + P + ' .ask-t{position:relative;top:-.07em}}' + /* Firefox, Chrome cũ chưa có text-box: chữ thấp hơn tâm khoảng 1px → nhích lên */
    P + ' .ask-x{position:static!important;flex:0 0 auto;width:24px!important;height:24px!important;margin:0 0 0 auto!important;padding:0!important;border:0!important;border-radius:7px!important;background:rgba(255,255,255,.14)!important;color:#fff!important;font-size:15px!important;font-weight:600!important;line-height:24px!important;text-align:center!important;opacity:1!important;cursor:pointer}' +
    P + ' .ask-x:hover{background:rgba(255,255,255,.26)!important}' +
    P + ' .ask-hide{display:none!important}' +
    P + ' .ask-b{padding:10px 12px 12px!important;margin:0!important;color:#334155!important;font-size:12.5px!important;font-weight:400!important;line-height:1.5!important;text-align:left!important}' +
    P + ' .ask-b>*{margin:0 0 6px!important;max-width:none!important;text-align:left!important}' +
    P + ' .ask-b>*:last-child{margin-bottom:0!important}' +
    P + ' .ask-b>br{display:none!important}' +
    P + ' .ask-b div,' + P + ' .ask-b span,' + P + ' .ask-b p,' + P + ' .ask-b small{font-size:12.5px!important;font-weight:400!important;line-height:1.5!important}' +
    P + ' .ask-b b,' + P + ' .ask-b strong{font-weight:700!important}' +
    /* dòng đầu thân popup đậm, cùng màu popup; nếu dòng đầu là khối nhiều dòng thì chỉ dòng đầu của khối đó */
    P + ' .ask-b>:first-child:not(button):not(:has(>p,>div,>small)),' + P + ' .ask-b>:first-child:has(>p,>div,>small)>:first-child{font-size:13.5px!important;font-weight:700!important;color:var(--ask-ink)!important}' +
    P + ' .ask-b small{color:#64748b!important;font-size:11.5px!important}' +
    /* ô ghi chú / chờ / link / lý do: nền nhạt cùng màu popup */
    P + ' .cf-wait,' + P + ' #armktInvalidViaUrl:not(:empty),' + P + ' .armkt-session-note,' + P + ' .armkt-rw-reason{display:block;padding:7px 10px!important;border-radius:8px!important;background:var(--ask-soft)!important;border:0!important;color:var(--ask-ink)!important;font-size:12px!important}' +
    /* nút trong thân: nút cuối = nút chính (tô màu), các nút khác viền */
    P + ' .ask-b button{display:inline-flex!important;align-items:center;justify-content:center;min-width:110px;height:30px!important;min-height:0!important;margin:4px 0 0!important;padding:0 14px!important;border-radius:8px!important;border:1px solid #e2e8f0!important;background:#fff!important;color:#475569!important;font-size:12px!important;font-weight:700!important;letter-spacing:.02em!important;line-height:1!important;cursor:pointer;box-shadow:none!important}' +
    P + ' .ask-b button:last-of-type{border-color:var(--ask-c)!important;background:var(--ask-c)!important;color:#fff!important}' +
    P + ' .ask-b>button{width:100%}' +
    P + ' .ask-b>div:has(>button){display:flex!important;gap:8px;justify-content:flex-end;flex-wrap:wrap;padding:6px 0 0!important;margin:4px 0 0!important;border:0!important;background:transparent!important;border-radius:0!important}' +
    P + ' .ask-b>div:has(>button)>button{flex:1 1 110px}' +
    /* bản tối */
    DARK + P + '{background:#12232d!important;border-color:#293d48!important;color:#e4edf1!important}' +
    DARK + P + ' .ask-b{color:#98adb8!important}' +
    DARK + P + ' .ask-b b,' + DARK + P + ' .ask-b strong{color:#e4edf1!important}' +
    DARK + P + ' .ask-b small{color:#7f979e!important}' +
    DARK + P + ' .ask-b button{background:#16232a!important;border-color:#293d48!important;color:#98adb8!important}' +
    DARK + P + ' .ask-b button:last-of-type{background:rgba(24,163,131,.16)!important;border-color:rgba(95,208,178,.55)!important;color:#7fe0c6!important}' +
    /* ---- 3.2.0: kiểu gọn (G) ---- max-width theo %: 100vw gồm cả thanh cuộn của trang nên hộp dễ chạm hai mép cửa sổ */
    G + '{--ag-ink:#17343e;--ag-mo:#566e77;--ag-line:#cfdfe2;--ag-nen:#fff;--ag-f:#0a866b;display:flex!important;flex:none;flex-direction:column;align-items:stretch;width:min(440px,calc(100vw - 16px))!important;max-width:calc(100% - 16px)!important;overflow:hidden!important;background:var(--ag-nen)!important;color:var(--ag-ink)!important;border-color:var(--ag-line)!important}' +
    DARK + G + '{--ag-ink:#e3eef2;--ag-mo:#a5bbc4;--ag-line:#2c4753;--ag-nen:#12232d;--ag-f:#70d8b3}' +
    G + ' .ask-h{flex:none;box-sizing:border-box;gap:8px;min-height:34px;padding:4px 10px 4px 12px!important}' +
    G + ' .ask-ic{width:18px;height:18px;border:0!important;border-radius:0;background:none!important}' +
    G + ' .ask-ic svg{width:18px;height:18px}' + G + '[data-ask-pal=slate] .ask-ic svg *{stroke:#84e2bf}' +
    G + ' .ask-t{font-size:15px!important;letter-spacing:0!important;color:#fff!important;overflow-wrap:anywhere}' +
    GB + '{flex:0 1 auto;min-height:0;box-sizing:border-box;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;padding:10px 12px 12px!important;color:var(--ag-ink)!important;font-size:13.5px!important;line-height:1.45!important}' +
    GB + ':has(button){padding-bottom:0!important}' +
    GB + '>*{margin:0 0 5px!important}' + GB + '>:last-child{margin-bottom:0!important}' +
    G0 + ' .ask-b :is(div,span,p,small){font-size:inherit!important;line-height:inherit!important}' +
    GB + ' :is(b,strong),' + GB + '>:first-child,' + GB + '>:first-child>:first-child{color:inherit!important}' +
    GB + ' :is(small,.crs-small,.armkt-identity-error-note,.armkt-ir-after){font-size:12px!important;line-height:1.4!important;color:var(--ag-mo)!important}' +
    /* hàng nút dính mép dưới thân hộp: chữ dài thì cuộn phía sau, nút luôn thấy */
    GB + ' :is(.cf-foot,.crs-foot,.armkt-maint-actions,.armkt-identity-error-foot){position:sticky;bottom:0;display:flex!important;flex-wrap:wrap;align-items:center;justify-content:flex-start!important;gap:6px 8px;margin:0!important;padding:5px 0 12px!important;border:0!important;background:var(--ag-nen)!important}' +
    GB + ' button{--ag-n:#0a866b;--ag-v:#08755e;--ag-c:#fff;--ag-r:#076b55;flex:none!important;width:auto!important;min-width:0!important;height:auto!important;min-height:32px!important;margin:0!important;padding:4px 12px!important;border:1px solid var(--ag-v)!important;border-radius:8px!important;background:var(--ag-n)!important;color:var(--ag-c)!important;font-size:13px!important;letter-spacing:0!important;line-height:1.25!important}' +
    GB + ' button:is(.cf-btn:not(.go),.armkt-maint-hide){--ag-n:#fff;--ag-v:#9fd3c5;--ag-c:#0a6c57;--ag-r:#e3f3ed}' +
    GB + ' button.cf-btn.go{--ag-n:#c0392b;--ag-v:#a93226;--ag-c:#fff;--ag-r:#a93226}' +
    DARK + GB + ' button{--ag-n:rgba(24,163,131,.16);--ag-v:rgba(95,208,178,.55);--ag-c:#7fe0c6;--ag-r:rgba(24,163,131,.26)}' +
    DARK + GB + ' button:is(.cf-btn:not(.go),.armkt-maint-hide){--ag-n:#0f2029;--ag-v:#2f5a52;--ag-c:#8fe3c9;--ag-r:#15392f}' +
    DARK + GB + ' button.cf-btn.go{--ag-n:rgba(214,73,60,.2);--ag-v:rgba(240,130,118,.55);--ag-c:#ffb4a6;--ag-r:rgba(214,73,60,.3)}' +
    GB + ' button:hover:not(:disabled){background:var(--ag-r)!important}' +
    GB + ' button:focus-visible{outline:2px solid var(--ag-f)!important;outline-offset:2px!important}' +
    /* từng hộp */
    '#armktInvalidViaBackdrop{padding:0!important}' +
    GB + ' .armkt-maint-detail{font-weight:400!important;margin:0 0 5px!important}' +
    GB + ' .cf-body,' + GB + '>div:has(>#armktInvalidViaMessage){padding:0!important}' +
    GB + ' :is(.cf-body,.armkt-image-error-reason){color:inherit!important}' +
    GB + ' .cf-wait{margin:6px 0 0!important}' +
    GB + ' :is(#armktInvalidViaUrl,.armkt-identity-error-action,.armkt-identity-error-note){margin:5px 0 0!important}' +
    GB + ' .armkt-identity-error-identifiers{padding:0!important;border-radius:0!important;background:none!important;color:inherit!important}' +
    GB + ' .armkt-identity-error-id-row{padding:3px 0!important;border-top:1px solid var(--ag-line)}' +
    GB + ' .armkt-identity-error-id-row span{color:inherit!important;font-size:12.5px!important;line-height:1.3!important}' +
    GB + ' :is(.armkt-ir-box,.armkt-ir-meta){font-size:12.5px!important;line-height:1.4!important}' +
    '@media(max-height:420px){' +
      G + '{border-radius:10px!important}' + G + ' .ask-h{padding:4px 10px!important}' + G + ' .ask-t{font-size:14px!important}' +
      GB + '{padding:8px 10px 10px!important;font-size:13px!important;line-height:1.4!important}' +
      GB + ' :is(small,.crs-small,.armkt-identity-error-note,.armkt-ir-after){font-size:11.5px!important;line-height:1.35!important}' +
      GB + ' :is(.cf-foot,.crs-foot,.armkt-maint-actions,.armkt-identity-error-foot){padding:3px 0 10px!important}' +
      GB + ' button{min-height:30px!important;padding:3px 11px!important;font-size:12.5px!important}}' +
    '@media(max-height:300px){' +
      G + '{width:min(480px,calc(100vw - 16px))!important}' + GB + '{padding-top:5px!important}' + GB + '>*{margin-bottom:4px!important}' +
      GB + ' .cf-wait,' + GB + ' .armkt-ir-box.armkt-ir-box{margin-top:4px!important;padding:0!important;background:none!important;color:inherit!important}' +
      GB + ' :is(.cf-foot,.crs-foot,.armkt-maint-actions,.armkt-identity-error-foot){padding:4px 0 7px!important}}' +
    /* hộp SERVER ĐANG BẢO TRÌ / ĐỒNG BỘ THẺ PANCAKE: giữa cửa sổ như các hộp khác (trước: sát mép trên) */
    'html #armkt-maintenance-notice' + P + '{inset:0!important;transform:none!important;height:fit-content!important;margin:auto!important;padding:0!important;gap:0!important;border:1px solid var(--ag-line)!important}' +
    'html #armkt-maintenance-notice' + P + ', html #armkt-maintenance-notice' + P + ' *{font-family:"Segoe UI",Roboto,Arial,sans-serif!important}';

  function ensureCss() {
    if (document.getElementById('armkt_popup_skin_css')) return;
    var st = document.createElement('style'); st.id = 'armkt_popup_skin_css'; st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }
  function q(root, sel) { try { return sel ? root.querySelector(sel) : null; } catch (_) { return null; } }
  function sweep(box) {
    var head = box.__askHead, body = box.__askBody;
    if (!head || !body) return;
    if (head.parentNode !== box) box.insertBefore(head, box.firstChild);
    if (body.parentNode !== box) box.appendChild(body);
    Array.prototype.slice.call(box.childNodes).forEach(function (n) {
      if (n === head || n === body) return;
      if (n.nodeType === 3 && !n.textContent.trim()) return;
      if (n.nodeType === 1 && n.tagName === 'STYLE') return;
      body.appendChild(n);
    });
  }
  function decorate(rec, root) {
    var box = rec.standalone ? root : (rec.box ? q(root, rec.box) : root.firstElementChild);
    if (!box) return;
    if (box.__askBody) { sweep(box); return; }
    /* 5.4.4 (web): khóa lúc ĐỒNG BỘ THẺ PANCAKE → cùng thẻ bảo trì nhưng màu xanh dương + biểu tượng thẻ. */
    var pkKind = rec.standalone && box.getAttribute('data-armkt-maint-kind') === 'pancake';
    var head = document.createElement('div'); head.className = 'ask-h';
    head.innerHTML = '<span class="ask-ic"><svg width="13" height="13" viewBox="0 0 14 14" aria-hidden="true">' + (ICON[pkKind ? 'tag' : rec.icon] || ICON.alert) + '</svg></span>';
    var t = document.createElement('div'); t.className = 'ask-t'; head.appendChild(t);
    var titleEl = rec.title ? q(box, rec.title) : null;
    if (!titleEl && rec.titleIndex != null) titleEl = box.children[rec.titleIndex] || null;
    if (titleEl) {
      t.appendChild(titleEl);
    } else if (rec.titleText) {
      for (var i = 0; i < box.childNodes.length; i++) {
        var n = box.childNodes[i];
        if (n.nodeType === 3 && n.textContent.trim()) {
          t.appendChild(n);
          if (box.childNodes[i] && box.childNodes[i].nodeName === 'BR') box.removeChild(box.childNodes[i]);
          break;
        }
      }
    }
    if (!t.textContent.trim()) return; // không nhận ra tiêu đề → để nguyên giao diện cũ
    var closeEl = rec.close ? q(box, rec.close) : null;
    if (closeEl && /^[×✕x]$/i.test(String(closeEl.textContent || '').trim())) { closeEl.classList.add('ask-x'); head.appendChild(closeEl); }
    var hideIn = function (el) { if (el) { el.classList.add('ask-hide'); head.appendChild(el); } };
    if (rec.hide) { try { Array.prototype.slice.call(box.querySelectorAll(rec.hide)).forEach(hideIn); } catch (_) {} }
    if (rec.hideIndex != null && box.children[rec.hideIndex] && box.children[rec.hideIndex] !== titleEl) hideIn(box.children[rec.hideIndex]);
    var body = document.createElement('div'); body.className = 'ask-b';
    if (rec.dissolve) {
      var d = q(box, rec.dissolve);
      if (d) {
        if (rec.hideFirstOfDissolve && d.firstElementChild) hideIn(d.firstElementChild);
        while (d.firstChild) body.appendChild(d.firstChild);
        d.remove();
      }
    }
    box.__askHead = head; box.__askBody = body;
    box.insertBefore(head, box.firstChild);
    box.appendChild(body);
    sweep(box);
    box.classList.add('ask');
    if (rec.wide) box.classList.add('ask-wide');
    if (rec.gon) box.classList.add('ask-gon');
    box.setAttribute('data-ask-pal', pkKind ? 'blue' : rec.pal);
    try { new MutationObserver(function () { sweep(box); }).observe(box, { childList: true }); } catch (_) {}
  }
  function scan(node) {
    if (!node || node.nodeType !== 1) return;
    RECIPES.forEach(function (rec) {
      var hit = null;
      try { hit = node.matches(rec.sel) ? node : node.querySelector(rec.sel); } catch (_) {}
      if (!hit) return;
      try { ensureCss(); decorate(rec, hit); } catch (_) {}
    });
  }
  /* Popup được gắn thẳng vào <body> hoặc <html> → chỉ theo dõi con trực tiếp của 2 nút này (không theo dõi cả trang Facebook). */
  function start() {
    scan(document.documentElement);
    var mo = null;
    try {
      mo = new MutationObserver(function (muts) {
        for (var i = 0; i < muts.length; i++) for (var j = 0; j < muts[i].addedNodes.length; j++) scan(muts[i].addedNodes[j]);
      });
      mo.observe(document.documentElement, { childList: true });
      if (document.body) mo.observe(document.body, { childList: true });
    } catch (_) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
