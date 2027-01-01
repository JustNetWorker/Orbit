'use strict';
// The installed HTTPS URL and the native destination are both local fixtures.
// Every outbound request is intercepted. No write or external origin is allowed.
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {launch,webkit}=require('./mobile-browser.cjs');
const html=fs.readFileSync(path.join(__dirname,'../dist/orbit.html'),'utf8');
const origin='https://guest-orbit.invalid',route='/pve2/js/orbit-public.html',entry=origin+route;
let browser;
before(async()=>{
  browser=await launch();
});
after(async()=>{await browser?.close()});

function data(type,status){
  const node={type:'node',id:'node/east',node:'east',status:'online'};
  const g={node:'east',type,vmid:101,id:type+'/101',name:'case-101',status,uid:'b'.repeat(20),rtime:1700000000000};
  const key=type==='qemu'?'name':'hostname';
  const meta=(type==='qemu'?'creation-qemu=10.1.2,':'')+'ctime=1690000000,rtime='+g.rtime+',uid='+g.uid;
  const root='nodes/east/'+type+'/101/';
  const acl='access/permissions?path=%2Fvms%2F101';
  const rights={'VM.PowerMgmt':0,'VM.Audit':1};
  const cfg={[key]:g.name,digest:'d'.repeat(40),meta,description:'PRIVATE-CONFIG'};
  const current={uid:g.uid,vmid:101,name:g.name,status,ha:{managed:0},uptime:status==='running'?20:0};
  if(type==='qemu')current.qmpstatus=status;
  const rows=[node,g,{...g,node:'west',vmid:102,id:type+'/102',uid:'c'.repeat(20)}, {...node,id:'node/west',node:'west'}];
  const replies={'cluster/resources':rows,[acl]:{'/vms/101':rights},[root+'config?current=1']:cfg,
    [root+'pending']:[{key,value:g.name},{key:'meta',value:meta}],[root+'status/current']:current};
  return {g,rows,rights,current,cfg,acl,replies,root,calls:[],errors:{},native:[]};
}

