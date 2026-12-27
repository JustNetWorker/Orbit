/* Standalone mobile read-only view. No native desktop/session mutation hooks. */
const OrbitMobile=(()=>{
 'use strict';
 const NODE=/^[A-Za-z0-9][A-Za-z0-9_.-]{0,62}$/;
 const int=(x,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
 const text=(x,max=160)=>typeof x==='string'&&!/[\x00-\x1f\x7f]/.test(x)&&x.length<=max;
 const num=(x,min,max)=>typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max;
 const invalid=()=>{throw Error('invalid')};
 function shouldOpen(w){const v=new URLSearchParams(w.location.search).get('view');return v==='mobile'||(v!=='desktop'&&w.matchMedia('(max-width: 700px) and (pointer: coarse)').matches)}
 function metrics(r,active=true){
  const out={cpu:null,mem:null,maxmem:null};
  for(const [k,min,max] of [['cpu',0,1],['mem',0,Number.MAX_SAFE_INTEGER],['maxmem',1,Number.MAX_SAFE_INTEGER]]){
   if(r[k]==null)continue;if(typeof r[k]!=='number'||!Number.isFinite(r[k]))invalid();if(num(r[k],min,max))out[k]=r[k];
  }
  if(out.mem!==null&&out.maxmem!==null&&out.mem>out.maxmem)out.mem=null;
  if(!active)out.cpu=out.mem=null;
  return out;
 }
 function resources(raw){
  if(!Array.isArray(raw)||raw.length>10000)invalid();
  const nodes=[],guests=[],ids=new Set();
  for(const r of raw){
   if(!r||typeof r!=='object'||Array.isArray(r)||!text(r.type,32)||!text(r.id,160))invalid();
   if(!['node','qemu','lxc'].includes(r.type))continue;
   if(typeof r.node!=='string'||!NODE.test(r.node))invalid();
   if(r.status!=null&&!text(r.status,32))invalid();
   if(r.type==='node'){
    if(r.id!=='node/'+r.node||ids.has(r.id))invalid();ids.add(r.id);
    nodes.push({id:r.id,node:r.node,status:r.status==='online'?'online':r.status==='offline'?'offline':'unknown',...metrics(r,r.status==='online')});
   }else{
    if(!int(r.vmid,100,999999999)||r.id!==r.type+'/'+r.vmid||ids.has('guest/'+r.vmid))invalid();ids.add('guest/'+r.vmid);
    if(r.name!=null&&!text(r.name,512))invalid();
    if(r.template!=null&&![0,1,false,true].includes(r.template))invalid();
    const isTemplate=r.template===1||r.template===true;
    guests.push({id:r.id,node:r.node,type:r.type,vmid:r.vmid,name:r.name||r.id,status:['running','stopped','paused','suspended'].includes(r.status)?r.status:'unknown',isTemplate,...metrics(r,r.status==='running'&&!isTemplate)});
   }
  }
  for(const g of guests){const n=nodes.find(n=>n.node===g.node);g.nodeVisible=!!n;g.runningUnconfirmed=g.status==='running'&&!g.isTemplate&&(!n||n.status!=='online');if(n&&n.status!=='online')g.cpu=g.mem=null;}
  return {nodes,guests,runningGuests:guests.filter(g=>!g.isTemplate&&g.status==='running').length,templates:guests.filter(g=>g.isTemplate).length};
 }
 function taskPath(r,node,now){
  if(typeof node!=='string'||!NODE.test(node)||!r.nodes.some(n=>n.node===node)||!int(now,86400))invalid();
  return 'nodes/'+node+'/tasks?source=archive&limit=50&since='+(now-86400)+'&until='+now;
 }
 function tasks(raw,node,until,observed){
  if(!Array.isArray(raw)||raw.length>50||!int(until,86400)||!int(observed,until)||typeof node!=='string'||!NODE.test(node))invalid();
  const seen=new Set(),out=[];let ignored=0;
  for(const r of raw){
   if(!r||typeof r!=='object'||Array.isArray(r)||r.node!==node||!text(r.type,80)||!int(r.starttime,until-86400,until)||r.status!=null&&!text(r.status,512)||!text(r.upid,512))invalid();
   const match=/^UPID:([^:\s/]+):[0-9a-f]{8}:[0-9a-f]{8,9}:([0-9a-f]{8}):([a-z0-9_-]+):([^:\s/]*):([^:\s/]+):$/i.exec(r.upid);
   let owner=r.user;
   if(r.tokenid!=null){if(!text(owner,256)||!/^[^\s:/!@]+@[A-Za-z0-9_.-]+$/.test(owner)||!text(r.tokenid,128)||!/^[A-Za-z0-9_.-]+$/.test(r.tokenid))invalid();owner+='!'+r.tokenid;}
   if(!match||match[1]!==node||parseInt(match[2],16)!==r.starttime||match[3]!==r.type||String(r.id??'')!==match[4]||(owner!==undefined&&owner!==match[5])||seen.has(r.upid))invalid();seen.add(r.upid);
   // Missing completion time is unsupported rather than invented. No raw owner/UPID in returned task.
   if(r.endtime==null){ignored++;continue;}if(!int(r.endtime,r.starttime,observed))invalid();
   out.push({type:r.type,start:r.starttime,end:r.endtime,outcome:r.status==='OK'?'ok':typeof r.status==='string'&&/^WARNINGS: [0-9]+$/.test(r.status)?'warning':'unknown'});
  }
  out.sort((a,b)=>b.end-a.end);out.ignored=ignored;return out;
 }
 const BODY_LIMIT=2*1024*1024;
 async function readJSONResponse(r){
  let reader=null;
  try{
   const length=r.headers?.get('content-length');
   if(length!==null&&length!==undefined&&(!/^\d+$/.test(length)||Number(length)>BODY_LIMIT))invalid();
   if(!r.body||typeof r.body.getReader!=='function')invalid();
   reader=r.body.getReader();const decoder=new TextDecoder('utf-8',{fatal:true});let raw='',total=0;
   for(;;){const {done,value}=await reader.read();if(done)break;
    if(Object.prototype.toString.call(value)!=='[object Uint8Array]')invalid();total+=value.byteLength;if(total>BODY_LIMIT)invalid();raw+=decoder.decode(value,{stream:true});}
   raw+=decoder.decode();return JSON.parse(raw).data;
  }catch{try{if(reader)await reader.cancel();else await r.body?.cancel()}catch{}invalid();}
  finally{try{reader?.releaseLock()}catch{}}
 }
 function mount({language}){
  const tr=(ru,en)=>language.value==='en'?en:ru;
  const d=document,el=(tag,cls,value)=>{const x=d.createElement(tag);if(cls)x.className=cls;if(value!==undefined)x.textContent=value;return x};
  const btn=(label,fn)=>{const x=el('button','om-button',label);x.type='button';x.addEventListener('click',fn);return x};
  const main=el('main','om-shell');main.id='orbit-mobile';d.body.classList.add('orbit-mobile-view');d.body.append(main);
  let tab='overview',node='',filter='',type='',epoch=0,controller=null,timer=null,expiry=null,view=null,taskRows=null,taskState='not-requested',state='idle',updated=0,acceptedMono=0,acceptedWall=0;
  const top=el('header','om-top'),brand=el('div','om-brand','◉ Orbit'),actions=el('div','om-actions'),lang=btn('EN',()=>{language.toggle();d.documentElement.lang=language.value;refresh()});
  const refreshButton=btn('↻',()=>refresh());refreshButton.dataset.mobileRefresh='';const link=el('a','om-link');link.href='/';link.target='_blank';link.rel='noopener noreferrer';
  top.append(brand,actions);actions.append(lang,refreshButton,link);
  const heading=el('section','om-heading'),title=el('h1'),scope=el('p','om-sub'),notice=el('p','om-state');notice.setAttribute('role','status');heading.append(title,scope,notice);
  const content=el('section','om-content'),nav=el('nav','om-nav');nav.setAttribute('aria-label','Orbit');
  for(const id of ['overview','guests','tasks']){const b=btn('',()=>{tab=id;refresh()});b.dataset.mobileTab=id;nav.append(b)}
  // Keep the search shell mounted across data refresh/expiry; only private rows are purged.
  const guestPane=el('section','om-content'),tools=el('div','om-filter'),search=el('input','om-select'),select=el('select','om-select'),list=el('div','om-list');
  search.type='search';tools.append(search,select);guestPane.append(tools,list);
  for(const [v,label] of [['',''],['qemu','VM'],['lxc','CT']]){const opt=el('option','',label);opt.value=v;select.append(opt)}
  search.oninput=()=>{filter=search.value;drawGuests()};select.onchange=()=>{type=select.value;drawGuests()};
  main.append(top,heading,content,guestPane,nav);
  function blank(next){
   epoch++;controller?.abort();controller=null;clearTimeout(timer);clearTimeout(expiry);timer=expiry=null;
   view=null;taskRows=null;taskState='not-requested';updated=acceptedMono=acceptedWall=0;state=next;filter=type='';if(next!=='loading')node='';content.replaceChildren();list.replaceChildren();search.value=select.value='';paint();return epoch;
  }
  function statusLabel(v){return ({online:tr('В сети','Online'),offline:tr('Недоступен','Offline'),running:tr('Работает','Running'),stopped:tr('Выключена','Stopped'),paused:tr('Пауза','Paused'),suspended:tr('Приостановлена','Suspended')})[v]||tr('Неизвестно','Unknown')}
  const pct=x=>x===null?'—':Math.round(x*100)+'%';
  const ram=r=>r.mem===null||r.maxmem===null?'—':pct(r.mem/r.maxmem);
  function card(label,value,attr){const x=el('article','om-card'),n=el('strong','om-value',value);if(attr)n.dataset[attr]='';x.append(el('span','om-sub',label),n);return x}
  function stillFresh(){return state==='fresh'&&performance.now()>=acceptedMono&&performance.now()-acceptedMono<16000&&Date.now()>=acceptedWall&&Date.now()-acceptedWall<16000}
  function drawGuests(){
   list.replaceChildren();if(!view||tab!=='guests')return;
   if(!stillFresh()){blank('expired');return}
   for(const g of view.guests.filter(g=>(!type||g.type===type)&&(!filter||(g.name+' '+g.vmid).toLowerCase().includes(filter.toLowerCase())))){
    const x=el('article','om-card om-guest');x.dataset.mobileGuest=g.id;const top=el('div','om-row');top.append(el('strong','',g.name),el('span','om-pill',g.isTemplate?tr('Шаблон','Template'):g.runningUnconfirmed?tr('Работает по данным PVE, не подтверждено','Running reported by PVE, unconfirmed'):statusLabel(g.status)));x.append(top,el('p','om-sub',(g.type==='qemu'?'VM':'CT')+' '+g.vmid+' · '+g.node+(g.nodeVisible?'':tr(' (узел не виден)',' (node not visible)'))),el('p','om-sub','CPU '+pct(g.cpu)+' · RAM '+ram(g)));list.append(x);
   }
   if(!list.children.length)list.append(el('p','om-sub',tr('Нет видимых совпадений','No visible matches')));
  }
  function paint(){
   lang.textContent=tr('EN','RU');lang.setAttribute('aria-label',tr('Переключить язык','Switch language'));
   refreshButton.setAttribute('aria-label',tr('Обновить','Refresh'));link.textContent=tr('Proxmox ↗','Proxmox ↗');link.setAttribute('aria-label',tr('Открыть Proxmox отдельно для входа и управления','Open Proxmox separately to sign in and manage'));
   guestPane.hidden=tab!=='guests';content.hidden=tab==='guests';search.placeholder=tr('Поиск имени или VMID','Search name or VMID');search.setAttribute('aria-label',tr('Поиск гостей','Search guests'));select.setAttribute('aria-label',tr('Тип гостя','Guest type'));select.children[0].textContent=tr('Все','All');
   const names={overview:tr('Обзор','Overview'),guests:tr('Гости','Guests'),tasks:tr('Задачи','Tasks')};title.textContent=names[tab];scope.textContent=tr('Только чтение · доступные через Proxmox данные','Read only · data visible through Proxmox');
   for(const b of nav.children){b.textContent=names[b.dataset.mobileTab];if(b.dataset.mobileTab===tab)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')}
   notice.dataset.mobileState=state;
   notice.textContent=({idle:tr('Обновите данные.','Refresh data.'),loading:tr('Читаю Proxmox…','Reading Proxmox…'),fresh:tr('Снимок: ','Snapshot: ')+new Date(updated).toLocaleTimeString(),denied:tr('Нет доступного сеанса или прав. Войдите штатно в Proxmox и обновите.','No available session or permission. Sign in through Proxmox, then refresh.'),invalid:tr('Некорректный ответ API. Данные не показаны.','Invalid API response. Data not displayed.'),error:tr('Данные недоступны. Обновите позже.','Data unavailable. Refresh later.'),expired:tr('Снимок истёк. Обновите данные.','Snapshot expired. Refresh data.')})[state]||'';
   if(state!=='fresh'||!view)return;
   content.replaceChildren();
   if(tab==='overview'){
    const grid=el('div','om-grid'),selected=view.nodes.find(n=>n.node===node);
    grid.append(card('CPU',selected?pct(selected.cpu):'—','mobileCpu'),card('RAM',selected?ram(selected):'—'),card(tr('Работают по данным PVE (видимые)','Running reported by PVE (visible)'),String(view.runningGuests)),card(tr('Шаблоны (видимые)','Templates (visible)'),String(view.templates)),card(tr('Видимые гости и шаблоны','Visible guests and templates'),String(view.guests.length)),card(tr('Видимые узлы','Visible nodes'),String(view.nodes.length)));
    content.append(grid);
    if(view.nodes.length){const picker=el('select','om-select');picker.setAttribute('aria-label',tr('Узел','Node'));for(const n of view.nodes){const o=el('option','',n.node+' · '+statusLabel(n.status));o.value=n.node;picker.append(o)}picker.value=node;picker.onchange=()=>{node=picker.value;refresh()};content.append(picker)}
   }else if(tab==='guests'){
    drawGuests();
   }else{
    if(view.nodes.length){const picker=el('select','om-select');picker.setAttribute('aria-label',tr('Узел задач','Task node'));for(const n of view.nodes){const o=el('option','',n.node);o.value=n.node;picker.append(o)}picker.value=node;picker.onchange=()=>{node=picker.value;refresh()};content.append(picker)}
    content.append(el('p','om-sub',tr('Архив за 24 часа, не более 50 записей выбранного узла.','Archive for 24 hours, up to 50 entries for the selected node.')));
    for(const t of taskRows||[]){const c=el('article','om-card');const row=el('div','om-row');row.append(el('strong','',t.type),el('span','om-pill',t.outcome==='ok'?tr('Успешно','Succeeded'):t.outcome==='warning'?tr('Предупреждения','Warnings'):tr('Исход неизвестен','Unknown outcome')));c.append(row,el('p','om-sub',new Date(t.end*1000).toLocaleString()));content.append(c)}
    if(taskState==='not-requested')content.append(el('p','om-sub',tr('Нет видимого узла. Архив не запрашивался.','No visible node. Archive not requested.')));
    else if(taskState==='unavailable')content.append(el('p','om-sub',tr('Архив задач недоступен. Выберите другой видимый узел.','Task archive unavailable. Select another visible node.')));
    else if(taskRows?.ignored)content.append(el('p','om-sub',tr('Неполных записей без результата: ','Unsupported incomplete entries: ')+taskRows.ignored));
    else if(taskRows?.length===0)content.append(el('p','om-sub',tr('Нет видимых записей архива','No visible archive entries')));
   }
  }
  async function get(path,c){
   // The only dynamic endpoint is constructed by taskPath() from visible validated nodes.
   const r=await fetch('/api2/json/'+path,{method:'GET',mode:'same-origin',credentials:'same-origin',cache:'no-store',redirect:'error',signal:c.signal});
   if(!r.ok){try{await r.body?.cancel()}catch{}throw Error(r.status===401?'session':r.status===403?'denied':'error')}
   return readJSONResponse(r);
  }
  async function refresh(){
   const current=blank('loading');if(d.hidden){blank('idle');return}
   const c=controller=new AbortController();const began=performance.now(),wall=Date.now();timer=setTimeout(()=>c.abort(),9000);
   const valid=()=>current===epoch&&!c.signal.aborted&&!d.hidden&&performance.now()>=began&&performance.now()-began<16000&&Date.now()>=wall&&Date.now()-wall<16000;
   try{
    const r=resources(await get('cluster/resources',c));if(!valid())return;
    const selected=r.nodes.some(n=>n.node===node)?node:(r.nodes[0]?.node||'');
    let t=null,tState='not-requested';
    if(tab==='tasks'&&selected){try{
     // PVE filters task starttime by the requested until. A valid task can finish in flight.
     const requestedWall=Date.now(),until=Math.floor(requestedWall/1000);
     const raw=await get(taskPath(r,selected,until),c),observedWall=Date.now();
     if(observedWall<requestedWall)throw Error('clock');
     t=tasks(raw,selected,until,Math.floor(observedWall/1000));tState='fresh';
    }catch(e){if(['session','clock'].includes(e?.message))throw e;tState='unavailable';}}
    if(!valid())return;
    view=r;taskRows=t;taskState=tState;node=selected;updated=Date.now();acceptedMono=began;acceptedWall=wall;state='fresh';paint();expiry=setTimeout(()=>{if(current===epoch)blank('expired')},Math.max(1,16000-(performance.now()-began)));
   }catch(e){if(current===epoch)blank(['denied','session'].includes(e?.message)?'denied':e?.message==='invalid'?'invalid':'error')}
   finally{if(current===epoch){clearTimeout(timer);timer=null;controller=null;if(state==='loading')blank('error')}}
  }
  // No polling while hidden; visibility return does not silently retain a possibly different account's data.
  d.addEventListener('visibilitychange',()=>{if(d.hidden)blank('idle');else refresh()});
  addEventListener('pagehide',()=>blank('idle'));addEventListener('pageshow',e=>{if(e.persisted)refresh()});addEventListener('focus',()=>{if(state==='fresh'&&!stillFresh())blank('expired')});
  refresh();
 }
 return Object.freeze({shouldOpen,resources,taskPath,tasks,readJSONResponse,mount});
})();
if(typeof globalThis!=='undefined')globalThis.OrbitMobile=OrbitMobile;
