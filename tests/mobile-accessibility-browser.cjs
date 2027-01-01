'use strict';
// Run from the installed URL, with no Proxmox globals and no external network.
// Chromium runs in CI. ORBIT_MOBILE_BROWSER=webkit opts into local WebKit.
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {launch,webkit}=require('./mobile-browser.cjs');
const html=fs.readFileSync(path.join(__dirname,'../dist/orbit.html'),'utf8');
const origin='https://mobile-orbit.invalid',entry=origin+'/pve2/js/orbit-public.html';
let browser;
before(async()=>{
 browser=await launch();
});
after(async()=>{await browser?.close()});
const nodes=['alpha','beta'].map((node,i)=>({node,type:'node',id:'node/'+node,status:'online',cpu:(i+1)/4,mem:1,maxmem:4}));
const guest=name=>({id:'qemu/101',node:'alpha',vmid:101,type:'qemu',name,status:'stopped'});
async function visit(t,{width=390,height=844,clock=false}={}){
 const context=await browser.newContext({viewport:{width,height},hasTouch:true,isMobile:true,colorScheme:'light',reducedMotion:'reduce',serviceWorkers:'block'});
 const api={rows:[...nodes,guest('First guest')],status:200,archive:200,requests:[]},bad=[];
 t.after(async()=>{api.release?.();await context.close();assert.deepEqual(bad,[])});
 await context.route('**/*',async route=>{
  const r=route.request(),u=new URL(r.url());
  if(r.method()==='GET'&&u.origin===origin){
   if(u.href===entry)return route.fulfill({contentType:'text/html',body:html});
   if(u.href===origin+'/')return route.fulfill({contentType:'text/html',body:'<a href="/?resume">Resume fixture session</a>'});
   if(u.href===origin+'/?resume'){
    api.rows=[nodes[1],{...guest('Second guest'),node:'beta'}];api.status=200;
    return route.fulfill({contentType:'text/html',body:'<h1>Signed in</h1>'});
   }
   if(u.pathname==='/api2/json/cluster/resources'&&!u.search){
    api.requests.push('inventory');const reply={status:api.status,json:{data:structuredClone(api.rows)}};
    if(api.hold){api.hold=false;await new Promise(resolve=>{api.release=resolve;api.ready()})}
    return route.fulfill(reply).catch(()=>{});
   }
   const task=/^\/api2\/json\/nodes\/(alpha|beta)\/tasks$/.exec(u.pathname);
   if(task&&u.searchParams.get('source')==='archive'&&u.searchParams.get('limit')==='50'&&Number(u.searchParams.get('until'))-Number(u.searchParams.get('since'))===86400){
    api.requests.push('archive/'+task[1]);return route.fulfill({status:api.archive,json:{data:[]}}).catch(()=>{});
   }
  }
  bad.push(r.method()+' '+u.pathname);return route.abort();
 });
 await context.routeWebSocket('**/*',socket=>{bad.push('websocket');socket.close()});
 const page=await context.newPage();page.setDefaultTimeout(3500);
 page.on('pageerror',e=>bad.push(String(e)));
 if(clock)await page.clock.install();
 await page.goto(entry);
 const main=page.getByRole('main'),state=s=>main.locator('[data-mobile-state="'+s+'"]').waitFor();
 await state('fresh');
 assert.equal(await page.locator('#workspace').getAttribute('src'),null);
 const refresh=main.locator('[data-mobile-refresh]'),native=main.getByRole('link');
 const tab=id=>main.locator('[data-mobile-tab="'+id+'"]');
 const open=async id=>{await tab(id).click();await state('fresh')};
 const hold=()=>{api.hold=true;return new Promise(resolve=>{api.ready=resolve})};
 const resume=async()=>{
  const opened=context.waitForEvent('page');await native.click();const popup=await opened;
  await popup.getByText('Resume fixture session').click();await popup.getByText('Signed in').waitFor();
  await popup.close();await page.bringToFront();
 };
 return {context,page,api,main,tab,open,state,refresh,native,hold,resume};
}
const focused=el=>el.evaluate(e=>document.activeElement===e);
const live=async main=>(await main.getByRole('status').allTextContents()).join(' ');
async function switchEnglish(main){
 await main.getByRole('button').filter({hasText:/^EN$/}).click();
 await main.locator('[data-mobile-state="fresh"]').waitFor();
}

