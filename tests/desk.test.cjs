'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../src/desk.html'), 'utf8');
const script = source.split('<script>')[1].split('/* ORBIT_RELEASE_MODULES */')[0];

// Exercise the real desk functions in an isolated frame, up to (but excluding)
// the initial DOM render and polling. No browser, filesystem or network in the VM.
function desk(locale) {
  const parent = {
    location: new URL('https://orbit-desk.invalid/'),
    document: {},
    Proxmox: { UserName: 'demo@pve', Utils: { authOK: () => true } },
  };
  const dialog = { open: false };
  const document = {
    addEventListener() {},
    querySelector(selector) {
      if (selector === 'dialog' || (selector === 'dialog[open]' && dialog.open)) return dialog;
      return null;
    },
  };
  const frame = {
    ownerDocument: parent.document,
    isConnected: true,
    matches: selector => selector === 'iframe.ob-desk',
    hasAttribute: key => key === 'srcdoc',
  };
  const context = vm.createContext({
    parent, document, frameElement: frame, location: {href: 'about:srcdoc'},
    locale, tr: (ru, en) => locale === 'en' ? en : ru,
    matchMedia: () => ({matches: false}),
    URLSearchParams, addEventListener() {}, setInterval() {}, clearInterval() {},
  });
  vm.runInContext('window=globalThis; frameElement.contentWindow=window;', context);
  vm.runInContext(script.replaceAll('__ORBIT_NODE__', 'pve'), context);
  const evaluate = expression => vm.runInContext(expression, context);
  return {parent, dialog, frame, evaluate, context};
}

test('every desk label with Cyrillic text has an explicit English counterpart', () => {
  const untranslated = source.replace(/\btr\('([^']+)','([^']+)'\)/g, (_, ru, en) => {
    assert.doesNotMatch(en, /\p{Script=Cyrillic}/u, ru);
    assert.ok(ru.trim() && en.trim());
    return '';
  });
  assert.equal(untranslated.match(/.{0,30}\p{Script=Cyrillic}.{0,50}/u)?.[0], undefined);
});

for (const locale of ['ru', 'en']) {
  test(locale + ' guest identity checks, statuses and units keep their semantics', () => {
    const {evaluate} = desk(locale);
    const model = evaluate('orbit61');
    const guest = {
      type: 'qemu', id: 'qemu/101', vmid: 101, node: 'pve', name: 'Проект',
      rtime: 100, uid: 'aaaaaaaaaaaaaaaaaaaa', status: 'running',
    };
    const list = [guest, {...guest, vmid: 102, id: 'qemu/102', uid: null}];
    const ids = model.index(list, false);
    assert.equal(ids.get(guest), 'verified');
    assert.equal(ids.get(list[1]), 'unknown');
    assert.equal(model.index(list, true).get(guest), 'stale');
    assert.equal(model.index([...list, guest], false).get(guest), 'unknown');
    assert.match(model.hint(list, false, ids), locale === 'ru' ? /1 из 2/ : /1 of 2/);
    assert.equal(evaluate("statusHTML('online')"), locale === 'ru' ? 'В сети' : 'Online');
    assert.equal(evaluate("statusHTML('<b>')"), '&lt;b&gt;');
    assert.equal(evaluate('gb(1.5 * 2**30)'), locale === 'ru' ? '1,5 ГиБ' : '1.5 GiB');
    assert.equal(evaluate("unit(2500,'MHz')").endsWith(locale === 'ru' ? 'МГц' : 'MHz'), true);
    assert.match(evaluate('opsHealth64').guests(list)[0].title, /^Проект · VM 101$/);
    assert.equal(evaluate('guestPath')(guest), 'nodes/pve/qemu/101');
    assert.equal(evaluate('net65Model').path(guest), 'nodes/pve/qemu/101/config?current=1');
  });

  test(locale + ' journal diagnostics use task outcomes independent of translated text', () => {
    const {evaluate} = desk(locale);
    const start = 1_800_000_000;
    const task = {
      node: 'pve', type: 'vzdump', id: '101', status: 'failed (details omitted)',
      upid: 'UPID:pve:00000000:00000000:' + start.toString(16) + ':vzdump:101:demo@pve:',
      starttime: start, endtime: start + 10,
    };
    const journal = evaluate('opsJournal64').parse([task, task], start + 30);
    assert.equal(journal.duplicates, 1);
    assert.equal(journal.failures.length, 1);
    assert.equal(journal.archiveEvidence, 'not_checked');
    const result = evaluate('diag65').diagnostics({resources: [], journal}).at(-1);
    assert.equal(result.lines[0], journal.failures[0]);
    assert.match(result.lines[0], locale === 'ru' ? /ошибка задания/ : /task failed/);
    assert.doesNotMatch(result.lines[0], /details omitted|demo@pve|UPID/);
  });
}

test('language transfer excludes actions, sensitive data and invalid view options', () => {
  const {evaluate, dialog, context} = desk('en');
  const rawSearch = '"><img src=x>';
  context.query = rawSearch;
  evaluate("q=query;filter=2;status61='running';guestID=101;notice='temporary';");
  const state = context.orbitLanguageState();
  assert.ok(Object.isFrozen(state));
  assert.deepEqual(Object.keys(state).sort(), [
    'category','density','direction','filter','guestRange','hostRange','mode','orderKey','q','status61'
  ]);
  assert.equal(state.q, rawSearch);
  assert.doesNotMatch(evaluate('guestFilters()'), /<img/);
  const restore = evaluate('restoreView');
  for (const bad of [{mode: 9}, {q: 'a'.repeat(257)}, {orderKey: '__proto__'}, {category: -1},
    {hostRange: '1'}, {guestRange: 7}, {filter: 4}, {status61: 'constructor'}, {density: 'bad'}]) {
    assert.equal(restore(0, {...state, ...bad}), false);
  }
  dialog.open = true;
  assert.equal(context.orbitCanSwitchLanguage(), false);
  assert.equal(context.orbitLanguageState(), null);
  dialog.open = false;
  evaluate('pending=true');
  assert.equal(context.orbitCanSwitchLanguage(), false);
  assert.equal(context.orbitLanguageState(), null);
});

test('desk revocation blocks refresh and switching across sign-out or account changes', async () => {
  for (const change of ['logout', 'switch', 'detached']) {
    const {context, parent, frame, evaluate} = desk('en');
    assert.equal(context.orbitCanSwitchLanguage(), true);
    if (change === 'logout') parent.Proxmox.Utils.authOK = () => false;
    if (change === 'switch') parent.Proxmox.UserName = 'next@pve';
    if (change === 'detached') frame.isConnected = false;
    assert.equal(context.orbitCanSwitchLanguage(), false);
    parent.Proxmox.Utils.authOK = () => true;
    parent.Proxmox.UserName = 'demo@pve';
    frame.isConnected = true;
    assert.equal(context.orbitLanguageState(), null);
    await evaluate('sync(true)');
    await assert.rejects(evaluate("api('cluster/resources')"), /session or data changed/);
  }
});

test('fallback storage capacity bars use the disk metric rather than CPU',()=>{
 const {evaluate}=desk('en');
 const html=evaluate("orbit61.storage([{type:'storage',storage:'local',node:'pve',status:'available',disk:25,maxdisk:100}],false)");
 assert.match(html,/data-metric="disk"/);
 assert.match(html,/background:var\(--metric-disk\)/);
});

