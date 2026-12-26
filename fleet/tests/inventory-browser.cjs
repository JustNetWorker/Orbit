'use strict';
// UI with synthetic ACL-filtered snapshots. No real PVE endpoints or credentials.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const web=path.resolve(__dirname,'../orbitfleet/web');

module.exports=async function inventoryBrowser(browser){
 const origin='https://fleet-inventory-fixture.invalid';
 const {snapshot,capability}=require('./inventory-fixture.cjs');
 for(const width of [390,1280]){
  const context=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});
  const calls=[],bad=[];
  try{
   await context.route('**/*',async r=>{
    const q=r.request(),url=new URL(q.url());
    if(url.origin!==origin){bad.push(url.origin);return r.abort();}
    const assets={'/':'index.html','/fleet.js':'fleet.js','/locale.js':'locale.js','/fleet.css':'fleet.css'};
    if(assets[url.pathname])return r.fulfill({contentType:url.pathname==='/'?'text/html':url.pathname.endsWith('.css')?'text/css':'text/javascript',body:fs.readFileSync(path.join(web,assets[url.pathname]))});
    calls.push({path:url.pathname,method:q.method(),body:q.postDataJSON()||null});
    switch(url.pathname){
     case '/api/v1/session':return r.fulfill({json:{mode:'managed',authenticated:true,csrf:'test-csrf'}});
     case '/api/v1/snapshot':return r.fulfill({json:snapshot});
     case '/api/v1/actions':return r.fulfill({json:{guests:[capability('Alpha',100,['start']),capability('Beta',100,['shutdown'],'lxc'),capability('Cached',100,['start'])]}});
     case '/api/v1/recent':return r.fulfill({json:[]});
     case '/api/v1/plan':return r.fulfill({json:{planId:'test-plan',action:'start',type:'qemu',vmid:100,node:'Alpha-n1',confirmation:'START alpha qemu/100',before:'stopped',after:'running'}});
     default:bad.push(url.pathname);return r.abort();
    }
   });
   const page=await context.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin+'/');
   const card=name=>page.locator('#sites .site').filter({has:page.getByRole('heading',{name,exact:true})});
   await card('Alpha').waitFor();
   const ids=async()=>card('Alpha').locator('.guest-row small').allTextContents();
   const initialTotals=await page.locator('#metrics').textContent();
   // An unsorted server snapshot must be displayed using *numeric* VMID order.
   assert.deepEqual(await ids(),['QEMU 100 • Alpha-n1','QEMU 999 • Alpha-n1','QEMU 1000 • Alpha-n1'],'VMID order must be numeric, not response or lexical order');
   assert.match(await page.locator('#matchCount').textContent(),/Matches in visible inventory: 7/);
   assert.equal(await card('Beta').getByText('Template',{exact:true}).count(),2); // name and badge
   await page.locator('#sortGuests').selectOption('name');
   assert.deepEqual(await ids(),['QEMU 1000 • Alpha-n1','QEMU 100 • Alpha-n1','QEMU 999 • Alpha-n1']);
   // Filters compose, include paused/suspended, and do not rewrite totals or make requests.
   const before=calls.length;
   await page.locator('#siteFilter').selectOption('alpha');
   await page.locator('#typeFilter').selectOption('qemu');
   await page.locator('#statusFilter').selectOption('paused');
   await page.locator('#search').fill('  zeBRA  ');
   assert.deepEqual(await ids(),['QEMU 999 • Alpha-n1']);
   assert.match(await page.locator('#matchCount').textContent(),/Matches in visible inventory: 1/);
   await page.locator('#search').fill('');
   await page.locator('#statusFilter').selectOption('suspended');
   assert.deepEqual(await ids(),['QEMU 1000 • Alpha-n1']);
   assert.equal(await page.locator('#metrics').textContent(),initialTotals);
   assert.equal(calls.length,before,'filtering and sorting must only use the current snapshot');
   // The refresh must preserve filters and selected sorting.
   const refreshResponse=page.waitForResponse(r=>r.url().endsWith('/api/v1/recent'));
   await page.locator('#refresh').click();await refreshResponse;
   await page.locator('#sites').getByText('Apple',{exact:true}).waitFor();
   assert.equal(await page.locator('#sortGuests').inputValue(),'name');
   assert.equal(await page.locator('#statusFilter').inputValue(),'suspended');
   assert.equal(await page.locator('#siteFilter').inputValue(),'alpha');
   // Reset restores all guest filters, sort preference remains.
   await page.locator('#clearFilters').click();
   assert.equal(await page.locator('#search').inputValue(),'');
   assert.equal(await page.locator('#siteFilter').inputValue(),'');
   assert.equal(await page.locator('#typeFilter').inputValue(),'');
   assert.equal(await page.locator('#statusFilter').inputValue(),'');
   assert.equal(await page.locator('#sortGuests').inputValue(),'name');
   assert.match(await page.locator('#matchCount').textContent(),/Matches in visible inventory: 7/);
   await page.locator('#search').fill('no-match');
   assert.equal(await page.locator('.guest-row').count(),0);
   assert.match(await page.locator('#matchCount').textContent(),/Matches in visible inventory: 0/);
   assert.equal(await page.locator('#sites .site').count(),7);
   assert.match(await card('Alpha').textContent(),/No matches/);
   assert.match(await card('Cached').textContent(),/Last known inventory/);
   assert.match(await card('Cached empty').textContent(),/No guests were visible in the last snapshot/);
   assert.match(await card('Empty').textContent(),/No guests visible to this token/);
   assert.match(await card('Unavailable').textContent(),/Current inventory unavailable/);
   assert.match(await card('Loading').textContent(),/Inventory not yet received/);
   await page.locator('#clearFilters').click();
   // RU translation covers new controls and states; smaller viewport must not scroll horizontally.
   await page.locator('#lang').click();
   assert.match(await page.locator('#matchCount').textContent(),/Совпадений среди видимых: 7/);
   assert.match(await card('Cached').textContent(),/Последний известный снимок/);
   assert.equal(await page.locator('#statusFilter option[value="paused"]').textContent(),'На паузе');
   assert.equal(await page.locator('#sortGuests option[value="vmid"]').textContent(),'VMID (по возрастанию)');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'fit viewport '+width);
   // Sorting and duplicate IDs must never grant the wrong control. Stale caps are not executable.
   assert.equal(await card('Cached').locator('.guest-row button').count(),0);
   assert.equal(await card('Beta').getByRole('button',{name:'Запустить',exact:true}).count(),0);
   await card('Alpha').getByRole('button',{name:'Запустить',exact:true}).click();
   await page.getByText('START alpha qemu/100',{exact:true}).waitFor();
   assert.deepEqual(calls.find(c=>c.path==='/api/v1/plan').body,{siteId:'alpha',type:'qemu',vmid:100,action:'start'});
   assert.equal(calls.filter(c=>c.method==='POST'&&c.path!=='/api/v1/plan').length,0);
   assert.deepEqual(errors,[]);assert.deepEqual(bad,[]);
   console.log('Fleet filtered inventory synthetic browser '+width+'px PASS');
  }finally{await context.close();}
 }
};