test('the selected section is announced and the next Tab reaches its first field',async t=>{
 const {page,main,tab,state}=await visit(t);
 await tab('overview').focus();await page.keyboard.press('Tab');await page.keyboard.press('Enter');await state('fresh');
 assert.equal(await focused(main.getByRole('heading',{level:1,name:'Гости'})),true);
 await page.keyboard.press('Tab');assert.equal(await focused(main.getByRole('searchbox')),true);
 assert.equal(await main.getByRole('heading',{level:2,name:'First guest'}).count(),1);
 assert.equal(await main.locator('[aria-current=page]').count(),1);
 assert.equal(await tab('guests').getAttribute('aria-current'),'page');
});
for(const id of ['overview','tasks'])test(id+' node change preserves focus, removes old choices in flight and respects later Tab',async t=>{
 const {page,api,main,open,state,hold,refresh}=await visit(t);
 if(id==='tasks')await open(id);
 const select=main.getByRole('combobox');
 await select.focus();await select.selectOption('beta');await state('fresh');
 assert.equal(await focused(select),true,'node change dropped keyboard focus');
 assert.equal(await select.inputValue(),'beta');
 if(id==='tasks')assert.equal(api.requests.at(-1),'archive/beta');
 const waiting=hold();await select.selectOption('alpha');await waiting;
 assert.doesNotMatch(await main.textContent(),/alpha|beta/);
 assert.equal(await focused(select),true);
 await page.keyboard.press('Tab');const next=await page.evaluateHandle(()=>document.activeElement);
 api.release();await state('fresh');
 assert.equal(await next.evaluate(e=>e===document.activeElement),true,'a late response must not steal focus');
 api.status=401;await select.focus();await select.selectOption('beta');await state('denied');
 assert.equal(await main.getByRole('combobox').count(),0);
 assert.equal(await focused(refresh),true,'a removed control needs a visible recovery target');
});
test('opening native sign-in in another window clears the previous guest and filter before explicit refresh',async t=>{
 const {main,open,refresh,state,resume}=await visit(t);
 await open('guests');const search=main.getByRole('searchbox');
 await search.fill('First');assert.match(await main.textContent(),/First guest/);
 await resume();
 assert.doesNotMatch(await main.textContent(),/First guest/);
 assert.equal(await search.inputValue(),'');
 await refresh.click();await state('fresh');
 assert.match(await main.textContent(),/Second guest/);assert.doesNotMatch(await main.textContent(),/First guest/);
});
test('native link invalidates an old response even if the Orbit window never hides',async t=>{
 const {page,api,main,open,hold,refresh,resume,state}=await visit(t);
 await open('guests');const waiting=hold();
 await refresh.click();await waiting;await resume();
 const settled=page.waitForFunction(()=>document.querySelector('[data-mobile-state]').dataset.mobileState!=='loading');
 api.release();await settled;await page.waitForLoadState('networkidle');
 assert.doesNotMatch(await main.textContent(),/First guest/);
 await refresh.click();await state('fresh');assert.match(await main.textContent(),/Second guest/);
});
test('401, native re-entry and 16 second expiry keep search usable without retaining the previous account',async t=>{
 const {page,api,main,open,refresh,state,resume}=await visit(t,{clock:true});
 await open('guests');const search=main.getByRole('searchbox');await search.fill('First');
 api.status=401;await refresh.click();await state('denied');
 assert.match(await live(main),/Войдите/);assert.doesNotMatch(await main.textContent(),/First guest/);
 await resume();await refresh.click();await state('fresh');await search.fill('Second');
 assert.match(await main.textContent(),/Second guest/);
 await page.clock.fastForward(16001);await state('expired');
 assert.equal(await focused(search),true);assert.equal(await search.inputValue(),'');
 assert.doesNotMatch(await main.textContent(),/First guest|Second guest/);
});
test('a screen reader can distinguish empty inventory, no matches and filtered results',async t=>{
 const {api,main,open,refresh,state}=await visit(t);
 await switchEnglish(main);api.rows=[];await refresh.click();await state('fresh');
 assert.match(await live(main),/No visible nodes or guests/);
 await open('guests');assert.match(await live(main),/No visible guests/);
 api.rows=[nodes[0],guest('First guest')];await refresh.click();await state('fresh');
 const search=main.getByRole('searchbox');await search.fill('absent');
 assert.match(await live(main),/No visible matches/);
 await search.fill('101');assert.match(await live(main),/Visible matches: 1/);
 assert.equal(await focused(search),true);
 assert.doesNotMatch(await live(main),/First guest/);
});
test('archive denial, empty archive and no visible node have distinct live messages',async t=>{
 const {api,main,open,refresh,state}=await visit(t);
 await switchEnglish(main);api.rows=[nodes[0]];api.archive=403;await open('tasks');
 assert.match(await live(main),/Task archive unavailable.*Access denied/);
 assert.doesNotMatch(await main.textContent(),/another visible node|No visible archive entries/);
 api.archive=503;await refresh.click();await state('fresh');
 assert.match(await live(main),/Task archive unavailable.*Refresh later/);
 assert.doesNotMatch(await live(main),/Access denied|No visible archive entries/);
 api.archive=401;await refresh.click();await state('denied');
 assert.equal(await main.getByRole('combobox').count(),0);
 assert.doesNotMatch(await main.textContent(),/alpha|beta|First guest/);
 api.archive=200;await refresh.click();await state('fresh');
 assert.match(await live(main),/No visible archive entries/);
 const count=api.requests.length;api.rows=[];await refresh.click();await state('fresh');
 assert.match(await live(main),/No visible node. Archive not requested/);
 assert.deepEqual(api.requests.slice(count),['inventory']);
});
test('language action names identify their visible target, and missing metrics have spoken equivalents',async t=>{
 const {main,open}=await visit(t);
 assert.equal(await main.getByRole('button',{name:/EN.*английский/i}).count(),1);
 await switchEnglish(main);
 assert.equal(await main.getByRole('button',{name:/RU.*Russian/i}).count(),1);
 await open('guests');
 assert.match(await main.locator('[data-mobile-guest]').ariaSnapshot(),/unavailable/i);
});

