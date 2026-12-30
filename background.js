/* VERSION 2.7.5: Independent inbox deadline and GraphQL/schema validation; never equate a transport error with EOF. */
const _0x3eeffd = _0x17ab;
(function (_0x151c78, _0x5a1f93) {
  const _0x428778 = _0x17ab,
    _0x5b6a38 = _0x151c78();
  while (!![]) {
    try {
      const _0x4cf7d0 =
        -parseInt(_0x428778(0x1f4)) / 0x1 +
        (-parseInt(_0x428778(0x1cf)) / 0x2) *
          (parseInt(_0x428778(0x211)) / 0x3) +
        (parseInt(_0x428778(0x1c8)) / 0x4) *
          (-parseInt(_0x428778(0x1d1)) / 0x5) +
        parseInt(_0x428778(0x215)) / 0x6 +
        (-parseInt(_0x428778(0x1e8)) / 0x7) *
          (parseInt(_0x428778(0x20b)) / 0x8) +
        (parseInt(_0x428778(0x213)) / 0x9) *
          (-parseInt(_0x428778(0x1da)) / 0xa) +
        parseInt(_0x428778(0x21d)) / 0xb;
      if (_0x4cf7d0 === _0x5a1f93) break;
      else _0x5b6a38["push"](_0x5b6a38["shift"]());
    } catch (_0x349204) {
      _0x5b6a38["push"](_0x5b6a38["shift"]());
    }
  }
})(_0x1dde, 0xa88b6);
const BUSINESS_API_URL = "https://business.facebook.com",
  ORIGIN_API_URL = _0x3eeffd(0x1ce),
  UPLOAD_IMAGE_BUSINESS_API_URL = _0x3eeffd(0x1fb);