async function visit(t,{type='qemu',status='running',width=390,height=844,clock=false,
  query='?view=mobile',setup=()=>{},storage=true}={}){
  const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,
    colorScheme:'light',reducedMotion:'reduce',serviceWorkers:'block'});
  const api=data(type,status),bad=[];
  setup(api);
  t.after(async()=>{
    api.release?.();
    await context.close();
    assert.deepEqual(bad,[]);
  });
  await context.route('**/*',async intercepted=>{
    const request=intercepted.request(),u=new URL(request.url());
    const reject=()=>{bad.push(request.method()+' '+u.pathname);return intercepted.abort()};
    if(request.method()!=='GET'||request.postData()!==null||u.origin!==origin)return reject();
    if(u.pathname===route)return intercepted.fulfill({contentType:'text/html',body:html});
    if(u.pathname==='/'&&['','?mobile=1'].includes(u.search)){
      api.native.push(u.search);
      return intercepted.fulfill({contentType:'text/html',body:'<h1>Native fixture</h1>'});
    }
    if(!u.pathname.startsWith('/api2/json/'))return reject();
    const key=u.pathname.slice('/api2/json/'.length)+u.search;
    if(api.archive&&/^nodes\/east\/tasks\?source=archive&limit=50&since=\d+&until=\d+$/.test(key)&&
       Number(u.searchParams.get('until'))-Number(u.searchParams.get('since'))===86400){
      api.replies[key]=api.archive;
    }
    if(!Object.hasOwn(api.replies,key))return reject();
    api.calls.push(key);
    const reply=api.errors[key]||{json:{data:structuredClone(api.replies[key])}};
    if(api.hold===key){
      api.hold=null;
      await new Promise(resolve=>{api.release=resolve;api.ready()});
    }
    if(reply.abort)return intercepted.abort().catch(()=>{});
    return intercepted.fulfill(reply).catch(()=>{});
  });
  await context.routeWebSocket('**/*',ws=>{bad.push('websocket');ws.close()});
  const page=await context.newPage();
  page.setDefaultTimeout(3500);
  page.on('pageerror',e=>bad.push(e.message));
  await page.addInitScript(deny=>{
    if(deny)for(const k of ['localStorage','sessionStorage'])
      Object.defineProperty(window,k,{get(){throw Error('blocked')}});
    window.requests=[];
    const realFetch=window.fetch;
    window.fetch=(url,opts)=>{
      window.requests.push([opts?.method,opts?.mode,opts?.credentials,opts?.cache,opts?.redirect,!!opts?.body,!!opts?.headers]);
      return realFetch(url,opts);
    };
  },!storage);
  if(clock)await page.clock.install();
  await page.goto(entry+query);
  const main=page.getByRole('main'),dialog=page.getByRole('dialog');
  const state=x=>main.locator('[data-mobile-state="'+x+'"]').waitFor();
  await state('fresh');
  assert.equal(await page.locator('#workspace').getAttribute('src'),null);
  const tab=async id=>{await main.locator('[data-mobile-tab="'+id+'"]').click();await state('fresh')};
  const open=async()=>tab('guests');
  const trigger=main.locator('[data-mobile-guest="'+type+'/101"] [data-guest-check]');
  const intent=a=>dialog.locator('[data-intent="'+a+'"]');
  const confirm=dialog.locator('[data-guest-confirm]'),cancel=dialog.locator('[data-guest-cancel]');
  const choose=async a=>{await trigger.click();await intent(a).click();await confirm.waitFor()};
  const hold=key=>{api.hold=key;return new Promise(resolve=>{api.ready=resolve})};
  return {page,context,api,main,state,tab,open,dialog,trigger,cancel,confirm,intent,choose,hold};
}
const focused=locator=>locator.evaluate(e=>document.activeElement===e);
async function clean(page){
  const result=await page.evaluate(()=>({
    page:document.body.innerText,requests:window.requests,storage:JSON.stringify([localStorage,sessionStorage])
  }));
  assert.doesNotMatch(result.page,/PRIVATE-CONFIG|UPID:|fixture@|b{20}|d{40}/);
  assert.doesNotMatch(result.storage,/case-101|PRIVATE|UPID|fixture@|east|b{20}|d{40}/);
  for(const options of result.requests)assert.deepEqual(options,['GET','same-origin','same-origin','no-store','error',false,false]);
}
for(const type of ['qemu','lxc'])for(const action of ['start','shutdown','reboot']){
  test('PVE 9.3+ identity: '+type+' '+action+' checks twice and opens exactly the named PVE guest without an action',async t=>{
    const f=await visit(t,{type,status:action==='start'?'stopped':'running'});
    const {api,page,main,open,dialog,trigger,cancel,confirm,intent}=f;
    await open();
    assert.deepEqual(api.calls,['cluster/resources','cluster/resources']);
    assert.equal(await trigger.count(),1,'eligible guest needs its own check button');
    assert.equal(await main.locator('[data-guest-check]').count(),2);
    assert.match(await trigger.getAttribute('aria-label'),/101.*east/);
    await trigger.click();
    await intent(action).waitFor();
    assert.equal(await focused(cancel),true);
    assert.equal(await confirm.count(),0);
    assert.equal(await dialog.locator('[data-intent]').count(),action==='start'?1:2);
    assert.equal(api.calls.length,7);
    await intent(action).click();
    const summary=await dialog.innerText();
    for(const text of ['guest-orbit.invalid','east',type.toUpperCase(),'VMID 101','case-101',
      {start:'Запуск',shutdown:'Штатное выключение',reboot:'Перезагрузка'}[action]])assert.ok(summary.includes(text),text);
    assert.match(summary,/Orbit не отправляет команд/);
    if(type==='lxc'&&action==='reboot')assert.match(summary,/принудительн/);
    assert.equal(await focused(cancel),true);
    assert.equal(api.native.length,0);
    await clean(page);
    const wait=page.waitForURL(origin+'/?mobile=1#/resources/'+type+'/east/101');
    await confirm.evaluate(b=>{b.click();b.click()});
    await wait;
    assert.deepEqual(api.native,['?mobile=1']);
    assert.equal(api.calls.length,12);
    assert.equal(api.calls.at(-1),api.acl);
  });
}

