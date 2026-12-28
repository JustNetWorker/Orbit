'use strict';
// The installed HTTPS URL and the native destination are both local fixtures.
// Every outbound request is intercepted. No write or external origin is allowed.
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {launch}=require('./pve-browser.cjs');
const html=fs.readFileSync(path.join(__dirname,'../dist/orbit.html'),'utf8');
const origin='https://guest-orbit.invalid',route='/pve2/js/orbit-public.html',entry=origin+route;
const webkit=process.env.ORBIT_MOBILE_BROWSER==='webkit';
let browser;
before(async()=>{
  browser=webkit?await require('playwright-core').webkit.launch({headless:true,executablePath:process.env.WEBKIT_EXECUTABLE}):await launch();
});
after(async()=>{await browser?.close()});

function data(type,status){
  const node={type:'node',id:'node/east',node:'east',status:'online'};
  const g={node:'east',type,vmid:101,id:type+'/101',name:'case-101',status,uid:'b'.repeat(20),rtime:1700000000000};
  const key=type==='qemu'?'name':'hostname',meta='uid='+g.uid+',rtime='+g.rtime;
  const root='nodes/east/'+type+'/101/';
  const acl='access/permissions?path=%2Fvms%2F101';
  const rights={'VM.PowerMgmt':0,'VM.Audit':1};
  const cfg={[key]:g.name,digest:'d'.repeat(40),meta,description:'PRIVATE-CONFIG'};
  const current={uid:g.uid,vmid:101,name:g.name,status,ha:{managed:0},uptime:5};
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
  test(type+' '+action+' checks twice and opens exactly the named PVE guest without an action',async t=>{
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

test('omitted registration stays readable without speculative permissions or guessed links', async t=>{
  const {api,main,open}=await visit(t,{setup:api=>api.rows.filter(r=>r.vmid).forEach(r=>delete r.uid)});
  await open();
  assert.equal(await main.locator('[data-mobile-guest]').count(),2);
  assert.equal(await main.locator('[data-guest-check]').count(),0);
  assert.equal(await main.locator('a[href="/"]').count(),1);
  assert.deepEqual(api.calls,['cluster/resources','cluster/resources']);
});

for(const [change,mutate,state] of [
  ['restored before checking',a=>a.g.rtime++,'changed'],
  ['restored at confirmation',a=>a.g.uid='d'.repeat(20),'changed'],
  ['configuration changed',a=>a.cfg.digest='e'.repeat(40),'changed'],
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
