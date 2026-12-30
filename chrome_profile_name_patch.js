/* Profile presentation owns DOM nodes, never a second profile-name writer. */
(() => {
 'use strict';
 const KEY='armkt_chrome_profile_name',SLOT='__armktProfileNameDisplayControllerV1';
 const FIELD='.armkt-chrome-profile-name',DISPLAY='.armkt-profile-name-display';
 function contextAlive(){try{return !!chrome.runtime.id&&!!chrome.runtime.getManifest().version;}catch(_){return false;}}
 let version='';try{version=chrome.runtime.getManifest().version;}catch(_){}
 const previous=globalThis[SLOT];
 try{
  if(previous?.alive()&&previous.version===version){previous.refresh();return;}
  previous?.dispose();
 }catch(_){}
 if(!contextAlive())return;
 let name='',ready=false,queued=false,disposed=false,observer=null,timer=null;
 const clean=value=>String(value||'').replace(/\s+/g,' ').trim();
 function dispose(){
  if(disposed)return;disposed=true;clearInterval(timer);observer?.disconnect();
  document.removeEventListener('input',onInput,true);document.removeEventListener('click',onOptionsClick,true);
  document.removeEventListener('DOMContentLoaded',observe);
  try{chrome.storage.onChanged.removeListener(onStorage);}catch(_){}
 }
 function alive(){if(disposed)return false;if(!contextAlive()){dispose();return false;}return true;}
 function makeDisplay(){
  const display=document.createElement('span');display.className='armkt-profile-name-display';
  display.innerHTML='<span class="armkt-profile-name-symbol" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2"/></svg></span><strong class="armkt-profile-name-value"></strong>';
  return display;
 }
 function paint(){
  queued=false;if(!alive())return;
  document.querySelectorAll(FIELD).forEach(el=>{
   if(ready&&el.value!==name)el.value=name;
   if(!el.readOnly)el.readOnly=true;
   if(el.getAttribute('aria-readonly')!=='true')el.setAttribute('aria-readonly','true');
   if(!el.hidden)el.hidden=true;
   if(el.getAttribute('aria-hidden')!=='true')el.setAttribute('aria-hidden','true');
   if(el.tabIndex!==-1)el.tabIndex=-1;
   if(el.hasAttribute('title'))el.removeAttribute('title');
   // Reload/reinjection can leave DOM from another sandbox. Adopt its badge.
   let display=el.nextElementSibling?.matches(DISPLAY)?el.nextElementSibling:null;
   if(!display){
    display=Array.from(el.parentElement.querySelectorAll(DISPLAY)).find(node=>!node.previousElementSibling?.matches(FIELD))||makeDisplay();
    el.after(display);
   }
   const text=(ready?name:clean(el.value))||'Chưa đặt tên',value=display.querySelector('.armkt-profile-name-value');
   if(value.textContent!==text)value.textContent=text;
   if(display.title!==text)display.title=text;
   display.classList.toggle('is-empty',!(ready?name:clean(el.value)));
   const parent=el.closest('.armkt-chrome-profile-name-wrap')||el.parentElement;
   const links=Array.from(parent.querySelectorAll(':scope > .armkt-profile-options-link'));
   links.slice(1).forEach(link=>link.remove());
   if(!links.length){
    const link=document.createElement('button');link.type='button';link.className='btn btn-sm btn-success armkt-profile-options-link';
    link.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L9 17l-4 1 1-4Z"/></svg><span>Đổi tên</span>';link.title='Đổi tên hồ sơ';parent.append(link);
   }
  });
  // Each retained badge must immediately follow its own backing field.
  document.querySelectorAll(DISPLAY).forEach(display=>{if(!display.previousElementSibling?.matches(FIELD))display.remove();});
  document.querySelectorAll('.armkt-profile-name-save,.armkt-chrome-profile-save-state').forEach(el=>el.remove());
  if(ready)document.querySelectorAll('.armkt-result-profile-name').forEach(el=>{if(el.textContent!==name)el.textContent=name;});
 }
 function schedule(){if(!disposed&&!queued){queued=true;queueMicrotask(paint);}}
 function accept(value){if(!alive())return;const oldName=name;name=clean(value);ready=true;paint();if(oldName!==name)window.dispatchEvent(new CustomEvent('armkt_profile_name_changed',{detail:{profileName:name,oldProfileName:oldName}}));}
 function onStorage(changes,area){if(area==='local'&&changes[KEY])accept(changes[KEY].newValue);}
 function onInput(event){if(event.target?.matches?.(FIELD))paint();}
 function onOptionsClick(event){
  if(!alive())return;
  const link=event.target instanceof Element?event.target.closest('.armkt-profile-options-link'):null;
  if(!link||link.hasAttribute('data-armkt-full-lock'))return; /* nút khóa FULL của bản Demo tự hiện hộp riêng */
  // Capturing delegation also replaces dead listeners on retained Firefox DOM.
  event.preventDefault();event.stopImmediatePropagation();
  try{chrome.runtime.sendMessage({action:'ARMKT_PROFILE_OPTIONS_OPEN'},()=>{void chrome.runtime.lastError;});}catch(_){}
 }
 function observe(){if(!alive())return;if(document.documentElement){observer=new MutationObserver(schedule);observer.observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['readonly']});}schedule();}
 const identity=Object.freeze({getName:()=>ready?name:'',isReady:()=>ready});globalThis.ArmktProfileIdentity=identity;window.ArmktProfileIdentity=identity;
 globalThis[SLOT]={version,alive,dispose,refresh:schedule};
 chrome.storage.local.get(KEY,saved=>{if(!chrome.runtime.lastError)accept(saved?.[KEY]);});
 chrome.storage.onChanged.addListener(onStorage);
 document.addEventListener('input',onInput,true);document.addEventListener('click',onOptionsClick,true);
 if(document.documentElement)observe();else document.addEventListener('DOMContentLoaded',observe,{once:true});
 timer=setInterval(paint,500);
})();
