'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {snapshot:fixture,capability}=require('../fleet/tests/inventory-fixture.cjs');
const web=path.resolve(__dirname,'../fleet/orbitfleet/web');
const html=fs.readFileSync(path.join(web,'index.html'),'utf8');

// The actual Fleet script renders into a small DOM stand-in. Read the actual
// HTML ids and initial select options instead of inventing new controls.
class Element {
 constructor(tag){this.tagName=tag;this.children=[];this.handlers={};this.hidden=false;this.disabled=false;this.className='';this._text='';this._value=undefined;}
 get textContent(){return this._text+this.children.map(n=>n.textContent).join('');}
 set textContent(v){this._text=String(v);this.children=[];}
 get options(){return this.children;}
 get firstChild(){return this.children[0];}
 get value(){return this.tagName==='select'?(this._value??this.firstChild?.value??''):(this._value??(this.tagName==='option'?this.textContent:''));}
 set value(v){this._value=this.tagName==='select'?(this.options.some(o=>o.value===v)?v:''):v;}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this.children=nodes;this._text='';if(this.tagName==='select')this._value=undefined;}
 addEventListener(name,fn){this.handlers[name]=fn;}
 setAttribute(){}
 focus(){}
 scrollIntoView(){}
}
function browser({clipboard,inspectReply,initialAuth=true}={}){
 const elements=new Map(),calls=[],routes={},copies=[],timeouts=[];let authenticated=initialAuth;
 for(const m of html.matchAll(/<([a-z0-9]+)\b[^>]*\bid="([^"]+)"[^>]*>/g)){const e=new Element(m[1]);e.hidden=/\bhidden\b/.test(m[0]);e.disabled=/\bdisabled\b/.test(m[0]);elements.set(m[2],e);}
 for(const m of html.matchAll(/<select\b[^>]*\bid="([^"]+)"[^>]*>(.*?)<\/select>/gs)){
  for(const opt of m[2].matchAll(/<option(?: value="([^"]*)")?>([^<]*)<\/option>/g)){
   const e=new Element('option');e.textContent=opt[2];if(opt[1]!==undefined)e.value=opt[1];
   elements.get(m[1]).append(e);
  }
 }
 const snapshot=structuredClone(fixture);
 const actions={guests:[capability('Alpha',100,['start']),capability('Beta',100,['shutdown'],'lxc'),capability('Cached',100,['start'])]};
 const ctx=vm.createContext({
  navigator:{clipboard:clipboard==='absent'?undefined:{writeText:async text=>{if(clipboard==='reject')throw Error('denied');copies.push(text);}}},
  document:{getElementById:id=>elements.get(id),documentElement:{},createElement:tag=>new Element(tag)},
  fetch:async (url,opts)=>{
   calls.push({url,method:opts.method,body:opts.body,headers:opts.headers});
   if(url==='/api/v1/logout'&&!Object.hasOwn(routes,url)){authenticated=false;return {ok:true,json:async()=>({authenticated:false})};}
   if(url==='/api/v1/inspect'&&inspectReply)return {ok:inspectReply.status===200,status:inspectReply.status,json:async()=>inspectReply.body};
   const data=Object.hasOwn(routes,url)?await routes[url]():{'/api/v1/session':{mode:'managed',authenticated,csrf:'test-csrf'},'/api/v1/snapshot':snapshot,'/api/v1/actions':actions,'/api/v1/recent':[],'/api/v1/plan':{planId:'test-plan',action:'start',type:'qemu',vmid:100,node:'Alpha-n1',confirmation:'START alpha qemu/100',before:'stopped',after:'running'}}[url];
   assert.ok(data!==undefined,'unexpected fetch: '+url);
   const status=data?.mockHttpStatus??(data===null?503:200);
   return {ok:status<300,status,json:async()=>data};
  },
  setInterval:()=>0,setTimeout:fn=>{timeouts.push(fn);return timeouts.length;},
 });
 vm.runInContext('window=globalThis;',ctx);
 for(const f of ['locale.js','fleet.js'])vm.runInContext(fs.readFileSync(path.join(web,f),'utf8'),ctx,{filename:f});
 const get=id=>elements.get(id);
 function card(name){return get('sites').children.find(e=>e.children[0].children[0].textContent===name);}
 function walk(el,match){return [ ...(match(el)?[el]:[]), ...el.children.flatMap(e=>walk(e,match)) ];}
 function rows(name){return walk(card(name),e=>e.className==='guest-row');}
 function guests(name){return rows(name).map(e=>e.children[0].children[1].textContent);}
 function change(id,value,event='change'){const e=get(id);e.value=value;return e.handlers[event]();}
 const tick=()=>new Promise(r=>setImmediate(r));
 return {get,card,guests,rows,walk,change,calls,copies,snapshot,tick,routes,timeouts};
}

test('Fleet orders guests numerically or by name without changing the source snapshot',async()=>{
 const b=browser();await b.tick();
 assert.deepEqual(b.guests('Alpha'),['QEMU 100 • Alpha-n1','QEMU 999 • Alpha-n1','QEMU 1000 • Alpha-n1']);
 b.change('sortGuests','name');
 assert.deepEqual(b.guests('Alpha'),['QEMU 1000 • Alpha-n1','QEMU 100 • Alpha-n1','QEMU 999 • Alpha-n1']);
 assert.deepEqual(b.snapshot.sites[0].guests.map(g=>g.vmid),[1000,100,999]);
});

test('Fleet composes filters locally and counts visible rows, including templates and cached guests',async()=>{
 const b=browser();await b.tick();
 const totals=b.get('metrics').textContent,requests=b.calls.length;
 assert.match(b.get('matchCount').textContent,/Matches in visible inventory: 7/);
 b.change('siteFilter','alpha');b.change('typeFilter','qemu');b.change('statusFilter','paused');b.change('search','  ZEBRA  ','input');
 assert.deepEqual(b.guests('Alpha'),['QEMU 999 • Alpha-n1']);
 assert.match(b.get('matchCount').textContent,/Matches in visible inventory: 1/);
 b.change('search','','input');b.change('statusFilter','suspended');
 assert.deepEqual(b.guests('Alpha'),['QEMU 1000 • Alpha-n1']);
 assert.equal(b.get('metrics').textContent,totals);
 assert.equal(b.calls.length,requests);
 b.change('sortGuests','name');b.get('refresh').handlers.click();await b.tick();
 assert.equal(b.get('statusFilter').value,'suspended');
 assert.equal(b.get('sortGuests').value,'name');
 b.get('clearFilters').handlers.click();
 assert.deepEqual(['search','siteFilter','typeFilter','statusFilter'].map(id=>b.get(id).value),['','','','']);
 assert.equal(b.get('sortGuests').value,'name');
 assert.match(b.get('matchCount').textContent,/Matches in visible inventory: 7/);
});

