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
  addEventListener(){} scrollIntoView(){} setAttribute(){}
  get text(){return this.textContent+this.children.map(n=>n.text).join('');}
}
function deferred(){let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};}
async function fixture(){
  const guest={type:'qemu',vmid:100,node:'n',status:'stopped',isTemplate:false,name:'Test VM'};
  const node={node:'n',status:'online'};
  const site={id:'a',label:'A',state:'fresh',guests:[guest],nodes:[node]};
  const snapshot={sites:[site],totals:{}},elements=new Map(),api=new Map();
  const byId=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);};
  api.set('/api/v1/session',()=>({mode:'managed',authenticated:false}));
  api.set('/api/v1/snapshot',()=>snapshot);
  api.set('/api/v1/actions',()=>({}));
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
  return {api,site,byId,select,refresh:()=>run('refresh()')};
}
for(const [older,failed] of [['node',false],['guest',true]]){
 test('late '+older+' '+(failed?'error':'success')+' does not overwrite the latest detail',async()=>{
   const f=await fixture(), held=deferred();
   const guest=older==='guest';
   f.api.set('/api/v1/'+(guest?'configuration':'inspect'),()=>held.promise);
   f.api.set('/api/v1/'+(guest?'inspect':'configuration'),()=>guest?{siteId:'a',node:'n',kind:'health',rows:[{marker:'CURRENT'}]}:{siteId:'a',node:'n',type:'qemu',vmid:100,name:'CURRENT'});
   const previous=f.select(older);
   await f.select(guest?'node':'guest');
   assert.match(f.byId('inventoryRows').text,/CURRENT/);
   held.resolve(failed?null:{rows:[{marker:'OLD'}]});
   await previous;
   assert.match(f.byId('inventoryRows').text,/CURRENT/);
 });
}
for(const scenario of ['stale','removed']){
 test('refresh discards '+scenario+' inspection and its delayed response',async()=>{
   const f=await fixture(), held=deferred();
   f.api.set('/api/v1/configuration',()=>held.promise);
   const request=f.select('guest');
   if(scenario==='removed')f.site.guests=[];else f.site.state='stale';
   await f.refresh();
   held.resolve({name:'OLD'});await request;
   assert.equal(f.byId('inventory').hidden,true);
   assert.equal(f.byId('inventoryRows').text,'');
 });
}
test('a narrowing snapshot revokes details before capabilities arrive',async()=>{
 const f=await fixture(),held=deferred(),actions=deferred(),seen=deferred();
 let reads=0;
 f.api.set('/api/v1/configuration',()=>{reads++;return held.promise;});
 const pending=f.select('guest');
 f.api.set('/api/v1/snapshot',()=>({sites:[{...f.site,guests:[]}],totals:{}}));
 f.api.set('/api/v1/actions',()=>{seen.resolve();return actions.promise;});
 const refresh=f.refresh();await seen.promise;
 try{
  held.resolve({name:'OLD'});await pending;await f.select('guest');
  assert.equal(reads,1);
  assert.equal(f.byId('inventory').hidden,true);
  assert.equal(f.byId('inventoryRows').text,'');
 }finally{actions.resolve({});await refresh;}
});
