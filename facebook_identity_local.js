/* AutoRMKT 3.3.0: Facebook identity is local UI data, independent of PHP sync.
 * Only the account identity from the Facebook worker is accepted, never a PAGE
 * option, the currently viewed profile, or an arbitrary sidebar person's name.
 */
(() => {
 'use strict';
 if(globalThis.ArmktFacebookIdentityLocal)return;
 const KEYS=['armkt_facebook_name_v1','armkt_facebook_url_v1','armkt_facebook_uid_v1'];
 const id=value=>/^\d{5,}$/.test(String(value||'').trim())?String(value).trim():'';
 function name(value){
   const text=String(value||'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim();
   return text.length>=2&&text.length<=120&&!['facebook','meta','home','trang chủ','profile','trang cá nhân','menu','account','tài khoản','see profile','xem trang cá nhân','chưa có dữ liệu'].includes(text.toLocaleLowerCase('vi-VN'))?text:'';
 }
 function url(value,uid){
   const fallback=uid?'https://www.facebook.com/profile.php?id='+encodeURIComponent(uid):'';
   try{
     const u=new URL(String(value||''),'https://www.facebook.com/');
     if(u.protocol!=='https:'||!(u.hostname==='facebook.com'||u.hostname.endsWith('.facebook.com')))return fallback;
     const segments=decodeURIComponent(u.pathname).split('/').filter(Boolean);
     if(segments.length!==1||/ad_center/i.test(u.href))return fallback;
     const path=segments[0].toLowerCase();
     if(path==='profile.php')return fallback;
     if(['professional_dashboard','groups','pages','watch','marketplace','gaming','events','friends','messages','notifications','settings','help','privacy','ads','business','latest','reel','reels','photo','photos','stories','saved','memories','fundraisers','bookmarks','facebook','meta','login','login.php','checkpoint','me'].includes(path))return fallback;
     if(/^\d+$/.test(path)&&path!==uid)return fallback;
     return 'https://www.facebook.com/'+encodeURIComponent(segments[0])+'/';
   }catch{return fallback;}
 }
 function fromCurrentUser(data={},accountId){
   const uid=id(accountId);if(!uid)return null;
   const candidates=[data.ACCOUNT_ID,data.USER_ID,data.id].map(id).filter(Boolean);
   if(candidates.length&&!candidates.includes(uid))return null;
   return {id:uid,name:name(data.NAME||data.name||data.FULL_NAME),url:url('',uid)};
 }
 let chain=Promise.resolve();
 function serialize(work){const next=chain.catch(()=>{}).then(work);chain=next.catch(()=>{});return next;}
 function clear(){return serialize(()=>chrome.storage.local.remove(KEYS));}
 function save(identity,actor={}){
   return serialize(async()=>{
     if(actor?.blocked||['page','alternate'].includes(actor?.actorType)){await chrome.storage.local.remove(KEYS);return false;}
     const uid=id(identity?.id),account=id(actor?.accountId),active=id(actor?.actorId);
     /* 2.9.3: lần tải PAGE này Facebook không trả thông tin tài khoản (thiếu CurrentUserInitialData) → GIỮ tên/link Via đã lưu nếu vẫn
      * đúng tài khoản đang đăng nhập; chỉ xóa khi biết chắc đã đổi sang tài khoản khác. Trước đây xóa luôn → tên Via hiện rồi mất. */
     if(!uid){
       const kept=await chrome.storage.local.get(KEYS),keptUid=id(kept[KEYS[2]]);
       if(keptUid&&account&&keptUid!==account)await chrome.storage.local.remove(KEYS);
       return false;
     }
     if((account&&account!==uid)||(active&&active!==uid)){await chrome.storage.local.remove(KEYS);return false;}
     const stored=await chrome.storage.local.get(KEYS),same=id(stored[KEYS[2]])===uid;
     const incoming=name(identity.name),resolvedName=incoming||(same?name(stored[KEYS[0]]):'');
     const incomingUrl=url(identity.url,uid),storedUrl=same?url(stored[KEYS[1]],uid):'';
     const resolvedUrl=storedUrl&&!storedUrl.includes('/profile.php?')&&incomingUrl.includes('/profile.php?')?storedUrl:incomingUrl;
     const values={[KEYS[0]]:resolvedName,[KEYS[1]]:resolvedUrl,[KEYS[2]]:uid};
     if(KEYS.some(key=>String(stored[key]||'')!==values[key]))await chrome.storage.local.set(values);
     return true;
   });
 }
 globalThis.ArmktFacebookIdentityLocal=Object.freeze({fromCurrentUser,save,clear});
})();
