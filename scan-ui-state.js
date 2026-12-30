/* 4.4.11: hide only the scan-step catalogue heading/tools while scanning. */
/* 2.4.5: ĐANG QUÉT → ẩn các popup kết quả / chờ đè lên khung quét (GỬI THÀNH CÔNG · chờ lệnh CHẠY TIẾP, PAGE HẾT KHÁCH,
 * SERVER HẾT KHÁCH, KHÔNG TÌM THẤY PAGE, QUÉT XONG, LỖI ẢNH / VIDEO, chờ PAGE khác). Chỉ ẩn bằng CSS, không xóa: luồng CHẠY TIẾP
 * vẫn chạy như cũ, quét dừng / xong thì popup còn hiệu lực hiện lại. Popup đăng nhập Facebook / lịch tạm dừng vẫn hiện. */
(() => {
 'use strict';
 let queued=false;
 const HIDE=['autoRMKTSendSuccessOverlay','autoRMKTServerEmptyOverlay','autoRMKTPageNotFoundOverlay','autoRMKTScanSuccessOverlay',
  'armkt_auto_scan_exhausted_overlay','autoRMKTRateLimitWaitOverlay','autoRMKTImageErrorOverlay'];
 function css(){
  if(document.getElementById('armkt_scan_hide_popups_css')||!(document.head||document.documentElement))return;
  const st=document.createElement('style');st.id='armkt_scan_hide_popups_css';
  st.textContent=HIDE.map(id=>'html.armkt-scan-running #'+id).join(',')+'{display:none!important}';
  (document.head||document.documentElement).appendChild(st);
 }
 function sync(){queued=false;
  const scanning=document.getElementById('fchat_ai_scan')?.value==='1'||document.getElementById('armkt_unified_scan_button')?.getAttribute('data-scan-state')==='scanning';
  const root=document.documentElement;if(root.classList.contains('armkt-scan-running')!==scanning){css();root.classList.toggle('armkt-scan-running',scanning);}
  const modal=document.getElementById('myModalABC');if(!modal)return;
  const running=document.getElementById('fchat_ai_scan')?.value==='1';
  if(modal.classList.contains('armkt-scan-in-progress')!==running)modal.classList.toggle('armkt-scan-in-progress',running);
 }
 function schedule(){if(!queued){queued=true;queueMicrotask(sync);}}
 new MutationObserver(schedule).observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['class','value','data-scan-state']});
 document.addEventListener('input',schedule,true);document.addEventListener('change',schedule,true);
 window.addEventListener('armkt_scan_complete',schedule);setInterval(sync,200);sync();
})();
