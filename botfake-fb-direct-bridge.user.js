// ==UserScript==
// @name         BOTFAKE FB-DIRECT BRIDGE
// @namespace    salescript
// @version      1.1.0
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

  function _cookieListOnce(details) {
    return new Promise((resolve) => {
      try {
        if (typeof GM_cookie === 'undefined' || !GM_cookie || typeof GM_cookie.list !== 'function') return resolve(null);
        let done = false;
        const finish = (v) => { if (!done) { done = true; resolve(v); } };
        const maybePromise = GM_cookie.list(details, (arr) => finish(Array.isArray(arr) ? arr : null));
        if (maybePromise && typeof maybePromise.then === 'function') {
          maybePromise.then((arr) => finish(Array.isArray(arr) ? arr : null)).catch(() => finish(null));
        }
        setTimeout(() => finish(null), 3000);
      } catch (e) { resolve(null); }
    });
  }

  // [v1.1.0] cookie c_user tren trinh duyet co domain ".facebook.com" — truy van theo domain tran
  // "facebook.com" (ban 1.0.0) khong khop nen luon null. Thu lan luot: list-all loc domain facebook,
  // domain cham, domain tran, theo URL (kieu chrome.cookies.getAll ma extension dung).
  async function getCUserFromCookie() {
    const queries = [
      { name: 'c_user' },
      { domain: '.facebook.com', name: 'c_user' },
      { domain: 'facebook.com', name: 'c_user' },
      { url: 'https://www.facebook.com/', name: 'c_user' },
    ];
    for (const q of queries) {
      const arr = await _cookieListOnce(q);
      if (!arr) continue;
      const hit = arr.find((c) => c && c.name === 'c_user' && hit_ok(c));
      if (hit && hit.value) return String(hit.value);
    }
    return null;
    function hit_ok(c) { return !c.domain || String(c.domain).indexOf('facebook.com') >= 0; }
  }

  // [v1.1.0] goc loi ban 1.0.0: GET business.facebook.com/ goc chi la vo redirect, khong chua token.
  // Extension lay fb_dtsg bang cach mo popup adsmanager that roi sniff XHR — userscript khong sniff duoc
  // nen fetch cac trang that co nhung DTSGInitialData trong HTML (www truoc), dung lai tai nguon dau tien
  // co token. Cac loi song song dung chung 1 luot thu hoach (in-flight) thay vi race nhau.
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
        ['www', 'https://www.facebook.com/'],
        ['ads', 'https://www.facebook.com/adsmanager'],
        ['biz', 'https://business.facebook.com/latest/'],
        ['bizroot', 'https://business.facebook.com/'],
      ];
      let dtsg = null;
      let html = '';
      const diag = [];
      for (const [tag, url] of urls) {
        try {
          const r = await gmXhr({
            method: 'GET',
            url,
            headers: { accept: 'text/html,application/xhtml+xml' },
            timeout: 20000,
          });
          const text = r.text || '';
          diag.push(tag + '=' + r.status + '/' + text.length);
          if (!html && text) html = text;
          if (text) {
            const m = text.match(/<script[^>]*id="DTSGInitialData"[^>]*>([\s\S]*?)<\/script>/);
            if (m) {
              try {
                const j = JSON.parse(m[1]);
                if (j && j.token) dtsg = j.token;
              } catch (e) { /* giữ null */ }
            }
            if (!dtsg) {
              const m2 = text.match(/"fb_dtsg"\s*:\s*"([^"]{8,})"/) || text.match(/name="fb_dtsg"[^>]*value="([^"]+)"/);
              if (m2) dtsg = m2[1];
            }
          }
        } catch (e) {
          diag.push(tag + '=ERR');
        }
        if (dtsg) break;
      }
      let cuser = await getCUserFromCookie();
      if (!cuser && html) {
        const m3 = html.match(/"c_user"\s*:\s*"?\d{5,}/) || html.match(/c_user=(\d{5,})/);
        if (m3) {
          const mm = m3[0].match(/(\d{5,})/);
          if (mm) cuser = mm[1];
        }
      }
      if (!dtsg || !cuser) {
        _harvestFailAt = Date.now();
        const err = new Error('harvest-incomplete dtsg=' + !!dtsg + ' cuser=' + !!cuser + ' [' + diag.join(' ') + ']');
        err.harvest = true;
        throw err;
      }
      _tokCache = { dtsg, cuser: String(cuser), at: Date.now() };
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
        return { ok: false, error: 'transport: ' + (e && e.message || e), definitive: false };
      }
      const clean = String(resp.text || '').replace(/^for \(;;\);/, '');
      let j = null;
      try { j = JSON.parse(clean); } catch (e) { /* j giữ null */ }
      const act = j && j.payload && j.payload.actions && j.payload.actions[0];
      if (act && act.message_id) {
        return { ok: true, messageId: String(act.message_id) };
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
    ping: () => ({ version: '1.1.0' }),
  };
})();