test('missing node capacities remain unknown in both locales and header meters',()=>{
  for(const locale of ['ru','en']){
    const {evaluate,context,parent}=desk(locale);
    const measurements=[];
    parent.OrbitVE={meters:value=>measurements.push(value)};
    context.sample={id:'node/pve',type:'node',node:'pve',status:'online',cpu:.23,
      mem:null,maxmem:2**30,disk:null,maxdisk:2**40};
    evaluate('rows=[sample];last=Date.now();sensorStatus()');
    assert.equal(measurements[0][3],null,'missing RAM ratio must not become zero in the header');
    assert.doesNotMatch(evaluate('overview(sample,[])'),locale==='en'?/0\.0 %/:/0,0 %/);
    assert.equal(evaluate("bar(null,'ram')"),'');
    assert.equal(evaluate("bar(-1,'ram')"),'');
    assert.match(evaluate("bar(0,'ram')"),/width:0%/);
    context.sample.mem=0;
    evaluate('sensorStatus()');
    assert.equal(measurements[1][3],0,'measured zero is distinct from missing');
    context.sample.mem=2**31;
    evaluate('sensorStatus()');
    assert.equal(measurements[2][3],null,'impossible utilization must remain unknown');
  }
});

function pollingDesk(render=false){
  const fixture=desk('en'),{evaluate,context,parent}=fixture;
  const els=render?mountOverviewFixture(fixture):null;
  let ready=0, response={ok:true,status:200,data:[]},failure=null;
  parent.orbitReady=()=>{ready++;};
  Object.assign(context,{AbortController,setTimeout,clearTimeout,fetch:async()=>{
    if(failure)throw failure;
    return {ok:response.ok,status:response.status,json:async()=>structuredClone({data:response.data})};
  }});
  // Time and API data are controlled locally. Most poll tests do not need
  // presentation; tests of overview recovery exercise the real paint path.
  if(!render)evaluate('paint=()=>{}');
  evaluate('Date.now=()=>clock');
  context.clock=1_800_000_000_000;
  context.monotonicClock=100000;
  context.performance={now:()=>context.monotonicClock};
  return {...fixture,els,replies:()=>ready,async poll(data){
    context.clock+=5000;context.monotonicClock+=5000;failure=null;response={ok:true,status:200,data};await evaluate('sync()');
  },async reject(status){
    context.clock+=5000;context.monotonicClock+=5000;failure=null;response={ok:false,status};await evaluate('sync()');
  },async timeout(){
    context.clock+=5000;context.monotonicClock+=5000;failure=Error('timeout');await evaluate('sync()');
  }};
}

test('counter rates require two valid samples including uptime',async()=>{
  const f=pollingDesk();
  const valid={id:'qemu/101',type:'qemu',vmid:101,node:'pve',status:'running',uptime:10,netin:100,netout:100,diskread:10};
  const missingTime={...valid,netin:200,netout:200,diskread:20};delete missingTime.uptime;
  await f.poll([missingTime]);
  await f.poll([{...valid,uptime:20,netin:300,netout:300,diskread:30}]);
  assert.equal(f.evaluate('rows[0].netinRate'),undefined);
  await f.poll([{...valid,uptime:25,netin:-1,netout:400,diskread:40}]);
  assert.equal(f.evaluate('rows[0].netoutRate'),20,'ordinary counter increase still produces a rate');
  await f.poll([{...valid,uptime:30,netin:400,netout:500,diskread:50}]);
  assert.equal(f.evaluate('rows[0].netinRate'),undefined,'negative previous counter must not create throughput');
  await f.poll([{...valid,uptime:2,netin:800,netout:900,diskread:80}]);
  assert.equal(f.evaluate('rows[0].netoutRate'),undefined,'reboot invalidates rate pairing');
});

test('malformed resource rows cannot become a fresh snapshot; empty and partial valid inventories can',async()=>{
  const f=pollingDesk();
  await f.poll([{id:'node/pve',type:'node',node:'pve',status:'online'}]);
  assert.equal(f.replies(),1);
  const old=f.evaluate('last');
  await f.poll([true]);
  assert.equal(f.replies(),1);
  assert.equal(f.evaluate('last'),old);
  assert.equal(f.evaluate('stale()'),true);
  assert.equal(f.evaluate('rows.length'),1);
  await f.reject(403);
  assert.match(f.evaluate('error'),/Insufficient permissions/);
  assert.equal(f.evaluate('stale()'),true);
  await f.timeout();
  assert.equal(f.evaluate('stale()'),true);
  await f.reject(401);
  assert.match(f.evaluate('error'),/session/);
  assert.equal(f.evaluate('stale()'),true);
  await f.poll([]);
  assert.equal(f.replies(),2);
  assert.equal(f.evaluate('rows.length'),0);
  assert.equal(f.evaluate('stale()'),false);
});

test('shell-side readout never scales missing CPU or RAM into zero',()=>{
  const shellScript=fs.readFileSync(path.join(__dirname,'../src/panel.js'),'utf8').split('function updateInfo(){')[1].split('\nlet tries=0')[0];
  const el=()=>({hidden:false,classList:{toggle(){}},innerHTML:''});
  const nodes=Object.fromEntries(['.sh-info','#sh-inspect','#sh-readings','.sh-note'].map(key=>[key,el()]));
  const context=vm.createContext({
    $:key=>nodes[key],shellView:true,infoOpen:true,split:false,
    shellNow:()=>({node:'pve'}),hostName:()=> 'pve',setLabel(){},text(){},
    tr:(ru,en)=>en,language:{value:'en'},metrics:{load:null,used:null,ram:2**30},
  });
  vm.runInContext('function updateInfo(){'+shellScript+'; updateInfo()',context);
  assert.doesNotMatch(nodes['#sh-readings'].innerHTML,/>0 (?:%|GiB)</);
  assert.doesNotMatch(nodes['#sh-readings'].innerHTML,/sh-gauge/);
  context.metrics={load:0,used:0,ram:2**30};
  vm.runInContext('updateInfo()',context);
  assert.match(nodes['#sh-readings'].innerHTML,/>0 %</);
  assert.match(nodes['#sh-readings'].innerHTML,/>0 GiB</);
});

test('ACL denial hides inventory, detail caches, and prevents denied-context history reads',async()=>{
  for(const status of [401,403]){
    const f=pollingDesk();
    const guest={type:'qemu',id:'qemu/101',vmid:101,node:'pve',name:'synthetic guest',uptime:10,status:'running'};
    await f.poll([guest,{id:'node/pve',type:'node',node:'pve',status:'online'}]);
    f.evaluate("records={hour:{points:[{t:1,r:{cpu:.3}}]}};info={cpuinfo:{model:'synthetic'}};mediaInfo=[{model:'synthetic'}];gfxLabel='synthetic';gpuChecked=true;hostHistory=[{cpu:.3}];guestCache.set('pve/qemu/101',{hour:{points:[]}});guestID=101;guestContext='pve/qemu/101'");
    await f.reject(status);
    assert.equal(f.evaluate('rows.length'),0,'denied response must not retain visible inventory');
    assert.equal(f.evaluate('last'),0);
    assert.equal(f.evaluate('prev.size'),0);
    assert.equal(f.evaluate('hostHistory.length'),0);
    assert.equal(f.evaluate('Object.keys(info).length'),0);
    assert.equal(f.evaluate('Object.keys(records).length'),0);
    assert.equal(f.evaluate('mediaInfo.length'),0);
    assert.equal(f.evaluate('gfxLabel'),'');
    assert.equal(f.evaluate('guestCache.size'),0);
    assert.equal(f.evaluate('guestID'),0);
    assert.equal(f.evaluate('stale()'),true);
    await assert.rejects(f.evaluate("api('nodes/pve/status')"),/session or data changed/);
    await f.timeout();
    assert.equal(f.evaluate('rows.length'),0,'a timeout cannot recover denied data');
    await f.poll([{...guest,netin:200}]);
    assert.equal(f.evaluate('rows.length'),1);
    assert.equal(f.evaluate('stale()'),false);
    assert.equal(f.evaluate('rows[0].netinRate'),undefined);
  }
});

