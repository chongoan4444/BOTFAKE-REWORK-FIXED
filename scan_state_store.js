/* 2.7.6: Scan state belongs to the extension, never Facebook localStorage.
 * Synchronous session cache keeps scanning responsive; bounded serialized writes
 * retain checkpoints/snapshots in chrome.storage.local (unlimitedStorage).
 * Startup reads are revision-fenced; null tombstones prevent stale resurrection. */
(() => {
  'use strict';
  if(globalThis.__armktScanStateStore)return;
  const keys={next_url:'armkt_scan_checkpoint_v1',armkt_active_scan_snapshot_v1:'armkt_active_scan_snapshot_v1',armkt_scan_reload_pause_v1:'armkt_scan_reload_pause_v1'};
  const values={},revisions={},errors={};let chain=Promise.resolve(),loaded=false;
  const copy=value=>value&&typeof value==='object'?{...value}:value;
  function normalize(key,value){
    if(!value||typeof value!=='object')return null;
    if(key==='next_url'){
      if(!/^\d{5,30}$/.test(String(value.page_id||'')))return null;
      if(value.before_call==null&&value.retry_start!==true)return null;
      if(value.before_call!=null&&!/^\d{1,22}$/.test(String(value.before_call)))return null;
    }else if(value.version!==1||!/^\d{5,30}$/.test(String(value.pageId||'')))return null;
    return copy(value);
  }
  function call(method,input){
    return new Promise(resolve=>{
      let settled=false;
      const done=(ok,data,error)=>{if(settled)return;settled=true;clearTimeout(timer);resolve({ok,data,error});};
      const timer=setTimeout(()=>done(false,null,'Bộ nhớ tiện ích chưa phản hồi.'),4000);
      try{
        chrome.storage.local[method](input,data=>{
          let error;try{error=chrome.runtime.lastError;}catch(e){error=e;}
          done(!error,data,error?String(error.message||error):'');
        });
      }catch(error){done(false,null,String(error.message||error));}
    });
  }
  function legacy(key){try{return normalize(key,JSON.parse(localStorage.getItem(key)||'null'));}catch(_){return null;}}
  for(const key of Object.keys(keys)){values[key]=legacy(key);revisions[key]=0;}
  function write(key,value){
    if(!Object.prototype.hasOwnProperty.call(keys,key))return Promise.resolve(false);
    const data=normalize(key,value),revision=++revisions[key];values[key]=data;
    const job=chain.catch(()=>{}).then(async()=>{
      if(revisions[key]!==revision)return true;
      const result=await call('set',{[keys[key]]:data});
      if(revisions[key]!==revision)return result.ok;
      errors[key]=result.ok?'':result.error;
      // Remove only this addon's legacy key AFTER its extension copy is durable.
      if(result.ok){try{localStorage.removeItem(key);}catch(_){}}
      return result.ok;
    });
    chain=job.catch(()=>false);return chain;
  }
  const ready=(async()=>{
    const result=await call('get',Object.values(keys));
    if(result.ok){
      for(const key of Object.keys(keys)){
        if(revisions[key]!==0)continue;
        if(Object.prototype.hasOwnProperty.call(result.data||{},keys[key])){
          values[key]=normalize(key,result.data[keys[key]]);
          try{localStorage.removeItem(key);}catch(_){}
        }else if(values[key])write(key,values[key]);
      }
    }
    loaded=true;
  })().catch(()=>{loaded=true;});
  /* 3.2.4: thẻ khác của hồ sơ này vừa quét → lấy lại bản lưu mới nhất trước khi nhận lượt quét của thẻ đó. */
  async function refresh(){
    await chain.catch(()=>{});
    const before={...revisions},result=await call('get',Object.values(keys));
    if(result.ok)for(const key of Object.keys(keys))if(revisions[key]===before[key])values[key]=normalize(key,(result.data||{})[keys[key]]);
    return result.ok;
  }
  globalThis.__armktScanStateStore={
    get:key=>copy(values[key]??null),set:write,remove:key=>write(key,null),ready,refresh,
    flush:()=>chain,get loaded(){return loaded;},error:key=>errors[key]||''
  };
})();
