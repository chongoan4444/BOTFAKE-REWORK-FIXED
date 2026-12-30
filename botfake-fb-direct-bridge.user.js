// ==UserScript==
// @name         BOTFAKE FB-DIRECT BRIDGE
// @namespace    salescript
// @version      1.4.0
// @description  Cầu nối GM cho BOTFAKE: gửi tin thẳng qua business.facebook.com/messaging/send/ (đường dự phòng khi làn Extension bị bộ ngắt quá tải chặn) + upload ảnh/video qua mercury upload.php (mẫu AutoRMKT). Script chính gọi qua window.__botfakeFbDirect.send({pageId, gid, text, images?, video?}). Không cài bridge này thì script chính giữ nguyên hành vi cũ.
// @author       SALESCRIPT
// @match        https://pancake.vn/*
// @match        https://pages.fm/*
// @match        https://pancake.ph/*
// @match        https://pancake.id/*
// @match        https://pancake.in/*
// @match        https://pancake.biz/*
// @match        https://socialos.vip/*
// @grant        GM_xmlhttpRequest
// @grant        GM.cookie
// @grant        unsafeWindow
// @connect      business.facebook.com
// @connect      www.facebook.com
// @connect      upload.facebook.com
// @connect      upload-business.facebook.com
// @run-at       document-start
// ==/UserScript==

