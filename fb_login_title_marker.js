/* 2.0.5 (2.0.6: dấu hiệu theo cấu trúc, mọi ngôn ngữ): Facebook đang ở trang ĐĂNG NHẬP / CHECKPOINT → đổi tiêu đề tab thành "Log in to Facebook · Đăng nhập".
 * Trang đăng nhập mới của Facebook có tiêu đề đúng chữ "Facebook" (giống khi đã đăng nhập) nên Tool nuôi hồ sơ — chỉ đọc
 * tiêu đề cửa sổ, KHÔNG đọc cookie — không phân biệt được. Có tiêu đề này, Tool bỏ lướt Facebook cho hồ sơ chưa đăng nhập.
 * Chỉ đổi tiêu đề trang chính (không iframe), không gửi dữ liệu đi đâu, không đụng ô nhập. */
(() => {
  'use strict';
  if (window.top !== window || window.__armktFbLoginTitle) return;
  window.__armktFbLoginTitle = true;
  if (!/(^|\.)facebook\.com$/i.test(location.hostname)) return;
  const TITLE = 'Log in to Facebook · Đăng nhập';
  // 2.0.6: nhận biết theo CẤU TRÚC trang, không theo chữ → đúng với mọi ngôn ngữ Facebook (Việt, Anh, Thái, …).
  const isLoginPage = () => {
    if (/^\/(login|checkpoint|two_step_verification|recover)(\/|\.php|$)/i.test(location.pathname)) return true;
    if (document.querySelector('input[name="email"]') && document.querySelector('input[name="pass"]')) return true;
    if (document.querySelector('form[action*="/login"], form#login_form, [data-testid="royal_login_form"], [data-testid="royal_login_button"], button[name="login"]')) return true;
    // Ô mật khẩu hiện trên trang mà KHÔNG có khung bảng tin / thanh điều hướng của người đã đăng nhập.
    const pw = document.querySelector('input[type="password"]');
    return !!(pw && !document.querySelector('[role="feed"], [role="navigation"] a[href*="/friends"], [aria-label][role="banner"] [role="navigation"]'));
  };
  const mark = () => {
    try { if (isLoginPage() && !/log in|đăng nhập/i.test(document.title)) document.title = TITLE; } catch (_) {}
  };
  mark();
  let n = 0;
  const timer = setInterval(() => { mark(); if (++n >= 60) clearInterval(timer); }, 1000);
  try { new MutationObserver(mark).observe(document.head || document.documentElement, { childList: true, subtree: true, characterData: true }); } catch (_) {}
})();
