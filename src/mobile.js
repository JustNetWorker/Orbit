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
 // Preserve evidence from the card the user actually saw. A later lookup
 // by VMID alone could silently select a restored or newly created guest.
 function registration(r){
  if(!/^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*$/.test(r.node)||
     typeof r.name!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,252}$/.test(r.name)||
     typeof r.uid!=='string'||!/^[a-z2-7]{20}$/.test(r.uid)||!int(r.rtime,1,Date.now())||
     !['running','stopped'].includes(r.status)||r.template||r.lock!=null||r.hastate!=null||
     (r.ha!==undefined&&![false,0].includes(r.ha?.managed)))return null;
  const {id,node,type,vmid,name,status,uid,rtime}=r;
  return Object.freeze({id,node,type,vmid,name,status,uid,rtime});
 }
 function resources(raw){
  if(!Array.isArray(raw)||raw.length>10000)invalid();
  const nodes=[],guests=[],ids=new Set(),uids=new Map();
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
    if(typeof r.uid==='string')uids.set(r.uid,(uids.get(r.uid)||0)+1);
    guests.push({id:r.id,node:r.node,type:r.type,vmid:r.vmid,name:r.name||r.id,status:['running','stopped','paused','suspended'].includes(r.status)?r.status:'unknown',isTemplate,target:registration(r),...metrics(r,r.status==='running'&&!isTemplate)});
   }
  }
  const parents=new Map(nodes.map(n=>[n.node,n]));
  for(const g of guests){
   const n=parents.get(g.node);
   g.nodeVisible=!!n;g.runningUnconfirmed=g.status==='running'&&!g.isTemplate&&n?.status!=='online';
   if(n&&n.status!=='online')g.cpu=g.mem=null;
   if(g.target&&(n?.status!=='online'||uids.get(g.target.uid)!==1))g.target=null;
  }
  return {nodes,guests,runningGuests:guests.filter(g=>!g.isTemplate&&g.status==='running').length,templates:guests.filter(g=>g.isTemplate).length};
 }
 function taskPath(r,node,now){
  if(typeof node!=='string'||!NODE.test(node)||!r.nodes.some(n=>n.node===node)||!int(now,86400))invalid();
  return 'nodes/'+node+'/tasks?source=archive&limit=50&since='+(now-86400)+'&until='+now;
 }
 // No owner or UPID in a serialized row, DOM attribute or saved preference.
 // References disappear with the corresponding ephemeral archive rows.
 const powerJobs=new WeakMap();
 function taskOutcome(status){
  if(status==='OK')return 'ok';
  if(/^WARNINGS: [0-9]+$/.test(status))return 'warning';
  if(/^(?:TASK )?ERROR(?:: |$)/.test(status))return 'error';
  return 'unknown';
 }
 function tasks(raw,node,until,observed){
  if(!Array.isArray(raw)||raw.length>50||!int(until,86400)||!int(observed,until)||typeof node!=='string'||!NODE.test(node))invalid();
  const seen=new Set(),out=[];let ignored=0;
  for(const r of raw){
   if(!r||typeof r!=='object'||Array.isArray(r)||r.node!==node||!text(r.type,80)||!int(r.starttime,until-86400,until)||r.status!=null&&!text(r.status,512)||!text(r.upid,512))invalid();
   const match=/^UPID:([^:\s/]+):[0-9a-f]{8}:[0-9a-f]{8,9}:([0-9a-f]{8}):([a-z0-9_-]+):([^:\s/]*):([^:\s/]+):$/i.exec(r.upid);
   if(r.id!=null&&typeof r.id!=='string'&&!int(r.id))invalid();
   let owner=r.user;
   if(r.tokenid!=null){if(!text(owner,256)||!/^[^\s:/!@]+@[A-Za-z0-9_.-]+$/.test(owner)||!text(r.tokenid,128)||!/^[A-Za-z0-9_.-]+$/.test(r.tokenid))invalid();owner+='!'+r.tokenid;}
   if(!match||match[1]!==node||parseInt(match[2],16)!==r.starttime||match[3]!==r.type||String(r.id??'')!==match[4]||(owner!==undefined&&owner!==match[5])||seen.has(r.upid))invalid();seen.add(r.upid);
   // Missing completion time is unsupported rather than invented. No raw owner/UPID in returned task.
   if(r.endtime==null){ignored++;continue;}if(!int(r.endtime,r.starttime,observed))invalid();
   const entry={type:r.type,start:r.starttime,end:r.endtime,outcome:taskOutcome(r.status)};
   const [, ,pid,pstart]=r.upid.split(':');
   if((r.pid!==undefined&&r.pid!==parseInt(pid,16))||
      (r.pstart!==undefined&&r.pstart!==parseInt(pstart,16)))entry.outcome='unknown';
   if(/^(qm|vz)(start|shutdown|reboot)$/.test(r.type)){
    entry.power=true;
    if(entry.outcome==='ok'&&r.tokenid==null&&r.user===match[5]&&/^[\w.+-]+@[\w.-]+$/.test(r.user)){
     const {user,upid,type,starttime,endtime,status}=r;
     powerJobs.set(entry,Object.freeze({node,user,upid,type,id:match[4],starttime,endtime,status}));
    }
   }
   out.push(entry);
  }
  out.sort((a,b)=>b.end-a.end);out.ignored=ignored;return out;
 }
 const BODY_LIMIT=2*1024*1024,READ_MS=9000,SNAPSHOT_MS=16000;
 // A suspended tab can resume before its timers fire. Compare both clocks with
 // the last sample as well as the start, including between guest checks.
 function observationAge(){
  const start=performance.now(),wall=Date.now();
  let last=start,lastWall=wall;
  return ()=>{
   const now=performance.now(),timestamp=Date.now();
   if(now<last||timestamp<lastWall)return Infinity;
   last=now;lastWall=timestamp;
   return Math.max(now-start,timestamp-wall);
  };
 }
 async function readJSONResponse(r){
  let reader=null;
  try{
   const length=r.headers?.get('content-length');
   if(length!==null&&length!==undefined&&(!/^\d+$/.test(length)||Number(length)>BODY_LIMIT))invalid();
   if(!r.body||typeof r.body.getReader!=='function')invalid();
   reader=r.body.getReader();const decoder=new TextDecoder('utf-8',{fatal:true});let raw='',total=0;
   for(;;){const {done,value}=await reader.read();if(done)break;
    if(Object.prototype.toString.call(value)!=='[object Uint8Array]')invalid();total+=value.byteLength;if(total>BODY_LIMIT)invalid();raw+=decoder.decode(value,{stream:true});}
   raw+=decoder.decode();
   const reply=JSON.parse(raw);
   if(!reply||!Object.hasOwn(reply,'data')||Object.hasOwn(reply,'errors')||
      (Object.hasOwn(reply,'success')&&![1,true].includes(reply.success)))invalid();
   return reply.data;
  }catch{try{if(reader)await reader.cancel();else await r.body?.cancel()}catch{}invalid();}
  finally{try{reader?.releaseLock()}catch{}}
 }
 function mount({language}){
  const tr=(ru,en)=>language.value==='en'?en:ru;
  const dialogs=typeof globalThis.HTMLDialogElement?.prototype.showModal==='function';
  const d=document,el=(tag,cls,value)=>{const x=d.createElement(tag);if(cls)x.className=cls;if(value!==undefined)x.textContent=value;return x};
  const btn=(label,fn)=>{const x=el('button','om-button',label);x.type='button';x.addEventListener('click',fn);return x};
  const main=el('main','om-shell');main.id='orbit-mobile';d.body.classList.add('orbit-mobile-view');d.body.append(main);
  let tab='overview',node='',filter='',type='',epoch=0,controller=null,timer=null,expiry=null,view=null,taskRows=null,taskState='not-requested',state='idle',updated=0,snapshotAge=null;
  const top=el('header','om-top'),brand=el('div','om-brand'),actions=el('div','om-actions'),lang=btn('EN',()=>{language.toggle();d.documentElement.lang=language.value;refresh()});
  const mark=el('span','','◉ ');mark.setAttribute('aria-hidden','true');brand.append(mark,el('span','','Orbit'));
  const refreshButton=btn('↻',()=>refresh());refreshButton.dataset.mobileRefresh='';const link=el('a','om-link');link.href='/';link.target='_blank';link.rel='noopener noreferrer';
  // Opening the native UI may change accounts without hiding this window.
  // Invalidate the snapshot *and* pending reads before following the link.
  link.addEventListener('click',()=>blank('idle'));
  link.addEventListener('auxclick',e=>{if(e.button===1)blank('idle')});
  top.append(brand,actions);actions.append(lang,refreshButton,link);
  const heading=el('section','om-heading'),title=el('h1'),scope=el('p','om-sub'),notice=el('p','om-state');notice.setAttribute('role','status');heading.append(title,scope,notice);
  title.tabIndex=-1;
  const content=el('section','om-content'),nav=el('nav','om-nav');nav.setAttribute('aria-label','Orbit');
  for(const id of ['overview','guests','tasks']){
   const b=btn('',()=>{tab=id;refresh();main.scrollIntoView?.({block:'start'});title.focus?.({preventScroll:true})});
   b.dataset.mobileTab=id;nav.append(b);
  }
  // Keep the native select mounted so a keyboard change does not drop focus.
  // Only the control survives a refresh. Its private options never do.
  const pickerBox=el('div','om-picker-box'),picker=el('select','om-select om-picker'),face=el('div','om-picker-face');
  pickerBox.append(picker,face);
  picker.onchange=()=>{if(state==='fresh'){node=picker.value;refresh()}};
  // Keep the search shell mounted across data refresh/expiry; only private rows are purged.
  const guestPane=el('section','om-content'),tools=el('div','om-filter'),search=el('input','om-select'),select=el('select','om-select'),list=el('div','om-list');
  const matches=el('p','om-sub');matches.setAttribute('role','status');
  const searchLabel=el('label','om-sub'),typeLabel=el('label','om-sub');
  const searchField=el('div','om-field'),typeField=el('div','om-field');
  search.type='search';search.id=searchLabel.htmlFor='om-search';select.id=typeLabel.htmlFor='om-type';
  searchField.append(searchLabel,search);typeField.append(typeLabel,select);
  const hint=el('p','om-sub');
  tools.append(searchField,typeField);guestPane.append(tools,matches,hint,list);
  for(const [v,label] of [['',''],['qemu','VM'],['lxc','CT']]){const opt=el('option','',label);opt.value=v;select.append(opt)}
  search.oninput=()=>{filter=search.value;drawGuests()};select.onchange=()=>{type=select.value;drawGuests()};
  const help=el('details','om-card om-help'),summary=el('summary'),guide=el('p'),network=el('p','om-sub');
  const ready=el('p','om-state');ready.setAttribute('role','status');
  const pin=btn('',()=>{
   try{
    history.replaceState(null,'','?view=mobile');
    paintHelp();summary.focus();
   }catch{location.replace('?view=mobile')}
  });
  help.append(summary,ready,pin,guide,network);
  function paintHelp(){
   help.hidden=tab!=='overview';
   summary.textContent=tr('iPhone · На экран «Домой»','iPhone · Add to Home Screen');
   pin.hidden=globalThis.location?.search==='?view=mobile'&&!location.hash;
   pin.textContent=tr('Подготовить адрес','Prepare address');
   ready.textContent=pin.hidden
    ? tr('Адрес готов. Ярлык откроет мобильный вид в любой ориентации.','Address ready. The shortcut opens the mobile view in either orientation.')
    : tr('Сначала подготовьте адрес, чтобы ярлык открывал мобильный вид в любой ориентации.','First prepare the address to open the mobile view in either orientation.');
   guide.textContent=tr('В Safari выберите Поделиться → На экран «Домой» → Добавить.','In Safari, choose Share → Add to Home Screen → Add.');
   network.textContent=tr('Нужны HTTPS и сеть. Возможно, придётся заново войти в Proxmox.','Requires HTTPS and a network connection. You may need to sign in to Proxmox again.');
  }
  main.append(top,heading,pickerBox,content,guestPane,help,nav);
  // Browser focus scrolling does not always account for the fixed bottom bar.
  let flow=null;
  function revealFocus(){
   const target=d.activeElement;
   if(!target||!main.contains(target)||nav.contains(target)||flow?.dialog.contains(target))return;
   const r=target.getBoundingClientRect(),viewport=globalThis.visualViewport;
   const bottom=Math.min(nav.getBoundingClientRect().top,viewport?viewport.offsetTop+viewport.height:innerHeight);
   if(r.bottom+5>bottom)globalThis.scrollBy(0,Math.ceil(r.bottom+5-bottom));
  }
  main.addEventListener('focusin',revealFocus);
  addEventListener('resize',revealFocus);
  globalThis.visualViewport?.addEventListener('resize',revealFocus);
  // With enlarged text the navigation can wrap to multiple lines.
  if(typeof ResizeObserver!=='undefined')new ResizeObserver(()=>{
   main.style.setProperty('--om-nav-height',Math.ceil(nav.getBoundingClientRect().height)+'px');
   revealFocus();
  }).observe(nav);
  function blank(next){
   const restoreFocus=!!flow||content.contains(d.activeElement)||list.contains(d.activeElement);
   dismiss(false);
   epoch++;controller?.abort();controller=null;clearTimeout(timer);clearTimeout(expiry);timer=expiry=null;
   view=null;taskRows=null;taskState='not-requested';updated=0;snapshotAge=null;state=next;filter=type='';if(next!=='loading')node='';content.replaceChildren();list.replaceChildren();matches.textContent='';search.value=select.value='';paint();
   if(restoreFocus&&!d.hidden)refreshButton.focus();
   return epoch;
  }
  function statusLabel(v){return ({online:tr('В сети','Online'),offline:tr('Недоступен','Offline'),running:tr('Работает','Running'),stopped:tr('Выключена','Stopped'),paused:tr('Пауза','Paused'),suspended:tr('Приостановлена','Suspended')})[v]||tr('Неизвестно','Unknown')}
  const pct=x=>x===null?'—':Math.round(x*100)+'%';
  const ram=r=>r.mem===null||r.maxmem===null?'—':pct(r.mem/r.maxmem);
  function metric(value){
   if(value!=='—')return el('span','',value);
   const missing=el('span'),dash=el('span','','—');dash.setAttribute('aria-hidden','true');
   missing.append(dash,el('span','om-sr',tr('нет данных','unavailable')));return missing;
  }
  function card(label,value,attr){const x=el('article','om-card'),n=el('strong','om-value');n.append(metric(value));if(attr)n.dataset[attr]='';x.append(el('span','om-sub',label),n);return x}
  function stillFresh(){return state==='fresh'&&snapshotAge()<SNAPSHOT_MS}
  function dismiss(restore=true){
   const op=flow;if(!op)return;
   if(restore&&(d.hidden||!stillFresh())){blank(d.hidden?'idle':'expired');return}
   if(restore&&op.pending&&op.readAge()>=READ_MS){blank(op.comparing?'uncertain':'error');return}
   flow=null;clearTimeout(op.timer);op.pending?.abort();
   op.dialog.close();op.dialog.remove();
   if(restore&&!d.hidden)(op.trigger.isConnected?op.trigger:refreshButton).focus();
  }
  function active(op){
   if(flow!==op||op.epoch!==epoch)return false;
   if(d.hidden||!op.dialog.open||!op.trigger.isConnected){blank('idle');return false}
   if(!stillFresh()){blank('expired');return false}
   return true;
  }
  // A fresh inventory is also evidence about the rows behind the dialog.
  // Do not restore a previous account's cards on cancel, even when the
  // selected guest is still visible. Ignore reordering and changing metrics.
  function sameInventory(raw){
   const next=resources(raw);
   const nodes=new Map(next.nodes.map(n=>[n.id,n.status])),guests=new Map(next.guests.map(g=>[g.id,g]));
   if(!view||view.nodes.some(n=>!nodes.has(n.id))||view.guests.some(g=>!guests.has(g.id)))throw Error('denied');
   if(view.nodes.length!==nodes.size||view.guests.length!==guests.size||
      view.nodes.some(n=>nodes.get(n.id)!==n.status))throw Error('changed');
   for(const g of view.guests){
    const now=guests.get(g.id);
    if(now.name!==g.name||now.node!==g.node||now.status!==g.status||now.isTemplate!==g.isTemplate||
       now.target?.uid!==g.target?.uid||now.target?.rtime!==g.target?.rtime)throw Error('changed');
   }
   return next;
  }
  function panel(trigger,g,label){
   if(flow||!trigger.isConnected||d.hidden)return;
   if(!stillFresh()){blank('expired');return}
   const dialog=el('dialog','om-dialog'),body=el('div','om-dialog-body');
   const cancel=btn(tr('Отмена','Cancel'),()=>{if(flow===op)dismiss()});
   const title=el('h2','',label),identity=el('p','om-identity',g.type.toUpperCase()+' · VMID '+g.vmid+' · '+g.name);
   const site=el('p','om-sub',tr('Узел ','Node ')+g.node+' · '+location.host);
   const message=el('p','om-message'),choices=el('div','om-choices');
   const op=flow={epoch,trigger,dialog,cancel,choices,message};
   title.id='om-dialog-title';identity.id='om-identity';site.id='om-site';
   dialog.setAttribute('aria-labelledby',title.id);
   dialog.setAttribute('aria-describedby',identity.id+' '+site.id);
   message.setAttribute('role','status');
   cancel.dataset.guestCancel='';cancel.autofocus=true;
   const heading=el('div','om-dialog-head');
   heading.append(title,cancel);
   body.append(heading,identity,site,message,choices);
   dialog.append(body);main.append(dialog);
   dialog.addEventListener('cancel',e=>{e.preventDefault();if(flow===op)dismiss()});
   dialog.addEventListener('close',()=>{if(flow===op)dismiss()});
   // Cycling past the last button can otherwise move focus into browser
   // chrome. A genuine window blur must still invalidate this selection.
   dialog.addEventListener('keydown',e=>{
    if(e.key!=='Tab'||e.altKey||e.ctrlKey||e.metaKey||flow!==op)return;
    e.preventDefault();
    const order=[cancel,...choices.querySelectorAll('button')];
    const i=order.indexOf(d.activeElement);
    order[(i+(e.shiftKey?-1:1)+order.length)%order.length].focus();
   });
   dialog.showModal();cancel.focus();
   return op;
  }
  // A check is scoped to one open dialog. Aborting alone cannot invalidate
  // a late response, so check the operation and both clocks after every read.
  async function inspect(op,work,show){
   if(!active(op)||op.pending)return;
   const c=op.pending=new AbortController();op.readAge=observationAge();
   op.cancel.focus();op.choices.replaceChildren();op.message.textContent=tr('Проверяю данные в Proxmox…','Checking Proxmox…');
   op.timer=setTimeout(()=>{if(flow===op&&op.pending===c)blank(op.comparing?'uncertain':'error')},READ_MS);
   function guard(){
    if(!active(op)||op.pending!==c||c.signal.aborted)throw Error('idle');
    if(op.readAge()>=READ_MS)throw Error('error');
   }
   try{
    const result=await work(async path=>{guard();const data=await get(path,c,true);guard();return data});
    guard();clearTimeout(op.timer);op.pending=null;show(result);
   }catch(e){
    if(flow!==op||!active(op))return;
    const reason=e?.message;
    if(reason==='session'||reason==='denied')blank('denied');
    else if(op.comparing)blank('uncertain');
    else blank(['changed','expired','invalid'].includes(reason)?reason:'error');
   }
  }
  function compareTask(trigger,g,job){
   const op=panel(trigger,g,tr('Сверка задачи','Task comparison')+' · '+job.type);
   if(!op)return;
   op.comparing=true;
   inspect(op,read=>OrbitMobileGuest.readback(g,job,read,sameInventory),result=>{
    const summary=tr('Задача PVE · OK. Состояние гостя','PVE task · OK. Current guest status')+' · '+statusLabel(result.status)+'. ';
    const timing=result.status==='running'&&!job.type.endsWith('shutdown');
    const note=result.consistent
     ? tr('Состояние согласуется с задачей.','The observation is consistent with the task.')
     : tr('Исход не подтверждён. ','Outcome unverified. ')+
       (timing?tr('Не удалось сопоставить время запуска с задачей. ','Could not match the boot time to the task window. '):'')+
       tr('Перед повтором проверьте Proxmox.','Check Proxmox before retrying.');
    const caveat=job.type.endsWith('reboot')
     ? tr(' Это не доказывает перезагрузку или связь с вашим сеансом.',' This cannot prove a reboot or link it to your session.')
     : tr(' Связь с вашим сеансом не подтверждена.',' A link to your session is unverified.');
    op.message.textContent=summary+note+caveat;
    op.cancel.textContent=tr('Закрыть','Close');
   });
  }
  function prepare(trigger,g){
   const op=panel(trigger,g,tr('Управление в Proxmox','Manage in Proxmox'));
   if(!op)return;
   const names={start:tr('Запуск','Start'),shutdown:tr('Штатное выключение','Graceful shutdown'),reboot:tr('Перезагрузка','Reboot')};
   inspect(op,read=>OrbitMobileGuest.check(g,read,sameInventory),proof=>{
    op.message.textContent=tr('Выберите действие для проверки. Команду можно отправить только в Proxmox.','Choose an action to review. Only Proxmox can send the command.');
    for(const action of proof.actions){
     const pick=btn(names[action],()=>{
      if(!active(op)||!pick.isConnected)return;
      op.choices.replaceChildren();
      const warning=g.type==='lxc'&&action==='reboot'?tr(' При тайм-ауте PVE может принудительно остановить контейнер.',' PVE may force-stop the container on timeout.'):'';
      const advice=action==='shutdown'?tr(' Выберите Shutdown без принудительной остановки.',' Choose Shutdown without force stop.'):action==='start'?tr(' В PVE запуск может быть немедленным.',' Start in PVE may be immediate.'):'';
      op.message.textContent=tr('Orbit не отправляет команду. В Proxmox ещё раз сверьте учётную запись и гостя.','Orbit sends no command. Check the account and guest again in Proxmox.')+advice+warning;
      const go=btn(tr('Подтвердить переход в Proxmox','Confirm and open Proxmox'),()=>{
       if(!go.isConnected)return;
       inspect(op,read=>OrbitMobileGuest.confirm(g,proof,action,read,sameInventory),url=>{
        blank('idle');location.assign(url);
       });
      });
      go.dataset.guestConfirm='';go.classList.add('om-primary');
      go.setAttribute('aria-label',go.textContent+' · '+names[action]+' · '+g.type.toUpperCase()+' · VMID '+g.vmid+' · '+g.node);
      op.choices.append(el('p','om-intent',names[action]),go);
      op.cancel.focus();op.dialog.scrollTop=0;
     });
     pick.dataset.intent=action;op.choices.append(pick);
    }
   });
  }
  function drawGuests(){
   dismiss(false);
   list.replaceChildren();if(!view||tab!=='guests')return;
   if(!stillFresh()){blank('expired');return}
   const shown=view.guests.filter(g=>(!type||g.type===type)&&(!filter||(g.name+' '+g.vmid).toLowerCase().includes(filter.toLowerCase())));
   hint.hidden=!shown.some(g=>!g.target||!dialogs);
   for(const g of shown){
    const x=el('article','om-card om-guest');x.dataset.mobileGuest=g.id;
    const top=el('div','om-row'),usage=el('p','om-sub');
    top.append(el('h2','',g.name),el('span','om-pill',g.isTemplate?tr('Шаблон','Template'):g.runningUnconfirmed?tr('Работает по данным PVE, не подтверждено','Running reported by PVE, unconfirmed'):statusLabel(g.status)));
    usage.append(el('span','','CPU '),metric(pct(g.cpu)),el('span','',' · RAM '),metric(ram(g)));
    x.append(top,el('p','om-sub',(g.type==='qemu'?'VM':'CT')+' '+g.vmid+' · '+g.node+(g.nodeVisible?'':tr(' (узел не виден)',' (node not visible)'))),usage);
    if(g.target&&dialogs){
     const check=btn(tr('Проверить действия','Check actions'),()=>prepare(check,g.target));
     check.dataset.guestCheck='';
     check.setAttribute('aria-label',check.textContent+' · '+g.type.toUpperCase()+' · VMID '+g.vmid+' · '+g.node);
     x.append(check);
    }
    list.append(x);
   }
   const count=list.children.length;
   const result=!view.guests.length?tr('Нет видимых гостей','No visible guests'):!count?tr('Нет видимых совпадений','No visible matches'):tr('Видимых совпадений: ','Visible matches: ')+count;
   if(matches.textContent!==result)matches.textContent=result;
  }
  function paintPicker(){
   const focused=d.activeElement===picker;
   face.replaceChildren();picker.removeAttribute('aria-describedby');
   picker.replaceChildren();
   if(tab==='guests'||(!view?.nodes.length&&!(focused&&state==='loading'))){
    if(focused&&!d.hidden)refreshButton.focus();
    picker.hidden=true;picker.removeAttribute('aria-label');picker.removeAttribute('aria-busy');return;
   }
   picker.hidden=false;
   picker.setAttribute('aria-label',tab==='tasks'?tr('Узел задач','Task node'):tr('Узел','Node'));
   if(!view){
    picker.setAttribute('aria-busy','true');picker.append(el('option','',tr('Загрузка…','Loading…')));return;
   }
   picker.removeAttribute('aria-busy');
   for(const n of view.nodes){
    const o=el('option','',n.node===node?n.node:n.node+' · '+statusLabel(n.status));o.value=n.node;picker.append(o);
   }
   picker.value=node;
  }
  // Native selects can clip long names. Keep the full selection and its
  // state in the same short-lived snapshot as the measurements and tasks.
  function showNode(selected){
   const summary=el('div','om-node'),name=el('span','om-node-name',selected.node);
   summary.id='om-node-status';summary.dataset.nodeState=selected.status;
   name.setAttribute('aria-hidden','true'); // The native select already announces its value.
   summary.append(name,el('span','om-pill',statusLabel(selected.status)));
   face.append(summary);
   let description=summary.id,advice='';
   if(selected.status!=='online'){
    advice=tr('Проверьте узел в Proxmox.','Check the node in Proxmox.');
   }else if(tab==='overview'&&[selected.cpu,selected.mem,selected.maxmem].includes(null)){
    advice=tr('Прочерк означает, что данных нет. Нулевая нагрузка показана как 0%.','A dash means the reading is unavailable. Zero usage appears as 0%.');
   }
   if(advice){
    const note=el('p','om-sub',advice);note.id='om-node-hint';content.append(note);description+=' '+note.id;
   }
   picker.setAttribute('aria-describedby',description);
  }
  function snapshotDetail(){
   const access=tr(' Проверьте права в Proxmox.',' Check your access in Proxmox.');
   if(tab==='overview'&&!view.nodes.length)return (view.guests.length?tr('Нет видимых узлов.','No visible nodes.'):tr('Нет видимых узлов и гостей.','No visible nodes or guests.'))+access;
   if(tab!=='tasks')return '';
   if(taskState==='not-requested')return tr('Нет видимого узла. Архив не запрашивался.','No visible node. Archive not requested.')+access;
   if(taskState!=='fresh'){
    const reason=taskState==='denied'?tr('Доступ запрещён.','Access denied.'):
     taskState==='invalid'?tr('Некорректный ответ API.','Invalid API response.'):tr('Обновите позже.','Refresh later.');
    return tr('Архив задач недоступен. ','Task archive unavailable. ')+reason+
     (view.nodes.length>1?tr(' Выберите другой видимый узел.',' Select another visible node.'):'');
   }
   if(!taskRows.length&&!taskRows.ignored)return tr('Нет видимых записей архива','No visible archive entries');
   const count=tr('Видимых записей архива: ','Visible archive entries: ')+taskRows.length;
   return taskRows.ignored?count+tr(' · Неполных записей без результата: ',' · Skipped incomplete entries: ')+taskRows.ignored:count;
  }
  function paint(){
   paintHelp();
   hint.hidden=true;
   hint.textContent=dialogs
    ? tr('Без подтверждённой регистрации, доступного узла или при блокировке гостя используйте Proxmox ↗.','For missing registration, an unavailable node or a locked guest, use Proxmox ↗.')
    : tr('Браузер не поддерживает диалог проверки. Используйте Proxmox ↗.','This browser cannot open the review dialog. Use Proxmox ↗.');
   lang.textContent=tr('EN','RU');lang.setAttribute('aria-label',tr('EN · Переключить на английский','RU · Switch to Russian'));
   refreshButton.setAttribute('aria-label',tr('Обновить','Refresh'));link.textContent=tr('Proxmox ↗','Proxmox ↗');link.setAttribute('aria-label',tr('Открыть Proxmox отдельно для входа и управления','Open Proxmox separately to sign in and manage'));
   guestPane.hidden=tab!=='guests';content.hidden=tab==='guests';
   search.placeholder=tr('Имя или VMID','Name or VMID');
   searchLabel.textContent=tr('Поиск гостей','Search guests');typeLabel.textContent=tr('Тип гостя','Guest type');
   search.setAttribute('aria-label',searchLabel.textContent);select.setAttribute('aria-label',typeLabel.textContent);
   select.children[0].textContent=tr('Все','All');
   const names={overview:tr('Обзор','Overview'),guests:tr('Гости','Guests'),tasks:tr('Задачи','Tasks')};
   if(title.textContent!==names[tab])title.textContent=names[tab];
   scope.textContent=tr('Только чтение · доступные через Proxmox данные','Read only · data visible through Proxmox');
   for(const b of nav.children){b.textContent=names[b.dataset.mobileTab];if(b.dataset.mobileTab===tab)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')}
   notice.dataset.mobileState=state;
   const detail=state==='fresh'&&view?snapshotDetail():'';
   notice.textContent=({
    idle:tr('Обновите данные.','Refresh data.'),
    loading:tr('Читаю Proxmox…','Reading Proxmox…'),
    fresh:tr('Снимок: ','Snapshot: ')+new Date(updated).toLocaleTimeString(language.value)+(detail?' · '+detail:''),
    denied:tr('Нет доступного сеанса или прав. Войдите штатно в Proxmox и обновите.','No available session or permission. Sign in through Proxmox, then refresh.'),
    changed:tr('Не удалось подтвердить гостя или его состояние. Обновите данные и сверьте их в Proxmox.','Guest or state unverified. Refresh and check the guest in Proxmox.'),
    uncertain:tr('Исход не подтверждён. Перед повтором проверьте задачи в Proxmox.','Outcome unverified. Check tasks in Proxmox before retrying.'),
    invalid:tr('Некорректный ответ API. Данные не показаны.','Invalid API response. Data not displayed.'),
    error:tr('Данные недоступны. Обновите позже.','Data unavailable. Refresh later.'),
    expired:tr('Снимок истёк. Обновите данные.','Snapshot expired. Refresh data.')
   })[state]||'';
   paintPicker();
   if(state!=='fresh'||!view){revealFocus();return}
   content.replaceChildren();
   const selected=view.nodes.find(n=>n.node===node);
   if(selected&&tab!=='guests')showNode(selected);
   if(tab==='overview'){
    const grid=el('div','om-grid');
    grid.append(card('CPU',selected?pct(selected.cpu):'—','mobileCpu'),card('RAM',selected?ram(selected):'—'),card(tr('Работают по данным PVE (видимые)','Running reported by PVE (visible)'),String(view.runningGuests)),card(tr('Шаблоны (видимые)','Templates (visible)'),String(view.templates)),card(tr('Видимые гости и шаблоны','Visible guests and templates'),String(view.guests.length)),card(tr('Видимые узлы','Visible nodes'),String(view.nodes.length)));
    content.append(grid);
   }else if(tab==='guests'){
    drawGuests();
   }else{
    content.append(el('p','om-sub',tr('Архив за 24 часа, не более 50 записей выбранного узла.','Archive for 24 hours, up to 50 entries for the selected node.')));
    for(const t of taskRows||[]){
     const c=el('article','om-card'),row=el('div','om-row');
     const ok=t.power?tr('Задача PVE · OK','PVE task · OK'):tr('Успешно','Succeeded');
     const outcome={ok,warning:tr('Предупреждения','Warnings'),error:tr('Ошибка задачи','Task error'),unknown:tr('Исход неизвестен','Unknown outcome')};
     row.append(el('h2','',t.type),el('span','om-pill',outcome[t.outcome]));
     const time=new Date(t.end*1000).toLocaleString(language.value);
     c.append(row,el('p','om-sub',time),el('p','om-sub',tr('Длительность: ','Duration: ')+(t.end-t.start)+tr(' с',' s')));
     const job=powerJobs.get(t),g=job&&view.guests.find(x=>String(x.vmid)===job.id)?.target;
     if(g&&dialogs&&OrbitMobileGuest.matchesTask(g,job)){
      const identity=g.type.toUpperCase()+' · VMID '+g.vmid+' · '+g.node;
      const check=btn(tr('Сверить с гостем','Compare with guest'),()=>compareTask(check,g,job));
      check.dataset.taskCompare='';
      check.setAttribute('aria-label',check.textContent+' · '+identity+' · '+t.type+' · '+time);
      c.append(el('p','om-sub',identity),check);
     }
     content.append(c);
    }
   }
   revealFocus();
  }
  async function get(path,c,strict=false){
   // Paths are derived from validated visible rows, never from form text.
   const r=await fetch('/api2/json/'+path,{method:'GET',mode:'same-origin',credentials:'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:c.signal});
   if(r.status!==200||r.redirected||(strict&&!/^application\/json(?:\s*;|$)/i.test(r.headers.get('content-type')||''))){
    try{await r.body?.cancel()}catch{}
    throw Error(r.status===401?'session':r.status===403?'denied':'error')
   }
   return readJSONResponse(r);
  }
  async function refresh(){
   const current=blank('loading');if(d.hidden){blank('idle');return}
   const c=controller=new AbortController(),age=observationAge();
   timer=setTimeout(()=>{if(controller===c)blank('error')},READ_MS);
   const valid=()=>current===epoch&&!c.signal.aborted&&!d.hidden&&age()<READ_MS;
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
    }catch(e){
     if(['session','clock'].includes(e?.message))throw e;
     tState=['denied','invalid'].includes(e?.message)?e.message:'unavailable';
    }}
    if(!valid())return;
    view=r;taskRows=t;taskState=tState;node=selected;updated=Date.now();snapshotAge=age;state='fresh';paint();
    if(current===epoch)expiry=setTimeout(()=>{if(current===epoch)blank('expired')},Math.max(1,SNAPSHOT_MS-age()));
   }catch(e){if(current===epoch)blank(['denied','session'].includes(e?.message)?'denied':e?.message==='invalid'?'invalid':'error')}
   finally{if(current===epoch){clearTimeout(timer);timer=null;controller=null;if(state==='loading')blank('error')}}
  }
  // No polling while hidden; visibility return does not silently retain a possibly different account's data.
  d.addEventListener('visibilitychange',()=>{if(d.hidden)blank('idle');else refresh()});
  addEventListener('blur',()=>{if(state==='loading'||state==='fresh')blank('idle')});
  addEventListener('pagehide',()=>blank('idle'));addEventListener('pageshow',e=>{if(e.persisted)refresh()});addEventListener('focus',()=>{if(state==='fresh'&&!stillFresh())blank('expired')});
  refresh();
 }
 return Object.freeze({shouldOpen,resources,taskPath,tasks,readJSONResponse,mount});
})();
if(typeof globalThis!=='undefined')globalThis.OrbitMobile=OrbitMobile;
