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
 const elements=new Map(),calls=[],routes={},copies=[],timeouts=[],timerDelays=new Map(),events={};let authenticated=initialAuth;
 let mono=0,wall=Date.parse('2026-12-27T00:00:00Z');
 class FixtureDate extends Date{static now(){return wall;}}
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
  document:{getElementById:id=>elements.get(id),documentElement:{},createElement:tag=>new Element(tag),addEventListener:(name,fn)=>{events[name]=fn;}},
  addEventListener:(name,fn)=>{events[name]=fn;},performance:{now:()=>mono},Date:FixtureDate,AbortController,
  fetch:async (url,opts)=>{
   calls.push({url,method:opts.method,body:opts.body,headers:opts.headers,signal:opts.signal});
   if(url==='/api/v1/logout'&&!Object.hasOwn(routes,url)){authenticated=false;return {ok:true,json:async()=>({authenticated:false})};}
   if(url==='/api/v1/inspect'&&inspectReply)return {ok:inspectReply.status===200,status:inspectReply.status,json:async()=>inspectReply.body};
   const data=Object.hasOwn(routes,url)?await routes[url]():{'/api/v1/session':{mode:'managed',authenticated,csrf:'test-csrf'},'/api/v1/snapshot':snapshot,'/api/v1/actions':actions,'/api/v1/recent':[],'/api/v1/plan':{planId:'test-plan',siteId:'alpha',action:'start',type:'qemu',vmid:100,node:'Alpha-n1',confirmation:'START alpha qemu/100',before:'stopped',after:'running'}}[url];
   assert.ok(data!==undefined,'unexpected fetch: '+url);
   const status=data?.mockHttpStatus??(data===null?503:200);
   return {ok:status<300,status,json:async()=>data};
  },
  setInterval:()=>0,setTimeout:(fn,delay)=>{timeouts.push(fn);timerDelays.set(fn,delay);return fn;},
  clearTimeout:fn=>{const i=timeouts.indexOf(fn);if(i>=0)timeouts.splice(i,1);timerDelays.delete(fn);},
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
 return {get,card,guests,rows,walk,change,calls,copies,snapshot,tick,routes,timeouts,timerDelays,events,advance:(elapsed,wallElapsed=elapsed)=>{mono+=elapsed;wall+=wallElapsed;}};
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

test('one deadline covers all refresh reads, including suspension or a clock rollback',async()=>{
 for(const [mono,wall] of [[10000,0],[0,10000],[0,-1]]){
  const b=browser();await b.tick();
  const held=heldReply();
  b.routes['/api/v1/snapshot']=()=>{b.advance(10000);return b.snapshot;};
  b.routes['/api/v1/actions']=held.route;
  const pending=b.get('refresh').handlers.click();await held.waiting;
  b.advance(mono,wall);held.release({guests:[capability('Alpha',100,['start'])]});await pending;
  assert.match(b.card('Alpha').textContent,/Current inventory unavailable/);
  assert.equal(b.rows('Alpha').length,0);
  assert.equal(b.calls.at(-1).url,'/api/v1/actions');
 }
});

test('an unanswered refresh aborts, permits retry and ignores even a late successful reply',async()=>{
 const b=browser();await b.tick();
 const held=heldReply();b.routes['/api/v1/actions']=held.route;
 const refresh=()=>b.get('refresh').handlers.click();
 const pending=refresh();await held.waiting;
 const signal=b.calls.at(-1).signal;
 const expire=b.timeouts.find(fn=>b.timerDelays.get(fn)===20000);
 assert.ok(expire);b.advance(20000);expire();await b.tick();
 assert.equal(signal.aborted,true);
 assert.match(b.get('notice').textContent,/unavailable/i);
 assert.equal(b.rows('Alpha').length,0);
 delete b.routes['/api/v1/actions'];await refresh();
 const starts=()=>b.walk(b.card('Alpha'),n=>n.tagName==='button'&&n.textContent==='Start').length;
 assert.equal(starts(),1);
 held.release({guests:[]});await pending;await b.tick();
 assert.equal(starts(),1);
 assert.equal(b.timeouts.length,0);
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
 for(const reply of [{status:403,body:{error:'forbidden'}},{status:409,body:{error:'forbidden'}},{status:200,body:{siteId:'alpha',node:'Alpha-n1',kind:'storage',rows:[]}}]){
  const b=browser({inspectReply:reply});
  const text=await storage(b);
  assert.match(text,reply.status===200?/No storage visible/:/Storage access denied/);
  assert.match(text,/Archive presence, integrity and restore tests were not checked/);
  assert.doesNotMatch(text,/No backups|forbidden/);
 }
});

function jobReply(state,{planId='test-plan',siteId='alpha',type='qemu',vmid=100,action='start',afterConfig}={}){
 return {actionId:planId,state,siteId,type,vmid,action,snapshotName:afterConfig?.name??null};
}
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
for(const stage of ['execute','action/status'])test('incomplete or unrelated '+stage+' receipt stays unverified without redispatch',async()=>{
 for(const reply of [{},...Object.entries({actionId:'other',vmid:101,type:'lxc',siteId:'beta',action:'reboot',state:'unexpected'}).map(([key,value])=>({...jobReply('succeeded'),[key]:value}))]){
  const b=browser();await b.tick();await openStartPlan(b);
  b.routes['/api/v1/execute']=()=>jobReply('accepted');
  b.routes['/api/v1/action/status']=()=>jobReply('succeeded');
  b.routes['/api/v1/'+stage]=()=>reply;
  await b.get('execute').handlers.click();await b.tick();
  assert.match(b.get('actionResult').textContent,/Unknown outcome/);
  assert.equal(b.get('execute').hidden,true);
  await b.get('execute').handlers.click();
  assert.equal(b.calls.filter(c=>c.url==='/api/v1/execute').length,1);
  assert.equal(b.calls.filter(c=>c.url==='/api/v1/action/status').length,stage==='execute'?0:1);
 }
});
test('a refresh failure preserves the accepted action readback',async()=>{
 const b=browser();await b.tick();await openStartPlan(b);
 b.routes['/api/v1/execute']=()=>jobReply('accepted');
 b.routes['/api/v1/action/status']=()=>jobReply('running');
 await b.get('execute').handlers.click();await b.tick();
 assert.equal(b.timeouts.length,1);
 b.routes['/api/v1/snapshot']=()=>null;
 await b.get('refresh').handlers.click();
 assert.equal(b.get('plan').hidden,false);
 assert.equal(b.get('execute').hidden,true);
 b.routes['/api/v1/action/status']=()=>jobReply('succeeded');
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
 const job=jobReply('running');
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
 finish({planId:'late-plan',siteId:'alpha',action:'start',type:'qemu',vmid:100,node:'Alpha-n1',confirmation:'START alpha qemu/100',before:'stopped',after:'running'});
 await preparing;
 assert.equal(b.get('plan').hidden,true);
 assert.equal(b.calls.filter(c=>c.url==='/api/v1/execute').length,0);
});