function contrast(a,b){
 function light(c){
  const [r,g,b]=c.map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
  return .2126*r+.7152*g+.0722*b;
 }
 const [min,max]=[light(a),light(b)].sort((x,y)=>x-y);
 return (max+.05)/(min+.05);
}
async function colors(control){
 return control.evaluate(e=>{
  const c=getComputedStyle(e),p=getComputedStyle(e,'::placeholder');
  const rgb=s=>s.match(/[\d.]+/g).slice(0,3).map(Number);
  return {fg:rgb(c.color),bg:rgb(c.backgroundColor),line:rgb(c.borderColor),hint:rgb(p.color),opacity:Number(p.opacity)};
 });
}
test('the rendered selector remains legible with a light system theme',async t=>{
 const {page,main,open}=await visit(t,{width:320,height:568});
 await open('guests');
 const select=main.getByRole('combobox'),{fg}=await colors(select);
 // WebKit can paint a native light widget even when computed background-color is dark.
 const png=await select.screenshot({scale:'css'});
 const surface=await page.evaluate(async encoded=>{
  const img=new Image();img.src='data:image/png;base64,'+encoded;await img.decode();
  const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
  const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
  const pixels=ctx.getImageData(6,6,img.width-12,img.height-12).data;
  return [0,1,2].map(channel=>{
   const values=[];for(let i=channel;i<pixels.length;i+=4)values.push(pixels[i]);
   return values.sort((a,b)=>a-b)[Math.floor(values.length/2)];
  });
 },png.toString('base64'));
 assert.ok(contrast(fg,surface)>=4.5,'selector contrast '+contrast(fg,surface).toFixed(2));
});
test('search hint and input boundary have sufficient contrast',async t=>{
 const {main,open}=await visit(t);await open('guests');
 const {hint,bg,line,opacity}=await colors(main.getByRole('searchbox'));
 const painted=hint.map((v,i)=>v*opacity+bg[i]*(1-opacity));
 assert.ok(contrast(painted,bg)>=4.5,'placeholder contrast '+contrast(painted,bg).toFixed(2));
 assert.ok(contrast(line,bg)>=3,'field boundary contrast '+contrast(line,bg).toFixed(2));
});
test('portrait and rotated layouts respect safe areas, reduced motion and 44px targets',async t=>{
 const {page,context,main,open}=await visit(t,{width:320,height:568});
 const cdp=webkit?null:await context.newCDPSession(page);
 for(const [width,height,top,left,bottom] of [[320,568,47,0,34],[844,390,0,47,21]]){
  await page.setViewportSize({width,height});
  if(cdp)await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top,left,right:left,bottom}});
  await open('guests');
  const geometry=await main.evaluate(e=>({
   overflow:document.documentElement.scrollWidth-innerWidth,
   motion:document.getAnimations().length,
   reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,
   controls:[...e.querySelectorAll('button,input,select,a')].filter(n=>n.getClientRects().length).map(n=>{
    const r=n.getBoundingClientRect();return [n.textContent||n.tagName,r.width,r.height,r.top,r.right,r.bottom,r.left];
   })
  }));
  assert.equal(geometry.overflow,0);assert.equal(geometry.reduced,true);assert.equal(geometry.motion,0);
  for(const [name,w,h,y,r,b,x] of geometry.controls){
   assert.ok(w>=44&&h>=44,name+' target '+w+'×'+h);
   if(cdp)assert.ok(y>=top&&x>=left&&r<=width-left&&b<=height-bottom,name+' outside safe area');
  }
 }
});
test('fixed navigation does not obscure keyboard focus in a short viewport',async t=>{
 const {page,context,main,open,native}=await visit(t);
 await open('guests');
 const cdp=webkit?null:await context.newCDPSession(page),search=main.getByRole('searchbox');
 for(const [width,height,bottom] of [[568,276,21],[390,275,34],[320,320,34]]){
  await page.setViewportSize({width,height});
  if(cdp)await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,left:0,right:0,bottom}});
  await native.focus();await page.keyboard.press('Tab');assert.equal(await focused(search),true);
  const geometry=await search.evaluate(async e=>{
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   const r=e.getBoundingClientRect(),nav=document.querySelector('nav').getBoundingClientRect();
   return {top:r.top,bottom:r.bottom,bar:nav.top,hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===e};
  });
  assert.ok(geometry.top>=0&&geometry.bottom<=geometry.bar&&geometry.hit,width+'×'+height+' '+JSON.stringify(geometry));
 }
});
test('a cold landscape entry offers a tappable mobile link inside the safe area',async t=>{
 const context=await browser.newContext({viewport:{width:844,height:390},hasTouch:true,isMobile:true,serviceWorkers:'block',colorScheme:'light'});
 const bad=[];
 t.after(async()=>{await context.close();assert.deepEqual(bad,[])});
 await context.route('**/*',r=>{
  const url=r.request().url();
  if(r.request().method()==='GET'){
   if(url===entry||url===entry+'?view=mobile')return r.fulfill({contentType:'text/html',body:html});
   if(url===origin+'/')return r.fulfill({contentType:'text/html',body:'<p>Stock interface</p>'});
   if(url===origin+'/api2/json/cluster/resources')return r.fulfill({json:{data:[]}});
  }
  bad.push(url);return r.abort();
 });
 await context.routeWebSocket('**/*',ws=>{bad.push('websocket');ws.close()});
 const page=await context.newPage();page.setDefaultTimeout(3500);
 const inset=webkit?0:47;
 if(inset)await (await context.newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride',{insets:{left:inset,right:inset,bottom:21,top:0}});
 await page.goto(entry);
 const link=page.locator('#orbit-mobile-link');await link.waitFor();
 const rect=await link.boundingBox();
 assert.ok(rect.x>=inset&&rect.x+rect.width<=844-inset,'mobile link overlaps cutout '+JSON.stringify(rect));
 assert.ok(rect.height>=44&&rect.width>=44,'mobile link target '+JSON.stringify(rect));
 const fg=await colors(link),bg=await colors(page.locator('body'));
 assert.ok(contrast(fg.fg,bg.bg)>=4.5,'fallback link contrast '+contrast(fg.fg,bg.bg).toFixed(2));
 await link.tap();await page.locator('#orbit-mobile [data-mobile-state="fresh"]').waitFor();
 assert.equal(page.url(),entry+'?view=mobile');
 assert.equal(await page.locator('#workspace').getAttribute('src'),null);
});
test('enlarged text and a long guest name leave the final metrics scrollable above the bar',async t=>{
 const {page,open,main,api}=await visit(t,{width:320,height:568});
 api.rows=[nodes[0],guest('W'.repeat(512))];await open('guests');
 await page.addStyleTag({content:'.om-shell,.om-shell *{font-size:30px!important;line-height:1.45!important}'});
 const geometry=await main.evaluate(async root=>{
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  scrollTo(0,document.documentElement.scrollHeight);
  return {last:root.querySelector('[data-mobile-guest]').getBoundingClientRect().bottom,
   bar:root.querySelector('nav').getBoundingClientRect().top,overflow:document.documentElement.scrollWidth-innerWidth};
 });
 assert.equal(geometry.overflow,0);
 assert.ok(geometry.last<=geometry.bar,'final metrics clipped '+JSON.stringify(geometry));
});
test('a taller archive status does not push the focused selector behind the bar',async t=>{
 const {page,api,main,open,state}=await visit(t,{width:390,height:275});
 await open('tasks');
 const select=main.getByRole('combobox');await select.focus();
 api.archive=403;await select.selectOption('beta');await state('fresh');
 assert.equal(await focused(select),true);
 const r=await select.evaluate(e=>({bottom:e.getBoundingClientRect().bottom,bar:document.querySelector('nav').getBoundingClientRect().top}));
 assert.ok(r.bottom<=r.bar,'denied archive covered the picker '+JSON.stringify(r));
});
test('search and guest type keep visible labels after a query is entered',async t=>{
 const {main,open}=await visit(t,{width:320,height:568});
 await open('guests');
 const search=main.getByRole('searchbox',{name:'Поиск гостей'}),kind=main.getByRole('combobox',{name:'Тип гостя'});
 await search.fill('101');
 for(const [control,label] of [[search,'Поиск гостей'],[kind,'Тип гостя']]){
  assert.ok(await control.evaluate((e,label)=>Array.from(e.labels).some(n=>n.innerText.includes(label)&&n.getClientRects().length>0),label),'missing visible label '+label);
 }
 const order=await main.locator('label,input,select:visible').evaluateAll(nodes=>nodes.map(e=>e.htmlFor||e.id));
 const first=await search.getAttribute('id'),second=await kind.getAttribute('id');
 assert.deepEqual(order,[first,first,second,second],'each label should precede its own field in reading order');
});

test('a long selected node and offline guidance fit the first 320px view and expire together',async t=>{
 const {page,main,api,state,refresh}=await visit(t,{width:320,height:568,clock:true});
 const name='coordinator-north-group-02-edge-rack-12-zone-datacenter-1';
 api.rows=[{...nodes[0],node:name,id:'node/'+name,status:'offline'}];
 await refresh.click();await state('fresh');
 const summary=main.locator('#om-node-status'),picker=main.getByRole('combobox');
 assert.equal(await summary.count(),1);
 assert.match(await summary.innerText(),/Недоступен/);
 assert.ok(await summary.evaluate(e=>{
  const r=e.getBoundingClientRect(),select=document.querySelector('.om-picker');
  return r.height>=44&&[.1,.5,.9].every(x=>document.elementFromPoint(r.left+r.width*x,r.top+r.height/2)===select);
 }),'the whole visible name and status should open the native node selector');
 assert.match(await main.locator('#om-node-hint').innerText(),/Проверьте узел в Proxmox/);
 assert.ok((await summary.textContent()).includes(name));
 assert.match(await picker.getAttribute('aria-describedby'),/^om-node-status( |$)/);
 assert.match(await main.locator('[data-mobile-cpu]').ariaSnapshot(),/нет данных/);
 const box=await summary.boundingBox(),nav=await main.getByRole('navigation').boundingBox();
 assert.ok(box.x>=0&&box.x+box.width<=320&&box.y+box.height<=nav.y);
 await switchEnglish(main);
 assert.match(await summary.innerText(),/Offline/);
 assert.match(await main.locator('#om-node-hint').innerText(),/Check the node in Proxmox/);
 assert.doesNotMatch(await summary.innerText(),/Недоступен/);
 await page.addStyleTag({content:'.om-shell,.om-shell *{font-size:30px!important;line-height:1.45!important}'});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
 assert.equal(await summary.evaluate(e=>e.scrollWidth-e.clientWidth),0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
 assert.deepEqual(api.requests,['inventory','inventory','inventory']);
 await page.clock.fastForward(16001);await state('expired');
 assert.equal(await summary.count(),0);
 assert.ok(!(await main.textContent()).includes(name));
 assert.ok(!(await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]))).includes(name));
});

