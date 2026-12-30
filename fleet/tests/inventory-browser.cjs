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
     case '/api/v1/plan':return r.fulfill({json:{planId:'test-plan',siteId:'alpha',action:'start',type:'qemu',vmid:100,node:'Alpha-n1',confirmation:'START alpha qemu/100',before:'stopped',after:'running'}});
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
   // Compare from the keyboard, without changing filters, fetching data or entering a managed workflow.
   const comparison=page.locator('#siteComparison'),summary=page.locator('#comparisonTitle');
   const comparisonRequests=calls.length;
   await summary.focus();await page.keyboard.press('Enter');
   const compareBeta=comparison.locator('article').filter({has:page.getByRole('heading',{name:'Beta',exact:true})});
   await compareBeta.waitFor();
   assert.deepEqual(await compareBeta.locator('dd').allTextContents(),['0 / 0','1 / 1','1','1']);
   assert.deepEqual(await comparison.locator('article').filter({has:page.getByRole('heading',{name:'Unavailable',exact:true})}).locator('dd').allTextContents(),['—','—','—','—']);
   assert.equal(await comparison.getByRole('button').count(),0);
   assert.equal(calls.length,comparisonRequests);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'comparison must fit viewport '+width);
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
   // Remember and reapply a narrow view with the keyboard. No URL, storage or API persistence.
   const bookmark=page.locator('#guestBookmark'),bookmarkTitle=page.locator('#bookmarkTitle');
   await bookmarkTitle.focus();await page.keyboard.press('Enter');
   await bookmark.getByRole('button',{name:'Save current view'}).focus();await page.keyboard.press('Enter');
   await page.getByText('Current view saved in this tab.',{exact:true}).waitFor();
   await page.locator('#clearFilters').click();
   await bookmark.getByRole('button',{name:'Apply saved view'}).focus();await page.keyboard.press('Enter');
   assert.deepEqual(await ids(),['QEMU 1000 • Alpha-n1']);
   assert.equal(await page.locator('#siteFilter').inputValue(),'alpha');
   assert.equal(await page.locator('#statusFilter').inputValue(),'suspended');
   assert.equal(await page.locator('#sortGuests').inputValue(),'name');
   assert.equal(calls.length,before);
   assert.deepEqual(await page.evaluate(()=>[location.search,location.hash,localStorage.length,sessionStorage.length]),['','',0,0]);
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
   assert.equal(await summary.textContent(),'Сравнить площадки');
   assert.equal(await bookmarkTitle.textContent(),'Сохранённый вид машин');
   assert.equal(await bookmark.getByRole('button',{name:'Применить сохранённый вид'}).isEnabled(),true);
   assert.match(await compareBeta.textContent(),/Статус шаблона неизвестен/);
   await summary.focus();await page.keyboard.press('Space');await compareBeta.waitFor({state:'hidden'});
   assert.equal(await page.locator('#sortGuests option[value="vmid"]').textContent(),'VMID (по возрастанию)');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'fit viewport '+width);
   // Sorting and duplicate IDs must never grant the wrong control. Stale caps are not executable.
   assert.equal(await card('Cached').locator('.guest-row button').count(),0);
   assert.equal(await card('Beta').getByRole('button',{name:'Запустить',exact:true}).count(),0);
   await card('Alpha').getByRole('button',{name:'Запустить',exact:true}).click();
   await page.getByText('START alpha qemu/100',{exact:true}).waitFor();
   assert.deepEqual(calls.find(c=>c.path==='/api/v1/plan').body,{siteId:'alpha',type:'qemu',vmid:100,action:'start'});
   assert.equal(calls.filter(c=>c.method==='POST'&&c.path!=='/api/v1/plan').length,0);
   await page.reload();await card('Alpha').waitFor();
   await bookmarkTitle.focus();await page.keyboard.press('Enter');
   await bookmark.getByText('No view saved.',{exact:true}).waitFor();
   assert.equal(await bookmark.getByRole('button',{name:'Apply saved view'}).isDisabled(),true);
   assert.deepEqual(errors,[]);assert.deepEqual(bad,[]);
   console.log('Fleet filtered inventory synthetic browser '+width+'px PASS');
  }finally{await context.close();}
 }
};
