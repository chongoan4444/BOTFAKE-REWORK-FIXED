/* =========================================================
 * BẢN SỬA 2026-12-22: Mỗi khách chỉ nằm ở MỘT nơi: Bước 1 (bản lưu này) → chiến dịch nền (khi nền đã nhận) → Bước 1 lại (khi hủy chiến dịch) hoặc KHO (khi trả).
 *   - Bản Full chỉ lưu khách có phiếu cấp (LẤY từ server); danh sách QUÉT đã có luồng đẩy KHO giữ. Bản Demo lưu cả danh sách quét.
 *   - Không ghi đè bản lưu khi ô chỉ đang chờ khôi phục; bản lưu ghi theo PAGE của khách, không theo PAGE đang chọn.
 *   - Khách đã giao cho chiến dịch bị bỏ khỏi bản lưu; lúc khôi phục còn đối chiếu lại với chiến dịch nền.
 *   - Đã QUÉT / lấy lượt khác / rời PAGE quá 20 phút, hoặc F5 / mở lại khi đã LẤY quá 50 phút, thì không tự nạp lại vào ô (máy chủ có thể đã trả các khách đó về KHO).
 * BẢN SỬA 2026-10-12: Khôi phục danh sách được khóa theo đúng PAGE + phiên đọc storage; callback chrome.storage trả muộn sau khi đổi PAGE sẽ bị hủy. Không khôi phục snapshot khi đang QUÉT.
 * BẢN SỬA 2026-10-12: Khi TỰ ĐỘNG QUÉT TIẾP đang ở giai đoạn đổi PAGE, tôn trọng window.__armktAutoScanListResetGuard: không lưu/khôi phục danh sách cũ và chủ động giữ #list_customer rỗng. Mục đích ngăn callback/snapshot của PAGE vừa quét ghi ngược danh sách cũ sau khi giao diện đã reset về 0.
 * BẢN SỬA 2026-09-08: TỰ LƯU DANH SÁCH KHÁCH HÀNG ĐỂ F5 KHÔNG MẤT.
 * - Khi người dùng nhập/dán/sửa #list_customer, tự lưu toàn bộ nội dung vào chrome.storage.local.
 * - Theo dõi cả các luồng addon gán trực tiếp textarea.value để snapshot luôn bám dữ liệu thực tế.
 * - Khi F5/tải lại Facebook, nếu #list_customer đang trống thì tự khôi phục bản đã lưu gần nhất.
 * - Nếu người dùng chủ động xóa sạch danh sách, trạng thái rỗng cũng được lưu để dữ liệu cũ không tự hiện lại.
 * - Dùng chrome.storage.local (addon có unlimitedStorage) để chịu được danh sách khách lớn; không phụ thuộc quota nhỏ của localStorage.
 * - Không thay đổi logic QUÉT / LỌC / ĐẨY SERVER / GỬI TIN và không can thiệp dữ liệu khách ở Bước 3.
 * ========================================================= */
