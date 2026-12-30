/* VERSION 2.5.2: TIẾP TỤC dùng cấu hình chiến dịch đã lưu khi UI chưa nạp; giữ thao tác sửa nội dung chủ động. */
/* RELEASE HIỆN TẠI 2.7.0: Thông báo rõ lỗi kết nối server, giữ chiến dịch chờ phục hồi; giữ toàn bộ chức năng và ghi chú lịch sử. */
/* VERSION 2.5.3: Khóa snapshot PAGE/khách khi khởi chạy; chỉ ACK RANDOM sau xác nhận background. */
/**
 * BẢN SỬA 2026-10-15 - v2.0.8: Khi nhận facebook_session_paused do background CHƯA thực hiện trả khách (serverReturnSkipped=true), content đọc lại ngay CÀI ĐẶT GỬI THEO SẢN PHẨM của đúng PAGE từ PHP. Nếu switch KHI LỖI ĐĂNG NHẬP ĐẨY KHÁCH CHƯA GỬI LÊN SERVER đang BẬT, ACTION_REQUIRE_IMAGE_SET đồng bộ cờ sang background và background ép trả khách ngay. Không tự retry nhánh serverReturnFailed để tránh đẩy trùng nếu request trước đã nhận một phần; giữ nguyên campaign khi server chưa xác nhận đủ.
 * BẢN SỬA 2026-10-13: Sự kiện recovery FACEBOOK GIỚI HẠN TẦN SUẤT truyền thêm recoveryTaskId để PHẦN 1 chỉ xóa lệnh recovery bền vững sau khi GỬI RANDOM PAGE khác khởi động thành công.
 * BẢN SỬA 2026-09-18: Khi background đã trả xong khách CHƯA GỬI do FACEBOOK GIỚI HẠN TẦN SUẤT, giao diện dọn Bước 3, quay về PHẦN 1 với danh sách rỗng và phát sự kiện nội bộ để GỬI RANDOM tự chạy; kèm ID PAGE vừa bị giới hạn để bắt buộc loại trừ khỏi lượt random kế tiếp.
 * BẢN SỬA 2026-09-17 (LẦN 2): Khi content đọc cấu hình SẢN PHẨM từ PHP, đồng bộ luôn 2 cờ pushUnsentOnImageError/pushUnsentOnLoginError sang background qua ACTION_REQUIRE_IMAGE_SET. Nếu giao diện nhận image_error_paused thì chủ động đọc lại cấu hình của đúng PAGE thêm một lần; nhờ đó campaign lỗi ảnh cũ/F5 cũng được kích hoạt trả khách ngay khi switch đang BẬT. Parser cờ chấp nhận boolean/1/"1"/true/on/yes.
 * BẢN SỬA 2026-09-17: Đồng bộ luồng LỖI ẢNH trả khách trong background. Cờ pushUnsentOnImageError được truyền thẳng vào campaign; khi background báo SERVER đã nhận đủ khách chưa gửi, giao diện dọn Bước 3, quay về PHẦN 1 và hiển thị trạng thái thành công. Không còn phụ thuộc patch click nút theo DOM.
 */
/* BẢN SỬA 2026-08-29: Khi background đã trả xong toàn bộ khách CHƯA GỬI do LỖI ĐĂNG NHẬP về server, giao diện tự dọn Bước 3 và quay thẳng về PHẦN 1 như GỬI CHIẾN DỊCH MỚI; đồng thời nạp lại chính danh sách khách CHƯA GỬI vào ô khách hàng ở PHẦN 1 để người dùng tiếp tục nhìn thấy/dùng lại danh sách đó. */
/*
 * BẢN SỬA 2026-08-25: Khi background đã xác nhận chiến dịch đang TẠM DỪNG vì image_error, luôn hiển thị popup LỖI GỬI ẢNH ngay lập tức và khi mở lại addon/F5, không phụ thuộc localStorage armkt_require_image_with_photo. Cấu hình BẮT BUỘC GỬI KÈM ẢNH hiện được lấy theo PAGE → SẢN PHẨM từ PHP nên localStorage có thể cũ hoặc rỗng; trạng thái paused + pauseReason=image_error của background mới là nguồn xác nhận cuối cùng. Giữ nguyên logic gửi, retry, khách hiện tại và toàn bộ chức năng khác.
 */
/*
 * BẢN SỬA 2026-08-25: Popup LỖI ẢNH / LỖI ĐĂNG NHẬP phải hiện ngay tại thời điểm background phát sự kiện tạm dừng, không phụ thuộc cờ uiOwnsCampaign/currentCampaignId của giao diện. Hai sự kiện nghiêm trọng image_error_paused và facebook_session_paused được ưu tiên nhận trước bộ lọc ownership; đồng thời khi F5/đóng-mở addon vẫn khôi phục popup tương ứng nếu chiến dịch còn paused vì image_error hoặc facebook_session. Giữ nguyên logic gửi, retry, khách hiện tại và chức năng khác.
 */
/*
 * BẢN SỬA 2026-08-26: Khi chiến dịch còn tồn tại trong background (đặc biệt
 * paused + pauseReason=schedule do tới giờ TẠM DỪNG HẰNG NGÀY), đóng/ẩn rồi
 * mở lại addon phải luôn nối lại đúng Bước 3 và khôi phục lại danh sách khách
 * chưa gửi từ state bền vững của background. Không cho bộ nhớ bước đang xem
 * kéo giao diện về Bước 1 rồi để các handler khởi tạo ghi đè/xóa danh sách.
 * Áp dụng cho cả reload Facebook và mở lại modal addon mà không reload.
 */
/* =========================================================
 * AutoRMKT TâmLAG v2.0.4 - BACKGROUND CAMPAIGN CONTENT BRIDGE
 *
 * BẢN SỬA 25/08/2026: Sửa đúng phạm vi BẮT BUỘC GỬI KÈM ẢNH: trước khi nút GỬI TIN NHẮN ở Phần 2 tạo chiến dịch mới, luôn lấy BẮT BUỘC ẢNH + retry + lịch hằng ngày theo PAGE → SẢN PHẨM trực tiếp từ PHP; GỬI NGAY ở Phần 1 dùng lại chính luồng GỬI TIN NHẮN này nên cũng nhận đúng giá trị. Không thay đổi cài đặt khi TIẾP TỤC chiến dịch đang tạm dừng ở Bước 3.
 *
 * Thu thập dữ liệu từ giao diện một lần, chuyển sang background engine và
 * chỉ nhận sự kiện để cập nhật tiến trình. Nhờ vậy việc gửi không phụ thuộc
 * cửa sổ Chrome có đang nằm trên màn hình hay không.
 * ========================================================= */
