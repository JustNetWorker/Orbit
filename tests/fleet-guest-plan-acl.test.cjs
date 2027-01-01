'use strict';
// Exercise the shipped inventory UI against deterministic local DOM/fetch fixtures.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const assets=path.resolve(__dirname,'../fleet/orbitfleet/web');
class Element {
  constructor(){this.textContent='';this.value='';this.children=[];this.options=[{value:''}];this.hidden=false;}
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this.children=nodes;this.textContent='';}
  get firstChild(){return this.children[0];}
  addEventListener(){} scrollIntoView(){} setAttribute(){} focus(){}
  get text(){return this.textContent+this.children.map(n=>n.text).join('');}
}
function deferred(){let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};}
async function fixture(){
  const guest={type:'qemu',vmid:100,node:'n',status:'stopped',isTemplate:false,name:'Test VM'};
  const other={...guest,vmid:101,name:'Other VM'};
  const node={node:'n',status:'online'};
  const site={id:'a',label:'A',state:'fresh',guests:[guest,other],nodes:[node]};
  const snapshot={sites:[site],totals:{}},elements=new Map(),api=new Map();
  const byId=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);};
  api.set('/api/v1/session',()=>({mode:'managed',authenticated:false}));
  api.set('/api/v1/snapshot',()=>snapshot);
  const capabilities={guests:[{siteId:'a',type:'qemu',vmid:100,actions:['start']},{siteId:'a',type:'qemu',vmid:101,actions:['start']}]};
  api.set('/api/v1/actions',()=>capabilities);
  api.set('/api/v1/recent',()=>[]);
  const ctx=vm.createContext({document:{getElementById:byId,createElement:()=>new Element(),
    documentElement:new Element()},window:{},setInterval:()=>{},setTimeout,clearTimeout,performance,AbortController,
    fetch:async route=>{const value=await api.get(route)();return {ok:value!==null,json:async()=>value};}});
  const run=code=>vm.runInContext(code,ctx);
  for(const name of ['locale.js','fleet.js'])run(fs.readFileSync(path.join(assets,name),'utf8'));
  await new Promise(resolve=>setImmediate(resolve)); // bootstrap session (logged out)
  api.set('/api/v1/session',()=>({mode:'managed',authenticated:true}));
  await run('refresh()');
  assert.equal(byId('notice').textContent,ctx.window.fleetWords.en.noticeManaged);
  const select=kind=>run(kind==='guest'?'guestConfig(snap.sites[0], snap.sites[0].guests[0])':
    "inspectNode(snap.sites[0], snap.sites[0].nodes[0], 'health')");
  const candidate={planId:'p1',confirmation:'START a qemu/100',siteId:'a',type:'qemu',vmid:100,node:'n',before:'stopped',after:'running',action:'start'};
  api.set('/api/v1/plan',()=>candidate);
  const job={actionId:'p1',siteId:'a',type:'qemu',vmid:100,action:'start'};
  let executeCalls=0;api.set('/api/v1/execute',()=>{executeCalls++;return {...job,state:'accepted'};});
  api.set('/api/v1/action/status',()=>({...job,state:'succeeded'}));
  return {api,site,guest,other,byId,candidate,capabilities,select,run,prepare:()=>run("prepare(snap.sites[0],snap.sites[0].guests[0],'start')"),refresh:()=>run('refresh()'),executeCalls:()=>executeCalls};
}