(function () {
  'use strict';
  const UW = (typeof unsafeWindow !== 'undefined') ? unsafeWindow
    : (typeof window !== 'undefined' ? window : globalThis);
  if (UW.__botfakeFbDirect) return;

  let _tokCache = null;      // { dtsg, cuser, at, src, opts:{lsd,jazoest,spinR,spinB,hsi,csr,ccg,rev,usid,dpr} }
  // [v1.3.0] thong ke de phan biet cho nghen: script goi don le tuan tu (spanMs lon, postMs nho)
  // hay Tampermonkey/Facebook xu ly POST tuan tu (spanMs nho, postMs lon). Xem qua ping() o Console.
  const _st = { sends: 0, posts: 0, conc: 0, maxConc: 0, postMsSum: 0, postMsMax: 0, firstAt: 0, lastAt: 0, uploads: 0 };
  let _harvestFailAt = 0;
  const TOK_TTL_MS = 2 * 3600 * 1000;

  function gmXhr(details) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const ok = (v) => { if (!settled) { settled = true; resolve(v); } };
      const bad = (e) => { if (!settled) { settled = true; reject(e); } };
      try {
        GM_xmlhttpRequest({
          method: details.method || 'GET',
          url: details.url,
          headers: details.headers || {},
          data: details.data,
          timeout: details.timeout || 30000,
          onload: (r) => ok({ status: r.status, text: r.responseText || '', finalUrl: r.finalUrl || '' }),
          onerror: (e) => bad(new Error('gm-xhr-error')),
          ontimeout: () => bad(new Error('gm-xhr-timeout')),
        });
      } catch (e) { bad(e); }
    });
  }

  let _cookieDiag = '';

  // [v1.2.0] thu ca 2 dang promise (manager moi) va callback (manager cu); tra {arr, code}
  // code: so cookie doc duoc | 'T' timeout | 'E' loi/khong co API — de chan doan trong log.
  function _cookieListTry(details) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (v, code) => { if (!settled) { settled = true; resolve({ arr: v, code }); } };
      try {
        if (typeof GM_cookie === 'undefined' || !GM_cookie || typeof GM_cookie.list !== 'function') return finish(null, 'E');
        let p = null;
        try { p = GM_cookie.list(details); } catch (e) { p = null; }
        if (p && typeof p.then === 'function') {
          p.then((arr) => finish(Array.isArray(arr) ? arr : null, Array.isArray(arr) ? String(arr.length) : 'E'))
            .catch(() => finish(null, 'E'));
        } else {
          try {
            GM_cookie.list(details, (arr) => finish(Array.isArray(arr) ? arr : null, Array.isArray(arr) ? String(arr.length) : 'E'));
          } catch (e) { finish(null, 'E'); }
        }
        setTimeout(() => finish(null, 'T'), 2500);
      } catch (e) { finish(null, 'E'); }
    });
  }

  // cookie c_user nam o domain ".facebook.com"; thu lan luot cac dang truy van
  async function getCUserFromCookie() {
    const queries = [
      { name: 'c_user' },
      { domain: '.facebook.com', name: 'c_user' },
      { domain: 'facebook.com', name: 'c_user' },
      { url: 'https://www.facebook.com/', name: 'c_user' },
    ];
    const codes = [];
    for (const q of queries) {
      const { arr, code } = await _cookieListTry(q);
      codes.push(code);
      if (!arr) continue;
      const hit = arr.find((c) => c && c.name === 'c_user' && (!c.domain || String(c.domain).indexOf('facebook.com') >= 0));
      if (hit && hit.value) { _cookieDiag = codes.join('/'); return String(hit.value); }
    }
    _cookieDiag = codes.join('/');
    return null;
  }

  // [v1.2.0] dao token theo nhieu dang FB tung dung (script JSON, JSON long, input an),
  // khong chi DTSGInitialData kieu cu.
  function _digDtsg(text) {
    let m = text.match(/<script[^>]*\bid\s*=\s*"DTSGInitialData"[^>]*>([\s\S]*?)<\/script>/);
    if (m) {
      try { const j = JSON.parse(m[1]); if (j && j.token) return j.token; } catch (e) { /* thử dạng khác */ }
    }
    m = text.match(/"DTSGInitialData"\s*:\s*\{[^}]*?"token"\s*:\s*"([^"]{8,})"/);
    if (m) return m[1];
    m = text.match(/"dtsg"\s*:\s*\{\s*"token"\s*:\s*"([^"]{8,})"/);
    if (m) return m[1];
    m = text.match(/"fb_dtsg"\s*:\s*"([^"]{8,})"/);
    if (m) return m[1];
    const tag = text.match(/<input[^>]*\bname\s*=\s*"fb_dtsg"[^>]*>/);
    if (tag) {
      const v = tag[0].match(/value\s*=\s*"([^"]+)"/);
      if (v) return v[1];
    }
    return null;
  }

  // [v1.4.0] dao them cac token phien tuy chon de dung upload.php + bo sung tham so gui
  // (mau AutoRMKT): tat ca la OPTIONAL — khong co thi bo qua, khong chan duong gui.
  function _digAllOpts(text, acc) {
    const defs = [
      ['lsd', /"lsd"\s*:\s*\{\s*"token"\s*:\s*"([^"]{6,})"/],
      ['lsd', /<input[^>]*\bname\s*=\s*"lsd"[^>]*\bvalue\s*=\s*"([^"]{6,})"/],
      ['lsd', /"lsd"\s*:\s*"([A-Za-z0-9+/=_-]{8,})"/],
      ['jazoest', /"jazoest"\s*:\s*"?(\d{5,})/],
      ['spinR', /"__spin_r"\s*:\s*"?(\d{8,})/],
      ['spinB', /"__spin_b"\s*:\s*"?(\d{8,})/],
      ['hsi', /"__hsi"\s*:\s*"?(\d{8,})/],
      ['csr', /"__csr"\s*:\s*"?([A-Za-z0-9_-]{8,})/],
      ['ccg', /"__ccg"\s*:\s*"?([A-Za-z0-9_-]{4,})/],
      ['rev', /"__rev"\s*:\s*"?(\d{6,})/],
      ['usid', /"__usid"\s*:\s*"?(\d{8,})/],
      ['dpr', /"dpr"\s*:\s*"?([0-9.]{2,5})/],
    ];
    for (const [k, re] of defs) {
      if (acc[k]) continue;
      const m = text.match(re);
      if (m) acc[k] = m[1];
    }
  }

  function _digCUser(text) {
    const m = text.match(/"c_user"\s*:\s*"?\d{5,}/)
      || text.match(/"actorID"\s*:\s*"?\d{9,}/)
      || text.match(/\bc_user=(\d{5,})/);
    if (!m) return null;
    const mm = m[0].match(/(\d{5,})/);
    return mm ? mm[1] : null;
  }

  // [v1.1.0] goc loi ban 1.0.0: GET business.facebook.com/ goc chi la vo redirect, khong chua token.
  // Extension lay fb_dtsg bang cach mo popup adsmanager that roi sniff XHR — userscript khong sniff duoc
  // nen fetch cac trang that co nhung DTSGInitialData trong HTML (www truoc), dung lai tai nguon dau tien
  // co token. Cac loi song song dung chung 1 luot thu hoach (in-flight) thay vi race nhau.
  // [v1.2.0] them co hieu trang (D=co DTSGInitialData, F=co fb_dtsg, U=co c_user, L=co o email dang nhap)
  // va ma chan doan cookie vao loi de lan sau nhin log biet ngay no nam o dau.
  // [v1.4.0] thu hoach them opts (lsd/jazoest/spin...) tu cung cac trang — dung lai khi co du
  // dtsg + it nhat lsd (upload.php can them token nay de on dinh), khong bat buoc.
  let _harvestPromise = null;
  async function harvest() {
    const now = Date.now();
    if (_tokCache && (now - _tokCache.at) < TOK_TTL_MS) return _tokCache;
    if (_harvestPromise) return _harvestPromise;
    if (_harvestFailAt && (now - _harvestFailAt) < 5000) {
      const err = new Error('harvest-failed-recently');
      err.harvest = true;
      throw err;
    }
    _harvestPromise = (async () => {
      const urls = [
        ['www', 'https://www.facebook.com/', 15000],
        ['biz', 'https://business.facebook.com/latest/', 10000],
        ['msg', 'https://www.facebook.com/messages/', 10000],
        ['ads', 'https://www.facebook.com/adsmanager', 10000],
      ];
      let dtsg = null;
      let cuserHtml = null;
      let _harvestSrc = '';
      const opts = {};
      const diag = [];
      for (const [tag, url, tmo] of urls) {
        try {
          const r = await gmXhr({
            method: 'GET',
            url,
            headers: { accept: 'text/html,application/xhtml+xml' },
            timeout: tmo,
          });
          const text = r.text || '';
          const flags = (text.indexOf('DTSGInitialData') >= 0 ? 'D' : '')
            + (text.indexOf('fb_dtsg') >= 0 ? 'F' : '')
            + (text.indexOf('c_user') >= 0 ? 'U' : '')
            + (text.indexOf('name="email"') >= 0 ? 'L' : '');
          diag.push(tag + '=' + r.status + '/' + Math.round(text.length / 1024) + 'k' + (flags ? ':' + flags : ''));
          if (text) {
            if (!dtsg) { dtsg = _digDtsg(text); if (dtsg) _harvestSrc = tag; }
            if (!cuserHtml) cuserHtml = _digCUser(text);
            _digAllOpts(text, opts);
          }
        } catch (e) {
          diag.push(tag + '=E');
        }
        if (dtsg && opts.lsd) break;
        if (dtsg && tag === 'ads') break;
      }
      let cuser = await getCUserFromCookie();
      if (!cuser) cuser = cuserHtml;
      if (!dtsg || !cuser) {
        _harvestFailAt = Date.now();
        const err = new Error('harvest-incomplete d=' + (dtsg ? 1 : 0) + ' c=' + (cuser ? 1 : 0) + ' [' + diag.join(' ') + ' ck=' + _cookieDiag + ']');
        err.harvest = true;
        throw err;
      }
      _tokCache = { dtsg, cuser: String(cuser), at: Date.now(), src: _harvestSrc, opts };
      return _tokCache;
    })();
    try {
      return await _harvestPromise;
    } finally {
      _harvestPromise = null;
    }
  }

  function genOfflineThreadingID(now) {
    const rand22 = Math.floor(Math.random() * 0x400000);
    return ((BigInt(now) << 22n) | BigInt(rand22)).toString();
  }

  // [v1.4.0] --- ho tro upload mercury (mau AutoRMKT background_campaign_engine) ---
  function _reqId() {
    const c = 'abcdefghijklmnopqrstuvwxyz0123456789';
    let s = '';
    for (let i = 0; i < 10; i++) s += c[(Math.random() * 36) | 0];
    return s;
  }

  function _putOpt(obj, key, val) {
    if (val !== undefined && val !== null && val !== '') obj[key] = String(val);
  }

  function buildUploadQuery(pageId, tok) {
    const o = (tok && tok.opts) || {};
    const body = {
      request_user_id: String(pageId),
      __a: 1,
      __req: _reqId(),
      __spin_t: Math.floor(Date.now() / 1000),
      __beoa: 0,
      ctarget: 'https://www.facebook.com',
      ef_page: 'BusinessCometBizSuiteInboxAllMessagesRoute',
    };
    _putOpt(body, '__spin_r', o.spinR);
    _putOpt(body, '__spin_b', o.spinB);
    _putOpt(body, 'fb_dtsg', tok && tok.dtsg);
    _putOpt(body, '__ccg', o.ccg);
    _putOpt(body, 'dpr', o.dpr);
    _putOpt(body, 'jazoest', o.jazoest);
    _putOpt(body, '__csr', o.csr);
    _putOpt(body, '__hsi', o.hsi);
    _putOpt(body, '__rev', o.rev);
    _putOpt(body, '__usid', o.usid);
    return new URLSearchParams(body).toString();
  }

  function _dataUrlToBlob(du, typeHint) {
    try {
      if (!du) return null;
      if (typeof du === 'object' && typeof du.arrayBuffer === 'function') return du; // Blob/File truyen thang
      const s = String(du);
      const comma = s.indexOf(',');
      if (comma < 0) return null;
      const head = s.slice(0, comma);
      const m = head.match(/^data:([^;,]+)/);
      const mime = (m && m[1]) || typeHint || 'application/octet-stream';
      const bin = atob(s.slice(comma + 1).replace(/\s+/g, ''));
      const len = bin.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
      return new Blob([bytes], { type: mime });
    } catch (e) { return null; }
  }

  // [v1.4.0] nhan dien van de phien (checkpoint / rate-limit / het dang nhap) — port tu
  // detectFacebookSessionProblem cua AutoRMKT, rut gon con giu thu tu uu tien:
  // checkpoint (URL) truoc rate-limit (trang checkpoint chua chu "spam" de gay nham).
  function _sessionProblem(status, text, j, finalUrl) {
    const url = String(finalUrl || '').toLowerCase();
    const t = String(text || '').toLowerCase();
    const errObj = (j && typeof j.error === 'object') ? j.error : {};
    const code = Number(errObj.code || (j && (j.errorCode || j.error_code)) || 0);
    const sub = Number(errObj.error_subcode || errObj.errorSubcode || (j && j.error_subcode) || 0);
    const msg = String(errObj.message || (j && (j.errorDescription || j.error_description)) || '');
    const comb = url + ' ' + t + ' ' + msg.toLowerCase();
    if (/^https?:\/\/([a-z0-9-]+\.)*facebook\.com\/checkpoint(?:[/?#]|$)/.test(url)) {
      return { kind: 'checkpoint', msg: 'Facebook đang checkpoint/xác minh bảo mật' };
    }
    if (status === 429 || /too many requests|rate limit|rate-limit|temporarily blocked|temporarily restricted|try again later|slow down|spam|tạm thời bị chặn|bị giới hạn|thử lại sau|gửi quá nhanh/.test(comb)) {
      return { kind: 'rate', msg: 'Facebook đang giới hạn tần suất/thao tác' };
    }
    if (status === 401 || status === 403) return { kind: 'auth', msg: 'Phiên Facebook hết hạn/không hợp lệ (HTTP ' + status + ')' };
    if (/checkpoint|challenge|confirm your identity|xác nhận danh tính|kiểm tra bảo mật|account suspended|account disabled|bảo mật tài khoản của bạn|suspicious activity|secure your account/.test(comb)) {
      return { kind: 'checkpoint', msg: 'Facebook đang checkpoint/xác minh bảo mật' };
    }
    if (/login\.php|login_attempt|recover\/initiate|two_factor|two-factor|not logged in|logged out|session has expired|session expired|please log in|đăng nhập lại|phiên.*hết hạn/.test(comb)) {
      return { kind: 'auth', msg: 'Phiên đăng nhập Facebook đã hết hạn' };
    }
    if ([102, 190, 200, 2500].indexOf(code) >= 0 || [458, 459, 460, 463, 464, 467].indexOf(sub) >= 0) {
      return { kind: 'auth', msg: 'Phiên Facebook không còn hợp lệ (mã ' + (code || sub) + ')' };
    }
    return null;
  }

  // fields: [[fieldName, blob, fileName], ...] — tra ve map fieldName -> id (image_id/video_id)
  async function _uploadMercury(pageId, tok, fields, timeoutMs) {
    _st.uploads++;
    const form = new FormData();
    for (const [fname, blob, name] of fields) form.append(fname, blob, name);
    const url = 'https://upload.facebook.com/ajax/mercury/upload.php?' + buildUploadQuery(pageId, tok);
    const r = await gmXhr({ method: 'POST', url, data: form, timeout: timeoutMs || 60000 });
    const clean = String(r.text || '').replace(/^for \(;;\);/, '');
    let j = null;
    try { j = JSON.parse(clean); } catch (e) { /* j giữ null */ }
    const sp = _sessionProblem(r.status, r.text, j, r.finalUrl);
    if (sp) {
      if (sp.kind !== 'rate') _tokCache = null;
      const err = new Error(sp.msg);
      err.sessionKind = sp.kind;
      throw err;
    }
    if (r.status >= 400) throw new Error('upload HTTP ' + r.status);
    const md = j && j.payload && j.payload.metadata;
    if (!md || typeof md !== 'object') {
      const errTxt = (j && j.error) ? (typeof j.error === 'object' ? JSON.stringify(j.error) : String(j.error)) : 'không có metadata';
      throw new Error('upload: Facebook không trả metadata (' + errTxt.slice(0, 180) + ')');
    }
    const out = {};
    for (const [fname] of fields) {
      const item = md[fname];
      const id = item && (item.image_id || item.video_id || item.fbid || item.id);
      if (!id) throw new Error('upload: thiếu id cho ' + fname);
      out[fname] = String(id);
    }
    return out;
  }

  async function send(args) {
    _st.sends++;
    const _entryAt = Date.now();
    if (!_st.firstAt) _st.firstAt = _entryAt;
    _st.lastAt = _entryAt;
    try {
      const pageId = String((args && args.pageId) || '');
      const gid = String((args && args.gid) || '');
      const text = String((args && args.text) || '');
      // [v1.4.0] dinh kem tuy chon: images [{dataUrl,type,name}] (toi da 7), video {dataUrl,type,name}
      const images = (args && Array.isArray(args.images)) ? args.images.slice(0, 7) : [];
      const video = (args && args.video && typeof args.video === 'object') ? args.video : null;
      if (!pageId || !gid || (!text.trim() && !images.length && !video)) {
        return { ok: false, error: 'bad-args', definitive: true };
      }
      let tok = null;
      try {
        tok = await harvest();
      } catch (e) {
        return { ok: false, error: 'harvest: ' + (e && e.message || e), definitive: true };
      }

      // [v1.4.0] upload dinh kem TRUOC khi gui — upload loi = tin chua di (chua toi buoc POST gui)
      let imageIds = null;
      if (images.length) {
        const fields = [];
        for (let i = 0; i < images.length; i++) {
          const blob = _dataUrlToBlob(images[i] && images[i].dataUrl, images[i] && images[i].type);
          if (!blob) return { ok: false, error: 'media: không đọc được ảnh ' + (i + 1), definitive: true };
          fields.push(['upload_102' + i, blob, (images[i] && images[i].name) || ('image_' + (i + 1) + '.jpg')]);
        }
        try {
          imageIds = await _uploadMercury(pageId, tok, fields, 60000);
        } catch (e) {
          return { ok: false, error: 'upload ảnh: ' + (e && e.message || e), definitive: true, sessionKind: (e && e.sessionKind) || '' };
        }
      }
      let videoIds = null;
      if (video) {
        const blob = _dataUrlToBlob(video.dataUrl, video.type);
        if (!blob) return { ok: false, error: 'media: không đọc được video', definitive: true };
        try {
          // moi khach tai len lai tu dau (FB khong cho dung lai ma video giua cac khach — loi 1545003)
          videoIds = await _uploadMercury(pageId, tok, [['upload_1024', blob, video.name || 'video.mp4']], 240000);
        } catch (e) {
          return { ok: false, error: 'upload video: ' + (e && e.message || e), definitive: true, sessionKind: (e && e.sessionKind) || '' };
        }
      }

      const now = Date.now();
      const otid = genOfflineThreadingID(now);
      const params = new URLSearchParams();
      params.set('action_type', 'ma-type:user-generated-message');
      params.set('source', 'source:page_unified_inbox');
      params.set('__a', '1');
      if (text) params.set('body', text);
      params.set('message_id', otid);
      params.set('offline_threading_id', otid);
      params.append('specific_to_list[0]', 'fbid:' + gid);
      params.append('specific_to_list[1]', 'fbid:' + pageId); // [v1.1.0] đúng hình extension b392 (bản 1.0.0 thiếu gid người nhận)
      params.set('timestamp', String(now));
      params.set('request_user_id', pageId); // gửi như trang (page_unified_inbox), fb_dtsg vẫn thuộc phiên user
      params.set('fb_dtsg', tok.dtsg);
      // [v1.4.0] tham so phien tuy chon theo mau AutoRMKT (chi them khi thu hoach duoc — khong co thi bo qua)
      const _o = tok.opts || {};
      const _pp = (k, v) => { if (v !== undefined && v !== null && v !== '') params.set(k, String(v)); };
      _pp('lsd', _o.lsd); _pp('jazoest', _o.jazoest); _pp('__csr', _o.csr); _pp('__ccg', _o.ccg);
      _pp('__rev', _o.rev); _pp('__hsi', _o.hsi); _pp('__spin_r', _o.spinR); _pp('__spin_b', _o.spinB);
      _pp('__usid', _o.usid); _pp('dpr', _o.dpr); _pp('__req', _reqId()); _pp('__spin_t', Math.floor(now / 1000));
      if (imageIds) for (const [k, v] of Object.entries(imageIds)) params.append('image_ids[' + k + ']', String(v));
      if (videoIds) for (const [k, v] of Object.entries(videoIds)) params.append('video_ids[' + k + ']', String(v));
      params.set('has_attachment', (imageIds || videoIds) ? 'true' : 'false');

      let resp = null;
      const _postT0 = Date.now();
      _st.conc++;
      if (_st.conc > _st.maxConc) _st.maxConc = _st.conc;
      try {
        resp = await gmXhr({
          method: 'POST',
          url: 'https://business.facebook.com/messaging/send/',
          headers: {
            'content-type': 'application/x-www-form-urlencoded; charset=UTF-8',
            'referer': 'https://business.facebook.com/',
            'origin': 'https://business.facebook.com',
          },
          data: params.toString(),
          timeout: 30000,
        });
      } catch (e) {
        _st.posts++;
        const _pm = Date.now() - _postT0;
        _st.postMsSum += _pm; if (_pm > _st.postMsMax) _st.postMsMax = _pm;
        _st.conc--;
        return { ok: false, error: 'transport: ' + (e && e.message || e), definitive: false };
      }
      _st.posts++;
      const _postMs = Date.now() - _postT0;
      _st.postMsSum += _postMs; if (_postMs > _st.postMsMax) _st.postMsMax = _postMs;
      _st.conc--;
      const clean = String(resp.text || '').replace(/^for \(;;\);/, '');
      let j = null;
      try { j = JSON.parse(clean); } catch (e) { /* j giữ null */ }
      const act = j && j.payload && j.payload.actions && j.payload.actions[0];
      if (act && act.message_id) {
        return { ok: true, messageId: String(act.message_id), src: tok.src || '', postMs: _postMs };
      }
      if (j && j.error) {
        let errStr = '';
        try { errStr = JSON.stringify(j.error); } catch (e) { errStr = String(j.error); }
        if (/1357000|fb_dtsg|dtsg|oauth|token|session|login|checkpoint/i.test(errStr)) {
          _tokCache = null; // token chết → lần sau thu hoạch lại, không retry trong ca này
        }
        return { ok: false, error: errStr.slice(0, 300), definitive: true };
      }
      // [v1.4.0] van de phien (checkpoint/rate-limit/het dang nhap) — dinh loai de script chinh biet ma xu ly
      const sp = _sessionProblem(resp.status, resp.text, j, resp.finalUrl);
      if (sp) {
        if (sp.kind !== 'rate') _tokCache = null;
        return { ok: false, error: 'session: ' + sp.msg, definitive: true, sessionKind: sp.kind };
      }
      return { ok: false, error: 'bad-response', definitive: false };
    } catch (e) {
      return { ok: false, error: 'internal: ' + (e && e.message || e), definitive: false };
    }
  }

  UW.__botfakeFbDirect = {
    send,
    ping: () => ({
      version: '1.4.0',
      stats: {
        sends: _st.sends,
        posts: _st.posts,
        uploads: _st.uploads,
        maxConc: _st.maxConc,
        postAvgMs: _st.posts ? Math.round(_st.postMsSum / _st.posts) : 0,
        postMaxMs: _st.postMsMax,
        spanMs: _st.firstAt ? (_st.lastAt - _st.firstAt) : 0,
        harvestSrc: _tokCache ? (_tokCache.src || '') : '',
      },
    }),
  };
})();
