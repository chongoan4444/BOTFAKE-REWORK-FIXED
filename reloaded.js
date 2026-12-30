/* 5.2.4: tiêu đề có mã để tool AutoRMKT xác nhận tiện ích đã tải lại.
 * 2.1.0: thêm " v<bản đang chạy>" và " UPDATED <bản trước>" khi tải lại đã lên bản mới (Firefox tự cập nhật). Tool cũ tìm theo
 * "chứa chuỗi AutoRMKT-RELOAD-OK <mã>" nên vẫn nhận.
 * 3.1.1: trang hiện 3 bước kiểu hộp của Tool (giờ nạp lại, bản đang chạy / vừa lên từ bản nào, Tool đang đóng cửa sổ);
 * sáng / tối theo khóa armkt_addon_theme_v1 (TỰ ĐỘNG: 6:00–18:00 sáng). Tiêu đề giữ nguyên như cũ. */
(() => {
  const id = String(location.hash || '').replace(/^#/, '').replace(/[^a-f0-9]/g, '');
  const VRE = /^\d{1,5}(?:\.\d{1,5}){1,3}$/;
  let ver = '';
  try { ver = String(chrome.runtime.getManifest()?.version || ''); } catch (_) {}
  const base = 'AutoRMKT-RELOAD-OK ' + id + (VRE.test(ver) ? ' v' + ver : '');
  document.title = base;
  const cmp = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; };
  const p2 = n => String(n).padStart(2, '0');
  const now = new Date();
  const when = p2(now.getHours()) + ':' + p2(now.getMinutes()) + ':' + p2(now.getSeconds()) + ' ' + p2(now.getDate()) + '/' + p2(now.getMonth() + 1) + '/' + now.getFullYear();
  const autoMode = () => { const h = new Date().getHours(); return h >= 6 && h < 18 ? 'light' : 'dark'; };
  const setTheme = pref => { const m = pref === 'light' || pref === 'dark' ? pref : autoMode(); document.documentElement.setAttribute('data-theme', m); };
  setTheme('auto');
  let from = '';
  const paint = () => {
    const t = document.getElementById('rl-time'), v = document.getElementById('rl-ver'), f = document.getElementById('rl-from');
    if (t) t.textContent = 'Lúc ' + when;
    if (v && VRE.test(ver)) v.textContent = 'Bản ' + ver;
    if (f) f.textContent = from ? 'Vừa lên từ ' + from : (VRE.test(ver) ? 'Giữ nguyên bản đang chạy' : 'Tiện ích đang chạy mã mới');
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paint, { once: true }); else paint();
  try {
    chrome.storage.local.get(['armkt_reload_marker_v1', 'armkt_addon_theme_v1']).then(r => {
      setTheme(r?.armkt_addon_theme_v1?.mode);
      const st = r?.armkt_reload_marker_v1, prev = String(st?.from || '');
      if (st && st.id === id && VRE.test(ver) && VRE.test(prev) && cmp(ver, prev) > 0) { document.title = base + ' UPDATED ' + prev; from = prev; }
      if (document.readyState !== 'loading') paint();
    }).catch(() => {});
  } catch (_) {}
})();
