// ==UserScript==
// @name         BOTFAKE FB-DIRECT BRIDGE
// @namespace    salescript
// @version      1.3.1
// @description  Cầu nối GM cho BOTFAKE: gửi tin thẳng qua business.facebook.com/messaging/send/ (đường dự phòng khi làn Extension bị bộ ngắt quá tải chặn). Script chính gọi qua window.__botfakeFbDirect.send({pageId, gid, text}). Không cài bridge này thì script chính giữ nguyên hành vi cũ.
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
// @run-at       document-start
// ==/UserScript==

(function () {
  'use strict';
  const UW = (typeof unsafeWindow !== 'undefined') ? unsafeWindow
    : (typeof window !== 'undefined' ? window : globalThis);
  if (UW.__botfakeFbDirect) return;

  let _tokCache = null;      // { dtsg, cuser, at }
  // [v1.3.0] thong ke de phan biet cho nghen: script goi don le tuan tu (spanMs lon, postMs nho)
  // hay Tampermonkey/Facebook xu ly POST tuan tu (spanMs nho, postMs lon). Xem qua ping() o Console.
  const _st = { sends: 0, posts: 0, conc: 0, maxConc: 0, postMsSum: 0, postMsMax: 0, firstAt: 0, lastAt: 0 };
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
          onload: (r) => ok({ status: r.status, text: r.responseText || '' }),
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
          }
        } catch (e) {
          diag.push(tag + '=E');
        }
        if (dtsg) break;
      }
      let cuser = await getCUserFromCookie();
      if (!cuser) cuser = cuserHtml;
      if (!dtsg || !cuser) {
        _harvestFailAt = Date.now();
        const err = new Error('harvest-incomplete d=' + (dtsg ? 1 : 0) + ' c=' + (cuser ? 1 : 0) + ' [' + diag.join(' ') + ' ck=' + _cookieDiag + ']');
        err.harvest = true;
        throw err;
      }
      _tokCache = { dtsg, cuser: String(cuser), at: Date.now(), src: _harvestSrc };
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

  async function send(args) {
    _st.sends++;
    const _entryAt = Date.now();
    if (!_st.firstAt) _st.firstAt = _entryAt;
    _st.lastAt = _entryAt;
    try {
      const pageId = String((args && args.pageId) || '');
      const gid = String((args && args.gid) || '');
      const text = String((args && args.text) || '');
      if (!pageId || !gid || !text.trim()) {
        return { ok: false, error: 'bad-args', definitive: true };
      }
      let tok = null;
      try {
        tok = await harvest();
      } catch (e) {
        return { ok: false, error: 'harvest: ' + (e && e.message || e), definitive: true };
      }
      const now = Date.now();
      const otid = genOfflineThreadingID(now);
      const params = new URLSearchParams();
      params.set('action_type', 'ma-type:user-generated-message');
      params.set('source', 'source:page_unified_inbox');
      params.set('__a', '1');
      params.set('body', text);
      params.set('message_id', otid);
      params.set('offline_threading_id', otid);
      params.append('specific_to_list[0]', 'fbid:' + gid);
      params.append('specific_to_list[1]', 'fbid:' + pageId); // [v1.1.0] đúng hình extension b392 (bản 1.0.0 thiếu gid người nhận)
      params.set('timestamp', String(now));
      params.set('request_user_id', pageId); // gửi như trang (page_unified_inbox), fb_dtsg vẫn thuộc phiên user
      params.set('fb_dtsg', tok.dtsg);
      params.set('has_attachment', 'false');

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
      return { ok: false, error: 'bad-response', definitive: false };
    } catch (e) {
      return { ok: false, error: 'internal: ' + (e && e.message || e), definitive: false };
    }
  }

  UW.__botfakeFbDirect = {
    send,
    ping: () => ({
      version: '1.3.1',
      stats: {
        sends: _st.sends,
        posts: _st.posts,
        maxConc: _st.maxConc,
        postAvgMs: _st.posts ? Math.round(_st.postMsSum / _st.posts) : 0,
        postMaxMs: _st.postMsMax,
        spanMs: _st.firstAt ? (_st.lastAt - _st.firstAt) : 0,
        harvestSrc: _tokCache ? (_tokCache.src || '') : '',
      },
    }),
  };
})();