test('a browser without modal dialogs explains the native fallback for eligible guests',async t=>{
  const f=await visit(t);
  await f.page.addInitScript(()=>Object.defineProperty(window,'HTMLDialogElement',{value:undefined}));
  await f.page.reload();await f.state('fresh');await f.open();
  assert.equal(await f.main.locator('[data-guest-check]').count(),0);
  assert.match(await f.main.innerText(),/браузер.*Proxmox ↗/i);
  assert.equal(await f.main.getByRole('link').getAttribute('href'),'/');
  assert.ok(f.api.calls.every(path=>path==='cluster/resources'));
});

for(const type of ['qemu','lxc']){
  test('PVE 9.2.x or untouched '+type+' without identity keeps inventory and opens only the native root',async t=>{
    const f=await visit(t,{type,setup:api=>{
      for(const row of api.rows)if(row.vmid){delete row.uid;delete row.rtime;}
    }});
    await f.open();
    assert.equal(await f.main.locator('[data-mobile-guest]').count(),2);
    assert.equal(await f.main.locator('[data-guest-check]').count(),0);
    const native=f.context.waitForEvent('page',{timeout:3500});
    await f.main.getByRole('link').click();
    const popup=await native;await popup.waitForURL(origin+'/');
    assert.deepEqual(f.api.native,['']);
    assert.deepEqual(f.api.calls,['cluster/resources','cluster/resources']);
  });
  test('PVE 9.3+ '+type+' with missing rtime cannot borrow another visible registration',async t=>{
    const f=await visit(t,{type,setup:api=>{delete api.g.rtime;}});
    await f.open();
    assert.equal(await f.trigger.count(),0);
    assert.equal(await f.main.locator('[data-guest-check]').count(),1);
    assert.match(await f.main.innerText(),/Без подтверждённой регистрации/);
    assert.deepEqual(f.api.calls,['cluster/resources','cluster/resources']);
  });
}
test('omitted registration stays readable without speculative permissions or guessed links', async t=>{
  const {api,main,open}=await visit(t,{setup:api=>api.rows.filter(r=>r.vmid).forEach(r=>delete r.uid)});
  await open();
  assert.equal(await main.locator('[data-mobile-guest]').count(),2);
  assert.equal(await main.locator('[data-guest-check]').count(),0);
  assert.equal(await main.locator('a[href="/"]').count(),1);
  assert.match(await main.innerText(),/Без подтверждённой регистрации/);
  assert.deepEqual(api.calls,['cluster/resources','cluster/resources']);
});

for(const [change,mutate,state] of [
  ['restored before checking',a=>a.g.rtime++,'changed'],
  ['restored at confirmation',a=>a.g.uid='d'.repeat(20),'changed'],
  ['configuration changed',a=>a.cfg.digest='e'.repeat(40),'changed'],
  ['lock visible only in pending',a=>a.replies[a.root+'pending'].push({key:'lock',value:'backup'}),'changed'],
  ['rights revoked',a=>delete a.rights['VM.PowerMgmt'],'denied'],
  ['session lost',a=>a.errors[a.acl]={status:401,body:'LOGIN-DETAIL'},'denied'],
  ['partial HTTP success',a=>a.errors[a.acl]={status:206,json:{data:a.replies[a.acl]}},'error'],
  ['error envelope',a=>a.errors[a.acl]={json:{data:a.replies[a.acl],success:0}},'invalid'],
  ['disconnected',a=>a.errors[a.acl]={abort:true},'error']
])test(change+' purges the old account and leaves the native sign-in link',async t=>{
  const f=await visit(t);
  await f.open();
  if(change==='restored before checking'){
    mutate(f.api);await f.trigger.click();
  }else{
    await f.choose('reboot');mutate(f.api);await f.confirm.click();
  }
  await f.state(state);
  assert.equal(await f.dialog.count(),0);
  assert.equal(await focused(f.main.locator('[data-mobile-refresh]')),true);
  assert.doesNotMatch(await f.main.textContent(),/east|west|LOGIN-DETAIL|case-101/);
  assert.equal(await f.main.locator('a[href="/"]').count(),1);
  assert.deepEqual(f.api.native,[]);
  if(state==='denied'){
    f.api.replies['cluster/resources']=[{id:'node/new',node:'new',type:'node',status:'online'}];
    await f.main.locator('[data-mobile-refresh]').click();await f.state('fresh');
    assert.equal(await f.trigger.count(),0);
    assert.doesNotMatch(await f.main.textContent(),/east|west|case-101/);
  }
});