async function creationFixture(type){
 const b=browser();await b.tick();
 const site=b.snapshot.sites[0],node='Alpha-n1',ct=type==='lxc',action=ct?'ct-create':'create-vm';
 site.nodes=[{node,status:'online'}];
 const choices={siteId:'alpha',nodes:[node],storages:['s1'],vmids:[200],templates:['images:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst']};
 const caps={[ct?'ctCreatable':'creatable']:[choices]};
 const plan={planId:'p1',siteId:'alpha',type,vmid:200,action,node,before:'absent',after:'stopped',
  storage:'s1',diskGiB:16,confirmation:ct
   ? 'CT-CREATE alpha lxc/200 cores=2 diskGiB=16 hostname=fixture memory=2048 node=Alpha-n1 storage=s1 template='+choices.templates[0]
   : 'CREATE-VM alpha qemu/200 cores=2 diskGiB=16 memory=2048 name=fixture node=Alpha-n1 storage=s1',
  afterConfig:{node,storage:'s1',cores:2,memory:2048,diskGiB:16,...(ct?{template:choices.templates[0],hostname:'fixture'}:{name:'fixture'})}};
 b.routes['/api/v1/actions']=()=>caps;
 b.routes['/api/v1/plan']=()=>plan;
 b.routes['/api/v1/execute']=()=>jobReply('accepted',plan);
 b.routes['/api/v1/action/status']=()=>jobReply('succeeded',plan);
 await b.get('refresh').handlers.click();
 for(const [id,value] of Object.entries({createName:'fixture',createCores:'2',createMemory:'2048',createDisk:'16'}))b.get(id).value=value;
 return {b,site,choices,caps,plan,submit:()=>b.get('createForm').handlers.submit({preventDefault(){}})};
}
for(const type of ['qemu','lxc']){
 test(type+' creation loses confirmation when any selected capability disappears',async()=>{
  const changes={siteId:'beta',vmids:[201],nodes:['other'],storages:['s2'],...(type==='lxc'?{templates:['other']}: {})};
  for(const [field,replacement] of Object.entries(changes)){
   const {b,submit,plan,choices}=await creationFixture(type);
   await submit();assert.equal(b.get('plan').hidden,false);
   b.get('confirmation').value=plan.confirmation;
   choices[field]=replacement;await b.get('refresh').handlers.click();
   assert.equal(b.get('plan').hidden,true,field);
   assert.equal(b.get('confirmation').value,'');
   await b.get('execute').handlers.click();
   assert.equal(b.calls.some(c=>c.url==='/api/v1/execute'),false);
  }
 });
 test(type+' creation cannot revive a late plan after the site recovers',async()=>{
  const {b,submit,plan,site}=await creationFixture(type),held=heldReply();
  b.routes['/api/v1/plan']=held.route;
  const pending=submit();await held.waiting;
  site.state='stale';await b.get('refresh').handlers.click();
  site.state='fresh';await b.get('refresh').handlers.click();
  held.release(plan);await pending;
  assert.equal(b.get('plan').hidden,true);
  assert.equal(b.get('planDetail').textContent,'');
 });
}
test('partial refresh can revoke existing and pending plans before the remaining reads finish',async()=>{
 for(const step of ['snapshot','actions'])for(const late of [true,false]){
  const {b,submit,plan}=await creationFixture('qemu'),reply=heldReply(),pause=heldReply();
  if(late)b.routes['/api/v1/plan']=reply.route;
  const preparing=submit();if(late)await reply.waiting;else await preparing;
  const next=structuredClone(b.snapshot);
  if(step==='snapshot')next.sites[0].state='stale';
  b.routes['/api/v1/snapshot']=()=>next;
  b.routes['/api/v1/actions']=step==='snapshot'?pause.route:()=>({creatable:[]});
  if(step==='actions')b.routes['/api/v1/recent']=pause.route;
  const refresh=b.get('refresh').handlers.click();await pause.waiting;
  reply.release(plan);await preparing;
  assert.equal(b.get('plan').hidden,true,step);
  b.get('confirmation').value=plan.confirmation;await b.get('execute').handlers.click();
  await submit();
  assert.equal(b.calls.filter(c=>c.url==='/api/v1/plan').length,1);
  assert.equal(b.calls.some(c=>c.url==='/api/v1/execute'),false);
  pause.release(step==='snapshot'?{}:[]);await refresh;
 }
});
test('creation requires an online node and an unused site-wide VMID even with stale capabilities',async()=>{
 const {b,site,submit,plan}=await creationFixture('qemu');
 site.nodes[0].status='offline';await submit();
 assert.equal(b.calls.some(c=>c.url==='/api/v1/plan'),false);
 site.nodes[0].status='online';await submit();
 assert.equal(b.get('plan').hidden,false);
 b.get('confirmation').value=plan.confirmation;
 site.guests.push({...site.guests[0],type:'lxc',vmid:200});
 await b.get('execute').handlers.click();
 assert.equal(b.calls.some(c=>c.url==='/api/v1/execute'),false);
 assert.equal(b.get('plan').hidden,true);
});
test('creation rechecks the exact capability after a reply and never borrows a different type',async()=>{
 const {b,submit,plan,caps,choices}=await creationFixture('lxc'),held=heldReply();
 b.routes['/api/v1/plan']=held.route;
 const pending=submit();await held.waiting;
 caps.ctCreatable=[];caps.creatable=[choices];
 held.release(plan);await pending;
 assert.equal(b.get('plan').hidden,true);
});
test('creation rejects a returned plan for a different destination',async()=>{
 const {b,submit,plan}=await creationFixture('lxc');
 plan.afterConfig.storage='another-store';await submit();
 assert.equal(b.get('plan').hidden,true);
});
test('an incomplete creation plan or a configuration mismatch cannot be confirmed',async()=>{
 for(const change of [p=>delete p.before,p=>delete p.after,p=>delete p.storage,p=>delete p.diskGiB,
  p=>p.confirmation='REBOOT other qemu/888',p=>delete p.afterConfig,p=>delete p.afterConfig.template,p=>p.afterConfig.memory=4096,
  p=>p.afterConfig.hostname='other',p=>p.afterConfig.extra=true,p=>p.diskGiB=100,p=>delete p.planId,p=>p.confirmation='']){
  const {b,submit,plan}=await creationFixture('lxc');
  change(plan);await submit();
  assert.equal(b.get('plan').hidden,true);
  b.get('confirmation').value=plan.confirmation;await b.get('execute').handlers.click();
  assert.equal(b.calls.some(c=>c.url==='/api/v1/execute'),false);
  assert.match(b.get('notice').textContent,/unavailable/);
 }
});
test('a valid creation survives refresh and keeps its readback once the new VMID is in use',async()=>{
 const {b,site,submit,plan,caps}=await creationFixture('qemu'),held=heldReply();
 await submit();b.get('confirmation').value=plan.confirmation;
 await b.get('refresh').handlers.click();
 assert.equal(b.get('confirmation').value,plan.confirmation);
 b.routes['/api/v1/action/status']=held.route;
 const pending=b.get('execute').handlers.click();await held.waiting;
 site.guests.push({...site.guests[0],vmid:200});caps.creatable=[];
 await b.get('refresh').handlers.click();
 held.release(jobReply('succeeded',plan));await pending;await b.tick();
 assert.equal(b.get('plan').hidden,false);
 assert.equal(b.get('actionResult').textContent,'Verified complete');
 assert.equal(b.calls.filter(c=>c.url==='/api/v1/execute').length,1);
});

