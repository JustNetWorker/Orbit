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
  const candidate={planId:'p1',confirmation:'START qemu/100',siteId:'a',type:'qemu',vmid:100,node:'n',before:'stopped',after:'running',action:'start'};
  api.set('/api/v1/plan',()=>candidate);
  const job={actionId:'p1',siteId:'a',type:'qemu',vmid:100,action:'start'};
  let executeCalls=0;api.set('/api/v1/execute',()=>{executeCalls++;return {...job,state:'accepted'};});
  api.set('/api/v1/action/status',()=>({...job,state:'succeeded'}));
  return {api,site,guest,other,byId,candidate,capabilities,select,run,prepare:()=>run("prepare(snap.sites[0],snap.sites[0].guests[0],'start')"),refresh:()=>run('refresh()'),executeCalls:()=>executeCalls};
}

function removeGuest(f){f.site.guests=[f.other];f.capabilities.guests=f.capabilities.guests.filter(g=>g.vmid!==100);}
test('guest plan must echo the exact requested target and a nonempty confirmation',async()=>{
 for(const update of [{siteId:'b'},{vmid:101},{action:'shutdown'},{node:'other'},{type:'lxc'},{confirmation:' '},{planId:''}]){
  const f=await fixture();Object.assign(f.candidate,update);
  await f.prepare();assert.equal(f.byId('plan').hidden,true);
  f.byId('confirmation').value=f.candidate.confirmation;await f.run('execute()');
  assert.equal(f.executeCalls(),0);
 }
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