function removeGuest(f){f.site.guests=[f.other];f.capabilities.guests=f.capabilities.guests.filter(g=>g.vmid!==100);}
test('guest plan must echo the exact requested target and a nonempty confirmation',async()=>{
 for(const update of [{siteId:'b'},{vmid:101},{action:'shutdown'},{node:'other'},{type:'lxc'},{confirmation:' '},{confirmation:'REBOOT b qemu/101'},{planId:''},{before:'running'},{after:'stopped'}]){
  const f=await fixture();Object.assign(f.candidate,update);
  await f.prepare();assert.equal(f.byId('plan').hidden,true);
  f.byId('confirmation').value=f.candidate.confirmation;await f.run('execute()');
  assert.equal(f.executeCalls(),0);
 }
});
test('migration plan matches the requested destination in its text, config and target',async()=>{
 for(const mismatch of ['target','afterConfig','confirmation',null]){
  const f=await fixture();
  f.site.nodes.push({node:'n2',status:'online'},{node:'n3',status:'online'});
  f.capabilities.guests[0].actions=['migration-vm'];
  Object.assign(f.candidate,{action:'migration-vm',after:'stopped',target:'n2',afterConfig:{target:'n2'},confirmation:'MIGRATION-VM a qemu/100 target=n2'});
  if(mismatch==='target')f.candidate.target='n3';
  if(mismatch==='afterConfig')f.candidate.afterConfig.target='n3';
  if(mismatch==='confirmation')f.candidate.confirmation='MIGRATION-VM a qemu/100 target=n3';
  f.run("globalThis.prompt=()=> 'n2'");
  await f.run("prepare(snap.sites[0],snap.sites[0].guests[0],'migration-vm')");
  assert.equal(f.byId('plan').hidden,!!mismatch);
  f.site.nodes[1].status='offline';await f.refresh();
  assert.equal(f.byId('plan').hidden,true);
  assert.equal(f.executeCalls(),0);
 }
});
test('guest state change revokes an incompatible plan even before actions update',async()=>{
 const f=await fixture();await f.prepare();f.guest.status='running';await f.refresh();
 assert.equal(f.byId('plan').hidden,true);
});
test('a stale start capability and a contradictory config preview are rejected',async()=>{
 const f=await fixture();f.guest.status='running';f.candidate.before='running';
 await f.prepare();assert.equal(f.byId('plan').hidden,true);
 f.guest.status='stopped';f.capabilities.guests[0].actions=['config-update'];
 Object.assign(f.candidate,{action:'config-update',before:'stopped',after:'stopped',confirmation:'CONFIG-UPDATE a qemu/100 cores=2',
  beforeConfig:{cores:4,memory:2048},afterConfig:{cores:2,memory:512}});
 const prepare=()=>f.run("globalThis.answers=['2',''];globalThis.prompt=()=>answers.shift();prepare(snap.sites[0],snap.sites[0].guests[0],'config-update')");
 await prepare();assert.equal(f.byId('plan').hidden,true);
 f.candidate.afterConfig.memory=2048;await prepare();assert.equal(f.byId('plan').hidden,false);
});
test('refresh clears the visible unsubmitted plan for a removed guest',async()=>{
 const f=await fixture(); await f.prepare();
 assert.equal(f.byId('plan').hidden,false);
 f.byId('confirmation').value=f.candidate.confirmation;
 removeGuest(f);await f.refresh();
 assert.equal(f.byId('plan').hidden,true);
 assert.equal(f.byId('confirmation').value,'');
 assert.equal(f.byId('planDetail').textContent,'');
 assert.equal(f.byId('confirmationText').textContent,'');
 await f.run('execute()');assert.equal(f.executeCalls(),0);
});
test('late plan for removed guest stays hidden after coherent refresh',async()=>{
 const f=await fixture(),held=deferred();
 f.api.set('/api/v1/plan',()=>held.promise);
 const request=f.prepare();removeGuest(f);await f.refresh();
 held.resolve(f.candidate);await request;
 assert.equal(f.byId('plan').hidden,true);
 assert.equal(f.byId('planDetail').textContent,'');
});
test('refresh discards plan when this guest no longer has the selected action',async()=>{
 const f=await fixture();await f.prepare();f.capabilities.guests=f.capabilities.guests.filter(g=>g.vmid!==100);
 await f.refresh();assert.equal(f.byId('plan').hidden,true);
});
test('refresh preserves unsubmitted plan when a different guest disappears',async()=>{
 const f=await fixture();await f.prepare();f.site.guests=[f.guest];f.capabilities.guests=f.capabilities.guests.filter(g=>g.vmid!==101);
 await f.refresh();assert.equal(f.byId('plan').hidden,false);assert.equal(f.run('plan.planId'),'p1');
});
test('refresh preserves already-submitted job after source guest disappears',async()=>{
 const f=await fixture();await f.prepare();f.byId('confirmation').value=f.candidate.confirmation;
 await f.run('execute()'); await new Promise(resolve=>setImmediate(resolve));
 removeGuest(f);await f.refresh();assert.equal(f.executeCalls(),1);assert.equal(f.byId('plan').hidden,false);assert.equal(f.run('active.state'),'succeeded');
});
test('guest reappearing does not restore a plan invalidated while it was absent',async()=>{
 const f=await fixture(),held=deferred();
 f.api.set('/api/v1/plan',()=>held.promise);
 const request=f.prepare();removeGuest(f);await f.refresh();
 f.site.guests=[f.guest,f.other];f.capabilities.guests.push({siteId:'a',type:'qemu',vmid:100,actions:['start']});
 await f.refresh();held.resolve(f.candidate);await request;
 assert.equal(f.byId('plan').hidden,true);
 assert.equal(f.byId('planDetail').textContent,'');
});
test('a detached guest control cannot prepare after its guest is removed',async()=>{
 const f=await fixture();
 f.run('globalThis.previousGuest=snap.sites[0].guests[0]');
 removeGuest(f);await f.refresh();
 let calls=0;f.api.set('/api/v1/plan',()=>{calls++;return f.candidate;});
 await f.run("prepare(snap.sites[0],previousGuest,'start')");
 assert.equal(calls,0);assert.equal(f.byId('plan').hidden,true);
});