test('Escape, cancel, keyboard focus and late evidence never restore a spent selection',async t=>{
  const {page,api,open,trigger,dialog,hold,intent,cancel}=await visit(t);
  await open();
  const started=hold(api.acl);
  await trigger.focus();await page.keyboard.press('Enter');await started;
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'detached'});
  assert.ok(await focused(trigger));
  await trigger.click();await intent('shutdown').waitFor();
  api.release();
  await page.keyboard.press('Tab');
  assert.ok(await focused(intent('shutdown')));
  await page.keyboard.press('Shift+Tab');
  assert.ok(await focused(cancel));
  await page.keyboard.press('Shift+Tab');
  assert.ok(await focused(intent('reboot')));
  await cancel.click();
  assert.ok(await focused(trigger));
  assert.deepEqual(api.native,[]);
});

for(const [event,expected] of [['blur','idle'],['pagehide','idle'],['hidden','idle'],['timeout','error'],
  ['expired','expired'],['clock rollback','expired']])test('in-flight confirmation is invalidated by '+event,async t=>{
  const f=await visit(t,{clock:true});
  await f.open();await f.choose('shutdown');
  if(event==='expired')await f.page.clock.fastForward(8500);
  const started=f.hold(f.api.acl);
  await f.confirm.click();await started;
  if(event==='timeout'||event==='expired')await f.page.clock.fastForward(event==='timeout'?9100:8000);
  else if(event==='clock rollback')await f.page.clock.setSystemTime(new Date('2020-01-01T00:00:00Z'));
  else await f.page.evaluate(event=>{
    if(event==='hidden'){
      Object.defineProperty(document,'hidden',{value:true});
      document.dispatchEvent(new Event('visibilitychange'));
    }else window.dispatchEvent(new Event(event));
  },event);
  f.api.release();
  await f.state(expected);
  assert.equal(await f.dialog.count(),0);
  assert.deepEqual(f.api.native,[]);
  assert.doesNotMatch(await f.main.textContent(),/case-101|east|west/);
});

for(const comparing of [false,true])test('delayed timer cannot restore a timed-out '+(comparing?'task':'guest')+' read on cancel',async t=>{
  const f=await visit(t,{clock:true,setup:attachTask});
  await f.tab(comparing?'tasks':'guests');
  if(!comparing)await f.choose('reboot');
  const held=f.hold(comparing?f.api.statusPath:f.api.acl);
  await (comparing?f.main.locator('[data-task-compare]'):f.confirm).click();await held;
  const now=await f.page.evaluate(()=>Date.now());
  await f.page.clock.setSystemTime(new Date(now+10000));
  if(comparing)await f.page.keyboard.press('Escape');else await f.cancel.click();
  f.api.release();await f.dialog.waitFor({state:'detached'});
  assert.equal(await f.main.locator('[data-mobile-state]').getAttribute('data-mobile-state'),comparing?'uncertain':'error');
  assert.doesNotMatch(await f.main.textContent(),/case-101|east|west|qmreboot/);
  assert.ok(await focused(f.main.locator('[data-mobile-refresh]')));
  assert.deepEqual(f.api.native,[]);
});

test('a clock rollback between guest checks blocks confirmation even after snapshot start',async t=>{
  const f=await visit(t,{clock:true});await f.open();
  const start=await f.page.evaluate(()=>Date.now());
  await f.page.clock.fastForward(6000);await f.choose('reboot');
  await f.page.clock.setSystemTime(new Date(start+1500));
  const before=f.api.calls.length;
  await f.confirm.click();
  assert.equal(f.api.calls.length,before);
  await f.state('expired');
  assert.deepEqual(f.api.native,[]);
  assert.doesNotMatch(await f.main.textContent(),/case-101|east|west/);
});

