/* Keep old documents fenced after an extension update, without treating MV3 sleep as reload. */
(() => {
  'use strict';
  if (globalThis.ArmktExtensionLifecycleBackground) return;
  const staleTabs = new Set(), version = chrome.runtime.getManifest().version;
  const urls = ['https://*.facebook.com/*','https://facebook.com/*','https://www.instagram.com/*'];
  const message = 'Tiện ích vừa được cập nhật hoặc tải lại. Hãy tải lại trang Facebook (F5), mở tiện ích rồi bấm Tiếp tục.';
  let updatePending = false;
  function probe(tabId) {
    return new Promise(resolve => {
      let settled = false;
      const done = value => { if (!settled) { settled = true;clearTimeout(timer);resolve(value); } };
      const timer = setTimeout(() => done(false), 1200);
      try { chrome.tabs.sendMessage(tabId, {action:'ARMKT_EXTENSION_CONTEXT_PROBE_V1'}, reply => {
        const error = chrome.runtime.lastError;
        done(!error && reply?.armktLifecycleReady === true && reply.version === version);
      }); } catch (_) { done(false); }
    });
  }
  async function checkTab(tabId) {
    if (!Number.isInteger(tabId)) return {ready:!updatePending};
    if (staleTabs.has(tabId) || updatePending) return {ready:false};
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    // Closed profiles and unsupported URLs retain the existing engine handling.
    if (!tab || !/^https:\/\/([^/]+\.)?(facebook\.com|instagram\.com)\//i.test(tab.url || tab.pendingUrl || '')) return {ready:true};
    if (await probe(tabId)) return {ready:!updatePending && !staleTabs.has(tabId)};
    // 2.5.4: trang bận (thẻ ẩn, máy chậm) có thể trả lời chậm — thử lại trong khoảng 10 giây trước khi kết luận
    // "tiện ích vừa tải lại", tránh báo nhầm làm chiến dịch dừng.
    for (let attempt = 0; attempt < 4; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 1500));
      if (updatePending || staleTabs.has(tabId)) return {ready:false};
      const again = await chrome.tabs.get(tabId).catch(() => null);
      if (!again || again.status === 'loading') return {ready:false,defer:true};
      if (await probe(tabId)) return {ready:!updatePending && !staleTabs.has(tabId)};
    }
    const current = await chrome.tabs.get(tabId).catch(() => null);
    if (!current || current.status === 'loading') return {ready:false,defer:true};
    staleTabs.add(tabId);return {ready:false};
  }
  async function show(tabId) {
    try {
      await chrome.scripting.insertCSS({target:{tabId},files:['css/extension-reload.css']});
      await chrome.scripting.executeScript({target:{tabId},func:() => {globalThis.__armktForceExtensionReload = true;}});
      await chrome.scripting.executeScript({target:{tabId},files:['js/extension-lifecycle-content.js']});
      await chrome.scripting.executeScript({target:{tabId},func:() => globalThis.ArmktExtensionLifecycle?.requireReload()});
    } catch (_) { /* A tab may close or navigate while the update is being handled. */ }
  }
  async function showFull(tabId) {
    try {
      await chrome.scripting.insertCSS({target:{tabId},files:['css/extension-reload.css']});
      await chrome.scripting.executeScript({target:{tabId},func:() => {globalThis.__armktForceFullAddon = true;}});
      await chrome.scripting.executeScript({target:{tabId},files:['js/extension-lifecycle-content.js']});
      await chrome.scripting.executeScript({target:{tabId},func:() => globalThis.ArmktExtensionLifecycle?.requireFull()});
    } catch (_) { /* The document may have closed. */ }
  }
  async function showDeleted(tabId){
     try{
       await chrome.scripting.insertCSS({target:{tabId},files:['css/extension-reload.css']});
       await chrome.scripting.executeScript({target:{tabId},func:()=>{globalThis.__armktForceAccountDeleted=true;}});
       await chrome.scripting.executeScript({target:{tabId},files:['js/extension-lifecycle-content.js']});
       await chrome.scripting.executeScript({target:{tabId},func:()=>globalThis.ArmktExtensionLifecycle?.requireDeleted()});
     }catch(_){/* A tab may close while the account is being deleted. */}
   }
   chrome.runtime.onMessage.addListener((request, sender, reply) => {
    if (request?.action !== 'ARMKT_EXTENSION_CONTEXT_READY_V1' || sender.id !== chrome.runtime.id || !sender.tab || sender.frameId > 0) return false;
    staleTabs.delete(sender.tab.id);reply({ok:true});return false;
  });
  chrome.tabs.onRemoved.addListener(id => staleTabs.delete(id));
  chrome.runtime.onInstalled.addListener(details => {
    if (details.reason === 'install') return;
    // Set synchronously before any async restore/next recipient can proceed.
    updatePending = true;
    // Pause synchronously, before tabs.query or another pending send can resolve.
    const engine = globalThis.__armktLoginRecoveryEngine;
    let immediatePause;
    try { immediatePause = Promise.resolve(engine?.pauseExtensionReload?.()).catch(() => {}); } catch (_) {}
    (async () => {
      const tabs = await chrome.tabs.query({url:urls});
      tabs.forEach(tab => staleTabs.add(tab.id));
      try {
        await immediatePause;await engine?.ready;await engine?.pauseExtensionReload?.();
        await globalThis.ArmktCommerce?.scanActivity(false);await globalThis.ArmktCommerce?.syncActivity();
      } catch (_) { /* A missing/revoked credential must never hide the reload instructions. */ }
      let restoredTab=null;
      try{restoredTab=await globalThis.ArmktScanRecoveryBackground?.recoverInstalledTab();}catch(_){}
      await Promise.allSettled(tabs.filter(tab=>tab.id!==restoredTab).map(tab => show(tab.id)));
    })().catch(() => {}).finally(() => {updatePending = false;});
  });
  globalThis.ArmktExtensionLifecycleBackground = {checkTab,show,showDeleted,showFull,message};
})();
