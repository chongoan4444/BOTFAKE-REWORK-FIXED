// ==UserScript==
// @name         Pancake Notification Cleaner
// @namespace    salescript.notification-cleaner
// @version      1.1.0
// @description  Giới hạn thông báo Pancake đánh dấu hội thoại chưa đọc còn tối đa một thông báo.
// @author       SALESCRIPT
// @match        https://pancake.vn/*
// @match        https://pages.fm/*
// @match        https://pancake.ph/*
// @match        https://pancake.id/*
// @match        https://pancake.in/*
// @match        https://pancake.biz/*
// @match        https://pancake.net/*
// @match        https://socialos.vip/*
// @grant        none
// @run-at       document-start
// @noframes
// ==/UserScript==

(function () {
  'use strict';

  const NOTIFICATION_SELECTOR = '.ant-notification';
  const NOTICE_SELECTOR = '.ant-notification-notice';
  const WRAPPER_SELECTOR = '.ant-notification-notice-wrapper';
  const CLEANER_FLAG = '__PANCAKE_NOTIFICATION_CLEANER__';
  const MAX_MATCHING_NOTICES = 1;

  // Chỉ giới hạn đúng nhóm thông báo trong ảnh. Các thông báo lỗi/cảnh báo khác của Pancake
  // không bị can thiệp.
  const UNREAD_SUCCESS_TEXT = /(?:đánh dấu\s+chưa đọc|marked\s+(?:as\s+)?unread|unread\s+success)/i;

  if (window[CLEANER_FLAG]) return;
  window[CLEANER_FLAG] = true;

  function normalizedText(element) {
    return String(element && element.textContent || '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function isMatchingNotice(notice) {
    return !!(
      notice &&
      notice.classList &&
      notice.classList.contains('notification-success') &&
      UNREAD_SUCCESS_TEXT.test(normalizedText(notice))
    );
  }

  function removeWrapper(wrapper) {
    if (!wrapper || wrapper.getAttribute('data-pancake-cleaner-removed') === '1') return false;
    wrapper.setAttribute('data-pancake-cleaner-removed', '1');
    try {
      wrapper.remove();
    } catch (error) {
      try {
        if (wrapper.parentNode) wrapper.parentNode.removeChild(wrapper);
      } catch (ignored) {
        // React có thể đã tháo node trong lúc notification tự đóng.
      }
    }
    return true;
  }

  function limitContainer(container) {
    if (!container || !container.querySelectorAll) return 0;

    // Ant Design xếp notice mới ở cuối container. Giữ lại notice mới nhất, xóa phần dư.
    const matching = [];
    container.querySelectorAll(NOTICE_SELECTOR).forEach((notice) => {
      if (isMatchingNotice(notice)) matching.push(notice);
    });

    const extraCount = Math.max(0, matching.length - MAX_MATCHING_NOTICES);
    let removed = 0;
    for (let i = 0; i < extraCount; i += 1) {
      const notice = matching[i];
      const wrapper = (notice.closest && notice.closest(WRAPPER_SELECTOR)) || notice;
      if (removeWrapper(wrapper)) removed += 1;
    }
    return removed;
  }

  function limitAllKnownContainers() {
    let removed = 0;
    document.querySelectorAll(NOTIFICATION_SELECTOR).forEach((container) => {
      removed += limitContainer(container);
    });
    return removed;
  }

  // Theo dõi riêng từng portal notification, thay vì nghe toàn bộ DOM của trang.
  // Đây là phần quan trọng để userscript không tạo thêm lag khi danh sách chat render lại.
  const watchedContainers = new WeakSet();
  function watchContainer(container) {
    if (!container || watchedContainers.has(container)) return;
    watchedContainers.add(container);

    limitContainer(container);

    if (typeof MutationObserver !== 'function') return;
    const observer = new MutationObserver(() => {
      // Notification container thường chỉ có vài node; quét phạm vi nhỏ này là O(số notice),
      // không quét lại danh sách hội thoại của Pancake.
      limitContainer(container);
    });
    observer.observe(container, { childList: true, subtree: true });
  }

  function discoverFromBodyChild(node) {
    if (!node || node.nodeType !== 1) return;
    if (node.matches && node.matches(NOTIFICATION_SELECTOR)) {
      watchContainer(node);
      return;
    }
    // Chỉ chạy khi một node trực tiếp dưới body vừa được thêm; không chạy cho từng mutation
    // bên trong toàn trang.
    if (node.querySelectorAll) {
      node.querySelectorAll(NOTIFICATION_SELECTOR).forEach(watchContainer);
    }
  }

  function attachToBody(body) {
    if (!body) return;

    // Xử lý các notice đã tồn tại trước khi userscript kịp khởi động.
    body.querySelectorAll(NOTIFICATION_SELECTOR).forEach(watchContainer);

    if (typeof MutationObserver !== 'function') return;
    const bodyObserver = new MutationObserver((records) => {
      records.forEach((record) => {
        // Chỉ theo dõi child trực tiếp của body. Ant Design mặc định tạo portal notification
        // trực tiếp dưới body; không đặt subtree=true ở đây để tránh bắt mutation của chat list.
        Array.from(record.addedNodes || []).forEach(discoverFromBodyChild);
      });
    });
    bodyObserver.observe(body, { childList: true });
  }

  function start() {
    if (document.body) {
      attachToBody(document.body);
      return;
    }

    // Ở document-start, body có thể chưa được tạo. Observer này chỉ theo dõi child trực tiếp
    // của html cho đến khi thấy body rồi tự ngắt.
    if (typeof MutationObserver === 'function' && document.documentElement) {
      const bootObserver = new MutationObserver(() => {
        if (!document.body) return;
        bootObserver.disconnect();
        attachToBody(document.body);
      });
      bootObserver.observe(document.documentElement, { childList: true });
    } else {
      document.addEventListener('DOMContentLoaded', () => attachToBody(document.body), { once: true });
    }
  }

  // API tùy chọn cho DevTools; tự động giới hạn vẫn chỉ giữ lại một notice phù hợp.
  window.__PANCAKE_LIMIT_NOTIFICATIONS__ = limitAllKnownContainers;
  window.__PANCAKE_CLEAR_ALL_NOTIFICATIONS__ = () => {
    let removed = 0;
    document.querySelectorAll(WRAPPER_SELECTOR).forEach((wrapper) => {
      if (removeWrapper(wrapper)) removed += 1;
    });
    return removed;
  };

  start();
})();
