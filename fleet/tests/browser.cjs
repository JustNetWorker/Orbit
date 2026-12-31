'use strict';
// Local fixture only, no PVE hostname or credentials.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const path=require('node:path');
const fs=require('node:fs');
const root=path.resolve(__dirname,'..');
const net=require('node:net');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function port(){
 const s=net.createServer();return new Promise((resolve,reject)=>{s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p));});});
}
(async()=>{
 const p=await port(),origin='http://127.0.0.1:'+p;
 const child=spawn('python3',['-m','orbitfleet','--demo','--port',String(p)],{cwd:root,stdio:['ignore','pipe','pipe']});
 let output='';child.stdout.on('data',v=>output+=v.toString());child.stderr.on('data',v=>output+=v.toString());
 let browser;
 try{
  for(let n=0;n<50&&!output.includes('Orbit Fleet:');n++)await sleep(100);
  assert.match(output,/Orbit Fleet:/);
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--disable-background-networking','--disable-sync','--no-first-run','--disable-component-update','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--no-proxy-server']});
  for(const width of [390,1280]){
   const context=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});
   const blocked=[],errors=[];
   await context.route('**/*',async r=>{const url=new URL(r.request().url());if(url.origin!==origin){blocked.push(url.origin);return r.abort();}return r.continue();});
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin+'/');await page.getByRole('heading',{name:'Demo Beta',exact:true}).waitFor();
   assert.equal(await page.locator('#sites .site').count(),4);
   assert.equal(await page.getByText('QEMU 100 • alpha-n1',{exact:true}).count(),1);
   assert.equal(await page.getByText('QEMU 100 • beta-n1',{exact:true}).count(),1);
   // What-if calculator exercises the fictional measurements, including a partial-ACL-like node.
   const planner=page.locator('#capacityPlanner');
   await planner.locator('summary').focus();await page.keyboard.press('Enter');
   assert.equal(await planner.locator('#capacitySite').inputValue(),'');
   await planner.locator('#capacitySite').selectOption('demo-alpha');
   await planner.locator('#capacityNode').selectOption('alpha-n1');
   await planner.locator('#capacityRam').fill('2048');
   await planner.locator('#capacityCores').fill('2');
   await planner.locator('#capacityReserve').fill('1024');
   assert.deepEqual(await planner.locator('dd').allTextContents(),['8192 MiB','5120 MiB','40.0%','2 / 8']);
   assert.match(await planner.locator('#capacityMessage').textContent(),/Arithmetic only/);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'planner fits viewport '+width);
   await planner.locator('#capacitySite').selectOption('demo-beta');
   await planner.locator('#capacityNode').selectOption('beta-n2');
   assert.equal(await planner.locator('dd').count(),0);
   assert.match(await planner.locator('#capacityMessage').textContent(),/unavailable/i);
   await planner.locator('#capacitySite').selectOption('demo-gamma');
   assert.equal(await planner.locator('#capacityNode').inputValue(),'');
   assert.match(await planner.locator('#capacityMessage').textContent(),/unavailable/i);
   await planner.locator('#capacitySite').selectOption('demo-alpha');
   await planner.locator('#capacityNode').selectOption('alpha-n1');
   await page.locator('#search').fill('web VM');
   assert.equal(await page.locator('#sites').getByText('Demo web VM',{exact:true}).count(),1);
   assert.equal(await page.locator('#sites').getByText('Demo build VM',{exact:true}).count(),0);
   await page.locator('#search').fill('');
   await page.locator('#typeFilter').selectOption('lxc');
   assert.equal(await page.locator('#sites').getByText('Demo container',{exact:true}).count(),1);
   assert.equal(await page.locator('#sites').getByText('Demo web VM',{exact:true}).count(),0);
   await page.locator('#typeFilter').selectOption('');
   assert.equal(await page.locator('#reportPanel').isVisible(),false);
   await page.locator('#previewReport').click();
   const preview=await page.locator('#reportText').inputValue(),summary=JSON.parse(preview);
   assert.equal(summary.mode,'demo');
   assert.equal(summary.sites.stale,1);
   assert.equal(summary.sites.unavailable,1);
   assert.equal(summary.completeVisibilityConfirmed,false);
   assert.equal(summary.guests.visible,3);
   assert.doesNotMatch(preview,/Demo Alpha|Demo web VM|alpha-n1|demo-alpha/);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'report fits viewport '+width);
   await page.locator('#lang').click();
   assert.equal(await planner.locator('summary').textContent(),'Прикидка ресурсов ВМ');
   assert.match(await planner.locator('#capacityMessage').textContent(),/Только расчёт по снимку/);
   await planner.locator('summary').focus();await page.keyboard.press('Space');
   assert.equal(await page.locator('#copyReport').textContent(),'Копировать JSON');
   assert.equal(await page.locator('#reportText').inputValue(),preview);
   await page.locator('#closeReport').click();assert.equal(await page.locator('#reportPanel').isVisible(),false);
   await page.getByText('ДЕМО • вымышленные серверы • управление отключено.',{exact:true}).waitFor();
   assert.equal(await page.locator('#login').isVisible(),false);
   assert.equal(await page.locator('#handoffSelector').isVisible(),false);
   const fit=await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth);
   assert.ok(fit,'must fit viewport '+width);
   assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);
   if(process.env.FLEET_SCREENSHOT_DIR)await page.screenshot({path:path.join(process.env.FLEET_SCREENSHOT_DIR,'fleet-'+width+'.png'),fullPage:true});
   await context.close();console.log('Fleet synthetic browser '+width+'px PASS');
  }
  await managed(browser);
  await require('./inventory-browser.cjs')(browser);
 }finally{if(browser)await browser.close();child.kill('SIGINT');await Promise.race([new Promise(r=>child.once('exit',r)),sleep(3000)]);if(child.exitCode===null)child.kill('SIGTERM');}
})().catch(err=>{console.error(err);process.exitCode=1;});