(function () {
  'use strict';

  if (window.__armktBackgroundCampaignContentLoaded) return;
  window.__armktBackgroundCampaignContentLoaded = true;

  window.addEventListener('armkt:extension-context-invalidated',function(){
    elapsedIsRunning=false;starting=false;
    clearInterval(elapsedTimer);clearInterval(newCampaignLaunchWatcher);clearInterval(imageRetryCountdownTimer);
    clearTimeout(activeCampaignReopenRestoreTimer);
    window.__armktBackgroundCampaignRestorePending=false;
  });

  // Trong lúc kiểm tra chiến dịch nền sau khi tải lại, không cho phần lịch sử
  // tự nạp danh sách quét cũ vào Bước 1. Nếu có chiến dịch đang chạy/tạm dừng,
  // giao diện sẽ nối lại đúng chiến dịch đó tại Bước 3.
  window.__armktBackgroundCampaignRestorePending = true;
  window.__armktHasActiveBackgroundCampaign = false; window.__armktRemoteContinueCampaignBusy = false;

  var ACTION_INIT = 'ARMKT_BG_CAMPAIGN_INIT_V2';
  var ACTION_ADD_IMAGE = 'ARMKT_BG_CAMPAIGN_ADD_IMAGE_V2';
  var ACTION_START = 'ARMKT_BG_CAMPAIGN_START_V2';
  var ACTION_FORCE_IMAGE_ERROR_RETURN = 'ARMKT_BG_IMAGE_ERROR_FORCE_RETURN_V3';
  var ACTION_PAUSE = 'ARMKT_BG_CAMPAIGN_PAUSE_V2';
  var ACTION_RESUME = 'ARMKT_BG_CAMPAIGN_RESUME_V2';
  var ACTION_CANCEL = 'ARMKT_BG_CAMPAIGN_CANCEL_V2';
  var ACTION_STATUS = 'ARMKT_BG_CAMPAIGN_STATUS_V2';
  var ACTION_ATTACH = 'ARMKT_BG_CAMPAIGN_ATTACH_V2';
  var ACTION_EVENT = 'ARMKT_BG_CAMPAIGN_EVENT_V2';
  var ACTION_EDITOR_STATE = 'ARMKT_BG_CAMPAIGN_EDITOR_STATE_V2';
  var ACTION_DAILY_SCHEDULE_SET = 'ARMKT_BG_DAILY_SCHEDULE_SET_V1';
  var ACTION_REQUIRE_IMAGE_SET = 'ARMKT_BG_CAMPAIGN_REQUIRE_IMAGE_SET_V1';
  var PHP_SETTINGS_ENDPOINT = 'https://autormkt.click/';
  var PHP_ALERT_KEY = 'COMMERCE_TOKEN_REQUIRED';
  // Mỗi ảnh phải nhỏ hơn 1 MB. Ảnh đúng 1 MB cũng bị từ chối.
  var MAX_IMAGE_SIZE_BYTES = 1024 * 1024;
  // BẢN SỬA 2026-09-08: bản sao bền vững khách CHƯA GỬI khi Facebook checkpoint.
  // Không phụ thuộc runtime event nên F5 sau checkpoint vẫn khôi phục được danh sách.
  var LOGIN_RECOVERY_PENDING_KEY = 'armkt_login_recovery_pending_v1';

  var currentCampaignId = '';
  var starting = false;
  var manualPauseFlight = null, manualResumeFlight = null;
  var uiOwnsCampaign = false;

  // Đồng hồ "Kết quả - Đã chạy". Background gửi elapsedMs theo thời gian
  // thực sự chạy; giao diện tự cộng tiếp mỗi giây khi chiến dịch đang chạy.
  var elapsedBaseMs = 0;
  var elapsedBaseAt = Date.now();
  var elapsedIsRunning = false;
  var elapsedTimer = null;
  var elapsedCampaignId = '';
  var elapsedLastStatus = '';
  // BẢN SỬA 22/08/2026: Lưu tiến độ gần nhất để tính thời gian còn lại dự kiến.
  var elapsedProgressIndex = 0;
  var elapsedProgressTotal = 0;
  var lastCampaignEditorState = null;
  var editorRestorePromise = null;
  // 2.5.2: Phân biệt ô chưa được nạp với nội dung người dùng chủ động xóa.
  var resumeMessageEditedCampaignId = '';
  document.addEventListener('input', function (event) {
    if (event.isTrusted && event.target && event.target.id === 'messages' && currentCampaignId) {
      resumeMessageEditedCampaignId = String(currentCampaignId);
    }
  }, true);

  /* =========================================================
   * PATCH 11-07-2026 - KHÓA ĐÚNG DANH SÁCH KHÁCH HÀNG KHI GỬI LẠI
   *
   * Tình huống đã sửa:
   * - Đang ở Bước 3, người dùng bấm quay lại Bước 1.
   * - Người dùng thay toàn bộ Danh sách khách hàng bằng danh sách mới.
   * - Trong lúc nút GỬI TIN NHẮN còn thực hiện các kiểm tra bất đồng bộ,
   *   trạng thái chiến dịch nền cũ có thể cập nhật giao diện và làm dữ liệu
   *   đọc tại thời điểm bắt đầu chiến dịch không còn đúng danh sách vừa nhập.
   *
   * Cách xử lý:
   * - Chụp nguyên danh sách đang có trong #list_customer ngay tại thời điểm
   *   người dùng bấm GỬI TIN NHẮN, trước mọi xử lý bất đồng bộ.
   * - Chiến dịch mới bắt buộc dùng bản chụp này, không dùng danh sách cũ của
   *   chiến dịch đang hiển thị ở Bước 3 và không bị lần khôi phục cũ ghi đè.
   * - Sau mỗi lần bấm gửi, bản chụp luôn được tạo mới nên danh sách mới nhất
   *   người dùng vừa điền ở Bước 1 luôn là nguồn dữ liệu duy nhất.
   * ========================================================= */
  var pendingSendCustomerSnapshot = null;

  /* =========================================================
   * PATCH 11-07-2026 - RESET KẾT QUẢ KHI DÙNG DANH SÁCH MỚI
   *
   * Lỗi thực tế trong video:
   * - Chiến dịch cũ đang hiển thị 28/6.365, thành công 24, lỗi 4.
   * - Người dùng quay lại Bước 1, thay danh sách còn 3.060 khách và gửi lại.
   * - Bước 3 vẫn giữ bộ đếm/kết quả của chiến dịch cũ dù danh sách Bước 1
   *   và giới hạn gửi ở Bước 2 đã đổi đúng thành 3.060.
   *
   * Nguyên nhân:
   * - Việc quay lại Bước 1 trước đây chỉ thay dữ liệu trên giao diện nhưng vẫn
   *   giữ quyền sở hữu chiến dịch nền cũ. Vì vậy sự kiện/trạng thái của chiến
   *   dịch cũ có thể tiếp tục phục hồi bộ đếm Đã gửi, Thành công và Lỗi.
   *
   * Cách xử lý mới:
   * - Ghi lại danh sách nền khi mở Bước 1 từ một chiến dịch đang chạy.
   * - Khi bấm Tiếp tục với danh sách đã thay đổi, xác định đây là chiến dịch
   *   mới, tách giao diện khỏi chiến dịch cũ và reset toàn bộ kết quả về 0.
   * - Hủy xong chiến dịch cũ trước khi ACTION_INIT tạo chiến dịch mới để tránh
   *   lệnh hủy cũ chạy chậm rồi xóa nhầm chiến dịch vừa tạo.
   * - Giữ một bản chụp danh sách xuyên suốt Bước 1 -> Bước 2 -> Bước 3.
   * - Có bộ theo dõi dự phòng: chỉ khi bước 3 đã được mở sau khi kiểm tra gửi
   *   thành công mà handler gốc chưa gọi hàm nền thì mới tự khởi động một lần.
   * ========================================================= */
  var step1CampaignBaseline = '';
  var newCampaignIntentSerial = 0;
  var startedNewCampaignIntentSerial = 0;
  var pendingOldCampaignCancelPromise = null;
  var pendingOldCampaignId = '';
  var newCampaignLaunchWatcher = null;
  var startOperationSerial = 0;

  function normalizeCustomerLines(value) {
    return String(value == null ? '' : value)
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map(function (line) { return String(line || '').trim(); })
      .filter(Boolean);
  }

  function captureSendCustomerSnapshot(reason) {
    var list = byId('list_customer');
    var customers = normalizeCustomerLines(list ? list.value : '');
    pendingSendCustomerSnapshot = {
      customers: customers.slice(),
      reason: String(reason || 'send_click'),
      capturedAt: Date.now()
    };
    return pendingSendCustomerSnapshot.customers.slice();
  }

  function takeSendCustomerSnapshot() {
    var snapshot = pendingSendCustomerSnapshot;
    pendingSendCustomerSnapshot = null;
    if (!snapshot || !Array.isArray(snapshot.customers)) return null;
    return snapshot.customers.slice();
  }

  function getCustomerSignature(valueOrCustomers) {
    var customers = Array.isArray(valueOrCustomers)
      ? valueOrCustomers
      : normalizeCustomerLines(valueOrCustomers);
    return customers.map(function (line) { return String(line || '').trim(); })
      .filter(Boolean)
      .join('\n');
  }

  // BẢN SỬA 22/08/2026: Đồng bộ thanh tiến trình và % hoàn thành.
  // Nếu chữ % rộng hơn phần màu xanh đã chạy: chữ chuyển sang màu đen và nằm ngay bên phải vạch xanh.
  // Nếu phần màu xanh đủ rộng chứa chữ: giữ chữ màu trắng ở giữa phần màu xanh như cũ.
  function setProgressVisual(index, total) {
    var processed = Number(index) || 0;
    var maxTotal = Number(total) || 0;
    var percent = maxTotal > 0 ? Math.min(100, Math.max(0, processed / maxTotal * 100)) : 0;
    // 6.0.1: chỉ hiện số nguyên (1%, 2%...); làm tròn xuống để chỉ hiện 100% khi đã xử lý hết khách.
    var percentText = (maxTotal > 0 && processed >= maxTotal ? 100 : Math.floor(percent)) + '%';

    var bar = document.querySelector('.progress .progress-bar');
    if (bar) bar.style.width = percent + '%';

    var percentLabel = byId('armkt_progress_percent');
    if (percentLabel) {
      percentLabel.textContent = percentText;
      percentLabel.classList.remove('armkt-progress-percent-outside');

      if (bar) {
        /* 5.5.4: tính theo chiều rộng ĐÍCH (thanh đang chạy hiệu ứng nên kích thước hiện tại chưa đúng). */
        var barWidth = bar.parentElement ? bar.parentElement.getBoundingClientRect().width * percent / 100 : bar.getBoundingClientRect().width;
        var labelWidth = percentLabel.getBoundingClientRect().width;
        /* 6.2.5: dưới 8% (kể cả 0% khi khung đang ẩn, đo được 0) luôn đưa chữ % ra ngoài vạch để không bị chìm trên nền nhạt. */
        if (labelWidth > barWidth || labelWidth <= 0 || barWidth <= 0 || percent < 8) {
          percentLabel.classList.add('armkt-progress-percent-outside');
        }
      }
    }
  }

  function resetResultForNewCampaign(customers, limit) {
    customers = Array.isArray(customers) ? customers.slice() : [];
    var total = parseFormattedInteger(limit);
    if (!Number.isFinite(total) || total <= 0) total = customers.length;
    total = Math.min(total, customers.length);

    setText('fchat_ai_number_send', '0');
    // Chiến dịch mới chưa có state từ background: đưa nhãn về trạng thái an toàn.
    syncSentModeLabel({ lastSendMode: '', imageCount: 0 });
    setText('fchat_ai_number_total', formatInteger(total));
    setText('fchat_ai_number_success', '0');
    setText('fchat_ai_number_failure', '0');
    setValue('list_customer_sending_success', '');
    setValue('list_customer_sending_failure', '');
    setValue(
      'list_customer_sending_pending',
      customers.slice(0, total).join('\n') + (total > 0 ? '\n' : '')
    );

    setProgressVisual(0, total);

    var sending = byId('fchat_ai_sending');
    if (sending) sending.value = '0';
    hide('btn_pause_send_message');
    hide('btn_continue_send_message_step_2');
    hide('btn_continue_send_message_step_3');
    hide('btn_create_new_campaign_paused');
    hide('btn_create_new_campaign');
    hide('warning_message');
    resetElapsedTime();
  }

  function forceNewCampaignSendButton() {
    // Khi chiến dịch cũ từng ở trạng thái tạm dừng, script gốc có thể để lại
    // nút Tiếp tục gửi ở Bước 2. Với danh sách mới phải hiện đúng Gửi tin nhắn.
    hide('btn_continue_send_message_step_2');
    show('btn_send_message');
  }

  // Bản Demo: dòng "#vị trí|tên" (máy chủ giữ UID) → dòng thật nền trả về khi kết thúc lượt cũ.
  function realDemoLines(lines, raws) {
    return (lines || []).map(function (line) { var m = /^#(\d+)\|/.exec(String(line || '').trim()); return m ? (raws && raws[m[1]] || '') : line; }).filter(Boolean);
  }
  function prepareNewCampaignFromStep1(reason) {
    var customers = captureSendCustomerSnapshot(reason || 'step1_list_changed');
    var oldCampaignId = String(currentCampaignId || '');

    newCampaignIntentSerial += 1;
    var intentSerial = newCampaignIntentSerial;

    // Tách ngay giao diện khỏi chiến dịch cũ. Mọi event đến muộn của ID cũ sẽ
    // bị listener phía dưới bỏ qua và không thể khôi phục lại bộ đếm đã gửi.
    uiOwnsCampaign = false;
    currentCampaignId = '';
    lastCampaignEditorState = null;
    resetResultForNewCampaign(customers, customers.length);

    pendingOldCampaignId = oldCampaignId;
    if (oldCampaignId) {
      pendingOldCampaignCancelPromise = sendMessage({
        action: ACTION_CANCEL,
        campaignId: oldCampaignId
      }).then(function (response) {
        if (!response || response.ok !== true) {
          throw new Error((response && response.error) || 'Không thể kết thúc chiến dịch cũ.');
        }
        if (response.demoRaw) { // ô Bước 1 cũng về dòng thật ngay, F5 không mất
          var box = byId('list_customer'), listed = getCustomers();
          if (box && listed.some(function (line) { return /^#\d+\|/.test(line); })) { box.value = realDemoLines(listed, response.demoRaw).join('\n'); dispatchValueEvents(box); setText('coutInbox', formatInteger(countCustomerLines(box.value))); }
        }
        return response;
      }).catch(function () {
        // ACTION_INIT vẫn có thể thay chiến dịch cũ nếu việc hủy báo lỗi. Hàm
        // startNewCampaign sẽ chờ promise này kết thúc trước khi tạo chiến dịch.
        return { ok: false };
      });
    } else {
      pendingOldCampaignCancelPromise = Promise.resolve({ ok: true });
    }

    setTimeout(forceNewCampaignSendButton, 0);
    setTimeout(forceNewCampaignSendButton, 150);
    return intentSerial;
  }

  function scheduleNewCampaignLaunchWatcher(intentSerial) {
    if (newCampaignLaunchWatcher) {
      clearInterval(newCampaignLaunchWatcher);
      newCampaignLaunchWatcher = null;
    }

    var attempts = 0;
    newCampaignLaunchWatcher = setInterval(function () {
      attempts += 1;
      if (intentSerial !== newCampaignIntentSerial ||
          startedNewCampaignIntentSerial >= intentSerial ||
          attempts > 400) {
        clearInterval(newCampaignLaunchWatcher);
        newCampaignLaunchWatcher = null;
        return;
      }

      var step3 = byId('step_3_container');
      var step3Visible = !!(step3 && !step3.classList.contains('d-none'));
      if (!step3Visible) return;

      clearInterval(newCampaignLaunchWatcher);
      newCampaignLaunchWatcher = null;
      startNewCampaign().catch(function () {});
    }, 50);
  }

  function byId(id) {
    return document.getElementById(id);
  }

  function setText(id, value) {
    var el = byId(id);
    if (el) el.textContent = String(value == null ? '' : value);
  }

  function parseFormattedInteger(value) {
    var digits = String(value == null ? '' : value).replace(/[^0-9]/g, '');
    return digits ? parseInt(digits, 10) : 0;
  }

  function formatInteger(value) {
    var number = Number(value) || 0;
    return Math.max(0, Math.floor(number)).toLocaleString('vi-VN');
  }

  function formatElapsedTime(valueMs) {
    var totalSeconds = Math.max(0, Math.floor((Number(valueMs) || 0) / 1000));
    var seconds = totalSeconds % 60;

    // 2.2.1: mọi thời lượng dạng xx:xx:xx (00:00:45, 00:12:03, 01:00:09).
    var totalMinutes = Math.floor(totalSeconds / 60);
    var minutes = totalMinutes % 60;
    var hours = Math.floor(totalMinutes / 60);
    return String(hours).padStart(2, '0') + ':' + String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0');
  }

  function getLocalElapsedMs() {
    var elapsed = Math.max(0, Number(elapsedBaseMs) || 0);
    if (elapsedIsRunning) elapsed += Math.max(0, Date.now() - elapsedBaseAt);
    return elapsed;
  }

  function renderElapsedTime() {
    if(globalThis.ArmktExtensionLifecycle?.active())return;
    var elapsedMs = getLocalElapsedMs();
    setText('armkt_elapsed_time', formatElapsedTime(elapsedMs));

    // BẢN SỬA 22/08/2026: Ước tính thời gian còn lại theo tốc độ xử lý trung bình
    // của chính lượt gửi hiện tại: elapsed / đã xử lý * số khách còn lại.
    var remainingElement = byId('armkt_remaining_time');
    if (!remainingElement) return;

    var processed = Math.max(0, Number(elapsedProgressIndex) || 0);
    var total = Math.max(0, Number(elapsedProgressTotal) || 0);
    var remainingCount = Math.max(0, total - processed);

    if (total > 0 && remainingCount === 0) {
      remainingElement.textContent = '00:00:00';
      return;
    }

    if (processed <= 0 || elapsedMs <= 0 || total <= 0) {
      remainingElement.textContent = '--';
      return;
    }

    var estimatedRemainingMs = (elapsedMs / processed) * remainingCount;
    remainingElement.textContent = formatElapsedTime(estimatedRemainingMs);
  }

  function ensureElapsedTimer() {
    if (elapsedTimer) return;
    elapsedTimer = setInterval(renderElapsedTime, 1000);
  }

  // Cập nhật trạng thái ở tiêu đề Bước 3 thay cho chữ “Kết quả”.
  // running/preparing = Đang chạy (màu xanh); mọi trạng thái dừng còn lại
  // = Đang dừng (màu đỏ) để có thể phân biệt nhanh bằng mắt.
  function renderResultStatus(status) {
    var normalizedStatus = String(status || '').toLowerCase();
    /* 2.8.7: 'starting' = vừa bấm GỬI, đang hỏi server cài đặt / nội dung + ảnh, chưa tạo chiến dịch nền:
     * hiện "Đang khởi động" màu xanh thay vì "Đang dừng" màu đỏ trong 2–3 giây đầu. */
    var isStarting = normalizedStatus === 'starting';
    var isRunning = isStarting || normalizedStatus === 'running' || normalizedStatus === 'preparing';
    var isDone = normalizedStatus === 'done'; // 3.1.8: gửi đủ → "Đã xong" màu xanh; dừng giữa chừng vẫn "Đang dừng"
    var statusElement = document.getElementById('armkt_result_status');

    if (!statusElement) return;

    ensureLiveStyle();
    statusElement.textContent = isStarting ? 'Đang khởi động' : (isRunning ? 'Đang chạy' : (isDone ? 'Đã xong' : 'Đang dừng'));
    statusElement.classList.remove('armkt-status-running', 'armkt-status-stopped', 'armkt-status-done');
    statusElement.classList.add(isRunning ? 'armkt-status-running' : (isDone ? 'armkt-status-done' : 'armkt-status-stopped'));
  }

  function ensureLiveStyle() {
    if (byId('armkt-live-style')) return;
    var head = '#myModalABC #step_3_container>div:first-child:has(#armkt_result_status.armkt-status-done)', style = document.createElement('style');
    style.id = 'armkt-live-style';
    style.textContent = '#myModalABC #armkt_result_status.armkt-status-done{color:var(--ar-green)!important}'
      + 'html[data-armkt-theme="dark"] #myModalABC #armkt_result_status.armkt-status-done{color:#7fe0c6!important}'
      + head + '{background:#ecfdf5!important;border-color:#86efac!important;box-shadow:inset 4px 0 0 #16a34a}'
      + 'html[data-armkt-theme="dark"] ' + head + '{background:#15392f!important}'
      + '#myModalABC #armkt_live_notes{display:flex;flex-direction:column;gap:8px;margin:14px 0 0}'
      + '#myModalABC #armkt_live_notes:empty,#myModalABC:has(#step_3_container.d-none) #armkt_live_notes>.is-step3,'
      + '#myModalABC:has(#step_3_container.d-none) #armkt_live_notes:not(:has(>:not(.is-step3))){display:none}';
    (document.head || document.documentElement).appendChild(style);
  }

  /* 3.1.8: thẻ vàng báo việc đang chờ của chiến dịch. Nằm ngay dưới vùng thông báo vì PHẦN 3 đang chạy thì mọi thẻ trong vùng đó bị ẩn;
   * khung thẻ mượn của notice_cards_mau2.js. text rỗng = gỡ thẻ; until = giờ hết chờ (tự đếm "sau N giây"). */
  var liveNoteTimer = null;
  function noteCard(icon) {
    var card = document.createElement('div');
    card.className = 'armkt-nc k-warn is-c is-s no-acts';
    card.innerHTML = '<div class="nc-r1"><span class="nc-pill"></span></div><div class="nc-pg"></div><div class="nc-r2 is-title"><span class="nc-ttl"></span></div>'
      + '<div class="nc-side"><span class="nc-badge"><svg class="nc-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icon + '</svg></span></div>';
    return card;
  }
  function showLiveNote(key, pill, text, until) {
    var zone = byId('armkt_notice_zone'), host = byId('armkt_live_notes');
    var card = host && host.querySelector('[data-note="' + key + '"]');
    if (!text) { if (card) card.remove(); return; }
    if (!zone) return;
    ensureLiveStyle();
    if (!host) { host = document.createElement('div'); host.id = 'armkt_live_notes'; zone.after(host); }
    if (!card) {
      card = noteCard('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>');
      if (key !== 'rate') card.classList.add('is-step3');
      card.setAttribute('data-note', key);
      host.appendChild(card);
    }
    card.querySelector('.nc-pill').textContent = pill;
    card.setAttribute('data-text', text);
    card.setAttribute('data-until', String(Number(until) || 0));
    paintLiveNotes();
  }
  function paintLiveNotes() {
    var counting = false;
    document.querySelectorAll('#armkt_live_notes>[data-text]').forEach(function (card) {
      var left = Math.ceil((Number(card.getAttribute('data-until')) - Date.now()) / 1000);
      if (left > 0) counting = true;
      card.querySelector('.nc-ttl').textContent = card.getAttribute('data-text') + (left > 0 ? ' sau ' + left + ' giây' : '');
    });
    clearTimeout(liveNoteTimer);
    if (counting) liveNoteTimer = setTimeout(paintLiveNotes, 1000);
  }
  window.__armktLiveNote = showLiveNote;

  function syncElapsedTime(state) {
    state = state || {};

    var campaignId = String(state.campaignId || currentCampaignId || '');
    var status = String(state.status || '');
    renderResultStatus(status);
    var authoritativeMs = Math.max(0, Number(state.elapsedMs) || 0);
    var isNewCampaign = campaignId && campaignId !== elapsedCampaignId;
    var wasRunning = elapsedIsRunning;
    var localElapsedMs = getLocalElapsedMs();

    // Không đặt lại mốc Date.now() sau mỗi sự kiện tiến trình. Trước đây mỗi
    // sự kiện sending/result/scheduled đều kéo mốc về hiện tại, vì vậy đồng hồ
    // liên tục bị trả về 0 giây khi các sự kiện đến nhanh hơn một giây.
    if (isNewCampaign) {
      elapsedCampaignId = campaignId;
      elapsedBaseMs = authoritativeMs;
      elapsedBaseAt = Date.now();
      elapsedIsRunning = status === 'running';
    } else if (status === 'running') {
      if (!wasRunning) {
        // Bắt đầu hoặc tiếp tục sau khi tạm dừng.
        elapsedBaseMs = Math.max(localElapsedMs, authoritativeMs);
        elapsedBaseAt = Date.now();
        elapsedIsRunning = true;
      } else {
        // Đang chạy: chỉ nhận mốc background khi nó thực sự đi trước đồng hồ
        // giao diện; tuyệt đối không reset baseAt ở mỗi bản tin tiến trình.
        if (authoritativeMs > localElapsedMs + 1000) {
          elapsedBaseMs = authoritativeMs;
          elapsedBaseAt = Date.now();
        }
        elapsedIsRunning = true;
      }
    } else if (status === 'paused' || status === 'done' || status === 'cancelled') {
      // Chốt thời gian tại thời điểm dừng/kết thúc và không cộng thời gian nghỉ.
      elapsedBaseMs = Math.max(localElapsedMs, authoritativeMs);
      elapsedBaseAt = Date.now();
      elapsedIsRunning = false;
    } else if (!elapsedCampaignId && campaignId) {
      elapsedCampaignId = campaignId;
    }

    elapsedLastStatus = status || elapsedLastStatus;
    renderElapsedTime();
    ensureElapsedTimer();
  }

  function resetElapsedTime() {
    renderResultStatus('paused');
    elapsedBaseMs = 0;
    elapsedBaseAt = Date.now();
    elapsedIsRunning = false;
    elapsedCampaignId = '';
    elapsedLastStatus = '';
    elapsedProgressIndex = 0;
    elapsedProgressTotal = 0;
    renderElapsedTime();
    ensureElapsedTimer();
  }

  function setValue(id, value) {
    var el = byId(id);
    if (el) el.value = String(value == null ? '' : value);
  }

  function show(id) {
    var el = byId(id);
    if (el) el.classList.remove('d-none');
  }

  function hide(id) {
    var el = byId(id);
    if (el) el.classList.add('d-none');
  }

  function rememberCampaignPage(state) {
    if (!state || !state.exists) return;
    var pageId = String(state.pageId || '').trim();
    var pageName = String(state.pageName || '').trim();
    /* 5.5.4: nhớ logo PAGE của chiến dịch (cùng bộ nhớ với logo PHẦN 3 trong via_identity_copy_patch.js). */
    var avatarUrl = String(state.pageAvatarUrl || '').trim();
    if (/^\d+$/.test(pageId) && /^https:\/\//i.test(avatarUrl)) {
      try {
        var logoCache = JSON.parse(localStorage.getItem('armkt_step3_page_logo_cache_v1') || '{}') || {};
        if (!logoCache[pageId] || logoCache[pageId].s !== avatarUrl) {
          logoCache[pageId] = { s: avatarUrl, t: Date.now() };
          localStorage.setItem('armkt_step3_page_logo_cache_v1', JSON.stringify(logoCache));
        }
      } catch (_) {}
    }

    // Giữ đúng tên PAGE của chiến dịch sau khi tải lại Facebook để chức năng
    // tải danh sách Chưa gửi ra TXT không lấy nhầm PAGE đang được auto chọn ở bước 1.
    if (pageId || pageName) {
      try {
        localStorage.setItem('armkt_txt_download_page_context_v1', JSON.stringify({
          pageId: pageId,
          pageName: pageName || (pageId ? ('PAGE ' + pageId) : 'DANH SÁCH KHÁCH HÀNG'),
          savedAt: Date.now()
        }));
      } catch (_) {}
    }

    // ID PAGE ở màn hình kết quả hiển thị dạng text để bấm sao chép;
    // tên PAGE vẫn là link mở Inbox đúng PAGE của chiến dịch và không phụ thuộc
    // #page_select vừa được tải/khôi phục sau khi refresh.
    var copyText = byId('result_id_page_copy');
    var separator = byId('result_id_page_separator');
    var link = byId('result_id_page_link');
    if (pageId) {
      var displayPageName = pageName;
      var pagePrefix = pageId + ' - ';
      if (displayPageName === pageId) displayPageName = '';
      if (displayPageName.indexOf(pagePrefix) === 0) {
        displayPageName = displayPageName.slice(pagePrefix.length).trim();
      }

      if (copyText) {
        copyText.textContent = pageId;
        copyText.style.opacity = '1';
        copyText.title = 'Nhấn để sao chép ID PAGE: ' + pageId;
      }

      if (separator) separator.style.display = displayPageName ? '' : 'none';

      if (link) {
        link.textContent = displayPageName;
        link.href = 'https://www.facebook.com/' + encodeURIComponent(pageId) +
          '/inbox/?referrer=comet_profile_plus_ap_page_inbox_message_button';
        // BẢN SỬA 17/09/2026: dùng inline để ID + dấu gạch + tên PAGE cùng nằm trên một dòng và chỉ tự xuống dòng khi hết chiều rộng.
        link.style.display = displayPageName ? 'inline' : 'none';
        link.style.opacity = '1';
        link.title = 'Mở Inbox của Page: ' + (displayPageName || pageId);
      }
    }
  }

  function showResultStepForCampaign(state) {
    if (['1','2'].includes(window.__armktUserSelectedMainStep)) return false;
    var modal = byId('myModalABC');
    var step3 = byId('step_3_container');
    if (!modal || !step3) return false;

    hide('step_1_container');
    hide('step_2_container');
    show('step_3_container');

    var steps = modal.querySelectorAll('.step.step-1, .step.step-2, .step.step-3');
    for (var i = 0; i < steps.length; i += 1) steps[i].classList.remove('active');
    var activeStep = modal.querySelector('.step.step-3');
    if (activeStep) activeStep.classList.add('active');

    show('warning_message');
    rememberCampaignPage(state);
    return true;
  }


  // Cho phép quay lại Bước 1 trong khi chiến dịch nền vẫn đang chạy/tạm dừng.
  // Việc chuyển bước chỉ thay đổi giao diện, không hủy và không dừng chiến dịch.
  async function showStep1KeepingBackgroundCampaign() {
    var modal = byId('myModalABC');
    var step1 = byId('step_1_container');
    if (!modal || !step1) return false;

    show('step_1_container');
    hide('step_2_container');
    hide('step_3_container');

    var steps = modal.querySelectorAll('.step.step-1, .step.step-2, .step.step-3');
    for (var i = 0; i < steps.length; i += 1) steps[i].classList.remove('active');
    var activeStep = modal.querySelector('.step.step-1');
    if (activeStep) activeStep.classList.add('active');

    hide('warning_message');
    // Lấy lại trạng thái mới nhất để Bước 1 chỉ còn các khách chưa gửi.
    await restoreCampaignEditorData({ step1: true, step2: false, force: true });

    // Đây là mốc dùng để nhận biết người dùng có thực sự thay danh sách hay
    // chỉ quay lại xem. Chỉ danh sách khác mốc này mới hủy chiến dịch cũ.
    var restoredList = byId('list_customer');
    var ownList = window.__armktStep1OwnList ? window.__armktStep1OwnList() : '';
    step1CampaignBaseline = ownList && restoredList && restoredList.value === ownList ? '' : getCustomerSignature(restoredList ? restoredList.value : '');
    return true;
  }

  function returnToStep2AfterFailedStart() {
    var modal = byId('myModalABC');
    if (!modal || !byId('step_2_container')) return;
    window.__armktUserSelectedMainStep = '2';
    hide('step_1_container');
    show('step_2_container');
    hide('step_3_container');
    var steps = modal.querySelectorAll('.step.step-1, .step.step-2, .step.step-3');
    for (var i = 0; i < steps.length; i += 1) steps[i].classList.toggle('active', steps[i].classList.contains('step-2'));
    hide('warning_message');
    forceNewCampaignSendButton();
  }

  // Cho phép mở Bước 2 để xem/chỉnh nội dung trong khi chiến dịch nền vẫn
  // tiếp tục chạy hoặc giữ trạng thái tạm dừng. Chỉ chuyển giao diện, không
  // thay đổi dữ liệu và trạng thái của chiến dịch đang gửi.
  async function showStep2KeepingBackgroundCampaign() {
    var modal = byId('myModalABC');
    var step2 = byId('step_2_container');
    if (!modal || !step2) return false;

    hide('step_1_container');
    show('step_2_container');
    hide('step_3_container');

    var steps = modal.querySelectorAll('.step.step-1, .step.step-2, .step.step-3');
    for (var i = 0; i < steps.length; i += 1) steps[i].classList.remove('active');
    var activeStep = modal.querySelector('.step.step-2');
    if (activeStep) activeStep.classList.add('active');

    hide('warning_message');

    // Khi quay từ Bước 3 về Bước 2 trong lúc chiến dịch đang tạm dừng,
    // phải đồng bộ cưỡng chế Bước 1 theo đúng danh sách CHƯA GỬI hiện tại.
    // Nếu không, #list_customer vẫn có thể giữ toàn bộ danh sách ban đầu và
    // nút Tiếp tục gửi ở Bước 2 sẽ lấy nhầm những khách đã gửi thành công.
    await restoreCampaignEditorData({ step1: true, step2: true, force: true });
    return true;
  }

  function getStepHeaderContainer(stepNumber) {
    var modal = byId('myModalABC');
    if (!modal) return null;
    var badge = modal.querySelector('.step.step-' + stepNumber);
    return badge ? badge.closest('.d-flex.align-items-center.col-sm') : null;
  }

  function bindHeaderStepNavigation() {
    var step1Header = getStepHeaderContainer(1);
    var step2Header = getStepHeaderContainer(2);
    var step3Header = getStepHeaderContainer(3);

    if (step1Header && !step1Header.__armktBackgroundStepNavBound) {
      step1Header.__armktBackgroundStepNavBound = true;
      step1Header.classList.add('armkt-clickable-step-header');
      step1Header.title = 'Quay lại Bước 1 - Quét khách hàng';
      step1Header.addEventListener('click', function () {
        showStep1KeepingBackgroundCampaign().catch(function () {});
      }, false);
    }

    if (step2Header && !step2Header.__armktBackgroundStepNavBound) {
      step2Header.__armktBackgroundStepNavBound = true;
      step2Header.classList.add('armkt-clickable-step-header');
      step2Header.title = 'Mở Bước 2 - Thiết lập nội dung gửi';
      step2Header.addEventListener('click', function () {
        showStep2KeepingBackgroundCampaign().catch(function () {});
      }, false);
    }

    if (step3Header && !step3Header.__armktBackgroundStepNavBound) {
      step3Header.__armktBackgroundStepNavBound = true;
      step3Header.classList.add('armkt-clickable-step-header');
      step3Header.title = 'Xem lại kết quả chiến dịch đang gửi';
      step3Header.addEventListener('click', async function () {
        try {
          if (!uiOwnsCampaign || !currentCampaignId) return;
          var state = await sendMessage({ action: ACTION_STATUS });
          if (state && state.exists && String(state.campaignId || '') === String(currentCampaignId || '')) {
            handleState(state);
          }
        } catch (_) {}
      }, false);
    }

    return !!(step1Header || step2Header || step3Header);
  }

  function sendMessage(message) {
    if(globalThis.ArmktExtensionLifecycle&&!globalThis.ArmktExtensionLifecycle.check()){
      const error=new Error(globalThis.ArmktExtensionLifecycle.message);error.armktExtensionReloadRequired=true;return Promise.reject(error);
    }
    return new Promise(function (resolve, reject) {
      try {
        chrome.runtime.sendMessage(message, function (response) {
          var error = chrome.runtime.lastError;
          if (error) {
            if(/extension context invalidated|extension has been unloaded/i.test(error.message||''))globalThis.ArmktExtensionLifecycle?.requireReload();
            reject(new Error(error.message || 'Không kết nối được background.'));
            return;
          }
          // Nền đã hủy chiến dịch: khách chưa gửi trở lại Bước 1.
          if (message.action === ACTION_CANCEL && response && response.ok === true && window.__armktStep1ListReleased) window.__armktStep1ListReleased(message.campaignId, response.pendingCustomers);
          resolve(response || {});
        });
      } catch (error) {
        reject(error);
      }
    });
  }

  function dispatchValueEvents(element) {
    if (!element) return;
    try { element.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
    try { element.dispatchEvent(new Event('change', { bubbles: true })); } catch (_) {}
  }

  function countCustomerLines(value) {
    return String(value || '').replace(/\r\n?/g, '\n').split('\n')
      .filter(function (line) { return String(line || '').trim() !== ''; }).length;
  }

  function setPageSelectionWhenReady(pageId) {
    if (window.__armktSendNowStep1Running || window.__armktRandomLaunchPreparing) return;
    pageId = String(pageId || '').trim();
    if (!pageId) return;
    var tries = 0;
    var timer = setInterval(function () {
      if (window.__armktSendNowStep1Running || window.__armktRandomLaunchPreparing) {clearInterval(timer); return;}
      tries += 1;
      var select = byId('page_select');
      if (!select) {
        if (tries > 80) clearInterval(timer);
        return;
      }
      var option = Array.from(select.options || []).find(function (item) {
        return String(item.value || '').trim() === pageId;
      });
      if (option) {
        select.value = pageId;
        try {
          if (window.jQuery) window.jQuery(select).trigger('change.select2');
        } catch (_) {}
        clearInterval(timer);
        return;
      }
      if (tries > 80) clearInterval(timer);
    }, 150);
  }

  function savedCampaignImageFile(dataUrl, name) {
    try {
    // Decode saved bytes locally: content-page CSP may reject fetch(data:...) after F5.
    const match = /^data:(image\/[^;,]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(String(dataUrl || ''));
    if (!match) return null;
    const bytes = atob(match[2].replace(/\s/g, ''));
    if (!bytes.length || bytes.length >= 1024 * 1024) return null;
    const buffer = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) buffer[i] = bytes.charCodeAt(i);
    return new File([buffer], name || 'image.png', { type: match[1] });
    } catch (_) { return null; }
  }

  async function restoreCampaignImages(images, force) {
    if (window.__armktSendNowStep1Running || window.__armktRandomLaunchPreparing) return;
    var input = byId('image_file');
    if (!input || typeof DataTransfer === 'undefined') return;
    if (!force && input.files && input.files.length > 0) return;

    try {
      var transfer = new DataTransfer();
      if (!Array.isArray(images) || !images.length) {
        if (force) {
          input.files = transfer.files;
          var emptyPreview = byId('upload_preview');
          if (emptyPreview) emptyPreview.innerHTML = '';
          dispatchValueEvents(input);
        }
        return;
      }
      for (var i = 0; i < Math.min(images.length, 7); i += 1) {
        var image = images[i] || {};
        var dataUrl = String(image.dataUrl || '');
        if (!/^data:[^;]+;base64,/i.test(dataUrl)) continue;
        var restoredFile = savedCampaignImageFile(dataUrl, String(image.name || ('image_' + (i + 1) + '.jpg')));
        if (restoredFile) transfer.items.add(restoredFile);
      }
      if (window.__armktSendNowStep1Running || window.__armktRandomLaunchPreparing) return;
      if (transfer.files && transfer.files.length) {
        input.files = transfer.files;
        dispatchValueEvents(input);
      }
    } catch (_) {}
  }

  function applyCampaignStep1State(state, force) {
    if (window.__armktSendNowStep1Running || window.__armktRandomLaunchPreparing) return;
    if (!state || !state.exists) return;
    /* Không cho campaign/snapshot gửi tin ghi đè danh sách của một lượt QUÉT đang chạy. */
    try {
      var scanFlag = byId('fchat_ai_scan');
      if ((window.__armktAutoScanListResetGuard && window.__armktAutoScanListResetGuard.active) ||
          String(scanFlag && scanFlag.value || '') === '1') return;
    } catch (_) {}
    var list = byId('list_customer');
    // Bước 1 phải hiển thị đúng danh sách CHƯA GỬI của chiến dịch hiện tại,
    // không khôi phục lại toàn bộ danh sách khách hàng ban đầu.
    var customerLines = Array.isArray(state.pendingCustomers)
      ? state.pendingCustomers
      : (Array.isArray(state.customers) ? state.customers : []);
    // Khách chiến dịch đang giữ không còn thuộc Bước 1. Chiến dịch đã gửi hết mà Bước 1 có danh sách vừa LẤY thì giữ danh sách đó.
    if (window.__armktStep1ListGiven) window.__armktStep1ListGiven(state.campaignId, (state.customers || []).slice(0, Number(state.limit) || undefined), true);
    var ownList = !customerLines.length && window.__armktStep1OwnList ? window.__armktStep1OwnList() : '';
    if (ownList) customerLines = ownList.split('\n');
    if (list && (force || countCustomerLines(list.value) === 0)) {
      list.value = customerLines.length ? customerLines.join('\n') : ''; // 2.5.5: không để dòng trống cuối
      dispatchValueEvents(list);
    }

    var count = list ? countCustomerLines(list.value) : customerLines.length;
    var badge = byId('coutInbox');
    if (badge) badge.textContent = formatInteger(count);
    if (ownList) return;

    var pageIdInput = byId('page_id_input');
    if (pageIdInput && (force || !String(pageIdInput.value || '').trim()) && state.pageId) {
      pageIdInput.value = String(state.pageId);
      dispatchValueEvents(pageIdInput);
    }
    setPageSelectionWhenReady(state.pageId);


  }

  async function applyCampaignStep2State(state, force) {
    if (window.__armktSendNowStep1Running || window.__armktRandomLaunchPreparing) return;
    if (!state || !state.exists) return;
    var sendingOrder = byId('sending_order');
    var messages = byId('messages');
    var limit = byId('limit_message_sent');
    var fromTime = byId('from_time');
    var toTime = byId('to_time');

    if (sendingOrder && (force || !sendingOrder.value) && state.sendingOrder) {
      // Bản cũ có thể lưu thứ tự '1'/'2' đã bỏ; chỉ nhận 'reverse', còn lại là từ trên xuống dưới.
      sendingOrder.value = String(state.sendingOrder) === 'reverse' ? 'reverse' : '';
      dispatchValueEvents(sendingOrder);
    }
    if (force && (state.imageSendMode === 'all' || state.imageSendMode === 'random')) {
      applyImageSendMode(state.imageSendMode);
    }
    // Nội dung Bước 2 hiện được quản lý bởi switch nguồn SERVER/ADDON.
    // Không được để dữ liệu editor của chiến dịch nền ghi đè #messages sau khi
    // người dùng vừa BẬT/TẮT nguồn, vì sẽ gây hiện tượng lúc đúng lúc sai.
    if (window.__armktStep2SourceManaged !== true &&
        messages && (force || !String(messages.value || '').trim()) && state.messageTemplate != null) {
      messages.value = String(state.messageTemplate || '');
      dispatchValueEvents(messages);
    }
    if (limit && (force || !String(limit.value || '').trim())) {
      limit.value = String(Number(state.limit) || (Array.isArray(state.customers) ? state.customers.length : ''));
      dispatchValueEvents(limit);
    }
    // BẢN SỬA: Nếu chiến dịch nền cũ còn lưu đúng mặc định 1-3 giây thì
    // chuyển sang mặc định mới 2-4 giây; các khoảng tự chỉnh khác vẫn giữ nguyên.
    var stateMinDelay = Number(state.minDelay) || 2;
    var stateMaxDelay = Number(state.maxDelay) || 5;
    if (stateMinDelay === 1 && stateMaxDelay === 3) {
      stateMinDelay = 2;
      stateMaxDelay = 5;
    }
    if (fromTime && (force || !String(fromTime.value || '').trim() || String(fromTime.value) === '1')) {
      fromTime.value = String(stateMinDelay);
      dispatchValueEvents(fromTime);
    }
    if (toTime && (force || !String(toTime.value || '').trim() || String(toTime.value) === '3')) {
      toTime.value = String(stateMaxDelay);
      dispatchValueEvents(toTime);
    }

    var position = String(Number(state.sendPosition) === 1 ? 1 : 2);
    var radios = document.querySelectorAll('input[name="fcai_send_position"]');
    for (var i = 0; i < radios.length; i += 1) {
      radios[i].checked = String(radios[i].value) === position;
    }

    var requireSwitch = byId('require_image_switch');
    if (requireSwitch) requireSwitch.checked = readRequireImage();
    var retryMinutesInput = byId('armkt_image_retry_minutes');
    if (retryMinutesInput) {
      var preferredRetryMinutes = readImageRetryMinutes();
      if (preferredRetryMinutes > 0 && document.activeElement !== retryMinutesInput) {
        retryMinutesInput.value = String(Math.max(15, Math.min(2880, preferredRetryMinutes)));
      }
    }

    // Tương tự nội dung: khi có bộ quản lý nguồn SERVER/ADDON thì ảnh Bước 2
    // phải do nguồn đang chọn quyết định, không để ảnh của chiến dịch nền chen vào.
    if (window.__armktStep2SourceManaged !== true) {
      await restoreCampaignImages(state.images, !!force);
    }
  }

  async function fetchCampaignEditorState(force) {
    if (!force && lastCampaignEditorState && String(lastCampaignEditorState.campaignId || '') === String(currentCampaignId || '')) {
      return lastCampaignEditorState;
    }
    if (editorRestorePromise) return editorRestorePromise;
    editorRestorePromise = sendMessage({ action: ACTION_EDITOR_STATE })
      .then(function (state) {
        if (state && state.exists && (!currentCampaignId || String(state.campaignId || '') === String(currentCampaignId || ''))) {
          lastCampaignEditorState = state;
          return state;
        }
        return null;
      })
      .catch(function () { return null; })
      .finally(function () { editorRestorePromise = null; });
    return editorRestorePromise;
  }

  async function restoreCampaignEditorData(options) {
    if (window.__armktSendNowStep1Running || window.__armktRandomLaunchPreparing) return false;
    options = options || {};
    if (!uiOwnsCampaign || !currentCampaignId) return false;
    var state = await fetchCampaignEditorState(!!options.force);
    if (!state || window.__armktSendNowStep1Running || window.__armktRandomLaunchPreparing) return false;
    if (options.step1 !== false) applyCampaignStep1State(state, !!options.force);
    if (options.step2) await applyCampaignStep2State(state, !!options.force);
    return true;
  }

  function readRequireImage() {
    var saved = window.ArmktDemoImageSettings?.current();
    if (saved) return saved.requireImage;
    try {
      var value = localStorage.getItem('armkt_require_image_with_photo');
      if (value === null || value === undefined || value === '') return false;
      return value === '1' || value === 'true' || value === 'on';
    } catch (_) {
      return false;
    }
  }

  /*
   * BẢN SỬA 25/08/2026: BẮT BUỘC GỬI KÈM ẢNH phải lấy từ cấu hình bền vững
   * trước khi GỬI NGAY / GỬI TIN NHẮN / TIẾP TỤC tạo hoặc cập nhật campaign.
   * Trước đây getConfig() đọc localStorage đồng bộ trong khi patch khôi phục Bước 3
   * đọc chrome.storage.local bất đồng bộ, nên nếu người dùng bấm gửi rất nhanh sau
   * khi mở addon thì campaign có thể chụp nhầm requireImage=false dù lần trước đã BẬT.
   * Nguồn ưu tiên: snapshot toàn Bước 3 -> khóa background riêng -> localStorage cũ.
   */
  function sendRuntimeMessage(message) {
    return new Promise(function (resolve, reject) {
      try {
        chrome.runtime.sendMessage(message, function (response) {
          var error = chrome.runtime.lastError;
          if (error) { reject(new Error(error.message || 'Không kết nối được background.')); return; }
          resolve(response || {});
        });
      } catch (error) { reject(error); }
    });
  }

  function runtimeBool(value, fallback) {
    if (value === true || value === 1) return true;
    if (value === false || value === 0) return false;
    var text = String(value == null ? '' : value).trim().toLowerCase();
    if (['1', 'true', 'on', 'yes', 'y'].indexOf(text) >= 0) return true;
    if (['0', 'false', 'off', 'no', 'n'].indexOf(text) >= 0) return false;
    return fallback === true;
  }

  async function loadPhpProductRuntimeSettings(pageId) {
    await ArmktCommerce.assertActive();
    // Read local settings only; PHP must never overwrite manual Demo content.
    var saved=await window.ArmktDemoImageSettings.read();
    return {productId:'demo',productName:'DEMO',requireImage:saved.requireImage,imageRetryMinutes:saved.imageRetryMinutes,pushUnsentOnImageError:false,pushUnsentOnLoginError:false,dailySchedule:{periods:[]}};
  }

  async function readPersistedRequireImage(pageId) {
    var settings = await loadPhpProductRuntimeSettings(pageId);
    return !!settings.requireImage;
  }

  function readImageRetryMinutes() {
    var saved = window.ArmktDemoImageSettings?.current();
    if (saved) return saved.imageRetryMinutes;
    try {
      var value = parseInt(localStorage.getItem('armkt_image_retry_minutes'), 10);
      if (!Number.isFinite(value)) value = 180;
      return Math.min(2880, Math.max(15, value));
    } catch (_) {
      return 180;
    }
  }

  function getSelectedPageName() {
    var select = byId('page_select');
    if (!select || select.selectedIndex < 0) return '';
    var option = select.options[select.selectedIndex];
    return option ? String(option.textContent || '').trim() : '';
  }

  function getCustomers() {
    var list = byId('list_customer');
    return normalizeCustomerLines(list ? list.value : '');
  }

  // 3.7.3: chỉ còn 2 thứ tự gửi: '' = từ trên xuống dưới, 'reverse' = từ dưới lên trên.
  function readSendingOrder() {
    var select = byId('sending_order');
    return select && String(select.value || '') === 'reverse' ? 'reverse' : '';
  }

  // 3.7.3: cách gửi ảnh cho mỗi khách: 'random' = ngẫu nhiên 1 ảnh, 'all' = tất cả ảnh trong một tin.
  function readImageSendMode() {
    var checked = document.querySelector('[name="armkt_image_send_mode"]:checked');
    return checked && checked.value === 'all' ? 'all' : 'random';
  }

  function applyImageSendMode(mode) {
    var input = byId(mode === 'all' ? 'armkt_image_send_mode_all' : 'armkt_image_send_mode_random');
    if (input && !input.checked) {
      input.checked = true;
      dispatchValueEvents(input);
    }
  }

  function getConfig(customerSnapshot) {
    // Khi bắt đầu từ nút GỬI TIN NHẮN, ưu tiên tuyệt đối bản chụp được lấy
    // ngay lúc bấm nút. Đây là lớp bảo vệ để các cập nhật bất đồng bộ của
    // chiến dịch cũ không thể đổi danh sách của chiến dịch mới.
    var customers = Array.isArray(customerSnapshot)
      ? customerSnapshot.slice()
      : getCustomers();
    var limitInput = byId('limit_message_sent');
    var fromInput = byId('from_time');
    var toInput = byId('to_time');
    var pageSelect = byId('page_select');
    var messageInput = byId('messages');
    var checkedPosition = document.querySelector('[name="fcai_send_position"]:checked');

    // 3.7.3: bỏ ô Giới hạn số lượng tin nhắn gửi đi; chiến dịch luôn gửi hết danh sách khách.
    var limit = customers.length;

    return {
      customers: customers,
      limit: Math.min(limit, customers.length),
      pageId: pageSelect ? String(pageSelect.value || '').trim() : '',
      pageName: getSelectedPageName(),
      messageTemplate: messageInput ? String(messageInput.value || '') : '',
      minDelay: parseInt(fromInput && fromInput.value, 10) || 2,
      maxDelay: parseInt(toInput && toInput.value, 10) || 5,
      sendPosition: parseInt(checkedPosition && checkedPosition.value, 10) === 1 ? 1 : 2,
      requireImage: readRequireImage(),
      imageRetryMinutes: readImageRetryMinutes(),
      sendingOrder: readSendingOrder(),
      imageSendMode: readImageSendMode(),
      fromInteraction: '',
      toInteraction: ''
    };
  }

  var SUPPORTED_IMAGE_EXTENSION_RE = /\.(?:avif|bmp|gif|heic|heif|jpe?g|png|svg|webp)$/i;

  function inferImageMimeType(file) {
    var explicitType = String(file && file.type || '').toLowerCase();
    if (explicitType.indexOf('image/') === 0) return explicitType;

    var name = String(file && file.name || '').toLowerCase();
    if (/\.avif$/.test(name)) return 'image/avif';
    if (/\.bmp$/.test(name)) return 'image/bmp';
    if (/\.gif$/.test(name)) return 'image/gif';
    if (/\.heic$/.test(name)) return 'image/heic';
    if (/\.heif$/.test(name)) return 'image/heif';
    if (/\.jpe?g$/.test(name)) return 'image/jpeg';
    if (/\.png$/.test(name)) return 'image/png';
    if (/\.svg$/.test(name)) return 'image/svg+xml';
    if (/\.webp$/.test(name)) return 'image/webp';
    return '';
  }

  function isSupportedImageFile(file) {
    if (!file || Number(file.size) <= 0) return false;
    return !!inferImageMimeType(file) || SUPPORTED_IMAGE_EXTENSION_RE.test(String(file.name || ''));
  }

  function formatImageFileSize(bytes) {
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

  function assertImageBelowLimit(file) {
    if (file && Number(file.size) >= MAX_IMAGE_SIZE_BYTES) {
      throw new Error(
        'Ảnh "' + String(file.name || 'không xác định') + '" có dung lượng ' +
        formatImageFileSize(file.size) + '. Chỉ cho phép ảnh nhỏ hơn 1 MB.'
      );
    }
  }

  function fileToDataUrl(file) {
    return new Promise(function (resolve, reject) {
      try {
        assertImageBelowLimit(file);
      } catch (sizeError) {
        reject(sizeError);
        return;
      }
      if (!isSupportedImageFile(file)) {
        reject(new Error('Tệp "' + String(file && file.name || 'không xác định') + '" rỗng hoặc không phải ảnh.'));
        return;
      }

      var reader = new FileReader();
      reader.onload = function () {
        var dataUrl = String(reader.result || '');
        var inferredType = inferImageMimeType(file);

        // Một số file ảnh trên Windows có MIME rỗng nên FileReader tạo
        // data:application/octet-stream hoặc data:;base64. Chuẩn hóa lại bằng
        // phần mở rộng để ảnh hợp lệ không bị báo lỗi oan.
        if (!/^data:image\/[^;]+;base64,/i.test(dataUrl) && inferredType) {
          dataUrl = dataUrl.replace(/^data:(?:application\/octet-stream)?;base64,/i, 'data:' + inferredType + ';base64,');
        }

        if (!/^data:image\/[^;]+;base64,/i.test(dataUrl)) {
          reject(new Error('Không đọc được dữ liệu ảnh "' + String(file.name || 'không xác định') + '".'));
          return;
        }
        resolve(dataUrl);
      };
      reader.onerror = function () {
        reject(reader.error || new Error('Không đọc được ảnh "' + String(file.name || 'không xác định') + '".'));
      };
      reader.onabort = function () {
        reject(new Error('Đã hủy đọc ảnh "' + String(file.name || 'không xác định') + '".'));
      };
      reader.readAsDataURL(file);
    });
  }

  async function collectSelectedImagePayloads(fileInput) {
    var files = fileInput && fileInput.files ? Array.from(fileInput.files) : [];
    var payloads = [];
    if (files.length > 7) throw new Error('Chỉ được chọn tối đa 7 ảnh.');

    for (var i = 0; i < files.length; i += 1) {
      var file = files[i];
      assertImageBelowLimit(file);
      if (!isSupportedImageFile(file)) {
        throw new Error('Tệp "' + String(file && file.name || 'không xác định') + '" rỗng hoặc không phải ảnh.');
      }

      payloads.push({
        name: String(file.name || ('image_' + (i + 1) + '.jpg')),
        type: inferImageMimeType(file) || 'image/jpeg',
        size: Number(file.size) || 0,
        dataUrl: await fileToDataUrl(file)
      });
    }

    return payloads;
  }

  var imageRetryCountdownTimer = null;
  var imageRetryCountdownState = null;
  var imageRetryRecoveryPending = false;
  var imageRetryRecoveryLastAt = 0;

  function pad2(value) {
    return String(Math.max(0, Number(value) || 0)).padStart(2, '0');
  }

  // 6.9.1: đếm ngược dạng mm:ss (từ 1 giờ trở lên: h:mm:ss).
  function formatImageRetryCountdown(milliseconds) {
    var totalSeconds = Math.max(0, Math.ceil((Number(milliseconds) || 0) / 1000));
    var hours = Math.floor(totalSeconds / 3600);
    var minutes = Math.floor((totalSeconds % 3600) / 60);
    var seconds = totalSeconds % 60;
    return pad2(hours) + ':' + pad2(minutes) + ':' + pad2(seconds);
  }

  function formatResultLineForDisplay(line) {
    // The final column is the send timestamp; keep the customer's own data intact.
    const parts = String(line).split('|');
    if (parts.length < 2) return line;
    const dateTime = /^(\d{2})-(\d{2})-(\d{4})\s+(\d{2}:\d{2}):\d{2}$/.exec(parts[parts.length - 1]);
    if (!dateTime) return line;
    parts[parts.length - 1] = dateTime[4] + ' ' + dateTime[1] + '/' + dateTime[2] + '/' + dateTime[3];
    return parts.join('|');
  }

  function formatRetryClock(timestamp) {
    var date = new Date(Number(timestamp) || Date.now());
    return pad2(date.getHours()) + ':' + pad2(date.getMinutes()) + ':' + pad2(date.getSeconds()) + ' ' +
      pad2(date.getDate()) + '/' + pad2(date.getMonth() + 1) + '/' + date.getFullYear();
  }


  function recoverExpiredImageRetryState() {
    var currentTime = Date.now();
    if (imageRetryRecoveryPending || currentTime - imageRetryRecoveryLastAt < 2500) return;
    imageRetryRecoveryPending = true;
    imageRetryRecoveryLastAt = currentTime;
    sendMessage({ action: ACTION_STATUS })
      .then(function (state) {
        if (!state || !state.exists) return;
        imageRetryCountdownState = state;
        handleState(state);
      })
      .catch(function () {})
      .finally(function () {
        imageRetryRecoveryPending = false;
      });
  }

  // 6.1.2: popup LỖI GỬI ẢNH ghi nguyên nhân lỗi; khi chưa đọc được công tắc "đẩy khách chưa gửi lên server"
  // (server chậm/lỗi lúc phát sinh lỗi) thì ghi ĐANG KIỂM TRA thay vì chỉ "sẽ thử lại sau x phút".
  var imageSwitchCheckedCampaign = '';
  function imageErrorReasonText(state) {
    var r = String((state && (state.lastError || state.alertMessage)) || '').replace(/\s+/g, ' ').trim();
    // 6.9.1: bản cũ còn lưu mã kỹ thuật trong lý do; đổi sang câu tiếng Việt khi hiển thị.
    r = r.replace(/CHƯA ĐẨY ĐƯỢC KHÁCH — CHƯA ĐÓNG HỒ SƠ:\s*/g, 'Chưa trả được khách chưa gửi về server: ')
      .replace(/RETURN_ACCOUNTING_CONFLICT:[^|]*/g, 'Server không nhận lại khách vì khách đã được ghi cho lượt gửi khác của hồ sơ này.')
      .replace(/\b[A-Z][A-Z0-9]*_[A-Z0-9_]{2,}:\s*/g, '');
    if (!r || /^lỗi gửi ảnh\.?$/i.test(r)) return 'NGUYÊN NHÂN: Facebook không trả về lý do cụ thể khi tải ảnh lên.';
    if (r.length > 260) r = r.slice(0, 257) + '...';
    return 'NGUYÊN NHÂN: ' + r;
  }
  function imageSwitchChecking(state) {
    return !!(state && state.imageSwitchUnconfirmed === true && String(state.campaignId || '') !== imageSwitchCheckedCampaign);
  }
  function imageRetryPopupDelayText(state, remainingMs) {
    var t = 'SẼ TỰ THỬ LẠI SAU ' + formatImageRetryCountdown(remainingMs).toUpperCase();
    return imageSwitchChecking(state) ? 'ĐANG KIỂM TRA CÀI ĐẶT ĐẨY KHÁCH CHƯA GỬI LÊN SERVER... • NẾU KHÔNG ĐẨY: ' + t : t;
  }

  function renderImageRetryCountdown() {
    var el = byId('armkt_image_retry_status');
    if (!el) return;
    var state = imageRetryCountdownState || {};
    var isImageRetryPause = state.status === 'paused' && state.pauseReason === 'image_error';
    if (!isImageRetryPause) {
      el.classList.add('d-none');
      el.classList.remove('is-waiting-schedule');
      el.textContent = '';
      return;
    }

    var retryAt = Math.max(0, Number(state.imageRetryAt) || 0);
    var remaining = retryAt - Date.now();

    // Ẩn popup lỗi ảnh trước thời điểm tự thử lại 5 giây để người dùng nhìn rõ
    // trạng thái chuẩn bị gửi lại. Thanh đếm ngược bên dưới vẫn tiếp tục chạy.
    if (retryAt > 0 && remaining <= 5000) {
      try {
        var retryPopup = document.getElementById('autoRMKTImageErrorOverlay');
        if (retryPopup) retryPopup.remove();
      } catch (_) {}
    }

    var retryCount = Math.max(1, Number(state.imageRetryCount) || 1);
    var retryMinutes = Math.max(1, Number(state.imageRetryMinutes) || Math.round((Number(state.imageRetryDelayMs) || 10800000) / 60000) || 180);
    try {
      var popupDelay = document.querySelector('#autoRMKTImageErrorOverlay .armkt-image-retry-popup-delay');
      if (popupDelay) {
        var popupRemaining = retryAt > 0 ? Math.max(0, remaining) : (retryMinutes * 60000);
        popupDelay.textContent = imageRetryPopupDelayText(state, popupRemaining);
      var popupReason = document.querySelector('#autoRMKTImageErrorOverlay .armkt-image-error-reason');
      if (popupReason) { var reasonText = imageErrorReasonText(state); if (popupReason.textContent !== reasonText) popupReason.textContent = reasonText; }
      }
    } catch (_) {}
    el.classList.remove('d-none');

    if (state.imageRetryWaitingForSchedule === true && remaining <= 0) {
      el.classList.add('is-waiting-schedule');
      el.textContent = 'LỖI GỬI ẢNH / VIDEO • Đã đủ ' + retryMinutes + ' phút nhưng đang nằm trong thời gian tự động tạm dừng. Tiện ích sẽ thử lại ngay khi lịch cho phép gửi. • Lần lỗi: ' + retryCount;
      return;
    }

    el.classList.remove('is-waiting-schedule');
    if (remaining > 0) {
      el.textContent = 'LỖI GỬI ẢNH / VIDEO • Tự thử lại sau ' + formatImageRetryCountdown(remaining) +
        ' • Lúc ' + formatRetryClock(retryAt) + ' • Lần lỗi: ' + retryCount;
    } else {
      // Không để giao diện treo vô thời hạn sau khi tải lại trang. Yêu cầu
      // background kiểm tra mốc retry: nếu đến hạn thì gửi lại ngay; nếu chưa
      // đến hạn thì background tự dựng lại timer/alarm và trả mốc mới.
      el.textContent = 'LỖI GỬI ẢNH / VIDEO • Đang kiểm tra để thử gửi lại đúng khách hiện tại...';
      recoverExpiredImageRetryState();
    }
  }

  function syncImageRetryCountdown(state) {
    imageRetryCountdownState = state && typeof state === 'object' ? state : {};
    renderImageRetryCountdown();
    if (!imageRetryCountdownTimer) {
      imageRetryCountdownTimer = setInterval(renderImageRetryCountdown, 1000);
    }
  }


  // Nhận state mới ngay sau khi người dùng đổi số phút ở khung BẮT BUỘC
  // GỬI KÈM ẢNH. Nhờ vậy mốc đếm ngược hiện tại đổi ngay, không cần tải lại.
  try {
    window.addEventListener('armkt:image-retry-setting-applied', function (event) {
      var detail = event && event.detail ? event.detail : {};
      var state = detail.state;
      if (state && state.exists) {
        syncImageRetryCountdown(state);
        setProgress(state);
      } else if (imageRetryCountdownState && imageRetryCountdownState.exists) {
        imageRetryCountdownState.imageRetryMinutes = Number(detail.imageRetryMinutes) || imageRetryCountdownState.imageRetryMinutes;
        renderImageRetryCountdown();
      }
    }, false);
  } catch (_) {}

  // BẢN SỬA 22/08/2026: Nhãn Đã gửi phải phản ánh kiểu gửi THỰC TẾ.
  // Ưu tiên lastSendMode do background ghi lại sau lần gửi thành công gần nhất.
  // Trước khi có kết quả đầu tiên, dùng imageCount để hiển thị đúng cấu hình chiến dịch.
  function syncSentModeLabel(state) {
    var label = byId('armkt_sent_mode_label');
    if (!label) return;

    var mode = state && String(state.lastSendMode || '');
    if (mode !== 'image_content' && mode !== 'content_only') {
      mode = state && Number(state.imageCount) > 0 ? 'image_content' : 'content_only';
    }

    var hasImageAndContent = mode === 'image_content';
    label.textContent = hasImageAndContent ? 'ẢNH / VIDEO + NỘI DUNG' : 'CHỈ NỘI DUNG';
    label.classList.toggle('armkt-sent-mode-image-content', hasImageAndContent);
    label.classList.toggle('armkt-sent-mode-content-only', !hasImageAndContent);
  }

  // v2.2.7: Thông báo phục hồi thuộc đúng campaign, khôi phục cả sau F5.
  function syncConnectionRecoveryNotice(state) {
    var notice = byId('armkt_connection_recovery_status');
    var returning = state && state.status === 'paused' && state.loginReturnPending === true;
    var waiting = state && state.status === 'paused' && (state.pauseReason === 'network_error' || (returning && state.loginReturnStatus !== 'blocked'));
    var blocked = state && state.status === 'paused' && (state.pauseReason === 'profile_product' || (returning && state.loginReturnStatus === 'blocked'));
    if (!waiting && !blocked) { if (notice) notice.remove(); return; }
    if (!notice) {
      var parent = byId('armkt_notice_zone') || byId('step_3_container'); // 4.7.6: vùng thông báo chung
      if (!parent) return;
      notice = document.createElement('div');
      notice.id = 'armkt_connection_recovery_status';
      notice.setAttribute('role', 'status'); notice.setAttribute('aria-live', 'polite');
      notice.style.cssText = 'padding:12px;margin:12px 0;border-radius:8px;border:1px solid;line-height:1.5;overflow-wrap:anywhere;';
      var text = document.createElement('div'); text.className = 'armkt-connection-recovery-message'; notice.appendChild(text);
      var stop = document.createElement('button'); stop.type = 'button'; stop.className = 'btn btn-sm';
      stop.textContent = 'DỪNG TỰ THỬ LẠI'; stop.style.cssText = 'margin-top:8px;background:#fff;color:#854d0e;border:1px solid #d6a549;';
      stop.addEventListener('click', function () {
        stop.disabled = true;
        sendMessage({ action: ACTION_PAUSE, campaignId: notice.dataset.campaignId }).then(function (response) {
          if (response && response.ok) handleState(response.state);
        }).catch(function () {}).finally(function () { stop.disabled = false; });
      });
      notice.appendChild(stop); parent.insertBefore(notice, parent.firstChild);
    }
    notice.dataset.campaignId = String(state.campaignId || '');
    notice.style.background = blocked ? '#fef2f2' : '#fffbeb';
    notice.style.color = blocked ? '#991b1b' : '#854d0e';
    notice.style.borderColor = blocked ? '#fecaca' : '#fcd34d';
    var message = state.lastError || 'MẤT KẾT NỐI • Đã giữ nguyên vị trí gửi. Tiện ích tự kiểm tra lại kết nối để chạy tiếp.';
    if(ArmktCommerce.customerMessage)message=ArmktCommerce.customerMessage(message);
    var textElement = notice.querySelector('.armkt-connection-recovery-message');
    if (textElement.textContent !== message) textElement.textContent = message;
    notice.querySelector('button').hidden = !waiting;
    // Loại banner kỹ thuật trùng với thông báo state; không xóa lỗi khác.
    var globalNotice = byId('armkt_global_notification');
    var globalText = globalNotice && globalNotice.querySelector('span');
    if (globalText && (globalText.textContent === message || /signal is aborted without reason/i.test(globalText.textContent))) globalNotice.classList.add('d-none');
  }

  function setProgress(state) {
    if (!state || !state.exists) return;
    syncConnectionRecoveryNotice(state);
    var waiting = state.liveNote || {};
    showLiveNote('wait', waiting.pill, waiting.text, waiting.until);
    syncElapsedTime(state);
    syncSentModeLabel(state);
    var total = Number(state.total) || 0;
    var index = Number(state.index) || 0;
    elapsedProgressIndex = Math.max(0, index);
    elapsedProgressTotal = Math.max(0, total);
    renderElapsedTime();
    setText('fchat_ai_number_send', formatInteger(index));
    setText('fchat_ai_number_total', formatInteger(total));
    setText('fchat_ai_number_success', formatInteger(Number(state.successCount) || 0));
    setText('fchat_ai_number_failure', formatInteger(Number(state.failureCount) || 0));

    // Thành công và Lỗi: khách vừa xử lý nằm trên cùng.
    // Chỉ đảo bản sao khi hiển thị để không làm thay đổi dữ liệu chiến dịch đã lưu.
    var successNewestFirst = Array.isArray(state.successes) ? state.successes.slice().reverse() : [];
    var failureNewestFirst = Array.isArray(state.failures) ? state.failures.slice().reverse() : [];
    setValue('list_customer_sending_success', successNewestFirst.map(formatResultLineForDisplay).join('\n'));
    setValue('list_customer_sending_failure', failureNewestFirst.map(formatResultLineForDisplay).join('\n'));

    // Chưa gửi giữ nguyên đúng thứ tự danh sách khách hàng ban đầu.
    setValue('list_customer_sending_pending', (state.pending || []).join('\n'));

    setProgressVisual(index, total);
    syncImageRetryCountdown(state);
  }

  function setRunningUi(state) {
    window.__armktRemoteContinueCampaignBusy = true;
    if (state) setProgress(state);
    var sending = byId('fchat_ai_sending');
    if (sending) sending.value = '1';
    show('btn_pause_send_message');
    hide('btn_continue_send_message_step_2');
    hide('btn_continue_send_message_step_3');
    hide('btn_create_new_campaign_paused');
    hide('btn_create_new_campaign');
  }

  function setPausedUi(state) {
    window.__armktRemoteContinueCampaignBusy = !!(state && (state.loginReturnPending || ['image_error', 'facebook_session', 'network_error'].indexOf(String(state.pauseReason || '')) !== -1));
    if (state) setProgress(state);
    var sending = byId('fchat_ai_sending');
    if (sending) sending.value = '0';
    hide('btn_pause_send_message');
    show('btn_continue_send_message_step_3');
    hide('btn_create_new_campaign');
    // Nút riêng cho trạng thái tạm dừng để không kích hoạt handler tải lại
    // trang của nút Gửi chiến dịch mới cũ.
    if (state && state.loginReturnPending) { hide('btn_continue_send_message_step_3'); hide('btn_create_new_campaign_paused'); }
    else if (state && state.exists !== false) show('btn_create_new_campaign_paused');
    else hide('btn_create_new_campaign_paused');
    try { window.__armktClearNextWaitSeconds(); } catch (_) {}
  }

  function setDoneUi(state) {
    window.__armktRemoteContinueCampaignBusy = false;
    if (state) setProgress(state);
    var sending = byId('fchat_ai_sending');
    if (sending) sending.value = '0';
    hide('btn_pause_send_message');
    hide('btn_continue_send_message_step_2');
    hide('btn_continue_send_message_step_3');
    hide('btn_create_new_campaign_paused');
    window.__armktSendFailReason = String(state && state.failReason || ''); // cho hộp báo kết quả (send_success_popup_patch.js)
    show('btn_create_new_campaign');
    try { window.__armktClearNextWaitSeconds(); } catch (_) {}
  }

  function ensureImageErrorPopup(state) {
    try {
      var existing = document.getElementById('autoRMKTImageErrorOverlay');
      if (existing) {
        syncImageRetryCountdown(state || imageRetryCountdownState || {});
        return;
      }
      var style = document.getElementById('autoRMKTImageErrorStyle');
      if (!style) {
        style = document.createElement('style');
        style.id = 'autoRMKTImageErrorStyle';
        style.textContent = '#autoRMKTImageErrorOverlay{position:fixed;inset:0;background:rgba(0,0,0,.18);display:flex;align-items:center;justify-content:center;z-index:2147483647}#autoRMKTImageErrorOverlay .box{background:#FEECEC;color:#3A0B0B;min-width:280px;padding:18px 22px;border-radius:14px;font-weight:800;font-size:18px;text-align:center;border:2px solid #EF4444;box-shadow:0 12px 40px rgba(0,0,0,.22);position:relative}#autoRMKTImageErrorOverlay button{position:absolute;top:7px;right:9px;border:0;background:transparent;font-size:20px;cursor:pointer}';
        document.documentElement.appendChild(style);
      }
      var overlay = document.createElement('div');
      overlay.id = 'autoRMKTImageErrorOverlay';
      var popupState = state || imageRetryCountdownState || {};
      var retryMinutes = Math.max(1, Number(popupState.imageRetryMinutes) || Math.round((Number(popupState.imageRetryDelayMs) || 10800000) / 60000) || 180);
      var popupRetryAt = Math.max(0, Number(popupState.imageRetryAt) || 0);
      var popupRemaining = popupRetryAt > 0 ? Math.max(0, popupRetryAt - Date.now()) : (retryMinutes * 60000);
      var popupCountdownText = formatImageRetryCountdown(popupRemaining).toUpperCase();
      overlay.innerHTML = '<div class="box"><button type="button">×</button><span class="armkt-pop-icon" style="display:flex;align-items:center;justify-content:center;width:36px;height:36px;margin:0 auto 10px;border-radius:999px;background:#EF4444;color:#fff"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m2 2 20 20"/><path d="M10.4 4H19a2 2 0 0 1 2 2v8.6"/><path d="M21 19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 1.2-1.8"/><path d="m3 15 4-4 5 5"/><path d="M14 14l1-1 3 3"/></svg></span>LỖI GỬI ẢNH<br><span style="display:block;margin-top:6px;font-size:14px;font-weight:600">ĐÃ TẠM DỪNG GỬI TIN</span><span class="armkt-image-error-reason" style="display:block;max-width:440px;margin:8px auto 0;font-size:12.5px;font-weight:600;line-height:1.45;color:#7f1d1d"></span><span class="armkt-image-retry-popup-delay" style="display:block;max-width:440px;margin:7px auto 0;line-height:1.45;font-size:13px;font-weight:600">SẼ TỰ THỬ LẠI SAU ' + popupCountdownText + '</span></div>';
      (document.body || document.documentElement).appendChild(overlay);
      try { var reasonEl = overlay.querySelector('.armkt-image-error-reason'); if (reasonEl) reasonEl.textContent = imageErrorReasonText(popupState); } catch (_) {}
      syncImageRetryCountdown(state || imageRetryCountdownState || {});
      function close() { try { overlay.remove(); } catch (_) {} }
      overlay.addEventListener('click', function (event) { if (event.target === overlay || event.target.tagName === 'BUTTON') close(); }, true);
    } catch (_) {}
  }

  /* 5.6.6: Facebook đã đăng nhập lại thành công (có c_user, không còn ô đăng nhập) → không hiện lại popup TẠM DỪNG khi khôi phục giao diện. */
  function facebookSessionLooksLoggedIn() {
    try {
      if (!/(?:^|;\s*)c_user=\d+/.test(String(document.cookie || ''))) return false;
      return !document.querySelector('input[name="pass"], form[action*="/login"], #login_form');
    } catch (_) { return false; }
  }
  function ensureFacebookSessionPausedPopupUnlessLoggedIn(message) {
    if (facebookSessionLooksLoggedIn()) {
      try { var oldPopup = document.getElementById('autoRMKTFacebookSessionOverlay'); if (oldPopup) oldPopup.remove(); } catch (_) {}
      return;
    }
    ensureFacebookSessionPausedPopup(message);
  }
  function ensureFacebookSessionPausedPopup(message) {
    if(ArmktCommerce.customerMessage)message=ArmktCommerce.customerMessage(message);
    try {
      var old = document.getElementById('autoRMKTFacebookSessionOverlay');
      if (old) old.remove();
      var style = document.getElementById('autoRMKTFacebookSessionStyle');
      if (!style) {
        style = document.createElement('style');
        style.id = 'autoRMKTFacebookSessionStyle';
        style.textContent = '#autoRMKTFacebookSessionOverlay{position:fixed;inset:0;background:rgba(15,23,42,.42);display:flex;align-items:center;justify-content:center;z-index:2147483647;padding:18px}#autoRMKTFacebookSessionOverlay .armkt-session-box{width:min(520px,100%);background:#fff;border:2px solid #dc2626;border-radius:16px;box-shadow:0 18px 60px rgba(0,0,0,.28);padding:22px 22px 18px;text-align:center;color:#111827}#autoRMKTFacebookSessionOverlay .armkt-session-title{font-size:20px;line-height:1.35;font-weight:800;color:#b91c1c;margin-bottom:10px}#autoRMKTFacebookSessionOverlay .armkt-session-message{font-size:16px;line-height:1.55;font-weight:600;white-space:pre-wrap}#autoRMKTFacebookSessionOverlay .armkt-session-note{font-size:14px;line-height:1.5;color:#475569;margin-top:10px}#autoRMKTFacebookSessionOverlay button{margin-top:16px;border:0;border-radius:10px;background:#dc2626;color:#fff;font-size:15px;font-weight:800;padding:10px 22px;cursor:pointer}';
        document.documentElement.appendChild(style);
      }
      var overlay = document.createElement('div');
      overlay.id = 'autoRMKTFacebookSessionOverlay';
      var safeMessage = String(message || 'Facebook yêu cầu đăng nhập lại hoặc xác minh tài khoản.')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
      overlay.innerHTML = '<div class="armkt-session-box"><div class="armkt-session-title">ĐÃ TẠM DỪNG GỬI TIN NHẮN</div><div class="armkt-session-message">' + safeMessage + '</div><div class="armkt-session-note">Hãy đăng nhập lại hoặc xử lý checkpoint, sau đó bấm Tiếp tục gửi. Khách đang gửi dở vẫn được giữ nguyên để thử lại.</div><button type="button">ĐÃ HIỂU</button></div>';
      (document.body || document.documentElement).appendChild(overlay);
      overlay.addEventListener('click', function (event) {
        if (event.target === overlay || event.target.tagName === 'BUTTON') {
          try { overlay.remove(); } catch (_) {}
        }
      }, true);
    } catch (_) {
      try { alert('ĐÃ TẠM DỪNG GỬI TIN NHẮN\n\n' + String(message || 'Facebook yêu cầu đăng nhập lại hoặc xác minh tài khoản.')); } catch (_) {}
    }
  }

  function handleState(state) {
    if(globalThis.ArmktExtensionLifecycle?.active())return;
    if (!state || !state.exists) return;
    var launchNow = window.__armktSendNowLaunch;
    if (window.__armktRandomLaunchPreparing && !launchNow) return;
    if (launchNow && (!launchNow.campaignId || launchNow.campaignId !== String(state.campaignId || ''))) return;
    currentCampaignId = state.campaignId || currentCampaignId;
    uiOwnsCampaign = true;

    // Chỉ mở XEM KẾT QUẢ cho chiến dịch được khởi tạo/tiếp tục ngay trong
    // phiên giao diện hiện tại. Không tự gắn kết quả cũ khi mở lại URL addon.
    showResultStepForCampaign(state);

    if (state.status === 'running' || state.status === 'preparing') {
      setRunningUi(state);
      // 5.9.3: đang chạy thì đóng thông báo lỗi cũ phía trên dòng Via / Link.
      try { var staleNotice = byId('armkt_global_notification'); if (staleNotice) staleNotice.classList.add('d-none'); } catch (_) {}
      try { if (runConflictRetry.id && !runConflictRetry.timer) clearRunConflictCountdown(); } catch (_) {}
      try { clearResumeCountdown('reload'); } catch (_) {}
      try { maybeShowRunningResumeNotice(state); } catch (_) {}
      var remainingMs = Math.max(0, Number(state.dueAt || 0) - Date.now());
      try {
        if (remainingMs > 0) window.__armktSetNextWaitSeconds(remainingMs);
      } catch (_) {}
    } else if (state.status === 'paused') {
      setPausedUi(state);
      maybeAutoResumeAfterExtensionReload(state);
      maybeAutoResumeAfterRunConflict(state);
    } else if (state.status === 'done') {
      setDoneUi(state);
    }
  }

  async function startNewCampaign() {
    window.__armktUserSelectedMainStep = '3';
    var pendingIntentSerial = newCampaignIntentSerial > startedNewCampaignIntentSerial
      ? newCampaignIntentSerial
      : 0;

    // Chặn gọi lặp của cùng một lần bấm, nhưng cho phép một yêu cầu danh sách
    // mới thay thế thao tác start cũ nếu biến starting trước đó chưa kịp nhả.
    if (pendingIntentSerial && startedNewCampaignIntentSerial >= pendingIntentSerial) return;
    if (!pendingIntentSerial && starting) return;

    var launch = window.__armktSendNowLaunch;
    function assertLaunch() {
      if (!launch) return;
      if (launch.cancelled || window.__armktSendNowLaunch !== launch) throw new Error('Lượt khởi chạy đã bị hủy.');
      if (String(byId('page_select') && byId('page_select').value || '').trim() !== launch.pageId) throw new Error('PAGE thay đổi trong lúc khởi chạy; đã dừng để tránh gửi nhầm.');
    }
    var operationSerial = ++startOperationSerial;
    if (pendingIntentSerial) startedNewCampaignIntentSerial = pendingIntentSerial;
    starting = true;

    // Lấy bản chụp đúng danh sách tại thời điểm bấm GỬI trước khi xóa liên kết
    // giao diện với chiến dịch cũ. Nếu hàm được gọi theo đường khác thì mới
    // đọc trực tiếp danh sách hiện tại trên giao diện làm phương án dự phòng.
    var customerSnapshot = takeSendCustomerSnapshot();
    if (!Array.isArray(customerSnapshot)) customerSnapshot = getCustomers();

    uiOwnsCampaign = false;
    currentCampaignId = '';
    try {
      assertLaunch();
      if (launch) customerSnapshot = launch.customers.slice();
      var config = getConfig(customerSnapshot);
      if (launch) {config.pageId = launch.pageId; launch.phase = 'loading_settings';}
      /* 2.8.7: PHẦN 3 hiện ngay "Đang khởi động" + đúng số khách (0/500, Chưa gửi 500) trong lúc chờ server.
       * Chỉ là giao diện: chưa tạo chiến dịch nền, chưa lấy/gửi khách; lỗi ở các bước sau vẫn về setPausedUi() như cũ. */
      var startingTotal = Math.min(Number(config.limit) || config.customers.length, config.customers.length);
      setProgress({
        exists: true, status: 'starting', elapsedMs: 0, total: startingTotal, index: 0,
        successCount: 0, failureCount: 0, successes: [], failures: [],
        pending: config.customers.slice(0, startingTotal)
      });
      // 3.7.3: Gửi từ dưới lên trên = đảo danh sách đúng một lần lúc tạo chiến dịch mới; chiến dịch nền
      // xử lý tuần tự như cũ nên index/biên nhận/khách chưa gửi không đổi cách tính. Lượt RANDOM lấy khách
      // theo giao dịch từ server không bị đảo.
      config.customersReversed = false;
      if (!launch && config.sendingOrder === 'reverse' && config.customers.length > 1) {
        config.customers = config.customers.slice().reverse();
        config.customersReversed = true;
      }
      // Chờ đọc đúng cấu hình đã lưu bền vững trước khi tạo campaign mới.
      // Đây là luồng của nút GỬI TIN NHẮN ở Phần 2. GỬI NGAY ở Phần 1 tự
      // chuyển sang Phần 2 và bấm chính nút này nên cũng dùng đúng cài đặt.
      // Không áp dụng việc đọc lại này cho thao tác TIẾP TỤC chiến dịch cũ.
      var phpRuntimeSettings = await loadPhpProductRuntimeSettings(config.pageId);
      config.requireImage = !!phpRuntimeSettings.requireImage;
      config.imageRetryMinutes = phpRuntimeSettings.imageRetryMinutes;
      config.pushUnsentOnImageError = !!phpRuntimeSettings.pushUnsentOnImageError;
      config.pushUnsentOnLoginError = !!phpRuntimeSettings.pushUnsentOnLoginError;
      if (operationSerial !== startOperationSerial) return;
      assertLaunch();
      if (!config.customers.length) throw new Error('Danh sách khách hàng đang trống.');
      if (!config.pageId) throw new Error('Chưa chọn Fanpage gửi đi.');
      if (!config.messageTemplate.trim()) throw new Error('Chưa nhập nội dung tin nhắn.');

      // Đọc và kiểm tra toàn bộ bộ ảnh trước khi tạo campaign nền. Nếu một file
      // hỏng/rỗng thì dừng ngay, không để lại campaign ở trạng thái preparing.
      var fileInput = byId('image_file');
      var selectedImages = await collectSelectedImagePayloads(fileInput);
      // 2.1.5: video (nếu có) cũng là tệp đính kèm hợp lệ cho BẮT BUỘC GỬI KÈM ẢNH / VIDEO.
      var hasStep2Video = false;
      if (config.requireImage && selectedImages.length === 0) {
        try { var vs = await new Promise(function (res) { chrome.runtime.sendMessage({ action: 'armkt_cvideo_state' }, function (r) { void chrome.runtime.lastError; res(r || {}); }); }); hasStep2Video = !!(vs && vs.ok && vs.meta && vs.meta[vs.active === 'server' ? 'server' : 'local']); } catch (_) {}
      }
      if (config.requireImage && selectedImages.length === 0 && !hasStep2Video) {
        throw new Error('Đang bật BẮT BUỘC GỬI KÈM ẢNH / VIDEO nhưng chưa chọn ảnh / video ở Bước 2.');
      }
      if (operationSerial !== startOperationSerial) return;
      assertLaunch();

      setRunningUi({
        exists: true,
        status: 'running',
        elapsedMs: 0,
        total: config.limit,
        index: 0,
        successCount: 0,
        failureCount: 0,
        successes: [],
        failures: [],
        pending: config.customers.slice(0, config.limit)
      });
      try { window.__armktSetNextWaitSeconds(0); } catch (_) {}

      // Bắt buộc chờ lệnh hủy chiến dịch cũ hoàn tất. Nếu gửi ACTION_INIT
      // song song, callback ACTION_CANCEL cũ có thể chạy sau và đặt campaign
      // về null, làm mất chiến dịch mới vừa tạo.
      if (pendingOldCampaignCancelPromise) {
        var ended = await pendingOldCampaignCancelPromise;
        if (ended && ended.demoRaw) {
          config.customers = realDemoLines(config.customers, ended.demoRaw);
          config.limit = Math.min(Number(config.limit) || config.customers.length, config.customers.length);
          if (!config.customers.length) throw new Error('Máy chủ không còn giữ khách của lượt trước. Quét lại PAGE rồi bấm GỬI.');
        }
      }
      if (operationSerial !== startOperationSerial) return;
      assertLaunch();
      pendingOldCampaignCancelPromise = null;
      pendingOldCampaignId = '';

      assertLaunch();
      if (launch) launch.phase = 'initializing';
      var initResponse = await sendMessage({ action: ACTION_INIT, ...config, imageTotal: selectedImages.length });
      if (operationSerial !== startOperationSerial) {
        if (initResponse && initResponse.campaignId) {
          sendMessage({ action: ACTION_CANCEL, campaignId: initResponse.campaignId }).catch(function () {});
        }
        return;
      }
      if (!initResponse.ok) throw new Error(initResponse.error || 'Không tạo được chiến dịch nền.');
      var createdCampaignId = String(initResponse.campaignId || '');
      if (Number(initResponse.duplicateCount) > 0) try { window.__armktShowInlineNotification('Danh sách có ' + initResponse.duplicateCount + ' dòng trùng khách. Đã bỏ dòng trùng, mỗi khách chỉ nhận 1 tin.', 'success'); } catch (_) {}
      var givenCustomers = config.customers.slice(0, Number(config.limit) || undefined);
      if (window.__armktStep1ListGiven) window.__armktStep1ListGiven(createdCampaignId, givenCustomers, false);
      if (launch) {
        launch.campaignId = createdCampaignId; launch.phase = 'uploading_images';
        var pendingLaunch = await chrome.storage.local.get('armkt_random_start_pending_v1');
        pendingLaunch = pendingLaunch && pendingLaunch.armkt_random_start_pending_v1;
        if (pendingLaunch && pendingLaunch.pageId === launch.pageId && window.__armktCanonicalSendCustomers(pendingLaunch.customers).join('\n') === window.__armktCanonicalSendCustomers(launch.customers).join('\n')) {
          pendingLaunch.campaignId = createdCampaignId;
          await chrome.storage.local.set({armkt_random_start_pending_v1:pendingLaunch});
        }
        assertLaunch();
      }
      currentCampaignId = createdCampaignId;
      uiOwnsCampaign = true;
      lastCampaignEditorState = null;

      // Chuyển toàn bộ ảnh hợp lệ sang background một lần. Background giữ bộ
      // ảnh này và tự chọn ngẫu nhiên đúng 1 ảnh cho từng khách/lần thử gửi.
      for (var i = 0; i < selectedImages.length; i += 1) {
        if (operationSerial !== startOperationSerial) {
          sendMessage({ action: ACTION_CANCEL, campaignId: createdCampaignId }).catch(function () {});
          return;
        }
        var imageResponse = await sendMessage({
          action: ACTION_ADD_IMAGE,
          campaignId: createdCampaignId,
          image: selectedImages[i]
        });
        if (operationSerial !== startOperationSerial) {
          sendMessage({ action: ACTION_CANCEL, campaignId: createdCampaignId }).catch(function () {});
          return;
        }
        if (!imageResponse.ok) throw new Error(imageResponse.error || 'Không chuyển được ảnh sang background.');
      }

      assertLaunch();
      if (launch) {launch.phase = 'starting'; launch.startRequested = true;}
      var startResponse = await sendMessage({ action: ACTION_START, campaignId: createdCampaignId });
      if (operationSerial !== startOperationSerial) return;
      assertLaunch();
      var waitingForConnection = startResponse.state && startResponse.state.status === 'paused' &&
        startResponse.state.pauseReason === 'network_error' && String(startResponse.state.campaignId || '') === createdCampaignId;
      // Đã lưu campaign và đang chờ server: không hủy campaign khi START gặp lỗi kết nối.
      if (!startResponse.ok && !waitingForConnection) throw new Error(startResponse.error || 'Không khởi động được chiến dịch nền.');
      if (window.__armktStep1ListGiven) window.__armktStep1ListGiven(createdCampaignId, givenCustomers, true);
      if (launch) {
        if (!startResponse.state || String(startResponse.state.pageId || '') !== launch.pageId || String(startResponse.state.campaignId || '') !== createdCampaignId) throw new Error('Xác nhận chiến dịch không khớp PAGE/lượt gửi.');
        launch.result = {ok:true, campaignId:createdCampaignId, state:startResponse.state};
        launch.phase = 'started';
      }
      handleState(startResponse.state);
      fetchCampaignEditorState(true).catch(function () {});
    } catch (error) {
      if (launch && launch.startRequested) {
        try {
          var checked = await sendMessage({action:ACTION_STATUS});
          if (checked && checked.exists && String(checked.campaignId || '') === launch.campaignId && String(checked.pageId || '') === launch.pageId && ['running','paused','done'].indexOf(checked.status) !== -1) {
            launch.cancelled = false; launch.error = ''; launch.result = {ok:true,campaignId:launch.campaignId,state:checked};
            handleState(checked); return;
          }
        } catch (statusError) {
          launch.error = 'Mất kết nối khi xác nhận chiến dịch. Khách vẫn được giữ; F5 để nối lại, không lấy thêm khách.';
          launch.uncertain = true;
          return; // Không hủy một chiến dịch có thể đã bắt đầu gửi.
        }
      }
      if (launch) {launch.error = String(error && error.message || error); launch.cancelled = true;}
      // Nếu lỗi xảy ra sau ACTION_INIT (đọc/chuyển một ảnh thất bại, background
      // mất kết nối...), hủy campaign preparing để lần gửi sau không nối nhầm.
      try {
        if (typeof createdCampaignId !== 'undefined' && createdCampaignId) {
          await sendMessage({ action: ACTION_CANCEL, campaignId: createdCampaignId });
        }
      } catch (_) {}
      currentCampaignId = '';
      uiOwnsCampaign = false;
      renderResultStatus('paused'); // 2.8.7: khởi động lỗi → bỏ nhãn "Đang khởi động"
      setPausedUi();
      if (!launch) { // chưa tạo được chiến dịch → về Bước 2, giữ nội dung + danh sách, bấm GỬI TIN NHẮN lại được
        if (pendingIntentSerial && startedNewCampaignIntentSerial === pendingIntentSerial) startedNewCampaignIntentSerial = pendingIntentSerial - 1;
        returnToStep2AfterFailedStart();
        try { alert(error && error.message ? error.message : String(error)); } catch (_) {} // báo sau khi đã về Bước 2, không bị ẩn theo Bước 3
      }
    } finally {
      if (operationSerial === startOperationSerial) starting = false;
    }
  }

  async function collectResumeEditorUpdate() {
    /*
     * Khi quay từ Bước 3 về Bước 2, người dùng có thể sửa nội dung, thời gian
     * gửi, vị trí gửi hoặc cài đặt ảnh. Trước khi tiếp tục, chụp lại đúng dữ
     * liệu đang hiển thị để background cập nhật chiến dịch đang tạm dừng.
     * Tuyệt đối không gửi lại danh sách khách hàng tại đây: chiến dịch vẫn tiếp
     * tục từ đúng index và đúng danh sách khách chưa gửi đang giữ trong nền.
     */
    var config = getConfig();
    var update = {
      messageTemplate: String(config.messageTemplate || ''),
      minDelay: Number(config.minDelay) || 2,
      maxDelay: Number(config.maxDelay) || 4,
      sendPosition: Number(config.sendPosition) === 1 ? 1 : 2,
      requireImage: config.requireImage === true,
      imageRetryMinutes: Number(config.imageRetryMinutes) || 180,
      sendingOrder: String(config.sendingOrder || ''),
      imageSendMode: config.imageSendMode === 'all' ? 'all' : 'random'
    };

    // Chỉ thay danh sách ảnh của chiến dịch khi Bước 2 đang có FileList.
    // Danh sách có thể gồm nhiều ảnh; background vẫn chỉ random 1 ảnh/lượt gửi.
    // Nếu không có file mới thì giữ nguyên toàn bộ bộ ảnh cũ trong nền.
    var fileInput = byId('image_file');
    var files = fileInput && fileInput.files ? Array.from(fileInput.files) : [];
    if (files.length > 0) {
      update.images = await collectSelectedImagePayloads(fileInput);
      update.imagesChanged = true;
    }
    return update;
  }

  // 2.7.0: Tiếp tục luôn dùng RESUME của cùng campaign; không suy luận từ
  // độ hiển thị nút đã bị handler cũ thay đổi, không tạo INIT mới.
  /* 5.4.0: chiến dịch bị TẠM DỪNG vì TẢI LẠI TIỆN ÍCH (không phải người dùng bấm DỪNG) tự TIẾP TỤC GỬI khi trang Facebook mới
   * đã mở và còn đăng nhập — đúng luồng nút TIẾP TỤC GỬI (giữ vị trí, không lấy khách mới). Facebook đã đăng xuất thì để luồng
   * TỰ ĐĂNG NHẬP LẠI xử lý (đăng nhập xong tự chạy tiếp). Mỗi chiến dịch thử tối đa 3 lần, cách 10 giây. */
  var extensionReloadAutoResume = {};
  function facebookLooksLoggedIn() {
    try {
      if (!/(?:^|;\s*)c_user=\d+/.test(String(document.cookie || ''))) return false;
      return !document.querySelector('input[name="pass"], form[action*="/login"], #login_form');
    } catch (_) { return false; }
  }
  /* 5.9.3: TẠM DỪNG vì "Hồ sơ này đang chạy ở một phiên Chrome khác" → tự TIẾP TỤC GỬI mỗi 2 phút, đúng luồng nút
   * TIẾP TỤC GỬI (giữ vị trí, không lấy khách mới). Máy chủ chỉ cấp lượt khi lượt cũ đã hết hạn nên không gửi trùng.
   * Người dùng bấm DỪNG / tạo chiến dịch mới (lý do tạm dừng đổi) thì ngừng thử. */
  var RUN_CONFLICT_RETRY_MS = 120000;
  var runConflictRetry = { id: '', timer: 0, dueAt: 0, tick: 0 };
  /* 5.9.6: hiện đếm ngược tới lần tự TIẾP TỤC GỬI ngay dưới thông báo lỗi (vùng thông báo phía trên dòng Via / Link). */
  function renderRunConflictCountdown() {
    var box = byId('armkt_run_conflict_countdown');
    if (!runConflictRetry.id) { if (box) box.remove(); if (runConflictRetry.tick) { clearInterval(runConflictRetry.tick); runConflictRetry.tick = 0; } return; }
    if (!box) {
      var zone = byId('armkt_notice_zone'); if (!zone) return;
      box = document.createElement('div'); box.id = 'armkt_run_conflict_countdown'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'off');
      zone.insertBefore(box, zone.firstChild);
    }
    var left = Math.max(0, Math.ceil((runConflictRetry.dueAt - Date.now()) / 1000));
    box.textContent = runConflictRetry.dueAt > 0 && left > 0
      ? 'Tự TIẾP TỤC GỬI sau ' + Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0') + ' (chờ lượt chạy cũ hết hạn).'
      : 'Đang tự TIẾP TỤC GỬI…';
  }
  function clearRunConflictCountdown() {
    if (runConflictRetry.timer) { clearTimeout(runConflictRetry.timer); runConflictRetry.timer = 0; }
    runConflictRetry.id = ''; runConflictRetry.dueAt = 0; renderRunConflictCountdown();
  }
  function isRunConflictPause(state) {
    return !!(state && state.exists !== false && state.status === 'paused' && state.pauseReason === 'license' &&
      /phiên Chrome khác/i.test(String(state.lastError || '')));
  }
  function maybeAutoResumeAfterRunConflict(state) {
    if (!isRunConflictPause(state)) { if (runConflictRetry.id) clearRunConflictCountdown(); return; }
    var id = String(state.campaignId || '');
    if (!id || (runConflictRetry.id === id && runConflictRetry.timer)) return;
    if (runConflictRetry.timer) clearTimeout(runConflictRetry.timer);
    runConflictRetry.id = id;
    runConflictRetry.dueAt = Date.now() + RUN_CONFLICT_RETRY_MS;
    if (!runConflictRetry.tick) runConflictRetry.tick = setInterval(renderRunConflictCountdown, 1000);
    renderRunConflictCountdown();
    runConflictRetry.timer = setTimeout(async function () {
      runConflictRetry.timer = 0; runConflictRetry.dueAt = 0; renderRunConflictCountdown();
      try {
        if (globalThis.ArmktExtensionLifecycle?.active()) return;
        var current = await sendMessage({ action: ACTION_STATUS });
        if (!isRunConflictPause(current) || String(current.campaignId || '') !== id) return;
        if (String(currentCampaignId || '') !== id) handleState(current);
        await resumeCampaign({ campaignId: id, auto: true });
      } catch (_) {}
      try { var after = await sendMessage({ action: ACTION_STATUS }); if (isRunConflictPause(after)) maybeAutoResumeAfterRunConflict(after); else if (!runConflictRetry.timer && after && after.status !== 'running' && after.status !== 'preparing') clearRunConflictCountdown(); } catch (_) {}
    }, RUN_CONFLICT_RETRY_MS);
  }
  /* 6.0.1: chuyển PHẦN 1 → PHẦN 2: tự cuộn tới mép trên khối NẠP NỘI DUNG TỪ SERVER (bản không có khối này: ô nội dung);
   * PHẦN 2 → PHẦN 3: tự cuộn tới mép trên khối Hồ sơ. Chỉ cuộn khung tiện ích, không cuộn trang Facebook. */
  (function watchStepTransitions() {
    var last = '', watched = [], observer = null;
    function stepEl(i) { return document.getElementById('step_' + i + '_container'); }
    function currentStep() {
      for (var i = 3; i >= 1; i--) { var el = stepEl(i); if (el && !el.classList.contains('d-none') && el.getClientRects().length) return String(i); }
      return '';
    }
    function scrollToTop(el) {
      if (!el || !el.getClientRects().length) return;
      for (var p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
        var oy = getComputedStyle(p).overflowY;
        if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight + 1) {
          var top = el.getBoundingClientRect().top - p.getBoundingClientRect().top + p.scrollTop - 8;
          try { p.scrollTo({ top: Math.max(0, top), behavior: 'smooth' }); } catch (_) { p.scrollTop = Math.max(0, top); }
          return;
        }
      }
    }
    // 3.1.8: đang có thẻ vàng báo việc chờ / đổi PAGE (nằm trên ô Hồ sơ) → cuộn tới thẻ đó, không cuộn qua làm khuất.
    function profileTarget() { var note = document.getElementById('armkt_live_notes'); return note && note.getClientRects().length ? note : document.getElementById('armkt_result_profile_display') || stepEl(3); }
    function scrollProfileSoon() { setTimeout(function () { scrollToTop(profileTarget()); }, 200); setTimeout(function () { scrollToTop(profileTarget()); }, 700); setTimeout(function () { scrollToTop(profileTarget()); }, 1500); }
    function check() {
      var cur = currentStep(); if (!cur || cur === last) return;
      var prev = last; last = cur;
      var pick = null;
      // 2.7.0: PHẦN 1 → PHẦN 2 cuộn tới mép trên PHẦN 2 (ô Hồ sơ), như PHẦN 2 → 3. Trước đây đích là khối nạp nội dung từ server —
      // bố cục mới đã dời khối này vào thẻ Gửi tin nhắn cạnh nút ĐANG TẢI / TẢI LẠI nên khung dừng ở mép trên nút đó.
      if (prev === '1' && cur === '2') pick = function () { var b = document.getElementById('armkt_result_profile_display_step_2'); return b && b.getClientRects().length ? b : stepEl(2); };
      // 6.1.5: vào PHẦN 3 từ bất kỳ phần nào (2→3, hoặc 1→3 khi tự chạy lại sau ĐĂNG NHẬP LẠI) → cuộn tới mép trên Hồ sơ.
      else if (cur === '3') pick = profileTarget;
      if (pick) { setTimeout(function () { scrollToTop(pick()); }, 200); setTimeout(function () { scrollToTop(pick()); }, 700); }
    }
    function bind() {
      var els = [stepEl(1), stepEl(2), stepEl(3)];
      if (els.every(function (el, i) { return el === watched[i]; })) return;
      if (observer) observer.disconnect();
      watched = els; last = currentStep();
      if (!els.some(Boolean)) return;
      // 6.1.5: trang vừa tải lại (vd. sau ĐĂNG NHẬP LẠI) mà tiện ích mở thẳng vào PHẦN 3 để chạy tiếp → cũng cuộn tới mép trên Hồ sơ.
      if (last === '3') scrollProfileSoon();
      observer = new MutationObserver(check);
      els.forEach(function (el) { if (el) observer.observe(el, { attributes: true, attributeFilter: ['class', 'style', 'hidden'] }); });
    }
    bind(); setInterval(bind, 2000);
  })();

  /* 5.9.7: có thông báo/lỗi mới ở bất kỳ phần nào (PHẦN 1, 2, 3 và vùng phía trên dòng Via / Link) → tự cuộn khung tiện ích tới
   * mép trên thông báo đó. Chỉ cuộn khung chứa (không cuộn trang Facebook); thay đổi chỉ khác chữ số (đồng hồ đếm ngược) không cuộn lại. */
  (function watchAddonNotices() {
    var NOTICE_SEL = '#armkt_global_notification,#armkt_notice_zone>*,#armkt_live_notes>*,#armkt_scan_recovery_notice,#armkt_connection_recovery_status,' +
      '#armkt_server_message_status,#armkt_page_catalog_wait,#armkt_login_recovery_progress,.armkt-auto-login-status,.armkt-recovery-box,#armkt_auto_scan_transition_notice';
    var modal = null, observer = null, seen = Object.create(null), scrollTimer = 0, aboveBefore = 0;
    /* 2.0.4 (tiện ích): thông báo hiện lúc khung tiện ích chưa cuộn được (trang vừa mở, danh sách PAGE còn đang tải) → không bỏ qua
     * mà thử lại tới 30 giây; cuộn được rồi thì chỉnh lại thêm 2 lần (0,7 / 1,5 giây) vì khối phía trên có thể còn đổi chiều cao. */
    var pending = null;
    function shown(el) { return !!(el && el.isConnected && el.getClientRects().length && el.offsetHeight > 0 && !el.classList.contains('d-none')); }
    function keyOf(el) {
      /* 2.2.3: thẻ tiến trình quét đổi chữ sau MỖI phần khách ("Đã nhận thêm dữ liệu…" ↔ "Đang chờ Facebook phản hồi…") → trước đây bị coi là
       * thông báo mới và kéo khung tiện ích lên/xuống liên tục khi đang quét. Chỉ tính là mới khi TRẠNG THÁI quét đổi (bắt đầu / thử lại / gián đoạn / xong). */
      if (el.id === 'armkt_scan_progress') return el.id + '|' + String(el.getAttribute('data-state') || '');
      return (el.id || el.className || el.tagName) + '|' + String(el.textContent || '').replace(/\d+/g, '#').replace(/\s+/g, ' ').trim().slice(0, 160);
    }
    function scrollHost(el) {
      for (var p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
        var oy = getComputedStyle(p).overflowY;
        if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight + 1) return p;
      }
      return null;
    }
    function isLoginInfo(el) {
      if (!el.matches || !el.matches('.armkt-auto-login-status,#armkt_login_recovery_progress')) return false;
      return !/lỗi|thất bại|không thể|không đăng nhập|sai mật khẩu|checkpoint|xác minh|hết hạn|bị chặn|cần đăng nhập/i.test(String(el.textContent || ''));
    }
    function check() {
      scrollTimer = 0; if (!modal) return;
      var list = Array.prototype.slice.call(modal.querySelectorAll(NOTICE_SEL)).filter(function (el) { return shown(el) && String(el.textContent || '').trim(); });
      var next = Object.create(null), target = null, targetTop = Infinity;
      var loginDone = false;
      // 6.3.8: đếm thông báo đang hiện phía trên khung Hồ sơ của PHẦN 3 (vùng trên dòng Via / Link).
      var s3Box = document.getElementById('step_3_container'), profBox = document.getElementById('armkt_result_profile_display');
      var s3Shown = !!(s3Box && profBox && !s3Box.classList.contains('d-none') && s3Box.getClientRects().length && profBox.getClientRects().length);
      var aboveNow = s3Shown ? list.filter(function (el) { return !isLoginInfo(el) && !!(el.compareDocumentPosition(profBox) & Node.DOCUMENT_POSITION_FOLLOWING); }).length : 0;
      var aboveCleared = s3Shown && aboveBefore > 0 && aboveNow === 0;
      aboveBefore = aboveNow;
      list.forEach(function (el) {
        var k = keyOf(el); next[k] = true;
        if (seen[k]) return;
        // 2.7.0: dòng trạng thái nạp nội dung từ server (Đang tải… / Đang dùng SERVER…) chỉ là tiến trình → không kéo khung xuống nút
        // ĐANG TẢI; chỉ cuộn tới khi là lỗi (data-state="error", vd. không tải được nội dung).
        if (el.id === 'armkt_server_message_status' && el.getAttribute('data-state') !== 'error') return;
        // 6.2.0: dòng trạng thái TỰ ĐĂNG NHẬP LẠI (đang chờ giao diện, ĐÃ ĐĂNG NHẬP LẠI • TIẾP TỤC CHIẾN DỊCH...) nằm cuối khung,
        // chỉ là tiến trình/kết quả tốt → không kéo khung xuống cuối. Đăng nhập lại xong thì giữ ở mép trên Hồ sơ (PHẦN 3).
        if (isLoginInfo(el)) { if (/ĐÃ ĐĂNG NHẬP LẠI|TIẾP TỤC CHIẾN DỊCH/i.test(String(el.textContent || ''))) loginDone = true; return; }
        var top = el.getBoundingClientRect().top; if (top < targetTop) { targetTop = top; target = el; }
      });
      seen = next;
      if (!target && loginDone) {
        var s3 = document.getElementById('step_3_container');
        if (s3 && !s3.classList.contains('d-none') && s3.getClientRects().length) target = document.getElementById('armkt_result_profile_display') || s3;
      }
      // 6.3.8: các thông báo phía trên dòng Via / Link vừa ẩn hết → về mép trên khung Hồ sơ.
      if (!target && aboveCleared) target = profBox;
      if (!target && pending && Date.now() < pending.until && shown(pending.el)) target = pending.el;
      if (!target) return;
      var host = scrollHost(target);
      if (!host) {
        if (!pending || pending.el !== target) pending = { el: target, until: Date.now() + 30000 };
        if (Date.now() < pending.until) setTimeout(schedule, 1000);
        return;
      }
      pending = null;
      var go = function () {
        if (!shown(target)) return;
        var h = scrollHost(target); if (!h) return;
        var top = target.getBoundingClientRect().top - h.getBoundingClientRect().top + h.scrollTop - 8;
        if (Math.abs(top - h.scrollTop + 8) < 4 && top >= 0) return;
        try { h.scrollTo({ top: Math.max(0, top), behavior: 'smooth' }); } catch (_) { h.scrollTop = Math.max(0, top); }
      };
      go(); setTimeout(go, 700); setTimeout(go, 1500);
    }
    function schedule() { if (!scrollTimer) scrollTimer = setTimeout(check, 150); }
    function bind() {
      var m = document.getElementById('myModalABC');
      if (m === modal) return;
      if (observer) observer.disconnect();
      modal = m; seen = Object.create(null); if (!m) return;
      observer = new MutationObserver(schedule);
      observer.observe(m, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
      schedule();
    }
    bind(); setInterval(bind, 2000);
  })();

  /* 5.9.7: đếm ngược cho các lượt TỰ TIẾP TỤC GỬI (vd. sau khi tiện ích vừa tải lại) trong vùng thông báo. */
  var resumeCountdowns = {};
  function setResumeCountdown(key, dueAt, label) {
    clearResumeCountdown(key);
    var paint = function () {
      var box = byId('armkt_resume_countdown_' + key);
      if (!box) { var zone = byId('armkt_notice_zone'); if (!zone) return; box = document.createElement('div'); box.id = 'armkt_resume_countdown_' + key; box.className = 'armkt-resume-countdown'; box.setAttribute('role', 'status'); zone.insertBefore(box, zone.firstChild); }
      var left = Math.max(0, Math.ceil((dueAt - Date.now()) / 1000));
      box.textContent = label + (left > 0 ? ' sau ' + Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0') + '.' : ': đang thực hiện…');
    };
    paint(); resumeCountdowns[key] = setInterval(paint, 1000);
  }
  /* 5.9.9: trang Facebook vừa tải (mở lại hồ sơ / F5) mà chiến dịch đang chạy dở và còn đang chờ giữa hai khách
   * → báo rõ đang tự chạy tiếp + đếm ngược tới lúc gửi khách kế tiếp (trước đây im lặng, một lúc sau mới gửi). */
  var runningResumeNoticeShown = false, pageLoadedAt = Date.now();
  function maybeShowRunningResumeNotice(state) {
    if (runningResumeNoticeShown || Date.now() - pageLoadedAt > 90000 || !state || state.runtimeSuspendedByProfileClosed === true) return;
    var due = Math.max(0, Number(state.dueAt) || 0);
    if (due <= Date.now() + 1000) return;
    runningResumeNoticeShown = true;
    var page = String(state.pageName || state.pageId || '').replace(/\s+/g, ' ').trim();
    setResumeCountdown('running', due, 'Chiến dịch đang dở được tự chạy tiếp' + (page ? ' (PAGE ' + page + ')' : '') + ' • Gửi khách kế tiếp');
    setTimeout(function () { clearResumeCountdown('running'); }, Math.max(0, due - Date.now()) + 8000);
  }
  function clearResumeCountdown(key) {
    if (resumeCountdowns[key]) { clearInterval(resumeCountdowns[key]); delete resumeCountdowns[key]; }
    var box = byId('armkt_resume_countdown_' + key); if (box) box.remove();
  }
  function maybeAutoResumeAfterExtensionReload(state) {
    if (!state || state.status !== 'paused' || state.pauseReason !== 'extension_reload') return;
    var id = String(state.campaignId || '');
    if (!id || extensionReloadAutoResume[id]) return;
    extensionReloadAutoResume[id] = { attempts: 0 };
    var attempt = function () {
      var track = extensionReloadAutoResume[id];
      if (!track || track.attempts >= 3) { clearResumeCountdown('reload'); return; }
      track.attempts += 1;
      var reloadDelay = track.attempts === 1 ? 8000 : 10000;
      setResumeCountdown('reload', Date.now() + reloadDelay, 'Tiện ích vừa tải lại • Tự TIẾP TỤC GỬI (lần ' + track.attempts + '/3)');
      setTimeout(async function () {
        clearResumeCountdown('reload');
        try {
          if (globalThis.ArmktExtensionLifecycle?.active()) return;
          var current = await sendMessage({ action: ACTION_STATUS });
          if (!current || !current.exists || current.status !== 'paused' || current.pauseReason !== 'extension_reload' || String(current.campaignId || '') !== id) return;
          if (!facebookLooksLoggedIn()) { attempt(); return; }
          if (String(currentCampaignId || '') !== id) handleState(current);
          await resumeCampaign({ campaignId: id, auto: true });
        } catch (_) { attempt(); }
      }, reloadDelay);
    };
    attempt();
  }
  function resumeCampaign(state) {
    if(manualResumeFlight)return manualResumeFlight;
    const job=(async function(){if(manualPauseFlight)await manualPauseFlight;return resumeCampaignOnce(state);})();
    manualResumeFlight=job;job.finally(function(){if(manualResumeFlight===job)manualResumeFlight=null;}).catch(function(){});return job;
  }
  function pauseCampaign() {
    if(manualPauseFlight)return manualPauseFlight;
    const job=(async function(){
      if(!currentCampaignId){const existing=await sendMessage({action:ACTION_STATUS});if(!existing||!existing.exists)throw new Error('Không tìm thấy chiến dịch để tạm dừng.');handleState(existing);}
      const response=await sendMessage({action:ACTION_PAUSE,campaignId:currentCampaignId});
      if(!response||!response.ok)throw new Error(response&&response.error||'Chưa xác nhận được tạm dừng.');
      if(response.state)handleState(response.state);return response;
    })();
    manualPauseFlight=job;job.finally(function(){if(manualPauseFlight===job)manualPauseFlight=null;}).catch(function(){});return job;
  }
  async function resumeCampaignOnce(state) {
    var resumeId = String((state && state.campaignId) || currentCampaignId || '');
    if(!resumeId){const existing=await sendMessage({action:ACTION_STATUS});if(!existing||!existing.exists)throw new Error('Không tìm thấy chiến dịch đã dừng; không tạo lượt gửi mới.');handleState(existing);resumeId=String(existing.campaignId||'');}
    var editorUpdate = await collectResumeEditorUpdate();
    if (!String(editorUpdate.messageTemplate || '').trim()) {
      var savedEditor = await fetchCampaignEditorState(true);
      // UI nguồn SERVER/ADDON có thể chưa nạp sau reload. Khi người dùng chưa
      // sửa nội dung, giữ TOÀN BỘ cấu hình nền (cả ảnh/delay/vị trí) và chỉ RESUME.
      // Không lấy khách mới, không dựng lại campaign từ danh sách pending.
      editorUpdate = await collectResumeEditorUpdate();
      if (String(editorUpdate.messageTemplate || '').trim()) {
        // Nội dung vừa nạp hoặc người dùng vừa nhập trong lúc đọc bản lưu.
      } else if (resumeMessageEditedCampaignId !== resumeId && savedEditor &&
          String(savedEditor.campaignId || '') === resumeId && String(savedEditor.messageTemplate || '').trim()) {
        editorUpdate = null;
      } else throw new Error('Chưa nhập nội dung tin nhắn.');
    }
    if (!resumeId || String(currentCampaignId || '') !== resumeId) throw new Error('Chiến dịch đã thay đổi. Chưa gửi tiếp để tránh nhầm khách.');

    var response = await sendMessage({
      action: ACTION_RESUME,
      campaignId: resumeId,
      auto: !!(state && state.auto),
      editorUpdate: editorUpdate
    });
    var waitingForConnection = response.state && response.state.status === 'paused' &&
      response.state.pauseReason === 'network_error' && String(response.state.campaignId || '') === String((state && state.campaignId) || currentCampaignId);
    if (!response.ok && !waitingForConnection) throw new Error(response.error || 'Không tiếp tục được chiến dịch.');
    lastCampaignEditorState = null;
    handleState(response.state);
    fetchCampaignEditorState(true).catch(function () {});
  }

  /* 3.0.1: TIẾP TỤC CHẠY từ web (control_poll_background.js gửi tới khung chính của thẻ Facebook). Làm ĐÚNG thân nút
   * TIẾP TỤC GỬI TIN (btn_continue_send_message_step_3 → resumeCampaign): RESUME cùng chiến dịch đang tạm dừng, giữ vị trí,
   * không tạo INIT mới, không lấy khách mới. Mã chiến dịch phải khớp lệnh; lỗi trả về cho nền (không hiện alert trong thẻ). */
  try {
    if (window.top === window && !window.__armktRemoteResumeBound) {
      window.__armktRemoteResumeBound = true;
      chrome.runtime.onMessage.addListener(function (message, sender, reply) {
        if (!message || message.action !== 'ARMKT_REMOTE_RESUME_CAMPAIGN_V1' || !sender || sender.id !== chrome.runtime.id) return false;
        var wanted = String(message.campaignId || '');
        (async function () {
          var current = await sendMessage({ action: ACTION_STATUS });
          if (!wanted || !current || !current.exists || String(current.campaignId || '') !== wanted) return { handled: true, ok: false, error: 'Chiến dịch đã thay đổi; không chạy tiếp để tránh nhầm khách.' };
          if (current.status !== 'paused') return { handled: true, ok: current.status === 'running', status: current.status };
          if (String(currentCampaignId || '') !== wanted) handleState(current);
          window.__armktUserSelectedMainStep = '3';
          await resumeCampaign({ campaignId: wanted });
          return { handled: true, ok: true };
        })().then(reply, function (error) { reply({ handled: true, ok: false, error: String((error && error.message) || error || 'Lỗi không rõ').slice(0, 200) }); });
        return true;
      });
    }
  } catch (_) {}

  // Chụp danh sách ở pha capture để chạy trước handler GỬI TIN NHẮN gốc.
  // Handler gốc còn kiểm tra tài khoản, gói dịch vụ và ảnh bằng await; trong
  // khoảng đó chiến dịch cũ vẫn có thể phát sự kiện. Bản chụp này bảo đảm
  // startNewCampaign() luôn nhận đúng danh sách người dùng vừa nhập ở Bước 1.
  document.addEventListener('click', function (event) {
    var target = event && event.target && event.target.closest
      ? event.target.closest('button')
      : null;
    if (!target) return;

    if(['btn_pause_send_message','btn_continue_send_message_step_2','btn_continue_send_message_step_3'].indexOf(target.id)!==-1) {
      event.preventDefault();event.stopPropagation();
      if(typeof event.stopImmediatePropagation==='function')event.stopImmediatePropagation();
      if(target.disabled)return;
      target.disabled=true;
      if(target.id!=='btn_pause_send_message')window.__armktUserSelectedMainStep='3';
      const operation=target.id==='btn_pause_send_message'?pauseCampaign():resumeCampaign({campaignId:currentCampaignId});
      operation.catch(function(error){try{alert(error&&error.message||String(error));}catch(_){}})
        .finally(function(){target.disabled=false;});
      return;
    }

    // Cả hai nút "Gửi chiến dịch mới" ở trạng thái đã gửi xong và đã
    // tạm dừng đều phải đi qua cùng một luồng kết thúc chiến dịch. Chặn từ
    // pha capture để handler cũ của btn_create_new_campaign không tải lại
    // giao diện hoặc phục hồi danh sách khách hàng của chiến dịch trước.
    if (target.id === 'btn_create_new_campaign' ||
        target.id === 'btn_create_new_campaign_paused') {
      startNewCampaignFromStep3(target, event);
      return;
    }

    if (target.id === 'btn_next_step') {
      var currentCustomers = getCustomers();
      var currentSignature = getCustomerSignature(currentCustomers);

      // Chỉ chuyển sang chế độ chiến dịch mới khi danh sách thực sự đã đổi so
      // với danh sách chưa gửi vừa phục hồi từ chiến dịch đang chạy.
      if (uiOwnsCampaign && currentCampaignId &&
          currentSignature !== step1CampaignBaseline) {
        prepareNewCampaignFromStep1('step1_changed_before_continue');
      }
      return;
    }

    if (target.id !== 'btn_send_message' &&
        target.id !== 'btn_continue_send_message_step_2') return;

    // 3.1.8: đang giữ khách của PAGE khác PAGE đang chọn → không gửi nhầm PAGE.
    var wrongPage = !window.__armktSendNowLaunch && window.__armktStep1WrongPage ? window.__armktStep1WrongPage(getCustomers()) : '';
    if (wrongPage) {
      event.preventDefault();
      event.stopImmediatePropagation();
      alert(wrongPage);
      return;
    }

    var customers = captureSendCustomerSnapshot(target.id + '_capture');
    var signature = getCustomerSignature(customers);

    // Trường hợp người dùng mở thẳng Bước 2 hoặc handler Tiếp tục của script
    // gốc vẫn còn hiện: kiểm tra lại lần cuối trước khi gửi.
    if (uiOwnsCampaign && currentCampaignId &&
        step1CampaignBaseline && signature !== step1CampaignBaseline) {
      prepareNewCampaignFromStep1('changed_list_detected_on_send');
      customers = captureSendCustomerSnapshot(target.id + '_recapture');
    }

    if (newCampaignIntentSerial > startedNewCampaignIntentSerial) {
      pendingSendCustomerSnapshot = {
        customers: customers.slice(),
        reason: target.id + '_new_campaign',
        capturedAt: Date.now()
      };
      resetResultForNewCampaign(customers, customers.length);

      forceNewCampaignSendButton();
      scheduleNewCampaignLaunchWatcher(newCampaignIntentSerial);
    }
  }, true);

  window.__armktReadSendLaunchState = function () {return sendMessage({action:ACTION_STATUS});};
  window.__armktPendingLaunchLease = function(mode,token) {return sendMessage({action:'ARMKT_BG_RANDOM_RECOVERY_LEASE_V1',mode:mode,token:token || ''});};
  window.__armktCancelPendingSendLaunch = function(id) {return sendMessage({action:ACTION_CANCEL,campaignId:String(id)});};
  window.__armktAdoptSendLaunchState = handleState;
  window.__armktStartBackgroundCampaign = async function () {
    var hasPendingNewCampaign = newCampaignIntentSerial > startedNewCampaignIntentSerial;
    if (starting && !hasPendingNewCampaign) return;
    try {
      var step3 = byId('step_3_container');
      var continueStep3 = byId('btn_continue_send_message_step_3');
      var isStep3Visible = Boolean(step3 && !step3.classList.contains('d-none'));
      var isContinueVisible = Boolean(continueStep3 && !continueStep3.classList.contains('d-none'));

      // Chỉ "Tiếp tục gửi" đúng chiến dịch của phiên hiện tại tại Bước 3.
      // Nút "Gửi tin nhắn" ở Bước 2 luôn lấy lại danh sách khách hàng đang
      // có trên giao diện và tạo chiến dịch mới, không nối vào lần gửi cũ.
      if (!hasPendingNewCampaign &&
          uiOwnsCampaign && currentCampaignId && isStep3Visible && isContinueVisible) {
        await resumeCampaign({ campaignId: currentCampaignId });
        return;
      }

      await startNewCampaign();
    } catch (error) {
      try { alert(error && error.message ? error.message : String(error)); } catch (_) {}
    }
  };

  // BẢN SỬA 2026-09-16: Khi content script nhận đúng sự kiện
  // LỖI ĐĂNG NHẬP/CHECKPOINT, ép đổi TÊN HỒ SƠ CHROME sang "... OUT"
  // ngay trên giao diện + chrome.storage.local. Đây là lớp dự phòng độc lập
  // với service worker để tên vẫn đổi kể cả background vừa sleep/restart.
  function markProfileOutImmediatelyOnLoginError() {
    try {
      chrome.storage.local.get(['armkt_chrome_profile_name','armkt_auto_login_recovery_v1'], function (result) {
        try {
          var loginRecovery = result.armkt_auto_login_recovery_v1;
          if (loginRecovery && loginRecovery.nameRestored && ['prepare','continue','password','dismiss','wait_ui','random_launch'].indexOf(loginRecovery.stage) >= 0) return;
          var oldName = String(result && result.armkt_chrome_profile_name || '').replace(/\s+/g, ' ').trim();
          if (!oldName || /(?:^|\s)OUT$/i.test(oldName)) return;
          var newName = (oldName + ' OUT').replace(/\s+/g, ' ').trim();
          chrome.storage.local.set({ armkt_chrome_profile_name: newName }, function () {
            try { void chrome.runtime.lastError; } catch (_) {}
          });

          // Cập nhật tức thời mọi vị trí đang hiển thị tên, không chờ listener
          // của chrome_profile_name_patch.js chạy ở tick kế tiếp.
          try {
            document.querySelectorAll('.armkt-chrome-profile-name').forEach(function (input) {
              if (input && input.value !== newName) input.value = newName;
            });
            var resultName = document.getElementById('armkt_result_profile_name');
            if (resultName) resultName.textContent = newName;
          } catch (_) {}
        } catch (_) {}
      });
    } catch (_) {}
  }

  try {
    chrome.runtime.onMessage.addListener(function (message) {
      if (!message || message.action !== ACTION_EVENT) return false;
      var state = message.state || {};
      var stateCampaignId = String(state.campaignId || '');
      // Tin "đã trả khách về KHO" của chiến dịch cũ về muộn khi chiến dịch mới hơn đang chạy: không được xóa danh sách của chiến dịch mới.
      if (/_customers_returned$/.test(message.eventType) && campaignTime(stateCampaignId) && campaignTime(currentCampaignId) > campaignTime(stateCampaignId)) return false;

      /*
       * LỖI ẢNH / LỖI ĐĂNG NHẬP là sự kiện tạm dừng khẩn cấp của chính campaign
       * đang chạy nền. Trước đây bộ lọc uiOwnsCampaign/currentCampaignId có thể
       * return quá sớm trong vài thời điểm giao diện vừa chuyển Bước 2 -> Bước 3,
       * nên background đã pause nhưng popup chỉ xuất hiện sau F5/khôi phục lại UI.
       * Hai sự kiện này phải được xử lý NGAY khi nhận được; runtime message không
       * replay sự kiện cũ nên việc nhận campaignId tại đây không làm popup lặp.
       */
      if (message.eventType === 'facebook_rate_limit_customers_returned') {
        try { window.__armktHasActiveBackgroundCampaign = false; window.__armktRemoteContinueCampaignBusy = false; } catch (_) {}
        finishStep3AndReturnToStep1('');
        try {
          var rateServerStatus = byId('armkt_server_customer_status');
          if (rateServerStatus) {
            var rateReturnedCount = Math.max(0, Number(state.returnedCount) || 0);
            rateServerStatus.textContent = 'FACEBOOK GIỚI HẠN TẦN SUẤT • ĐÃ TRẢ ' + formatInteger(rateReturnedCount) + ' KHÁCH CHƯA GỬI VỀ SERVER • ĐANG CHỌN PAGE RANDOM KHÁC...';
            rateServerStatus.classList.remove('d-none', 'is-error');
            rateServerStatus.classList.add('is-info');
          }
        } catch (_) {}
        try {
          document.dispatchEvent(new CustomEvent('armkt:facebook-rate-limit-random-next', {
            detail: {
              excludedPageId: String(state.excludedPageId || ''),
              excludedPageName: String(state.excludedPageName || ''),
              returnedCount: Math.max(0, Number(state.returnedCount) || 0),
              recoveryTaskId: String(state.recoveryTaskId || '')
            }
          }));
        } catch (_) {}
        return false;
      }

      if (message.eventType === 'stuck_customers_returned') {
        // 2.5.4: khách chưa gửi đã về KHO (hồ sơ kẹt "tiện ích vừa tải lại") → về Bước 1, không giữ danh sách cũ để tránh gửi trùng.
        try { window.__armktHasActiveBackgroundCampaign = false; window.__armktRemoteContinueCampaignBusy = false; } catch (_) {}
        finishStep3AndReturnToStep1('');
        try {
          var stuckStatus = byId('armkt_server_customer_status');
          if (stuckStatus) {
            stuckStatus.textContent = String(state.alertMessage || 'HỒ SƠ KẸT • ĐÃ TRẢ KHÁCH CHƯA GỬI VỀ KHO.');
            stuckStatus.classList.remove('d-none', 'is-error', 'is-info');
            stuckStatus.classList.add('is-success');
          }
        } catch (_) {}
        return false;
      }

      if (message.eventType === 'image_error_customers_returned') {
        try { window.__armktHasActiveBackgroundCampaign = false; window.__armktRemoteContinueCampaignBusy = false; } catch (_) {}
        // Máy chủ đã xác nhận nhận lại đủ khách → Bước 1 để trống như LỖI ĐĂNG NHẬP; giữ danh sách cũ thì bấm GỬI NGAY là gửi trùng.
        finishStep3AndReturnToStep1('');
        try {
          var imageServerStatus = byId('armkt_server_customer_status');
          if (imageServerStatus) {
            var imageReturnedCount = Math.max(0, Number(state.returnedCount) || 0);
            imageServerStatus.textContent = 'LỖI GỬI ẢNH / VIDEO • ĐÃ TRẢ ' + formatInteger(imageReturnedCount) + ' KHÁCH CHƯA GỬI VỀ SERVER.';
            imageServerStatus.classList.remove('d-none', 'is-error', 'is-info');
            imageServerStatus.classList.add('is-success');
          }
        } catch (_) {}
        return false;
      }

      if (message.eventType === 'facebook_session_customers_returned') {
        scheduleMainAddonVisibleAfterFacebookSession(0);
        markProfileOutImmediatelyOnLoginError();
        // 2026-09-16: Khi PHP đã nhận lại khách chưa gửi do LỖI ĐĂNG NHẬP,
        // bắt buộc hiển thị popup kết quả ngay. Không dựa vào localStorage/cờ
        // cấu hình vì sự kiện này chỉ được background phát ở đúng nhánh trả khách
        // lên server thành công.
        try {
          var loginPushOverlay = document.getElementById('autoRMKTLoginErrorPushOverlay');
          if (!loginPushOverlay) {
            var loginPushStyle = document.getElementById('armktLoginErrorPushUnsentStyle');
            if (!loginPushStyle) {
              loginPushStyle = document.createElement('style');
              loginPushStyle.id = 'armktLoginErrorPushUnsentStyle';
              loginPushStyle.textContent = '#autoRMKTLoginErrorPushOverlay{position:fixed;inset:0;background:rgba(0,0,0,.18);display:flex;align-items:center;justify-content:center;z-index:2147483647}#autoRMKTLoginErrorPushOverlay .box{background:#FEECEC;color:#3A0B0B;min-width:310px;max-width:92vw;padding:20px 24px;border-radius:14px;font-weight:800;font-size:18px;line-height:1.45;text-align:center;border:2px solid #EF4444;box-shadow:0 12px 40px rgba(0,0,0,.22);position:relative}#autoRMKTLoginErrorPushOverlay .box>button{position:absolute;top:7px;right:9px;border:0;background:transparent;font-size:20px;line-height:1;color:#3A0B0B;cursor:pointer}#autoRMKTLoginErrorPushOverlay .armkt-pushed-line{display:block;margin-top:8px;font-size:14px;font-weight:800;color:#166534}';
              document.documentElement.appendChild(loginPushStyle);
            }
            loginPushOverlay = document.createElement('div');
            loginPushOverlay.id = 'autoRMKTLoginErrorPushOverlay';
            loginPushOverlay.innerHTML = '<div class="box"><button type="button" aria-label="Đóng" title="Đóng (Esc)">×</button><span class="armkt-pop-icon" style="display:flex;align-items:center;justify-content:center;width:36px;height:36px;margin:0 auto 10px;border-radius:999px;background:#EF4444;color:#fff"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg></span>LỖI ĐĂNG NHẬP<span class="armkt-pushed-line">ĐÃ ĐẨY KHÁCH CHƯA GỬI LÊN SERVER</span></div>';
            (document.body || document.documentElement).appendChild(loginPushOverlay);
            /* 2.5.8: nút ✕ + phím Esc đóng thông báo (trước đây không có cách đóng → che trang CHECK POINT). Chỉ gỡ thông báo. */
            var loginPushX = loginPushOverlay.querySelector('.box>button');
            if (loginPushX) loginPushX.addEventListener('click', function () { var o = document.getElementById('autoRMKTLoginErrorPushOverlay'); if (o) o.remove(); });
            if (!window.__armktLoginPushEscBound) { window.__armktLoginPushEscBound = true; document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { var o = document.getElementById('autoRMKTLoginErrorPushOverlay'); if (o) o.remove(); } }, true); }
          }
        } catch (_) {}
        if (stateCampaignId) {
          currentCampaignId = stateCampaignId;
          uiOwnsCampaign = true;
        }
        try {
          var sessionPopup = document.getElementById('autoRMKTFacebookSessionOverlay');
          if (sessionPopup) sessionPopup.remove();
        } catch (_) {}
        try { window.__armktHasActiveBackgroundCampaign = false; window.__armktRemoteContinueCampaignBusy = false; } catch (_) {}
        // PHP đã xác nhận nhận lại toàn bộ pending. Khi quay về PHẦN 1,
        // nạp lại đúng danh sách CHƯA GỬI của campaign vừa lỗi đăng nhập để người
        // dùng vẫn nhìn thấy danh sách và có thể tiếp tục thao tác giống luồng
        // GỬI CHIẾN DỊCH MỚI. publicState() được tạo trước khi background xóa
        // campaign nên state.pending ở sự kiện này là bản chụp đầy đủ, đúng thứ tự.
        var returnedPending = Array.isArray(state.pending) ? state.pending.slice() : [];
        var returnedPendingText = returnedPending.length ? returnedPending.join('\n') : '';
        finishStep3AndReturnToStep1(returnedPendingText);
        try {
          var serverStatus = byId('armkt_server_customer_status');
          if (serverStatus) {
            var returnedCount = Math.max(0, Number(state.returnedCount) || 0);
            serverStatus.textContent = 'LỖI ĐĂNG NHẬP • ĐÃ TRẢ ' + formatInteger(returnedCount) + ' KHÁCH CHƯA GỬI VỀ SERVER.';
            serverStatus.classList.remove('d-none', 'is-error', 'is-info');
            serverStatus.classList.add('is-success');
          }
        } catch (_) {}
        return false;
      }

      if (message.eventType === 'image_error_paused' || message.eventType === 'facebook_session_paused') {
        if (message.eventType === 'facebook_session_paused') {
          scheduleMainAddonVisibleAfterFacebookSession(0);
          markProfileOutImmediatelyOnLoginError();
        }
        if (stateCampaignId) {
          currentCampaignId = stateCampaignId;
          uiOwnsCampaign = true;
          window.__armktHasActiveBackgroundCampaign = true;
        }
        setProgress(state);
        setPausedUi(state);
        if (message.eventType === 'image_error_paused') {
          ensureImageErrorPopup(state);
          // Lớp dự phòng chủ động: ngay khi nhận LỖI ẢNH, content đọc lại switch của
          // đúng PAGE và đồng bộ sang background. ACTION_REQUIRE_IMAGE_SET sẽ tự
          // kích hoạt trả khách ngay nếu switch đang BẬT. Không chờ retry/timer/F5.
          try {
            var imageErrorPageId = String((state && state.pageId) || '').replace(/\D+/g, '');
            if (imageErrorPageId) {
              loadPhpProductRuntimeSettings(imageErrorPageId).then(function (freshSettings) {
                if (freshSettings && freshSettings.pushUnsentOnImageError !== true) {
                  imageSwitchCheckedCampaign = String((state && state.campaignId) || '');
                  renderImageRetryCountdown();
                }
                if (freshSettings && freshSettings.pushUnsentOnImageError === true) {
                  sendRuntimeMessage({
                    action: ACTION_FORCE_IMAGE_ERROR_RETURN,
                    pageId: imageErrorPageId,
                    productId: String(freshSettings.productId || '')
                  }).catch(function () {});
                }
              }).catch(function () {});
            }
          } catch (_) {}
        } else {
          ensureFacebookSessionPausedPopup((state && state.alertMessage) || state.lastError || 'Facebook yêu cầu đăng nhập lại hoặc xác minh tài khoản.');

          // BẢN SỬA 2026-10-15 - v2.0.8: Lớp dự phòng giống LỖI ẢNH.
          // Chỉ chạy khi background báo serverReturnSkipped=true (chưa hề thử đẩy khách vì
          // cờ runtime tại đúng thời điểm checkpoint đang FALSE/chưa đồng bộ). Không chạy khi
          // serverReturnFailed=true để tránh tự gửi lặp nếu request trước đã nhận một phần chunk.
          try {
            if (state && state.serverReturnSkipped === true) {
              var loginErrorPageId = String((state && state.pageId) || '').replace(/\D+/g, '');
              if (loginErrorPageId) {
                loadPhpProductRuntimeSettings(loginErrorPageId).catch(function () {});
              }
            }
          } catch (_) {}
        }
        return false;
      }

      // Một chiến dịch cũ vẫn có thể đang chạy nền sau khi Facebook được mở
      // lại. Không để các sự kiện thông thường của chiến dịch đó ghi đè giao diện mới.
      if (!uiOwnsCampaign || !currentCampaignId || stateCampaignId !== currentCampaignId) {
        return false;
      }

      setProgress(state);

      if (message.eventType === 'scheduled') {
        try { window.__armktSetNextWaitSeconds(Number(state.delayMs) || 0); } catch (_) {}
      } else if (message.eventType === 'sending') {
        try { window.__armktClearNextWaitSeconds(); } catch (_) {}
      } else if (message.eventType === 'result') {
        // Không hiện LỖI GỬI ẢNH khi người dùng đã tắt BẮT BUỘC GỬI KÈM ẢNH.
        // Kiểm tra cả trạng thái background và công tắc/localStorage hiện tại để
        // có tác dụng ngay trong lúc chiến dịch đang chạy.
        if (
          state.result &&
          state.result.imageError &&
          state.requireImage !== false
        ) ensureImageErrorPopup(state);
      } else if (message.eventType === 'image_error_paused') {
        setPausedUi(state);
        // Background đã gửi thông báo trình duyệt; giao diện đồng thời báo lỗi và
        // chuyển ngay sang trạng thái tạm dừng.
        ensureImageErrorPopup(state);
      } else if (message.eventType === 'image_retry_scheduled' || message.eventType === 'image_retry_waiting_schedule') {
        setPausedUi(state);
      } else if (message.eventType === 'image_retry_resumed') {
        try {
          var imagePopup = document.getElementById('autoRMKTImageErrorOverlay');
          if (imagePopup) imagePopup.remove();
        } catch (_) {}
        setRunningUi(state);
      } else if (message.eventType === 'facebook_session_paused') {
        setPausedUi(state);
        ensureFacebookSessionPausedPopup((state && state.alertMessage) || state.lastError || 'Facebook yêu cầu đăng nhập lại hoặc xác minh tài khoản.');
      } else if (message.eventType === 'login_return_waiting') {
        setPausedUi(state);
        var oldSessionOverlay = byId('autoRMKTFacebookSessionOverlay');
        if (oldSessionOverlay) oldSessionOverlay.remove();
      } else if (message.eventType === 'network_error_paused') {
        // Mất mạng chỉ tạm dừng: background giữ nguyên index/khách hiện tại và
        // tự kiểm tra kết nối để chạy tiếp, không ghi khách này vào KHÁCH LỖI.
        setPausedUi(state);
      } else if (message.eventType === 'network_recovered') {
        var oldNotice = byId('armkt_global_notification');
        var oldText = oldNotice && oldNotice.querySelector('span');
        if (oldText && /signal is aborted without reason|^(SERVER PHẢN HỒI CHẬM|KHÔNG KẾT NỐI ĐƯỢC SERVER|SERVER TẠM THỜI CHƯA SẴN SÀNG|CHƯA ĐỌC ĐƯỢC PHẢN HỒI SERVER)/i.test(oldText.textContent)) oldNotice.classList.add('d-none');
        setRunningUi(state);
      } else if (message.eventType === 'paused') {
        setPausedUi(state);
        // 3.1.7: hết hạn mức Demo → hộp "Đã hết lượt Demo", hiện cả khi bấm TIẾP TỤC GỬI lại.
        if (state.pauseReason === 'facebook_rate_limit') { try { window.__armktShowInlineNotification(state.lastError, 'error'); } catch (_) {} }
        if (state.pauseReason === 'license' && /đã dùng hết hạn mức/i.test(String(state.lastError || ''))) ArmktCommerce.showError(state.lastError, { interactive: true });
      } else if (message.eventType === 'started' || message.eventType === 'resumed') {
        setRunningUi(state);
      } else if (message.eventType === 'done') {
        setDoneUi(state);
      }
      return false;
    });
  } catch (_) {}

  // Giờ tạo nằm trong mã chiến dịch armkt_bg_<ms hệ 36>_<ngẫu nhiên>.
  function campaignTime(id) {
    return parseInt(String(id || '').split('_')[2], 36) || 0;
  }

  function finishStep3AndReturnToStep1(pendingText) {
    syncConnectionRecoveryNotice(null); // 3.1.8: chiến dịch đã hết thì thẻ "đang bàn giao khách" / mất kết nối cũng hết
    showLiveNote('wait', '', '');
    // Giữ lại đúng danh sách khách chưa gửi để người dùng có thể tạo chiến
    // dịch mới từ phần còn lại, đồng thời xóa hoàn toàn trạng thái Bước 3.
    // Khách Bước 1 giữ ngoài chiến dịch (vừa LẤY, hoặc vượt giới hạn gửi) vẫn còn nguyên.
    pendingText = [String(pendingText || '').trim(), window.__armktStep1OwnList ? window.__armktStep1OwnList(true, pendingText) : ''].filter(Boolean).join('\n');
    var customerList = byId('list_customer');
    if (customerList) {
      customerList.value = pendingText;
      dispatchValueEvents(customerList);
    }

    var customerCount = countCustomerLines(pendingText || '');
    setText('coutInbox', formatInteger(customerCount));
    setText('fchat_ai_number_send', '0');
    setText('fchat_ai_number_total', '0');
    setText('fchat_ai_number_success', '0');
    setText('fchat_ai_number_failure', '0');
    setValue('list_customer_sending_success', '');
    setValue('list_customer_sending_failure', '');
    setValue('list_customer_sending_pending', '');

    setProgressVisual(0, 0);

    var retryStatus = byId('armkt_image_retry_status');
    if (retryStatus) {
      retryStatus.classList.add('d-none');
      retryStatus.textContent = '';
    }
    imageRetryCountdownState = {};
    imageRetryRecoveryPending = false;
    imageRetryRecoveryLastAt = 0;
    if (imageRetryCountdownTimer) {
      clearInterval(imageRetryCountdownTimer);
      imageRetryCountdownTimer = null;
    }
    try {
      var retryPopup = document.getElementById('autoRMKTImageErrorOverlay');
      if (retryPopup) retryPopup.remove();
      var sessionPopup = document.getElementById('autoRMKTFacebookSessionOverlay');
      if (sessionPopup) sessionPopup.remove();
    } catch (_) {}

    var sending = byId('fchat_ai_sending');
    if (sending) sending.value = '0';
    hide('btn_pause_send_message');
    hide('btn_continue_send_message_step_2');
    hide('btn_continue_send_message_step_3');
    hide('btn_create_new_campaign_paused');
    hide('btn_create_new_campaign');
    hide('warning_message');

    // Mở khóa lại hai nút sau khi đã xử lý xong để lần chiến dịch kế tiếp
    // vẫn có thể sử dụng bình thường mà không cần tải lại trang Facebook.
    var pausedNewCampaignButton = byId('btn_create_new_campaign_paused');
    var doneNewCampaignButton = byId('btn_create_new_campaign');
    if (pausedNewCampaignButton) pausedNewCampaignButton.disabled = false;
    if (doneNewCampaignButton) doneNewCampaignButton.disabled = false;

    hide('step_2_container');
    hide('step_3_container');
    show('step_1_container');
    // Người dùng vừa chọn về Bước 1: phần nhớ bước đang xem không được kéo lại Bước 3 (hay gặp khi bấm ngay sau F5).
    window.__armktUserSelectedMainStep = '1';
    try { sessionStorage.setItem('armkt_selected_main_step_v1', '1'); } catch (_) {}

    var modal = byId('myModalABC');
    if (modal) {
      var steps = modal.querySelectorAll('.step.step-1, .step.step-2, .step.step-3');
      for (var i = 0; i < steps.length; i += 1) steps[i].classList.remove('active');
      var step1 = modal.querySelector('.step.step-1');
      if (step1) step1.classList.add('active');
    }

    currentCampaignId = '';
    uiOwnsCampaign = false;
    lastCampaignEditorState = null;
    resetElapsedTime();
  }

  // Dùng chung một hàm cho nút "Gửi chiến dịch mới" sau khi gửi xong
  // và nút cùng tên sau khi tạm dừng. Vì vậy hai trường hợp luôn kết thúc
  // chiến dịch nền, giữ đúng danh sách chưa gửi (nếu còn), dọn sạch Bước 3
  // và quay về Bước 1 theo cùng một cách.
  function startNewCampaignFromStep3(target, event) {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    if (!target || target.disabled) return;

    var campaignIdToCancel = currentCampaignId;
    var pendingBox = byId('list_customer_sending_pending');
    var pendingText = pendingBox ? String(pendingBox.value || '') : '';
    target.disabled = true;
    // Nền đợi kết quả tin đang gửi dở (tối đa 30 giây) rồi mới trả danh sách → đổi chữ nút để biết đang đợi.
    var label = target.lastChild, labelText = label.nodeValue;
    var labelTimer = setTimeout(function () { label.nodeValue = ' Đợi tin đang gửi dở…'; }, 700);
    function restoreLabel() { clearTimeout(labelTimer); label.nodeValue = labelText; }

    sendMessage({ action: ACTION_CANCEL, campaignId: campaignIdToCancel })
      .then(function (response) {
        restoreLabel();
        // 5.3.4: chiến dịch nền đã không còn (exists:false) thì không có gì để kết thúc — vẫn dọn Bước 3 và quay về Bước 1
        // (trước đây báo "Không tìm thấy chiến dịch đang chạy." và kẹt ở Bước 3 ĐANG DỪNG 0/0).
        var noCampaignLeft = !!(response && response.ok !== true && response.state && response.state.exists === false);
        if (!noCampaignLeft && (!response || response.ok !== true)) {
          throw new Error((response && response.error) || 'Không thể kết thúc chiến dịch hiện tại.');
        }
        // 3.1.2: bản Demo — nền trả lại khách chưa gửi lấy từ hàng chờ máy chủ (ô Bước 3 chỉ có tên, UID máy chủ giữ).
        if (response && Array.isArray(response.pendingCustomers)) pendingText = response.pendingCustomers.join('\n');
        if (noCampaignLeft && campaignIdToCancel) pendingText = ''; // chiến dịch đã kết thúc ở nơi khác, khách của nó không còn ở Bước 1
        finishStep3AndReturnToStep1(pendingText);
        if (response && response.notice) { try { if (typeof window.__armktShowInlineNotification === 'function') window.__armktShowInlineNotification(String(response.notice), 'error'); } catch (_) {} }
      })
      .catch(function (error) {
        restoreLabel();
        target.disabled = false;
        try { alert(error && error.message ? error.message : String(error)); } catch (_) {}
      });
  }


  resetElapsedTime();

  function isAutoRMKTEntryPage() {
    try {
      var url = new URL(window.location.href);
      return String(url.searchParams.get('ref') || '') === 'automkt-tamlag';
    } catch (_) {
      return String(window.location.href || '').indexOf('ref=automkt-tamlag') !== -1;
    }
  }

  function waitForCampaignUi(timeoutMs) {
    timeoutMs = Math.max(1000, Number(timeoutMs) || 12000);
    return new Promise(function (resolve) {
      var startedAt = Date.now();
      var timer = setInterval(function () {
        var ready = byId('myModalABC') && byId('step_3_container');
        if (ready || Date.now() - startedAt >= timeoutMs) {
          clearInterval(timer);
          resolve(!!ready);
        }
      }, 100);
    });
  }

  async function restorePendingCustomersAfterFacebookCheckpoint(options) {
    options = options || {};
    try {
      if (!chrome || !chrome.storage || !chrome.storage.local) return false;
      var stored = await new Promise(function (resolve) {
        chrome.storage.local.get([LOGIN_RECOVERY_PENDING_KEY], function (result) {
          resolve(result || {});
        });
      });
      var snapshot = stored && stored[LOGIN_RECOVERY_PENDING_KEY];
      // Khách đã bàn giao về kho phải đi qua luồng lấy kho, tránh nạp lại và gửi trùng.
      if (snapshot && (snapshot.server_returned === true || snapshot.refill !== true)) return false; // 3.1.7: khách đã có nơi khác giữ thì không nạp lại
      var customers = snapshot && Array.isArray(snapshot.pending_customers)
        ? snapshot.pending_customers.map(function (line) { return String(line || '').trim(); }).filter(Boolean)
        : [];
      if (!customers.length) return false;

      var uiReady = await waitForCampaignUi(12000);
      if (!uiReady) return false;
      var list = byId('list_customer');
      if (!list) return false;

      // Không ghi đè một danh sách khác mà người dùng hoặc một patch khác đã nạp.
      // Chỉ phục hồi khi ô hiện tại đang trống, trừ khi caller yêu cầu force.
      var existing = normalizeCustomerLines(list.value || '');
      if (existing.length && options.force !== true) return false;

      list.value = customers.join('\n');
      try { list.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
      try { list.dispatchEvent(new Event('change', { bubbles: true })); } catch (_) {}
      try {
        var count = byId('number_customer') || byId('count_customer');
        if (count) count.textContent = customers.length.toLocaleString('vi-VN');
      } catch (_) {}
      try {
        var serverStatus = byId('armkt_server_customer_status');
        if (serverStatus) {
          serverStatus.textContent = 'ĐÃ KHÔI PHỤC ' + formatInteger(customers.length) + ' KHÁCH CHƯA GỬI SAU FACEBOOK CHECKPOINT.';
          serverStatus.classList.remove('d-none', 'is-error', 'is-info');
          serverStatus.classList.add('is-success');
        }
      } catch (_) {}
      return true;
    } catch (_) {
      return false;
    }
  }

  // BẢN SỬA 2026-09-18: Facebook có thể tự đăng nhập lại và làm modal addon
  // bị ẩn/đóng trong khi background vẫn đang xử lý checkpoint. Khi đó popup lỗi
  // vẫn nổi nhưng cửa sổ AutoRMKT biến mất. Hàm này chỉ mở lại modal trên đúng
  // trang ?ref=automkt-tamlag và không đổi bước/dữ liệu chiến dịch.
  function ensureMainAddonVisibleAfterFacebookSession() {
    if (!ArmktCommerce.hasUiAccess()) return false;
    if (!isAutoRMKTEntryPage()) return false;
    var modal = byId('myModalABC');
    if (!modal || !modal.isConnected) return false;
    try {
      var visible = false;
      try {
        var style = window.getComputedStyle(modal);
        visible = modal.classList.contains('show') && style.display !== 'none' && style.visibility !== 'hidden';
      } catch (_) {
        visible = modal.classList.contains('show') || modal.style.display !== 'none';
      }
      if (visible) return true;

      if (window.jQuery && window.jQuery.fn && typeof window.jQuery.fn.modal === 'function') {
        window.jQuery(modal).modal('show');
      } else {
        modal.style.display = 'block';
        modal.removeAttribute('aria-hidden');
        modal.setAttribute('aria-modal', 'true');
        modal.classList.add('show');
        if (document.body) {
          document.body.classList.add('modal-open');
          document.body.style.overflow = 'hidden';
        }
        if (!document.querySelector('.modal-backdrop')) {
          var backdrop = document.createElement('div');
          backdrop.className = 'modal-backdrop fade show';
          (document.body || document.documentElement).appendChild(backdrop);
        }
      }
      try {
        document.dispatchEvent(new CustomEvent('armkt:addon-reopened', {
          detail: { source: 'facebook_session_auto_reopen' }
        }));
      } catch (_) {}
      return true;
    } catch (_) {
      return false;
    }
  }

  function scheduleMainAddonVisibleAfterFacebookSession(delayMs) {
    setTimeout(function () {
      if (ensureMainAddonVisibleAfterFacebookSession()) return;
      // Nếu popup.html đang được chèn lại sau điều hướng/login, thử thêm vài lần.
      var attempts = 0;
      var timer = setInterval(function () {
        attempts += 1;
        if (ensureMainAddonVisibleAfterFacebookSession() || attempts >= 20) clearInterval(timer);
      }, 250);
    }, Math.max(0, Number(delayMs) || 0));
  }

  async function restoreBackgroundCampaignAfterReload() {
    if (window.__armktSendNowStep1Running || window.__armktRandomLaunchPreparing) return;
    try {
      if (!isAutoRMKTEntryPage()) return;

      var status = await sendMessage({ action: ACTION_STATUS });
      var canRestore = status && status.exists &&
        ['preparing', 'running', 'paused', 'done'].indexOf(String(status.status || '')) !== -1;

      window.__armktHasActiveBackgroundCampaign = !!canRestore;
      if (!canRestore) {
        // Campaign có thể đã được background xóa sau khi trả khách checkpoint về
        // SERVER. Runtime event nạp lại textarea có thể đã trôi qua trước khi F5
        // hoàn tất, vì vậy dùng snapshot bền vững làm đường phục hồi dự phòng.
        var restoredCheckpointCustomers = await restorePendingCustomersAfterFacebookCheckpoint();
        if (restoredCheckpointCustomers) scheduleMainAddonVisibleAfterFacebookSession(0);
        return;
      }

      var uiReady = await waitForCampaignUi(12000);
      if (!uiReady) return;
      bindHeaderStepNavigation();

      var attachedState = await sendMessage({
        action: ACTION_ATTACH,
        campaignId: String(status.campaignId || '')
      });

      var state = attachedState && attachedState.exists ? attachedState : status;
      if (!state || !state.exists || window.__armktSendNowStep1Running || window.__armktRandomLaunchPreparing) return;

      currentCampaignId = String(state.campaignId || '');
      uiOwnsCampaign = !!currentCampaignId;
      if (!uiOwnsCampaign) return;

      // Khôi phục dữ liệu Bước 1 và Bước 2 từ chính chiến dịch nền trước khi
      // mở Bước 3, để khi người dùng bấm quay lại không còn danh sách 0/trống.
      await restoreCampaignEditorData({ step1: true, step2: true, force: true });
      handleState(state);

      // BẢN SỬA 2026-08-26: Hễ background còn một chiến dịch có thể khôi phục
      // (đang chạy, đang tạm dừng theo lịch/thủ công/lỗi, hoặc vừa hoàn tất) thì
      // lần mở lại addon phải vào Bước 3. Trước đây chỉ image_error/facebook_session
      // được gắn cờ này, nên paused + pauseReason=schedule bị patch ghi nhớ bước
      // kéo ngược về Bước 1; lần mở tiếp theo có thể thấy danh sách khách trống.
      window.__armktForceStep3OnOpen = true;
      try {
        sessionStorage.setItem('armkt_selected_main_step_v1', window.__armktUserSelectedMainStep || '3');
      } catch (_) {}

      if (
        String(state.status || '') === 'paused' &&
        String(state.pauseReason || '') === 'image_error'
      ) {
        ensureImageErrorPopup(state);
      } else if (
        String(state.status || '') === 'paused' &&
        String(state.pauseReason || '') === 'facebook_session'
      ) {
        scheduleMainAddonVisibleAfterFacebookSession(0);
        ensureFacebookSessionPausedPopupUnlessLoggedIn(state.lastError || 'Facebook yêu cầu đăng nhập lại hoặc xác minh tài khoản.');
      }
    } catch (_) {
      window.__armktHasActiveBackgroundCampaign = false; window.__armktRemoteContinueCampaignBusy = false;
    } finally {
      window.__armktBackgroundCampaignRestorePending = false;
      try {
        document.dispatchEvent(new CustomEvent('armkt:background-campaign-restore-ready', {
          detail: { active: !!window.__armktHasActiveBackgroundCampaign }
        }));
      } catch (_) {}
    }
  }

  // Gắn điều hướng Bước 1/Bước 3 kể cả khi không có chiến dịch cần khôi phục.
  if (!bindHeaderStepNavigation()) {
    var stepNavigationObserver = new MutationObserver(function () {
      if (bindHeaderStepNavigation()) {
        try { stepNavigationObserver.disconnect(); } catch (_) {}
      }
    });
    try {
      stepNavigationObserver.observe(document.documentElement, { childList: true, subtree: true });
    } catch (_) {}
    setTimeout(bindHeaderStepNavigation, 1000);
    setTimeout(bindHeaderStepNavigation, 3000);
  }

  // BẢN SỬA 2026-08-26: Theo dõi việc đóng/ẩn rồi mở lại giao diện addon
  // mà không tải lại Facebook. Không chỉ lỗi ảnh/lỗi đăng nhập: mọi chiến dịch
  // còn tồn tại trong background, đặc biệt trạng thái paused + pauseReason=schedule,
  // đều phải được gắn lại vào Bước 3 và nạp lại dữ liệu khách chưa gửi.
  var activeCampaignReopenRestoreTimer = null;
  var activeCampaignReopenRestoreBusy = false;
  var activeCampaignLastModal = null;
  var activeCampaignModalVisibilityObserver = null;
  var activeCampaignModalWasVisible = false;

  function isModalVisible(modal) {
    if (!modal || !modal.isConnected) return false;
    if (modal.hidden || modal.getAttribute('aria-hidden') === 'true') return false;
    if (modal.classList.contains('show')) return true;
    try {
      var style = window.getComputedStyle(modal);
      return style.display !== 'none' && style.visibility !== 'hidden';
    } catch (_) {
      return modal.style.display !== 'none';
    }
  }

  function scheduleActiveCampaignUiRestore(delayMs) {
    if (activeCampaignReopenRestoreTimer) clearTimeout(activeCampaignReopenRestoreTimer);
    activeCampaignReopenRestoreTimer = setTimeout(function () {
      activeCampaignReopenRestoreTimer = null;
      restoreActiveCampaignUiAfterAddonReopen();
    }, Math.max(0, Number(delayMs) || 0));
  }

  async function restoreActiveCampaignUiAfterAddonReopen() {
    if (window.__armktSendNowStep1Running || window.__armktRandomLaunchPreparing) return;
    if (activeCampaignReopenRestoreBusy) return;
    var modal = byId('myModalABC');
    if (!modal || !modal.isConnected) return;

    activeCampaignReopenRestoreBusy = true;
    try {
      var state = await sendMessage({ action: ACTION_STATUS });
      if (window.__armktSendNowStep1Running || window.__armktRandomLaunchPreparing) return;
      var restorable = state && state.exists &&
        ['preparing', 'running', 'paused', 'done'].indexOf(String(state.status || '')) !== -1;

      window.__armktHasActiveBackgroundCampaign = !!restorable;
      if (!restorable) {
        window.__armktForceStep3OnOpen = false;
        await restorePendingCustomersAfterFacebookCheckpoint();
        return;
      }

      currentCampaignId = String(state.campaignId || currentCampaignId || '');
      uiOwnsCampaign = !!currentCampaignId;
      if (!uiOwnsCampaign) return;

      // Luôn lấy lại danh sách CHƯA GỬI từ campaign đã lưu trong chrome.storage.local.
      // Đây là nguồn thật, không phụ thuộc textarea có đang trống sau khi modal mở lại.
      await restoreCampaignEditorData({ step1: true, step2: true, force: true });

      window.__armktForceStep3OnOpen = true;
      handleState(state);

      try {
        sessionStorage.setItem('armkt_selected_main_step_v1', window.__armktUserSelectedMainStep || '3');
      } catch (_) {}

      var pauseReason = String(state.pauseReason || '');
      if (String(state.status || '') === 'paused' && pauseReason === 'image_error') {
        ensureImageErrorPopup(state);
      } else if (String(state.status || '') === 'paused' && pauseReason === 'facebook_session') {
        scheduleMainAddonVisibleAfterFacebookSession(0);
        ensureFacebookSessionPausedPopupUnlessLoggedIn(state.lastError || 'Facebook yêu cầu đăng nhập lại hoặc xác minh tài khoản.');
      }

      // Báo cho patch ghi nhớ bước biết background vừa khôi phục xong để nó không
      // áp lại Bước 1 từ sessionStorage cũ sau vài trăm mili-giây.
      try {
        document.dispatchEvent(new CustomEvent('armkt:active-campaign-ui-restored', {
          detail: {
            active: true,
            status: String(state.status || ''),
            pauseReason: pauseReason,
            campaignId: currentCampaignId
          }
        }));
      } catch (_) {}
    } catch (_) {
    } finally {
      activeCampaignReopenRestoreBusy = false;
    }
  }

  /* 5.7.1: PHẦN 3 tự đối chiếu với trạng thái chiến dịch ở phần nền (nguồn thật) mỗi 4 giây.
   * Trước đây PHẦN 3 chỉ cập nhật theo tin báo trực tiếp; lỡ tin (tải lại tab, phần nền khởi động lại, đổi mã chiến dịch)
   * thì bảng đứng ở số cũ, vẫn ghi "Đang chạy" và đồng hồ tự đếm trong khi chiến dịch đã TẠM DỪNG THEO LỊCH.
   * Chỉ đọc trạng thái — không ra lệnh gửi/dừng/tiếp tục. Không lệch thì không động vào bảng (giữ vị trí cuộn danh sách). */
  var phase3ReconcileBusy = false;
  function phase3DisplayedNumber(id) {
    var el = byId(id);
    var digits = String(el && el.textContent || '').replace(/[^0-9]/g, '');
    return digits === '' ? -1 : Number(digits);
  }
  async function reconcilePhase3WithBackground() {
    if (phase3ReconcileBusy || document.hidden) return;
    if (globalThis.ArmktExtensionLifecycle && globalThis.ArmktExtensionLifecycle.active && globalThis.ArmktExtensionLifecycle.active()) return;
    if (window.__armktSendNowStep1Running || window.__armktRandomLaunchPreparing || window.__armktSendNowLaunch) return;
    var modal = byId('myModalABC');
    var step3 = byId('step_3_container');
    if (!modal || !isModalVisible(modal) || !step3 || step3.classList.contains('d-none') || step3.offsetParent === null) return;
    phase3ReconcileBusy = true;
    try {
      var state = await sendMessage({ action: ACTION_STATUS });
      if (!state || !state.exists) return;
      var status = String(state.status || '');
      if (['preparing', 'running', 'paused', 'done'].indexOf(status) === -1) return;
      if (!uiOwnsCampaign || String(state.campaignId || '') !== String(currentCampaignId || '')) {
        // Bảng đang gắn với chiến dịch khác/cũ: gắn lại đúng chiến dịch đang chạy nền bằng luồng khôi phục sẵn có.
        scheduleActiveCampaignUiRestore(0);
        return;
      }
      var statusEl = byId('armkt_result_status');
      var shownRunning = !!(statusEl && statusEl.classList.contains('armkt-status-running'));
      var bgRunning = status === 'running' || status === 'preparing';
      var drift = phase3DisplayedNumber('fchat_ai_number_send') !== Math.max(0, Number(state.index) || 0)
        || phase3DisplayedNumber('fchat_ai_number_success') !== Math.max(0, Number(state.successCount) || 0)
        || phase3DisplayedNumber('fchat_ai_number_failure') !== Math.max(0, Number(state.failureCount) || 0)
        || shownRunning !== bgRunning;
      if (!drift) return;
      if (bgRunning) setRunningUi(state);
      else if (status === 'paused') setPausedUi(state);
      else setDoneUi(state);
    } catch (_) {
    } finally {
      phase3ReconcileBusy = false;
    }
  }
  setInterval(function () { reconcilePhase3WithBackground(); }, 4000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) setTimeout(reconcilePhase3WithBackground, 300); });

  function watchActiveCampaignModalVisibility(modal) {
    if (!modal || modal === activeCampaignLastModal) return;
    activeCampaignLastModal = modal;
    activeCampaignModalWasVisible = isModalVisible(modal);

    if (activeCampaignModalVisibilityObserver) {
      try { activeCampaignModalVisibilityObserver.disconnect(); } catch (_) {}
    }

    try {
      activeCampaignModalVisibilityObserver = new MutationObserver(function () {
        var visibleNow = isModalVisible(modal);
        if (visibleNow && !activeCampaignModalWasVisible) {
          scheduleActiveCampaignUiRestore(80);
        }
        activeCampaignModalWasVisible = visibleNow;
      });
      activeCampaignModalVisibilityObserver.observe(modal, {
        attributes: true,
        attributeFilter: ['class', 'style', 'aria-hidden', 'hidden']
      });
    } catch (_) {}

    // Modal vừa được tạo trong DOM cũng là một lần mở addon.
    if (activeCampaignModalWasVisible) scheduleActiveCampaignUiRestore(120);
  }

  try {
    var activeCampaignReopenObserver = new MutationObserver(function () {
      var modal = byId('myModalABC');
      if (!modal || !modal.isConnected) {
        activeCampaignLastModal = null;
        activeCampaignModalWasVisible = false;
        if (activeCampaignModalVisibilityObserver) {
          try { activeCampaignModalVisibilityObserver.disconnect(); } catch (_) {}
          activeCampaignModalVisibilityObserver = null;
        }
        return;
      }
      watchActiveCampaignModalVisibility(modal);
    });
    activeCampaignReopenObserver.observe(document.documentElement, { childList: true, subtree: true });
    watchActiveCampaignModalVisibility(byId('myModalABC'));
  } catch (_) {}

  // hide_addon_patch.js phát sự kiện này ngay sau khi người dùng bấm MỞ AutoRMKT.
  // Đây là đường khôi phục trực tiếp, không phụ thuộc Bootstrap có phát event native hay không.
  try {
    document.addEventListener('armkt:addon-reopened', function () {
      scheduleActiveCampaignUiRestore(60);
    }, false);
  } catch (_) {}

  // Cho các patch khác có thể yêu cầu đồng bộ lại giao diện chiến dịch khi cần.
  window.__armktRestoreActiveCampaignUi = function () {
    scheduleActiveCampaignUiRestore(0);
  };

  // Kiểm tra ngay sau khi content script được nạp. Nếu Facebook vừa reload,
  // tiến trình background vẫn được giữ và giao diện sẽ quay lại đúng Bước 3.
  restoreBackgroundCampaignAfterReload();
})();
