// ==UserScript==
// @name         Pancake - chia mess 2
// @namespace    https://tampermonkey.net/
// @version      2.0.37
// @description  Tự bookmark hội thoại có SĐT (phone-green.svg). Bản gọn: lọc câu rác, lọc page, bỏ chờ, chờ, giãn thẻ, xoay thẻ tên. F1/F2 cmt bấm nút comment dưới cùng. Bắt cmt đẩy: F1 bắt inbox theo snippet kể cả đã đọc; CMT khách mới đẩy preview, khách cũ vào clone chỉ gửi /., không gắn thẻ. Không chạy cùng script Pancake khác.
// @match        https://pancake.vn/*
// @match        https://*.pancake.vn/*
// @noframes
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
    'use strict';
    if (window.top !== window.self) return;

    function isAltPHotkey(event) {
        if (!event) return false;
        const alt = !!(event.altKey || event.metaKey || (event.getModifierState && (event.getModifierState('Alt') || event.getModifierState('AltGraph'))));
        if (!alt) return false;
        const k = String(event.key || '');
        if (k === 'p' || k === 'P' || k === 'π' || k === 'Π') return true;
        if (event.code === 'KeyP' || event.keyCode === 80 || event.which === 80) return true;
        return false;
    }
    let altPToggleFn = null;
    const earlyAltPHandler = event => {
        if (!isAltPHotkey(event)) return;
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        if (event.repeat) return;
        if (typeof altPToggleFn === 'function') altPToggleFn();
    };
    window.addEventListener('keydown', earlyAltPHandler, true);
    document.addEventListener('keydown', earlyAltPHandler, true);
    try { document.documentElement.addEventListener('keydown', earlyAltPHandler, true); } catch {}
    window.addEventListener('keyup', earlyAltPHandler, true);
    document.addEventListener('keyup', earlyAltPHandler, true);

    const INSTANCE_KEY = '__PANCAKE_AUTO_MESS_LITE__';
    try {
        const oldInstance = window[INSTANCE_KEY];
        if (oldInstance && typeof oldInstance.destroy === 'function') oldInstance.destroy();
    } catch (e) { console.warn('[Pancake Auto] Cleanup lỗi:', e); }
    try {
        const leftover = document.getElementById('pancake-snippet-filter-btn');
        if (leftover) leftover.remove();
    } catch {}
    let destroyed = false;
    const cleanupFunctions = [];
    function addCleanup(fn) { cleanupFunctions.push(fn); }
    function addManagedEventListener(target, type, listener, options) {
        target.addEventListener(type, listener, options);
        addCleanup(() => target.removeEventListener(type, listener, options));
    }

    // ===== PREVIEW API / CLONE PROOF (2.0.5) =====
    // Chỉ quan sát request của Pancake, không phát lại POST, không lấy token từ HAR.
    // 2.0.14: Customer = page_id + ID Facebook theo page (PSID/from.id),
    // không phải UUID customer_id của POS, global_id, hoặc ID của comment.
    const customerIdentityIndex = new Map();
    // A conflict requires two newly started requests from different sources to clear it.
    let identitySequence=0;
    const CUSTOMER_ID_MAX_CACHE = 3000;
    function identityId(value) {
        // Không chuyển ID 17+ chữ số sang Number (mất chính xác).
        if (typeof value === 'number' && !Number.isSafeInteger(value)) return '';
        const id = String(value ?? '').trim();
        return /^\d{5,30}$/.test(id) ? id : '';
    }
    function identityPair(page, customer) {
        page = identityId(page); customer = identityId(customer);
        return page && customer && page !== customer ? { page, customer } : null;
    }
    function identityConsensus(values) {
        const valid = values.filter(Boolean);
        return valid.length && valid.every(x => sameCustomer(x, valid[0])) ? valid[0] : null;
    }
    function rememberCustomerIdentity(page, key, customer, type, source, requestNo) {
        const identity = identityPair(page, customer);
        if (!identity || !/^\d+_\d+$/.test(String(key || ''))) return;
        key = String(key);


        // Map conversation ID -> page/PSID. Không lưu tên, số điện thoại, token hoặc nội dung tin.
        const cacheKey = `${identity.page}|${key}`;
        const previous = customerIdentityIndex.get(cacheKey);
        const disagreement=previous&&(!sameCustomer(previous,identity)||previous.type!==type);
        let conflict=!!(previous?.conflict||disagreement);
        let barrier=previous?.barrier||0, evidence=previous?.evidence||0;
        if(disagreement){barrier=identitySequence;evidence=0}
        else if(conflict&&requestNo>barrier){
            evidence|=source==='messages'?1:source==='list'||source==='customer'?2:0;
            if(evidence===3)conflict=false;
        }
        customerIdentityIndex.delete(cacheKey);
        customerIdentityIndex.set(cacheKey,{...identity,key,type,conflict,barrier,evidence});
        if (customerIdentityIndex.size > CUSTOMER_ID_MAX_CACHE) customerIdentityIndex.delete(customerIdentityIndex.keys().next().value);
    }
    function observeCustomerIdentity(route, method, ok, data) {
        if (!route || !ok || data?.success !== true) return;
        if ((route.kind === 'list' || route.kind === 'customer') && Array.isArray(data.conversations)) {
            for (const c of data.conversations) {
                if (!c || !['INBOX', 'COMMENT'].includes(c.type)) continue;
                if(route.page && identityId(c.page_id)!==route.page)continue;
                const ids = [c.from_id, c.from?.id].filter(x => x != null && x !== '').map(identityId);
                if (!ids.length || !ids[0] || ids.some(x => x !== ids[0])) continue;
                if (route.kind === 'customer' && ids[0] !== route.customer) continue;
                rememberCustomerIdentity(c.page_id, c.id, ids[0], c.type, route.kind, route.requestNo);
            }
        } else if (route.kind === 'messages' && method === 'GET' && String(data.conversation_id || '') === route.conversation) {
            const id = identityId(data.conv_from?.id);
            if (!id) return;
            // conv_from là chủ hội thoại, khác messages[].from (có thể là nhân viên/page).
            const types = new Set((Array.isArray(data.messages) ? data.messages : [])
                .filter(m => String(m?.conversation_id || '') === route.conversation && String(m?.page_id || '') === route.page)
                .map(m => m.type).filter(x => x === 'INBOX' || x === 'COMMENT'));
            if (types.size > 1) return;
            const type = types.size ? [...types][0] : (route.conversation === `${route.page}_${id}` ? 'INBOX' : 'COMMENT');
            rememberCustomerIdentity(route.page, route.conversation, id, type, route.kind, route.requestNo);
        }
        nudgeWaiters();
    }
    function watchesCustomerIdentity(route, method) {
        return !!route && ((route.kind === 'messages' && method === 'GET') ||
            (route.kind === 'customer' && method === 'GET') || (route.kind === 'list' && (method === 'GET' || method === 'POST')));
    }
    let activePreviewAttempt = null;
    let noticeTimer, noticeOwner=null;
    const heldComments=new Set();
    // 2.0.28: mỗi comment bị giữ có mốc thời gian để tự giải phóng, tránh kẹt cả phiên.
    const heldAt=new Map();
    function notice(attempt,msg,ms=6000){
        try{
            if(destroyed||!document.body)return;
            const id='pancake-preview-wait-2019';
            let el=document.getElementById(id);
            if(!el){
                el=document.createElement('div');el.id=id;el.setAttribute('role','status');
                el.style.cssText='position:fixed;bottom:44px;right:16px;max-width:min(360px,85vw);padding:10px 14px;border-radius:10px;color:white;background:#173449;z-index:2147483647;pointer-events:none;font:13px/1.5 system-ui';
                document.body.appendChild(el);
            }
            noticeOwner=attempt;el.textContent=msg;clearTimeout(noticeTimer);
            noticeTimer=setTimeout(()=>{el.remove();noticeOwner=null},ms);
        }catch{}
    }
    function clearNotice(){
        clearTimeout(noticeTimer);noticeOwner=null;
        document.getElementById('pancake-preview-wait-2019')?.remove();
    }
    addCleanup(clearNotice);
    function apiTrace(a,code){
        if(!a)return;
        tracePreview(a.flowId,'preview-api','sample',code,Math.max(0,Date.now()-a.clickedAt)||0);
    }
    function holdPreview(a){
        a.detached=true;
        a.heldAt||=Date.now();
        if(a.commentId){heldComments.add(a.commentId);heldAt.set(a.commentId,a.heldAt);}
    }
    // Giải phóng comment bị giữ quá lâu (hoặc theo yêu cầu khi người dùng bật lại F1 và không còn Preview mở).
    function releaseHolds(force=false,why=''){
        let n=0;
        for(const [key,at] of Array.from(heldAt)){
            if(!force&&Date.now()-at<CONFIG.HOLD_TTL_MS)continue;
            heldComments.delete(key);heldAt.delete(key);n++;
        }
        if(n)console.info('[Pancake Auto] Giải phóng',n,'comment đang giữ',why?'· '+why:'· hết hạn giữ');
        return n;
    }
    // 2.0.28: mỗi lần bật lại F1, dọn khoá cũ để một comment lỗi không treo cả phiên.
    function releasePreviewLocksBeforeStart(why=''){
        if(isPreviewPanelOpen())return; // còn khung preview thì tuyệt đối không đụng
        releaseHolds(false,why);
        for(const key of Array.from(heldComments)){
            const tracked=Array.from(unresolvedPreviewAttempts.values()).some(a=>a&&a.commentId===key);
            if(!tracked){heldComments.delete(key);heldAt.delete(key);}
        }
        releaseStaleAttempts(false,why);
    }
    // Lượt gửi quá cũ mà không có phản hồi: bỏ giữ để không khoá khách vĩnh viễn.
    function releaseStaleAttempts(force=false,why=''){
        let n=0;
        for(const [key,a] of Array.from(unresolvedPreviewAttempts)){
            if(a?.inflight&&!force)continue;
            if(!force&&Date.now()-(a?.clickedAt||a?.firstRequestAt||0)<CONFIG.STALE_ATTEMPT_MS)continue;
            unresolvedPreviewAttempts.delete(key);n++;
            if(a?.commentId){heldComments.delete(a.commentId);heldAt.delete(a.commentId);}
        }
        if(n)console.info('[Pancake Auto] Bỏ giữ',n,'lượt preview cũ',why?'· '+why:'· quá hạn đối soát');
        return n;
    }
    // Mọi nhánh dừng an toàn đều phải để lại dấu vết trong console.
    function previewStopped(flowId,code,msg){
        console.warn('[Pancake Auto] PREVIEW-STOP',code,'·',msg||'giữ khách để kiểm tra');
        return 'preview-pending';
    }
    function holdMessage(a){
        return a.conflict?'Có nhiều kết quả. Kiểm tra thủ công.':a.inflight?
            'Đang chờ phản hồi nền. Không gửi lại. Có kết quả, bấm F2 ở đúng comment.':
            'Chưa xác nhận được Preview. Kiểm tra lịch sử trước khi thao tác tiếp.';
    }

    let clonePreviewProof = null;
    const unresolvedPreviewAttempts = new Map();
    function previewAttemptKey(customer, itemKey) {
        return customer && itemKey ? JSON.stringify([customer.page, customer.customer, itemKey]) : '';
    }
    function apiRoute(rawUrl) {
        try {
            const url = new URL(rawUrl, location.href);
            if (url.origin !== location.origin) return null;
            const tr=url.pathname.match(/^\/api\/v1\/pages\/(\d+)\/conversations\/([^/]+)\/toggle_tag\/?$/);
            if(tr)return {kind:'tag',page:tr[1],conversation:decodeURIComponent(tr[2])};
            const m = url.pathname.match(/^\/api\/v1\/pages\/([^/]+)\/conversations\/([^/]+)\/messages\/?$/);
            if (m) return { kind: 'messages', page: decodeURIComponent(m[1]), conversation: decodeURIComponent(m[2]) };
            if (/^\/api\/v1\/conversations\/?$/.test(url.pathname)) return { kind: 'list' };
            const pageList=url.pathname.match(/^\/api\/v[12]\/pages\/(\d{5,30})\/conversations\/?$/);
            if(pageList)return {kind:'list',page:pageList[1]};
            const c = url.pathname.match(/^\/api\/v1\/conversations\/customer\/([^/]+)\/?$/);
            return c ? { kind: 'customer', customer: decodeURIComponent(c[1]) } : null;
        } catch { return null; }
    }
    function apiJson(raw) {
        try { return typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return null; }
    }
    // 2.0.34: khi chưa đọc được page/khách (DOM không lộ, store không có) thì đọc từ chính
    // request gửi preview của app. Nhận xong là mọi bước sau (preview, clone, thẻ) dùng danh tính thật.
    function adoptAttemptIdentity(attempt, page, fromId) {
        const p = identityId(page), psid = identityId(fromId);
        if (!attempt || !attempt.customer || !p || !psid) return null;
        const c = attempt.customer;
        c.page = p; c.customer = psid; delete c.anon;
        attempt.identityFrom = 'api';
        const nextKey = previewAttemptKey(c, attempt.commentId);
        if (nextKey && nextKey !== attempt.key) {
            if (unresolvedPreviewAttempts.get(attempt.key) === attempt) unresolvedPreviewAttempts.delete(attempt.key);
            attempt.key = nextKey;
            unresolvedPreviewAttempts.set(nextKey, attempt);
        }
        console.info('[Pancake Auto] Đã đọc page/khách từ API:', p + '_' + psid);
        return c;
    }
    function observePreviewRequest(route, method, body, attempt) {
        if (!route || !attempt || method !== 'POST' || route.kind !== 'messages') return null;
        const anonymous = !!attempt.customer?.anon;
        if (!anonymous && route.page !== attempt.customer.page) return null;
        let data = apiJson(body);
        try {
            if (typeof body === 'string' && !data && body.includes('=')) body = new URLSearchParams(body);
            if (body instanceof FormData || body instanceof URLSearchParams) {
                data = {};
                for (const k of ['action','from_id']) {
                    const values = body.getAll(k);
                    if (values.length !== 1 || typeof values[0] !== 'string') return null;
                    data[k] = values[0];
                }
            }
        } catch { return null; }
        if (!data || data.action !== 'private_replies') return null;
        if (anonymous) adoptAttemptIdentity(attempt, route.page, data.from_id);
        if (identityId(data.from_id)!==attempt.customer.customer){
            apiTrace(attempt,'FROM_MISMATCH');return null;
        }
        // Attribute only private replies for the active page and exact customer.
        // Multiple requests stay ambiguous; never infer success from a different POST.
        attempt.firstRequestAt ||= Date.now();
        attempt.requests++;
        attempt.inflight++;
        apiTrace(attempt,'MATCH');
        attempt.wake?.();
        return attempt;
    }
    function observePreviewResponse(attempt, ok, data) {
        if (!attempt) return;
        attempt.lastResponseAt = Date.now();
        attempt.inflight = Math.max(0, attempt.inflight - 1);
        const rawId = data?.id;
        const id = typeof rawId === 'string' ? rawId.trim() : Number.isSafeInteger(rawId) && rawId > 0 ? String(rawId) : '';
        if (ok && data?.success === true && id) {
            if (attempt.messageId && attempt.messageId !== id) {
                attempt.state = 'ambiguous';
                attempt.conflict = true;
            } else if (!attempt.conflict) {
                attempt.messageId = id;
                attempt.state = 'success';
            }
        } else if (ok && data?.success === false) {
            attempt.rejections++;
            if (!attempt.messageId && !attempt.conflict && !attempt.inflight && attempt.rejections === attempt.requests) attempt.state = 'failed';
        } else if (!attempt.messageId && !attempt.conflict) attempt.state = 'unknown';
        if (attempt.requests > 1 && !attempt.inflight && attempt.rejections !== attempt.requests) {
            attempt.conflict = true;
            attempt.state = 'ambiguous';
        }
        apiTrace(attempt,(attempt.detached?'LATE_':'')+attempt.state.toUpperCase());
        if(attempt.detached && !destroyed && !activePreviewAttempt && unresolvedPreviewAttempts.get(attempt.key)===attempt){
            const final=!attempt.conflict&&!attempt.inflight;
            notice(attempt,final&&attempt.state==='success'?'Preview trước đã có xác nhận. F2 trên đúng comment để đối soát.':
                final&&attempt.state==='failed'?'API từ chối Preview trước. F2 trên đúng comment để kiểm tra.':holdMessage(attempt),9000);
        }
        console.info('[Pancake Auto] PREVIEW-API', attempt.state, 'requests', attempt.requests,
            'inflight', attempt.inflight, 'ms', attempt.lastResponseAt - attempt.firstRequestAt);
        attempt.wake?.();
        nudgeWaiters();
    }
    function observeCloneResponse(route, ok, data, proof, started) {
        if (!proof || !ok || data?.success !== true || !proof.messageId) return;
        if (route.kind === 'customer' && route.customer === proof.customer.customer && Array.isArray(data.conversations)) {
            const inboxes = data.conversations.filter(c => c?.type === 'INBOX' && String(c.page_id) === proof.customer.page && String(c.from_id) === proof.customer.customer);
            // Chỉ dùng danh sách như tín hiệu bổ trợ: HAR có lần trả COMMENT nhưng INBOX tải được sau đó.
            if (inboxes.length) proof.listSeen = true;
        }
        if (route.kind !== 'messages' || route.page !== proof.customer.page || started < proof.verifySince) return;
        if (!Array.isArray(data.messages)||(data.conv_from?.id!=null&&identityId(data.conv_from.id)!==proof.customer.customer))return;
        if (data.messages.some(m => m && (typeof m.id === 'string' || Number.isSafeInteger(m.id)) && String(m.id) === proof.messageId && m.type === 'INBOX' && String(m.page_id) === proof.customer.page && m.is_removed !== true)) {
            proof.verified = true;
            nudgeWaiters();
        }
    }
    // Observe only native tag updates initiated by the current click. Never replay a request.
    let tagClickContext=null;
    function watchTag(route,method,body){
        const r=tagClickContext;
        if(!r || route?.kind!=='tag'||method!=='POST'||route.page!==r.page||route.conversation!==r.cid)return null;
        try{
            let d=apiJson(body);
            if(typeof body==='string'&&!d)d=new URLSearchParams(body);
            const get=k=>d?.get?d.get(k):d?.[k];
            const id=String(get('tag_id')??'');
            if(id && (id!==r.clickId || (get('value')!=null && Number(get('value'))!==1)))r.failed=true;
            return {r,id:r.clickId};
        }catch{return null}
    }
    function finishTag(ticket,ok,data){
        try{
            const {r,id}=ticket;
            const ids=Array.isArray(data?.data)?new Set(data.data.map(String)):null;
            const conflict=ids&&[...ids].some(x=>r.sales.has(x)&&x!==r.owner);
            if(!ok||data?.success!==true||(ids&&!ids.has(id))||conflict){
                r.failed=true;
                if(!r.warned&&!destroyed){
                    r.warned=true;
                    console.warn('[Chia mess] Lượt',r.flow,'cần kiểm tra phản hồi thẻ',id);
                    notice(null,'Lượt '+r.flow+' · Pancake trả lỗi hoặc thẻ không khớp. Kiểm tra lại, không tự gắn lại.',5000);
                }
            }
        }catch{}
    }

    function installPreviewApiHooks() {
        const priorFetch = window.fetch;
        if (typeof priorFetch === 'function') {
            const wrappedFetch = function(input, init) {
                const route = apiRoute(typeof input === 'string' || input instanceof URL ? String(input) : input?.url);
                const method = String(init?.method || input?.method || 'GET').toUpperCase();
                if(watchesCustomerIdentity(route,method))route.requestNo=++identitySequence;
                const monitored=watchTag(route,method,init?.body);
                const attempt = activePreviewAttempt;
                const proof = clonePreviewProof;
                const started = Date.now();
                let match = null, bodyPromise = null;
                if (route?.kind === 'messages' && method === 'POST' && attempt && (attempt.customer?.anon || route.page === attempt.customer.page)) {
                    if (init?.body != null) match = observePreviewRequest(route, method, init.body, attempt);
                    else if (init?.body == null && typeof Request !== 'undefined' && input instanceof Request) {
                        try { const copy = input.clone();
                            const body = /multipart\/form-data/i.test(copy.headers.get('content-type') || '') ? copy.formData() : copy.text();
                            bodyPromise = body.then(t => observePreviewRequest(route, method, t, attempt), () => null); } catch {}
                    }
                }
                let result;
                try { result = priorFetch.apply(this, arguments); }
                catch (e) { if (match) observePreviewResponse(match, false, null); if (bodyPromise) void bodyPromise.then(m => observePreviewResponse(m, false, null)); throw e; }
                if(monitored)Promise.resolve(result).then(res=>res.clone().json().then(data=>finishTag(monitored,res.ok,data))).catch(()=>finishTag(monitored,false,null));
                if (route && (match || bodyPromise || (method === 'GET' && proof) || watchesCustomerIdentity(route, method))) {
                    // Không trì hoãn response gốc của Pancake và không sửa body.
                    Promise.resolve(result).then(async res => {
                        let copy;
                        try { copy = res.clone(); } catch {}
                        const matched = match || (bodyPromise ? await bodyPromise : null);
                        let data = null;
                        try { if (copy) data = await copy.json(); } catch {}
                        if (watchesCustomerIdentity(route, method)) observeCustomerIdentity(route, method, res.ok, data);
                        if (matched) observePreviewResponse(matched, res.ok, data);
                        if (method === 'GET') observeCloneResponse(route, res.ok, data, proof, started);
                    }, async () => {
                        const matched = match || (bodyPromise ? await bodyPromise : null);
                        if (matched) observePreviewResponse(matched, false, null);
                    }).catch(() => {});
                }
                return result;
            };
            window.fetch = wrappedFetch;
            addCleanup(() => { if (window.fetch === wrappedFetch) window.fetch = priorFetch; });
        }
        const priorOpen = XMLHttpRequest.prototype.open, priorSend = XMLHttpRequest.prototype.send;
        const records = new WeakMap();
        const wrappedOpen = function(method, url) {
            records.set(this, { method: String(method).toUpperCase(), route: apiRoute(String(url)) });
            return priorOpen.apply(this, arguments);
        };
        const wrappedSend = function(body) {
            const meta = records.get(this), route = meta?.route, method = meta?.method;
            if (!route) return priorSend.apply(this, arguments);
            const matched = observePreviewRequest(route, method, body, activePreviewAttempt);
            const proof = method === 'GET' ? clonePreviewProof : null;
            const started = Date.now();
            const watchIdentity = watchesCustomerIdentity(route, method);
            if(watchIdentity)route.requestNo=++identitySequence;
            const monitored=watchTag(route,method,body);
            if (!matched && !proof && !watchIdentity && !monitored) return priorSend.apply(this, arguments);
            let finished = false;
            const finish = () => {
                if (finished) return;
                finished = true;
                this.removeEventListener('loadend', finish);
                let data = null;
                try { data = this.responseType === 'json' ? this.response : apiJson(this.responseText); } catch {}
                const ok = this.status >= 200 && this.status < 300;
                if(monitored)finishTag(monitored,ok,data);
                if (watchIdentity) observeCustomerIdentity(route, method, ok, data);
                if (matched) observePreviewResponse(matched, ok, data);
                if (proof) observeCloneResponse(route, ok, data, proof, started);
            };
            this.addEventListener('loadend', finish);
            try { return priorSend.apply(this, arguments); }
            catch (e) { finish(); throw e; }
        };
        XMLHttpRequest.prototype.open = wrappedOpen;
        XMLHttpRequest.prototype.send = wrappedSend;
        addCleanup(() => {
            if (XMLHttpRequest.prototype.open === wrappedOpen) XMLHttpRequest.prototype.open = priorOpen;
            if (XMLHttpRequest.prototype.send === wrappedSend) XMLHttpRequest.prototype.send = priorSend;
        });
    }
    installPreviewApiHooks();
    addCleanup(() => customerIdentityIndex.clear());

    const EXCLUDED_COLORS = [];
    const CONFIG = {
        WAIT_AFTER_CLONE_SEND_MS: 100,
        WAIT_AFTER_SELECT_MESS: 0,
        WAIT_OCCUPIED_CHECK_MS: 150,
        WAIT_AFTER_COMMENT_READY_MS: 500,
        SUGGESTION_TIMEOUT_MS: 5000,
        WAIT_AFTER_SUGGESTION_CLICK_MS: 60,
        WAIT_AFTER_COMMENT_ENTER: 200,
        WAIT_BEFORE_PREVIEW_ENTER: 300,
        MAX_TAG_RETRIES: 10,
        TAG_RETRY_DELAY_MS: 250,
        TAG_CONFIRM_WAIT_MS: 800,
        TAG_UI_WAIT_MS: 3000,
        TAG_BETWEEN_MS: 100,
        TAG_MISSING_GRACE_MS: 1200, // 2.0.29: tha cho thẻ "nháy thiếu" khi redux đồng bộ lại
        TAG_STRICT: false, // 2.0.30: false = gắn thẻ kiểu "bấm là xong" (24 + 25 + tên), không bỏ khách vì kiểm tra phụ
        TAG_API: true, // 2.0.31: gắn thẻ bằng API toggle_tag (không cần chat hiển thị, không cần xác minh DOM)
        BACKGROUND_TICK_MS: 800, // 2.0.31: nhịp quét nền (trước đây 200ms) - giảm tải khi mở nhiều cửa sổ
        OBSERVER_DEBOUNCE_MS: 120, // 2.0.31: gộp các đợt mutation của danh sách chat thành 1 lần quét
        IDLE_SCAN_MS: 3000, // 2.0.31: nhịp quét dự phòng (trước đây 2000ms)
        ELEMENT_TIMEOUT_MS: 4000,
        WAIT_NAME_MATCH_MS: 4000,
        WAIT_AFTER_PREVIEW_DISAPPEAR:2000,
        PREVIEW_SEND_TIMEOUT_MS: 15000, // vẫn dùng cho việc tìm suggestion
        PREVIEW_API_SOFT_MS: 3000,
        PREVIEW_API_MAX_MS: 12000,
        PREVIEW_MATCHED_MS: 30000, // foreground only; a captured request retains its response callback
        PREVIEW_CLOSE_WAIT_MS: 400, // 2.0.28: chờ modal tự đóng sau khi gửi (Ant fade ~300ms)
        PREVIEW_CLOSE_ROUNDS: 3, // số vòng thử đóng: icon X -> Esc -> mask
        HOLD_TTL_MS: 300000, // 2.0.28: comment bị giữ tự giải phóng sau 5 phút
        STALE_ATTEMPT_MS: 90000, // 2.0.28: lượt preview không phản hồi quá 90s thì bỏ giữ khi bật lại F1
        CLONE_PROOF_WAIT_MS: 5000,
        CLONE_PROOF_MAX_ATTEMPTS: 3,
        POLL_INTERVAL_MS: 100,
        PREVIEW_CLOSE_PATH: 'M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z',
        PREVIEW_TEXT: "/'",
        PUSH_CMT_OPEN_SETTLE_MS: 180, // Chờ comment cập nhật sau khi gửi /
        PUSH_CMT_OPEN_WAIT_MS: 6000, // Chờ preview mở, không click lại nếu modal đang hiện
        PUSH_CMT_HISTORY_WAIT_MS: 2500, // Chờ nội dung lịch sử nếu không nhận diện được bong bóng tin.
        PUSH_CMT_HISTORY_STABLE_MS: 250, // Marker phải hiển thị ổn định trước khi gửi.
        CLONE_RESCAN_DELAY_MS: 300,
        SLASH_SUGGESTION_RETRY_MS: 200,
        CLONE_MESS_FIRST_WAIT_MS: 1500,
        CLONE_RECLICK_GAP_MS: 700,
        CLONE_MESS_RETRY_WAIT_MS: 2000,
        CLONE_RELOAD_MAX_ATTEMPTS: 5, // Không tải lại vô hạn khi thiếu inbox.
        // Lọc snippet TỰ ĐỘNG — câu bot/hỏi giá size. Sửa list này độc lập với rác.
        EXCLUDED_AUTO_SNIPPETS: [
            'Giá sản phẩm là bao nhiêu?',
            'Giá sản phẩm là bao nhiêu ?',
            'Chất liệu vải sản phẩm ?',
            'Có được kiểm tra hàng không?',
            'Chất liệu sản phẩm ?',
            'Tôi có thể mua hàng không',
            'Vị trí của bạn ở đâu',
            'Bạn có thể kiểm tra giá sản phẩm được không?',
            '?',
            'Tôi muốn tư vấn về size áo',
            'shop đã nhắn tin cho mình rồi đó ạ',
            'chào chị',
        ],
        // Lọc snippet RÁC — từ khóa hàng. Sửa list này độc lập với tự động.
        EXCLUDED_JUNK_SNIPPETS: [
            'Đẹp',
            'quần',
            'quan',
            'set',
            'bộ',
            'bo',
            'dep',
            'bô',
            'váy',
            'vay',
            'sét',
            'chân váy',
            'chan vay',
            '75',
            '76',
            '77',
            '78',
            '79',
            '80',
        ],
        // Danh sách riêng của nút Bắt cmt đẩy (có thể sửa trực tiếp trên giao diện).
        PUSH_CMT_CATCH_SNIPPETS: [
            'Em chào chị ạ'
        ],
        ALLOWED_MESS_SNIPPETS: [
            'Em chào chị ạ'
        ]
    };

    const DEFAULT_PAGE_COLORS = [
        { name: 'Tiệm May Mun', rgb: 'rgb(100, 132, 172)', pageId: '764740356715221' },
        { name: 'Khánh Linh Shop', rgb: 'rgb(105, 177, 255)', pageId: '637839152744071' },
        { name: 'Ngọc Diệp Shop', rgb: 'rgb(28, 174, 103)', pageId: '769625892902516' },
        { name: 'Khánh Ly Store', rgb: 'rgb(88, 91, 134)', pageId: '881264518397934' },
        { name: 'Ngọc Huyền Shop', rgb: 'rgb(86, 161, 200)', pageId: '797813096755447' },
        { name: 'IKIKO.f', rgb: 'rgb(244, 62, 65)', pageId: '675541385634278' },
        { name: 'Huyền Nguyễn Shop', rgb: 'rgb(186, 5, 70)', pageId: '834072796450267' },
        { name: 'Yuedpao Studio', rgb: 'rgb(230, 243, 184)', pageId: '426973683841351' },
        { name: 'Vân Anh Boutique', rgb: 'rgb(63, 120, 249)', pageId: '694078980461601' },
        { name: 'Mỹ Anhh Boutique', rgb: 'rgb(8, 238, 241)', pageId: '578746295327894' },
        { name: 'Quyên Boutique', rgb: 'rgb(3, 126, 62)', pageId: '898735919982398' },
        { name: 'Ngọc Anh Clothing', rgb: 'rgb(143, 5, 98)', pageId: '689375157595846' },
        { name: 'Cẩm Nhung Clothing', rgb: 'rgb(89, 126, 247)', pageId: '866616433193901' },
        { name: "Jima's Clothing", rgb: 'rgb(160, 254, 47)', pageId: '435021089689053' },
        { name: 'Thu Trang Shop', rgb: 'rgb(159, 111, 69)', pageId: '448189508385420' },
        { name: 'Charming Boutique', rgb: 'rgb(233, 15, 243)', pageId: 'charmingboutique90' }
    ];
    const COLOR_FILTER_STORAGE_KEY = '__PANCAKE_COLOR_FILTER__';
    const COLOR_PANEL_STORAGE_KEY = '__PANCAKE_COLOR_PANEL__';

    const COMMENT_ICON_PATH = 'M232,128A104,104,0,0,1,79.12,219.82L45.07,231.17a16,16,0,0,1-20.24-20.24l11.35-34.05A104,104,0,1,1,232,128Z';
    const COMMENT_ACTION_PATH = 'M140,128a12,12,0,1,1-12-12A12,12,0,0,1,140,128ZM84,116a12,12,0,1,0,12,12A12,12,0,0,0,84,116Zm88,0a12,12,0,1,0,12,12A12,12,0,0,0,172,116Zm60,12A104,104,0,0,1,79.12,219.82L45.07,231.17a16,16,0,0,1-20.24-20.24l11.35-34.05A104,104,0,1,1,232,128Zm-16,0A88,88,0,1,0,51.81,172.06a8,8,0,0,1,.66,6.54L40,216,77.4,203.53a7.85,7.85,0,0,1,2.53-.42,8,8,0,0,1,4,1.08A88,88,0,0,0,216,128Z';
    const COMMENT_ACTION_FILLED_PREFIX = 'M128,24A104,104,0,0,0,36.18,176.88';
    const EXCLUDED_F1_COMMENT_PATH = 'M232,200a8,8,0,0,1-16,0,88.1,88.1,0,0,0-88-88H88v40a8,8,0,0,1-13.66,5.66l-48-48a8,8,0,0,1,0-11.32l48-48A8,8,0,0,1,88,56V96h40A104.11,104.11,0,0,1,232,200Z';
    const SEND_ARROW_PATH = 'M240,127.89a16,16,0,0,1-8.18,14L63.9,237.9A16.15,16.15,0,0,1,56,240a16,16,0,0,1-15-21.33l27-79.95A4,4,0,0,1,71.72,136H144a8,8,0,0,0,8-8.53,8.19,8.19,0,0,0-8.26-7.47h-72a4,4,0,0,1-3.79-2.72l-27-79.94A16,16,0,0,1,63.84,18.07l168,95.89A16,16,0,0,1,240,127.89Z';

    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const normalizeText = text => String(text || '').normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
    const normalizePath = path => String(path || '').replace(/\s+/g, '');
    const excludedAutoSnippets = (CONFIG.EXCLUDED_AUTO_SNIPPETS || []).map(normalizeText).filter(Boolean);
    const excludedJunkSnippets = (CONFIG.EXCLUDED_JUNK_SNIPPETS || []).map(normalizeText).filter(Boolean);
    const allowedMessSnippets = (CONFIG.ALLOWED_MESS_SNIPPETS || []).map(normalizeText).filter(Boolean);
    function stripSnippetNoise(text) {
        return normalizeText(text)
            .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '')
            .replace(/\[.*?\]/g, ' ')
            .replace(/[.…]+/g, ' ')
            .replace(/[?!.,;:…“”"'\u2018\u2019\u201c\u201d]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }
    function foldSnippet(text, keepStar = false) {
        const cleaned = stripSnippetNoise(text);
        const extra = keepStar ? '*' : '';
        const re = new RegExp('[^0-9a-zàáạảãăằắặẳẵâầấậẩẫèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ' + extra + ']+', 'g');
        return cleaned.replace(re, '');
    }
    function boundedEditDistance(a, b, maxDist) {
        if (a === b) return 0;
        const na = a.length, nb = b.length;
        if (Math.abs(na - nb) > maxDist) return maxDist + 1;
        if (!na) return nb;
        if (!nb) return na;
        let prev = new Array(nb + 1);
        for (let j = 0; j <= nb; j++) prev[j] = j;
        for (let i = 1; i <= na; i++) {
            const cur = new Array(nb + 1);
            cur[0] = i;
            let rowMin = cur[0];
            const ca = a.charCodeAt(i - 1);
            const from = Math.max(1, i - maxDist);
            const to = Math.min(nb, i + maxDist);
            for (let j = 1; j <= nb; j++) {
                if (j < from || j > to) { cur[j] = maxDist + 1; continue; }
                const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
                cur[j] = Math.min(cur[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
                if (cur[j] < rowMin) rowMin = cur[j];
            }
            if (rowMin > maxDist) return maxDist + 1;
            prev = cur;
        }
        return prev[nb];
    }
    function cheapFuzzyHas(hay, needle, maxDist = 2) {
        if (!needle || !hay) return false;
        if (needle.includes('*')) {
            const parts = needle.split('*').map(p => p.trim()).filter(Boolean);
            if (!parts.length) return false;
            let pos = 0;
            for (const part of parts) {
                const idx = hay.indexOf(part, pos);
                if (idx < 0) return false;
                pos = idx + part.length;
            }
            return true;
        }
        if (hay.includes(needle)) return true;
        if (needle.includes(hay) && hay.length >= needle.length - maxDist) return true;
        return boundedEditDistance(hay, needle, maxDist) <= maxDist;
    }

    function normalizeColorString(color) {
        return String(color || '').trim().toLowerCase().replace(/\s+/g, ' ').replace(/\s*,\s*/g, ', ');
    }
    function cssColorToRgb(color) {
        const value = String(color || '').trim();
        if (!value) return null;
        const tester = document.createElement('span');
        tester.style.position = 'fixed'; tester.style.left = '-99999px'; tester.style.top = '-99999px'; tester.style.pointerEvents = 'none';
        try { tester.style.color = ''; tester.style.color = value; } catch { return null; }
        if (!tester.style.color) return null;
        document.documentElement.appendChild(tester);
        const result = normalizeColorString(getComputedStyle(tester).color);
        tester.remove();
        return result;
    }
    let pageColorEntries = [];
    let enabledColorFilterCount = 0;
    let colorPanelState = { visible: false, minimized: false, expanded: false, x: null, y: null };
    const excludedColorSet = new Set();
    function rebuildExcludedColorSet() {
        excludedColorSet.clear();
        enabledColorFilterCount = 0;
        for (const e of pageColorEntries) {
            if (!e || !e.enabled) continue;
            enabledColorFilterCount++;
            const n = cssColorToRgb(e.rgb) || normalizeColorString(e.rgb);
            if (n) excludedColorSet.add(n);
        }
        for (const c of EXCLUDED_COLORS) { const n = cssColorToRgb(c); if (n) excludedColorSet.add(n); }
    }
    function getItemPageId(item) {
        if (!item) return '';
        return getCustomerIdentity(item)?.page || '';
    }
    function getConversationColors(item) {
        if (!item) return [];
        return Array.from(item.querySelectorAll('.border-fake')).map(el => normalizeColorString(getComputedStyle(el).backgroundColor)).filter(Boolean).filter(c => c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent');
    }
    function hasExcludedColor(item) {
        if (!item) return false;
        if (excludedColorSet.size === 0 && enabledColorFilterCount === 0) return false;
        const pageId = getItemPageId(item);
        if (pageId && pageColorEntries.some(e => e && e.enabled && e.pageId && e.pageId === pageId)) return true;
        return getConversationColors(item).some(c => excludedColorSet.has(c));
    }

    let waitingForMessage = false;
    let f1State = 'off';
    let isProcessing = false;
    let conversationObserver = null;
    let suggestionObserver = null;
    let cloneObserver = null;
    let tagDropdownOpenedByScript = false;
    let claimedConversation = null;
    let flowCounter = 0;
    const fallbackRows=new WeakMap();
    let fallbackSequence=0;
    const skipSnippets=new Map();
    const skippedF1Keys = new Set();
    const skippedF1KeyList = [];
    const SKIP_KEY_MAX = 400;
    function rememberSkipKey(key) {
        if (!key) return;
        if(claimedConversation&&key===getF1ItemKey(claimedConversation))skipSnippets.set(key,getSnippetText(claimedConversation).trim());
        if (skippedF1Keys.has(key)) return;
        skippedF1Keys.add(key);
        skippedF1KeyList.push(key);
        while (skippedF1KeyList.length > SKIP_KEY_MAX) {
            const old = skippedF1KeyList.shift();
            skippedF1Keys.delete(old);skipSnippets.delete(old);
        }
    }
    function clearSkipKeys() {
        skippedF1Keys.clear();skipSnippets.clear();
        skippedF1KeyList.length = 0;
    }
    const NEXT_UNREAD_PATH_PREFIX = 'M17.15917.47782';
    let cloneModeActive = false;
    let cloneProcessing = false;
    let cloneRearmMain = true;
    let cloneIgnoreFilters = false;
    let cloneSendOnly = false; // F1 Bắt cmt đẩy, nhánh khách cũ: không gắn thẻ.
    let cloneCustomer = null;
    let taggingCommitted = false;
    let abortGeneration = 0;
    let lastF3At = 0;
    let f3SendDotPending = false;
    let f1LockUntil = 0;
    const F3_DOUBLE_MS = 600;
    const SNIPPET_FILTER_KEY = '__PANCAKE_SNIPPET_FILTER__';
    const JUNK_FILTER_KEY = '__PANCAKE_JUNK_FILTER__';
    const AUTO_FILTER_KEY = '__PANCAKE_AUTO_FILTER__';
    const ONLY_AUTO_KEY = '__PANCAKE_ONLY_AUTO__';
    const SEND_WAIT_KEY = '__PANCAKE_SEND_WAIT_MS__';
    const UI_CHROME_KEY = '__PANCAKE_UI_CHROME__';
    const MESS_LIMIT_KEY = '__PANCAKE_MESS_LIMIT__';
    const MESS_COUNT_KEY = '__PANCAKE_MESS_TAGGED_COUNT__';
    const SKIP_WAIT_KEY = '__PANCAKE_SKIP_WAIT__';
    const NAME_TAG_KEY = '__PANCAKE_LITE_NAME_TAGS__';
    const NAME_TAG_INDEX_KEY = '__PANCAKE_LITE_NAME_TAG_INDEX__';
    const CATCH_GAP_KEY = '__PANCAKE_CATCH_GAP_MS__';
    const CLICK_DELAY_KEY = '__PANCAKE_CLICK_DELAY_MS__';
    const RANDOM_MODE_KEY = '__PANCAKE_RANDOM_SNIPPET__';
    const RANDOM_PCT_KEY = '__PANCAKE_RANDOM_AUTO_PCT__';
    const MANUAL_MODE_KEY = '__PANCAKE_MANUAL_MODE__';
    const CHAR_FILTER_KEY = '__PANCAKE_CHAR_FILTER__';
    const TAG_GAP_KEY = '__PANCAKE_TAG_GAP_MS__';
    const PUSH_CMT_KEY = '__PANCAKE_PUSH_CMT__';
    const PUSH_CMT_CATCH_KEY = '__PANCAKE_PUSH_CMT_CATCH__';
    const PUSH_CMT_CATCH_SNIPPETS_KEY = '__PANCAKE_PUSH_CMT_CATCH_SNIPPETS__';
    let pushCmtCatchEnabled = false;
    let pushCmtCatchSnippets = [...CONFIG.PUSH_CMT_CATCH_SNIPPETS];
    // Chặn bắt lại inbox đã chọn theo ngoại lệ đã đọc trong cùng lần tải trang.
    const attemptedPushCmtCatchKeys = new Set();
    let junkFilterEnabled = false;
    let charFilterEnabled = false;
    let autoFilterEnabled = false;
    let onlyAutoEnabled = false;
    let skipWaitEnabled = false;
    let pushCmtEnabled = false;
    // Hai công tắc độc lập. Chọn một luồng comment duy nhất cho mỗi lượt.
    const COMMENT_MODE = Object.freeze({ FULL: 'full', PUSH: 'push', HISTORY: 'history' });
    function resolveCommentMode(source, legacyPush, catchPush) {
        if (source === 'F1' && catchPush) return COMMENT_MODE.HISTORY;
        return legacyPush ? COMMENT_MODE.PUSH : COMMENT_MODE.FULL;
    }
    function isHistoryComment(attempt) { return attempt?.mode === COMMENT_MODE.HISTORY; }
    function endsAfterPreview(attempt) { return attempt.mode === COMMENT_MODE.PUSH || attempt.mode === COMMENT_MODE.HISTORY; }

    let nameTagLabel = 'T.Anh';
    let nameTagIndex = 0;
    const SALE_ACTIVE_KEY = '__PANCAKE_SALE_ACTIVE_2026__';
    let saleActive = new Set(), saleRevision = 0;
    let nameTagPanelVisible = false;
    let uiChromeHidden = true;
    let messLimit = 0;
    let messTaggedCount = 0;
    let catchGapMs = 1000;
    let sendWaitMs = 0;
    let clickDelayMs = 0;
    let tagGapMs = 0;
    let randomSnippetEnabled = false;
    let randomAutoPct = 75;
    let manualModeKind = 'off';
    // One complete sale snapshot. Session copy survives a reload in the same tab.
    const SALES_KEY='__CHIA_MESS_SALES_V27__';
    const SALES_PANEL='__CHIA_MESS_SALES_OPEN__';
    const SALES_DRAFT='__CHIA_MESS_SALES_DRAFT__';
    const BACKUP_PREFIX='__CM27_BACKUP__';
    let saleStamp=0, saleSaveState='', saleDraft='', settingsWarning='';
    function readStorage(which,key){
        try{return window[which].getItem(key)}catch{return null}
    }
    function writeStorage(which,key,value){
        try{
            const store=window[which];
            store.setItem(key,value);
            return store.getItem(key)===value;
        }catch{return false}
    }
    function preference(key){
        const raw=readStorage('localStorage',key);
        const backup=apiJson(readStorage('sessionStorage',BACKUP_PREFIX+key));
        if(backup&&typeof backup.value==='string'&&(raw===null||backup.pending&&backup.prev===raw)){
            if(writeStorage('localStorage',key,backup.value))
                writeStorage('sessionStorage',BACKUP_PREFIX+key,JSON.stringify({value:backup.value,pending:false}));
            return backup.value;
        }
        if(raw!==null&&(!backup||backup.value!==raw||backup.pending))
            writeStorage('sessionStorage',BACKUP_PREFIX+key,JSON.stringify({value:raw,pending:false}));
        return raw;
    }
    function savePreference(key,val){
        if([ONLY_AUTO_KEY,AUTO_FILTER_KEY,CHAR_FILTER_KEY,RANDOM_MODE_KEY,RANDOM_PCT_KEY,MANUAL_MODE_KEY,MESS_LIMIT_KEY,CLICK_DELAY_KEY].includes(key))savePreference('__CM27_ADVANCED__','1');
        const value=String(val), prev=readStorage('localStorage',key);
        const ok=writeStorage('localStorage',key,value);
        const tab=writeStorage('sessionStorage',BACKUP_PREFIX+key,JSON.stringify({value,pending:!ok,prev:ok?null:prev}));
        if(!ok){
            const msg=tab?'Chỉ lưu trong tab này. Trình duyệt không cho lưu lâu dài.':'Không lưu được cài đặt. Kiểm tra dung lượng và quyền lưu của trình duyệt.';
            if(settingsWarning!==msg){settingsWarning=msg;notice(null,msg,6500)}
        }
        return ok||tab;
    }
    function parseSales(raw){
        const d=apiJson(raw);
        if(d?.version!==1||!Number.isSafeInteger(d.stamp)||d.stamp<=0||
            !Array.isArray(d.list)||!Array.isArray(d.active)||!Number.isSafeInteger(d.index)||d.index<0||
            !d.list.every(x=>typeof x==='string'&&x.trim()&&!/[,;\n]/.test(x))||
            !d.active.every(x=>typeof x==='string'))return null;
        const all=new Set(d.list.map(normalizeText));
        if(all.size!==d.list.length||!d.active.every(k=>all.has(k)))return null;
        return d;
    }
    function showSaved(){
        const el=document.getElementById('pancake-sale-saved');
        if(!el)return;
        el.textContent=saleSaveState;
        el.style.color=saleSaveState.startsWith('✓')?'#067647':'#b54708';
    }
    function storeSales(list,active,index){
        const stamp=Math.max(Date.now(),saleStamp+1);
        const raw=JSON.stringify({version:1,stamp,list,active:[...active],index});
        const ok=writeStorage('localStorage',SALES_KEY,raw);
        const backup=writeStorage('sessionStorage',SALES_KEY,raw);
        if(ok||backup)saleStamp=stamp;
        saleSaveState=ok?'✓ Đã lưu tự động':backup?'⚠ Chỉ lưu được trong tab này':'⚠ Không lưu được. Kiểm tra bộ nhớ trình duyệt.';
        showSaved();
        if(!ok&&!backup)notice(null,saleSaveState,6000);
    }
    function useSales(d){
        const next=d.list.join(', '), active=new Set(d.active);
        if(next!==nameTagLabel||active.size!==saleActive.size||[...active].some(k=>!saleActive.has(k)))saleRevision++;
        nameTagLabel=next;
        saleActive=active;
        nameTagIndex=d.list.length?d.index%d.list.length:0;
        saleStamp=d.stamp;
    }
    function restoreSales(){
        const raw=readStorage('localStorage',SALES_KEY), local=parseSales(raw);
        const tab=parseSales(readStorage('sessionStorage',SALES_KEY));
        const saved=tab&&(!local||tab.stamp>local.stamp)?tab:local;
        if(saved){
            useSales(saved);
            const copy=JSON.stringify(saved);
            if(saved===local){
                writeStorage('sessionStorage',SALES_KEY,copy);
                saleSaveState='✓ Đã khôi phục danh sách và lựa chọn';
            }else{
                saleSaveState=writeStorage('localStorage',SALES_KEY,copy)?'✓ Đã khôi phục bản dự phòng':'⚠ Chỉ lưu được trong tab này';
            }
        }else{
            const legacy=readStorage('localStorage',NAME_TAG_KEY);
            if(legacy!==null)nameTagLabel=legacy;
            const list=getNameTagList();
            const active=apiJson(readStorage('localStorage',SALE_ACTIVE_KEY));
            const selected=Array.isArray(active)?new Set(active.filter(x=>typeof x==='string').map(normalizeText)):null;
            saleActive=new Set(list.map(normalizeText).filter(k=>!selected||selected.has(k)));
            const idx=Number(readStorage('localStorage',NAME_TAG_INDEX_KEY));
            nameTagIndex=list.length&&Number.isSafeInteger(idx)&&idx>=0?idx%list.length:0;
            if(raw!==null){saleSaveState='⚠ Dữ liệu hỏng, hãy kiểm tra danh sách trước khi chạy.';saleActive.clear()}
            else if(legacy!==null)storeSales(list,saleActive,nameTagIndex);
        }
        nameTagPanelVisible=preference(SALES_PANEL)==='1';
        saleDraft=preference(SALES_DRAFT)||'';
    }
    function isHoverManual() { return manualModeKind === 'manual'; }
    function isSemiManual() { return manualModeKind === 'semi'; }
    function isAnyManual() { return isHoverManual() || isSemiManual(); }
    try {
        const gap = parseInt(preference(CATCH_GAP_KEY) || '1000', 10);
        if (Number.isFinite(gap) && gap >= 0) catchGapMs = Math.min(60000, gap);
        const sw = parseInt(preference(SEND_WAIT_KEY) || '500', 10);
        if (Number.isFinite(sw) && sw >= 0) sendWaitMs = Math.min(60000, sw);
        const tg = parseInt(preference(TAG_GAP_KEY) || '0', 10);
        if (Number.isFinite(tg) && tg >= 0) tagGapMs = Math.min(60000, tg);
    } catch {}
    try {
        const legacy = preference(SNIPPET_FILTER_KEY);
        const junkSaved = preference(JUNK_FILTER_KEY);
        if (junkSaved === '0') junkFilterEnabled = false;
        else if (junkSaved === '1') junkFilterEnabled = true;
        else if (legacy === '0') junkFilterEnabled = false;
        // Older builds keep these controls hidden. Only restore explicit changes in this version.
        if(preference('__CM27_ADVANCED__')==='1'){
            onlyAutoEnabled=preference(ONLY_AUTO_KEY)==='1';
            autoFilterEnabled=!onlyAutoEnabled&&preference(AUTO_FILTER_KEY)==='1';
            charFilterEnabled=preference(CHAR_FILTER_KEY)==='1';
            randomSnippetEnabled=preference(RANDOM_MODE_KEY)==='1';
            randomAutoPct=parseRandomPctInput(preference(RANDOM_PCT_KEY));
            manualModeKind=preference(MANUAL_MODE_KEY)==='1'?'manual':'off';
            messLimit=parseMessLimitInput(preference(MESS_LIMIT_KEY));
            clickDelayMs=parseClickDelayInput(preference(CLICK_DELAY_KEY));
        }
        if (preference(UI_CHROME_KEY) === '1') uiChromeHidden = false;
        else uiChromeHidden = true;
        if (preference(SKIP_WAIT_KEY) === '1') skipWaitEnabled = true;
        if (preference(PUSH_CMT_KEY) === '1') pushCmtEnabled = true;
        if (preference(PUSH_CMT_CATCH_KEY) === '1') pushCmtCatchEnabled = true;
        try {
            const saved = JSON.parse(preference(PUSH_CMT_CATCH_SNIPPETS_KEY) || 'null');
            if (Array.isArray(saved)) pushCmtCatchSnippets = saved.filter(v => typeof v === 'string').map(v => v.trim()).filter(Boolean);
        } catch {}
    } catch {}
    restoreSales();
    class AutomationAbortError extends Error { constructor() { super('AUTOMATION_ABORTED'); this.name = 'AutomationAbortError'; } }
    function isAbortError(e) { return e instanceof AutomationAbortError; }
    function assertNotAborted(gen) { if (destroyed || gen !== abortGeneration) throw new AutomationAbortError(); }
    const waitNudgeFns = new Set();
    // ===== 2.0.31: NHIỀU CỬA SỔ =====
    // Mỗi tab gửi 1 nhịp/5s (rất nhẹ) để tab khác biết ai đang chạy cùng page.
    // Chạy 2 cửa sổ trên CÙNG một page chỉ làm chậm + dễ trùng khách, nên cảnh báo rõ.
    const TAB_ID = Math.random().toString(36).slice(2, 10);
    let tabChannel = null, tabBeatTimer = null;
    const tabPeers = new Map();
    function currentPageId(){
        try{
            const st=window.__pancakeReduxStore__?.getState?.(), c=st?.conversations, p=st?.pages;
            return identityId(c?.selectedPageId||p?.currentPageId||'');
        }catch{ return ''; }
    }
    function startTabPresence(){
        if(tabChannel||typeof BroadcastChannel==='undefined')return;
        try{ tabChannel=new BroadcastChannel('chia-mess-tabs'); }catch{ return; }
        tabChannel.onmessage=ev=>{
            const d=ev.data||{};
            if(!d||d.id===TAB_ID)return;
            if(d.type==='bye'){tabPeers.delete(d.id);return;}
            tabPeers.set(d.id,{page:String(d.page||''),at:Date.now()});
        };
        const beat=()=>{
            try{ tabChannel.postMessage({type:'hi',id:TAB_ID,page:currentPageId()}); }catch{}
            for(const [id,p] of tabPeers)if(Date.now()-p.at>15000)tabPeers.delete(id);
        };
        beat();
        tabBeatTimer=setInterval(beat,5000);
        addCleanup(()=>{
            clearInterval(tabBeatTimer);tabBeatTimer=null;
            try{ tabChannel.postMessage({type:'bye',id:TAB_ID}); }catch{}
            try{ tabChannel.close(); }catch{}
            tabChannel=null;tabPeers.clear();
        });
    }
    let samePageWarned=false;
    function warnSamePagePeers(){
        const page=currentPageId();
        if(!page)return 0;
        const peers=[...tabPeers.values()].filter(p=>p.page===page&&Date.now()-p.at<15000);
        if(peers.length&&!samePageWarned){
            samePageWarned=true;
            console.warn('[Pancake Auto] Cửa sổ khác đang chạy CÙNG page',page,'→ sẽ chậm và dễ trùng khách. Nên chia mỗi cửa sổ một page.');
            notice(null,'Có cửa sổ khác đang chạy cùng page này. Nên chia mỗi cửa sổ một page để không chậm/trùng khách.',8000);
        }
        return peers.length;
    }
    let keepAliveWorker = null;
    let keepAliveAudio = null;
    // 2.0.28: blob Worker bị CSP của pancake.vn chặn (script-src không có blob:, không có worker-src).
    // Chỉ thử MỘT lần/phiên, nhớ trạng thái để không spam lại log CSP, và có nhịp dự phòng.
    let keepAliveWorkerBlocked = false;
    let keepAliveFallbackTimer = null;
    function nudgeWaiters() {
        for (const fn of [...waitNudgeFns]) {
            try { fn(); } catch {}
        }
    }
    let lastBackgroundScan = 0;
    const bootJitter = Math.floor(Math.random() * 400); // 2.0.31: lệch pha giữa các cửa sổ, tránh quét cùng lúc
    function tickBackgroundAutomation() {
        if (destroyed) return;
        nudgeWaiters();
        if (!waitingForMessage || f1State !== 'armed' || isProcessing || claimedConversation || cloneModeActive) return;
        if (isAnyManual() && !f1HoldActive) return;
        // 2.0.31: trước đây quét mỗi 200ms/cửa sổ -> mở 4 cửa sổ là 20 lần quét DOM/giây.
        const now = Date.now();
        if (now - lastBackgroundScan < (CONFIG.BACKGROUND_TICK_MS || 800)) return;
        lastBackgroundScan = now;
        scanWaitingCandidates(getConversationItems());
    }
    function stopSilentAudio() {
        if (!keepAliveAudio) return;
        try { keepAliveAudio.osc.stop(); } catch {}
        try { keepAliveAudio.ctx.close(); } catch {}
        keepAliveAudio = null;
    }
    function ensureSilentAudio() {
        if (keepAliveAudio) return;
        try {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return;
            const ctx = new AC();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            gain.gain.value = 0.00001;
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start();
            keepAliveAudio = { ctx, osc };
        } catch (e) {
            console.warn('[Pancake Auto] Audio keep-alive lỗi:', e);
        }
    }
    function stopTabKeepAlive() {
        stopSilentAudio();
        if (keepAliveFallbackTimer) { clearInterval(keepAliveFallbackTimer); keepAliveFallbackTimer = null; }
        if (keepAliveWorker) {
            try { keepAliveWorker.terminate(); } catch {}
            keepAliveWorker = null;
        }
    }
    function startTabKeepAlive() {
        if (keepAliveWorker || keepAliveFallbackTimer) return; // chỉ một nhịp sống duy nhất
        if (!keepAliveWorkerBlocked) {
            try {
                const src = 'setInterval(function(){postMessage(1);},200);'; // nhịp đánh thức, việc quét đã được giãn ở tickBackgroundAutomation
                const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
                keepAliveWorker = new Worker(url);
                keepAliveWorker.onmessage = () => tickBackgroundAutomation();
                keepAliveWorker.onerror = () => {
                    keepAliveWorkerBlocked = true;
                    try { keepAliveWorker.terminate(); } catch {}
                    keepAliveWorker = null;
                    startTabKeepAlive();
                };
                addCleanup(() => { try { URL.revokeObjectURL(url); } catch {} });
            } catch (e) {
                // CSP report-only thì Worker vẫn chạy; CSP enforce thì vào đây.
                keepAliveWorkerBlocked = true;
                keepAliveWorker = null;
                console.info('[Pancake Auto] Worker keep-alive bị CSP chặn, dùng nhịp 1s trong trang.');
            }
        }
        if (!keepAliveWorker && !keepAliveFallbackTimer) {
            keepAliveFallbackTimer = setInterval(() => tickBackgroundAutomation(), 1000); // có throttle bên trong
        }
        addManagedEventListener(document, 'visibilitychange', () => {
            if (destroyed) return;
            if (document.hidden) {
                ensureSilentAudio();

            } else {
                stopSilentAudio();
            }
        }, false);
        if (document.hidden) ensureSilentAudio();
    }
    async function abortableSleep(ms, gen) {
        assertNotAborted(gen);
        const end = Date.now() + ms;
        while (Date.now() < end) {
            assertNotAborted(gen);
            await new Promise(resolve => {
                let done = false;
                const finish = () => {
                    if (done) return;
                    done = true;
                    waitNudgeFns.delete(nudge);
                    clearTimeout(tid);
                    resolve();
                };
                const nudge = () => { if (Date.now() >= end) finish(); };
                waitNudgeFns.add(nudge);
                const tid = setTimeout(finish, Math.min(40, Math.max(0, end - Date.now())));
            });
        }
        assertNotAborted(gen);
    }
    function persistSkipWait() {
        try { savePreference(SKIP_WAIT_KEY, skipWaitEnabled ? '1' : '0'); } catch {}
    }
    function updateSkipWaitButton() {
        if (destroyed) return;
        let btn = document.getElementById('pancake-skip-wait-btn');
        if (!btn) {
            btn = document.createElement('button');
            btn.id = 'pancake-skip-wait-btn';
            btn.type = 'button';
            Object.assign(btn.style, {
                position: 'fixed',
                top: '8px',
                left: '200px',
                zIndex: '2147483647',
                padding: '7px 12px',
                fontSize: '15px',
                lineHeight: '22px',
                fontFamily: 'system-ui, sans-serif',
                borderRadius: '4px',
                border: '1px solid rgba(0,0,0,.2)',
                cursor: 'pointer',
                boxShadow: '0 1px 3px rgba(0,0,0,.15)',
                opacity: '0.92'
            });
            const stop = e => { e.stopPropagation(); e.stopImmediatePropagation(); };
            btn.addEventListener('pointerdown', stop, true);
            btn.addEventListener('mousedown', stop, true);
            btn.addEventListener('click', e => {
                e.preventDefault();
                stop(e);
                skipWaitEnabled = !skipWaitEnabled;
                persistSkipWait();
                updateSkipWaitButton();

            }, true);
            document.body.appendChild(btn);
            addCleanup(() => { try { btn.remove(); } catch {} });
        }
        if (skipWaitEnabled) {
            btn.textContent = 'Bỏ chờ: BẬT';
            btn.title = 'Không chờ người xem. Tag như bình thường. Mess: delay 500ms rồi gửi /.. Cmt: chờ icon rồi delay 500ms rồi gửi /.';
            btn.style.background = '#fef0c7';
            btn.style.color = '#7a2e0e';
        } else {
            btn.textContent = 'Bỏ chờ: TẮT';
            btn.title = 'Bật: bỏ occupied; tag giữ tốc; mess chờ 500 rồi /.; cmt chờ icon rồi gửi ngay.';
            btn.style.background = '#eaecf0';
            btn.style.color = '#344054';
        }
        applyUiChromeVisibility();
        updateNameTagBox();
        updatePushCmtButton();
    }
    function persistPushCmt() {
        try { savePreference(PUSH_CMT_KEY, pushCmtEnabled ? '1' : '0'); } catch {}
    }
    function updatePushCmtButton() {
        if (destroyed) return;
        const btn = makeFixedToggle('pancake-push-cmt-btn', 8, () => {
            pushCmtEnabled = !pushCmtEnabled;
            persistPushCmt();
            updatePushCmtButton();

        });
        btn.style.top = '50px';
        btn.style.left = '8px';
        styleFilterToggle(btn, pushCmtEnabled, 'Đẩy mess/cmt: BẬT', 'Đẩy mess/cmt: TẮT',
            'Đẩy gốc: Cmt / rồi /\' preview, không clone; Mess chỉ 24+25 rồi /.; riêng F1 comment ưu tiên Bắt cmt đẩy nếu bật.',
            'Tắt đẩy gốc: Mess gắn 24+25+tên; F1 comment vẫn lọc mới/cũ nếu Bắt cmt đẩy bật.');
        applyUiChromeVisibility();
    }

    function updatePushCmtCatchButtons() {
        if (destroyed) return;
        const btn = makeFixedToggle('pancake-push-cmt-catch-btn', 8, () => {
            pushCmtCatchEnabled = !pushCmtCatchEnabled;
            try { savePreference(PUSH_CMT_CATCH_KEY, pushCmtCatchEnabled ? '1' : '0'); } catch {}
            updatePushCmtCatchButtons();

            rescanPushCmtCatch();
        });
        const edit = makeFixedToggle('pancake-push-cmt-catch-edit-btn', 8, () => {
            const raw = window.prompt('Danh sách snippet Bắt cmt đẩy. Ngăn cách bằng dấu |. Xóa hết để không bắt theo snippet.', pushCmtCatchSnippets.join(' | '));
            if (raw === null) return;
            const values = raw.split(/[|\n]+/).map(v => v.trim()).filter(Boolean);
            const unique = new Map();
            for (const value of values) {
                const key = normalizeText(value);
                if (!unique.has(key)) unique.set(key, value);
            }
            pushCmtCatchSnippets = [...unique.values()];
            try { savePreference(PUSH_CMT_CATCH_SNIPPETS_KEY, JSON.stringify(pushCmtCatchSnippets)); } catch {}
            updatePushCmtCatchButtons();
            rescanPushCmtCatch();
        });
        Object.assign(btn.style, { top: '92px', left: '300px', right: 'auto', bottom: 'auto' });
        Object.assign(edit.style, { top: '134px', left: '300px', right: 'auto', bottom: 'auto', background: '#eaecf0', color: '#344054' });
        styleFilterToggle(btn, pushCmtCatchEnabled, 'Bắt cmt đẩy: BẬT', 'Bắt cmt đẩy: TẮT',
            'F1 bắt cả inbox đã đọc khớp snippet; CMT khách mới: / rồi /\' preview, khách cũ: / rồi clone /. (không gắn thẻ); giữ lọc page và điều kiện chưa có thẻ cho F1 bắt inbox.',
            'Tắt cả bắt snippet đã đọc và phân loại mới/cũ F1; Đẩy mess/cmt vẫn hoạt động theo công tắc riêng.');
        edit.textContent = 'Snippet cmt đẩy (' + pushCmtCatchSnippets.length + ')';
        edit.title = 'Thêm / sửa / xóa snippet: ' + pushCmtCatchSnippets.join(' | ');
        applyUiChromeVisibility();
    }
    function rescanPushCmtCatch() {
        if (!waitingForMessage || f1State !== 'armed' || isProcessing || claimedConversation || cloneModeActive) return;
        scanWaitingCandidates(getConversationItems());
    }

    function persistNameTagLabel() {
        storeSales(getNameTagList(),saleActive,nameTagIndex);
    }
    function getNameTagList() {
        const seen = new Set();
        return nameTagLabel.split(/[,;\n]+/).map(v=>v.trim()).filter(v=>{
            const k=normalizeText(v);
            if (!k || seen.has(k)) return false;
            seen.add(k); return true;
        });
    }
    function activeSales() { return getNameTagList().filter(n=>saleActive.has(normalizeText(n))); }
    function peekNameTag() {
        const names=getNameTagList();
        for(let i=0;i<names.length;i++){
            const n=names[(nameTagIndex+i)%names.length];
            if(saleActive.has(normalizeText(n)))return n;
        }
        return '';
    }
    function commitNameTagTurn(name) {
        const newer=parseSales(readStorage('localStorage',SALES_KEY));
        if(newer&&newer.stamp>saleStamp){
            useSales(newer);
            if(nameTagPanelVisible)updateNameTagPanel();
            return;
        }
        const names=getNameTagList(), idx=names.indexOf(name);
        if(idx<0)return;
        nameTagIndex=(idx+1)%names.length;
        persistNameTagLabel();
        if(nameTagPanelVisible)updateNameTagPanel();
    }
    function saveSales(list, next) {
        nameTagLabel=list.join(', ');
        const names=getNameTagList();
        saleActive=new Set(names.map(normalizeText).filter(k=>saleActive.has(k)));
        nameTagIndex=Math.max(0,names.indexOf(next));
        saleRevision++;
        persistNameTagLabel();
        updateNameTagBox(); updateNameTagPanel();
    }
    function toggleSale(name) {
        const k=normalizeText(name), list=getNameTagList(), next=peekNameTag();
        if(saleActive.has(k))saleActive.delete(k);else saleActive.add(k);
        saveSales(list,next||name);
    }
    addManagedEventListener(window,'storage',e=>{
        if(e.key!==SALES_KEY||destroyed)return;
        const raw=readStorage('localStorage',SALES_KEY), d=parseSales(raw);
        if(!d||d.stamp<saleStamp)return;
        useSales(d);
        writeStorage('sessionStorage',SALES_KEY,raw);
        saleSaveState='✓ Đã đồng bộ từ tab khác';
        if(document.body){updateNameTagBox();if(nameTagPanelVisible)updateNameTagPanel()}
    });
    function updateNameTagPanel() {
        if (destroyed) return;
        let panel = document.getElementById('pancake-name-tag-panel');
        if (!panel) {
            panel = document.createElement('div');
            panel.id = 'pancake-name-tag-panel';
            Object.assign(panel.style, {
                position: 'fixed',
                top: '260px',
                left: '8px',
                zIndex: '2147483647',
                width: '280px',
                maxHeight: '360px',
                overflow: 'auto',
                padding: '8px',
                fontSize: '15px',
                fontFamily: 'system-ui, sans-serif',
                borderRadius: '6px',
                border: '1px solid rgba(0,0,0,.2)',
                background: '#fff',
                boxShadow: '0 2px 8px rgba(0,0,0,.18)'
            });
            const stop = e => { e.stopPropagation(); e.stopImmediatePropagation(); };
            panel.addEventListener('pointerdown', stop, true);
            panel.addEventListener('mousedown', stop, true);
            panel.addEventListener('keydown', e => e.stopPropagation());
            const title = document.createElement('div');
            title.textContent = 'Tích xanh để nhận mess mới';
            Object.assign(title.style, { fontWeight: '600', marginBottom: '4px' });
            const nextHint = document.createElement('div');
            nextHint.id = 'pancake-name-tag-next-hint';
            Object.assign(nextHint.style, { marginBottom: '6px', color: '#067647', fontWeight: '600' });
            const listEl = document.createElement('div');
            listEl.id = 'pancake-name-tag-list';
            const addRow = document.createElement('div');
            Object.assign(addRow.style, { display: 'flex', gap: '4px', marginTop: '6px' });
            const addInput = document.createElement('input');
            addInput.id = 'pancake-name-tag-add-input';
            addInput.type = 'text';
            addInput.value=saleDraft;
            addInput.addEventListener('input',()=>{
                saleDraft=addInput.value;
                savePreference(SALES_DRAFT,saleDraft);
            });
            addInput.placeholder = 'Thêm tên, cách nhau bằng dấu phẩy';
            addInput.style.minWidth = '0';
            Object.assign(addInput.style, { flex: '1', fontSize: '15px', padding: '6px 10px' });
            const addBtn = document.createElement('button');
            addBtn.type = 'button';
            addBtn.textContent = 'Thêm';
            Object.assign(addBtn.style, {
                fontSize: '15px', padding: '7px 12px', cursor: 'pointer',
                border: '1px solid rgba(0,0,0,.2)', borderRadius: '3px', background: '#d1fadf', color: '#067647'
            });
            const doAdd = () => {
                const v = String(addInput.value || '').trim();
                if (!v) return;
                saveSales([...getNameTagList(),v],peekNameTag());
                addInput.value = saleDraft = '';
                savePreference(SALES_DRAFT,'');
            };
            addBtn.addEventListener('click', e => { e.preventDefault(); doAdd(); });
            addInput.addEventListener('keydown', e => {
                if (e.key === 'Enter') { e.preventDefault(); doAdd(); }
            });
            addRow.append(addInput, addBtn);
            const status=document.createElement('div');
            status.id='pancake-sale-saved';status.setAttribute('role','status');
            status.style.cssText='font-size:12px;margin-top:6px';
            panel.append(title, nextHint, listEl, addRow,status);
            document.body.appendChild(panel);
            addCleanup(() => { try { panel.remove(); } catch {} });
        }
        const listEl = panel.querySelector('#pancake-name-tag-list');
        if (listEl) {
            listEl.replaceChildren();
            getNameTagList().forEach((name, idx) => {
                const row = document.createElement('div');
                Object.assign(row.style, { display: 'flex', gap: '4px', marginBottom: '4px', alignItems: 'center' });
                const pick=document.createElement('button');
                const on=saleActive.has(normalizeText(name));
                pick.type='button';pick.setAttribute('aria-pressed',String(on));
                pick.textContent=(on?'✓  ':'○  ')+name;
                Object.assign(pick.style,{flex:'1',minWidth:'0',overflowWrap:'anywhere',borderRadius:'6px',textAlign:'left',
                    background:on?'#067647':'#f2f4f7',color:on?'#fff':'#344054',cursor:'pointer',
                    fontWeight:'600',padding:'7px 10px',border:'1px solid '+(on?'#067647':'#d0d5dd')});
                pick.addEventListener('click',e=>{e.preventDefault();toggleSale(name)});
                const edit=document.createElement('button');
                edit.type='button';edit.textContent='Sửa';edit.style.cursor='pointer';
                edit.addEventListener('click',()=>{
                    const v=window.prompt('Tên sale trên Pancake',name)?.trim();
                    if(!v||/[,;\n]/.test(v))return;
                    const list=getNameTagList(), next=peekNameTag();
                    if(list.some((x,i)=>i!==idx&&normalizeText(x)===normalizeText(v)))return;
                    list[idx]=v;
                    if(on)saleActive.add(normalizeText(v));
                    saveSales(list,next===name?v:next);
                });
                const del = document.createElement('button');
                del.type = 'button';
                del.textContent = 'Xóa';
                Object.assign(del.style, {
                    fontSize: '15px', padding: '6px 10px', cursor: 'pointer',
                    border: '1px solid rgba(0,0,0,.2)', borderRadius: '3px', background: '#fee4e2', color: '#b42318'
                });
                del.addEventListener('click', e => {
                    e.preventDefault();
                    const list = getNameTagList();
                    if(!window.confirm('Xóa '+name+' khỏi danh sách nhận diện? Nếu chỉ nghỉ ca, bấm tên để tắt tích.'))return;
                    const next=peekNameTag();
                    list.splice(idx, 1);
                    saveSales(list,next);
                });
                row.append(pick,edit,del);
                listEl.appendChild(row);
            });
        }
        const nextHint = panel.querySelector('#pancake-name-tag-next-hint');
        if (nextHint) nextHint.textContent = peekNameTag() ? 'Lượt tiếp: ' + peekNameTag() : 'Chưa chọn sale nhận mới';
        showSaved();
        panel.style.display = (!nameTagPanelVisible || uiChromeHidden) ? 'none' : '';
        applyUiChromeVisibility();
    }
    function updateNameTagBox() {
        if (destroyed) return;
        let box = document.getElementById('pancake-name-tag-box');
        if (!box) {
            box = document.createElement('div');
            box.id = 'pancake-name-tag-box';
            Object.assign(box.style, {
                position: 'fixed',
                top: '218px',
                left: '8px',
                zIndex: '2147483647',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 12px',
                fontSize: '15px',
                lineHeight: '22px',
                fontFamily: 'system-ui, sans-serif',
                borderRadius: '4px',
                border: '1px solid rgba(0,0,0,.2)',
                background: '#fff',
                boxShadow: '0 1px 3px rgba(0,0,0,.15)',
                opacity: '0.94'
            });
            const nameBtn = document.createElement('button');
            nameBtn.id = 'pancake-name-tag-open-btn';
            nameBtn.type = 'button';
            Object.assign(nameBtn.style, {
                fontSize: '15px', padding: '6px 12px', cursor: 'pointer',
                border: '1px solid rgba(0,0,0,.2)', borderRadius: '3px'
            });
            const stop = e => { e.stopPropagation(); e.stopImmediatePropagation(); };
            box.addEventListener('pointerdown', stop, true);
            box.addEventListener('mousedown', stop, true);
            nameBtn.addEventListener('click', e => {
                e.preventDefault();
                stop(e);
                nameTagPanelVisible = !nameTagPanelVisible;
                savePreference(SALES_PANEL,nameTagPanelVisible?'1':'0');
                updateNameTagPanel();
                updateNameTagBox();
            }, true);
            box.append(nameBtn);
            document.body.appendChild(box);
            addCleanup(() => { try { box.remove(); } catch {} });
        }
        const openNameBtn = box.querySelector('#pancake-name-tag-open-btn');
        if (openNameBtn) {
            const n = getNameTagList().length;
            openNameBtn.textContent = `Thẻ tên (${activeSales().length}/${n})`;
            openNameBtn.title = 'Mở bảng thêm / xóa / sửa thẻ tên. F1/F2/F3 xoay vòng.';
            openNameBtn.style.background = nameTagPanelVisible ? '#d1fadf' : '#eaecf0';
            openNameBtn.style.color = nameTagPanelVisible ? '#067647' : '#344054';
        }
        applyUiChromeVisibility();
    }

    function updateStatusDot() {
        if (destroyed) return;
        let dot = document.getElementById('pancake-waiting-dot');
        if (!dot) {
            dot = document.createElement('div'); dot.id = 'pancake-waiting-dot';
            Object.assign(dot.style, { position: 'fixed', right: '6px', bottom: '6px', width: '16px', height: '16px', borderRadius: '50%', zIndex: '2147483647', pointerEvents: 'auto', cursor: 'pointer' });
            dot.title = 'Alt+P ẩn/hiện nút. Click chấm này cũng ẩn/hiện.';
            const stop = e => { e.stopPropagation(); e.stopImmediatePropagation(); };
            dot.addEventListener('pointerdown', e => { stop(e); e.preventDefault(); }, true);
            dot.addEventListener('click', e => {
                e.preventDefault();
                stop(e);
                toggleUiChrome();
            }, true);
            document.body.appendChild(dot);
        }
        if (cloneModeActive) { dot.style.backgroundColor = '#00d13f'; return; }
        if (waitingForMessage && f1State === 'blocked') { dot.style.backgroundColor = '#ffc400'; return; }
        if (waitingForMessage && f1State === 'armed') { dot.style.backgroundColor = '#00d13f'; return; }
        dot.style.backgroundColor = '#ff2d2d';
    }

    function persistJunkFilter() {
        try { savePreference(JUNK_FILTER_KEY, junkFilterEnabled ? '1' : '0'); } catch {}
    }
    function persistAutoFilter() {
        try { savePreference(AUTO_FILTER_KEY, autoFilterEnabled ? '1' : '0'); } catch {}
    }
    function persistOnlyAuto() {
        try { savePreference(ONLY_AUTO_KEY, onlyAutoEnabled ? '1' : '0'); } catch {}
    }
    function styleFilterToggle(btn, on, onLabel, offLabel, onTitle, offTitle) {
        if (on) {
            btn.textContent = onLabel;
            btn.title = onTitle;
            btn.style.background = '#d1fadf';
            btn.style.color = '#067647';
        } else {
            btn.textContent = offLabel;
            btn.title = offTitle;
            btn.style.background = '#eaecf0';
            btn.style.color = '#344054';
        }
    }
    function makeFixedToggle(id, leftPx, onClick) {
        let btn = document.getElementById(id);
        if (btn) return btn;
        btn = document.createElement('button');
        btn.id = id;
        btn.type = 'button';
        Object.assign(btn.style, {
            position: 'fixed',
            top: '8px',
            left: leftPx + 'px',
            zIndex: '2147483647',
            padding: '7px 12px',
            fontSize: '15px',
            lineHeight: '22px',
            fontFamily: 'system-ui, sans-serif',
            borderRadius: '4px',
            border: '1px solid rgba(0,0,0,.2)',
            cursor: 'pointer',
            boxShadow: '0 1px 3px rgba(0,0,0,.15)',
            opacity: '0.92'
        });
        const stop = e => { e.stopPropagation(); e.stopImmediatePropagation(); };
        btn.addEventListener('pointerdown', stop, true);
        btn.addEventListener('mousedown', stop, true);
        btn.addEventListener('click', e => {
            e.preventDefault();
            stop(e);
            onClick();
        }, true);
        document.body.appendChild(btn);
        addCleanup(() => { try { btn.remove(); } catch {} });
        return btn;
    }
    function persistUiChrome() {
        try { savePreference(UI_CHROME_KEY, uiChromeHidden ? '0' : '1'); } catch {}
    }
    function applyUiChromeVisibility() {
        const junkBtn = document.getElementById('pancake-junk-filter-btn');
        const autoBtn = document.getElementById('pancake-auto-filter-btn');
        const onlyAutoBtn = document.getElementById('pancake-only-auto-btn');
        const skipWaitBtn = document.getElementById('pancake-skip-wait-btn');
        const pushCmtBtn = document.getElementById('pancake-push-cmt-btn');
        const pushCmtCatchBtn = document.getElementById('pancake-push-cmt-catch-btn');
        const pushCmtCatchEditBtn = document.getElementById('pancake-push-cmt-catch-edit-btn');
        const colorBtn = document.getElementById('pancake-color-filter-toggle-btn');
        const panel = document.getElementById('pancake-color-filter-panel');
        const limitBox = document.getElementById('pancake-mess-limit-box');
        const nameTagBox = document.getElementById('pancake-name-tag-box');
        const gapBox = document.getElementById('pancake-catch-gap-box');
        const sendWaitBox = document.getElementById('pancake-send-wait-box');
        const clickDelayBox = document.getElementById('pancake-click-delay-box');
        const randomBtn = document.getElementById('pancake-random-snippet-btn');
        const randomPctBox = document.getElementById('pancake-random-pct-box');
        const manualBtn = document.getElementById('pancake-manual-mode-btn');
        const charBtn = document.getElementById('pancake-char-filter-btn');
        const tagGapBox = document.getElementById('pancake-tag-gap-box');
        const namePanel = document.getElementById('pancake-name-tag-panel');
        const hide = !!uiChromeHidden;
        if (junkBtn) junkBtn.style.display = hide ? 'none' : '';
        if (autoBtn) autoBtn.style.display = 'none';
        if (onlyAutoBtn) onlyAutoBtn.style.display = 'none';
        if (skipWaitBtn) skipWaitBtn.style.display = hide ? 'none' : '';
        if (pushCmtBtn) pushCmtBtn.style.display = hide ? 'none' : '';
        if (pushCmtCatchBtn) pushCmtCatchBtn.style.display = hide ? 'none' : '';
        if (pushCmtCatchEditBtn) pushCmtCatchEditBtn.style.display = hide ? 'none' : '';
        if (colorBtn) colorBtn.style.display = hide ? 'none' : '';
        if (limitBox) limitBox.style.display = 'none';
        if (nameTagBox) nameTagBox.style.display = hide ? 'none' : '';
        if (gapBox) gapBox.style.display = hide ? 'none' : '';
        if (sendWaitBox) sendWaitBox.style.display = hide ? 'none' : '';
        if (clickDelayBox) clickDelayBox.style.display = 'none';
        if (randomBtn) randomBtn.style.display = 'none';
        if (randomPctBox) randomPctBox.style.display = 'none';
        if (manualBtn) manualBtn.style.display = 'none';
        if (charBtn) charBtn.style.display = 'none';
        if (tagGapBox) tagGapBox.style.display = hide ? 'none' : '';
        if (namePanel) namePanel.style.display = (hide || !nameTagPanelVisible) ? 'none' : '';
        if (panel) panel.style.display = hide ? 'none' : (colorPanelState.visible ? '' : 'none');
        try {
            const leftoverRestore = document.getElementById('pancake-restore-ui-btn');
            if (leftoverRestore) leftoverRestore.remove();
        } catch {}
    }
    let lastUiToggleAt = 0;
    function toggleUiChrome() {
        const now = Date.now();
        if (now - lastUiToggleAt < 250) return;
        lastUiToggleAt = now;
        uiChromeHidden = !uiChromeHidden;
        persistUiChrome();
        applyUiChromeVisibility();

    }
    altPToggleFn = toggleUiChrome;
    function onSnippetFilterChanged(kind) {
        if (waitingForMessage && !isProcessing && !cloneModeActive) rearmF1AfterFlow('filter');

    }
    function updateJunkFilterButton() {
        if (destroyed) return;
        const btn = makeFixedToggle('pancake-junk-filter-btn', 8, () => {
            junkFilterEnabled = !junkFilterEnabled;
            persistJunkFilter();
            updateJunkFilterButton();
            onSnippetFilterChanged('rác');
        });
        styleFilterToggle(btn, junkFilterEnabled, 'Lọc câu rác: BẬT', 'Lọc câu rác: TẮT',
            'Bỏ mess/cmt câu rác (CONFIG.EXCLUDED_JUNK_SNIPPETS).',
            'Không lọc câu rác. Click để bật.');
        applyUiChromeVisibility();
    }
    function updateAutoFilterButton() {
        if (destroyed) return;
        const btn = makeFixedToggle('pancake-auto-filter-btn', 168, () => {
            autoFilterEnabled = !autoFilterEnabled;
            if (autoFilterEnabled && onlyAutoEnabled) {
                onlyAutoEnabled = false;
                persistOnlyAuto();
                updateOnlyAutoButton();
            }
            persistAutoFilter();
            updateAutoFilterButton();
            onSnippetFilterChanged('tự động');
        });
        styleFilterToggle(btn, autoFilterEnabled, 'Lọc snippet tự động: BẬT', 'Lọc snippet tự động: TẮT',
            'Bỏ mess/cmt câu hỏi tự động (CONFIG.EXCLUDED_AUTO_SNIPPETS).',
            'Không lọc snippet tự động. Click để bật.');
        applyUiChromeVisibility();
        updateOnlyAutoButton();
        updateSkipWaitButton();
        updateMessLimitBox();
    }
    function updateOnlyAutoButton() {
        if (destroyed) return;
        const btn = makeFixedToggle('pancake-only-auto-btn', 8, () => {
            onlyAutoEnabled = !onlyAutoEnabled;
            if (onlyAutoEnabled && autoFilterEnabled) {
                autoFilterEnabled = false;
                persistAutoFilter();
                updateAutoFilterButton();
            }
            persistOnlyAuto();
            updateOnlyAutoButton();
            if (waitingForMessage && !isProcessing && !cloneModeActive) rearmF1AfterFlow('filter');

        });
        btn.style.top = '36px';
        btn.style.left = '150px';
        styleFilterToggle(btn, onlyAutoEnabled, 'Chỉ bắt snippet tự động: BẬT', 'Chỉ bắt snippet tự động: TẮT',
            'Chỉ bắt mess/cmt đúng list EXCLUDED_AUTO_SNIPPETS. Tắt lọc snippet tự động.',
            'Bật: chỉ bắt câu tự động; tắt lọc snippet tự động.');
        applyUiChromeVisibility();
    }
    function persistCharFilter() {
        try { savePreference(CHAR_FILTER_KEY, charFilterEnabled ? '1' : '0'); } catch {}
    }
    function updateCharFilterButton() {
        if (destroyed) return;
        const btn = makeFixedToggle('pancake-char-filter-btn', 8, () => {
            charFilterEnabled = !charFilterEnabled;
            persistCharFilter();
            updateCharFilterButton();
            if (waitingForMessage && !isProcessing && !cloneModeActive) rearmF1AfterFlow('filter');

        });
        btn.style.top = '246px';
        btn.style.left = '8px';
        styleFilterToggle(btn, charFilterEnabled, 'Lọc kí tự: BẬT', 'Lọc kí tự: TẮT',
            'Bỏ tin chỉ gồm . .. .... ? !! hoặc kí tự vô nghĩa. Câu có chữ thì vẫn bắt (vd: shop ơi...).',
            'Tắt: vẫn bắt tin chỉ có dấu chấm / kí tự spam.');
        applyUiChromeVisibility();
    }

    function persistMessLimit() {
        try { savePreference(MESS_LIMIT_KEY, String(messLimit > 0 ? messLimit : 0)); } catch {}
    }
    function persistMessTaggedCount() {
        try { savePreference(MESS_COUNT_KEY, String(messTaggedCount > 0 ? messTaggedCount : 0)); } catch {}
    }
    function resetMessTaggedCount() {
        messTaggedCount = 0;
        persistMessTaggedCount();
        updateMessLimitBox();

    }
    function parseMessLimitInput(raw) {
        const n = parseInt(String(raw || '').trim(), 10);
        if (!Number.isFinite(n) || n <= 0) return 0;
        return Math.min(9999, n);
    }
    function hasReachedMessLimit() {
        return messLimit > 0 && messTaggedCount >= messLimit;
    }
    function noteSuccessfulMessTag(flowId) {
        messTaggedCount += 1;
        persistMessTaggedCount();
        updateMessLimitBox();

        return hasReachedMessLimit();
    }
    function stopBecauseMessLimit(flowId) {

        waitingForMessage = false;
        f1State = 'off';
        claimedConversation = null;
        clearSkipKeys();
        stopConversationObserver();
        messTaggedCount = 0;
        persistMessTaggedCount();
        updateStatusDot();
        updateMessLimitBox();
    }
    function updateMessLimitBox() {
        if (destroyed) return;
        let box = document.getElementById('pancake-mess-limit-box');
        if (!box) {
            box = document.createElement('div');
            box.id = 'pancake-mess-limit-box';
            Object.assign(box.style, {
                position: 'fixed',
                top: '64px',
                left: '8px',
                zIndex: '2147483647',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 12px',
                fontSize: '15px',
                lineHeight: '22px',
                fontFamily: 'system-ui, sans-serif',
                borderRadius: '4px',
                border: '1px solid rgba(0,0,0,.2)',
                background: '#fff',
                boxShadow: '0 1px 3px rgba(0,0,0,.15)',
                opacity: '0.94'
            });
            const label = document.createElement('span');
            label.textContent = 'Giới hạn mess:';
            const input = document.createElement('input');
            input.id = 'pancake-mess-limit-input';
            input.type = 'number';
            input.min = '0';
            input.step = '1';
            input.placeholder = '0 = ∞';
            Object.assign(input.style, { width: '72px', fontSize: '15px', padding: '5px 8px' });
            const count = document.createElement('span');
            count.id = 'pancake-mess-limit-count';
            const resetBtn = document.createElement('button');
            resetBtn.id = 'pancake-mess-limit-reset';
            resetBtn.type = 'button';
            resetBtn.textContent = 'Reset';
            resetBtn.title = 'Xóa tiến trình đã gắn tag (ESC/reload không xóa).';
            Object.assign(resetBtn.style, {
                fontSize: '15px', padding: '5px 10px', cursor: 'pointer',
                border: '1px solid rgba(0,0,0,.2)', borderRadius: '3px', background: '#fef3f2', color: '#b42318'
            });
            const stop = e => { e.stopPropagation(); e.stopImmediatePropagation(); };
            box.addEventListener('pointerdown', stop, true);
            box.addEventListener('mousedown', stop, true);
            input.addEventListener('keydown', e => e.stopPropagation(), true);
            input.addEventListener('input', () => {
                messLimit = parseMessLimitInput(input.value);
                persistMessLimit();
            });
            input.addEventListener('change', () => {
                messLimit = parseMessLimitInput(input.value);
                input.value = messLimit ? String(messLimit) : '';
                persistMessLimit();
                updateMessLimitBox();

            });
            resetBtn.addEventListener('click', e => {
                e.preventDefault();
                stop(e);
                resetMessTaggedCount();
            }, true);
            box.append(label, input, count, resetBtn);
            document.body.appendChild(box);
            addCleanup(() => { try { box.remove(); } catch {} });
        }
        const input = box.querySelector('#pancake-mess-limit-input');
        const count = box.querySelector('#pancake-mess-limit-count');
        if (input && document.activeElement !== input) input.value = messLimit ? String(messLimit) : '';
        if (count) {
            count.textContent = messLimit > 0 ? `(${messTaggedCount}/${messLimit})` : `(${messTaggedCount}/∞)`;
            count.style.color = hasReachedMessLimit() ? '#b42318' : '#475467';
        }
        applyUiChromeVisibility();
    }

    function persistCatchGap() {
        try { savePreference(CATCH_GAP_KEY, String(catchGapMs >= 0 ? catchGapMs : 1000)); } catch {}
    }
    function parseCatchGapInput(raw) {
        const n = parseInt(String(raw || '').trim(), 10);
        if (!Number.isFinite(n) || n < 0) return 1000;
        return Math.min(60000, n);
    }
    function updateCatchGapBox() {
        if (destroyed) return;
        let box = document.getElementById('pancake-catch-gap-box');
        if (!box) {
            box = document.createElement('div');
            box.id = 'pancake-catch-gap-box';
            Object.assign(box.style, {
                position: 'fixed',
                top: '92px',
                left: '8px',
                zIndex: '2147483647',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 12px',
                fontSize: '15px',
                lineHeight: '22px',
                fontFamily: 'system-ui, sans-serif',
                borderRadius: '4px',
                border: '1px solid rgba(0,0,0,.2)',
                background: '#fff',
                boxShadow: '0 1px 3px rgba(0,0,0,.15)',
                opacity: '0.94'
            });
            const label = document.createElement('span');
            label.textContent = 'Chờ:';
            const input = document.createElement('input');
            input.id = 'pancake-catch-gap-input';
            input.type = 'number';
            input.min = '0';
            input.step = '100';
            input.title = 'Auto: ms sau mỗi bắt trước khi bắt tiếp. Thủ công: khóa F1 bấy nhiêu ms sau khi nhảy thành công. 0 = không chờ/không khóa.';
            Object.assign(input.style, { width: '80px', fontSize: '15px', padding: '5px 8px' });
            const unit = document.createElement('span');
            unit.textContent = 'ms';
            const stop = e => { e.stopPropagation(); e.stopImmediatePropagation(); };
            box.addEventListener('pointerdown', stop, true);
            box.addEventListener('mousedown', stop, true);
            input.addEventListener('keydown', e => e.stopPropagation(), true);
            input.addEventListener('input', () => {
                catchGapMs = parseCatchGapInput(input.value);
                persistCatchGap();
            });
            input.addEventListener('change', () => {
                catchGapMs = parseCatchGapInput(input.value);
                input.value = String(catchGapMs);
                persistCatchGap();

            });
            box.append(label, input, unit);
            document.body.appendChild(box);
            addCleanup(() => { try { box.remove(); } catch {} });
        }
        const input = box.querySelector('#pancake-catch-gap-input');
        if (input && document.activeElement !== input) input.value = String(catchGapMs);
        applyUiChromeVisibility();
    }

    function persistSendWait() {
        try { savePreference(SEND_WAIT_KEY, String(sendWaitMs >= 0 ? sendWaitMs : 500)); } catch {}
    }
    function parseSendWaitInput(raw) {
        const n = parseInt(String(raw || '').trim(), 10);
        if (!Number.isFinite(n) || n < 0) return 500;
        return Math.min(60000, n);
    }
    function updateSendWaitBox() {
        if (destroyed) return;
        let box = document.getElementById('pancake-send-wait-box');
        if (!box) {
            box = document.createElement('div');
            box.id = 'pancake-send-wait-box';
            Object.assign(box.style, {
                position: 'fixed',
                top: '134px',
                left: '8px',
                zIndex: '2147483647',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 12px',
                fontSize: '15px',
                lineHeight: '22px',
                fontFamily: 'system-ui, sans-serif',
                borderRadius: '4px',
                border: '1px solid rgba(0,0,0,.2)',
                background: '#fff',
                boxShadow: '0 1px 3px rgba(0,0,0,.15)',
                opacity: '0.94'
            });
            const label = document.createElement('span');
            label.textContent = 'Chờ gửi / . :';
            const input = document.createElement('input');
            input.id = 'pancake-send-wait-input';
            input.type = 'number';
            input.min = '0';
            input.step = '50';
            input.title = 'Đúng hội thoại xong: chờ ms này → rồi mới check occupied. Occupied ok thì gắn tag / gửi /. ngay, không chờ thêm.';
            Object.assign(input.style, { width: '80px', fontSize: '15px', padding: '5px 8px' });
            const unit = document.createElement('span');
            unit.textContent = 'ms';
            const stop = e => { e.stopPropagation(); e.stopImmediatePropagation(); };
            box.addEventListener('pointerdown', stop, true);
            box.addEventListener('mousedown', stop, true);
            input.addEventListener('keydown', e => e.stopPropagation(), true);
            input.addEventListener('input', () => {
                sendWaitMs = parseSendWaitInput(input.value);
                persistSendWait();
            });
            input.addEventListener('change', () => {
                sendWaitMs = parseSendWaitInput(input.value);
                input.value = String(sendWaitMs);
                persistSendWait();

            });
            box.append(label, input, unit);
            document.body.appendChild(box);
            addCleanup(() => { try { box.remove(); } catch {} });
        }
        const input = box.querySelector('#pancake-send-wait-input');
        if (input && document.activeElement !== input) input.value = String(sendWaitMs);
        applyUiChromeVisibility();
    }

    function persistClickDelay() {
        try { savePreference(CLICK_DELAY_KEY, String(clickDelayMs >= 0 ? clickDelayMs : 0)); } catch {}
    }
    function parseClickDelayInput(raw) {
        const n = parseInt(String(raw || '').trim(), 10);
        if (!Number.isFinite(n) || n < 0) return 0;
        return Math.min(60000, n);
    }
    function updateClickDelayBox() {
        if (destroyed) return;
        let box = document.getElementById('pancake-click-delay-box');
        if (!box) {
            box = document.createElement('div');
            box.id = 'pancake-click-delay-box';
            Object.assign(box.style, {
                position: 'fixed',
                top: '168px',
                left: '8px',
                zIndex: '2147483647',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 12px',
                fontSize: '15px',
                lineHeight: '22px',
                fontFamily: 'system-ui, sans-serif',
                borderRadius: '4px',
                border: '1px solid rgba(0,0,0,.2)',
                background: '#fff',
                boxShadow: '0 1px 3px rgba(0,0,0,.15)',
                opacity: '0.94'
            });
            const label = document.createElement('span');
            label.textContent = 'Delay click:';
            const input = document.createElement('input');
            input.id = 'pancake-click-delay-input';
            input.type = 'number';
            input.min = '0';
            input.step = '50';
            input.title = 'Auto và thủ công: chờ ms trước khi click vào đoạn chat. 0 = click ngay.';
            Object.assign(input.style, { width: '80px', fontSize: '15px', padding: '5px 8px' });
            const unit = document.createElement('span');
            unit.textContent = 'ms';
            const stop = e => { e.stopPropagation(); e.stopImmediatePropagation(); };
            box.addEventListener('pointerdown', stop, true);
            box.addEventListener('mousedown', stop, true);
            input.addEventListener('keydown', e => e.stopPropagation(), true);
            input.addEventListener('input', () => {
                clickDelayMs = parseClickDelayInput(input.value);
                persistClickDelay();
            });
            input.addEventListener('change', () => {
                clickDelayMs = parseClickDelayInput(input.value);
                input.value = String(clickDelayMs);
                persistClickDelay();

            });
            box.append(label, input, unit);
            document.body.appendChild(box);
            addCleanup(() => { try { box.remove(); } catch {} });
        }
        const input = box.querySelector('#pancake-click-delay-input');
        if (input && document.activeElement !== input) input.value = String(clickDelayMs);
        applyUiChromeVisibility();
    }

    function persistTagGap() {
        try { savePreference(TAG_GAP_KEY, String(tagGapMs >= 0 ? tagGapMs : 100)); } catch {}
    }
    function parseTagGapInput(raw) {
        const n = parseInt(String(raw || '').trim(), 10);
        if (!Number.isFinite(n) || n < 0) return 100;
        return Math.min(60000, n);
    }
    function updateTagGapBox() {
        if (destroyed) return;
        let box = document.getElementById('pancake-tag-gap-box');
        if (!box) {
            box = document.createElement('div');
            box.id = 'pancake-tag-gap-box';
            Object.assign(box.style, {
                position: 'fixed',
                top: '176px',
                left: '8px',
                zIndex: '2147483647',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 12px',
                fontSize: '15px',
                lineHeight: '22px',
                fontFamily: 'system-ui, sans-serif',
                borderRadius: '4px',
                border: '1px solid rgba(0,0,0,.2)',
                background: '#fff',
                boxShadow: '0 1px 3px rgba(0,0,0,.15)',
                opacity: '0.94'
            });
            const label = document.createElement('span');
            label.textContent = 'Giãn gắn thẻ:';
            const input = document.createElement('input');
            input.id = 'pancake-tag-gap-input';
            input.type = 'number';
            input.min = '0';
            input.step = '50';
            input.title = 'Khoảng cách tối thiểu giữa hai lần bấm thẻ. 0 = không chờ thêm.';
            Object.assign(input.style, { width: '80px', fontSize: '15px', padding: '5px 8px' });
            const unit = document.createElement('span');
            unit.textContent = 'ms';
            const stop = e => { e.stopPropagation(); e.stopImmediatePropagation(); };
            box.addEventListener('pointerdown', stop, true);
            box.addEventListener('mousedown', stop, true);
            input.addEventListener('keydown', e => e.stopPropagation(), true);
            input.addEventListener('input', () => {
                tagGapMs = parseTagGapInput(input.value);
                persistTagGap();
            });
            input.addEventListener('change', () => {
                tagGapMs = parseTagGapInput(input.value);
                input.value = String(tagGapMs);
                persistTagGap();

            });
            box.append(label, input, unit);
            document.body.appendChild(box);
            addCleanup(() => { try { box.remove(); } catch {} });
        }
        const input = box.querySelector('#pancake-tag-gap-input');
        if (input && document.activeElement !== input) input.value = String(tagGapMs);
        applyUiChromeVisibility();
    }

    function persistRandomSnippet() {
        try { savePreference(RANDOM_MODE_KEY, randomSnippetEnabled ? '1' : '0'); } catch {}
    }
    function rollRandomSnippetMode() {
        if (!randomSnippetEnabled) return;
        const p = Math.max(0, Math.min(100, randomAutoPct));
        if (Math.random() * 100 < p) {
            autoFilterEnabled = true;
            onlyAutoEnabled = false;
        } else {
            autoFilterEnabled = false;
            onlyAutoEnabled = true;
        }
        updateAutoFilterButton();
        updateOnlyAutoButton();

    }
    function persistRandomPct() {
        try { savePreference(RANDOM_PCT_KEY, String(Math.max(0, Math.min(100, randomAutoPct)))); } catch {}
    }
    function parseRandomPctInput(raw) {
        const n = parseInt(String(raw || '').trim(), 10);
        if (!Number.isFinite(n) || n < 0) return 75;
        return Math.min(100, n);
    }
    function updateRandomPctBox() {
        if (destroyed) return;
        let box = document.getElementById('pancake-random-pct-box');
        if (!box) {
            box = document.createElement('div');
            box.id = 'pancake-random-pct-box';
            Object.assign(box.style, {
                position: 'fixed',
                top: '194px',
                left: '150px',
                zIndex: '2147483647',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 12px',
                fontSize: '15px',
                lineHeight: '22px',
                fontFamily: 'system-ui, sans-serif',
                borderRadius: '4px',
                border: '1px solid rgba(0,0,0,.2)',
                background: '#fff',
                boxShadow: '0 1px 3px rgba(0,0,0,.15)',
                opacity: '0.94'
            });
            const label = document.createElement('span');
            label.textContent = '% lọc tự động:';
            const input = document.createElement('input');
            input.id = 'pancake-random-pct-input';
            input.type = 'number';
            input.min = '0';
            input.max = '100';
            input.step = '5';
            input.title = 'Tỉ lệ chọn Lọc snippet tự động khi Random BẬT. Phần còn lại = Chỉ bắt snippet tự động. VD 75 = 75% lọc / 25% chỉ bắt.';
            Object.assign(input.style, { width: '64px', fontSize: '15px', padding: '5px 8px' });
            const unit = document.createElement('span');
            unit.textContent = '%';
            const stop = e => { e.stopPropagation(); e.stopImmediatePropagation(); };
            box.addEventListener('pointerdown', stop, true);
            box.addEventListener('mousedown', stop, true);
            input.addEventListener('keydown', e => e.stopPropagation(), true);
            input.addEventListener('input', () => {
                randomAutoPct = parseRandomPctInput(input.value);
                persistRandomPct();
            });
            input.addEventListener('change', () => {
                randomAutoPct = parseRandomPctInput(input.value);
                input.value = String(randomAutoPct);
                persistRandomPct();

            });
            box.append(label, input, unit);
            document.body.appendChild(box);
            addCleanup(() => { try { box.remove(); } catch {} });
        }
        const input = box.querySelector('#pancake-random-pct-input');
        if (input && document.activeElement !== input) input.value = String(randomAutoPct);
        applyUiChromeVisibility();
    }
    function updateRandomSnippetButton() {
        if (destroyed) return;
        const btn = makeFixedToggle('pancake-random-snippet-btn', 8, () => {
            randomSnippetEnabled = !randomSnippetEnabled;
            persistRandomSnippet();
            updateRandomSnippetButton();
            if (randomSnippetEnabled) rollRandomSnippetMode();

        });
        btn.style.top = '194px';
        btn.style.left = '8px';
        styleFilterToggle(btn, randomSnippetEnabled, 'Random snippet: BẬT', 'Random snippet: TẮT',
            'Mỗi lần bắt: theo ô % lọc tự động; phần còn lại là chỉ bắt snippet tự động.',
            'Tắt random, giữ 2 nút lọc như bạn chọn.');
        applyUiChromeVisibility();
    }
    function persistManualMode() {
        try { savePreference(MANUAL_MODE_KEY, isAnyManual() ? '1' : '0'); } catch {}
    }
    function updateManualModeButton() {
        if (destroyed) return;
        const btn = makeFixedToggle('pancake-manual-mode-btn', 8, () => {
            manualModeKind = isAnyManual() ? 'off' : 'manual';
            persistManualMode();
            updateManualModeButton();
            if (waitingForMessage && f1State === 'armed' && !isProcessing) {
                if (isAnyManual()) {
                    waitingForMessage = false;
                    f1State = 'off';
                    stopHoverRaf();
                    stopConversationObserver();
                    updateStatusDot();
                } else {
                    stopHoverRaf();
                    startConversationObserver();
                    const first = findEligibleF1Target();
                    if (first) void runTarget(first);
                }
            }

        });
        btn.style.top = '220px';
        btn.style.left = '8px';
        styleFilterToggle(btn, isAnyManual(), 'Thủ công: BẬT', 'Thủ công: TẮT',
            'F1 quét list 1 lần, nhảy vào tin khớp rồi dừng để tự thao. Spam F1 bị khóa theo ô Chờ. Tag chậm thêm 100ms.',
            'Tắt: F1 auto bắt list như bình thường.');
        applyUiChromeVisibility();
    }

    function loadColorFilterState() {
        pageColorEntries = DEFAULT_PAGE_COLORS.map(d => ({ name: d.name, rgb: normalizeColorString(d.rgb), pageId: String(d.pageId || ''), enabled: false }));
        try {
            const raw = preference(COLOR_FILTER_STORAGE_KEY);
            if (raw) {
                const saved = JSON.parse(raw);
                if (saved && Array.isArray(saved.entries)) {
                    const indexByRgb = new Map(pageColorEntries.map((e, i) => [e.rgb, i]));
                    for (const s of saved.entries) {
                        if (!s || !s.rgb) continue;
                        const rgb = normalizeColorString(s.rgb);
                        if (!rgb) continue;
                        if (indexByRgb.has(rgb)) {
                            pageColorEntries[indexByRgb.get(rgb)].enabled = !!s.enabled;
                        } else {
                            pageColorEntries.push({ name: String(s.name || `Màu ${rgb}`), rgb, pageId: String(s.pageId || ''), enabled: !!s.enabled });
                        }
                    }
                }
            }
        } catch (e) { console.warn('[Pancake Auto] Load bộ lọc màu lỗi:', e); }
        try {
            const p = JSON.parse(preference(COLOR_PANEL_STORAGE_KEY) || 'null');
            if (p && typeof p === 'object') colorPanelState = Object.assign(colorPanelState, p);
        } catch {}
        rebuildExcludedColorSet();
    }
    function persistColorFilter() {
        try { savePreference(COLOR_FILTER_STORAGE_KEY, JSON.stringify({ entries: pageColorEntries.map(e => ({ name: e.name, rgb: e.rgb, pageId: e.pageId, enabled: e.enabled })) })); } catch {}
    }
    function persistColorPanel() {
        try { savePreference(COLOR_PANEL_STORAGE_KEY, JSON.stringify(colorPanelState)); } catch {}
    }
    function ensureColorFilterStyles() {
        if (document.getElementById('pancake-color-filter-style')) return;
        const style = document.createElement('style');
        style.id = 'pancake-color-filter-style';
        style.textContent = [
            '#pancake-color-filter-panel{position:fixed;top:60px;right:12px;width:420px;max-width:96vw;background:#fff;border:1px solid rgba(0,0,0,.18);border-radius:8px;box-shadow:0 8px 28px rgba(0,0,0,.22);z-index:2147483647;font-family:system-ui,sans-serif;font-size:15px;color:#101828;display:flex;flex-direction:column;overflow:hidden;}',
            '#pancake-color-filter-panel .pcfp-header{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:10px 12px;background:#f2f4f7;border-bottom:1px solid rgba(0,0,0,.08);cursor:move;user-select:none;-webkit-user-select:none;}',
            '#pancake-color-filter-panel .pcfp-title{font-weight:600;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;}',
            '#pancake-color-filter-panel .pcfp-actions{display:flex;gap:3px;flex:none;}',
            '#pancake-color-filter-panel .pcfp-actions button,#pancake-color-filter-panel .pcfp-footer button{min-width:28px;height:28px;padding:0 10px;border:1px solid rgba(0,0,0,.18);border-radius:4px;background:#fff;cursor:pointer;font-size:14px;line-height:24px;color:#101828;}',
            '#pancake-color-filter-panel .pcfp-actions button:hover,#pancake-color-filter-panel .pcfp-footer button:hover{background:#e4e7ec;}',
            '#pancake-color-filter-panel .pcfp-body{display:flex;flex-direction:column;min-height:0;flex:1;}',
            '#pancake-color-filter-panel.pcfp-minimized{width:auto !important;}',
            '#pancake-color-filter-panel.pcfp-minimized .pcfp-body{display:none;}',
            '#pancake-color-filter-panel.pcfp-minimized .pcfp-header{border-bottom:none;}',
            '#pancake-color-filter-panel.pcfp-expanded{width:min(92vw,680px);height:min(80vh,560px);}',
            '#pancake-color-filter-panel .pcfp-hint{padding:10px 12px;background:#fffaeb;border-bottom:1px solid #fedf89;color:#7a2e0e;font-size:14px;line-height:22px;}',
            '#pancake-color-filter-panel .pcfp-list{overflow-y:auto;flex:1;min-height:60px;padding:8px 10px;}',
            '#pancake-color-filter-panel .pcfp-row{display:flex;align-items:center;gap:7px;padding:8px 10px;border-radius:5px;cursor:pointer;}',
            '#pancake-color-filter-panel .pcfp-row:hover{background:#f9fafb;}',
            '#pancake-color-filter-panel .pcfp-row input{cursor:pointer;flex:none;}',
            '#pancake-color-filter-panel .pcfp-swatch{width:32px;height:18px;border-radius:3px;border:1px solid rgba(0,0,0,.25);flex:none;}',
            '#pancake-color-filter-panel .pcfp-name{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:500;}',
            '#pancake-color-filter-panel .pcfp-rgb{color:#667085;font-size:13px;flex:none;font-family:ui-monospace,Menlo,Consolas,monospace;}',
            '#pancake-color-filter-panel .pcfp-footer{display:flex;align-items:center;gap:6px;padding:10px 12px;border-top:1px solid rgba(0,0,0,.08);background:#f9fafb;}',
            '#pancake-color-filter-panel .pcfp-count{margin-left:auto;color:#475467;font-size:14px;}'
        ].join('\n');
        document.head.appendChild(style);
        addCleanup(() => { try { style.remove(); } catch {} });
    }
    function onColorFilterToggleChanged() {
        persistColorFilter();
        rebuildExcludedColorSet();
        renderColorFilterPanel();

        if (waitingForMessage && !isProcessing && !cloneModeActive) rearmF1AfterFlow('color-filter');
        updateColorFilterToggleButton();
    }
    function scanConversationColors() {
        const known = new Set(pageColorEntries.map(e => e.rgb));
        let added = 0;
        const consider = item => {
            const pageId = getItemPageId(item);
            for (const c of getConversationColors(item)) {
                const n = normalizeColorString(c);
                if (!n || known.has(n)) continue;
                const def = DEFAULT_PAGE_COLORS.find(d => normalizeColorString(d.rgb) === n);
                pageColorEntries.push({
                    name: def ? def.name : (pageId ? `Trang ${pageId}` : 'Màu lạ'),
                    rgb: n,
                    pageId: (def && def.pageId) || pageId || '',
                    enabled: false
                });
                known.add(n);
                added++;
            }
        };
        getConversationItems().forEach(consider);
        getCloneItems().forEach(consider);
        if (added) { persistColorFilter();  }
        return added;
    }
    function renderColorFilterPanel() {
        if (destroyed) return;
        const panel = document.getElementById('pancake-color-filter-panel');
        if (!panel) return;
        const list = panel.querySelector('.pcfp-list');
        if (!list) return;
        list.innerHTML = '';
        pageColorEntries.forEach(entry => {
            const row = document.createElement('label');
            row.className = 'pcfp-row';
            row.title = `Tích để BỎ QUA bắt mess của page này\n${entry.name}\n${entry.rgb}${entry.pageId ? `\npageId: ${entry.pageId}` : ''}`;
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = !!entry.enabled;
            cb.addEventListener('change', () => {
                entry.enabled = cb.checked;
                onColorFilterToggleChanged();
            });
            const swatch = document.createElement('span');
            swatch.className = 'pcfp-swatch';
            swatch.style.backgroundColor = entry.rgb;
            const name = document.createElement('span');
            name.className = 'pcfp-name';
            name.textContent = entry.name;
            const rgb = document.createElement('span');
            rgb.className = 'pcfp-rgb';
            rgb.textContent = entry.rgb;
            row.append(cb, swatch, name, rgb);
            list.appendChild(row);
        });
        const count = panel.querySelector('.pcfp-count');
        if (count) count.textContent = `Bỏ qua: ${enabledColorFilterCount}/${pageColorEntries.length}`;
    }
    function applyColorPanelState() {
        const panel = document.getElementById('pancake-color-filter-panel');
        if (!panel) return;
        panel.classList.toggle('pcfp-minimized', !!colorPanelState.minimized);
        panel.classList.toggle('pcfp-expanded', !!colorPanelState.expanded && !colorPanelState.minimized);
        if (typeof colorPanelState.x === 'number' && typeof colorPanelState.y === 'number') {
            panel.style.left = colorPanelState.x + 'px';
            panel.style.top = colorPanelState.y + 'px';
            panel.style.right = 'auto';
            panel.style.bottom = 'auto';
        }
        panel.style.display = (uiChromeHidden || !colorPanelState.visible) ? 'none' : '';
    }
    function createColorFilterPanel() {
        ensureColorFilterStyles();
        let panel = document.getElementById('pancake-color-filter-panel');
        if (panel) return panel;
        panel = document.createElement('div');
        panel.id = 'pancake-color-filter-panel';
        panel.innerHTML =
            '<div class="pcfp-header">' +
            '<span class="pcfp-title">Bảng lọc màu RGB theo page</span>' +
            '<span class="pcfp-actions">' +
            '<button type="button" data-act="scan" title="Quét màu mới trong danh sách hội thoại">↻ Quét</button>' +
            '<button type="button" data-act="expand" title="Phóng to / thu nhỏ khung">⛶</button>' +
            '<button type="button" data-act="minimize" title="Thu nhỏ">–</button>' +
            '<button type="button" data-act="close" title="Đóng bảng">✕</button>' +
            '</span>' +
            '</div>' +
            '<div class="pcfp-body">' +
            '<div class="pcfp-hint">Tích vào page → script sẽ <b>BỎ QUA</b> bắt MESS/COMMENT của page đó (F1 và clone). Bỏ tích = bắt lại bình thường.</div>' +
            '<div class="pcfp-list"></div>' +
            '<div class="pcfp-footer">' +
            '<button type="button" data-act="check-all">Chọn tất cả</button>' +
            '<button type="button" data-act="uncheck-all">Bỏ chọn</button>' +
            '<span class="pcfp-count"></span>' +
            '</div>' +
            '</div>';
        document.body.appendChild(panel);
        addCleanup(() => { try { panel.remove(); } catch {} });

        const header = panel.querySelector('.pcfp-header');
        let dragging = false, moved = false, offsetX = 0, offsetY = 0;
        header.addEventListener('pointerdown', e => {
            if (e.target.closest('button')) return;
            dragging = true; moved = false;
            const rect = panel.getBoundingClientRect();
            offsetX = e.clientX - rect.left;
            offsetY = e.clientY - rect.top;
            try { header.setPointerCapture(e.pointerId); } catch {}
        });
        header.addEventListener('pointermove', e => {
            if (!dragging) return;
            const nx = e.clientX - offsetX;
            const ny = e.clientY - offsetY;
            if (Math.abs(nx - parseFloat(panel.style.left || 0)) > 2 || Math.abs(ny - parseFloat(panel.style.top || 0)) > 2) moved = true;
            const x = Math.max(0, Math.min(nx, window.innerWidth - panel.offsetWidth));
            const y = Math.max(0, Math.min(ny, window.innerHeight - 32));
            panel.style.left = x + 'px';
            panel.style.top = y + 'px';
            panel.style.right = 'auto';
            panel.style.bottom = 'auto';
        });
        header.addEventListener('pointerup', e => {
            if (!dragging) return;
            dragging = false;
            try { header.releasePointerCapture(e.pointerId); } catch {}
            const x = parseFloat(panel.style.left);
            const y = parseFloat(panel.style.top);
            if (!Number.isNaN(x) && !Number.isNaN(y)) { colorPanelState.x = x; colorPanelState.y = y; persistColorPanel(); }
        });
        header.addEventListener('pointercancel', () => { dragging = false; });
        header.addEventListener('click', e => {
            if (e.target.closest('button')) return;
            if (moved) { moved = false; return; }
            colorPanelState.minimized = !colorPanelState.minimized;
            persistColorPanel();
            applyColorPanelState();
        });

        panel.addEventListener('click', e => {
            const btn = e.target.closest('button[data-act]');
            if (!btn) return;
            e.preventDefault();
            e.stopPropagation();
            const act = btn.getAttribute('data-act');
            if (act === 'close') {
                colorPanelState.visible = false;
                persistColorPanel();
                applyColorPanelState();
                updateColorFilterToggleButton();
                return;
            }
            if (act === 'minimize') {
                colorPanelState.minimized = true;
                persistColorPanel();
                applyColorPanelState();
                return;
            }
            if (act === 'expand') {
                colorPanelState.minimized = false;
                colorPanelState.expanded = !colorPanelState.expanded;
                persistColorPanel();
                applyColorPanelState();
                return;
            }
            if (act === 'scan') { scanConversationColors(); renderColorFilterPanel(); return; }
            if (act === 'check-all') {
                pageColorEntries.forEach(e2 => { e2.enabled = true; });
                onColorFilterToggleChanged();
                return;
            }
            if (act === 'uncheck-all') {
                pageColorEntries.forEach(e2 => { e2.enabled = false; });
                onColorFilterToggleChanged();
            }
        });
        return panel;
    }
    function updateColorFilterPanel() {
        if (destroyed) return;
        createColorFilterPanel();
        applyColorPanelState();
        renderColorFilterPanel();
    }
    function updateColorFilterToggleButton() {
        if (destroyed) return;
        let btn = document.getElementById('pancake-color-filter-toggle-btn');
        if (!btn) {
            btn = document.createElement('button');
            btn.id = 'pancake-color-filter-toggle-btn';
            btn.type = 'button';
            Object.assign(btn.style, {
                position: 'fixed',
                top: '50px',
                left: '200px',
                zIndex: '2147483647',
                padding: '7px 12px',
                fontSize: '15px',
                lineHeight: '22px',
                fontFamily: 'system-ui, sans-serif',
                borderRadius: '4px',
                border: '1px solid rgba(0,0,0,.2)',
                cursor: 'pointer',
                boxShadow: '0 1px 3px rgba(0,0,0,.15)',
                opacity: '0.92'
            });
            const stop = e => { e.stopPropagation(); e.stopImmediatePropagation(); };
            btn.addEventListener('pointerdown', stop, true);
            btn.addEventListener('mousedown', stop, true);
            btn.addEventListener('click', e => {
                e.preventDefault();
                stop(e);
                colorPanelState.visible = !colorPanelState.visible;
                if (colorPanelState.visible) scanConversationColors();
                persistColorPanel();
                updateColorFilterPanel();
                updateColorFilterToggleButton();
            }, true);
            document.body.appendChild(btn);
            addCleanup(() => { try { btn.remove(); } catch {} });
        }
        const enabled = enabledColorFilterCount;
        if (colorPanelState.visible) {
            btn.textContent = `Lọc page: ${enabled} đang bỏ qua`;
            btn.title = 'Đang hiện bảng lọc page. Click để đóng bảng.';
            btn.style.background = enabled > 0 ? '#d1fadf' : '#fef0c7';
            btn.style.color = enabled > 0 ? '#067647' : '#7a2e0e';
        } else {
            btn.textContent = enabled > 0 ? `Lọc page: ${enabled} bỏ qua` : 'Lọc page';
            btn.title = 'Mở bảng lọc page (tích page để bỏ qua bắt).';
            btn.style.background = enabled > 0 ? '#fef0c7' : '#eaecf0';
            btn.style.color = enabled > 0 ? '#7a2e0e' : '#344054';
        }
        applyUiChromeVisibility();
    }

    function isElementVisible(el) {
        if (!el || !el.isConnected) return false;
        const style = getComputedStyle(el);
        return style.display !== 'none' && style.visibility !== 'hidden' && !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    }

    // OPTIMIZED waitFor: MutationObserver thay vì polling 100ms (hiệu năng)
    async function waitFor(finder, timeout = CONFIG.ELEMENT_TIMEOUT_MS, gen = null) {
        const deadline = Date.now() + timeout;
        const imm = finder(); if (imm) return imm;
        return new Promise((resolve,reject) => {
            let finished = false, timer = null, observer = null, poll = null;
            const scan = () => {
                if (destroyed) { done(null); return; }
                if (gen !== null && gen !== abortGeneration) { done(null); return; }
                if (Date.now() >= deadline) { done(null); return; }
                try{const r=finder();if(r)done(r)}catch(e){done(null,e)}
            };
            const done = (val,error) => {
                if (finished) return;
                finished = true;
                waitNudgeFns.delete(scan);
                if (timer) clearTimeout(timer);
                if (observer) observer.disconnect();
                if (poll) clearInterval(poll);
                if(error)reject(error);else resolve(val);
            };
            waitNudgeFns.add(scan);
            observer = new MutationObserver(scan);
            observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'id', 'src', 'd'] });
            poll = setInterval(scan, CONFIG.POLL_INTERVAL_MS);
            timer = setTimeout(() => done(null), timeout);
        });
    }

    function triggerElementAction(el) {
        if (destroyed || !el || !el.isConnected) return false;
        try { el.click(); return true; } catch (e) { console.error('[Pancake Auto] click lỗi:', e); return false; }
    }

    // ===== PHONE BOOKMARK (2.0.4) =====
    const PHONE_ICON_SELECTOR = '.tag-wrap img[src$="phone-green.svg"]';
    const PHONE_INFO_SELECTOR = '#conversation-info-container button[aria-label="Thông tin hội thoại"]';
    const PHONE_BOOKMARK_SELECTOR = '#conversation-info-container .conversation-info-drawer.ant-drawer-open .info-actions-row .dynamic-overflow-list > .dynamic-overflow-list__item > .info-action-btn';
    const PHONE_INFO_OFF = 'M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm0,192a88,88,0,1,1,88-88A88.1,88.1,0,0,1,128,216Zm12-88a12,12,0,1,1-12-12A12,12,0,0,1,140,128Zm0-44a12,12,0,1,1-12-12A12,12,0,0,1,140,84Zm0,88a12,12,0,1,1-12-12A12,12,0,0,1,140,172Z';
    const PHONE_INFO_ON = 'M232,128A104,104,0,1,0,128,232,104.13,104.13,0,0,0,232,128ZM116,84a12,12,0,1,1,12,12A12,12,0,0,1,116,84Zm0,44a12,12,0,1,1,12,12A12,12,0,0,1,116,128Zm0,44a12,12,0,1,1,12,12A12,12,0,0,1,116,172Z';
    const PHONE_BOOKMARK_OFF = 'M184,32H72A16,16,0,0,0,56,48V224a8,8,0,0,0,12.24,6.78L128,193.43l59.77,37.35A8,8,0,0,0,200,224V48A16,16,0,0,0,184,32Zm0,177.57-51.77-32.35a8,8,0,0,0-8.48,0L72,209.57V48H184Z';
    const PHONE_BOOKMARK_ON = 'M184,32H72A16,16,0,0,0,56,48V224a8,8,0,0,0,12.24,6.78L128,193.43l59.77,37.35A8,8,0,0,0,200,224V48A16,16,0,0,0,184,32Z';
    const PHONE_SELECTED_SELECTOR = '.selected, .active, .is-selected, [aria-selected="true"]';
    function hasPhoneIcon(item) {
        // 2.0.32: getSelectedPhoneTarget có thể trả về target (không phải element) khi xác minh bằng store.
        if (!item || typeof item.querySelector !== 'function') return false;
        // 2.0.35: ảnh SĐT có thể nằm ngoài .tag-wrap -> nhận rộng hơn để không bỏ sót con có SĐT.
        return !!(item.querySelector(PHONE_ICON_SELECTOR) || item.querySelector('img[src*="phone-green"]'));
    }
    // 2.0.32: dòng chat có thể không lộ danh tính (avatar lạ / không có customer-avatar-<psid>).
    // Không bỏ comment vì chuyện đó: lấy page+khách từ store, rồi URL, rồi khoá dòng.
    function identityFallback(item) {
        const st = storeConversation();
        if (st && st.page && st.psid) return { page: st.page, customer: st.psid, type: st.type || '', from: 'store', space: 'psid' };
        try {
            const m = String(location.href).match(/(?:^|[^0-9])(\d{5,30})_(\d{5,30})(?:[^0-9]|$)/);
            if (m) return { page: m[1], customer: m[2], type: '', from: 'url', space: 'cid' };
        } catch {}
        const key = getIdentityRowKey(item);
        if (key && /^\d{5,30}_\d{5,30}$/.test(key)) {
            const [a, b] = key.split('_');
            return { page: a, customer: b, type: '', from: 'rowKey', space: 'cid' };
        }
        return null;
    }
    // 2.0.34: không đọc được danh tính vẫn phải chạy đủ quy trình -> dùng khoá sổ sách nội bộ.
    let anonIdentitySeq = 0;
    function bookkeepingCustomer(item, target) {
        const c = target?.customer;
        if (c && !c.anon && identityId(c.page) && identityId(c.customer)) return c;
        const late = identityFallback(item);
        if (late) return { page: late.page, customer: late.customer };
        const key = getIdentityRowKey(item) || (item ? getF1ItemKey(item) : '') || ('anon-' + (++anonIdentitySeq));
        return { page: 'anon', customer: String(key), anon: true };
    }
    function snapshotPhoneTarget(item) {
        if (!item) return null;
        const pair = rowCustomer(item);
        const ident = pair || identityFallback(item);
        const rowType = getIdentityRowType(item);
        const storeType = String(ident?.type || '').toUpperCase();
        return {
            phoneTarget: true,
            key: getIdentityRowKey(item),
            name: getListConversationName(item),
            customer: ident ? { page: ident.page, customer: ident.customer, space: pair ? 'psid' : (ident.space || 'psid') } : null,
            isComment: rowType === 'COMMENT' || (!rowType && storeType === 'COMMENT'),
            hadPhone: hasPhoneIcon(item),
            rowItem: item, // 2.0.35: bằng chứng "đang mở đúng dòng" khi không đọc được store
            identityFrom: pair ? 'row' : (ident?.from || 'none')
        };
    }
    function getSelectedPhoneTarget(expected) {
        // 2.0.32: store trước (không cần dòng chat hiển thị); DOM chỉ dùng khi không có store.
        // 2.0.34: chưa đọc được danh tính -> trả target để luồng đi tiếp (không chặn).
        if(String(customerStatus(expected,!!expected?.isComment)).endsWith('CONFLICT'))return null;
        if(targetChatState(expected)==='other')return null; // 2.0.35: đang mở con khác -> đừng ghim/gửi
        const customer=expected?.customer;
        if(!customer||customer.anon||!identityId(customer.page)||!identityId(customer.customer))return expected||true;
        const byStore=storeMatchesCustomer(customer);
        if(byStore===true)return expected?.rowItem||getConversationItems().find(row=>row.matches(PHONE_SELECTED_SELECTOR))||expected||true;
        if(byStore===null)return expected||true;
        return getConversationItems().find(row=>row.matches(PHONE_SELECTED_SELECTOR))||null;
    }
    function phoneButtonState(button, offPath, onPath) {
        if (!button || !isElementVisible(button) || button.closest('[aria-hidden="true"], .dynamic-overflow-list__measure, .dynamic-overflow-list__measure-item')) return null;
        const paths = Array.from(button.querySelectorAll('svg path')).map(p => normalizePath(p.getAttribute('d')));
        if (paths.includes(normalizePath(onPath))) return { button, on: true };
        if (paths.includes(normalizePath(offPath))) return { button, on: false };
        return null;
    }
    // 2.0.35: ghim (bookmark) là thao tác trên hội thoại ĐANG MỞ. Phải chắc đúng hội thoại,
    // nếu không sẽ ghim nhầm con khác. Store là nguồn chính; khi store mù thì dùng chính dòng đã bấm.
    function targetChatState(expected) {
        const customer = expected?.customer || null;
        const st = storeConversation();
        const cid = String(st?.rawCid || '').replace(/__\d+$/, '');
        const key = String(expected?.key || '').replace(/__\d+$/, '');
        // (1) cùng thang cid: khoá dòng (id hội thoại) vs selectedId
        const keyMatch = (cid && key) ? (cid === key || cid.startsWith(key + '_') || key.startsWith(cid + '_')) : null;
        // (2) theo khách: chỉ so trong cùng thang id (xem storeMatchesCustomer)
        const byCustomer = storeMatchesCustomer(customer);
        if (byCustomer === true || keyMatch === true) return 'open';
        if (byCustomer === false) return 'other';
        // (3) dòng đang chọn trong danh sách là bằng chứng cuối
        const row = expected?.rowItem;
        if (row && row.isConnected) {
            const selected = [...getConversationItems(), ...getCloneItems()].filter(r => r.matches(PHONE_SELECTED_SELECTOR));
            if (selected.length) return selected.includes(row) ? 'open' : 'other';
        }
        if (customer && !customer.anon && keyMatch === false) return 'other';
        return 'unknown';
    }
    function getPhoneInfoState() {
        return phoneButtonState(document.querySelector(PHONE_INFO_SELECTOR), PHONE_INFO_OFF, PHONE_INFO_ON);
    }
    function getPhoneBookmarkState() {
        const matches = Array.from(document.querySelectorAll(PHONE_BOOKMARK_SELECTOR))
            .map(b => phoneButtonState(b, PHONE_BOOKMARK_OFF, PHONE_BOOKMARK_ON)).filter(Boolean);
        return matches.length === 1 ? matches[0] : null;
    }
    // ===== 2.0.37: GHIM PHẢI VÀO ĐÚNG DÒNG =====
    // Khung "Thông tin hội thoại" (antd drawer) giữ lại nội dung của hội thoại TRƯỚC trong lúc
    // tải hội thoại mới -> bấm bookmark ngay là ghim con cũ. Phải đối chiếu avatar của drawer
    // với avatar của chính dòng cần ghim, và xác nhận lại trên dòng sau khi bấm.
    function avatarPsidOf(root) {
        if (!root || typeof root.querySelectorAll !== 'function') return '';
        for (const img of root.querySelectorAll('img[class*="customer-avatar-"], img[src*="/avatar/"]')) {
            const cls = String(img.getAttribute('class') || '').match(/customer-avatar-(\d+)/);
            if (cls && identityId(cls[1])) return cls[1];
            const src = String(img.getAttribute('src') || '').match(/\/avatar\/(\d+)/);
            if (src && identityId(src[1])) return src[1];
        }
        return '';
    }
    function phoneTargetRow(expected) {
        const row = expected?.rowItem;
        if (row && row.isConnected) return row;
        const sel = [...getConversationItems(), ...getCloneItems()].filter(r => r.matches(PHONE_SELECTED_SELECTOR));
        return sel.length === 1 ? sel[0] : null;
    }
    function rowLooksPinned(row) {
        if (!row || !row.isConnected) return false;
        if (row.classList && row.classList.contains('is-pinned')) return true;
        return !!row.querySelector('img.pinned-icon');
    }
    function openInfoDrawer() {
        return document.querySelector('#conversation-info-container .conversation-info-drawer.ant-drawer-open');
    }
    function infoDrawerShowsTarget(expected) {
        const drawer = openInfoDrawer();
        if (!drawer) return false;
        const row = phoneTargetRow(expected);
        const want = avatarPsidOf(row);
        if (want) {
            const got = avatarPsidOf(drawer);
            if (got) return got === want;   // so bằng PSID avatar (cùng thang id)
        }
        // Không có avatar để so -> so tên khách của dòng với nội dung drawer.
        const name = getListConversationName(row) || normalizeText(expected?.name || '');
        if (!name) return true;             // không có gì để so -> không chặn
        const txt = normalizeText(drawer.textContent || '');
        if (!txt) return true;
        return txt.includes(name);
    }
    // 2.0.37: chỉ lấy nút bookmark TRONG đúng khung vừa xác minh (không quét toàn trang).
    function getPhoneBookmarkStateIn(drawer) {
        if (!drawer) return null;
        const matches = Array.from(drawer.querySelectorAll('.info-actions-row .dynamic-overflow-list > .dynamic-overflow-list__item > .info-action-btn'))
            .map(b => phoneButtonState(b, PHONE_BOOKMARK_OFF, PHONE_BOOKMARK_ON)).filter(Boolean);
        return matches.length === 1 ? matches[0] : null;
    }
    async function ensurePhoneBookmark(expected, flowId, gen) {
        const selectionMatches = () => expected?.cloneKey ? cloneSelectionMatches(expected) : !!getSelectedPhoneTarget(expected);
        const check = () => {
            if (gen !== null) assertNotAborted(gen);
            if (destroyed) throw new Error('PHONE: script đã dừng.');
            if (targetChatState(expected) === 'other')
                throw new Error('PHONE: hội thoại đang mở không phải khách cần ghim ('
                    + (expected?.customer ? expected.customer.page + '_' + expected.customer.customer : '?')
                    + ') -> không click bookmark.');
            if (!selectionMatches()) throw new Error('PHONE: hội thoại đã đổi, không click bookmark.');
        };
        const waitState = async finder => {
            const value = await waitFor(() => selectionMatches() ? finder() : null, CONFIG.ELEMENT_TIMEOUT_MS, gen);
            check();
            return value;
        };
        check();
        const targetRow = phoneTargetRow(expected);
        if (rowLooksPinned(targetRow)) return true; // 2.0.37: dòng đã ghim -> xong, không click nữa
        let info = await waitState(getPhoneInfoState);
        if (!info) throw new Error('PHONE: không thấy nút Thông tin hội thoại có SVG hợp lệ.');
        if (info.on) {
            // 2.0.35: drawer có thể còn là nội dung của hội thoại TRƯỚC -> đóng rồi mở lại
            // để chắc chắn đang thao tác trên đúng hội thoại (tránh ghim nhầm con khác).
            check();
            if (!nativeTagClick(info.button)) throw new Error('PHONE: không đóng được thông tin hội thoại cũ.');
            const closed = await waitFor(() => {
                const st = getPhoneInfoState();
                return (!openInfoDrawer() || (st && !st.on)) ? true : null;
            }, 1500, gen);
            if (!closed) throw new Error('PHONE: không đóng được khung thông tin cũ để mở lại.');
            info = await waitState(getPhoneInfoState);
            if (!info) throw new Error('PHONE: nút thông tin đã thay đổi.');
        }
        if (!info.on) {
            check();
            info = getPhoneInfoState();
            if (!info) throw new Error('PHONE: nút thông tin đã thay đổi.');
            if (!info.on && !nativeTagClick(info.button)) throw new Error('PHONE: không mở được thông tin hội thoại.');
            info = await waitState(() => { const st = getPhoneInfoState(); return st?.on ? st : null; });
            if (!info) throw new Error('PHONE: nút thông tin chưa chuyển sang SVG bật.');
        }
        // 2.0.37: drawer phải là của ĐÚNG khách trong dòng cần ghim.
        const drawerOk = await waitFor(() => infoDrawerShowsTarget(expected) ? true : null, 2500, gen);
        if (!drawerOk) {
            throw new Error('PHONE: khung thông tin chưa phải khách của dòng cần ghim (dòng='
                + (avatarPsidOf(targetRow) || '?') + ' · drawer=' + (avatarPsidOf(openInfoDrawer()) || '?')
                + ') -> không click.');
        }
        let mark = await waitState(() => getPhoneBookmarkStateIn(openInfoDrawer()));
        if (!mark) throw new Error('PHONE: không thấy duy nhất một nút bookmark thật trong khung thông tin.');
        check();
        mark = getPhoneBookmarkStateIn(openInfoDrawer());
        if (!mark) throw new Error('PHONE: nút bookmark đã thay đổi.');
        if (mark.on) {

            return true;
        }
        console.info('[Pancake Auto] PHONE · ghim', expected?.key || '-',
            '· dòng=' + (avatarPsidOf(targetRow) || '?'), '· drawer=' + (avatarPsidOf(openInfoDrawer()) || '?'));
        // Chỉ một click native. Không retry click toggle mù khi UI/API phản hồi chậm.
        if (!nativeTagClick(mark.button)) throw new Error('PHONE: không click được bookmark.');
        const confirmed = await waitState(() => { const st = getPhoneBookmarkStateIn(openInfoDrawer()); return st?.on ? st : null; });
        if (!confirmed) throw new Error('PHONE: đã click nhưng chưa xác nhận SVG bookmark bật; không click lại.');
        // 2.0.37: xác nhận trên chính DÒNG (drawer có thể đã bật nhầm con khác).
        const pinned = await waitFor(() => rowLooksPinned(targetRow) ? true : null, 1500, gen);
        if (!pinned) {
            const pinnedNow = [...getConversationItems(), ...getCloneItems()].filter(rowLooksPinned)
                .map(r => getIdentityRowKey(r) || getListConversationName(r)).slice(0, 5);
            console.warn('[Pancake Auto] PHONE · drawer báo đã ghim nhưng dòng chưa hiện dấu ghim, kiểm tra lại:',
                expected?.key || (expected?.customer && expected.customer.page + '_' + expected.customer.customer),
                '· các dòng đang có dấu ghim:', pinnedNow);
        }

        return true;
    }
    async function tryPhoneBookmark(expected, flowId, gen) {
        try { return await ensurePhoneBookmark(expected, flowId, gen); }
        catch (e) {
            if (isAbortError(e)) throw e;
            console.warn(`[Pancake Auto] Flow ${flowId}: PHONE bookmark chưa hoàn tất: ${e.message}`,
                '· đích=', expected?.customer ? (expected.customer.page + '_' + expected.customer.customer) : '?',
                '· trạng thái=', targetChatState(expected));
            return false;
        }
    }
    async function bookmarkAfterPhoneSend(expected, flowId, gen) {
        const state = () => targetChatState(expected);
        const matches = () => state() !== 'other' &&
            (expected?.cloneKey ? cloneSelectionMatches(expected) : !!getSelectedPhoneTarget(expected));
        // 2.0.35: trước đây bắt buộc thấy ô nhập trống mới ghim -> con có SĐT hay bị bỏ qua.
        // Ô nhập trống chỉ là dấu hiệu phụ; đang đúng hội thoại thì vẫn ghim.
        const ready = await waitFor(() => matches() &&
            (!getComposer() || !String(getEditorText(getComposer()) || '').trim()), 4000, gen);
        if (gen !== null) assertNotAborted(gen);
        if (!ready) {
            if (state() === 'other')
                console.warn(`[Pancake Auto] Flow ${flowId}: đã chuyển sang hội thoại khác -> KHÔNG ghim (tránh ghim nhầm con khác).`);
            else
                console.warn(`[Pancake Auto] Flow ${flowId}: chưa xác nhận được hội thoại để ghim -> bỏ bước ghim lượt này.`);
            return false;
        }
        return tryPhoneBookmark(expected, flowId, gen);
    }
    async function waitPhoneTarget(expected, flowId, gen) {
        if (!expected) return false;
        // 2.0.36: "other" có thể chỉ do store chưa cập nhật -> chờ hết thời gian rồi mới kết luận.
        const deadline = Date.now() + CONFIG.WAIT_NAME_MATCH_MS;
        let selected = null, state = 'unknown';
        for (;;) {
            if (destroyed) break;
            if (gen !== null) assertNotAborted(gen);
            state = targetChatState(expected);
            if (state === 'open') { selected = getSelectedPhoneTarget(expected); if (selected) break; }
            if (Date.now() >= deadline) break;
            if (gen !== null) await abortableSleep(80, gen); else await sleep(80);
        }
        if (gen !== null) assertNotAborted(gen);
        if (!selected && state !== 'other') selected = getSelectedPhoneTarget(expected);
        if (!selected && state === 'other') {
            selected = 'OTHER';
        }
        if (selected === 'OTHER') {
            // 2.0.35: KHÔNG ném lỗi (né tránh việc bỏ vĩnh viễn con có SĐT); báo để nơi gọi tự quyết.
            console.warn('[Pancake Auto] PHONE · hội thoại đang mở không phải dòng có SĐT -> lượt này không ghim, không gửi.',
                '· đích=', expected?.customer ? (expected.customer.page + '_' + expected.customer.customer) : '?');
            return 'OTHER';
        }
        if (!selected) {
            if (expected.hadPhone) throw new Error('PHONE: chưa xác nhận được page và khách đang mở.');
            return false;
        }
        return expected.hadPhone || hasPhoneIcon(selected);
    }
    // ===== END PHONE BOOKMARK =====

    function getConversationItems() {
        const list = document.getElementById('conversationList');
        return list ? Array.from(list.querySelectorAll('.conversation-list-item')) : [];
    }

    // Unread từ dump html3: class unread trên .conversation-list-item, envelope-selected, badge.
    // KHÔNG dùng .border-fake (sọc màu page, vẫn có khi đã xem — html3 item pinned/selected fw 400).
    function isConversationUnread(item) {
        if (!item) return false;
        if (item.classList.contains('unread')) return true;
        if (item.querySelector('img[src*="envelope-selected.svg"]')) return true;
        if (item.querySelector('img[src*="comments-selected.svg"]')) return true;
        if (item.querySelector('sup.ant-badge-count')) return true;
        return false;
    }

    function hasEnvelopeSelected(item) { return !!item.querySelector('img[src*="envelope-selected.svg"]'); }
    function hasCommentPath(item) {
        const targetPath = normalizePath(COMMENT_ICON_PATH);
        return Array.from(item.querySelectorAll('path')).some(p => normalizePath(p.getAttribute('d')).includes(targetPath));
    }
    function hasRequiredCommentImage(item) {
        return !!item.querySelector('img[src*="comments-selected.svg"], img[src*="comments.svg"]');
    }
    function hasAnyCommentImage(item) { return !!item.querySelector('img[src*="comments"], img[src*="comment.svg"], [src*="comments.svg"]'); }
    function hasConversationTags(item) {
        const container = item.querySelector('div[class*="list_tags_conv_"]');
        return !!(container && (container.querySelector('.conversation_tags_item') || container.children.length > 0));
    }
    function getSnippetText(item) {
        if (!item) return '';
        return Array.from(item.querySelectorAll('.snippet-text')).map(el => el.textContent || '').join(' ');
    }
    function isDotOnlySnippet(item) {
        const raw = String(getSnippetText(item) || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
        if (!raw) return false;
        return /^[.．。…]+$/.test(raw.replace(/\s+/g, ''));
    }
    function stripEmojiAndStickerNoise(text) {
        return String(text || '')
            .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '')
            .replace(/\[(?:sticker|stiker|nhãn dán|emoji)[^\]]*\]/gi, ' ')
            .replace(/\p{Extended_Pictographic}/gu, ' ')
            .replace(/[\uFE0F\u20E3]/g, '')
            .replace(/[\u2600-\u27BF]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }
    function isSpamCharOnlySnippet(item) {
        if (!charFilterEnabled) return false;
        const raw = String(getSnippetText(item) || '').replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '').trim();
        if (!raw) return false;
        const cleaned = stripEmojiAndStickerNoise(raw);
        const compact = (cleaned || raw).replace(/\s+/g, '');
        if (!compact) return true;
        const letters = compact.replace(/[^0-9a-zàáạảãăằắặẳẵâầấậẩẫèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/gi, '');
        if (letters.length >= 2) return false;
        return true;
    }
    function isPunctuationOnlySnippet(text) {
        const compact = String(text || '').replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '').replace(/\s+/g, '');
        if (!compact) return false;
        return /^[.．。…,，、!?;:~*_+\-–—'"“”‘’`]+$/.test(compact);
    }
    function isSingleLetterOrStickerSnippet(item) {
        const raw = String(getSnippetText(item) || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
        if (!raw) return true;
        const compact = raw.replace(/\s+/g, '');
        if (isPunctuationOnlySnippet(compact)) return false;
        const cleaned = stripEmojiAndStickerNoise(raw);
        if (!cleaned) return true;
        if (isPunctuationOnlySnippet(cleaned)) return false;
        const letters = cleaned.replace(/[^0-9a-zàáạảãăằắặẳẵâầấậẩẫèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/gi, '');
        if (!letters) return true;
        if (letters.length <= 1) return true;
        return false;
    }
    function hasRequiredAutoSnippet(item) {
        if (!onlyAutoEnabled) return true;
        return snippetContainsAny(item, excludedAutoSnippets);
    }
    function getF1ItemKey(item) {
        if (!item) return '';
        const ownId = String(item.id || '').replace(/__\d+$/, '').trim();
        if (ownId) return ownId;
        const parentId = String(item.parentElement?.id || '').replace(/__\d+$/, '').trim();
        if(parentId&&parentId!=='conversationList'&&item.parentElement?.querySelectorAll('.conversation-list-item').length===1)return parentId;
        const pair=rowCustomer(item);
        if(pair)return 'customer:'+pair.page+'|'+pair.customer;
        if(!fallbackRows.has(item))fallbackRows.set(item,++fallbackSequence);
        return 'row:'+fallbackRows.get(item);
    }
    function getListConversationName(item) {
        if (!item) return '';
        const el = item.querySelector('.name-text') || item.querySelector('.name-module-text');
        return normalizeText(el?.textContent);
    }
    function getHeaderCustomerName() {
        const root = document.querySelector('.selected-customer') || document;
        const el = root.querySelector('#pageCustomer .customer-name')
            || root.querySelector('.copyable-text.customer-name')
            || root.querySelector('.customer-name');
        return normalizeText(el?.textContent);
    }
    function getOpenedConversationItem() {
        const rows=getConversationItems().filter(row=>row.matches(PHONE_SELECTED_SELECTOR));
        return rows.length===1?rows[0]:null;
    }
    async function ensureOpenedNameMatches(item,flowId,gen,snapshot=null){
        const target=snapshot||snapshotPhoneTarget(item);
        if(!target)return true; // 2.0.34: không có dữ liệu để so -> không chặn
        const started=performance.now();
        if(!target.customer||target.customer.anon){ warnNoIdentityOnce(); return true; }
        let why='NO_TARGET';
        while(!destroyed&&performance.now()-started<CONFIG.WAIT_NAME_MATCH_MS){
            if(gen!==null)assertNotAborted(gen);
            why=customerStatus(target,!!target.isComment);
            if(why==='OK')return true;
            if(gen!==null)await abortableSleep(80,gen);else await sleep(80);
        }
        tracePreview(flowId,'composer-input','timeout',why,performance.now()-started);
        return false;
    }
    function assertOpenedNameStill(expected, flowId, gen) {
        // 2.0.32: không dùng getSelectedPhoneTarget/header nữa, chỉ so với store.
        if (gen !== null) assertNotAborted(gen);
        const customer = expected?.customer || null;
        if (!customer || customer.anon) return; // không có thông tin khách -> không chặn
        const ok = storeMatchesCustomer(customer);
        if (ok === null) { warnNoStoreOnce(); return; }
        if (!ok) throw new Error('Hội thoại đang mở khác khách mục tiêu (store): ' +
            (customer.page + '_' + customer.customer) + '.');
    }
    function isSomeoneViewingConversation() {
        const wrap = document.querySelector('.who-viewing-conversation');
        if (!wrap || !wrap.isConnected) return false;
        const items = wrap.querySelector('.who-viewing-conversation__items');
        if (!items) return false;
        if (items.querySelector('img')) return true;
        const text = normalizeText(items.textContent);
        return text.includes('đang gõ') || text.includes('dang go') || text.includes('đang xem');
    }
    function getNextUnreadButton() {
        const byClass = document.querySelector('.nextUnreadConversation');
        if (byClass && isElementVisible(byClass)) {
            return byClass.closest('button, [role="button"], .conv-action-btn, span') || byClass;
        }
        const target = NEXT_UNREAD_PATH_PREFIX;
        for (const path of document.querySelectorAll('path')) {
            const d = normalizePath(path.getAttribute('d'));
            if (!d.includes(target)) continue;
            let cur = path;
            while (cur && cur !== document.body) {
                if (isElementVisible(cur) && (
                    cur.tagName === 'BUTTON' ||
                    cur.getAttribute('role') === 'button' ||
                    (cur.classList && (cur.classList.contains('conv-action-btn') || cur.classList.contains('nextUnreadConversation')))
                )) return cur;
                cur = cur.parentElement;
            }
            if (path.parentElement) return path.parentElement;
        }
        return null;
    }
    async function skipOccupiedConversation(item, flowId, gen) {
        if (taggingCommitted) {

            return null;
        }
        if (gen !== null) assertNotAborted(gen);
        const key = getF1ItemKey(item);
        if (key) rememberSkipKey(key);
        const btn = await waitFor(getNextUnreadButton, CONFIG.ELEMENT_TIMEOUT_MS, gen);
        if (gen !== null) assertNotAborted(gen);
        if (!btn) {
            console.warn(`[Pancake Auto] Flow ${flowId}: occupied nhưng không thấy unseen -> bắt tiếp trên list.`);
            return 'skipped';
        }

        if (!triggerElementAction(btn)) {
            console.warn(`[Pancake Auto] Flow ${flowId}: không click được unseen -> bắt tiếp trên list.`);
            return 'skipped';
        }
        if (gen !== null) await abortableSleep(250, gen); else await sleep(250);
        return 'skipped';
    }
    async function clickUnseenThenContinue(item, flowId, gen) {
        rememberSkipKey(getF1ItemKey(item));
        const btn = await waitFor(getNextUnreadButton, Math.min(CONFIG.ELEMENT_TIMEOUT_MS || 4000, 1500), gen);
        if (gen !== null) assertNotAborted(gen);
        if (!btn) {
            console.warn(`[Pancake Auto] Flow ${flowId}: 429 nhưng không thấy unseen -> bắt tiếp trên list.`);
            return 'skipped';
        }

        triggerElementAction(btn);
        if (gen !== null) await abortableSleep(250, gen); else await sleep(250);
        return 'skipped';
    }
    function snippetHaystack(item) {
        return normalizeText(String(getSnippetText(item) || '').replace(/[\u200B-\u200D\uFEFF]/g, ''));
    }
    function phraseAppearsIn(hay, phrase, numberAsToken = false) {
        const needle = normalizeText(phrase);
        if (!hay || !needle) return false;
        if (needle.includes('*')) {
            const parts = needle.split('*').map(p => p.trim()).filter(Boolean);
            if (!parts.length) return false;
            let pos = 0;
            for (const part of parts) {
                const idx = hay.indexOf(part, pos);
                if (idx < 0) return false;
                pos = idx + part.length;
            }
            return true;
        }
        if (numberAsToken && /^\d+$/.test(needle.replace(/\s+/g, ''))) {
            const digits = needle.replace(/\s+/g, '');
            return new RegExp('(?:^|[^0-9])' + digits + '(?![0-9])').test(hay);
        }
        return hay.includes(needle);
    }
    function snippetContainsAny(item, phrases, numberAsToken = false) {
        if (!item || !phrases.length) return false;
        const hay = snippetHaystack(item);
        if (!hay) return false;
        return phrases.some(p => phraseAppearsIn(hay, p, numberAsToken));
    }
    function hasExcludedAutoSnippet(item) {
        if (!autoFilterEnabled) return false;
        return snippetContainsAny(item, excludedAutoSnippets);
    }
    function hasExcludedJunkSnippet(item) {
        if (!junkFilterEnabled) return false;
        return snippetContainsAny(item, excludedJunkSnippets, true);
    }
    function hasExcludedCommentSnippet(item) {
        return hasExcludedAutoSnippet(item) || hasExcludedJunkSnippet(item);
    }
    function isPushedGreetingSnippet(item) {
        const hay = snippetHaystack(item);
        if (!hay) return false;
        if (snippetContainsAny(item, allowedMessSnippets)) return true;
        if (hay.includes('em chào chị')) return true;
        const folded = foldViKey(hay);
        return !!(folded && (folded.includes('emchaochia') || folded.includes('emchaochi')));
    }
    function hasExcludedMessSnippet(item) {
        if (isPushedGreetingSnippet(item)) return false;
        return hasExcludedAutoSnippet(item) || hasExcludedJunkSnippet(item);
    }
    function hasExcludedF1CommentPath(item) {
        if (!item) return false;
        const targetPath = normalizePath(EXCLUDED_F1_COMMENT_PATH);
        return Array.from(item.querySelectorAll('path')).some(p => normalizePath(p.getAttribute('d')) === targetPath);
    }

    function getPushCmtCatchKey(item) {
        const key = getF1ItemKey(item);
        if (key) return JSON.stringify([key,getSnippetText(item).trim()]);
        const customer = getCustomerIdentity(item, true);
        return customer ? 'customer:' + JSON.stringify([customer.page, customer.customer]) : '';
    }
    function matchesPushCmtCatch(item) {
        if (!pushCmtCatchEnabled || !item || !pushCmtCatchSnippets.length) return false;
        const hay = snippetHaystack(item);
        return !!hay && pushCmtCatchSnippets.some(phrase => {
            const needle = normalizeText(phrase);
            return !!needle && hay.includes(needle);
        });
    }
    function isPushCmtCatchInbox(item) {
        if (!matchesPushCmtCatch(item)) return false;
        if (!item.querySelector('img[src*="envelope.svg"], img[src*="envelope-selected.svg"]')) return false;
        if (hasCommentPath(item) || hasRequiredCommentImage(item) || hasAnyCommentImage(item)) return false;
        if (hasConversationTags(item)) return false;
        const key = getPushCmtCatchKey(item);
        return !!key && !attemptedPushCmtCatchKeys.has(key);
    }
    function rememberPushCmtCatchAttempt(item) {
        if (!pushCmtCatchEnabled || !matchesPushCmtCatch(item)) return;
        const key = getPushCmtCatchKey(item);
        if(key){
            attemptedPushCmtCatchKeys.add(key);
            if(attemptedPushCmtCatchKeys.size>4000)attemptedPushCmtCatchKeys.delete(attemptedPushCmtCatchKeys.values().next().value);
        }
    }
    function classifyConversation(item) {
        const list = document.getElementById('conversationList');
        if (destroyed || !item || !item.isConnected || !list?.contains(item)) return null;
        // Ngoại lệ F1: chỉ inbox khớp snippet; giữ lọc page và điều kiện chưa có thẻ.
        if (pushCmtCatchEnabled && !hasExcludedColor(item) && isPushCmtCatchInbox(item)) return 'mess';
        // Nhánh gốc giữ nguyên, kể cả khi bật nút mới.
        if (!isConversationUnread(item)) return null;
        if (hasExcludedColor(item)) return null;
        if (!hasRequiredAutoSnippet(item)) return null;
        if (hasExcludedMessSnippet(item)) return null;
        const commentPath = hasCommentPath(item);
        const commentImage = hasRequiredCommentImage(item);
        if (commentPath || commentImage) {
            if (hasExcludedCommentSnippet(item)) return null;
            if (hasExcludedF1CommentPath(item)) return null;
            return 'comment';
        }
        if (!hasEnvelopeSelected(item)) return null;
        if (hasAnyCommentImage(item)) return null;
        if (hasConversationTags(item)) return null;
        const rawSnippet = String(getSnippetText(item) || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
        if (!rawSnippet) return null;
        return 'mess';
    }

    function findTarget(items, onlyType = null) {
        for (const item of items) {
            const key = getF1ItemKey(item);
            if(key&&skippedF1Keys.has(key)){
                const text=getSnippetText(item).trim();
                if(!skipSnippets.has(key)||!text||!isConversationUnread(item)||text===skipSnippets.get(key))continue;
                skippedF1Keys.delete(key);skipSnippets.delete(key);
                const i=skippedF1KeyList.indexOf(key);if(i>=0)skippedF1KeyList.splice(i,1);
            }
            const type = classifyConversation(item);
            if(type==='comment'&&heldComments.has(getIdentityRowKey(item)))continue;
            if (type && (!onlyType || type === onlyType)) return { item, type };
        }
        return null;
    }

    function getShowTagButtons() {
        const show = document.getElementById('listShowTags');
        if (!show) return [];
        return Array.from(show.querySelectorAll('button.btn-tag-item')).filter(b => b.isConnected);
    }
    function getTagDropdownButton() {
        return document.querySelector('.tag-dropdown-wrapper button.btn-drop')
            || document.querySelector('.tag-dropdown-wrapper .btn-collapse button');
    }
    function cleanTagName(v) { return normalizeText(v).replace(/\s+/g, '').toLowerCase(); }
    /** Bỏ dấu TV: nghiệp / nghiêp / nghiep → cùng khoá. */
    function foldViKey(v) {
        return cleanTagName(v)
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/đ/g, 'd');
    }
    function nativeTagClick(el) {
        if (!el || !el.isConnected) return false;
        try {
            el.click();
            return true;
        } catch (e) {
            console.error('[Pancake Auto] tag click lỗi:', e);
            return false;
        }
    }
    function dropdownShown(){
        const list=document.getElementById('listAllTags');
        return !!(list&&(isElementVisible(list)||Array.from(list.querySelectorAll('button.btn-tag-item')).some(isElementVisible)));
    }
    async function exposeTagList(gen,expected,limit=1200){
        const ready=()=>dropdownShown()&&document.getElementById('listAllTags')?.querySelector('button.btn-tag-item');
        if(ready())return true;
        const toggle=getTagDropdownButton();
        if(!toggle)return false;
        if(gen!==null)assertNotAborted(gen);
        assertOpenedNameStill(expected,'TAG',gen);
        if(!dropdownShown()&&toggle.getAttribute('aria-expanded')!=='true'){
            if(!nativeTagClick(toggle))return false;
            tagDropdownOpenedByScript=true;
        }
        const seen=await waitFor(ready,limit,gen);
        if(gen!==null)assertNotAborted(gen);
        assertOpenedNameStill(expected,'TAG',gen);
        return !!seen;
    }
    async function closeTagDropdown(gen){
        if(!tagDropdownOpenedByScript)return;
        tagDropdownOpenedByScript=false;
        const toggle=getTagDropdownButton();
        if(toggle&&dropdownShown()&&toggle.getAttribute('aria-expanded')!=='false')nativeTagClick(toggle);
    }
    // UI-first, bounded tag phase. Ignore metadata markers such as new_oct_2023.
    const pageTagLayout=new Map();
    const TAG_UI_BUDGET=1200;
    function tagContext(target){
        const st=window.__pancakeReduxStore__?.getState?.(), c=st?.conversations,p=st?.pages;
        const page=String(target?.customer?.page||''),cid=String(c?.selectedId||'');
        const key=target?.key||target?.cloneKey;
        if(!page||!cid||!p||String(c.selectedPageId||p.currentPageId||'')!==page||
           (key&&/^\d+_\d+$/.test(key)&&key!==cid)||!Array.isArray(c.selectedTags))return null;
        if(c.selectedFrom?.id!=null&&String(c.selectedFrom.id)!==String(target.customer.customer))return null;
        const settings=p.multiplePageMode?p.multiplePagesSettings?.[page]?.currentSettings:p.currentSettings;
        if(!Array.isArray(settings?.tags)||!settings.tags.length)return null;
        const tags=settings.tags.filter(t=>t?.id!=null&&t.text);
        const known=new Set(tags.map(t=>String(t.id)));
        const ids=new Set(c.selectedTags.filter(id=>id!=null&&id!==''&&id!=='new_oct_2023').map(String)
            .filter(id=>known.has(id)||!/^-[0-9]+$/.test(id)));
        return {page,cid,ids,tags,multi:settings.multi_tag};
    }
    const tagDupWarned=new Set();
    function tagNameMatches(tags,name){
        const exact=tags.filter(t=>normalizeText(t.text)===normalizeText(name));
        return exact.length?exact:tags.filter(t=>foldViKey(t.text)===foldViKey(name));
    }
    function tagById(tags,id){ return tags.find(t=>String(t.id)===String(id))||null; }
    function sameTagName(tags,id,name){ const t=tagById(tags,id); return !!t&&foldViKey(t.text)===foldViKey(name); }
    // 2.0.29: Pancake cho phép 2 thẻ CÙNG TÊN (vd "25/12" bị tạo 2 lần). Trước đây script ném
    // "Tên thẻ không duy nhất" và bỏ luôn cả khách, lặp lại ở mọi chat -> lỗi liên tục.
    // Giờ: chọn 1 thẻ theo thứ tự ưu tiên, cảnh báo 1 lần/phiên, và vẫn xác minh bằng id thật sau khi bấm.
    function uniqueTag(tags,name,hint){
        const matches=tagNameMatches(tags,name);
        if(matches.length<=1)return matches[0];
        const alive=matches.filter(t=>!t.is_deactive);
        const pool=alive.length?alive:matches;
        const attached=hint&&hint.attached&&typeof hint.attached.has==='function'?hint.attached:null;
        let pick=(attached&&pool.find(t=>attached.has(String(t.id))))||pool[0];
        const warnKey=(hint&&hint.page?hint.page+'|':'')+foldViKey(name);
        if(!tagDupWarned.has(warnKey)){
            tagDupWarned.add(warnKey);
            console.warn('[Pancake Auto] TAG-DUP · có',matches.length,'thẻ cùng tên "'+name+'" (id:',matches.map(t=>t.id).join(', '),
                ') → dùng id',pick.id,'. Nên xoá bớt thẻ trùng trên Pancake.');
        }
        return pick;
    }
    function saleTagIds(tags){
        const ids=new Set();
        for(const name of getNameTagList()){
            const t=uniqueTag(tags,name);
            if(t)ids.add(String(t.id));
        }
        return ids;
    }
    function tagButton(t){
        const same=b=>b.isConnected&&normalizeText(b.textContent)===normalizeText(t.text);
        const bar=getShowTagButtons();
        // Thẻ 24/25 có vị trí cố định trên thanh -> dùng đúng ô, khỏi phụ thuộc tên trùng nhau.
        if(Number.isInteger(t.__barIndex)&&bar[t.__barIndex]&&same(bar[t.__barIndex]))return bar[t.__barIndex];
        const barHits=bar.filter(same);
        const menu=Array.from(document.getElementById('listAllTags')?.querySelectorAll('button.btn-tag-item')||[]).filter(same);
        if(barHits.length>1||menu.length>1){
            const pick=[...barHits,...menu].find(isElementVisible)||null;
            if(pick&&!tagDupWarned.has('btn|'+t.text)){
                tagDupWarned.add('btn|'+t.text);
                console.warn('[Pancake Auto] TAG-DUP · có nhiều nút thẻ cùng tên "'+t.text+'" → bấm nút đang hiển thị đầu tiên.');
            }
            return pick;
        }
        return [...barHits,...menu].find(isElementVisible)||null;
    }
    function tagState(target,r,final=false){
        const c=tagContext(target);
        if(!c||r.cid!==c.cid||r.page!==c.page||r.revision!==saleRevision||r.failed)
            throw Error('Chat, danh sách sale hoặc phản hồi thẻ đã thay đổi. Kiểm tra lại.');
        for(const id of c.ids)if(!r.want.has(id)&&!(r.allowExtra&&r.allowExtra.has(id)))
            throw Error('Phát hiện thẻ khác hoặc có thêm sale. Giữ nguyên để kiểm tra.');
        // 2.0.29: redux có thể nháy thiếu thẻ vài trăm ms khi server đồng bộ lại.
        // Chỉ coi là "bị gỡ" khi thiếu liên tục quá TAG_MISSING_GRACE_MS.
        const missing=[...r.done].filter(id=>!c.ids.has(id));
        if(missing.length){
            if(!r.missingSince)r.missingSince=Date.now();
            if(Date.now()-r.missingSince>(CONFIG.TAG_MISSING_GRACE_MS||1200))
                throw Error('Thẻ vừa chọn đã bị gỡ hoặc hoàn tác.');
        }else r.missingSince=0;
        if(final&&c.ids.size!==r.want.size)throw Error('Thẻ chưa đúng trước khi gửi /.');
        return c;
    }
    function validateSendTags(target,gen,flowId){
        const r=target?.sendTags;
        if(!r)return;
        if(gen!==null)assertNotAborted(gen);
        if(r.gen!==gen||r.flow!==flowId||r.customer!==target.customer?.customer)throw Error('Đã đổi khách hoặc lượt.');
        assertOpenedNameStill(target,flowId,gen);
        tagState(target,r,true);
    }
    // ===== 2.0.30: GẮN THẺ KIỂU "BẤM LÀ XONG" =====
    // Mục tiêu duy nhất: mỗi chat có thẻ 24, thẻ 25 và thẻ tên (sale đang tới lượt).
    // Không bỏ khách chỉ vì: tên thẻ trùng, redux nháy thiếu, metadata lệch, thiếu nút ở ô nào đó.
    // Chỉ dừng khi bị Esc/abort hoặc khi hội thoại đã đổi khách (để không gắn nhầm người).
    function tagBtnLooksApplied(btn){
        if(!btn)return false;
        if(btn.getAttribute('aria-pressed')==='true')return true;
        if(btn.getAttribute('data-active')==='true')return true;
        if(btn.classList&&(btn.classList.contains('active')||btn.classList.contains('selected')))return true;
        return !!btn.querySelector('.ellipse'); // dấu "đã gắn" trên thanh thẻ của Pancake
    }
    function selectedTagIdsNow(){
        try{
            const st=window.__pancakeReduxStore__?.getState?.();
            const t=st?.conversations?.selectedTags;
            if(!Array.isArray(t))return null;
            return new Set(t.filter(x=>x!=null&&x!==''&&x!=='new_oct_2023').map(String));
        }catch{return null;}
    }
    function conversationSaleTags(){
        try{
            const st=window.__pancakeReduxStore__?.getState?.(), c=st?.conversations, p=st?.pages;
            const page=String(c?.selectedPageId||p?.currentPageId||'');
            const settings=p?.multiplePageMode?p.multiplePagesSettings?.[page]?.currentSettings:p?.currentSettings;
            const tags=(settings?.tags||[]).filter(t=>t&&t.id!=null&&t.text);
            const ids=new Set((Array.isArray(c?.selectedTags)?c.selectedTags:[]).map(String));
            const names=new Set(getNameTagList().map(foldViKey));
            const out=[];
            for(const id of ids){
                const t=tags.find(x=>String(x.id)===id);
                if(t&&names.has(foldViKey(t.text)))out.push(t.text);
            }
            return out;
        }catch{return [];}
    }
    function dateTagName(d){ return d.getDate()+'/'+(d.getMonth()+1); }
    function dateTagNames(){
        const now=new Date(), prev=new Date(now.getTime()-86400000);
        return [dateTagName(now),dateTagName(prev)]; // [thẻ 24 · hôm nay, thẻ 25 · hôm qua]
    }
    function findTagButtonByName(name){
        const key=normalizeText(name);
        const inBar=getShowTagButtons().find(b=>normalizeText(b.textContent)===key);
        if(inBar&&isElementVisible(inBar))return inBar;
        const menu=Array.from(document.getElementById('listAllTags')?.querySelectorAll('button.btn-tag-item')||[])
            .filter(b=>normalizeText(b.textContent)===key);
        return menu.find(isElementVisible)||menu[0]||null;
    }
    // ===== 2.0.32: XÁC MINH BẰNG STORE THAY CHO DOM =====
    // Trước đây đọc .selected-customer / dòng .selected / tên header -> chat không render là bị chặn.
    // Giờ đọc __pancakeReduxStore__ (selectedPageId, selectedId, selectedFrom.id). Không có store -> KHÔNG chặn.
    let noStoreWarned=false;
    function warnNoStoreOnce(){
        if(noStoreWarned)return;
        noStoreWarned=true;
        console.warn('[Pancake Auto] Không đọc được __pancakeReduxStore__ → bỏ qua xác minh (không chặn luồng).');
    }
    function storeConversation(){
        try{
            const st=window.__pancakeReduxStore__?.getState?.(), c=st?.conversations, p=st?.pages;
            if(!c)return null;
            const page=identityId(c.selectedPageId||p?.currentPageId);
            const rawCid=String(c.selectedId||'');
            const fromKey=/^\d+_(\d+)$/.test(rawCid)?rawCid.split('_')[1]:'';
            const psid=identityId(c.selectedFrom?.id)||identityId(fromKey);
            if(!rawCid&&!psid)return null;
            const list=Array.isArray(c.conversations)?c.conversations:[];
            const conv=rawCid?list.find(x=>String(x?.id)===rawCid):null;
            const type=String(conv?.type||'').toUpperCase();
            const settings=p?.multiplePageMode?p?.multiplePagesSettings?.[page]?.currentSettings:p?.currentSettings;
            const tags=(settings?.tags||[]).filter(t=>t&&t.id!=null&&t.text);
            const ids=new Set((Array.isArray(c.selectedTags)?c.selectedTags:[]).map(String));
            return {page,rawCid,psid,type,tags,ids};
        }catch{return null;}
    }
    function storeMatchesCustomer(customer){
        if(!customer)return null;
        if(customer.anon)return null; // 2.0.34: danh tính tạm -> coi như chưa đọc được
        const st=storeConversation();
        if(!st)return null;
        // 2.0.36: page/psid của avatar và cid của hội thoại có thể KHÁC THANG id
        // (khách nhắn nhiều page). Chỉ so khi cùng thang để khỏi báo "khác khách" oan.
        const cid=String(st.rawCid||'').replace(/__\d+$/,'');
        const cidWant=(identityId(customer.page)&&identityId(customer.customer))?`${customer.page}_${customer.customer}`:'';
        const psidWant=identityId(customer.customer)?String(customer.customer):'';
        if(cid&&cidWant&&(cid===cidWant||cid.startsWith(cidWant+'_')))return true;
        if(psidWant&&st.psid&&String(st.psid)===psidWant)return true;
        if(customer.space==='cid'&&cid&&cidWant)return false;
        if(customer.space==='psid'&&st.psid&&psidWant)return false;
        if(cid&&cidWant&&!st.psid)return false;
        return null;
    }
    // ===== 2.0.31: đọc thẻ từ store (không cần DOM) =====
    function tagStoreSnapshot(){
        const st=storeConversation();
        if(!st||!st.page||!st.psid)return null;
        return {page:st.page,cid:st.rawCid||`${st.page}_${st.psid}`,psid:st.psid,tags:st.tags,ids:st.ids,type:st.type};
    }
    // F3 không cần chat hiển thị: lấy page/khách từ store, không có store thì lấy từ URL.
    function tagTargetFromStore(){
        const st=tagStoreSnapshot();
        if(st)return {phoneTarget:true,key:st.cid,name:'',customer:{page:st.page,customer:st.psid,space:'psid'},
            isComment:st.type==='COMMENT',hadPhone:false,fromStore:true};
        try{
            const m=String(location.href).match(/(?:^|[^0-9])(\d{5,30})_(\d{5,30})(?:[^0-9]|$)/);
            if(m)return {phoneTarget:true,key:`${m[1]}_${m[2]}`,name:'',customer:{page:m[1],customer:m[2],space:'cid'},
                isComment:false,hadPhone:false,fromUrl:true};
        }catch{}
        return null;
    }
    // Gọi đúng API app đang dùng: POST /api/v1/pages/<page>/conversations/<page>_<psid>/toggle_tag
    async function apiToggleTag(customer,tag,on=true){
        const page=identityId(customer?.page), psid=identityId(customer?.customer);
        if(!page||!psid)throw new Error('thiếu page/psid');
        const body=new FormData();
        body.append('tag_id',String(tag.id));
        body.append('value',on?'1':'0');
        body.append('psid',psid);
        body.append('tag[id]',String(tag.id));
        body.append('tag[description]',String(tag.description||''));
        body.append('tag[text]',String(tag.text||''));
        body.append('tag[color]',String(tag.color||''));
        body.append('tag[lighten_color]',String(tag.lighten_color||''));
        body.append('tag[is_deactive]',String(!!tag.is_deactive));
        const res=await fetch(`/api/v1/pages/${page}/conversations/${page}_${psid}/toggle_tag`,{
            method:'POST',credentials:'same-origin',headers:{accept:'application/json'},body
        });
        let data=null; try{ data=await res.json(); }catch{}
        if(!res.ok||!data||data.success!==true)throw new Error('HTTP '+res.status);
        return Array.isArray(data.data)?data.data.map(String):[];
    }
    // Trả true nếu đã xử lý xong bằng API (khỏi bấm DOM). False -> dùng cách bấm nút.
    async function tagViaApi(target,gen=null,opts={}){
        let page=identityId(target?.customer?.page), psid=identityId(target?.customer?.customer);
        if(!page||!psid)return false;
        const store=tagStoreSnapshot();
        // 2.0.36: id của avatar có thể KHÁC THANG id của hội thoại. Nếu hội thoại đang mở chính là
        // mục tiêu thì dùng đúng cid app đang dùng (selectedId) để gọi API, khỏi 404/gắn nhầm.
        let apiPage=page, apiPsid=psid;
        if(store?.cid){
            const stCid=String(store.cid).replace(/__\d+$/,'');
            const keyCid=String(target?.key||'').replace(/__\d+$/,'');
            const pairCid=`${page}_${psid}`;
            if((keyCid&&stCid===keyCid)||stCid===pairCid||stCid.startsWith(pairCid+'_')){
                const [p1,p2]=stCid.split('_');
                if(identityId(p1)&&identityId(p2)){apiPage=identityId(p1);apiPsid=identityId(p2);}
            }
        }
        const tags=store?.tags||[];
        if(!tags.length)return false; // chưa đọc được danh sách thẻ -> bấm nút như cũ
        const cid=`${apiPage}_${apiPsid}`;
        const sameChat=!!store&&String(store.cid).replace(/__\d+$/,'')===cid;
        const attached=sameChat?store.ids:new Set();
        const bar=getShowTagButtons();
        const dayNames=dateTagNames();
        const wanted=[];
        for(let i=0;i<2;i++){
            const barName=normalizeText(bar[23+i]?.textContent||'');
            const name=barName||dayNames[i];
            const tag=name?uniqueTag(tags,name,{page,attached}):null;
            if(tag)wanted.push(tag);
            else console.warn('[Pancake Auto] TAG-API · không tìm được id thẻ',name?('"'+name+'"'):('ô '+(24+i)));
        }
        const sale=opts.twoTagsOnly?'':peekNameTag();
        if(sale){
            const tag=uniqueTag(tags,sale,{page,attached});
            if(tag)wanted.push(tag);
            else console.warn('[Pancake Auto] TAG-API · không tìm được id thẻ tên "'+sale+'".');
        }
        const plan=[],seen=new Set();
        for(const t of wanted){
            if(!t||t.id==null)continue;
            const id=String(t.id);
            if(seen.has(id))continue;
            seen.add(id);
            if(attached.has(id))continue;
            plan.push(t);
        }
        if(!plan.length)return true;
        let applied=0,failed=0,last=0,saleApplied=false;
        for(const tag of plan){
            if(gen!==null)assertNotAborted(gen);
            const gap=Math.max(120,getTagBetweenMs())-(Date.now()-last);
            if(gap>0){ if(gen!==null)await abortableSleep(gap,gen); else await sleep(gap); }
            try{ await apiToggleTag({page:apiPage,customer:apiPsid},tag,true); applied++; last=Date.now();
                if(sale&&foldViKey(tag.text)===foldViKey(sale))saleApplied=true;
            }catch(e){ failed++; last=Date.now(); console.warn('[Pancake Auto] TAG-API · lỗi gắn thẻ "'+tag.text+'":',e.message||e); }
        }
        if(applied)console.info('[Pancake Auto] TAG-API ·',cid,'+'+applied,'thẻ'+(failed?(' · '+failed+' lỗi'):''));
        if(saleApplied)commitNameTagTurn(sale);
        if(failed&&!applied)return false; // API hỏng hoàn toàn -> thử bấm nút
        return true;
    }
    async function executeTaggingLenient(gen=null,options={}){
        const target=options.expectedName, flow=options.flowId, two=!!options.twoTagsOnly;
        if(!target)throw Error('Thiếu dữ liệu để gắn thẻ.');
        delete target.sendTags; // không dùng lớp kiểm tra chặt phía sau
        if(gen!==null)assertNotAborted(gen);
        // 2.0.34: chưa đọc được page/khách thì bỏ qua API, bấm nút như thường (vẫn đủ 24/25/tên).
        const hasIds=!!(identityId(target.customer?.page)&&identityId(target.customer?.customer))&&!target.customer?.anon;
        // 2.0.31: gắn thẻ bằng API trước -> không cần chat hiển thị, không xác minh DOM.
        if(CONFIG.TAG_API&&hasIds){
            try{ if(await tagViaApi(target,gen,{twoTagsOnly:two}))return; }
            catch(e){ if(isAbortError(e))throw e; console.warn('[Pancake Auto] TAG-API · bỏ qua, chuyển sang bấm nút:',e.message||e); }
        }
        if(gen!==null)assertNotAborted(gen);
        return tagByClicking(target,gen,{flowId:flow,twoTagsOnly:two});
    }
    // Đường dự phòng: bấm nút trên thanh thẻ (dùng khi không có store hoặc API lỗi).
    async function tagByClicking(target,gen,opts){
        const flow=opts.flowId, two=!!opts.twoTagsOnly;
        const page=String(target?.customer?.page||''); // 2.0.34: có thể chưa đọc được page
        const guard=()=>{ if(gen!==null)assertNotAborted(gen); }; // 2.0.31: bỏ xác minh DOM
        const gapMs=()=>Math.max(0,getTagBetweenMs());
        guard();
        const waitBar=()=>waitFor(()=>{
            const bar=getShowTagButtons();
            if(bar.length>=25)return bar;
            return bar.length>=3&&pageTagLayout.has(page)?bar:null;
        },2500,gen);
        let bar=(await waitBar())||getShowTagButtons();
        guard();
        const startCount=selectedTagIdsNow()?.size??null;
        if(!bar.length)console.warn('[Pancake Auto] TAG · chưa thấy thanh thẻ, sẽ thử theo tên thẻ ngày.');
        const names=dateTagNames();
        let last=0;
        for(let i=0;i<2;i++){
            guard();
            const slot=23+i; // ô 24 và 25 trên thanh thẻ
            let btn=bar[slot]||null;
            if(!btn)btn=findTagButtonByName(names[i]); // dự phòng: "25/12", "24/12"
            if(!btn&&getTagDropdownButton()&&!dropdownShown()){
                try{ if(nativeTagClick(getTagDropdownButton()))tagDropdownOpenedByScript=true; }catch{}
                btn=await waitFor(()=>bar[slot]||findTagButtonByName(names[i]),1200,gen);
            }
            guard();
            if(!btn){ console.warn('[Pancake Auto] TAG · không thấy nút thẻ',slot+1,'(tên dự phòng "'+names[i]+'"), bỏ qua ô này.'); continue; }
            if(tagBtnLooksApplied(btn))continue;
            const pause=gapMs()-(Date.now()-last);
            if(pause>0){ if(gen!==null)await abortableSleep(pause,gen); else await sleep(pause); }
            const before=selectedTagIdsNow();
            try{ if(!nativeTagClick(btn))throw Error('không click được'); }
            catch(e){ console.warn('[Pancake Auto] TAG · bấm thẻ ô',slot+1,'lỗi:',e.message||e,'(đi tiếp)'); continue; }
            last=Date.now();
            if(before){
                const after=await waitFor(()=>{
                    const s=selectedTagIdsNow();
                    return s&&(s.size!==before.size||[...s].some(x=>!before.has(x)))?s:null;
                },900,gen);
                if(!after)console.warn('[Pancake Auto] TAG · thẻ ô',slot+1,'chưa thấy Pancake cập nhật (vẫn đi tiếp).');
                else if(after.size<before.size){
                    console.warn('[Pancake Auto] TAG · thẻ ô',slot+1,'có vẻ bị BỎ (bấm nhầm thẻ đang gắn) → bấm lại 1 lần.');
                    try{ nativeTagClick(btn); }catch{}
                    last=Date.now();
                }
            }
        }
        const sale=peekNameTag();
        if(two){ if(tagDropdownOpenedByScript)await closeTagDropdown(gen); return; }
        if(!sale){ console.warn('[Pancake Auto] TAG · chưa chọn sale nhận mess, chỉ gắn 24/25.'); }
        else{
            guard();
            const existing=conversationSaleTags();
            if(existing.length){ console.warn('[Pancake Auto] TAG · chat đã có thẻ tên "'+existing[0]+'", không gắn thêm "'+sale+'".'); }
            else{
                let btn=findTagButtonByName(sale);
                if(!btn&&getTagDropdownButton()){
                    try{ if(!dropdownShown()&&nativeTagClick(getTagDropdownButton()))tagDropdownOpenedByScript=true; }catch{}
                    btn=await waitFor(()=>findTagButtonByName(sale),1500,gen);
                }
                guard();
                if(!btn)console.warn('[Pancake Auto] TAG · không thấy thẻ tên "'+sale+'", chỉ gắn 24/25.');
                else if(tagBtnLooksApplied(btn))commitNameTagTurn(sale);
                else{
                    const pause=gapMs()-(Date.now()-last);
                    if(pause>0){ if(gen!==null)await abortableSleep(pause,gen); else await sleep(pause); }
                    try{ if(nativeTagClick(btn))commitNameTagTurn(sale); }
                    catch(e){ console.warn('[Pancake Auto] TAG · bấm thẻ tên "'+sale+'" lỗi:',e.message||e,'(đi tiếp)'); }
                }
            }
        }
        if(tagDropdownOpenedByScript)await closeTagDropdown(gen);
        if(startCount!==null){
            const end=selectedTagIdsNow();
            if(end&&end.size===startCount)
                console.warn('[Pancake Auto] TAG · không thấy thẻ nào được thêm ở chat này (kiểm tra thanh thẻ 24/25 và thẻ tên).');
        }
    }
    // Chọn bản gắn thẻ: mặc định "bấm là xong". Muốn quay lại bản kiểm tra chặt: CONFIG.TAG_STRICT=true.
    async function executeTagging(gen=null,options={}){
        if(CONFIG.TAG_STRICT)return executeTaggingOnly(gen,options);
        return executeTaggingLenient(gen,options);
    }
    async function executeTaggingOnly(gen=null,options={}){
        const target=options.expectedName, flow=options.flowId, two=!!options.twoTagsOnly;
        // 2.0.34: chưa đọc được page/khách -> vẫn chạy, dùng đường bấm nút (không chặn).
        if(!target?.customer||target.customer.anon)return executeTaggingLenient(gen,options);
        if(!target?.customer)throw Error('Chưa xác định khách để gắn thẻ.');
        delete target.sendTags;
        const generation=saleRevision;
        let end=Date.now()+TAG_UI_BUDGET;
        const left=()=>Math.max(0,end-Date.now());
        const guard=()=>{
            if(gen!==null)assertNotAborted(gen);
            if(generation!==saleRevision)throw Error('Đã đổi sale, dừng lượt cũ.');
            assertOpenedNameStill(target,flow,gen);
        };
        guard();
        const page=String(target.customer.page);
        const start=await waitFor(()=>{
            const c=tagContext(target);
            if(!c)return null;
            const bar=getShowTagButtons();
            return bar.length>=25||pageTagLayout.has(page)&&bar.length>=3?c:null;
        },left(),gen);
        guard();
        if(!start)throw Error('Chưa đủ dữ liệu thẻ đúng chat trong 1,2 giây. Kiểm tra thanh thẻ 24/25.');
        const work=async()=>{
            guard();
            const c=tagContext(target);
            if(!c||start.cid!==c.cid||c.multi===false)throw Error('Kiểm tra hội thoại và chế độ nhiều thẻ.');
            const bar=getShowTagButtons();
            const prev=pageTagLayout.get(page);
            if(bar.length<25&&(!prev||!bar.every((b,i)=>normalizeText(b.textContent)===prev.names[i])))throw Error('Thanh thẻ đã thay đổi.');
            const names=bar.length>=25?bar.slice(0,25).map(b=>normalizeText(b.textContent)):prev.names;
            // 2.0.29: ưu tiên thẻ đúng VỊ TRÍ 23/24 (thứ tự settings.tags khớp thanh thẻ);
            // nếu tên bị trùng thì vẫn lấy được 1 id thay vì ném lỗi bỏ cả khách.
            const fixed=[23,24].map(i=>{
                const nameTags=tagNameMatches(c.tags,names[i]);
                const atPosition=c.tags[i]&&normalizeText(c.tags[i].text)===names[i]?c.tags[i]:null;
                const pick=nameTags.length>1
                    ?(atPosition||uniqueTag(c.tags,names[i],{page,attached:c.ids}))
                    :uniqueTag(c.tags,names[i],{page,attached:c.ids});
                if(!pick)return null;
                return Object.assign({},pick,{
                    __barIndex:i,
                    __dup:nameTags.length>1,
                    __dupIds:nameTags.map(t=>String(t.id))
                });
            });
            if(fixed.some(t=>!t))throw Error('Không xác định được ID thẻ 24/25.');
            const pair=fixed.map(t=>String(t.id));
            // Chat đã có sẵn một thẻ cùng tên (bản trùng) -> dùng luôn id đó, không gắn thêm bản thứ hai.
            fixed.forEach((t,i)=>{
                if(!t.__dup)return;
                const already=[...c.ids].find(x=>sameTagName(c.tags,x,t.text));
                if(already&&String(already)!==pair[i]){pair[i]=String(already);fixed[i]=Object.assign({},t,{id:already});}
            });
            const dupFixed=fixed.some(t=>t.__dup);
            if(prev&&prev.pair.join(',')!==pair.join(',')&&!dupFixed)
                throw Error('Vị trí thẻ 24/25 đã đổi. Kiểm tra và tải lại trang.');
            const sales=saleTagIds(c.tags);
            if(pair[0]===pair[1]||pair.some(id=>sales.has(id)))throw Error('Thẻ 24/25 trùng với nhau hoặc trùng thẻ sale.');
            pageTagLayout.set(page,{names,pair});
            const owners=[...c.ids].filter(id=>sales.has(id));
            if(owners.length>1||two&&owners.length)throw Error('Chat đã có thẻ tên xung đột. Giữ nguyên để kiểm tra.');
            const sale=peekNameTag();
            const assign=!two&&!owners.length;
            const chosen=assign&&sale?uniqueTag(c.tags,sale,{page,attached:c.ids}):null;
            if(chosen&&getNameTagList().some(n=>n!==sale&&String(uniqueTag(c.tags,n,{page,attached:c.ids})?.id)===String(chosen.id)))
                throw Error('Hai tên cùng trỏ tới một thẻ. Kiểm tra lại danh sách sale.');
            if(assign&&(!chosen||chosen.is_deactive))throw Error(sale?'Không tìm thấy thẻ sale đang dùng: '+sale:'Chưa tích xanh sale nhận mess.');
            const owner=owners[0]||(chosen?String(chosen.id):null);
            const plan=chosen?[...fixed,chosen]:fixed;
            // Thẻ trùng tên: cho phép id "sinh đôi" xuất hiện để còn đổi khoá sang id thật sau khi bấm.
            const allowExtra=new Set();
            for(const t of fixed)if(t.__dupIds)t.__dupIds.forEach(x=>allowExtra.add(String(x)));
            if(chosen){for(const t of tagNameMatches(c.tags,chosen.text))allowExtra.add(String(t.id));}
            const r={gen,flow,customer:target.customer.customer,page,cid:c.cid,owner,sales,revision:generation,
                want:new Set(owner?[...pair,owner]:pair),done:new Set(c.ids),failed:false,allowExtra,missingSince:0,pair};
            tagState(target,r);
            const key='chia-mess-assign:'+page+':'+c.cid;
            if(assign){
                let ts=0;
                try{ts=Number(localStorage.getItem(key))||0}catch{}
                if(ts>Date.now())throw Error('Chat vừa được chia. Chờ đồng bộ trước khi thao tác lại.');
            }
            let last=null;
            try{
                for(const tag of plan){
                    guard();
                    const id=String(tag.id);
                    if(tagState(target,r).ids.has(id)){r.done.add(id);continue}
                    if(last!==null){
                        const pause=Math.max(0,getTagBetweenMs()-(Date.now()-last));
                        if(pause){end+=pause;await (gen===null?sleep(pause):abortableSleep(pause,gen))}
                    }
                    if(!tagButton(tag)&&getTagDropdownButton()&&left())await exposeTagList(gen,target,left());
                    const btn=await waitFor(()=>tagButton(tag),left(),gen);
                    guard();
                    const now=tagState(target,r);
                    if(now.ids.has(id)){r.done.add(id);continue}
                    if(!left()||!btn?.isConnected||btn.disabled||btn.getAttribute('aria-pressed')==='true'||btn.querySelector('.ellipse'))
                        throw Error('Nút thẻ chưa đồng bộ. Không bấm lại.');
                    r.clickId=id;
                    tagClickContext=r;
                    last=Date.now();
                    try{if(!nativeTagClick(btn))throw Error('Không bấm được thẻ '+tag.text)}
                    finally{tagClickContext=null}
                    if(id===owner){
                        const until=Date.now()+10000;
                        try{localStorage.setItem(key,String(until));setTimeout(()=>{try{if(localStorage.getItem(key)===String(until))localStorage.removeItem(key)}catch{}},10500)}catch{}
                    }
                    // 2.0.29: app có thể gắn thẻ "sinh đôi" cùng tên -> lấy id thật rồi đổi khoá,
                    // thay vì treo tới hết giờ rồi bỏ khách.
                    const ok=await waitFor(()=>{
                        const c2=tagState(target,r);
                        if(c2.ids.has(id))return id;
                        if(tag.__dup||allowExtra.size){
                            const twin=[...c2.ids].find(x=>!r.want.has(x)&&!r.done.has(x)&&sameTagName(c.tags,x,tag.text));
                            if(twin)return String(twin);
                        }
                        return null;
                    },left(),gen);
                    guard();
                    if(!ok)throw Error('Hết thời gian cập nhật thẻ. Kiểm tra chat, không tự bấm lại.');
                    const realId=String(ok);
                    if(realId!==id){
                        r.want.delete(id);r.want.add(realId);
                        if(String(r.owner)===id)r.owner=realId;
                        const slot=pair.indexOf(id);
                        if(slot>=0)pair[slot]=realId;
                        console.warn('[Pancake Auto] TAG-DUP · thẻ "'+tag.text+'" được gắn id',realId,
                            'thay cho id dự đoán',id,'(Pancake có thẻ trùng tên).');
                    }
                    r.done.add(realId);
                    if(String(realId)===String(r.owner))r.assigned=true;
                }
                guard();tagState(target,r,true);
                target.sendTags=r;
                if(r.assigned)commitNameTagTurn(sale);
            }finally{
                if(tagDropdownOpenedByScript&&(gen===null||gen===abortGeneration))await closeTagDropdown(gen);
            }
        };
        if(navigator.locks?.request)return navigator.locks.request('chia-mess:'+page+':'+start.cid,{ifAvailable:true},lock=>{
            if(!lock)throw Error('Tab khác đang xử lý chat này.');
            return work();
        });
        return work();
    }

    function getComposer() {
        const el = document.getElementById('replyBoxComposer');
        if (!el || el.tagName !== 'TEXTAREA' || !el.isConnected || !isElementVisible(el) || el.disabled || el.readOnly) return null;
        return el;
    }
    function getPreviewInput() {
        // Ant Modal có thể giữ textarea cũ trong DOM sau khi đóng.
        return Array.from(document.querySelectorAll('#previewReplyInput')).find(el =>
            el.isConnected && isElementVisible(el) && !el.disabled && !el.readOnly &&
            !el.closest('[aria-hidden="true"]') &&
            (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT' || el.isContentEditable)) || null;
    }
    function getEditorText(el) {
        if (!el || !el.isConnected) return null;
        if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') return el.value;
        if (el.isContentEditable) return el.textContent;
        return null;
    }
    function setEditorText(el, text) {
        if (!el || !el.isConnected) throw new Error('Editor không tồn tại.');
        el.focus();
        if (el.tagName === 'TEXTAREA') {
            const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
            if (!setter) throw new Error('Không tìm thấy textarea value setter.');
            setter.call(el, text);
        } else if (el.tagName === 'INPUT') {
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
            if (!setter) throw new Error('Không tìm thấy input value setter.');
            setter.call(el, text);
        } else if (el.isContentEditable) {
            const selection = window.getSelection();
            const range = document.createRange();
            range.selectNodeContents(el);
            selection.removeAllRanges();
            selection.addRange(range);
            const inserted = document.execCommand('insertText', false, text);
            if (!inserted) throw new Error('Không nhập được contenteditable.');
        } else { throw new Error('Editor không được hỗ trợ.'); }
        el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    function simulateSlashKey(el) {
        if (destroyed || !el || !el.isConnected) return false;
        try {
            el.focus();
            const options = { key: '/', code: 'Slash', keyCode: 191, which: 191, bubbles: true, cancelable: true, repeat: false };
            el.dispatchEvent(new KeyboardEvent('keydown', options));
            if (!destroyed && el.isConnected) el.dispatchEvent(new KeyboardEvent('keyup', options));
            return true;
        } catch (e) { console.error('[Pancake Auto] Slash key lỗi:', e); return false; }
    }

    function getSendArrowPaths() {
        const targetPath = normalizePath(SEND_ARROW_PATH);
        return Array.from(document.querySelectorAll('path')).filter(p => p.isConnected && normalizePath(p.getAttribute('d')) === targetPath);
    }
    function getSendArrowClickTarget(path) {
        if (!path || !path.isConnected) return null;
        let current = path;
        while (current && current !== document.body) {
            if (isElementVisible(current) && (current.tagName === 'BUTTON' || current.tagName === 'A' || current.getAttribute('role') === 'button')) return current;
            current = current.parentElement;
        }
        current = path.parentElement;
        while (current && current !== document.body) {
            if (isElementVisible(current) && (current.tagName === 'SPAN' || current.tagName === 'DIV')) return current;
            current = current.parentElement;
        }
        return null;
    }
    function getPreviewSendArrow() {
        const previewInput = getPreviewInput();
        if (!previewInput) return null;
        const paths = getSendArrowPaths();
        if (!paths.length) return null;
        let current = previewInput.parentElement;
        while (current && current !== document.body) {
            const matchingPaths = paths.filter(p => current.contains(p));
            if (matchingPaths.length === 1) {
                const target = getSendArrowClickTarget(matchingPaths[0]);
                if (target && current.contains(target)) return target;
            }
            current = current.parentElement;
        }
        return null;
    }
    function getComposerSendArrow() {
        const composer = getComposer();
        if (!composer) return null;
        const previewInput = getPreviewInput();
        const paths = getSendArrowPaths().filter(path => {
            if (previewInput && previewInput.isConnected) {
                let current = previewInput.parentElement;
                while (current && current !== document.body) {
                    if (current.contains(path) && current.querySelector('#previewReplyInput')) return false;
                    current = current.parentElement;
                }
            }
            return true;
        });
        let current = composer.parentElement;
        while (current && current !== document.body) {
            const matchingPaths = paths.filter(p => current.contains(p));
            if (matchingPaths.length === 1) {
                const target = getSendArrowClickTarget(matchingPaths[0]);
                if (target && current.contains(target)) return target;
            }
            current = current.parentElement;
        }
        return null;
    }
    async function clickComposerSendArrow(flowId, gen = null, expected = null) {
        let button = await waitFor(getComposerSendArrow, CONFIG.ELEMENT_TIMEOUT_MS, gen);
        if (gen !== null) assertNotAborted(gen);
        if (!button) throw new Error('Không tìm thấy nút mũi tên gửi composer.');
        if(expected?.commentProof){
            await guardComment(expected,flowId,gen,'composer-send');
            checkCommentNow(expected,gen);
            button=getComposerSendArrow();
            const editor=getComposer();
            if(!button?.isConnected||!editor||!expected.commentDraft||
                String(getEditorText(editor)||'').trim()!==expected.commentDraft)
                throw new Error('CMT: nội dung hoặc nút gửi đã thay đổi.');
        }else if (expected && typeof expected === 'object') assertOpenedNameStill(expected, flowId, gen);

        if(expected?.sendTags)validateSendTags(expected,gen,flowId);
        if(expected?.messDraft!==undefined){
            button=getComposerSendArrow();
            const editor=getComposer();
            if(!button?.isConnected||!editor||!expected.messDraft||expected.messDraft==='/.'||
                String(getEditorText(editor)||'').trim()!==expected.messDraft)
                throw new Error('Ô soạn hoặc nội dung đã thay đổi. Chưa gửi /.');
        }
        if (expected?.capturePanel) {
            expected.panel=captureCommentPanel();
            if(expected.slashGuard){
                if(pendingSlash.has(expected.slashGuard))throw new Error('Lượt / trước đang chờ đối soát.');
                pendingSlash.add(expected.slashGuard);
            }
        }
        if(expected?.cloneAttempt)expected.cloneAttempt.cloneSendStarted=true;
        if (!triggerElementAction(button)) throw new Error('Không click được mũi tên gửi composer.');
    }
    async function clickPreviewSendArrow(flowId, gen, attempt, beforeClick) {
        const button = await waitFor(getPreviewSendArrow, CONFIG.ELEMENT_TIMEOUT_MS, gen);
        if (gen !== null) assertNotAborted(gen);
        if (!button) throw new Error('Không tìm thấy nút mũi tên trong khung preview.');

        if (!await waitPreviewIdentity(attempt, flowId, gen, 'before-click')) return false;
        if (gen !== null) assertNotAborted(gen);
        const current = getPreviewSendArrow();
        if (!current || !beforeClick(current)) return false;
        if (!triggerElementAction(current)) throw new Error('Không click được mũi tên gửi preview.');
        return true;
    }
    function isClosingContainer(el) {
        // Đi hết chuỗi cha: modal đang đóng/ẩn ở bất kỳ cấp nào cũng phải bị coi là đã đóng.
        let n = el;
        while (n && n !== document.body && n !== document.documentElement) {
            if (n.getAttribute && n.getAttribute('aria-hidden') === 'true') return true;
            const cls = n.classList;
            if (cls && (cls.contains('ant-zoom-leave') || cls.contains('ant-fade-leave') ||
                cls.contains('ant-modal-wrap-hidden') || cls.contains('ant-zoom-leave-active'))) return true;
            const s = n.style;
            if (s && (s.display === 'none' || s.visibility === 'hidden')) return true;
            n = n.parentElement;
        }
        return false;
    }
    // 2.0.32: tên người nhận trên DOM chỉ là tín hiệu phụ, nguồn chính là store.
    function recipientMatches(attempt, recipient) {
        if (!recipient) return true;
        const name = normalizeText(recipient.textContent);
        const header = normalizeText(getHeaderCustomerName());
        if (name && header && name === header) return true;
        return storeMatchesCustomer(attempt?.customer) !== false;
    }
    function isPreviewPanelOpen() {
        return Array.from(document.querySelectorAll('#previewReplyInput, .modal-preview__title')).some(el =>
            isElementVisible(el) && !el.closest('[aria-hidden="true"]') && !isClosingContainer(el));
    }
    function getPreviewPanelRoot() {
        const preview = document.getElementById('previewReplyInput');
        if (!preview || !preview.isConnected) return null;
        let n = preview.parentElement;
        let best = n;
        while (n && n !== document.body) {
            if (n.getAttribute && (n.getAttribute('role') === 'dialog' || (n.className && String(n.className).includes('modal')))) return n;
            if (n.querySelector && n.querySelector('#previewReplyInput')) best = n;
            n = n.parentElement;
        }
        return best;
    }
    function fireDomClick(el) {
        if (!el || !el.isConnected) return false;
        const rect = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : { left: 0, top: 0, width: 0, height: 0 };
        const x = rect.left + (rect.width || 2) / 2;
        const y = rect.top + (rect.height || 2) / 2;
        const base = { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, screenX: x, screenY: y, button: 0, buttons: 1 };
        try {
            if (window.PointerEvent) {
                el.dispatchEvent(new PointerEvent('pointerdown', { ...base, pointerId: 1, pointerType: 'mouse' }));
            }
        } catch {}
        try { el.dispatchEvent(new MouseEvent('mousedown', base)); } catch {}
        try {
            if (window.PointerEvent) {
                el.dispatchEvent(new PointerEvent('pointerup', { ...base, pointerId: 1, pointerType: 'mouse', buttons: 0 }));
            }
        } catch {}
        try { el.dispatchEvent(new MouseEvent('mouseup', { ...base, buttons: 0 })); } catch {}
        try { el.dispatchEvent(new MouseEvent('click', { ...base, buttons: 0 })); } catch {}
        try { if (typeof el.click === 'function') el.click(); } catch {}
        return true;
    }
    function normalizeSvgPath(d) { return String(d || '').replace(/[^0-9a-zA-Z.,-]/g, '').toUpperCase(); }
    function getPreviewCloseButton() {
        const visible = el => !!el && el.isConnected && isElementVisible(el);
        // Nút đóng phải thuộc đúng modal preview, tránh bấm nhầm modal khác (tag, filter...).
        const inPreviewModal = el => {
            const modal = el.closest('.ant-modal, .ant-modal-content, .ant-modal-wrap');
            if (!modal) return false;
            return !!modal.querySelector('#previewReplyInput, .modal-preview__title, .preview-title__action');
        };
        const preview = getPreviewInput() || Array.from(document.querySelectorAll('#previewReplyInput')).find(isElementVisible);
        const modal = preview && (preview.closest('.ant-modal-content')
            || preview.closest('.ant-modal-body')
            || preview.closest('.ant-modal')
            || getPreviewPanelRoot());
        const scopes = [modal, document].filter(Boolean);
        const selectors = [
            '.preview-title__action svg.close-icon',
            '.modal-preview__title svg.close-icon',
            '.modal-preview__title [class*="close"]',
            '.preview-title__action [class*="close"]',
            '[class*="close-icon"]',
            '.ant-modal-close',
            '.ant-modal-close-x',
            'button[aria-label*="close" i]',
            '[role="button"][aria-label*="close" i]',
            'button[aria-label*="đóng" i]'
        ];
        for (const scope of scopes) {
            for (const sel of selectors) {
                const el = Array.from(scope.querySelectorAll(sel)).find(x => visible(x) && (scope !== document || inPreviewModal(x)));
                if (el) return el;
            }
        }
        // Dự phòng cuối: khớp đúng path X của Pancake (PREVIEW_CLOSE_PATH), không phụ thuộc class.
        const want = normalizeSvgPath(CONFIG.PREVIEW_CLOSE_PATH);
        if (want) {
            for (const scope of scopes) {
                const hit = Array.from(scope.querySelectorAll('svg path')).find(p => {
                    if (normalizeSvgPath(p.getAttribute('d')) !== want) return false;
                    const svg = p.closest('svg');
                    return visible(svg) && (scope !== document || inPreviewModal(svg));
                });
                if (hit) return hit.closest('svg') || hit;
            }
        }
        return null;
    }
    function pressEscape() {
        try {
            for (const target of [document, document.body, document.activeElement].filter(Boolean)) {
                target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true }));
                target.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true }));
            }
        } catch {}
    }
    function clickPreviewMask() {
        const preview = getPreviewInput() || Array.from(document.querySelectorAll('#previewReplyInput')).find(isElementVisible);
        const wrap = preview?.closest('.ant-modal-wrap') || document.querySelector('.ant-modal-wrap');
        if (!wrap) return false;
        const rect = wrap.getBoundingClientRect();
        const x = rect.left + 8, y = rect.top + 8; // góc mask, chắc chắn ngoài khung nội dung
        try {
            wrap.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window, clientX: x, clientY: y }));
            wrap.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, view: window, clientX: x, clientY: y, buttons: 0 }));
            wrap.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, clientX: x, clientY: y }));
            return true;
        } catch { return false; }
    }
    // 2.0.28: đóng khung preview bằng nhiều cách, không bỏ cuộc chỉ vì thiếu svg.close-icon.
    async function closePreviewPanel(flowId, gen = null, rounds = null) {
        const total = Math.max(1, rounds || CONFIG.PREVIEW_CLOSE_ROUNDS || 3);
        if (!isPreviewPanelOpen()) return true;
        await waitFor(() => (isPreviewPanelOpen() ? null : true), CONFIG.PREVIEW_CLOSE_WAIT_MS || 400, gen);
        for (let round = 1; round <= total; round++) {
            if (!isPreviewPanelOpen()) return true;
            if (round === 1) {
                const icon = getPreviewCloseButton() || await waitFor(getPreviewCloseButton, 1200, gen);
                if (icon) fireDomClick(icon);
                else { pressEscape(); }
            } else if (round === 2) {
                pressEscape();
            } else {
                const icon = getPreviewCloseButton();
                if (icon) fireDomClick(icon);
                else clickPreviewMask();
            }
            const closed = await waitFor(() => (isPreviewPanelOpen() ? null : true), round === 1 ? 1500 : 900, gen);
            if (closed) return true;
        }
        if (isPreviewPanelOpen()) {
            console.warn('[Pancake Auto] Flow', flowId, 'PREVIEW-CLOSE: không đóng được khung preview sau', total, 'lần thử.');
            return false;
        }
        return true;
    }
    async function dismissFailedPreview(flowId, gen = null) {
        await closePreviewPanel(flowId, gen);
        const key = getF1ItemKey(claimedConversation);
        if (key) rememberSkipKey(key);

    }

    function stopSuggestionObserver() { if (suggestionObserver) { suggestionObserver.disconnect(); suggestionObserver = null; } }
    function getSuggestionList() {
        const list = document.getElementById('qr_autocomplete');
        if (!list || !list.isConnected || !isElementVisible(list)) return null;
        return list;
    }
    function getSelectedSuggestion() {
        const list = getSuggestionList();
        if (!list) return null;
        const item = list.querySelector('li.suggestion-element.select');
        if (!item || !item.isConnected || !isElementVisible(item)) return null;
        return item;
    }
    function getSuggestionShortcut(item) { if (!item) return ''; return String(item.querySelector('.shortcut-tag')?.textContent || '').trim(); }
    function findSelectedSuggestion(command) {
        const item = getSelectedSuggestion();
        if (!item) return null;
        if (command === '/') return item;
        const shortcut = getSuggestionShortcut(item);
        return shortcut === command ? item : null;
    }
    function createSuggestionWaiter(command, timeout = CONFIG.SUGGESTION_TIMEOUT_MS, gen = null) {
        stopSuggestionObserver();
        let finished = false, timeoutId = null, resolvePromise;
        const promise = new Promise(resolve => { resolvePromise = resolve; });
        const finish = value => { if (finished) return; finished = true; if (timeoutId !== null) clearTimeout(timeoutId); stopSuggestionObserver(); resolvePromise(value); };
        const scan = () => {
            if (destroyed || finished) return;
            if (gen !== null && gen !== abortGeneration) { finish(null); return; }
            const item = findSelectedSuggestion(command);
            if (item) finish(item);
        };
        suggestionObserver = new MutationObserver(scan);
        suggestionObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
        scan();
        if(!finished)timeoutId = setTimeout(() => finish(null), timeout);
        return { promise, cancel() { finish(null); } };
    }
    async function clickSelectedSuggestion(item, command, flowId, gen = null) {
        if (gen !== null) assertNotAborted(gen);
        if (!item || !item.isConnected) throw new Error('Suggestion không còn tồn tại.');
        if (!item.matches('li.suggestion-element.select')) throw new Error('Suggestion không còn trạng thái select.');
        const shortcut = getSuggestionShortcut(item);
        if (command !== '/' && shortcut !== command) throw new Error('Suggestion không đúng command.');
        const clickTarget = item.querySelector('.suggestion-row') || item.querySelector('.suggestion-content') || item;
        if (!clickTarget || !clickTarget.isConnected) throw new Error('Không tìm thấy vùng click suggestion.');
        if (gen !== null) assertNotAborted(gen);

        if (!triggerElementAction(clickTarget)) throw new Error('Không click được suggestion.');
        if (gen !== null) await abortableSleep(CONFIG.WAIT_AFTER_SUGGESTION_CLICK_MS, gen); else await sleep(CONFIG.WAIT_AFTER_SUGGESTION_CLICK_MS);
        return !destroyed;
    }
    function checkCommentNow(expected,gen){
        if(gen!==null)assertNotAborted(gen);
        const proof=expected?.commentProof;
        if(!proof||destroyed||previewIdentity(proof)!=='OK')throw new Error('CMT: khung comment thay đổi trong lúc thao tác.');
    }
    async function guardComment(expected,flowId,gen,stage){
        if(!expected?.commentProof){assertOpenedNameStill(expected,flowId,gen);return}
        const proof=expected.commentProof;
        expected.guardStage=stage;
        if(!await waitPreviewIdentity(proof,flowId,gen,stage))
            throw new Error('CMT: không xác minh được khách ở bước '+stage);
        checkCommentNow(expected,gen);
    }
    async function sendComposerCommand(command,activateSlashMenu,flowId,gen=null,expectedName=null){
        try{return await composeAndSend(command,activateSlashMenu,flowId,gen,expectedName)}
        finally{
            if(expectedName&&typeof expectedName==='object'){
                delete expectedName.messDraft;
                delete expectedName.sendTags;
            }
            if(tagDropdownOpenedByScript&&(gen===null||gen===abortGeneration))await closeTagDropdown(gen);
        }
    }
    async function composeAndSend(command, activateSlashMenu, flowId, gen = null, expectedName = null) {
        if (gen !== null) assertNotAborted(gen);
        const guard=command==='/'&&!!expectedName?.commentProof;
        if(!guard)assertOpenedNameStill(expectedName,flowId,gen);
        if(expectedName?.sendTags)validateSendTags(expectedName,gen,flowId);
        let composer = await waitFor(getComposer, CONFIG.ELEMENT_TIMEOUT_MS, gen);
        if (!composer) throw new Error('Không tìm thấy #replyBoxComposer.');
        const retrySlash = command === '/' || command === '/.' || command === "/'";
        const retryMs = retrySlash ? (CONFIG.SLASH_SUGGESTION_RETRY_MS || 200) : CONFIG.SUGGESTION_TIMEOUT_MS;
        let selected = null;
        const slashDeadline = Date.now() + (CONFIG.PREVIEW_SEND_TIMEOUT_MS || 15000);
        for (;;) {
            if (gen !== null) assertNotAborted(gen);
            if(!guard)assertOpenedNameStill(expectedName,flowId,gen);
            if (retrySlash && Date.now() >= slashDeadline) {
                throw new Error('Timeout 15s chờ suggestion ' + command);
            }
            composer = await waitFor(getComposer, CONFIG.ELEMENT_TIMEOUT_MS, gen);
            if (!composer) throw new Error('Không tìm thấy #replyBoxComposer.');
            if(guard){
                await guardComment(expectedName,flowId,gen,'composer-input');
                checkCommentNow(expectedName,gen);
                composer=getComposer();
                if(!composer?.isConnected)throw new Error('CMT: mất ô soạn thảo.');
            }
            const waitSug = retrySlash ? Math.min(1500, Math.max(300, slashDeadline - Date.now())) : retryMs;
            const suggestionWaiter = createSuggestionWaiter(command, waitSug, gen);
            try {
                composer.focus();
                try { setEditorText(composer, ''); } catch {}
                if (activateSlashMenu) simulateSlashKey(composer);
                setEditorText(composer, command);
                selected = await suggestionWaiter.promise;
            } finally {
                suggestionWaiter.cancel();
                stopSuggestionObserver();
            }
            if (selected) break;
            if (!retrySlash) throw new Error(`Timeout chờ suggestion SELECT cho ${JSON.stringify(command)}.`);

            if(guard){
                await guardComment(expectedName,flowId,gen,'composer-input');
                checkCommentNow(expectedName,gen);
                const draft=String(getEditorText(getComposer())||'').trim();
                if(draft&&draft!==command)throw new Error('CMT: nội dung đã đổi khi chờ gợi ý.');
            }
            try {
                composer = getComposer();
                if (composer) { composer.focus(); setEditorText(composer, ''); }
            } catch {}
        }
        if (gen !== null) assertNotAborted(gen);
        if(guard){
            await guardComment(expectedName,flowId,gen,'composer-suggestion');
            checkCommentNow(expectedName,gen);
            const current=findSelectedSuggestion(command);
            if(current!==selected){
                const shortcut=getSuggestionShortcut(selected);
                if(!current||!shortcut||shortcut!==getSuggestionShortcut(current)||
                    !selected.textContent?.trim()||current.textContent!==selected.textContent)
                    throw new Error('CMT: gợi ý đã thay đổi.');
                selected=current;
            }
        }else assertOpenedNameStill(expectedName,flowId,gen);
        const clicked = await clickSelectedSuggestion(selected, command, flowId, gen);
        if (!clicked || destroyed) {
            if (expectedName && typeof expectedName === 'object') throw new Error('Không chọn được suggestion cho hội thoại đã xác nhận ID.');
            return;
        }
        composer = await waitFor(() => {
            const element = getComposer();
            if (!element) return null;
            const text = String(getEditorText(element) || '').trim();
            if (!text) return null;
            if (text === command) return null;
            return element;
        }, CONFIG.SUGGESTION_TIMEOUT_MS, gen);
        if (gen !== null) assertNotAborted(gen);
        if (!composer) throw new Error('Composer chưa nhận nội dung suggestion.');
        if(guard)expectedName.commentDraft=String(getEditorText(composer)||'').trim();
        else if (expectedName && typeof expectedName === 'object') assertOpenedNameStill(expectedName, flowId, gen);
        if(command==='/.'&&expectedName&&typeof expectedName==='object')
            expectedName.messDraft=String(getEditorText(composer)||'').trim();
        await clickComposerSendArrow(flowId, gen, expectedName);
    }

    function isCommentReplyActionBtn(button) {
        if (!button || !isElementVisible(button)) return false;
        const outline = normalizePath(COMMENT_ACTION_PATH);
        const filledPrefix = normalizePath(COMMENT_ACTION_FILLED_PREFIX);
        return Array.from(button.querySelectorAll('svg path')).some(path => {
            const d = normalizePath(path.getAttribute('d'));
            return d === outline || d.includes(outline) || d.includes(filledPrefix);
        });
    }
    function isCommentActionFilledGreen(button) {
        if (!button) return false;
        const filledPrefix = normalizePath(COMMENT_ACTION_FILLED_PREFIX);
        return Array.from(button.querySelectorAll('svg path')).some(path => {
            const d = normalizePath(path.getAttribute('d'));
            return d.includes(filledPrefix);
        });
    }
    function getCommentActionButtons() {
        return Array.from(document.querySelectorAll('span.comment-action-btn')).filter(isCommentReplyActionBtn);
    }
    function getBottomCommentActionButton() {
        const buttons = getCommentActionButtons();
        return buttons.length ? buttons[buttons.length - 1] : null;
    }
    // Bắt cmt đẩy (chỉ F1): kiểm tra lịch sử TRƯỚC khi nhập /' vào preview.
    function getPreviewHistoryBody() {
        const input = getPreviewInput();
        if (!input) return null;
        const modal = input.closest('.ant-modal-content') || input.closest('.ant-modal-body') || input.closest('.ant-modal');
        const body = modal?.querySelector('.modal-preview__body');
        return body && isElementVisible(body) ? body : null;
    }
    // Chỉ đọc lựa chọn hiện tại. Cache API không chứng minh hội thoại đang mở.
    // Keep the comment key only as a local receipt/deduplication key.
    const pendingSlash=new Set();
    let commentNavigation=0;
    function noteCommentNavigation(e){
        if(e.isTrusted&&e.target?.closest?.('.conversation-list-item'))commentNavigation++;
    }
    addManagedEventListener(window,'pointerdown',noteCommentNavigation,true);
    function captureCommentPanel(){return {nav:commentNavigation}}
    function rowCustomer(item){
        if(!item)return null;
        const a=readIdentityAvatar(item);
        if(a.conflict)return null;
        const pair=a.pair||getIdentityRow(item);
        if(!pair || (a.customer&&a.customer!==pair.customer))return null;
        return pair;
    }
    let noIdentityWarned=false;
    function warnNoIdentityOnce(){
        if(noIdentityWarned)return;
        noIdentityWarned=true;
        console.info('[Pancake Auto] Chưa đọc được page/khách của hội thoại → vẫn chạy đủ quy trình, không chặn.');
    }
    function customerStatus(expected,comment,allowHeaderOnly=false){
        const target=expected?.customer;
        if(expected?.panel && expected.panel.nav!==commentNavigation)return 'NAV_CONFLICT';
        // 2.0.32: bỏ hẳn xác minh DOM. 2.0.34: chưa đọc được danh tính -> OK, chạy tiếp.
        if(!target||target.anon||!identityId(target.page)||!identityId(target.customer)){ warnNoIdentityOnce(); return 'OK'; }
        const ok=storeMatchesCustomer(target);
        if(ok===null){ warnNoStoreOnce(); return 'OK'; } // không đọc được store -> không chặn
        if(!ok)return 'CUSTOMER_CONFLICT';
        const st=storeConversation();
        if(st&&st.type){
            if(comment&&st.type==='INBOX')return 'ROW_CONFLICT';
            if(!comment&&st.type==='COMMENT')return 'ROW_CONFLICT';
        }
        return 'OK';
    }
    function previewIdentity(attempt){
        if(!attempt)return 'NO_TARGET';
        attempt.panelOnly=false;
        return customerStatus(attempt,true,true);
    }
    // Only fixed codes are transmitted. Never transmit the conversation, URL or customer.
    function previewReady(){
        try{window.dispatchEvent(new CustomEvent('pkd-chia-ready',{detail:'2.0.37'}))}catch{}
    }
    addManagedEventListener(window,'pkd-chia-ping',previewReady,false);
    previewReady();
    function tracePreview(flowId,stage,state,reason,ms) {
        try {
            window.dispatchEvent(new CustomEvent('pkd-chia-preview',{detail:JSON.stringify({
                flow:Number.isSafeInteger(flowId)?flowId:null,stage,state,reason,ms:Math.round(ms)
            })}));
        } catch {}
    }
    async function waitPreviewIdentity(attempt, flowId, gen, stage) {
        const started=performance.now(), after=stage==='after-slash';
        let firstBad='', since=null, lastRoot=null, lastButton=null, reason='NO_TARGET',lastProof=null;
        const composerStage=stage.startsWith('composer-');
        const report=(state,why)=>tracePreview(flowId,stage,state,why,performance.now()-started);
        while(!destroyed && performance.now()-started<(composerStage?4000:8000)){
            if(gen!==null)assertNotAborted(gen);
            reason=previewIdentity(attempt);
            if(reason==='OK'){
                const root=document.querySelector('.selected-customer');
                const button=getBottomCommentActionButton();
                if(since===null || root!==lastRoot || button!==lastButton || lastProof!==attempt.panelOnly){
                    lastProof=attempt.panelOnly;
                    since=performance.now();lastRoot=root;lastButton=button;
                }
                if((!after&&!firstBad&&!attempt.panelOnly)||performance.now()-since>=CONFIG.PUSH_CMT_OPEN_SETTLE_MS){
                    const finalCheck=previewIdentity(attempt);
                    if(finalCheck==='OK' && lastProof===attempt.panelOnly){
                        if(attempt.panelOnly)report('recovered','CUSTOMER_ROW_NAME');
                        report(firstBad?'recovered':'ready',firstBad||'OK');
                        return true;
                    }
                    reason=finalCheck;
                }
            }
            if(reason!=='OK'){
                since=null;
                if(!firstBad){firstBad=reason;report('wait',reason)}
                // A navigation, a different selected comment or conflicting ownership stops this flow.
                // Wait through a transient header update, then validate again before clicking.
                const transient=(after||composerStage)&&reason==='HEADER_CONFLICT';
                if(reason==='NO_TARGET'||(reason.endsWith('CONFLICT')&&!transient))break;
            }
            if(gen!==null)await abortableSleep(60,gen);else await sleep(60);
        }
        if(gen!==null)assertNotAborted(gen);
        const why=reason==='OK'?'UNSTABLE':reason;
        const failed=performance.now()-started>=(composerStage?4000:8000)?'timeout':'stop';
        report(failed,why);
        console.warn('[Pancake Auto] Flow',flowId,'PREVIEW-ID',stage,why,failed,
            '· Không đủ xác nhận để tiếp tục. Không tự gửi lại /.');
        return false;
    }
    function hasNewCustomerPreview(attempt) {
        const customer = attempt.customer;
        if (previewIdentity(attempt) !== 'OK') return false;
        const body = getPreviewHistoryBody();
        if (!body) return false;
        if (Array.from(body.querySelectorAll('.ant-spin-spinning, [aria-busy="true"]')).some(isElementVisible)) return false;
        const notice = body.querySelector('.notification-container.no-history');
        const content = notice?.querySelector('.content');
        if (!notice || !content || !isElementVisible(notice) || !isElementVisible(content)) return false;
        if (!normalizeText(content.textContent).includes('chưa có lịch sử tin nhắn với khách hàng này')) return false;
        // Nếu preview có avatar định danh khách, không chấp nhận marker của khách khác.
        const identity = getCustomerIdentity(notice);
        return !identity || sameCustomer(customer, identity);
    }
    function historyEvidence(body) {
        if (!body || body.querySelector('.notification-container.no-history') ||
            Array.from(body.querySelectorAll('.ant-spin-spinning, [aria-busy="true"]')).some(isElementVisible)) return '';
        const bubbles = body.querySelectorAll('[data-message-id], .message-item, .message-bubble, .message-content, .chat-message, .message-text');
        if (Array.from(bubbles).some(el => isElementVisible(el) &&
            (el.textContent.trim() || el.querySelector('img, video, audio, a[href]')))) return 'message';
        // Giao diện khác: chỉ dùng nhánh chờ cũ khi đã có nội dung hiển thị.
        const text = String(body.innerText || '').trim();
        if (!text || /chưa có lịch sử|đang tải|loading|vui lòng chờ|không thể tải|thử lại|đã xảy ra lỗi/i.test(text)) return '';
        return 'content';
    }
    async function waitNewCustomerPreview(attempt, gen) {
        let since = null, previous = '', previousBody = null;
        const status = await waitFor(() => {
            const state = previewIdentity(attempt);
            if (state.endsWith('CONFLICT')) return state;
            const body = getPreviewHistoryBody();
            let signal = '';
            if (state === 'OK' && body)
                signal = hasNewCustomerPreview(attempt) ? 'new' : historyEvidence(body);
            if (!signal || signal !== previous || body !== previousBody) {
                previous = signal;
                previousBody = body;
                since = Date.now();
            }
            if (!signal) return null;
            const ms = signal === 'content' ? CONFIG.PUSH_CMT_HISTORY_WAIT_MS :
                signal === 'message' ? 350 : CONFIG.PUSH_CMT_HISTORY_STABLE_MS;
            return Date.now() - since >= ms ? signal : null;
        }, 8000, gen);
        if (gen !== null) assertNotAborted(gen);
        if (status === 'new' && hasNewCustomerPreview(attempt)) return true;
        if ((status === 'message' || status === 'content') && previewIdentity(attempt) === 'OK' &&
            getPreviewHistoryBody() === previousBody && historyEvidence(previousBody) === status) return false;
        console.warn('[Pancake Auto] PREVIEW-ID history', status || 'EMPTY_OR_LOADING', 'chưa xác nhận lịch sử');
        return null;
    }
    async function openPreviewAndFill(flowId, gen = null, attempt = null) {
        if (gen !== null) assertNotAborted(gen);
        if (isHistoryComment(attempt)) {
            const correctCustomer = () => previewIdentity(attempt) === 'OK';
            if (!await waitPreviewIdentity(attempt, flowId, gen, 'after-slash')) {
                // waitPreviewIdentity already reported the precise reason.
                return 'preview-pending';
            }
            // Nếu modal thực sự đang mở, không click thêm làm đóng modal.
            // Chỉ tiếp tục khi modal hiện tại có tên người nhận đúng với header.
            if (isPreviewPanelOpen()) {
                const activeInput = await waitFor(getPreviewInput, CONFIG.PUSH_CMT_OPEN_WAIT_MS, gen);
                const recipient = activeInput?.closest('.ant-modal-content')?.querySelector('.recipient-name');
                if (!activeInput || !recipientMatches(attempt, recipient) || !correctCustomer()) {
                    console.warn(`[Pancake Auto] Flow ${flowId}: PREVIEW đang mở nhưng không xác minh được người nhận; dừng.`);
                    return 'preview-pending';
                }
            } else {
                for (let n = 1; n <= 2; n++) {
                    if (gen !== null) assertNotAborted(gen);
                    if (!await waitPreviewIdentity(attempt, flowId, gen, 'open')) return 'preview-pending';
                    if (isPreviewPanelOpen()) break;
                    const btn = await waitFor(() => correctCustomer() && getBottomCommentActionButton(), CONFIG.PUSH_CMT_OPEN_WAIT_MS, gen);
                    if (gen !== null) assertNotAborted(gen);
                    if (!btn || !correctCustomer()) {
                        console.warn(`[Pancake Auto] Flow ${flowId}: PREVIEW không tìm được nút comment-action đúng khách (lần ${n}).`);
                        return 'preview-pending';
                    }
                    if (isPreviewPanelOpen()) break;

                    if (!correctCustomer() || btn !== getBottomCommentActionButton() || !triggerElementAction(btn)) return 'preview-pending';
                    if (await waitFor(() => isPreviewPanelOpen(), CONFIG.PUSH_CMT_OPEN_WAIT_MS, gen)) break;
                }
            }
        } else if (isPreviewPanelOpen()) {
            // 2.0.28: chỉ coi là "mở sẵn" khi đúng khung preview đang hiển thị.
            // Trước đây chỉ cần tồn tại svg.close-icon ở bất kỳ đâu là bỏ luôn comment.
            console.warn(`[Pancake Auto] Flow ${flowId}: preview đang mở sẵn -> đóng rồi bỏ lượt này.`);
            await dismissFailedPreview(flowId, gen);
            return 'preview-skip';
        }
        if (!isHistoryComment(attempt)) {
            const button = await waitFor(getBottomCommentActionButton, CONFIG.ELEMENT_TIMEOUT_MS, gen);
            if (gen !== null) assertNotAborted(gen);
            if (!button) throw new Error('Không tìm thấy nút mở preview.');

            if (!await waitPreviewIdentity(attempt, flowId, gen, 'open') || button !== getBottomCommentActionButton() ||
                previewIdentity(attempt) !== 'OK') return 'preview-pending';
            if (!triggerElementAction(button)) throw new Error('Không click được nút preview.');
        }
        let previewInput = await waitFor(getPreviewInput, isHistoryComment(attempt) ? CONFIG.PUSH_CMT_OPEN_WAIT_MS : CONFIG.ELEMENT_TIMEOUT_MS, gen);
        if (gen !== null) assertNotAborted(gen);
        if (!previewInput) {
            if (isHistoryComment(attempt)) {
                console.warn(`[Pancake Auto] Flow ${flowId}: PREVIEW đã click nhưng không thấy textarea hiển thị; dừng, không gửi lại /.`);
                return 'preview-pending';
            }
            throw new Error('Không thấy #previewReplyInput.');
        }
        if (isHistoryComment(attempt)) {
            const recipient = previewInput.closest('.ant-modal-content')?.querySelector('.recipient-name');
            if (!recipientMatches(attempt, recipient)) {
                console.warn(`[Pancake Auto] Flow ${flowId}: PREVIEW tên người nhận không khớp header; dừng.`);
                return 'preview-pending';
            }


            const isNew = await waitNewCustomerPreview(attempt, gen);
            if (isNew === null) return 'preview-pending';

            if (!await waitPreviewIdentity(attempt, flowId, gen, 'history')) {
                console.warn(`[Pancake Auto] Flow ${flowId}: PREVIEW đổi khách trong lúc kiểm tra lịch sử; dừng an toàn.`);
                return 'preview-pending';
            }
            if (!isNew) {
                // Không có marker khách mới: tuyệt đối không nhập/gửi /' ở preview.
                // Đóng preview chưa gửi, rồi tìm INBOX hiện có bằng luồng clone gốc.

                if (!historyEvidence(getPreviewHistoryBody()) || !await closeConfirmedPreview(attempt, flowId, gen, 'preview chưa gửi')) {
                    console.warn(`[Pancake Auto] Flow ${flowId}: không xác nhận được preview hoặc chưa đóng được; dừng an toàn.`);
                    return 'preview-pending';
                }


                return 'clone-existing';
            }

        }
        const retryMs = CONFIG.SLASH_SUGGESTION_RETRY_MS || 200;
        const fillDeadline = Date.now() + (CONFIG.PREVIEW_SEND_TIMEOUT_MS || 15000);
        let selected = null;
        while (Date.now() < fillDeadline) {
            if (gen !== null) assertNotAborted(gen);
            previewInput = await waitFor(getPreviewInput, CONFIG.ELEMENT_TIMEOUT_MS, gen);
            if (!previewInput) throw new Error('Không thấy #previewReplyInput.');
            const waitMs = Math.min(CONFIG.SUGGESTION_TIMEOUT_MS || 5000, Math.max(300, fillDeadline - Date.now()));
            const suggestionWaiter = createSuggestionWaiter(CONFIG.PREVIEW_TEXT, waitMs, gen);
            try {
                previewInput.focus();
                try { setEditorText(previewInput, ''); } catch {}
                setEditorText(previewInput, CONFIG.PREVIEW_TEXT);

                selected = await suggestionWaiter.promise;
            } finally {
                suggestionWaiter.cancel();
                stopSuggestionObserver();
            }
            if (selected) break;

            try {
                previewInput = getPreviewInput();
                if (previewInput) { previewInput.focus(); setEditorText(previewInput, ''); }
            } catch {}
            if (gen !== null) await abortableSleep(retryMs, gen); else await sleep(retryMs);
        }
        if (!selected) {
            console.warn(`[Pancake Auto] Flow ${flowId}: /' không ra suggestion trong 15s.`);
            await dismissFailedPreview(flowId, gen);
            return 'preview-skip';
        }
        if (gen !== null) assertNotAborted(gen);
        const clicked = await clickSelectedSuggestion(selected, CONFIG.PREVIEW_TEXT, flowId, gen);
        if (!clicked || destroyed) {
            await dismissFailedPreview(flowId, gen);
            return 'preview-skip';
        }
        if (gen !== null) assertNotAborted(gen);
        previewInput = await waitFor(() => {
            const el = getPreviewInput();
            const text = String(getEditorText(el) || '').trim();
            return el && text && text !== CONFIG.PREVIEW_TEXT ? el : null;
        }, CONFIG.SUGGESTION_TIMEOUT_MS, gen);
        if (gen !== null) assertNotAborted(gen);
        if (!previewInput) {
            console.warn(`[Pancake Auto] Flow ${flowId}: preview chưa nhận nội dung suggestion.`);
            await dismissFailedPreview(flowId, gen);
            return 'preview-skip';
        }
        if (!await waitPreviewIdentity(attempt, flowId, gen, 'suggestion')) return 'preview-pending';
        if (isHistoryComment(attempt) && !hasNewCustomerPreview(attempt)) {
            if (!historyEvidence(getPreviewHistoryBody())) return 'preview-pending';
            if (!await closeConfirmedPreview(attempt, flowId, gen, 'preview chưa gửi')) return 'preview-pending';

            return 'clone-existing';
        }

        let historyChangedBeforeClick = false;
        try {
            const draft = getEditorText(previewInput);
            const sent = await clickPreviewSendArrow(flowId, gen, attempt, button => {
                const modal = previewInput.closest('.ant-modal-content');
                const recipient = modal?.querySelector('.recipient-name');
                if (previewIdentity(attempt) !== 'OK' || previewInput !== getPreviewInput() ||
                    !draft?.trim() || getEditorText(previewInput) !== draft ||
                    (modal && !modal.contains(button)) || (isHistoryComment(attempt) && !recipient) ||
                    (recipient && !recipientMatches(attempt, recipient))) return false;
                if (isHistoryComment(attempt) && !hasNewCustomerPreview(attempt)) {
                    historyChangedBeforeClick = true;
                    throw new Error('PREVIEW: marker khách mới đã biến mất.');
                }
                attempt.flowId=flowId;attempt.clickedAt=Date.now();
                apiTrace(attempt,'CLICK');
                activePreviewAttempt = attempt;
                unresolvedPreviewAttempts.set(attempt.key, attempt);
                pendingSlash.delete(JSON.stringify([attempt.customer.page,attempt.customer.customer]));
                attempt.clicked = true;
                return true;
            });
            if (!sent) {
                console.warn('[Pancake Auto] Flow', flowId, 'PREVIEW-ID: chưa gửi, kiểm tra lại hội thoại, người nhận và nội dung.');
                return 'preview-pending';
            }
        } catch (e) {
            if (isAbortError(e)) throw e;
            if (!attempt?.clicked) {
                if (historyChangedBeforeClick) {
                    if (!historyEvidence(getPreviewHistoryBody())) return 'preview-pending';
                    if (!await closeConfirmedPreview(attempt, flowId, gen, 'preview chưa gửi')) return 'preview-pending';
                    return 'clone-existing';
                }
                console.warn(`[Pancake Auto] Flow ${flowId}: chưa click gửi preview:`, e);
                await dismissFailedPreview(flowId, gen);
                return 'preview-skip';
            }
            // Click có thể đã phát request trước khi lỗi: không kết luận gửi thất bại.
            console.warn(`[Pancake Auto] Flow ${flowId}: click preview chưa rõ kết quả; tiếp tục xác minh API.`);
        }
        return await waitPreviewApiOutcome(attempt, flowId, gen);
    }

    async function closeConfirmedPreview(attempt, flowId, gen, reason = 'API có kết quả xác định', opts = {}) {
        if (gen !== null) assertNotAborted(gen);
        // 2.0.28: khi API đã trả id thì việc gửi đã xong — đóng khung chỉ là dọn UI,
        // không được lấy "đổi khách/đổi row" làm lý do giữ khách nữa.
        const skipIdentity = !!opts.skipIdentity;
        if (!skipIdentity && !await waitPreviewIdentity(attempt, flowId, gen, 'close')) return false;
        if (!isPreviewPanelOpen()) return true;
        // HISTORY chưa gửi: modal không tự đóng vì chưa có thao tác gửi.
        // Chỉ chờ ngắn xem modal tự đóng; vẫn xác minh khách khi chưa gửi.
        const unsentHistory = isHistoryComment(attempt) && !attempt.clicked && reason === 'preview chưa gửi';
        if (!unsentHistory) {
            const closedNaturally = await waitFor(() => !isPreviewPanelOpen(), CONFIG.PREVIEW_CLOSE_WAIT_MS || 400, gen);
            if (gen !== null) assertNotAborted(gen);
            if (closedNaturally) return true;
        }
        if (!skipIdentity && !await waitPreviewIdentity(attempt, flowId, gen, 'close')) return false;
        if (!isPreviewPanelOpen()) return true;
        return await closePreviewPanel(flowId, gen);
    }
    async function waitPreviewApiOutcome(attempt, flowId, gen) {
        const start = attempt.clickedAt || Date.now();
        let lastSecond=-1,completed=false;
        try {
            while (true) {
                if (gen !== null) assertNotAborted(gen);
                if (!attempt.conflict && !attempt.inflight && attempt.state === 'success' && attempt.messageId) {
                    // API đã trả message id => preview ĐÃ gửi. Đóng khung chỉ là dọn UI.
                    const closed = await closeConfirmedPreview(attempt, flowId, gen, 'API xác nhận đã gửi', { skipIdentity: true });
                    if (attempt.conflict || attempt.inflight || attempt.state !== 'success') continue;
                    completed=true;
                    heldComments.delete(attempt.commentId);heldAt.delete(attempt.commentId);
                    if (!closed) {
                        attempt.closeUnverified = true;
                        apiTrace(attempt,'CLOSE_UNVERIFIED');
                        console.warn('[Pancake Auto] PREVIEW-CLOSE', flowId, 'API đã trả id (đã gửi) nhưng khung preview chưa đóng được. Vẫn tính lượt này là ĐÃ GỬI, không giữ khách.');
                        notice(attempt,'Preview đã gửi thành công (API OK). Khung chưa đóng — bấm X/Esc để đóng rồi bật lại F1.',9000);
                        return isAnyManual() ? 'ok' : 'close-unverified';
                    }
                    return 'ok';
                }
                if (!attempt.conflict && !attempt.inflight && attempt.state === 'failed') {
                    if (!await closeConfirmedPreview(attempt, flowId, gen, 'API từ chối preview', { skipIdentity: true })) {
                        apiTrace(attempt,'CLOSE_UNVERIFIED');
                        notice(attempt,'Đã có phản hồi nhưng chưa xác minh được khung Preview. Kiểm tra thủ công.',9000);
                        return 'preview-pending';
                    }
                    if (attempt.conflict || attempt.inflight || attempt.state !== 'failed') continue;
                    completed=true;
                    heldComments.delete(attempt.commentId);
                    unresolvedPreviewAttempts.delete(attempt.key);
                    const key = getF1ItemKey(claimedConversation);
                    if (key) rememberSkipKey(key);

                    return 'preview-skip';
                }
                const elapsed = Date.now() - start;
                const second=Math.floor(elapsed/1000);
                const waitingOne=attempt.requests===1 && attempt.inflight===1 &&
                    !attempt.conflict && !attempt.detached;
                const limit=waitingOne?CONFIG.PREVIEW_MATCHED_MS:CONFIG.PREVIEW_API_MAX_MS;
                if(waitingOne && elapsed>=CONFIG.PREVIEW_API_MAX_MS && elapsed<limit && !attempt.extended){
                    attempt.extended=true;
                    apiTrace(attempt,'WAIT_CONFIRMED_REQUEST');
                }
                if(attempt.conflict || attempt.detached || elapsed>=limit ||
                   (attempt.requests&&!attempt.inflight&&attempt.state==='unknown')){
                    const reason=attempt.conflict?'AMBIGUOUS':attempt.inflight?'BACKGROUND':attempt.requests?'UNKNOWN':'NO_MATCH';
                    holdPreview(attempt);apiTrace(attempt,reason);
                    notice(attempt,holdMessage(attempt),11000);
                    console.warn('[Pancake Auto] PREVIEW-API',flowId,reason,'· Đã trả điều khiển, không tự gửi lại.');
                    return 'preview-pending';
                }
                if(second!==lastSecond && elapsed>=CONFIG.PREVIEW_API_SOFT_MS){
                    lastSecond=second;
                    const status=attempt.requests?'Chờ phản hồi API':'Chưa thấy yêu cầu khớp';
                    notice(attempt,status+' · '+second+'/'+(limit/1000)+' giây · Esc để dừng',2000);
                    if(!attempt.softLogged){attempt.softLogged=true;apiTrace(attempt,attempt.requests?'IN_FLIGHT':'WAIT_MATCH')}
                }
                await new Promise(resolve => {
                    const finish = () => {
                        clearTimeout(timer);
                        if (attempt.wake === finish) delete attempt.wake;
                        waitNudgeFns.delete(cancel);
                        resolve();
                    };
                    const cancel = () => { if (destroyed || (gen !== null && gen !== abortGeneration)) finish(); };
                    const timer = setTimeout(finish, 250);
                    attempt.wake = finish;
                    waitNudgeFns.add(cancel);
                });
            }
        } finally {
            if(!completed&&attempt.clicked)holdPreview(attempt);
            if(completed&&noticeOwner===attempt)clearNotice();
            // Late callbacks only update this attempt. Never click or resume from a callback.
            if (activePreviewAttempt === attempt) activePreviewAttempt = null;
        }
    }
    function setClonePreviewProof(attempt) {
        clonePreviewProof = {
            attempt, customer: attempt.customer, messageId: attempt.messageId,

            verifySince: Date.now(), verified: false, listSeen: false
        };
    }

    async function waitOccupiedAtOpen(flowId, gen) {
        if (skipWaitEnabled) return null;
        if (taggingCommitted) return null;
        if (gen !== null) assertNotAborted(gen);
        if (isSomeoneViewingConversation()) {

            return await skipOccupiedConversation(claimedConversation, flowId, gen);
        }
        return null;
    }
    async function processMess(flowId, gen = null, phoneTarget = null) {
        if (destroyed) return 'done';
        phoneTarget ||= snapshotPhoneTarget(claimedConversation)
            || { phoneTarget: true, key: '', name: '', customer: null, isComment: false, hadPhone: false, identityFrom: 'none' };
        const expectedName = phoneTarget;
        if(phoneTarget)phoneTarget.isComment=false;
        let nameOk = await ensureOpenedNameMatches(claimedConversation, flowId, gen, phoneTarget);
        if(!nameOk && phoneTarget && !phoneTarget.customer){
            const late = identityFallback(claimedConversation);
            if(late){
                phoneTarget.customer = { page: late.page, customer: late.customer };
                phoneTarget.identityFrom = late.from;
                nameOk = await ensureOpenedNameMatches(claimedConversation, flowId, gen, phoneTarget);
            }
        }
        if(!nameOk){
            rememberSkipKey(getF1ItemKey(claimedConversation));
            console.warn('[Pancake Auto] Flow',flowId,'hội thoại đang mở là khách khác, chưa gửi.');
            return 'skipped';
        }
        if(!phoneTarget.customer)phoneTarget.customer=bookkeepingCustomer(claimedConversation,phoneTarget);
        expectedName.customer=phoneTarget.customer;
        if (sendWaitMs > 0) {
            if (gen !== null) await abortableSleep(sendWaitMs, gen); else await sleep(sendWaitMs);
        }
        if (gen !== null) assertNotAborted(gen);
        assertOpenedNameStill(expectedName, flowId, gen);
        const occupiedSkip = await waitOccupiedAtOpen(flowId, gen);
        if (occupiedSkip) return occupiedSkip;
        const phoneWatch = (phoneTarget && (phoneTarget.hadPhone || hasPhoneIcon(claimedConversation)))
            ? await waitPhoneTarget(phoneTarget, flowId, gen) : false;
        if (phoneWatch === 'OTHER') {
            // Hội thoại trên màn hình chưa phải con có SĐT: bỏ lượt này, KHÔNG đánh dấu bỏ vĩnh viễn.
            notice(null, 'Chưa mở đúng hội thoại có SĐT — bỏ lượt này, lần sau làm lại.', 6000);
            return 'skipped';
        }
        const phoneMess = phoneWatch === true;
        taggingCommitted = true;
        if (destroyed) return 'done';
        try {
            await executeTagging(gen, { expectedName, flowId, twoTagsOnly: !!pushCmtEnabled });
            if (gen !== null) assertNotAborted(gen);
            assertOpenedNameStill(expectedName, flowId, gen);
            await sendComposerCommand('/.', false, flowId, gen, expectedName);
            if(phoneMess){
                try{await bookmarkAfterPhoneSend(phoneTarget,flowId,gen)}
                catch(e){if(isAbortError(e))throw e;console.warn('[Pancake Auto] Đã bấm gửi, lỗi bookmark, không gửi lại.',e.message)}
            }
            return 'tagged';
        } catch (e) {
            if (isAbortError(e)) throw e;
            const key = getF1ItemKey(claimedConversation);
            if (key) rememberSkipKey(key);
            notice(null,'F1 · Lượt '+flowId+' cần kiểm tra. '+e.message,5500);
            console.warn(`[Pancake Auto] Flow ${flowId}: mess lỗi (${e && e.message ? e.message : e}) -> bỏ chat, F1 tiếp.`);
            return 'skipped';
        } finally {
            if(tagDropdownOpenedByScript&&(gen===null||gen===abortGeneration))await closeTagDropdown(gen);
            taggingCommitted = false;
        }
    }
    async function processComment(flowId, gen = null, options = null) {
        if (destroyed) return 'done';
        const ignoreOccupied = !!(options && options.ignoreOccupied);
        const phoneTarget = options?.phoneTarget || snapshotPhoneTarget(claimedConversation)
            || { phoneTarget: true, key: '', name: '', customer: null, isComment: true, hadPhone: false, identityFrom: 'none' };
        // Chế độ được chốt ở điểm gọi F1/F2, không đọc nút khác giữa lượt.
        const mode = options?.mode ?? COMMENT_MODE.FULL;
        const catchPushByHistory = mode === COMMENT_MODE.HISTORY;
        const pushThisComment = mode === COMMENT_MODE.PUSH;
        cloneCustomer = null;
        clonePreviewProof = null;

        if(phoneTarget)phoneTarget.isComment=true;
        let nameOk=await ensureOpenedNameMatches(claimedConversation,flowId,gen,phoneTarget);
        if(!nameOk && !phoneTarget.customer){
            // 2.0.33: dòng chat không lộ danh tính -> bù từ store/URL/khoá dòng.
            const late=identityFallback(claimedConversation);
            if(late){
                phoneTarget.customer={page:late.page,customer:late.customer};
                phoneTarget.identityFrom=late.from;
                nameOk=await ensureOpenedNameMatches(claimedConversation,flowId,gen,phoneTarget);
            }
        }
        if(!nameOk){
            // 2.0.34: chỉ dừng khi ĐỌC ĐƯỢC và biết chắc hội thoại đang mở là khách khác.
            const key=getF1ItemKey(claimedConversation);
            if(key)rememberSkipKey(key);
            notice(null,'Hội thoại đang mở là khách khác — bỏ comment này, F1 chạy tiếp.',7000);
            console.warn('[Pancake Auto] PREVIEW-STOP CUSTOMER_CONFLICT ·',
                `page=${phoneTarget?.customer?.page||'-'} customer=${phoneTarget?.customer?.customer||'-'}`,
                '→ hội thoại đang mở không phải khách của comment này.');
            return 'skipped';
        }
        // 2.0.34: không đọc được page/khách vẫn chạy đủ quy trình; danh tính sẽ được đọc bù
        // từ store/URL/khoá dòng, hoặc từ request preview của chính app (adoptAttemptIdentity).
        if(!phoneTarget.customer)phoneTarget.customer=bookkeepingCustomer(claimedConversation,phoneTarget);
        if (!pushThisComment) {
            cloneCustomer = phoneTarget.customer;
        }
        const previewCustomer = cloneCustomer || phoneTarget.customer;
        const itemKey=phoneTarget.key||'customer-'+previewCustomer.customer;
        const attemptKey = previewAttemptKey(previewCustomer, itemKey);
        const slashKey=JSON.stringify([previewCustomer.page,previewCustomer.customer]);
        const priorAttempt = unresolvedPreviewAttempts.get(attemptKey);
        if(!priorAttempt&&(pendingSlash.has(slashKey)||Array.from(unresolvedPreviewAttempts.values()).some(a=>sameCustomer(a.customer,previewCustomer)))){
                notice(null,'Khách này còn một lượt chưa đối soát. Kiểm tra trước khi tiếp tục.',8500);
            tracePreview(flowId,'after-slash','stop','SLASH_PENDING',0);
            console.warn('[Pancake Auto] PREVIEW-ID SLASH_PENDING · Đã bấm /, kiểm tra thủ công. Không tự gửi lại.');
            return 'preview-pending';
        }
        if(!priorAttempt&&heldComments.has(itemKey)){
            notice(null,'Comment này đang chờ đối soát. Không tự gửi lại.',6500);
            return previewStopped(flowId,'COMMENT_HELD','comment này vẫn đang bị giữ chờ đối soát (mở Preview kiểm tra, hoặc Esc rồi F1)');
        }
        if (priorAttempt) {
            if (priorAttempt.cloneSendStarted) {
                console.warn(`[Pancake Auto] Flow ${flowId}: lượt cũ đã bắt đầu gửi /.; cần kiểm tra thủ công, không tự gửi lại.`);
                return 'preview-pending';
            }
            // Never bind a later manual POST to an earlier click.
            if(!priorAttempt.requests || priorAttempt.inflight || priorAttempt.conflict ||
               !['success','failed'].includes(priorAttempt.state)){
                holdPreview(priorAttempt);
                notice(priorAttempt,holdMessage(priorAttempt),9000);
                apiTrace(priorAttempt,'RECHECK_PENDING');
                return previewStopped(flowId,'RECHECK_PENDING',
                    `lượt trước requests=${priorAttempt.requests} inflight=${priorAttempt.inflight} state=${priorAttempt.state}${priorAttempt.conflict?' conflict':''}`);
            }
            const result = await waitPreviewApiOutcome(priorAttempt, flowId, gen);
            if (result === 'preview-pending') return result;
            if (result === 'close-unverified') return result;
            if (result === 'preview-skip') return 'skipped';
            if (endsAfterPreview(priorAttempt)) { unresolvedPreviewAttempts.delete(attemptKey); return 'push-cmt'; }
            cloneCustomer = priorAttempt.customer;
            setClonePreviewProof(priorAttempt);
            return 'clone-ready';
        }
        if (sendWaitMs > 0) {
            if (gen !== null) await abortableSleep(sendWaitMs, gen); else await sleep(sendWaitMs);
        }
        if (gen !== null) assertNotAborted(gen);
        if (!ignoreOccupied) {
            const occupiedSkip = await waitOccupiedAtOpen(flowId, gen);
            if (occupiedSkip) return occupiedSkip;
        }
        taggingCommitted = true;
        try {
            {
                if(gen!==null)assertNotAborted(gen);
            }
            const pin=captureCommentPanel();
            phoneTarget.commentProof={panel:pin,customer:previewCustomer,name:phoneTarget.name};
            const phoneWatch = (phoneTarget && (phoneTarget.hadPhone || hasPhoneIcon(claimedConversation)))
                ? await waitPhoneTarget(phoneTarget, flowId, gen) : false;
            if (phoneWatch === 'OTHER') {
                notice(null, 'Chưa mở đúng hội thoại của comment — bỏ lượt này, F1 chạy tiếp.', 6000);
                return 'skipped';
            }
            const phoneComment = phoneWatch === true;
            if (phoneComment) {
                await tryPhoneBookmark(phoneTarget, flowId, gen);
                await guardComment(phoneTarget,flowId,gen,'composer-bookmark');
            }
            const commentReadyBtn = await waitFor(() => getBottomCommentActionButton(), CONFIG.ELEMENT_TIMEOUT_MS, gen);
            if (gen !== null) assertNotAborted(gen);
            if (!commentReadyBtn) throw new Error('Timeout chờ nút comment-action (tin chưa sẵn sàng gửi).');

            if (destroyed) return 'done';
            const wasAlreadyGreen = isCommentActionFilledGreen(commentReadyBtn);
            phoneTarget.capturePanel = true;
            phoneTarget.slashGuard=slashKey;
            await sendComposerCommand('/', true, flowId, gen, phoneTarget);
            if (!catchPushByHistory && !pushThisComment && wasAlreadyGreen) {
                pendingSlash.delete(slashKey);

                return 'clone-ready';
            }
            // History uses the stable interval in waitPreviewIdentity, without a second fixed delay.
            const commentSettle = catchPushByHistory ? 0 : CONFIG.WAIT_AFTER_COMMENT_ENTER;
            if(commentSettle>0){
                if (gen !== null) await abortableSleep(commentSettle, gen); else await sleep(commentSettle);
            }
            if (gen !== null) assertNotAborted(gen);
            if (destroyed) return 'done';
            if (!attemptKey) {
                console.warn(`[Pancake Auto] Flow ${flowId}: thiếu thông tin page và khách để xác nhận API; dừng trước preview.`);
                return 'preview-pending';
            }
            const attempt = { key: attemptKey, customer: previewCustomer, mode, panel: phoneTarget.panel,
                commentId:itemKey,name:phoneTarget.name,
                requests: 0, inflight: 0, rejections: 0, state: 'pending', messageId: '', conflict: false, clicked: false };
            const previewResult = await openPreviewAndFill(flowId, gen, attempt);
            if (previewResult === 'close-unverified') return 'close-unverified';
            if (previewResult === 'preview-pending'||(previewResult==='preview-skip'&&attempt.state!=='failed')){
                if(!attempt.clicked)notice(attempt,'Đã thao tác / nhưng Preview chưa hoàn tất. Kiểm tra khách hiện tại trước khi bật F1.',10000);
                return previewStopped(flowId, attempt.clicked?'API_PENDING_AFTER_CLICK':'SLASH_NOT_SENT',
                    attempt.clicked?'đã bấm gửi / nhưng chưa xác minh được phản hồi API':'đã thao tác / nhưng chưa tới bước gửi preview');
            }
            pendingSlash.delete(slashKey);
            if (previewResult === 'preview-skip') return 'skipped';
            if (previewResult === 'clone-existing') {
                cloneCustomer = attempt.customer;
                // Không gửi private_replies nên không cần bằng chứng ID preview mới.
                // Clone vẫn kiểm tra page/customer, selected inbox và header như gốc.
                clonePreviewProof = null;
                return 'clone-existing-send-only';
            }
            if (endsAfterPreview(attempt)) {
                unresolvedPreviewAttempts.delete(attemptKey);

                return 'push-cmt';
            }
            setClonePreviewProof(attempt);

            return 'clone-ready';
        } catch (e) {
            if (isAbortError(e)) throw e;
            const key = getF1ItemKey(claimedConversation);
            if(phoneTarget.commentProof&&!pendingSlash.has(slashKey)&&!unresolvedPreviewAttempts.has(attemptKey)){
                tracePreview(flowId,phoneTarget.guardStage||'composer-input','stop','COMPOSER_PENDING',0);
                notice(null,'Chưa bấm gửi /. Kiểm tra đúng khách và nội dung trước khi tiếp tục.',9000);
                console.warn('[Pancake Auto] Flow',flowId,'CMT giữ lượt trước khi gửi /',phoneTarget.guardStage,e.message);
                return 'preview-pending';
            }
            if (pendingSlash.has(slashKey)||unresolvedPreviewAttempts.has(attemptKey)) {
                console.warn(`[Pancake Auto] Flow ${flowId}: lỗi sau thao tác gửi; dừng an toàn, giữ lượt gửi.`, e);
                return 'preview-pending';
            }
            if (key) rememberSkipKey(key);
            console.warn(`[Pancake Auto] Flow ${flowId}: cmt lỗi (${e && e.message ? e.message : e}) -> bỏ chat, F1 tiếp.`);
            return 'skipped';
        } finally {
            delete phoneTarget.guardStage;
            delete phoneTarget.commentDraft;
            delete phoneTarget.commentProof;
            delete phoneTarget.slashGuard;
            if (phoneTarget.panel) {
                const saved = unresolvedPreviewAttempts.get(attemptKey);
                if (saved?.panel === phoneTarget.panel) delete saved.panel;
                delete phoneTarget.panel;
                delete phoneTarget.capturePanel;
            }
            taggingCommitted = false;
        }
    }

    let listRoot=null, idleScanTimer=null, rearmEpoch=0;
    function stopConversationObserver(){
        if(conversationObserver)conversationObserver.disconnect();
        conversationObserver=null;listRoot=null;
        if(idleScanTimer!==null)clearInterval(idleScanTimer);
        idleScanTimer=null;
        flushObserverTimers();
    }
    function checkIdleList(){
        if(destroyed||!waitingForMessage||f1State!=='armed'||isProcessing||claimedConversation||cloneModeActive||isAnyManual())return;
        const root=document.getElementById('conversationList');
        if(!root)return;
        if(root!==listRoot||!conversationObserver)startConversationObserver();
        scanWaitingCandidates(getConversationItems());
    }
    addManagedEventListener(window,'pageshow',()=>{if(idleScanTimer!==null)checkIdleList()});
    addManagedEventListener(document,'visibilitychange',()=>{if(!document.hidden&&idleScanTimer!==null)checkIdleList()});
    addCleanup(stopConversationObserver);
    function collectChangedItems(records) {
        const result = []; const seen = new Set();
        const addItem = item => { if (!item || seen.has(item)) return; seen.add(item); result.push(item); };
        const addFromNode = node => {
            const element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
            if (!element) return;
            const owner = element.closest('.conversation-list-item');
            if (owner) { addItem(owner); return; }
            if (element.matches('.conversation-list-item')) addItem(element);
            element.querySelectorAll('.conversation-list-item').forEach(addItem);
        };
        for (const record of records) {
            if (record.type === 'childList') {
                const targetElement = record.target.nodeType === Node.ELEMENT_NODE ? record.target : record.target.parentElement;
                const owner = targetElement?.closest('.conversation-list-item');
                if (owner) addItem(owner);
                else { for (const node of record.addedNodes) addFromNode(node); }
            } else addFromNode(record.target);
        }
        return result;
    }
    function cancelWaitingMode() { rearmEpoch++; waitingForMessage = false; f1State = 'off'; clearSkipKeys(); stopHoverRaf(); stopConversationObserver(); updateStatusDot();  }
    function getTagBetweenMs() { return Math.max(0,tagGapMs || 0); }
    const processedCloneKeys = new Set();
    let cloneIdleTimer=null;
    function stopCloneObserver() { clearTimeout(cloneIdleTimer);cloneIdleTimer=null; if (cloneObserver) { cloneObserver.disconnect(); cloneObserver = null; } }
    function getCloneList() {
        const list = document.getElementById('conversationCloneList');
        if (!list || !list.isConnected || !isElementVisible(list)) return null;
        return list;
    }
    function isCloneListOpen() { return !!getCloneList(); }
    function getCloneItems() { const list = getCloneList(); if (!list) return []; return Array.from(list.querySelectorAll('.conversation-list-item')); }
    function getCloneItemKey(item) {
        if (!item) return '';
        return getIdentityRowKey(item)||'customer-'+(rowCustomer(item)?.customer||'');
    }
    function readIdentityAvatar(root) {
        const pairs = [], classes = new Set();
        if (!root) return { pair: null, customer: '', conflict: false };
        for (const img of root.querySelectorAll('img[class*="customer-avatar-"], img[src*="/avatar/"]')) {
            const cls = String(img.getAttribute('class') || '').match(/(?:^|\s)customer-avatar-(\d+)(?=\s|$)/);
            const src = String(img.getAttribute('src') || '').match(/\/api\/v1\/pages\/(\d+)\/avatar\/(\d+)(?=[/?#]|$)/);
            // Bỏ avatar nhân viên /users/avatar, ảnh sản phẩm và customer-avatar-undefined.
            if (cls && identityId(cls[1])) classes.add(cls[1]);
            if (src) {
                const pair = identityPair(src[1], src[2]);
                if (!pair || (cls && cls[1] !== pair.customer)) return { pair: null, customer: '', conflict: true };
                pairs.push(pair); classes.add(pair.customer);
            }
        }
        const pair = identityConsensus(pairs);
        if (classes.size > 1 || (pairs.length && !pair)) return { pair: null, customer: '', conflict: true };
        return { pair, customer: [...classes][0] || '', conflict: false };
    }
    function getIdentityRowKey(row) {
        if (!row) return '';
        const clean = id => String(id || '').replace(/__\d+$/, '').trim();
        const own = clean(row.id), parent = clean(row.parentElement?.id);
        if (own && parent && /^\d+_\d+$/.test(parent) && own !== parent) return '';
        const key = own || parent;
        return /^\d+_\d+$/.test(key) ? key : '';
    }
    function getIdentityRowType(row) {
        if (!row) return '';
        if (hasCommentPath(row) || hasRequiredCommentImage(row) || hasAnyCommentImage(row)) return 'COMMENT';
        if (row.querySelector('img[src*="envelope.svg"], img[src*="envelope-selected.svg"]')) return 'INBOX';
        return '';
    }
    function getIdentityRow(root) {
        const key = getIdentityRowKey(root);
        if (!key) return null;
        const avatar = readIdentityAvatar(root);
        if (avatar.conflict) return null;
        const type = getIdentityRowType(root);
        const [a, b] = key.split('_');
        const keyPair = type === 'INBOX' ? identityPair(a, b) : null;
        if (type === 'INBOX' && !keyPair) return null;
        const pageHint = avatar.pair?.page || keyPair?.page || '';
        const direct = pageHint && customerIdentityIndex.get(`${pageHint}|${key}`);
        const apiMatches = direct ? [direct] : [...customerIdentityIndex.values()].filter(x => x.key === key);
        if (apiMatches.length > 1 || apiMatches.some(x => x.conflict || (type && x.type !== type))) return null;
        const api = apiMatches[0] || null;
        const pair = identityConsensus([api, avatar.pair, keyPair]);
        if (!pair || (avatar.customer && avatar.customer !== pair.customer)) return null;
        // Comment ID không bao giờ được diễn giải thành page/customer, kể cả allowMessKey=true.

        return { page: pair.page, customer: pair.customer };
    }
    function selectedIdentityRows() {
        return [...getConversationItems(), ...getCloneItems()].filter(row =>
            row.matches('.selected, .active, .is-selected, [aria-selected="true"]'));
    }
    function getCustomerIdentity(root, allowMessKey = false) {
        if (!root) return null;
        if (root.matches('.conversation-list-item')) return getIdentityRow(root);
        const avatar = readIdentityAvatar(root);
        if (avatar.conflict) return null;
        if (!root.matches('.selected-customer')) return avatar.pair;
        // Header có URL Pancake: độc lập xác minh page + PSID.
        // Nếu ảnh đã đổi src/CDN, chỉ dùng class PSID khi các dòng selected khớp cùng page/customer.
        const rows = selectedIdentityRows();
        const matching = rows.map(row => ({ row, pair: rowCustomer(row) }))
            .filter(x => x.pair && avatar.customer && x.pair.customer === avatar.customer);
        if (avatar.pair) {
            if (rows.length && !matching.some(x => sameCustomer(x.pair, avatar.pair))) return null;
            return avatar.pair;
        }
        if (!avatar.customer || !matching.length) return null;
        const pair = identityConsensus(matching.map(x => x.pair));
        return pair ? { page: pair.page, customer: pair.customer } : null;
    }
    function sameCustomer(a, b) {
        return !!(a && b && a.page === b.page && a.customer === b.customer);
    }
    function isCloneMess(item) {
        const list = getCloneList();
        if (!item || !item.isConnected || !list || !list.contains(item)) return false;
        if (hasCommentPath(item) || hasRequiredCommentImage(item) || hasAnyCommentImage(item)) return false;
        const envelope = item.querySelector('img[src*="envelope.svg"], img[src*="envelope-selected.svg"]');
        if (!envelope) return false;
        // 2.0.34: chưa đọc được danh tính -> dùng dòng MESS duy nhất trong clone list.
        if (cloneCustomer?.anon) {
            // 2.0.37: mù danh tính thì chỉ nhận khi biết khoá hội thoại, hoặc clone list chỉ có đúng 1 dòng.
            const key = String(cloneCustomer.customer || '');
            if (/^\d{5,30}_\d{5,30}$/.test(key)) return getIdentityRowKey(item) === key;
            return getCloneItems().length === 1;
        }
        return sameCustomer(cloneCustomer,rowCustomer(item));
    }
    function findCloneMess() {
        const candidates = getCloneItems().filter(isCloneMess);
        if(candidates.length!==1)return null;
        return candidates.find(item => !processedCloneKeys.has(getCloneItemKey(item))) || null;
    }
    function cloneSelectionMatches(expected) {
        if (isPreviewPanelOpen()) return false;
        // 2.0.34: chưa đọc được danh tính -> chấp nhận khi clone list chỉ có một dòng MESS.
        if (expected?.customer?.anon) {
            const messRows = [...getCloneItems(), ...getConversationItems()].filter(i =>
                i && i.querySelector('img[src*="envelope.svg"], img[src*="envelope-selected.svg"]'));
            return messRows.length <= 1;
        }
        // 2.0.32: store là nguồn chính (không cần dòng clone hiển thị/được tô sáng).
        const byStore = storeMatchesCustomer(expected?.customer);
        if (byStore === true) return true;
        if (byStore === null) warnNoStoreOnce();
        if (!sameCustomer(expected.customer, getCustomerIdentity(document.querySelector('.selected-customer')))) return false;
        const selected = [...getCloneItems(), ...getConversationItems()].filter(item =>
            item.matches('.selected, .active, .is-selected, [aria-selected="true"]') &&
            item.querySelector('img[src*="envelope.svg"], img[src*="envelope-selected.svg"]'));
        return selected.length>0 && selected.every(item=>sameCustomer(expected.customer,rowCustomer(item)));
    }
    function getAllConversationButton() {
        const groups = Array.from(document.querySelectorAll('.conv-actions g[id="all conversation"]'));
        for (const group of groups) {
            if (!group || !group.isConnected) continue;
            const button = group.closest('.conv-action-btn');
            if (!button || !button.isConnected || !isElementVisible(button)) continue;
            if (button.classList.contains('disabled') || button.getAttribute('aria-disabled') === 'true') continue;
            return button;
        }
        return null;
    }
    function getCloneToggleState() {
        if (getCloneList()) return 'open';
        const button = getAllConversationButton();
        if (!button) return 'unknown';
        const group = button.querySelector('g[id="all conversation"]');
        if (!group) return 'unknown';
        const paths = Array.from(group.querySelectorAll('path'));
        const hasBlue = paths.some(path => {
            const fill = String(path.getAttribute('fill') || '').trim().toLowerCase();
            return fill === '#1677ff' || fill === 'rgb(22, 119, 255)';
        });
        if (hasBlue) return 'open';
        if (paths.length >= 2) return 'closed';
        const hasGray = paths.some(path => {
            const fill = String(path.getAttribute('fill') || '').trim().toLowerCase();
            return fill === '#344054' || fill === 'rgb(52, 64, 84)';
        });
        if (hasGray) return 'closed';
        if (getCloneList()) return 'open';
        return 'unknown';
    }
    async function setCloneToggleState(wantedState, generation, flowId) {
        const MAX_ATTEMPTS = 10;
        for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
            assertNotAborted(generation);
            const currentState = getCloneToggleState();

            if (wantedState === 'open' && getCloneList()) return true;
            if (wantedState === 'closed' && !getCloneList() && currentState !== 'open') return true;
            if (wantedState === 'open' && currentState === 'open') {
                const loaded = await waitFor(getCloneList, CONFIG.ELEMENT_TIMEOUT_MS, generation);
                assertNotAborted(generation);
                if (loaded) return true;
                // Không click lần nữa khi icon đang báo mở: có thể đóng clone đang tải.
                throw new Error('CLONE: icon báo mở nhưng không tìm thấy #conversationCloneList; cần HTML lúc clone đang mở.');
            }
            const button = await waitFor(getAllConversationButton, 1500, generation);
            assertNotAborted(generation);
            if (!button) { await abortableSleep(150, generation); continue; }
            if (!button.isConnected || !isElementVisible(button)) continue;

            if (!triggerElementAction(button)) { await abortableSleep(150, generation); continue; }
            const changed = await waitFor(() => {
                if (wantedState === 'open') return getCloneList();
                return !getCloneList() && getCloneToggleState() !== 'open';
            }, CONFIG.ELEMENT_TIMEOUT_MS, generation);
            assertNotAborted(generation);
            if (changed) {  return true; }
            await abortableSleep(150, generation);
        }
        throw new Error(`Không chuyển được all-conversation sang ${wantedState}.`);
    }
    async function ensureCloneListOpen(generation, flowId) {
        assertNotAborted(generation);
        await setCloneToggleState('open', generation, flowId);
        assertNotAborted(generation);
        const list = await waitFor(getCloneList, CONFIG.ELEMENT_TIMEOUT_MS, generation);
        assertNotAborted(generation);
        if (!list) throw new Error('Toggle đã OPEN nhưng không thấy conversationCloneList.');
        return list;
    }
    async function ensureCloneListClosed(generation, flowId) {
        assertNotAborted(generation);
        await setCloneToggleState('closed', generation, flowId);
        assertNotAborted(generation);
        const closed = await waitFor(() => !getCloneList() ? true : null, 2000, generation);
        assertNotAborted(generation);
        if (!closed) throw new Error('Clone list vẫn còn mở.');
    }
    async function clickAfterCloneDoneButton(flowId, generation) {
        assertNotAborted(generation);
        await abortableSleep(CONFIG.WAIT_AFTER_CLONE_SEND_MS, generation);
        assertNotAborted(generation);
        await ensureCloneListClosed(generation, flowId);
        assertNotAborted(generation);
    }
    async function processCloneMess(item, generation, flowId) {
        assertNotAborted(generation);
        if (!isCloneMess(item)) throw new Error('Clone item không còn đúng khách/MESS hợp lệ.');
        const key = getCloneItemKey(item);
        const expected = { cloneKey: key||'customer-'+cloneCustomer.customer, customer: cloneCustomer };
        const phoneClone = hasPhoneIcon(item);
        const sendOnly = cloneSendOnly; // Chốt chế độ theo lượt clone, không đọc lại nút đang bật/tắt.

        const proof = clonePreviewProof;
        if (!triggerElementAction(item)) throw new Error('Không click được MESS trong clone list.');
        let stableSince = 0;
        const ready = await waitFor(() => {
            if (!cloneSelectionMatches(expected) || !getComposer() || (!sendOnly && getShowTagButtons().length < 25 && !(getShowTagButtons().length>=3&&pageTagLayout.has(expected.customer.page)))) { stableSince = 0; return null; }
            stableSince ||= Date.now();
            return Date.now() - stableSince >= (proof?.verified ? 180 : 400) ? true : null;
        }, 8000, generation);
        assertNotAborted(generation);
        if (!ready) throw new Error('CLONE: chưa xác nhận dòng mess selected + đúng header + composer' + (sendOnly ? '' : ' + thanh thẻ') + '; không gửi nhầm.');
        assertOpenedNameStill(expected, flowId, generation);
        if (proof) {
            for (let i = 1; i <= CONFIG.CLONE_PROOF_MAX_ATTEMPTS; i++) {
                const verified = await waitFor(() => proof.verified && cloneSelectionMatches(expected), CONFIG.CLONE_PROOF_WAIT_MS, generation);
                assertNotAborted(generation);
                if (verified) break;
                if (i === CONFIG.CLONE_PROOF_MAX_ATTEMPTS) throw new Error('CLONE: chưa thấy đúng ID preview trong API INBOX; dừng, không gắn thẻ hoặc gửi /.');
                // Yêu cầu UI tải lại hội thoại; không gửi thêm tin, không replay API POST.
                assertOpenedNameStill(expected, flowId, generation);
                console.warn(`[Pancake Auto] Flow ${flowId}: chờ ID preview, tải lại clone ${i}/${CONFIG.CLONE_PROOF_MAX_ATTEMPTS - 1}.`);
                await ensureCloneListClosed(generation, flowId);
                await abortableSleep(CONFIG.CLONE_RECLICK_GAP_MS, generation);
                await ensureCloneListOpen(generation, flowId);
                const retryItem = await waitFor(findCloneMess, CONFIG.ELEMENT_TIMEOUT_MS, generation);
                assertNotAborted(generation);
                if (!retryItem || !sameCustomer(rowCustomer(retryItem),expected.customer)) throw new Error('CLONE: mất dòng đúng khách khi tải lại.');
                if (!triggerElementAction(retryItem)) throw new Error('CLONE: không chọn lại được mess.');
            }
            assertOpenedNameStill(expected, flowId, generation);

        }
        // Không dùng trạng thái thẻ của dòng trước khi click: React có thể chưa tải xong.
        if (!sendOnly) {
            await executeTagging(generation, { flowId, twoTagsOnly: false, expectedName: expected });
        }
        assertOpenedNameStill(expected, flowId, generation);
        if(proof)expected.cloneAttempt=proof.attempt;
        await sendComposerCommand('/.', false, flowId, generation, expected);
        assertNotAborted(generation);
        const cleared = await waitFor(() => cloneSelectionMatches(expected) && getComposer() && !String(getEditorText(getComposer()) || '').trim(), 5000, generation);
        assertNotAborted(generation);
        if (!cleared) throw new Error('CLONE: đã click gửi /. nhưng chưa xác nhận ô nhập trống; không tự gửi lại.');
        // 2.0.35: bỏ phép soát "mọi dòng đang chọn có SĐT" (dòng chọn cũ còn sót -> ghim nhầm con khác).
        if (phoneClone || hasPhoneIcon(claimedConversation)) {
            await tryPhoneBookmark(expected, flowId, generation);
            assertOpenedNameStill(expected, flowId, generation);
        }
        processedCloneKeys.add(key);

        await clickAfterCloneDoneButton(flowId, generation);
        assertNotAborted(generation);
        cloneModeActive = false;
        stopCloneObserver();
        processedCloneKeys.clear();
        cloneCustomer = null;
        cloneSendOnly = false;
        if (clonePreviewProof) {
            // 2.0.28: heldComments lưu commentId, không phải attempt.key -> phải xoá đúng khoá.
            const doneAttempt = clonePreviewProof.attempt;
            unresolvedPreviewAttempts.delete(doneAttempt.key);
            if (doneAttempt.commentId) { heldComments.delete(doneAttempt.commentId); heldAt.delete(doneAttempt.commentId); }
        }
        clonePreviewProof = null;
        updateStatusDot();

    }
    async function tryRunCloneMess() {
        if (destroyed || !cloneModeActive || cloneProcessing || isProcessing) return;
        const item = findCloneMess();
        if (!item) return;
        clearTimeout(cloneIdleTimer);
        cloneProcessing = true;
        const generation = abortGeneration;
        const flowId = ++flowCounter;
        let cloneCompleted = false;
        try {
            assertNotAborted(generation);

            await processCloneMess(item, generation, flowId);
            assertNotAborted(generation);
            cloneCompleted = true;

        } catch (error) {
            if (!isAbortError(error)) console.error(`[Pancake Auto] Flow ${flowId} clone lỗi:`, error);
            else ;
        } finally {
            if(generation!==abortGeneration)return;
            if(tagDropdownOpenedByScript)await closeTagDropdown(generation);
            cloneProcessing = false;
            if (cloneCompleted && !destroyed && generation === abortGeneration) {
                try{await abortableSleep(100,generation)}catch(e){if(isAbortError(e))return;throw e}
                if (cloneRearmMain) {
                    rearmF1AfterFlow(flowId, { afterTagSuccess: true });
                } else {
                    cloneModeActive = false;
                    waitingForMessage = false;
                    f1State = 'off';
                    cloneIgnoreFilters = false;
                    cloneRearmMain = true;
                    stopCloneObserver();
                    updateStatusDot();

                }
                return;
            }
            if (!destroyed && generation === abortGeneration && !cloneCompleted) {
                cloneSendOnly = false;
                cloneModeActive = false;
                waitingForMessage = false;
                f1State = 'off';
                stopCloneObserver();
                updateStatusDot();
                console.warn(`[Pancake Auto] Flow ${flowId}: CLONE DỪNG an toàn; xem lỗi phía trên, không tự chọn khách khác/gửi lại.`);
            }
        }
    }
    function startCloneObserver() {
        stopCloneObserver();
        if (destroyed || !cloneModeActive) return;
        const epoch=abortGeneration;
        const until=Date.now()+12000;
        const rescue=()=>{
            if(epoch!==abortGeneration||destroyed||!cloneModeActive||cloneProcessing)return;
            if(!isProcessing&&findCloneMess()){void tryRunCloneMess();return}
            if(isProcessing||Date.now()<until){cloneIdleTimer=setTimeout(rescue,600);return}
            cloneModeActive=false;stopCloneObserver();updateStatusDot();
            notice(null,'Không còn thấy inbox đúng khách ở danh sách clone. Kiểm tra trước khi bật F1 lại.',12000);
        };
        cloneIdleTimer=setTimeout(rescue,600);
        cloneObserver = new MutationObserver(() => {
            if (destroyed || !cloneModeActive || cloneProcessing) return;
            if (!getCloneList()) return;
            void tryRunCloneMess();
        });
        cloneObserver.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'src', 'style', 'd'] });
        void tryRunCloneMess();
    }
    async function enterCloneMessMode(generation, flowId, options = null) {
        cloneRearmMain = !(options && options.noRearm);
        cloneIgnoreFilters = !!(options && options.looseMess);
        cloneSendOnly = !!(options && options.sendOnly);
        assertNotAborted(generation);
        if (!cloneCustomer) throw new Error('CLONE: thiếu page/customer của comment.');
        // HISTORY khách cũ: closeConfirmedPreview đã xác nhận modal đóng.
        // Không cần đợi thêm 2s để inbox mới xuất hiện vì dùng inbox đã tồn tại.
        if (!clonePreviewProof && !cloneSendOnly) await abortableSleep(CONFIG.WAIT_AFTER_PREVIEW_DISAPPEAR, generation);
        if (cloneSendOnly && isPreviewPanelOpen()) throw new Error('CLONE: preview vẫn mở, dừng an toàn.');
        assertNotAborted(generation);

        const buttonReady = await waitFor(getAllConversationButton, CONFIG.ELEMENT_TIMEOUT_MS, generation);
        assertNotAborted(generation);
        if (!buttonReady) throw new Error('Toolbar chưa có nút all conversation.');
        const list = await ensureCloneListOpen(generation, flowId);
        assertNotAborted(generation);
        if (!list) throw new Error('Clone list chưa thực sự mở.');
        waitingForMessage = false;
        f1State = 'off';
        stopConversationObserver();
        processedCloneKeys.clear();
        cloneModeActive = true;
        updateStatusDot();

        try {
            await waitForCloneMessWithRetrigger(generation, flowId);

            startCloneObserver();
        } catch (e) {
            if (!isAbortError(e) && generation === abortGeneration) {
                cloneSendOnly = false;
                cloneModeActive = false;
                stopCloneObserver();
                processedCloneKeys.clear();
                try { await ensureCloneListClosed(generation, flowId); } catch (closeError) {
                    console.warn(`[Pancake Auto] Flow ${flowId}: lỗi đóng clone khi phục hồi:`, closeError);
                }
                updateStatusDot();
            }
            throw e;
        }
    }
    async function waitForCloneMessWithRetrigger(generation, flowId) {
        const firstWait = CONFIG.CLONE_MESS_FIRST_WAIT_MS || 2000;
        const gap = CONFIG.CLONE_RECLICK_GAP_MS || 1000;
        const retryWait = CONFIG.CLONE_MESS_RETRY_WAIT_MS || 2000;
        if (findCloneMess()) return;

        let found = await waitFor(findCloneMess, firstWait, generation);
        assertNotAborted(generation);
        if (found) return;
        const maxAttempts = CONFIG.CLONE_RELOAD_MAX_ATTEMPTS;
        for (let attempt = 1; maxAttempts === 0 || attempt <= maxAttempts; attempt++) {
            assertNotAborted(generation);
            if (findCloneMess()) return; // Mess có thể xuất hiện ngay sau lần chờ trước.
            const progress = maxAttempts === 0 ? `${attempt} (không giới hạn; ESC để dừng)` : `${attempt}/${maxAttempts}`;

            await ensureCloneListClosed(generation, flowId);
            await abortableSleep(gap, generation);
            await ensureCloneListOpen(generation, flowId);
            found = await waitFor(findCloneMess, retryWait, generation);
            assertNotAborted(generation);
            if (found) return;
        }
        throw new Error(`CLONE: không thấy đúng mess của khách sau ${maxAttempts} lượt tải lại; cần kiểm tra clone đang mở.`);
    }
    function abortAllAutomation() {
        if(tagDropdownOpenedByScript)void closeTagDropdown(abortGeneration);
        if(activePreviewAttempt?.clicked)holdPreview(activePreviewAttempt);
        clearNotice();
        abortGeneration++;
        waitingForMessage = false;
        f1State = 'off';
        cloneModeActive = false;
        cloneProcessing = false;
        claimedConversation = null;
        isProcessing = false;
        f1HoldActive = false;
        f1LockUntil = 0;
        taggingCommitted = false;
        cloneRearmMain = true;
        cloneIgnoreFilters = false;
        cloneSendOnly = false;
        cloneCustomer = null;
        clonePreviewProof = null;
        activePreviewAttempt = null;
        stopHoverRaf();
        stopConversationObserver();
        stopCloneObserver();
        stopSuggestionObserver();
        processedCloneKeys.clear();
        clearSkipKeys();
        tagDropdownOpenedByScript = false;
        updateStatusDot();

    }

    function findEligibleF1Target(items = getConversationItems()) { return findTarget(items); }
    function hasEligibleF1Target() { return !!findEligibleF1Target(getConversationItems()); }

    let lastPointerX = 0;
    let lastPointerY = 0;
    let hoverRafId = 0;
    let hoverPendingItem = null;
    let hoverPendingSince = 0;
    function stopHoverRaf() {
        if (hoverRafId) {
            try { cancelAnimationFrame(hoverRafId); } catch {}
            hoverRafId = 0;
        }
        hoverPendingItem = null;
        hoverPendingSince = 0;
    }
    function applyManualWatchMode() {
        hoverPendingItem = null;
        hoverPendingSince = 0;
        stopConversationObserver();
        if (!waitingForMessage || f1State !== 'armed' || isProcessing || !isAnyManual()) return;
        startHoverRaf();
    }
    function startHoverRaf() {
        if (hoverRafId) {
            try { cancelAnimationFrame(hoverRafId); } catch {}
            hoverRafId = 0;
        }
        const tick = () => {
            hoverRafId = 0;
            if (destroyed || !waitingForMessage || f1State !== 'armed' || isProcessing || !isAnyManual()) return;
            checkPointerHoverTarget();
            if (waitingForMessage && f1State === 'armed' && !isProcessing && isAnyManual()) {
                hoverRafId = requestAnimationFrame(tick);
            }
        };
        hoverRafId = requestAnimationFrame(tick);
    }
    function getConversationItemUnderPointer(x, y) {
        const list = document.getElementById('conversationList');
        if (!list) return null;
        let stack = [];
        try {
            if (document.elementsFromPoint) stack = document.elementsFromPoint(x, y) || [];
            else {
                const one = document.elementFromPoint(x, y);
                if (one) stack = [one];
            }
        } catch { return null; }
        for (const el of stack) {
            if (!el || typeof el.closest !== 'function') continue;
            const item = el.closest('.conversation-list-item');
            if (item && list.contains(item)) return item;
        }
        return null;
    }
    function checkPointerHoverTarget() {
        if (destroyed || !waitingForMessage || f1State !== 'armed' || isProcessing || claimedConversation || cloneModeActive || !isAnyManual()) return;
        const item = getConversationItemUnderPointer(lastPointerX, lastPointerY);
        if (!item) {
            hoverPendingItem = null;
            hoverPendingSince = 0;
            return;
        }
        const type = classifyConversation(item);
        if (!type) {
            hoverPendingItem = null;
            hoverPendingSince = 0;
            return;
        }
        const delay = clickDelayMs > 0 ? clickDelayMs : 0;
        if (delay <= 0) {
            hoverPendingItem = null;
            void runTarget({ item, type });
            return;
        }
        if (hoverPendingItem !== item) {
            hoverPendingItem = item;
            hoverPendingSince = Date.now();
            return;
        }
        if (Date.now() - hoverPendingSince < delay) return;
        hoverPendingItem = null;
        hoverPendingSince = 0;
        void runTarget({ item, type });
    }

    function scanWaitingCandidates(items) {
        if (isAnyManual()) {
            if (!f1HoldActive || isProcessing || claimedConversation) return false;
            const target = findTarget(items) || findEligibleF1Target();
            if (!target) return false;
            void runTarget(target);
            return true;
        }
        if (destroyed || !waitingForMessage || f1State !== 'armed' || isProcessing || claimedConversation || cloneModeActive) return false;
        const target = findTarget(items) || findEligibleF1Target();
        if (!target) return false;
        void runTarget(target);
        return true;
    }

    function tryDrainVisibleList(flowId) {
        if (isAnyManual()) return false;
        if (destroyed || !waitingForMessage || isProcessing || cloneModeActive) return false;
        f1State = 'armed';
        const next = findEligibleF1Target();
        if (next) {

            updateStatusDot();
            void runTarget(next);
            return true;
        }

        updateStatusDot();
        if (!isProcessing && !cloneModeActive) startConversationObserver();
        return false;
    }

    function rearmF1AfterFlow(flowId, options) {
        if (destroyed) return;
        waitingForMessage = true;
        claimedConversation = null;
        f1State = 'armed';
        updateStatusDot();
        const generation = abortGeneration;
        const epoch=++rearmEpoch;
        const applyGap = !!(options && options.afterTagSuccess) && catchGapMs > 0;
        const continueRearm = () => {
            if(epoch!==rearmEpoch||destroyed||generation!==abortGeneration||!waitingForMessage||isProcessing||cloneModeActive)return;
            rollRandomSnippetMode();
            tryDrainVisibleList(flowId);
        };
        if (!applyGap) {
            continueRearm();
            return;
        }

        void (async () => {
            try {
                await abortableSleep(catchGapMs, generation);
            } catch (e) {
                if (!isAbortError(e)) throw e;
                return;
            }
            continueRearm();
        })();
    }

    async function runTarget(target) {
        if (destroyed || !waitingForMessage || f1State !== 'armed' || isProcessing || !target || claimedConversation || cloneModeActive) return;
        if(target.type==='comment'&&heldComments.has(getIdentityRowKey(target.item)))return;
        if (classifyConversation(target.item) !== target.type) return;
        const generation = abortGeneration;
        const flowId = ++flowCounter;
        claimedConversation = target.item;
        isProcessing = true;
        stopConversationObserver();
        updateStatusDot();
        let shouldRearmMainMess = false;
        let catchSuccessForGap = false;
        let flowSucceeded = false;
        let cloneHandoff = false;
        try {
            assertNotAborted(generation);

            if (clickDelayMs > 0) {

                if (generation !== null) await abortableSleep(clickDelayMs, generation); else await sleep(clickDelayMs);
            }
            assertNotAborted(generation);
            if (!target.item || !target.item.isConnected || classifyConversation(target.item) !== target.type) {

                if (isAnyManual()) return;
                shouldRearmMainMess = true;
                flowSucceeded = true;
                return;
            }
            if (isAnyManual()) {
                if (target.type === 'mess') rememberPushCmtCatchAttempt(target.item);
                if (!triggerElementAction(target.item)) throw new Error('Không chọn được hội thoại.');
                const skipKey = getF1ItemKey(target.item);
                if (skipKey) rememberSkipKey(skipKey);
                if (catchGapMs > 0) f1LockUntil = Date.now() + catchGapMs;

                return;
            }
            const phoneTarget = snapshotPhoneTarget(target.item);
            if (target.type === 'mess') rememberPushCmtCatchAttempt(target.item);
            if (!triggerElementAction(target.item)) throw new Error('Không chọn được hội thoại.');
            assertNotAborted(generation);
            if (target.type === 'mess') {
                const result = await processMess(flowId, generation, phoneTarget);
                assertNotAborted(generation);
                if (result === 'tagged') {
                    catchSuccessForGap = true;
                    if (noteSuccessfulMessTag(flowId) && hasReachedMessLimit()) {
                        shouldRearmMainMess = false;
                    } else shouldRearmMainMess = true;
                } else {
                    shouldRearmMainMess = true;

                }
            } else if (target.type === 'comment') {
                const mode = resolveCommentMode('F1', pushCmtEnabled, pushCmtCatchEnabled);
                const result = await processComment(flowId, generation, { phoneTarget, mode });
                assertNotAborted(generation);
                if (result === 'preview-pending') {
                    cloneHandoff = true; // dùng nhánh dừng an toàn, không F1 bắt tiếp
                    console.warn('[Pancake Auto] Flow',flowId,'CMT chưa hoàn tất, giữ khách để kiểm tra.');
                    return;
                }
                if (result === 'close-unverified') {
                    // Preview đã gửi (API trả id). Chỉ còn khung UI chưa đóng: dừng để đóng tay,
                    // KHÔNG giữ khách nên lần bật F1 sau vẫn xử lý được comment này.
                    cloneHandoff = true;
                    console.warn('[Pancake Auto] Flow',flowId,'Preview đã gửi OK nhưng khung chưa đóng: dừng F1 để đóng khung (không giữ khách).');
                    return;
                }
                if (result === 'skipped') shouldRearmMainMess = true;
                else if (result === 'push-cmt') {
                    shouldRearmMainMess = true;
                    catchSuccessForGap = true;

                }
                else if (result === 'clone-ready' || result === 'clone-existing-send-only') {
                    cloneHandoff = true;
                    await enterCloneMessMode(generation, flowId, { sendOnly: result === 'clone-existing-send-only' });
                }
                else throw new Error('Kết quả CMT không hợp lệ: ' + result);
                assertNotAborted(generation);
            }
            flowSucceeded = true;

        } catch (error) {
            if (!isAbortError(error)) console.error(`[Pancake Auto] Flow ${flowId} lỗi:`, error);
            else ;
        } finally {
            if (generation !== abortGeneration) return;
            stopSuggestionObserver();
            // Handoff HISTORY: clone list đã mở và đã tìm thấy inbox đúng khách.
            // Bỏ 250ms cố định; processCloneMess vẫn xác minh selected/header/composer.
            if (!destroyed && !isAnyManual() && !(flowSucceeded && cloneModeActive)) await sleep(flowSucceeded && target.type === 'comment' ? 100 : 250);
            if (generation !== abortGeneration) return;
            claimedConversation = null;
            isProcessing = false;
            if (isAnyManual()) {
                waitingForMessage = false;
                f1State = 'off';
                stopHoverRaf();
                stopConversationObserver();
                updateStatusDot();
                return;
            }
            if (flowSucceeded && !shouldRearmMainMess && hasReachedMessLimit() && !destroyed && generation === abortGeneration) {
                stopBecauseMessLimit(flowId);
                return;
            }
            if (flowSucceeded && shouldRearmMainMess && !destroyed && generation === abortGeneration) {
                rearmF1AfterFlow(flowId, { afterTagSuccess: catchSuccessForGap });
                return;
            }
            if (flowSucceeded && cloneModeActive && !destroyed && generation === abortGeneration) {
                updateStatusDot();
                void tryRunCloneMess();
                return;
            }
            if (!flowSucceeded && cloneHandoff && !destroyed && generation === abortGeneration) {
                waitingForMessage = false;
                f1State = 'off';
                cloneModeActive = false;
                stopCloneObserver();
                updateStatusDot();
                if(target.type==='mess')return;
                console.warn(`[Pancake Auto] Flow ${flowId}: DỪNG sau comment để tránh bỏ khách hoặc gửi lại preview. Xem lỗi PREVIEW/CLONE phía trên.`);
                return;
            }
            if (!flowSucceeded && !destroyed && generation === abortGeneration) {
                const skipKey = getF1ItemKey(target.item);
                if (skipKey) rememberSkipKey(skipKey);
                if (!cloneModeActive) processedCloneKeys.clear();
                console.warn(`[Pancake Auto] Flow ${flowId}: lỗi ca này -> bỏ, F1 tiếp (không tắt).`);
                rearmF1AfterFlow(flowId, { afterTagSuccess: false });
                return;
            }
            updateStatusDot();
        }
    }
    let pendingMutations = [], observerScanTimer = null;
    function flushObserverTimers(){
        if(observerScanTimer){clearTimeout(observerScanTimer);observerScanTimer=null;}
        pendingMutations=[];
    }
    function startConversationObserver() {
        stopConversationObserver();
        if (destroyed || !waitingForMessage || isProcessing || claimedConversation || cloneModeActive) return;
        // 2.0.31: gộp các đợt mutation dồn dập thành 1 lần quét (đỡ tốn CPU khi nhiều cửa sổ).
        conversationObserver = new MutationObserver(records => {
            if (destroyed || !waitingForMessage || isProcessing || claimedConversation || cloneModeActive) return;
            if (f1State !== 'armed') return;
            pendingMutations.push(...records);
            if (observerScanTimer) return;
            observerScanTimer = setTimeout(() => {
                observerScanTimer = null;
                const batch = pendingMutations; pendingMutations = [];
                if (destroyed || !waitingForMessage || isProcessing || claimedConversation || cloneModeActive) return;
                if (f1State !== 'armed') return;
                const changedItems = collectChangedItems(batch);
                if (changedItems.length && scanWaitingCandidates(changedItems)) return;
                scanWaitingCandidates(getConversationItems());
            }, CONFIG.OBSERVER_DEBOUNCE_MS || 120);
        });
        const root = document.getElementById('conversationList') || document.body;
        listRoot=root;
        if(!isAnyManual())idleScanTimer=setInterval(checkIdleList,CONFIG.IDLE_SCAN_MS||3000);
        conversationObserver.observe(root, {
            childList: true,
            subtree: true,
            characterData: true,
            attributes: true,
            attributeFilter: ['class','src','d','style','id','aria-selected']
        });
    }
    function runManualF1Jump() {
        if (destroyed) return;
        if (isProcessing && !isAnyManual()) return;
        if (cloneModeActive) { abortAllAutomation(); return; }
        const lockLeft = f1LockUntil - Date.now();
        if (lockLeft > 0) {

            return;
        }
        abortGeneration++;
        claimedConversation = null;
        isProcessing = false;
        stopHoverRaf();
        stopConversationObserver();
        releasePreviewLocksBeforeStart('bật F1');
        waitingForMessage = true;
        f1State = 'armed';
        updateStatusDot();
        rollRandomSnippetMode();
        const target = findEligibleF1Target();
        if (!target) {
            waitingForMessage = true;
            f1State = 'armed';
            startConversationObserver();
            updateStatusDot();

            return;
        }

        void runTarget(target);
    }
    let f1HoldActive = false;
    function startF1Hold() {
        if (destroyed || !isAnyManual()||isProcessing) return;
        if(heldComments.size&&isPreviewPanelOpen()){
            notice(null,'Hãy kiểm tra và đóng Preview đang mở trước khi bật F1.',6500);return;
        }
        f1HoldActive = true;
        warnSamePagePeers();
        runManualF1Jump();
    }
    function stopF1Hold() {
        if (!f1HoldActive) return;
        f1HoldActive = false;
        if (!isAnyManual()) return;
        if (waitingForMessage || isProcessing) {
            abortGeneration++;
            isProcessing = false;
            claimedConversation = null;
            cancelWaitingMode();

        }
    }
    function toggleWaitingMode() {
        if (destroyed) return;
        if (isProcessing) return;
        if(heldComments.size&&isPreviewPanelOpen()){
            notice(null,'Hãy kiểm tra và đóng Preview đang mở trước khi bật F1.',6500);return;
        }
        if (cloneModeActive) { abortAllAutomation(); return; }
        if (isAnyManual()) {
            startF1Hold();
            return;
        }

        if (waitingForMessage) { cancelWaitingMode(); return; }
        rearmEpoch++;
        claimedConversation = null;
        clearSkipKeys();
        releasePreviewLocksBeforeStart('bật lại F1');
        warnSamePagePeers();
        waitingForMessage = true;
        f1State = 'armed';

        updateStatusDot();
        rollRandomSnippetMode();
        startConversationObserver();
        const first = findEligibleF1Target();
        if (first) void runTarget(first);
    }
    async function runManualComment() {
        if (destroyed || isProcessing || cloneModeActive) return;
        cancelWaitingMode();
        isProcessing = true;
        claimedConversation = getOpenedConversationItem();
        const generation = abortGeneration;
        const flowId = ++flowCounter;
        try {
            assertNotAborted(generation);

            const mode = resolveCommentMode('F2', pushCmtEnabled, pushCmtCatchEnabled);
            const result = await processComment(flowId, generation, { ignoreOccupied: true, mode });
            assertNotAborted(generation);
            if (result === 'preview-pending') {
                console.warn(`[Pancake Auto] Flow ${flowId}: F2 dừng an toàn — chưa xác minh preview.`);
            } else if (result === 'close-unverified') {
                console.warn(`[Pancake Auto] Flow ${flowId}: F2 — preview đã gửi OK, chỉ còn khung UI chưa đóng.`);
            } else if (result === 'skipped') {

            } else if (result === 'push-cmt') {

            } else if (result === 'clone-ready') {
                await enterCloneMessMode(generation, flowId, { noRearm: true, looseMess: true });
                assertNotAborted(generation);
            } else throw new Error('Kết quả CMT không hợp lệ: ' + result);

        } catch (error) {
            if (!isAbortError(error)) console.error(`[Pancake Auto] Flow ${flowId} F2 lỗi:`, error);
            else ;
        } finally {
            if(generation!==abortGeneration)return;
            stopSuggestionObserver();
            if(!destroyed)await sleep(250);
            if(generation!==abortGeneration)return;
            isProcessing = false;
            updateStatusDot();
            if (generation === abortGeneration && !destroyed && cloneModeActive) void tryRunCloneMess();
        }
    }
    async function runManualTagging() {
        if (destroyed || isProcessing || cloneModeActive) return;
        cancelWaitingMode();
        isProcessing = true;
        const generation = abortGeneration;
        const flowId = ++flowCounter;
        try {
            assertNotAborted(generation);

            // 2.0.31: F3 không xác minh bằng DOM nữa. Thứ tự: dòng chat đang chọn -> store -> URL.
            let manualTarget=snapshotPhoneTarget(getOpenedConversationItem())||tagTargetFromStore();
            if(!manualTarget?.customer){
                // 2.0.34: không đọc được page/khách vẫn gắn thẻ bằng bấm nút trên thanh thẻ.
                manualTarget={phoneTarget:true,key:getIdentityRowKey(getOpenedConversationItem())||'',name:'',
                    customer:bookkeepingCustomer(getOpenedConversationItem(),null),isComment:false,hadPhone:false,identityFrom:'none'};
                notice(null,'F3 · Chưa đọc được page/khách — vẫn gắn thẻ bằng cách bấm nút.',6000);
                console.warn('[Pancake Auto] Flow',flowId,'F3 · chưa đọc được page/khách → bấm nút (không gọi API).');
            }
            if(manualTarget.fromStore||manualTarget.fromUrl)
                console.info('[Pancake Auto] F3 · gắn thẻ bằng API cho',manualTarget.customer.page+'_'+manualTarget.customer.customer,'(không cần chat hiển thị)');
            await executeTagging(generation, { twoTagsOnly: !!pushCmtEnabled, expectedName:manualTarget,flowId });
            assertNotAborted(generation);
            if (f3SendDotPending) {
                // Ô nhập chỉ có khi chat đang mở; nếu lấy mục tiêu từ store/URL thì bỏ qua bước gửi '/.'.
                if(manualTarget.fromStore||manualTarget.fromUrl||manualTarget.identityFrom==='none'){
                    console.warn('[Pancake Auto] F3 · chat không hiển thị nên bỏ qua gửi "/." (thẻ đã gắn xong).');
                }else{
                    await sendComposerCommand('/.', false, flowId, generation, manualTarget);
                    assertNotAborted(generation);
                }
            }

        } catch (error) {
            if (!isAbortError(error)) {notice(null,'F3 · '+error.message,5000);console.error(`[Pancake Auto] Flow ${flowId} F3 lỗi:`, error);}
            else ;
        } finally {
            if(generation!==abortGeneration)return;
            if(tagDropdownOpenedByScript)await closeTagDropdown(generation);
            f3SendDotPending = false;
            if(!destroyed)await sleep(250);
            if(generation!==abortGeneration)return;
            isProcessing = false;
            updateStatusDot();
        }
    }

    const pointerDownHandler = event => {
        if (destroyed) return;
        if (!event.isTrusted || !waitingForMessage) return;
        const target = event.target;
        if (target && typeof target.closest === 'function' && target.closest('#pancake-color-filter-panel, #pancake-color-filter-toggle-btn, #pancake-junk-filter-btn, #pancake-skip-wait-btn, #pancake-push-cmt-btn, #pancake-push-cmt-catch-btn, #pancake-push-cmt-catch-edit-btn, #pancake-name-tag-box, #pancake-name-tag-panel, #pancake-catch-gap-box, #pancake-send-wait-box, #pancake-tag-gap-box')) return;
        if (f1HoldActive) return;
        cancelWaitingMode();
    };
    addManagedEventListener(window, 'pointerdown', pointerDownHandler, true);
    addManagedEventListener(window, 'pointermove', event => {
        if (destroyed || !event.isTrusted) return;
        lastPointerX = event.clientX;
        lastPointerY = event.clientY;
        if (!isAnyManual() || !waitingForMessage || f1State !== 'armed' || isProcessing) return;
        checkPointerHoverTarget();
    }, true);

    const keyDownHandler = event => {
        if (destroyed) return;
        if (isAltPHotkey(event)) return;
        if (!event.isTrusted) return;
        const isEscape = event.key === 'Escape' || event.key === 'Esc' || event.keyCode === 27;
        if (isEscape) { event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation(); if (!event.repeat) abortAllAutomation(); return; }
        const isF1 = event.key === 'F1' || event.keyCode === 112;
        const isF2 = event.key === 'F2' || event.keyCode === 113;
        const isF3 = event.key === 'F3' || event.keyCode === 114;
        if (isF1 || isF2 || isF3) { event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation(); }
        if (isF1) {
            if (event.repeat) return;
            if (isAnyManual()) startF1Hold();
            else toggleWaitingMode();
            return;
        }
        if (isF3) {
            if (event.repeat) return;
            const now = Date.now();
            if (lastF3At && now - lastF3At <= F3_DOUBLE_MS) {
                lastF3At = now;
                f3SendDotPending = true;

                if (!isProcessing && !cloneModeActive) void runManualTagging();
                return;
            }
            lastF3At = now;
            f3SendDotPending = false;
            if (waitingForMessage) cancelWaitingMode();
            if (isProcessing || cloneModeActive) return;
            void runManualTagging();
            return;
        }
        if (waitingForMessage) cancelWaitingMode();
        if (event.repeat || isProcessing || cloneModeActive) return;
        if (isF2) { void runManualComment(); return; }
    };
    addManagedEventListener(window, 'keydown', keyDownHandler, true);
    addManagedEventListener(window, 'keyup', event => {
        if (destroyed) return;
        if (isAltPHotkey(event)) {
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
        }
        if (destroyed || !event.isTrusted) return;
        const isF1 = event.key === 'F1' || event.keyCode === 112;
        if (!isF1) return;
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        if (isAnyManual()) stopF1Hold();
    }, true);

    function destroy() {
        if (destroyed) return;
        abortGeneration++;
        destroyed = true;
        stopTabKeepAlive();
        waitingForMessage = false;
        f1State = 'off';
        cloneModeActive = false;
        cloneProcessing = false;
        claimedConversation = null;
        isProcessing = false;
        processedCloneKeys.clear();
        stopHoverRaf();
        stopConversationObserver();
        stopCloneObserver();
        stopSuggestionObserver();
        while (cleanupFunctions.length) {
            const cleanup = cleanupFunctions.pop();
            try { cleanup(); } catch (e) { console.warn('[Pancake Auto] Cleanup lỗi:', e); }
        }

    }
    window[INSTANCE_KEY] = { destroy };
    const beforeUnloadHandler = () => { destroy(); };
    addManagedEventListener(window, 'beforeunload', beforeUnloadHandler);
    addCleanup(() => {
        try { window.removeEventListener('keydown', earlyAltPHandler, true); } catch {}
        try { document.removeEventListener('keydown', earlyAltPHandler, true); } catch {}
        try { document.documentElement.removeEventListener('keydown', earlyAltPHandler, true); } catch {}
        try { window.removeEventListener('keyup', earlyAltPHandler, true); } catch {}
        try { document.removeEventListener('keyup', earlyAltPHandler, true); } catch {}
    });
    function bootUi() {
        if (!document.body) return;
        if(saleSaveState.startsWith('⚠'))notice(null,saleSaveState,6000);
        updateStatusDot();
        updateJunkFilterButton();
        updateSkipWaitButton();
        updatePushCmtCatchButtons();
        updateCatchGapBox();
        updateSendWaitBox();
        updateTagGapBox();
        updateNameTagBox();
        updateNameTagPanel();
        loadColorFilterState();
        updateColorFilterPanel();
        updateColorFilterToggleButton();
        applyUiChromeVisibility();
        startTabKeepAlive();
        startTabPresence();

    }
    if (document.body) bootUi();
    else document.addEventListener('DOMContentLoaded', bootUi, { once: true });
})();