for(const timing of ['visible','late','late-after-return','status-changed','reordered'])test('maintenance view must retire revoked guest details — '+timing,async()=>{
 const f=await fixture(),hold=deferred();
 const observed='2026-12-31T16:00:00Z';
 const site={...f.site,observedAt:observed,guests:[{...f.guest,status:'running'},f.other]};
 f.api.set('/api/v1/snapshot',()=>({sites:[site],totals:{}}));
 await f.refresh();
 const reply={mode:'native',siteId:'a',node:'n',dispatchAllowed:false,completeVisibility:false,blockedByVisibleActiveGuests:true,reason:'native_required',visibleObservedAt:observed,
  visibleGuestCounts:{active:1,unknown:0,stopped:1},visibleBlockers:[{type:'qemu',vmid:100,status:'running'}],health:{},checklist:['visible_active_guests','incomplete_visibility','confirm_reboot_in_native']};
 f.api.set('/api/v1/inspect',()=>timing.startsWith('late')?hold.promise:reply);
 const viewing=f.run("inspectNode(snap.sites[0],snap.sites[0].nodes[0],'maintenance')");
 if(!timing.startsWith('late')){
  await viewing;
  assert.match(f.byId('inventoryRows').text,/qemu\/100/);
 }
 {
  const reduced={...site,observedAt:'2026-12-31T16:00:30Z',guests:timing==='reordered'?[f.other,site.guests[0]]:timing==='status-changed'?[f.guest,f.other]:[f.other]};
  f.api.set('/api/v1/snapshot',()=>({sites:[reduced],totals:{}}));
  f.api.set('/api/v1/actions',()=>({guests:[]}));
 }
 await f.refresh();
 if(timing==='late-after-return'){
  f.api.set('/api/v1/snapshot',()=>({sites:[{...site,observedAt:'2026-12-31T16:01:00Z'}],totals:{}}));
  await f.refresh();
 }
 hold.resolve(reply);await viewing;
 if(timing==='reordered')assert.match(f.byId('inventoryRows').text,/qemu\/100/);
 else assert.doesNotMatch(f.byId('inventoryRows').text,/qemu\/100/,'revoked inventory remains in the maintenance checklist');
});

