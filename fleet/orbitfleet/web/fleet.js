'use strict';
const $=id=>document.getElementById(id);
let lang='en',session=null,snap=null,caps={},plan=null,active=null,dispatching=false,recent=[];
let authEpoch=0,refreshing=null,authChanging=false,logoutLocked=false,logoutNotice='';
const inspectionChoices=new Map(),submittedJobs=new Map();
let journalRevision=0;
let currentHandoff=null,pendingScope=null;
let currentInspection=null,planEpoch=0,planSubmitted=false,planTarget=null;
let guestBookmark=null,bookmarkFeedback='';
let reportReady=false,reportPreview=null;
let capacityTiming=null,capacityTimer=null,capacityRevision=0;
const capacityFreshnessMs=65000,refreshIntervalMs=20000;
const t=k=>window.fleetWords[lang][k]||String(k);
function el(tag,txt='',cls=''){const e=document.createElement(tag);e.className=cls;e.textContent=txt;return e;}
function pct(x){return typeof x==='number'&&Number.isFinite(x)?(x*100).toFixed(1)+'%':'—';}
function count(x){return Number.isInteger(x)?String(x):'—';}
// Labels are not unique; expose the configured stable ID in private UI only when needed.
function siteDisplayLabel(site){
 if(!site)return '';
 return (snap?.sites||[]).some(s=>s.id!==site.id&&s.label===site.label)?site.label+' · '+site.id:site.label;
}
async function request(path,data,auth=session,signal){
 const headers={'X-Orbit-Fleet':'1'};
 if(data!==undefined){headers['Content-Type']='application/json';if(auth?.csrf)headers['X-Orbit-CSRF']=auth.csrf;}
 const r=await fetch(path,{method:data===undefined?'GET':'POST',headers,body:data===undefined?undefined:JSON.stringify(data),credentials:'same-origin',cache:'no-store',signal});
 if(!r.ok){
  const error=Object.assign(Error('request'),{status:r.status});
  if(path==='/api/v1/inspect'&&data?.kind==='storage'){
   error.permissionDenied=r.status===403;
   if(r.status===409){try{error.permissionDenied=(await r.json())?.error==='forbidden';}catch{}}
  }
  if(path==='/api/v1/plan'&&r.status===409){
   try{error.identityUnavailable=(await r.json())?.error==='identity';}catch{}
  }
  throw error;
 }
 return r.json();
}
function labels(){
 document.documentElement.lang=lang;
 if(logoutLocked&&logoutNotice)$('notice').textContent=t(logoutNotice);
 for(const [id,key] of Object.entries({subtitle:'subtitle',refresh:'refresh',logout:'logout',loginTitle:'login',pwdLabel:'password',loginButton:'signin',searchLabel:'search',siteLabel:'site',supportTitle:'support',supportHint:'hint',typeLabel:'type',statusLabel:'status',sortGuestsLabel:'sortGuests',clearFilters:'resetFilters',matchScope:'matchScope',bookmarkTitle:'bookmarkTitle',bookmarkHint:'bookmarkHint',restoreGuestView:'restoreView',forgetGuestView:'forgetView',comparisonTitle:'compareSites',comparisonHint:'comparisonHint',capacityTitle:'capacityTitle',capacityHint:'capacityHint',capacitySiteLabel:'site',capacityNodeLabel:'node',capacityRamLabel:'capacityRam',capacityCoresLabel:'capacityCores',capacityReserveLabel:'capacityReserve',previewReport:'previewReport',reportTitle:'reportTitle',reportHint:'reportHint',reportTextLabel:'reportTextLabel',copyReport:'copyReport',closeReport:'closeReport',handoffSiteLabel:'site',handoffGuestLabel:'guest',inventoryTitle:'inspect',recentTitle:'recent',createTitle:'create-vm',createHint:'createHint',createTypeLabel:'createKind',createTemplateLabel:'templateVolume',createSiteLabel:'site',createNodeLabel:'node',createStorageLabel:'storage',createNameLabel:'name',createCoresLabel:'coreCount',createMemoryLabel:'memoryMiB',createDiskLabel:'diskGiB',createSubmit:'planCreate',planTitle:'plan',confirmLabel:'confirm',execute:'execute',cancel:'closeView'}))$(id).textContent=t(key);
 $('lang').textContent=lang==='en'?'RU':'EN';$('typeFilter').options[0].textContent=t('allTypes');$('statusFilter').options[0].textContent=t('allStatuses');for(const opt of $('statusFilter').options)if(opt.value)opt.textContent=t(opt.value);
 for(const opt of $('sortGuests').options)opt.textContent=t(opt.value==='name'?'sortGuestName':'sortGuestId');
}
const nativeActions=['create','clone','config','snapshot','backup','restore','migration','network','storage','node-health','node-services','node-updates','node-reboot','delete','console'].map(action=>({action,reason:'native_required'}));
function support(){
 const box=$('supportItems');box.replaceChildren();
 const live=session?.mode==='managed';
 const native=Array.isArray(caps.native)?caps.native:live?[]:nativeActions;
 for(const a of ['power','snapshot-create','config-update','create-vm','ct-create','clone-vm','ct-clone','migration-vm','network-stage']){const row=el('div','','support-row');row.append(el('span',t(a)),el('span',t('directMode'),'badge'));box.append(row);}
 const inv=el('div','','support-row');inv.append(el('span',t('nodeInventory')),el('span',t('readScope'),'badge'));box.append(inv);
 const sel=$('handoffSite'),guestSel=$('handoffGuest'),prev=sel.value,prevGuest=guestSel.value;
 $('handoffSelector').hidden=!live;
 sel.replaceChildren();
 for(const site of snap.sites||[]){const o=el('option',siteDisplayLabel(site));o.value=site.id;sel.append(o);}
 if(Array.from(sel.options).some(o=>o.value===prev))sel.value=prev;
 populateGuest(prevGuest);
 if(currentHandoff&&!handoffVisible(currentHandoff))clearHandoff();
 for (const item of native) {
   const label=item.action==='network'?'nativeNetwork':item.action==='storage'?'nativeStorage':item.action;
   const row=el('div','','support-row');row.append(el('span',t(label)));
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
function clearHandoff(){
 currentHandoff=null;$('handoffDetail').replaceChildren();
}
// Take a copy. Refresh can replace a guest in the same VMID slot.
function guestSelection({type,vmid,node,name,isTemplate}){
 return {type,vmid,node,name,isTemplate};
}
function sameGuest(guest,selected){
 return ['type','vmid','node','name','isTemplate'].every(k=>guest[k]===selected[k]);
}
function handoffTarget(action,inventory=snap,permissions=caps){
 const site=inventory?.sites?.find(s=>s.id===$('handoffSite').value&&s.state==='fresh');
 if(!site||!Array.isArray(permissions.native)||!permissions.native.some(item=>item.action===action))return;
 const target={siteId:site.id,action};
 if(['clone','config','snapshot','backup','migration','delete','console'].includes(action)){
  const guest=site.guests?.find(g=>g.type+'/'+g.vmid===$('handoffGuest').value);
  if(!guest?.node||!Number.isSafeInteger(guest.vmid))return;
  Object.assign(target,guestSelection(guest));
 }
 return target;
}
function handoffVisible(target){
 return inScope((inventory,permissions)=>{
  const current=handoffTarget(target.action,inventory,permissions);
  return matchesTarget(current,target)&&(!target.type||sameGuest(current,target));
 });
}
async function handoff(action){
 if(!session?.authenticated||session.mode!=='managed')return;
 const epoch=authEpoch,selected=currentHandoff=handoffTarget(action);
 if(!selected||!handoffVisible(selected)){clearHandoff();return;}
 const {node,name,isTemplate,...body}=selected; // These fields bind the local selection only.
 const detail=$('handoffDetail');detail.replaceChildren(el('p',t('wait')));
 try{
  const result=await request('/api/v1/handoff',body);
  if(epoch!==authEpoch||currentHandoff!==selected)return;
  if(!handoffVisible(selected)){clearHandoff();return;}
  const lines=result?.checklist?.[lang];
  if(result?.mode!=='native'||!matchesTarget(result,selected)||!Array.isArray(lines)||!lines.length||
     !lines.every(line=>typeof line==='string'&&line.trim()))throw Error('handoff');
  detail.replaceChildren(el('h3',t('nativeRequired')));for(const line of lines)detail.append(el('p',line));
  detail.scrollIntoView();
 }catch{if(epoch===authEpoch&&currentHandoff===selected)detail.replaceChildren(el('p',t('error')));}
}
function clearInspection(){
 currentInspection=null;$('inventory').hidden=true;$('inventoryDetail').textContent='';$('inventoryRows').replaceChildren();
}
// A node can remain visible after a guest moves or its ACL is revoked.
// Bind the checklist to just this node's visible guests, independent of row order.
function maintenanceScope(site,node){
 if(!Array.isArray(site?.guests))return null;
 const scope=new Map();
 for(const g of site.guests){
  if(g.node!==node)continue;
  if(!['qemu','lxc'].includes(g.type)||!Number.isSafeInteger(g.vmid)||scope.has(g.vmid))return null;
  scope.set(g.vmid,{...guestSelection(g),status:g.status});
 }
 return scope;
}
function matchesMaintenance(result,scope){
 if(result.mode!=='native'||result.dispatchAllowed!==false||result.completeVisibility!==false||
    !Array.isArray(result.visibleBlockers)||!Array.isArray(result.checklist)||
    !result.checklist.includes('incomplete_visibility')||!result.checklist.includes('confirm_reboot_in_native'))return false;
 const counts={active:0,unknown:0,stopped:0},blockers=new Map();
 for(const [vmid,g] of scope){
  if(g.status==='stopped'){counts.stopped++;continue;}
  const active=['running','paused','suspended'].includes(g.status);
  counts[active?'active':'unknown']++;
  blockers.set(vmid,{type:g.type,status:active?g.status:'unknown'});
 }
 return Object.keys(counts).every(k=>counts[k]===result.visibleGuestCounts?.[k])&&
  result.blockedByVisibleActiveGuests===(counts.active>0)&&
  result.visibleBlockers.every(g=>{
   const expected=blockers.get(g.vmid);
   return expected&&expected.type===g.type&&expected.status===g.status&&blockers.delete(g.vmid);
  })&&blockers.size===0;
}
function inspectionVisible(selected){
 return inScope(inventory=>{
  const site=inventory?.sites?.find(s=>s.id===selected.siteId&&s.state==='fresh');
  if(selected.type!=='node')return site?.guests?.some(g=>sameGuest(g,selected));
  if(!site?.nodes?.some(n=>n.node===selected.node&&n.status==='online'))return false;
  if(selected.kind!=='maintenance')return true;
  const current=maintenanceScope(site,selected.node);
  if(!current||!selected.scope||current.size!==selected.scope.size)return false;
  for(const [vmid,g] of current){
   const original=selected.scope.get(vmid);
   if(!original||!sameGuest(g,original)||original.status!==g.status)return false;
  }
  return true;
 });
}
async function guestConfig(site,guest){
 if(!session?.authenticated||session.mode!=='managed')return;
 const selected=currentInspection={siteId:site.id,...guestSelection(guest)};
 if(!inspectionVisible(selected)){clearInspection();return;}
 const panel=$('inventory'),box=$('inventoryRows');panel.hidden=false;
 $('inventoryDetail').textContent=siteDisplayLabel(site)+' / '+guest.type+'/'+guest.vmid+' • '+t('configRead');box.replaceChildren(el('p',t('wait')));panel.scrollIntoView();
 try{
 const result=await request('/api/v1/configuration',{siteId:site.id,type:guest.type,vmid:guest.vmid});
 if(currentInspection!==selected)return;
 if(!inspectionVisible(selected)){clearInspection();return;}
 if(!matchesTarget(result,selected))throw Error('configuration');
 const rec=el('dl','','inventory-row');
 for(const [k,v] of Object.entries(result)){
  if(k==='identityEvidence')continue;
  const label=k==='memory'?t('memoryMiB'):k==='cores'?t('coreCount'):k;
  rec.append(el('dt',label),el('dd',v==null?'—':String(v)));
 }
 box.replaceChildren(rec);
 if(result.identityEvidence==='incomplete'||result.identityEvidence==='not_verified')
  box.append(el('p',t(result.identityEvidence==='incomplete'?'identityIncomplete':'identityNotVerified'),'guest-state'));
 }catch{if(currentInspection===selected)box.replaceChildren(el('p',t('error')));}
}
async function inspectNode(site,node,kind){
 if(!session?.authenticated||session.mode!=='managed')return;
 const selected=currentInspection={siteId:site.id,node:node.node,type:'node',kind};
 if(kind==='maintenance')selected.scope=maintenanceScope(site,node.node);
 if(!inspectionVisible(selected)){clearInspection();return;}
 const panel=$('inventory'),box=$('inventoryRows');panel.hidden=false;
 $('inventoryDetail').textContent=siteDisplayLabel(site)+' / '+node.node+' • '+t(kind);box.replaceChildren(el('p',t('wait')));panel.scrollIntoView();
 try{
  const result=await request('/api/v1/inspect',{siteId:site.id,node:node.node,kind});
  if(currentInspection!==selected)return;
  if(!inspectionVisible(selected)){clearInspection();return;}
  if(result?.siteId!==selected.siteId||result.node!==selected.node)throw Error('inspect');
  box.replaceChildren();
  if(kind==='maintenance'){
   if(!matchesMaintenance(result,selected.scope))throw Error('maintenance');
   box.append(el('h3',t('maintenanceNative')),el('p',t('visibleGuestCounts')+(result.visibleObservedAt?' • '+result.visibleObservedAt:'')));
   const counts=result.visibleGuestCounts||{};box.append(el('p',t('activeGuests')+': '+count(counts.active)+' • '+t('unknownGuests')+': '+count(counts.unknown)+' • '+t('stoppedGuests')+': '+count(counts.stopped)));
   for(const g of result.visibleBlockers||[])box.append(el('p',g.type+'/'+g.vmid+' • '+t(g.status)));
   for(const code of result.checklist||[])box.append(el('p',t(code)));
   return;
  }
  if(result.kind!==kind||!Array.isArray(result.rows))throw Error('inspect');
  if(kind==='storage')box.append(el('p',t('backupEvidence'),'guest-state'));
  if(!result.rows.length)box.append(el('p',t(kind==='storage'?'noVisibleStorage':'empty')));
  for(const row of result.rows){
   const rec=el('dl','','inventory-row');
   for(const [k,v] of Object.entries(row)){rec.append(el('dt',k),el('dd',v==null?'—':typeof v==='object'?JSON.stringify(v):String(v)));}
   if(kind==='storage'&&Array.isArray(row.content)&&row.content.includes('backup')){
    rec.append(el('dt',t('backupContent')),el('dd',t(row.active===true&&row.enabled!==false?'activeBackupContent':'unconfirmedBackupContent')));
   }
   box.append(rec);
  }
 }catch(error){if(currentInspection===selected){
  box.replaceChildren(el('p',t(kind==='storage'&&error?.permissionDenied?'storageDenied':'error')));
  if(kind==='storage')box.append(el('p',t('backupEvidence'),'guest-state'));
 }}
}
// Only numeric aggregates, fixed enum labels and an exact UTC snapshot time.
// Never copy raw rows, metadata, errors, URLs, credentials or per-site identities.
function buildSummary(snapshot){
 const totals=snapshot.totals||{};
 const number=value=>Number.isSafeInteger(value)&&value>=0?value:null;
 const fraction=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=1?value:null;
 const utc=snapshot.generatedAt;
 const validUTC=typeof utc==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(utc)&&Number.isFinite(Date.parse(utc))&&new Date(utc).toISOString().replace('.000Z','Z')===utc;
 return {
  format:'orbit-fleet-summary',schema:1,snapshotSchema:snapshot.schema===1?1:null,
  mode:['live','demo'].includes(snapshot.mode)?snapshot.mode:'unknown',snapshotGeneratedAt:validUTC?utc:null,
  visibility:'token-visible-not-proven-complete',completeVisibilityConfirmed:false,aggregateScope:'fresh-sites-only',
  sites:{configured:number(totals.configuredSites),fresh:number(totals.freshSites),stale:number(totals.staleSites),unavailable:number(totals.unavailableSites),loading:Array.isArray(snapshot.sites)?snapshot.sites.filter(site=>site?.state==='loading').length:null},
  guests:{visible:number(totals.visibleGuests),running:number(totals.runningGuests),templates:number(totals.templates),unknownTemplates:number(totals.unknownTemplates)},
  nodes:{visible:number(totals.visibleNodes),online:number(totals.onlineNodes)},
  cpu:{fraction:fraction(totals.cpuFraction),contributingNodes:number(totals.cpuContributingNodes)},
  memory:{fraction:fraction(totals.memoryFraction),contributingNodes:number(totals.memoryContributingNodes)}
 };
}
function closeSummary(){
 reportPreview=null;$('reportPanel').hidden=true;$('reportText').value='';$('reportResult').textContent='';
}
function setReportReady(ready){
 reportReady=ready;$('previewReport').disabled=!ready;if(!ready)closeSummary();
}
function previewSummary(){
 if(!reportReady||!session?.authenticated||!snap)return;
 reportPreview={text:JSON.stringify(buildSummary(snap),null,2)};
 $('reportText').value=reportPreview.text;$('reportResult').textContent='';$('reportPanel').hidden=false;
}
async function copySummary(){
 const selected=reportPreview;
 if(!selected||!reportReady||!session?.authenticated)return;
 let copied=false;
 try{await navigator.clipboard.writeText(selected.text);copied=true;}catch{}
 if(reportPreview===selected)$('reportResult').textContent=t(copied?'reportCopied':'reportCopyFailed');
}
// Compare the complete token-visible site lists, never search results or action capabilities.
function renderComparison(){
 const box=$('comparisonRows');box.replaceChildren();
 if(!$('siteComparison').open||!session?.authenticated||!snap)return;
 for(const site of snap.sites||[]){
  const observed=['fresh','stale'].includes(site.state);
  const nodes=observed&&Array.isArray(site.nodes)?site.nodes:null;
  const rows=observed&&Array.isArray(site.guests)?site.guests:null;
  const guests=rows?.filter(g=>g.isTemplate===false),templates=rows?.filter(g=>g.isTemplate===true).length;
  const values=[
   ['compareNodes',nodes?nodes.filter(n=>n.status==='online').length+' / '+nodes.length:'—'],
   ['compareGuests',guests?guests.filter(g=>g.status==='running').length+' / '+guests.length:'—'],
   ['compareTemplates',templates??'—'],
   ['compareUnclassified',rows?rows.length-guests.length-templates:'—']
  ];
  const card=el('article','','comparison-row'),heading=el('div','','comparison-heading');
  heading.append(el('h3',siteDisplayLabel(site)),el('span',t(site.state),'badge '+site.state));
  if(observed&&site.observedAt)heading.append(el('small',t('observed')+': '+site.observedAt));
  card.append(heading);
  const counts=el('dl','','comparison-counts');
  for(const [key,value] of values){const pair=el('div');pair.append(el('dt',t(key)),el('dd',value));counts.append(pair);}
  card.append(counts);box.append(card);
 }
}
function closeComparison(){
 $('siteComparison').open=false;$('comparisonRows').replaceChildren();
}
// A what-if only: these are observed host counters, not guest allocation or admission data.
function plannerSites(){return Array.isArray(snap?.sites)?snap.sites:[];}
function plannerSite(){
 const matches=plannerSites().filter(s=>s.id===$('capacitySite').value);
 return matches.length===1?matches[0]:null;
}
function plannerNodes(site){
 if(site?.state!=='fresh'||!Array.isArray(site.nodes))return [];
 const counts=new Map();
 for(const row of site.nodes)if(typeof row?.node==='string')counts.set(row.node,(counts.get(row.node)||0)+1);
 return site.nodes.filter(n=>n?.status==='online'&&typeof n.node==='string'&&n.node&&counts.get(n.node)===1);
}
function clearPlannerInputs(){
 for(const id of ['capacityRam','capacityCores','capacityReserve'])$(id).value='';
}
function clearPlanner(){
 cancelCapacityExpiry();capacityTiming=null;
 $('capacityPlanner').open=false;
 $('capacitySite').replaceChildren();$('capacityNode').replaceChildren();$('capacityNode').disabled=true;
 clearPlannerInputs();$('capacityMessage').textContent='';$('capacityObserved').textContent='';$('capacityRows').replaceChildren();
}
function renderPlanner(){
 const siteSelect=$('capacitySite'),nodeSelect=$('capacityNode'),siteId=siteSelect.value,nodeId=nodeSelect.value;
 const siteOptions=[{value:'',label:t('capacitySelectSite')}];
 for(const s of plannerSites())siteOptions.push({value:s.id,label:siteDisplayLabel(s)+' · '+t(s.state)});
 setOptions(siteSelect,siteOptions);
 const site=plannerSite(),nodes=plannerNodes(site);
 setOptions(nodeSelect,[{value:'',label:t('capacitySelectNode')},...nodes.map(n=>({value:n.node,label:n.node}))]);
 nodeSelect.disabled=!nodes.length;
 // No automatic replacement if refresh loses a chosen site or online node.
 if((siteId&&!site)||(nodeId&&nodeSelect.value!==nodeId)){clearPlannerInputs();nodeSelect.value='';}
 renderCapacityEstimate();
}
function plannerInteger(id,min,max){
 const raw=$(id).value;
 if(!/^\d+$/.test(raw)||raw.trim()!==raw)return null;
 const n=Number(raw);return Number.isSafeInteger(n)&&n>=min&&n<=max?n:null;
}
function validCapacityTime(value){
 return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().replace('.000Z','Z')===value;
}
// Server timestamp age uses the collector's own clock; elapsed request/browser time
// uses only local clock deltas. A wall delta catches suspension on platforms where
// performance.now() pauses. Neither clock is ever compared to a foreign clock.
function readClock(){
 return {mono:typeof performance==='undefined'?NaN:performance.now(),wall:Date.now()};
}
function capacityRemaining(site){
 if(!session?.authenticated||!validCapacityTime(snap?.generatedAt)||!validCapacityTime(site.observedAt))return null;
 const serverAge=Date.parse(snap.generatedAt)-Date.parse(site.observedAt);
 if(serverAge<0||serverAge>=capacityFreshnessMs)return null;
 if(session.mode==='demo'&&snap.mode==='demo')return Infinity;
 if(!['managed','read'].includes(session.mode)||snap.mode!=='live'||!capacityTiming||capacityTiming.epoch!==authEpoch||capacityTiming.invalid)return null;
 // Collector wall time can jump backwards while its monotonic observation age grows.
 // Both ages must be valid; choosing the larger age can only shorten the deadline.
 const monotonicAge=site.observationAgeMs;
 if(!Number.isSafeInteger(monotonicAge)||monotonicAge<0||monotonicAge>capacityFreshnessMs)return null;
 const now=readClock(),clock=capacityTiming;
 if(!Number.isFinite(now.mono)||!Number.isFinite(now.wall)||!Number.isFinite(clock.start.mono)||!Number.isFinite(clock.start.wall)||
    now.mono<clock.last.mono||now.wall<clock.last.wall){clock.invalid=true;return null;}
 clock.elapsed=Math.max(clock.elapsed,now.mono-clock.start.mono,now.wall-clock.start.wall);
 clock.last=now;
 // Collector timestamps are truncated to seconds; keep one second of extra margin.
 const remaining=capacityFreshnessMs-1000-Math.max(serverAge,monotonicAge)-clock.elapsed;
 return remaining>0?remaining:null;
}
function cancelCapacityExpiry(){
 capacityRevision++;
 if(capacityTimer!==null){clearTimeout(capacityTimer);capacityTimer=null;}
}
function armCapacityExpiry(remaining){
 if(!Number.isFinite(remaining))return; // fictional demo does not age on the browser clock
 const revision=capacityRevision,epoch=authEpoch,timing=capacityTiming;
 capacityTimer=setTimeout(()=>{
  if(revision!==capacityRevision||epoch!==authEpoch||timing!==capacityTiming)return;
  capacityTimer=null;renderCapacityEstimate();
 },Math.ceil(remaining));
}
function renderCapacityEstimate(){
 cancelCapacityExpiry();
 const output=$('capacityRows'),message=$('capacityMessage'),observed=$('capacityObserved');
 output.replaceChildren();observed.textContent='';
 if(!session?.authenticated||!snap){message.textContent='';return;}
 const site=plannerSite(),nodes=plannerNodes(site),node=nodes.find(n=>n.node===$('capacityNode').value);
 if(!site){message.textContent=t($('capacitySite').value?'capacityUnavailable':'capacityPickSite');return;}
 if(site.state!=='fresh'||!nodes.length){message.textContent=t('capacityUnavailable');return;}
 if(!node){message.textContent=t('capacityPickNode');return;}
 const remainingTime=capacityRemaining(site);
 const {memBytes,maxMemBytes,cpuThreads,cpuFraction}=node;
 if(remainingTime===null||!Number.isSafeInteger(memBytes)||!Number.isSafeInteger(maxMemBytes)||maxMemBytes<=0||memBytes<0||memBytes>maxMemBytes||
    !Number.isSafeInteger(cpuThreads)||cpuThreads<1||cpuThreads>1000000||typeof cpuFraction!=='number'||!Number.isFinite(cpuFraction)||cpuFraction<0||cpuFraction>1){
  message.textContent=t('capacityUnavailable');return;
 }
 observed.textContent=t('observed')+': '+site.observedAt;armCapacityExpiry(remainingTime);
 const ram=plannerInteger('capacityRam',1,16777216),cores=plannerInteger('capacityCores',1,1000000),reserve=plannerInteger('capacityReserve',0,16777216);
 if([ram,cores,reserve].includes(null)){message.textContent=t('capacityEnter');return;}
 const unused=Math.floor((maxMemBytes-memBytes)/2**20),remaining=unused-ram-reserve;
 const mib=n=>(n<0?'−'+(-n):String(n))+' MiB';
 const metrics=[['capacityUnused',mib(unused)],['capacityRemainder',mib(remaining)],['capacityActualCPU',pct(cpuFraction)],['capacityVCPU',cores+' / '+cpuThreads]];
 for(const [key,value] of metrics){const row=el('div');row.append(el('dt',t(key)),el('dd',value));output.append(row);}
 const warnings=[];
 if(remaining<0)warnings.push(t('capacityRAMShort'));
 if(cores>cpuThreads)warnings.push(t('capacityCPUExceeds'));
 message.textContent=[t('capacityArithmetic'),...warnings].join(' ');
}
function renderRecent(){
 const section=$('recent'),box=$('recentRows');section.hidden=session?.mode!=='managed';box.replaceChildren();
 for(const record of recent||[]){
  const submitted=planSubmitted&&plan?.planId===record.actionId?plan:null;
  const expected=submittedJobs.get(record.actionId);
  if(expected){
   try{checkedJob(record,expected);}
   catch{box.append(el('p',t('actionUnknown')));continue;}
  }
  const row=el('div','','support-row');row.append(el('div',record.siteId+' '+record.type+'/'+record.vmid+' • '+t(record.action)),el('span',t(record.state==='unknown'?'actionUnknown':record.state),'badge'));
  if(['accepted','running','dispatching','unknown'].includes(record.state)||(submitted&&(!active||active.state==='unknown'))){
   const b=el('button',t('check')),epoch=authEpoch;
   b.addEventListener('click',async()=>{
    if(epoch!==authEpoch||!session?.authenticated||!recent.includes(record)||b.disabled)return;
    b.disabled=true;
    try{
     if(submitted&&submitted===plan){
      // A new read supersedes a pending poll and its queued callbacks.
      active={...record};
      await pollAction(epoch,submitted,active);
     }else await actionRequest('/api/v1/action/status',{actionId:record.actionId});
     if(epoch===authEpoch)await refreshJournal();
    }catch{if(epoch===authEpoch)$('notice').textContent=t('error');}
    finally{b.disabled=false;}
   });
   row.append(b);
  }
  box.append(row);
 }
}
function selectGuests(site,{type,status,query,sort},locale){
 if(!['fresh','stale'].includes(site.state))return [];
 const needle=query.trim().toLowerCase();
 const rows=(site.guests||[]).filter(g=>(!type||g.type===type)&&(!status||g.status===status)&&(!needle||[g.name,g.vmid,g.node].join(' ').toLowerCase().includes(needle)));
 const names=new Intl.Collator(locale,{sensitivity:'base'});
 return rows.sort((a,b)=>(sort==='name'?names.compare(a.name,b.name):0)||a.vmid-b.vmid||a.type.localeCompare(b.type));
}
const missingSite='!unlisted'; // Cannot be a configured site slug; contains no former identity.
const viewFields=['siteFilter','search','typeFilter','statusFilter','sortGuests'];
function renderBookmark(){
 // A removed site must never turn a narrow bookmark into an all-sites view.
 if(guestBookmark?.siteFilter&&!snap?.sites?.some(s=>s.id===guestBookmark.siteFilter)){
  guestBookmark=null;bookmarkFeedback='viewSiteRemoved';
 }
 const v=guestBookmark;
 $('saveGuestView').textContent=t(v?'replaceView':'saveView');
 $('saveGuestView').disabled=!session?.authenticated||!snap||$('siteFilter').value===missingSite;
 $('restoreGuestView').disabled=$('forgetGuestView').disabled=!v;
 const labels=v?[(siteDisplayLabel(snap?.sites?.find(s=>s.id===v.siteFilter))||t('all')),v.typeFilter||t('allTypes'),
  v.statusFilter?t(v.statusFilter):t('allStatuses'),t(v.sortGuests==='name'?'sortGuestName':'sortGuestId')]:[];
 if(v?.search)labels.push(t('search')+': '+v.search);
 $('savedViewDescription').textContent=v?labels.join(' · '):t('noSavedView');
 const status=bookmarkFeedback?t(bookmarkFeedback):'';
 if($('savedViewFeedback').textContent!==status)$('savedViewFeedback').textContent=status;
}
function saveView(){
 if(!session?.authenticated||!snap||$('siteFilter').value===missingSite)return;
 guestBookmark=Object.fromEntries(viewFields.map(id=>[id,$(id).value]));
 bookmarkFeedback='viewSaved';renderBookmark();
}
function restoreView(){
 renderBookmark();if(!guestBookmark||!session?.authenticated)return;
 for(const id of viewFields)$(id).value=guestBookmark[id];
 bookmarkFeedback='viewRestored';render();
}
function forgetView(){
 guestBookmark=null;bookmarkFeedback='viewForgotten';renderBookmark();$('saveGuestView').focus();
}
function clearPrivateView(){
 guestBookmark=null;bookmarkFeedback='';$('guestBookmark').open=false;
 for(const id of viewFields)$(id).value=id==='sortGuests'?'vmid':'';
 renderBookmark();closeComparison();
}
function resetGuestFilters(){
 for(const id of ['search','siteFilter','typeFilter','statusFilter'])$(id).value='';
 render();
}
function render(){
 labels(); if(!snap)return;
 const totals=snap.totals||{},metrics=$('metrics');metrics.replaceChildren();
 const vals=[['sites',count(totals.freshSites)+' / '+count(totals.configuredSites)],['guests',count(totals.runningGuests)+' / '+count(totals.visibleGuests)],['cpu',pct(totals.cpuFraction),count(totals.cpuContributingNodes)+' / '+count(totals.onlineNodes)+' '+t('coverage')],['ram',pct(totals.memoryFraction),count(totals.memoryContributingNodes)+' / '+count(totals.onlineNodes)+' '+t('coverage')]];
 for(const [metric,val,detail] of vals){const card=el('div','','metric');card.append(el('span',t(metric)),el('strong',val));if(detail)card.append(el('span',detail));metrics.append(card);}
 const select=$('siteFilter'),selected=select.value||'';
 select.replaceChildren(el('option',t('all')));select.firstChild.value='';
 for(const site of snap.sites||[]){const o=el('option',siteDisplayLabel(site));o.value=site.id;select.append(o);}
 if(Array.from(select.options).some(o=>o.value===selected))select.value=selected;
 else if(selected){const missing=el('option',t('unlistedViewSite'));missing.value=missingSite;missing.disabled=true;select.append(missing);select.value=missingSite;}
 const filters={query:$('search').value,type:$('typeFilter').value,status:$('statusFilter').value,sort:$('sortGuests').value};
 const target=$('sites');target.replaceChildren();let matches=0;
 for(const site of snap.sites||[]){
  if(select.value&&select.value!==site.id)continue;
  const card=el('article','','site'),head=el('div','','site-header');
  head.append(el('h2',siteDisplayLabel(site)),el('span',t(site.state),'badge '+site.state));card.append(head);
  card.append(el('p',(site.observedAt?t('observed')+': '+site.observedAt:t('empty'))+(site.reason?' • '+t(site.reason):'')));
  card.append(el('h2',t('nodes')));
  for(const node of site.nodes||[]){
    const row=el('div','','node-row');row.append(el('span',node.node,'row-label'),el('span',t(node.status),'badge '+node.status),el('small','CPU '+pct(node.cpuFraction)+' • RAM '+pct(typeof node.memBytes==='number'&&node.maxMemBytes>0?node.memBytes/node.maxMemBytes:null)));if(session?.mode==='managed'&&site.state==='fresh'&&node.status==='online'){const chooser=el('select');chooser.setAttribute('aria-label',t('inspect'));for(const kind of ['health','network','storage','services','updates','maintenance']){const opt=el('option',t(kind));opt.value=kind;chooser.append(opt);}const inspectKey=site.id+'|'+node.node;chooser.value=inspectionChoices.get(inspectKey)||'health';chooser.addEventListener('change',()=>inspectionChoices.set(inspectKey,chooser.value));const button=el('button',t('inspect'));button.addEventListener('click',()=>inspectNode(site,node,chooser.value));row.append(chooser,button);}card.append(row);
  }
  card.append(el('h2',t('vm')));
  const guests=selectGuests(site,filters,lang);
  matches+=guests.length;
  if(site.state==='stale')card.append(el('p',t('lastKnownInventory'),'guest-state'));
  if(!guests.length){
   const key=site.state==='loading'?'inventoryPending':!['fresh','stale'].includes(site.state)?'inventoryUnavailable':(site.guests||[]).length?'noGuestMatches':site.state==='stale'?'noCachedGuests':'noVisibleGuests';
   card.append(el('p',t(key)));
  }
  for(const guest of guests){
    const row=el('div','','guest-row'),detail=el('div','','row-label');
    detail.append(el('div',guest.name||guest.type+'/'+guest.vmid),el('small',guest.type.toUpperCase()+' '+guest.vmid+' • '+guest.node));row.append(detail,el('span',guest.isTemplate===null?t('unknownTemplate'):guest.isTemplate?t('template'):t(guest.status),'badge '+guest.status));
    const cfg=guest.isTemplate===true?null:(caps.guests||[]).find(x=>x.siteId===site.id&&x.type===guest.type&&x.vmid===guest.vmid);
    if(session?.mode==='managed'&&site.state==='fresh'){const controls=el('div','','actions');
      const configButton=el('button',t('configRead'));configButton.addEventListener('click',()=>guestConfig(site,guest));controls.append(configButton);
      for(const action of cfg?.actions||[]){const b=el('button',t(action));b.addEventListener('click',()=>prepare(site,guest,action));controls.append(b);}row.append(controls);}
    card.append(row);
  }
  target.append(card);
 }
 $('matchCount').textContent=t('matchCount')+': '+matches;
 renderBookmark();renderPlanner();support();renderRecent();renderCreate();
}
// A change of authentication context invalidates pending requests as well as their DOM.
function discardSession(){
 authEpoch++;session=null;snap=null;caps={};recent=[];dispatching=false;pendingScope=null;
 submittedJobs.clear();journalRevision=0;
 $('content').hidden=true;$('logout').hidden=true;
 clearPrivateView();clearPlanner();setReportReady(false);clearInspection();clearHandoff();clearPlan();inspectionChoices.clear();
 for(const id of ['sites','metrics','supportItems','recentRows','handoffSite','handoffGuest','siteFilter','createType','createSite','createNode','createStorage','createId','createTemplate'])$(id).replaceChildren();
 for(const id of ['matchCount','planDetail','confirmationText','actionResult'])$(id).textContent='';
 for(const id of ['recent','handoffSelector','createPanel'])$(id).hidden=true;
 $('createName').value='';$('createCores').value='2';$('createMemory').value='2048';$('createDisk').value='16';
 $('cancel').disabled=false;
}
// A partial refresh can revoke a selection immediately. Only a complete
// refresh can publish a new inventory or grant a new control.
function inScope(check){
 return check(snap,caps)&&(!pendingScope||check(pendingScope.inventory,pendingScope.permissions));
}
function restrictSelections(inventory,permissions){
 pendingScope={inventory,permissions};
 if(currentInspection&&!inspectionVisible(currentInspection))clearInspection();
 if(currentHandoff&&!handoffVisible(currentHandoff))clearHandoff();
 if(planTarget&&!planSubmitted&&!planVisible(planTarget))clearPlan();
}
function refreshJournal(){
 journalRevision++;
 return refresh();
}
async function refresh(){
 if(authChanging||logoutLocked||refreshing===authEpoch)return;
 let epoch=authEpoch,previousSnap=snap;refreshing=epoch;
 // Share one polling interval across the entire read. A suspended tab can
 // receive a response before its delayed timeout callback runs.
 const start=readClock(),controller=new AbortController();
 let last=start,timer;
 const timeout=new Promise((_,reject)=>{
  timer=setTimeout(()=>{controller.abort();reject(Error('timeout'));},refreshIntervalMs);
 });
 async function read(path){
  const value=await Promise.race([request(path,undefined,session,controller.signal),timeout]);
  const now=readClock(),age=Math.max(now.mono-start.mono,now.wall-start.wall);
  if(!(age<refreshIntervalMs)||now.mono<last.mono||now.wall<last.wall)throw Error('timeout');
  last=now;return value;
 }
 try{
  const nextSession=await read('/api/v1/session');if(epoch!==authEpoch)return;
  if(!nextSession.authenticated||(session?.authenticated&&(session.mode!==nextSession.mode||session.csrf!==nextSession.csrf))){
   discardSession();epoch=authEpoch;refreshing=epoch;previousSnap=null;
  }
  session=nextSession;$('login').hidden=session.authenticated;$('logout').hidden=session.mode!=='managed'||!session.authenticated;
  $('notice').textContent=t(session.mode==='managed'?'noticeManaged':session.mode==='demo'?'noticeDemo':'noticeRead');
  if(session.authenticated){
   // Publish a coherent UI view only after all collector responses arrive in this auth epoch.
   const capacityStart=readClock();
   const nextSnap=await read('/api/v1/snapshot');if(epoch!==authEpoch)return;
   restrictSelections(nextSnap,caps);
   const nextCaps=await read('/api/v1/actions');if(epoch!==authEpoch)return;
   restrictSelections(nextSnap,nextCaps);
   let nextRecent=[];
   if(session.mode==='managed'){
    // A manual check can finish while an older journal response is in flight.
    // Re-read only that response, under the original shared refresh deadline.
    let revision;
    do{
     revision=journalRevision;nextRecent=await read('/api/v1/recent');
     if(epoch!==authEpoch)return;
    }while(revision!==journalRevision);
   }
   capacityTiming={epoch,start:capacityStart,last:capacityStart,elapsed:0,invalid:false};
   pendingScope=null;snap=nextSnap;caps=nextCaps;recent=nextRecent;render();renderComparison();setReportReady(true);$('content').hidden=false;
  }
 }catch(err){
  if(epoch!==authEpoch)return;
  pendingScope=null;capacityTiming=null;cancelCapacityExpiry();setReportReady(false);clearInspection();
  if(err.status===401&&session?.mode==='managed'){
   // Session expired. Accepted jobs remain on the collector's owner journal;
   // hide private controls and recover their readback after re-authentication.
   discardSession();session={mode:'managed',authenticated:false};
   $('login').hidden=false;$('notice').textContent=t('auth');return;
  }
  // Discard any unsubmitted or still-preparing plan. Never erase a submitted
  // job/result just because an inventory refresh failed.
  if(!planSubmitted)clearPlan();
  // Preserve only previous site labels/filter identity within this auth epoch,
  // not stale guest data, capabilities, metrics or a stale success state.
  if(session?.authenticated){
   snap={sites:(previousSnap?.sites||[]).map(s=>({id:s.id,label:s.label,state:'unavailable',nodes:[],guests:[]})),totals:{configuredSites:previousSnap?.totals?.configuredSites}};
   caps={};recent=[];render();renderComparison();$('content').hidden=false;
  }
  $('notice').textContent=t('refreshUnavailable');
 }finally{clearTimeout(timer);if(refreshing===epoch)refreshing=null;}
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
function createCapabilities(type=$('createType').value,permissions=caps){return type==='lxc'?(permissions.ctCreatable||[]):(permissions.creatable||[]);}
function renderCreateSites(){
 const isCt=$('createType').value==='lxc';
 $('createTitle').textContent=t(isCt?'ct-create':'create-vm');$('createHint').textContent=t(isCt?'createCtHint':'createHint');
 $('createTemplate').hidden=!isCt;$('createTemplateLabel').hidden=!isCt;
 setOptions($('createSite'),createCapabilities().map(x=>({value:x.siteId,label:siteDisplayLabel(snap.sites.find(s=>s.id===x.siteId))||x.siteId})));renderCreateOptions();
}
function renderCreateOptions(){
 const entry=createCapabilities().find(x=>x.siteId===$('createSite').value);
 for(const [id,key] of [['createNode','nodes'],['createStorage','storages'],['createId','vmids'],['createTemplate','templates']])setOptions($(id),entry?.[key]||[]);
}
async function createVM(event){
 event.preventDefault();if(!session?.authenticated||session.mode!=='managed'||plan||active)return;
 const isCt=$('createType').value==='lxc';
 const spec={siteId:$('createSite').value,type:isCt?'lxc':'qemu',vmid:Number($('createId').value),action:isCt?'ct-create':'create-vm',options:{node:$('createNode').value,storage:$('createStorage').value,cores:Number($('createCores').value),memory:Number($('createMemory').value),diskGiB:Number($('createDisk').value)}};
 if(isCt){spec.options.hostname=$('createName').value;spec.options.template=$('createTemplate').value;}else spec.options.name=$('createName').value;
 if(!planVisible(spec))return;
 const epoch=++planEpoch;planTarget=spec;
 try{
  const candidate=await request('/api/v1/plan',spec);if(epoch!==planEpoch)return;
  if(!planVisible(spec)){clearPlan();return;}
  if(!matchesPlan(candidate,spec)){clearPlan();$('notice').textContent=t('error');return;}
  plan=candidate;showPlan(siteDisplayLabel(snap.sites.find(s=>s.id===spec.siteId)));
 }catch(err){if(epoch===planEpoch)$('notice').textContent=t(err.identityUnavailable?'identityIncomplete':'error');}
}
function matchesTarget(result,target){
 return ['siteId','action','type','vmid','node'].every(k=>result?.[k]===target[k]);
}
// Compare the collector's preview with the original request. Never fill in
// missing response fields or supply the confirmation on the user's behalf.
function matchesPlan(candidate,target){
 const {action,siteId,type,vmid,options}=target,creating=action==='create-vm'||action==='ct-create';
 const before=creating?'absent':target.status,after=['start','reboot'].includes(action)?'running':'stopped';
 if(!matchesTarget(candidate,creating?{...target,node:options.node}:target)||
    typeof candidate.planId!=='string'||!candidate.planId.trim()||candidate.before!==before||candidate.after!==after)return false;
 let text=action.toUpperCase()+' '+siteId+' '+type+'/'+vmid;
 if(action==='snapshot-create')text+=' '+options.name;
 else if(options){
  for(const key of Object.keys(options).sort()){
   if(candidate.afterConfig?.[key]!==options[key])return false;
   text+=' '+key+'='+options[key];
  }
  if(action==='network-stage'){
   const nic=candidate.afterConfig;
   if(candidate.bridge!==options.bridge||nic.slot!=='net0'||nic.model!=='virtio'||nic.linkDown!==true||nic.firewall!==true)return false;
   text+=' link_down=1 firewall=1';
  }
  if(action==='migration-vm'&&candidate.target!==options.target)return false;
  if(action==='config-update'&&!['cores','memory'].every(key=>{
   const previous=candidate.beforeConfig?.[key];
   return Number.isSafeInteger(previous)&&previous>0&&candidate.afterConfig?.[key]===(options[key]??previous);
  }))return false;
  if(action==='clone-vm'||action==='ct-clone'){
   const dest=candidate.destination;
   if(dest?.type!==type||dest.vmid!==options.newid||dest.node!==options.node||dest.storage!==options.storage||dest.status!=='stopped')return false;
  }
  if(creating&&(candidate.storage!==options.storage||candidate.diskGiB!==options.diskGiB||
     Object.keys(candidate.afterConfig).length!==Object.keys(options).length))return false;
 }
 return candidate.confirmation===text;
}
function showPlan(label){
 planSubmitted=false;
 $('plan').hidden=false;$('planDetail').textContent=t(plan.action)+' • '+label+' • '+plan.type+'/'+plan.vmid+' • '+t(plan.before)+' → '+t(plan.after)+' • '+t('node')+': '+plan.node+(plan.beforeConfig?' • '+JSON.stringify(plan.beforeConfig)+' → '+JSON.stringify(plan.afterConfig)+' • '+t('capacityWarning'):plan.afterConfig?' • '+JSON.stringify(plan.afterConfig)+' • '+t(plan.action==='create-vm'?'createHint':plan.action==='ct-create'?'createCtHint':plan.action==='network-stage'?'networkHint':plan.action==='ct-clone'?'ctCloneHint':'placementWarning'):'');
 $('confirmationText').textContent=plan.confirmation;$('confirmation').value='';$('execute').disabled=false;$('execute').hidden=false;$('confirmationText').hidden=false;$('confirmation').hidden=false;$('confirmLabel').hidden=false;$('actionResult').textContent='';
 $('plan').scrollIntoView();$('confirmation').focus();
}
// Validate the original request, never replacement choices selected by a refresh.
function planVisible(target){
 return inScope((inventory,permissions)=>planInScope(target,inventory,permissions));
}
function planInScope(target,inventory,permissions){
 const site=inventory?.sites?.find(s=>s.id===target.siteId&&s.state==='fresh');
 function allocationVisible(vmid,ctCreate){
  const {node,storage,template}=target.options||{};
  const has=(values,value)=>Array.isArray(values)&&values.includes(value);
  // Both clone types use the allocation pool. Only a new CT needs a template.
  const pool=ctCreate?permissions.ctCreatable:permissions.creatable;
  return site?.nodes?.some(n=>n.node===node&&n.status==='online')
   && Array.isArray(site.guests)&&!site.guests.some(g=>g.vmid===vmid)
   && Array.isArray(pool)&&pool.some(c=>c.siteId===target.siteId&&has(c.vmids,vmid)
    && has(c.nodes,node)&&has(c.storages,storage)&&(!ctCreate||has(c.templates,template)));
 }
 if(target.action==='create-vm'||target.action==='ct-create')return allocationVisible(target.vmid,target.action==='ct-create');
 if(target.status!==(['shutdown','reboot'].includes(target.action)?'running':'stopped'))return false;
 const grant=permissions.guests?.find(g=>g.siteId===target.siteId&&g.type===target.type&&g.vmid===target.vmid);
 if(!Array.isArray(grant?.actions)||!grant.actions.includes(target.action)||
    !site?.guests?.some(g=>sameGuest(g,target)&&g.status===target.status&&g.isTemplate!==true))return false;
 const options=target.options;
 if(options&&target.action==='migration-vm')return site.nodes?.some(n=>n.node===options.target&&n.status==='online');
 if(options&&target.action==='network-stage')return Array.isArray(grant.networkBridges)&&grant.networkBridges.includes(options.bridge);
 if(options&&(target.action==='clone-vm'||target.action==='ct-clone'))return allocationVisible(options.newid,false);
 return true;
}
async function prepare(site,guest,action){
 if(!session?.authenticated||session.mode!=='managed'||plan||active)return;
 const target={siteId:site.id,...guestSelection(guest),status:guest.status,action};
 if(!planVisible(target))return;
 const epoch=++planEpoch;planTarget=target;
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
 target.options=spec.options;
 if(!planVisible(target)){clearPlan();return;}
 const candidate=await request('/api/v1/plan',spec);if(epoch!==planEpoch)return;
 if(!planVisible(target)){clearPlan();return;}
 if(!matchesPlan(candidate,target)){clearPlan();$('notice').textContent=t('error');return;}
 plan=candidate;
 showPlan(siteDisplayLabel(site));
 }catch(err){if(epoch===planEpoch)$('notice').textContent=t(err.identityUnavailable?'identityIncomplete':'error');}
}
function clearPlan(){planEpoch++;planSubmitted=false;planTarget=null;plan=null;active=null;$('plan').hidden=true;$('confirmation').value='';
 for(const id of ['planDetail','confirmationText','actionResult'])$(id).textContent='';
}
// Bound the wait, never retry a dispatch or assume that a timeout cancelled it.
async function actionRequest(path,body){
 const start=readClock();
 let timer;
 try{
  const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),refreshIntervalMs);});
  const result=await Promise.race([request(path,body),timeout]);
  const now=readClock();
  if(!['wall','mono'].every(k=>now[k]>=start[k]&&now[k]-start[k]<refreshIntervalMs))throw Error('timeout');
  return result;
 }finally{clearTimeout(timer);}
}
// Keep only the fields needed to check replies after Close. The collector
// returns up to 100 journal rows. Never persist confirmations or job options.
function rememberJob({planId,siteId,type,vmid,action},{name,newid,target,bridge}={}){
 submittedJobs.set(planId,{planId,siteId,type,vmid,action,options:{name,newid,target,bridge}});
 if(submittedJobs.size>100)submittedJobs.delete(submittedJobs.keys().next().value);
}
function checkedJob(result,submitted,options=submittedJobs.get(submitted.planId)?.options){
 if(result?.actionId!==submitted.planId||!['siteId','type','vmid','action'].every(k=>result[k]===submitted[k])||
    !['dispatching','accepted','running','succeeded','failed','unknown'].includes(result.state))throw Error('job');
 // The existing collector also echoes a new VM's name in snapshotName.
 for(const [field,key] of [['snapshotName','name'],['destinationVmid','newid'],['targetNode','target']]){
  if((result[field]??null)!==(options?.[key]??null))throw Error('job target');
 }
 if(result.state==='succeeded'&&submitted.action==='network-stage'){
  const nic=result.networkStage;
  if(!nic||nic.bridge!==options?.bridge||nic.linkDown!==true||nic.slot!=='net0'||nic.model!=='virtio')throw Error('network');
 }
 return result;
}
async function execute(){
 if(!plan||$('confirmation').value!==plan.confirmation||active||dispatching||planSubmitted||!session?.authenticated)return;
 if(!planTarget||!planVisible(planTarget)){clearPlan();return;}
 const submittedPlan=plan,epoch=authEpoch;planSubmitted=true;
 rememberJob(submittedPlan,planTarget.options);
 $('execute').disabled=true;dispatching=true;$('cancel').disabled=true;$('actionResult').textContent=t('wait');
 const confirmation=$('confirmation').value;
 $('execute').hidden=true;$('confirmationText').hidden=true;$('confirmation').hidden=true;$('confirmLabel').hidden=true;
 try{
  const result=await actionRequest('/api/v1/execute',{planId:submittedPlan.planId,confirmation});
  if(epoch!==authEpoch||plan!==submittedPlan||active)return;
  active=checkedJob(result,submittedPlan);
  await pollAction(epoch,submittedPlan,active);
 }catch{if(epoch===authEpoch&&plan===submittedPlan&&!active)$('actionResult').textContent=t('actionUnknown');}
 finally{if(epoch===authEpoch){dispatching=false;$('cancel').disabled=false;refreshJournal();}}
}
async function pollAction(epoch,submitted,receipt){
 const id=submitted.planId;
 const current=()=>epoch===authEpoch&&session?.authenticated&&plan===submitted&&active===receipt&&receipt.actionId===id;
 if(!current())return;
 try{
  const result=await actionRequest('/api/v1/action/status',{actionId:id});if(!current())return;
  const latest=active=checkedJob(result,submitted);
  $('actionResult').textContent=t(latest.state==='unknown'?'actionUnknown':latest.state);
  if(['accepted','running','dispatching'].includes(latest.state))setTimeout(()=>pollAction(epoch,submitted,latest),2000);
 }catch{if(current()){active={actionId:id,state:'unknown'};$('actionResult').textContent=t('actionUnknown');}}
}
$('createType').addEventListener('change',renderCreateSites);$('createSite').addEventListener('change',renderCreateOptions);$('createForm').addEventListener('submit',createVM);
$('lang').addEventListener('click',()=>{lang=lang==='en'?'ru':'en';labels();refresh();render();renderComparison();});
$('refresh').addEventListener('click',refresh);$('siteFilter').addEventListener('change',render);$('typeFilter').addEventListener('change',render);$('statusFilter').addEventListener('change',render);$('sortGuests').addEventListener('change',render);$('clearFilters').addEventListener('click',resetGuestFilters);$('search').addEventListener('input',render);
$('handoffSite').addEventListener('change',()=>{clearHandoff();populateGuest();});
$('handoffGuest').addEventListener('change',clearHandoff);
$('loginForm').addEventListener('submit',async e=>{
 e.preventDefault();if(authChanging||session?.authenticated)return;
 const password=$('password').value;$('password').value='';authChanging=true;$('loginButton').disabled=true;
 discardSession();
 let signedIn=false;
 try{
  const result=await request('/api/v1/login',{password});
  if(result?.authenticated!==true)throw Error('login');
  logoutLocked=false;logoutNotice='';signedIn=true;
 }catch{if(logoutLocked)logoutNotice='error';$('notice').textContent=t('error');}
 finally{authChanging=false;$('loginButton').disabled=false;}
 if(signedIn)await refresh();
});
$('logout').addEventListener('click',async()=>{
 if(authChanging||!session?.authenticated||session.mode!=='managed')return;
 const previousSession=session;authChanging=true;logoutLocked=true;logoutNotice='wait';
 discardSession();$('login').hidden=false;$('loginButton').disabled=true;$('password').value='';$('notice').textContent=t('wait');
 try{
  const result=await request('/api/v1/logout',{},previousSession);
  if(result?.authenticated!==false)throw Error('logout');
  logoutNotice='loggedOut';$('notice').textContent=t(logoutNotice);
 }catch{logoutNotice='logoutUnverified';$('notice').textContent=t(logoutNotice);}
 finally{authChanging=false;$('loginButton').disabled=false;}
});
$('saveGuestView').addEventListener('click',saveView);$('restoreGuestView').addEventListener('click',restoreView);$('forgetGuestView').addEventListener('click',forgetView);
$('capacityPlanner').addEventListener('toggle',renderCapacityEstimate);
window.addEventListener?.('focus',renderCapacityEstimate);window.addEventListener?.('pageshow',renderCapacityEstimate);
document.addEventListener?.('visibilitychange',renderCapacityEstimate);
$('capacitySite').addEventListener('change',()=>{$('capacityNode').value='';renderPlanner();});
$('capacityNode').addEventListener('change',renderCapacityEstimate);
for(const id of ['capacityRam','capacityCores','capacityReserve'])$(id).addEventListener('input',renderCapacityEstimate);
$('siteComparison').addEventListener('toggle',renderComparison);
$('previewReport').addEventListener('click',previewSummary);$('copyReport').addEventListener('click',copySummary);$('closeReport').addEventListener('click',closeSummary);
$('execute').addEventListener('click',execute);$('cancel').addEventListener('click',()=>{if(!dispatching){clearPlan();refresh();}});
labels();refresh();setInterval(refresh,refreshIntervalMs);