test('Fleet distinguishes no matches, missing data, partial visibility and stale snapshots',async()=>{
 const b=browser();await b.tick();
 b.change('search','no-match','input');
 assert.match(b.get('matchCount').textContent,/Matches in visible inventory: 0/);
 assert.equal(b.get('sites').children.length,7);
 assert.match(b.card('Alpha').textContent,/No matches/);
 assert.match(b.card('Cached').textContent,/Last known inventory/);
 assert.match(b.card('Cached empty').textContent,/No guests were visible in the last snapshot/);
 assert.match(b.card('Empty').textContent,/No guests visible to this token/);
 assert.match(b.card('Unavailable').textContent,/Current inventory unavailable/);
 assert.match(b.card('Loading').textContent,/Inventory not yet received/);
 b.get('clearFilters').handlers.click();b.get('lang').handlers.click();await b.tick();
 assert.match(b.get('matchCount').textContent,/Совпадений среди видимых: 7/);
 assert.match(b.card('Cached').textContent,/Последний известный снимок/);
 assert.equal(b.get('statusFilter').options.find(o=>o.value==='paused').textContent,'На паузе');
});

test('Fleet sorted rows preserve compound action identity and never enable stale caps',async()=>{
 const b=browser();await b.tick();
 b.change('sortGuests','name');b.change('search','100','input');
 const buttons=name=>b.rows(name).flatMap(e=>b.walk(e,n=>n.tagName==='button'));
 assert.equal(buttons('Cached').length,0);
 assert.equal(buttons('Beta').filter(e=>e.textContent==='Start').length,0);
 const start=buttons('Alpha').filter(e=>e.textContent==='Start');
 assert.equal(start.length,1);
 await start[0].handlers.click();
 const writes=b.calls.filter(c=>c.method==='POST');
 assert.equal(writes.length,1);
 assert.equal(writes[0].url,'/api/v1/plan');
 assert.deepEqual(JSON.parse(writes[0].body),{siteId:'alpha',type:'qemu',vmid:100,action:'start'});
});

test('failed collector refresh cannot leave a searchable inventory marked fresh',async()=>{
 const b=browser();await b.tick();
 b.change('siteFilter','alpha');
 assert.match(b.card('Alpha').textContent,/Fresh/);
 assert.equal(b.rows('Alpha').length,3);
 b.routes['/api/v1/snapshot']=()=>null;
 await b.get('refresh').handlers.click();
 assert.match(b.get('notice').textContent,/unavailable/i);
 b.change('sortGuests','name');
 assert.doesNotMatch(b.card('Alpha').textContent,/Fresh/);
 assert.match(b.card('Alpha').textContent,/Current inventory unavailable/);
 assert.equal(b.rows('Alpha').length,0);
 assert.equal(b.get('siteFilter').value,'alpha');
 assert.doesNotMatch(b.get('metrics').textContent,/3 \/ 7|4 \/ 7/);
 delete b.routes['/api/v1/snapshot'];
 await b.get('refresh').handlers.click();
 assert.match(b.card('Alpha').textContent,/Fresh/);
 assert.equal(b.rows('Alpha').length,3);
 assert.equal(b.get('sortGuests').value,'name');
 assert.equal(b.get('siteFilter').value,'alpha');
});

test('sorting during a pending capability refresh cannot mix snapshots and controls',async()=>{
 const b=browser();await b.tick();
 const previousRows=b.guests('Alpha'),fresh=structuredClone(b.snapshot);
 fresh.sites[0].guests=[{...fresh.sites[0].guests[0],vmid:100,name:'New guest',status:'stopped'}];
 let unblock,ready;
 const held=new Promise(resolve=>unblock=resolve);
 const waiting=new Promise(resolve=>ready=resolve);
 b.routes['/api/v1/snapshot']=()=>fresh;
 b.routes['/api/v1/actions']=()=>{ready();return held;};
 const refresh=b.get('refresh').handlers.click();
 await waiting;
 try {
  b.change('sortGuests','name');
  assert.equal(b.guests('Alpha').length,previousRows.length,'partial result must not become the selectable inventory');
  assert.doesNotMatch(b.card('Alpha').textContent,/New guest/);
 } finally {
  unblock({guests:[]});await refresh;
 }
 assert.equal(b.guests('Alpha').length,1);
 assert.match(b.card('Alpha').textContent,/New guest/);
 assert.equal(b.rows('Alpha').flatMap(e=>b.walk(e,n=>n.tagName==='button')).filter(e=>e.textContent==='Start').length,0);
});

test('malformed refresh does not keep partial rows or break the next valid refresh',async()=>{
 const b=browser();await b.tick();
 b.change('siteFilter','alpha');
 b.routes['/api/v1/snapshot']=()=>({...b.snapshot,sites:{message:'unavailable'}});
 await b.get('refresh').handlers.click();
 assert.match(b.get('notice').textContent,/unavailable/i);
 assert.match(b.card('Alpha').textContent,/Current inventory unavailable/);
 assert.equal(b.rows('Alpha').length,0);
 delete b.routes['/api/v1/snapshot'];
 await b.get('refresh').handlers.click();
 assert.equal(b.rows('Alpha').length,3);
 assert.match(b.card('Alpha').textContent,/Fresh/);
});