test('maintenance rejects a checklist for another selection or conflicting blockers',async()=>{
 const f=await fixture();
 f.guest.status='running';
 const result={mode:'native',siteId:'a',node:'n',dispatchAllowed:false,completeVisibility:false,blockedByVisibleActiveGuests:true,
  visibleGuestCounts:{active:1,unknown:0,stopped:1},visibleBlockers:[{type:'qemu',vmid:100,status:'running'}],checklist:['incomplete_visibility','confirm_reboot_in_native']};
 for(const patch of [{siteId:'b'},{node:'other'},{visibleGuestCounts:{active:1,unknown:0,stopped:0}},
   {visibleBlockers:[{...result.visibleBlockers[0],vmid:999}]},{visibleBlockers:[]},{completeVisibility:true},{dispatchAllowed:true}]){
  f.api.set('/api/v1/inspect',()=>({...result,...patch}));
  await f.run("inspectNode(snap.sites[0],snap.sites[0].nodes[0],'maintenance')");
  assert.doesNotMatch(f.byId('inventoryRows').text,/qemu|Manual Proxmox/);
 }
});
test('inspection requires the requested site, node and kind',async()=>{
 for(const patch of [{siteId:'b'},{node:'other'},{kind:'network'},{}]){
  const f=await fixture();
  f.api.set('/api/v1/inspect',()=>({siteId:'a',node:'n',kind:'health',rows:[{marker:'sample'}],...patch}));
  await f.select('node');
  assert.equal(f.byId('inventoryRows').text.includes('sample'),!Object.keys(patch).length);
 }
});

async function planFor(action) {
 const f=await fixture(),cap=f.capabilities.guests[0];
 f.site.nodes.push({node:'n2',status:'online'},{node:'n3',status:'online'});
 f.capabilities.creatable=[{siteId:'a',vmids:[200,201],nodes:['n'],storages:['fast','slow']}];
 cap.actions=[action];
 if(action==='ct-clone')cap.type=f.guest.type=f.candidate.type='lxc';
 const common={action,after:'stopped',expiresIn:60};
 const [answers,extra,confirmation,parts]={
  'migration-vm':[['n2'],{target:'n2',afterConfig:{target:'n2'}},'MIGRATION-VM a qemu/100 target=n2',{targetNode:'n2'}],
  'snapshot-create':[['before'],{},'SNAPSHOT-CREATE a qemu/100 before',{snapshotName:'before'}],
  'ct-clone':[['200','fast','new-ct'],{afterConfig:{newid:200,node:'n',storage:'fast',hostname:'new-ct'},destination:{type:'lxc',vmid:200,node:'n',storage:'fast',status:'stopped'}},'CT-CLONE a lxc/100 hostname=new-ct newid=200 node=n storage=fast',{destinationVmid:200}],
  'clone-vm':[['200','fast'],{afterConfig:{newid:200,node:'n',storage:'fast'},destination:{type:'qemu',vmid:200,node:'n',storage:'fast',status:'stopped'},virtualBytes:2147483648},'CLONE-VM a qemu/100 newid=200 node=n storage=fast',{destinationVmid:200}]
 }[action];
 Object.assign(f.candidate,common,extra,{confirmation});
 const job={actionId:'p1',siteId:'a',type:f.guest.type,vmid:100,action,snapshotName:null,destinationVmid:null,targetNode:null,networkStage:null,reconciliation:null,...parts};
 f.api.set('/api/v1/execute',()=>({...job,state:'accepted'}));
 f.api.set('/api/v1/action/status',()=>({...job,state:'succeeded'}));
 await f.run('globalThis.answers='+JSON.stringify(answers)+';globalThis.prompt=()=>answers.shift();prepare(snap.sites[0],snap.sites[0].guests[0],'+JSON.stringify(action)+')');
 assert.equal(f.byId('plan').hidden,false,'valid review must open first');
 f.byId('confirmation').value=confirmation;
 return {...f,job};
}
for(const action of ['clone-vm','ct-clone'])for(const revoked of [{nodes:['n2']},{vmids:[201]},{storages:['slow']},{}]){
 test(action+' rechecks destination '+(Object.keys(revoked)[0]||'unchanged'),async()=>{
  const f=await planFor(action);
  Object.assign(f.capabilities.creatable[0],revoked);
  await f.refresh();
  assert.equal(f.byId('plan').hidden,!!Object.keys(revoked).length);
 });
}
test('a newly classified template should invalidate a start review',async()=>{
 const f=await fixture();await f.prepare();assert.equal(f.byId('plan').hidden,false);
 f.guest.isTemplate=true;await f.refresh();
 assert.equal(f.byId('plan').hidden,true);
});
test('guest config should not show a reply from a different node',async()=>{
 const f=await fixture();
 f.api.set('/api/v1/configuration',()=>({siteId:'a',type:'qemu',vmid:100,node:'n2',name:'Moved',memory:1024,identityEvidence:'not_verified'}));
 await f.select('guest');
 assert.doesNotMatch(f.byId('inventoryRows').text,/Moved/);
});