let request_config = {};
chrome[_0x3eeffd(0x210)]["onMessage"][_0x3eeffd(0x1dd)](function (
  _0x4a3832,
  _0xee2130,
  _0xf17289
) {
  const _0x29f9cb = _0x3eeffd;
  if (_0x4a3832[_0x29f9cb(0x1f9)] == "GET_PAGE_LIST") {
    const _0x4eed17 = _0x4a3832[_0x29f9cb(0x1db)][_0x29f9cb(0x1f6)];
    fetchBusinessInboxPage(_0x4eed17, _0xf17289, _0x4a3832.payload && _0x4a3832.payload.i_user);
  }
  if (_0x4a3832["action"] == "GET_USER_INBOX") {
    const _0x3aec87 = _0x4a3832[_0x29f9cb(0x1db)][_0x29f9cb(0x202)],
      _0x16f481 = _0x4a3832["payload"][_0x29f9cb(0x1d7)] || null;
    fetchUsersInbox(_0x3aec87, _0x16f481, _0xf17289, _0x4a3832["payload"].armkt_limit);
  }
  return !![];
});
function fetchBusinessInboxPage(_0x396ea5, _0x441d8e, actorCookieId) {
  // AutoRMKT TâmLAG: Facebook có thể thay đổi hoặc bỏ chuỗi /ajax/qm/ trong
  // HTML Business Inbox. Bản cũ gọi match(...)[1] trực tiếp nên phát sinh
  // "Cannot read properties of null (reading '1')" và làm treo quá trình tải PAGE.
  let _armktResponded = false;
  const _armktRespond = (payload) => {
    if (_armktResponded) return;
    _armktResponded = true;
    try { _0x441d8e(payload); } catch (_) {}
  };

  const initialActor=globalThis.__armktActorIdentityGuard.evaluate({accountId:_0x396ea5,actorCookieId});
  globalThis.__armktFacebookActorGuardState=initialActor;
  if(initialActor.blocked){void globalThis.ArmktFacebookIdentityLocal.clear().catch(()=>{});_armktRespond({success:false,data:[],total:0,error_code:'FACEBOOK_PAGE_ACTOR',error:initialActor.message,actor_identity:initialActor});return;}

  const _armktErrorMessage = (error) => {
    const raw = error && error.message ? String(error.message) : String(error || '');
    if (/đăng nhập|login|checkpoint|phiên facebook/i.test(raw)) return raw;
    return raw || 'Không tải được danh sách Fanpage.';
  };

  const _armktParseModule = (html, moduleName) => {
    const escaped = String(moduleName).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = html.match(new RegExp('\\["' + escaped + '",\\[\\],([^\\]]+),\\d+\\]'));
    if (!match || !match[1]) return null;
    try { return JSON.parse(match[1]); } catch (_) { return null; }
  };

  const _armktJazoest = (token) => {
    let total = 0;
    for (const ch of String(token || '')) total += ch.charCodeAt(0);
    return token ? ('2' + total) : '';
  };

  /* 2.8.6: Facebook không trả lời thì không chờ mãi: trang Business Inbox chờ tối đa 30 giây,
   * cả lượt tải danh sách PAGE tối đa 60 giây; quá giờ báo lỗi để giao diện mở khóa và tự thử lại 1 lần.
   * _armktRespond chỉ trả lời 1 lần nên kết quả đến muộn sau hạn chót bị bỏ qua. */
  const _armktPageListController = typeof AbortController === 'function' ? new AbortController() : null;
  setTimeout(() => { try { if (!_armktResponded && _armktPageListController) _armktPageListController.abort(); } catch (_) {} }, 30000);
  setTimeout(() => {
    _armktRespond({ success: false, data: [], total: 0, error_code: 'FB_PAGE_LIST_TIMEOUT',
      error: 'Facebook phản hồi chậm, chưa tải được danh sách Fanpage.' });
  }, 60000);

  fetch(BUSINESS_API_URL + '/latest/inbox/all', _armktPageListController ? { signal: _armktPageListController.signal } : undefined)
    .then((response) => {
      if (!response.ok) throw new Error('Facebook Business HTTP ' + response.status);
      return response.text();
    })
    .then((html) => {
      if (!html || typeof html !== 'string') {
        throw new Error('Facebook không trả về dữ liệu Business Inbox.');
      }

      // Nếu Facebook trả về trang đăng nhập/checkpoint thì dừng an toàn, không
      // tiếp tục đọc các kết quả match bị null.
      const looksLoggedOut =
        /name=["']email["']|login_form|checkpoint|Đăng nhập Facebook|Log in to Facebook/i.test(html) &&
        !/DTSGInitialData/.test(html);
      if (looksLoggedOut) {
        throw new Error('Facebook không còn đăng nhập hoặc đang yêu cầu checkpoint. Hãy đăng nhập lại rồi bấm tải Fanpage.');
      }

      let fbDtsg = '';
      const directDtsg =
        html.match(/"DTSGInitialData",\[\],\{"token":"([^"]+)"/) ||
        html.match(/"DTSGInitialData"[\s\S]{0,300}?"token":"([^"]+)"/);
      if (directDtsg && directDtsg[1]) fbDtsg = directDtsg[1];
      if (!fbDtsg) {
        const legacyDtsg = html.match(new RegExp(_0x3eeffd(0x1e5), 'gm'));
        const parts = legacyDtsg && legacyDtsg[0] ? legacyDtsg[0].split('"') : [];
        fbDtsg = parts[4] || '';
      }

      const cquickMatch = html.match(/"compat_iframe_token":"([^"]+)"/);
      const cquickToken = cquickMatch && cquickMatch[1] ? cquickMatch[1] : '';

      // Khối hsi là dữ liệu bổ sung; nếu Facebook đổi cấu trúc thì vẫn có thể
      // tải PAGE bằng SiteData, vì vậy không coi đây là lỗi bắt buộc.
      let hsiExtra = {};
      const hsiMatch = html.match(/"hsi":"[^\"]+"[\s\S]{0,1600}?"__spin_t":\d+/);
      if (hsiMatch && hsiMatch[0]) {
        try { hsiExtra = JSON.parse('{' + hsiMatch[0] + '}'); } catch (_) { hsiExtra = {}; }
      }

      // Facebook trước đây nhúng /ajax/qm/?...; hiện có tài khoản không còn
      // chuỗi này. Khi thiếu, dùng giá trị dự phòng an toàn thay vì đọc [1].
      const qmMatch =
        html.match(/\\\/ajax\\\/qm\\\/\?([^\"]+)/) ||
        html.match(/\/ajax\/qm\/\?([^\"]+)/);
      let qmQuery = qmMatch && qmMatch[1] ? qmMatch[1] : '';
      qmQuery = qmQuery
        .replace(/\\u0026/g, '&')
        .replace(/&amp;/g, '&')
        .replace(/\\\//g, '/');
      const qmParams = new URLSearchParams(qmQuery);

      const siteData = _armktParseModule(html, 'SiteData');
      const asyncData = _armktParseModule(html, 'GetAsyncParamsExtraData');
      const lsdData = _armktParseModule(html, 'LSD');
      const connectionData = _armktParseModule(html, 'WebConnectionClassServerGuess');
      let currentUserData = _armktParseModule(html, 'CurrentUserInitialData') || {};

      const activeActor=globalThis.__armktActorIdentityGuard.evaluate({accountId:_0x396ea5,actorCookieId,currentUserData});
      globalThis.__armktFacebookActorGuardState=activeActor;
      if(activeActor.blocked)void globalThis.ArmktFacebookIdentityLocal.clear().catch(()=>{});
      if(activeActor.blocked)throw Object.assign(new Error(activeActor.message),{code:'FACEBOOK_PAGE_ACTOR',actorIdentity:activeActor});

      // Fallback khi Facebook đổi wrapper module nhưng vẫn nhúng ACCOUNT_ID/USER_ID + NAME.
      // Chỉ nhận object có ID trùng chính xác c_user để tuyệt đối không lấy nhầm tên PAGE hoặc chữ "Facebook".
      if (!currentUserData || !String(currentUserData.NAME || currentUserData.name || '').trim()) {
        const uidEscaped = String(_0x396ea5 || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const patterns = [
          new RegExp('"(?:ACCOUNT_ID|USER_ID|id)"\\s*:\\s*"' + uidEscaped + '"[\\s\\S]{0,900}?"(?:NAME|name|FULL_NAME)"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"'),
          new RegExp('"(?:NAME|name|FULL_NAME)"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"[\\s\\S]{0,900}?"(?:ACCOUNT_ID|USER_ID|id)"\\s*:\\s*"' + uidEscaped + '"')
        ];
        for (const pattern of patterns) {
          const match = html.match(pattern);
          if (!match || !match[1]) continue;
          let decodedName = match[1];
          try { decodedName = JSON.parse('"' + match[1] + '"'); } catch (_) {}
          currentUserData = { ACCOUNT_ID: String(_0x396ea5 || ''), NAME: decodedName };
          break;
        }
      }

      if (!fbDtsg || !siteData) {
        throw new Error('Không lấy được phiên Facebook để tải Fanpage. Hãy đăng nhập lại Facebook rồi thử lại.');
      }

      const {
        __spin_b,
        __spin_r,
        hsi,
        haste_session,
        pkg_cohort,
        pr,
        server_revision,
        bl_hash_version,
        comet_env,
        compose_bootloads,
        semr_host_bucket,
        spin,
        wbloks_env
      } = siteData;

      request_config = {
        c_user: _0x396ea5,
        bl_hash_version: bl_hash_version,
        comet_env: comet_env,
        compose_bootloads: compose_bootloads,
        cquick_token: cquickToken,
        cquick: generateCquick(),
        dpr: pr || 1,
        fb_dtsg: fbDtsg,
        jazoest: qmParams.get('jazoest') || _armktJazoest(fbDtsg),
        lsd: lsdData && lsdData.token ? lsdData.token : '',
        usid: generateUsid(),
        semr_host_bucket: semr_host_bucket,
        spin: spin,
        wbloks_env: wbloks_env,
        __a: +(qmParams.get('__a') || 1),
        __comet_req: +(qmParams.get('__comet_req') || 15),
        __aaid: asyncData && asyncData.extra_data ? asyncData.extra_data.__aaid : undefined,
        __ccg: connectionData ? connectionData.connectionClass : undefined,
        __csr: generateCsr(),
        __dyn: generateDyn(),
        __hs: haste_session,
        __hsi: hsi,
        __pc: pkg_cohort,
        __rev: server_revision,
        __spin_b: __spin_b,
        __spin_r: __spin_r,
        actor_identity: activeActor,
        facebook_identity: globalThis.ArmktFacebookIdentityLocal.fromCurrentUser(currentUserData, _0x396ea5),
        ...hsiExtra
      };

      fetchPageList(_armktRespond);
    })
    .catch((error) => {
      const _armktAborted = error && error.name === 'AbortError';
      _armktRespond({
        success: false,
        data: [],
        total: 0,
        error: _armktAborted ? 'Facebook phản hồi chậm, chưa tải được danh sách Fanpage.' : _armktErrorMessage(error),
        ...(_armktAborted ? { error_code: 'FB_PAGE_LIST_TIMEOUT' } : {}),
        error_code:error && error.code || '',
        actor_identity:error && error.actorIdentity || globalThis.__armktFacebookActorGuardState || null
      });
    });
}
function fetchPageList(_0x45b420) {
  const _0xedb8f3 = _0x3eeffd;
  request_config["__req"] = generateRequest();
  const _0x3a7f59 = {
    cquick_token: request_config["cquick_token"],
    fb_dtsg: request_config[_0xedb8f3(0x200)],
    cquick: request_config["cquick"],
    __ccg: request_config["__ccg"],
    dpr: request_config[_0xedb8f3(0x218)],
    jazoest: request_config[_0xedb8f3(0x1f3)],
    __csr: request_config[_0xedb8f3(0x1e7)],
    __beoa: 0x0,
    __req: request_config["__req"],
    __a: request_config[_0xedb8f3(0x1cd)],
    ctarget: "https://www.facebook.com",
    hsi: request_config["__hsi"],
    semr_host_bucket: request_config["semr_host_bucket"],
    bl_hash_version: request_config[_0xedb8f3(0x201)],
    comet_env: request_config[_0xedb8f3(0x1dc)],
    wbloks_env: request_config["wbloks_env"],
    ef_page: _0xedb8f3(0x1cc),
    compose_bootloads: request_config[_0xedb8f3(0x1ff)],
    spin: request_config[_0xedb8f3(0x1ee)],
    __spin_r: request_config["__spin_r"],
    __spin_b: request_config[_0xedb8f3(0x1cb)],
    __spin_t: Date["now"](),
    __hsi: request_config[_0xedb8f3(0x21c)],
    av: request_config["c_user"],
    __user: request_config[_0xedb8f3(0x1f6)],
    fb_api_caller_class: _0xedb8f3(0x1d2),
    server_timestamps: request_config[_0xedb8f3(0x203)] || !![],
    fb_api_req_friendly_name: _0xedb8f3(0x20c),
    variables: JSON[_0xedb8f3(0x1df)]({ scale: 0x1 }),
    doc_id: _0xedb8f3(0x1ef),
  };
  fetch(ORIGIN_API_URL + "/api/graphql", {
    method: "POST",
    headers: { "Content-Type": _0xedb8f3(0x1ea) },
    body: new URLSearchParams(_0x3a7f59),
  })
    [_0xedb8f3(0x217)]((_0x3e9bbf) => {
      const _0x484cd3 = _0xedb8f3;
      if (!_0x3e9bbf["ok"]) throw new Error(_0x484cd3(0x212));
      return _0x3e9bbf[_0x484cd3(0x1c7)]();
    })
    [_0xedb8f3(0x217)]((_0x2c69db) => {
      const _0x5ee2d7 = _0xedb8f3;
      let _0x333bd2 = /\s\{\"label\"\:"/gm[_0x5ee2d7(0x21f)](_0x2c69db);
      _0x333bd2
        ? ((_0x333bd2 = _0x333bd2[_0x5ee2d7(0x1d0)][_0x5ee2d7(0x1e2)](
            0x0,
            _0x333bd2[_0x5ee2d7(0x216)]
          )),
          (_0x333bd2 = JSON[_0x5ee2d7(0x1d8)](_0x333bd2)))
        : (_0x333bd2 = JSON[_0x5ee2d7(0x1d8)](_0x2c69db));
      if (
        _0x333bd2[_0x5ee2d7(0x1e4)] &&
        _0x333bd2["data"][_0x5ee2d7(0x1f2)] &&
        _0x333bd2[_0x5ee2d7(0x1e4)][_0x5ee2d7(0x1f2)]["actor"] &&
        _0x333bd2[_0x5ee2d7(0x1e4)][_0x5ee2d7(0x1f2)]["actor"][
          _0x5ee2d7(0x21e)
        ] &&
        _0x333bd2[_0x5ee2d7(0x1e4)][_0x5ee2d7(0x1f2)][_0x5ee2d7(0x214)][
          _0x5ee2d7(0x21e)
        ][_0x5ee2d7(0x204)] &&
        _0x333bd2[_0x5ee2d7(0x1e4)][_0x5ee2d7(0x1f2)][_0x5ee2d7(0x214)][
          _0x5ee2d7(0x21e)
        ][_0x5ee2d7(0x204)][_0x5ee2d7(0x219)] > 0x0
      ) {
        let _0x116901 =
          _0x333bd2[_0x5ee2d7(0x1e4)][_0x5ee2d7(0x1f2)]["actor"][
            "additional_profiles_with_biz_tools"
          ][_0x5ee2d7(0x204)];
        (_0x116901 = _0x116901[_0x5ee2d7(0x20a)]((_0x191e50) => {
          const _0x1759e3 = _0x5ee2d7;
          return {
            id: _0x191e50[_0x1759e3(0x1e6)][_0x1759e3(0x1f5)],
            name: _0x191e50[_0x1759e3(0x1e6)][_0x1759e3(0x205)],
            avatar: _0x191e50["node"]["profile_picture"][_0x1759e3(0x1f8)],
          };
        })),
          _0x45b420({
            success: !![],
            data: _0x116901,
            request_config: request_config,
          });
      }
    })
    ["catch"]((_0x339ee2) => {
      const _0x5f401a = _0xedb8f3;
      _0x45b420({ success: ![], error: _0x339ee2[_0x5f401a(0x1d5)] });
    });
}
/* 2.0.2: tóm tắt lỗi Facebook cho nhật ký chẩn đoán — chỉ mã lỗi + câu báo lỗi (errorSummary / errorDescription / message)
 * hoặc tiêu đề trang HTML; không bao giờ ghi nội dung phản hồi thô (có thể chứa token, cookie hay dữ liệu khách). */
function _armktFbErrorText(body) {
  try {
    const raw = String(body == null ? '' : body).slice(0, 200000).replace(/^\s*for\s*\(;;\);/, '');
    const clean = (v) => String(v == null ? '' : v).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    try {
      const j = JSON.parse(raw);
      const list = [];
      const add = (e) => {
        if (!e) return;
        if (typeof e === 'number' || typeof e === 'string') { list.push(String(e)); return; }
        const code = e.code != null ? e.code : (e.error != null && typeof e.error !== 'object' ? e.error : null);
        const msg = e.errorSummary || e.summary || e.message || e.errorDescription || e.description || '';
        list.push([code != null ? 'mã ' + code : '', clean(msg)].filter(Boolean).join(' '));
      };
      if (j && typeof j === 'object') {
        if (j.error != null || j.errorSummary) add(typeof j.error === 'object' ? j.error : j);
        if (Array.isArray(j.errors)) j.errors.slice(0, 2).forEach(add);
        const q = j.__q0__;
        if (q && typeof q === 'object') { if (q.error) add(q.error); if (Array.isArray(q.errors)) q.errors.slice(0, 2).forEach(add); }
      }
      const text = list.filter(Boolean).join(' | ');
      if (text) return text.slice(0, 180);
    } catch (_) {}
    const t = raw.match(/<title[^>]*>([^<]{1,200})<\/title>/i);
    if (t) return ('trang "' + clean(t[1]).slice(0, 120) + '"');
    return raw ? ('phản hồi lạ, dài ' + raw.length + ' ký tự') : 'phản hồi rỗng';
  } catch (_) { return ''; }
}
globalThis.__armktFbErrorText = _armktFbErrorText;
function fetchUsersInbox(_0x3a2a90, _0x3bad03, _0x5b1c0c, _armktLimitArg) {
  const _0x1c25e3 = _0x3eeffd;
  /* 2.0.1: mặc định 50 khách / lần; khi Facebook lỗi lặp lại đúng 1 vị trí, trang quét xin 10 hoặc 1 khách / lần.
   * Phản hồi lỗi kèm mã HTTP + thời gian chờ để nhật ký máy chủ ghi đúng nguyên nhân. */
  const _armktLimit = [1, 10].includes(Number(_armktLimitArg)) ? Number(_armktLimitArg) : 0x32;
  const _armktStarted = Date.now();

  // AutoRMKT TâmLAG: Facebook đôi khi giữ request GraphQL ở trạng thái pending rất lâu.
  // Bản cũ không có timeout nên popup vẫn báo "đang quét" nhưng số khách đứng im mãi.
  // Mỗi request inbox giờ có timeout cứng; khi quá hạn sẽ trả lỗi về script.js để cơ chế
  // retry hiện tại tự gọi lại cùng cursor, không làm mất vị trí đang quét.
  const _armktInboxTimeoutMs = 25000;
  const _armktController = new AbortController();
  let _armktResponded = false;
  const _armktTimeout = setTimeout(() => {
    // Abort can be ignored by a stalled response body. Reply independently.
    _armktRespond({success:false,errorCode:'FB_INBOX_TIMEOUT',error:'Facebook chưa phản hồi sau 25 giây; đang thử lại đúng phần dữ liệu.',elapsedMs:Date.now()-_armktStarted});
    try { _armktController.abort(); } catch (_) {}
  }, _armktInboxTimeoutMs);
  const _armktRespond = (payload) => {
    if (_armktResponded) return;
    _armktResponded = true;
    clearTimeout(_armktTimeout);
    try { _0x5b1c0c(payload); } catch (_) {}
  };

  request_config["__req"] = generateRequest();
  const _0x95c894 = {
    batch_name: _0x1c25e3(0x1c4),
    av: _0x3a2a90,
    queries: JSON[_0x1c25e3(0x1df)]({
      __q0__: {
        doc_id: _0x1c25e3(0x21b),
        query_params: { limit: _armktLimit, before: _0x3bad03 },
      },
    }),
    cquick_token: request_config[_0x1c25e3(0x1de)],
    fb_dtsg: request_config[_0x1c25e3(0x200)],
    cquick: request_config[_0x1c25e3(0x206)],
    __ccg: request_config[_0x1c25e3(0x1e9)],
    dpr: request_config[_0x1c25e3(0x218)],
    jazoest: request_config[_0x1c25e3(0x1f3)],
    __csr: request_config[_0x1c25e3(0x1e7)],
    __beoa: 0x0,
    __req: request_config[_0x1c25e3(0x1d3)],
    __a: request_config[_0x1c25e3(0x1cd)],
    ctarget: _0x1c25e3(0x1ce),
    hsi: request_config["__hsi"],
    semr_host_bucket: request_config["semr_host_bucket"],
    bl_hash_version: request_config[_0x1c25e3(0x201)],
    comet_env: request_config[_0x1c25e3(0x1dc)],
    wbloks_env: request_config[_0x1c25e3(0x208)],
    ef_page: "BusinessCometBizSuiteInboxAllMessagesRoute",
    compose_bootloads: request_config[_0x1c25e3(0x1ff)],
    spin: request_config[_0x1c25e3(0x1ee)],
    __spin_r: request_config[_0x1c25e3(0x1ca)],
    __spin_b: request_config[_0x1c25e3(0x1cb)],
    __spin_t: Math["floor"](Date[_0x1c25e3(0x1ec)]() / 0x3e8),
    __hsi: request_config[_0x1c25e3(0x21c)],
  };
  fetch(ORIGIN_API_URL + _0x1c25e3(0x1f7), {
    method: _0x1c25e3(0x21a),
    headers: { "Content-Type": _0x1c25e3(0x1ea) },
    body: new URLSearchParams(_0x95c894),
    signal: _armktController.signal,
  })
    [_0x1c25e3(0x217)]((_0x5aa6bb) => {
      const _0x2b65c6 = _0x1c25e3;
      if([401,403].includes(_0x5aa6bb.status)||/\/(?:login|checkpoint)(?:[/?]|$)/i.test(String(_0x5aa6bb.url||'')))throw Object.assign(new Error('Facebook yêu cầu đăng nhập hoặc xác minh. Hoàn tất trên Facebook rồi chủ động quét tiếp.'),{armktScanCode:'FB_AUTH_REQUIRED'});
      if(_0x5aa6bb.status===429)throw Object.assign(new Error('Facebook đang giới hạn tần suất quét. Chờ một lúc rồi chủ động quét tiếp.'),{armktScanCode:'FB_RATE_LIMIT'});
      if (!_0x5aa6bb["ok"]) return _0x5aa6bb.text().catch(() => '').then((_armktBody) => { throw Object.assign(new Error('Facebook chưa phản hồi hợp lệ. Danh sách đang quét được giữ nguyên.'),{armktScanCode:_0x5aa6bb.status>=500||_0x5aa6bb.status===408?'FB_INBOX_TRANSPORT':'FB_INBOX_RESPONSE',armktHttpStatus:_0x5aa6bb.status,armktFbError:_armktFbErrorText(_armktBody)}); }); /* 2.0.2: kèm tóm tắt lỗi Facebook */
      return _0x5aa6bb[_0x2b65c6(0x1c7)]();
    })
    ["then"](async (_0x4fb7b1) => {
      const _0x1844f4 = _0x1c25e3;
      let _0x598686;
      try {
        _0x598686 = JSON[_0x1844f4(0x1d8)](
          _0x4fb7b1[_0x1844f4(0x1e0)](_0x1844f4(0x1c9), "")
        );
      } catch (_armktParseError) {
        /* 2.0.2: HTTP 200 nhưng không phải JSON → ghi tóm tắt (tiêu đề trang / độ dài), không ghi nội dung thô. */
        throw Object.assign(new Error('Facebook chưa trả dữ liệu hợp lệ. Đã giữ danh sách; kiểm tra đăng nhập Facebook rồi thử lại.'),{armktScanCode:'FB_INBOX_RESPONSE',armktHttpStatus:200,armktFbError:_armktFbErrorText(_0x4fb7b1)});
      }
      _armktRespond(globalThis.__armktInboxScanProtocol.classify(_0x598686,_0x3bad03));
    })
    [_0x1c25e3(0x1c6)]((_0xdef706) => {
      const _0x104816 = _0x1c25e3;
      const _armktIsTimeout =
        (_0xdef706 && _0xdef706.name === "AbortError") ||
        /aborted|abort/i.test(String(_0xdef706 && _0xdef706.message || ""));
      const _armktNetworkFailure=_0xdef706 instanceof TypeError||_0xdef706?.name==='NetworkError'||/failed to fetch|networkerror|load failed/i.test(String(_0xdef706?.message||''));
      _armktRespond({
        success: ![],
        errorCode: _armktIsTimeout ? 'FB_INBOX_TIMEOUT' : (_0xdef706.armktScanCode||(_armktNetworkFailure?'FB_INBOX_TRANSPORT':'FB_INBOX_RESPONSE')),
        httpStatus: Number(_0xdef706 && _0xdef706.armktHttpStatus) || 0,
        fbError: String(_0xdef706 && _0xdef706.armktFbError || (!_armktIsTimeout && _0xdef706 ? ((_0xdef706.name || 'Error') + ': ' + String(_0xdef706.message || '')).slice(0, 120) : '')),
        elapsedMs: Date.now() - _armktStarted,
        error: _armktIsTimeout
          ? "Facebook phản hồi quá chậm (quá 25 giây), tiện ích sẽ tự thử lại."
          : _0xdef706.armktScanCode?_0xdef706.message:_armktNetworkFailure?"Chưa kết nối được Facebook. Đã giữ vị trí quét; tiện ích sẽ tự thử lại khi kết nối hoạt động.":"Facebook chưa trả dữ liệu hợp lệ. Đã giữ danh sách; kiểm tra đăng nhập Facebook rồi thử lại."
      });
    });
}
function randomString(_0xad17c5) {
  const _0x562805 = _0x3eeffd;
  var _0x5b329d = _0x562805(0x207)[_0x562805(0x1ed)](""),
    _0xd0b743 = [];
  for (var _0x4a6d7b = 0x0; _0x4a6d7b < _0xad17c5; _0x4a6d7b++) {
    var _0x4b8286 = (Math[_0x562805(0x1fd)]() * (_0x5b329d["length"] - 0x1))[
      "toFixed"
    ](0x0);
    _0xd0b743[_0x4a6d7b] = _0x5b329d[_0x4b8286];
  }
  return _0xd0b743["join"]("");
}
function generateCquick() {
  const _0x4fa4dc = _0x3eeffd;
  let _0x1ce30e = Math["floor"](0x6 * Math[_0x4fa4dc(0x1fd)]()) + 0xa;
  const _0x17c282 = _0x4fa4dc(0x20e) + (_0x1ce30e++)[_0x4fa4dc(0x1fe)](0x24);
  return _0x17c282;
}
function generateRequest() {
  const _0x4dd0a1 = _0x3eeffd;
  let _0x56f70d = Math[_0x4dd0a1(0x1d9)](0x6 * Math[_0x4dd0a1(0x1fd)]()) + 0xa;
  const _0x151dbd = "1" + (_0x56f70d++)[_0x4dd0a1(0x1fe)](0x24);
  return _0x151dbd;
}
function _0x1dde() {
  const _0x2e847b = [
    "Network\x20response\x20was\x20not\x20ok",
    "95706daCWhm",
    "actor",
    "1261092uxxFIx",
    "index",
    "then",
    "dpr",
    "length",
    "POST",
    "5947328892029037",
    "__hsi",
    "47860252osbuFY",
    "additional_profiles_with_biz_tools",
    "exec",
    "MessengerGraphQLThreadlistFetcher",
    "extra_data",
    "catch",
    "text",
    "10052EeEkWR",
    "{\x22successful_results\x22:1,\x22error_results\x22:0,\x22skipped_results\x22:0}",
    "__spin_r",
    "__spin_b",
    "BusinessCometBizSuiteInboxAllMessagesRoute",
    "__a",
    "https://www.facebook.com",
    "1841844DmflWp",
    "input",
    "1465PdCNcf",
    "RelayModern",
    "__req",
    "MessengerThreadlistQuery",
    "message",
    "set",
    "before_call",
    "parse",
    "floor",
    "770rmSlrG",
    "payload",
    "comet_env",
    "addListener",
    "cquick_token",
    "stringify",
    "replace",
    "match",
    "substring",
    "storage",
    "data",
    "DTSGInitialData(.?)+IntlPhonologicalRules",
    "node",
    "__csr",
    "175QRSXgf",
    "__ccg",
    "application/x-www-form-urlencoded;\x20charset=UTF-8",
    "get",
    "now",
    "split",
    "spin",
    "7608279105858845",
    "token",
    "Error:",
    "viewer",
    "jazoest",
    "1371157SspVMS",
    "delegate_page_id",
    "c_user",
    "/api/graphqlbatch/",
    "uri",
    "action",
    "error",
    "https://upload-business.facebook.com/ajax/mercury/upload.php",
    "__aaid",
    "random",
    "toString",
    "compose_bootloads",
    "fb_dtsg",
    "bl_hash_version",
    "page_id",
    "server_timestamps",
    "edges",
    "name",
    "cquick",
    "abcdefghijklmnorstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890_",
    "wbloks_env",
    "__comet_req",
    "map",
    "7536cagSmo",
    "PagesCometLaunchpointUnifiedQueryPagesListRedesignedQuery",
    "\x22BizInboxCustomerRelaySearchSourceQuery_facebookRelayOperation\x22\x5cs*,\x5c[\x5c],\x5c(function\x5c(.*?\x5c)\x5c{[^}]*?e\x5c.exports\x5cs*=\x5cs*\x22([^\x22]+)\x22",
    "jsc_c_",
    "/latest/inbox/all",
    "runtime",
    "3fMNvZP",
  ];
  _0x1dde = function () {
    return _0x2e847b;
  };
  return _0x1dde();
}
function _0x17ab(_0x4987b4, _0x175658) {
  const _0x1ddef8 = _0x1dde();
  return (
    (_0x17ab = function (_0x17ab9d, _0x1e993b) {
      _0x17ab9d = _0x17ab9d - 0x1c4;
      let _0x27b592 = _0x1ddef8[_0x17ab9d];
      return _0x27b592;
    }),
    _0x17ab(_0x4987b4, _0x175658)
  );
}
function generateUsid() {
  const _0x52388c = _0x3eeffd,
    _0x488400 = randomString(0x8),
    _0x37d50a = randomString(0xe),
    _0x267f62 = randomString(0xe),
    _0x3d2bcf = Math[_0x52388c(0x1d9)](Math[_0x52388c(0x1fd)]() * 0xb),
    _0x422ab8 =
      _0x488400 +
      ":" +
      _0x37d50a +
      ":" +
      _0x3d2bcf +
      "-" +
      _0x267f62 +
      "-RV=6:F=";
  return _0x422ab8;
}
function generateDyn() {
  const _0x5300bf = randomString(0x2c),
    _0x41d4be = randomString(0xb7),
    _0x48a118 = randomString(0x12),
    _0x3812c8 = randomString(0x50);
  return _0x5300bf + "-" + _0x41d4be + "-" + _0x48a118 + "-" + _0x3812c8;
}
function generateCsr() {
  const _0x59a0d9 = randomString(0x3c),
    _0x5bbcfa = randomString(0xe),
    _0x59dc8a = randomString(0xe4),
    _0x32285b = randomString(0x36),
    _0x31d843 = randomString(0xd7),
    _0x3c3517 = randomString(0x6d),
    _0x1dd9a1 = randomString(0xe5),
    _0x14980c = randomString(0x64);
  return (
    _0x59a0d9 +
    "-" +
    _0x5bbcfa +
    "-" +
    _0x59dc8a +
    "-" +
    _0x32285b +
    "-" +
    _0x31d843 +
    "-" +
    _0x3c3517 +
    "-" +
    _0x1dd9a1 +
    "-" +
    _0x14980c
  );
}
function getDocId(_0xf7f468, _0x3cd49f) {
  const _0x199ff5 = _0x3eeffd;
  switch (_0x3cd49f) {
    case "BizInboxCustomerRelaySearchSourceQuery":
      const _0x190e11 = new RegExp(_0x199ff5(0x20d), "s"),
        _0x3aa5fc = _0xf7f468[_0x199ff5(0x1e1)](_0x190e11);
      return _0x3aa5fc ? _0x3aa5fc[0x1] : null;
    case _0x199ff5(0x1d4):
      const _0x162f0e = new RegExp(
          "\x22MessengerThreadlistQuery\x5c.graphql\x22,\x5cs*\x5c[.*?\x5c],\x5cs*\x5c(function[\x5cs\x5cS]*?params\x5cs*:\x5cs*\x5c{\x5cs*id\x5cs*:\x5cs*\x22(\x5cd+)\x22",
          "s"
        ),
        _0x59d10e = _0xf7f468[_0x199ff5(0x1e1)](_0x162f0e);
      return _0x59d10e ? _0x59d10e[0x1] : null;
  }
}
function fetchJsFbCDN(_0x14730a, _0x10d142, _0x20f9bd = 0x0) {
  return new Promise((_0x2f549f) => {
    const _0x4a080d = _0x17ab;
    fetch(_0x14730a[_0x20f9bd], { headers: { "cache-control": "max-age=0" } })
      [_0x4a080d(0x217)]((_0x272952) => {
        const _0x3611d1 = _0x4a080d;
        if (!_0x272952["ok"]) throw new Error(_0x3611d1(0x212));
        return _0x272952["text"]();
      })
      [_0x4a080d(0x217)]((_0x532c1d) => {
        const _0x194ad7 = _0x4a080d,
          _0x2c148a = getDocId(_0x532c1d, _0x10d142);
        _0x2c148a &&
          (chrome[_0x194ad7(0x1e3)]["local"][_0x194ad7(0x1d6)]({
            doc_ids: { [_0x10d142]: _0x2c148a },
          }),
          _0x2f549f(_0x2c148a)),
          !_0x2c148a &&
            _0x20f9bd < _0x14730a[_0x194ad7(0x219)] - 0x1 &&
            fetchJsFbCDN(_0x14730a, _0x10d142, _0x20f9bd + 0x1)["then"](
              _0x2f549f
            );
      })
      [_0x4a080d(0x1c6)]((_0x459d84) => {
        const _0x50a736 = _0x4a080d;
        console[_0x50a736(0x1fa)](_0x50a736(0x1f1), _0x459d84);
      });
  });
}


// Open the existing AutoRMKT entry page on one toolbar click.
// 2.7.5: hồ sơ đã có thẻ AutoRMKT (facebook.com/?ref=automkt-tamlag) thì chuyển sang thẻ đó thay vì mở thêm thẻ —
// 2 thẻ cùng hồ sơ có thể tạo chiến dịch đè nhau. Ưu tiên thẻ đang giữ chiến dịch, rồi thẻ dùng gần nhất.
{
  const ENTRY_URL = 'https://www.facebook.com/?ref=automkt-tamlag';
  const isEntryTab = tab => {
    try {
      const url = new URL(tab.url || tab.pendingUrl || '');
      return url.protocol === 'https:' && ['www.facebook.com', 'facebook.com', 'web.facebook.com'].includes(url.hostname) && url.pathname === '/' && url.searchParams.get('ref') === 'automkt-tamlag';
    } catch (_) { return false; }
  };
  async function focusExistingEntryTab(reload) {
    const tabs = (await chrome.tabs.query({})).filter(isEntryTab);
    if (!tabs.length) return false;
    let campaignTabId = null;
    try {
      const saved = (await chrome.storage.local.get('armkt_bg_campaign_state_v2')).armkt_bg_campaign_state_v2;
      if (saved && Number.isInteger(saved.tabId)) campaignTabId = saved.tabId;
    } catch (_) {}
    tabs.sort((a, b) => (b.id === campaignTabId) - (a.id === campaignTabId) || (Number(b.lastAccessed) || 0) - (Number(a.lastAccessed) || 0));
    const tab = tabs[0];
    await chrome.tabs.update(tab.id, { active: true });
    if (reload) { try { await chrome.tabs.reload(tab.id); } catch (_) {} } // 2.9.1: vừa chuyển về tài khoản cá nhân → tải lại thẻ đang ở chế độ PAGE
    if (Number.isInteger(tab.windowId)) {
      try { await chrome.windows.update(tab.windowId, { focused: true }); } catch (_) {}
    }
    return true;
  }
  let openingFromToolbar = false;
  const openEntry = async () => {
    if (openingFromToolbar) return;
    openingFromToolbar = true;
    try {
      await ArmktCommerce.requireUiAccess({ openActivation: true });
      // 2.9.1: Facebook đang dùng PAGE / hồ sơ phụ → chuyển về tài khoản cá nhân TRƯỚC khi mở thẻ (facebook_actor_guard.js);
      // để muộn thì Facebook đã đổi sang /professional_dashboard/ và mất ?ref nên bảng AutoRMKT không mở.
      let switched = false;
      try { const r = typeof globalThis.__armktFbSwitchPersonal === 'function' ? await globalThis.__armktFbSwitchPersonal() : null; switched = !!(r && r.ok && r.changed); } catch (_) {}
      let focused = false;
      try { focused = await focusExistingEntryTab(switched); } catch (_) {}
      if (!focused) await chrome.tabs.create({ url: ENTRY_URL });
    } catch (_) {
      // requireUiAccess opens the activation page when the license is unavailable.
    } finally {
      openingFromToolbar = false;
    }
  };
  chrome.action.onClicked.addListener(openEntry);
  // 3.2.0: nút GỬI THỬ NGAY của thẻ mời Demo (demo_invite_card.js) mở bảng AutoRMKT y như bấm biểu tượng tiện ích.
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (message?.action === 'ARMKT_DEMO_OPEN_PANEL_V1' && sender.id === chrome.runtime.id) { openEntry(); reply({ ok: true }); }
    return false;
  });
}

/* ========================================================================
 * AutoRMKT TâmLAG v2.0.4 - LẤY PAGE THEO CƠ CHẾ FBINBOX 3.3.0
 *
 * Điểm khác với bản bị dừng ở 20 PAGE:
 * - Lần đầu dùng operation/doc_id danh sách PAGE chính.
 * - Từ lần thứ hai PHẢI đổi sang operation/doc_id "UpdatedPagesSection".
 * - Mỗi lần sau truyền cursor Facebook trả về cho đến khi has_next_page=false.
 * - Ưu tiên delegate_page_id giống addon tham chiếu; lấy cả profile_picture.uri.
 * - Gộp theo PAGE ID để loại trùng nhưng giữ nguyên thứ tự Facebook trả về.
 * ======================================================================== */
(function AutoRMKT_installFbinboxPageLoader() {
  'use strict';

  const INITIAL_QUERY_NAME =
    'PagesCometLaunchpointUnifiedQueryPagesListRedesignedQuery';
  const INITIAL_DOC_ID = '7608279105858845';

  const NEXT_QUERY_NAME =
    'PagesCometLaunchPointUnifiedQueryPagesListRedesignedUpdatedPagesSectionQuery';
  const NEXT_DOC_ID = '7693664663985026';

  const NEXT_PAGE_COUNT = 10;
  const MAX_ROUNDS = 1000; // Chốt an toàn chống cursor lỗi/lặp; không giới hạn 20 PAGE.

  function cleanGraphQLText(value) {
    return String(value == null ? '' : value)
      .replace(/^\s*for\s*\(;;\);\s*/, '')
      .trim();
  }

  function extractBalancedJSON(text, startIndex) {
    if (!text || startIndex < 0 || startIndex >= text.length) return null;
    const opening = text[startIndex];
    if (opening !== '{' && opening !== '[') return null;
    const closing = opening === '{' ? '}' : ']';

    let depth = 0;
    let inString = false;
    let escaped = false;

    for (let i = startIndex; i < text.length; i += 1) {
      const ch = text[i];

      if (inString) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }

      if (ch === '"') {
        inString = true;
        continue;
      }

      if (ch === opening) depth += 1;
      else if (ch === closing) {
        depth -= 1;
        if (depth === 0) return text.slice(startIndex, i + 1);
      }
    }

    return null;
  }

  // Facebook có thể trả nhiều JSON object nối tiếp nhau theo từng dòng/defer chunk.
  function extractJSONValues(rawText) {
    const text = cleanGraphQLText(rawText);
    const values = [];
    if (!text) return values;

    try {
      values.push(JSON.parse(text));
      return values;
    } catch (_) {}

    let i = 0;
    while (i < text.length) {
      const objectAt = text.indexOf('{', i);
      const arrayAt = text.indexOf('[', i);
      let start = -1;

      if (objectAt < 0) start = arrayAt;
      else if (arrayAt < 0) start = objectAt;
      else start = Math.min(objectAt, arrayAt);

      if (start < 0) break;
      const candidate = extractBalancedJSON(text, start);
      if (!candidate) {
        i = start + 1;
        continue;
      }

      try { values.push(JSON.parse(candidate)); } catch (_) {}
      i = start + candidate.length;
    }

    return values;
  }

  // Fallback giống cách addon tham chiếu xử lý response Facebook có defer payload:
  // lấy trực tiếp object ngay sau key additional_profiles_with_biz_tools.
  function extractDirectConnections(rawText) {
    const text = cleanGraphQLText(rawText);
    const results = [];
    const keys = [
      '"additional_profiles_with_biz_tools"',
      'additional_profiles_with_biz_tools'
    ];

    for (const key of keys) {
      let from = 0;
      while (from < text.length) {
        const keyIndex = text.indexOf(key, from);
        if (keyIndex < 0) break;

        const colonIndex = text.indexOf(':', keyIndex + key.length);
        if (colonIndex < 0) break;

        let objectStart = colonIndex + 1;
        while (/\s/.test(text[objectStart] || '')) objectStart += 1;

        if (text[objectStart] === '{') {
          const candidate = extractBalancedJSON(text, objectStart);
          if (candidate) {
            try { results.push(JSON.parse(candidate)); } catch (_) {}
            from = objectStart + candidate.length;
            continue;
          }
        }

        from = keyIndex + key.length;
      }
    }

    return results;
  }

  function normalizePageNode(node) {
    if (!node || typeof node !== 'object') return null;

    // fbinbox dùng delegate_page_id. Đây mới là PAGE ID dùng khi gửi/quét.
    const id =
      node.delegate_page_id ||
      node.page_id ||
      node.id ||
      node.pageID ||
      node.profile_id;
    const name = node.name || node.page_name || node.title;

    if (!id || !name) return null;

    let avatar = '';
    if (node.profile_picture && typeof node.profile_picture === 'object') {
      avatar =
        node.profile_picture.uri ||
        node.profile_picture.url ||
        (node.profile_picture.source &&
          (node.profile_picture.source.uri || node.profile_picture.source.url)) ||
        '';
    }

    if (!avatar && node.picture && typeof node.picture === 'object') {
      avatar =
        node.picture.uri ||
        node.picture.url ||
        (node.picture.data && node.picture.data.url) ||
        '';
    }

    avatar = avatar || node.picture || node.image || node.avatar || '';

    return {
      id: String(id),
      name: String(name),
      avatar: typeof avatar === 'string' ? avatar : ''
    };
  }

  function readConnection(connection, state) {
    if (!connection || typeof connection !== 'object') return;

    const edges = Array.isArray(connection.edges) ? connection.edges : [];
    const nodes = Array.isArray(connection.nodes) ? connection.nodes : [];

    for (const edge of edges) {
      const node = edge && typeof edge === 'object' ? (edge.node || edge) : null;
      const page = normalizePageNode(node);
      if (page && !state.pages.has(page.id)) state.pages.set(page.id, page);
      if (edge && edge.cursor) state.lastEdgeCursor = String(edge.cursor);
    }

    for (const node of nodes) {
      const page = normalizePageNode(node);
      if (page && !state.pages.has(page.id)) state.pages.set(page.id, page);
    }

    const pageInfo = connection.page_info || connection.pageInfo;
    if (pageInfo && typeof pageInfo === 'object') {
      const cursor = pageInfo.end_cursor || pageInfo.endCursor;
      const hasNext =
        pageInfo.has_next_page !== undefined
          ? pageInfo.has_next_page
          : pageInfo.hasNextPage;

      if (cursor) state.endCursor = String(cursor);
      if (hasNext !== undefined) state.hasNextPage = Boolean(hasNext);
    }
  }

  function normalizeFacebookIdentityUrl(rawUrl, userId) {
    let raw = String(rawUrl == null ? '' : rawUrl).trim();
    if (!raw) return userId ? ('https://www.facebook.com/profile.php?id=' + encodeURIComponent(String(userId))) : '';
    try {
      const parsed = new URL(raw, 'https://www.facebook.com/');
      const host = String(parsed.hostname || '').toLowerCase().replace(/^www\./, '');
      if (host !== 'facebook.com' && !host.endsWith('.facebook.com')) {
        return userId ? ('https://www.facebook.com/profile.php?id=' + encodeURIComponent(String(userId))) : '';
      }
      if (/^\/profile\.php$/i.test(parsed.pathname)) {
        const id = String(parsed.searchParams.get('id') || userId || '').trim();
        return id ? ('https://www.facebook.com/profile.php?id=' + encodeURIComponent(id)) : '';
      }
      const path = String(parsed.pathname || '/').replace(/\/{2,}/g, '/');
      if (!path || path === '/') {
        return userId ? ('https://www.facebook.com/profile.php?id=' + encodeURIComponent(String(userId))) : '';
      }
      return 'https://www.facebook.com' + path.replace(/\/$/, '') + '/';
    } catch (_) {
      return userId ? ('https://www.facebook.com/profile.php?id=' + encodeURIComponent(String(userId))) : '';
    }
  }

  function isUsableFacebookIdentityName(value) {
    const name = String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
    if (!name || name.length < 2 || name.length > 120) return false;
    const lowered = name.toLocaleLowerCase('vi-VN');
    return ![
      'facebook', 'meta', 'home', 'trang chủ', 'profile', 'trang cá nhân',
      'menu', 'account', 'tài khoản', 'see profile', 'xem trang cá nhân'
    ].includes(lowered);
  }

  function considerFacebookIdentity(value, state) {
    if (!value || typeof value !== 'object' || !state) return;
    const targetId = String(request_config && request_config.c_user || '').trim();
    if (!targetId) return;

    const objectId = String(
      value.id || value.fbid || value.user_id || value.profile_id || value.actor_id || ''
    ).trim();
    if (!objectId || objectId !== targetId) return;

    const nameCandidates = [
      value.name,
      value.full_name,
      value.display_name,
      value.short_name,
      value.profile_name
    ];
    let name = '';
    for (const candidate of nameCandidates) {
      if (isUsableFacebookIdentityName(candidate)) {
        name = String(candidate).replace(/\s+/g, ' ').trim();
        break;
      }
    }
    if (!name) return;

    const urlCandidates = [
      value.url,
      value.profile_url,
      value.profileUrl,
      value.profile_uri,
      value.profileUri,
      value.uri,
      value.href
    ];
    let rawUrl = '';
    for (const candidate of urlCandidates) {
      if (typeof candidate === 'string' && candidate.trim()) {
        rawUrl = candidate.trim();
        break;
      }
    }

    const normalized = {
      id: targetId,
      name: name,
      url: normalizeFacebookIdentityUrl(rawUrl, targetId)
    };

    if (!state.facebookIdentity || !state.facebookIdentity.name) {
      state.facebookIdentity = normalized;
      return;
    }

    // Nếu lần quét sau tìm được vanity URL thì ưu tiên vanity thay cho profile.php?id=UID.
    const oldUrl = String(state.facebookIdentity.url || '');
    if (/\/profile\.php\?id=/i.test(oldUrl) && normalized.url && !/\/profile\.php\?id=/i.test(normalized.url)) {
      state.facebookIdentity = normalized;
    }
  }

  function scanValue(value, state, seen) {
    if (!value || typeof value !== 'object') return;
    if (seen.has(value)) return;
    seen.add(value);

    considerFacebookIdentity(value, state);

    if (value.additional_profiles_with_biz_tools) {
      readConnection(value.additional_profiles_with_biz_tools, state);
    }

    // Connection có thể chính là root của deferred chunk.
    if (Array.isArray(value.edges) || Array.isArray(value.nodes)) {
      const candidates = [
        ...(Array.isArray(value.edges) ? value.edges : []),
        ...(Array.isArray(value.nodes) ? value.nodes : [])
      ];
      const looksLikePageList = candidates.some((item) => {
        const node = item && typeof item === 'object' ? (item.node || item) : null;
        return Boolean(
          node &&
          (node.delegate_page_id || node.page_id || node.id) &&
          node.name &&
          (node.profile_picture || node.can_manage_classic_page_in_pages_tab !== undefined)
        );
      });
      if (looksLikePageList) readConnection(value, state);
    }

    if (Array.isArray(value)) {
      for (const item of value) scanValue(item, state, seen);
      return;
    }

    for (const child of Object.values(value)) {
      scanValue(child, state, seen);
    }
  }

  function parsePageResponse(rawText) {
    const state = {
      pages: new Map(),
      hasNextPage: undefined,
      endCursor: null,
      lastEdgeCursor: null,
      facebookIdentity: null
    };
    const seen = new WeakSet();

    for (const value of extractJSONValues(rawText)) {
      scanValue(value, state, seen);
    }

    for (const connection of extractDirectConnections(rawText)) {
      readConnection(connection, state);
    }

    return {
      pages: Array.from(state.pages.values()),
      hasNextPage: state.hasNextPage,
      endCursor: state.endCursor || state.lastEdgeCursor || null,
      facebookIdentity: state.facebookIdentity
    };
  }

  function addOptional(body, key, value) {
    if (value !== undefined && value !== null && value !== '') body[key] = value;
  }

  function buildRequestBody(cursor) {
    request_config.__req = generateRequest();

    const isNextPage = Boolean(cursor);
    const queryName = isNextPage ? NEXT_QUERY_NAME : INITIAL_QUERY_NAME;
    const variables = isNextPage
      ? { count: NEXT_PAGE_COUNT, scale: 1, cursor: String(cursor) }
      : { scale: 2 };

    const body = {
      cquick_token: request_config.cquick_token,
      fb_dtsg: request_config.fb_dtsg,
      cquick: request_config.cquick,
      __ccg: request_config.__ccg,
      dpr: request_config.dpr,
      jazoest: request_config.jazoest,
      __csr: request_config.__csr,
      __beoa: 0,
      __req: request_config.__req,
      __a: request_config.__a,
      ctarget: 'https://www.facebook.com',
      hsi: request_config.__hsi,
      semr_host_bucket: request_config.semr_host_bucket,
      bl_hash_version: request_config.bl_hash_version,
      comet_env: request_config.comet_env,
      wbloks_env: request_config.wbloks_env,
      ef_page: 'BusinessCometBizSuiteInboxAllMessagesRoute',
      compose_bootloads: request_config.compose_bootloads,
      spin: request_config.spin,
      __spin_r: request_config.__spin_r,
      __spin_b: request_config.__spin_b,
      __spin_t: Date.now(),
      __hsi: request_config.__hsi,
      av: request_config.c_user,
      __user: request_config.c_user,
      fb_api_caller_class: 'RelayModern',
      fb_api_req_friendly_name: queryName,
      variables: JSON.stringify(variables),
      doc_id: isNextPage ? NEXT_DOC_ID : INITIAL_DOC_ID
    };

    // fbinbox bật server_timestamps ở operation lấy các PAGE tiếp theo.
    if (isNextPage) body.server_timestamps = true;
    else if (request_config.server_timestamps !== undefined) {
      body.server_timestamps = request_config.server_timestamps;
    }

    // Gửi thêm các tham số phiên đã lấy được từ Business Inbox khi có dữ liệu.
    addOptional(body, 'lsd', request_config.lsd);
    addOptional(body, 'usid', request_config.usid);
    addOptional(body, '__comet_req', request_config.__comet_req);
    addOptional(body, '__aaid', request_config.__aaid);
    addOptional(body, '__dyn', request_config.__dyn);
    addOptional(body, '__hs', request_config.__hs);
    addOptional(body, '__pc', request_config.__pc);
    addOptional(body, '__rev', request_config.__rev);

    return { body, queryName };
  }

  async function requestPageBatch(cursor) {
    const request = buildRequestBody(cursor);
    const response = await fetch(ORIGIN_API_URL + '/api/graphql/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'x-fb-friendly-name': request.queryName
      },
      body: new URLSearchParams(request.body)
    });

    if (!response.ok) {
      throw new Error(`Facebook GraphQL HTTP ${response.status}`);
    }

    const rawText = await response.text();
    const parsed = parsePageResponse(rawText);

    if (!parsed.pages.length && /"errors"\s*:/.test(rawText)) {
      let message = 'Facebook không trả về danh sách PAGE.';
      for (const value of extractJSONValues(rawText)) {
        if (value && Array.isArray(value.errors) && value.errors[0]) {
          message = value.errors[0].message || message;
          break;
        }
      }
      throw new Error(message);
    }

    return parsed;
  }

  async function fetchAllPages() {
    const allPages = new Map();
    const usedCursors = new Set();
    let cursor = null;
    let facebookIdentity = request_config && request_config.facebook_identity
      ? request_config.facebook_identity
      : null;

    for (let round = 0; round < MAX_ROUNDS; round += 1) {
      const batch = await requestPageBatch(cursor);

      for (const page of batch.pages) {
        if (page && page.id && !allPages.has(String(page.id))) {
          allPages.set(String(page.id), page);
        }
      }

      if (batch.facebookIdentity && batch.facebookIdentity.name) {
        if (!facebookIdentity || !facebookIdentity.name) {
          facebookIdentity = batch.facebookIdentity;
        } else if (/\/profile\.php\?id=/i.test(String(facebookIdentity.url || '')) &&
                   batch.facebookIdentity.url &&
                   !/\/profile\.php\?id=/i.test(String(batch.facebookIdentity.url || ''))) {
          facebookIdentity = batch.facebookIdentity;
        }
      }

      if (batch.hasNextPage === false) break;

      const nextCursor = batch.endCursor ? String(batch.endCursor) : null;
      if (!nextCursor || nextCursor === cursor || usedCursors.has(nextCursor)) break;

      usedCursors.add(nextCursor);
      cursor = nextCursor;
    }

    return { pages: Array.from(allPages.values()), facebookIdentity: facebookIdentity };
  }

  // Listener GET_PAGE_LIST gốc gọi tên hàm này nên chỉ cần ghi đè tại đây.
  fetchPageList = function AutoRMKT_fetchPageListByFbinbox(sendResponse) {
    fetchAllPages()
      .then(async (result) => {
        await globalThis.ArmktFacebookIdentityLocal.save(result && result.facebookIdentity,request_config && request_config.actor_identity).catch(()=>{});
        const pages = result && Array.isArray(result.pages) ? result.pages : [];
        sendResponse({
          success: true,
          data: pages,
          total: pages.length,
          request_config: request_config,
          actor_identity:request_config && request_config.actor_identity || null,
          facebook_identity: result && result.facebookIdentity ? result.facebookIdentity : null
        });
      })
      .catch((error) => {
        sendResponse({
          success: false,
          data: [],
          total: 0,
          error: error && error.message ? error.message : String(error)
        });
      });
  };
})();
