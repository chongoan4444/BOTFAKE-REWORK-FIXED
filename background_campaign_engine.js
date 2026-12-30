/*
 * AutoRMKT TâmLAG — PHẦN MỀM ĐỘC QUYỀN. Bảo lưu mọi quyền.
 * Cấm sửa đổi, gỡ bỏ hoặc vượt qua kiểm tra quyền sử dụng, hạn mức Demo, hàng chờ máy chủ.
 * Mọi bản sửa đổi để dùng trái phép vi phạm điều khoản sử dụng và luật sở hữu trí tuệ.
 * Proprietary software. All rights reserved. Modifying, removing or bypassing the license checks,
 * Demo usage limits or server queue in this code is prohibited and violates the terms of use.
 */
/* VERSION 2.7.3: Exact committed PHP receipt, automatic recovery through shared control poll; independent bounded background requests. */
/* VERSION 2.7.2: Deadline for the entire heartbeat; immediate completion state response; at most 3 automatic attempts, explicit manual retry. */
/* VERSION 2.5.3: HTTP 404 ở API đọc xác nhận sản phẩm/cài đặt/biên nhận được giữ để retry; phục hồi lỗi 404 cũ và chỉ chạy sau xác nhận hợp lệ. */
/* VERSION 2.5.2: Khôi phục chiến dịch cục bộ giữ cấu hình/khách; retry xác nhận sản phẩm, gộp READY trùng. */
/* VERSION 2.2.4: Đăng nhập lại theo sản phẩm; xác nhận khách đã về kho trước khi đổi tên/đóng thẻ. */
/* RELEASE HIỆN TẠI 2.7.3: Bàn giao khách login có snapshot/biên nhận và tự phục hồi; giữ toàn bộ chức năng và ghi chú lịch sử. */
/** VERSION 2.5.2: chặn chạy/gửi tiếp PAGE khác sản phẩm gán riêng cho hồ sơ; giữ pending khi chặn hoặc mất mạng. */
/** VERSION 2.5.1: không đóng khi bàn giao khách hoặc lưu chiến dịch thất bại; retry 60s, yêu cầu completed=true và biên nhận server, đóng sau bàn giao thành công cả nhánh retry. */
/* RELEASE ĐỒNG BỘ 2.1.8: Chỉ đồng bộ version theo PHP; không thay đổi logic addon. */
/* BẢN SỬA 2026-10-15 - v2.1.5: Chặn dứt điểm ĐẨY KHÁCH CHƯA GỬI lặp khi LỖI ẢNH bằng mã upload idempotent cố định theo PAGE + CLIENT + CAMPAIGN. Mọi lần retry/race/service-worker restart của cùng campaign image_error dùng lại đúng một upload_id thay vì tạo Date.now()+Math.random mới. PHP 2.2.9 lưu kết quả hoàn tất theo upload_id này và request lặp chỉ nhận lại kết quả cũ, không nhập kho/không ghi lịch sử lần hai. Giữ nguyên khóa Promise trong RAM, trạng thái PUSHING/DONE, retry lỗi thật và toàn bộ luồng khác. */
/* BẢN SỬA 2026-10-15 - v2.1.0: Sửa race condition còn sót của v2.0.9 khiến cùng campaign LỖI ẢNH vẫn có thể tạo 2 request ĐẨY LÊN SERVER chỉ cách vài giây. Khóa imageErrorReturnInFlight giờ được gán ĐỒNG BỘ trước bất kỳ await/persist/fetch nào; mọi caller tới sau lập tức dùng chung Promise đầu tiên. attemptImageErrorRetry không còn tự đặt PUSHING rồi await persist trước khi vào khóa; FORCE RETURN cũng không đổi sang forcing. Nhờ đó pause trực tiếp + STATUS/F5/runtime/alarm/keepalive cùng nổ tại một thời điểm vẫn chỉ sinh đúng 1 upload cho campaign. Giữ nguyên trạng thái PUSHING bền vững để chặn retry sau service-worker restart, giữ retry khi lượt thật sự thất bại và toàn bộ logic khác. */
/* BẢN SỬA 2026-10-15 - v2.0.9: Chống ĐẨY KHÁCH CHƯA GỬI LÊN SERVER lặp nhiều lần khi LỖI ẢNH. Mọi trigger image_error (pause trực tiếp, ACTION_STATUS/F5, ACTION_REQUIRE_IMAGE_SET, FORCE RETURN, alarm/keepalive/restore) dùng chung một khóa Promise theo campaign; khi imageReturnStatus=pushing thì trigger khác không được tạo lượt push mới, khi done thì tuyệt đối không push lại. ACTION_FORCE_IMAGE_ERROR_RETURN không còn đổi pushing thành forcing. Giữ nguyên retry khi lượt đẩy thực sự thất bại và toàn bộ logic khác. */
/* BẢN SỬA 2026-10-15 - v2.0.8: Sửa dứt điểm trường hợp LỖI ĐĂNG NHẬP chỉ hiện ĐÃ TẠM DỪNG nhưng không trả khách dù switch PHP đang BẬT. Nếu campaign đã paused facebook_session với loginReturnStatus=disabled, lần đồng bộ runtime mới xác nhận pushUnsentOnLoginError=true sẽ ép trả toàn bộ khách CHƯA GỬI về server ngay; chỉ xóa campaign sau khi server xác nhận đủ. Lưu tên hồ sơ trước khi tự thêm OUT để lượt trả khách dự phòng vẫn dùng đúng tên campaign ban đầu. Không tự retry nhánh failed để tránh đẩy trùng khi server có thể đã nhận một phần chunk. */
/* BẢN SỬA 2026-10-14: Hỗ trợ ĐÓNG HỒ SƠ KHI LỖI GỬI ẢNH theo cài đặt từng SẢN PHẨM trên PHP. Background chỉ gửi yêu cầu đóng ở bước SAU CÙNG sau khi toàn bộ luồng lỗi ảnh trước đó đã xử lý xong; PHP kiểm tra switch lần cuối rồi mới tạo action=close cho TOOL AHK, tránh đóng Chrome quá sớm làm gián đoạn persist/retry/event/thông báo/trả khách. */
/**
 * BẢN SỬA 2026-10-12: Sửa thống kê ĐANG QUÉT luôn 0 khách: khi scanned_count thực tế thay đổi, background gửi heartbeat sớm lên PHP (giới hạn tối đa 1 lần/3 giây) thay vì chỉ chờ heartbeat 60 giây; giữ nguyên heartbeat/trạng thái/campaign khác.
 * BẢN SỬA 2026-09-18: Khi Facebook báo GIỚI HẠN TẦN SUẤT/TẠM CHẶN, background dừng đúng khách hiện tại, tự trả toàn bộ khách CHƯA GỬI của PAGE đang chạy về KHO KHÁCH server; chỉ sau khi server xác nhận nhận đủ mới xóa campaign và phát sự kiện để PHẦN 1 tự GỬI RANDOM. PAGE vừa bị giới hạn được truyền sang luồng random để loại trừ, không chọn lại ngay. Nếu trả khách thất bại thì giữ nguyên campaign ở trạng thái paused để tuyệt đối không mất khách và không tự random.
 * BẢN SỬA 2026-09-17 (LẦN 2): Sửa luồng đồng bộ công tắc KHI LỖI GỬI ẢNH ĐẨY KHÁCH CHƯA GỬI LÊN SERVER giữa content và background. ACTION_REQUIRE_IMAGE_SET giờ đồng bộ luôn pushUnsentOnImageError/pushUnsentOnLoginError vào campaign đang tồn tại và nếu campaign đang paused vì image_error mà công tắc vừa xác nhận BẬT thì background lập tức chạy trả khách, không chờ timer. Đồng thời parser cờ từ PHP chấp nhận boolean/1/"1"/true/on/yes và không tự ghi đè cờ campaign khi response cũ không có field.
 * BẢN SỬA 2026-09-17: Sửa dứt điểm KHI LỖI GỬI ẢNH ĐẨY KHÁCH CHƯA GỬI LÊN SERVER chạy lúc được lúc không.
 * Background tự đọc lại cấu hình SẢN PHẨM ngay đúng thời điểm phát sinh image_error, lưu cờ pushUnsentOnImageError trực tiếp trong campaign và tự trả toàn bộ khách CHƯA GỬI về customer_queue_push mà không phụ thuộc localStorage, DOM, nút GỬI CHIẾN DỊCH MỚI hay việc content script đã kịp đồng bộ cài đặt. Chỉ xóa campaign sau khi SERVER xác nhận nhận đủ; nếu request lỗi thì giữ nguyên campaign paused để không mất khách và cho phép thử lại.
 * Giữ nguyên toàn bộ cơ chế BẮT BUỘC GỬI KÈM ẢNH, thời gian retry, khách lỗi, heartbeat, email, login error và các chức năng khác.
 */
/* BẢN SỬA 2026-09-16: Khi LỖI ĐĂNG NHẬP/CHECKPOINT, tự thêm chữ OUT vào cuối TÊN HỒ SƠ CHROME nếu tên hiện tại chưa có OUT. Tên addon được đổi NGAY trong chrome.storage.local trước, sau đó mới cố gắng đồng bộ OLD -> NEW lên SERVER; lỗi SERVER không được phép ngăn hoặc hoàn tác việc thêm OUT. */
/* BẢN SỬA 2026-09-16: KHI LỖI ĐĂNG NHẬP ĐẨY KHÁCH CHƯA GỬI LÊN SERVER chuyển thành cấu hình riêng theo SẢN PHẨM. Khi bật mới trả pending về server và xóa campaign; khi tắt chỉ giữ campaign ở trạng thái LỖI ĐĂNG NHẬP. */
/*
 * BẢN SỬA 2026-09-08: Heartbeat status_update gửi thêm browser_session_id của đúng phiên Chrome hiện tại để PHP phân biệt LỖI ĐĂNG NHẬP cũ với một lần mở/chạy addon mới. Không thay đổi nhịp heartbeat, dữ liệu khách, PAGE, tốc độ gửi hay luồng campaign.
 */
/*
 * BẢN SỬA 2026-09-08 (AN TOÀN PHIÊN): Không thêm cơ chế che giấu addon/né phát hiện. Giảm rủi ro làm phiên Facebook bị vô hiệu hóa ngoài ý muốn bằng cách làm mới snapshot phiên trước lượt gửi, dừng chiến dịch khi Facebook báo giới hạn tần suất/tạm chặn, và áp dụng khoảng nghỉ tối thiểu an toàn giữa hai khách. Phần rules/header hiện hữu được giữ nguyên để không làm hỏng luồng cũ; bản sửa này không thêm kỹ thuật che giấu hay giả fingerprint mới.
 * BẢN SỬA 2026-08-29: Khi phát hiện LỖI ĐĂNG NHẬP/CHECKPOINT trong lúc đang chạy, background lập tức trả toàn bộ khách CHƯA GỬI của đúng PAGE hiện tại về KHO KHÁCH trên PHP, không chờ retry/timer hay thao tác người dùng. Chỉ sau khi PHP xác nhận nhận đủ danh sách mới xóa campaign nền và báo giao diện quay thẳng về PHẦN 1 như GỬI CHIẾN DỊCH MỚI. Nếu đẩy server lỗi thì giữ nguyên campaign ở trạng thái LỖI ĐĂNG NHẬP để tuyệt đối không mất khách.
 * BẢN SỬA 2026-08-29: alarm_60_seconds chỉ gửi heartbeat trạng thái lên PHP khi campaign.status === 'running'.
 * Các trạng thái chưa chạy/dừng/tạm dừng/theo lịch/đã xong/lỗi/quét không gửi heartbeat định kỳ; heartbeat theo sự kiện thực tế giữ nguyên.
 */
/* =========================================================
 * AutoRMKT TâmLAG v2.0.4 - BACKGROUND CAMPAIGN ENGINE
 *
 * Mục tiêu:
 * - Toàn bộ hàng đợi, khoảng chờ, upload ảnh và request gửi tin chạy trong
 *   background service worker, không phụ thuộc cửa sổ Facebook phải nằm trên.
 * - Khi chọn nhiều ảnh ở Bước 2, mỗi khách/lần thử chỉ upload và gửi ngẫu nhiên
 *   đúng 1 ảnh; không đính kèm toàn bộ ảnh đã chọn vào cùng một tin nhắn.
 * - Trang Facebook chỉ thu thập cấu hình ban đầu và hiển thị tiến trình.
 * - Trạng thái được lưu chrome.storage.local để tự phục hồi khi service worker
 *   bị Chrome khởi động lại.
 * - Khách gửi lỗi được lưu vào hàng đợi đồng bộ riêng và gửi sang PHP khi
 *   chiến dịch hoàn tất hoặc khi người dùng bấm TẠM DỪNG GỬI TIN; vẫn giữ
 *   đủ điều kiện an toàn và mất mạng/service worker khởi động lại vẫn tự thử lại.
 * - BẢN SỬA 20/08/2026: Khi bấm TẠM DỪNG GỬI TIN, nếu chiến dịch không bị HỦY,
 *   đã có ít nhất 1 khách gửi thành công và ít nhất 1 khách gửi lỗi thì đưa ngay
 *   khách lỗi vào hàng đợi gửi PHP; khi chạy tiếp phát sinh lỗi mới vẫn đồng bộ bổ sung.
 * - BẢN SỬA 22/08/2026: Khi trang bị tải lại trong lúc đang quét, nhận pauseAt từ Bước 1 để chốt đồng hồ quét đúng thời điểm rời trang; khi vào lại có thể QUÉT TIẾP mà không tính thời gian tải trang vào thời gian quét.
 * - BẢN SỬA 20/08/2026: Khi mất mạng trong lúc gửi, tự TẠM DỪNG, giữ nguyên
 *   khách hiện tại, không ghi KHÁCH LỖI; khi có mạng lại tự chạy tiếp đúng khách.
 * - BẢN SỬA 20/08/2026: Heartbeat gửi thêm trạng thái chiến dịch thực tế có ảnh
 *   hay không để PHP hiển thị đúng ẢNH + NỘI DUNG / CHỈ NỘI DUNG, không suy từ
 *   công tắc BẮT BUỘC GỬI KÈM ẢNH.
 * - BẢN SỬA 20/08/2026: Ghi nhận KẾT QUẢ GỬI THỰC TẾ của lượt thành công gần nhất.
 *   Nếu ảnh lỗi nhưng không bắt buộc ảnh và nội dung vẫn gửi được thì PHP hiện
 *   CHỈ NỘI DUNG; nếu ảnh + nội dung đều gửi được thì hiện ẢNH + NỘI DUNG.
 * - BẢN SỬA 25/08/2026: Khi BẮT BUỘC GỬI KÈM ẢNH đang bật và chiến dịch đã
 *   tạm dừng vì LỖI ẢNH, gửi trạng thái lên PHP ngay đúng lúc phát sinh lỗi rồi
 *   bỏ heartbeat định kỳ 60 giây trong thời gian vẫn paused + image_error; khi
 *   trạng thái thay đổi/tiếp tục gửi, heartbeat hoạt động lại bình thường.
 * - BẢN SỬA 25/08/2026: Mỗi alarm 60 giây, background tự lấy lại CÀI ĐẶT GỬI
 *   THEO SẢN PHẨM từ PHP theo PAGE của chiến dịch đang có. Vì vậy thay đổi BẮT BUỘC
 *   GỬI KÈM ẢNH, THỜI GIAN THỬ LẠI và lịch TẠM DỪNG/TIẾP TỤC trên PHP được áp dụng
 *   cho addon đang chạy mà không cần đóng/mở lại. Nếu đang LỖI ẢNH, đổi số phút sẽ
 *   tính lại hạn từ đúng thời điểm lỗi bắt đầu, không reset thời gian đã chờ.
 * BẢN SỬA 2026-10-13: FACEBOOK GIỚI HẠN TẦN SUẤT được phục hồi bền vững: tự retry trả khách chưa gửi lên server; sau khi server xác nhận, lưu lệnh recovery vào chrome.storage để PHẦN 1 tiếp tục GỬI RANDOM PAGE khác kể cả runtime event bị mất/reload. Recovery chỉ xóa khi GỬI RANDOM thực sự bắt đầu thành công; PAGE lỗi luôn được loại trừ.
 * ========================================================= */
(() => {
  'use strict';

  const RANDOM_RECOVERY_LEASE_KEY = 'armkt_random_recovery_lease_v1';
  let randomRecoveryLease = null;
  let randomRecoveryLeaseQueue = Promise.resolve();
  function updateRandomRecoveryLease(message, sender) {
    const task = randomRecoveryLeaseQueue.then(async () => {
      const tabId = sender && sender.tab && sender.tab.id;
      if (!Number.isInteger(tabId)) return {ok:false,error:'Thiếu tab để khóa lượt RANDOM.'};
      const saved = await chrome.storage.local.get(RANDOM_RECOVERY_LEASE_KEY);
      let lease = saved && saved[RANDOM_RECOVERY_LEASE_KEY];
      if (!lease || Number(lease.expiresAt || 0) <= Date.now()) lease = null;
      if (message.mode === 'release') {
        if (lease && lease.tabId === tabId && lease.token === message.token) {
          await chrome.storage.local.remove(RANDOM_RECOVERY_LEASE_KEY);lease=null;
        }
        randomRecoveryLease=lease;
        return {ok:true};
      }
      if (lease && lease.tabId !== tabId) {randomRecoveryLease=lease;return {ok:true,acquired:false};}
      lease={tabId,token:lease ? lease.token : Date.now().toString(36)+'_'+Math.random().toString(36).slice(2),expiresAt:Date.now()+240000};
      await chrome.storage.local.set({[RANDOM_RECOVERY_LEASE_KEY]:lease});
      randomRecoveryLease=lease;
      return {ok:true,acquired:true,token:lease.token};
    });
    randomRecoveryLeaseQueue=task.catch(()=>{});
    return task;
  }

  const ACTION_INIT = 'ARMKT_BG_CAMPAIGN_INIT_V2';
  const ACTION_ADD_IMAGE = 'ARMKT_BG_CAMPAIGN_ADD_IMAGE_V2';
  const ACTION_START = 'ARMKT_BG_CAMPAIGN_START_V2';
  const ACTION_PAUSE = 'ARMKT_BG_CAMPAIGN_PAUSE_V2';
  const ACTION_RESUME = 'ARMKT_BG_CAMPAIGN_RESUME_V2';
  const ACTION_CANCEL = 'ARMKT_BG_CAMPAIGN_CANCEL_V2';
  const ACTION_STATUS = 'ARMKT_BG_CAMPAIGN_STATUS_V2';
  const ACTION_COMPLETION_SYNC = 'ARMKT_BG_COMPLETION_SYNC_V1';
  const ACTION_FORCE_IMAGE_ERROR_RETURN = 'ARMKT_BG_IMAGE_ERROR_FORCE_RETURN_V3';
  const ACTION_ATTACH = 'ARMKT_BG_CAMPAIGN_ATTACH_V2';
  const ACTION_EVENT = 'ARMKT_BG_CAMPAIGN_EVENT_V2';
  const ACTION_DAILY_SCHEDULE_GET = 'ARMKT_BG_DAILY_SCHEDULE_GET_V1';
  const ACTION_DAILY_SCHEDULE_SET = 'ARMKT_BG_DAILY_SCHEDULE_SET_V1';
  const ACTION_REQUIRE_IMAGE_SET = 'ARMKT_BG_CAMPAIGN_REQUIRE_IMAGE_SET_V1';
  const ACTION_EDITOR_STATE = 'ARMKT_BG_CAMPAIGN_EDITOR_STATE_V2';
  // Nhận trạng thái QUÉT/DỪNG QUÉT trực tiếp từ giao diện Bước 1.
  const ACTION_SCAN_RUNTIME_SET = 'ARMKT_BG_SCAN_RUNTIME_SET_V1';
  const ACTION_RATE_LIMIT_RECOVERY_GET = 'ARMKT_BG_RATE_LIMIT_RECOVERY_GET_V1';
  const ACTION_RATE_LIMIT_RECOVERY_COMPLETE = 'ARMKT_BG_RATE_LIMIT_RECOVERY_COMPLETE_V1';
  const LOGIN_EMAIL_ALERT_STORAGE_KEY = 'armkt_login_email_alert_enabled_v1';
  // Lưu cài đặt BẮT BUỘC GỬI KÈM ẢNH để heartbeat vẫn gửi đúng khi chưa có chiến dịch.
  const REQUIRE_IMAGE_STORAGE_KEY = 'armkt_require_image_with_photo_v1';

  const STORAGE_KEY = 'armkt_bg_campaign_state_v2';
  const RATE_LIMIT_RECOVERY_STORAGE_KEY = 'armkt_rate_limit_recovery_pending_v1';
  const ALARM_NAME = 'armkt_bg_campaign_alarm_v2';
  // BẢN SỬA 27/08/2026: nhận diện phiên Chrome hiện tại để khi đóng hẳn hồ sơ
  // rồi mở lại, đồng hồ chiến dịch không cộng cả khoảng thời gian Chrome đã tắt.
  const BROWSER_SESSION_STORAGE_KEY = 'armkt_browser_session_id_v1';
  const DAILY_SCHEDULE_STORAGE_KEY = 'armkt_bg_daily_pause_schedule_v1';
  const DAILY_SCHEDULE_ALARM_NAME = 'armkt_bg_daily_pause_schedule_alarm_v1';
  const DAILY_SCHEDULE_DEFAULTS_VERSION = 3;
  const SEND_URL = 'https://www.facebook.com/messaging/send';
  const UPLOAD_URL = 'https://upload.facebook.com/ajax/mercury/upload.php?';
  // Endpoint PHP độc lập nhận cảnh báo mất đăng nhập/checkpoint từ AutoRMKT.
  const AUTORMKT_SESSION_ALERT_URL = 'https://autormkt.click/';
  const AUTORMKT_SESSION_ALERT_KEY = 'COMMERCE_TOKEN_REQUIRED';
  const AUTORMKT_PROFILE_NAME_KEY = 'armkt_chrome_profile_name';
  // Heartbeat trạng thái gửi lên cùng endpoint PHP mỗi 60 giây.
  const AUTORMKT_STATUS_CLIENT_ID_KEY = 'armkt_status_client_id_v1';
  const AUTORMKT_STATUS_HEARTBEAT_ALARM_NAME = 'armkt_status_heartbeat_alarm_v1';
  const AUTORMKT_STATUS_HEARTBEAT_INTERVAL_MINUTES = 1;
  // Khi lỗi đăng nhập, trả khách chưa gửi về server theo cùng kích thước chunk của nút ĐẨY LÊN SERVER.
  const AUTORMKT_LOGIN_RETURN_PUSH_CHUNK_SIZE = 1500;
  // v2.0.9: nếu service worker bị dừng giữa lượt đẩy LỖI ẢNH, chỉ coi PUSHING là treo sau 90 giây.
  const AUTORMKT_IMAGE_RETURN_PUSH_STALE_MS = 90 * 1000;
  // Hàng đợi đồng bộ khách lỗi vĩnh viễn. Dữ liệu chỉ bị xóa sau khi PHP xác nhận OK.
  const AUTORMKT_FAILED_CUSTOMER_OUTBOX_KEY = 'armkt_failed_customer_sync_outbox_v1';
  /*
   * BẢN SỬA 2026-09-08: Khi Facebook CHECKPOINT / YÊU CẦU XÁC MINH, lưu thêm
   * một bản sao bền vững của toàn bộ khách CHƯA GỬI trước khi trả về SERVER và
   * xóa campaign. Nếu người dùng F5/đóng-mở lại Facebook sau khi runtime event
   * đã trôi qua, content script vẫn có thể nạp lại đúng danh sách này. Bản sao
   * chỉ bị xóa khi một campaign mới thực sự được tạo.
   */
  const AUTORMKT_LOGIN_RECOVERY_PENDING_KEY = 'armkt_login_recovery_pending_v1';
  const AUTORMKT_FAILED_CUSTOMER_SYNC_ALARM_NAME = 'armkt_failed_customer_sync_alarm_v1';
  const AUTORMKT_FAILED_CUSTOMER_SYNC_INTERVAL_MINUTES = 5;
  // Khi mất mạng trong lúc gửi: kiểm tra lại kết nối mỗi 1 phút bằng alarm;
  // đồng thời dùng timer ngắn 15 giây khi service worker còn thức để hồi phục sớm hơn.
  const AUTORMKT_NETWORK_RETRY_ALARM_NAME = 'armkt_network_retry_alarm_v1';
  const AUTORMKT_NETWORK_RETRY_INTERVAL_MINUTES = 1;
  const AUTORMKT_NETWORK_RETRY_NATIVE_MS = 15000;
  const maintenanceRetryMs = () => globalThis.ArmktMaintenance?.active() ? 60000 : AUTORMKT_NETWORK_RETRY_NATIVE_MS;
  const AUTORMKT_NETWORK_PROBE_URL = 'https://www.facebook.com/favicon.ico';
  const MAX_DELAY_MS = 24 * 60 * 60 * 1000;
  // Mỗi ảnh phải nhỏ hơn 1 MB; ảnh đúng 1 MB cũng không hợp lệ.
  const MAX_IMAGE_SIZE_BYTES = 1024 * 1024;
  const MAX_IMAGE_COUNT = 7;
  // Khi BẮT BUỘC GỬI KÈM ẢNH đang bật và gửi ảnh lỗi, addon sẽ
  // tự thử lại đúng khách hiện tại theo số phút người dùng cài đặt.
  const DEFAULT_IMAGE_RETRY_MINUTES = 120; // 2.4.3: mặc định 2 giờ như web
  const MIN_IMAGE_RETRY_MINUTES = 15;
  const MAX_IMAGE_RETRY_MINUTES = 2880; // 2.4.5: 15 phút – 48 giờ

  let campaign = null;
  let commerceBusy = 0;
  let nativeTimer = null;
  let liveNote = null; // 3.1.8: việc đang chờ của lượt gửi, chỉ để hiển thị (setLiveNote)
  let saveChain = Promise.resolve();
  let browserSessionId = '';
  let browserSessionPromise = null;
  let lastRuntimeCheckpointPersistAt = 0;
  let profileWindowKnownOpen = true;
  let statusHeartbeatInFlight = null;
  let failedCustomerSyncInFlight = null;
  // v2.0.9: khóa duy nhất cho lượt trả khách LỖI ẢNH của một campaign trong service worker.
  let imageErrorReturnInFlight = null;
  let imageErrorReturnInFlightCampaignId = '';
  /*
   * BẢN SỬA 2026-10-12: Khi số khách đang quét thay đổi, không chờ heartbeat 60 giây.
   * Background sẽ gửi status_update sớm (có chống dồn request) để PHP nhận scanned_count
   * thực tế trong lúc đang SCANNING, tránh giao diện giữ 0 KHÁCH / LẦN nhiều phút.
   */
  let lastScanCountHeartbeatAt = 0;
  const SCAN_COUNT_HEARTBEAT_MIN_INTERVAL_MS = 15000;
  // Trạng thái quét độc lập với chiến dịch gửi tin nhắn.
  let scanRuntime = {
    status: 'idle',
    pageId: '',
    pageName: '',
    scannedCount: 0,
    elapsedMs: 0,
    runStartedAt: 0,
    updatedAt: 0
  };
  let dailyScheduleConfig = {
    periods: [], // Demo has no daily sending window.
    updatedAt: 0,
    defaultsVersion: DAILY_SCHEDULE_DEFAULTS_VERSION
  };
  let dailyScheduleLoaded = false;
  let dailyScheduleLoadPromise = null;

  function now() {
    return Date.now();
  }

  function toInt(value, fallback) {
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  function normalizeImageRetryMinutes(value, fallback = DEFAULT_IMAGE_RETRY_MINUTES) {
    const parsed = toInt(value, fallback);
    return Math.min(MAX_IMAGE_RETRY_MINUTES, Math.max(MIN_IMAGE_RETRY_MINUTES, parsed));
  }

  function getImageRetryMinutes(activeCampaign) {
    return normalizeImageRetryMinutes(activeCampaign && activeCampaign.imageRetryMinutes, DEFAULT_IMAGE_RETRY_MINUTES);
  }

  function getImageRetryDelayMs(activeCampaign) {
    return getImageRetryMinutes(activeCampaign) * 60 * 1000;
  }


  // Lấy CÀI ĐẶT GỬI THEO SẢN PHẨM trực tiếp từ PHP theo PAGE hiện tại.
  // Background tự gọi định kỳ nên cấu hình mới vẫn áp dụng cả khi popup addon không mở.
  function normalizePhpDailySchedule(data) {
    const periods = data && data.daily_schedule && Array.isArray(data.daily_schedule.periods)
      ? data.daily_schedule.periods
      : [];
    const defaults = [
      { enabled: false, pauseTime: '22:00', resumeTime: '06:00' },
      { enabled: false, pauseTime: '14:00', resumeTime: '17:00' }
    ];
    return {
      periods: defaults.map((fallback, index) => {
        const row = periods[index] && typeof periods[index] === 'object' ? periods[index] : {};
        const pauseTime = cleanText(row.pauseTime, 5);
        const resumeTime = cleanText(row.resumeTime, 5);
        return {
          enabled: row.enabled === true,
          pauseTime: isValidDailyTime(pauseTime) ? pauseTime : fallback.pauseTime,
          resumeTime: isValidDailyTime(resumeTime) ? resumeTime : fallback.resumeTime
        };
      }),
      updatedAt: now(),
      defaultsVersion: DAILY_SCHEDULE_DEFAULTS_VERSION
    };
  }

  function runtimeBool(value, fallback = false) {
    if (value === true || value === 1) return true;
    if (value === false || value === 0) return false;
    const text = String(value == null ? '' : value).trim().toLowerCase();
    if (['1', 'true', 'on', 'yes', 'y'].includes(text)) return true;
    if (['0', 'false', 'off', 'no', 'n'].includes(text)) return false;
    return fallback === true;
  }

  // Yêu cầu PHP đóng đúng hồ sơ Chrome qua TOOL AHK khi LỖI GỬI ẢNH.
  // Addon không tự tin vào cache của switch: PHP kiểm tra lại đúng PAGE -> SẢN PHẨM
  // ngay tại thời điểm request. Nếu switch TẮT, endpoint trả skipped và không tạo lệnh.
  // 6.9.6: ĐÓNG HỒ SƠ KHI LỖI ẢNH — thử lại 3 lần (5/15/45 giây) khi chưa gửi được lệnh, lưu kết quả để PHẦN 1 hiện rõ
  // và khóa GỬI RANDOM bấm tay trong thời gian chờ lỗi ảnh (tránh lấy khách → lỗi ảnh → trả khách lặp lại).
  const IMAGE_CLOSE_OUTBOX_KEY = 'armkt_image_close_outbox_v1';
  const IMAGE_ERROR_NOTICE_KEY = 'armkt_image_error_notice_v1';
  const IMAGE_CLOSE_RETRY_MS = [5000, 15000, 45000];
  function imageCloseSnapshot(active) {
    return {
      id: cleanText(active && active.id, 180), pageId: cleanText(active && active.pageId, 100),
      pageName: cleanText(active && active.pageName, 300),
      imageRetryCount: Math.max(0, Number(active && active.imageRetryCount) || 0),
      imageReturnUploadId: cleanText(active && active.imageReturnUploadId, 180),
      imageReturnCount: Math.max(0, Number(active && active.imageReturnCount) || 0),
      pushUnsentOnImageError: !!(active && active.pushUnsentOnImageError === true),
      imageReturnStatus: cleanText(active && active.imageReturnStatus, 30),
      imageReturnReceiptVerified: !!(active && active.imageReturnReceiptVerified === true),
      imageReturnUnresolved: !!(active && active.imageReturnUnresolved === true),
      imageRetryMinutes: getImageRetryMinutes(active),
      __imageCloseCheckpointSaved: !!(active && active.__imageCloseCheckpointSaved === true)
    };
  }
  async function saveImageErrorNotice(snap, trigger, close) {
    try {
      const prev = (await chrome.storage.local.get(IMAGE_ERROR_NOTICE_KEY))[IMAGE_ERROR_NOTICE_KEY];
      const same = prev && prev.campaignId === snap.id;
      const at = same && Number(prev.at) > 0 ? Number(prev.at) : now();
      // Khóa GỬI RANDOM bấm tay chỉ khi chiến dịch đã trả khách và quay về PHẦN 1 (không áp dụng khi chiến dịch còn tạm dừng chờ thử lại ảnh).
      const lock = trigger !== 'image_error_paused_no_push';
      const minutes = Math.max(1, Math.min(360, Number(snap.imageRetryMinutes) || 120));
      await chrome.storage.local.set({ [IMAGE_ERROR_NOTICE_KEY]: {
        campaignId: snap.id, pageId: snap.pageId, pageName: snap.pageName, at,
        returned: snap.imageReturnCount, unresolved: snap.imageReturnUnresolved,
        cooldownUntil: lock ? at + minutes * 60000 : 0,
        close: close.state, closeMessage: cleanText(close.message || '', 600),
        closeAttempt: Math.max(0, Number(close.attempt) || 0), updatedAt: now()
      } });
    } catch (_) {}
  }
  function classifyImageClose(result) {
    if (result && result.ok === true && result.queued === true) return { state: 'queued', message: '' };
    if (result && result.ok === true && result.enabled === false) return { state: 'disabled', message: cleanText(result.message || '', 400) };
    if (result && result.skipped === true) return { state: 'skipped', message: cleanText(result.reason || result.message || '', 200) };
    return { state: 'failed', message: cleanText((result && (result.error || result.message)) || 'Không gửi được lệnh đóng hồ sơ.', 400) };
  }
  async function closeProfileAfterImageError(activeCampaign, trigger) {
    const snap = imageCloseSnapshot(activeCampaign);
    let result = null;
    try { result = await requestProfileCloseOnImageError(activeCampaign, trigger); } catch (error) { result = { ok: false, error: error && error.message ? error.message : String(error) }; }
    if (result && result.localOnly) return result;
    const close = classifyImageClose(result);
    if (close.state === 'failed' && snap.__imageCloseCheckpointSaved) {
      close.state = 'retrying'; close.attempt = 1;
      try { await chrome.storage.local.set({ [IMAGE_CLOSE_OUTBOX_KEY]: { snap, trigger, attempt: 1, nextAt: now() + IMAGE_CLOSE_RETRY_MS[0], lastError: close.message } }); } catch (_) {}
      setTimeout(() => { flushImageCloseOutbox('timer').catch(() => {}); }, IMAGE_CLOSE_RETRY_MS[0] + 200);
    }
    await saveImageErrorNotice(snap, trigger, close);
    return result;
  }
  let imageCloseFlushBusy = false;
  async function flushImageCloseOutbox(source = 'keepalive') {
    if (imageCloseFlushBusy) return false;
    imageCloseFlushBusy = true;
    try {
      const task = (await chrome.storage.local.get(IMAGE_CLOSE_OUTBOX_KEY))[IMAGE_CLOSE_OUTBOX_KEY];
      if (!task || !task.snap) return false;
      if (Number(task.nextAt) > now()) return false;
      // Hồ sơ đã sang chiến dịch khác của đúng PAGE thì bỏ lệnh đóng cũ.
      if (campaign && campaign.id !== task.snap.id && ['running', 'preparing'].includes(campaign.status)) { await chrome.storage.local.remove(IMAGE_CLOSE_OUTBOX_KEY); return false; }
      let result = null;
      try { result = await requestProfileCloseOnImageError(task.snap, cleanText(task.trigger, 80) + '_retry'); } catch (error) { result = { ok: false, error: error && error.message ? error.message : String(error) }; }
      const close = classifyImageClose(result);
      const attempt = Math.max(1, Number(task.attempt) || 1) + 1;
      if (close.state === 'failed' && attempt <= IMAGE_CLOSE_RETRY_MS.length) {
        close.state = 'retrying'; close.attempt = attempt;
        const delay = IMAGE_CLOSE_RETRY_MS[attempt - 1];
        await chrome.storage.local.set({ [IMAGE_CLOSE_OUTBOX_KEY]: Object.assign({}, task, { attempt, nextAt: now() + delay, lastError: close.message }) });
        setTimeout(() => { flushImageCloseOutbox('timer').catch(() => {}); }, delay + 200);
      } else {
        await chrome.storage.local.remove(IMAGE_CLOSE_OUTBOX_KEY);
        close.attempt = attempt - 1;
      }
      await saveImageErrorNotice(task.snap, task.trigger, close);
      return close.state === 'queued';
    } catch (_) { return false; }
    finally { imageCloseFlushBusy = false; }
  }

  async function requestProfileCloseOnImageError(activeCampaign, trigger = 'image_error') {
    return {ok:true,skipped:true,localOnly:true,reason:'demo_local_only'};
  }

  async function refreshPhpProductRuntimeSettings(reason = 'periodic') {
    if(campaign){campaign.pushUnsentOnImageError=false;campaign.pushUnsentOnLoginError=false;}
    return {ok:true,skipped:true,localOnly:true,reason:'demo_local_only'};
  }

  function cleanText(value, maxLength = 1000000) {
    return String(value == null ? '' : value).slice(0, maxLength);
  }

  function makeId() {
    return `armkt_bg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }

  async function ensureBrowserSessionId() {
    if (browserSessionId) return browserSessionId;
    if (browserSessionPromise) return browserSessionPromise;

    browserSessionPromise = (async () => {
      try {
        if (chrome.storage && chrome.storage.session) {
          const stored = await chrome.storage.session.get(BROWSER_SESSION_STORAGE_KEY);
          let value = cleanText(stored && stored[BROWSER_SESSION_STORAGE_KEY], 200).trim();
          if (!value) {
            value = `armkt_session_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
            await chrome.storage.session.set({ [BROWSER_SESSION_STORAGE_KEY]: value });
          }
          browserSessionId = value;
          return browserSessionId;
        }
      } catch (_) {}

      // Chrome MV3 hiện tại luôn có storage.session. Nhánh dự phòng này chỉ dùng
      // nếu API bị policy/phiên bản trình duyệt chặn.
      browserSessionId = `armkt_sw_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
      return browserSessionId;
    })();

    try {
      return await browserSessionPromise;
    } finally {
      browserSessionPromise = null;
    }
  }

  async function hasNormalProfileWindow() {
    try {
      if (!chrome.windows || !chrome.windows.getAll) return true;
      const windows = await chrome.windows.getAll({ windowTypes: ['normal'] });
      profileWindowKnownOpen = Array.isArray(windows) && windows.some((item) => item && item.type === 'normal');
      return profileWindowKnownOpen;
    } catch (_) {
      // Nếu không đọc được window state thì fail-open để không vô tình dừng chiến dịch.
      return true;
    }
  }

  function getCampaignElapsedMs(activeCampaign) {
    if (!activeCampaign) return 0;
    let elapsed = Math.max(0, Number(activeCampaign.elapsedMs) || 0);
    if (
      activeCampaign.status === 'running' &&
      activeCampaign.runtimeSuspendedByProfileClosed !== true &&
      Number(activeCampaign.runStartedAt) > 0
    ) {
      elapsed += Math.max(0, now() - Number(activeCampaign.runStartedAt));
    }
    return elapsed;
  }

  function getRuntimeRemainingDelayMs(activeCampaign, stopAt) {
    if (!activeCampaign) return 0;
    const dueAt = Math.max(0, Number(activeCampaign.dueAt) || 0);
    const referenceAt = Math.max(0, Number(stopAt) || now());
    return dueAt > referenceAt ? Math.max(0, dueAt - referenceAt) : 0;
  }

  async function suspendCampaignRuntimeForClosedProfile(reason = 'profile_closed', stopAtValue) {
    if(globalThis.ArmktAddonReloadGate?.held())return;
    const activeCampaign = campaign;
    if (!activeCampaign || activeCampaign.status !== 'running') return false;
    if (activeCampaign.runtimeSuspendedByProfileClosed === true) return true;

    const stopAt = Math.max(
      Number(activeCampaign.runStartedAt) || 0,
      Math.min(now(), Math.max(0, Number(stopAtValue) || now()))
    );

    if (Number(activeCampaign.runStartedAt) > 0) {
      activeCampaign.elapsedMs = Math.max(0, Number(activeCampaign.elapsedMs) || 0) +
        Math.max(0, stopAt - Number(activeCampaign.runStartedAt));
    }

    activeCampaign.runtimeSuspendedDelayMs = getRuntimeRemainingDelayMs(activeCampaign, stopAt);
    activeCampaign.runStartedAt = 0;
    activeCampaign.runtimeSuspendedByProfileClosed = true;
    activeCampaign.runtimeSuspendedAt = stopAt;
    activeCampaign.runtimeSuspendReason = cleanText(reason, 100);
    activeCampaign.runtimeCheckpointAt = stopAt;
    activeCampaign.dueAt = 0;

    clearNativeTimer();
    clearAlarm();
    await persistCampaign();
    return true;
  }

  async function resumeCampaignRuntimeForOpenProfile(reason = 'profile_opened') {
    const activeCampaign = campaign;
    if (!activeCampaign || activeCampaign.status !== 'running') return false;
    if (activeCampaign.runtimeSuspendedByProfileClosed !== true) return false;

    const resumeAt = now();
    const delayMs = Math.max(0, Number(activeCampaign.runtimeSuspendedDelayMs) || 0);
    activeCampaign.runtimeSuspendedByProfileClosed = false;
    activeCampaign.runtimeSuspendedAt = 0;
    activeCampaign.runtimeSuspendReason = '';
    activeCampaign.runtimeSuspendedDelayMs = 0;
    activeCampaign.runStartedAt = resumeAt;
    activeCampaign.runtimeCheckpointAt = resumeAt;
    activeCampaign.dueAt = 0;
    const sending = recipientFlights > 0 || commerceBusy > 0;
    if (!sending) activeCampaign.processing = false;
    activeCampaign.updatedAt = resumeAt;

    await persistCampaign();

    if (campaign === activeCampaign && activeCampaign.status === 'running' && !activeCampaign.processing && !sending) {
      scheduleNext(delayMs);
    }

    sendEvent('profile_runtime_resumed', {
      runtimeReason: cleanText(reason, 100),
      resumedAfterProfileClosed: true
    });
    return true;
  }

  function checkpointCampaignRuntimeFromKeepalive(timestampValue) {
    const activeCampaign = campaign;
    if (!activeCampaign || activeCampaign.status !== 'running') return;
    if (activeCampaign.runtimeSuspendedByProfileClosed === true) return;
    if (Number(activeCampaign.runStartedAt) <= 0) return;

    const checkpointAt = Math.min(now(), Math.max(Number(activeCampaign.runStartedAt) || 0, Number(timestampValue) || now()));
    if (checkpointAt - lastRuntimeCheckpointPersistAt < 8000) return;

    lastRuntimeCheckpointPersistAt = checkpointAt;
    activeCampaign.runtimeCheckpointAt = checkpointAt;
    persistCampaign();
  }

  // keepalive_patch.js gọi hook này mỗi khoảng 10 giây. Mục đích chỉ để lưu
  // checkpoint gần nhất, giúp trường hợp Windows/Chrome bị tắt đột ngột vẫn
  // loại được gần như toàn bộ thời gian hồ sơ đã đóng khỏi đồng hồ chiến dịch.
  try {
    globalThis.__armktCampaignRuntimePulse = checkpointCampaignRuntimeFromKeepalive;
  } catch (_) {}

  function generateRequestId() {
    let value = Math.floor(6 * Math.random()) + 10;
    return `1${(value++).toString(36)}`;
  }

  function randomPart(length) {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let result = '';
    for (let i = 0; i < length; i += 1) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
  }

  function generateSessionMarker() {
    return `${randomPart(6)}:${randomPart(6)}:${randomPart(6)}`;
  }

  function randomDelaySeconds(minValue, maxValue) {
    let min = Math.max(0, toInt(minValue, 1));
    let max = Math.max(0, toInt(maxValue, min));
    if (min > max) [min, max] = [max, min];
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }


  // Mốc thời gian thực tế khi Facebook đã trả kết quả gửi cho từng khách hàng.
  // Định dạng: DD-MM-YYYY HH:mm:ss.
  function formatSendTimestamp(value) {
    const date = value instanceof Date ? value : new Date(value || now());
    const pad = (number) => String(number).padStart(2, '0');
    return `${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${date.getFullYear()} ` +
      `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  }

  function appendSendTimestamp(line, value) {
    return `${cleanText(line, 10000).trim()}|${formatSendTimestamp(value)}`;
  }

  function cloneSerializable(value) {
    try {
      return JSON.parse(JSON.stringify(value || {}));
    } catch (_) {
      return {};
    }
  }

  function getRequestConfigSnapshot() {
    try {
      if (typeof request_config !== 'undefined' && request_config) {
        return cloneSerializable(request_config);
      }
    } catch (_) {}
    return {};
  }

  // Lý do lỗi gặp nhiều nhất của chiến dịch vừa xong, cho hộp báo kết quả ở Bước 3.
  function commonFailReason(active) {
    const seen = new Map();
    for (const row of Array.isArray(active.failureDetails) ? active.failureDetails : []) {
      const text = cleanText(row && row.error, 200).trim();
      if (text) seen.set(text, (seen.get(text) || 0) + 1);
    }
    return [...seen].reduce((best, row) => row[1] > best[1] ? row : best, ['', 0])[0];
  }

  function publicState(extra = {}) {
    // BẢN SỬA 2026-08-24: Gửi kèm trạng thái quét hiện tại để popup trạng thái
    // ở góc dưới bên phải có thể phản ánh đúng toàn bộ trạng thái của addon.
    // Không thay đổi các trường trạng thái chiến dịch đã có trước đây.
    const publicScanRuntime = {
      status: cleanText(scanRuntime && scanRuntime.status, 30).toLowerCase() || 'idle',
      pageId: cleanText(scanRuntime && scanRuntime.pageId, 100).replace(/\D+/g, ''),
      pageName: cleanText(scanRuntime && scanRuntime.pageName, 500).trim(),
      scannedCount: Math.max(0, Number(scanRuntime && scanRuntime.scannedCount) || 0),
      elapsedMs: getAutoRMKTScanElapsedMs(),
      updatedAt: Math.max(0, Number(scanRuntime && scanRuntime.updatedAt) || 0)
    };

    if (!campaign) return { exists: false, scanRuntime: publicScanRuntime, ...extra };
    const total = Math.min(campaign.limit, campaign.customers.length);
    return {
      exists: true,
      campaignId: campaign.id,
      status: campaign.status,
      pageId: campaign.pageId,
      pageName: campaign.pageName,
      pageAvatarUrl: campaign.pageAvatarUrl || '', // 5.5.4: logo PAGE cho PHẦN 3 sau khi tải lại trang
      index: campaign.index,
      total,
      successCount: campaign.successes.length,
      failureCount: campaign.failures.length,
      successes: campaign.successes.slice(),
      failures: campaign.failures.slice(),
      failReason: campaign.status === 'done' ? commonFailReason(campaign) : '',
      pending: campaign.customers.slice(campaign.index, total).map((item) => item.raw),
      dueAt: campaign.dueAt || 0,
      // Tổng thời gian chiến dịch thực sự ở trạng thái đang chạy.
      // Không cộng thời gian người dùng tạm dừng.
      elapsedMs: getCampaignElapsedMs(campaign),
      runtimeSuspendedByProfileClosed: campaign.runtimeSuspendedByProfileClosed === true,
      startedAt: Number(campaign.startedAt) || 0,
      imageCount: campaign.images.length,
      // Gửi trạng thái hiện tại sang giao diện để popup lỗi ảnh luôn tuân theo
      // công tắc BẮT BUỘC GỬI KÈM ẢNH, kể cả khi thay đổi lúc đang chạy.
      requireImage: campaign.requireImage === true,
      pushUnsentOnImageError: campaign.pushUnsentOnImageError === true,
      pushUnsentOnLoginError: campaign.pushUnsentOnLoginError === true,
      lastSendMode: campaign.lastSendMode || '',
      lastSendModeAt: Math.max(0, Number(campaign.lastSendModeAt) || 0),
      lastError: campaign.lastError || '',
      pauseReason: campaign.pauseReason || '',
      liveNote: liveNote && liveNote.id === campaign.id && campaign.status === 'running' ? liveNote : null, // 3.1.8
      networkRecoveryScope: campaign.networkRecoveryScope || '',
      loginReturnStatus: campaign.loginReturnStatus || '',
      loginReturnRetryAt: Math.max(0, Number(campaign.loginReturnRetryAt) || 0),
      loginReturnPending: campaign.pauseReason === 'facebook_session' && !!campaign.loginReturnStatus && !['disabled','done'].includes(campaign.loginReturnStatus),
      imageRetryAt: Math.max(0, Number(campaign.imageRetryAt) || 0),
      imageRetryCount: Math.max(0, Number(campaign.imageRetryCount) || 0),
      imageRetryWaitingForSchedule: campaign.imageRetryWaitingForSchedule === true,
      // 6.1.2: lúc lỗi ảnh chưa đọc được công tắc đẩy khách từ PHP (server chậm/lỗi) → popup ghi ĐANG KIỂM TRA.
      imageSwitchUnconfirmed: campaign.imageSwitchUnconfirmed === true,
      imageRetryMinutes: getImageRetryMinutes(campaign),
      imageRetryDelayMs: getImageRetryDelayMs(campaign),
      scanRuntime: publicScanRuntime,
      ...extra
    };
  }

  function editorState() {
    if (!campaign) return { ok: false, exists: false, error: 'Không tìm thấy chiến dịch đang chạy.' };
    const total = Math.min(campaign.limit, campaign.customers.length);
    return {
      ok: true,
      exists: true,
      campaignId: campaign.id,
      pageId: campaign.pageId || '',
      pageName: campaign.pageName || '',
      // Giữ danh sách gốc cho cấu hình chiến dịch, đồng thời trả riêng danh sách
      // chưa gửi để Bước 1 luôn hiển thị đúng phần còn lại của chiến dịch.
      customers: campaign.customers.map((item) => item.raw),
      pendingCustomers: campaign.customers.slice(campaign.index, total).map((item) => item.raw),
      sendingOrder: campaign.sendingOrder || '',
      imageSendMode: campaign.imageSendMode === 'all' ? 'all' : 'random',
      fromInteraction: '',
      toInteraction: '',
      messageTemplate: campaign.messageTemplate || '',
      minDelay: campaign.minDelay,
      maxDelay: campaign.maxDelay,
      limit: campaign.limit,
      sendPosition: campaign.sendPosition,
      requireImage: campaign.requireImage === true,
      pushUnsentOnImageError: campaign.pushUnsentOnImageError === true,
      pushUnsentOnLoginError: campaign.pushUnsentOnLoginError === true,
      imageRetryMinutes: getImageRetryMinutes(campaign),
      images: campaign.images.map((image) => ({
        name: image.name || 'image.jpg',
        type: image.type || 'image/jpeg',
        dataUrl: image.dataUrl || ''
      }))
    };
  }

  // 2.3.3: Icon follows the real sender like the Tool tray (Mẫu B):
  // sending/scanning = blinking green dot, paused = steady red dot,
  // not started/finished = plain logo. The old "ON" text badge is cleared.
  // Serialize UI writes so a slow update cannot overwrite a later state.
  const ACTION_ICON_TITLE = 'AutoRMKT TâmLAG';
  const ACTION_ICON_SIZES = [16, 32];
  const ACTION_ICON_BLINK_MS = 600;
  let sendingBadgeChain = Promise.resolve();
  let actionIconFrames = null;
  let appliedActionIconFrame = null;
  let appliedActionIconTitle = null;
  let actionIconBadgeCleared = false;
  let actionIconBlinkTimer = 0;
  let actionIconBlinkOn = true;
  function actionIconState() {
    const c = campaign;
    if (c && c.status === 'running' && c.runtimeSuspendedByProfileClosed !== true) return 'send';
    if (scanRuntime && scanRuntime.status === 'scanning') return 'scan';
    if (c && (c.status === 'paused' || c.status === 'running')) return 'pause';
    return 'idle';
  }
  function drawActionIconDot(ctx, w, rgb) {
    // Same geometry as the Tool tray icon: radius 0.2·w, white ring, bottom-left.
    const r = w * 0.2;
    const outer = r + (w >= 24 ? w / 16 : 1);
    const cx = outer + 0.25;
    const cy = w - outer - 0.25;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath(); ctx.arc(cx, cy, outer, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = rgb;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  }
  function makeActionIconCanvas(w) {
    if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(w, w);
    const el = document.createElement('canvas');
    el.width = w; el.height = w;
    return el;
  }
  async function loadActionIconFrames() {
    const frames = { plain: {}, green: {}, red: {} };
    for (const w of ACTION_ICON_SIZES) {
      const res = await fetch(chrome.runtime.getURL(`icon/icon${w}.png`));
      const bmp = await createImageBitmap(await res.blob());
      for (const key of ['plain', 'green', 'red']) {
        const ctx = makeActionIconCanvas(w).getContext('2d');
        ctx.drawImage(bmp, 0, 0, w, w);
        if (key !== 'plain') drawActionIconDot(ctx, w, key === 'green' ? '#22C55E' : '#EF4444');
        frames[key][w] = ctx.getImageData(0, 0, w, w);
      }
    }
    return frames;
  }
  function stopActionIconBlink() {
    if (actionIconBlinkTimer) clearInterval(actionIconBlinkTimer);
    actionIconBlinkTimer = 0;
  }
  function syncSendingBadge() {
    const state = actionIconState();
    const blinking = state === 'send' || state === 'scan';
    if (!blinking) {
      stopActionIconBlink();
      actionIconBlinkOn = true;
    } else if (!actionIconBlinkTimer) {
      actionIconBlinkOn = true;
      actionIconBlinkTimer = setInterval(() => {
        actionIconBlinkOn = !actionIconBlinkOn;
        syncSendingBadge();
      }, ACTION_ICON_BLINK_MS);
    }
    const frame = blinking ? (actionIconBlinkOn ? 'green' : 'plain') : (state === 'pause' ? 'red' : 'plain');
    const title = ACTION_ICON_TITLE + (state === 'send' ? ' · Đang gửi' : state === 'scan' ? ' · Đang quét' : state === 'pause' ? ' · Đang tạm dừng' : '');
    sendingBadgeChain = sendingBadgeChain.then(async () => {
      if (!chrome.action || typeof chrome.action.setIcon !== 'function') return;
      if (!actionIconBadgeCleared && typeof chrome.action.setBadgeText === 'function') {
        await chrome.action.setBadgeText({ text: '' });
        actionIconBadgeCleared = true;
      }
      if (appliedActionIconTitle !== title && typeof chrome.action.setTitle === 'function') {
        await chrome.action.setTitle({ title });
        appliedActionIconTitle = title;
      }
      if (appliedActionIconFrame === frame) return;
      if (!actionIconFrames) actionIconFrames = await loadActionIconFrames();
      await chrome.action.setIcon({ imageData: actionIconFrames[frame] });
      appliedActionIconFrame = frame;
    }).catch(() => {
      // Icon failures must never interrupt sending or saving campaign data.
      appliedActionIconFrame = null;
      appliedActionIconTitle = null;
    });
    return sendingBadgeChain;
  }
  /* Dấu "đã ra lệnh gửi cho khách X": ghi ngay trước lệnh gửi đầu tiên tới Facebook, mất khi khách đó đã có kết quả (ghi cùng lúc với kết quả)
   * hoặc Facebook từ chối mà khách chưa nhận gì. Còn dấu thì không gửi lại, không trả về KHO: tính KHÁCH LỖI kèm lý do. Khóa riêng, rất nhỏ. */
  const SEND_MARK_KEY = 'armkt_send_mark_v1';
  function saveSendMark(active, mark) {
    active.sendMark = mark;
    if (campaign !== active) return Promise.resolve();
    saveChain = saveChain.catch(() => {}).then(() => chrome.storage.local.set({ [SEND_MARK_KEY]: mark })).catch(() => {});
    return saveChain;
  }
  /* 3.2.3: sổ khách đã gửi của từng PAGE ở máy này. Quét lại PAGE thì demo_date_filter.js bỏ khách đã gửi mà chưa nhắn lại, để không gửi lần hai.
   * Khóa riêng, chỉ giữ 5.000 lượt mới nhất. Chỉ ghi để lọc danh sách quét, không đụng vị trí gửi / hạn mức / biên nhận. */
  const SENT_BOOK_KEY = 'armkt_demo_sent_v1', SENT_BOOK_MAX = 5000;
  let sentBookChain = Promise.resolve();
  function rememberSent(active, rows) {
    const page = String(active && active.pageId || '').replace(/\D+/g, '');
    if (!page) return;
    sentBookChain = sentBookChain.then(async () => {
      const book = (await chrome.storage.local.get(SENT_BOOK_KEY))[SENT_BOOK_KEY] || { v: 1, pages: {} };
      const own = book.pages[page] = book.pages[page] || {};
      for (const [uid, at] of rows) if (uid && at > 0) own[uid] = at;
      const all = Object.entries(book.pages).flatMap(([id, list]) => Object.entries(list).map(([uid, at]) => [at, id, uid]));
      if (all.length > SENT_BOOK_MAX) for (const [, id, uid] of all.sort((a, b) => a[0] - b[0]).slice(0, all.length - SENT_BOOK_MAX)) delete book.pages[id][uid];
      await chrome.storage.local.set({ [SENT_BOOK_KEY]: book });
    }).catch(() => {});
  }
  // Trả true = khách đang gửi dở đã được chốt vào Lỗi (vị trí gửi sang khách kế).
  function settleMarkedCustomer(active) {
    const mark = active.sendMark, index = Number(active.index) || 0, item = mark && Array.isArray(active.customers) ? active.customers[index] : null;
    active.sendMark = null;
    if (item && item.dqMasked === true && mark.id === active.id && mark.index === index) Object.assign(item, mark.item); // bản lưu còn giấu UID của khách này
    if (!item || mark.id !== active.id || mark.uid !== String(item.uid)) return false;
    try { if (ArmktCommerce.demoQueue) ArmktCommerce.demoQueue.processed(active, item); } catch (_) {}
    const at = now(), line = appendSendTimestamp(item.raw, at);
    rememberSent(active, [[String(item.uid), at]]);
    if (!Array.isArray(active.failures)) active.failures = [];
    if (!Array.isArray(active.failureDetails)) active.failureDetails = [];
    active.failures.push(line);
    active.failureDetails.push({ event_id: `${active.id}_${index}_${item.uid}`, customer: item.raw, result_line: line, uid: item.uid, name: item.name || '', interaction: item.date || '',
      error: mark.got ? 'Khách đã nhận ' + mark.got + ' nhưng chưa nhận phần còn lại. Không gửi lại để tránh trùng.' : 'Chưa rõ khách đã nhận tin hay chưa. Không gửi lại để tránh trùng.',
      failed_ts: at, failed_at: formatAlertDateTime(at) });
    active.index = index + 1; active.processing = false;
    return true;
  }
  function persistCampaign(requireSuccess = false) {
    syncSendingBadge();
    ArmktCommerce.syncActivity();
    if (campaign) {
      if (browserSessionId) campaign.runtimeBrowserSessionId = browserSessionId;
      if (
        campaign.status === 'running' &&
        campaign.runtimeSuspendedByProfileClosed !== true &&
        Number(campaign.runStartedAt) > 0
      ) {
        campaign.runtimeCheckpointAt = now();
      }
    }

    const snapshot = campaign ? cloneSerializable(campaign) : null;
    saveChain = saveChain
      .catch(() => {})
      .then(() => {
        const values = { [STORAGE_KEY]: snapshot, [SEND_MARK_KEY]: snapshot && snapshot.sendMark || null };
        if (snapshot && snapshot.queueGrants && Object.keys(snapshot.queueGrants).length) {
          values['armkt_queue_report_v1_' + snapshot.id] = {page_id:snapshot.pageId, ...queueAccountingReport(snapshot)};
        }
        return chrome.storage.local.set(values);
      });
    if (!requireSuccess) saveChain = saveChain.catch(() => {});
    return saveChain;
  }

  function clearNativeTimer() {
    if (nativeTimer) {
      try { clearTimeout(nativeTimer); } catch (_) {}
      nativeTimer = null;
    }
  }

  function clearAlarm() {
    try { chrome.alarms.clear(ALARM_NAME); } catch (_) {}
  }

  // v2.2.7: Một lượt phục hồi cho mỗi chiến dịch; thao tác DỪNG luôn có ưu tiên.
  let networkRecoveryInFlight = null;
  function networkRecoveryGeneration(activeCampaign) {
    return Math.max(0, Number(activeCampaign && activeCampaign.networkRecoveryGeneration) || 0);
  }
  function invalidateNetworkRecovery(activeCampaign) {
    if (!activeCampaign) return;
    activeCampaign.networkRecoveryGeneration = networkRecoveryGeneration(activeCampaign) + 1;
    activeCampaign.networkRecoveryScope = '';
    if (activeCampaign.status === 'paused' && activeCampaign.pauseReason === 'network_error') {
      activeCampaign.pauseReason = 'manual';
      activeCampaign.dueAt = 0;
    }
    clearNetworkRetryAlarm();
  }
  function isCurrentNetworkPause(activeCampaign, generation) {
    return campaign === activeCampaign && activeCampaign.status === 'paused' &&
      activeCampaign.pauseReason === 'network_error' && networkRecoveryGeneration(activeCampaign) === generation;
  }
  function isCurrentCampaignControl(activeCampaign, generation) {
    return campaign === activeCampaign && networkRecoveryGeneration(activeCampaign) === generation;
  }

  function clearNetworkRetryAlarm() {
    try { chrome.alarms.clear(AUTORMKT_NETWORK_RETRY_ALARM_NAME); } catch (_) {}
  }

  // Chỉ nhận các lỗi vận chuyển mạng do fetch ném ra. HTTP 4xx/5xx vẫn được
  // xử lý theo luồng lỗi Facebook cũ, tránh biến lỗi nghiệp vụ thành mất mạng.
  function isLikelyNetworkTransportError(error) {
    if (!error) return false;
    const name = cleanText(error.name, 100).toLowerCase();
    const message = cleanText(error.message || error, 1000).toLowerCase();
    if (name === 'aborterror') return false;
    if (name === 'typeerror' && /failed to fetch|fetch failed|networkerror|network error|load failed|internet disconnected|name not resolved/.test(message)) return true;
    return /err_internet_disconnected|err_network_changed|err_name_not_resolved|err_connection_closed|err_connection_reset|err_connection_timed_out|err_address_unreachable/.test(message);
  }

  async function hasUsableFacebookNetwork() {
    try {
      if (typeof navigator !== 'undefined' && navigator && navigator.onLine === false) return false;
    } catch (_) {}

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);
    try {
      // Chỉ cần fetch nhận được Response là đường mạng đã hoạt động; mã HTTP không
      // quan trọng vì request thử này không dùng để xác định đăng nhập Facebook.
      await fetch(`${AUTORMKT_NETWORK_PROBE_URL}?armkt_net=${Date.now()}`, {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        signal: controller.signal
      });
      return true;
    } catch (_) {
      return false;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  // Facebook lỗi liên tục: 30 giây, 1, 2, 4, 8 rồi 15 phút mỗi lần thử (mỗi lần thử chỉ mất tối đa 1 khách).
  function facebookDownRetryMs(activeCampaign) {
    const count = Number(activeCampaign && activeCampaign.facebookDownCount) || 0;
    return count >= 3 ? Math.min(900000, 30000 * Math.pow(2, count - 3)) : 0;
  }
  function scheduleNetworkRetry(activeCampaign) {
    if (!campaign || campaign !== activeCampaign) return;
    if (activeCampaign.status !== 'paused' || activeCampaign.pauseReason !== 'network_error') return;

    clearNativeTimer();
    clearAlarm();
    const retryDelayMs = Math.max(facebookDownRetryMs(activeCampaign), maintenanceRetryMs());
    const retryAt = now() + retryDelayMs;
    activeCampaign.dueAt = retryAt;
    persistCampaign().catch(() => {});

    const generation = networkRecoveryGeneration(activeCampaign);
    nativeTimer = setTimeout(() => {
      nativeTimer = null;
      if (isCurrentNetworkPause(activeCampaign, generation)) attemptNetworkRecovery('native_timer').catch(() => {});
    }, retryDelayMs);

    try {
      chrome.alarms.create(AUTORMKT_NETWORK_RETRY_ALARM_NAME, {
        delayInMinutes: Math.max(AUTORMKT_NETWORK_RETRY_INTERVAL_MINUTES, retryDelayMs / 60000)
      });
    } catch (_) {}
  }

  async function pauseForNetworkError(activeCampaign, reason, item, scope = 'facebook') {
    if (!campaign || campaign !== activeCampaign) return;
    clearNativeTimer();
    clearAlarm();
    if (Number(activeCampaign.runStartedAt) > 0) {
      activeCampaign.elapsedMs = Math.max(0, Number(activeCampaign.elapsedMs) || 0) +
        Math.max(0, now() - Number(activeCampaign.runStartedAt));
      activeCampaign.runStartedAt = 0;
    }

    activeCampaign.status = 'paused';
    activeCampaign.processing = false;
    activeCampaign.pauseReason = 'network_error';
    activeCampaign.networkRecoveryScope = scope;
    activeCampaign.networkRecoveryGeneration = networkRecoveryGeneration(activeCampaign) + 1;
    const generation = networkRecoveryGeneration(activeCampaign);
    activeCampaign.lastError = cleanText(reason || 'Mất kết nối Internet.', 2000);
    activeCampaign.networkPausedAt = now();
    activeCampaign.dueAt = now() + maintenanceRetryMs();
    await persistCampaign();

    if (!isCurrentNetworkPause(activeCampaign, generation)) return;
    scheduleNetworkRetry(activeCampaign);
    sendEvent('network_error_paused', {
      alertMessage: activeCampaign.lastError,
      customer: item && item.raw ? item.raw : ''
    });
    sendAutoRMKTStatusHeartbeat('network_error').catch(() => {});

    /*
     * Mọi trường hợp addon TỰ TẠM DỪNG VÌ LỖI đều phải chốt ngay toàn bộ
     * khách lỗi đã phát sinh trước đó lên PHP nếu đủ 3 điều kiện an toàn.
     * Riêng khi mất mạng, gói được đưa vào outbox ngay và lần gửi PHP đầu tiên
     * cũng được kích hoạt ngay; nếu chưa gửi được thì alarm sẽ tự thử lại sau.
     * Khách hiện tại gây mất mạng vẫn được giữ nguyên, không tính là khách lỗi.
     */
    try {
      await syncFailedCustomersIfEligible(activeCampaign, 'automatic_error_pause_network');
    } catch (_) {}

    if (!isCurrentNetworkPause(activeCampaign, generation)) return;
    try {
      const iconUrl = chrome.runtime.getURL('icon/icon.png');
      const profileName = await getAutoRMKTProfileName();
      if (!isCurrentNetworkPause(activeCampaign, generation)) return;
      const pauseMessage = activeCampaign.lastError || 'Đã tạm dừng và giữ nguyên khách hiện tại. Tiện ích sẽ tự kiểm tra lại kết nối để chạy tiếp.';

      // Thêm tên hồ sơ Chrome ở đầu thông báo mất mạng để nhận biết chính xác
      // hồ sơ nào đang tạm dừng, ví dụ: "RMKT 5 - Đã tạm dừng...".
      Promise.resolve(chrome.notifications.create(`armkt_network_pause_${Date.now()}`, {
        type: 'basic',
        iconUrl,
        title: scope === 'profile_product' ? 'AutoRMKT TâmLAG - CHỜ KẾT NỐI SERVER' : 'AutoRMKT TâmLAG - MẤT MẠNG',
        message: profileName ? `${profileName} - ${pauseMessage}` : pauseMessage,
        priority: 2
      })).catch(() => {});
    } catch (_) {}
  }

  function attemptNetworkRecovery(source = 'manual') {
    const activeCampaign = campaign;
    if (!activeCampaign || activeCampaign.status !== 'paused' || activeCampaign.pauseReason !== 'network_error') return Promise.resolve(false);
    const generation = networkRecoveryGeneration(activeCampaign);
    if (networkRecoveryInFlight && networkRecoveryInFlight.campaign === activeCampaign && networkRecoveryInFlight.generation === generation) return networkRecoveryInFlight.promise;
    // STATUS/keepalive/alarm không tạo một loạt request trước hạn 15 giây.
    if (source !== 'restore' && Number(activeCampaign.dueAt) > now()) return Promise.resolve(false);
    const flight = { campaign: activeCampaign, generation, promise: null };
    networkRecoveryInFlight = flight;
    flight.promise = Promise.resolve().then(async () => {
      if (!isCurrentNetworkPause(activeCampaign, generation)) return false;
      if (activeCampaign.networkRecoveryScope !== 'profile_product') {
        const online = await hasUsableFacebookNetwork();
        if (!isCurrentNetworkPause(activeCampaign, generation)) return false;
        if (!online) { scheduleNetworkRetry(activeCampaign); return false; }
      }

      // Có Internet chưa đủ: phải nhận được xác nhận của đúng SERVER/PAGE/sản phẩm.
      try {
        await ensureProfileProductAllowed(activeCampaign.pageId, true);
      } catch (error) {
        if (!isCurrentNetworkPause(activeCampaign, generation)) return false;
        if (!isRecoverableProfileProductError(error)) {
          await holdForProfileProduct(activeCampaign, error);
          return false;
        }
        activeCampaign.networkRecoveryScope = 'profile_product';
        activeCampaign.lastError = profileProductConnectionMessage(error);
        scheduleNetworkRetry(activeCampaign);
        await persistCampaign();
        if (isCurrentNetworkPause(activeCampaign, generation)) sendEvent('network_error_paused', { alertMessage: activeCampaign.lastError });
        return false;
      }
      if (!isCurrentNetworkPause(activeCampaign, generation)) return false;
      // Dữ liệu cũ bị lỗi/thiếu ảnh không được tự chạy vượt qua kiểm tra START.
      activeCampaign.images = normalizeCampaignImages(activeCampaign.images);
      if (!String(activeCampaign.messageTemplate || '').trim() || (activeCampaign.requireImage && activeCampaign.images.length === 0 && !activeCampaign.video)) {
        await holdForProfileProduct(activeCampaign, new Error(!String(activeCampaign.messageTemplate || '').trim()
          ? 'Chưa có nội dung tin nhắn. Hãy bổ sung trước khi tiếp tục.'
          : 'Đang bật BẮT BUỘC GỬI KÈM ẢNH nhưng chưa có ảnh hợp lệ. Hãy chọn ảnh trước khi tiếp tục.'));
        return false;
      }

      clearNativeTimer();
      clearAlarm();
      clearNetworkRetryAlarm();
      const resumeAt = now();
      activeCampaign.status = 'running';
      activeCampaign.processing = false;
      activeCampaign.pauseReason = '';
      activeCampaign.lastError = '';
      activeCampaign.networkRecoveryScope = '';
      activeCampaign.networkPausedAt = 0;
      activeCampaign.dueAt = 0;
      activeCampaign.startedAt = Number(activeCampaign.startedAt) || resumeAt;
      activeCampaign.runStartedAt = (activeCampaign.runtimeSuspendedByProfileClosed === true || profileWindowKnownOpen === false) ? 0 : resumeAt;
      if (profileWindowKnownOpen === false) {
        activeCampaign.runtimeSuspendedByProfileClosed = true;
        activeCampaign.runtimeSuspendedAt = resumeAt;
        activeCampaign.runtimeSuspendReason = 'profile_closed';
        activeCampaign.runtimeSuspendedDelayMs = 0;
      }
      await persistCampaign();
      if (!isCurrentCampaignControl(activeCampaign, generation) || activeCampaign.status !== 'running') return false;
      sendEvent('network_recovered', { recoverySource: source });
      sendAutoRMKTStatusHeartbeat('network_recovered').catch(() => {});
      await ensureDailyScheduleLoaded();
      if (!isCurrentCampaignControl(activeCampaign, generation) || activeCampaign.status !== 'running') return false;
      await evaluateDailySchedule('network_recovered');
      if (isCurrentCampaignControl(activeCampaign, generation) && activeCampaign.status === 'running' && !activeCampaign.processing) scheduleNext(0);
      return true;
    }).finally(() => { if (networkRecoveryInFlight === flight) networkRecoveryInFlight = null; });
    return flight.promise;
  }

  function markTabNonDiscardable(tabId) {
    if (!Number.isInteger(tabId)) return;
    try {
      chrome.tabs.update(tabId, { autoDiscardable: false }, () => {
        try { void chrome.runtime.lastError; } catch (_) {}
      });
    } catch (_) {}
  }

  // BẢN SỬA 2026-10-12: Cho phép phát event tới đúng tab bằng snapshot state đã chụp trước
  // khi campaign bị xóa. Cơ chế này dùng cho FACEBOOK GIỚI HẠN TẦN SUẤT để bảo đảm
  // campaign PAGE lỗi đã được xóa/lưu sạch hoàn toàn rồi giao diện mới tự GỬI RANDOM PAGE khác.
  // 2.9.2: lưu THÔNG BÁO DỪNG gần nhất (lý do, giờ dừng, số khách đã trả) để PHẦN 1 hiện khung báo,
  // vì sau khi trả khách campaign bị xóa nên trạng thái chiến dịch không còn giữ lý do dừng.
  const AUTORMKT_STOP_NOTICE_KEY = 'armkt_stop_notice_v1';
  function saveAutoRMKTStopNotice(type, state) {
    let kind = type === 'image_error_customers_returned' ? 'image_error' : (type === 'facebook_session_customers_returned' ? 'login' : '');
    if (!kind) return;
    const s = state && typeof state === 'object' ? state : {};
    const message = cleanText(s.lastError || s.alertMessage || '', 500);
    if (kind === 'login' && /check\s*-?\s*point/i.test(message + ' ' + String(s.pauseReason || ''))) kind = 'checkpoint';
    const notice = {
      v: 1, kind, at: now(), message,
      returnedCount: Math.max(0, Number(s.returnedCount) || 0),
      campaignId: cleanText(s.campaignId || '', 180),
      pageName: cleanText(s.pageName || '', 300),
      retryMinutes: Math.max(0, Number(s.imageRetryMinutes) || 0)
    };
    try { Promise.resolve(chrome.storage.local.set({ [AUTORMKT_STOP_NOTICE_KEY]: notice })).catch(() => {}); } catch (_) {}
  }

  function sendEventToTab(tabId, type, state) {
    try { saveAutoRMKTStopNotice(type, state); } catch (_) {}
    if (!Number.isInteger(tabId)) return;
    const message = {
      action: ACTION_EVENT,
      eventType: type,
      state: state && typeof state === 'object' ? state : {}
    };
    try {
      chrome.tabs.sendMessage(tabId, message, () => {
        try { void chrome.runtime.lastError; } catch (_) {}
      });
    } catch (_) {}
  }

  function sendEvent(type, extra = {}) {
    if (!campaign || !Number.isInteger(campaign.tabId)) return;
    sendEventToTab(campaign.tabId, type, publicState(extra));
  }

  /* 3.1.8: báo cho giao diện việc lượt gửi đang chờ (thử lại ảnh / video, máy chủ chưa trả lời). CHỈ để hiển thị: không lưu, không gửi lên máy chủ,
   * không đổi trạng thái / nhịp thử lại của chiến dịch. text rỗng = hết chờ. */
  function setLiveNote(active, pill, text, until) {
    if (!text && (!liveNote || liveNote.id !== active.id)) return;
    liveNote = text ? { id: active.id, pill, text, until: until || 0 } : null;
    if (campaign === active) sendEvent('live_note');
  }
  // Quá 5 giây máy chủ chưa trả lời thì báo; có trả lời (hoặc báo lỗi) là câu tự mất. run(alive): gọi alive() khi vừa có trả lời từng phần.
  async function noteServerWait(active, run) {
    let timer = 0;
    const clear = () => { clearTimeout(timer); setLiveNote(active, '', ''); };
    const alive = () => { clear(); timer = setTimeout(() => setLiveNote(active, 'MẤT KẾT NỐI', 'Mất kết nối máy chủ, đang chờ…'), 5000); };
    alive();
    try { return await run(alive); } finally { clear(); }
  }

  function scheduleNext(delayMs) {
    if (!campaign || campaign.status !== 'running') return;
    if (campaign.runtimeSuspendedByProfileClosed === true) {
      campaign.runtimeSuspendedDelayMs = Math.min(Math.max(0, Number(delayMs) || 0), MAX_DELAY_MS);
      campaign.dueAt = 0;
      persistCampaign();
      return;
    }

    clearNativeTimer();
    clearAlarm();

    const delay = Math.min(Math.max(0, Number(delayMs) || 0), MAX_DELAY_MS);
    campaign.dueAt = now() + delay;
    persistCampaign();
    sendEvent('scheduled', { delayMs: delay });

    nativeTimer = setTimeout(() => {
      nativeTimer = null;
      runNext().catch(() => {});
    }, delay);

    try {
      chrome.alarms.create(ALARM_NAME, { when: campaign.dueAt });
    } catch (_) {}

    markTabNonDiscardable(campaign.tabId);
  }


  function armImageRetryWake(activeCampaign, wakeAt, eventType = 'image_retry_scheduled') {
    if (!campaign || campaign !== activeCampaign) return false;
    if (activeCampaign.status !== 'paused' || activeCampaign.pauseReason !== 'image_error') return false;

    clearNativeTimer();
    clearAlarm();

    const target = Math.max(now() + 1000, Number(wakeAt) || now() + 1000);
    const delay = Math.min(Math.max(1000, target - now()), MAX_DELAY_MS);
    const actualWakeAt = now() + delay;
    const changed = Math.abs((Number(activeCampaign.dueAt) || 0) - actualWakeAt) > 1000;
    activeCampaign.dueAt = actualWakeAt;
    persistCampaign();

    if (changed) {
      sendEvent(eventType, {
        delayMs: delay,
        imageRetryAt: Math.max(0, Number(activeCampaign.imageRetryAt) || 0),
        imageRetryCount: Math.max(0, Number(activeCampaign.imageRetryCount) || 0),
        imageRetryWaitingForSchedule: activeCampaign.imageRetryWaitingForSchedule === true
      });
    }

    nativeTimer = setTimeout(() => {
      nativeTimer = null;
      attemptImageErrorRetry('native_timer').catch(() => {});
    }, delay);

    try {
      chrome.alarms.create(ALARM_NAME, { when: actualWakeAt });
    } catch (_) {}

    markTabNonDiscardable(activeCampaign.tabId);
    return true;
  }

  async function showImageRetryNotification(activeCampaign) {
    try {
      const iconUrl = chrome.runtime.getURL('icon/icon.png');
      const retryMinutes = getImageRetryMinutes(activeCampaign);
      const profileName = await getAutoRMKTProfileName();
      const retryMessage = `Đã đủ ${retryMinutes} phút, tiện ích đang thử gửi lại ảnh / video cho đúng khách bị lỗi.`;

      // Thêm tên hồ sơ Chrome ở đầu thông báo THỬ LẠI GỬI ẢNH để nhận biết
      // chính xác hồ sơ nào đang thử lại, ví dụ: "RMKT 5 - Đã đủ 180 phút...".
      Promise.resolve(chrome.notifications.create(`armkt_image_retry_${Date.now()}`, {
        type: 'basic',
        iconUrl,
        title: 'AutoRMKT TâmLAG - THỬ LẠI GỬI ẢNH / VIDEO',
        message: profileName ? `${profileName} - ${retryMessage}` : retryMessage,
        priority: 2
      })).catch(() => {});
    } catch (_) {}
  }

  // v2.1.0: mọi nhánh LỖI ẢNH dùng chung đúng một Promise trả khách cho cùng campaign.
  // QUAN TRỌNG: phải gán khóa Promise NGAY LẬP TỨC trước await đầu tiên. v2.0.9 gán
  // khóa sau await persistCampaign(), tạo cửa sổ race để caller thứ hai lọt vào và
  // sinh thêm upload_id. Bản này đóng hoàn toàn cửa sổ đó.
  async function returnImageErrorPendingCustomersOnce(activeCampaign) {
    if (!activeCampaign || campaign !== activeCampaign) {
      throw new Error('Chiến dịch LỖI ẢNH không còn tồn tại để trả khách về server.');
    }

    const campaignId = cleanText(activeCampaign.id, 120);
    if (String(activeCampaign.imageReturnStatus || '').toLowerCase() === 'done' && activeCampaign.imageReturnReceiptVerified === true) {
      return {
        ok: true,
        returnedCount: Math.max(0, Number(activeCampaign.imageReturnCount) || 0),
        pendingCount: Math.max(0, Number(activeCampaign.imageReturnCount) || 0),
        alreadyDone: true,
        finalResult: {ok:true, completed:true, upload_id:activeCampaign.imageReturnUploadId}
      };
    }

    if (imageErrorReturnInFlight && imageErrorReturnInFlightCampaignId === campaignId) {
      return imageErrorReturnInFlight;
    }

    // Tạo toàn bộ lượt đẩy trong một Promise và đăng ký khóa ĐỒNG BỘ trước khi
    // Promise có cơ hội chạy tới await đầu tiên. Mọi trigger sau đó sẽ nhận lại
    // chính Promise này, không thể tạo lượt customer_queue_push thứ hai.
    const pushPromise = (async () => {
      activeCampaign.imageReturnStatus = 'pushing';
      activeCampaign.imageReturnStartedAt = now();
      activeCampaign.imageReturnError = '';
      await persistCampaign();
      if (!campaign || campaign !== activeCampaign) {
        throw new Error('Chiến dịch LỖI ẢNH đã thay đổi trước khi đẩy khách lên server.');
      }
      return await returnPendingCustomersToServer(activeCampaign, 'image_error');
    })();

    imageErrorReturnInFlight = pushPromise;
    imageErrorReturnInFlightCampaignId = campaignId;
    try {
      return await pushPromise;
    } finally {
      if (imageErrorReturnInFlight === pushPromise) {
        imageErrorReturnInFlight = null;
        imageErrorReturnInFlightCampaignId = '';
      }
    }
  }

  // VERSION 2.5.1: giữ nguyên pending và chỉ retry bàn giao, không đóng/gửi tiếp khi chưa bàn giao xong.
  // 6.9.1: đổi lỗi kỹ thuật của server/mạng thành câu tiếng Việt dễ hiểu.
  function imageReturnErrorText(error) {
    const code = String(error && error.armktCode || '');
    const status = Number(error && error.armktHttpStatus) || 0;
    let text = String(error && error.message ? error.message : (error || '')).replace(/\s+/g, ' ').trim();
    if (code === 'RETURN_ACCOUNTING_CONFLICT' || /RETURN_ACCOUNTING_CONFLICT/.test(text)) {
      return 'Server không nhận lại khách vì khách đã được ghi cho lượt gửi khác của hồ sơ này.';
    }
    if (error && error.name === 'AbortError') return 'Server không trả lời kịp (quá 20 giây).';
    if (/failed to fetch|networkerror|network error|load failed/i.test(text)) return 'Mất kết nối tới server.';
    if (status === 503 || /^HTTP 503$/.test(text)) return 'Server đang bảo trì hoặc tạm quá tải.';
    if (status >= 500 || /^HTTP 5\d\d$/.test(text)) return 'Server đang gặp lỗi (mã ' + (status || text.slice(5)) + ').';
    text = text.replace(/^[A-Z][A-Z0-9_]{3,}:\s*/, '');
    return text || 'Chưa xác nhận lưu chiến dịch.';
  }
  function imageReturnRejectedForGood(error) {
    const status = Number(error && error.armktHttpStatus) || 0;
    return status >= 400 && status < 500 && status !== 408 && status !== 429;
  }
  function holdImageErrorForReturn(activeCampaign, error) {
    if (!campaign || campaign !== activeCampaign) return false;
    activeCampaign.__imageCloseCheckpointSaved = false;
    const reasonText = imageReturnErrorText(error);
    if (imageReturnRejectedForGood(error)) {
      // 6.9.1: server từ chối hẳn thì thử lại mỗi phút cũng vô ích. Giữ khách trong chiến dịch đã lưu
      // để đối soát (mở lại hồ sơ sẽ tự thử trả lại) và cho phép ĐÓNG HỒ SƠ theo cài đặt sản phẩm.
      activeCampaign.imageReturnUnresolved = true;
      activeCampaign.lastError = cleanText('Server không nhận lại khách chưa gửi: ' + reasonText +
        ' Khách vẫn được giữ trong hồ sơ để đối soát.', 2000);
      sendEvent('image_error_paused', {alertMessage:activeCampaign.lastError, serverReturnFailed:true});
      armImageRetryWake(activeCampaign, now() + 10 * 60000, 'image_return_retry_scheduled');
      closeProfileAfterUnresolvedImageReturn(activeCampaign).catch(() => {});
      return false;
    }
    activeCampaign.lastError = cleanText('Chưa trả được khách chưa gửi về server: ' + reasonText +
      ' Hồ sơ được giữ mở và tự thử lại sau 1 phút.', 2000);
    sendEvent('image_error_paused', {alertMessage:activeCampaign.lastError, serverReturnFailed:true});
    armImageRetryWake(activeCampaign, now() + 60000, 'image_return_retry_scheduled');
    return false;
  }
  async function closeProfileAfterUnresolvedImageReturn(activeCampaign) {
    if (!campaign || campaign !== activeCampaign || activeCampaign.__unresolvedCloseRequested === true) return;
    try { await persistCampaign(true); } catch (_) { return; }
    if (campaign !== activeCampaign) return;
    activeCampaign.__imageCloseCheckpointSaved = true;
    activeCampaign.__unresolvedCloseRequested = true;
    try { await closeProfileAfterImageError(activeCampaign, 'image_return_rejected'); } catch (_) {}
  }

  async function saveImageErrorCheckpoint(activeCampaign) {
    activeCampaign.__imageCloseCheckpointSaved = false;
    try {
      await persistCampaign(true);
      if (campaign !== activeCampaign) return false;
      activeCampaign.__imageCloseCheckpointSaved = true;
      return true;
    } catch (error) {
      return holdImageErrorForReturn(activeCampaign, error);
    }
  }

  async function finishImageErrorReturn(activeCampaign, returnResult, trigger) {
    if (!campaign || campaign !== activeCampaign) return false;
    if (returnResult) {
      const receipt = returnResult.finalResult;
      if (!receipt || receipt.completed !== true || !receipt.upload_id) {
        return holdImageErrorForReturn(activeCampaign, new Error('Server chưa xác nhận hoàn tất bàn giao.'));
      }
      activeCampaign.imageReturnStatus = 'done';
      activeCampaign.imageReturnError = '';
      activeCampaign.imageReturnCompletedAt = now();
      activeCampaign.imageReturnCount = Math.max(0, Number(returnResult.returnedCount) || 0);
      activeCampaign.imageReturnUploadId = cleanText(receipt.upload_id, 180);
      activeCampaign.imageReturnReceiptVerified = true;
    }
    if (activeCampaign.imageReturnReceiptVerified !== true) {
      activeCampaign.imageReturnStatus = 'failed';
      return holdImageErrorForReturn(activeCampaign, new Error('Thiếu biên nhận bàn giao đã xác minh.'));
    }
    if (!(await saveImageErrorCheckpoint(activeCampaign))) return false;
    sendEvent('image_error_customers_returned', {
      returnedCount:activeCampaign.imageReturnCount, alertMessage:activeCampaign.lastError,
      imageReturnTrigger:cleanText(trigger, 100)
    });
    campaign = null;
    clearNativeTimer(); clearAlarm(); clearNetworkRetryAlarm();
    try { await persistCampaign(true); }
    catch (error) {
      if (!campaign) campaign = activeCampaign;
      return holdImageErrorForReturn(activeCampaign, error);
    }
    try {
      const profileName = await getAutoRMKTProfileName();
      const detail = `Đã đẩy ${activeCampaign.imageReturnCount} khách chưa gửi lên server`;
      await Promise.resolve(chrome.notifications.create(`armkt_image_error_pause_${Date.now()}`, {
        type:'basic', iconUrl:chrome.runtime.getURL('icon/icon.png'),
        title:'AutoRMKT TâmLAG - LỖI GỬI ẢNH / VIDEO',
        message:profileName ? `${profileName} - ${detail}` : detail, priority:2
      })).catch(() => {});
    } catch (_) {}
    try { await closeProfileAfterImageError(activeCampaign, 'image_error_push_done'); } catch (_) {}
    return true;
  }

  async function attemptImageErrorRetry(trigger) {
    const activeCampaign = campaign;
    if (!activeCampaign || activeCampaign.status !== 'paused' || activeCampaign.pauseReason !== 'image_error') {
      return false;
    }

    // BẢN SỬA 2026-09-17: campaign LỖI ẢNH cũ/đang chờ cũng phải áp ngay
    // switch đẩy khách từ PHP. ACTION_STATUS, F5/mở lại addon và alarm retry đều
    // đi qua đây nên không còn trường hợp chỉ chạy được ở đúng khoảnh khắc lỗi.
    try { await refreshPhpProductRuntimeSettings(`image_error_retry_${cleanText(trigger, 80)}`); } catch (_) {}
    if (!campaign || campaign !== activeCampaign) return false;

    // v2.0.9: DONE là trạng thái cuối; PUSHING nghĩa là nhánh khác đang đẩy.
    // Tuyệt đối không tạo lượt push mới trong hai trạng thái này.
    let imageReturnStatusNow = String(activeCampaign.imageReturnStatus || '').toLowerCase();
    if (imageReturnStatusNow === 'done' && activeCampaign.imageReturnReceiptVerified === true) return finishImageErrorReturn(activeCampaign, null, trigger);
    if (imageReturnStatusNow === 'done') activeCampaign.imageReturnStatus = 'failed';
    if (imageReturnStatusNow === 'pushing') {
      const activeCampaignId = cleanText(activeCampaign.id, 120);
      if (imageErrorReturnInFlight && imageErrorReturnInFlightCampaignId === activeCampaignId) return false;

      // Không có Promise trong RAM nghĩa là service worker có thể vừa khởi động lại.
      // Trong 90 giây đầu vẫn coi lượt cũ đang xử lý để tránh đẩy trùng; chỉ sau
      // thời gian này mới cho phép retry như một lượt bị gián đoạn thật sự.
      const pushingStartedAt = Math.max(0, Number(activeCampaign.imageReturnStartedAt) || 0);
      if (pushingStartedAt > 0 && now() - pushingStartedAt < AUTORMKT_IMAGE_RETURN_PUSH_STALE_MS) return false;
      activeCampaign.imageReturnStatus = 'failed';
      activeCampaign.imageReturnError = 'Lượt đẩy LỖI ẢNH trước bị gián đoạn khi service worker dừng; cho phép thử lại sau khóa chống lặp.';
      await persistCampaign();
      imageReturnStatusNow = 'failed';
    }

    if (activeCampaign.pushUnsentOnImageError === true) {
      // v2.1.0: KHÔNG set PUSHING + await persist tại đây. Khóa atomically được
      // tạo bên trong returnImageErrorPendingCustomersOnce() trước mọi await.
      try {
        const returnResult = await returnImageErrorPendingCustomersOnce(activeCampaign);
        if (!campaign || campaign !== activeCampaign) return false;
        return await finishImageErrorReturn(activeCampaign, returnResult, trigger);
      } catch (pushError) {
        if (campaign === activeCampaign) {
          activeCampaign.imageReturnStatus = 'failed';
          activeCampaign.imageReturnError = cleanText(
            pushError && pushError.message ? pushError.message : String(pushError),
            2000
          );
          await persistCampaign();
        }
        return holdImageErrorForReturn(activeCampaign, pushError);
      }
    }

    const retryAt = Math.max(0, Number(activeCampaign.imageRetryAt) || 0);
    if (retryAt > now() + 250) {
      activeCampaign.imageRetryWaitingForSchedule = false;
      return armImageRetryWake(activeCampaign, retryAt, 'image_retry_scheduled');
    }

    await ensureDailyScheduleLoaded();
    const activePeriods = getActiveDailySchedulePeriods(new Date());
    if (activePeriods.length > 0) {
      activeCampaign.imageRetryWaitingForSchedule = true;
      activeCampaign.schedulePausePeriods = activePeriods.slice();
      const nextBoundary = getNextDailyScheduleBoundary(new Date());
      const wakeAt = nextBoundary && nextBoundary.at
        ? nextBoundary.at
        : now() + 60 * 60 * 1000;
      await persistCampaign();
      armImageRetryWake(activeCampaign, wakeAt, 'image_retry_waiting_schedule');
      rearmDailyScheduleAlarm();
      return false;
    }

    clearNativeTimer();
    clearAlarm();
    const resumeTimestamp = now();
    activeCampaign.startedAt = Number(activeCampaign.startedAt) || resumeTimestamp;
    activeCampaign.elapsedMs = Math.max(0, Number(activeCampaign.elapsedMs) || 0);
    activeCampaign.runStartedAt = (activeCampaign.runtimeSuspendedByProfileClosed === true || profileWindowKnownOpen === false) ? 0 : resumeTimestamp;
    if (profileWindowKnownOpen === false) {
      activeCampaign.runtimeSuspendedByProfileClosed = true;
      activeCampaign.runtimeSuspendedAt = resumeTimestamp;
      activeCampaign.runtimeSuspendReason = 'profile_closed';
      activeCampaign.runtimeSuspendedDelayMs = 0;
    }
    activeCampaign.status = 'running';
    activeCampaign.processing = false;
    activeCampaign.pauseReason = '';
    activeCampaign.schedulePausePeriods = [];
    activeCampaign.imageRetryWaitingForSchedule = false;
    activeCampaign.imageErrorOccurredAt = 0;
    activeCampaign.imageSwitchUnconfirmed = false;
    activeCampaign.imageRetryStartedAt = 0;
    activeCampaign.imageRetryAt = 0;
    activeCampaign.dueAt = 0;
    activeCampaign.lastError = '';

    const refreshedConfig = getRequestConfigSnapshot();
    if (refreshedConfig && refreshedConfig.fb_dtsg && refreshedConfig.c_user) {
      activeCampaign.requestConfig = refreshedConfig;
    }

    await persistCampaign();
    sendEvent('image_retry_resumed', {
      automaticImageRetry: true,
      imageRetryTrigger: cleanText(trigger, 100),
      imageRetryCount: Math.max(0, Number(activeCampaign.imageRetryCount) || 0)
    });
    await showImageRetryNotification(activeCampaign);
    scheduleNext(0);
    return true;
  }



  /* =========================================================
   * LỊCH TỰ ĐỘNG TẠM DỪNG / TIẾP TỤC HẰNG NGÀY
   * - Hỗ trợ 2 khoảng độc lập, kể cả khoảng đi qua 00:00.
   * - Chạy trong service worker bằng chrome.alarms.
   * - Chỉ tự tiếp tục khi chính lịch này đã tạm dừng chiến dịch.
   *   Không tự tiếp tục khi người dùng tạm dừng thủ công hoặc Facebook checkpoint.
   * ========================================================= */
  function isValidDailyTime(value) {
    return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(cleanText(value, 5));
  }

  function dailyTimeToMinutes(value) {
    if (!isValidDailyTime(value)) return -1;
    const parts = String(value).split(':');
    return Number(parts[0]) * 60 + Number(parts[1]);
  }

  function normalizeDailyScheduleConfig(value) {
    // Ignore legacy local/remote windows, including an enabled 22:00–06:00 default.
    return { periods: [], updatedAt: Math.max(0, Number(value?.updatedAt) || 0), defaultsVersion: DAILY_SCHEDULE_DEFAULTS_VERSION };
  }

  function validateDailyScheduleConfig(value) {
    return { ok: true, config: normalizeDailyScheduleConfig(value) };
  }

  function getActiveDailySchedulePeriods(dateValue) {
    const date = dateValue instanceof Date ? dateValue : new Date(dateValue || now());
    const currentMinutes = date.getHours() * 60 + date.getMinutes();
    const active = [];
    dailyScheduleConfig.periods.forEach((period, index) => {
      if (!period || !period.enabled) return;
      const pauseMinutes = dailyTimeToMinutes(period.pauseTime);
      const resumeMinutes = dailyTimeToMinutes(period.resumeTime);
      if (pauseMinutes < 0 || resumeMinutes < 0 || pauseMinutes === resumeMinutes) return;
      const inside = pauseMinutes < resumeMinutes
        ? currentMinutes >= pauseMinutes && currentMinutes < resumeMinutes
        : currentMinutes >= pauseMinutes || currentMinutes < resumeMinutes;
      if (inside) active.push(index);
    });
    return active;
  }

  function getNextDailyScheduleBoundary(fromValue) {
    const from = fromValue instanceof Date ? fromValue : new Date(fromValue || now());
    let best = null;
    dailyScheduleConfig.periods.forEach((period, periodIndex) => {
      if (!period || !period.enabled) return;
      [
        { action: 'pause', time: period.pauseTime },
        { action: 'resume', time: period.resumeTime }
      ].forEach((entry) => {
        const minutes = dailyTimeToMinutes(entry.time);
        if (minutes < 0) return;
        for (let dayOffset = 0; dayOffset < 3; dayOffset += 1) {
          const candidate = new Date(
            from.getFullYear(),
            from.getMonth(),
            from.getDate() + dayOffset,
            Math.floor(minutes / 60),
            minutes % 60,
            0,
            0
          );
          const timestamp = candidate.getTime();
          if (timestamp <= from.getTime() + 250) continue;
          if (!best || timestamp < best.at) {
            best = { at: timestamp, action: entry.action, periodIndex };
          }
          break;
        }
      });
    });
    return best;
  }

  function dailySchedulePublicState() {
    return {
      config: cloneSerializable(dailyScheduleConfig),
      activePeriodIndexes: getActiveDailySchedulePeriods(new Date()),
      nextBoundary: getNextDailyScheduleBoundary(new Date())
    };
  }

  async function persistDailyScheduleConfig() {
    try {
      await chrome.storage.local.set({
        [DAILY_SCHEDULE_STORAGE_KEY]: cloneSerializable(dailyScheduleConfig)
      });
    } catch (_) {}
  }

  function rearmDailyScheduleAlarm() {
    try { chrome.alarms.clear(DAILY_SCHEDULE_ALARM_NAME); } catch (_) {}
    const nextBoundary = getNextDailyScheduleBoundary(new Date());
    if (!nextBoundary) return;
    try {
      chrome.alarms.create(DAILY_SCHEDULE_ALARM_NAME, { when: nextBoundary.at });
    } catch (_) {}
  }

  async function showDailyScheduleNotification(action, activePeriods) {
    try {
      const isPause = action === 'pause';
      const periodText = Array.isArray(activePeriods) && activePeriods.length
        ? ` Khoảng: ${activePeriods.map((index) => index + 1).join(', ')}`
        : '';
      const iconUrl = chrome.runtime.getURL('icon/icon.png');
      const profileName = await getAutoRMKTProfileName();
      const notificationMessage = isPause
        ? `Đã tạm dừng gửi tin nhắn theo lịch hằng ngày.${periodText}`
        : 'Đã tiếp tục gửi tin nhắn theo lịch hằng ngày.';

      // Thêm tên hồ sơ Chrome ở đầu thông báo TỰ ĐỘNG TẠM DỪNG/TIẾP TỤC
      // để nhận biết chính xác hồ sơ nào đang chạy, ví dụ: "RMKT 5 - Đã tạm dừng...".
      Promise.resolve(chrome.notifications.create(`armkt_daily_schedule_${action}_${Date.now()}`, {
        type: 'basic',
        iconUrl,
        title: isPause
          ? 'AutoRMKT TâmLAG - TỰ ĐỘNG TẠM DỪNG'
          : 'AutoRMKT TâmLAG - TỰ ĐỘNG TIẾP TỤC',
        message: profileName ? `${profileName} - ${notificationMessage}` : notificationMessage,
        priority: 2
      })).catch(() => {});
    } catch (_) {}
  }

  async function pauseCampaignForDailySchedule(activePeriods, trigger) {
    if (!campaign || campaign.status !== 'running') return false;
    clearNativeTimer();
    clearAlarm();
    if (Number(campaign.runStartedAt) > 0) {
      campaign.elapsedMs = Math.max(0, Number(campaign.elapsedMs) || 0) +
        Math.max(0, now() - Number(campaign.runStartedAt));
      campaign.runStartedAt = 0;
    }
    campaign.status = 'paused';
    campaign.pauseReason = 'schedule';
    campaign.schedulePausePeriods = Array.isArray(activePeriods) ? activePeriods.slice() : [];
    campaign.dueAt = 0;
    campaign.lastError = '';
    await persistCampaign();
    sendEvent('paused', {
      automaticSchedule: true,
      scheduleAction: 'pause',
      scheduleTrigger: cleanText(trigger, 100),
      activeSchedulePeriods: campaign.schedulePausePeriods.slice()
    });
    showDailyScheduleNotification('pause', campaign.schedulePausePeriods);
    return true;
  }

  async function resumeCampaignFromDailySchedule(trigger, options = {}) {
    if (!campaign || campaign.status !== 'paused' || campaign.pauseReason !== 'schedule') return false;
    const resumeTimestamp = now();
    campaign.startedAt = Number(campaign.startedAt) || resumeTimestamp;
    campaign.elapsedMs = Math.max(0, Number(campaign.elapsedMs) || 0);
    campaign.runStartedAt = (campaign.runtimeSuspendedByProfileClosed === true || profileWindowKnownOpen === false) ? 0 : resumeTimestamp;
    if (profileWindowKnownOpen === false) {
      campaign.runtimeSuspendedByProfileClosed = true;
      campaign.runtimeSuspendedAt = resumeTimestamp;
      campaign.runtimeSuspendReason = 'profile_closed';
      campaign.runtimeSuspendedDelayMs = 0;
    }
    campaign.status = 'running';
    campaign.pauseReason = '';
    campaign.schedulePausePeriods = [];
    campaign.lastError = '';
    // Nếu request của khách hiện tại vẫn đang chờ Facebook trả về thì giữ processing=true.
    // runNext cũ sẽ tự tiếp tục sau khi request đó hoàn tất, tránh gửi trùng khách.
    const refreshedConfig = getRequestConfigSnapshot();
    if (refreshedConfig && refreshedConfig.fb_dtsg && refreshedConfig.c_user) {
      campaign.requestConfig = refreshedConfig;
    }
    await persistCampaign();
    sendEvent('resumed', {
      automaticSchedule: true,
      scheduleAction: 'resume',
      scheduleTrigger: cleanText(trigger, 100)
    });
    showDailyScheduleNotification('resume', []);
    if (!campaign.processing && options.deferStart !== true) scheduleNext(0);
    return true;
  }

  async function evaluateDailySchedule(trigger, options = {}) {
    if (!dailyScheduleLoaded) return false;
    if (campaign?.status === 'paused' && campaign.pauseReason === 'schedule') {
      // Removing a schedule never starts a previously stopped campaign by itself.
      campaign.pauseReason = 'manual';campaign.schedulePausePeriods = [];
      await persistCampaign();return false;
    }
    if (campaign?.status === 'paused' && campaign.pauseReason === 'image_error') {
      return attemptImageErrorRetry(`daily_${trigger}`);
    }
    return false;
  }

  function ensureDailyScheduleLoaded() {
    if (dailyScheduleLoaded) return Promise.resolve(dailyScheduleConfig);
    if (dailyScheduleLoadPromise) return dailyScheduleLoadPromise;
    dailyScheduleLoadPromise = (async () => {
      try {
        const stored = await chrome.storage.local.get(DAILY_SCHEDULE_STORAGE_KEY);
        const storedConfig = stored && stored[DAILY_SCHEDULE_STORAGE_KEY];
        dailyScheduleConfig = normalizeDailyScheduleConfig(storedConfig);
        if (true) { // Persist disabled windows even when the old config has the current version.
          try {
            await chrome.storage.local.set({
              [DAILY_SCHEDULE_STORAGE_KEY]: cloneSerializable(dailyScheduleConfig)
            });
          } catch (_) {}
        }
      } catch (_) {
        dailyScheduleConfig = normalizeDailyScheduleConfig(dailyScheduleConfig);
      }
      dailyScheduleLoaded = true;
      rearmDailyScheduleAlarm();
      return dailyScheduleConfig;
    })();
    return dailyScheduleLoadPromise;
  }

  function normalizeCustomer(raw) {
    const line = cleanText(raw, 10000).trim();
    const parts = line.split('|');
    return {
      raw: line,
      uid: cleanText(parts.shift() || '', 100).trim(),
      name: cleanText(parts.shift() || '', 500).trim(),
      date: cleanText(parts.join('|') || '', 500).trim()
    };
  }

  function replaceMessage(template, fullName) {
    return cleanText(template).replace(/\{([^}]+)\}/g, (whole, inside) => {
      const value = String(inside || '');
      if (value === 'full_name') return fullName || '';
      if (value.includes('|')) {
        const choices = value.split('|');
        return choices[Math.floor(Math.random() * choices.length)] || '';
      }
      return whole;
    });
  }

  function getBase64DecodedSize(dataUrl) {
    const value = String(dataUrl || '');
    const comma = value.indexOf(',');
    if (comma < 0) return 0;
    const base64 = value.slice(comma + 1).replace(/\s+/g, '');
    if (!base64) return 0;
    let padding = 0;
    if (base64.endsWith('==')) padding = 2;
    else if (base64.endsWith('=')) padding = 1;
    return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
  }

  function normalizeCampaignImage(image, fallbackIndex) {
    const raw = image && typeof image === 'object' ? image : {};
    const dataUrl = cleanText(raw.dataUrl, 100000000);
    if (!/^data:image\/[^;]+;base64,/i.test(dataUrl)) return null;

    const decodedSize = getBase64DecodedSize(dataUrl);
    const declaredSize = Math.max(0, Number(raw.size) || 0);
    if (!decodedSize || decodedSize >= MAX_IMAGE_SIZE_BYTES || declaredSize >= MAX_IMAGE_SIZE_BYTES) {
      return null;
    }

    const typeMatch = /^data:(image\/[^;]+);base64,/i.exec(dataUrl);
    return {
      name: cleanText(raw.name || `image_${Math.max(1, Number(fallbackIndex) || 1)}.jpg`, 255),
      type: cleanText((typeMatch && typeMatch[1]) || raw.type || 'image/jpeg', 150),
      size: decodedSize,
      dataUrl
    };
  }

  function normalizeCampaignImages(images) {
    if (!Array.isArray(images)) return [];
    return images
      .map((image, index) => normalizeCampaignImage(image, index + 1))
      .filter(Boolean).slice(0, MAX_IMAGE_COUNT);
  }

  function randomArrayIndex(length) {
    const size = Math.max(0, Math.floor(Number(length) || 0));
    if (size <= 1) return 0;

    // Dùng crypto khi có để giảm thiên lệch; fallback Math.random nếu worker
    // vừa khôi phục ở môi trường không hỗ trợ crypto.getRandomValues.
    try {
      const maxUint32 = 0x100000000;
      const limit = maxUint32 - (maxUint32 % size);
      const buffer = new Uint32Array(1);
      do { crypto.getRandomValues(buffer); } while (buffer[0] >= limit);
      return buffer[0] % size;
    } catch (_) {
      return Math.floor(Math.random() * size);
    }
  }

  // 3.7.3: tất cả ảnh hợp lệ của chiến dịch, đúng thứ tự đã chọn (dùng cho chế độ Gửi tất cả ảnh).
  function validCampaignImages(images) {
    if (!Array.isArray(images)) return [];
    return images.filter((image) => {
      return image && /^data:image\/[^;]+;base64,/i.test(String(image.dataUrl || ''));
    }).slice(0, MAX_IMAGE_COUNT);
  }

  function pickRandomCampaignImage(images) {
    if (!Array.isArray(images) || images.length === 0) return null;
    const validImages = images.filter((image) => {
      return image && /^data:image\/[^;]+;base64,/i.test(String(image.dataUrl || ''));
    }).slice(0, MAX_IMAGE_COUNT);
    if (validImages.length === 0) return null;
    return validImages[randomArrayIndex(validImages.length)] || validImages[0];
  }

  function dataUrlToBlob(dataUrl, fallbackType) {
    const value = cleanText(dataUrl, 100000000);
    const comma = value.indexOf(',');
    if (comma < 0) throw new Error('Dữ liệu ảnh không hợp lệ.');
    const meta = value.slice(0, comma);
    const base64 = value.slice(comma + 1);
    const match = /^data:(image\/[^;]+);base64$/i.exec(meta);
    if (!match) throw new Error('Dữ liệu được chọn không phải ảnh hợp lệ.');
    const type = match[1] || fallbackType || 'application/octet-stream';
    let binary = '';
    try {
      binary = atob(base64);
    } catch (_) {
      throw new Error('Dữ liệu ảnh base64 bị lỗi.');
    }
    if (!binary.length) throw new Error('Tệp ảnh đang rỗng.');
    if (binary.length >= MAX_IMAGE_SIZE_BYTES) {
      throw new Error('Ảnh có dung lượng từ 1 MB trở lên. Chỉ cho phép ảnh nhỏ hơn 1 MB.');
    }
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type });
  }

  function appendOptional(target, key, value) {
    if (value !== undefined && value !== null && value !== '') target[key] = value;
  }

  function buildUploadQuery(pageId, cfg) {
    const body = {
      request_user_id: pageId,
      __a: 1,
      __req: generateRequestId(),
      __spin_t: Math.floor(Date.now() / 1000),
      __beoa: 0,
      ctarget: 'https://www.facebook.com',
      ef_page: 'BusinessCometBizSuiteInboxAllMessagesRoute'
    };

    appendOptional(body, '__dyn', cfg.__dyn);
    appendOptional(body, '__spin_r', cfg.__spin_r);
    appendOptional(body, '__spin_b', cfg.__spin_b);
    appendOptional(body, 'cquick_token', cfg.cquick_token);
    appendOptional(body, 'fb_dtsg', cfg.fb_dtsg);
    appendOptional(body, 'cquick', cfg.cquick);
    appendOptional(body, '__ccg', cfg.__ccg);
    appendOptional(body, 'dpr', cfg.dpr);
    appendOptional(body, 'jazoest', cfg.jazoest);
    appendOptional(body, '__csr', cfg.__csr);
    appendOptional(body, 'hsi', cfg.__hsi || cfg.hsi);
    appendOptional(body, 'semr_host_bucket', cfg.semr_host_bucket);
    appendOptional(body, 'bl_hash_version', cfg.bl_hash_version);
    appendOptional(body, 'comet_env', cfg.comet_env);
    appendOptional(body, 'wbloks_env', cfg.wbloks_env);
    appendOptional(body, 'compose_bootloads', cfg.compose_bootloads);
    appendOptional(body, 'spin', cfg.spin);
    appendOptional(body, '__hsi', cfg.__hsi || cfg.hsi);

    return new URLSearchParams(body).toString();
  }

  async function uploadImages(pageId, images, cfg) {
    if (!Array.isArray(images) || images.length === 0) return {};

    const form = new FormData();
    images.forEach((image, index) => {
      const blob = dataUrlToBlob(image.dataUrl, image.type);
      const fileName = cleanText(image.name || `image_${index + 1}.jpg`, 255);
      form.append(`upload_102${index}`, blob, fileName);
    });

    const response = await fetch(UPLOAD_URL + buildUploadQuery(pageId, cfg), {
      method: 'POST',
      credentials: 'include',
      body: form
    });

    let text = await response.text();
    const rawWithoutPrefix = text.replace(/^for \(;;\);/, '');
    let parsed = null;
    try { parsed = JSON.parse(rawWithoutPrefix); } catch (_) {}
    const sessionProblem = detectFacebookSessionProblem({
      status: response.status,
      responseUrl: response.url || '',
      rawText: text,
      parsed,
      message: !response.ok ? `HTTP ${response.status}` : ''
    });
    if (sessionProblem) {
      const authError = new Error(sessionProblem);
      authError.rateLimitProblem = /giới hạn tần suất|tạm chặn thao tác/i.test(sessionProblem);
      authError.authProblem = !authError.rateLimitProblem;
      throw authError;
    }
    if (!response.ok) throw new Error(`Upload ảnh HTTP ${response.status}`);
    if (!parsed) throw new Error('Facebook trả về dữ liệu upload ảnh không hợp lệ.');
    const metadata = parsed && parsed.payload && parsed.payload.metadata;
    if (!metadata || typeof metadata !== 'object') {
      throw new Error('Facebook không trả về ID ảnh' + facebookUploadErrorHint(parsed) + '.'); // 2.9.7: kèm mã lỗi Facebook
    }

    const imageIds = {};
    Object.keys(metadata).forEach((key) => {
      const item = metadata[key];
      if (item && item.image_id) imageIds[key] = item.image_id;
    });
    if (Object.keys(imageIds).length === 0) {
      throw new Error('Không lấy được ID ảnh sau khi upload.');
    }
    return imageIds;
  }

  /* 2.1.5: VIDEO GỬI TIN — tải video lên Facebook (mercury upload) rồi gửi bằng video_ids. Facebook KHÔNG cho dùng lại mã video
   * giữa các khách (lỗi 1545003) nên mỗi khách tải lên lại. Video tối đa 3 MB ≈ 5 giây / khách. */
  function campaignVideoRaw(status, text) {
    const t = String(text || '').replace(/^for \(;;\);/, '').replace(/"(fb_dtsg|lsd|jazoest|token|access_token|__user)"\s*:\s*"[^"]*"/gi, '"$1":"…"').replace(/\s+/g, ' ');
    return 'HTTP ' + status + ' · ' + t.slice(0, 300);
  }
  function campaignVideoSessionError(response, text, parsed, raw) {
    const sessionProblem = detectFacebookSessionProblem({ status: response.status, responseUrl: response.url || '', rawText: text, parsed, message: !response.ok ? `HTTP ${response.status}` : '' });
    if (!sessionProblem) return null;
    const e = new Error(sessionProblem); e.raw = raw;
    e.rateLimitProblem = /giới hạn tần suất|tạm chặn thao tác/i.test(sessionProblem); e.authProblem = !e.rateLimitProblem;
    return e;
  }
  async function uploadCampaignVideo(pageId, row, cfg) {
    const form = new FormData();
    form.append('upload_1024', row.blob, cleanText(row.meta && row.meta.name || 'video.mp4', 255));
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 240000);
    let response, text;
    try {
      response = await fetch(UPLOAD_URL + buildUploadQuery(pageId, cfg), { method: 'POST', credentials: 'include', body: form, signal: ctl.signal });
      text = await response.text();
    } catch (error) {
      if (error && error.name === 'AbortError') throw new Error('Tải video lên Facebook quá 4 phút, đã hủy.');
      throw error;
    } finally { clearTimeout(timer); }
    let parsed = null; try { parsed = JSON.parse(String(text).replace(/^for \(;;\);/, '')); } catch (_) {}
    const raw = '[TẢI VIDEO] ' + campaignVideoRaw(response.status, text);
    const sessionError = campaignVideoSessionError(response, text, parsed, raw); if (sessionError) throw sessionError;
    if (!response.ok) throw Object.assign(new Error(`Upload video HTTP ${response.status}`), { raw });
    const metadata = parsed && parsed.payload && parsed.payload.metadata;
    const ids = {};
    if (metadata && typeof metadata === 'object') Object.keys(metadata).forEach((key) => { const it = metadata[key] || {}; const id = it.video_id || it.fbid || it.id; if (id) ids[key] = String(id); });
    if (!Object.keys(ids).length) throw Object.assign(new Error('Facebook không nhận video: ' + cleanText(String(parsed && parsed.error ? (parsed.errorDescription || parsed.errorSummary || ('mã ' + parsed.error)) : 'không có ID video'), 300)), { raw });
    return ids;
  }
  async function postToFacebook(activeCampaign, uid, body) {
    const mark = activeCampaign.sendMark;
    if (!mark || mark.uid !== String(uid)) {
      const { raw, dqPos, dqId } = activeCampaign.customers[activeCampaign.index];
      await saveSendMark(activeCampaign, { id: activeCampaign.id, uid: String(uid), got: '', index: activeCampaign.index, item: { raw, uid: String(uid), dqPos, dqId, dqMasked: false } });
    }
    return fetch(SEND_URL, { method: 'POST', credentials: 'include', redirect: 'follow', headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8' }, body });
  }
  // Facebook đã trả lời: khách nhận được phần nào thì ghi vào dấu; bị từ chối mà chưa nhận gì thì bỏ dấu (khách chắc chắn chưa nhận).
  async function noteSendAnswer(activeCampaign, got) {
    const mark = activeCampaign.sendMark;
    if (!mark) return;
    if (got) await saveSendMark(activeCampaign, Object.assign({}, mark, { got: mark.got ? mark.got + ' + ' + got : got }));
    else if (!mark.got && !mark.unsure) await saveSendMark(activeCampaign, null);
  }
  async function sendCampaignVideo(item, activeCampaign, cfg, row) {
    try {
      const ids = await uploadCampaignVideo(activeCampaign.pageId, row, cfg);
      const params = buildSendParams(item.uid, activeCampaign.pageId, '', {}, cfg);
      params.set('has_attachment', 'true');
      Object.entries(ids).forEach(([key, value]) => params.append(`video_ids[${key}]`, value));
      const response = await postToFacebook(activeCampaign, item.uid, params);
      const text = await response.text();
      let parsed = null; try { parsed = JSON.parse(text.replace(/^for \(;;\);/, '')); } catch (_) {}
      const raw = '[GỬI VIDEO] ' + campaignVideoRaw(response.status, text);
      const sessionError = campaignVideoSessionError(response, text, parsed, raw); if (sessionError) { await noteSendAnswer(activeCampaign, ''); throw sessionError; }
      if (response.ok && parsed) await noteSendAnswer(activeCampaign, !parsed.error && parsed.payload ? 'video' : '');
      else if (activeCampaign.sendMark) activeCampaign.sendMark.unsure = true; // không rõ video đã tới khách chưa
      /* 2.9.8: video đã tải lên, Facebook trả lỗi rõ cho TIN video (vd "Người này hiện không có mặt") → sendRefused = khách không nhận tin. */
      if (!response.ok || !parsed || parsed.error || !parsed.payload) throw Object.assign(new Error('Facebook từ chối gửi video: ' + cleanText(String((parsed && (parsed.errorDescription || parsed.errorSummary)) || ('HTTP ' + response.status)), 300)), { raw, sendRefused: !!(response.ok && parsed && parsed.error) });
      return { ok: true };
    } catch (error) {
      return { ok: false, error, authProblem: !!(error && error.authProblem), rateLimitProblem: !!(error && error.rateLimitProblem), network: isLikelyNetworkTransportError(error), sendRefused: !!(error && error.sendRefused) };
    }
  }

  function buildSendParams(customerId, pageId, text, imageIds, cfg) {
    const messageId = Math.floor(Math.random() * 100000000000000);
    const payload = {
      client: 'mercury',
      source: 'source:page_unified_inbox',
      action_type: 'ma-type:user-generated-message',
      timestamp: Date.now(),
      message_id: messageId,
      offline_threading_id: messageId,
      'specific_to_list[0]': `fbid: ${customerId}`,
      'specific_to_list[1]': `fbid: ${pageId}`,
      other_user_fbid: customerId,
      request_user_id: pageId,
      __user: cfg.c_user,
      __a: cfg.__a == null ? 1 : cfg.__a,
      __req: generateRequestId(),
      __beoa: 0,
      __spin_t: Date.now(),
      __s: generateSessionMarker(),
      ephemeral_ttl_mode: 0,
      has_attachment: imageIds && Object.keys(imageIds).length > 0 ? 'true' : 'false'
    };

    appendOptional(payload, '__csr', cfg.__csr);
    appendOptional(payload, '__pc', cfg.__pc);
    appendOptional(payload, '__ccg', cfg.__ccg);
    appendOptional(payload, '__rev', cfg.__rev);
    appendOptional(payload, '__hsi', cfg.__hsi || cfg.hsi);
    appendOptional(payload, '__hs', cfg.__hs);
    appendOptional(payload, '__comet_req', cfg.__comet_req);
    appendOptional(payload, '__spin_r', cfg.__spin_r);
    appendOptional(payload, '__spin_b', cfg.__spin_b);
    appendOptional(payload, '__usid', cfg.usid || cfg.__usid);
    appendOptional(payload, 'dpr', cfg.dpr);
    appendOptional(payload, 'fb_dtsg', cfg.fb_dtsg);
    appendOptional(payload, 'jazoest', cfg.jazoest);
    appendOptional(payload, 'lsd', cfg.lsd);
    if (text) payload.body = text;

    const params = new URLSearchParams();
    Object.entries(payload).forEach(([key, value]) => {
      if (value !== undefined && value !== null) params.append(key, String(value));
    });
    if (imageIds && typeof imageIds === 'object') {
      Object.entries(imageIds).forEach(([key, value]) => {
        params.append(`image_ids[${key}]`, String(value));
      });
    }
    return params;
  }

  function detectFacebookSessionProblem(details = {}) {
    const status = Number(details.status) || 0;
    const responseUrl = cleanText(details.responseUrl, 2000).toLowerCase();
    const rawText = cleanText(details.rawText, 12000).toLowerCase();
    const parsed = details.parsed && typeof details.parsed === 'object' ? details.parsed : {};
    const errorObject = parsed.error && typeof parsed.error === 'object' ? parsed.error : {};
    const errorCode = Number(errorObject.code || parsed.errorCode || parsed.error_code || 0);
    const errorSubcode = Number(errorObject.error_subcode || errorObject.errorSubcode || parsed.error_subcode || 0);
    const message = cleanText(
      errorObject.message || parsed.errorDescription || parsed.error_description || details.message || '',
      4000
    );
    const combined = `${responseUrl} ${rawText} ${message}`.toLowerCase();

    /* 2.8.6: Facebook chuyển hướng request gửi sang trang /checkpoint/ là CHECK POINT chắc chắn — xét TRƯỚC giới hạn tần suất,
     * vì mã HTML của trang checkpoint có thể chứa chữ "spam" / "rate limit" làm báo nhầm thành BỊ GIỚI HẠN. */
    if (/^https?:\/\/([a-z0-9-]+\.)*facebook\.com\/checkpoint(?:[/?#]|$)/.test(responseUrl)) {
      return 'Tài khoản Facebook đang gặp checkpoint hoặc yêu cầu xác minh bảo mật.';
    }
    if (status === 429 || /too many requests|rate limit|rate-limit|temporarily blocked|temporarily restricted|try again later|slow down|spam|tạm thời bị chặn|bị giới hạn|thử lại sau|gửi quá nhanh/.test(combined)) {
      return 'Facebook đang giới hạn tần suất hoặc tạm chặn thao tác. Tiện ích đã dừng để không tiếp tục tạo request dồn dập.';
    }
    if (status === 401 || status === 403) {
      return 'Phiên đăng nhập Facebook đã hết hạn hoặc tài khoản không còn đăng nhập.';
    }
    /* 2.8.6: thêm câu của trang "hãy bảo mật tài khoản của bạn để tiếp tục sử dụng Facebook" (phát hiện hoạt động đáng ngờ). */
    if (/checkpoint|checkpointed|challenge|security check|confirm your identity|xác nhận danh tính|kiểm tra bảo mật|account suspended|account disabled|bảo mật tài khoản của bạn để tiếp tục|hoạt động đáng ngờ|secure your account|suspicious activity/.test(combined)) {
      return 'Tài khoản Facebook đang gặp checkpoint hoặc yêu cầu xác minh bảo mật.';
    }
    if (/login\.php|login_attempt|recover\/initiate|two_factor|two-factor|not logged in|logged out|session has expired|session expired|please log in|đăng nhập lại|phiên.*hết hạn/.test(combined)) {
      return 'Tài khoản Facebook không còn đăng nhập hoặc phiên đăng nhập đã hết hạn.';
    }
    if ([102, 190, 200, 2500].includes(errorCode) || [458, 459, 460, 463, 464, 467].includes(errorSubcode)) {
      return 'Phiên đăng nhập Facebook không còn hợp lệ. Hãy đăng nhập lại rồi tiếp tục gửi.';
    }
    return '';
  }

  async function sendRequest(customerId, activeCampaign, text, imageIds, cfg) {
    const response = await postToFacebook(activeCampaign, customerId, buildSendParams(customerId, activeCampaign.pageId, text, imageIds, cfg));

    const raw = await response.text();
    const rawWithoutPrefix = raw.replace(/^for \(;;\);/, '');
    let parsed = null;
    try { parsed = JSON.parse(rawWithoutPrefix); } catch (_) {}

    const sessionProblem = detectFacebookSessionProblem({
      status: response.status,
      responseUrl: response.url || '',
      rawText: raw,
      parsed,
      message: !response.ok ? `HTTP ${response.status}` : ''
    });
    if (sessionProblem) {
      const rateLimitProblem = /giới hạn tần suất|tạm chặn thao tác/i.test(sessionProblem);
      await noteSendAnswer(activeCampaign, '');
      return {
        ok: false,
        authProblem: !rateLimitProblem,
        rateLimitProblem,
        error: sessionProblem,
        raw: parsed || raw
      };
    }

    if (!response.ok) throw new Error(`Gửi tin HTTP ${response.status}`);
    if (!parsed) throw new Error('Facebook trả về dữ liệu không hợp lệ khi gửi tin nhắn.');
    if (parsed && !parsed.error && parsed.payload) return { ok: true, raw: parsed };

    const errorMessage =
      (parsed && parsed.error && (parsed.error.message || parsed.errorDescription)) ||
      (parsed && parsed.errorDescription) ||
      'Facebook từ chối gửi tin nhắn.';
    return { ok: false, error: cleanText(errorMessage, 2000), raw: parsed };
  }

  async function sendCustomer(item, activeCampaign) {
    await ArmktCommerce.guard();commerceBusy++;
    try{return await commerceSendCustomer(item, activeCampaign);}
    finally{commerceBusy--;setLiveNote(activeCampaign,'','');ArmktCommerce.syncActivity();}
  }
  /* 2.9.7: LỖI ẢNH / VIDEO chỉ khi lỗi lặp lại — trước đây 1 lần Facebook trả lỗi khi tải / gửi ảnh, video là tạm dừng LỖI ẢNH ngay
   * (chờ "Thử lại", trả khách, có thể đóng hồ sơ) dù chạy lại vẫn gửi được. Nay thử lại ĐÚNG bước lỗi của ĐÚNG khách này sau 20 giây
   * rồi 60 giây (tổng 3 lần); không gửi lại phần đã gửi (video đã gửi thì không gửi lại). Lỗi phiên Facebook / giới hạn tần suất /
   * mất mạng / chưa có ảnh hợp lệ không thử lại (đã có luồng riêng). Chiến dịch dừng giữa lúc chờ (TẠM DỪNG, đóng hồ sơ) → giữ khách. */
  const IMAGE_QUICK_RETRY_DELAYS_MS = [20000, 60000];
  async function imageQuickRetryWait(activeCampaign, attempt, what, error) {
    const delay = IMAGE_QUICK_RETRY_DELAYS_MS[attempt - 1];
    if (!delay) return 'stop';
    try { console.warn('[AutoRMKT] Lỗi ' + what + ' lần ' + attempt + ' — thử lại sau ' + Math.round(delay / 1000) + ' giây: ' + imageRetryErrorText(error)); } catch (_) {}
    const alive = () => campaign === activeCampaign && activeCampaign.status === 'running' && activeCampaign.runtimeSuspendedByProfileClosed !== true;
    const until = now() + delay, again = 'thử lại lần ' + (attempt + 1) + '/' + (IMAGE_QUICK_RETRY_DELAYS_MS.length + 1);
    setLiveNote(activeCampaign, 'TỰ THỬ LẠI', 'Lỗi tải ' + what + ', ' + again, until); // 3.1.8
    while (now() < until) {
      if (!alive()) return 'aborted';
      await new Promise((resolve) => setTimeout(resolve, Math.max(50, Math.min(1000, until - now()))));
    }
    setLiveNote(activeCampaign, 'TỰ THỬ LẠI', 'Lỗi tải ' + what + ', đang ' + again + '…');
    return alive() ? 'retry' : 'aborted';
  }
  function imageRetryErrorText(error) {
    return cleanText(error && error.message ? error.message : String(error || 'không rõ'), 300);
  }
  function imageRetrySummary(message, tries) {
    const msg = cleanText(message || 'Lỗi gửi ảnh.', 1500);
    if (!Array.isArray(tries) || tries.length <= 1) return msg;
    const last = tries[tries.length - 1];
    const before = tries.slice(0, -1).filter((t, i, a) => t && t !== last && a.indexOf(t) === i);
    return msg + ' — đã thử ' + tries.length + ' lần (cách 20 giây, 60 giây)' + (before.length ? '; lần trước: ' + before.join(' / ') : '');
  }
  function imageQuickRetryAborted() {
    return { success: false, retryAborted: true, error: 'Chiến dịch dừng trong lúc chờ thử lại ảnh / video — giữ khách này cho lần chạy tiếp.' };
  }
  /* 2.9.7: tải TỪNG ảnh (lần thử lại của chế độ gửi nhiều ảnh) → lỗi ghi rõ ảnh số mấy / tên ảnh. Mã ảnh đánh số 0..n-1 như lần tải chung. */
  async function uploadImagesEach(pageId, images, cfg) {
    const merged = {};
    for (let i = 0; i < images.length; i += 1) {
      let ids;
      try { ids = await uploadImages(pageId, [images[i]], cfg); }
      catch (error) {
        if (isLikelyNetworkTransportError(error) || (error && (error.authProblem || error.rateLimitProblem))) throw error;
        throw new Error('Ảnh số ' + (i + 1) + '/' + images.length + ' «' + cleanText((images[i] && images[i].name) || ('image_' + (i + 1)), 80) + '» lỗi: ' + imageRetryErrorText(error));
      }
      const id = Object.values(ids)[0];
      if (id) merged[String(i)] = id;
    }
    return merged;
  }
  function facebookUploadErrorHint(parsed) {
    if (!parsed || typeof parsed !== 'object') return '';
    const code = parsed.error && typeof parsed.error !== 'object' ? String(parsed.error) : (parsed.error && parsed.error.code ? String(parsed.error.code) : '');
    const text = cleanText(parsed.errorSummary || parsed.errorDescription || (parsed.error && parsed.error.message) || '', 160);
    return code || text ? ' (Facebook' + (code ? ' mã ' + code : '') + (text ? ': ' + text : '') + ')' : '';
  }
  // Phiên Facebook chỉ nằm trong bộ nhớ phần nền; phần nền vừa chạy lại thì nạp lại bằng đúng hàm tải danh sách PAGE. Trả '' = đã có phiên.
  async function reloadFacebookSession() {
    const cookie = (name) => chrome.cookies.get({ url: 'https://www.facebook.com/', name }).then((c) => c && c.value || '').catch(() => '');
    const [user, actor] = await Promise.all([cookie('c_user'), cookie('i_user')]);
    if (!/^\d+$/.test(user)) return 'Tài khoản Facebook không còn đăng nhập. Hãy đăng nhập lại rồi tiếp tục gửi.';
    const answer = await new Promise((resolve) => { try { fetchBusinessInboxPage(user, resolve, actor); } catch (error) { resolve({ error: String(error && error.message || error) }); } });
    const fresh = getRequestConfigSnapshot();
    return fresh.fb_dtsg && String(fresh.c_user) === user ? '' : cleanText(answer && answer.error, 500) || 'Không lấy được phiên Facebook.';
  }
  async function commerceSendCustomer(item, activeCampaign) {
    if (!(getRequestConfigSnapshot().fb_dtsg) && !(activeCampaign.requestConfig && activeCampaign.requestConfig.fb_dtsg && activeCampaign.requestConfig.c_user)) {
      const problem = await reloadFacebookSession();
      if (problem && !(await hasUsableFacebookNetwork())) throw new TypeError('Failed to fetch'); // mất mạng: tạm dừng chờ mạng, không phải lỗi đăng nhập
      if (problem) return { success: false, authProblem: true, error: problem };
    }
    // BẢN SỬA 2026-09-08: ưu tiên snapshot phiên mới nhất đang có trong background.
    // Chỉ nhận snapshot cùng c_user (hoặc campaign cũ chưa có c_user) để tránh trộn phiên/page.
    const refreshedConfig = getRequestConfigSnapshot();
    const previousConfig = activeCampaign.requestConfig || {};
    if (refreshedConfig && refreshedConfig.fb_dtsg && refreshedConfig.c_user &&
        (!previousConfig.c_user || String(refreshedConfig.c_user) === String(previousConfig.c_user))) {
      activeCampaign.requestConfig = refreshedConfig;
    }
    const cfg = activeCampaign.requestConfig || {};
    if (!cfg.fb_dtsg || !cfg.c_user) {
      throw new Error('Thiếu phiên Facebook để gửi. Hãy tải lại trang Facebook và thử lại.');
    }

    const text = replaceMessage(activeCampaign.messageTemplate, item.name);

    // Mỗi lần xử lý một khách (kể cả lần tự thử lại sau lỗi ảnh), lấy ngẫu nhiên
    // đúng 1 ảnh trong bộ đã chọn. Chỉ ảnh này được upload và đính kèm.
    // 3.7.3: chế độ Gửi tất cả ảnh đính kèm toàn bộ ảnh hợp lệ trong cùng một tin.
    // 2.1.5: có video thì video tính là 1 tệp trong tối đa 7 (1 video + tối đa 6 ảnh).
    // Ngẫu nhiên: bốc 1 tệp trong (ảnh + video). Gửi tất cả: video trước rồi nội dung + toàn bộ ảnh.
    const campaignHasVideo = !!(activeCampaign.video && activeCampaign.video.key);
    const poolImages = validCampaignImages(activeCampaign.images).slice(0, campaignHasVideo ? MAX_IMAGE_COUNT - 1 : MAX_IMAGE_COUNT);
    let selectedImages = [];
    let sendVideoNow = false;
    if (activeCampaign.imageSendMode === 'all') {
      selectedImages = poolImages;
      sendVideoNow = campaignHasVideo;
    } else {
      const poolSize = poolImages.length + (campaignHasVideo ? 1 : 0);
      const pick = poolSize > 0 ? randomArrayIndex(poolSize) : -1;
      if (campaignHasVideo && pick === poolImages.length) sendVideoNow = true;
      else if (pick >= 0) selectedImages = [poolImages[pick] || poolImages[0]].filter(Boolean);
    }
    const hasImages = selectedImages.length > 0;
    let videoSentOk = false;

    // Không cho chế độ BẮT BUỘC GỬI KÈM ẢNH / VIDEO âm thầm gửi văn bản khi bộ ảnh / video
    // bị rỗng, hỏng hoặc chưa được chọn. runNext() sẽ tạm dừng đúng khách này.
    if (!hasImages && !sendVideoNow && activeCampaign.requireImage) {
      return {
        success: false,
        imageError: true,
        error: 'Đang bật BẮT BUỘC GỬI KÈM ẢNH nhưng chiến dịch chưa có ảnh hợp lệ.'
      };
    }

    // Reserve one customer before any image/text request.
    // 3.1.2: bản Demo LẤY PHIẾU ở hàng chờ Demo trên máy chủ (đẩy danh sách của lượt trước nếu cần, có nhật ký, đẩy lại đúng mã);
    // máy chủ trả UID của khách này và trừ hạn mức như permit cũ. Dừng giữa lúc đẩy → giữ khách này, lần sau đẩy tiếp phần còn thiếu.
    if (ArmktCommerce.demoQueue) {
      const ticket = await noteServerWait(activeCampaign, (alive) => ArmktCommerce.demoQueue.ticket(activeCampaign, item, () => { alive(); return persistCampaign(); }, () => campaign !== activeCampaign || activeCampaign.status !== 'running'));
      if (ticket.aborted) return imageQuickRetryAborted();
      if (ticket.done) return { success: false, error: 'Khách này đã được xử lý ở lượt trước (máy chủ đã xác nhận). Bỏ qua để không gửi trùng.' };
    } else await noteServerWait(activeCampaign, () => ArmktCommerce.permit(activeCampaign, item));

    // Tải ảnh lên TRƯỚC khi gửi video: ảnh lỗi / tạm dừng lúc này thì khách chưa nhận gì, giữ khách như cũ.
    let imageIds = {};
    let uploadError = null;

    if (hasImages) {
      const uploadTries = [];
      for (let attempt = 1; ; attempt += 1) {
        try {
          // 2.9.7: lần thử lại của chế độ gửi nhiều ảnh tải TỪNG ảnh để biết đúng ảnh hỏng.
          imageIds = attempt > 1 && selectedImages.length > 1
            ? await uploadImagesEach(activeCampaign.pageId, selectedImages, cfg)
            : await uploadImages(activeCampaign.pageId, selectedImages, cfg);
          uploadError = null;
          break;
        } catch (error) {
          // Nếu upload thất bại do mất kết nối thì không coi là LỖI ẢNH và cũng
          // không gửi tiếp văn bản. Đẩy lỗi lên runNext() để tạm dừng toàn chiến
          // dịch, giữ nguyên đúng khách hiện tại cho tới khi mạng trở lại.
          if (isLikelyNetworkTransportError(error)) throw error;
          uploadError = error;
          // 2.9.7: BẮT BUỘC ẢNH → thử tải lại 2 lần (20 / 60 giây); lỗi phiên / giới hạn tần suất không thử lại.
          if (!activeCampaign.requireImage || (error && (error.authProblem || error.rateLimitProblem))) break;
          uploadTries.push(imageRetryErrorText(error));
          const wait = await imageQuickRetryWait(activeCampaign, attempt, 'ảnh', error);
          if (wait === 'aborted') return imageQuickRetryAborted();
          if (wait !== 'retry') break;
        }
      }
      if (uploadError && activeCampaign.requireImage) {
        return {
          success: false,
          imageError: true,
          authProblem: !!(uploadError && uploadError.authProblem),
          rateLimitProblem: !!(uploadError && uploadError.rateLimitProblem),
          error: imageRetrySummary(uploadError && uploadError.message ? uploadError.message : 'Lỗi gửi ảnh.', uploadTries)
        };
      }
    }

    // 2.1.5: VIDEO gửi trước. Mất mạng → để runNext() tạm dừng; lỗi đăng nhập / giới hạn → dừng như lỗi gửi;
    // lỗi video khác: BẮT BUỘC bật → coi như LỖI ẢNH / VIDEO (tạm dừng, thử lại đúng khách); TẮT → vẫn gửi nội dung + ảnh.
    if (sendVideoNow) {
      const videoRow = globalThis.ArmktCampaignVideo ? await globalThis.ArmktCampaignVideo.getCampaignBlob(activeCampaign).catch(() => null) : null;
      let videoResult = videoRow ? await sendCampaignVideo(item, activeCampaign, cfg, videoRow) : { ok: false, error: new Error('Không đọc được video của chiến dịch trong tiện ích. Hãy chọn / tải lại video ở Bước 2.') };
      /* 2.9.7: video chưa gửi được + BẮT BUỘC ẢNH / VIDEO → thử lại video của đúng khách này 2 lần (20 / 60 giây) trước khi LỖI ẢNH. */
      const videoTries = [];
      for (let attempt = 1; videoRow && !videoResult.ok && !videoResult.network && !videoResult.authProblem && !videoResult.rateLimitProblem && !videoResult.sendRefused && !activeCampaign.sendMark && activeCampaign.requireImage; attempt += 1) {
        videoTries.push(imageRetryErrorText(videoResult.error));
        const wait = await imageQuickRetryWait(activeCampaign, attempt, 'video', videoResult.error);
        if (wait === 'aborted') return imageQuickRetryAborted();
        if (wait !== 'retry') break;
        videoResult = await sendCampaignVideo(item, activeCampaign, cfg, videoRow);
      }
      if (videoResult.ok) videoSentOk = true;
      else {
        if (videoResult.network) throw videoResult.error;
        const videoError = imageRetrySummary('Lỗi gửi video: ' + String(videoResult.error && videoResult.error.message || videoResult.error || 'không rõ'), videoTries);
        try { console.warn('[AutoRMKT] ' + videoError, videoResult.error && videoResult.error.raw || ''); } catch (_) {}
        if (videoResult.authProblem || videoResult.rateLimitProblem) {
          return { success: false, authProblem: videoResult.authProblem, rateLimitProblem: videoResult.rateLimitProblem, error: videoError };
        }
        /* 2.9.8: video tải lên được nhưng Facebook từ chối TIN video = khách này không nhận tin (không phải LỖI ẢNH / VIDEO)
         * → như tin chữ bị từ chối: khách Lỗi + lý do, gửi khách sau, không thử lại, không dừng hồ sơ. */
        if ((videoResult.sendRefused || activeCampaign.sendMark) && activeCampaign.requireImage) return { success: false, recipientRefused: true, facebookDown: !videoResult.sendRefused && /HTTP 5\d\d/.test(videoError), error: videoError };
        if (activeCampaign.requireImage) return { success: false, imageError: true, error: videoError };
      }
    }

    if (hasImages && activeCampaign.sendPosition === 1 && Object.keys(imageIds).length > 0) {
      const imageResult = await sendRequest(item.uid, activeCampaign, '', imageIds, cfg);
      if (imageResult.ok) await noteSendAnswer(activeCampaign, 'ảnh');
      if (!imageResult.ok && activeCampaign.requireImage) {
        if (imageResult.authProblem || imageResult.rateLimitProblem) {
          return { success: false, imageError: true, authProblem: !!imageResult.authProblem, rateLimitProblem: !!imageResult.rateLimitProblem, error: imageResult.error || 'Lỗi gửi ảnh.' };
        }
        /* 2.9.8: ảnh đã tải lên mà Facebook từ chối TIN ảnh (vd "Người này hiện không có mặt") = khách này không nhận tin, không phải LỖI ẢNH
         * (2.9.7 thử lại 20 / 60 giây rồi LỖI ẢNH → dừng hồ sơ). Như tin chữ bị từ chối: khách Lỗi + lý do, gửi khách sau, không thử lại. */
        return { success: false, recipientRefused: true, error: cleanText(imageResult.error || 'Facebook từ chối gửi tin ảnh.', 1500), sendMode: 'image_only' };
      }

      const textResult = await sendRequest(item.uid, activeCampaign, text, {}, cfg);
      if (!textResult.ok) {
        return { success: false, authProblem: !!textResult.authProblem, rateLimitProblem: !!textResult.rateLimitProblem, error: textResult.error || 'Lỗi gửi văn bản.', sendMode: 'image_only' };
      }

      if (!imageResult.ok || uploadError) {
        return {
          // Khi không bắt buộc ảnh, văn bản đã gửi thành công thì khách vẫn được
          // tính là Thành công; lỗi ảnh chỉ là thông tin nội bộ và không hiện popup.
          success: activeCampaign.requireImage ? false : true,
          imageError: true,
          textSuccess: true,
          authProblem: !!((uploadError && uploadError.authProblem) || imageResult.authProblem),
          rateLimitProblem: !!((uploadError && uploadError.rateLimitProblem) || imageResult.rateLimitProblem),
          error: (uploadError && uploadError.message) || imageResult.error || 'Ảnh lỗi nhưng văn bản đã gửi.',
          sendMode: 'content_only'
        };
      }
      return { success: true, sendMode: 'image_content' };
    }

    const attachIds = Object.keys(imageIds).length > 0 ? imageIds : {};
    const result = await sendRequest(item.uid, activeCampaign, text, attachIds, cfg);
    if (!result.ok) return { success: false, authProblem: !!result.authProblem, rateLimitProblem: !!result.rateLimitProblem, error: result.error || 'Gửi thất bại.' };
    if (hasImages && uploadError) {
      return {
        success: activeCampaign.requireImage ? false : true,
        imageError: true,
        textSuccess: true,
        authProblem: !!uploadError.authProblem,
        rateLimitProblem: !!uploadError.rateLimitProblem,
        error: uploadError.message || 'Ảnh lỗi nhưng văn bản đã gửi.',
        sendMode: 'content_only'
      };
    }
    return {
      success: true,
      sendMode: (Object.keys(attachIds).length > 0 || videoSentOk) ? 'image_content' : 'content_only'
    };
  }


  // ====== PATCH (2026-07-11): GỬI CẢNH BÁO LỖI ĐĂNG NHẬP QUA EMAIL ======
  // Công tắc nằm tại Bước 3 và được lưu trong chrome.storage.local.
  // Phần gửi mail bên dưới dùng cùng cơ chế với addon mẫu:
  // - Lấy tên hồ sơ Chrome đã lưu.
  // - Tạo incident_id riêng cho từng lần mất đăng nhập/checkpoint.
  // - Gửi đúng alert_key và các trường mà nhan-canhbao-login.php tiếp nhận.
  // - Chờ phản hồi endpoint để service worker không bị dừng giữa chừng.
  // - Lưu kết quả gửi mail vào trạng thái chiến dịch để giao diện nhận biết.
  async function isLoginEmailAlertEnabled() {
    // BẢN SỬA 2026-08-25: Addon luôn chuyển sự kiện mất đăng nhập/checkpoint lên PHP.
    // Việc có gửi EMAIL thật hay không do công tắc phía PHP quyết định.
    return true;
  }

  function formatAlertDateTime(value = now()) {
    const date = new Date(Number(value) || now());
    const pad = (number) => String(number).padStart(2, '0');
    return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())} ${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
  }

  function normalizeProfileName(value) {
    return cleanText(value, 80)
      .replace(/[\u0000-\u001F\u007F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  async function getAutoRMKTProfileName() {
    try {
      const stored = await chrome.storage.local.get(AUTORMKT_PROFILE_NAME_KEY);
      return normalizeProfileName(stored && stored[AUTORMKT_PROFILE_NAME_KEY]);
    } catch (_) {
      return '';
    }
  }

  // BẢN SỬA 2026-09-16: Khi phát hiện LỖI ĐĂNG NHẬP/CHECKPOINT, tự thêm
  // chữ OUT vào cuối TÊN HỒ SƠ CHROME nếu tên hiện tại chưa có OUT. Đổi tên
  // trên SERVER trước rồi mới lưu vào chrome.storage.local để không tạo hồ sơ
  // trùng giữa tên cũ và tên mới.
  async function ensureAutoRMKTProfileMarkedOut() {
    return {ok:true,skipped:true,localOnly:true,reason:'demo_local_only'};
  }

  function exposeAutoRMKTStatusClientId(clientId) {
    const safeId = cleanText(clientId, 180).replace(/[^a-zA-Z0-9_.:-]/g, '_');
    if (!safeId) return '';

    /*
     * CHẠY TIẾP đọc client_id từ bộ nhớ trang, không gọi chrome.storage trong timer.
     * Nhờ vậy khi tiện ích được Tải lại/Cập nhật, content script cũ không còn gọi
     * API của extension đã mất context và không phát sinh lỗi context invalidated.
     */
    try { window.__armktStatusClientId = safeId; } catch (_) {}
    try { localStorage.setItem('armkt_status_client_id_v1_mirror', safeId); } catch (_) {}
    return safeId;
  }

  // 2.7.0: Share the bounded identity service with UI and heartbeat; no independent ID creation.
  function getAutoRMKTStatusClientId() {
    const identity = globalThis.__armktClientIdentityV2;
    if (!identity) return Promise.reject(new Error('Chưa nạp dịch vụ Client ID. Tải lại tiện ích rồi tải lại thẻ Facebook.'));
    return identity.get().then(exposeAutoRMKTStatusClientId);
  }

  function stripFailureResultTimestamp(value) {
    const line = cleanText(value, 10000).trim();
    const parts = line.split('|');
    if (parts.length >= 4 && /^\d{2}-\d{2}-\d{4}\s+\d{2}:\d{2}:\d{2}$/.test(parts[parts.length - 1] || '')) {
      parts.pop();
    }
    return parts.join('|').trim();
  }

  function normalizeFailureDetail(detail, activeCampaign, index) {
    const row = detail && typeof detail === 'object' ? detail : {};
    const customer = stripFailureResultTimestamp(
      row.customer || row.raw_customer || row.raw || row.result_line || detail || ''
    );
    const normalized = normalizeCustomer(customer);
    const failedTs = Math.max(0, Number(row.failed_ts) || Number(row.failedAt) || now());
    const eventId = cleanText(
      row.event_id || `${activeCampaign.id}_${index}_${normalized.uid || 'line'}`,
      180
    ).replace(/[^a-zA-Z0-9_.:-]/g, '_');

    return {
      event_id: eventId,
      customer: customer,
      result_line: cleanText(row.result_line || detail || customer, 10000).trim(),
      uid: normalized.uid,
      name: normalized.name,
      interaction: normalized.date,
      error: cleanText(row.error || row.reason || 'Gửi thất bại.', 2000),
      failed_ts: failedTs,
      failed_at: cleanText(row.failed_at || formatAlertDateTime(failedTs), 80)
    };
  }

  async function readFailedCustomerOutbox() {
    try {
      const stored = await chrome.storage.local.get(AUTORMKT_FAILED_CUSTOMER_OUTBOX_KEY);
      const rows = stored && stored[AUTORMKT_FAILED_CUSTOMER_OUTBOX_KEY];
      return Array.isArray(rows) ? rows.filter((row) => row && typeof row === 'object') : [];
    } catch (_) {
      return [];
    }
  }

  async function saveFailedCustomerOutbox(rows) {
    const safeRows = Array.isArray(rows) ? rows : [];
    await chrome.storage.local.set({ [AUTORMKT_FAILED_CUSTOMER_OUTBOX_KEY]: safeRows });
  }

  function ensureFailedCustomerSyncAlarm() {
    try {
      chrome.alarms.create(AUTORMKT_FAILED_CUSTOMER_SYNC_ALARM_NAME, {
        periodInMinutes: AUTORMKT_FAILED_CUSTOMER_SYNC_INTERVAL_MINUTES
      });
    } catch (_) {}
  }

  async function enqueueFailedCustomerSync(activeCampaign) {
    return {queued:false,localOnly:true,reason:'demo_local_only'};
  }

  async function postFailedCustomerSync(entry) {
    return {ok:true,skipped:true,localOnly:true,reason:'demo_local_only'};
  }

  async function flushFailedCustomerSyncOutbox(reason = 'manual') {
    return {ok:true,localOnly:true,pending:0};
  }

  function getAutoRMKTHeartbeatElapsedMs(activeCampaign) {
    return getCampaignElapsedMs(activeCampaign);
  }

  /* BẢN SỬA 2026-08-22: Đồng hồ quét độc lập với đồng hồ gửi ở Bước 3. */
  function getAutoRMKTScanElapsedMs() {
    return Math.max(0, Number(scanRuntime && scanRuntime.elapsedMs) || 0) +
      (scanRuntime && scanRuntime.status === 'scanning' && Number(scanRuntime.runStartedAt) > 0
        ? Math.max(0, now() - Number(scanRuntime.runStartedAt))
        : 0);
  }

  function getAutoRMKTRuntimeStatus(activeCampaign) {
    // QUÉT KHÁCH HÀNG là một trạng thái riêng, không được gộp vào ĐANG CHẠY
    // của chiến dịch gửi tin nhắn.
    if ((!activeCampaign || activeCampaign.status !== 'running') && scanRuntime.status === 'scanning') {
      return 'scanning';
    }
    if (!activeCampaign) return 'stopped';
    if (activeCampaign.status === 'running') return 'running';

    // Khi toàn bộ danh sách đã gửi xong, gửi riêng trạng thái completed sang PHP
    // để giao diện server hiển thị chính xác là "ĐÃ XONG" thay vì "ĐANG DỪNG".
    if (activeCampaign.status === 'done') return 'completed';

    const combinedError = `${cleanText(activeCampaign.pauseReason, 200)} ${cleanText(activeCampaign.lastError, 2000)}`.toLowerCase();
    if (activeCampaign.pauseReason === 'facebook_session' ||
        /đăng nhập|dang nhap|checkpoint|login|session|phiên|phien|xác minh|xac minh/.test(combinedError)) {
      return 'login_error';
    }
    return 'stopped';
  }

  /**
   * Lấy đầy đủ cài đặt addon để gửi sang PHP trong mỗi heartbeat.
   * Ba nhóm cài đặt được đọc từ chrome.storage.local và trạng thái chiến dịch hiện tại.
   */
  async function getAutoRMKTSettingsSnapshot(activeCampaign) {
    await ensureDailyScheduleLoaded();
    // BẢN SỬA 2026-08-25: phía addon luôn coi cảnh báo đăng nhập là BẬT; PHP quyết định bật/tắt email.
    let loginEmailAlertEnabled = true;
    let requireImageEnabled = activeCampaign ? activeCampaign.requireImage === true : false;
    try {
      const stored = await chrome.storage.local.get([REQUIRE_IMAGE_STORAGE_KEY]);
      if (!activeCampaign && stored && Object.prototype.hasOwnProperty.call(stored, REQUIRE_IMAGE_STORAGE_KEY)) {
        requireImageEnabled = stored[REQUIRE_IMAGE_STORAGE_KEY] === true;
      }
    } catch (_) {}

    const schedule = normalizeDailyScheduleConfig(dailyScheduleConfig);
    return {
      loginEmailAlertEnabled,
      requireImageEnabled,
      dailyScheduleEnabled: schedule.periods.some((period) => period && period.enabled === true),
      dailySchedulePeriods: schedule.periods.map((period) => ({
        enabled: period && period.enabled === true,
        pauseTime: cleanText(period && period.pauseTime, 5),
        resumeTime: cleanText(period && period.resumeTime, 5)
      }))
    };
  }


  // 2.5.8: Campaign giữ ánh xạ UID -> phiếu ngay từ lúc khởi tạo và lưu cùng campaign.
  function queueCustomerUid(line) { return String(line && line.raw || line || '').split('|')[0].trim(); }
  async function attachQueueAccounting(active) {
    if (!active || active.queueGrants) return;
    const saved=await chrome.storage.local.get(null), map={}, selected={};
    const allowed=new Set(active.customers.slice(0,active.limit).map(queueCustomerUid));
    const grants=Object.entries(saved).filter(([key,g])=>key.startsWith('armkt_queue_grant_v1_') && g && String(g.pageId)===String(active.pageId))
      .map(([,g])=>g).sort((a,b)=>Number(a.receivedAt)-Number(b.receivedAt));
    for(const g of grants) for(const line of g.customers||[]) {const uid=queueCustomerUid(line);if(allowed.has(uid))map[uid]=g.id;}
    for(const [uid,id] of Object.entries(map)) {if(!selected[id])selected[id]=[];selected[id].push(uid);}
    active.queueGrants=selected;
  }
  function queueAccountingReport(active) {
    if(!active)return {version:1,campaign_id:'',grants:[]};
    const success=new Set((active.successes||[]).map(queueCustomerUid));
    const failed=new Set((active.failures||[]).map(queueCustomerUid));
    return {version:1,campaign_id:active.id,grants:Object.entries(active.queueGrants||{}).map(([id,uids])=>({
      id,success:uids.filter(uid=>success.has(uid)),failed:uids.filter(uid=>!success.has(uid)&&failed.has(uid))
    }))};
  }

  // 2.7.3: The PHP receipt proves the exact campaign was durably committed.
  // A lost HTTP reply can be recovered through the existing shared control poll.
  let lastCompletedStatusAck = '';
  let completedStatusSyncFlight = null;
  let completedStatusSyncLastAttempt = 0;
  let completedStatusSyncLastKey = '';
  let completedStatusSyncAttempts = 0;
  let completedStatusSyncError = '';
  let completedStatusSyncRetryAt = 0;
  function completedStatusKey(active) {
    return active && active.status === 'done'
      ? [active.id, active.pageId, Math.max(0, Number(active.index)||0)].join('|') : '';
  }
  function acceptCompletionReceipt(receipt, identity) {
    const active=campaign,key=completedStatusKey(active);
    if (!key || !receipt || receipt.version!==1 || receipt.accounting_committed!==true || !identity
      || String(receipt.client_id)!==String(identity.client) || String(receipt.profile_name).trim()!==String(identity.profile).trim()
      || String(receipt.campaign_id)!==String(active.id) || String(receipt.page_id)!==String(active.pageId)
      || Number(receipt.sent_count)!==Number(active.index)
      || Number(receipt.total_count)!==Math.min(Number(active.limit),active.customers.length)
      || Number(receipt.success_count)!==active.successes.length || Number(receipt.failure_count)!==active.failures.length
      || Number(receipt.sent_count)!==Number(receipt.total_count)) return false;
    lastCompletedStatusAck=key;completedStatusSyncError='';completedStatusSyncRetryAt=0;
    return true;
  }
  globalThis.__armktAcceptCompletionReceipt=acceptCompletionReceipt;
  function completedStatusSyncState() {
    const key = completedStatusKey(campaign),synced=!!key && lastCompletedStatusAck===key;
    return {ok:!key || synced,synced,skipped:!key,syncing:!!completedStatusSyncFlight,
      attempts:completedStatusSyncLastKey===key ? completedStatusSyncAttempts : 0,
      retryAt:completedStatusSyncRetryAt,message:completedStatusSyncError,state:publicState()};
  }
  function syncCompletedStatusForContinue() {
    lastCompletedStatusAck=completedStatusKey(campaign);
    completedStatusSyncError='';completedStatusSyncRetryAt=0;
    return Promise.resolve({...completedStatusSyncState(),localOnly:true});
  }

  async function sendAutoRMKTStatusHeartbeat(heartbeatReason = 'interval') {
    return {ok:true,skipped:true,localOnly:true,reason:'demo_local_only'};
  }

  async function ensureAutoRMKTStatusHeartbeatAlarm() {
    try {
      await chrome.alarms.clear(AUTORMKT_STATUS_HEARTBEAT_ALARM_NAME);
    } catch (_) {}
  }

  function makeFacebookSessionIncidentId(activeCampaign) {
    // BẢN SỬA 2026-09-17: Một lần MẤT ĐĂNG NHẬP/CHECKPOINT chưa được khôi phục
    // phải giữ nguyên incident_id qua F5, service worker restart và đóng/mở Chrome.
    // Chỉ sau khi người dùng thực sự TIẾP TỤC chiến dịch thì incident cũ mới được xóa;
    // nếu sau đó Facebook mất đăng nhập lần nữa sẽ sinh incident mới và được phép gửi mail mới.
    const existing = cleanText(activeCampaign && activeCampaign.facebookSessionIncidentId, 180);
    if (existing) return existing;
    const campaignId = cleanText(activeCampaign && activeCampaign.id, 120).replace(/[^a-zA-Z0-9_-]/g, '_');
    return `armkt_fb_${campaignId || 'campaign'}_${now()}_${Math.random().toString(36).slice(2, 9)}`;
  }

  async function sendFacebookSessionAlertMail(activeCampaign, reason, incidentId) {
    return {ok:true,skipped:true,localOnly:true,reason:'demo_local_only'};
  }


  // v2.2.8: Bàn giao khách login có biên nhận, khóa Promise và snapshot bất biến.
  const LOGIN_RETURN_RETRY_ALARM = 'armkt_login_return_retry_v1';
  const LOGIN_RETURN_RETRY_MS = 15000;
  let loginReturnFlight = null, loginReturnTimer = null;
  function loginReturnError(message, permanent = false) {
    const error = new Error(message); error.loginReturnPermanent = permanent; return error;
  }
  function isLoginReturnCampaign(active) {
    return !!active && campaign === active && active.status === 'paused' && active.pauseReason === 'facebook_session';
  }
  function clearLoginReturnRetry() {
    if (loginReturnTimer) clearTimeout(loginReturnTimer);
    loginReturnTimer = null;
    try { chrome.alarms.clear(LOGIN_RETURN_RETRY_ALARM); } catch (_) {}
  }
  function scheduleLoginReturnRetry(active) {
    if (!isLoginReturnCampaign(active) || active.loginReturnStatus !== 'retry_wait') return;
    clearLoginReturnRetry();
    const delay = Math.max(0, Number(active.loginReturnRetryAt) - now());
    loginReturnTimer = setTimeout(() => { loginReturnTimer = null; attemptLoginReturnRecovery('native_timer').catch(() => {}); }, delay);
    try { Promise.resolve(chrome.alarms.create(LOGIN_RETURN_RETRY_ALARM, { when: Math.max(now() + 1000, Number(active.loginReturnRetryAt) || 0) })).catch(() => {}); } catch (_) {}
  }
  function loginReturnWaitingMessage(error) {
    const timeout = /abort|timeout|timed out/i.test(String(error && (error.name + ' ' + error.message)));
    return (timeout ? 'SERVER PHẢN HỒI CHẬM' : 'CHƯA XÁC NHẬN ĐƯỢC BÀN GIAO KHÁCH') +
      ' • Khách chưa gửi vẫn được lưu trên hồ sơ. Tự kiểm tra biên nhận và thử lại sau 15 giây bằng cùng mã bàn giao; chỉ đăng nhập tiếp sau khi server xác nhận nhận đủ.';
  }
  async function loginReturnSnapshot(active) {
    if (!isLoginReturnCampaign(active)) throw loginReturnError('Chiến dịch đã thay đổi. Khách chưa gửi vẫn được giữ.', true);
    let snapshot = (await chrome.storage.local.get(AUTORMKT_LOGIN_RECOVERY_PENDING_KEY))[AUTORMKT_LOGIN_RECOVERY_PENDING_KEY];
    if (!snapshot || snapshot.campaign_id !== active.id) snapshot = await persistFacebookSessionPendingRecovery(active, active.lastError);
    if (!snapshot || snapshot.campaign_id !== active.id || snapshot.page_id !== String(active.pageId).replace(/\D/g, '') || !Array.isArray(snapshot.pending_customers))
      throw loginReturnError('Bản lưu khách không khớp chiến dịch/PAGE. Đã giữ dữ liệu để kiểm tra, chưa bàn giao tiếp.', true);
    const current = active.customers.slice(Math.max(0, Number(active.index) || 0), Math.min(active.limit, active.customers.length))
      .map(item => cleanText(item && item.raw, 4000).trim()).filter(Boolean);
    if (current.join('\n') !== snapshot.pending_customers.join('\n')) throw loginReturnError('Danh sách khách hiện tại khác bản lưu bàn giao. Đã giữ cả hai bản, cần kiểm tra trước khi tiếp tục.', true);
    if (!snapshot.transfer) {
      const client = await getAutoRMKTStatusClientId();
      const profile = normalizeProfileName(active.loginReturnProfileName || snapshot.profile_name || await getAutoRMKTProfileName());
      if (!client || !profile) throw loginReturnError('Thiếu mã nhận diện hoặc tên hồ sơ để bàn giao khách. Hãy kiểm tra cài đặt.', true);
      const token = cleanText(active.id, 80).replace(/[^a-zA-Z0-9_.:-]/g, '_') || 'campaign';
      const clientToken = cleanText(client, 60).replace(/[^a-zA-Z0-9_.:-]/g, '_') || 'client';
      snapshot.transfer = { version: 1, client_id: client, profile_name: profile,
        upload_id: ['login_return', snapshot.page_id, clientToken, token].join('_').slice(0, 180),
        chunk_size: AUTORMKT_LOGIN_RETURN_PUSH_CHUNK_SIZE, count: snapshot.pending_customers.length };
      await assertLoginReturnSnapshot(active, snapshot);
      await chrome.storage.local.set({ [AUTORMKT_LOGIN_RECOVERY_PENDING_KEY]: snapshot });
    }
    if (snapshot.transfer.count !== snapshot.pending_customers.length || !/^login_return_/.test(snapshot.transfer.upload_id || ''))
      throw loginReturnError('Bản lưu bàn giao khách chưa hợp lệ. Giữ dữ liệu để kiểm tra.', true);
    return snapshot;
  }
  async function assertLoginReturnSnapshot(active, snapshot) {
    const saved = (await chrome.storage.local.get(AUTORMKT_LOGIN_RECOVERY_PENDING_KEY))[AUTORMKT_LOGIN_RECOVERY_PENDING_KEY];
    if (!isLoginReturnCampaign(active) || !saved || saved.campaign_id !== snapshot.campaign_id || saved.saved_at !== snapshot.saved_at)
      throw loginReturnError('Thao tác bàn giao đã dừng hoặc bản lưu đã thay đổi. Khách vẫn được giữ.', true);
  }
  async function postLoginReturnTransfer(active) {
    return {ok:true,skipped:true,localOnly:true,reason:'demo_local_only'};
  }
  async function completeLoginReturn(active, snapshot, count) {
    await assertLoginReturnSnapshot(active, snapshot);
    snapshot.server_returned = true; snapshot.returned_at = now(); snapshot.returned_count = count;
    await chrome.storage.local.set({ [AUTORMKT_LOGIN_RECOVERY_PENDING_KEY]: snapshot });
    active.loginReturnStatus = 'done'; active.loginReturnError = ''; active.loginReturnRetryAt = 0;
    active.loginReturnCount = count; active.loginReturnCompletedAt = now();
    await persistCampaign(true);
    if (!isLoginReturnCampaign(active)) return false;
    clearLoginReturnRetry();
    sendEvent('facebook_session_customers_returned', { returnedCount: count, pending: [], serverReturned: true, alertMessage: 'Đã bàn giao đủ khách chưa gửi về server.' });
    campaign = null; clearNativeTimer(); clearAlarm(); clearNetworkRetryAlarm();
    await persistCampaign(true);
    return true;
  }
  function attemptLoginReturnRecovery(source = 'timer', force = false) {
    const active = campaign;
    if (!isLoginReturnCampaign(active) || ['disabled','preparing'].includes(active.loginReturnStatus)) return Promise.resolve(false);
    if (loginReturnFlight && loginReturnFlight.campaign === active) return loginReturnFlight.promise;
    if (!force && (active.loginReturnStatus === 'blocked' || Number(active.loginReturnRetryAt) > now())) return Promise.resolve(false);
    const flight = { campaign: active, promise: null }; loginReturnFlight = flight;
    flight.promise = Promise.resolve().then(async () => {
      try {
        // v2.4.2: OFF không được bị auto_login_random biến thành yêu cầu đẩy khách.
        const saved = (await chrome.storage.local.get(AUTORMKT_LOGIN_RECOVERY_PENDING_KEY))[AUTORMKT_LOGIN_RECOVERY_PENDING_KEY];
        if (active.loginLocalRecoveryPrepared) return false;
        const currentSettings = await loginRecoverySettings(active.pageId);
        if (!runtimeBool(currentSettings.push_unsent_on_login_error, false) && !saved?.transfer && saved?.server_returned !== true) {
          active.loginReturnStatus = 'disabled'; active.loginReturnRetryAt = 0;
          clearLoginReturnRetry(); await persistCampaign(true); return false;
        }
        // Nếu đã bắt đầu bàn giao ở bản cũ, hoàn tất cùng mã trước để tránh gửi trùng.
        const snapshot = await loginReturnSnapshot(active);
        await persistCampaign(true);
        const receipt = await getLoginReturnReceipt(snapshot);
        await assertLoginReturnSnapshot(active, snapshot);
        if (receipt.confirmed || snapshot.server_returned === true || !snapshot.pending_customers.length)
          return await completeLoginReturn(active, snapshot, snapshot.pending_customers.length);
        // Giữ an toàn khi receipt chống trùng của server đã quá hạn 7 ngày.
        if (now() - Number(snapshot.saved_at) > 6 * 86400000) throw loginReturnError('Bản bàn giao đã quá 6 ngày và chưa có biên nhận. Khách vẫn được giữ; cần kiểm tra server trước khi gửi lại.', true);
        const settings = await loginRecoverySettings(snapshot.page_id);
        await assertLoginReturnSnapshot(active, snapshot);
        if (!runtimeBool(settings.push_unsent_on_login_error, false) && !snapshot.transfer) {
          active.loginReturnStatus = 'disabled'; active.loginReturnRetryAt = 0; clearLoginReturnRetry();
          active.lastError = 'Đã tắt tự trả khách và tự đăng nhập lại trên server. Khách chưa gửi vẫn được lưu trên hồ sơ.';
          await persistCampaign(true); sendEvent('login_return_waiting'); return false;
        }
        active.loginReturnStatus = 'pushing'; active.loginReturnRetryAt = 0;
        active.lastError = 'ĐANG BÀN GIAO KHÁCH CHƯA GỬI • Đã lưu danh sách; chờ server xác nhận trước khi đăng nhập lại.';
        await persistCampaign(true); sendEvent('login_return_waiting');
        const result = await postLoginReturnTransfer(active);
        return await completeLoginReturn(active, result.snapshot, result.returnedCount);
      } catch (error) {
        if (!isLoginReturnCampaign(active)) return false;
        const permanent = error && (error.loginReturnPermanent === true || error.loginRecoveryPermanent === true);
        active.loginReturnStatus = permanent ? 'blocked' : 'retry_wait';
        active.loginReturnRetryAt = permanent ? 0 : now() + LOGIN_RETURN_RETRY_MS;
        active.loginReturnError = permanent ? cleanText(error.message, 1200) : loginReturnWaitingMessage(error);
        active.lastError = active.loginReturnError;
        await persistCampaign();
        if (isLoginReturnCampaign(active)) { if (permanent) clearLoginReturnRetry(); else scheduleLoginReturnRetry(active); sendEvent('login_return_waiting'); }
        return false;
      }
    }).finally(() => { if (loginReturnFlight === flight) loginReturnFlight = null; });
    return flight.promise;
  }

  async function returnPendingCustomersToServer(activeCampaign, returnReason = 'login_error', profileNameOverride = '') {
    return {ok:false,skipped:true,localOnly:true,message:'Demo lưu khách chưa gửi tại hồ sơ Chrome, không đẩy lên server.'};
  }

  async function saveRateLimitRecoveryTask(tabId, state) {
    const task = {
      id: `rate_limit_recovery_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
      tabId: Number.isInteger(tabId) ? tabId : null,
      excludedPageId: cleanText(state && state.excludedPageId, 100).replace(/\D+/g, ''),
      excludedPageName: cleanText(state && state.excludedPageName, 500),
      returnedCount: Math.max(0, Number(state && state.returnedCount) || 0),
      createdAt: now(),
      completedAt: 0
    };
    await chrome.storage.local.set({ [RATE_LIMIT_RECOVERY_STORAGE_KEY]: task });
    return task;
  }

  async function getRateLimitRecoveryTaskForSender(sender) {
    const stored = await chrome.storage.local.get(RATE_LIMIT_RECOVERY_STORAGE_KEY);
    const task = stored && stored[RATE_LIMIT_RECOVERY_STORAGE_KEY] && typeof stored[RATE_LIMIT_RECOVERY_STORAGE_KEY] === 'object'
      ? stored[RATE_LIMIT_RECOVERY_STORAGE_KEY]
      : null;
    if (!task || task.completedAt) return null;
    const senderTabId = sender && sender.tab && Number.isInteger(sender.tab.id) ? sender.tab.id : null;
    if (Number.isInteger(task.tabId) && Number.isInteger(senderTabId) && task.tabId !== senderTabId) return null;
    if (now() - Math.max(0, Number(task.createdAt) || 0) > 30 * 60 * 1000) {
      try { await chrome.storage.local.remove(RATE_LIMIT_RECOVERY_STORAGE_KEY); } catch (_) {}
      return null;
    }
    return task;
  }

  async function completeRateLimitRecoveryTask(taskId) {
    const stored = await chrome.storage.local.get(RATE_LIMIT_RECOVERY_STORAGE_KEY);
    const task = stored && stored[RATE_LIMIT_RECOVERY_STORAGE_KEY] && typeof stored[RATE_LIMIT_RECOVERY_STORAGE_KEY] === 'object'
      ? stored[RATE_LIMIT_RECOVERY_STORAGE_KEY]
      : null;
    if (!task) return false;
    if (taskId && String(task.id || '') !== String(taskId)) return false;
    await chrome.storage.local.remove(RATE_LIMIT_RECOVERY_STORAGE_KEY);
    return true;
  }

  // 6.9.2: tôn trọng mốc thử lại đã lưu (15 giây khi lỗi tạm thời, 10 phút khi server từ chối hẳn).
  function rateLimitReturnRetryDue(active) {
    const retryAt = Math.max(0, Number(active && active.rateLimitReturnRetryAt) || 0);
    if (retryAt > 0) return now() >= retryAt;
    const lastTry = Math.max(0, Number(active && active.rateLimitReturnStartedAt) || 0);
    return !lastTry || now() - lastTry >= 15000;
  }
  // 6.9.6: lượt trả khách rate-limit đang chạy THẬT trong service worker này. Chrome tắt ngầm worker giữa chừng thì biến này
  // mất, trạng thái lưu kẹt 'pushing' → coi là gián đoạn sau 90 giây và thử lại cùng upload_id (server trả biên nhận cũ, không trùng khách).
  let rateLimitReturnInFlight = null;
  const RATE_LIMIT_RETURN_STALE_MS = 90 * 1000;
  function rateLimitReturnStale(active) {
    if (!active || active.rateLimitReturnStatus !== 'pushing') return false;
    if (rateLimitReturnInFlight && rateLimitReturnInFlight === active) return false;
    const last = Math.max(Number(active.rateLimitReturnStartedAt) || 0, Number(active.rateLimitReturnTouchAt) || 0);
    return !last || now() - last >= RATE_LIMIT_RETURN_STALE_MS;
  }
  function rateLimitReturnNeedsRetry(active) {
    if (!active) return false;
    if (active.rateLimitReturnStatus === 'failed') return rateLimitReturnRetryDue(active);
    return rateLimitReturnStale(active);
  }
  async function returnRateLimitCustomersWithRetry(activeCampaign) {
    rateLimitReturnInFlight = activeCampaign;
    try { return await returnRateLimitCustomersWithRetryInner(activeCampaign); }
    finally { if (rateLimitReturnInFlight === activeCampaign) rateLimitReturnInFlight = null; }
  }
  async function returnRateLimitCustomersWithRetryInner(activeCampaign) {
    let lastError = null;
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      if (!campaign || campaign !== activeCampaign) throw new Error('Chiến dịch đã thay đổi trong lúc trả khách rate-limit.');
      try {
        activeCampaign.rateLimitReturnRetryAt = 0;
        activeCampaign.rateLimitReturnAttempt = attempt;
        activeCampaign.rateLimitReturnTouchAt = now();
        await persistCampaign();
        return await returnPendingCustomersToServer(activeCampaign, 'facebook_rate_limit');
      } catch (error) {
        lastError = error;
        activeCampaign.rateLimitReturnAttempt = attempt;
        activeCampaign.rateLimitReturnError = cleanText(imageReturnErrorText(error), 2000);
        // 6.9.2: server từ chối hẳn (4xx) thì thử lại liền vô ích — dừng vòng 1/2/4 giây.
        if (imageReturnRejectedForGood(error)) break;
        activeCampaign.rateLimitReturnRetryAt = attempt < 4 ? now() + attempt * 1500 : 0;
        await persistCampaign();
        if (attempt < 4) await new Promise((resolve) => setTimeout(resolve, attempt * 1500));
      }
    }
    throw lastError || new Error('Không thể trả khách chưa gửi về server.');
  }

  // BẢN SỬA 2026-09-18: Khi Facebook giới hạn/tạm chặn:
  // 1) dừng đúng khách hiện tại, không tăng index;
  // 2) trả toàn bộ khách CHƯA GỬI của PAGE hiện tại về server;
  // 3) chỉ khi server xác nhận nhận đủ mới xóa campaign;
  // 4) phát sự kiện cho PHẦN 1 tự GỬI RANDOM và loại PAGE vừa bị giới hạn.
  // Nếu bước trả khách lỗi thì giữ nguyên campaign paused để không mất dữ liệu.
  async function pauseForFacebookRateLimit(activeCampaign, reason) {
    if (!campaign || campaign !== activeCampaign) return;
    clearNativeTimer();
    clearAlarm();
    if (Number(activeCampaign.runStartedAt) > 0) {
      activeCampaign.elapsedMs = Math.max(0, Number(activeCampaign.elapsedMs) || 0) +
        Math.max(0, now() - Number(activeCampaign.runStartedAt));
      activeCampaign.runStartedAt = 0;
    }
    const excludedPageId = cleanText(activeCampaign.pageId, 100).replace(/\D+/g, '');
    activeCampaign.status = 'paused';
    activeCampaign.processing = false;
    activeCampaign.dueAt = 0;
    activeCampaign.lastError = cleanText(reason || 'Facebook đang giới hạn thao tác.', 2000);
    activeCampaign.pauseReason = 'facebook_rate_limit';
    if (ArmktCommerce.demoQueue) { // Demo không có kho để trả khách: giữ nguyên chiến dịch, tạm dừng, nói rõ lý do (không đặt 'pushing' để nền không tự trả khách)
      const left = Math.max(0, Math.min(activeCampaign.limit, activeCampaign.customers.length) - activeCampaign.index);
      activeCampaign.rateLimitReturnStatus = '';
      activeCampaign.lastError = 'Facebook đang giới hạn gửi tin nên đã tạm dừng. Còn ' + left + ' khách chưa gửi, vẫn được giữ nguyên. Chờ khoảng 10–30 phút rồi bấm TIẾP TỤC GỬI.';
      await persistCampaign();
      sendEvent('paused', { alertMessage: activeCampaign.lastError });
      sendAutoRMKTStatusHeartbeat('facebook_rate_limit_paused').catch(() => {});
      try {
        const profileName = await getAutoRMKTProfileName();
        Promise.resolve(chrome.notifications.create(`armkt_facebook_rate_limit_${Date.now()}`, { type: 'basic', iconUrl: chrome.runtime.getURL('icon/icon.png'),
          title: 'AutoRMKT TâmLAG - FACEBOOK ĐANG GIỚI HẠN', message: (profileName ? profileName + ' - ' : '') + activeCampaign.lastError, priority: 2 })).catch(() => {});
      } catch (_) {}
      return;
    }
    activeCampaign.rateLimitReturnStartedAt = now();
    activeCampaign.rateLimitReturnTouchAt = now();
    activeCampaign.rateLimitReturnStatus = 'pushing';
    activeCampaign.rateLimitReturnError = '';
    await persistCampaign();
    sendEvent('facebook_rate_limit_paused', { alertMessage: activeCampaign.lastError, excludedPageId });
    sendAutoRMKTStatusHeartbeat('facebook_rate_limit_paused').catch(() => {});

    let returnResult = null;
    try {
      returnResult = await returnRateLimitCustomersWithRetry(activeCampaign);
    } catch (pushError) {
      if (campaign === activeCampaign) {
        activeCampaign.rateLimitReturnStatus = 'failed';
        // 6.9.2: lỗi tạm thời thử lại sau 15 giây; server từ chối hẳn thì 10 phút mới thử lại, giữ nguyên khách.
        const rejectedForGood = imageReturnRejectedForGood(pushError);
        activeCampaign.rateLimitReturnRejected = rejectedForGood;
        activeCampaign.rateLimitReturnRetryAt = rejectedForGood
          ? now() + 10 * 60000
          : Math.max(0, Number(activeCampaign.rateLimitReturnStartedAt) || 0) + 15000;
        activeCampaign.rateLimitReturnError = cleanText(imageReturnErrorText(pushError), 2000);
        const baseReason = String(reason || 'Facebook đang giới hạn thao tác.').split(' | ')[0];
        activeCampaign.lastError = cleanText(
          `${baseReason} | Chưa trả được khách chưa gửi về server: ${activeCampaign.rateLimitReturnError}`,
          2000
        );
        await persistCampaign();
        sendEvent('facebook_rate_limit_paused', {
          alertMessage: activeCampaign.lastError,
          excludedPageId,
          serverReturnFailed: true
        });
        sendAutoRMKTStatusHeartbeat('facebook_rate_limit_return_failed').catch(() => {});
      }
      return;
    }

    if (!campaign || campaign !== activeCampaign) return;

    activeCampaign.rateLimitReturnStatus = 'done';
    activeCampaign.rateLimitReturnError = '';
    activeCampaign.rateLimitReturnCompletedAt = now();
    activeCampaign.rateLimitReturnCount = Math.max(0, Number(returnResult && returnResult.returnedCount) || 0);
    await persistCampaign();

    /*
     * BẢN SỬA 2026-10-12: KHÓA THỨ TỰ FACEBOOK GIỚI HẠN TẦN SUẤT.
     * Chụp tab + state cần bàn giao trước, nhưng CHƯA phát event random. Phải xóa campaign
     * PAGE lỗi khỏi background và persist trạng thái sạch trước; chỉ sau đó mới báo PHẦN 1
     * tự GỬI RANDOM. Nhờ vậy PAGE random mới không thể khởi động chồng lên campaign cũ.
     * excludedPageId vẫn được truyền xuyên suốt để addon lọc DOM và PHP lọc server.
     */
    const rateLimitTabId = Number.isInteger(activeCampaign.tabId) ? activeCampaign.tabId : null;
    const rateLimitReturnedState = publicState({
      returnedCount: activeCampaign.rateLimitReturnCount,
      excludedPageId,
      excludedPageName: cleanText(activeCampaign.pageName, 500),
      alertMessage: activeCampaign.lastError
    });

    campaign = null;
    clearNativeTimer();
    clearAlarm();
    clearNetworkRetryAlarm();
    await persistCampaign();

    // Chỉ tới đây mới cho giao diện lấy PAGE RANDOM khác. Nếu server trả khách thất bại,
    // luồng đã return ở phía trên và tuyệt đối không đi tới event này.
    // Lưu recovery bền vững trước khi phát event để reload/mất runtime message vẫn tự chạy tiếp được.
    const rateLimitRecoveryTask = await saveRateLimitRecoveryTask(rateLimitTabId, rateLimitReturnedState);
    rateLimitReturnedState.recoveryTaskId = rateLimitRecoveryTask.id;
    sendEventToTab(rateLimitTabId, 'facebook_rate_limit_customers_returned', rateLimitReturnedState);

    try {
      const iconUrl = chrome.runtime.getURL('icon/icon.png');
      const profileName = await getAutoRMKTProfileName();
      const detail = `Đã trả ${Math.max(0, Number(activeCampaign.rateLimitReturnCount) || 0)} khách chưa gửi về server và tự chuyển sang PAGE random khác.`;
      Promise.resolve(chrome.notifications.create(`armkt_facebook_rate_limit_${Date.now()}`, {
        type: 'basic',
        iconUrl,
        title: 'AutoRMKT TâmLAG - FACEBOOK ĐANG GIỚI HẠN',
        message: profileName ? `${profileName} - ${detail}` : detail,
        priority: 2
      })).catch(() => {});
    } catch (_) {}
  }

  // BẢN SỬA 2026-09-18: Khi checkpoint làm request đọc cấu hình PHP đúng thời điểm lỗi
  // thất bại, dùng snapshot runtime gần nhất của đúng PAGE làm đường dự phòng. Chỉ
  // dùng cache khi request PHP THẤT BẠI; nếu PHP trả hợp lệ và công tắc đang TẮT
  // thì tuyệt đối tôn trọng FALSE, không lấy cache cũ ghi đè.
  async function applyRecentRuntimeCacheForLoginPush(activeCampaign) {
    return false;
  }

  async function persistFacebookSessionPendingRecovery(activeCampaign, reason) {
    if (!activeCampaign || campaign !== activeCampaign) return null;
    const total = Math.min(
      Math.max(0, Number(activeCampaign.limit) || 0),
      Array.isArray(activeCampaign.customers) ? activeCampaign.customers.length : 0
    );
    const sentCount = Math.max(0, Math.min(Number(activeCampaign.index) || 0, total));
    const pendingCustomers = Array.isArray(activeCampaign.customers)
      ? activeCampaign.customers
          .slice(sentCount, total)
          .map((item) => cleanText(item && item.raw, 4000).trim())
          .filter(Boolean)
      : [];

    const previous = (await chrome.storage.local.get(AUTORMKT_LOGIN_RECOVERY_PENDING_KEY))[AUTORMKT_LOGIN_RECOVERY_PENDING_KEY];
    if (!isLoginReturnCampaign(activeCampaign)) throw loginReturnError('Chiến dịch đã thay đổi trước khi lưu khách. Giữ nguyên dữ liệu để kiểm tra.', true);
    if (previous && previous.campaign_id === activeCampaign.id) return previous;
    if (previous && previous.server_returned !== true) throw loginReturnError('Còn bản lưu khách của chiến dịch trước chưa bàn giao. Giữ nguyên cả hai chiến dịch để kiểm tra.', true);
    const snapshot = {
      version: 3,
      profile_name: normalizeProfileName(activeCampaign.loginReturnProfileName),
      server_returned: false,
      refill: true, // 3.1.7: F5 được nạp lại danh sách này ở Bước 1 cho tới khi khách có nơi khác giữ
      tab_id: activeCampaign.tabId,
      campaign_id: cleanText(activeCampaign.id, 180),
      page_id: cleanText(activeCampaign.pageId, 100).replace(/\D+/g, ''),
      page_name: cleanText(activeCampaign.pageName, 500),
      pending_customers: pendingCustomers,
      pending_count: pendingCustomers.length,
      reason: cleanText(reason || activeCampaign.lastError || 'Facebook checkpoint', 2000),
      saved_at: now()
    };
    await chrome.storage.local.set({ [AUTORMKT_LOGIN_RECOVERY_PENDING_KEY]: snapshot });
    return snapshot;
  }

  // BẢN SỬA 2026-10-15 - v2.0.8: Nếu lúc checkpoint cờ runtime chưa kịp đồng bộ
  // nên campaign đã dừng với loginReturnStatus=disabled, khi PHP được đọc lại và xác nhận
  // switch đang BẬT thì trả khách ngay mà không dựng lại toàn bộ sự cố/email/incident lần nữa.
  async function forceFacebookSessionPendingReturn(activeCampaign, source = 'runtime_login_push_enabled') {
    if (!activeCampaign || campaign !== activeCampaign) {
      return { ok: false, applied: false, reason: 'campaign_changed' };
    }
    if (activeCampaign.status !== 'paused' || activeCampaign.pauseReason !== 'facebook_session') {
      return { ok: true, applied: false, reason: 'no_paused_facebook_session' };
    }
    // Nhánh disabled được kích hoạt tại đây. v2.2.8 đưa failed sang bộ phục hồi riêng:
    // kiểm tra biên nhận và dùng cùng upload_id/chunk; không gửi bằng mã mới.
    if (activeCampaign.loginLocalRecoveryPrepared || String(activeCampaign.loginReturnStatus || '') !== 'disabled') {
      return { ok: true, applied: false, reason: 'return_status_not_disabled' };
    }

    activeCampaign.pushUnsentOnLoginError = true;
    activeCampaign.loginReturnStartedAt = now(); activeCampaign.loginReturnStatus = 'queued'; activeCampaign.loginReturnRetryAt = 0;
    await persistCampaign(true);
    const completed = await attemptLoginReturnRecovery(source, true);
    return { ok: completed, applied: true, waiting: !completed };
  }

  async function pauseForFacebookProblem(activeCampaign, reason) {
    if (!campaign || campaign !== activeCampaign) return;

    // BẢN SỬA 2026-09-16: LỖI ĐĂNG NHẬP phải đọc lại CÀI ĐẶT SẢN PHẨM
    // NGAY tại thời điểm lỗi. Tránh trường hợp campaign đã chạy từ trước khi
    // người dùng bật "KHI LỖI ĐĂNG NHẬP ĐẨY KHÁCH CHƯA GỬI LÊN SERVER"
    // nên snapshot cũ vẫn giữ false và chỉ hiện popup tạm dừng thông thường.
    let loginRuntimeRefreshConfirmed = false;
    try {
      const loginRuntimeSettings = await refreshPhpProductRuntimeSettings('facebook_session_error_immediate');
      loginRuntimeRefreshConfirmed = !!(loginRuntimeSettings && loginRuntimeSettings.ok === true && loginRuntimeSettings.skipped !== true);
    } catch (_) {}
    if (!campaign || campaign !== activeCampaign) return;

    // Nếu đúng lúc Facebook mất phiên làm request cấu hình PHP không hoàn tất, lấy
    // cờ đã cache của đúng PAGE. Đây là lỗi thực tế khiến campaign cũ vẫn giữ FALSE
    // và chỉ hiện "ĐÃ TẠM DỪNG" dù trên PHP công tắc đã bật.
    if (!loginRuntimeRefreshConfirmed && activeCampaign.pushUnsentOnLoginError !== true) {
      try { await applyRecentRuntimeCacheForLoginPush(activeCampaign); } catch (_) {}
    }

    /* Không lưu khóa LỖI ĐĂNG NHẬP theo phiên Chrome; lỗi chỉ áp dụng cho trạng thái hiện tại. */
    clearNativeTimer();
    clearAlarm();
    if (Number(activeCampaign.runStartedAt) > 0) {
      activeCampaign.elapsedMs = Math.max(0, Number(activeCampaign.elapsedMs) || 0) +
        Math.max(0, now() - Number(activeCampaign.runStartedAt));
      activeCampaign.runStartedAt = 0;
    }
    activeCampaign.status = 'paused';
    activeCampaign.processing = false;
    activeCampaign.dueAt = 0;
    activeCampaign.lastError = cleanText(reason, 2000);
    activeCampaign.pauseReason = 'facebook_session';
    activeCampaign.facebookSessionIncidentId = makeFacebookSessionIncidentId(activeCampaign);
    activeCampaign.facebookSessionMailStatus = 'sending';
    activeCampaign.facebookSessionMailMessage = '';
    activeCampaign.loginReturnStartedAt = activeCampaign.pushUnsentOnLoginError === true ? now() : 0;
    activeCampaign.loginReturnStatus = activeCampaign.pushUnsentOnLoginError === true ? 'preparing' : 'disabled';
    activeCampaign.loginReturnError = '';

    // Giữ lại tên hồ sơ TRƯỚC khi thêm OUT. Request trả khách phải mang tên đã
    // gắn với campaign lúc phát sinh lỗi; nếu dùng ngay tên mới "... OUT", một số
    // server/kho khách chưa kịp đồng bộ rename sẽ không ghép đúng lượt trả khách.
    let loginReturnProfileName = '';
    try { loginReturnProfileName = await getAutoRMKTProfileName(); } catch (_) {}
    // v2.0.8: lưu bền vững tên hồ sơ TRƯỚC khi tự thêm OUT để lớp dự phòng
    // vẫn trả khách bằng đúng profile_name của campaign ban đầu.
    activeCampaign.loginReturnProfileName = normalizeProfileName(loginReturnProfileName);

    // Khi lỗi đăng nhập, tự đổi TÊN HỒ SƠ CHROME thành "<tên hiện tại> OUT".
    // Giao diện vẫn đổi tên ngay như cũ, nhưng luồng trả khách bên dưới dùng snapshot
    // loginReturnProfileName để không bị race với request profile_name_rename.
    try {
      await ensureAutoRMKTProfileMarkedOut();
    } catch (_) {}

    // Lưu bản phục hồi TRƯỚC mọi request lên SERVER. Vì vậy kể cả người dùng F5
    // ngay lúc checkpoint vừa xuất hiện hoặc request trả khách đang chạy, danh sách
    // CHƯA GỬI vẫn còn trong chrome.storage.local để giao diện khôi phục lại.
    try {
      await persistFacebookSessionPendingRecovery(activeCampaign, reason);
    } catch (_) {}

    await persistCampaign();

    /*
     * Khóa trạng thái LỖI ĐĂNG NHẬP trên PHP trước khi xóa campaign cục bộ.
     * Bản PHP hiện tại giữ lỗi này đến phiên ĐỒNG HỒ RMKT kế tiếp; await ở đây
     * tránh trường hợp campaign bị xóa trước khi heartbeat kịp chụp dữ liệu lỗi.
     */
    try {
      await sendAutoRMKTStatusHeartbeat('facebook_session_error');
    } catch (_) {}

    /*
     * Các KHÁCH LỖI thực tế đã phát sinh trước thời điểm mất đăng nhập vẫn dùng
     * cơ chế đồng bộ cũ. Khách hiện tại và toàn bộ phần CHƯA GỬI không bị coi là
     * khách lỗi; chúng được trả nguyên vẹn về KHO KHÁCH của đúng PAGE bên dưới.
     */
    try {
      await syncFailedCustomersIfEligible(activeCampaign, 'automatic_error_pause_facebook_session');
    } catch (_) {}

    try {
      const iconUrl = chrome.runtime.getURL('icon/icon.png');
      const profileName = await getAutoRMKTProfileName();
      Promise.resolve(chrome.notifications.create(`armkt_facebook_pause_${Date.now()}`, {
        type: 'basic',
        iconUrl,
        title: 'AutoRMKT TâmLAG - LỖI ĐĂNG NHẬP',
        message: `${profileName} - ${activeCampaign.lastError}`,
        priority: 2
      })).catch(() => {});
    } catch (_) {}

    // Gửi email song song; không bắt giao diện phải chờ email xong mới về PHẦN 1.
    const mailPromise = sendFacebookSessionAlertMail(
      activeCampaign,
      activeCampaign.lastError,
      activeCampaign.facebookSessionIncidentId
    ).catch((mailError) => ({
      ok: false,
      error: cleanText(mailError && mailError.message ? mailError.message : String(mailError), 1000)
    }));

    // Cấu hình theo SẢN PHẨM: khi TẮT, chỉ giữ campaign ở LỖI ĐĂNG NHẬP.
    // Không trả pending về server và không xóa campaign, để người dùng đăng nhập lại rồi tiếp tục.
    if (activeCampaign.pushUnsentOnLoginError !== true && loginRuntimeRefreshConfirmed) {
      activeCampaign.loginReturnStatus = 'disabled';
      activeCampaign.loginReturnError = '';
      await persistCampaign();
      sendEvent('facebook_session_paused', {
        alertMessage: activeCampaign.lastError,
        serverReturnSkipped: true
      });
      await mailPromise.catch(() => {});
      return;
    }

    activeCampaign.loginReturnStatus = 'queued'; activeCampaign.loginReturnRetryAt = 0;
    await persistCampaign();
    await attemptLoginReturnRecovery('login_error_immediate', true);
    await mailPromise.catch(() => {});
  }

  async function applyRecentRuntimeCacheForImagePush(activeCampaign) {
    return false;
  }

  // Khi BẮT BUỘC GỬI KÈM ẢNH đang bật mà gửi ảnh lỗi:
  // - Tạm dừng ngay, không tăng index và không ghi khách hiện tại vào Lỗi.
  // - Giữ nguyên khách để khi bấm Tiếp tục sẽ thử lại đúng khách đó.
  // - Hiện thông báo trình duyệt để người dùng biết ngay cả khi tab bị che.
  async function pauseForImageError(activeCampaign, reason, item) {
    if (!campaign || campaign !== activeCampaign) return;

    // BẢN SỬA 2026-09-17: luôn đọc lại cài đặt SẢN PHẨM đúng tại thời điểm
    // image_error. Đây là nguồn quyết định cuối cùng, không phụ thuộc localStorage
    // hoặc việc content script đã kịp đồng bộ switch hay chưa.
    let runtimeRefreshConfirmed = false;
    try {
      const runtimeRefresh = await refreshPhpProductRuntimeSettings('image_error_immediate');
      runtimeRefreshConfirmed = !!(runtimeRefresh && runtimeRefresh.ok === true && runtimeRefresh.skipped !== true);
    } catch (_) {}
    if (!campaign || campaign !== activeCampaign) return;
    if (!runtimeRefreshConfirmed && activeCampaign.pushUnsentOnImageError !== true) {
      await applyRecentRuntimeCacheForImagePush(activeCampaign);
    }

    clearNativeTimer();
    clearAlarm();
    if (Number(activeCampaign.runStartedAt) > 0) {
      activeCampaign.elapsedMs = Math.max(0, Number(activeCampaign.elapsedMs) || 0) +
        Math.max(0, now() - Number(activeCampaign.runStartedAt));
      activeCampaign.runStartedAt = 0;
    }

    const retryDelayMs = getImageRetryDelayMs(activeCampaign);
    const retryMinutes = getImageRetryMinutes(activeCampaign);
    const retryStartedAt = now();
    const retryAt = retryStartedAt + retryDelayMs;
    activeCampaign.status = 'paused';
    activeCampaign.processing = false;
    activeCampaign.dueAt = retryAt;
    activeCampaign.lastError = cleanText(reason || 'Lỗi gửi ảnh.', 2000);
    activeCampaign.pauseReason = 'image_error';
    activeCampaign.imageSwitchUnconfirmed = false; // Demo: không đẩy khách lên server
    activeCampaign.imageReturnStartedAt = 0;
    activeCampaign.imageReturnStatus = activeCampaign.pushUnsentOnImageError === true ? 'queued' : 'disabled';
    activeCampaign.imageReturnError = '';
    // Lưu MỐC THỜI GIAN TUYỆT ĐỐI lúc phát sinh lỗi ảnh. Mốc này phải tồn tại
    // xuyên suốt khi Chrome tắt/mở lại; tuyệt đối không tính lại từ thời điểm mở Chrome.
    activeCampaign.imageErrorOccurredAt = retryStartedAt;
    activeCampaign.imageRetryStartedAt = retryStartedAt;
    activeCampaign.imageRetryAt = retryAt;
    activeCampaign.imageRetryCount = Math.max(0, Number(activeCampaign.imageRetryCount) || 0) + 1;
    activeCampaign.imageRetryWaitingForSchedule = false;
    activeCampaign.schedulePausePeriods = [];
    if (!(await saveImageErrorCheckpoint(activeCampaign))) return;

    const pendingStatusHeartbeat = statusHeartbeatInFlight;
    if (pendingStatusHeartbeat) {
      Promise.resolve(pendingStatusHeartbeat)
        .catch(() => {})
        .finally(() => {
          setTimeout(() => {
            sendAutoRMKTStatusHeartbeat('image_error_paused').catch(() => {});
          }, 0);
        });
    } else {
      sendAutoRMKTStatusHeartbeat('image_error_paused').catch(() => {});
    }

    try {
      await syncFailedCustomersIfEligible(activeCampaign, 'automatic_error_pause_image');
    } catch (_) {}

    // Khi switch TẮT: giữ nguyên hành vi cũ, paused và tự thử lại đúng khách hiện tại.
    if (activeCampaign.pushUnsentOnImageError !== true) {
      activeCampaign.imageReturnStatus = 'disabled';
      await persistCampaign();
      sendEvent('image_error_paused', {
        alertMessage: activeCampaign.lastError,
        imageRetryAt: retryAt,
        imageRetryMinutes: retryMinutes,
        imageRetryDelayMs: retryDelayMs,
        imageRetryCount: activeCampaign.imageRetryCount,
        result: {
          success: false,
          imageError: true,
          error: activeCampaign.lastError,
          customer: item && item.raw ? item.raw : ''
        }
      });
      armImageRetryWake(activeCampaign, retryAt, 'image_retry_scheduled');
      // ĐÓNG HỒ SƠ phải là thao tác SAU CÙNG của toàn bộ luồng lỗi ảnh.
      // Chỉ ghi nhớ trigger tại đây; lệnh đóng thực sự được gửi ở cuối hàm,
      // sau khi toàn bộ persist/event/thông báo cũ bên dưới đã xử lý xong.
      activeCampaign.__profileCloseAfterImageErrorTrigger = 'image_error_paused_no_push';
    } else {
      // Khi switch BẬT: background tự trả pending trực tiếp lên SERVER. Không click
      // nút giao diện, không chờ PHẦN 1 và không phụ thuộc tab đang render ở bước nào.
      let returnResult = null;
      try {
        returnResult = await returnImageErrorPendingCustomersOnce(activeCampaign);
      } catch (pushError) {
        if (campaign === activeCampaign) {
          activeCampaign.imageReturnStatus = 'failed';
          activeCampaign.imageReturnError = cleanText(
            pushError && pushError.message ? pushError.message : String(pushError),
            2000
          );
          activeCampaign.lastError = cleanText(
            `${reason || 'Lỗi gửi ảnh.'} | Chưa trả được khách chưa gửi về server: ${imageReturnErrorText(pushError)}`,
            2000
          );
          await persistCampaign();
          sendEvent('image_error_paused', {
            alertMessage: activeCampaign.lastError,
            serverReturnFailed: true,
            imageRetryAt: retryAt,
            imageRetryMinutes: retryMinutes,
            imageRetryDelayMs: retryDelayMs,
            imageRetryCount: activeCampaign.imageRetryCount
          });
          // Giữ nguyên campaign và lịch retry để tuyệt đối không mất khách.
          armImageRetryWake(activeCampaign, retryAt, 'image_retry_scheduled');
          // VERSION 2.5.1 thay hành vi cũ: trả khách thất bại luôn giữ mở hồ sơ.
          // Giữ campaign để thử lại bàn giao, kể cả khi công tắc đóng đang bật.
          holdImageErrorForReturn(activeCampaign, pushError);
        }
        return;
      }

      if (!campaign || campaign !== activeCampaign) return;

      await finishImageErrorReturn(activeCampaign, returnResult, 'image_error_immediate');
      return;
    }

    try {
      const iconUrl = chrome.runtime.getURL('icon/icon.png');
      const profileName = await getAutoRMKTProfileName();
      const pushed = activeCampaign.pushUnsentOnImageError === true && activeCampaign.imageReturnStatus === 'done';
      const detail = pushed
        ? `Đã đẩy ${Math.max(0, Number(activeCampaign.imageReturnCount) || 0)} khách chưa gửi lên server`
        : (activeCampaign.lastError && activeCampaign.lastError !== 'Lỗi gửi ảnh.'
          ? `Đã tạm dừng. Sẽ tự thử lại sau ${retryMinutes} phút. ${activeCampaign.lastError}`
          : `Đã tạm dừng gửi tin và sẽ tự thử lại đúng khách này sau ${retryMinutes} phút`);

      await Promise.resolve(chrome.notifications.create(`armkt_image_error_pause_${Date.now()}`, {
        type: 'basic',
        iconUrl,
        title: 'AutoRMKT TâmLAG - LỖI GỬI ẢNH / VIDEO',
        message: profileName ? `${profileName} - ${detail}` : detail,
        priority: 2
      })).catch(() => {});
    } catch (_) {}

    // BẢN SỬA 2026-10-14: ĐÓNG HỒ SƠ KHI LỖI GỬI ẢNH luôn thực hiện SAU CÙNG.
    // Tới đây toàn bộ logic cũ của nhánh lỗi ảnh đã chạy xong: trạng thái/campaign
    // đã persist, retry/timer đã xử lý, event và thông báo đã được phát. Chỉ lúc này
    // mới yêu cầu PHP kiểm tra switch lần cuối và đưa action=close cho TOOL AHK.
    const closeTriggerAfterAllImageErrorHandling = cleanText(
      activeCampaign && activeCampaign.__profileCloseAfterImageErrorTrigger,
      100
    );
    if (activeCampaign && Object.prototype.hasOwnProperty.call(activeCampaign, '__profileCloseAfterImageErrorTrigger')) {
      try { delete activeCampaign.__profileCloseAfterImageErrorTrigger; } catch (_) {}
    }
    if (closeTriggerAfterAllImageErrorHandling) {
      if (!(await saveImageErrorCheckpoint(activeCampaign))) return;
      try { await closeProfileAfterImageError(activeCampaign, closeTriggerAfterAllImageErrorHandling); } catch (_) {}
    }
  }

  async function syncFailedCustomersIfEligible(activeCampaign, triggerReason) {
    return {queued:false,localOnly:true,reason:'demo_local_only'};
  }

  async function notifyDemoCampaign(kind, active) {
    if(!active)return;
    try {
      const saved=await chrome.storage.local.get('armkt_chrome_profile_name');
      const label=String(saved.armkt_chrome_profile_name||'Demo');
      const done=kind==='done';
      await chrome.notifications.create('armkt_demo_'+kind+'_'+String(active.id),{
        type:'basic',iconUrl:chrome.runtime.getURL('icon/icon.png'),
        title:label+' — '+(done?'GỬI HOÀN TẤT':'ĐÃ TẠM DỪNG'),
        message:done?'PAGE '+String(active.pageName||active.pageId)+': '+active.successes.length+' thành công, '+active.failures.length+' lỗi.':'Đã lưu tiến trình tại hồ sơ Chrome. Bấm Tiếp tục để gửi tiếp.',
        priority:1
      });
    }catch(_){}
  }

  async function finishCampaign(reason, expectedCampaign) {
    if (!campaign) return;
    if (expectedCampaign && campaign !== expectedCampaign) return;
    clearNativeTimer();
    clearAlarm();
    // Chốt phần thời gian của lượt chạy hiện tại trước khi kết thúc.
    if (Number(campaign.runStartedAt) > 0) {
      campaign.elapsedMs = Math.max(0, Number(campaign.elapsedMs) || 0) +
        Math.max(0, now() - Number(campaign.runStartedAt));
      campaign.runStartedAt = 0;
    }
    campaign.status = reason === 'cancelled' ? 'cancelled' : 'done';
    campaign.dueAt = 0;
    campaign.processing = false;
    await persistCampaign();

    /*
     * Chỉ khi chiến dịch hoàn tất bình thường mới khóa khách gửi lỗi vĩnh viễn.
     * Danh sách được ghi vào outbox trước; kể cả mất mạng hoặc service worker
     * bị khởi động lại, alarm 5 phút sẽ tiếp tục gửi cho tới khi PHP xác nhận.
     */
    if (reason !== 'cancelled') {
      try {
        await syncFailedCustomersIfEligible(campaign, 'campaign_done');
      } catch (_) {}
    }

    if (reason !== 'cancelled' && ArmktCommerce.demoQueue && campaign.demoQueue) {
      // 3.1.2: xong lượt → báo xong khách cuối + đóng lượt trên máy chủ (không chờ; lỗi mạng thì máy chủ tự xóa sau 3 ngày).
      const doneCampaign = campaign;
      ArmktCommerce.demoQueue.close(doneCampaign, Math.min(doneCampaign.limit, doneCampaign.customers.length)).catch(() => {});
    }
    if(reason !== 'cancelled')await notifyDemoCampaign('done',campaign);
    sendEvent(reason === 'cancelled' ? 'cancelled' : 'done');
    if (reason === 'cancelled') sendAutoRMKTStatusHeartbeat('campaign_cancelled').catch(() => {});
    else syncCompletedStatusForContinue().catch(() => {});
  }

  // BẢN SỬA 2026-09-15: Không cho vị trí gửi bị quay lùi sau khi
  // facebook_rate_limit_paused / service worker khôi phục. Số khách đã xử lý
  // được suy ra tối thiểu từ successes + failures; campaign.index chỉ có thể
  // tiến lên, tuyệt đối không giảm về 0 khiến gửi lại khách từ đầu.
  function reconcileProcessedCustomerIndex(activeCampaign) {
    if (!activeCampaign || !Array.isArray(activeCampaign.customers)) return 0;
    const total = Math.min(
      Math.max(0, Number(activeCampaign.limit) || 0),
      activeCampaign.customers.length
    );
    const storedIndex = Math.max(0, Math.min(Number(activeCampaign.index) || 0, total));
    const successCount = Array.isArray(activeCampaign.successes) ? activeCampaign.successes.length : 0;
    const failureCount = Array.isArray(activeCampaign.failures) ? activeCampaign.failures.length : 0;
    const processedCount = Math.max(0, Math.min(successCount + failureCount, total));
    const safeIndex = Math.max(storedIndex, processedCount);
    activeCampaign.index = safeIndex;
    return safeIndex;
  }

  // VERSION 2.5.2: khóa sản phẩm trước START/RESUME và trước lượt gửi; lỗi mạng giữ khách tại chỗ.
  // v2.2.7: Retry chỉ áp dụng yêu cầu ĐỌC xác nhận sản phẩm, không phát lại request gửi tin.
  let profileProductCheckCache = null;
  function profileProductError(message, retryable = false, code = '') {
    const error = new Error(message);
    error.profileProductCheck = true;
    error.retryableProfileProduct = retryable;
    error.connectionCode = code;
    return error;
  }
  function isRecoverableProfileProductError(error) {
    if (!error) return false;
    // 3.7.3: server cấp phép chập chờn/chậm (commerce-license đánh dấu transient sau khi đã tự thử lại).
    if (error.transient === true) return true;
    if (error.profileProductCheck === true) return error.retryableProfileProduct === true;
    const name = String(error.name || '').toLowerCase();
    const message = String(error.message || error).toLowerCase();
    return name === 'aborterror' || name === 'timeouterror' || isLikelyNetworkTransportError(error) ||
      /signal is aborted|operation was aborted|request (?:was )?aborted|request timed out|timeout|timed out|failed to fetch|fetch failed|networkerror|network error|load failed|http\s+404\b/.test(message);
  }
  function profileProductConnectionMessage(error) {
    if(error?.maintenance===true)return globalThis.ArmktMaintenance?.kind?.()==='pancake_sync'?'ĐANG ĐỒNG BỘ THẺ PANCAKE • Đã giữ nguyên danh sách và vị trí gửi. Tự kiểm tra lại sau 60 giây; xong tự chạy tiếp.':'SERVER ĐANG BẢO TRÌ • Đã giữ nguyên danh sách và vị trí gửi. Tự kiểm tra lại sau 60 giây.'; // 5.4.4 (web): khóa lúc đồng bộ thẻ Pancake
    const code = error && error.connectionCode;
    const missingApi = Number(error && error.httpStatus) === 404 || /http\s+404\b/i.test(String(error && error.message || ''));
    const timeout = code === 'timeout' || /abort|timeout|timed out/i.test(String(error && (error.name + ' ' + error.message)));
    const title = missingApi ? 'SERVER TRẢ HTTP 404 • Chưa tìm thấy API xác nhận sản phẩm. Kiểm tra file PHP/đường dẫn server nếu lỗi kéo dài.'
      : timeout ? 'SERVER PHẢN HỒI CHẬM • Yêu cầu xác nhận sản phẩm quá thời gian chờ 10 giây.'
      : code === 'http' ? 'SERVER TẠM THỜI CHƯA SẴN SÀNG • Chưa xác nhận được sản phẩm hồ sơ.'
      : code === 'response' ? 'CHƯA ĐỌC ĐƯỢC PHẢN HỒI SERVER • Chưa xác nhận được sản phẩm hồ sơ.'
      : 'KHÔNG KẾT NỐI ĐƯỢC SERVER • Chưa xác nhận được sản phẩm hồ sơ.';
    return title + ' Đã tạm dừng, giữ nguyên danh sách và vị trí gửi. Tự kiểm tra lại sau 15 giây; chỉ chạy tiếp khi server xác nhận PAGE hợp lệ và lịch cho phép.';
  }
  const PROFILE_PRODUCT_CHECK_ATTEMPTS = 3, PROFILE_PRODUCT_CHECK_RETRY_MS = 10000; // 5.3.6: cách nhau 10 giây (4.9.7: 5 giây)
  async function ensureProfileProductAllowedWithRetry(activeCampaign, generation) {
    let lastError = null;
    for (let attempt = 1; attempt <= PROFILE_PRODUCT_CHECK_ATTEMPTS; attempt += 1) {
      try { return await ensureProfileProductAllowed(activeCampaign.pageId, attempt > 1); }
      catch (error) {
        lastError = error;
        const recoverable = (error?.transient === true || !error?.armktLicenseError) && isRecoverableProfileProductError(error);
        if (!recoverable || attempt >= PROFILE_PRODUCT_CHECK_ATTEMPTS) break;
        await new Promise((resolve) => setTimeout(resolve, PROFILE_PRODUCT_CHECK_RETRY_MS));
        if (!isCurrentCampaignControl(activeCampaign, generation) || activeCampaign.status !== 'running') {
          throw Object.assign(new Error('Chiến dịch đã đổi trạng thái trong lúc thử lại kiểm tra server.'), { armktStaleRetry: true });
        }
      }
    }
    throw lastError;
  }
  async function ensureProfileProductAllowed(pageId, force = false) {
    await ArmktCommerce.assertActive();
    await ArmktCommerce.guard(force);
    return true;
  }

  async function holdForProfileProduct(activeCampaign, error) {
    if (!activeCampaign || campaign !== activeCampaign) return;
    if ((error?.transient === true || !error?.armktLicenseError) && isRecoverableProfileProductError(error)) {
      await pauseForNetworkError(activeCampaign, profileProductConnectionMessage(error), null, 'profile_product');
      return;
    }
    clearNativeTimer(); clearAlarm(); clearNetworkRetryAlarm();
    invalidateNetworkRecovery(activeCampaign);
    const generation = networkRecoveryGeneration(activeCampaign);
    if (Number(activeCampaign.runStartedAt) > 0) activeCampaign.elapsedMs = Math.max(0, Number(activeCampaign.elapsedMs) || 0) + Math.max(0, now() - Number(activeCampaign.runStartedAt));
    activeCampaign.runStartedAt = 0; activeCampaign.status = 'paused'; activeCampaign.processing = false;
    activeCampaign.dueAt = 0;
    activeCampaign.pauseReason = error?.armktLicenseError?'license':'profile_product'; activeCampaign.lastError = cleanText(error && error.message || 'Chưa xác nhận được sản phẩm hồ sơ.', 2000);
    await persistCampaign();
    if (isCurrentCampaignControl(activeCampaign, generation) && activeCampaign.status === 'paused' && ['profile_product','license'].includes(activeCampaign.pauseReason)) sendEvent('paused', { alertMessage: activeCampaign.lastError });
  }

  function restoreLegacyServerConnectionPause(activeCampaign) {
    if (!activeCampaign || activeCampaign.status !== 'paused' || activeCampaign.pauseReason !== 'profile_product' ||
        !isRecoverableProfileProductError({ message: activeCampaign.lastError || '' })) return false;
    activeCampaign.pauseReason = 'network_error';
    activeCampaign.networkRecoveryScope = 'profile_product';
    activeCampaign.networkRecoveryGeneration = networkRecoveryGeneration(activeCampaign) + 1;
    activeCampaign.lastError = profileProductConnectionMessage({ message: activeCampaign.lastError || '' });
    activeCampaign.networkPausedAt = now(); activeCampaign.dueAt = 0;
    return true;
  }

  // Extension reload is a hard boundary; keep every recipient/result/image intact.
  async function pauseForAccountDeleted(error){
    scanRuntime.status='paused';const active=campaign;
    if(!active||active.status==='done')return {ok:true,applied:false};
    invalidateNetworkRecovery(active);clearNativeTimer();clearAlarm();clearNetworkRetryAlarm();
    if(Number(active.runStartedAt)>0)active.elapsedMs=Math.max(0,Number(active.elapsedMs)||0)+Math.max(0,now()-Number(active.runStartedAt));
    active.runStartedAt=0;active.status='paused';active.pauseReason='account_deleted';active.dueAt=0;
    active.imageRetryAt=0;active.imageRetryWaitingForSchedule=false;active.lastError=error.message;
    await persistCampaign(true);sendEvent('paused');return {ok:true,applied:true};
  }
  async function pauseForExtensionReload() {
    const active=campaign;
    if(!active||active.status==='done')return {ok:true,applied:false};
    invalidateNetworkRecovery(active);clearNativeTimer();clearAlarm();
    if(Number(active.runStartedAt)>0){active.elapsedMs=Math.max(0,Number(active.elapsedMs)||0)+Math.max(0,now()-Number(active.runStartedAt));active.runStartedAt=0;}
    // 5.4.8: chiến dịch ĐÃ tạm dừng (mất đăng nhập, lỗi ảnh, chờ mạng…) giữ NGUYÊN lý do dừng — trước đây bị ghi đè thành extension_reload
    // nên tự đăng nhập lại từ chối ("Đang có chiến dịch khác…"). Chỉ chiến dịch đang chạy mới đổi sang extension_reload.
    const keepReason=active.status==='paused'&&active.pauseReason&&active.pauseReason!=='extension_reload'?active.pauseReason:'';
    if(!keepReason)markExtReloadPaused(active);active.status='paused';active.pauseReason=keepReason||'extension_reload';active.dueAt=0;
    active.imageRetryAt=0;active.imageRetryWaitingForSchedule=false;
    active.lastError=globalThis.ArmktExtensionLifecycleBackground?.message||'Tải lại trang để dùng phiên tiện ích mới.';
    await persistCampaign(true);
    try{await ArmktCommerce.scanActivity(false);await ArmktCommerce.syncActivity();}catch(_){}
    sendEvent('paused');sendAutoRMKTStatusHeartbeat('extension_reload_paused').catch(()=>{});
    return {ok:true,applied:true};
  }
  async function pauseForFullAddon(error) {
    scanRuntime.status = 'paused';
    const active = campaign;
    if (!active || active.status === 'done') return {ok:true,applied:false};
    invalidateNetworkRecovery(active);clearNativeTimer();clearAlarm();clearNetworkRetryAlarm();
    if (Number(active.runStartedAt) > 0) active.elapsedMs = Math.max(0, Number(active.elapsedMs)||0) + Math.max(0, now()-Number(active.runStartedAt));
    active.runStartedAt=0;active.status='paused';active.pauseReason='full_required';active.dueAt=0;
    active.imageRetryAt=0;active.imageRetryWaitingForSchedule=false;
    active.lastError=error.message;
    await persistCampaign(true);sendEvent('paused');
    return {ok:true,applied:true};
  }

  // Tool policy for initially closed profiles: save, stop scheduling, drain real requests.
  async function prepareToolReload(){
    scanRuntime.status='paused';
    await pauseForExtensionReload();clearNetworkRetryAlarm();
    const ready=recipientFlights===0&&commerceBusy===0;
    if(ready&&campaign){campaign.processing=false;await persistCampaign(true);}
    return {ready};
  }
  async function ensureExtensionContext(active) {
    const lifecycle=globalThis.ArmktExtensionLifecycleBackground;
    if(!lifecycle)return true;
    const state=await lifecycle.checkTab(active.tabId);
    if(campaign!==active)return false;
    if(state.ready)return true;
    if(state.defer){if(active.status==='running')scheduleNext(1000);return false;}
    await pauseForExtensionReload();
    if(Number.isInteger(active.tabId))lifecycle.show(active.tabId).catch(()=>{});
    return false;
  }

  // Called only by the serialized activation gate after revocation is proven.
  // A persisted processing flag is not proof of a live request in this worker.
  async function pauseForReactivation(){
    scanRuntime.status='paused';const active=campaign;
    if(!active)return {ready:recipientFlights===0&&commerceBusy===0,applied:false};
    if(active.status==='done'){const ready=recipientFlights===0&&commerceBusy===0;if(ready){active.processing=false;await persistCampaign(true);}return {ready,applied:false};}
    invalidateNetworkRecovery(active);clearNativeTimer();clearAlarm();clearNetworkRetryAlarm();
    if(Number(active.runStartedAt)>0)active.elapsedMs=Math.max(0,Number(active.elapsedMs)||0)+Math.max(0,now()-Number(active.runStartedAt));
    active.runStartedAt=0;active.status='paused';active.pauseReason='reactivation';active.dueAt=0;
    active.imageRetryAt=0;active.imageRetryWaitingForSchedule=false;
    active.lastError='Kích hoạt cũ đã hết hiệu lực. Đã giữ nguyên chiến dịch để kích hoạt lại; chỉ tiếp tục khi bạn bấm Tiếp tục.';
    // Let a real outstanding Facebook request finish and save its actual result
    // under the old activation. Never change tokens or erase its processing flag mid-flight.
    const ready=recipientFlights===0&&commerceBusy===0;
    if(ready)active.processing=false;
    await persistCampaign(true);sendEvent('paused');return {ready,applied:true};
  }

  let recipientFlights=0;
  // 3.1.7: hủy chiến dịch phải đợi biết kết quả tin đang gửi dở; không đợi thì khách đó còn trong danh sách CHƯA GỬI và bị gửi lần hai.
  // Quá 30 giây vẫn chưa biết (mạng treo) → tính là KHÁCH LỖI: bỏ khỏi danh sách chưa gửi, không gửi lại. Trả về câu báo cho người dùng.
  async function settleSendBeforeCancel() {
    const active = campaign, sending = () => recipientFlights > 0 || commerceBusy > 0;
    if (!sending()) return '';
    if (active.status === 'running') await manualPauseCampaign();
    const deadline = now() + 30000;
    while (campaign === active && sending() && now() < deadline) await new Promise((r) => setTimeout(r, 200));
    if (campaign !== active || active.processing !== true || !sending()) return '';
    active.failures.push(appendSendTimestamp(active.customers[active.index].raw, now()));
    rememberSent(active, [[String(active.customers[active.index].uid), now()]]);
    active.index += 1;
    active.processing = false;
    return 'Tin đang gửi dở chưa rõ kết quả sau 30 giây. Khách đó được tính là KHÁCH LỖI và bỏ khỏi danh sách để không gửi trùng.';
  }
  /* 3.1.7: khách chưa gửi của chiến dịch này đã có nơi khác giữ (danh sách ở Bước 1 / đã về KHO) → F5 không nạp lại từ bản nhớ lỗi đăng nhập,
   * tránh gửi trùng. Bản nhớ vẫn được giữ nguyên, chỉ tắt dấu refill. */
  async function stopLoginRefill(active) {
    const saved = (await chrome.storage.local.get(AUTORMKT_LOGIN_RECOVERY_PENDING_KEY))[AUTORMKT_LOGIN_RECOVERY_PENDING_KEY];
    if (saved && saved.campaign_id === active.id) await chrome.storage.local.set({ [AUTORMKT_LOGIN_RECOVERY_PENDING_KEY]: Object.assign({}, saved, { refill: false }) });
  }
  // 3.1.7: chiến dịch đã hủy → nền ghi luôn khách chưa gửi vào bản lưu Bước 1; F5 / đóng thẻ đúng lúc đang hủy vẫn còn danh sách.
  async function keepStep1List(active, pending) {
    await stopLoginRefill(active);
    const key = 'armkt_step1_customer_list_persist_v1', old = (await chrome.storage.local.get(key))[key], has = new Set(pending);
    // Khách vượt giới hạn gửi: chiến dịch giấu UID nên chỉ giữ khi biết chắc phần còn lại chưa giao cho chiến dịch.
    const rest = old && old.pageId === String(active.pageId || '') && (old.given === active.id || active.index === 0)
      ? String(old.text || '').split('\n').filter((line) => line && !has.has(line)) : [];
    const lines = pending.concat(rest);
    if (!lines.length) return;
    await chrome.storage.local.set({ [key]: { version: 1, text: lines.join('\n'), pageId: String(active.pageId || ''), pageName: String(active.pageName || ''),
      grantId: '', heldBy: '', leftAt: 0, updatedAt: now(), writer: active.id, given: active.id, scanPage: old && old.given === active.id && old.scanPage || '' } }); // 3.1.8: scanPage = PAGE đã quét
  }
  async function runNext(){recipientFlights++;try{return await runNextOnce();}finally{recipientFlights--;}}
  async function runNextOnce() {
    const activeCampaign = campaign;
    if (!activeCampaign || activeCampaign.status !== 'running') return;
    if (activeCampaign.runtimeSuspendedByProfileClosed === true) return;
    if (activeCampaign.processing) return;
    if(!await ensureExtensionContext(activeCampaign))return;
    if(campaign!==activeCampaign||activeCampaign.status!=='running'||activeCampaign.processing)return;
    const generation = networkRecoveryGeneration(activeCampaign);
    /* 4.9.6: không nhận được kết quả từ server (quá 10 giây, mất mạng, 5xx/404/408/429, bảo trì) thì thử lại ngay,
     * tối đa 3 lần liên tiếp, cách nhau 10 giây (5.3.6; 4.9.7: 5 giây); chỉ khi cả 3 lần lỗi mới TẠM DỪNG (rồi tự thử lại 15 giây/lần như cũ).
     * Server trả lời TỪ CHỐI (hết hạn, PAGE sai sản phẩm…) vẫn dừng ngay, không thử lại. */
    try { await noteServerWait(activeCampaign, () => ensureProfileProductAllowedWithRetry(activeCampaign, generation)); }
    catch (error) { if (error && error.armktStaleRetry) return; if (isCurrentCampaignControl(activeCampaign, generation) && activeCampaign.status === 'running') await holdForProfileProduct(activeCampaign, error); return; }
    if (!isCurrentCampaignControl(activeCampaign, generation) || activeCampaign.status !== 'running' || activeCampaign.processing) return;

    const total = Math.min(activeCampaign.limit, activeCampaign.customers.length);
    reconcileProcessedCustomerIndex(activeCampaign);
    if (activeCampaign.index >= total) {
      await finishCampaign('done', activeCampaign);
      return;
    }

    activeCampaign.processing = true;
    activeCampaign.dueAt = 0;
    await persistCampaign();

    // ACTION_INIT có thể tạo một chiến dịch mới trong lúc request cũ đang chờ.
    // Mọi dữ liệu gửi phải dùng snapshot của đúng chiến dịch đã bắt đầu lượt này.
    const item = activeCampaign.customers[activeCampaign.index];
    sendEvent('sending', { current: item.raw });

    let result;
    try {
      result = await sendCustomer(item, activeCampaign);
    } catch (error) {
      /*
       * 3.7.3: xin phép gửi gặp lỗi TẠM THỜI của server cấp phép (đã tự thử lại mà vẫn lỗi): chưa gửi gì cho khách này
       * (permit luôn đứng trước ảnh/tin nhắn). Tạm dừng kiểu "chờ kết nối server", giữ nguyên khách hiện tại,
       * tự kiểm tra lại mỗi 15 giây và chạy tiếp; permit lặp lại cùng mã lượt gửi không bị tính hai lần.
       */
      if(error?.armktAccountDeleted){activeCampaign.processing=false;await pauseForAccountDeleted(error);return;}
      if (error && error.armktLicenseError && error.transient === true) {
        if (campaign === activeCampaign) {
          if (activeCampaign.status === 'running') await pauseForNetworkError(
            activeCampaign,
            cleanText(error.reason || 'Không kết nối được server cấp phép', 300) + '. Đã giữ nguyên khách hiện tại; tiện ích tự kiểm tra lại mỗi ' + (error.maintenance === true ? '60' : '15') + ' giây và chạy tiếp khi server trả lời.',
            item,
            'profile_product'
          );
          else { activeCampaign.processing = false; await persistCampaign(); }
        }
        return;
      }
      if (error?.armktFullAddonRequired) {
        activeCampaign.processing=false;await pauseForFullAddon(error);return;
      }
      if (error && error.armktLicenseError) {
        if (campaign === activeCampaign) {
          clearNativeTimer(); clearAlarm();
          activeCampaign.status = 'paused'; activeCampaign.pauseReason = 'license';
          activeCampaign.processing = false; activeCampaign.lastError = error.message;
          if (activeCampaign.runStartedAt > 0) activeCampaign.elapsedMs = (Number(activeCampaign.elapsedMs) || 0) + Math.max(0, Date.now() - activeCampaign.runStartedAt);
          activeCampaign.runStartedAt = 0;
          await persistCampaign(); sendEvent('paused', {alertMessage: error.message});
        }
        return;
      }
      // fetch() mất kết nối không được tính là lỗi của khách. Giữ nguyên index
      // và tạm dừng chiến dịch để không đẩy hàng loạt khách vào KHÁCH LỖI.
      if (isLikelyNetworkTransportError(error)) {
        const definitelyOffline = await hasUsableFacebookNetwork().then((ok) => !ok).catch(() => true);
        if (definitelyOffline) {
          if (campaign === activeCampaign) {
            const unknown = settleMarkedCustomer(activeCampaign);
            if(activeCampaign.status === 'running')await pauseForNetworkError(
              activeCampaign,
              unknown ? 'Mất kết nối Internet đúng lúc đang gửi. Khách đó chưa rõ đã nhận hay chưa nên được ghi vào Lỗi, không gửi lại. Có mạng thì tự gửi tiếp khách kế.'
                : 'Mất kết nối Internet trong lúc gửi. Đã giữ nguyên khách hiện tại để tự thử lại khi có mạng.',
              item
            );
            else {activeCampaign.processing=false;await persistCampaign();}
          }
          return;
        }
      }
      result = {
        success: false,
        facebookDown: isLikelyNetworkTransportError(error) || /HTTP 5\d\d/.test(String(error && error.message)),
        error: error && error.message ? error.message : String(error)
      };
    }

    // Nếu người dùng đã mở phiên mới và bấm Gửi tin nhắn, chiến dịch cũ đã bị
    // thay thế. Không cho request cũ ghi kết quả vào hàng đợi mới.
    if (!campaign || campaign !== activeCampaign) return;
    const holdsCustomer = !!(result && (result.retryAborted || result.rateLimitProblem || result.authProblem || (result.imageError && activeCampaign.requireImage)));
    if (holdsCustomer && settleMarkedCustomer(activeCampaign) && !result.rateLimitProblem && !result.authProblem && !result.retryAborted && activeCampaign.index >= total) {
      await finishCampaign('done', activeCampaign);
      return;
    }

    // 2.9.7: chiến dịch dừng (TẠM DỪNG / đóng hồ sơ…) trong lúc chờ thử lại ảnh / video → giữ nguyên khách này cho lần chạy tiếp, không tính lỗi.
    if (result && result.retryAborted) {
      activeCampaign.processing = false;
      await persistCampaign();
      if (campaign === activeCampaign && activeCampaign.status === 'running') scheduleNext(0); // vừa TIẾP TỤC / mở lại hồ sơ đúng lúc này: chạy tiếp, không đứng
      return;
    }

    if (result && result.rateLimitProblem) {
      await pauseForFacebookRateLimit(activeCampaign, result.error || 'Facebook đang giới hạn thao tác.');
      return;
    }

    if (result && result.authProblem) {
      await pauseForFacebookProblem(activeCampaign, result.error || 'Phiên Facebook không còn hợp lệ.');
      return;
    }

    // Chỉ tạm dừng vì lỗi ảnh khi công tắc BẮT BUỘC GỬI KÈM ẢNH đang bật.
    // Không tăng index để giữ nguyên khách đang gửi dở cho lần Tiếp tục.
    if (result && result.imageError && activeCampaign.requireImage) {
      await pauseForImageError(activeCampaign, result.error || 'Lỗi gửi ảnh.', item);
      return;
    }

    // Ảnh đã gửi được (hoặc chế độ bắt buộc ảnh đang tắt): kết thúc chu kỳ
    // thử lại theo số phút đã cài và tiếp tục hàng đợi như bình thường.
    activeCampaign.imageRetryAt = 0;
    activeCampaign.imageRetryCount = 0;
    activeCampaign.imageRetryWaitingForSchedule = false;

    const completedCustomerIndex = activeCampaign.index;
    activeCampaign.index += 1;
    try { if (ArmktCommerce.demoQueue) ArmktCommerce.demoQueue.processed(activeCampaign, item); } catch (_) {} // 3.1.2: báo xong kèm phiếu kế tiếp
    const line = item.raw;
    const failedOrSentAt = now();
    const resultLine = appendSendTimestamp(line, failedOrSentAt);
    if (result.success) {
      activeCampaign.successes.push(resultLine);
      rememberSent(activeCampaign, [[String(item.uid), failedOrSentAt]]);
      // 6.4.9: gửi được tức là phiên Facebook đã ổn → hồ sơ còn OUT thì tự bỏ OUT (không chờ, không chặn lượt gửi).
      try { restoreProfileOutAfterLoginRecovered('send_success'); } catch (_) {}
      /*
       * Ghi nhận kiểu gửi THỰC TẾ của lượt thành công gần nhất để PHP hiển thị đúng.
       * Không suy từ việc chiến dịch có ảnh hoặc công tắc BẮT BUỘC GỬI KÈM ẢNH.
       */
      if (result.sendMode === 'image_content' || result.sendMode === 'content_only') {
        activeCampaign.lastSendMode = result.sendMode;
        activeCampaign.lastSendModeAt = failedOrSentAt;
      }
    } else {
      activeCampaign.failures.push(resultLine);
      activeCampaign.failureDetails = Array.isArray(activeCampaign.failureDetails)
        ? activeCampaign.failureDetails
        : [];
      activeCampaign.failureDetails.push({
        event_id: `${activeCampaign.id}_${completedCustomerIndex}_${item.uid || 'line'}`,
        customer: line,
        result_line: resultLine,
        uid: item.uid || '',
        name: item.name || '',
        interaction: item.date || '',
        error: cleanText(result.error || 'Gửi thất bại.', 2000),
        failed_ts: failedOrSentAt,
        failed_at: formatAlertDateTime(failedOrSentAt)
      });
    }
    activeCampaign.lastError = result.success ? '' : cleanText(result.error || 'Gửi thất bại.', 2000);
    activeCampaign.processing = false;
    activeCampaign.sendMark = null;
    activeCampaign.facebookDownCount = result.facebookDown === true ? (Number(activeCampaign.facebookDownCount) || 0) + 1 : 0;
    await persistCampaign();
    /*
     * BẢN SỬA 2026-08-26: Không gửi heartbeat lên PHP sau từng khách nữa.
     * Kết quả gửi vẫn được lưu ngay vào activeCampaign/local storage như cũ,
     * còn PHP nhận số liệu gộp ở heartbeat định kỳ 60 giây hoặc các sự kiện
     * quan trọng (bắt đầu/tạm dừng/tiếp tục/hoàn tất/lỗi ảnh/lỗi đăng nhập/mạng).
     * Mục đích: giảm mạnh số request khi chạy đồng thời nhiều hồ sơ Chrome.
     */
    sendEvent('result', {
      result: {
        success: !!result.success,
        imageError: !!result.imageError,
        textSuccess: !!result.textSuccess,
        error: result.error || '',
        customer: resultLine
      }
    });

    // Nếu mốc tiếp tục xảy ra đúng lúc request đang chờ Facebook trả về,
    // đánh giá lại sau khi request hoàn tất để chiến dịch không bị đứng.
    if (activeCampaign.status === 'paused' && activeCampaign.pauseReason === 'schedule') {
      await evaluateDailySchedule('after_result', { deferStart: true });
    }

    if (!campaign || campaign !== activeCampaign || activeCampaign.status !== 'running') return;
    if (activeCampaign.index >= total) {
      await finishCampaign('done', activeCampaign);
      return;
    }

    if (activeCampaign.facebookDownCount >= 3) {
      await pauseForNetworkError(activeCampaign, 'Facebook đang lỗi, ' + activeCampaign.facebookDownCount + ' khách liên tiếp không gửi được (' + cleanText(result.error, 120) + '). Đã tạm dừng, giữ nguyên các khách chưa gửi và tự thử lại sau ' + Math.round(facebookDownRetryMs(activeCampaign) / 1000) + ' giây.', null);
      return;
    }
    // BẢN SỬA 2026-09-08: tôn trọng delay người dùng nhưng không thấp hơn ngưỡng an toàn.
    const configuredDelayMs = randomDelaySeconds(activeCampaign.minDelay, activeCampaign.maxDelay) * 1000;
    scheduleNext(configuredDelayMs);
  }

  function createCampaign(message, sender) {
    const rawCustomers = Array.isArray(message.customers) ? message.customers : [];
    const customers = rawCustomers.map(normalizeCustomer).filter((item) => item.uid && item.raw && !/^#\d+$/.test(item.uid)); // 3.1.2: "#vị trí" = khách máy chủ giữ của lượt cũ (đã giấu UID)
    // Danh sách dán tay có thể lặp khách: giữ dòng đầu của mỗi khách, trước khi tính số khách gửi.
    const seenUids = new Set(), givenCount = customers.length;
    for (let i = 0; i < customers.length; i += 1) { if (seenUids.has(customers[i].uid)) { customers.splice(i, 1); i -= 1; } else seenUids.add(customers[i].uid); }
    message.duplicateCount = givenCount - customers.length;
    const requestedLimit = Math.max(1, toInt(message.limit, customers.length || 1));
    const configSnapshot = getRequestConfigSnapshot();

    campaign = {
      id: makeId(),
      tabId: sender && sender.tab ? sender.tab.id : null,
      createdAt: now(),
      updatedAt: now(),
      // Theo dõi thời gian gửi thực tế để giao diện hiển thị "Đã chạy".
      startedAt: 0,
      runStartedAt: 0,
      elapsedMs: 0,
      // BẢN SỬA 27/08/2026: đồng hồ chỉ chạy khi hồ sơ Chrome đang mở.
      runtimeBrowserSessionId: browserSessionId || '',
      runtimeCheckpointAt: now(),
      runtimeSuspendedByProfileClosed: false,
      runtimeSuspendedAt: 0,
      runtimeSuspendReason: '',
      runtimeSuspendedDelayMs: 0,
      status: 'preparing',
      pauseReason: '',
      processing: false,
      dueAt: 0,
      imageRetryAt: 0,
      imageRetryStartedAt: 0,
      imageErrorOccurredAt: 0,
      imageRetryCount: 0,
      imageRetryWaitingForSchedule: false,
      networkPausedAt: 0,
      imageRetryMinutes: normalizeImageRetryMinutes(message.imageRetryMinutes, DEFAULT_IMAGE_RETRY_MINUTES),
      schedulePausePeriods: [],
      pageId: cleanText(message.pageId, 100).trim(),
      pageName: cleanText(message.pageName, 500).trim(),
      messageTemplate: cleanText(message.messageTemplate),
      minDelay: Math.max(0, toInt(message.minDelay, 2)),
      maxDelay: Math.max(0, toInt(message.maxDelay, 5)),
      limit: Math.min(requestedLimit, customers.length),
      index: 0,
      sendPosition: toInt(message.sendPosition, 2) === 1 ? 1 : 2,
      requireImage: message.requireImage === true,
      pushUnsentOnImageError: false,
      pushUnsentOnLoginError: false,
      sendingOrder: cleanText(message.sendingOrder, 20),
      // 3.7.3: danh sách đã được đảo một lần ở giao diện (Gửi từ dưới lên trên); dùng khi trả khách về server.
      customersReversed: message.customersReversed === true,
      // 3.7.3: 'random' = ngẫu nhiên 1 ảnh mỗi khách (mặc định cũ), 'all' = tất cả ảnh trong một tin.
      imageSendMode: message.imageSendMode === 'all' ? 'all' : 'random',
      fromInteraction: '',
      toInteraction: '',
      customers,
      images: [],
      imageTotal: toInt(message.imageTotal, 0), // số ảnh phải có trước khi gửi khách đầu tiên
      successes: [],
      failures: [],
      // Lưu đủ lỗi + UID + nguyên nhân để đồng bộ chính xác sang PHP khi ĐÃ XONG.
      failureDetails: [],
      /* Kiểu gửi thực tế của lượt THÀNH CÔNG gần nhất: image_content / content_only. */
      lastSendMode: '',
      lastSendModeAt: 0,
      lastError: '',
      requestConfig: configSnapshot
    };

    if (campaign.minDelay > campaign.maxDelay) {
      [campaign.minDelay, campaign.maxDelay] = [campaign.maxDelay, campaign.minDelay];
    }
    markTabNonDiscardable(campaign.tabId);
    return campaign;
  }

  function isProfessionalDashboardViaUrl(value) {
    try {
      const parsed=new URL(String(value||'').trim(),'https://www.facebook.com/');
      const host=parsed.hostname.toLowerCase();
      if(host!=='facebook.com'&&!host.endsWith('.facebook.com'))return false;
      let path=parsed.pathname;
      try{path=decodeURIComponent(path);}catch(_){}
      let locationText=parsed.pathname+parsed.search+parsed.hash;
      try{locationText=decodeURIComponent(locationText);}catch(_){}
      const segments=path.split('/').filter(Boolean);
      return segments.length>=2 || segments[0]?.toLowerCase()==='professional_dashboard' || locationText.toLowerCase().includes('ad_center');
    }catch(_){return false;}
  }
  // 2.7.9: post from the extension worker; register only profiles missing a status row.
  async function syncLoadedProfilePages(message) {
    return {ok:true,skipped:true,localOnly:true,reason:'demo_local_only'};
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message) return false;
    if (message.action === 'ARMKT_SYNC_LOADED_PROFILE_PAGES_V1') {
      syncLoadedProfilePages(message).then(sendResponse).catch(error=>sendResponse({ok:false,error:error&&error.code||'PROFILE_SYNC_FAILED',retryable:!['INVALID_VIA_URL','FACEBOOK_PAGE_ACTOR'].includes(error&&error.code),actor_identity:error&&error.actorIdentity||null,invalid_via_url:error&&error.invalidViaUrl||'',message:String(error && error.message || error)}));
      return true;
    }
    if (message.action === 'ARMKT_BG_RANDOM_RECOVERY_LEASE_V1') {
      updateRandomRecoveryLease(message,sender).then(sendResponse).catch(error=>sendResponse({ok:false,error:String(error && error.message || error)}));
      return true;
    }


    if (message.type === 'KEEPALIVE_PING') {
      attemptLoginReturnRecovery('keepalive').catch(() => {});
      ensureDailyScheduleLoaded()
        .then(() => evaluateDailySchedule('keepalive'))
        .then(() => rearmDailyScheduleAlarm())
        .catch(() => {});
      if (campaign && campaign.status === 'running' && !campaign.processing && campaign.dueAt && campaign.dueAt <= now()) {
        runNext().catch(() => {});
      } else if (campaign && campaign.status === 'paused' && campaign.pauseReason === 'image_error') {
        attemptImageErrorRetry('keepalive').catch(() => {});
      } else if (campaign && campaign.status === 'paused' && campaign.pauseReason === 'network_error') {
        attemptNetworkRecovery('keepalive').catch(() => {});
      } else if (campaign && campaign.status === 'paused' && campaign.pauseReason === 'facebook_rate_limit' && rateLimitReturnNeedsRetry(campaign)) {
        pauseForFacebookRateLimit(campaign, campaign.lastError || 'Facebook đang giới hạn thao tác.').catch(() => {});
      }
      flushFailedCustomerSyncOutbox('keepalive').catch(() => {});
      flushImageCloseOutbox('keepalive').catch(() => {});
      return false;
    }

    if (![ACTION_COMPLETION_SYNC, ACTION_INIT, ACTION_ADD_IMAGE, ACTION_START, ACTION_PAUSE, ACTION_RESUME, ACTION_CANCEL, ACTION_STATUS, ACTION_ATTACH, ACTION_DAILY_SCHEDULE_GET, ACTION_DAILY_SCHEDULE_SET, ACTION_REQUIRE_IMAGE_SET, ACTION_EDITOR_STATE, ACTION_SCAN_RUNTIME_SET, ACTION_RATE_LIMIT_RECOVERY_GET, ACTION_RATE_LIMIT_RECOVERY_COMPLETE].includes(message.action)) {
      return false;
    }

    (async () => {
      if([ACTION_INIT,ACTION_ADD_IMAGE,ACTION_START,ACTION_RESUME].includes(message.action)){
        await globalThis.ArmktAddonReloadGate?.assertAllowed();
        await globalThis.__armktLoginRecoveryEngine?.ready;
        await globalThis.ArmktAddonReloadGate?.assertAllowed();
        const lifecycle=globalThis.ArmktExtensionLifecycleBackground;
        if(lifecycle){
          const tabId=sender?.tab?.id??campaign?.tabId;
          const fresh=await lifecycle.checkTab(tabId);
          if(!fresh.ready){
            if(!fresh.defer){await pauseForExtensionReload();if(Number.isInteger(tabId))lifecycle.show(tabId).catch(()=>{});}
            sendResponse({ok:false,error:lifecycle.message,reloadRequired:!fresh.defer});return;
          }
        }
      }
      if ([ACTION_START,ACTION_RESUME].includes(message.action) && globalThis.__armktAutoLoginAllowsCampaign && !await globalThis.__armktAutoLoginAllowsCampaign(sender)) {
        sendResponse({ok:false,error:'Hồ sơ đang tự đăng nhập lại; chưa thể gửi chiến dịch.'});return;
      }
      if (message.action === ACTION_RATE_LIMIT_RECOVERY_GET) {
        const task = await getRateLimitRecoveryTaskForSender(sender);
        sendResponse({ ok: true, task: task || null });
        return;
      }

      if (message.action === ACTION_RATE_LIMIT_RECOVERY_COMPLETE) {
        const cleared = await completeRateLimitRecoveryTask(cleanText(message.taskId, 200));
        sendResponse({ ok: true, cleared });
        return;
      }

      if (message.action === ACTION_SCAN_RUNTIME_SET) {
        const requestedStatus = cleanText(message.status, 30).toLowerCase();
        const previousScanStatus = cleanText(scanRuntime && scanRuntime.status, 30).toLowerCase();
        const previousScannedCount = Math.max(0, Number(scanRuntime && scanRuntime.scannedCount) || 0);
        const nextScanStatus = requestedStatus === 'scanning'
          ? 'scanning'
          : (requestedStatus === 'paused' ? 'paused' : 'idle');
        /* 3.2.4: thẻ Facebook khác mở thừa báo nghỉ thì bỏ qua khi thẻ đang quét còn mở và còn báo; trước đây cứ 30 giây đồng hồ quét về 0 và trả lượt chạy. */
        const scanTabId = Number(scanRuntime && scanRuntime.tabId) || 0;
        const fromTabId = Number(sender.tab && sender.tab.id) || 0;
        if (previousScanStatus === 'scanning' && nextScanStatus !== 'scanning' && scanTabId && fromTabId && fromTabId !== scanTabId
          && now() - scanRuntime.updatedAt < 90000 && await chrome.tabs.get(scanTabId).then(() => true, () => false)) {
          sendResponse({ ok: true, ignored: true });
          return;
        }

        if(nextScanStatus==='scanning')await ArmktCommerce.guard();
        await ArmktCommerce.scanActivity(nextScanStatus==='scanning',sender.tab&&sender.tab.id);
        const scanNow = now();
        const requestedPauseAtRaw = Math.max(0, Number(message.pauseAt) || 0);
        const requestedPauseAt = requestedPauseAtRaw > 0
          ? Math.min(scanNow, requestedPauseAtRaw)
          : scanNow;
        let scanElapsedMs = Math.max(0, Number(scanRuntime && scanRuntime.elapsedMs) || 0);
        let scanRunStartedAt = Math.max(0, Number(scanRuntime && scanRuntime.runStartedAt) || 0);

        // Bắt đầu một lượt quét mới: reset đồng hồ về 0.
        if (previousScanStatus === 'idle' && nextScanStatus === 'scanning') {
          scanElapsedMs = 0;
          scanRunStartedAt = scanNow;
        // Tiếp tục sau khi dừng quét: cộng tiếp từ thời gian đã chốt trước đó.
        } else if (previousScanStatus === 'paused' && nextScanStatus === 'scanning') {
          scanRunStartedAt = scanNow;
        // Dừng hoặc kết thúc: chốt phần thời gian đang chạy vào elapsedMs.
        } else if (previousScanStatus === 'scanning' && nextScanStatus !== 'scanning') {
          // Với F5/reload, Bước 1 gửi pauseAt là thời điểm trang cũ bắt đầu rời đi.
          // Dùng mốc đó thay cho thời điểm trang mới tải xong để không cộng nhầm
          // thời gian tải trang vào đồng hồ Đang quét/Đã chạy.
          const stopAt = requestedPauseAt > 0 ? Math.max(scanRunStartedAt || 0, requestedPauseAt) : scanNow;
          if (scanRunStartedAt > 0) scanElapsedMs += Math.max(0, stopAt - scanRunStartedAt);
          scanRunStartedAt = 0;
        }

        scanRuntime = {
          status: nextScanStatus,
          pageId: cleanText(message.pageId, 100).replace(/\D+/g, ''),
          pageName: cleanText(message.pageName, 500).trim(),
          scannedCount: Math.max(0, Number(message.scannedCount) || 0),
          elapsedMs: scanElapsedMs,
          runStartedAt: scanRunStartedAt,
          tabId: nextScanStatus === 'scanning' ? fromTabId : 0,
          updatedAt: scanNow
        };
        ArmktCommerce.syncActivity();
        syncSendingBadge();

        /*
         * Số khách quét chỉ được cập nhật vào bộ nhớ của service worker tại đây.
         * Tiến độ thay đổi được gửi gộp tối đa mỗi 15 giây.
         * Không tạo thêm request nếu số lượng chưa đổi.
         * Chỉ khi trạng thái quét thực sự đổi mới gửi ngay để PHP cập nhật nhanh
         * ĐANG QUÉT / DỪNG QUÉT / KẾT THÚC như hành vi trước đó.
         */
        const scanCountChanged = nextScanStatus === 'scanning' && scanRuntime.scannedCount !== previousScannedCount;
        if (previousScanStatus !== nextScanStatus) {
          lastScanCountHeartbeatAt = scanNow;
          sendAutoRMKTStatusHeartbeat(`scan_${scanRuntime.status}`).catch(() => {});
        } else if (scanCountChanged && scanNow - lastScanCountHeartbeatAt >= SCAN_COUNT_HEARTBEAT_MIN_INTERVAL_MS) {
          /*
           * Gửi gộp tiến độ mới lên PHP tối đa mỗi 15 giây khi đang quét. Nếu một request heartbeat khác đang chạy,
           * hàm sendAutoRMKTStatusHeartbeat tự dùng khóa statusHeartbeatInFlight hiện có.
           */
          lastScanCountHeartbeatAt = scanNow;
          sendAutoRMKTStatusHeartbeat('scan_count_changed').catch(() => {});
        }

        sendResponse({ ok: true, scanRuntime: { ...scanRuntime } });
        return;
      }

      if (message.action === ACTION_DAILY_SCHEDULE_GET) {
        await ensureDailyScheduleLoaded();
        sendResponse({ ok: true, ...dailySchedulePublicState() });
        return;
      }

      if (message.action === ACTION_DAILY_SCHEDULE_SET) {
        await ensureDailyScheduleLoaded();
        const validation = validateDailyScheduleConfig(message.config);
        if (!validation.ok) {
          sendResponse({ ok: false, error: validation.error, ...dailySchedulePublicState() });
          return;
        }
        dailyScheduleConfig = validation.config;
        dailyScheduleConfig.updatedAt = now();
        await persistDailyScheduleConfig();
        await evaluateDailySchedule('settings_saved');
        rearmDailyScheduleAlarm();
        sendResponse({ ok: true, ...dailySchedulePublicState(), state: publicState() });
        return;
      }

      if (message.action === ACTION_FORCE_IMAGE_ERROR_RETURN) {
        const activeCampaign = campaign;
        if (!activeCampaign || activeCampaign.status !== 'paused' || activeCampaign.pauseReason !== 'image_error') {
          sendResponse({ ok: true, applied: false, reason: 'no_paused_image_error', state: publicState() });
          return;
        }
        const requestedPageId = cleanText(message.pageId, 100).replace(/\D+/g, '');
        const campaignPageId = cleanText(activeCampaign.pageId, 100).replace(/\D+/g, '');
        if (requestedPageId && campaignPageId && requestedPageId !== campaignPageId) {
          sendResponse({ ok: false, error: 'PAGE_MISMATCH', state: publicState() });
          return;
        }
        const forceImageReturnStatus = String(activeCampaign.imageReturnStatus || '').toLowerCase();
        if (forceImageReturnStatus === 'done') {
          sendResponse({ ok: true, applied: false, reason: 'image_return_already_done', state: publicState() });
          return;
        }
        if (forceImageReturnStatus === 'pushing') {
          sendResponse({ ok: true, applied: false, reason: 'image_return_in_progress', state: publicState() });
          return;
        }
        sendResponse({ok:false,error:'Demo không đẩy khách lên server.',state:publicState()});return;
        activeCampaign.pushUnsentOnImageError = false;
        // v2.1.0: FORCE chỉ bật quyền trả khách; không tạo trạng thái trung gian
        // forcing vì trạng thái/khóa PUSHING phải do hàm khóa atomically quản lý.
        if (forceImageReturnStatus === 'disabled') activeCampaign.imageReturnStatus = 'queued';
        activeCampaign.updatedAt = now();
        await persistCampaign();
        await attemptImageErrorRetry('force_return_v3');
        sendResponse({ ok: true, applied: true, state: publicState() });
        return;
      }

      if (message.action === ACTION_COMPLETION_SYNC) {
        if (message.sync === false) { sendResponse({ok:true,state:publicState()}); return; }
        // Reply immediately: HTTP/storage work must not hold the message port open.
        syncCompletedStatusForContinue().catch(()=>{});
        sendResponse(completedStatusSyncState());
        return;
      }

      if (message.action === ACTION_STATUS) {
        attemptLoginReturnRecovery('status_check').catch(() => {});
        // Mỗi lần giao diện hỏi trạng thái cũng lấy lại cấu hình sản phẩm từ PHP,
        // nên mở addon sau khi sửa CÀI ĐẶT trên PHP sẽ áp dụng ngay, không chờ alarm.
        try { await refreshPhpProductRuntimeSettings('status_check'); } catch (_) {}
        // Khi trang Facebook tải lại, timer native của service worker có thể đã
        // bị Chrome thu hồi. Kiểm tra và khôi phục ngay mốc thử lại ảnh trước
        // khi trả trạng thái về giao diện; nếu đã đến hạn thì tự thử lại luôn.
        if (campaign && campaign.status === 'paused' && campaign.pauseReason === 'image_error') {
          await attemptImageErrorRetry('status_check');
        } else if (campaign && campaign.status === 'paused' && campaign.pauseReason === 'facebook_rate_limit' && rateLimitReturnNeedsRetry(campaign)) {
          await pauseForFacebookRateLimit(campaign, campaign.lastError || 'Facebook đang giới hạn thao tác.');
        }
        sendResponse(publicState());
        return;
      }

      if (message.action === ACTION_EDITOR_STATE) {
        sendResponse(editorState());
        return;
      }

      if (message.action === ACTION_REQUIRE_IMAGE_SET) {
        const requireImage = runtimeBool(message.requireImage, false);
        const hasPushImageFlag = Object.prototype.hasOwnProperty.call(message, 'pushUnsentOnImageError');
        const hasPushLoginFlag = Object.prototype.hasOwnProperty.call(message, 'pushUnsentOnLoginError');
        const syncedPushImage = false;
        const syncedPushLogin = false;
        // Lưu độc lập để heartbeat gửi đúng cài đặt ngay cả khi chưa có chiến dịch.
        try { await chrome.storage.local.set({ [REQUIRE_IMAGE_STORAGE_KEY]: requireImage }); } catch (_) {}
        const shouldUpdateRetryMinutes = message.updateRetryMinutes !== false;
        // BẢN SỬA 25/08/2026: mở/đóng popup addon hoặc khôi phục cài đặt chỉ
        // được đồng bộ số phút, không được dựng lại imageRetryAt. Chỉ thao tác
        // sửa số phút thực sự của người dùng mới gửi cờ này = true.
        const shouldResetImageRetryCountdown = message.resetImageRetryCountdown === true;
        const currentRetryMinutes = campaign ? getImageRetryMinutes(campaign) : DEFAULT_IMAGE_RETRY_MINUTES;
        const retryMinutes = shouldUpdateRetryMinutes
          ? normalizeImageRetryMinutes(message.imageRetryMinutes, currentRetryMinutes)
          : currentRetryMinutes;
        if (campaign) {
          const retryMinutesChanged = shouldUpdateRetryMinutes && currentRetryMinutes !== retryMinutes;
          campaign.requireImage = requireImage;
          if (hasPushImageFlag) campaign.pushUnsentOnImageError = syncedPushImage === true;
          if (hasPushLoginFlag) campaign.pushUnsentOnLoginError = syncedPushLogin === true;
          // Bật/tắt công tắc không được thay đổi thời gian thử lại đã cài.
          if (shouldUpdateRetryMinutes) campaign.imageRetryMinutes = retryMinutes;
          campaign.updatedAt = now();
          await persistCampaign();
          // Nếu content vừa đọc PHP và xác nhận switch ĐẨY KHÁCH LỖI ẢNH đang BẬT,
          // campaign đã paused phải trả khách NGAY, không đợi tới imageRetryAt.
          if (
            hasPushImageFlag &&
            syncedPushImage === true &&
            campaign.status === 'paused' &&
            campaign.pauseReason === 'image_error'
          ) {
            await attemptImageErrorRetry('content_runtime_push_image_enabled');
          } else if (!requireImage && campaign.status === 'paused' && campaign.pauseReason === 'image_error') {
            campaign.imageRetryAt = 0;
            await attemptImageErrorRetry('require_image_disabled');
          } else if (retryMinutesChanged && shouldResetImageRetryCountdown && campaign.status === 'paused' && campaign.pauseReason === 'image_error') {
            // Chỉ khi người dùng THỰC SỰ sửa số phút trong Bước 3 mới áp dụng
            // ngay cho chu kỳ đang chờ và đếm lại từ thời điểm sửa. Việc mở lại
            // addon/khôi phục UI không đi vào nhánh này nên mốc cũ được giữ nguyên.
            campaign.imageRetryAt = now() + getImageRetryDelayMs(campaign);
            campaign.imageRetryWaitingForSchedule = false;
            campaign.schedulePausePeriods = [];
            await persistCampaign();
            armImageRetryWake(campaign, campaign.imageRetryAt, 'image_retry_scheduled');
          }

          // v2.0.8: nếu checkpoint đã tạm dừng với cờ FALSE do cấu hình chưa kịp
          // đồng bộ, content đọc lại PHP sẽ đi qua ACTION này. Khi PHP xác nhận BẬT,
          // ép trả pending ngay. Chỉ nhận status=disabled; failed không tự retry.
          if (
            campaign &&
            hasPushLoginFlag &&
            syncedPushLogin === true &&
            campaign.status === 'paused' &&
            campaign.pauseReason === 'facebook_session' &&
            String(campaign.loginReturnStatus || '') === 'disabled'
          ) {
            await forceFacebookSessionPendingReturn(campaign, 'content_runtime_push_login_enabled');
          }
        }
        sendResponse({
          ok: true,
          applied: !!campaign,
          requireImage,
          imageRetryMinutes: campaign ? getImageRetryMinutes(campaign) : normalizeImageRetryMinutes(message.imageRetryMinutes, DEFAULT_IMAGE_RETRY_MINUTES),
          pushUnsentOnImageError: campaign ? campaign.pushUnsentOnImageError === true : syncedPushImage === true,
          pushUnsentOnLoginError: campaign ? campaign.pushUnsentOnLoginError === true : syncedPushLogin === true,
          state: publicState()
        });
        return;
      }

      if (message.action === ACTION_ATTACH) {
        if (campaign && sender && sender.tab) {
          profileWindowKnownOpen = true;
          campaign.tabId = sender.tab.id;
          await ensureBrowserSessionId();
          if (campaign.status === 'running' && campaign.runtimeSuspendedByProfileClosed === true) {
            await resumeCampaignRuntimeForOpenProfile('content_attached');
          } else {
            await persistCampaign();
          }
          markTabNonDiscardable(campaign.tabId);
        }
        // Gắn lại giao diện đồng thời tự khôi phục timer thử ảnh. Điều này xử lý
        // cả trường hợp ACTION_STATUS vừa chạy đúng vào lúc mốc retry thay đổi.
        if (campaign && campaign.status === 'paused' && campaign.pauseReason === 'image_error') {
          await attemptImageErrorRetry('attach_after_reload');
        }
        sendResponse(publicState());
        return;
      }

      if (message.action === ACTION_INIT) {
        if (globalThis.__armktAutoLoginAllowsCampaign && !await globalThis.__armktAutoLoginAllowsCampaign(sender)) {
          sendResponse({ok:false,error:'Hồ sơ đang tự đăng nhập lại. Chờ hoàn tất hoặc bấm DỪNG ĐĂNG NHẬP.'});return;
        }
        await randomRecoveryLeaseQueue;
        const leaseSaved = await chrome.storage.local.get(RANDOM_RECOVERY_LEASE_KEY);
        const lease = leaseSaved && leaseSaved[RANDOM_RECOVERY_LEASE_KEY];
        if (lease && Number(lease.expiresAt || 0) > Date.now() && (!sender.tab || lease.tabId !== sender.tab.id)) {
          sendResponse({ok:false,error:'Một tab khác đang khởi chạy lượt RANDOM. Không tạo thêm chiến dịch.'});return;
        }

        // 3.1.2: lượt mới thay lượt Demo cũ → lấy lại khách máy chủ đang giữ (dòng "#vị trí|tên" ở PHẦN 1) rồi đóng lượt cũ.
        if (ArmktCommerce.demoQueue && campaign && campaign.demoQueue) {
          const oldCampaign = campaign;
          const maskedLine = (line) => /^#(\d+)\|/.exec(String(line || '').trim());
          const needsBack = Array.isArray(message.customers) && message.customers.some(maskedLine);
          try { await ArmktCommerce.demoQueue.close(oldCampaign, 0); }
          catch (error) {
            if (needsBack && (error?.transient === true || error?.maintenance === true)) {
              sendResponse({ ok: false, error: 'Chưa lấy lại được danh sách khách máy chủ đang giữ của lượt trước (mất mạng hoặc máy chủ bận). Kiểm tra mạng rồi bấm GỬI lại; danh sách được giữ nguyên.' });
              return;
            }
          }
          if (needsBack) message.customers = message.customers.map((line) => {
            const m = maskedLine(line); if (!m) return line;
            const it = oldCampaign.customers[Number(m[1])];
            return it && !ArmktCommerce.demoQueue.isMasked(it) && it.raw ? it.raw : '';
          }).filter(Boolean);
        }
        clearNativeTimer();
        clearAlarm();
        profileWindowKnownOpen = true;
        await ensureBrowserSessionId();
        createCampaign(message, sender);
        await attachQueueAccounting(campaign);
        if (globalThis.__armktAutoLoginCampaignCreated) await globalThis.__armktAutoLoginCampaignCreated(campaign.id, sender);
        // Campaign mới đã được tạo từ danh sách người dùng lựa chọn; bản phục hồi
        // checkpoint cũ không còn được dùng nữa, tránh một lần F5 sau này nạp lại
        // nhầm danh sách của lần lỗi trước.
        try { await chrome.storage.local.remove(AUTORMKT_LOGIN_RECOVERY_PENDING_KEY); } catch (_) {}
        await persistCampaign();
        sendResponse({ ok: true, campaignId: campaign.id, duplicateCount: message.duplicateCount || 0, state: publicState() });
        return;
      }

      if (!campaign || (message.campaignId && message.campaignId !== campaign.id)) {
        sendResponse({ ok: false, error: 'Không tìm thấy chiến dịch đang chạy.', state: publicState() });
        return;
      }

      if (message.action === ACTION_ADD_IMAGE) {
        if (campaign.status !== 'preparing') {
          sendResponse({ ok: false, error: 'Chiến dịch đã bắt đầu nên không thể thêm ảnh.' });
          return;
        }
        if (campaign.images.length >= MAX_IMAGE_COUNT) {
          sendResponse({ ok: false, error: 'Chỉ được chọn tối đa 7 ảnh.' });
          return;
        }
        const normalizedImage = normalizeCampaignImage(
          message.image || {},
          campaign.images.length + 1
        );
        if (!normalizedImage) {
          const rawImage = message.image || {};
          const rawDataUrl = String(rawImage.dataUrl || '');
          const rawSize = Math.max(Number(rawImage.size) || 0, getBase64DecodedSize(rawDataUrl));
          const error = rawSize >= MAX_IMAGE_SIZE_BYTES
            ? 'Ảnh "' + cleanText(rawImage.name || 'không xác định', 255) + '" có dung lượng từ 1 MB trở lên. Chỉ cho phép ảnh nhỏ hơn 1 MB.'
            : 'Dữ liệu ảnh không hợp lệ hoặc không phải định dạng ảnh.';
          sendResponse({ ok: false, error });
          return;
        }
        campaign.images.push(normalizedImage);
        await persistCampaign();
        sendResponse({ ok: true, imageCount: campaign.images.length });
        return;
      }

      if (message.action === ACTION_START) {
        if (!String(campaign.messageTemplate || '').trim()) {
          sendResponse({ok:false,error:'Chưa nhập nội dung tin nhắn ở Phần 2.',state:publicState()});return;
        }
        if (campaign && campaign.loginReturnStatus && campaign.loginReturnStatus !== 'disabled') {
          sendResponse({ ok: false, error: 'Đang chờ xác nhận bàn giao khách. Khách vẫn được lưu; chưa thể gửi trực tiếp để tránh trùng.', state: publicState() }); return;
        }
        campaign.images = normalizeCampaignImages(campaign.images);
        if (globalThis.ArmktCampaignVideo) { try { await globalThis.ArmktCampaignVideo.attachToCampaign(campaign); } catch (_) { campaign.video = null; } } // 2.1.5
        if (campaign.requireImage && campaign.images.length === 0 && !campaign.video) {
          sendResponse({
            ok: false,
            error: 'Đang bật BẮT BUỘC GỬI KÈM ẢNH / VIDEO nhưng chưa chọn ảnh / video hợp lệ.',
            state: publicState()
          });
          return;
        }

        const requestedCampaign = campaign;
        invalidateNetworkRecovery(requestedCampaign);
        const generation = networkRecoveryGeneration(requestedCampaign);
        try { await ensureProfileProductAllowed(requestedCampaign.pageId, true); }
        catch (error) {
          if (isCurrentCampaignControl(requestedCampaign, generation)) await holdForProfileProduct(requestedCampaign, error);
          sendResponse({ ok: false, error: requestedCampaign.lastError || 'Thao tác đã bị thay đổi hoặc hủy.', state: publicState() }); return;
        }
        if (!isCurrentCampaignControl(requestedCampaign, generation)) { sendResponse({ ok: false, error: 'Thao tác đã bị thay đổi hoặc hủy.', state: publicState() }); return; }

        const startTimestamp = now();
        campaign.startedAt = Number(campaign.startedAt) || startTimestamp;
        campaign.elapsedMs = Math.max(0, Number(campaign.elapsedMs) || 0);
        campaign.runtimeSuspendedByProfileClosed = false;
        campaign.runtimeSuspendedAt = 0;
        campaign.runtimeSuspendReason = '';
        campaign.runtimeSuspendedDelayMs = 0;
        campaign.runStartedAt = startTimestamp;
        campaign.status = 'running';
        campaign.processing = false;
        campaign.pauseReason = '';
        campaign.lastError = '';
        await persistCampaign();
        sendEvent('started');
        sendAutoRMKTStatusHeartbeat('campaign_started').catch(() => {});
        await ensureDailyScheduleLoaded();
        await evaluateDailySchedule('campaign_start');
        if (campaign && campaign.status === 'running' && !campaign.processing) scheduleNext(0);
        sendResponse({ ok: true, state: publicState() });
        return;
      }

      if (message.action === ACTION_PAUSE) {
        /* 2.9.5: thân DỪNG thủ công chuyển sang manualPauseCampaign() — dùng chung cho nút của tiện ích và lệnh DỪNG từ web. */
        await manualPauseCampaign();
        sendResponse({ ok: true, state: publicState() });
        return;
      }

      if (message.action === ACTION_RESUME) {
        if(campaign.status==='running'||campaign.status==='done'){sendResponse({ok:true,state:publicState()});return;}
        if(campaign.status!=='paused'){sendResponse({ok:false,error:'Chiến dịch chưa ở trạng thái tạm dừng.',state:publicState()});return;}
        if (campaign && campaign.loginReturnStatus && campaign.loginReturnStatus !== 'disabled') {
          sendResponse({ ok: false, error: 'Đang chờ xác nhận bàn giao khách. Khách vẫn được lưu; chưa thể gửi trực tiếp để tránh trùng.', state: publicState() }); return;
        }
        /*
         * Đồng bộ dữ liệu Bước 2 mới nhất trước khi chạy tiếp. Trước đây lệnh
         * RESUME chỉ đổi trạng thái sang running nên nội dung đã sửa trên giao
         * diện không được đưa vào campaign và khách tiếp theo vẫn nhận nội dung
         * cũ. Chỉ cập nhật cấu hình gửi; index, customers, successes và failures
         * được giữ nguyên để tiếp tục đúng danh sách khách chưa gửi.
         */
        const editorUpdate = message.editorUpdate && typeof message.editorUpdate === 'object'
          ? message.editorUpdate
          : null;
        if (editorUpdate) {
          const updatedTemplate = cleanText(editorUpdate.messageTemplate);
          if (!updatedTemplate.trim()) {
            sendResponse({ ok: false, error: 'Chưa nhập nội dung tin nhắn.', state: publicState() });
            return;
          }

          campaign.messageTemplate = updatedTemplate;
          campaign.minDelay = Math.max(0, toInt(editorUpdate.minDelay, campaign.minDelay || 2));
          campaign.maxDelay = Math.max(0, toInt(editorUpdate.maxDelay, campaign.maxDelay || 5));
          if (campaign.minDelay > campaign.maxDelay) {
            [campaign.minDelay, campaign.maxDelay] = [campaign.maxDelay, campaign.minDelay];
          }
          campaign.sendPosition = toInt(editorUpdate.sendPosition, campaign.sendPosition || 2) === 1 ? 1 : 2;
          campaign.requireImage = editorUpdate.requireImage === true;
          campaign.imageRetryMinutes = normalizeImageRetryMinutes(
            editorUpdate.imageRetryMinutes,
            getImageRetryMinutes(campaign)
          );
          campaign.sendingOrder = cleanText(editorUpdate.sendingOrder, 20);
          if (editorUpdate.imageSendMode === 'all' || editorUpdate.imageSendMode === 'random') {
            campaign.imageSendMode = editorUpdate.imageSendMode;
          }

          if (editorUpdate.imagesChanged === true && Array.isArray(editorUpdate.images)) {
            const replacementImages = normalizeCampaignImages(editorUpdate.images);
            if (editorUpdate.images.length > 0 && replacementImages.length === 0) {
              sendResponse({ ok: false, error: 'Bộ ảnh mới không có ảnh hợp lệ.' });
              return;
            }
            campaign.images = replacementImages;
            campaign.imageTotal = replacementImages.length;
          }
          if (globalThis.ArmktCampaignVideo) { try { await globalThis.ArmktCampaignVideo.attachToCampaign(campaign); } catch (_) {} } // 2.1.5: Bước 2 đổi video
        }

        if (!String(campaign.messageTemplate || '').trim()) {
          sendResponse({ ok: false, error: 'Chiến dịch đã lưu chưa có nội dung tin nhắn. Nhập nội dung ở Bước 2 rồi tiếp tục.', state: publicState() });
          return;
        }
        campaign.images = normalizeCampaignImages(campaign.images);
        if (campaign.requireImage && campaign.images.length === 0 && !campaign.video) {
          sendResponse({
            ok: false,
            error: 'Đang bật BẮT BUỘC GỬI KÈM ẢNH / VIDEO nhưng chiến dịch chưa có ảnh / video hợp lệ.',
            state: publicState()
          });
          return;
        }
        // Hồ sơ đóng lúc mới chuyển được vài ảnh: chưa đủ bộ ảnh thì chưa gửi khách đầu tiên.
        if (!(Number(campaign.startedAt) > 0) && campaign.images.length < (Number(campaign.imageTotal) || 0)) {
          sendResponse({ ok: false, error: 'Ảnh của lượt gửi này chưa nạp đủ. Chờ Bước 2 hiện đủ ảnh rồi bấm TIẾP TỤC GỬI.', state: publicState() });
          return;
        }

        const requestedCampaign = campaign;
        invalidateNetworkRecovery(requestedCampaign);
        const generation = networkRecoveryGeneration(requestedCampaign);
        try { await ensureProfileProductAllowed(requestedCampaign.pageId, true); }
        catch (error) {
          if (isCurrentCampaignControl(requestedCampaign, generation)) await holdForProfileProduct(requestedCampaign, error);
          sendResponse({ ok: false, error: requestedCampaign.lastError || 'Thao tác đã bị thay đổi hoặc hủy.', state: publicState() }); return;
        }
        if (!isCurrentCampaignControl(requestedCampaign, generation)) { sendResponse({ ok: false, error: 'Thao tác đã bị thay đổi hoặc hủy.', state: publicState() }); return; }

        if(campaign.status==='done'){sendResponse({ok:true,state:publicState()});return;}
        { // Facebook đang đăng nhập tài khoản khác lúc bắt đầu gửi: lần bấm đầu chỉ báo, bấm lần nữa mới gửi tiếp. Lượt tự chạy lại thì chỉ báo.
          const oldUser = String(campaign.requestConfig?.c_user || ''), fresh = getRequestConfigSnapshot(), newUser = String(fresh?.fb_dtsg && fresh.c_user || '');
          if (oldUser && newUser && oldUser !== newUser && campaign.actorConfirmed !== newUser) {
            if (message.auto !== true) { campaign.actorConfirmed = newUser; await persistCampaign(); }
            sendResponse({ ok: false, error: 'Facebook đang đăng nhập TÀI KHOẢN KHÁC lúc bắt đầu gửi. Tài khoản này cũng quản lý PAGE thì bấm TIẾP TỤC lần nữa; không thì vào lại tài khoản cũ. Khách chưa gửi vẫn giữ nguyên.', state: publicState() }); return;
          }
        }
        // Khóa vị trí tiếp tục trước khi đổi sang running. Nếu index trong
        // storage/UI từng bị tụt sau facebook_rate_limit_paused thì phục hồi
        // theo số khách đã có kết quả, không gửi lại từ khách đầu tiên.
        reconcileProcessedCustomerIndex(campaign);

        const resumeTimestamp = now();
        campaign.startedAt = Number(campaign.startedAt) || resumeTimestamp;
        campaign.elapsedMs = Math.max(0, Number(campaign.elapsedMs) || 0);
        campaign.runtimeSuspendedByProfileClosed = false;
        campaign.runtimeSuspendedAt = 0;
        campaign.runtimeSuspendReason = '';
        campaign.runtimeSuspendedDelayMs = 0;
        campaign.runStartedAt = resumeTimestamp;
        campaign.status = 'running';
        // Giữ khóa nếu request gửi trước khi tạm dừng vẫn chưa trả kết quả.
        // Request đó tự chốt khách hiện tại rồi mới lên lịch khách tiếp theo.
        campaign.pauseReason = '';
        campaign.lastError = '';
        // Đã thực sự khôi phục và tiếp tục chạy: đóng vòng sự cố đăng nhập hiện tại.
        // Một lỗi đăng nhập/checkpoint phát sinh SAU mốc này là sự cố mới hợp lệ để gửi email mới.
        campaign.facebookSessionIncidentId = '';
        campaign.facebookSessionMailStatus = '';
        campaign.facebookSessionMailMessage = '';
        campaign.imageRetryAt = 0;
        campaign.imageRetryCount = 0;
        campaign.imageRetryWaitingForSchedule = false;
        campaign.schedulePausePeriods = [];
        // Làm mới token gửi sau khi người dùng đăng nhập lại hoặc xử lý checkpoint.
        const refreshedConfig = getRequestConfigSnapshot();
        if (refreshedConfig && refreshedConfig.fb_dtsg && refreshedConfig.c_user) {
          campaign.requestConfig = refreshedConfig;
        }
        campaign.loginLocalRecoveryPrepared = false;
        await persistCampaign();
        const loginSnapshot = (await chrome.storage.local.get(AUTORMKT_LOGIN_RECOVERY_PENDING_KEY))[AUTORMKT_LOGIN_RECOVERY_PENDING_KEY];
        if (loginSnapshot?.campaign_id === campaign.id) await chrome.storage.local.remove(AUTORMKT_LOGIN_RECOVERY_PENDING_KEY); // 3.1.7: chiến dịch chạy tiếp tự giữ khách của nó
        sendEvent('resumed');
        sendAutoRMKTStatusHeartbeat('campaign_resumed').catch(() => {});
        await ensureDailyScheduleLoaded();
        await evaluateDailySchedule('manual_resume');
        if (campaign && campaign.status === 'running' && !campaign.processing) scheduleNext(0);
        sendResponse({ ok: true, state: publicState() });
        return;
      }

      if (message.action === ACTION_CANCEL) {
        const cancelling = campaign;
        const dropped = await settleSendBeforeCancel();
        if (campaign !== cancelling) { sendResponse({ ok: false, error: 'Chiến dịch vừa kết thúc.', state: publicState() }); return; }
        // 3.1.2: bản Demo lấy lại khách chưa gửi máy chủ đang giữ (đã giấu UID) trước khi kết thúc → PHẦN 1 hiện lại đủ danh sách.
        let demoPending = null, demoNotice = '', demoRaw = null;
        if (ArmktCommerce.demoQueue && campaign.demoQueue) {
          const dq = ArmktCommerce.demoQueue, total = Math.min(campaign.limit, campaign.customers.length);
          const maskedLeft = () => campaign.customers.slice(campaign.index, total).filter(dq.isMasked).length;
          const hadMasked = maskedLeft() > 0;
          try { await dq.close(campaign, campaign.index); }
          catch (error) {
            if (hadMasked && (error?.transient === true || error?.maintenance === true)) {
              sendResponse({ ok: false, error: 'Chưa lấy lại được danh sách khách chưa gửi từ máy chủ (mất mạng hoặc máy chủ bận). Kiểm tra mạng rồi bấm lại; tiến độ được giữ nguyên.', state: publicState() });
              return;
            }
          }
          const lost = maskedLeft();
          const quotaOut = campaign.pauseReason === 'license' && /đã dùng hết hạn mức/i.test(String(campaign.lastError || '')); // 3.1.7: hết lượt thì nói đúng lý do
          if (lost > 0) demoNotice = quotaOut ? 'Đã hết lượt Demo nên danh sách bớt ' + lost + ' khách chưa gửi. Khi dùng gói Full, quét lại PAGE sẽ có lại.' : 'Máy chủ không còn giữ ' + lost + ' khách chưa gửi của lượt này (đã tự xóa vì quá 3 ngày không chạy, hết hạn mức hoặc tài khoản đổi gói). Quét lại PAGE để gửi tiếp.';
          demoPending = campaign.customers.slice(campaign.index, total).filter((it) => !dq.isMasked(it)).map((it) => it.raw).filter(Boolean);
          demoRaw = {}; for (let i = campaign.index; i < total; i += 1) { const it = campaign.customers[i]; if (it && !dq.isMasked(it) && it.raw) demoRaw[i] = it.raw; } // vị trí → dòng thật, để bảng đổi lại các dòng "#vị trí"
        }
        if (!demoPending) demoPending = campaign.customers.slice(campaign.index, Math.min(campaign.limit, campaign.customers.length)).map((it) => it.raw);
        clearLoginReturnRetry();
        invalidateNetworkRecovery(campaign);
        await finishCampaign('cancelled');
        campaign = null;
        await persistCampaign();
        await keepStep1List(cancelling, demoPending);
        sendResponse({ ok: true, state: { exists: false }, pendingCustomers: demoPending, demoRaw, notice: [dropped, demoNotice].filter(Boolean).join(' ') });
      }
    })().catch((error) => {
      sendResponse({
        ok: false,
        error: error && error.message ? error.message : String(error),
        state: publicState()
      });
    });

    return true;
  });

  // Theo dõi cửa sổ của CHÍNH hồ sơ Chrome hiện tại.
  // Đóng cửa sổ cuối cùng => addon của hồ sơ đó coi như đã tắt: dừng đồng hồ.
  // Mở lại cửa sổ => đồng hồ chạy tiếp từ đúng số đã chốt, không reset chiến dịch.
  if (chrome.windows && chrome.windows.onRemoved && chrome.windows.onCreated) {
    chrome.windows.onRemoved.addListener(() => {
      setTimeout(() => {
        hasNormalProfileWindow()
          .then((hasWindow) => {
            if (!hasWindow) {
              return suspendCampaignRuntimeForClosedProfile('last_profile_window_closed', now());
            }
            return false;
          })
          .catch(() => {});
      }, 0);
    });

    chrome.windows.onCreated.addListener((windowInfo) => {
      if (windowInfo && windowInfo.type && windowInfo.type !== 'normal') return;
      profileWindowKnownOpen = true;
      ensureBrowserSessionId()
        .then(() => resumeCampaignRuntimeForOpenProfile('profile_window_created'))
        .catch(() => {});
    });
  }

  if (chrome.alarms && chrome.alarms.onAlarm) {
    chrome.alarms.onAlarm.addListener((alarm) => {
      if (!alarm || alarm.name !== ALARM_NAME) return;
      if (campaign && campaign.status === 'running') {
        runNext().catch(() => {});
      } else if (campaign && campaign.status === 'paused' && campaign.pauseReason === 'image_error') {
        attemptImageErrorRetry('alarm').catch(() => {});
      }
    });

    chrome.alarms.onAlarm.addListener((alarm) => {
      if (!alarm || alarm.name !== DAILY_SCHEDULE_ALARM_NAME) return;
      ensureDailyScheduleLoaded()
        .then(() => evaluateDailySchedule('alarm'))
        .then(() => rearmDailyScheduleAlarm())
        .catch(() => rearmDailyScheduleAlarm());
    });

    chrome.alarms.onAlarm.addListener((alarm) => {
      if (!alarm || alarm.name !== AUTORMKT_STATUS_HEARTBEAT_ALARM_NAME) return;

      /*
       * BẢN SỬA 2026-08-29: alarm_60_seconds CHỈ gửi status_update lên PHP khi
       * chiến dịch đang thực sự RUNNING. Khi chưa chạy, đang dừng/tạm dừng, theo lịch,
       * đã xong, lỗi ảnh, lỗi đăng nhập hoặc chỉ đang quét thì alarm 60 giây không gửi
       * heartbeat trạng thái lên PHP. Các heartbeat phát sinh do SỰ KIỆN THỰC TẾ
       * (bắt đầu, dừng, lỗi, tiếp tục, hoàn tất...) vẫn giữ nguyên để PHP nhận ngay
       * trạng thái mới.
       */
      if (!campaign || campaign.status !== 'running') {
        chrome.storage.local.get(null).then(saved=>{
          if(Object.keys(saved).some(key=>key.startsWith('armkt_queue_report_v1_')))
            sendAutoRMKTStatusHeartbeat('accounting_retry').catch(()=>{});
        }).catch(()=>{});
        return;
      }

      // Khi đang chạy vẫn lấy lại cấu hình sản phẩm từ PHP trước mỗi chu kỳ 60 giây.
      refreshPhpProductRuntimeSettings('alarm_60_seconds').catch(() => {});
      sendAutoRMKTStatusHeartbeat('alarm_60_seconds').catch(() => {});
    });

    chrome.alarms.onAlarm.addListener((alarm) => {
      if (!alarm || alarm.name !== AUTORMKT_FAILED_CUSTOMER_SYNC_ALARM_NAME) return;
      flushFailedCustomerSyncOutbox('alarm_5_minutes').catch(() => {});
    });

    chrome.alarms.onAlarm.addListener((alarm) => {
      if (!alarm || alarm.name !== AUTORMKT_NETWORK_RETRY_ALARM_NAME) return;
      attemptNetworkRecovery('alarm_1_minute').catch(() => {});
    });
  }

  async function restoreCampaign() {
    try {
      const currentBrowserSessionId = await ensureBrowserSessionId();
      const profileWindowOpen = await hasNormalProfileWindow();

      const stored = await chrome.storage.local.get([STORAGE_KEY, SEND_MARK_KEY, SENT_BOOK_KEY]);
      const value = stored && stored[STORAGE_KEY];
      if (!value || typeof value !== 'object') return;
      campaign = value;
      campaign.pushUnsentOnImageError=false;campaign.pushUnsentOnLoginError=false;
      campaign.loginReturnStatus='disabled';campaign.imageReturnStatus='disabled';
      campaign.loginReturnRetryAt=0;

      campaign.processing = false;
      campaign.sendMark = stored[SEND_MARK_KEY] || null;
      settleMarkedCustomer(campaign);
      restoreLegacyServerConnectionPause(campaign);
      if (isLoginReturnCampaign(campaign) && ['preparing','pushing','failed','queued','retry_wait','done'].includes(campaign.loginReturnStatus)) {
        campaign.loginReturnStatus = 'queued'; campaign.loginReturnRetryAt = 0;
      }

      // Lọc ảnh hỏng/cũ ngay khi service worker khôi phục để một bản ghi lỗi
      // không làm cả chiến dịch bị dừng ở mọi khách về sau.
      campaign.images = normalizeCampaignImages(campaign.images);
      campaign.customers = Array.isArray(campaign.customers) ? campaign.customers : [];
      campaign.successes = Array.isArray(campaign.successes) ? campaign.successes : [];
      if (!stored[SENT_BOOK_KEY]) rememberSent(campaign, campaign.successes.map((line) => { // vừa lên 3.2.3: lấy khách đã gửi của chiến dịch đang lưu
        const m = /(\d\d)-(\d\d)-(\d{4}) (\d\d):(\d\d):(\d\d)$/.exec(String(line));
        return [String(line).split('|')[0].trim(), m ? new Date(+m[3], m[2] - 1, +m[1], +m[4], +m[5], +m[6]).getTime() : 0];
      }));
      campaign.failures = Array.isArray(campaign.failures) ? campaign.failures : [];
      campaign.failureDetails = Array.isArray(campaign.failureDetails) ? campaign.failureDetails : [];
      // Sau khi service worker/Chrome mở lại, tự sửa index nếu dữ liệu cũ bị
      // tụt về 0 nhưng successes/failures vẫn chứng minh đã xử lý khách trước đó.
      reconcileProcessedCustomerIndex(campaign);
      campaign.schedulePausePeriods = [];
      campaign.imageRetryAt = Math.max(0, Number(campaign.imageRetryAt) || 0);
      campaign.imageRetryStartedAt = Math.max(0, Number(campaign.imageRetryStartedAt) || 0);
      campaign.imageErrorOccurredAt = Math.max(0, Number(campaign.imageErrorOccurredAt) || 0);
      campaign.imageRetryCount = Math.max(0, Number(campaign.imageRetryCount) || 0);
      campaign.imageRetryWaitingForSchedule = false;
      campaign.networkPausedAt = Math.max(0, Number(campaign.networkPausedAt) || 0);
      campaign.imageRetryMinutes = normalizeImageRetryMinutes(campaign.imageRetryMinutes, DEFAULT_IMAGE_RETRY_MINUTES);

      // ===== BẢN SỬA 27/08/2026: DỪNG ĐỒNG HỒ KHI HỒ SƠ CHROME ĐÃ TẮT =====
      campaign.elapsedMs = Math.max(0, Number(campaign.elapsedMs) || 0);
      campaign.runStartedAt = Math.max(0, Number(campaign.runStartedAt) || 0);
      campaign.runtimeCheckpointAt = Math.max(0, Number(campaign.runtimeCheckpointAt) || 0);
      campaign.runtimeSuspendedAt = Math.max(0, Number(campaign.runtimeSuspendedAt) || 0);
      campaign.runtimeSuspendedDelayMs = Math.max(0, Number(campaign.runtimeSuspendedDelayMs) || 0);
      campaign.runtimeSuspendedByProfileClosed = campaign.runtimeSuspendedByProfileClosed === true;
      campaign.runtimeSuspendReason = cleanText(campaign.runtimeSuspendReason, 100);
      const storedBrowserSessionId = cleanText(campaign.runtimeBrowserSessionId, 200).trim();
      const browserSessionChanged = !!(
        storedBrowserSessionId &&
        currentBrowserSessionId &&
        storedBrowserSessionId !== currentBrowserSessionId
      );
      let restoreResumeDelayMs = null;

      if (campaign.status === 'running') {
        /*
         * Nếu Chrome đã bị đóng hẳn, storage.session tạo session id mới khi mở lại.
         * Chỉ cộng đồng hồ đến checkpoint cuối cùng của phiên Chrome cũ, tuyệt đối
         * không cộng khoảng thời gian hồ sơ đã đóng.
         */
        if (browserSessionChanged && campaign.runtimeSuspendedByProfileClosed !== true) {
          const runStartedAt = Math.max(0, Number(campaign.runStartedAt) || 0);
          const fallbackCheckpoint = Math.max(
            runStartedAt,
            Math.max(0, Number(campaign.updatedAt) || 0)
          );
          const checkpointAt = Math.max(
            runStartedAt,
            Math.min(now(), Math.max(0, Number(campaign.runtimeCheckpointAt) || fallbackCheckpoint))
          );

          if (runStartedAt > 0) {
            campaign.elapsedMs += Math.max(0, checkpointAt - runStartedAt);
          }
          campaign.runtimeSuspendedDelayMs = getRuntimeRemainingDelayMs(campaign, checkpointAt);
          campaign.runStartedAt = 0;
          campaign.runtimeSuspendedByProfileClosed = true;
          campaign.runtimeSuspendedAt = checkpointAt;
          campaign.runtimeSuspendReason = 'browser_session_changed';
          campaign.runtimeCheckpointAt = checkpointAt;
          campaign.dueAt = 0;
        }

        /*
         * Nếu service worker thức dậy khi hồ sơ không còn cửa sổ Chrome nào,
         * giữ nguyên trạng thái campaign = running nhưng đóng băng đồng hồ.
         */
        if (!profileWindowOpen) {
          if (campaign.runtimeSuspendedByProfileClosed !== true) {
            const runStartedAt = Math.max(0, Number(campaign.runStartedAt) || 0);
            const checkpointAt = Math.max(
              runStartedAt,
              Math.min(now(), Math.max(0, Number(campaign.runtimeCheckpointAt) || now()))
            );
            if (runStartedAt > 0) {
              campaign.elapsedMs += Math.max(0, checkpointAt - runStartedAt);
            }
            campaign.runtimeSuspendedDelayMs = getRuntimeRemainingDelayMs(campaign, checkpointAt);
            campaign.runStartedAt = 0;
            campaign.runtimeSuspendedByProfileClosed = true;
            campaign.runtimeSuspendedAt = checkpointAt;
            campaign.runtimeSuspendReason = 'profile_closed';
            campaign.runtimeCheckpointAt = checkpointAt;
            campaign.dueAt = 0;
          }
        } else if (campaign.runtimeSuspendedByProfileClosed === true) {
          /*
           * Hồ sơ đã mở lại: tiếp tục chính xác từ thời gian đã chốt trước lúc đóng,
           * đồng thời giữ phần thời gian chờ còn dở của khách kế tiếp.
           */
          const resumeAt = now();
          restoreResumeDelayMs = Math.max(0, Number(campaign.runtimeSuspendedDelayMs) || 0);
          campaign.runtimeSuspendedByProfileClosed = false;
          campaign.runtimeSuspendedAt = 0;
          campaign.runtimeSuspendReason = '';
          campaign.runtimeSuspendedDelayMs = 0;
          campaign.runStartedAt = resumeAt;
          campaign.runtimeCheckpointAt = resumeAt;
          campaign.dueAt = 0;
        }
      }

      /* Hồ sơ bị đóng lúc đang chuẩn bị, chưa gửi khách nào: mở lại thì để TẠM DỪNG như vừa tải lại tiện ích (tự chạy tiếp, web và tiện ích đều có nút). */
      if (campaign.status === 'preparing' && browserSessionChanged) {
        markExtReloadPaused(campaign);
        campaign.status = 'paused'; campaign.pauseReason = 'extension_reload'; campaign.dueAt = 0;
        campaign.lastError = 'Hồ sơ bị đóng lúc đang chuẩn bị, chưa gửi khách nào.';
      }

      campaign.runtimeBrowserSessionId = currentBrowserSessionId || storedBrowserSessionId || '';

      if (campaign.status === 'paused' && campaign.pauseReason === 'image_error') {
        /*
         * BẢN SỬA 2026-09-15: LỖI ẢNH dùng thời gian thực tuyệt đối khi Chrome tắt/mở lại.
         *
         * Ví dụ lỗi lúc 10:00, cài thử lại 180 phút => hạn luôn là 13:00.
         * Chrome có đóng từ 10:30 tới 12:30 thì khi mở lại chỉ còn 30 phút; nếu mở
         * sau 13:00 thì attemptImageErrorRetry() bên dưới sẽ cho chạy tiếp ngay
         * (trừ khi đang nằm trong khung giờ tự động tạm dừng).
         *
         * imageErrorOccurredAt là mốc gốc bất biến. Dữ liệu phiên bản cũ chưa có
         * trường này sẽ suy ngược từ imageRetryStartedAt hoặc imageRetryAt.
         */
        let errorOccurredAt = Math.max(0, Number(campaign.imageErrorOccurredAt) || 0);
        if (!errorOccurredAt) {
          errorOccurredAt = Math.max(0, Number(campaign.imageRetryStartedAt) || 0);
        }
        if (!errorOccurredAt && campaign.imageRetryAt > 0) {
          errorOccurredAt = Math.max(0, campaign.imageRetryAt - campaign.imageRetryMinutes * 60 * 1000);
        }
        // Chỉ khi dữ liệu cũ thật sự không còn bất kỳ mốc nào mới fallback về hiện tại.
        if (!errorOccurredAt || errorOccurredAt > now()) errorOccurredAt = now();

        campaign.imageErrorOccurredAt = errorOccurredAt;
        campaign.imageRetryStartedAt = errorOccurredAt;
        campaign.imageRetryAt = errorOccurredAt + campaign.imageRetryMinutes * 60 * 1000;
        campaign.dueAt = campaign.imageRetryAt;
      }

      // Kiểm thẻ Facebook SAU khi đã chốt đồng hồ: thẻ chưa tải xong thì hàm thoát ở đây, lần sau mã phiên đã mới nên không chốt được nữa.
      if(!await ensureExtensionContext(campaign))return;
      attemptLoginReturnRecovery('restore').catch(() => {});

      // Lưu ngay session/checkpoint mới trước khi thực hiện các bước khôi phục khác.
      await persistCampaign();

      await ensureDailyScheduleLoaded();
      await refreshPhpProductRuntimeSettings('restore');
      await evaluateDailySchedule('restore');

      /*
       * Bản dự phòng: nếu chiến dịch đã ĐÃ XONG nhưng lần enqueue trước bị gián đoạn
       * đúng lúc Chrome dừng service worker, tạo lại cùng sync_id ổn định rồi gửi tiếp.
       */
      if (campaign && campaign.status === 'done' && Array.isArray(campaign.failures) && campaign.failures.length > 0) {
        await enqueueFailedCustomerSync(campaign);
        flushFailedCustomerSyncOutbox('restore_completed_campaign').catch(() => {});
      }

      if (
        campaign &&
        campaign.status === 'running' &&
        campaign.runtimeSuspendedByProfileClosed !== true &&
        !campaign.processing
      ) {
        const delay = restoreResumeDelayMs != null
          ? Math.max(0, restoreResumeDelayMs)
          : (campaign.dueAt ? Math.max(0, campaign.dueAt - now()) : 0);
        scheduleNext(delay);
      } else if (campaign && campaign.status === 'paused' && campaign.pauseReason === 'image_error') {
        await attemptImageErrorRetry('restore');
      } else if (campaign && campaign.status === 'paused' && campaign.pauseReason === 'network_error') {
        await attemptNetworkRecovery('restore');
      }
    } catch (_) {}
  }

  ensureDailyScheduleLoaded()
    .then(() => evaluateDailySchedule('startup'))
    .then(() => rearmDailyScheduleAlarm())
    .catch(() => {});
  async function markLoginRecoveryServerReturned(active) {
    const data = await chrome.storage.local.get(AUTORMKT_LOGIN_RECOVERY_PENDING_KEY);
    const snapshot = data[AUTORMKT_LOGIN_RECOVERY_PENDING_KEY];
    if (snapshot && snapshot.campaign_id === active.id) {
      snapshot.server_returned = true;
      snapshot.returned_at = now();
      snapshot.returned_count = active.loginReturnCount;
      await chrome.storage.local.set({[AUTORMKT_LOGIN_RECOVERY_PENDING_KEY]: snapshot});
    }
  }

  async function loginRecoverySettings(pageId) {
    return {ok:true,enabled:false,auto_login_recovery_enabled:false,localOnly:true};
  }
  async function loginRecoveryRead(body, receipt) {
    throw new Error('Bản Demo không sử dụng khôi phục từ server.');
  }
  async function getLoginReturnReceipt(snapshot) {
    const clientId = snapshot.transfer && snapshot.transfer.client_id || await getAutoRMKTStatusClientId();
    const campaignToken = cleanText(snapshot.campaign_id,80).replace(/[^a-zA-Z0-9_.:-]/g,'_') || 'campaign';
    const clientToken = cleanText(clientId,60).replace(/[^a-zA-Z0-9_.:-]/g,'_') || 'client';
    const uploadId = snapshot.transfer && snapshot.transfer.upload_id || ['login_return',snapshot.page_id,clientToken,campaignToken].join('_').slice(0,180);
    const body = new URLSearchParams({request_type:'login_recovery_receipt_get',alert_key:AUTORMKT_SESSION_ALERT_KEY,
      page_id:snapshot.page_id,campaign_id:snapshot.campaign_id,client_id:clientId,saved_at:String(snapshot.saved_at),
      pending_count:String((snapshot.pending_customers || []).length),upload_id:uploadId});
    return loginRecoveryRead(body, true);
  }
  async function confirmAutoLoginReceipt(snapshot) { return (await getLoginReturnReceipt(snapshot)).confirmed === true; }

  async function prepareAutoLoginRecovery(snapshot, retryBlocked = false) {
    if (!snapshot || !snapshot.campaign_id) throw new Error('Thiếu bản lưu khách chưa gửi.');
    if (campaign) {
      // Chỉ nút THỬ LẠI do người dùng bấm mới được tiếp tục một lượt đã dừng thủ công.
      if (retryBlocked && campaign.id === snapshot.campaign_id && campaign.status === 'paused' && campaign.pauseReason === 'manual' && campaign.loginReturnStatus && campaign.loginReturnStatus !== 'disabled') {
        campaign.pauseReason = 'facebook_session'; campaign.loginReturnStatus = 'queued'; campaign.loginReturnRetryAt = 0;
        await persistCampaign(true);
      }
      // 5.4.8: chiến dịch của đúng bản lưu đăng nhập bị bản cũ ghi đè lý do thành extension_reload thì khôi phục về facebook_session.
      if (campaign.id === snapshot.campaign_id && campaign.status === 'paused' && campaign.pauseReason === 'extension_reload') {
        campaign.pauseReason = 'facebook_session'; await persistCampaign(true);
      }
      if (campaign.id !== snapshot.campaign_id || campaign.status !== 'paused' || campaign.pauseReason !== 'facebook_session')
        throw new Error('Đang có chiến dịch khác; không đóng thẻ hoặc thay đổi chiến dịch.');
      const settings = await loginRecoverySettings(snapshot.page_id);
      const saved = (await chrome.storage.local.get(AUTORMKT_LOGIN_RECOVERY_PENDING_KEY))[AUTORMKT_LOGIN_RECOVERY_PENDING_KEY];
      if (saved?.campaign_id !== campaign.id) throw new Error('Bản lưu khách đã thay đổi.');
      if ((campaign.loginLocalRecoveryPrepared || !runtimeBool(settings.push_unsent_on_login_error, false)) && !saved.transfer && saved.server_returned !== true) {
        if (loginReturnFlight?.campaign === campaign) return {ready:false, retryAt:now()+2000};
        const active = campaign;
        const pending = active.customers.slice(active.index, Math.min(active.limit, active.customers.length)).map(item=>cleanText(item && item.raw,4000).trim()).filter(Boolean);
        if (pending.join('\n') !== saved.pending_customers.join('\n')) throw new Error('Khách chưa gửi khác bản lưu; giữ dữ liệu để kiểm tra.');
        clearLoginReturnRetry();
        active.loginReturnStatus = 'disabled'; active.loginLocalRecoveryPrepared = true;
        await persistCampaign(true);
        saved.local_resume = true;
        await chrome.storage.local.set({[AUTORMKT_LOGIN_RECOVERY_PENDING_KEY]:saved});
        return {ready:true,localResume:true};
      }
      if (campaign.loginReturnStatus === 'disabled') await forceFacebookSessionPendingReturn(campaign, 'auto_login_random');
      else await attemptLoginReturnRecovery('auto_login_prepare', retryBlocked);
      if (campaign) {
        if (campaign.loginReturnStatus === 'blocked') throw new Error(campaign.lastError || 'Chưa xác nhận được bàn giao khách.');
        return { ready: false, retryAt: campaign.loginReturnRetryAt || now() + LOGIN_RETURN_RETRY_MS,
          message: campaign.lastError || 'Đang chờ xác nhận khách chưa gửi đã về server…' };
      }
    }
    const stored = await chrome.storage.local.get([AUTORMKT_LOGIN_RECOVERY_PENDING_KEY,'armkt_random_start_pending_v1']);
    const current = stored[AUTORMKT_LOGIN_RECOVERY_PENDING_KEY];
    if (!current || current.campaign_id !== snapshot.campaign_id) throw new Error('Bản lưu checkpoint đã thay đổi.');
    if (current.server_returned !== true) {
      if (!await confirmAutoLoginReceipt(current)) throw new Error('Bản checkpoint chưa có xác nhận trả khách. Hãy kiểm tra/đẩy khách lên server trước; tiện ích không tự xóa danh sách.');
      current.server_returned=true;current.returned_at=now();
      await chrome.storage.local.set({[AUTORMKT_LOGIN_RECOVERY_PENDING_KEY]:current});
    }
    const pending = stored.armkt_random_start_pending_v1;
    if (pending && Array.isArray(pending.customers) && pending.customers.length) throw new Error('Còn lượt RANDOM chưa hoàn tất. Chưa đóng thẻ để tránh xung đột dữ liệu.');
    return {ready:true};
  }

  // 2.5.2: Gộp READY trùng vào một Promise, chỉ retry phép đọc xác nhận sản phẩm.
  let localLoginResumeFlight = null;
  function localLoginResumeError(message) {
    const error = new Error(message);
    error.loginRecoveryPermanent = true; error.loginRecoverySafe = true;
    return error;
  }
  async function resumeLocalLoginCampaign(campaignId, tabId) {
    if (localLoginResumeFlight) {
      if (localLoginResumeFlight.campaignId !== campaignId || localLoginResumeFlight.tabId !== tabId)
        throw localLoginResumeError('Đang khôi phục một chiến dịch hoặc thẻ khác. Khách vẫn được giữ.');
      return localLoginResumeFlight.promise;
    }
    const flight = {campaignId, tabId};
    flight.promise = resumeLocalLoginCampaignOnce(campaignId, tabId).catch(error => {
      if (error.profileProductCheck) {
        error.loginRecoveryTransient = error.retryableProfileProduct === true;
        error.loginRecoveryPermanent = !error.loginRecoveryTransient;
        error.loginRecoverySafe = true;
      }
      throw error;
    }).finally(() => { if (localLoginResumeFlight === flight) localLoginResumeFlight = null; });
    localLoginResumeFlight = flight;
    return flight.promise;
  }
  // v2.4.2: READY của đúng tab khôi phục chiến dịch tại hồ sơ, không lấy khách RANDOM.
  async function resumeLocalLoginCampaignOnce(campaignId, tabId) {
    const active = campaign;
    if (!active || active.id !== campaignId) throw localLoginResumeError('Chiến dịch cục bộ đã thay đổi.');
    if (active.status === 'running' || (active.status === 'paused' && active.pauseReason === 'schedule')) {
      // Lượt trước có thể đã lưu running nhưng READY/ACK bị gián đoạn.
      // Không reset index hay timer đang chạy; chỉ nối lại timer còn thiếu.
      await persistCampaign(true);
      await ensureDailyScheduleLoaded();
      await evaluateDailySchedule('login_resume_ack', {deferStart:true});
      if (campaign === active && active.status === 'running' && !active.processing && !active.dueAt) scheduleNext(0);
      return publicState();
    }
    if (!isLoginReturnCampaign(active) || !active.loginLocalRecoveryPrepared) throw localLoginResumeError('Chiến dịch đã dừng hoặc đổi trạng thái.');
    const snapshot = (await chrome.storage.local.get(AUTORMKT_LOGIN_RECOVERY_PENDING_KEY))[AUTORMKT_LOGIN_RECOVERY_PENDING_KEY];
    if (!snapshot?.local_resume || snapshot.campaign_id !== active.id || snapshot.server_returned || snapshot.transfer) throw localLoginResumeError('Khách đã bàn giao hoặc bản lưu không còn hợp lệ.');
    const fresh = getRequestConfigSnapshot();
    const cookie = await chrome.cookies.get({url:'https://www.facebook.com/',name:'c_user'});
    if (!fresh.fb_dtsg || !fresh.c_user || String(fresh.c_user)!==String(cookie?.value || '')) return null;
    if (active.requestConfig?.c_user && String(active.requestConfig.c_user)!==String(fresh.c_user)) throw localLoginResumeError('Tài khoản đăng nhập khác tài khoản của chiến dịch. Khách vẫn được giữ.');
    if (!String(active.messageTemplate || '').trim()) throw localLoginResumeError('Chiến dịch đã lưu chưa có nội dung tin nhắn. Nhập nội dung ở Bước 2 rồi tiếp tục.');
    if (active.requireImage && normalizeCampaignImages(active.images).length === 0 && !active.video) throw localLoginResumeError('Chiến dịch đã lưu thiếu ảnh bắt buộc. Chọn ảnh ở Bước 2 rồi tiếp tục.');
    await ensureProfileProductAllowed(active.pageId, true);
    await ensureDailyScheduleLoaded();
    if (campaign !== active || !isLoginReturnCampaign(active)) throw localLoginResumeError('Chiến dịch đã thay đổi trong lúc khôi phục.');
    active.tabId = tabId;
    active.requestConfig = fresh;
    active.loginLocalRecoveryPrepared = false;
    active.loginReturnStatus = 'disabled';
        // Khóa vị trí tiếp tục trước khi đổi sang running. Nếu index trong
        // storage/UI từng bị tụt sau facebook_rate_limit_paused thì phục hồi
        // theo số khách đã có kết quả, không gửi lại từ khách đầu tiên.
        reconcileProcessedCustomerIndex(campaign);

        const resumeTimestamp = now();
        campaign.startedAt = Number(campaign.startedAt) || resumeTimestamp;
        campaign.elapsedMs = Math.max(0, Number(campaign.elapsedMs) || 0);
        campaign.runtimeSuspendedByProfileClosed = false;
        campaign.runtimeSuspendedAt = 0;
        campaign.runtimeSuspendReason = '';
        campaign.runtimeSuspendedDelayMs = 0;
        campaign.runStartedAt = resumeTimestamp;
        campaign.status = 'running';
        campaign.processing = false;
        campaign.pauseReason = '';
        campaign.lastError = '';
        // Đã thực sự khôi phục và tiếp tục chạy: đóng vòng sự cố đăng nhập hiện tại.
        // Một lỗi đăng nhập/checkpoint phát sinh SAU mốc này là sự cố mới hợp lệ để gửi email mới.
        campaign.facebookSessionIncidentId = '';
        campaign.facebookSessionMailStatus = '';
        campaign.facebookSessionMailMessage = '';
        campaign.imageRetryAt = 0;
        campaign.imageRetryCount = 0;
        campaign.imageRetryWaitingForSchedule = false;
        campaign.schedulePausePeriods = [];
        // Làm mới token gửi sau khi người dùng đăng nhập lại hoặc xử lý checkpoint.
        const refreshedConfig = getRequestConfigSnapshot();
        if (refreshedConfig && refreshedConfig.fb_dtsg && refreshedConfig.c_user) {
          campaign.requestConfig = refreshedConfig;
        }
        await persistCampaign(true);
        await evaluateDailySchedule('manual_resume', {deferStart:true});
        if (campaign === active && active.status === 'running' && !active.processing) scheduleNext(0);
        sendEvent('resumed');
        sendAutoRMKTStatusHeartbeat('campaign_resumed').catch(() => {});
    const saved = (await chrome.storage.local.get(AUTORMKT_LOGIN_RECOVERY_PENDING_KEY))[AUTORMKT_LOGIN_RECOVERY_PENDING_KEY];
    if (saved?.campaign_id === campaignId && saved.saved_at === snapshot.saved_at) await chrome.storage.local.remove(AUTORMKT_LOGIN_RECOVERY_PENDING_KEY);
    return publicState();
  }

  /* 6.4.9: hồ sơ còn chữ OUT nhưng chiến dịch đã gửi THÀNH CÔNG (đã vượt checkpoint / đăng nhập lại thủ công rồi chạy tiếp)
   * → tự bỏ OUT bằng đúng luồng đổi tên của TỰ ĐĂNG NHẬP LẠI (đổi trên server trước, thành công mới lưu tên mới) và gỡ cờ
   * checkpoint. Lớp khóa nút "hồ sơ OUT" nghe chrome.storage nên tự mở khóa. Thử tối đa 1 lần / 60 giây; lỗi thì giữ OUT
   * và thử lại ở lượt gửi thành công sau. Không đổi luồng gửi / trả khách. */
  let loginOutRestoreAt = 0, loginOutRestoreFlight = null;
  function restoreProfileOutAfterLoginRecovered(trigger) {
    if (loginOutRestoreFlight || now() < loginOutRestoreAt) return loginOutRestoreFlight;
    loginOutRestoreAt = now() + 60000;
    loginOutRestoreFlight = (async () => {
      const name = await getAutoRMKTProfileName();
      if (!name || !/(?:^|\s)OUT$/i.test(name)) return '';
      const restored = await renameAutoLoginProfile();
      try { if (typeof clearFacebookCheckpoint === 'function') await clearFacebookCheckpoint(); } catch (_) {}
      sendAutoRMKTStatusHeartbeat('login_recovered_out_removed').catch(() => {});
      return restored;
    })().catch(() => '').finally(() => { loginOutRestoreFlight = null; });
    return loginOutRestoreFlight;
  }

  async function renameAutoLoginProfile() {
    return {ok:true,skipped:true,localOnly:true,reason:'demo_local_only'};
  }

  globalThis.__armktApplyControlSettings = () => refreshPhpProductRuntimeSettings('control_poll_settings');

  ensureAutoRMKTStatusHeartbeatAlarm();
  chrome.alarms.clear(AUTORMKT_FAILED_CUSTOMER_SYNC_ALARM_NAME).catch(()=>{});
  flushFailedCustomerSyncOutbox('service_worker_startup').catch(() => {});
  chrome.alarms.onAlarm.addListener(alarm => {
    if (alarm && alarm.name === LOGIN_RETURN_RETRY_ALARM) attemptLoginReturnRecovery('alarm').catch(() => {});
  });
  // Clear a stale badge first; restoreCampaign re-syncs the recovered state.
  syncSendingBadge();
  ArmktCommerce.configureRuns(
    ()=>commerceBusy>0 || campaign?.processing===true || (profileWindowKnownOpen!==false && ((campaign?.status==='running' && !campaign.runtimeSuspendedByProfileClosed))),
    async error=>{
      if(error?.armktAccountDeleted)return pauseForAccountDeleted(error);
      if (error?.armktFullAddonRequired) return pauseForFullAddon(error);
      scanRuntime.status='paused';
      if(campaign && campaign.status==='running'){
        clearNativeTimer();clearAlarm();clearNetworkRetryAlarm();
        if(campaign.runStartedAt>0)campaign.elapsedMs=(Number(campaign.elapsedMs)||0)+Math.max(0,now()-campaign.runStartedAt);
        campaign.runStartedAt=0;campaign.status='paused';campaign.pauseReason='license';campaign.lastError=error.message;
        await persistCampaign();sendEvent('paused',{alertMessage:error.message});
      }
    }
  );
  const loginRecoveryEngineReady = restoreCampaign();
  // 2.7.0: Nhận xác nhận DOM mất phiên, giữ nguyên index/phiếu/khách.
  // Không ngắt request đang gửi hoặc tự tiếp tục một campaign người dùng đã dừng.
  let loginGatePauseFlight = null;
  function loginGateWatchState() {
    if (!campaign) return {exists:false};
    return {exists:true,campaignId:campaign.id,tabId:campaign.tabId,pageId:campaign.pageId,createdAt:campaign.createdAt,
      status:campaign.status,pauseReason:campaign.pauseReason||'',processing:!!campaign.processing,
      suspended:campaign.runtimeSuspendedByProfileClosed===true};
  }
  function pauseForVisibleLoginGate(id, tabId) {
    if (loginGatePauseFlight) return loginGatePauseFlight;
    const active=campaign;
    if (!active || active.id!==id || active.tabId!==tabId || active.processing || active.runtimeSuspendedByProfileClosed ||
        !(active.status==='running'||active.status==='preparing'||(active.status==='paused'&&active.pauseReason==='network_error')))
      return Promise.resolve({ok:true,applied:false});
    // Khóa lịch chạy đồng bộ TRƯỚC await; request mới không thể chen vào trong
    // lúc pauseForFacebookProblem đọc cấu hình và lưu checkpoint.
    invalidateNetworkRecovery(active);
    clearNativeTimer();clearAlarm();active.status='paused';active.pauseReason='facebook_session';
    const job=(async()=>{
      await pauseForFacebookProblem(active,'Facebook đang hiển thị màn hình đăng nhập/Tiếp tục; cần đăng nhập lại để gửi tiếp.');
      return {ok:true,applied:true};
    })();
    loginGatePauseFlight=job;
    job.finally(()=>{if(loginGatePauseFlight===job)loginGatePauseFlight=null;}).catch(()=>{});
    return job;
  }

  /* 2.5.4: chiến dịch dừng vì "TIỆN ÍCH VỪA TẢI LẠI" (chỉ pauseReason extension_reload; CHECK POINT, DỪNG thủ công,
   * HẾT PAGE… không bị đụng tới).
   * - Sau 45 giây trang vẫn chưa tự TIẾP TỤC GỬI thì tự F5 đúng thẻ Facebook của chiến dịch (tối đa 3 lần, cách nhau
   *   ≥ 3 phút, không F5 khi còn tin đang gửi hoặc đang quét). Trang mới nạp tự bấm TIẾP TỤC như trước.
   * - Bản Full: kẹt quá 10 phút → báo máy chủ trả khách chưa gửi về KHO (máy chủ kiểm tra trùng như khi tiện ích trả khách)
   *   rồi kết thúc chiến dịch tại hồ sơ. Dừng ≥ 14 phút thì hỏi máy chủ trước khi gửi tiếp để không gửi trùng khách đã trả. */
  const ARMKT_EXT_RELOAD_WATCH_ALARM = 'armkt_ext_reload_watch_v1';
  const ARMKT_EXT_RELOAD_SERVER_RETURN = false;
  let extReloadWatchFlight = null, extReloadStuckFlight = null;
  function isExtReloadPaused(active) {
    return !!active && active.status === 'paused' && active.pauseReason === 'extension_reload';
  }
  function armExtReloadWatch() {
    try {
      Promise.resolve(chrome.alarms.get('armkt_ext_reload_watch_v1')).then(alarm => {
        if (!alarm) return chrome.alarms.create('armkt_ext_reload_watch_v1', {delayInMinutes: 0.5, periodInMinutes: 0.5});
      }).catch(() => {});
    } catch (_) {}
  }
  // Gọi ngay TRƯỚC khi đổi sang paused/extension_reload: chỉ lần chuyển trạng thái mới tính lại mốc kẹt.
  function markExtReloadPaused(active) {
    if (!active) return;
    if (active.status !== 'paused' || active.pauseReason !== 'extension_reload' || !(Number(active.extensionReloadPausedAt) > 0)) {
      active.extensionReloadPausedAt = now();
      active.extensionReloadF5Count = 0;
      active.extensionReloadF5At = 0;
      active.extensionReloadStuckReportAt = 0;
      active.extensionReloadStuckResult = '';
    }
    armExtReloadWatch();
  }
  async function extReloadRefreshTab(active) {
    if (recipientFlights > 0 || commerceBusy > 0) return false;
    if (String(scanRuntime && scanRuntime.status || '') === 'scanning') return false;
    const count = Math.max(0, Number(active.extensionReloadF5Count) || 0);
    if (count >= 3 || now() - (Number(active.extensionReloadF5At) || 0) < 180000) return false;
    if (!Number.isInteger(active.tabId)) return false;
    const tab = await chrome.tabs.get(active.tabId).catch(() => null);
    if (!tab || campaign !== active || !isExtReloadPaused(active) || tab.status === 'loading') return false;
    if (!/^https:\/\/([^/]+\.)?facebook\.com\//i.test(tab.url || tab.pendingUrl || '')) return false;
    active.extensionReloadF5Count = count + 1;
    active.extensionReloadF5At = now();
    try { await persistCampaign(true); } catch (_) { return false; }
    if (campaign !== active || !isExtReloadPaused(active)) return false;
    try { await chrome.tabs.reload(active.tabId); return true; } catch (_) { return false; }
  }
  /* 3.0.2: chiến dịch bị TẠM DỪNG "tiện ích vừa tải lại" đúng lúc lượt gửi cuối vừa xong: mọi khách đã có kết quả (0 khách chưa gửi),
   * không còn tin đang gửi → không còn gì để TIẾP TỤC GỬI. Chốt ĐÃ XONG đúng như lượt gửi cuối bình thường (finishCampaign('done')):
   * báo ĐÃ XONG lên máy chủ để TỰ ĐỘNG CHẠY TIẾP / HẾT KHÁCH chạy như cũ. Còn khách chưa gửi → giữ nguyên luồng cũ (tự F5, trả khách…). */
  async function finishDrainedExtReloadCampaign(active) {
    if (!isExtReloadPaused(active) || campaign !== active) return false;
    if (recipientFlights > 0 || commerceBusy > 0) return false;
    if (active.loginReturnStatus && active.loginReturnStatus !== 'disabled') return false;
    if (!Array.isArray(active.customers)) return false;
    const total = Math.min(Math.max(0, Number(active.limit) || 0), active.customers.length);
    if (total <= 0) return false;
    const results = (Array.isArray(active.successes) ? active.successes.length : 0) + (Array.isArray(active.failures) ? active.failures.length : 0);
    if (results < total || reconcileProcessedCustomerIndex(active) < total) return false;
    // Thẻ Facebook phải chạy mã tiện ích mới thì mới hỏi được lệnh CHẠY TIẾP: thẻ cũ chưa nạp lại → để luồng tự F5 cũ chạy
    // (thẻ mới tự TIẾP TỤC → ĐÃ XONG, hoặc lượt kiểm tra sau chốt). Không có bộ kiểm tra thẻ (Firefox) → chờ 45 giây như mốc F5 cũ,
    // chốt rồi F5 thẻ đúng 1 lần như luồng cũ.
    const lifecycle = globalThis.ArmktExtensionLifecycleBackground;
    let refreshTab = false;
    if (lifecycle && typeof lifecycle.checkTab === 'function') {
      let tabState = null;
      try { tabState = await lifecycle.checkTab(active.tabId); } catch (_) {}
      if (!tabState || !tabState.ready) return false;
    } else {
      if (now() - (Number(active.extensionReloadPausedAt) || 0) < 45000) return false;
      refreshTab = Math.max(0, Number(active.extensionReloadF5Count) || 0) < 3;
    }
    if (campaign !== active || !isExtReloadPaused(active) || recipientFlights > 0 || commerceBusy > 0) return false;
    active.lastError = '';
    await finishCampaign('done', active);
    if (campaign !== active || active.status !== 'done') return false;
    try { await chrome.alarms.clear('armkt_ext_reload_watch_v1'); } catch (_) {}
    if (refreshTab && Number.isInteger(active.tabId)) {
      try {
        const tab = await chrome.tabs.get(active.tabId);
        if (tab && tab.status !== 'loading' && /^https:\/\/([^/]+\.)?facebook\.com\//i.test(tab.url || tab.pendingUrl || '')) await chrome.tabs.reload(active.tabId);
      } catch (_) {}
    }
    return true;
  }
  async function extReloadWatchTickOnce() {
    const active = campaign;
    if (!isExtReloadPaused(active)) {
      try { await chrome.alarms.clear('armkt_ext_reload_watch_v1'); } catch (_) {}
      return;
    }
    if (await finishDrainedExtReloadCampaign(active)) return;
    if (!(Number(active.extensionReloadPausedAt) > 0)) {
      active.extensionReloadPausedAt = now();
      try { await persistCampaign(true); } catch (_) {}
      return;
    }
    const age = now() - Number(active.extensionReloadPausedAt);
    if (ARMKT_EXT_RELOAD_SERVER_RETURN && age >= 10 * 60000) { await reportExtReloadStuck(active); return; }
    if (age >= 45000) await extReloadRefreshTab(active);
  }
  function extReloadWatchTick() {
    if (!extReloadWatchFlight) extReloadWatchFlight = extReloadWatchTickOnce().catch(() => {}).finally(() => { extReloadWatchFlight = null; });
    return extReloadWatchFlight;
  }
  if (chrome.alarms && chrome.alarms.onAlarm) {
    chrome.alarms.onAlarm.addListener(alarm => {
      if (alarm && alarm.name === 'armkt_ext_reload_watch_v1') extReloadWatchTick();
    });
  }
  // Chiến dịch đã dừng extension_reload từ trước khi trình duyệt mở lại: bật lại bộ theo dõi.
  Promise.resolve(loginRecoveryEngineReady).then(() => { if (isExtReloadPaused(campaign)) armExtReloadWatch(); }).catch(() => {});

  /* 2.9.5: DỪNG THỦ CÔNG (nút TẠM DỪNG GỬI TIN của tiện ích) — nguyên văn luồng cũ, dùng chung cho nút trong tiện ích và lệnh DỪNG từ web.
   * Đã xong / đã dừng tay thì không làm gì (applied:false). Trạng thái được lưu (persistCampaign) như bấm nút; chỉ người dùng TIẾP TỤC mới chạy lại. */
  async function manualPauseCampaign() {
    if(!campaign||campaign.status==='done'||(campaign.status==='paused'&&campaign.pauseReason==='manual'))return {applied:false,status:campaign?campaign.status:'idle'};
    clearLoginReturnRetry();
    invalidateNetworkRecovery(campaign);
    if (Number(campaign.runStartedAt) > 0) {
      campaign.elapsedMs = Math.max(0, Number(campaign.elapsedMs) || 0) +
        Math.max(0, now() - Number(campaign.runStartedAt));
      campaign.runStartedAt = 0;
    }
    campaign.status = 'paused';
    campaign.pauseReason = 'manual';
    campaign.dueAt = 0;
    campaign.imageRetryAt = 0;
    campaign.imageRetryWaitingForSchedule = false;
    clearNativeTimer();
    clearAlarm();
    await persistCampaign();

    /*
     * Bấm TẠM DỪNG GỬI TIN cũng chốt và gửi ngay khách lỗi đã phát sinh,
     * nhưng vẫn dùng đúng 3 điều kiện an toàn giống lúc chiến dịch ĐÃ XONG.
     * Việc gửi PHP chạy qua outbox nên nếu mất mạng sẽ tự thử lại sau.
     */
    try {
      await syncFailedCustomersIfEligible(campaign, 'campaign_manual_pause');
    } catch (_) {}

    await notifyDemoCampaign('paused',campaign);
    sendEvent('paused');
    sendAutoRMKTStatusHeartbeat('campaign_paused').catch(() => {});
    return {applied:true,status:'paused'};
  }

  /* 2.9.5: lệnh DỪNG từ web (control_poll_background.js gọi). Chỉ dừng chiến dịch đang CHẠY hoặc đang tạm dừng TỰ ĐỘNG; đang chuẩn bị /
   * đã xong / đã dừng tay → not_running. Không lấy / trả khách, không đụng biên nhận. */
  async function remoteStopCampaign() {
    try { await loginRecoveryEngineReady; } catch (_) {}
    if (!campaign || !['running', 'paused'].includes(campaign.status)) return { applied: false, status: campaign ? campaign.status : 'idle' };
    return manualPauseCampaign();
  }

  globalThis.__armktLoginRecoveryEngine = {
    reloadState:()=>({status:campaign?.status||'idle',processing:!!campaign?.processing,recipientFlights,commerceBusy,scan:scanRuntime?.status,pendingRecovery:campaign?.status!=='done'&&!!((campaign?.status==='paused'&&!['manual','extension_reload'].includes(campaign.pauseReason))||campaign?.networkRecoveryScope||campaign?.loginReturnRetryAt||campaign?.imageRetryAt||campaign?.imageRetryWaitingForSchedule||campaign?.runtimeSuspendedByProfileClosed)}),
    pauseAccountDeleted: pauseForAccountDeleted,
    pauseForReactivation,
    ready: loginRecoveryEngineReady,
    pauseExtensionReload: pauseForExtensionReload,
    prepareToolReload,
    pauseFullAddon: pauseForFullAddon,
    state: () => publicState(),
    remoteStop: remoteStopCampaign, // 2.9.5: lệnh DỪNG từ web
    loginGateState: loginGateWatchState,
    pauseVisibleLoginGate: pauseForVisibleLoginGate,
    settings: loginRecoverySettings,
    prepare: prepareAutoLoginRecovery,
    resumeLocal: resumeLocalLoginCampaign,
    rename: renameAutoLoginProfile,
    markOut: ensureAutoRMKTProfileMarkedOut
  };
  loginRecoveryEngineReady
    .then(() => sendAutoRMKTStatusHeartbeat('service_worker_startup'),
      () => sendAutoRMKTStatusHeartbeat('service_worker_startup_error'))
    .catch(() => {});
})();