async function handoffFixture(){
 const b=browser();await b.tick();
 const native=['backup','console','storage'].map(action=>({action}));
 b.routes['/api/v1/actions']=()=>({native});
 await b.get('refresh').handlers.click();
 b.get('handoffGuest').value='qemu/100';
 const reply={mode:'native',siteId:'alpha',action:'backup',type:'qemu',vmid:100,node:'Alpha-n1',checklist:{en:['Fixture backup']}};
 b.routes['/api/v1/handoff']=()=>reply;
 const open=(index=0)=>b.walk(b.get('supportItems'),e=>e.tagName==='button')[index].handlers.click();
 return {b,open,reply,native,detail:b.get('handoffDetail')};
}
test('only the latest native handoff can publish a checklist or an error',async()=>{
 for(const fail of [false,true]){
  const {b,open,reply,detail}=await handoffFixture(),held=heldReply();
  b.routes['/api/v1/handoff']=held.route;
  const pending=open();await held.waiting;
  assert.deepEqual(JSON.parse(b.calls.at(-1).body),{siteId:'alpha',action:'backup',type:'qemu',vmid:100});
  b.routes['/api/v1/handoff']=()=>({...reply,action:'console',checklist:{en:['Fixture console']}});
  await open(1);assert.match(detail.textContent,/Fixture console/);
  held.release(fail?null:reply);await pending;
  assert.match(detail.textContent,/Fixture console/);
 }
});
test('native handoff is cleared on site or guest change, even after switching back',async()=>{
 for(const [id,value] of [['handoffSite','beta'],['handoffGuest','qemu/999']]){
  const {b,open,reply,detail}=await handoffFixture(),held=heldReply();
  await open();assert.match(detail.textContent,/Fixture backup/);
  b.change(id,value);assert.equal(detail.textContent,'');
  b.change('handoffSite','alpha');b.change('handoffGuest','qemu/100');
  b.routes['/api/v1/handoff']=held.route;
  const pending=open();await held.waiting;
  b.change(id,value);b.change('handoffSite','alpha');b.change('handoffGuest','qemu/100');
  held.release(reply);await pending;
  assert.equal(detail.textContent,'');
 }
});
test('native handoff must still match the selected site, guest, node and offered action',async()=>{
 for(const lost of ['site','guest','node','name','template','action','missing','snapshot']){
  const {b,open,native,detail}=await handoffFixture(),site=b.snapshot.sites[0];
  await open();await b.get('refresh').handlers.click();
  assert.match(detail.textContent,/Fixture backup/);
  if(lost==='site')site.state='stale';
  if(lost==='guest')site.guests=[];
  if(lost==='node')site.guests.find(g=>g.vmid===100).node='other';
  if(lost==='name')site.guests.find(g=>g.vmid===100).name='Replacement';
  if(lost==='template')site.guests.find(g=>g.vmid===100).isTemplate=true;
  if(lost==='action')native.shift();
  if(lost==='missing')b.routes['/api/v1/actions']=()=>({});
  if(lost==='snapshot')b.routes['/api/v1/snapshot']=()=>null;
  await b.get('refresh').handlers.click();
  assert.equal(detail.textContent,'',lost);
 }
});
test('a late native handoff cannot revive after an unavailable snapshot recovers',async()=>{
 const {b,open,reply,detail}=await handoffFixture(),held=heldReply();
 b.routes['/api/v1/handoff']=held.route;
 const pending=open();await held.waiting;
 b.routes['/api/v1/snapshot']=()=>null;await b.get('refresh').handlers.click();
 delete b.routes['/api/v1/snapshot'];await b.get('refresh').handlers.click();
 held.release(reply);await pending;
 assert.equal(detail.textContent,'');
});
test('revoked native instructions cannot return while the journal is still loading',async()=>{
 const {b,open,reply,detail}=await handoffFixture(),held=heldReply(),journal=heldReply();
 b.routes['/api/v1/handoff']=held.route;
 const pending=open();await held.waiting;
 b.routes['/api/v1/actions']=()=>({native:[]});b.routes['/api/v1/recent']=journal.route;
 const refresh=b.get('refresh').handlers.click();await journal.waiting;
 held.release(reply);await pending;await open();
 assert.equal(detail.textContent,'');
 assert.equal(b.calls.filter(c=>c.url==='/api/v1/handoff').length,1);
 journal.release([]);await refresh;
});
test('a native handoff never displays a conflicting response',async()=>{
 const {open,reply,detail}=await handoffFixture();
 for(const [field,value] of Object.entries({siteId:'beta',type:'lxc',vmid:999,action:'console',node:'other'})){
  const original=reply[field];reply[field]=value;await open();reply[field]=original;
  assert.doesNotMatch(detail.textContent,/Fixture backup/,field);
 }
});
test('native checklist requires a complete, matching response with readable steps',async()=>{
 for(const key of ['siteId','mode','type','vmid','node','action','checklist']){
  const {open,reply,detail}=await handoffFixture();
  delete reply[key];await open();assert.match(detail.textContent,/unavailable/,key);
 }
 const {open,reply,detail}=await handoffFixture();
 reply.checklist.en='bad';await open();assert.match(detail.textContent,/unavailable/);
});
test('site-level native handoff works without guests but guest actions require a visible guest',async()=>{
 const {b,open,detail}=await handoffFixture();
 b.change('handoffSite','empty');
 b.routes['/api/v1/handoff']=()=>({siteId:'empty',action:'storage',mode:'native',checklist:{en:['Fixture storage']}});
 await open(2);assert.match(detail.textContent,/Fixture storage/);
 await open();
 assert.equal(detail.textContent,'');
 assert.deepEqual(b.calls.filter(c=>c.url==='/api/v1/handoff').map(c=>JSON.parse(c.body)),[{siteId:'empty',action:'storage'}]);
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
 b.routes['/api/v1/configuration']=()=>({siteId:'alpha',type:'qemu',vmid:100,node:'Alpha-n1',memory:128,cores:1,identityEvidence:'not_verified'});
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
  native:[{action:'create'}],creatable:[{siteId:'alpha',nodes:['Alpha-n1'],storages:['private-store'],vmids:[10000]}]});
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
 b.routes['/api/v1/execute']=()=>jobReply('accepted');
 b.routes['/api/v1/action/status']=()=>jobReply('running');
 await b.get('execute').handlers.click();await b.tick();
 assert.equal(b.timeouts.length,1);
 const firstTimer=b.timeouts.shift(),oldStatus=heldReply();b.routes['/api/v1/action/status']=oldStatus.route;
 const polling=firstTimer();await oldStatus.waiting;
 await b.get('logout').handlers.click();
 b.routes['/api/v1/login']=()=>({authenticated:true});
 b.routes['/api/v1/session']=()=>({mode:'managed',authenticated:true,csrf:'replacement'});
 await b.get('loginForm').handlers.submit({preventDefault(){}});
 await openStartPlan(b);
 b.routes['/api/v1/execute']=()=>jobReply('accepted');
 b.routes['/api/v1/action/status']=()=>jobReply('running');
 await b.get('execute').handlers.click();await b.tick();
 const previous=b.get('actionResult').textContent;
 assert.match(previous,/Running/);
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

