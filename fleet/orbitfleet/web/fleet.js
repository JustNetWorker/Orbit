'use strict';
const $=id=>document.getElementById(id);
let lang='en',session=null,snap=null,caps={},plan=null,active=null,busy=false,dispatching=false,recent=[];
const inspectionChoices=new Map();
const t=k=>window.fleetWords[lang][k]||String(k);
function el(tag,txt='',cls=''){const e=document.createElement(tag);e.className=cls;e.textContent=txt;return e;}
function pct(x){return typeof x==='number'&&Number.isFinite(x)?(x*100).toFixed(1)+'%':'—';}
function count(x){return Number.isInteger(x)?String(x):'—';}
async function request(path,data){
 const headers={'X-Orbit-Fleet':'1'};
 if(data!==undefined){headers['Content-Type']='application/json';if(session?.csrf)headers['X-Orbit-CSRF']=session.csrf;}
 const r=await fetch(path,{method:data===undefined?'GET':'POST',headers,body:data===undefined?undefined:JSON.stringify(data),credentials:'same-origin',cache:'no-store'});
 if(!r.ok)throw Error('request');
 return r.json();
}
function labels(){
 document.documentElement.lang=lang;
 for(const [id,key] of Object.entries({subtitle:'subtitle',refresh:'refresh',logout:'logout',loginTitle:'login',pwdLabel:'password',loginButton:'signin',searchLabel:'search',siteLabel:'site',supportTitle:'support',supportHint:'hint',typeLabel:'type',statusLabel:'status',handoffSiteLabel:'site',handoffGuestLabel:'guest',inventoryTitle:'inspect',recentTitle:'recent',createTitle:'create-vm',createHint:'createHint',createTypeLabel:'createKind',createTemplateLabel:'templateVolume',createSiteLabel:'site',createNodeLabel:'node',createStorageLabel:'storage',createNameLabel:'name',createCoresLabel:'coreCount',createMemoryLabel:'memoryMiB',createDiskLabel:'diskGiB',createSubmit:'planCreate',planTitle:'plan',confirmLabel:'confirm',execute:'execute',cancel:'closeView'}))$(id).textContent=t(key);
 $('lang').textContent=lang==='en'?'RU':'EN';$('typeFilter').options[0].textContent=t('allTypes');$('statusFilter').options[0].textContent=t('allStatuses');for(const opt of $('statusFilter').options)if(opt.value)opt.textContent=t(opt.value);
}
const nativeActions=['create','clone','config','snapshot','backup','restore','migration','network','storage','node-health','node-services','node-updates','node-reboot','delete','console'];
function support(){
 const box=$('supportItems');box.replaceChildren();
 const native=caps.native||nativeActions.map(action=>({action,reason:'native_required'}));
 for(const a of ['power','snapshot-create','config-update','create-vm','ct-create','clone-vm','ct-clone','migration-vm','network-stage']){const row=el('div','','support-row');row.append(el('span',t(a)),el('span',t('directMode'),'badge'));box.append(row);}
 const inv=el('div','','support-row');inv.append(el('span',t('nodeInventory')),el('span',t('readScope'),'badge'));box.append(inv);
 const sel=$('handoffSite'),guestSel=$('handoffGuest'),prev=sel.value,prevGuest=guestSel.value;
 const live=session?.mode==='managed';
 $('handoffSelector').hidden=!live;
 sel.replaceChildren();
 for(const site of snap.sites||[]){const o=el('option',site.label);o.value=site.id;sel.append(o);}
 if(Array.from(sel.options).some(o=>o.value===prev))sel.value=prev;
 populateGuest(prevGuest);
 for (const item of native) {
   const row=el('div','','support-row');row.append(el('span',t(item.action)));
   if(live){const b=el('button',t('native'));b.addEventListener('click',()=>handoff(item.action));row.append(b);}else row.append(el('span',t('native'),'badge'));
   box.append(row);
 }
 box.append(el('p',t('privacy')));
}
function populateGuest(previous=''){
 const gs=$('handoffGuest');gs.replaceChildren();const source=(snap?.sites||[]).find(x=>x.id===$('handoffSite').value);
 for(const g of source?.guests||[]){const o=el('option',g.type+'/'+g.vmid+' · '+g.name);o.value=g.type+'/'+g.vmid;gs.append(o);}
 if(Array.from(gs.options).some(o=>o.value===previous))gs.value=previous;
}
async function handoff(action){
 const body={siteId:$('handoffSite').value,action};
 if(['clone','config','snapshot','backup','migration','delete','console'].includes(action)){
  const [type,vmid]=$('handoffGuest').value.split('/');body.type=type;body.vmid=Number(vmid);
 }
 const detail=$('handoffDetail');detail.replaceChildren(el('p',t('wait')));
 try{
  const result=await request('/api/v1/handoff',body);
  detail.replaceChildren(el('h3',t('nativeRequired')));for(const line of result.checklist[lang]||[])detail.append(el('p',line));
  detail.scrollIntoView();
 }catch{detail.replaceChildren(el('p',t('error')));}
}
async function guestConfig(site,guest){
 const panel=$('inventory'),box=$('inventoryRows');panel.hidden=false;
 $('inventoryDetail').textContent=site.label+' / '+guest.type+'/'+guest.vmid+' • '+t('configRead');box.replaceChildren(el('p',t('wait')));panel.scrollIntoView();
 try{
 const result=await request('/api/v1/configuration',{siteId:site.id,type:guest.type,vmid:guest.vmid});
 const rec=el('dl','','inventory-row');
 for(const [k,v] of Object.entries(result)){rec.append(el('dt',k),el('dd',v==null?'—':String(v)));}
 box.replaceChildren(rec);
 }catch{box.replaceChildren(el('p',t('error')));}
}
async function inspectNode(site,node,kind){
 const panel=$('inventory'),box=$('inventoryRows');panel.hidden=false;
 $('inventoryDetail').textContent=site.label+' / '+node.node+' • '+t(kind);box.replaceChildren(el('p',t('wait')));panel.scrollIntoView();
 try{
  const result=await request('/api/v1/inspect',{siteId:site.id,node:node.node,kind});
  box.replaceChildren();
  if(result.mode==='native'&&kind==='maintenance'){
   box.append(el('h3',t('maintenanceNative')),el('p',t('visibleGuestCounts')+(result.visibleObservedAt?' • '+result.visibleObservedAt:'')));
   const counts=result.visibleGuestCounts||{};box.append(el('p',t('activeGuests')+': '+count(counts.active)+' • '+t('unknownGuests')+': '+count(counts.unknown)+' • '+t('stoppedGuests')+': '+count(counts.stopped)));
   for(const g of result.visibleBlockers||[])box.append(el('p',g.type+'/'+g.vmid+' • '+t(g.status)));
   for(const code of result.checklist||[])box.append(el('p',t(code)));
   return;
  }
  if(!result.rows.length)box.append(el('p',t('empty')));
  for(const row of result.rows){
   const rec=el('dl','','inventory-row');
   for(const [k,v] of Object.entries(row)){rec.append(el('dt',k),el('dd',v==null?'—':typeof v==='object'?JSON.stringify(v):String(v)));}
   box.append(rec);
  }
 }catch{box.replaceChildren(el('p',t('error')));}
}
function renderRecent(){
 const section=$('recent'),box=$('recentRows');section.hidden=session?.mode!=='managed';box.replaceChildren();
 for(const record of recent||[]){
  const row=el('div','','support-row');row.append(el('div',record.siteId+' '+record.type+'/'+record.vmid+' • '+t(record.action)),el('span',t(record.state==='unknown'?'actionUnknown':record.state),'badge'));
  if(['accepted','running','dispatching','unknown'].includes(record.state)){const b=el('button',t('check'));b.addEventListener('click',async()=>{try{await request('/api/v1/action/status',{actionId:record.actionId});await refresh();}catch{$('notice').textContent=t('error');}});row.append(b);}
  box.append(row);
 }
}
function render(){
 labels(); if(!snap)return;
 const totals=snap.totals||{},metrics=$('metrics');metrics.replaceChildren();
 const vals=[['sites',count(totals.freshSites)+' / '+count(totals.configuredSites)],['guests',count(totals.runningGuests)+' / '+count(totals.visibleGuests)],['cpu',pct(totals.cpuFraction),count(totals.cpuContributingNodes)+' / '+count(totals.onlineNodes)+' '+t('coverage')],['ram',pct(totals.memoryFraction),count(totals.memoryContributingNodes)+' / '+count(totals.onlineNodes)+' '+t('coverage')]];
 for(const [metric,val,detail] of vals){const card=el('div','','metric');card.append(el('span',t(metric)),el('strong',val));if(detail)card.append(el('span',detail));metrics.append(card);}
 const select=$('siteFilter'),selected=select.value||'';
 select.replaceChildren(el('option',t('all')));select.firstChild.value='';
 for(const site of snap.sites||[]){const o=el('option',site.label);o.value=site.id;select.append(o);}
 if(Array.from(select.options).some(o=>o.value===selected))select.value=selected;
 const query=$('search').value.toLowerCase(),target=$('sites');target.replaceChildren();
 for(const site of snap.sites||[]){
  if(select.value&&select.value!==site.id)continue;
  const card=el('article','','site'),head=el('div','','site-header');
  head.append(el('h2',site.label),el('span',t(site.state),'badge '+site.state));card.append(head);
  card.append(el('p',(site.observedAt?t('observed')+': '+site.observedAt:t('empty'))+(site.reason?' • '+t(site.reason):'')));
  card.append(el('h2',t('nodes')));
  for(const node of site.nodes||[]){
    const row=el('div','','node-row');row.append(el('span',node.node,'row-label'),el('span',t(node.status),'badge '+node.status),el('small','CPU '+pct(node.cpuFraction)+' • RAM '+pct(typeof node.memBytes==='number'&&node.maxMemBytes>0?node.memBytes/node.maxMemBytes:null)));if(session?.mode==='managed'&&site.state==='fresh'&&node.status==='online'){const chooser=el('select');chooser.setAttribute('aria-label',t('inspect'));for(const kind of ['health','network','storage','services','updates','maintenance']){const opt=el('option',t(kind));opt.value=kind;chooser.append(opt);}const inspectKey=site.id+'|'+node.node;chooser.value=inspectionChoices.get(inspectKey)||'health';chooser.addEventListener('change',()=>inspectionChoices.set(inspectKey,chooser.value));const button=el('button',t('inspect'));button.addEventListener('click',()=>inspectNode(site,node,chooser.value));row.append(chooser,button);}card.append(row);
  }
  card.append(el('h2',t('vm')));
  for(const guest of site.guests||[]){
    if($('typeFilter').value&&guest.type!==$('typeFilter').value)continue;
    if($('statusFilter').value&&guest.status!==$('statusFilter').value)continue;
    if(query&&!([guest.name,guest.vmid,guest.node].join(' ').toLowerCase().includes(query)))continue;
    const row=el('div','','guest-row'),detail=el('div','','row-label');
    detail.append(el('div',guest.name||guest.type+'/'+guest.vmid),el('small',guest.type.toUpperCase()+' '+guest.vmid+' • '+guest.node));row.append(detail,el('span',guest.isTemplate===null?t('unknownTemplate'):guest.isTemplate?t('template'):t(guest.status),'badge '+guest.status));
    const cfg=(caps.guests||[]).find(x=>x.siteId===site.id&&x.type===guest.type&&x.vmid===guest.vmid);
    if(session?.mode==='managed'&&site.state==='fresh'){const controls=el('div','','actions');
      const configButton=el('button',t('configRead'));configButton.addEventListener('click',()=>guestConfig(site,guest));controls.append(configButton);
      for(const action of cfg?.actions||[]){const b=el('button',t(action));b.addEventListener('click',()=>prepare(site,guest,action));controls.append(b);}row.append(controls);}
    card.append(row);
  }
  target.append(card);
 }
 support();renderRecent();renderCreate();
}
async function refresh(){
 if(busy)return;busy=true;
 try{
  session=await request('/api/v1/session');
  $('login').hidden=session.authenticated;$('content').hidden=!session.authenticated;$('logout').hidden=session.mode!=='managed'||!session.authenticated;
  $('notice').textContent=t(session.mode==='managed'?'noticeManaged':session.mode==='demo'?'noticeDemo':'noticeRead');
  if(session.authenticated){snap=await request('/api/v1/snapshot');caps=await request('/api/v1/actions');recent=session.mode==='managed'?await request('/api/v1/recent'):[];render();}
  else{snap=null;caps={};clearPlan();}
 }catch{ $('notice').textContent=t('error'); }finally{busy=false;}
}
function setOptions(select,values){
 const prev=select.value;select.replaceChildren();
 for(const x of values){const o=el('option',x.label??String(x));o.value=x.value??String(x);select.append(o);}
 if(Array.from(select.options).some(o=>o.value===prev))select.value=prev;
}
function renderCreate(){
 const panel=$('createPanel'),types=[];
 if(caps.creatable?.length)types.push({value:'qemu',label:'QEMU'});
 if(caps.ctCreatable?.length)types.push({value:'lxc',label:'LXC'});
 panel.hidden=session?.mode!=='managed'||!types.length;
 if(panel.hidden)return;
 setOptions($('createType'),types);renderCreateSites();
}
function createCapabilities(){return $('createType').value==='lxc'?(caps.ctCreatable||[]):(caps.creatable||[]);}
function renderCreateSites(){
 const isCt=$('createType').value==='lxc';
 $('createTitle').textContent=t(isCt?'ct-create':'create-vm');$('createHint').textContent=t(isCt?'createCtHint':'createHint');
 $('createTemplate').hidden=!isCt;$('createTemplateLabel').hidden=!isCt;
 setOptions($('createSite'),createCapabilities().map(x=>({value:x.siteId,label:(snap.sites.find(s=>s.id===x.siteId)||{}).label||x.siteId})));renderCreateOptions();
}
function renderCreateOptions(){
 const entry=createCapabilities().find(x=>x.siteId===$('createSite').value);
 for(const [id,key] of [['createNode','nodes'],['createStorage','storages'],['createId','vmids'],['createTemplate','templates']])setOptions($(id),entry?.[key]||[]);
}
async function createVM(event){
 event.preventDefault();if(session?.mode!=='managed'||plan||active)return;
 const isCt=$('createType').value==='lxc';
 const spec={siteId:$('createSite').value,type:isCt?'lxc':'qemu',vmid:Number($('createId').value),action:isCt?'ct-create':'create-vm',options:{node:$('createNode').value,storage:$('createStorage').value,cores:Number($('createCores').value),memory:Number($('createMemory').value),diskGiB:Number($('createDisk').value)}};
 if(isCt){spec.options.hostname=$('createName').value;spec.options.template=$('createTemplate').value;}else spec.options.name=$('createName').value;
 try{plan=await request('/api/v1/plan',spec);showPlan((snap.sites.find(s=>s.id===spec.siteId)||{}).label||spec.siteId);}catch{$('notice').textContent=t('error');}
}
function showPlan(label){
 $('plan').hidden=false;$('planDetail').textContent=t(plan.action)+' • '+label+' • '+plan.type+'/'+plan.vmid+' • '+t(plan.before)+' → '+t(plan.after)+' • '+t('node')+': '+plan.node+(plan.beforeConfig?' • '+JSON.stringify(plan.beforeConfig)+' → '+JSON.stringify(plan.afterConfig)+' • '+t('capacityWarning'):plan.afterConfig?' • '+JSON.stringify(plan.afterConfig)+' • '+t(plan.action==='create-vm'?'createHint':plan.action==='ct-create'?'createCtHint':plan.action==='network-stage'?'networkHint':plan.action==='ct-clone'?'ctCloneHint':'placementWarning'):'');
 $('confirmationText').textContent=plan.confirmation;$('confirmation').value='';$('execute').disabled=false;$('execute').hidden=false;$('confirmationText').hidden=false;$('confirmation').hidden=false;$('confirmLabel').hidden=false;$('actionResult').textContent='';
 $('plan').scrollIntoView();$('confirmation').focus();
}
async function prepare(site,guest,action){
 if(session?.mode!=='managed'||plan||active)return;
 try{
 const spec={siteId:site.id,type:guest.type,vmid:guest.vmid,action};
 if(action==='snapshot-create'){const name=prompt(t('snapshotName'));if(name===null)return;spec.options={name};}
 if(action==='clone-vm'||action==='ct-clone'){
 const choices=(caps.creatable||[]).find(x=>x.siteId===site.id);
 const id=prompt(t('cloneTargetId')+' • '+(choices?.vmids||[]).join(', '));if(id===null)return;
 const storage=prompt(t('cloneTargetStorage')+' • '+(choices?.storages||[]).join(', '));if(storage===null)return;
 spec.options={newid:Number(id),node:guest.node,storage};
 if(action==='ct-clone'){const hostname=prompt(t('cloneHostname'));if(hostname===null)return;spec.options.hostname=hostname;}
 }
 if(action==='network-stage'){
 const scope=(caps.guests||[]).find(x=>x.siteId===site.id&&x.type===guest.type&&x.vmid===guest.vmid);
 const bridge=prompt(t('bridgeChoice')+' • '+(scope?.networkBridges||[]).join(', '));if(bridge===null)return;
 spec.options={bridge};
 }
 if(action==='migration-vm'){
 const target=prompt(t('migrationTarget')+' • '+(site.nodes||[]).filter(n=>n.status==='online'&&n.node!==guest.node).map(n=>n.node).join(', '));if(target===null)return;
 spec.options={target};
 }
 if(action==='config-update'){const cores=prompt(t('cores'));if(cores===null)return;const memory=prompt(t('memory'));if(memory===null)return;spec.options={};if(cores)spec.options.cores=Number(cores);if(memory)spec.options.memory=Number(memory);}
 plan=await request('/api/v1/plan',spec);
 showPlan(site.label);
 }catch{$('notice').textContent=t('error');}
}
function clearPlan(){plan=null;active=null;$('plan').hidden=true;$('confirmation').value='';}
async function execute(){
 if(!plan||$('confirmation').value!==plan.confirmation||active)return;
 $('execute').disabled=true;dispatching=true;$('cancel').disabled=true; $('actionResult').textContent=t('wait');
 try{
  active=await request('/api/v1/execute',{planId:plan.planId,confirmation:$('confirmation').value});
  $('execute').hidden=true;$('confirmationText').hidden=true;$('confirmation').hidden=true;$('confirmLabel').hidden=true;
  await pollAction();
 }catch{$('actionResult').textContent=t('actionUnknown');$('execute').hidden=true;}finally{dispatching=false;$('cancel').disabled=false;refresh();}
}
async function pollAction(){
 if(!active?.actionId)return;const id=active.actionId;
 try{
 const result=await request('/api/v1/action/status',{actionId:id});if(active?.actionId!==id)return;active=result;
 $('actionResult').textContent=t(active.state==='unknown'?'actionUnknown':active.state);
 if(['accepted','running','dispatching'].includes(active.state))setTimeout(pollAction,2000);
 }catch{$('actionResult').textContent=t('actionUnknown');}
}
$('createType').addEventListener('change',renderCreateSites);$('createSite').addEventListener('change',renderCreateOptions);$('createForm').addEventListener('submit',createVM);
$('lang').addEventListener('click',()=>{lang=lang==='en'?'ru':'en';labels();refresh();render();});
$('refresh').addEventListener('click',refresh);$('siteFilter').addEventListener('change',render);$('typeFilter').addEventListener('change',render);$('statusFilter').addEventListener('change',render);$('handoffSite').addEventListener('change',()=>populateGuest());$('search').addEventListener('input',render);
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();const p=$('password').value;$('password').value='';try{await request('/api/v1/login',{password:p});await refresh();}catch{$('notice').textContent=t('error');}});
$('logout').addEventListener('click',async()=>{try{await request('/api/v1/logout',{});}finally{session=null;snap=null;caps={};clearPlan();await refresh();}});
$('execute').addEventListener('click',execute);$('cancel').addEventListener('click',()=>{if(!dispatching){clearPlan();refresh();}});
labels();refresh();setInterval(refresh,20000);