for(const [action,invalid] of [['migration-vm',{targetNode:'n3'}],['snapshot-create',{snapshotName:'after'}],['clone-vm',{destinationVmid:201}],['ct-clone',{destinationVmid:201}]]){
 for(const stage of ['execute','action/status','missing','journal','control'])test(action+' '+stage+' must reconcile exact approved option',async()=>{
  const f=await planFor(action);
  if(stage==='journal')f.api.set('/api/v1/recent',()=>[{...f.job,...invalid,state:'succeeded'}]);
  else if(stage==='missing')f.api.set('/api/v1/action/status',()=>({...f.job,[Object.keys(invalid)[0]]:undefined,state:'succeeded'}));
  else if(stage!=='control') f.api.set('/api/v1/'+stage,()=>({...f.job,...invalid,state:stage==='execute'?'accepted':'succeeded'}));
  await f.run('execute()');
  if(stage==='journal'){
   await new Promise(resolve=>setImmediate(resolve));
   assert.doesNotMatch(f.byId('recentRows').text,/Verified complete/);
   assert.match(f.byId('recentRows').text,/Unknown outcome/);
   return;
  }
  assert.match(f.byId('actionResult').textContent,stage==='control'?/Verified complete/:/Unknown outcome/);
 });
}

test('network staging success requires the approved disconnected interface',async()=>{
 for(const change of [{bridge:'vmbr3'},{linkDown:false},{slot:'net1'},{model:'other'},null,{}]){
  const f=await fixture(),cap=f.capabilities.guests[0];
  cap.actions=['network-stage'];cap.networkBridges=['vmbr7'];
  const confirmation='NETWORK-STAGE a qemu/100 bridge=vmbr7 link_down=1 firewall=1';
  Object.assign(f.candidate,{action:'network-stage',after:'stopped',bridge:'vmbr7',afterConfig:{slot:'net0',model:'virtio',bridge:'vmbr7',linkDown:true,firewall:true},confirmation});
  const job={actionId:'p1',siteId:'a',type:'qemu',vmid:100,action:'network-stage',state:'succeeded',
   networkStage:change&&{bridge:'vmbr7',model:'virtio',slot:'net0',linkDown:true,...change}};
  f.api.set('/api/v1/execute',()=>job);
  f.api.set('/api/v1/action/status',()=>job);
  await f.run("globalThis.prompt=()=> 'vmbr7';prepare(snap.sites[0],snap.sites[0].guests[0],'network-stage')");
  assert.equal(f.byId('plan').hidden,false);
  f.byId('confirmation').value=confirmation;await f.run('execute()');
  assert.match(f.byId('actionResult').textContent,change&&!Object.keys(change).length?/Verified complete/:/Unknown outcome/);
 }
});