function plannerFixture(b){
 const MiB=2**20;
 const node=(name,patch={})=>({node:name,status:'online',cpuFraction:.4,cpuThreads:8,memBytes:4*1024*MiB+1,maxMemBytes:16*1024*MiB,...patch});
 const first=b.snapshot.sites[0],second=b.snapshot.sites[1];
 first.nodes=[node('n1'),node('no-audit',{cpuFraction:null,memBytes:null}),node('offline',{status:'offline'})];
 second.nodes=[node('n1',{cpuThreads:4,memBytes:12*1024*MiB})];
 b.snapshot.sites[2].nodes=[node('cached')]; // never usable as current capacity
 return {first,second,node};
}
function plannerNumbers(b){return b.walk(b.get('capacityRows'),n=>n.tagName==='dd').map(n=>n.textContent);}
function setScenario(b,{ram='2048',cores='2',reserve='1024'}={}){
 b.change('capacityRam',ram,'input');b.change('capacityCores',cores,'input');b.change('capacityReserve',reserve,'input');
}
async function openPlanner(b){
 await b.tick();const fixture=plannerFixture(b);await b.get('refresh').handlers.click();
 assert.ok(b.get('capacityPlanner'),'read-only planner is available');
 b.get('capacityPlanner').open=true;b.get('capacityPlanner').handlers.toggle();
 return fixture;
}