test('native overview identifies guest count as permission-scoped in both languages',()=>{
  for(const locale of ['ru','en']){
    const {evaluate}=desk(locale);
    const markup=evaluate("overview({node:'pve',status:'online'},[{status:'running'}])");
    assert.match(markup,locale==='en'?/guests visible to the current account/i:/гостей, видимых текущей учётной записи/i);
  }
});

test('denied detail endpoints remove their previously visible cached details',async()=>{
  for(const status of [401,403]){
    const {evaluate,context}=desk('en');
    Object.assign(context,{AbortController,setTimeout,clearTimeout,fetch:async()=>({ok:false,status})});
    evaluate("charts=()=>{};mode=1;hostRange=windowIndex=1;category=0;last=Date.now();records={hour:{points:[{t:1,r:{cpu:.3}}],time:last}};info={cpuinfo:{model:'synthetic'}};gfxLabel='synthetic';gpuChecked=true;mediaInfo=[{model:'synthetic'}]");
    await evaluate('updateHistory(true)');
    assert.equal(evaluate('records.hour'),undefined);
    assert.equal(evaluate('Object.keys(info).length'),0);
    assert.equal(evaluate('gfxLabel'),'');
    assert.equal(evaluate('mediaInfo.length'),0);
    evaluate("rows=[{type:'qemu',id:'qemu/101',vmid:101,node:'pve',name:'synthetic guest',uptime:10,status:'running'}];category=7;guestID=101;guestContext='pve/qemu/101';guestCache.set(guestContext,{hour:{points:[{t:1,r:{cpu:.3}}],time:last}})");
    await evaluate('updateGuest(true)');
    assert.equal(evaluate('guestCache.has(guestContext)'),false);
  }
});

test('late JSON after resource request timeout cannot mark an inventory fresh',async()=>{
  const {evaluate,context,parent}=desk('en');
  let expire,ready=0;
  parent.orbitReady=()=>ready++;
  Object.assign(context,{AbortController,setTimeout:fn=>{expire=fn;return 0},clearTimeout:()=>{},
    fetch:async()=>({ok:true,status:200,json:async()=>{expire();return {data:[{id:'node/new',type:'node',node:'new'}]}}})});
  evaluate("paint=()=>{};rows=[{id:'node/pve',type:'node',node:'pve'}];last=Date.now()-1");
  const old=evaluate('last');
  await evaluate('sync()');
  assert.equal(ready,0);
  assert.equal(evaluate('rows[0].id'),'node/pve');
  assert.equal(evaluate('last'),old);
  assert.equal(evaluate('stale()'),true);
});


test('malformed scalar resource fields cannot enter the Native renderer',async()=>{
 const f=pollingDesk();
 const guest={type:'qemu',id:'qemu/101',vmid:101,node:'pve',name:'Harmless guest',status:'running',uptime:10};
 await f.poll([guest]);assert.equal(f.replies(),1);
 // JSON values of the wrong shape, not executable strings. String/Number coercion of
 // some objects throws in rendering; unverified guest IDs must not bind controls.
 for(const field of ['name','vmid','tags','maxcpu','mem','node']){
  const wrong={...guest,[field]:{toString:null,valueOf:null}};
  await f.poll([wrong]);
  assert.equal(f.replies(),1,field+' malformed value must not commit a new sample');
  assert.equal(f.evaluate('rows[0].name'),'Harmless guest');
  assert.equal(f.evaluate('stale()'),true);
  assert.match(f.evaluate('error'),/Invalid resource data/);
 }
 await f.poll([{...guest,mem:null,uptime:null,name:null}]);
 assert.equal(f.replies(),2,'valid partial measurements still accepted');
 assert.equal(f.evaluate('rows.length'),1);
 await f.poll([]);
 assert.equal(f.replies(),3,'an empty valid inventory is not an error');
});

test('native formatting treats impossible or missing bytes, rates and uptime as unknown',()=>{
 for(const locale of ['ru','en']){
  const {evaluate}=desk(locale);
  for(const expression of ['gb(-1)','gb(null)','gb("1024")','rate(-1)','rate(null)','uptime(-1)','uptime("bad")','uptime(null)','uptime(Infinity)']){
   assert.equal(evaluate(expression),'—',expression);
  }
  assert.notEqual(evaluate('gb(0)'),'—','actual zero bytes remain numeric');
  assert.notEqual(evaluate('rate(0)'),'—','actual zero rate remains numeric');
  assert.notEqual(evaluate('uptime(0)'),'—','zero seconds is a valid observation');
 }
});

test('untrusted display names and statuses remain literal escaped text in Native cards and lists',()=>{
 const {evaluate,context}=desk('en');
 const canary='QA <audit-canary> & "literal"';
 context.guest={type:'qemu',id:'qemu/101',vmid:101,node:'pve',name:canary,status:canary,tags:canary,mem:null};
 context.store={type:'storage',id:'storage/pve/local',node:'pve',storage:canary,status:canary};
 for(const rendered of [
  evaluate('table([guest])'),
  evaluate("rows=[guest];guestCards()"),
  evaluate('orbit61.storage([store],false)')
 ]){
  assert.doesNotMatch(rendered,/<audit-canary>/);
  assert.match(rendered,/&lt;audit-canary&gt; &amp; &quot;literal&quot;/);
 }
});

test('guest facets use visible, unique exact node names and semicolon-delimited tags',()=>{
  const {evaluate}=desk('en');
  const model=evaluate('typeof guestFacets==="undefined" ? null : guestFacets');
  assert.ok(model,'overview facet model must exist');
  const list=[
    {type:'qemu',node:'west',tags:'prod-web; prod ;prod'},
    {type:'lxc',node:'west-2',tags:'prod-web;infra'},
    {type:'qemu',node:'west',tags:''},
    {type:'qemu',node:'west',tags:null},
    {type:'qemu',node:null,tags:'   ; '}
  ];
  const options=model.options(list);
  assert.deepEqual([...options.node],['west','west-2']);
  assert.deepEqual([...options.tag],['infra','prod','prod-web']);
  const hits=(node,tag)=>list.map((g,i)=>model.match(g,node,tag)?i:null).filter(x=>x!==null);
  assert.deepEqual(hits('=west','=prod'),[0]);
  assert.deepEqual(hits('=west-2','=prod'),[]);
  assert.deepEqual(hits('','=prod-web'),[0,1]);
  assert.deepEqual(hits('=west','-'),[2,3]);
  assert.deepEqual(hits('','-'),[2,3,4]);
  assert.deepEqual(hits('!',''),[]);
  assert.deepEqual(hits('','!'),[]);
});