for(const [exit,shift] of [['Escape',-22000],['Cancel',22000]])test(exit+' cannot restore an expired guest list',async t=>{
  const f=await visit(t,{clock:true});await f.open();await f.choose('reboot');
  const now=await f.page.evaluate(()=>Date.now());
  await f.page.clock.setSystemTime(new Date(now+shift));
  if(exit==='Escape')await f.page.keyboard.press('Escape');
  else await f.cancel.click();
  await f.dialog.waitFor({state:'detached'});
  assert.equal(await f.trigger.count(),0);
  await f.state('expired');
  assert.ok(await focused(f.main.locator('[data-mobile-refresh]')));
  assert.doesNotMatch(await f.main.textContent(),/case-101|east|west/);
});

for(const shift of [8000,10000])test('refresh consumes '+shift+' ms of the original request and snapshot budgets',async t=>{
  const f=await visit(t,{clock:true});
  const started=f.hold('cluster/resources');
  await f.main.locator('[data-mobile-tab="guests"]').click();await started;
  const now=await f.page.evaluate(()=>Date.now());
  await f.page.clock.setSystemTime(new Date(now+shift));f.api.release();
  await f.main.locator('[data-mobile-state="loading"]').waitFor({state:'detached'});
  if(shift===8000){
    assert.equal(await f.trigger.count(),1);
    await f.page.clock.fastForward(8100);
  }
  assert.equal(await f.trigger.count(),0);
  assert.doesNotMatch(await f.main.textContent(),/case-101|east|west/);
});

test('English review is readable and tappable inside a short, rotated safe area',async t=>{
  const {page,context,main,open,dialog,cancel,confirm,choose}=await visit(t,{width:320,height:568});
  await main.getByRole('button',{name:/EN/}).click();
  await main.locator('[data-mobile-state=fresh]').waitFor();await open();
  await choose('shutdown');
  assert.match(await dialog.innerText(),/Graceful shutdown/);
  const cdp=webkit?null:await context.newCDPSession(page);
  for(const [width,height,top,left,bottom] of [[320,568,47,0,34],[844,390,0,47,21],[390,275,0,0,34]]){
    await page.setViewportSize({width,height});
    if(cdp)await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top,left,right:left,bottom}});
    for(const control of [cancel,confirm]){
      await control.focus();await control.scrollIntoViewIfNeeded();
      const m=await control.evaluate(async b=>{
        await new Promise(res=>requestAnimationFrame(()=>requestAnimationFrame(res)));
        const d=b.closest('dialog'),r=b.getBoundingClientRect();
        return {hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===b,
          overflow:Math.max(document.documentElement.scrollWidth-innerWidth,d.scrollWidth-d.clientWidth),
          motion:document.getAnimations().length,x:r.x,y:r.y,right:r.right,bottom:r.bottom,w:r.width,h:r.height};
      });
      assert.ok(m.hit&&m.w>=44&&m.h>=44&&m.overflow<=0&&!m.motion,JSON.stringify(m));
      if(cdp)assert.ok(m.x>=left&&m.right<=width-left&&m.y>=top&&m.bottom<=height-bottom,JSON.stringify(m));
    }
  }
});

function attachTask(api){
  const starttime=Math.floor(Date.now()/1000)-30;
  const upid='UPID:east:0000000A:00000010:'+starttime.toString(16)+':qmreboot:101:fixture@pve:';
  const row={node:'east',type:'qmreboot',id:'101',pid:10,pstart:16,user:'fixture@pve',upid,starttime,endtime:starttime+15,status:'OK'};
  api.archive=[row];
  api.statusPath='nodes/east/tasks/'+encodeURIComponent(upid)+'/status';
  api.terminal={...row,pid:10,pstart:16,status:'stopped',exitstatus:'OK'};
  api.replies[api.statusPath]=api.terminal;
}

