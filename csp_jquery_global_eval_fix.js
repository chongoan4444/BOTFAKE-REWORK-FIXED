/**
 * ============================================================================
 *  CSP FIX PATCH (Facebook)
 * ----------------------------------------------------------------------------
 *  Mục tiêu:
 *  - Chặn jQuery tự execute <script> inline (jQuery.globalEval) -> bị Facebook CSP block,
 *    gây spam lỗi trong chrome://extensions ("Executing inline script violates CSP...").
 *
 *  Cách làm:
 *  - Override jQuery.globalEval thành NO-OP
 *  - Override jQuery._evalUrl (nếu có) thành NO-OP
 *  - Ép jQuery.parseHTML luôn keepScripts=false để loại bỏ <script> khỏi HTML parse
 *
 *  Lưu ý:
 *  - Patch này chạy NGAY SAU jquery.js và TRƯỚC script.js (manifest đã được chỉnh thứ tự).
 *  - Không thay đổi logic nghiệp vụ khác.
 * ============================================================================
 */

(function () {
  try {
    if (!window.jQuery) return;

    var $ = window.jQuery;

    // 1) Stop jQuery from injecting inline <script> via globalEval (CSP will block it anyway).
    if (typeof $.globalEval === 'function') {
      $.globalEval = function () {
        // NO-OP on purpose (avoid CSP violation)
      };
    }

    // 2) Stop _evalUrl (used by some jQuery script-loading helpers)
    if (typeof $._evalUrl === 'function') {
      $._evalUrl = function () {
        // NO-OP on purpose
        try {
          return Promise.resolve();
        } catch (_) {
          return undefined;
        }
      };
    }

    // 3) Ensure parseHTML does not keep scripts (prevents later domManip from evaluating them).
    if (typeof $.parseHTML === 'function') {
      var _oldParseHTML = $.parseHTML;
      $.parseHTML = function (data, context, keepScripts) {
        try {
          return _oldParseHTML.call(this, data, context, false);
        } catch (e) {
          // fallback to original behavior if something unexpected happens
          return _oldParseHTML.call(this, data, context, keepScripts);
        }
      };
    }
  } catch (e) {
    // Silent fail - never break main flow
  }
})();