test('Fleet prepares an allowlisted snapshot report locally only after a click',async()=>{
 const b=browser();await b.tick();
 Object.assign(b.snapshot,{secret:'PRIVATETOKEN-TEST',url:'https://confidential.invalid',session:'private-session'});
 Object.assign(b.snapshot.sites[0],{id:'secret-site-id',label:'Private Host',reason:'credential error details'});
 Object.assign(b.snapshot.sites[0].guests[0],{name:'Private VM',vmid:123456,token:'sensitive-token'});
 Object.assign(b.snapshot.totals,{cpuFraction:0,cpuContributingNodes:1,onlineNodes:2,visibleNodes:2,secret:'private-extra'});
 const expected={
  format:'orbit-fleet-summary',schema:1,snapshotSchema:1,mode:'live',snapshotGeneratedAt:'2000-01-01T12:00:00Z',
  visibility:'token-visible-not-proven-complete',completeVisibilityConfirmed:false,aggregateScope:'fresh-sites-only',
  sites:{configured:7,fresh:3,stale:2,unavailable:1,loading:1},
  guests:{visible:4,running:1,templates:1,unknownTemplates:1},
  nodes:{visible:2,online:2},cpu:{fraction:0,contributingNodes:1},memory:{fraction:null,contributingNodes:0}
 };
 assert.ok(b.get('reportPanel'),'report preview panel exists');
 assert.equal(b.get('reportPanel').hidden,true);
 assert.deepEqual(b.copies,[]);
 const before=b.calls.length;
 b.get('previewReport').handlers.click();
 assert.equal(b.get('reportPanel').hidden,false);
 const text=b.get('reportText').value;
 assert.deepEqual(JSON.parse(text),expected);
 assert.equal(b.calls.length,before);
 assert.deepEqual(b.copies,[]);
 for(const secret of ['confidential.invalid','PRIVATETOKEN-TEST','Private Host','Private VM','123456','private-extra','secret-site-id','credential error details'])assert.ok(!text.includes(secret));
 // Filter and new snapshots do not change the preview that the user approved.
 b.change('search','nothing','input');b.snapshot.totals.cpuFraction=.75;b.get('refresh').handlers.click();await b.tick();
 assert.equal(b.get('reportText').value,text);
 await b.get('copyReport').handlers.click();
 assert.deepEqual(b.copies,[text]);
 assert.match(b.get('reportResult').textContent,/Copied/);
 b.get('closeReport').handlers.click();assert.equal(b.get('reportPanel').hidden,true);assert.equal(b.get('reportText').value,'');
});

test('Fleet report keeps invalid measurements unknown and explicitly identifies demo data',async()=>{
 const b=browser();await b.tick();
 Object.assign(b.snapshot,{mode:'demo',generatedAt:'http://private.invalid',schema:'unsafe'});
 Object.assign(b.snapshot.totals,{visibleGuests:'private',runningGuests:-1,cpuFraction:NaN,memoryFraction:1.2,cpuContributingNodes:'unknown'});
 b.get('previewReport').handlers.click();
 const result=JSON.parse(b.get('reportText').value);
 assert.equal(result.mode,'demo');assert.equal(result.snapshotGeneratedAt,null);assert.equal(result.snapshotSchema,null);
 assert.equal(result.guests.visible,null);assert.equal(result.guests.running,null);
 assert.equal(result.cpu.fraction,null);assert.equal(result.memory.fraction,null);assert.equal(result.cpu.contributingNodes,null);
 assert.equal(result.completeVisibilityConfirmed,false);
 assert.equal(result.sites.stale,2);
});

test('Fleet failed clipboard operation stays local and logout revokes report access',async()=>{
 for(const clipboard of ['absent','reject']){
  const b=browser({clipboard});await b.tick();b.get('previewReport').handlers.click();
  const before=b.calls.length;await b.get('copyReport').handlers.click();
  assert.match(b.get('reportResult').textContent,/Copy unavailable/);
  assert.deepEqual(b.copies,[]);assert.equal(b.calls.length,before);
  assert.ok(b.get('reportText').value);
  b.get('lang').handlers.click();await b.tick();
  assert.equal(b.get('copyReport').textContent,'Копировать JSON');
  await b.get('copyReport').handlers.click();
  assert.match(b.get('reportResult').textContent,/Копирование недоступно/);
  await b.get('logout').handlers.click();
  assert.equal(b.get('reportPanel').hidden,true);assert.equal(b.get('reportText').value,'');assert.equal(b.get('previewReport').disabled,true);
  b.get('previewReport').handlers.click();assert.equal(b.get('reportPanel').hidden,true);
 }
});

async function storage(b){
 await b.tick();
 b.snapshot.sites[0].nodes.push({siteId:'alpha',node:'Alpha-n1',status:'online',cpuFraction:null,cpuThreads:null,memBytes:null,maxMemBytes:null});
 b.get('refresh').handlers.click();await b.tick();
 const card=b.card('Alpha'),select=b.walk(card,x=>x.tagName==='select')[0];
 select.value='storage';
 const inspect=b.walk(card,x=>x.tagName==='button'&&x.textContent==='Inspect')[0];
 await inspect.handlers.click();
 return b.get('inventoryRows').textContent;
}

test('Storage view reports backup content support, not archive or restore evidence',async()=>{
 const b=browser({inspectReply:{status:200,body:{siteId:'alpha',node:'Alpha-n1',kind:'storage',rows:[
  {storage:'archive-target',active:true,enabled:true,content:['backup','iso']},
  {storage:'inactive-target',active:false,enabled:true,content:['backup']},
  {storage:'unknown-target',active:true,enabled:false,content:['backup']},
  {storage:'images',active:true,enabled:true,content:['images']}
 ]}}});
 const text=await storage(b);
 assert.match(text,/Active storage reports backup content support/);
 assert.equal((text.match(/Backup content reported; availability not confirmed/g)||[]).length,2);
 assert.match(text,/Archive presence, integrity and restore tests were not checked/);
 assert.deepEqual(b.calls.filter(c=>c.method==='POST').map(c=>c.url),['/api/v1/inspect']);
});