test('node status distinguishes missing measurements from zero and follows the selected node',async t=>{
 const {main,api,refresh,state,open,hold}=await visit(t);
 const picker=main.getByRole('combobox'),summary=main.locator('#om-node-status');
 api.rows=[{...nodes[0],cpu:0,mem:0},{...nodes[1],status:undefined}];
 await switchEnglish(main);
 assert.equal(await summary.count(),1);
 assert.match(await summary.innerText(),/alpha.*Online/s);
 assert.equal(await main.locator('#om-node-hint').count(),0);
 assert.match(await main.locator('[data-mobile-cpu]').innerText(),/0%/);
 await picker.focus();const waiting=hold();await picker.selectOption('beta');await waiting;
 assert.equal(await summary.count(),0);
 assert.equal(await picker.getAttribute('aria-describedby'),null);
 api.release();await state('fresh');
 assert.match(await summary.innerText(),/beta.*Unknown/s);
 assert.match(await main.locator('#om-node-hint').innerText(),/Check the node in Proxmox/);
 assert.match(await main.locator('[data-mobile-cpu]').ariaSnapshot(),/unavailable/);
 api.rows=[{...nodes[1],cpu:null}];
 await refresh.click();await state('fresh');
 assert.match(await summary.innerText(),/beta.*Online/s);
 assert.match(await main.locator('#om-node-hint').innerText(),/unavailable.*zero/is);
 await open('guests');
 assert.equal(await summary.count(),0);
 assert.deepEqual(api.requests,Array(5).fill('inventory'));
});

