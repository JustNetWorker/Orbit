'use strict';
// Stock mobile PVE fixture deliberately has no ExtJS PVE desktop workspace.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {launch}=require('./mobile-browser.cjs');
const wrapper=fs.readFileSync(path.resolve(__dirname,'../dist/orbit.html'),'utf8');
const origin='https://pve.example.test',entry=origin+'/pve2/js/orbit-public.html';
const sample=[{id:'node/test',type:'node',node:'test',status:'online',cpu:.25,mem:1048576,maxmem:4194304},{id:'qemu/101',type:'qemu',node:'test',vmid:101,name:'Fixture VM <img onerror=alert(1)>',status:'running',cpu:.4,mem:1048576,maxmem:2097152},{id:'lxc/102',type:'lxc',node:'test',vmid:102,name:'Fixture CT',status:'stopped'}];
async function run(){
 const browser=await launch();
 try{
 for(const width of [320,390,430]){
  const context=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2,serviceWorkers:'block'});
  const bad=[],requests=[];let code=200,rows=structuredClone(sample),hold=null;
  await context.route('**/*',async r=>{
   const u=new URL(r.request().url()),method=r.request().method();requests.push(u.pathname+u.search);
   if(method!=='GET'||u.origin!==origin){bad.push(method+' '+u.pathname);return r.abort()}
   if(u.pathname==='/pve2/js/orbit-public.html')return r.fulfill({contentType:'text/html',body:wrapper});
   if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<p>Stock Mobile Proxmox</p>'});
   if(u.pathname==='/api2/json/cluster/resources'){
    const reply={status:code,json:{data:structuredClone(rows)}}; if(hold)await hold;
    return r.fulfill(reply).catch(()=>{});
   }
   if(u.pathname==='/api2/json/nodes/test/tasks'&&u.searchParams.get('source')==='archive'&&u.searchParams.get('limit')==='50'&&/^\d+$/.test(u.searchParams.get('since'))&&/^\d+$/.test(u.searchParams.get('until'))){const now=Number(u.searchParams.get('until')),start=now-10;return r.fulfill({json:{data:[{node:'test',type:'qmstart',id:'101',status:'OK',starttime:start,endtime:now-2,upid:'UPID:test:00000001:00000002:'+start.toString(16).padStart(8,'0')+':qmstart:101:fixture@pve:'}]}})}
   bad.push(u.pathname+u.search);return r.abort();
  });
  await context.routeWebSocket('**/*',ws=>{bad.push('websocket');ws.close()});
  const page=await context.newPage();page.setDefaultTimeout(2500);page.on('pageerror',()=>bad.push('page exception'));
  await page.goto(entry,{waitUntil:'domcontentloaded'});
  const mobile=page.locator('#orbit-mobile');await mobile.waitFor();
  const tab=id=>mobile.locator(`[data-mobile-tab="${id}"]`);
  await mobile.locator('[data-mobile-state="fresh"]').waitFor();
  assert.equal(await page.locator('#workspace').getAttribute('src'),null,'no native iframe boot');
  assert.equal(await mobile.locator('a[href="/"]').count(),1);
  assert.equal(await mobile.locator('[data-mobile-cpu]').textContent(),'25%');
  await tab('guests').click();await mobile.getByText('Fixture CT',{exact:true}).waitFor();
  assert.equal(await mobile.locator('img').count(),0,'untrusted name cannot become markup');
  assert.match(await mobile.locator('[data-mobile-guest="lxc/102"]').textContent(),/—/);
  const widths=await mobile.evaluate(e=>({viewport:innerWidth,scroll:document.documentElement.scrollWidth}));assert.equal(widths.scroll,widths.viewport);
  const heights=await mobile.locator('[data-mobile-tab]').evaluateAll(ns=>ns.map(n=>n.getBoundingClientRect().height));assert.ok(heights.every(h=>h>=44));
  assert.equal(requests.filter(p=>p.includes('/tasks')).length,0);
  await tab('tasks').click();await mobile.getByText('qmstart',{exact:true}).waitFor();
  assert.equal(requests.filter(p=>p.includes('/tasks')).length,1);
  assert.equal(await mobile.locator('[data-mobile-write]').count(),0);
  code=403;await mobile.locator('[data-mobile-refresh]').click();await mobile.locator('[data-mobile-state="denied"]').waitFor();assert.doesNotMatch(await mobile.textContent(),/Fixture VM|Fixture CT|qmstart/);
  code=200;rows=[...sample,{...sample[1]}];await mobile.locator('[data-mobile-refresh]').click();await mobile.locator('[data-mobile-state="invalid"]').waitFor();
  rows=structuredClone(sample);await tab('guests').click();await mobile.getByText('Fixture CT',{exact:true}).waitFor();
  // Invalidate a held response on hidden-page event, then ensure no old labels return.
  let release;hold=new Promise(r=>release=r);await mobile.locator('[data-mobile-refresh]').click();await page.waitForTimeout(100);
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));});release();hold=null;
  await page.waitForTimeout(200);assert.doesNotMatch(await mobile.textContent(),/Fixture VM|Fixture CT/);
  assert.equal(await mobile.locator('a[href="/"]').count(),1);
  assert.deepEqual(bad,[]);await context.close();console.log('PASS stock mobile '+width+'px');
 }
 // explicit desktop route must initialize stock iframe (unmodified fallback).
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 await ctx.route('**/*',r=>new URL(r.request().url()).pathname==='/'?r.fulfill({contentType:'text/html',body:'<p>Stock Mobile Proxmox</p>'}):r.fulfill({contentType:'text/html',body:wrapper}));
 const p=await ctx.newPage();await p.goto(entry+'?view=desktop');await p.frameLocator('#workspace').getByText('Stock Mobile Proxmox').waitFor();assert.equal(await p.locator('#orbit-mobile').count(),0);await p.locator('#orbit-mobile-link[href="?view=mobile"]').waitFor();await ctx.close();
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
