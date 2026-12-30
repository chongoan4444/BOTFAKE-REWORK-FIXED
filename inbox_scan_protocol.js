/* 2.7.5: Validate Facebook inbox batches before advancing or declaring completion.
 * Only message_threads.nodes with no GraphQL errors is a valid batch. Timestamp
 * pagination uses exact decimal arithmetic; HTTP failure/missing fields is not EOF. */
(() => {
  'use strict';
  function decimal(value){
    if(typeof value==='number'&&!Number.isSafeInteger(value))return null;
    const text=String(value??'');
    return /^\d{1,22}$/.test(text)&&BigInt(text)>0n?BigInt(text):null;
  }
  function classify(raw,before){
    const q=raw?.__q0__;
    if(!raw||typeof raw!=='object'||raw.error||raw.errors?.length||q?.error||q?.errors?.length)
      return {success:false,errorCode:'FB_GRAPHQL_ERROR',error:'Facebook trả lỗi khi lấy dữ liệu; chưa thể xác nhận quét hết khách.',fbError:(()=>{try{return typeof globalThis.__armktFbErrorText==='function'?globalThis.__armktFbErrorText(JSON.stringify(raw||null)):'';}catch(_){return '';}})()}; /* 2.0.2 */
    const data=q?.data??raw.data;
    const connection=data?.viewer?.message_threads;
    if(!connection||!Array.isArray(connection.nodes))return {success:false,errorCode:'FB_INBOX_SCHEMA',error:'Facebook chưa trả danh sách khách hàng hợp lệ; giữ vị trí quét để thử lại.'};
    const nodes=connection.nodes,info=connection.page_info;
    // has_previous_page can describe the newer side of the connection. It
    // must not override an explicit end on the next (older) page.
    const more=info?.has_next_page===true,finished=info?.has_next_page===false;
    const scan={nodes,finished,empty:nodes.length===0,nextBefore:null,cursorError:''};
    if(!nodes.length){
      if(more)return {success:false,errorCode:'FB_EMPTY_WITH_MORE',error:'Facebook báo còn dữ liệu nhưng trả phần rỗng; đang giữ nguyên vị trí.'};
      return {success:true,data:raw,scan};
    }
    if(finished)return {success:true,data:raw,scan};
    const times=nodes.map(n=>decimal(n?.updated_time_precise));
    if(times.some(t=>t===null)){scan.cursorError='Facebook thiếu mốc thời gian để lấy phần khách tiếp theo.';return {success:true,data:raw,scan};}
    const oldest=times.reduce((a,b)=>a<b?a:b),next=oldest-1n,previous=before==null?null:decimal(before);
    if(next<=0n||(before!=null&&previous===null)||(previous!==null&&next>=previous)){
      scan.cursorError='Facebook trả mốc phân trang không tiến về khách cũ hơn.';return {success:true,data:raw,scan};
    }
    scan.nextBefore=next<=BigInt(Number.MAX_SAFE_INTEGER)?Number(next):next.toString();
    return {success:true,data:raw,scan};
  }
  globalThis.__armktInboxScanProtocol={version:1,classify};
})();