test('local Capacity Planner subtracts requested RAM and reserve conservatively and separates CPU measurements',async()=>{
 const b=browser();const {first}=await openPlanner(b);
 const before=b.calls.length,totals=b.get('metrics').textContent;
 assert.equal(b.get('capacitySite').value,'');
 assert.equal(b.get('capacityNode').value,'');
 assert.deepEqual(plannerNumbers(b),[],'never implicitly choose a host');
 b.change('capacitySite','alpha');
 assert.deepEqual(b.get('capacityNode').options.map(o=>o.value),['','n1','no-audit']);
 b.change('capacityNode','n1');setScenario(b);
 // 12 GiB minus one byte rounds down to 12287 MiB, then subtract 3072 MiB.
 assert.deepEqual(plannerNumbers(b),['12287 MiB','9215 MiB','40.0%','2 / 8']);
 assert.match(b.get('capacityObserved').textContent,/2000-01-01T12:00:00Z/);
 assert.match(b.get('capacityMessage').textContent,/Arithmetic only/i);
 assert.match(b.get('capacityHint').textContent,/not a placement|not an admission/i);
 assert.equal(first.nodes[0].memBytes,4*1024*2**20+1);
 b.change('capacityRam','12287','input');b.change('capacityReserve','1','input');
 b.change('capacityCores','9','input');
 assert.deepEqual(plannerNumbers(b),['12287 MiB','−1 MiB','40.0%','9 / 8']);
 assert.match(b.get('capacityMessage').textContent,/RAM shortfall.*vCPUs exceed/i);
 b.change('capacityRam','12286','input');assert.equal(plannerNumbers(b)[1],'0 MiB');
 b.change('siteFilter','beta');b.change('search','unmatched','input');
 assert.equal(plannerNumbers(b)[1],'0 MiB');
 assert.equal(b.get('metrics').textContent,totals);
 assert.equal(b.calls.length,before);
});

test('missing, fractional, negative and out-of-range scenario values never become estimates',async()=>{
 const b=browser();await openPlanner(b);
 b.change('capacitySite','alpha');b.change('capacityNode','n1');setScenario(b);
 for(const [id,bad,good] of [
  ['capacityRam','','2048'],['capacityRam','0','2048'],['capacityRam','-1','2048'],['capacityRam','1.5','2048'],['capacityRam','1e3','2048'],['capacityRam','999999999999999999999','2048'],
  ['capacityCores','0','2'],['capacityCores','1.5','2'],['capacityCores','1000001','2'],
  ['capacityReserve','','0'],['capacityReserve','-1','0'],['capacityReserve','NaN','0']
 ]){
  b.change(id,bad,'input');assert.deepEqual(plannerNumbers(b),[],id+' '+bad);
  assert.match(b.get('capacityMessage').textContent,/whole numbers/i);
  b.change(id,good,'input');assert.equal(plannerNumbers(b).length,4);
 }
});

test('partial, malformed, offline and stale telemetry cannot produce an estimate',async()=>{
 const b=browser();const {first,node}=await openPlanner(b);
 b.change('capacitySite','alpha');b.change('capacityNode','no-audit');setScenario(b);
 assert.deepEqual(plannerNumbers(b),[]);
 assert.match(b.get('capacityMessage').textContent,/unavailable/i);
 b.change('capacityNode','n1');assert.equal(plannerNumbers(b).length,4);
 for(const patch of [
  {memBytes:null},{maxMemBytes:0},{memBytes:20*1024*2**20},{memBytes:-1},{memBytes:0.5},
  {maxMemBytes:'16777216'},{cpuThreads:null},{cpuThreads:0},{cpuThreads:1.5},{cpuFraction:NaN},{cpuFraction:1.1},{cpuFraction:'0.3'}
 ]){
  first.nodes[0]=node('n1',patch);await b.get('refresh').handlers.click();
  assert.deepEqual(plannerNumbers(b),[],JSON.stringify(patch));
  assert.match(b.get('capacityMessage').textContent,/unavailable/i);
 }
 first.nodes[0]=node('n1');const observed=first.observedAt;
 first.observedAt=null;await b.get('refresh').handlers.click();assert.deepEqual(plannerNumbers(b),[]);
 first.observedAt=observed;await b.get('refresh').handlers.click();assert.equal(plannerNumbers(b).length,4);
 first.state='stale';await b.get('refresh').handlers.click();
 assert.deepEqual(plannerNumbers(b),[]);
 assert.equal(b.get('capacityNode').value,'');
 assert.match(b.get('capacityMessage').textContent,/unavailable/i);
 first.state='fresh';await b.get('refresh').handlers.click();assert.deepEqual(plannerNumbers(b),[]);
 b.change('capacitySite','cached');assert.equal(b.get('capacityNode').value,'');
 assert.match(b.get('capacityMessage').textContent,/unavailable/i);
});

test('capacity refresh never silently switches to another node or retains a removed site scenario',async()=>{
 const b=browser();const {first,second}=await openPlanner(b);
 b.change('capacitySite','alpha');b.change('capacityNode','n1');setScenario(b);
 first.nodes[0].status='offline';await b.get('refresh').handlers.click();
 assert.equal(b.get('capacitySite').value,'alpha');
 assert.equal(b.get('capacityNode').value,'');
 assert.deepEqual(plannerNumbers(b),[]);
 b.change('capacitySite','beta');b.change('capacityNode','n1');setScenario(b);
 assert.equal(plannerNumbers(b)[1],'1024 MiB');
 b.snapshot.sites=b.snapshot.sites.filter(s=>s.id!==second.id);
 await b.get('refresh').handlers.click();
 assert.equal(b.get('capacitySite').value,'');assert.equal(b.get('capacityNode').value,'');
 for(const id of ['capacityRam','capacityCores','capacityReserve'])assert.equal(b.get(id).value,'');
 assert.deepEqual(plannerNumbers(b),[]);
 assert.doesNotMatch(b.get('capacitySite').textContent,/Beta/);
});

