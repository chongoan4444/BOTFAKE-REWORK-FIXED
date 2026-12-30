/* Preserve existing AutoRMKT markup while using the maintained Bootstrap 5 data API. */
(() => {
  'use strict';
  if(globalThis.__armktBootstrap5Compat)return;globalThis.__armktBootstrap5Compat=true;
  const toggles=new Set(['modal','collapse','tab','pill','list','dropdown','button','popover','tooltip']);
  const dismiss=new Set(['modal','alert','toast']);
  function upgrade(element){
    if(!(element instanceof Element))return;
    const toggle=element.getAttribute('data-toggle'),close=element.getAttribute('data-dismiss');
    const component=toggles.has(toggle)||dismiss.has(close)||element.matches('.modal,.collapse,.carousel');
    if(toggles.has(toggle)&&!element.hasAttribute('data-bs-toggle'))element.setAttribute('data-bs-toggle',toggle);
    if(dismiss.has(close)&&!element.hasAttribute('data-bs-dismiss'))element.setAttribute('data-bs-dismiss',close);
    if(component)for(const name of ['target','parent','backdrop','keyboard','focus','interval','pause','wrap','ride','offset','placement','container','trigger','delay','html','title','content']){
      if(element.hasAttribute('data-'+name)&&!element.hasAttribute('data-bs-'+name))element.setAttribute('data-bs-'+name,element.getAttribute('data-'+name));
    }
  }
  function scan(root){if(root instanceof Element)upgrade(root);root.querySelectorAll?.('[data-toggle],[data-dismiss],.modal,.collapse,.carousel').forEach(upgrade);}
  scan(document);
  document.addEventListener('click',event=>{for(let node=event.target;node instanceof Element;node=node.parentElement)upgrade(node);},true);
  new MutationObserver(records=>{for(const record of records){if(record.type==='attributes')upgrade(record.target);else record.addedNodes.forEach(node=>{if(node instanceof Element)scan(node);});}}).observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['data-toggle','data-dismiss','data-target','data-parent']});
})();