test('closed plans retain the submitted target only for this authenticated session',async()=>{
 const f=await planFor('clone-vm'),wrong={...f.job,destinationVmid:201,state:'succeeded'};
 f.api.set('/api/v1/action/status',()=>wrong);
 f.api.set('/api/v1/recent',()=>[wrong]);
 await f.run('execute()');await new Promise(resolve=>setImmediate(resolve));
 assert.match(f.byId('recentRows').text,/Unknown outcome/);
 f.run('clearPlan()');await f.refresh();
 assert.match(f.byId('recentRows').text,/Unknown outcome/);
 assert.doesNotMatch(f.byId('recentRows').text,/Verified complete/);
 f.api.set('/api/v1/recent',()=>[{...f.job,state:'succeeded'}]);
 await f.refresh();
 assert.match(f.byId('recentRows').text,/Verified complete/);
 f.api.set('/api/v1/session',()=>({mode:'managed',authenticated:true,csrf:'replacement'}));
 f.api.set('/api/v1/recent',()=>[wrong]);
 await f.refresh();
 assert.match(f.byId('recentRows').text,/Verified complete/,'the prior session must not retain its options');
});

test('network preview must specify the same slot and model as the receipt',async()=>{
 for(const patch of [{slot:'net1'},{model:'other'},{slot:undefined},{model:undefined}]){
  const f=await fixture(),cap=f.capabilities.guests[0];
  cap.actions=['network-stage'];cap.networkBridges=['vmbr7'];
  const confirmation='NETWORK-STAGE a qemu/100 bridge=vmbr7 link_down=1 firewall=1';
  Object.assign(f.candidate,{action:'network-stage',after:'stopped',bridge:'vmbr7',confirmation,
    afterConfig:{bridge:'vmbr7',linkDown:true,firewall:true,slot:'net0',model:'virtio',...patch}});
  await f.run("globalThis.prompt=()=> 'vmbr7';prepare(snap.sites[0],snap.sites[0].guests[0],'network-stage')");
  assert.equal(f.byId('plan').hidden,true);
  f.byId('confirmation').value=confirmation;await f.run('execute()');
  assert.equal(f.executeCalls(),0);
 }
});
for(const patch of [{name:'New VM'},{isTemplate:true}])test('reclassified guest drops late configuration and unsubmitted plan on '+Object.keys(patch)[0],async()=>{
 const f=await fixture(),hold=deferred();
 f.api.set('/api/v1/configuration',()=>hold.promise);
 await f.prepare();const pending=f.select('guest');
 f.site.guests=[{...f.guest,...patch},f.other];
 await f.refresh();
 hold.resolve({siteId:'a',type:'qemu',vmid:100,node:'n',name:'Test VM',memory:1024});
 await pending;
 assert.equal(f.byId('inventory').hidden,true);
 assert.equal(f.byId('inventoryRows').text,'');
 assert.equal(f.byId('plan').hidden,true);
});

test('maintenance ignores changes on other nodes but retires a renamed blocker',async()=>{
 const f=await fixture();
 f.guest.status='running';f.other.node='n2';
 f.api.set('/api/v1/inspect',()=>({mode:'native',siteId:'a',node:'n',dispatchAllowed:false,completeVisibility:false,blockedByVisibleActiveGuests:true,
   visibleGuestCounts:{active:1,unknown:0,stopped:0},visibleBlockers:[{type:'qemu',vmid:100,status:'running'}],checklist:['incomplete_visibility','confirm_reboot_in_native']}));
 await f.run("inspectNode(snap.sites[0],snap.sites[0].nodes[0],'maintenance')");
 f.other.name='Other';await f.refresh();
 assert.match(f.byId('inventoryRows').text,/qemu\/100/);
 f.guest.name='Replacement';await f.refresh();
 assert.equal(f.byId('inventory').hidden,true);
 assert.equal(f.byId('inventoryRows').text,'');
});
