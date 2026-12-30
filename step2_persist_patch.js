/**
 * ============================================================
 *  PATCH: Step 2 - Auto save & restore last inputs (v2)
 *  BẢN SỬA: Sau khi gửi xong và tạo chiến dịch mới, luôn dùng NỘI DUNG + ẢNH mới nhất của Phần 2; không để dữ liệu cũ theo PAGE ghi đè bản GLOBAL mới hơn.
 *  BẢN SỬA: Khi Bước 2 đã nạp thành công cấu hình NỘI DUNG + ẢNH từ PHP, dữ liệu lưu cũ theo PAGE/GLOBAL không được phép ghi đè lại nội dung hoặc bộ ảnh server trong cùng phiên giao diện.
 * ============================================================
 *  YÊU CẦU:
 *  - Ở Step 2 (Gửi tin nhắn) lưu lại TẤT CẢ dữ liệu của các phần gần nhất.
 *  - Lần sau mở extension sẽ TỰ HIỂN THỊ LẠI (restore).
 *
 *  Phạm vi Step 2 hiện tại trong popup.html:
 *  - #sending_order (select)
 *  - #messages (textarea)
 *  - input[name="fcai_send_position"] (radio)
 *  - #limit_message_sent (number)
 *  - #from_time, #to_time (number)
 *  - #image_file (file multiple) + #upload_preview (preview)
 *
 *  Ghi chú:
 *  - File input không thể restore trực tiếp bằng "set value" (security).
 *    => Chúng ta lưu DataURL (base64) và rebuild lại FileList bằng DataTransfer.
 *  - Ưu tiên chrome.storage.local cho state text/số/radio (bền giữa các lần mở/đóng).
 *  - Ảnh sẽ lưu tách riêng, ưu tiên chrome.storage.local; nếu vượt quota thì fallback sang IndexedDB
 *    để tránh trường hợp ảnh ~800KB mở lại không còn hiển thị.
 *  - Lưu theo 2 key:
 *      (1) GLOBAL: armkt_step2_state_v1
 *      (2) THEO PAGE ID (nếu có): armkt_step2_state_v1::<page_id>
 */