test('Storage view distinguishes absent visibility from a permission denial',async()=>{
 for(const reply of [{status:403,body:{error:'forbidden'}},{status:409,body:{error:'forbidden'}},{status:200,body:{rows:[]}}]){
  const b=browser({inspectReply:reply});
  const text=await storage(b);
  assert.match(text,reply.status===200?/No storage visible/:/Storage access denied/);
  assert.match(text,/Archive presence, integrity and restore tests were not checked/);
  assert.doesNotMatch(text,/No backups|forbidden/);
 }
});

async function openStartPlan(b){
 const button=b.rows('Alpha').flatMap(e=>b.walk(e,n=>n.tagName==='button')).find(e=>e.textContent==='Start');
 await button.handlers.click();
 assert.equal(b.get('plan').hidden,false);
 b.get('confirmation').value='START alpha qemu/100';
}
for(const httpStatus of [503,401]){
 test('refresh '+httpStatus+' invalidates an unsubmitted confirmation',async()=>{
  const b=browser();await b.tick();await openStartPlan(b);
  b.routes['/api/v1/snapshot']=()=>({mockHttpStatus:httpStatus});
  await b.get('refresh').handlers.click();
  assert.equal(b.get('plan').hidden,true);
  assert.equal(b.get('confirmation').value,'');
  if(httpStatus===401){
   assert.equal(b.get('content').hidden,true);
   assert.equal(b.get('login').hidden,false);
  }
  assert.equal(b.calls.filter(c=>c.url==='/api/v1/execute').length,0);
 });
}
test('a refresh failure preserves the accepted action readback',async()=>{
 const b=browser();await b.tick();await openStartPlan(b);
 b.routes['/api/v1/execute']=()=>({actionId:'fixture-job',state:'accepted'});
 b.routes['/api/v1/action/status']=()=>({actionId:'fixture-job',state:'running'});
 await b.get('execute').handlers.click();await b.tick();
 assert.equal(b.timeouts.length,1);
 b.routes['/api/v1/snapshot']=()=>null;
 await b.get('refresh').handlers.click();
 assert.equal(b.get('plan').hidden,false);
 assert.equal(b.get('execute').hidden,true);
 b.routes['/api/v1/action/status']=()=>({actionId:'fixture-job',state:'succeeded'});
 await b.timeouts.shift()();
 assert.equal(b.get('actionResult').textContent,'Verified complete');
 assert.equal(b.calls.filter(c=>c.url==='/api/v1/execute').length,1);
});
test('a refresh failure does not erase the unknown outcome of a submitted request',async()=>{
 const b=browser();await b.tick();await openStartPlan(b);
 b.routes['/api/v1/execute']=()=>null;
 b.routes['/api/v1/snapshot']=()=>null;
 await b.get('execute').handlers.click();await b.tick();
 assert.equal(b.get('plan').hidden,false);
 assert.equal(b.get('execute').hidden,true);
 assert.match(b.get('actionResult').textContent,/Unknown outcome/);
 assert.equal(b.calls.filter(c=>c.url==='/api/v1/execute').length,1);
});
test('a 401 hides the accepted action; its owner journal readback is available after login',async()=>{
 const b=browser();await b.tick();await openStartPlan(b);
 const job={actionId:'fixture-job',state:'running',siteId:'alpha',type:'qemu',vmid:100,action:'start'};
 b.routes['/api/v1/execute']=()=>({...job,state:'accepted'});
 b.routes['/api/v1/action/status']=()=>job;
 b.routes['/api/v1/recent']=()=>[job];
 await b.get('execute').handlers.click();await b.tick();
 b.routes['/api/v1/snapshot']=()=>({mockHttpStatus:401});
 await b.get('refresh').handlers.click();
 assert.equal(b.get('content').hidden,true);
 assert.equal(b.get('plan').hidden,true);
 assert.equal(b.get('login').hidden,false);
 delete b.routes['/api/v1/snapshot'];
 b.routes['/api/v1/login']=()=>({authenticated:true});
 await b.get('loginForm').handlers.submit({preventDefault(){}});
 const check=b.walk(b.get('recentRows'),n=>n.tagName==='button').find(e=>e.textContent==='Check task');
 assert.ok(check,'the accepted task is available from the persisted journal');
 b.routes['/api/v1/action/status']=()=>{job.state='succeeded';return job;};
 await check.handlers.click();
 assert.match(b.get('recentRows').textContent,/Verified complete/);
 assert.equal(b.calls.filter(c=>c.url==='/api/v1/execute').length,1);
});
test('a late plan response cannot reopen confirmation after a failed refresh',async()=>{
 const b=browser();await b.tick();
 let ready,finish;
 const waiting=new Promise(resolve=>ready=resolve);
 const response=new Promise(resolve=>finish=resolve);
 b.routes['/api/v1/plan']=()=>{ready();return response;};
 const button=b.rows('Alpha').flatMap(e=>b.walk(e,n=>n.tagName==='button')).find(e=>e.textContent==='Start');
 const preparing=button.handlers.click();
 await waiting;
 b.routes['/api/v1/snapshot']=()=>null;
 await b.get('refresh').handlers.click();
 finish({planId:'late-plan',action:'start',type:'qemu',vmid:100,node:'Alpha-n1',confirmation:'START alpha qemu/100',before:'stopped',after:'running'});
 await preparing;
 assert.equal(b.get('plan').hidden,true);
 assert.equal(b.calls.filter(c=>c.url==='/api/v1/execute').length,0);
});