test('archive permission and node status remain separate, session loss clears both',async t=>{
 const {page,main,api,open,state,refresh}=await visit(t);
 const summary=main.locator('#om-node-status'),picker=main.getByRole('combobox');
 api.rows=[nodes[0],{...nodes[1],status:'offline'}];api.archive=403;
 await switchEnglish(main);await open('tasks');
 assert.equal(await summary.count(),1);
 assert.match(await summary.innerText(),/alpha.*Online/s);
 assert.match(await live(main),/Access denied/);
 assert.match(await picker.getAttribute('aria-describedby'),/^om-node-status( |$)/);
 await picker.selectOption('beta');await state('fresh');
 assert.match(await summary.innerText(),/beta.*Offline/s);
 assert.match(await live(main),/Access denied/);
 assert.deepEqual(api.requests,['inventory','inventory','inventory','archive/alpha','inventory','archive/beta']);
 api.archive=401;await refresh.click();await state('denied');
 assert.equal(await summary.count(),0);
 assert.doesNotMatch(await main.innerText(),/alpha|beta|Offline/);
 api.archive=200;await refresh.click();await state('fresh');
 assert.match(await summary.innerText(),/alpha.*Online/s);
 await page.evaluate(()=>window.dispatchEvent(new Event('blur')));await state('idle');
 assert.equal(await summary.count(),0);
 assert.doesNotMatch(await main.textContent(),/alpha|beta/);
});

test('first launch without visible nodes offers a native access check and no measurements',async t=>{
 const {main,api,open}=await visit(t);
 api.rows=[];await switchEnglish(main);
 assert.match(await live(main),/No visible nodes or guests.*Check your access in Proxmox/);
 assert.equal(await main.locator('#om-node-status').count(),0);
 await open('tasks');
 assert.match(await live(main),/Archive not requested.*Check your access in Proxmox/);
 assert.deepEqual(api.requests,Array(3).fill('inventory'));
});