test('removed exact facets become anonymous missing choices, never wildcard matches',()=>{
  const {evaluate}=desk('en');
  const model=evaluate('typeof guestFacets==="undefined" ? null : guestFacets');
  assert.ok(model,'overview facet model must exist');
  const available=['a','a2'];
  assert.equal(model.reconcile('=a',available),'=a');
  assert.equal(model.reconcile('=a1',available),'!');
  assert.equal(model.reconcile('!',available),'!');
  assert.equal(model.reconcile('',[]),'');
  assert.equal(model.reconcile('-',[]),'-');
});

test('guest overview exposes localized, labeled native selects, reset and snapshot status',()=>{
 for(const lang of ['en','ru']){
  const {evaluate}=desk(lang),html=evaluate('guestFilters()');
  for(const id of ['facet-node','facet-tag','facet-reset','guest-results'])assert.ok(html.includes('id="'+id+'"'),id);
  assert.match(html,lang==='en'?/Filter by node/:/Фильтр по узлу/);
  assert.match(html,lang==='en'?/Filter by tag/:/Фильтр по тегу/);
  assert.match(html,/id="guest-results" role="status"/);
 }
});

test('result counts distinguish stale snapshots, account-visible emptiness, filters, and unavailable inventory',()=>{
 for(const lang of ['en','ru']){
  const {evaluate}=desk(lang);
  const describe=evaluate('typeof describeGuestResults==="function" ? describeGuestResults : null');
  assert.ok(describe,'guest result summary is present');
  const label=(shown,total,age,hasSample)=>describe(shown,total,age,hasSample);
  assert.match(label(0,0,true,false),lang==='en'?/Guest list unavailable/:/Список гостей недоступен/);
  assert.match(label(0,0,false,true),lang==='en'?/No visible guests/:/Нет видимых гостей/);
  assert.match(label(0,9,false,true),lang==='en'?/No matching guests/:/Нет совпадений/);
  assert.match(label(1,9,false,true),/1.*9/);
  assert.match(label(1,9,true,true),lang==='en'?/Last snapshot/:/Последний снимок/);
  assert.match(label(0,9,true,true),lang==='en'?/Last snapshot/:/Последний снимок/);
 }
});

test('facet option refresh keeps stable option elements and drops removed labels',()=>{
 const {evaluate,context}=desk('en');
 const update=evaluate('typeof paintFacetSelect==="function" ? paintFacetSelect : null');
 assert.ok(update,'native selects must be refreshed in place');
 const select={options:[],value:'',replaceChildren(...nodes){this.options=nodes;}};
 context.document.createElement=()=>({});
 update(select,'node',['west','west-2'],'=west');
 assert.deepEqual(select.options.map(o=>o.value),['','=west','=west-2']);
 assert.equal(select.value,'=west');
 const stable=select.options;
 update(select,'node',['west','west-2'],'=west-2');
 assert.equal(select.options,stable,'ordinary poll cannot rebuild options or interrupt keyboard navigation');
 update(select,'node',['west-2'],'!');
 assert.equal(select.value,'!');
 assert.ok(select.options.every(o=>o.textContent!=='west'));
 update(select,'tag',['Dash & QA','prod'],'-');
 assert.deepEqual(select.options.map(o=>o.value),['','-','=Dash & QA','=prod']);
 assert.equal(select.options[2].textContent,'Dash & QA');
});

test('same-session 401 or 403 anonymizes exact filters and recovery never widens the guest list',async()=>{
 for(const status of [401,403]){
  const f=pollingDesk(true),{els,evaluate}=f;
  const g={id:'qemu/101',type:'qemu',vmid:101,node:'west',tags:'private',name:'app-selected',status:'running'};
  const other={id:'qemu/102',type:'qemu',vmid:102,node:'west2',tags:'unrelated',name:'app-other',status:'running'};
  const node=els.get('#facet-node'),tag=els.get('#facet-tag'),items=els.get('#items'),summary=els.get('#guest-results');
  await f.poll([g,other]);
  evaluate("facetNode='=west';facetTag='=private';paint()");
  assert.match(items.innerHTML,/app-selected/);
  assert.doesNotMatch(items.innerHTML,/app-other/);
  await f.reject(status);
  assert.equal(evaluate('facetNode + facetTag'),'!!','discard labels without widening the selected scope');
  assert.equal(node.value,'!');
  assert.equal(tag.value,'!');
  assert.doesNotMatch(JSON.stringify([node.options,tag.options]),/west|private|unrelated/);
  assert.doesNotMatch(items.innerHTML,/app-selected|app-other/);
  assert.match(summary.textContent,/Guest list unavailable/);
  await f.timeout(); // transport errors must not unbind the selection
  await f.reject(403); // repeated ACL denial must preserve the tombstone
  await f.poll([g,other]);
  assert.equal(evaluate('facetNode + facetTag'),'!!');
  assert.match(summary.textContent,/No matching guests.*0 of 2/);
  assert.doesNotMatch(items.innerHTML,/app-selected|app-other/);
  evaluate('clearGuestFilters()');
  assert.match(items.innerHTML,/app-selected/);
  assert.match(items.innerHTML,/app-other/);
  assert.match(summary.textContent,/2 of 2/);
 }
});

test('same-session denial preserves semantic no-tags selection and anonymous recovery remains account-local',async()=>{
 const f=pollingDesk(true),{els,evaluate,parent}=f;
 const plain={id:'qemu/101',type:'qemu',vmid:101,node:'west',name:'app-plain',status:'running'};
 const tagged={...plain,id:'qemu/102',vmid:102,tags:'private',name:'app-tagged'};
 await f.poll([plain,tagged]);
 evaluate("facetTag='-';paint()");
 const items=els.get('#items'),summary=els.get('#guest-results');
 assert.match(items.innerHTML,/app-plain/);
 assert.doesNotMatch(items.innerHTML,/app-tagged/);
 await f.reject(403);
 assert.equal(els.get('#facet-node').value,'');
 assert.equal(els.get('#facet-tag').value,'-');
 await f.poll([plain,tagged]);
 assert.match(summary.textContent,/1 of 2/);
 assert.match(items.innerHTML,/app-plain/);
 assert.doesNotMatch(items.innerHTML,/app-tagged/);
 evaluate("facetNode='=west';facetTag='=private';paint()");
 parent.Proxmox.UserName='different@pve';
 assert.equal(evaluate('currentSession()'),false);
 assert.equal(evaluate('facetNode + facetTag'),'','no retained facet state from a revoked account');
 parent.Proxmox.UserName='demo@pve';
 assert.equal(evaluate('currentSession()'),false,'a revoked frame cannot resume');
});

test('switching languages with an exact filter warns before discarding the local scope',()=>{
 const {evaluate,context,parent}=desk('en');let switched=0;
 parent.OrbitVE={language:()=>++switched};
 assert.equal(evaluate('typeof facetNode'),'string');
 const btn={};context.document.querySelector=selector=>selector==='#orb-language-confirm'?btn:null;
 evaluate("modal=(title,body)=>{globalThis.dialogBody=body};facetNode='=west';requestDeskLanguageChange()");
 assert.equal(switched,0);
 assert.match(context.dialogBody,/node and tag filters/i);
 assert.ok(!context.dialogBody.includes('west'));
});

