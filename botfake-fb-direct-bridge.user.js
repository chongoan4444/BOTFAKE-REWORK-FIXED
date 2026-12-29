// ==UserScript==
// @name         BOTFAKE FB-DIRECT BRIDGE
// @namespace    salescript
// @version      1.0.0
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

  function getCUserFromCookie() {
    return new Promise((resolve) => {
      try {
        if (typeof GM_cookie === 'undefined' || !GM_cookie || typeof GM_cookie.list !== 'function') return resolve(null);
        let done = false;
        const finish = (v) => { if (!done) { done = true; resolve(v); } };
        const pick = (arr) => {
          try {
            const hit = (arr || []).find((c) => c && c.name === 'c_user');
            return hit ? String(hit.value) : null;
          } catch (e) { return null; }
        };
        const maybePromise = GM_cookie.list({ domain: 'facebook.com', name: 'c_user' }, (arr) => finish(pick(arr)));
        if (maybePromise && typeof maybePromise.then === 'function') {
          maybePromise.then((arr) => finish(pick(arr))).catch(() => finish(null));
        }
        setTimeout(() => finish(null), 3000);
      } catch (e) { resolve(null); }
    });
  }

  async function harvest() {
    const now = Date.now();
    if (_tokCache && (now - _tokCache.at) < TOK_TTL_MS) return _tokCache;
    if (_harvestFailAt && (now - _harvestFailAt) < 5000) {
      const err = new Error('harvest-failed-recently');
      err.harvest = true;
      throw err;
    }
    let html = '';
    try {
      const r = await gmXhr({
        method: 'GET',
        url: 'https://business.facebook.com/',
        headers: { accept: 'text/html,application/xhtml+xml' },
        timeout: 20000,
      });
      html = r.text || '';
    } catch (e) {
      _harvestFailAt = Date.now();
      const err = new Error('harvest-transport: ' + (e && e.message || e));
      err.harvest = true;
      throw err;
    }
    let dtsg = null;
    try {
      const m = html.match(/<script[^>]*id="DTSGInitialData"[^>]*>([\s\S]*?)<\/script>/);
      if (m) {
        const j = JSON.parse(m[1]);
        if (j && j.token) dtsg = j.token;
      }
      if (!dtsg) {
        const m2 = html.match(/"fb_dtsg"\s*:\s*"([^"]{8,})"/) || html.match(/name="fb_dtsg"[^>]*value="([^"]+)"/);
        if (m2) dtsg = m2[1];
      }
    } catch (e) { /* giữ null */ }
    let cuser = await getCUserFromCookie();
    if (!cuser) {
      const m3 = html.match(/"c_user"\s*:\s*"?(\d{5,})/) || html.match(/c_user=(\d{5,})/);
      if (m3) cuser = m3[1];
    }
    if (!dtsg || !cuser) {
      _harvestFailAt = Date.now();
      const err = new Error('harvest-incomplete dtsg=' + !!dtsg + ' cuser=' + !!cuser);
      err.harvest = true;
      throw err;
    }
    _tokCache = { dtsg, cuser: String(cuser), at: now };
    return _tokCache;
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
      params.append('specific_to_list[0]', 'fbid:' + pageId);
      params.append('specific_to_list[1]', 'fbid:' + tok.cuser);
      params.set('timestamp', String(now));
      params.set('request_user_id', tok.cuser);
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
    ping: () => ({ version: '1.0.0' }),
  };
})();