for (const loss of ['logout','expired','anonymous','changed session']){
 test('capacity scenario and private selection are cleared on '+loss,async()=>{
  const b=browser();await openPlanner(b);
  b.change('capacitySite','alpha');b.change('capacityNode','n1');setScenario(b);
  if(loss==='logout')await b.get('logout').handlers.click();
  else{
   if(loss==='expired')b.routes['/api/v1/snapshot']=()=>({mockHttpStatus:401});
   else b.routes['/api/v1/session']=()=>({mode:'managed',authenticated:loss!=='anonymous',csrf:'new'});
   await b.get('refresh').handlers.click();
  }
  assert.equal(b.get('capacityPlanner').open,false);
  assert.equal(b.get('capacitySite').value,'');assert.equal(b.get('capacityNode').value,'');
  for(const id of ['capacityRam','capacityCores','capacityReserve'])assert.equal(b.get(id).value,'');
  assert.deepEqual(plannerNumbers(b),[]);
  assert.equal(b.get('capacityObserved').textContent,'');
  if(loss!=='changed session')assert.doesNotMatch(b.get('capacitySite').textContent,/Alpha|Beta/);
 });
}

test('known zero counters are displayed as zero, not as unavailable',async()=>{
 const b=browser();const {first,node}=await openPlanner(b);
 first.nodes[0]=node('n1',{cpuFraction:0,cpuThreads:1,memBytes:16*1024*2**20});
 await b.get('refresh').handlers.click();
 b.change('capacitySite','alpha');b.change('capacityNode','n1');setScenario(b,{ram:'1',cores:'1',reserve:'0'});
 assert.deepEqual(plannerNumbers(b),['0 MiB','−1 MiB','0.0%','1 / 1']);
 assert.match(b.get('capacityMessage').textContent,/RAM shortfall/);
});

test('failed refresh and delayed logout never leave an old planner estimate or a substitute target',async()=>{
 const b=browser();await openPlanner(b);
 b.change('capacitySite','alpha');b.change('capacityNode','n1');setScenario(b);
 b.routes['/api/v1/snapshot']=()=>null;await b.get('refresh').handlers.click();
 assert.deepEqual(plannerNumbers(b),[]);
 assert.match(b.get('capacityMessage').textContent,/unavailable/i);
 assert.equal(b.get('capacityObserved').textContent,'');
 delete b.routes['/api/v1/snapshot'];await b.get('refresh').handlers.click();
 assert.equal(b.get('capacityNode').value,'');
 b.change('capacityNode','n1');setScenario(b);
 const delayed=heldReply();b.routes['/api/v1/logout']=delayed.route;
 const logout=b.get('logout').handlers.click();await delayed.waiting;
 assert.equal(b.get('capacityPlanner').open,false);
 assert.equal(b.get('capacitySite').textContent,'');assert.equal(b.get('capacityNode').textContent,'');
 assert.deepEqual(plannerNumbers(b),[]);
 delayed.release({authenticated:false});await logout;
});

test('planner rejects an old live snapshot while its next refresh is held, even when RAM is edited',async()=>{
 const b=browser();const {first}=await openPlanner(b);
 b.snapshot.generatedAt=first.observedAt='2026-12-27T00:00:00Z';
 await b.get('refresh').handlers.click();
 b.change('capacitySite','alpha');b.change('capacityNode','n1');setScenario(b);
 assert.equal(plannerNumbers(b).length,4);
 const pending=heldReply();b.routes['/api/v1/snapshot']=pending.route;
 const refresh=b.get('refresh').handlers.click();await pending.waiting;
 b.advance(600000);
 b.change('capacityRam','3072','input');
 assert.deepEqual(plannerNumbers(b),[],'fresh label must not extend a client-side deadline');
 assert.equal(b.get('capacityObserved').textContent,'');
 assert.match(b.get('capacityMessage').textContent,/unavailable/i);
 pending.release(b.snapshot);await refresh;
 assert.deepEqual(plannerNumbers(b),[],'even an apparently fresh response is too old after this request delay');
});

test('server age and pending snapshot latency both consume the planner deadline',async()=>{
 const b=browser();const {first}=await openPlanner(b);
 b.snapshot.generatedAt='2026-12-27T00:01:00Z';first.observedAt='2026-12-27T00:00:00Z';
 const pending=heldReply();b.routes['/api/v1/snapshot']=pending.route;
 const refresh=b.get('refresh').handlers.click();await pending.waiting;
 b.advance(3000);pending.release(b.snapshot);await refresh;
 b.change('capacitySite','alpha');b.change('capacityNode','n1');setScenario(b);
 assert.equal(plannerNumbers(b).length,4,'60s server age plus 3s delay is still within the bound');
 assert.ok(b.timeouts.length,'an expiry timer is armed for visible measurements');
 const expire=b.timeouts.shift();assert.ok(b.timerDelays.get(expire)>0&&b.timerDelays.get(expire)<=2000,'scheduled at the remaining deadline');b.advance(2000);await expire();
 assert.deepEqual(plannerNumbers(b),[]);
 assert.match(b.get('capacityMessage').textContent,/unavailable/i);
});

test('planner rejects missing, noncanonical and reversed server timestamps instead of trusting the fresh label',async()=>{
 const b=browser();const {first}=await openPlanner(b);
 b.change('capacitySite','alpha');b.change('capacityNode','n1');setScenario(b);
 for(const [generated,observed] of [
  [null,'2026-12-27T00:00:00Z'],['2026-12-27T00:00:00.001Z','2026-12-27T00:00:00Z'],
  ['2026-12-27T00:00:00Z','2026-12-27T00:00:01Z'],
  ['2026-12-27T00:01:05Z','2026-12-27T00:00:00Z']
 ]){
  b.snapshot.generatedAt=generated;first.observedAt=observed;await b.get('refresh').handlers.click();
  assert.deepEqual(plannerNumbers(b),[]);
  assert.match(b.get('capacityMessage').textContent,/unavailable/i);
 }
});