function mountOverviewFixture({context,frame}){
 const doc=context.document,els=new Map();frame.getClientRects=()=>[{}];
 for(const selector of ['#status','#warning','#notice','#nodes','#items','#filters','#identity61',
  '#facet-node','#facet-tag','#facet-reset','#guest-results','.search input']){
  els.set(selector,{dataset:{},innerHTML:'',textContent:'',value:'',options:[],
   querySelector(){return null;},replaceChildren(...nodes){this.options=nodes;},
   removeAttribute(){delete this.dataset.signature;},focus(){doc.activeElement=this;}});
 }
 doc.querySelector=k=>els.get(k)??null;doc.querySelectorAll=()=>[];doc.createElement=()=>({});
 doc.body={classList:{toggle(){}}};context.OrbitSettings={read:()=>({interval:5})};
 return els;
}
test('actual overview paint combines type, state, search and facets and never widens a missing scope',()=>{
 const fixture=desk('en'),{context,evaluate}=fixture,els=mountOverviewFixture(fixture);
 const rows=[
  {id:'qemu/101',vmid:101,type:'qemu',name:'web-front',tags:'prod-web',node:'west',status:'running'},
  {id:'qemu/102',vmid:102,type:'qemu',name:'web-api',tags:'prod',node:'west',status:'running'},
  {id:'lxc/103',vmid:103,type:'lxc',name:'web-db',tags:'prod',node:'west',status:'running'},
  {id:'qemu/104',vmid:104,type:'qemu',name:'web-test',tags:'prod',node:'west2',status:'running'},
  {id:'qemu/105',vmid:105,type:'qemu',name:'web-old',tags:'prod',node:'west',status:'stopped'},
  {id:'qemu/106',vmid:106,type:'qemu',name:'jobs',tags:'prod',node:'west',status:'running'}
 ];
 context.fixture=rows;
 evaluate("rows=fixture;last=Date.now();q='web';filter=1;status61='running';facetNode='=west';facetTag='=prod';paint()");
 const items=els.get('#items'),summary=els.get('#guest-results');
 assert.match(items.innerHTML,/web-api/);
 assert.doesNotMatch(items.innerHTML,/web-front|web-db|web-test|web-old|jobs/);
 assert.match(summary.textContent,/1 of 6/);
 evaluate("rows=rows.filter(g=>g.node!=='west');paint()");
 assert.equal(els.get('#facet-node').value,'!');
 assert.equal(els.get('#facet-node').options.some(o=>o.textContent==='west'),false);
 assert.doesNotMatch(items.innerHTML,/web-test/);
 assert.match(summary.textContent,/No matching guests.*0 of 1/);
 evaluate('clearGuestFilters()');
 assert.match(items.innerHTML,/web-test/);
 assert.equal(els.get('#facet-reset').disabled,true);
 assert.match(summary.textContent,/1 of 1/);
 evaluate("error='unavailable';paint()");
 assert.match(summary.textContent,/Last snapshot.*1 of 1/);
});

test('empty permitted inventory uses one accurate result message in either view and locale',()=>{
 for(const lang of ['en','ru']){
  const fixture=desk(lang),els=mountOverviewFixture(fixture),{evaluate}=fixture;
  evaluate('rows=[];last=Date.now();paint()');
  assert.match(els.get('#guest-results').textContent,lang==='en'?/No visible guests/:/Нет видимых гостей/);
  const oldFooter=lang==='en'?/No guests match the selected filters/:/Нет доступных машин по выбранному фильтру/;
  assert.doesNotMatch(els.get('#items').innerHTML,oldFooter);
  evaluate("density='grid';paint()");
  assert.doesNotMatch(els.get('#items').innerHTML,oldFooter);
 }
});

test('Native vCPU rendering preserves valid counts without coercing booleans or malformed scalars',()=>{
 const fixture=desk('en'),{context,evaluate}=fixture,els=mountOverviewFixture(fixture);
 const cases=[
  [true,'—'],[false,'—'],['unreported','—'],['1.5','—'],[1.5,'—'],[-1,'—'],['-1','—'],
  ['4\n','—'],['04','—'],['','—'],[null,'—'],[undefined,'—'],
  [Infinity,'—'],[Number.MAX_SAFE_INTEGER+1,'—'],[0,'0'],['0','0'],[4,'4'],['4','4']
 ];
 for(const [maxcpu,display] of cases){
  context.guest={type:'qemu',id:'qemu/101',vmid:101,node:'pve',name:'app-cpu',status:'stopped',maxcpu};
  context.host={type:'node',id:'node/pve',node:'pve',status:'online',maxcpu};
  const get=(html,suffix)=>html.match(new RegExp('([^<> ]+) '+suffix))?.[1];
  evaluate("rows=[guest];last=Date.now();density='table';paint()");
  assert.equal(get(els.get('#items').innerHTML,'vCPU'),display,String(maxcpu)+': stopped list');
  evaluate("density='grid';paint()");
  assert.equal(get(els.get('#items').innerHTML,'vCPU'),display,String(maxcpu)+': card');
  assert.equal(get(evaluate('guestCards()'),'vCPU'),display,String(maxcpu)+': guest history card');
  assert.equal(get(evaluate('overview(host,[])'),'threads'),display,String(maxcpu)+': host overview');
  evaluate("modal=(title,body)=>{globalThis.facetDialogBody=body};more(101)");
  assert.equal(get(context.facetDialogBody,'vCPU'),display,String(maxcpu)+': details dialog');
  const passport=evaluate('opsHealth64.passport(opsHealth64.guests(rows)[0])');
  assert.equal(get(passport.find(v=>v.startsWith('CPU:')),'vCPU'),display,String(maxcpu)+': server-center guest passport');
 }
});

const worksheetGuests=()=>Array.from({length:5},(_,i)=>({
 id:(i===1?'lxc/':'qemu/')+(101+i),vmid:101+i,type:i===1?'lxc':'qemu',node:'pve',
 name:'work-'+i,uid:'abcde'[i].repeat(20),rtime:12345+i,
 status:i===1?'stopped':'running',maxcpu:i+1,maxmem:2**30*(i+1),maxdisk:2**30*(i+5),tags:'demo;tag'+i
}));

test('worksheet choices require unique visible resource identities even if conflicts are filtered out',()=>{
 const {evaluate}=desk('en'),model=evaluate('typeof worksheetModel==="undefined"?null:worksheetModel');
 assert.ok(model,'worksheet model is present');
 const [a,b,c,d,e]=worksheetGuests(),all=[a,b,c,{...d,uid:null,rtime:null},{...e,template:1}];
 const modelView=model.reconcile(all,all,[],false,1000,1000,1000,1000);
 assert.deepEqual([...modelView.choices].map(x=>x.guest.id),[a.id,b.id,c.id,d.id]);
 assert.deepEqual([...modelView.choices].map(x=>x.verified),[true,true,true,false]);
 const choice=modelView.choices[0],wanted=model.add(all,all,[],choice.key,false,1000,1000,1000,1000);
 assert.equal(model.reconcile(all,[a],wanted,false,1000,1000,1000,1000).selected.length,1);
 for(const replacement of [{...a,uid:'z'.repeat(20)},{...a,rtime:999},
  {...a,node:'other'},{...a,type:'lxc',id:'lxc/101'},{...a,rtime:null}]){
  const next=[replacement,...all.slice(1)];
  assert.equal(model.reconcile(next,next,wanted,false,2000,2000,2000,2000).selected.length,0);
 }
 const conflict=[...all,{...a,node:'other'}];
 assert.equal(model.reconcile(conflict,[a],wanted,false,1000,1000,1000,1000).choices.length,0);
 assert.equal(model.reconcile([...all,{...b,uid:a.uid}],[a],wanted,false,1000,1000,1000,1000).choices.length,0);
 assert.equal(model.reconcile(all,[b],wanted,false,1000,1000,1000,1000).selected.length,0,'hidden by the visible filter');
 assert.equal(model.reconcile(all,all,wanted,true,1000,1000,1000,1000).choices.length,0,'no stale choices');
 assert.equal(model.reconcile(all,all,wanted,true,1000,1000,1000,1000).selected.length,0);
});

