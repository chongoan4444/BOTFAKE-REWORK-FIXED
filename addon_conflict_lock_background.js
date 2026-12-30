/*
 * 2.7.2: nút "MỞ TRANG TẮT …" của hộp khóa tiện ích xung đột (addon_conflict_lock.js).
 * Trang Facebook không tự mở được chrome://extensions → nền mở tab chi tiết đúng tiện ích đó (có công tắc On) cạnh tab đang dùng.
 * 2.7.4: dò THEO TÊN bằng chrome.management (quyền "management"): tiện ích ĐANG BẬT có tên chứa "auto inbox" (bỏ dấu, không
 * phân biệt hoa thường, cả "autoinbox" viết liền) hoặc "zoo inbox", hoặc ID đã biết → xung đột. Tiện ích cài dạng giải nén mỗi
 * máy một ID nên không dò theo ID được. Chỉ mở trang của tiện ích đang nằm trong danh sách xung đột, chỉ nhận lệnh từ chính tiện ích này.
 */
(function () {
  'use strict';
  var KNOWN = ['gdclpofiddpjpinlgfanehngcbjdmcfa'];
  var SCAN_ACTION = 'ARMKT_CONFLICT_LOCK_SCAN_V1', OPEN_ACTION = 'ARMKT_CONFLICT_LOCK_OPEN_V1';

  function norm(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }
  function nameHit(name) {
    var n = ' ' + norm(name) + ' ', compact = n.replace(/ /g, '');
    return n.indexOf(' auto inbox') >= 0 || compact.indexOf('autoinbox') >= 0 || n.indexOf(' zoo inbox') >= 0;
  }
  function blobToDataUrl(blob) {
    return new Promise(function (resolve) {
      if (!blob || !blob.size || blob.size > 512 * 1024 || !/^image\//.test(blob.type || '')) { resolve(''); return; }
      var fr = new FileReader();
      fr.onload = function () { resolve(String(fr.result || '')); };
      fr.onerror = function () { resolve(''); };
      fr.readAsDataURL(blob);
    });
  }
  /* Icon của tiện ích kia (nếu đọc được) để hộp khóa hiện logo thật; không được thì hộp khóa dùng chữ cái đầu. */
  function iconOf(ext) {
    var icons = (ext.icons || []).slice().sort(function (a, b) { return (b.size || 0) - (a.size || 0); });
    var url = icons.length ? String(icons[0].url || '') : '';
    if (!url) return Promise.resolve('');
    return fetch(url).then(function (r) { return r.ok ? r.blob().then(blobToDataUrl) : ''; }, function () { return ''; });
  }
  function scan() {
    if (!chrome.management || typeof chrome.management.getAll !== 'function') return Promise.resolve(null);
    return chrome.management.getAll().then(function (all) {
      var hits = (all || []).filter(function (e) {
        return e && e.enabled && e.id !== chrome.runtime.id && e.type === 'extension' && (KNOWN.indexOf(e.id) >= 0 || nameHit(e.name));
      });
      return Promise.all(hits.map(function (e) {
        return iconOf(e).then(function (icon) { return { id: e.id, name: String(e.name || e.id).slice(0, 80), icon: icon }; });
      }));
    }, function () { return null; });
  }

  chrome.runtime.onMessage.addListener(function (msg, sender, reply) {
    if (!msg || sender.id !== chrome.runtime.id) return false;
    if (msg.action === SCAN_ACTION) {
      scan().then(function (list) { reply(list ? { ok: true, list: list } : { ok: false }); });
      return true;
    }
    if (msg.action !== OPEN_ACTION) return false;
    var id = String(msg.id || '');
    var allowed = KNOWN.indexOf(id) >= 0 ? Promise.resolve(true) : scan().then(function (list) {
      return !!(list && list.some(function (e) { return e.id === id; }));
    });
    allowed.then(function (ok) {
      if (!ok) { reply({ ok: false }); return; }
      var opt = { url: 'chrome://extensions/?id=' + id, active: true };
      if (sender.tab && typeof sender.tab.index === 'number') { opt.index = sender.tab.index + 1; opt.openerTabId = sender.tab.id; if (typeof sender.tab.windowId === 'number') opt.windowId = sender.tab.windowId; }
      chrome.tabs.create(opt).then(function () { reply({ ok: true }); }, function (e) { reply({ ok: false, error: String(e && e.message || e) }); });
    });
    return true;
  });
})();