test('empty authorized view is not represented as a proven empty Proxmox',async()=>{
 const b=browser();await b.tick();
 const empty={schema:1,mode:'live',generatedAt:'2000-01-01T12:00:00Z',sites:[
  {id:'alpha',label:'Alpha',state:'fresh',observedAt:'2000-01-01T12:00:00Z',nodes:[],guests:[]}
 ],totals:{configuredSites:1,freshSites:1,visibleNodes:0,onlineNodes:0,visibleGuests:0,runningGuests:0,cpuFraction:null,memoryFraction:null,cpuContributingNodes:0,memoryContributingNodes:0}};
 b.routes['/api/v1/snapshot']=()=>empty;
 b.routes['/api/v1/actions']=()=>({guests:[],creatable:[],ctCreatable:[]});
 await b.get('refresh').handlers.click();
 assert.match(b.card('Alpha').textContent,/No guests visible to this token/);
 assert.equal(b.rows('Alpha').length,0);
 assert.equal(b.get('createPanel').hidden,true);
 assert.match(b.get('metrics').textContent,/—/);
 b.get('previewReport').handlers.click();
 const report=JSON.parse(b.get('reportText').value);
 assert.equal(report.guests.visible,0);
 assert.equal(report.nodes.visible,0);
 assert.equal(report.cpu.fraction,null);
 assert.equal(report.memory.fraction,null);
 assert.equal(report.completeVisibilityConfirmed,false);
 assert.equal(b.calls.filter(c=>c.method==='POST').length,0);
});
for(const [reason,rule] of [
 ['auth',/Authentication rejected/],
 ['forbidden',/Permission denied/],
 ['tls',/TLS verification failed/]
]){
 test('refresh removes previously visible guest controls after '+reason+' for one site',async()=>{
  const b=browser();await b.tick();
  assert.ok(b.rows('Alpha').length);
  assert.ok(b.rows('Beta').length);
  const revoked=structuredClone(b.snapshot);
  Object.assign(revoked.sites[0],{state:'unavailable',reason,nodes:[],guests:[]});
  Object.assign(revoked.totals,{freshSites:2,unavailableSites:2,visibleGuests:1,runningGuests:1});
  b.routes['/api/v1/snapshot']=()=>revoked;
  await b.get('refresh').handlers.click();
  const alpha=b.card('Alpha');
  assert.match(alpha.textContent,/Current inventory unavailable/);
  assert.match(alpha.textContent,rule);
  assert.equal(b.rows('Alpha').length,0);
  assert.ok(b.rows('Beta').length);
  b.change('search','Original','input');
  assert.match(b.get('matchCount').textContent,/Matches in visible inventory: 0/);
  assert.equal(b.calls.filter(c=>c.method==='POST').length,0);
 });
}
test('logged-out and denied login views do not request inventory, then owner can sign in',async()=>{
 const b=browser({initialAuth:false});await b.tick();
 assert.equal(b.get('login').hidden,false);
 assert.equal(b.get('content').hidden,true);
 assert.deepEqual(b.calls.map(c=>c.url),['/api/v1/session']);
 b.routes['/api/v1/login']=()=>({mockHttpStatus:401});
 b.get('password').value='fixture-invalid-passphrase';
 await b.get('loginForm').handlers.submit({preventDefault(){}});
 assert.equal(b.get('password').value,'');
 assert.equal(b.get('content').hidden,true);
 assert.equal(b.get('login').hidden,false);
 assert.deepEqual(b.calls.map(c=>c.url),['/api/v1/session','/api/v1/login']);
 b.routes['/api/v1/login']=()=>({authenticated:true});
 b.routes['/api/v1/session']=()=>({mode:'managed',authenticated:true,csrf:'test-csrf'});
 b.get('password').value='fixture-owner-passphrase';
 await b.get('loginForm').handlers.submit({preventDefault(){}});
 assert.equal(b.get('password').value,'');
 assert.equal(b.get('login').hidden,true);
 assert.equal(b.get('content').hidden,false);
 assert.equal(b.calls.filter(c=>c.url==='/api/v1/snapshot').length,1);
 assert.ok(b.rows('Alpha').length);
 assert.equal(b.calls.filter(c=>c.url==='/api/v1/execute').length,0);
});

test('QEMU configuration displays memory in MiB and honestly flags incomplete identity',async()=>{
 const b=browser();await b.tick();
 b.routes['/api/v1/configuration']=()=>({siteId:'alpha',type:'qemu',vmid:100,node:'Alpha-n1',name:'Fixture',cores:1,memory:1024,identityEvidence:'incomplete'});
 const button=b.rows('Alpha').flatMap(e=>b.walk(e,n=>n.tagName==='button')).find(e=>e.textContent==='Read guest configuration');
 await button.handlers.click();
 const text=b.get('inventoryRows').textContent;
 assert.match(text,/RAM MiB1024/);
 assert.match(text,/Required guest identity evidence is incomplete/);
 assert.doesNotMatch(text,/identityEvidence|\bincomplete\b.*\bverified\b.*\bcomplete\b/);
 assert.deepEqual(b.calls.filter(c=>c.method==='POST').map(c=>c.url),['/api/v1/configuration']);
});

test('native readback identity fields do not imply management validation',async()=>{
 const b=browser();await b.tick();
 b.routes['/api/v1/configuration']=()=>({memory:128,cores:1,identityEvidence:'not_verified'});
 const button=b.rows('Alpha').flatMap(e=>b.walk(e,n=>n.tagName==='button')).find(e=>e.textContent==='Read guest configuration');
 await button.handlers.click();
 assert.match(b.get('inventoryRows').textContent,/Direct management has not been verified/);
 assert.doesNotMatch(b.get('inventoryRows').textContent,/identityEvidence/);
});

test('missing identity refusal explains why a plan cannot be prepared',async()=>{
 const b=browser();await b.tick();
 b.routes['/api/v1/plan']=()=>({mockHttpStatus:409,error:'identity'});
 const button=b.rows('Alpha').flatMap(e=>b.walk(e,n=>n.tagName==='button')).find(e=>e.textContent==='Start');
 await button.handlers.click();
 assert.equal(b.get('plan').hidden,true);
 assert.match(b.get('notice').textContent,/Required guest identity evidence is incomplete/);
 assert.equal(b.calls.filter(c=>c.url==='/api/v1/execute').length,0);
});

