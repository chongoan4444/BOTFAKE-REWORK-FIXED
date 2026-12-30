/* VERSION 2.3.0: Các khóa đăng nhập / hồ sơ OUT / tải PAGE cùng quản lý nút.
 * Không chụp disabled/aria-disabled do một khóa tạm khác thành trạng thái gốc.
 * Mỗi khóa chỉ gỡ phần của mình; khóa còn lại và disabled nghiệp vụ được giữ.
 * PAGE chỉ khóa aria/CSS, không ghi đè native disabled của luồng nghiệp vụ.
 */
(function () {
  'use strict';
  if (window.__armktButtonLocks) return;
  var states = new WeakMap();
  function nativeOwners(state) {
    return Array.from(state.owners.values()).some(function (native) { return native; });
  }
  function setAria(control, value) {
    if (value === null) control.removeAttribute('aria-disabled');
    else if (control.getAttribute('aria-disabled') !== value) control.setAttribute('aria-disabled', value);
  }
  function acquire(control, owner, native) {
    if (!control || !owner) return;
    var state = states.get(control);
    if (!state) {
      state = { owners: new Map(), aria: control.getAttribute('aria-disabled'), nativeBase: null };
      states.set(control, state);
    }
    if (native && !nativeOwners(state)) state.nativeBase = !!control.disabled;
    state.owners.set(owner, !!native);
    if (nativeOwners(state) && 'disabled' in control && !control.disabled) control.disabled = true;
    setAria(control, 'true');
    return state.nativeBase;
  }
  function release(control, owner) {
    var state = control && states.get(control);
    if (!state || !state.owners.has(owner)) return;
    var hadNative = nativeOwners(state);
    state.owners.delete(owner);
    var hasNative = nativeOwners(state);
    if (hadNative && 'disabled' in control) {
      var disabled = hasNative || state.nativeBase === true;
      if (control.disabled !== disabled) control.disabled = disabled;
    }
    if (hadNative && !hasNative) state.nativeBase = null;
    if (state.owners.size) setAria(control, 'true');
    else {
      setAria(control, state.aria);
      states.delete(control);
    }
  }
  window.__armktButtonLocks = Object.freeze({ acquire: acquire, release: release });
}());