test('worksheet addition is deliberate, exact and limited to three distinct visible guests',()=>{
 const {evaluate}=desk('en'),model=evaluate('typeof worksheetModel==="undefined"?null:worksheetModel');
 assert.ok(model,'worksheet model is present');
 const all=worksheetGuests(),choices=model.reconcile(all,all,[],false,1000,1000,1000,1000).choices;
 let wanted=[];
 for(const x of choices)wanted=[...model.add(all,all,wanted,x.key,false,1000,1000,1000,1000)];
 assert.equal(wanted.length,3);
 assert.deepEqual(wanted.map(x=>x.key),[choices[0].key,choices[1].key,choices[2].key]);
 assert.deepEqual([...model.add(all,all,wanted,choices[0].key,false,1000,1000,1000,1000)],wanted);
 assert.equal(model.add(all,[all[1]],[],choices[0].key,false,1000,1000,1000,1000).length,0);
 assert.equal(model.add(all,all,[],choices[0].key,true,1000,1000,1000,1000).length,0);
 assert.equal(model.reconcile(all,all,[],false,1000,1000,1000,1000).selected.length,0,'no implicit selection');
});

test('missing UID/rtime supports only a short-lived frozen comparison with unchanged reported values',()=>{
 const {evaluate}=desk('en'),model=evaluate('typeof worksheetModel==="undefined"?null:worksheetModel');
 assert.ok(model,'worksheet model is present');
 const [a,b]=worksheetGuests(),weak={...a};delete weak.uid;delete weak.rtime;
 const view=model.reconcile([weak,b],[weak,b],[],false,1000,1000,1000,1000);
 assert.equal(view.choices[0].verified,false);
 const wanted=model.add([weak,b],[weak,b],[],view.choices[0].key,false,1000,1000,1000,1000);
 const retained=model.reconcile([weak,b],[weak,b],wanted,false,6000,6000,6000,6000).selected;
 assert.equal(retained.length,1,'ordinary unchanged refresh keeps the explicitly captured comparison');
 assert.equal(retained[0].capturedAt,1000,'must not relabel old snapshot as newly observed');
 assert.equal(model.reconcile([weak,b],[weak,b],wanted,false,17001,17001,17001,17001).selected.length,0,'original sample expired');
 for(const replacement of [{...weak,name:'reused-id'},{...weak,status:'stopped'},{...weak,tags:'other'},
  {...weak,maxcpu:99},{...weak,maxmem:null},{...weak,maxdisk:0},{...weak,node:'other'},
  {...weak,uid:a.uid,rtime:a.rtime},{...weak,uid:'malformed'}]){
  assert.equal(model.reconcile([replacement,b],[replacement,b],wanted,false,6000,6000,6000,6000).selected.length,0);
 }
 assert.equal(model.reconcile([weak,b],[b],wanted,false,6000,6000,6000,6000).selected.length,0);
});

