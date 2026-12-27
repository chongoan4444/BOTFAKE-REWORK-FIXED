// ==UserScript==
// @name         Pancake Notification Cleaner
// @namespace    salescript.notification-cleaner
// @version      1.0.0
// @description  Tự động xóa các thông báo Pancake đánh dấu hội thoại chưa đọc bị lặp và che màn hình.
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

  const NOTICE_SELECTOR = '.ant-notification-notice';
  const WRAPPER_SELECTOR = '.ant-notification-notice-wrapper';
  const CLEANER_FLAG = '__PANCAKE_NOTIFICATION_CLEANER__';

  // Chỉ xóa đúng loại thông báo trong ảnh: thông báo thành công đánh dấu chưa đọc.
  // Các thông báo lỗi/cảnh báo khác của Pancake vẫn được giữ lại.
  const UNREAD_SUCCESS_TEXT = /(?:đánh dấu\s+chưa đọc|marked\s+(?:as\s+)?unread|unread\s+success)/i;

  if (window[CLEANER_FLAG]) return;
  window[CLEANER_FLAG] = true;

  function normalizedText(element) {
    return String(element && element.textContent || '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function isUnreadSuccessNotice(notice) {
    return !!(
      notice &&
      notice.classList &&
      notice.classList.contains('notification-success') &&
      UNREAD_SUCCESS_TEXT.test(normalizedText(notice))
    );
  }

  function removeNotice(notice) {
    if (!isUnreadSuccessNotice(notice)) return false;

    const wrapper = (notice.closest && notice.closest(WRAPPER_SELECTOR)) || notice;
    if (!wrapper || wrapper.getAttribute('data-pancake-cleaner-removed') === '1') return false;

    // Đánh dấu trước khi xóa để tránh xử lý trùng trong cùng một MutationObserver callback.
    wrapper.setAttribute('data-pancake-cleaner-removed', '1');
    try {
      wrapper.remove();
    } catch (error) {
      try {
        if (wrapper.parentNode) wrapper.parentNode.removeChild(wrapper);
      } catch (ignored) {
        // Không làm ảnh hưởng đến Pancake nếu DOM đã bị React thay thế.
      }
    }
    return true;
  }

  function clearUnreadSuccessNotices(root) {
    if (!root || !root.querySelectorAll) return 0;
    let removed = 0;
    root.querySelectorAll(NOTICE_SELECTOR).forEach((notice) => {
      if (removeNotice(notice)) removed += 1;
    });
    return removed;
  }

  // Hàm này chỉ để dùng thủ công trong DevTools nếu cần dọn ngay các notice đang hiện.
  function clearAllNotices(root) {
    if (!root || !root.querySelectorAll) return 0;
    let removed = 0;
    root.querySelectorAll(WRAPPER_SELECTOR).forEach((wrapper) => {
      try {
        wrapper.remove();
        removed += 1;
      } catch (error) {
        try {
          if (wrapper.parentNode) {
            wrapper.parentNode.removeChild(wrapper);
            removed += 1;
          }
        } catch (ignored) {
          // Ignore a node React đã tháo khỏi DOM.
        }
      }
    });
    return removed;
  }

  function collectNotices(node, result) {
    if (!node) return;
    const element = node.nodeType === 1 ? node : node.parentElement;
    if (!element) return;

    const parentNotice = element.closest && element.closest(NOTICE_SELECTOR);
    if (parentNotice) result.add(parentNotice);
    if (element.matches && element.matches(NOTICE_SELECTOR)) result.add(element);
    if (element.querySelectorAll) {
      element.querySelectorAll(NOTICE_SELECTOR).forEach((notice) => result.add(notice));
    }
  }

  function start(root) {
    if (!root) return;

    // Dọn các thông báo đã xuất hiện trước khi userscript chạy.
    clearUnreadSuccessNotices(root);

    if (typeof MutationObserver === 'function') {
      const observer = new MutationObserver((records) => {
        const notices = new Set();
        records.forEach((record) => {
          collectNotices(record.target, notices);
          Array.from(record.addedNodes || []).forEach((node) => collectNotices(node, notices));
        });
        notices.forEach(removeNotice);
      });

      // Notification của Ant Design được render dưới body bằng portal, nên theo dõi toàn bộ document.
      observer.observe(root, { childList: true, subtree: true });
    }

    // API tùy chọn cho DevTools: chỉ dọn notice chưa đọc hoặc dọn toàn bộ notice.
    window.__PANCAKE_CLEAR_UNREAD_NOTIFICATIONS__ = () => clearUnreadSuccessNotices(root);
    window.__PANCAKE_CLEAR_ALL_NOTIFICATIONS__ = () => clearAllNotices(root);
  }

  if (document.documentElement) {
    start(document.documentElement);
  } else {
    document.addEventListener('DOMContentLoaded', () => start(document.documentElement), { once: true });
  }
})();
