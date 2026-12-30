/* 2.1.5: VIDEO GỬI TIN — Bước 2 của tiện ích: chọn 1 video (TỐI ĐA 3 MB) cùng ô chọn ảnh; video tính là 1 tệp trong tối đa 7.
 * Video được chuyển vào nền tiện ích theo từng phần (campaign_video_background.js). Bản Full BẬT lấy từ server: video do
 * server_message_config_patch.js tải về và gọi window.__armktCampaignVideo.applyServer(); ô chọn bị khóa như ảnh. */
(function () {
  'use strict';
  if (window.__armktCampaignVideo) return;
  var MAX = 3 * 1024 * 1024, CHUNK = 1024 * 1024, MAX_FILES = 7;
  var TYPES = ['video/mp4', 'video/quicktime', 'video/webm', 'video/x-m4v'];
  var state = { meta: {}, active: 'local' }, localUrl = '', busy = false, notice = null, lastVideoSig = null;
  function byId(id) { return document.getElementById(id); }
  function send(msg) { return new Promise(function (res) { try { chrome.runtime.sendMessage(msg, function (r) { var e = chrome.runtime.lastError; res(e ? { ok: false, error: e.message } : (r || { ok: false, error: 'Không có phản hồi từ tiện ích.' })); }); } catch (e) { res({ ok: false, error: String(e && e.message || e) }); } }); }
  function mb(n) { return (Number(n || 0) / 1048576).toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' MB'; }
  function isVideo(file) { var t = String(file && file.type || '').toLowerCase(); return TYPES.indexOf(t) >= 0 || (!t && /\.(mp4|m4v|mov|webm)$/i.test(String(file && file.name || ''))); }
  function b64(buf) { var s = '', u = new Uint8Array(buf); for (var i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }
  function serverMode() { return window.__armktServerStep2ConfigActive === true; }
  function imageCount() {
    var input = byId('image_file'); var n = input && input.files ? Array.prototype.filter.call(input.files, function (f) { return !isVideo(f); }).length : 0;
    var st = byId('armkt_multi_image_status'); var m = st && st.dataset && st.dataset.imageCount; /* 2.2.6: số ảnh hợp lệ do dòng trạng thái chung ghi */
    return Math.max(n, m ? Number(m) || 0 : 0);
  }
  function current() { return state.meta[state.active] || null; }
  /* Thông báo của thao tác vừa làm (từ chối video, đang chuyển…) giữ 8 giây rồi mới trả về dòng trạng thái thường. */
  function warn(text, tone) { notice = { text: text, tone: tone || 'warn', until: Date.now() + 8000 }; setStatus(text, notice.tone); setTimeout(render, 8100); }
  function setStatus(text, tone) {
    var el = byId('armkt_video_status'); if (!el) return;
    if (el.textContent !== text) el.textContent = text || '';
    var cls = 'armkt-video-status' + (tone ? ' is-' + tone : ''); if (el.className !== cls) el.className = cls;
    el.hidden = !text;
  }
  async function transfer(slot, blob, meta) {
    var r = await send({ action: 'armkt_cvideo_begin', slot: slot, name: meta.name, type: meta.type, size: blob.size, key: meta.key });
    if (!r.ok) throw new Error(r.error);
    var parts = Math.ceil(blob.size / CHUNK);
    for (var i = 0; i < parts; i++) {
      r = await send({ action: 'armkt_cvideo_chunk', slot: slot, idx: i, b64: b64(await blob.slice(i * CHUNK, Math.min(blob.size, (i + 1) * CHUNK)).arrayBuffer()) });
      if (!r.ok) throw new Error(r.error);
    }
    r = await send({ action: 'armkt_cvideo_commit', slot: slot });
    if (!r.ok) throw new Error(r.error);
    return r.meta;
  }
  async function refresh() { var r = await send({ action: 'armkt_cvideo_state' }); if (r && r.ok) { state.meta = r.meta || {}; state.active = r.active === 'server' ? 'server' : 'local'; } render(); }
  function render() {
    mount();
    var tile = byId('armkt_video_tile'); if (!tile) return;
    var meta = current(), locked = serverMode();
    tile.hidden = !meta;
    if (meta) {
      var sig = [meta.key, meta.name, meta.size, locked, localUrl].join('|');
      if (tile.getAttribute('data-sig') !== sig) {
        tile.setAttribute('data-sig', sig);
        tile.innerHTML = (localUrl && !locked ? '<video muted playsinline preload="metadata" src="' + localUrl + '#t=0.1"></video>' : '')
          + '<span class="armkt-video-badge">VIDEO</span><span class="armkt-video-play" aria-hidden="true"></span>'
          + (locked ? '' : '<button type="button" class="armkt-video-remove" data-armkt-video-remove title="Bỏ video">×</button>');
        tile.title = meta.name + ' · ' + mb(meta.size) + (locked ? ' · từ server' : '');
      }
    }
    /* 2.2.6: số tệp / video hiện trong 1 dòng chung (#armkt_multi_image_status); dòng riêng của video chỉ còn thông báo tạm (từ chối, đang chuyển…). */
    var vsig = meta ? [meta.key, meta.name, meta.size, locked].join('|') : '';
    if (vsig !== lastVideoSig) { lastVideoSig = vsig; if (typeof window.__armktMultiImageStatus === 'function') setTimeout(window.__armktMultiImageStatus, 0); }
    if (notice && notice.until > Date.now()) { setStatus(notice.text, notice.tone); return; }
    notice = null;
    setStatus('', '');
  }
  function mount() {
    var zone = document.querySelector('#myModalABC .zone-image') || document.querySelector('.zone-image');
    var input = byId('image_file');
    if (!zone || !input) return false;
    if (input.getAttribute('accept') !== 'image/*,video/mp4,video/quicktime,video/webm,.mp4,.m4v,.mov,.webm') input.setAttribute('accept', 'image/*,video/mp4,video/quicktime,video/webm,.mp4,.m4v,.mov,.webm');
    if (!byId('armkt_video_tile')) {
      var tile = document.createElement('div'); tile.id = 'armkt_video_tile'; tile.className = 'armkt-video-tile'; tile.hidden = true;
      var preview = byId('upload_preview'); zone.insertBefore(tile, preview || null);
    }
    if (!byId('armkt_video_status')) {
      var st = document.createElement('div'); st.id = 'armkt_video_status'; st.className = 'armkt-video-status'; st.hidden = true;
      var anchor = byId('armkt_multi_image_status') || zone; anchor.insertAdjacentElement('afterend', st);
    }
    return true;
  }
  /* 2.2.8: video vượt 3 MB → khung CẦN CHÚ Ý giống ảnh từ 1 MB trở lên (multi_image_random_patch.js). */
  function showOversize(file) {
    var size = (Number(file && file.size || 0) / 1048576).toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' MB';
    var message = 'CHỈ CHO PHÉP VIDEO TỐI ĐA 3 MB\n\nĐã loại bỏ 1 video có dung lượng lớn hơn 3 MB:\n- ' + String(file && file.name || 'Video không xác định') + ' (' + size + ')';
    setTimeout(function () {
      try {
        if (typeof window.__armktShowInlineNotification === 'function') window.__armktShowInlineNotification(message, 'error');
        else alert(message);
      } catch (_) {}
    }, 0);
  }
  async function pickVideo(file) {
    if (busy) return;
    if (serverMode()) { warn('Đang dùng nội dung + ảnh / video từ SERVER. Đổi video ở web làm việc.', 'warn'); return; }
    if (file.size > MAX) { warn('Video "' + file.name + '" nặng ' + mb(file.size) + ', tối đa 3 MB.', 'warn'); showOversize(file); return; }
    if (imageCount() >= MAX_FILES) { warn('Đã có ' + MAX_FILES + ' ảnh. Video tính là 1 tệp trong tối đa ' + MAX_FILES + ': hãy bỏ bớt 1 ảnh rồi chọn video.', 'warn'); return; }
    busy = true; warn('Đang chuyển video vào tiện ích…', 'ok');
    try {
      await transfer('local', file, { name: file.name || 'video.mp4', type: String(file.type || 'video/mp4').toLowerCase(), key: 'local:' + Date.now() + ':' + file.size });
      await send({ action: 'armkt_cvideo_active', slot: 'local' });
      if (localUrl) { try { URL.revokeObjectURL(localUrl); } catch (_) {} }
      localUrl = URL.createObjectURL(file);
    } catch (e) { warn('Không chọn được video: ' + (e && e.message || e), 'warn'); busy = false; return; }
    busy = false; notice = null; await refresh();
  }
  /* Chặn video khỏi luồng ảnh cũ: lọc video ra khỏi #image_file TRƯỚC các trình xử lý ảnh (capture). */
  document.addEventListener('change', function (event) {
    var input = event.target;
    if (!input || input.id !== 'image_file' || !input.files || !input.files.length) return;
    var files = Array.prototype.slice.call(input.files), videos = files.filter(isVideo);
    if (!videos.length) return;
    var images = files.filter(function (f) { return !isVideo(f); });
    if (videos.length > 1) warn('Chỉ được chọn tối đa 1 video. Đã lấy video đầu tiên.', 'warn');
    try { var dt = new DataTransfer(); images.forEach(function (f) { dt.items.add(f); }); input.files = dt.files; } catch (_) {}
    if (!images.length) { event.stopImmediatePropagation(); input.value = ''; }
    pickVideo(videos[0]);
  }, true);
  document.addEventListener('click', function (event) {
    var t = event.target;
    if (t && t.closest && t.closest('[data-armkt-video-remove]')) {
      event.preventDefault(); event.stopPropagation();
      send({ action: 'armkt_cvideo_clear', slot: 'local' }).then(function () { if (localUrl) { try { URL.revokeObjectURL(localUrl); } catch (_) {} localUrl = ''; } refresh(); });
      return;
    }
    var tile = t && t.closest && t.closest('#armkt_video_tile'); var v = tile && tile.querySelector('video');
    if (v && v.paused) { v.controls = true; tile.classList.add('is-playing'); v.play().catch(function () {}); }
  }, true);
  window.__armktCampaignVideo = {
    /** Bản Full: đã có đúng video này (theo mã sản phẩm + phiên bản + mã video) trong ngăn server → không tải lại. */
    hasServer: async function (key) { var r = await send({ action: 'armkt_cvideo_has', slot: 'server' }); return !!(r && r.ok && r.has && r.key === key); },
    applyServer: async function (meta, key, blob) {
      if (!meta) await send({ action: 'armkt_cvideo_clear', slot: 'server' });
      else if (blob) await transfer('server', blob, { name: meta.name || 'video.mp4', type: String(blob.type || meta.type || 'video/mp4').toLowerCase(), key: key });
      await send({ action: 'armkt_cvideo_active', slot: 'server' });
      await refresh();
    },
    info: function () { var m = current(); return m ? { name: m.name, size: m.size, mb: mb(m.size), locked: serverMode() } : null; },
    useLocal: async function () { await send({ action: 'armkt_cvideo_active', slot: 'local' }); await refresh(); },
    refresh: refresh
  };
  var style = document.createElement('style');
  style.textContent = '#myModalABC .armkt-video-tile{position:relative;display:inline-flex;width:89px;height:89px;flex:0 0 89px;border-radius:10px;overflow:hidden;cursor:pointer;background:linear-gradient(135deg,#1f2b37,#3b5166 60%,#1a2630);border:1px solid #8b6fd6}'
    + '#myModalABC .armkt-video-tile[hidden]{display:none!important}#myModalABC .armkt-video-tile video{width:100%;height:100%;object-fit:cover;display:block}'
    + '#myModalABC .armkt-video-badge{position:absolute;left:5px;top:5px;padding:1px 6px;border-radius:5px;background:#7c3aed;color:#fff;font:700 9.5px/1.5 Arial,sans-serif;letter-spacing:.03em;pointer-events:none}'
    + '#myModalABC .armkt-video-play{position:absolute;left:50%;top:50%;width:30px;height:30px;margin:-15px 0 0 -15px;border-radius:50%;background:rgba(255,255,255,.92);pointer-events:none}'
    + '#myModalABC .armkt-video-play::after{content:"";position:absolute;left:11px;top:8px;border-left:10px solid #0f2530;border-top:7px solid transparent;border-bottom:7px solid transparent}'
    + '#myModalABC .armkt-video-tile.is-playing .armkt-video-play,#myModalABC .armkt-video-tile.is-playing .armkt-video-badge{display:none}'
    + '#myModalABC .armkt-video-remove{position:absolute;z-index:2;top:3px;right:3px;width:24px;height:24px;border:0;border-radius:50%;background:#b42318;color:#fff;font:700 14px/24px Arial;padding:0;cursor:pointer}'
    + '#myModalABC .armkt-video-status{margin-top:6px;padding:7px 11px;border-radius:9px;background:#ecf8f3;color:#08745d;font-size:12.5px;font-weight:600}'
    + '#myModalABC .armkt-video-status.is-warn{background:#fff4e5;color:#8a4b00}#myModalABC .armkt-video-status[hidden]{display:none!important}'
    + 'html[data-armkt-theme="dark"] #myModalABC .armkt-video-status{background:#15392f;color:#7fe0bb}html[data-armkt-theme="dark"] #myModalABC .armkt-video-status.is-warn{background:#2b2210;color:#f3cf8a}';
  (document.head || document.documentElement).appendChild(style);
  var tmo = 0;
  new MutationObserver(function () { if (tmo) return; tmo = setTimeout(function () { tmo = 0; if (!byId('armkt_video_tile') || !byId('armkt_video_status')) render(); else render(); }, 400); })
    .observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  chrome.storage.onChanged.addListener(function (ch, area) { if (area === 'local' && (ch.armkt_campaign_video_meta_v1 || ch.armkt_campaign_video_active_v1)) refresh(); });
  refresh();
})();