test('task comparison is opt-in, checks the exact UPID, and never attributes a reboot',async t=>{
  const {page,api,main,tab,dialog,cancel}=await visit(t,{setup:attachTask});
  await tab('tasks');
  const check=main.locator('[data-task-compare]');
  assert.equal(await check.count(),1,'missing readback entry');
  assert.equal(api.calls.length,3);
  assert.match(await main.innerText(),/QEMU · VMID 101/);
  assert.doesNotMatch(await main.innerText(),/Успешно/);
  await check.click();
  await dialog.getByText(/Задача PVE · OK/).waitFor();
  assert.deepEqual(api.calls.slice(-3),['cluster/resources',api.statusPath,api.root+'status/current']);
  assert.match(await dialog.innerText(),/Работает/);
  assert.match(await dialog.innerText(),/не доказывает перезагрузку/);
  await clean(page);
  await cancel.click();assert.ok(await focused(check));
  api.current.uptime=1200;
  await check.click();
  await dialog.getByText(/не подтверждён/).waitFor();
  assert.doesNotMatch(await dialog.innerText(),/Успешно/);
  assert.deepEqual(api.native,[]);
});

test('a late status reply cannot move a previous boot into a reboot window',async t=>{
  const f=await visit(t,{clock:true,setup:attachTask});await f.tab('tasks');
  f.api.current.uptime=33;
  const held=f.hold(f.api.root+'status/current');
  await f.main.locator('[data-task-compare]').click();await held;
  await f.page.clock.fastForward(5000);f.api.release();
  await f.dialog.getByText(/Задача PVE · OK/).waitFor();
  assert.doesNotMatch(await f.dialog.innerText(),/Состояние согласуется/);
  assert.match(await f.dialog.innerText(),/время запуска/i);
  assert.deepEqual(f.api.native,[]);
});