test('site comparison uses unfiltered ACL-visible counts, distinguishing templates and unknown classification',async()=>{
 const b=browser();await b.tick();
 b.snapshot.sites[1].nodes=[{node:'one',status:'online'},{node:'two',status:'offline'}];
 b.get('siteComparison').open=true;b.get('siteComparison').handlers.toggle();
 const rows=b.get('comparisonRows').children;
 function row(label){return rows.find(r=>b.walk(r,e=>e.tagName==='h3'&&e.textContent===label).length);}
 function numbers(label){return b.walk(row(label),e=>e.tagName==='dd').map(e=>e.textContent);}
 const requests=b.calls.length;
 assert.deepEqual(numbers('Beta'),['1 / 2','1 / 1','1','1']);
 assert.deepEqual(numbers('Alpha'),['0 / 0','0 / 3','0','0']);
 assert.deepEqual(numbers('Cached'),['0 / 0','0 / 1','0','0']);
 assert.match(row('Cached').textContent,/Last known \/ outdated/);
 assert.match(row('Cached').textContent,/2000-01-01T12:00:00Z/);
 assert.deepEqual(numbers('Unavailable'),['—','—','—','—']);
 assert.deepEqual(numbers('Loading'),['—','—','—','—']);
 assert.deepEqual(numbers('Empty'),['0 / 0','0 / 0','0','0']);
 b.change('siteFilter','alpha');b.change('search','nothing','input');
 assert.equal(b.get('comparisonRows').children.length,7);
 assert.deepEqual(numbers('Beta'),['1 / 2','1 / 1','1','1']);
 assert.equal(b.calls.length,requests);
});

test('open comparison tracks freshness loss, clears private rows on auth loss and never misreports missing arrays as zero',async()=>{
 const b=browser();await b.tick();
 b.get('siteComparison').open=true;b.get('siteComparison').handlers.toggle();
 function firstNumbers(){return b.walk(b.get('comparisonRows').children[0],e=>e.tagName==='dd').map(e=>e.textContent);}
 b.routes['/api/v1/snapshot']=()=>({sites:[{id:'a',label:'Partial',state:'fresh',nodes:null,guests:null}],totals:{}});
 await b.get('refresh').handlers.click();
 assert.deepEqual(firstNumbers(),['—','—','—','—']);
 b.routes['/api/v1/snapshot']=()=>null;
 await b.get('refresh').handlers.click();
 assert.match(b.get('comparisonRows').textContent,/Unavailable/);
 assert.deepEqual(firstNumbers(),['—','—','—','—']);
 b.routes['/api/v1/snapshot']=()=>({mockHttpStatus:401});
 await b.get('refresh').handlers.click();
 assert.equal(b.get('comparisonRows').textContent,'');
});

test('tab-only bookmark recalls query, site, type, status and sort without fetching or changing totals',async()=>{
 const b=browser();await b.tick();
 assert.ok(b.get('saveGuestView'),'guest view can be saved');
 const requests=b.calls.length,totals=b.get('metrics').textContent;
 b.change('siteFilter','alpha');b.change('search','Zebra','input');b.change('statusFilter','paused');b.change('typeFilter','qemu');b.change('sortGuests','name');
 b.get('saveGuestView').handlers.click();
 assert.match(b.get('savedViewDescription').textContent,/Alpha/);
 assert.match(b.get('savedViewDescription').textContent,/Zebra/);
 b.get('clearFilters').handlers.click();b.change('sortGuests','vmid');
 b.get('restoreGuestView').handlers.click();
 assert.deepEqual(['siteFilter','search','typeFilter','statusFilter','sortGuests'].map(id=>b.get(id).value),['alpha','Zebra','qemu','paused','name']);
 assert.deepEqual(b.guests('Alpha'),['QEMU 999 • Alpha-n1']);
 assert.equal(b.get('metrics').textContent,totals);
 assert.equal(b.calls.length,requests);
 b.change('siteFilter','beta');b.get('saveGuestView').handlers.click();b.change('siteFilter','alpha');
 b.get('restoreGuestView').handlers.click();assert.equal(b.get('siteFilter').value,'beta');
 b.get('forgetGuestView').handlers.click();assert.equal(b.get('restoreGuestView').disabled,true);
 assert.doesNotMatch(b.get('savedViewDescription').textContent,/Zebra|Beta/);
 assert.equal(b.get('siteFilter').value,'beta','forgetting must not change active controls');
});

test('removed bookmarked site cannot be silently restored as all sites or another site',async()=>{
 const b=browser();await b.tick();
 assert.ok(b.get('saveGuestView'),'guest view can be saved');
 b.change('siteFilter','alpha');b.change('search','private fixture needle','input');b.get('saveGuestView').handlers.click();
 b.get('clearFilters').handlers.click();b.change('siteFilter','beta');
 const revoked=structuredClone(b.snapshot);revoked.sites=revoked.sites.filter(s=>s.id!=='alpha');
 b.routes['/api/v1/snapshot']=()=>revoked;
 await b.get('refresh').handlers.click();
 b.get('restoreGuestView').handlers.click();
 assert.equal(b.get('siteFilter').value,'beta');assert.equal(b.get('search').value,'');
 assert.equal(b.get('restoreGuestView').disabled,true);
 assert.match(b.get('savedViewFeedback').textContent,/site is no longer listed/i);
 assert.doesNotMatch(b.get('savedViewDescription').textContent,/private fixture needle|Alpha/);
});

for(const lost of ['logout','expired','anonymous','mode change']){
 test('bookmark and private filter text are cleared on '+lost,async()=>{
  const b=browser();await b.tick();
  assert.ok(b.get('saveGuestView'),'guest view can be saved');
  b.change('siteFilter','alpha');b.change('search','private fixture needle','input');b.get('saveGuestView').handlers.click();
  if(lost==='logout')await b.get('logout').handlers.click();
  else{
   if(lost==='expired')b.routes['/api/v1/snapshot']=()=>({mockHttpStatus:401});
   else b.routes['/api/v1/session']=()=>({mode:lost==='anonymous'?'managed':'demo',authenticated:lost!=='anonymous'});
   await b.get('refresh').handlers.click();
  }
  assert.equal(b.get('restoreGuestView').disabled,true);
  assert.equal(b.get('search').value,'');
  assert.equal(b.get('siteFilter').value,'');
  assert.doesNotMatch(b.get('savedViewDescription').textContent,/private fixture needle|Alpha/);
 });
}