test('worksheet markup is bilingual and the maintenance guidance is read-only',()=>{
 for(const lang of ['en','ru']){
  const {evaluate}=desk(lang),html=evaluate('guestFilters()');
  assert.match(html,/id="guest-worksheet"/);
  assert.match(html,/id="worksheet-pick"/);
  assert.match(html,/id="worksheet-all"/);
  assert.match(html,/id="worksheet-note" role="status"/);
  assert.match(html,lang==='en'?/Maintenance worksheet/:/Лист обслуживания/);
  assert.match(html,lang==='en'?/not proof of a restorable backup/i:/не подтверждает восстановление/i);
  assert.doesNotMatch(html,/onclick="(?:manage|openConsole|goGuest)\(/);
 }
});

function mountWorksheet(f){
 const doc=f.context.document,base=doc.querySelector.bind(doc),nodes={};
 doc.hasFocus=()=>true;
 const timers=new Map();let sequence=0;
 f.context.setTimeout=(fn,delay)=>{const id=++sequence;timers.set(id,{fn,delay});return id};
 f.context.clearTimeout=id=>timers.delete(id);
 f.worksheetTimers=timers;
 for(const id of ['guest-worksheet','worksheet-note','worksheet-pick','worksheet-add','worksheet-all','worksheet-clear','worksheet-cards']){
  nodes[id]={isConnected:true,open:true,value:'',options:[],disabled:false,textContent:'',innerHTML:'',
   replaceChildren(...opts){this.options=opts;this.value='';},querySelectorAll(){return [];},focus(){doc.activeElement=this;}};
 }
 doc.querySelector=k=>k.startsWith('#')&&nodes[k.slice(1)]||base(k);
 return nodes;
}

test('worksheet renders exact explicit capacities in one-shot and verified cards without inventing fields',async()=>{
 const f=pollingDesk(true),w=mountWorksheet(f);
 const [a,b,c]=worksheetGuests(),bad='QA <img src=x> & "check"';
 const weak={...b,uid:null,rtime:null,name:bad,maxcpu:true,maxmem:null,maxdisk:-1,tags:bad};
 await f.poll([a,weak,c]);
 assert.equal(f.evaluate('typeof guestWorksheet'),'object');
 assert.equal(w['worksheet-pick'].options.length,4,'actual weak guests can be selected');
 f.evaluate('guestWorksheet.compareVisible()');
 const html=w['worksheet-cards'].innerHTML;
 assert.match(html,/work-0/);assert.match(html,/work-2/);
 assert.match(html,/QA &lt;img src=x&gt; &amp; &quot;check&quot;/);
 assert.doesNotMatch(html,/<img|true vCPU/,'not a raw image or coerced boolean');
 assert.match(html,/1 vCPU/);assert.match(html,/1 GiB/);assert.match(html,/5 GiB/);
 assert.match(html,/— vCPU/);assert.match(html,/Snapshot/i);
 assert.match(w['worksheet-note'].textContent,/3.*3/);
 await f.poll([{...a,maxcpu:4},weak,c]);
 assert.match(w['worksheet-cards'].innerHTML,/4 vCPU/,'verified fields may refresh');
 assert.equal(f.evaluate('guestWorksheet.count()'),3,'unchanged weak capture remains until original expiry');
 await f.poll([{...a,maxcpu:4},{...weak,name:'new occupant'},c]);
 assert.doesNotMatch(w['worksheet-cards'].innerHTML,/QA|new occupant/,'weak identity change is never rebound');
 assert.equal(f.evaluate('guestWorksheet.count()'),2);
});

test('worksheet clears on actual filter hide, stale/recovery, ACL denial and account change',async()=>{
 const f=pollingDesk(true),w=mountWorksheet(f),all=worksheetGuests().slice(0,3);
 const selectAll=()=>f.evaluate('guestWorksheet.compareVisible()');
 const count=()=>f.evaluate('guestWorksheet.count()');
 await f.poll(all);
 assert.equal(f.evaluate('typeof guestWorksheet'),'object');
 selectAll();assert.equal(count(),3);
 f.evaluate("q='work-0';paint()");
 assert.equal(count(),1);
 assert.doesNotMatch(w['worksheet-cards'].innerHTML,/work-1|work-2/);
 f.evaluate('clearGuestFilters()');
 assert.equal(count(),1,'restored visibility never reselects guests');
 selectAll();
 await f.timeout();assert.equal(count(),0);assert.equal(w['worksheet-cards'].innerHTML,'');
 await f.poll(all);assert.equal(count(),0);
 selectAll();await f.reject(403);
 assert.equal(count(),0);assert.equal(w['worksheet-cards'].innerHTML,'');
 assert.ok(w['worksheet-pick'].options.every(o=>!String(o.textContent).includes('work-')));
 await f.poll(all);assert.equal(count(),0);
 selectAll();f.parent.Proxmox.UserName='changed@pve';
 assert.equal(f.evaluate('currentSession()'),false);
 assert.equal(count(),0);assert.equal(w['worksheet-cards'].innerHTML,'');
 assert.ok(w['worksheet-pick'].options.every(o=>!String(o.textContent).includes('work-')));
});

test('worksheet does not restore picks after hiding the worksheet, and stale clock clears selection independently of polls',async()=>{
 const f=pollingDesk(true),w=mountWorksheet(f),all=worksheetGuests().slice(0,3);
 await f.poll(all);
 assert.equal(f.evaluate('typeof guestWorksheet'),'object');
 f.evaluate('guestWorksheet.compareVisible()');assert.equal(f.evaluate('guestWorksheet.count()'),3);
 w['guest-worksheet'].open=false;f.evaluate('guestWorksheet.refresh()');
 assert.equal(f.evaluate('guestWorksheet.count()'),0);assert.equal(w['worksheet-cards'].innerHTML,'');
 w['guest-worksheet'].open=true;f.evaluate('guestWorksheet.refresh()');
 assert.equal(f.evaluate('guestWorksheet.count()'),0);
 f.evaluate('guestWorksheet.compareVisible()');assert.equal(f.evaluate('guestWorksheet.count()'),3);
 const expiry=[...f.worksheetTimers.values()].find(x=>x.delay>=16000);
 assert.ok(expiry,'worksheet schedules its own expiry instead of waiting for another successful poll');
 f.context.clock+=16001;expiry.fn();
 assert.equal(f.evaluate('guestWorksheet.count()'),0);assert.equal(w['worksheet-cards'].innerHTML,'');
});

test('worksheet rejects a future sample after local clock rollback and does not restore picks',async()=>{
 const f=pollingDesk(true),w=mountWorksheet(f),all=worksheetGuests().slice(0,3);
 await f.poll(all);
 f.evaluate('guestWorksheet.compareVisible()');assert.equal(f.evaluate('guestWorksheet.count()'),3);
 f.context.clock-=60000;f.evaluate('guestWorksheet.refresh()');
 assert.equal(f.evaluate('guestWorksheet.count()'),0);
 assert.equal(w['worksheet-cards'].innerHTML,'');
 f.context.clock+=60000;await f.poll(all);
 assert.equal(f.evaluate('guestWorksheet.count()'),0);
});

test('worksheet shows valid reported zero without turning malformed byte counts into capacities',async()=>{
 const f=pollingDesk(true),w=mountWorksheet(f);
 const [a,b]=worksheetGuests(),bad={...a,maxmem:1.5,maxdisk:Number.MAX_SAFE_INTEGER+1},zero={...b,maxmem:0,maxdisk:0};
 await f.poll([bad,zero]);f.evaluate('guestWorksheet.compareVisible()');
 const html=w['worksheet-cards'].innerHTML;
 assert.match(html,/<dt>RAM limit<\/dt><dd>—<\/dd>/);
 assert.match(html,/<dt>Reported disk capacity<\/dt><dd>—<\/dd>/);
 assert.match(html,/<dt>RAM limit<\/dt><dd>0 GiB<\/dd>/);
 assert.match(html,/<dt>Reported disk capacity<\/dt><dd>0 GiB<\/dd>/);
});

test('Native stale guard rejects future resource timestamps after a backward clock adjustment',async()=>{
 const f=pollingDesk(),all=worksheetGuests().slice(0,1);
 await f.poll(all);
 assert.equal(f.evaluate('stale()'),false);
 f.context.clock-=60000;
 assert.equal(f.evaluate('stale()'),true,'future samples are not valid current inventory');
 assert.equal(f.evaluate('tooOld()'),true);
 assert.equal(f.evaluate('orbit61.aged()'),true);
 await f.poll(all);
 assert.equal(f.evaluate('stale()'),false,'a new current observation can recover a future sample');
});

test('Native worksheet clears previously verified comparisons when clock rolls back during a pending poll',async()=>{
 const f=pollingDesk(true),w=mountWorksheet(f),all=worksheetGuests().slice(0,3);
 const node={id:'node/pve',type:'node',node:'pve',status:'online',cpu:.2,maxmem:2**30,mem:2**29};
 await f.poll([...all,node]);
 f.evaluate('guestWorksheet.compareVisible()');assert.equal(f.evaluate('guestWorksheet.count()'),3);
 const previous=f.evaluate('last');
 let complete;
 f.context.fetch=()=>new Promise(resolve=>{complete=resolve});
 f.context.clock+=2000;
 const pending=f.evaluate('sync()');
 assert.equal(typeof complete,'function','the real inventory poll is awaiting its response');
 f.context.clock=previous-60000;
 assert.equal(f.evaluate('tooOld()'),true,'the previous observation is now in the future');
 complete({ok:true,status:200,json:async()=>structuredClone({data:[...all,node]})});
 await pending;
 assert.equal(f.evaluate('guestWorksheet.count()'),0,'fresh response cannot revive previous clock-era comparison');
 assert.equal(w['worksheet-cards'].innerHTML,'');
 assert.equal(f.evaluate('hostHistory.length'),1,'history must not pair observations through a backward clock adjustment');
 assert.equal(f.evaluate('stale()'),false,'the newly committed timestamp is fresh');
});

// Model the focus effect of replacing card markup: removed buttons leave the
// active tree. The actual worksheet render/poll code decides which button to
// focus. The intercepted Chromium fixture exercises the same behavior in DOM.
function trackWorksheetButtons(f,w){
 const cards=w['worksheet-cards'],doc=f.context.document;
 let markup='',buttons=[];
 Object.defineProperty(cards,'innerHTML',{get:()=>markup,set:value=>{
  if(buttons.includes(doc.activeElement))doc.activeElement=doc.body;
  markup=value;
  buttons=[...value.matchAll(/<button[^>]* aria-label="([^"]*)"[^>]*>/g)].map(([,title])=>({title,focus(){doc.activeElement=this;}}));
 }});
 cards.querySelectorAll=()=>buttons;
 return ()=>buttons;
}

test('ordinary verified worksheet polls keep keyboard focus on the same guest after other selections disappear',async()=>{
 const f=pollingDesk(true),w=mountWorksheet(f),buttons=trackWorksheetButtons(f,w),[a,b,c]=worksheetGuests();
 await f.poll([a,b,c]);f.evaluate('guestWorksheet.compareVisible()');
 const focused=()=>buttons().find(x=>x.title.includes('work-1'));
 assert.ok(focused(),'selected guest has a remove control');
 focused().focus();
 await f.poll([a,b,c]); // equal reported fields, new verified observation timestamp
 assert.equal(f.context.document.activeElement,focused(),'refresh must not discard keyboard focus');
 await f.poll([b,c]);   // the focused guest moves to another card index
 assert.equal(f.context.document.activeElement,focused(),'focus must follow the same identity, not the old card index');
 await f.poll([c]);
 assert.notEqual(f.context.document.activeElement,buttons()[0],'do not give focus to an unrelated remove action');
});

test('a weak comparison expires on the original exact 16000 ms deadline despite newer inventory',async()=>{
 const f=pollingDesk(true),w=mountWorksheet(f),[a,b]=worksheetGuests(),weak={...a,uid:null,rtime:null};
 await f.poll([weak,b]);const original=f.context.clock;
 f.evaluate('guestWorksheet.compareVisible()');
 await f.poll([weak,b]); // 5 seconds later, same reported values
 assert.equal(f.evaluate('guestWorksheet.count()'),2);
 const [expiry]=f.worksheetTimers.values();
 assert.equal(expiry.delay,11000,'the timer must target the original snapshot deadline, not add an extra millisecond');
 f.context.clock=original+16000;expiry.fn();
 assert.equal(f.evaluate('guestWorksheet.count()'),1);
 assert.doesNotMatch(w['worksheet-cards'].innerHTML,/work-0/);
 assert.match(w['worksheet-cards'].innerHTML,/work-1/);
});

test('worksheet polling never pulls keyboard focus back from a different frame',async()=>{
 const f=pollingDesk(true),w=mountWorksheet(f),buttons=trackWorksheetButtons(f,w),all=worksheetGuests().slice(0,3);
 await f.poll(all);f.evaluate('guestWorksheet.compareVisible()');
 buttons()[0].focus();
 // The browser may retain the inner document's last active element even
 // after the focus chain has moved to the outer Proxmox toolbar.
 f.context.document.hasFocus=()=>false;
 await f.poll(all);
 assert.equal(f.context.document.activeElement,f.context.document.body,'a polling repaint must not focus the old card when the frame has no focus');
});

test('weak worksheet snapshot expires on monotonic timer even if the wall clock partially rolls back',async()=>{
 const f=pollingDesk(true),w=mountWorksheet(f),[a,b]=worksheetGuests(),weak={...a,uid:null,rtime:null};
 await f.poll([weak,b]);const original=f.context.clock,start=f.context.monotonicClock;
 f.evaluate('guestWorksheet.compareVisible()');await f.poll([weak,b]);
 assert.equal(f.evaluate('guestWorksheet.count()'),2);
 const [expiry]=f.worksheetTimers.values();assert.equal(expiry.delay,11000);
 // The timer fires after 16 real seconds, but the wall clock is 4 seconds
 // behind. The current inventory is not future-dated; only the weak snapshot
 // has reached its original elapsed deadline.
 f.context.clock=original+12000;f.context.monotonicClock=start+16000;
 assert.equal(f.evaluate('tooOld()'),false);
 expiry.fn();
 assert.equal(f.evaluate('guestWorksheet.count()'),1);
 assert.doesNotMatch(w['worksheet-cards'].innerHTML,/work-0/);
 assert.match(w['worksheet-cards'].innerHTML,/work-1/);
 f.context.clock=original+8000;await f.poll([weak,b]);
 assert.doesNotMatch(w['worksheet-cards'].innerHTML,/work-0/,'fresh data cannot reselect an expired weak capture');
});

test('unchanged resource polls cannot renew a weak snapshot after sixteen monotonic seconds',async()=>{
 const f=pollingDesk(true),w=mountWorksheet(f),[a,b]=worksheetGuests(),weak={...a,uid:null,rtime:null};
 await f.poll([weak,b]);const original=f.context.clock,start=f.context.monotonicClock;
 f.evaluate('guestWorksheet.compareVisible()');await f.poll([weak,b]);
 f.context.clock=original+7000;f.context.monotonicClock=start+11000;
 await f.poll([weak,b]); // 12 wall seconds, 16 elapsed, new valid resource response
 assert.equal(f.evaluate('guestWorksheet.count()'),1);
 assert.doesNotMatch(w['worksheet-cards'].innerHTML,/work-0/);
 assert.match(w['worksheet-cards'].innerHTML,/work-1/);
});

test('a partial rollback during active worksheet refresh does not push back the original elapsed deadline',async()=>{
 const f=pollingDesk(true),[a,b]=worksheetGuests(),weak={...a,uid:null,rtime:null};mountWorksheet(f);
 await f.poll([weak,b]);const original=f.context.clock,start=f.context.monotonicClock;
 f.evaluate('guestWorksheet.compareVisible()');await f.poll([weak,b]);
 f.context.clock=original+6000;f.context.monotonicClock=start+10000;
 f.evaluate('guestWorksheet.refresh()');
 const [expiry]=f.worksheetTimers.values();
 assert.equal(expiry.delay,6000,'timer preserves the original 16 second deadline, not the adjusted wall clock');
});

test('worksheet clears and cannot restore selections after invalid or regressing monotonic clocks',async()=>{
 for(const invalid of [NaN,-1,Infinity,'100000',undefined,'backward']){
  const f=pollingDesk(true),w=mountWorksheet(f),[a,b]=worksheetGuests(),weak={...a,uid:null,rtime:null};
  await f.poll([weak,b]);const original=f.context.clock,start=f.context.monotonicClock;
  f.evaluate('guestWorksheet.compareVisible()');
  f.context.clock=original+10000;f.context.monotonicClock=start+10000;f.evaluate('guestWorksheet.refresh()');
  assert.equal(f.evaluate('guestWorksheet.count()'),2);
  f.context.monotonicClock=invalid==='backward'?start+8000:invalid;
  f.evaluate('guestWorksheet.refresh()');
  assert.equal(f.evaluate('guestWorksheet.count()'),0,String(invalid)+' invalid clock clears the comparison');
  assert.equal(w['worksheet-cards'].innerHTML,'');
  assert.equal(w['worksheet-pick'].disabled,true);
  f.context.monotonicClock=start+11000;f.context.clock=original+11000;await f.poll([weak,b]);
  assert.equal(f.evaluate('guestWorksheet.count()'),0,'fresh valid time must not restore previous picks');
 }
});

test('worksheet timer subtracts elapsed rendering time instead of extending the observation deadline',async()=>{
 const f=pollingDesk(true),w=mountWorksheet(f),[a]=worksheetGuests(),weak={...a,uid:null,rtime:null};
 await f.poll([weak]);
 const cards=w['worksheet-cards'];let html=cards.innerHTML;
 Object.defineProperty(cards,'innerHTML',{get:()=>html,set:value=>{
  html=value;
  if(value.includes('work-0')){f.context.clock+=1000;f.context.monotonicClock+=1000;}
 }});
 f.evaluate('guestWorksheet.compareVisible()');
 const [expiry]=f.worksheetTimers.values();
 assert.equal(expiry.delay,15000,'the elapsed rendering interval cannot be added to the original capture lifetime');
});