test('mixed archive announces skipped records and explains explicit errors without disclosing details',async t=>{
  const f=await visit(t,{setup:attachTask,width:320});
  const row=f.api.archive[0];
  row.status='ERROR: PRIVATE-TASK-TEXT';
  f.api.archive.push({...row,pid:11,upid:row.upid.replace('0000000A','0000000B'),endtime:undefined});
  await f.tab('tasks');
  const summary=f.main.locator('[data-mobile-state="fresh"]');
  assert.match(await summary.textContent(),/Видимых записей архива: 1.*без результата: 1/);
  assert.match(await f.main.innerText(),/Ошибка задачи/);
  assert.match(await f.main.innerText(),/Длительность: 15 с/);
  await f.main.getByRole('button',{name:/EN/}).click();await f.state('fresh');
  assert.match(await summary.textContent(),/Visible archive entries: 1.*incomplete entries: 1/);
  assert.match(await f.main.innerText(),/Task error/);
  assert.match(await f.main.innerText(),/Duration: 15 s/);
  assert.doesNotMatch(await f.main.textContent(),/PRIVATE|VMID 101|fixture@|UPID/);
  assert.equal(await f.main.locator('[data-task-compare]').count(),0);
  assert.equal(await f.page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await clean(f.page);
});

test('malformed archive identity removes old tasks and announces an invalid response',async t=>{
  const f=await visit(t,{setup:attachTask});await f.tab('tasks');
  assert.equal(await f.main.locator('[data-task-compare]').count(),1);
  f.api.archive[0].id=['101'];
  await f.tab('tasks');
  assert.equal(await f.main.locator('[data-task-compare]').count(),0);
  assert.match(await f.main.locator('[data-mobile-state]').textContent(),/Некорректный ответ/);
  assert.doesNotMatch(await f.main.textContent(),/qmreboot|UPID|fixture@/);
  assert.equal(await f.main.getByRole('combobox').count(),1);
});

test('a task endpoint with another actor is inconclusive and old private rows are purged',async t=>{
  const f=await visit(t,{setup:attachTask});await f.tab('tasks');
  f.api.terminal.user='other@pve';
  await f.main.locator('[data-task-compare]').click();
  await f.state('uncertain');
  assert.doesNotMatch(await f.main.textContent(),/east|case-101|fixture@|other@|qmreboot|UPID/);
  assert.match(await f.main.innerText(),/Исход не подтверждён/);
  assert.equal(f.api.calls.at(-1),f.api.statusPath);
});

test('task history never queries a token, hidden guest, later registration or missing owner',async t=>{
  const f=await visit(t,{setup:attachTask});
  const api=f.api, original=api.archive[0];
  for(const variant of ['token','hidden','restored','no owner']){
    const row=api.archive[0]={...original};
    api.g.rtime=1700000000000;
    if(variant==='token'){row.tokenid='fixture-key';row.upid=row.upid.replace('@pve','@pve!fixture-key')}
    if(variant==='hidden'){row.id='404';row.upid=row.upid.replace(':101:',':404:')}
    if(variant==='restored')api.g.rtime=original.starttime*1000+10;
    if(variant==='no owner')delete row.user;
    await f.tab('tasks');
    assert.equal(await f.main.locator('[data-task-compare]').count(),0);
    assert.match(await f.main.innerText(),/qmreboot/);
    assert.doesNotMatch(await f.main.innerText(),/fixture-key|404|UPID:|fixture@|Успешно/);
  }
  assert.equal(api.calls.length,9);
});

test('iPhone shortcut strips extras on request and stays mobile in landscape without storage',async t=>{
  const f=await visit(t,{storage:false,query:'?source=sample#fragment'});
  const help=f.main.locator('details');
  assert.equal(await help.count(),1,'mobile setup help missing');
  assert.equal(await help.evaluate(e=>e.open),false);
  await help.locator('summary').click();
  const pin=help.getByRole('button',{name:'Подготовить адрес'});
  assert.ok((await pin.boundingBox()).height>=44);
  const history=await f.page.evaluate(()=>window.history.length);
  await pin.click();
  assert.equal(f.page.url(),entry+'?view=mobile');
  assert.equal(await f.page.evaluate(()=>window.history.length),history);
  assert.match(await help.innerText(),/Safari.*Поделиться.*На экран «Домой»/);
  assert.match(await help.innerText(),/HTTPS.*сеть/);
  assert.match(await help.innerText(),/Адрес готов/);
  assert.deepEqual(f.api.calls,['cluster/resources']);
  await f.page.setViewportSize({width:844,height:390});
  await f.page.reload();await f.state('fresh');
  assert.equal(await f.page.locator('#workspace').getAttribute('src'),null);
  assert.equal(await f.main.locator('details button:visible').count(),0);
  assert.equal(await f.page.evaluate(()=>document.querySelectorAll('link[rel=manifest]').length),0);
  assert.deepEqual(f.api.native,[]);
});

test('offline refresh, native re-entry and a fresh tab cannot recover an old guest or selection',async t=>{
  const f=await visit(t);
  await f.open();await f.choose('shutdown');
  f.api.errors['cluster/resources']={abort:true};
  await f.page.reload();await f.state('error');
  assert.doesNotMatch(await f.main.textContent(),/east|case-101/);
  await f.main.locator('summary').click();
  assert.match(await f.main.locator('details').innerText(),/войти/);
  f.api.errors['cluster/resources']={status:401,body:'fixture'};
  await f.main.locator('[data-mobile-refresh]').click();await f.state('denied');
  delete f.api.errors['cluster/resources'];f.api.replies['cluster/resources']=[];
  await f.main.getByRole('button',{name:/EN/}).click();await f.state('fresh');
  assert.match(await f.main.locator('details').textContent(),/Add to Home Screen/);
  await f.open();
  assert.match(await f.main.innerText(),/No visible guests/);
  assert.deepEqual(f.api.native,[]);
  assert.equal(await f.dialog.count(),0);
  await clean(f.page);
});

test('standalone mobile sources have no credential, mutation or offline cache mechanism',()=>{
  for(const file of ['mobile.js','mobile-guest.js']){
    const source=fs.readFileSync(path.join(__dirname,'../src',file),'utf8');
    assert.doesNotMatch(source,/\b(POST|PUT|PATCH|DELETE|CSRFPreventionToken|PVEAuthCookie|localStorage|sessionStorage|serviceWorker|indexedDB|caches|sendBeacon|XMLHttpRequest|WebSocket)\b|\.cookie\b/);
  }
});

for(const phase of ['initial','confirm','readback'])test(phase+' recheck losing an unrelated guest purges the entire old inventory',async t=>{
  const f=await visit(t,{setup:api=>{attachTask(api);api.rows[2].name='previous-account-only'}});
  await f.tab(phase==='readback'?'tasks':'guests');
  if(phase==='confirm')await f.choose('shutdown');
  f.api.replies['cluster/resources']=f.api.rows.filter(r=>r.vmid!==102);
  if(phase==='initial')await f.trigger.click();
  if(phase==='confirm')await f.confirm.click();
  if(phase==='readback')await f.main.locator('[data-task-compare]').click();
  await f.state('denied');
  assert.deepEqual(f.api.native,[]);
  assert.equal(f.api.calls.at(-1),'cluster/resources');
  assert.equal(await f.dialog.count(),0);
  assert.doesNotMatch(await f.main.textContent(),/case-101|previous-account-only|east|west|qmreboot/);
});

test('the selected VM can remain visible after another node loses visibility',async t=>{
  const f=await visit(t);await f.open();
  f.api.replies['cluster/resources']=f.api.rows.filter(r=>r.id!=='node/west');
  await f.trigger.click();await f.state('denied');
  assert.deepEqual(f.api.native,[]);
  assert.equal(f.api.calls.at(-1),'cluster/resources');
  assert.equal(await f.main.locator('[data-mobile-guest]').count(),0);
});

test('a stopped QEMU guest that needs Resume never presents a Start choice',async t=>{
  const f=await visit(t,{status:'stopped'});
  await f.open();f.api.current.qmpstatus='prelaunch';await f.trigger.click();
  await f.state('changed');assert.equal(await f.intent('start').count(),0);
  assert.deepEqual(f.api.native,[]);
});

test('conflicting archive process fields invalidate the result even with an otherwise exact UPID',async t=>{
  const f=await visit(t,{setup:attachTask});
  const job=f.api.archive[0];
  for(const change of [{pid:321},{pstart:654},{pid:'10'},{pstart:null}]){
    f.api.archive=[{...job,...change}];
    await f.tab('tasks');
    assert.equal(await f.main.locator('[data-task-compare]').count(),0);
    assert.doesNotMatch(await f.main.innerText(),/Задача PVE · OK|Успешно/);
    assert.match(await f.main.innerText(),/Исход неизвестен/);
  }
  assert.equal(f.api.calls.length,9);
});

test('inventory order and metric changes alone preserve the selected registration',async t=>{
  const f=await visit(t);
  await f.open();
  f.api.replies['cluster/resources']=f.api.rows.toReversed().map(r=>({...r,cpu:0.75,mem:100,maxmem:200}));
  await f.choose('reboot');
  await f.cancel.click();
  await f.state('fresh');
  assert.ok(await focused(f.trigger));
  assert.deepEqual(f.api.native,[]);
});

for(const section of ['guests','tasks'])test('expiry moves focus from a removed '+section+' action to Refresh',async t=>{
  const f=await visit(t,{clock:true,setup:attachTask});
  await f.tab(section);
  const trigger=section==='guests'?f.trigger:f.main.locator('[data-task-compare]');
  await trigger.focus();assert.ok(await focused(trigger));
  await f.page.clock.fastForward(16001);await f.state('expired');
  assert.equal(await trigger.count(),0);
  assert.ok(await focused(f.main.locator('[data-mobile-refresh]')));
});

for(const change of ['guest','template','node'])test('a contradictory neighboring '+change+' invalidates the old cards behind the review',async t=>{
  const f=await visit(t,{setup:api=>{
    const other=api.rows[2];
    if(change!=='guest'){delete other.uid;delete other.rtime;}
    Object.assign(other,{cpu:.45,mem:25,maxmem:100});
  }});
  await f.open();
  const other=f.main.locator('[data-mobile-guest="qemu/102"]');
  assert.match(await other.innerText(),/Работает/);
  assert.match(await other.innerText(),/45%/);
  if(change==='node')f.api.rows[3].status='offline';
  else if(change==='template')f.api.rows[2].template=1;
  else f.api.rows[2].status='stopped';
  await f.trigger.click();
  await f.page.waitForFunction(()=>!!document.querySelector('[data-intent]')||!document.querySelector('dialog'));
  if(await f.cancel.count())await f.cancel.click();
  assert.equal(await other.count(),0);
  await f.state('changed');
  assert.equal(f.api.calls.at(-1),'cluster/resources');
  assert.deepEqual(f.api.native,[]);
});
