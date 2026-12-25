/* Orbit Driver Center: two bounded, same-origin, read-only Proxmox requests. */
(function () {
 'use strict';
 const MAX_BYTES=524288, MAX_ROWS=256, FRESH_MS=60000, REQUEST_MS=12000;
 const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
 const own=(v,k)=>object(v)&&Object.hasOwn(v,k)?v[k]:undefined;
 const label=(v,max=160)=>typeof v==='string'&&v.trim()&&v.length<=max&&!/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(v)?v.trim():null;
 const hex=(v,n)=>typeof v==='string'&&new RegExp('^(?:0x)?[0-9a-f]{'+n+'}$','i').test(v)?v.toLowerCase():null;
 function paths(node){
  if(typeof node!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(node)||node.includes('..'))throw Error('node');
  const base='/api2/json/nodes/'+node+'/';
  return [base+'status',base+'hardware/pci'];
 }
 function kernel(status){
  if(!object(status))throw Error('status');
  return label(own(own(status,'current-kernel'),'release'),256)||label(own(status,'kversion'),256);
 }
 function devices(data){
  if(!Array.isArray(data))throw Error('pci');
  const rows=[], seen=new Set();let ignored=0;
  for(const item of data.slice(0,MAX_ROWS)){
   const rawId=own(item,'id');
   if(typeof rawId!=='string'||!/^(?:[0-9a-f]{4}:)?[0-9a-f]{2}:[01][0-9a-f]\.[0-7]$/i.test(rawId)){ignored++;continue}
   const id=rawId.toLowerCase().length===7?'0000:'+rawId.toLowerCase():rawId.toLowerCase();
   if(seen.has(id)){ignored++;continue}seen.add(id);
   const group=own(item,'iommugroup');
   const cls=own(item,'class');
   rows.push({id,vendor:hex(own(item,'vendor'),4),device:hex(own(item,'device'),4),
    class:hex(cls,6)||hex(cls,4),vendorName:label(own(item,'vendor_name')),deviceName:label(own(item,'device_name')),
    driver:label(own(item,'driver'),96),group:Number.isSafeInteger(group)&&group>=0?String(group):typeof group==='string'&&/^[0-9]{1,10}$/.test(group)?group:null});
  }
  return {rows,ignored,truncated:data.length>MAX_ROWS};
 }
 async function readPayload(response,valid){
  if(!valid())throw Error('context');
  if(!response.ok){const e=Error('http');e.status=response.status;throw e}
  const reader=response.body?.getReader();
  if(!reader)throw Error('body');
  try{
   const decoder=new TextDecoder('utf-8',{fatal:true});let size=0,raw='';
   for(;;){
    const part=await reader.read();
    if(!valid())throw Error('context');
    if(part.done)break;
    size+=part.value.byteLength;if(size>MAX_BYTES)throw Error('size');
    raw+=decoder.decode(part.value,{stream:true});
   }
   raw+=decoder.decode();
   const payload=JSON.parse(raw);
   if(!object(payload)||!Object.hasOwn(payload,'data'))throw Error('shape');
   return payload.data;
  }finally{try{reader.cancel().catch(()=>{})}catch{}reader.releaseLock()}
 }
 if(typeof module==='object'&&module.exports){module.exports={paths,kernel,devices,readPayload};return}
 let view=null;
 function context(){
  try{
   const win=window, host=win.parent, loc=host.location, f=win.frameElement;
   if(win.location.href!=='about:srcdoc'||loc.protocol!=='https:'||loc.pathname!=='/'||new URLSearchParams(loc.search).has('console')||document.hidden||!f?.isConnected||f.hidden||!f.matches('iframe.ob-desk')||!f.hasAttribute('srcdoc')||f.contentWindow!==win||f.ownerDocument!==host.document||!f.getClientRects().length)return null;
   const p=host.Proxmox,user=p?.UserName;
   if(!p?.Utils?.authOK?.()||typeof user!=='string'||!/^[A-Za-z0-9_.-]+@[A-Za-z0-9_.-]+$/.test(user))return null;
   return {user,origin:loc.origin,f,p};
  }catch{return null}
 }
 const valid=x=>{
  const c=context();return !!c&&view===x&&x.dialog.isConnected&&x.dialog.open&&c.user===x.context.user&&c.origin===x.context.origin&&c.f===x.context.f&&c.p===x.context.p;
 };
 function el(tag,text,cls){
  const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;
 }
 function clear(x){x.c?.abort();x.c=null;clearTimeout(x.timeout);clearTimeout(x.expiry);x.timeout=x.expiry=null;x.kernel.textContent='';x.list.replaceChildren();x.summary.textContent=''}
 function close(){
  if(!view)return;const x=view;view=null;
  clear(x);clearInterval(x.poll);x.observer?.disconnect();
  document.removeEventListener('visibilitychange',x.changed);
  window.removeEventListener('pagehide',x.close);
  if(x.dialog.open)x.dialog.close();
  x.dialog.remove();
  try{if(x.focus?.isConnected)x.focus.focus()}catch{}
 }
 const failure=(e)=>e?.status===403?'Недостаточно прав.':e?.status===401?'Сеанс истёк.':'Сведения недоступны. Повторите вручную.';
 const missing='API не сообщает';
 function detail(dl,key,value){
  dl.append(el('dt',key),el('dd',value??missing));
 }
 function renderDevices(x,s){
  x.summary.textContent=s.rows.length+' устройств показано'+(s.ignored?' · отброшено/повторы: '+s.ignored:'')+(s.truncated?' · показана только первая выборка до '+MAX_ROWS:'')+'.';
  if(!s.rows.length)x.list.append(el('p','В выборке нет подтверждённых PCI-устройств. Это не доказывает их отсутствие.'));
  for(const r of s.rows){
   const item=el('li',undefined,'orbit-driver-item'),dl=el('dl');
   item.append(el('h3',[r.deviceName,r.vendorName].filter(Boolean).join(' · ')||r.id));
   detail(dl,'PCI (BDF)',r.id);
   detail(dl,'Vendor ID',r.vendor);
   detail(dl,'Device ID',r.device);
   detail(dl,'Class',r.class);
   detail(dl,'Драйвер хоста',r.driver);
   detail(dl,'IOMMU-группа',r.group);
   if(r.driver==='vfio-pci')item.append(el('p','API сообщает привязку к vfio-pci. Это не доказывает назначение или использование устройством ВМ.'));
   item.append(dl);x.list.append(item);
  }
 }
 async function load(x){
  if(!valid(x)){close();return}
  clear(x);const c=x.c=new AbortController();x.read.disabled=true;x.note.textContent='Читаю сведения Proxmox…';
  let revoked=false;
  const active=()=>valid(x)&&x.c===c&&!c.signal.aborted&&!revoked;
  const current=()=>valid(x)&&x.c===c;
  x.timeout=setTimeout(()=>c.abort(),REQUEST_MS);
  async function get(path,parse){
   if(!active())throw Error('context');
   const response=await fetch(x.context.origin+path,{method:'GET',mode:'same-origin',credentials:'same-origin',redirect:'error',cache:'no-store',signal:c.signal});
   if(!active())throw Error('context');
   if(response.status===401){revoked=true;c.abort();const e=Error('session');e.status=401;throw e}
   return parse(await readPayload(response,active));
  }
  try{
   const [status,pci]=await Promise.allSettled([get(x.paths[0],kernel),get(x.paths[1],devices)]);
   if(!current()){if(view===x)close();return}
   if(revoked){clear(x);x.note.textContent='Сеанс Proxmox истёк. Войдите штатно.';x.read.disabled=true;return}
   if(c.signal.aborted){x.note.textContent='Запрос прерван по времени. Повторите вручную.';return}
   const checked=new Date();
   x.note.textContent='Снимок: '+checked.toLocaleTimeString('ru')+' · только чтение';
   x.kernel.textContent=status.status==='fulfilled'?(status.value??missing):failure(status.reason);
   if(pci.status==='fulfilled')renderDevices(x,pci.value);else x.summary.textContent=failure(pci.reason);
   x.expiry=setTimeout(()=>{if(!valid(x)){close();return}clear(x);x.note.textContent='Снимок устарел. Обновите вручную.'},FRESH_MS);
  }finally{
   if(view===x&&x.c===c){clearTimeout(x.timeout);x.timeout=null;x.c=null;x.read.disabled=revoked;}
  }
 }
 function open(options){
  let endpoints;try{endpoints=paths(options?.node)}catch{return false}
  const ctx=context();if(!ctx)return false;if(view)close();
  const dialog=el('dialog',undefined,'orbit-driver-dialog');dialog.id='orbitDriverCenterDialog';dialog.setAttribute('aria-labelledby','orbitDriverCenterTitle');
  const head=el('div',undefined,'orbit-driver-head'),heading=el('h2','Центр драйверов · '+options.node);heading.id='orbitDriverCenterTitle';
  const dismiss=el('button','Закрыть');dismiss.type='button';dismiss.addEventListener('click',close);head.append(heading,dismiss);
  const read=el('button','Обновить');read.type='button';
  const note=el('p');note.setAttribute('role','status');
  const kernelValue=el('p'),summary=el('p'),list=el('ul',undefined,'orbit-driver-list');
  const caveat=el('p','Только сведения, которые Proxmox возвращает через API. Не проверяются DKMS, гостевые драйверы, назначение PCI в ВМ или совместимость. Установок и изменений нет.','orbit-driver-caveat');
  dialog.append(head,el('p','Узел Proxmox · инвентаризация PCI без Shell.'),read,note,el('h3','Работающее ядро'),kernelValue,el('h3','PCI-устройства'),summary,list,caveat);
  const focus=document.activeElement;
  document.body.append(dialog);
  const x=view={dialog,focus,context:ctx,paths:endpoints,read,note,kernel:kernelValue,summary,list,c:null,changed:()=>{if(!valid(x))close()},close};
  dialog.addEventListener('cancel',e=>{e.preventDefault();close()});
  dialog.addEventListener('close',()=>{if(view===x)close()});
  read.addEventListener('click',()=>{if(!read.disabled)void load(x)});
  try{dialog.showModal()}catch{close();return false}
  document.addEventListener('visibilitychange',x.changed);
  window.addEventListener('pagehide',x.close);
  x.observer=new MutationObserver(x.changed);
  x.observer.observe(ctx.f,{attributes:true,attributeFilter:['hidden','style','class']});
  x.poll=setInterval(x.changed,1000);
  dismiss.focus();void load(x);return true;
 }
 globalThis.OrbitDriverCenter=Object.freeze({open,close});
})();