test('planner expires on resume when monotonic elapsed stalls; a later clock rollback cannot revive it',async()=>{
 const b=browser();await openPlanner(b);
 b.change('capacitySite','alpha');b.change('capacityNode','n1');setScenario(b);
 assert.equal(plannerNumbers(b).length,4);
 b.advance(0,600000);
 assert.ok(b.events.focus,'focus event revalidates the planner after suspension');
 b.events.focus();
 assert.deepEqual(plannerNumbers(b),[]);
 b.advance(0,-600000);b.change('capacityRam','4096','input');
 assert.deepEqual(plannerNumbers(b),[]);
 await b.get('refresh').handlers.click();
 assert.equal(plannerNumbers(b).length,4,'a genuinely new coherent snapshot resets the local deadline');
});

test('demo timestamp exemption is limited to authenticated demo mode',async()=>{
 const b=browser();const {first}=await openPlanner(b);
 delete first.observationAgeMs;
 b.routes['/api/v1/session']=()=>({mode:'demo',authenticated:true,csrf:null});
 b.snapshot.mode='demo';await b.get('refresh').handlers.click();
 b.change('capacitySite','alpha');b.change('capacityNode','n1');setScenario(b);
 assert.equal(plannerNumbers(b).length,4);
 b.advance(600000);b.change('capacityRam','4096','input');
 assert.equal(plannerNumbers(b).length,4,'fictional demo may retain its fixed timestamps');
 b.routes['/api/v1/session']=()=>({mode:'managed',authenticated:true,csrf:'test-csrf'});
 await b.get('refresh').handlers.click();
 b.change('capacitySite','alpha');b.change('capacityNode','n1');setScenario(b);
 assert.deepEqual(plannerNumbers(b),[],'demo snapshot must not be accepted as current live measurements');
});

test('a queued planner expiry callback cannot repopulate the UI after logout or new authentication',async()=>{
 const b=browser();await openPlanner(b);
 b.change('capacitySite','alpha');b.change('capacityNode','n1');setScenario(b);
 assert.ok(b.timeouts.length);
 const oldTimer=b.timeouts.shift();
 await b.get('logout').handlers.click();b.advance(600000);await oldTimer();
 assert.equal(b.get('capacitySite').textContent,'');assert.equal(b.get('capacityMessage').textContent,'');
 assert.deepEqual(plannerNumbers(b),[]);
 b.routes['/api/v1/login']=()=>({authenticated:true});
 b.routes['/api/v1/session']=()=>({mode:'managed',authenticated:true,csrf:'new'});
 await b.get('loginForm').handlers.submit({preventDefault(){}});
 b.change('capacitySite','alpha');b.change('capacityNode','n1');setScenario(b);
 const message=b.get('capacityMessage').textContent,requests=b.calls.length,timers=b.timeouts.length;
 await oldTimer();
 assert.equal(b.get('capacityMessage').textContent,message);assert.equal(b.calls.length,requests);assert.equal(b.timeouts.length,timers);
 assert.equal(plannerNumbers(b).length,4);
});

test('coherent publication after a stalled capability response does not reset the planner freshness budget',async()=>{
 const b=browser();const {first}=await openPlanner(b);
 b.snapshot.generatedAt=first.observedAt='2026-12-27T00:00:00Z';
 b.change('capacitySite','alpha');b.change('capacityNode','n1');setScenario(b);
 const pending=heldReply();b.routes['/api/v1/actions']=pending.route;
 const refresh=b.get('refresh').handlers.click();await pending.waiting;
 b.advance(65000);pending.release({guests:[]});await refresh;
 assert.deepEqual(plannerNumbers(b),[],'freshness starts when requesting snapshot, not when later caps arrive');
 assert.equal(b.get('capacityObserved').textContent,'');
});

test('collector wall-clock rollback cannot extend the true monotonic planner deadline',async()=>{
 const b=browser();const {first}=await openPlanner(b);
 b.snapshot.generatedAt='2026-12-27T00:00:03Z';first.observedAt='2026-12-27T00:00:00Z';first.observationAgeMs=63000;
 await b.get('refresh').handlers.click();
 b.change('capacitySite','alpha');b.change('capacityNode','n1');setScenario(b);
 assert.equal(plannerNumbers(b).length,4);
 b.advance(2000);b.change('capacityRam','3072','input');
 assert.deepEqual(plannerNumbers(b),[],'63s real age plus client elapsed exceeds collector freshness regardless of timestamp rollback');
 assert.match(b.get('capacityMessage').textContent,/unavailable/i);
});

test('missing or malformed live monotonic age blocks the planner, and age does not leak into summary',async()=>{
 const b=browser();const {first}=await openPlanner(b);
 b.change('capacitySite','alpha');b.change('capacityNode','n1');setScenario(b);
 first.observationAgeMs=0;await b.get('refresh').handlers.click();assert.equal(plannerNumbers(b).length,4);
 for(const bad of [undefined,null,-1,0.5,65000,65001,NaN,'1000',Infinity]){
  first.observationAgeMs=bad;await b.get('refresh').handlers.click();
  assert.deepEqual(plannerNumbers(b),[],'invalid collector age '+String(bad));
  assert.match(b.get('capacityMessage').textContent,/unavailable/i);
 }
 first.observationAgeMs=17321;await b.get('refresh').handlers.click();
 assert.equal(plannerNumbers(b).length,4);
 b.get('previewReport').handlers.click();
 assert.doesNotMatch(b.get('reportText').value,/observationAgeMs|17321/);
});