test('removing the site of an active saved view never widens the guest list during refresh',async()=>{
 const b=browser();await b.tick();
 b.change('siteFilter','alpha');b.get('saveGuestView').handlers.click();
 const revoked=structuredClone(b.snapshot);revoked.sites=revoked.sites.filter(s=>s.id!=='alpha');
 b.routes['/api/v1/snapshot']=()=>revoked;
 await b.get('refresh').handlers.click();
 assert.equal(b.get('sites').children.length,0,'removal is not consent to switch from one site to all sites');
 assert.match(b.get('siteFilter').textContent,/Selected site no longer listed/);
 assert.equal(b.get('saveGuestView').disabled,true);
 assert.equal(b.get('restoreGuestView').disabled,true);
 b.get('clearFilters').handlers.click();
 assert.equal(b.get('sites').children.length,6);
 assert.equal(b.get('saveGuestView').disabled,false);
});

function heldReply(){
 let entered,release;const waiting=new Promise(resolve=>entered=resolve),reply=new Promise(resolve=>release=resolve);
 return {waiting,release,route:()=>{entered();return reply;}};
}
function assertConcealed(b){
 assert.equal(b.get('content').hidden,true,'private content must be concealed');
 assert.equal(b.get('logout').hidden,true);
 for(const id of ['sites','metrics','comparisonRows','inventoryRows','inventoryDetail','recentRows','handoffDetail','handoffGuest','handoffSite','siteFilter','createSite','createNode','createStorage','createId','createTemplate','planDetail','confirmationText','actionResult'])
  assert.equal(b.get(id).textContent,'','old session content in '+id);
 assert.equal(b.get('previewReport').disabled,true);
 assert.equal(b.get('reportPanel').hidden,true);
 assert.equal(b.get('reportText').value,'');
 assert.equal(b.get('inventory').hidden,true);
 assert.equal(b.get('plan').hidden,true);
 assert.equal(b.get('confirmation').value,'');
 assert.equal(b.get('search').value,'');
 assert.equal(b.get('restoreGuestView').disabled,true);
}

test('logout immediately conceals private content and rejects delayed inventory and details even after new login',async()=>{
 const b=browser();await b.tick();
 b.routes['/api/v1/actions']=()=>({guests:[capability('Alpha',100,['start'])],
  creatable:[{siteId:'alpha',nodes:['Alpha-n1'],storages:['private-store'],vmids:[10000]}]});
 b.routes['/api/v1/recent']=()=>[{siteId:'alpha',type:'qemu',vmid:100,state:'running',action:'start',actionId:'private-old-id'}];
 await b.get('refresh').handlers.click();
 b.get('createName').value='private-create-name';
 await openStartPlan(b);
 b.get('previewReport').handlers.click();
 b.get('siteComparison').open=true;b.get('siteComparison').handlers.toggle();
 b.change('search','Original','input');b.change('siteFilter','alpha');b.get('saveGuestView').handlers.click();
 const oldConfig=heldReply(),oldHandoff=heldReply(),oldRecent=heldReply(),logout=heldReply();
 b.routes['/api/v1/configuration']=oldConfig.route;b.routes['/api/v1/handoff']=oldHandoff.route;
 const config=b.rows('Alpha').flatMap(e=>b.walk(e,n=>n.tagName==='button')).find(e=>e.textContent==='Read guest configuration');
 const configPromise=config.handlers.click();await oldConfig.waiting;
 const handoff=b.walk(b.get('supportItems'),e=>e.tagName==='button')[0].handlers.click();await oldHandoff.waiting;
 b.routes['/api/v1/recent']=oldRecent.route;
 const stale=b.get('refresh').handlers.click();await oldRecent.waiting;
 b.routes['/api/v1/logout']=logout.route;
 const signingOut=b.get('logout').handlers.click();await logout.waiting;
 assertConcealed(b);
 assert.equal(b.get('createName').value,'');
 assert.equal(b.get('loginButton').disabled,true,'cannot race a pending Set-Cookie with login');
 assert.equal(b.calls.find(c=>c.url==='/api/v1/logout').headers['X-Orbit-CSRF'],'test-csrf');
 await b.get('loginForm').handlers.submit({preventDefault(){}});
 await b.get('refresh').handlers.click();
 assert.equal(b.calls.filter(c=>c.url==='/api/v1/login').length,0);
 logout.release({authenticated:false});await signingOut;
 assertConcealed(b);
 assert.equal(b.get('login').hidden,false);
 // Reauthentication must be independent of the refresh still waiting for its old /recent.
 const fresh=structuredClone(b.snapshot);
 fresh.sites=[{id:'new',label:'New site',state:'fresh',guests:[],nodes:[]}];
 fresh.totals.visibleGuests=42;
 b.routes['/api/v1/session']=()=>({mode:'managed',authenticated:true,csrf:'replacement-csrf'});
 b.routes['/api/v1/login']=()=>({authenticated:true});
 b.routes['/api/v1/snapshot']=()=>fresh;
 b.routes['/api/v1/actions']=()=>({guests:[]});
 b.routes['/api/v1/recent']=()=>[];
 b.get('password').value='replacement-fixture-secret';
 await b.get('loginForm').handlers.submit({preventDefault(){}});
 assert.equal(b.get('content').hidden,false);
 assert.equal(b.get('sites').children.length,1);
 assert.ok(b.card('New site'));
 assert.equal(b.get('previewReport').disabled,false);
 oldRecent.release([{siteId:'alpha',type:'qemu',vmid:100,state:'running',action:'start',actionId:'private-old-id'}]);
 oldConfig.release({name:'OLD_PRIVATE_CONFIG'});
 oldHandoff.release({checklist:{en:['OLD_PRIVATE_HANDOFF']}});
 await Promise.all([stale,configPromise,handoff]);
 assert.ok(b.card('New site'));
 assert.doesNotMatch(b.get('sites').textContent,/Alpha|Original/);
 assert.equal(b.get('recentRows').textContent,'');
 assert.equal(b.get('inventoryRows').textContent,'');
 assert.equal(b.get('handoffDetail').textContent,'');
 assert.equal(b.get('search').value,'');
 assert.equal(b.get('restoreGuestView').disabled,true);
 assert.equal(b.get('plan').hidden,true);
 assert.equal(b.get('createPanel').hidden,true);
 b.get('previewReport').handlers.click();
 assert.equal(JSON.parse(b.get('reportText').value).guests.visible,42);
 assert.equal(b.calls.filter(c=>c.url==='/api/v1/execute').length,0);
});

