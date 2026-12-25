const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const {pathToFileURL}=require('node:url');
const entry=pathToFileURL(path.resolve(root,'dist/orbit-demo.html')).href;
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),headless:true,args:['--disable-background-networking','--disable-sync','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND']});
 try{
 for(const width of [1280,390]){
 const c=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
 const traffic=[],errors=[];
 await c.route('**/*',r=>{if(r.request().url()===entry)return r.continue(); traffic.push(r.request().url());return r.abort()});
 await c.routeWebSocket('**/*',ws=>{traffic.push(ws.url());ws.close()});
 const p=await c.newPage();p.on('pageerror',e=>errors.push(String(e)));
 await p.goto(entry);
 await p.locator('#rows .guest').nth(7).waitFor();
 assert.equal(await p.locator('#rows .guest').count(),8);
 assert.equal(await p.locator('.brand svg.logo ellipse').getAttribute('transform'),'rotate(-32 18 18)');
 const colors={cpu:'#1766cc',ram:'#7548c8',disk:'#a85b10',net:'#08796e'};
 const darkColors={cpu:'#63adff',ram:'#ae8bff',disk:'#fbb56b',net:'#31c9b5'};
 for(const metric of Object.keys(colors)){
   assert.equal(await p.locator('.metrics .chart.'+metric).evaluate(el=>getComputedStyle(el).getPropertyValue('--series').trim()),colors[metric]);
 }
 if(width===390){
   const heights=await p.locator('nav button,#languages button,#theme').evaluateAll(nodes=>nodes.map(el=>el.getBoundingClientRect().height));
   assert.ok(heights.every(h=>h>=44),'mobile demo navigation targets '+heights);
 }

 await p.locator('#query').fill('<img src=https://demo.invalid/attack>');
 assert.equal(await p.locator('#rows .guest').count(),0);
 await p.locator('#clear').click();
 assert.equal(await p.locator('#rows .guest').count(),8);
 await p.locator('[data-type=LXC]').click();
 assert.equal(await p.locator('#rows .guest').count(),4);
 await p.locator('#state').selectOption('off');
 assert.equal(await p.locator('#rows .guest').count(),1);
 await p.locator('#rows .guest').first().click();
 await p.locator('#guest-card[open]').waitFor();
 await p.locator('#guest-monitor').click();
 await p.locator('#monitor:not([hidden])').waitFor();
 assert.equal(await p.locator('#scope').inputValue(),'104');
 assert.equal(await p.locator('#stopped-note').isVisible(),true);
 assert.equal(await p.locator('#charts .chart').count(),4);
 for(const metric of Object.keys(colors))assert.equal(await p.locator('#charts .chart.'+metric).evaluate(el=>getComputedStyle(el).getPropertyValue('--series').trim()),colors[metric]);

 await p.locator('[data-hours="24"]').click();
 await p.locator('#scope').selectOption('101');
 assert.equal(await p.locator('#stopped-note').isVisible(),false);
 await p.locator('#cursor').fill('37');
 assert.ok((await p.locator('#time').innerText()).includes('UTC'));
 await p.locator('[data-page=drivers]').click();
 assert.equal(await p.locator('#devices .device').count(),4);
 await p.locator('#driver-state').selectOption('missing');
 assert.equal(await p.locator('#devices .device').count(),1);
 await p.locator('#theme').click();
 await p.locator('[data-mode-choice=dark]').click();
 await p.locator('[data-color=iris]').click();
 await p.locator('#apply').click();
 assert.equal(await p.locator('html').getAttribute('data-mode'),'dark');
 await p.locator('[data-lang=en]').click();
 assert.equal(await p.locator('html').getAttribute('lang'),'en');
 assert.deepEqual(await p.evaluate(()=>Object.keys(localStorage).sort()),['orbit.web.demo.appearance.v1','orbit.web.demo.language.v1']);
 await p.reload();
 await p.locator('#rows .guest').nth(7).waitFor();
 assert.equal(await p.locator('html').getAttribute('data-mode'),'dark');
 assert.equal(await p.locator('html').getAttribute('lang'),'en');
 for(const metric of Object.keys(darkColors))assert.equal(await p.locator('.metrics .chart.'+metric).evaluate(el=>getComputedStyle(el).getPropertyValue('--series').trim()),darkColors[metric]);
 assert.deepEqual(traffic,[],'No outbound traffic from ordinary demo interaction');
 // Intentional isolated CSP probes to synthetic invalid origins. Playwright interception
 // independently prevents all actual HTTP traffic.
 const csp=await p.evaluate(async()=>{
    const violations=[];addEventListener('securitypolicyviolation',e=>violations.push(e.effectiveDirective));
    const result=[];
    for(const method of ['GET','POST'])try{await fetch('https://csp-probe.invalid/api',{method});result.push('allowed')}catch{result.push('blocked')}
    const script=document.createElement('script');script.textContent='globalThis.probeExecuted=true';document.body.appendChild(script);
    const form=document.createElement('form');form.action='https://csp-probe.invalid/';form.method='POST';document.body.append(form);form.submit();
    await new Promise(r=>setTimeout(r,150));
    return {result,violations,probeExecuted:!!globalThis.probeExecuted}
 });
 assert.deepEqual(csp.result,['blocked','blocked']);assert.ok(csp.violations.includes('connect-src'));assert.ok(csp.violations.includes('script-src-elem'));assert.ok(csp.violations.includes('form-action'));assert.equal(csp.probeExecuted,false);
 assert.deepEqual(traffic,[]);assert.deepEqual(errors,[]);
 console.log(width,'PASS file:// demo functionality and CSP',csp);
 const dims=await p.evaluate(()=>({w:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
 assert.ok(dims.scroll<=dims.w,'Horizontal overflow '+JSON.stringify(dims));
 await c.close();
 }
 // A separate CSP-only WebSocket probe: routeWebSocket can intercept before
 // Chromium's CSP, so leave it off here. DNS resolution is disabled on launch,
 // the destination is reserved .invalid, and ordinary HTTP remains intercepted.
 {
   const c=await browser.newContext({serviceWorkers:'block'});
   await c.route('**/*',r=>r.request().url()===entry?r.continue():r.abort());
   const p=await c.newPage();await p.goto(entry);
   const blocked=await p.evaluate(()=>new Promise(resolve=>{
     const done=e=>{if(e.effectiveDirective==='connect-src'&&e.blockedURI.includes('csp-probe.invalid'))resolve(true)};
     addEventListener('securitypolicyviolation',done);
     setTimeout(()=>resolve(false),1500);
     try{new WebSocket('wss://csp-probe.invalid/')}catch{}
   }));
   assert.equal(blocked,true,'Demo CSP must block WebSockets');
   await c.close();
   console.log('PASS CSP blocks deliberate WebSocket probe');
 }
 // Fresh contexts for release screenshots, with no inherited theme or language.
 if(process.env.ORBIT_SMOKE_SCREENSHOT==='1'){
   for(const [width,lang,demoPage,file] of [[1280,'en','overview','demo-en.png'],[390,'ru','overview','demo-ru-mobile.png'],[1280,'en','monitor','demo-monitor-en.png'],[390,'ru','drivers','demo-drivers-ru-mobile.png']]){
     const c=await browser.newContext({viewport:{width,height:width===390?844:1000},colorScheme:'light',serviceWorkers:'block'});
     const blocked=[];
     await c.route('**/*',r=>{if(r.request().url()===entry)return r.continue();blocked.push(r.request().url());return r.abort()});
     await c.routeWebSocket('**/*',ws=>{blocked.push(ws.url());ws.close()});
     const p=await c.newPage();await p.goto(entry);
     await p.locator('[data-lang='+lang+']').click();await p.locator('[data-page='+demoPage+']').click();
     await p.locator('#'+demoPage+':not([hidden])').waitFor();
     const dims=await p.evaluate(()=>({w:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
     assert.ok(dims.scroll<=dims.w,'Horizontal overflow '+JSON.stringify(dims));
     await p.screenshot({path:path.join(root,'docs',file),fullPage:true,animations:'disabled'});
     assert.deepEqual(blocked,[]);await c.close();console.log('PASS screenshot '+file);
   }
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