function checkButton(b){
 return b.walk(b.get('recentRows'),n=>n.tagName==='button').find(e=>e.textContent==='Check task');
}
test('successful manual status reconciliation should resolve the same job in the open details',async()=>{
 const b=browser();await b.tick();await openStartPlan(b);
 const job=jobReply('accepted');
 b.routes['/api/v1/execute']=()=>({...job});
 b.routes['/api/v1/recent']=()=>[{...job}];
 b.routes['/api/v1/action/status']=()=>({mockHttpStatus:503});
 await b.get('execute').handlers.click();await b.tick();
 assert.match(b.get('actionResult').textContent,/Unknown outcome/);
 b.routes['/api/v1/action/status']=()=>{job.state='succeeded';return {...job}};
 const check=checkButton(b);
 await check.handlers.click();await b.tick();
 assert.equal(b.calls.filter(c=>c.url==='/api/v1/execute').length,1);
 assert.match(b.get('recentRows').textContent,/Verified complete/);
 assert.match(b.get('actionResult').textContent,/Verified complete/);
});
for(const stage of ['execute','action/status'])test('hung '+stage+' must not permanently lock the open readback',async()=>{
 const b=browser();await b.tick();await openStartPlan(b);
 const waiting=heldReply(),job=jobReply('succeeded');
 b.routes['/api/v1/execute']=()=>jobReply('accepted');
 b.routes['/api/v1/recent']=()=>[{...job}];
 b.routes['/api/v1/'+stage]=waiting.route;
 const executing=b.get('execute').handlers.click();await waiting.waiting;
 b.advance(5*60000);
 for(const timeout of b.timeouts.slice())if(b.timerDelays.get(timeout)<=5*60000)timeout();
 await b.tick();await b.get('refresh').handlers.click();
 assert.match(b.get('recentRows').textContent,/Verified complete/);
 try{
  assert.equal(b.calls.filter(c=>c.url==='/api/v1/execute').length,1);
  assert.doesNotMatch(b.get('actionResult').textContent,/Working/);
  assert.equal(b.get('cancel').disabled,false);
 }finally{waiting.release(job);await executing;await b.tick();}
});

for(const stage of ['execute','action/status'])test('a suspended tab cannot accept an overdue '+stage+' before its timer fires',async()=>{
 const b=browser();await b.tick();await openStartPlan(b);
 const hold=heldReply();
 b.routes['/api/v1/execute']=()=>jobReply('accepted');
 b.routes['/api/v1/action/status']=()=>jobReply('succeeded');
 b.routes['/api/v1/'+stage]=hold.route;
 const pending=b.get('execute').handlers.click();await hold.waiting;
 b.advance(5,20001);
 hold.release(jobReply(stage==='execute'?'accepted':'succeeded'));await pending;await b.tick();
 assert.match(b.get('actionResult').textContent,/Unknown outcome/);
 assert.equal(b.get('cancel').disabled,false);
 await b.get('execute').handlers.click();
 assert.equal(b.calls.filter(c=>c.url==='/api/v1/execute').length,1);
});
for(const state of ['running','unknown'])test('manual check takes precedence over an earlier '+state+' readback',async()=>{
 const b=browser();await b.tick();await openStartPlan(b);
 const job=jobReply('running');
 b.routes['/api/v1/execute']=()=>jobReply('accepted');
 b.routes['/api/v1/action/status']=()=>({...job});
 b.routes['/api/v1/recent']=()=>[{...job}];
 await b.get('execute').handlers.click();await b.tick();
 const old=heldReply(),timer=b.timeouts.shift();
 b.routes['/api/v1/action/status']=old.route;
 const reading=timer();await old.waiting;
 b.routes['/api/v1/action/status']=()=>{job.state='succeeded';return {...job};};
 await checkButton(b).handlers.click();await b.tick();
 assert.match(b.get('actionResult').textContent,/Verified complete/);
 old.release(jobReply(state));await reading;await b.tick();
 assert.match(b.get('actionResult').textContent,/Verified complete/);
 const calls=b.calls.length;await timer();
 assert.equal(b.calls.length,calls);
 assert.equal(b.calls.filter(c=>c.url==='/api/v1/execute').length,1);
});
test('manual reconciliation validates the original job even after a lost execute receipt',async()=>{
 const b=browser();await b.tick();await openStartPlan(b);
 const job=jobReply('accepted');
 b.routes['/api/v1/execute']=()=>null;
 b.routes['/api/v1/recent']=()=>[{...job}];
 await b.get('execute').handlers.click();await b.tick();
 for(const id of ['unrelated',job.actionId]){
  b.routes['/api/v1/action/status']=()=>({...job,actionId:id,state:'succeeded'});
  await checkButton(b).handlers.click();await b.tick();
  assert.match(b.get('actionResult').textContent,id===job.actionId?/Verified complete/:/Unknown outcome/);
 }
 assert.equal(b.calls.filter(c=>c.url==='/api/v1/execute').length,1);
});

test('an older journal read cannot overwrite a newer manual check',async()=>{
 const b=browser();await b.tick();await openStartPlan(b);
 b.routes['/api/v1/execute']=()=>jobReply('accepted');
 b.routes['/api/v1/recent']=()=>[jobReply('running')];
 b.routes['/api/v1/action/status']=()=>jobReply('running');
 await b.get('execute').handlers.click();await b.tick();
 const held=heldReply();b.routes['/api/v1/recent']=held.route;
 const old=b.get('refresh').handlers.click();await held.waiting;
 b.routes['/api/v1/action/status']=()=>jobReply('succeeded');
 b.routes['/api/v1/recent']=()=>[jobReply('succeeded')];
 await checkButton(b).handlers.click();await b.tick();
 held.release([jobReply('running')]);await old;await b.tick();
 assert.match(b.get('actionResult').textContent,/Verified complete/);
 assert.match(b.get('recentRows').textContent,/Verified complete/);
 assert.equal(checkButton(b),undefined);
 assert.equal(b.calls.filter(c=>c.url==='/api/v1/execute').length,1);
});

test('templates retain configuration reads without unusable power buttons',async()=>{
 const b=browser();await b.tick();
 b.snapshot.sites[0].guests.find(g=>g.vmid===100).isTemplate=true;
 await b.get('refresh').handlers.click();
 const buttons=b.rows('Alpha').flatMap(e=>b.walk(e,n=>n.tagName==='button')).map(e=>e.textContent);
 assert.ok(buttons.includes('Read guest configuration'));
 assert.ok(!buttons.includes('Start'));
});