(function () {
  'use strict';

  var STORAGE_KEY = 'armkt_step1_customer_list_persist_v1';
  var CAMPAIGN_KEY = 'armkt_bg_campaign_state_v2';
  var GRANT_KEY = 'armkt_queue_grant_v1_';
  var TEXTAREA_ID = 'list_customer';
  var SAVE_DEBOUNCE_MS = 350;
  var WATCH_INTERVAL_MS = 500;
  var AWAY_LIMIT_MS = 20 * 60 * 1000; // máy chủ tự trả khách lượt cũ sau 30 phút hồ sơ làm việc ở PAGE khác
  var TAKEN_LIMIT_MS = 50 * 60 * 1000; // RESET trên web đưa khách đã LẤY từ 1 giờ trở lên về KHO
  var WRITER = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  var textarea = null;
  var saveTimer = null;
  var watchTimer = null;
  var lastObservedValue = null;
  var restoring = false;
  var bound = false;
  var restoreEpoch = 0;
  var lastPageId = '';
  var lastScanAt = 0;
  var copy = null;      // bản lưu đang nằm trong chrome.storage (mọi thẻ dùng chung một bản)
  var copyMine = false; // ô này đang hiện đúng bản lưu → ô rỗng mới được xóa bản lưu
  var settled = false;  // đã đọc xong bản lưu cho PAGE đang chọn
  var grant = null;     // phiếu cấp của danh sách trong ô: {id, pageId, uids, auto, at}
  var owner = null;     // chiến dịch đang giữ khách: {id, uids, handing}
  var scanned = { pageId: '', text: '' }; // 3.1.8: lượt QUÉT gần nhất trong ô là khách của PAGE nào; null = vừa quét, chưa ghi

  function byId(id) {
    return document.getElementById(id);
  }

  function cleanPageId(value) {
    var match = String(value || '').match(/\d{5,}/);
    return match ? match[0] : '';
  }

  function currentPageInfo() {
    var select = byId('page_select');
    if (!select) return { pageId: '', pageName: '' };
    var option = select.options && select.selectedIndex >= 0 ? select.options[select.selectedIndex] : null;
    var rawValue = String(select.value || (option && option.value) || '');
    var rawText = String((option && option.textContent) || '').trim();
    return {
      pageId: cleanPageId(rawValue) || cleanPageId(rawText),
      pageName: rawText
    };
  }

  function storageAvailable() {
    try {
      return !!(chrome && chrome.storage && chrome.storage.local);
    } catch (_) {
      return false;
    }
  }

  function autoScanResetGuardActive() {
    try {
      return !!(window.__armktAutoScanListResetGuard && window.__armktAutoScanListResetGuard.active);
    } catch (_) {
      return false;
    }
  }

  function nativeScanActive() {
    try {
      var flag = byId('fchat_ai_scan');
      return String(flag && flag.value || '') === '1';
    } catch (_) { return false; }
  }

  function textLines(value) {
    return String(value == null ? '' : value).replace(/\r\n?/g, '\n').split('\n').filter(function (line) { return line.trim(); });
  }

  function lineUid(line) {
    var uid = String(line == null ? '' : line).split('|')[0].trim();
    return /^#\d+$/.test(uid) ? '' : uid; // bản Demo: dòng đã giấu UID không dùng lại được
  }

  function uidMap(lines) {
    var map = {};
    (Array.isArray(lines) ? lines : []).forEach(function (line) {
      var uid = lineUid(line && line.raw != null ? line.raw : line);
      if (uid) map[uid] = true;
    });
    return map;
  }

  function fullEdition() {
    return !!byId('btn_take_3000_customers');
  }

  function readStore(keys, callback) {
    try {
      chrome.storage.local.get(keys, function (result) {
        try { void chrome.runtime.lastError; } catch (_) {}
        callback(result || {});
      });
    } catch (_) { callback({}); }
  }

  // Bản lưu của 3.1.6 không ghi khách đã giao cho chiến dịch hay chưa → không dùng, tránh gửi trùng.
  function validCopy(saved) {
    return saved && Number(saved.version) === 1 && typeof saved.grantId === 'string' ? saved : null;
  }

  // Khách còn thật sự thuộc Bước 1: chưa giao, chưa bị QUÉT / lượt khác thay, chưa rời PAGE quá lâu.
  function restorable(saved) {
    return !!(saved && saved.text && !saved.heldBy && (saved.grantId || !fullEdition()) &&
      !(saved.grantId && saved.leftAt && Date.now() - saved.leftAt > AWAY_LIMIT_MS));
  }

  // Được nạp vào ô: bản lưu do chính thẻ này ghi, hoặc (sau F5 / mở lại) khách mới LẤY.
  function showable(saved) {
    return restorable(saved) && (!saved.grantId || saved.writer === WRITER || Date.now() - (Number(saved.takenAt) || 0) <= TAKEN_LIMIT_MS);
  }

  // 3.1.8: cả danh sách này QUÉT từ PAGE nào; '' = không biết (dán tay, có dòng lạ, bản lưu cũ).
  function scannedPage(lines) {
    var known = uidMap(textLines(scanned && scanned.text)), uids = Object.keys(uidMap(lines));
    return uids.length && uids.every(function (uid) { return known[uid]; }) ? scanned.pageId : '';
  }

  // Bản lưu đọc lúc mở trang, hoặc do thẻ khác / nền vừa ghi.
  function takeCopy(saved) {
    copy = validCopy(saved);
    if (copy && copy.scanPage) scanned = { pageId: copy.scanPage, text: copy.text }; // 3.1.8
  }

  function writeCopy(fields) {
    copy = Object.assign({ text: '', pageId: '', pageName: '', grantId: '', heldBy: '', leftAt: 0, takenAt: 0, updatedAt: Date.now() }, copy, fields, { version: 1, writer: WRITER });
    var data = {};
    data[STORAGE_KEY] = copy;
    try {
      chrome.storage.local.set(data, function () {
        // Đọc lastError để không tạo cảnh báo console nếu extension context vừa đóng khi F5.
        try { void chrome.runtime.lastError; } catch (_) {}
      });
    } catch (_) {}
  }

  // Khách trong ô thuộc Bước 1: bỏ khách chiến dịch đang giữ; bản Full bỏ cả dòng không có phiếu cấp.
  function ownText(value) {
    return textLines(value).filter(function (line) {
      var uid = lineUid(line);
      if (!uid || (owner && owner.uids[uid])) return false;
      return !fullEdition() || !!(grant && grant.uids[uid]);
    }).join('\n');
  }

  // Lớp 2, độc lập với việc bỏ khách khỏi bản lưu: khách có trong chiến dịch nền (chưa gửi, đã gửi, lỗi) không hiện lại.
  function outsideCampaign(saved, campaign) {
    var text = String(saved && saved.text || '');
    if (!campaign || !Array.isArray(campaign.customers)) return text;
    if (campaign.demoQueue) return saved.given === campaign.id || Number(saved.updatedAt) > Number(campaign.createdAt) ? text : ''; // bản Demo giấu UID trong chiến dịch
    var grants = campaign.queueGrants || {};
    if (saved.grantId && Object.keys(grants).length && !grants[saved.grantId]) return text; // lượt lấy khác của cùng khách
    var held = uidMap(campaign.customers.slice(0, Number(campaign.limit) || campaign.customers.length).concat(campaign.recalledUids || [])); // 3.1.8: + khách đã về KHO
    return textLines(text).filter(function (line) { return !held[lineUid(line)]; }).join('\n');
  }

  function pageMoved() {
    var pageId = currentPageInfo().pageId || '';
    if (!pageId || pageId === lastPageId) return;
    saveNow(); // thay đổi chưa kịp lưu thuộc PAGE cũ
    restoreEpoch += 1;
    lastPageId = pageId;
    settled = false;
    if (!copy || !copy.text || !copy.grantId || copy.heldBy) return;
    if (copy.pageId !== pageId) {
      if (!copy.leftAt) writeCopy({ leftAt: Date.now() });
    } else if (copy.leftAt) {
      if (Date.now() - copy.leftAt <= AWAY_LIMIT_MS) { writeCopy({ leftAt: 0 }); return; }
      var gone = copyMine ? uidMap(textLines(copy.text)) : {};
      copyMine = false;
      writeCopy({ heldBy: 'away' });
      dropFromBox(gone);
    }
  }

  // Lượt QUÉT thay toàn bộ ô: khách đang giữ không tự hiện lại nữa, chỉ còn TRẢ VỀ KHO.
  function scanTookList() {
    var at = Number(window.__armktScanListOwnerStartedAt) || 0; // script.js ghi mốc này lúc xóa ô để quét mới
    var changed = at !== lastScanAt;
    lastScanAt = at;
    if (!changed && !nativeScanActive()) return false;
    grant = null;
    owner = null;
    copyMine = false;
    settled = true;
    scanned = lastObservedValue = null; // 3.1.8: quét lại ra đúng danh sách cũ cũng phải ghi
    restoreEpoch += 1;
    lastPageId = currentPageInfo().pageId || lastPageId;
    if (copy && copy.text && !copy.heldBy) writeCopy({ heldBy: 'scan' });
    return true;
  }

  function dropFromBox(gone) {
    if (!textarea || nativeScanActive() || autoScanResetGuardActive()) return;
    var lines = textLines(textarea.value);
    var keep = lines.filter(function (line) { return !gone[lineUid(line)]; });
    if (keep.length !== lines.length) setBox(keep.join('\n'));
  }

  function setBox(value) {
    restoring = true;
    textarea.value = value;
    lastObservedValue = value;
    dispatchRestoreEvents();
    restoring = false;
  }

  function forceEmptyDuringAutoPageSwitch() {
    if (!autoScanResetGuardActive() || !textarea) return false;
    try {
      if (String(textarea.value || '') !== '') textarea.value = '';
      lastObservedValue = '';
      var count = byId('coutInbox');
      if (count) count.textContent = '0';
    } catch (_) {}
    return true;
  }

  function saveNow() {
    if (!textarea || restoring || !storageAvailable()) return;
    if (forceEmptyDuringAutoPageSwitch()) return;
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }

    var value = String(textarea.value || '');
    // Chiến dịch đang nhận khách, hoặc khách do GỬI RANDOM / CHẠY TIẾP lấy còn được chính lượt đó giữ → chưa lưu.
    if (value === lastObservedValue || (owner && owner.handing) || (grant && grant.auto)) return;
    if (scanTookList()) return;
    lastObservedValue = value;
    if (!scanned) scanned = { pageId: lastPageId, text: value };
    var text = ownText(value);
    if (!text && !copyMine) return;
    var page = currentPageInfo();
    var known = copyMine ? uidMap(textLines(copy.text)) : {};
    // Lọc / hoàn tác danh sách của PAGE A lúc đang chọn PAGE B thì vẫn là khách của PAGE A.
    var pageId = grant ? grant.pageId : (textLines(text).some(function (line) { return known[lineUid(line)]; }) ? copy.pageId : (lastPageId || page.pageId));
    copyMine = !!text;
    if (!text) scanned = { pageId: '', text: '' }; // ô bị xóa trắng: khách dán vào sau đó không tính là khách vừa quét
    if (!text && fullEdition()) { writeCopy({ heldBy: 'cleared' }); return; } // luồng khác xóa trắng ô: không tự nạp lại, chỉ còn TRẢ VỀ KHO
    writeCopy({ text: text, pageId: pageId, pageName: page.pageId === pageId ? page.pageName : '', grantId: grant ? grant.id : '', heldBy: '', leftAt: 0, takenAt: grant ? grant.at : 0, updatedAt: Date.now(), given: grant && (!copy || copy.grantId !== grant.id) ? '' : (copy && copy.given || ''), scanPage: grant ? '' : scannedPage(textLines(text)) });
  }

  function scheduleSave() {
    if (!textarea || restoring) return;
    if (forceEmptyDuringAutoPageSwitch()) return;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, SAVE_DEBOUNCE_MS);
  }

  function dispatchRestoreEvents() {
    if (!textarea) return;
    try { textarea.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
    try { textarea.dispatchEvent(new Event('change', { bubbles: true })); } catch (_) {}
  }

  function restoreIfEmpty(done) {
    done = typeof done === 'function' ? done : function () {};
    if (autoScanResetGuardActive() || nativeScanActive()) {
      forceEmptyDuringAutoPageSwitch();
      done(false);
      return;
    }

    // Mỗi lần đọc storage gắn với đúng PAGE + epoch hiện tại. Nếu trong lúc chờ
    // người dùng/auto scan đổi PAGE thì callback cũ không còn quyền phục hồi.
    var requestPageId = currentPageInfo().pageId || '';
    var requestEpoch = restoreEpoch;

    // Chiến dịch nền khôi phục trước; chưa biết PAGE / chưa biết chiến dịch thì nhịp sau thử lại.
    if (!textarea || !storageAvailable() || !requestPageId || window.__armktBackgroundCampaignRestorePending === true) {
      done(false);
      return;
    }

    readStore([STORAGE_KEY, CAMPAIGN_KEY], function (result) {
      var campaign = result[CAMPAIGN_KEY];
      var saved = validCopy(result[STORAGE_KEY]);
      var savedText = '';
      if (!String(textarea.value || '').trim() && showable(saved) && saved.pageId === requestPageId) {
        savedText = outsideCampaign(saved, campaign);
      }
      // Phiếu cấp của danh sách sắp hiện, hoặc của chiến dịch đang hiện trong ô (F5, tự khôi phục).
      var grantId = savedText || (!grant && restorable(saved)) ? saved.grantId
        : (grant ? '' : Object.keys(campaign && campaign.queueGrants || {}).pop() || (saved && saved.grantId) || '');

      readStore([GRANT_KEY + grantId], function (found) {
        // Kiểm tra lần cuối ngay trước khi ghi DOM để chặn callback trả muộn.
        if (autoScanResetGuardActive() || nativeScanActive() || requestEpoch !== restoreEpoch || (currentPageInfo().pageId || '') !== requestPageId) {
          done(false);
          return;
        }
        settled = true;
        found = found[GRANT_KEY + grantId];
        if (found && (savedText || !grant)) grant = { id: grantId, pageId: cleanPageId(found.pageId), uids: uidMap(found.customers), auto: false, at: Number(found.receivedAt) || 0 };
        if (!savedText || String(textarea.value || '').trim()) {
          if (copy && copy.text && copy.text === ownText(textarea.value)) copyMine = true;
          done(false);
          return;
        }

        owner = null;
        copyMine = true;
        if (saved.leftAt) writeCopy({ leftAt: 0 });
        setBox(savedText);

        try {
          document.dispatchEvent(new CustomEvent('armkt_customer_list_restored', {
            detail: {
              count: textLines(savedText).length,
              pageId: requestPageId,
              updatedAt: Number(saved.updatedAt) || 0
            }
          }));
        } catch (_) {}

        done(true);
      });
    });
  }

  // Mã chiến dịch có sẵn lúc tạo (armkt_bg_<ms base36>_…): bản lưu ghi sau lúc đó là danh sách khác, không phải khách của chiến dịch.
  function savedAfter(campaignId) {
    return restorable(copy) && Number(copy.updatedAt) > (parseInt(String(campaignId).split('_')[2], 36) || Infinity);
  }

  // Nền đã nhận chiến dịch. started=false: mới tạo, chỉ đánh dấu (khởi chạy hỏng thì khách còn nguyên ở Bước 1);
  // started=true: chiến dịch giữ các khách này → bỏ khỏi bản lưu.
  window.__armktStep1ListGiven = function (campaignId, customers, started) {
    campaignId = String(campaignId || '');
    if (started && savedAfter(campaignId)) return;
    if (started && window.__armktScanListGiven) window.__armktScanListGiven(customers);
    var uids = uidMap(customers);
    if (owner && owner.id === campaignId) Object.keys(owner.uids).forEach(function (uid) { uids[uid] = true; });
    owner = { id: campaignId, uids: uids, handing: !started };
    if (started && grant) grant.auto = false;
    if (!grant) settled = false; // đọc lại phiếu cấp từ chiến dịch
    if (!copy || !copy.text) return;
    var lines = textLines(copy.text);
    var rest = lines.filter(function (line) { return !uids[lineUid(line)]; });
    if (rest.length === lines.length) return;
    if (!started) {
      if (!copy.heldBy) writeCopy({ heldBy: campaignId });
      return;
    }
    copyMine = false;
    writeCopy({ text: rest.join('\n'), heldBy: copy.heldBy === campaignId ? '' : copy.heldBy, given: campaignId });
  };

  // Chiến dịch đã hủy: khách chưa gửi (pending) trở lại Bước 1, khách đã xử lý không bao giờ được lưu lại.
  window.__armktStep1ListReleased = function (campaignId, pending) {
    if (window.__armktScanListGiven) window.__armktScanListGiven(pending, true);
    campaignId = String(campaignId || (owner && owner.id) || '');
    var left = uidMap(pending);
    var mine = owner && owner.id === campaignId;
    if (copy && copy.heldBy && copy.heldBy === campaignId) {
      writeCopy({ heldBy: '', text: textLines(copy.text).filter(function (line) { var uid = lineUid(line); return left[uid] || (mine && !owner.uids[uid]); }).join('\n') }); // giữ cả khách vượt giới hạn gửi
    }
    if (!mine) return;
    if (Array.isArray(pending)) {
      Object.keys(left).forEach(function (uid) { delete owner.uids[uid]; });
      owner.handing = false;
    } else owner = null;
    lastObservedValue = null;
  };

  // Vừa nhận phiếu cấp mới. auto = GỬI RANDOM / CHẠY TIẾP: lượt đó tự giữ khách tới khi chiến dịch nhận.
  window.__armktStep1ListTaken = function (id, pageId, customers, auto) {
    if (grant && grant.id === id) return;
    grant = { id: id, pageId: pageId, uids: uidMap(customers), auto: !!auto, at: Date.now() };
    owner = null;
    copyMine = false;
    lastObservedValue = null;
    if (copy && copy.text && !copy.heldBy && copy.grantId !== id) writeCopy({ heldBy: 'taken' });
    // LẤY bằng tay: ghi nhớ ngay, ô có bị xóa trước lần lưu kế tiếp thì nút TRẢ VỀ KHO vẫn còn.
    if (!auto) writeCopy({ text: textLines((customers || []).join('\n')).join('\n'), pageId: pageId, pageName: '', grantId: id, heldBy: '', leftAt: 0, takenAt: Date.now(), updatedAt: Date.now(), given: '' });
  };

  // Bản lưu đang hiện sẵn trong ô hoặc còn được tự nạp lại.
  function shown() { return copyMine ? restorable(copy) : showable(copy); }

  // Khách Bước 1 đang giữ ngoài chiến dịch. thisPage: vừa hủy chiến dịch ở PAGE đang chọn, khách vượt giới hạn gửi luôn đi cùng; except: bỏ các dòng đã có trong danh sách này.
  window.__armktStep1OwnList = function (thisPage, except) {
    if (thisPage ? !restorable(copy) || copy.pageId !== currentPageInfo().pageId : !shown()) return '';
    var skip = uidMap(textLines(except));
    return textLines(copy.text).filter(function (line) { return !skip[lineUid(line)]; }).join('\n');
  };

  function pageTitle(pageId) {
    var select = byId('page_select');
    var option = Array.prototype.filter.call(select ? select.options : [], function (item) { return cleanPageId(item.value) === pageId; })[0];
    var name = option ? option.textContent : (copy && copy.pageId === pageId ? copy.pageName : '');
    return String(name || '').replace(/^\s*\d+\s*[-–—]\s*/, '').trim() || pageId;
  }

  // 3.1.8: danh sách này LẤY từ KHO của PAGE nào (theo phiếu cấp); null = không phải khách LẤY từ KHO.
  window.__armktStep1ListOwner = function (customers) {
    if (!grant || !Object.keys(uidMap(customers)).some(function (uid) { return grant.uids[uid]; })) return null;
    return { pageId: grant.pageId, pageName: pageTitle(grant.pageId) };
  };

  // PAGE của danh sách đang hiện (LẤY từ KHO hoặc vừa QUÉT); null = không rõ của PAGE nào.
  window.__armktStep1ListPage = function (text) {
    saveNow(); // vừa quét xong có thể chưa kịp ghi lại danh sách là của PAGE nào
    var lines = textLines(text), list = window.__armktStep1ListOwner(lines), from = list ? '' : scannedPage(lines);
    return list || (from ? { pageId: from, pageName: pageTitle(from) } : null);
  };

  // 3.1.8: ô đang giữ khách của PAGE khác PAGE đang chọn → câu báo để chặn GỬI; '' = đúng PAGE hoặc không biết của PAGE nào.
  window.__armktStep1WrongPage = function (customers) {
    var list = window.__armktStep1ListOwner(customers), from = list ? '' : scannedPage(customers), pageId = currentPageInfo().pageId;
    if (from) list = { pageId: from, pageName: pageTitle(from) };
    if (!list || !list.pageId || !pageId || list.pageId === pageId) return '';
    // Bản Full tự đẩy khách QUÉT lên KHO: gửi thẳng từ ô thì khách vừa được gửi vừa nằm trong KHO, nên chỉ nhắc LẤY.
    return 'Danh sách này là khách của PAGE ' + list.pageName + '. ' + (from && fullEdition() ? 'Hãy LẤY khách của PAGE đang chọn để gửi.'
      : 'Chọn lại đúng PAGE đó để gửi, hoặc ' + (from ? 'QUÉT khách của PAGE đang chọn.' : 'bấm TRẢ VỀ KHO rồi LẤY khách của PAGE đang chọn.'));
  };

  // Khách có phiếu cấp Bước 1 còn giữ, kể cả khi không tự hiện lại vào ô: cho nút TRẢ VỀ KHO và câu chặn LẤY thêm.
  window.__armktStep1Held = function (campaign) {
    if (!copy || !copy.text || !copy.grantId || /^armkt_bg_/.test(copy.heldBy)) return null;
    return {
      lines: textLines(outsideCampaign(copy, campaign)),
      grantId: copy.grantId, pageId: copy.pageId, pageName: copy.pageName, campaignId: copy.given || '',
      kept: shown(), // còn tự hiện lại khi chọn đúng PAGE đó
      inBox: shown() && copy.pageId === currentPageInfo().pageId
    };
  };

  // Máy chủ đã xác nhận nhận lại các khách này về KHO.
  window.__armktStep1ListReturned = function (grantId, lines) {
    if (!copy || copy.grantId !== grantId) return;
    var gone = uidMap(lines);
    writeCopy({ text: textLines(copy.text).filter(function (line) { return !gone[lineUid(line)]; }).join('\n') });
    if (!grant || grant.id === grantId) dropFromBox(gone);
  };

  // Thẻ Facebook khác vừa giao / trả / thay danh sách: bỏ khỏi ô này các khách không còn ở Bước 1, rồi đọc lại bản lưu.
  function onCopyChanged(changes, area) {
    var change = area === 'local' && changes && changes[STORAGE_KEY];
    if (!change || (change.newValue && change.newValue.writer === WRITER)) return;
    var gone = uidMap(textLines(copy && copy.text));
    takeCopy(change.newValue);
    if (copy && !copy.heldBy) Object.keys(uidMap(textLines(copy.text))).forEach(function (uid) { delete gone[uid]; });
    copyMine = false;
    settled = false;
    dropFromBox(gone);
  }

  function bindTextarea() {
    if (bound) return;
    textarea = byId(TEXTAREA_ID);
    if (!textarea) return;
    bound = true;
    lastPageId = currentPageInfo().pageId || '';

    var pageSelect = byId('page_select');
    if (pageSelect && !pageSelect.__armktPersistPageEpochBound) {
      pageSelect.__armktPersistPageEpochBound = true;
      pageSelect.addEventListener('change', pageMoved, true);
    }

    restoreIfEmpty(function () {
      textarea.addEventListener('input', scheduleSave, true);
      textarea.addEventListener('change', saveNow, true);
      textarea.addEventListener('blur', saveNow, true);

      // Nhiều luồng cũ dùng textarea.value = ... / jQuery.val() mà không phát input.
      // Poll nhẹ để tự lưu cả những lần thay đổi đó.
      watchTimer = window.setInterval(function () {
        if (!textarea || !document.documentElement.contains(textarea)) {
          textarea = byId(TEXTAREA_ID);
          if (!textarea) return;
          settled = copyMine = false; // giao diện dựng lại: ô mới chưa hiện bản lưu
          lastObservedValue = null;
        }
        if (forceEmptyDuringAutoPageSwitch() || scanTookList()) return;
        pageMoved();
        if (!settled) restoreIfEmpty();
        if (String(textarea.value || '') !== lastObservedValue) scheduleSave();
      }, WATCH_INTERVAL_MS);
    });
  }

  function init() {
    var tries = 0;
    var timer = window.setInterval(function () {
      tries += 1;
      if (byId(TEXTAREA_ID)) {
        clearInterval(timer);
        bindTextarea();
      } else if (tries >= 120) {
        clearInterval(timer);
      }
    }, 250);
  }

  // Cố ghi snapshot mới nhất trước khi rời trang. chrome.storage.local là bất đồng bộ,
  // còn việc lưu debounce trong quá trình nhập đã đảm bảo phần lớn dữ liệu được ghi trước F5.
  window.addEventListener('pagehide', saveNow, true);
  window.addEventListener('beforeunload', saveNow, true);

  if (storageAvailable()) {
    readStore([STORAGE_KEY], function (result) { if (!copy) takeCopy(result[STORAGE_KEY]); });
    try { chrome.storage.onChanged.addListener(onCopyChanged); } catch (_) {}
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