(function () {
  "use strict";

  const KEY_GLOBAL = "armkt_step2_state_v1";
  const KEY_BY_PAGE_PREFIX = "armkt_step2_state_v1::";
  const IMAGE_DB_NAME = "armkt_step2_image_cache_db";
  const IMAGE_STORE_NAME = "images";
  const IMAGE_STORAGE_MODE_LOCAL = "chrome_storage_local";
  const IMAGE_STORAGE_MODE_IDB = "indexeddb";
  const IMAGE_STORAGE_MODE_NONE = "none";
  // Chỉ lưu/khôi phục ảnh nhỏ hơn 1 MB; ảnh đúng 1 MB cũng bị từ chối.
  const MAX_IMAGE_SIZE_BYTES = 1024 * 1024;
  const MAX_IMAGE_COUNT = 7;

  // Debounce helper
  function debounce(fn, wait) {
    let t = null;
    return function (...args) {
      clearTimeout(t);
      t = setTimeout(() => fn.apply(this, args), wait);
    };
  }

  function $(sel) {
    return document.querySelector(sel);
  }

  function $all(sel) {
    return Array.from(document.querySelectorAll(sel));
  }

  function isVisible(el) {
    if (!el) return false;
    if (el.classList && el.classList.contains("d-none")) return false;
    return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  }

  function getCurrentPageId() {
    const input = $("#page_id_input");
    const valInput = (input && (input.value || "").trim()) || "";
    if (valInput) return valInput;

    const sel = $("#page_select");
    const valSel = (sel && (sel.value || "").trim()) || "";
    if (valSel) return valSel;

    return "";
  }

  function getImageCacheKey(pageId) {
    return pageId ? (KEY_BY_PAGE_PREFIX + pageId + "::__images") : (KEY_GLOBAL + "::__images");
  }

  async function fileToDataUrl(file) {
    return new Promise((resolve) => {
      try {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result || ""));
        fr.onerror = () => resolve("");
        fr.readAsDataURL(file);
      } catch (e) {
        resolve("");
      }
    });
  }

  async function dataUrlToFile(dataUrl, name, type) {
    try {
    // Decode saved bytes locally: content-page CSP may reject fetch(data:...) after F5.
    const match = /^data:(image\/[^;,]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(String(dataUrl || ''));
    if (!match) return null;
    const bytes = atob(match[2].replace(/\s/g, ''));
    if (!bytes.length || bytes.length >= 1024 * 1024) return null;
    const buffer = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) buffer[i] = bytes.charCodeAt(i);
    return new File([buffer], name || 'image.png', { type: match[1] });
    } catch (e) {
      return null;
    }
  }

  function pickKeyForSave() {
    const pid = getCurrentPageId();
    return pid ? KEY_BY_PAGE_PREFIX + pid : "";
  }

  // Chọn đúng trạng thái Phần 2 mới nhất theo timestamp.
  // Trước đây code luôn ưu tiên state theo PAGE nếu key đó tồn tại, kể cả khi
  // GLOBAL vừa được cập nhật bởi chiến dịch mới hơn. Vì vậy sau khi bấm
  // "Gửi chiến dịch mới", chọn PAGE khác rồi sang Phần 2 có thể bị kéo lại
  // nội dung/ảnh cũ của PAGE đó. Khi bằng timestamp, ưu tiên GLOBAL vì GLOBAL
  // đại diện cho lần chỉnh/sử dụng Phần 2 gần nhất trên toàn addon.
  function pickNewestStep2State(pageState, globalState) {
    const pageValid = !!(pageState && typeof pageState === "object");
    const globalValid = !!(globalState && typeof globalState === "object");

    if (!pageValid) return globalValid ? globalState : null;
    if (!globalValid) return pageState;

    const pageTs = Number(pageState.ts || 0);
    const globalTs = Number(globalState.ts || 0);
    return globalTs >= pageTs ? globalState : pageState;
  }

  function openImageDb() {
    return new Promise((resolve, reject) => {
      try {
        const req = indexedDB.open(IMAGE_DB_NAME, 1);
        req.onupgradeneeded = function () {
          const db = req.result;
          if (!db.objectStoreNames.contains(IMAGE_STORE_NAME)) {
            db.createObjectStore(IMAGE_STORE_NAME, { keyPath: "key" });
          }
        };
        req.onsuccess = function () {
          resolve(req.result);
        };
        req.onerror = function () {
          reject(req.error || new Error("open indexeddb failed"));
        };
      } catch (e) {
        reject(e);
      }
    });
  }

  async function idbSetImages(cacheKey, images) {
    const db = await openImageDb();
    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(IMAGE_STORE_NAME, "readwrite");
        const store = tx.objectStore(IMAGE_STORE_NAME);
        store.put({ key: cacheKey, images: Array.isArray(images) ? images : [], ts: Date.now() });
        tx.oncomplete = function () {
          try { db.close(); } catch (e) {}
          resolve(true);
        };
        tx.onerror = function () {
          try { db.close(); } catch (e) {}
          reject(tx.error || new Error("idb write failed"));
        };
      } catch (e) {
        try { db.close(); } catch (err) {}
        reject(e);
      }
    });
  }

  async function idbGetImages(cacheKey) {
    const db = await openImageDb();
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(IMAGE_STORE_NAME, "readonly");
        const store = tx.objectStore(IMAGE_STORE_NAME);
        const req = store.get(cacheKey);
        req.onsuccess = function () {
          try { db.close(); } catch (e) {}
          const row = req.result;
          resolve(row && Array.isArray(row.images) ? row.images : []);
        };
        req.onerror = function () {
          try { db.close(); } catch (e) {}
          resolve([]);
        };
      } catch (e) {
        try { db.close(); } catch (err) {}
        resolve([]);
      }
    });
  }

  async function idbDeleteImages(cacheKey) {
    try {
      const db = await openImageDb();
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(IMAGE_STORE_NAME, "readwrite");
          const store = tx.objectStore(IMAGE_STORE_NAME);
          store.delete(cacheKey);
          tx.oncomplete = function () {
            try { db.close(); } catch (e) {}
            resolve(true);
          };
          tx.onerror = function () {
            try { db.close(); } catch (e) {}
            resolve(false);
          };
        } catch (e) {
          try { db.close(); } catch (err) {}
          resolve(false);
        }
      });
    } catch (e) {
      return false;
    }
  }

  function collectStep2SimpleState() {
    const sendingOrder = $("#sending_order");
    const messages = $("#messages");
    const limit = $("#limit_message_sent");
    const fromTime = $("#from_time");
    const toTime = $("#to_time");
    const sendPos = document.querySelector('input[name="fcai_send_position"]:checked');

    return {
      _v: 2,
      ts: Date.now(),
      page_id: getCurrentPageId(),
      sending_order: sendingOrder ? sendingOrder.value : "",
      messages: messages ? messages.value : "",
      send_position: sendPos ? sendPos.value : "2",
      limit_message_sent: limit ? limit.value : "",
      from_time: fromTime ? fromTime.value : "",
      to_time: toTime ? toTime.value : "",
      image_storage_mode: IMAGE_STORAGE_MODE_NONE,
      image_cache_key: "",
      images: []
    };
  }

  async function collectImagesState() {
    const input = $("#image_file");
    if (!input || !input.files || input.files.length === 0) return [];

    const files = Array.from(input.files);
    const out = [];
    for (const f of files) {
      if (!f || Number(f.size) <= 0 || Number(f.size) >= MAX_IMAGE_SIZE_BYTES) continue;
      if (out.length >= MAX_IMAGE_COUNT) break;
      const dataUrl = await fileToDataUrl(f);
      if (!dataUrl) continue;
      out.push({
        name: f.name,
        type: f.type,
        size: f.size,
        dataUrl
      });
    }
    return out;
  }

  async function persistImagesForState(state, images) {
    const cacheKey = getImageCacheKey(state.page_id || getCurrentPageId());
    state.image_cache_key = cacheKey;

    if (!Array.isArray(images) || images.length === 0) {
      state.images = [];
      state.image_storage_mode = IMAGE_STORAGE_MODE_NONE;
      await idbDeleteImages(cacheKey);
      return;
    }

    // Thử lưu trực tiếp vào chrome.storage.local trước để vẫn tương thích với logic cũ.
    // Nếu vượt quota thì chuyển sang IndexedDB nhưng vẫn giữ được ảnh để restore ổn định hơn.
    state.images = images;
    state.image_storage_mode = IMAGE_STORAGE_MODE_LOCAL;

    try {
      const testPayload = {};
      testPayload["__armkt_step2_images_probe__"] = {
        image_cache_key: cacheKey,
        images,
        ts: Date.now()
      };
      await chrome.storage.local.set(testPayload);
      try {
        await chrome.storage.local.remove("__armkt_step2_images_probe__");
      } catch (e) {}
      await idbDeleteImages(cacheKey);
    } catch (e) {
      state.images = [];
      state.image_storage_mode = IMAGE_STORAGE_MODE_IDB;
      try {
        await idbSetImages(cacheKey, images);
      } catch (e2) {
        state.image_storage_mode = IMAGE_STORAGE_MODE_NONE;
        state.image_cache_key = "";
      }
    }
  }

  async function getExistingStep2StateForSave() {
    try {
      const pid = getCurrentPageId();
      const keyByPage = pid ? (KEY_BY_PAGE_PREFIX + pid) : "";
      const keys = keyByPage ? [keyByPage, KEY_GLOBAL, PROFILE_NAME_KEY] : [KEY_GLOBAL, PROFILE_NAME_KEY];
      const data = await chrome.storage.local.get(keys);
      const pageState = keyByPage && data ? data[keyByPage] : null;
      const globalState = data ? data[KEY_GLOBAL] : null;
      return pickNewestStep2State(pageState, globalState);
    } catch (e) {
      return null;
    }
  }

  function preserveImageStateIfAny(nextState, prevState) {
    if (!nextState || typeof nextState !== "object") return;
    if (!prevState || typeof prevState !== "object") return;

    const hasPrevImagesInline = Array.isArray(prevState.images) && prevState.images.length > 0;
    const hasPrevImagesIdb = prevState.image_storage_mode === IMAGE_STORAGE_MODE_IDB && !!prevState.image_cache_key;
    const hasPrevImages = hasPrevImagesInline || hasPrevImagesIdb;
    if (!hasPrevImages) return;

    nextState.image_storage_mode = prevState.image_storage_mode || IMAGE_STORAGE_MODE_NONE;
    nextState.image_cache_key = prevState.image_cache_key || "";
    nextState.images = hasPrevImagesInline ? prevState.images : [];
  }

  // Keep a late text-only save from overwriting a newer image edit.
  let step2SaveChain = Promise.resolve();
  function saveStep2State(options) {
    const job = step2SaveChain.then(() => saveStep2StateOnce(options));
    step2SaveChain = job.catch(() => {});
    return job;
  }

  async function saveStep2StateOnce(options) {
    /*
     * Khi BẬT nguồn SERVER, nội dung/ảnh đang hiển thị chỉ là cấu hình tạm lấy từ PHP.
     * Tuyệt đối không ghi chúng đè lên bộ nội dung/ảnh riêng đã lưu của ADDON, để khi
     * người dùng TẮT nguồn SERVER có thể quay lại đúng dữ liệu ADDON trước đó.
     *
     * BẢN SỬA 08/09/2026:
     * - Trước đây chỉ cần SERVER đang BẬT là hàm return ngay, vì vậy các cài đặt khác
     *   của Phần 2 như #from_time / #to_time cũng KHÔNG được lưu. Người dùng đổi
     *   khoảng cách gửi nhưng đóng/mở addon lại sẽ quay về giá trị cũ.
     * - Nay vẫn lưu các thiết lập thông thường (thứ tự gửi, giới hạn, khoảng cách,
     *   vị trí gửi ảnh...), nhưng giữ nguyên NỘI DUNG + ẢNH ADDON đã lưu trước đó.
     * - Không thay đổi cơ chế ưu tiên nguồn SERVER cho nội dung/ảnh đang hiển thị.
     */
    const serverStep2Active = window.__armktServerStep2ConfigActive === true;
    const includeImages = !!(options && options.includeImages) && !serverStep2Active;
    const state = collectStep2SimpleState();

    if (serverStep2Active) {
      const prevState = await getExistingStep2StateForSave();
      if (prevState && typeof prevState === "object") {
        // Nội dung đang thấy là của SERVER: giữ nguyên nội dung ADDON cũ.
        if (typeof prevState.messages === "string") state.messages = prevState.messages;
        // Ảnh đang thấy là của SERVER: giữ nguyên bộ ảnh ADDON cũ.
        preserveImageStateIfAny(state, prevState);
      }
    } else if (includeImages) {
      const images = await collectImagesState();
      // An empty input while the popup/campaign is restoring is not a user deletion.
      // Explicit selection/removal still persists an empty list, including the last image.
      if (images.length === 0 && explicitEmptyImagePage !== getCurrentPageId()) {
        preserveImageStateIfAny(state, await getExistingStep2StateForSave());
      } else {
        await persistImagesForState(state, images);
      }
    } else {
      const prevState = await getExistingStep2StateForSave();
      preserveImageStateIfAny(state, prevState);
    }

    const keyByPage = pickKeyForSave();
    const payload = {};
    payload[KEY_GLOBAL] = state;
    if (keyByPage) payload[keyByPage] = state;

    try {
      await chrome.storage.local.set(payload);
    } catch (e) {
      if (includeImages && state.image_storage_mode === IMAGE_STORAGE_MODE_LOCAL && Array.isArray(state.images) && state.images.length > 0) {
        // chrome.storage.local full thật sự khi set state cuối cùng -> chuyển hẳn ảnh qua IndexedDB rồi set lại state nhẹ hơn.
        try {
          await idbSetImages(state.image_cache_key || getImageCacheKey(state.page_id), state.images);
          state.images = [];
          state.image_storage_mode = IMAGE_STORAGE_MODE_IDB;
          const payload2 = {};
          payload2[KEY_GLOBAL] = state;
          if (keyByPage) payload2[keyByPage] = state;
          await chrome.storage.local.set(payload2);
          return;
        } catch (e2) {
          // fall through to save plain state only
        }
      }

      try {
        state.images = [];
        if (state.image_storage_mode !== IMAGE_STORAGE_MODE_IDB) {
          state.image_storage_mode = IMAGE_STORAGE_MODE_NONE;
          state.image_cache_key = "";
        }
        const payload2 = {};
        payload2[KEY_GLOBAL] = state;
        if (keyByPage) payload2[keyByPage] = state;
        await chrome.storage.local.set(payload2);
      } catch (e2) {
        // ignore
      }
    }
  }

  let restoring = false;
  let listenersAttached = false;
  let latestRestoreToken = 0;
  let restoreScheduled = false;
  let lastRestoredSignature = "";
  let ignoreImageChangeUntil = 0;
  let imageEditPage = null;
  let explicitEmptyImagePage = null;

  // BẢN SỬA 2026-09-08: Bỏ quy tắc khoảng cách gửi theo chữ OUT.
  // - Mọi hồ sơ Chrome đều mặc định 2-4 giây.
  // - Chuyển các cặp mặc định cũ 1-3 / 2-4 / 8-10 về mặc định chung 2-4;
  //   mọi khoảng khác do người dùng tự đặt vẫn giữ nguyên.
  const PROFILE_NAME_KEY = "armkt_chrome_profile_name";

  function defaultDelayForProfile(profileName) {
    return { from: "2", to: "5" }; /* 2.2.2: mặc định 2–5 giây */
  }

  function applySimpleState(state, profileName) {
    const sendingOrder = $("#sending_order");
    const messages = $("#messages");
    const limit = $("#limit_message_sent");
    const fromTime = $("#from_time");
    const toTime = $("#to_time");

    if (sendingOrder && typeof state.sending_order === "string") sendingOrder.value = state.sending_order;
    // Khi server_message_config_patch.js đã nạp thành công cấu hình PHP, PHP là nguồn
    // nội dung hiện tại; không để state cũ theo PAGE/GLOBAL kéo nội dung cũ trở lại.
    if (!window.__armktServerStep2ConfigActive && messages && typeof state.messages === "string") messages.value = state.messages;
    // Giới hạn gửi luôn phải bằng đúng số khách hàng hiện tại.
    // Không khôi phục giá trị giới hạn cũ vì danh sách khách hàng có thể đã thay đổi.
    if (limit) {
      const customerList = $("#list_customer");
      const customerCount = customerList
        ? String(customerList.value || "")
            .split(/\r?\n/)
            .filter((line) => String(line || "").trim() !== "").length
        : 0;
      limit.value = customerCount > 0 ? String(customerCount) : "";
    }
    const defaults = defaultDelayForProfile(profileName);
    const savedFromTime = state.from_time != null ? String(state.from_time).trim() : "";
    const savedToTime = state.to_time != null ? String(state.to_time).trim() : "";
    const isOldDefaultDelay =
      (savedFromTime === "1" && savedToTime === "3") ||
      (savedFromTime === "2" && savedToTime === "4") ||
      (savedFromTime === "8" && savedToTime === "10");

    // Nếu chưa có cấu hình hoặc đang đúng cặp mặc định cũ thì dùng mặc định chung 2-4 giây.
    // Khoảng tùy chỉnh khác (ví dụ 3-7, 5-12...) không bị thay đổi.
    if (fromTime) {
      fromTime.value = (!savedFromTime || isOldDefaultDelay) ? defaults.from : savedFromTime;
    }
    if (toTime) {
      toTime.value = (!savedToTime || isOldDefaultDelay) ? defaults.to : savedToTime;
    }

    const radios = $all('input[name="fcai_send_position"]');
    if (radios.length) {
      radios.forEach((r) => {
        r.checked = String(r.value) === String(state.send_position || "2");
      });
    }

    try {
      sendingOrder && sendingOrder.dispatchEvent(new Event("change", { bubbles: true }));
      if (!window.__armktServerStep2ConfigActive) {
        messages && messages.dispatchEvent(new Event("input", { bubbles: true }));
      }
      limit && limit.dispatchEvent(new Event("input", { bubbles: true }));
      fromTime && fromTime.dispatchEvent(new Event("input", { bubbles: true }));
      toTime && toTime.dispatchEvent(new Event("input", { bubbles: true }));
      radios.forEach((r) => r.dispatchEvent(new Event("change", { bubbles: true })));
    } catch (e) {
      // ignore
    }
  }

  async function resolveImagesFromState(state) {
    if (!state || typeof state !== "object") return [];

    if (Array.isArray(state.images) && state.images.length > 0) {
      return state.images;
    }

    if (state.image_storage_mode === IMAGE_STORAGE_MODE_IDB && state.image_cache_key) {
      return await idbGetImages(state.image_cache_key);
    }

    return [];
  }

  async function applyImagesState(images, restoreToken) {
    const input = $("#image_file");
    if (!input) return false;

    if (!images || !Array.isArray(images) || images.length === 0) {
      return false;
    }

    const currentFiles = Array.from(input.files || []);
    const currentSignature = currentFiles.map((f) => [f.name || "", f.size || 0, f.type || ""].join("::")).join("||");
    const incomingSignature = images.map((img) => [img && img.name || "", img && img.size || 0, img && img.type || ""].join("::")).join("||");
    if (currentSignature && currentSignature === incomingSignature && hasPreviewContent()) {
      return true;
    }

    const dt = new DataTransfer();
    const rejectedOversized = [];
    for (const img of images) {
      if (dt.items.length >= MAX_IMAGE_COUNT) break;
      if (!img || !img.dataUrl) continue;
      if (Number(img.size) >= MAX_IMAGE_SIZE_BYTES) {
        rejectedOversized.push({ name: img.name || 'Ảnh không xác định', size: Number(img.size) || 0 });
        continue;
      }
      const f = await dataUrlToFile(img.dataUrl, img.name, img.type);
      if (!f) continue;
      if (Number(f.size) >= MAX_IMAGE_SIZE_BYTES) {
        rejectedOversized.push({ name: f.name || img.name || 'Ảnh không xác định', size: Number(f.size) || 0 });
        continue;
      }
      dt.items.add(f);
    }

    if (rejectedOversized.length > 0) {
      const lines = rejectedOversized.map((item) => {
        const mb = (Number(item.size || 0) / (1024 * 1024)).toLocaleString('vi-VN', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2
        });
        return '- ' + item.name + ' (' + mb + ' MB)';
      });
      const message = 'CHỈ CHO PHÉP ẢNH NHỎ HƠN 1 MB\n\n' +
        'Đã bỏ các ảnh cũ có dung lượng từ 1 MB trở lên:\n' + lines.join('\n');
      setTimeout(() => {
        try {
          if (typeof window.__armktShowInlineNotification === 'function') {
            window.__armktShowInlineNotification(message, 'error');
          } else {
            alert(message);
          }
        } catch (_) {}

        // Ghi đè trạng thái ảnh cũ bằng FileList đã lọc để ảnh >= 1 MB
        // không bị khôi phục và báo lặp lại ở những lần mở addon sau.
        saveStep2State({ includeImages: true }).catch(() => {});
      }, 0);
    }

    if (restoreToken !== latestRestoreToken || !dt.files || dt.files.length === 0) return false;

    try {
      ignoreImageChangeUntil = Date.now() + 1200;
      input.files = dt.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    } catch (e) {
      return false;
    }
  }

  function hasPreviewContent() {
    const preview = $("#upload_preview");
    if (!preview) return false;
    return !!preview.querySelector("img, .preview-item, .image-item, [data-image], .upload-item") || preview.children.length > 0;
  }

  async function restoreStep2StateIfAny(force) {
    const step2 = $("#step_2_container");
    const input = $("#image_file");
    if (!step2 || !input) return;

    if (imageEditPage !== null && imageEditPage === getCurrentPageId()) return;
    const token = ++latestRestoreToken;
    restoring = true;

    try {
      const pid = getCurrentPageId();
      const keyByPage = pid ? KEY_BY_PAGE_PREFIX + pid : "";
      const keys = keyByPage ? [keyByPage, KEY_GLOBAL] : [KEY_GLOBAL];
      const data = await chrome.storage.local.get(keys);

      if (token !== latestRestoreToken) return;

      const pageState = keyByPage && data ? data[keyByPage] : null;
      const globalState = data ? data[KEY_GLOBAL] : null;
      const state = pickNewestStep2State(pageState, globalState);
      const profileName = data ? String(data[PROFILE_NAME_KEY] || "") : "";
      if (!state || typeof state !== "object") {
        // Chưa từng lưu Bước 2: vẫn phải hiển thị đúng mặc định theo Tên hồ sơ Chrome.
        const defaults = defaultDelayForProfile(profileName);
        const fromTime = $("#from_time");
        const toTime = $("#to_time");
        if (fromTime) fromTime.value = defaults.from;
        if (toTime) toTime.value = defaults.to;
        return;
      }

      const signature = [state.page_id || "", state.ts || 0, state.image_storage_mode || "", state.image_cache_key || "", Array.isArray(state.images) ? state.images.length : 0].join("||");
      if (!force && signature && signature === lastRestoredSignature && hasPreviewContent()) {
        return;
      }

      applySimpleState(state, profileName);

      const images = await resolveImagesFromState(state);
      if (token !== latestRestoreToken) return;

      if (!window.__armktServerStep2ConfigActive && Array.isArray(images) && images.length > 0) {
        await applyImagesState(images, token);
      }

      if (token !== latestRestoreToken) return;
      lastRestoredSignature = signature;
    } catch (e) {
      // ignore
    } finally {
      restoring = false;
    }
  }

  const saveTextDebounced = debounce(() => {
    if (restoring) return;
    saveStep2State({ includeImages: false });
  }, 500);

  const saveImagesDebounced = debounce(() => {
    if (restoring) return;
    if (Date.now() < ignoreImageChangeUntil) return;
    saveStep2State({ includeImages: true });
  }, 600);

  const scheduleRestore = debounce((force) => {
    if (restoreScheduled) return;
    restoreScheduled = true;
    setTimeout(async () => {
      restoreScheduled = false;
      await restoreStep2StateIfAny(!!force);
    }, 80);
  }, 50);

  /*
   * API nội bộ cho server_message_config_patch.js:
   * - Khi người dùng TẮT "LẤY NỘI DUNG + ẢNH TỪ SERVER", patch server gọi hàm này
   *   để khôi phục ngay nội dung/ảnh đã lưu riêng trên ADDON.
   * - Hàm chỉ mở quyền restore; toàn bộ cơ chế chọn state PAGE/GLOBAL, IndexedDB,
   *   giới hạn ảnh... vẫn dùng nguyên logic gốc của file này.
   */
  window.__armktRestoreAddonStep2State = async function () {
    imageEditPage = null;
    lastRestoredSignature = "";
    await restoreStep2StateIfAny(true);
  };

  function attachListeners() {
    if (listenersAttached) return;
    listenersAttached = true;

    const selectorsText = [
      "#sending_order",
      "#messages",
      "#limit_message_sent",
      "#from_time",
      "#to_time",
      'input[name="fcai_send_position"]',
      "#page_select",
      "#page_id_input"
    ];

    selectorsText.forEach((sel) => {
      $all(sel).forEach((el) => {
        el.addEventListener("input", saveTextDebounced, { passive: true });
        el.addEventListener("change", saveTextDebounced, { passive: true });
      });
    });

    const pageSelect = $("#page_select");
    if (pageSelect) {
      pageSelect.addEventListener("change", function () {
        scheduleRestore(true);
      }, { passive: true });
    }

    const pageIdInput = $("#page_id_input");
    if (pageIdInput) {
      pageIdInput.addEventListener("change", function () {
        scheduleRestore(true);
      }, { passive: true });
      pageIdInput.addEventListener("blur", function () {
        scheduleRestore(true);
      }, { passive: true });
    }

    const imgInput = $("#image_file");
    if (imgInput) {
      imgInput.addEventListener("change", function (event) {
        if (event.isTrusted || (event.detail && event.detail.armktImageEdit)) {
          imageEditPage = getCurrentPageId();
          explicitEmptyImagePage = imgInput.files && imgInput.files.length === 0 ? imageEditPage : null;
          latestRestoreToken++;
          restoring = false;
          ignoreImageChangeUntil = 0;
        }
        lastRestoredSignature = "";
        saveImagesDebounced();
      }, { passive: true });
    }

    const preview = $("#upload_preview");
    if (preview) {
      const mo = new MutationObserver(() => {
        if (!restoring) saveImagesDebounced();
      });
      mo.observe(preview, { childList: true, subtree: true });
    }
  }

  // Khi một lượt gửi vừa hoàn tất, chụp ngay toàn bộ dữ liệu Phần 2 hiện tại
  // (kể cả ảnh) trước khi người dùng bấm "Gửi chiến dịch mới". Đây là mốc
  // đáng tin cậy nhất để GLOBAL luôn chính là nội dung/ảnh vừa dùng gần nhất.
  // Listener chỉ bổ sung lưu trạng thái, không can thiệp logic gửi hoặc popup.
  window.addEventListener("armkt_send_success", function () {
    lastRestoredSignature = "";
    saveStep2State({ includeImages: true }).catch(() => {});
  });

  // Fallback: nếu vì lý do nào đó sự kiện hoàn tất chưa phát ra, bấm nút tạo
  // chiến dịch mới vẫn chụp lại Phần 2 trước khi giao diện quay về Bước 1.
  document.addEventListener("click", function (event) {
    const target = event && event.target && event.target.closest
      ? event.target.closest("button")
      : null;
    if (!target) return;
    if (target.id !== "btn_create_new_campaign" && target.id !== "btn_create_new_campaign_paused") return;

    lastRestoredSignature = "";
    saveStep2State({ includeImages: true }).catch(() => {});
  }, true);

  function observeForRestore() {
    const step2 = $("#step_2_container");
    if (step2) {
      const mo = new MutationObserver(() => {
        if (!hasPreviewContent()) scheduleRestore(false);
      });
      mo.observe(step2, { attributes: true, attributeFilter: ["class", "style"] });
    }

    const step2Badge = document.querySelector(".step.step-2");
    if (step2Badge) {
      const mo2 = new MutationObserver(() => {
        if (!hasPreviewContent()) scheduleRestore(false);
      });
      mo2.observe(step2Badge, { attributes: true, attributeFilter: ["class"] });
    }
  }

  function bootWhenPopupReady() {
    const modal = $("#myModalABC");
    if (!modal) return false;

    attachListeners();
    observeForRestore();

    // Restore 1 lần lúc popup sẵn sàng; các thay đổi page sẽ tự gọi restore có kiểm soát.
    scheduleRestore(true);

    return true;
  }

  (function init() {
    let tries = 0;
    const timer = setInterval(() => {
      tries++;
      if (bootWhenPopupReady()) {
        clearInterval(timer);
      }
      if (tries > 120) {
        clearInterval(timer);
      }
    }, 250);
  })();
})();