for (const stage of ['session','snapshot','actions','recent']){
 test('an obsolete '+stage+' refresh cannot continue requests or publish after logout',async()=>{
  const b=browser();await b.tick();
  const hold=heldReply();b.routes['/api/v1/'+stage]=hold.route;
  const refresh=b.get('refresh').handlers.click();await hold.waiting;
  await b.get('logout').handlers.click();
  const before=b.calls.length;
  hold.release(({session:{mode:'managed',authenticated:true,csrf:'old'},snapshot:b.snapshot,actions:{guests:[]},recent:[]})[stage]);
  await refresh;
  assert.equal(b.calls.length,before,'obsolete refresh must not issue next stage');
  assertConcealed(b);
 });
}

test('failed logout stays locally concealed and cannot be undone by manual or periodic refresh',async()=>{
 const b=browser();await b.tick();
 b.routes['/api/v1/logout']=()=>null;
 await b.get('logout').handlers.click();
 assertConcealed(b);
 assert.match(b.get('notice').textContent,/Logout could not be verified/);
 const calls=b.calls.length;
 await b.get('refresh').handlers.click();
 assert.equal(b.calls.length,calls);
 assertConcealed(b);
 b.routes['/api/v1/login']=()=>({authenticated:true});
 await b.get('loginForm').handlers.submit({preventDefault(){}});
 assert.equal(b.get('content').hidden,false);
 assert.equal(b.get('previewReport').disabled,false);
});

test('obsolete refresh error and in-flight action response cannot overwrite a new auth epoch',async()=>{
 const b=browser();await b.tick();await openStartPlan(b);
 const oldDispatch=heldReply(),oldRefresh=heldReply();
 b.routes['/api/v1/execute']=oldDispatch.route;
 const execution=b.get('execute').handlers.click();await oldDispatch.waiting;
 b.routes['/api/v1/recent']=oldRefresh.route;
 const refresh=b.get('refresh').handlers.click();await oldRefresh.waiting;
 await b.get('logout').handlers.click();
 b.routes['/api/v1/login']=()=>({authenticated:true});
 b.routes['/api/v1/session']=()=>({mode:'managed',authenticated:true,csrf:'replacement'});
 b.routes['/api/v1/recent']=()=>[{actionId:'fixture-job',siteId:'alpha',type:'qemu',vmid:100,state:'unknown',action:'start'}];
 await b.get('loginForm').handlers.submit({preventDefault(){}});
 assert.match(b.get('recentRows').textContent,/Unknown outcome/);
 const calls=b.calls.length;
 oldRefresh.release({mockHttpStatus:401});oldDispatch.release({actionId:'fixture-job',state:'accepted'});
 await Promise.all([execution,refresh]);
 assert.equal(b.calls.length,calls);
 assert.equal(b.get('content').hidden,false);
 assert.equal(b.get('previewReport').disabled,false);
 assert.equal(b.get('plan').hidden,true);
 assert.match(b.get('recentRows').textContent,/Unknown outcome/);
 assert.equal(b.calls.filter(c=>c.url==='/api/v1/execute').length,1);
});

test('old action status failure or timer cannot mutate or poll a newly signed-in plan',async()=>{
 const b=browser();await b.tick();await openStartPlan(b);
 b.routes['/api/v1/execute']=()=>({actionId:'fixture-job',state:'accepted'});
 b.routes['/api/v1/action/status']=()=>({actionId:'fixture-job',state:'running'});
 await b.get('execute').handlers.click();await b.tick();
 assert.equal(b.timeouts.length,1);
 const firstTimer=b.timeouts.shift(),oldStatus=heldReply();b.routes['/api/v1/action/status']=oldStatus.route;
 const polling=firstTimer();await oldStatus.waiting;
 await b.get('logout').handlers.click();
 b.routes['/api/v1/login']=()=>({authenticated:true});
 b.routes['/api/v1/session']=()=>({mode:'managed',authenticated:true,csrf:'replacement'});
 await b.get('loginForm').handlers.submit({preventDefault(){}});
 await openStartPlan(b);
 b.routes['/api/v1/execute']=()=>({actionId:'new-job',state:'accepted'});
 b.routes['/api/v1/action/status']=()=>({actionId:'new-job',state:'running'});
 await b.get('execute').handlers.click();await b.tick();
 const previous=b.get('actionResult').textContent;
 const calls=b.calls.length;
 oldStatus.release(null);await polling;
 assert.equal(b.get('actionResult').textContent,previous);
 // A callback already queued by the old epoch must not poll the new job.
 await firstTimer();
 assert.equal(b.calls.length,calls);
 assert.equal(b.calls.filter(c=>c.url==='/api/v1/execute').length,2);
});

test('identical site labels remain distinguishable in comparison, filter and saved view',async()=>{
 const b=browser();await b.tick();
 b.snapshot.sites[0].label=b.snapshot.sites[1].label='Office';
 await b.get('refresh').handlers.click();
 b.get('siteComparison').open=true;b.get('siteComparison').handlers.toggle();
 const names=b.walk(b.get('comparisonRows'),e=>e.tagName==='h3').map(e=>e.textContent);
 assert.ok(names.includes('Office · alpha'));
 assert.ok(names.includes('Office · beta'));
 assert.ok(names.includes('Empty'),'unique labels remain uncluttered');
 assert.equal(b.get('siteFilter').options.find(o=>o.value==='alpha').textContent,'Office · alpha');
 assert.equal(b.get('siteFilter').options.find(o=>o.value==='beta').textContent,'Office · beta');
 b.change('siteFilter','beta');b.get('saveGuestView').handlers.click();
 assert.match(b.get('savedViewDescription').textContent,/Office · beta/);
 b.get('clearFilters').handlers.click();b.get('restoreGuestView').handlers.click();
 assert.equal(b.get('siteFilter').value,'beta');
 assert.equal(b.get('sites').children.length,1);
 assert.ok(b.card('Office · beta'));
 b.get('previewReport').handlers.click();assert.doesNotMatch(b.get('reportText').value,/Office|alpha|beta/);
});