async function managed(browser){
 const origin='https://fleet-fixture.invalid';
 const context=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});
 const calls=[],bad=[];
 const ctConfirmation='CT-CREATE alpha lxc/201 cores=2 diskGiB=16 hostname=ct-fixture memory=2048 node=demo storage=example-store template=template:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst';
 const job={actionId:'fixture-plan',siteId:'alpha',type:'qemu',vmid:100,action:'start'};
 const snapshot={mode:'live',totals:{freshSites:1,configuredSites:1,runningGuests:0,visibleGuests:1,onlineNodes:1,cpuContributingNodes:1,memoryContributingNodes:1},sites:[{id:'alpha',label:'Fixture Alpha',state:'fresh',guests:[{type:'qemu',vmid:100,node:'demo',status:'stopped',isTemplate:false,name:'Fixture VM'}],nodes:[{node:'demo',status:'online',cpuFraction:.1,cpuThreads:8,memBytes:1024,maxMemBytes:2048}]}]};
 let logged=false,jobState=null,reads=0;
 await context.route('**/*',async r=>{
  const q=r.request(),url=new URL(q.url());if(url.origin!==origin){bad.push(url.origin);return r.abort();}
  const assets={'/':'index.html','/fleet.js':'fleet.js','/locale.js':'locale.js','/fleet.css':'fleet.css'};
  if(assets[url.pathname])return r.fulfill({contentType:url.pathname==='/'?'text/html':url.pathname.endsWith('.css')?'text/css':'text/javascript',body:fs.readFileSync(path.join(root,'orbitfleet/web',assets[url.pathname]))});
  const body=q.postDataJSON()||null;calls.push({path:url.pathname,body,method:q.method()});
  const send=json=>r.fulfill({json});
  switch(url.pathname){
   case '/api/v1/session':return send({mode:'managed',authenticated:logged,csrf:logged?'fixture-csrf':null});
   case '/api/v1/login':logged=true;return send({authenticated:true,csrf:'fixture-csrf'});
   case '/api/v1/snapshot':assert.ok(logged);return send(snapshot);
   case '/api/v1/actions':return send({guests:[{siteId:'alpha',type:'qemu',vmid:100,actions:['start','snapshot-create','config-update']}],creatable:[{siteId:'alpha',nodes:['demo'],storages:['example-store'],vmids:[200]}],ctCreatable:[{siteId:'alpha',nodes:['demo'],storages:['example-store'],vmids:[201],templates:['template:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst']}],native:[{action:'backup'}]});
   case '/api/v1/recent':return send(jobState?[{...job,state:jobState}]:[]);
   case '/api/v1/plan':
    assert.ok(logged);assert.equal(q.headers()['x-orbit-csrf'],'fixture-csrf');
    return send({...body,planId:'fixture-plan',confirmation:body.action==='ct-create'?ctConfirmation:'START alpha qemu/100',node:'demo',before:body.action==='ct-create'?'absent':'stopped',after:body.action==='ct-create'?'stopped':'running',...(body.action==='ct-create'?{afterConfig:body.options,storage:body.options.storage,diskGiB:body.options.diskGiB}:{})});
   case '/api/v1/execute':assert.equal(body.confirmation,'START alpha qemu/100');jobState='accepted';return send({...job,state:jobState});
   case '/api/v1/action/status':
    assert.equal(body.actionId,job.actionId);
    if(++reads===1)return r.fulfill({status:503,json:{}});
    snapshot.sites[0].guests[0].status='running';jobState='succeeded';return send({...job,state:jobState});
   case '/api/v1/inspect':return send({mode:'native',siteId:'alpha',node:'demo',blockedByVisibleActiveGuests:true,dispatchAllowed:false,completeVisibility:false,visibleGuestCounts:{active:1,unknown:0,stopped:0},visibleBlockers:[{type:'qemu',vmid:100,status:'running'}],checklist:['visible_active_guests','incomplete_visibility','confirm_reboot_in_native']});
   case '/api/v1/handoff':return send({...body,mode:'native',node:'demo',checklist:{en:['Fixture checklist, no changes'],ru:['Демо, изменений нет']}});
   case '/api/v1/logout':logged=false;return send({authenticated:false});
   default:bad.push(url.pathname);return r.abort();
  }
 });
 const page=await context.newPage();await page.goto(origin+'/');await page.locator('#login').waitFor();
 await page.locator('#password').fill('fixture-only-password');await page.locator('#loginButton').click();
 await page.locator('#sites').getByText('Fixture VM',{exact:true}).waitFor();await page.locator('#createPanel').waitFor();
 await page.locator('#sites').getByRole('button',{name:'Start',exact:true}).click();
 await page.locator('#confirmationText').waitFor();await page.locator('#confirmation').fill('WRONG');
 await page.locator('#execute').click();assert.equal(calls.filter(x=>x.path==='/api/v1/execute').length,0);
 await page.locator('#confirmation').fill('START alpha qemu/100');await page.locator('#execute').click();
 await page.locator('#actionResult').filter({hasText:/Unknown outcome/}).waitFor();
 await page.locator('#recentRows').getByRole('button',{name:'Check task'}).click();
 await page.locator('#actionResult').filter({hasText:'Verified complete'}).waitFor();
 await page.locator('#recentRows').getByText('Verified complete',{exact:true}).waitFor();
 assert.equal(reads,2);
 assert.equal(calls.filter(x=>x.path==='/api/v1/execute').length,1);
 await page.locator('#cancel').click();
 await page.locator('#supportItems').getByRole('button',{name:'Manual native PVE'}).click();
 await page.getByText('Fixture checklist, no changes',{exact:true}).waitFor();
 await page.locator('#createType').selectOption('lxc');
 await page.locator('#createTemplate').waitFor();
 assert.equal(await page.locator('#createStorageLabel').textContent(),'Storage');
 assert.equal(await page.locator('#sites select option[value="network"]').textContent(),'Network');
 await page.locator('#createName').fill('two words');
 assert.equal(await page.locator('#createName').evaluate(e=>e.validity.patternMismatch),true);
 await page.locator('#createName').fill('ct-fixture');
 assert.equal(await page.locator('#createName').evaluate(e=>e.checkValidity()),true);
 await page.locator('#createSubmit').click();
 await page.getByText(ctConfirmation,{exact:true}).waitFor();
 const ctPlan=calls.find(x=>x.path==='/api/v1/plan'&&x.body.action==='ct-create');
 assert.equal(ctPlan.body.type,'lxc');assert.equal(ctPlan.body.vmid,201);
 assert.equal(ctPlan.body.options.template,'template:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst');
 assert.equal(ctPlan.body.options.hostname,'ct-fixture');
 await page.locator('#cancel').click();
 await page.locator('#sites select').selectOption('maintenance');
 await page.locator('#sites').getByRole('button',{name:'Inspect',exact:true}).click();
 await page.getByText('Manual Proxmox maintenance only — Fleet cannot prove the node is empty or reboot it safely.',{exact:true}).waitFor({timeout:8000});
 assert.equal(calls.filter(x=>x.path==='/api/v1/execute').length,1);
 assert.match(await page.locator('#inventoryRows').textContent(),/qemu\/100/);
 snapshot.sites[0].guests=[];
 await page.locator('#refresh').click();
 await page.locator('#inventory').waitFor({state:'hidden',timeout:3000});
 assert.equal(await page.locator('#inventoryRows').textContent(),'');
 assert.deepEqual(bad,[]);
 await context.close();console.log('Fleet managed UI synthetic action/handoff PASS');
}
