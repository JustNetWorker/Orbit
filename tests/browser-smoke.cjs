'use strict';
// Browser smoke is wholly synthetic. No live PVE credentials, cookies or host are used.
// Run with playwright-core installed, and a Playwright Chromium or CHROMIUM_EXECUTABLE.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const wrapper=fs.readFileSync(path.join(root,'dist','orbit.html'),'utf8');
const fixture=fs.readFileSync(path.join(__dirname,'fixtures','pve.html'),'utf8');
const origin='https://orbit-smoke.invalid';
const entry=origin+'/pve2/js/orbit-public.html';
const G=1024**3;
const inventory=[
 {id:'node/pve',type:'node',node:'pve',status:'online',cpu:.24,maxcpu:8,mem:6*G,maxmem:16*G,disk:25*G,maxdisk:100*G,uptime:91456},
 {id:'qemu/101',type:'qemu',node:'pve',vmid:101,name:'demo-web',status:'running',cpu:.12,maxcpu:2,mem:1*G,maxmem:2*G,disk:8*G,maxdisk:32*G,uptime:78204,netin:10824,netout:9452,diskread:1024,diskwrite:256},
 {id:'qemu/102',type:'qemu',node:'pve',vmid:102,name:'demo-worker',status:'stopped',cpu:0,maxcpu:2,mem:0,maxmem:4*G,disk:5*G,maxdisk:32*G,uptime:0},
 {id:'lxc/103',type:'lxc',node:'pve',vmid:103,name:'demo-db',status:'running',cpu:.08,maxcpu:1,mem:1*G,maxmem:3*G,disk:14*G,maxdisk:32*G,uptime:48204},
 {id:'storage/pve/local',type:'storage',node:'pve',storage:'local',status:'available',disk:25*G,maxdisk:100*G,content:'iso,vztmpl,backup'},
 {id:'storage/pve/local-lvm',type:'storage',node:'pve',storage:'local-lvm',status:'available',disk:87*G,maxdisk:500*G,content:'images,rootdir'}
];
async function scenario(browser,width,authenticated){
 const context=await browser.newContext({viewport:{width,height:width===390?844:1080},colorScheme:'light',serviceWorkers:'block'});
 const errors=[],badRequests=[],requests=[];
 await context.route('**/*',async route=>{
   const request=route.request(),u=new URL(request.url());
   requests.push([request.method(),u.pathname]);
   if(u.origin!==origin||request.method()!=='GET'){
     badRequests.push(request.method()+' '+u.origin+u.pathname);return route.abort();
   }
   if(u.pathname==='/pve2/js/orbit-public.html')return route.fulfill({contentType:'text/html; charset=utf-8',body:wrapper});
   if(u.pathname==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:fixture.replace('/* AUTHENTICATED */',String(authenticated))});
   if(u.pathname==='/api2/json/cluster/resources')return route.fulfill({json:{data:inventory}});
   if(/^\/api2\/json\/nodes\/pve\/(?:qemu\/101\/)?rrddata$/.test(u.pathname)){
      const time=Math.floor(Date.now()/1000),data=Array.from({length:5},(_,i)=>({time:time-(5-i)*60,cpu:.12+i*.02,mem:6*G,maxmem:16*G,memtotal:16*G,memused:6*G,netin:4096,netout:1024}));
      return route.fulfill({json:{data}});
   }
   if(u.pathname==='/api2/json/nodes/pve/disks/list')return route.fulfill({json:{data:[]}});
   if(u.pathname==='/api2/json/nodes/pve/status')return route.fulfill({json:{data:{'current-kernel':{release:'6.14.0-demo'}}}});
   if(u.pathname==='/api2/json/nodes/pve/hardware/pci')return route.fulfill({json:{data:[
      {id:'0000:01:00.0',vendor:'0x1234',device:'0x1111',device_name:'Demo PCI adapter',vendor_name:'Synthetic',driver:'demo-driver',iommugroup:2},
      {id:'0000:02:00.0',vendor:'0x1234',device:'0x2222',device_name:'Demo PCI bridge'}
   ]}});
   if(u.pathname.startsWith('/api2/json/'))return route.fulfill({status:403,json:{data:null}});
   return route.fulfill({status:404,body:''});
 });
 assert.equal(typeof context.routeWebSocket,'function','Playwright 1.48+ required to block WebSockets');
 await context.routeWebSocket('**/*',ws=>{badRequests.push('WebSocket '+ws.url());ws.close();});
 const page=await context.newPage();
 page.on('pageerror',error=>errors.push(String(error)));
 try {
   await page.goto(entry,{waitUntil:'domcontentloaded'});
   const native=page.frameLocator('#workspace');
   if(!authenticated){
     await page.locator('#message').filter({hasText:'Для входа используйте форму Proxmox.'}).waitFor();
     assert.equal(await native.locator('iframe.ob-desk').count(),0);
     assert.equal(requests.filter(x=>x[1].startsWith('/api2/')).length,0);
     return;
   }
   const desk=native.frameLocator('iframe.ob-desk');
   await desk.getByText('demo-web',{exact:true}).first().waitFor({timeout:15000});
   await desk.getByText('demo-db',{exact:true}).first().waitFor();
   await page.locator('body.ready').waitFor();
   assert.ok(requests.some(r=>r[1]==='/api2/json/cluster/resources'));
   // Native wrapper, real panel source and nested desk rendered, not a stand-alone HTML approximation.
   const viewport=await native.locator('iframe.ob-desk').evaluate(e=>e.getBoundingClientRect().width);
   assert.ok(viewport>0, 'desk visible');
   if(width===390)assert.ok(viewport<=390,'mobile nested desk must fit viewport: '+viewport);
   if(width===1280&&process.env.ORBIT_SMOKE_SCREENSHOT==='1'){
     fs.mkdirSync(path.join(root,'docs'),{recursive:true});
     await page.screenshot({path:path.join(root,'docs','preview.png'),animations:'disabled'});
   }
   // Theme Studio / driver checks are supplied by the actual built desk.
   const theme=desk.locator('#orb-theme-studio');
   await theme.waitFor({state:'attached'});
   if(await theme.isVisible())await theme.click();else await theme.evaluate(()=>window.OrbitThemeStudio.open());
   const studio=desk.locator('dialog.ots-dialog[open]');
   await studio.waitFor();
   assert.equal(await studio.locator('input[type=color]').count(),16);
   await studio.locator('details summary').click();
   await studio.locator('[data-action=export]').click();
   const area=studio.locator('textarea');
   const palette=JSON.parse(await area.inputValue());
   assert.equal(palette.version,1);
   await area.fill('{"invalid":true}');
   await studio.locator('[data-action=import]').click();
   await studio.locator('.ots-status.error').waitFor();
   palette.light.accent='#125BAC';
   await area.fill(JSON.stringify(palette));
   await studio.locator('[data-action=import]').click();
   await studio.locator('[data-action=save]').click();
   await studio.waitFor({state:'detached'});
   const persisted=await desk.locator('body').evaluate(()=>JSON.parse(localStorage.getItem('orbit.theme-studio.v1')));
   assert.equal(persisted.light.accent,'#125BAC');
   const drivers=desk.locator('#orb-driver-center');
   await drivers.click();
   const driver=desk.locator('#orbitDriverCenterDialog[open]');
   await driver.waitFor();
   await driver.getByText('6.14.0-demo',{exact:true}).waitFor();
   await driver.getByText('demo-driver',{exact:true}).waitFor();
   await driver.getByText('API не сообщает',{exact:true}).first().waitFor();
   assert.equal(requests.filter(r=>r[1]==='/api2/json/nodes/pve/hardware/pci').length,1);
   await driver.getByRole('button',{name:'Закрыть',exact:true}).click();
   await driver.waitFor({state:'detached'});
   // Overview -> actual monitor toolbar, then scope/range/history switches.
   await desk.getByRole('button',{name:'Мониторинг',exact:true}).click();
   await desk.getByRole('heading',{name:'Мониторинг',exact:true}).waitFor();
   await desk.locator('#orb-settings').click();
   const settings=desk.locator('dialog[open]');
   await settings.locator('#orb-node').waitFor();
   await settings.locator('#orb-interval').waitFor();
   await settings.getByRole('button',{name:'Закрыть',exact:true}).click();
   await desk.locator('.plotTabs .switches button').nth(1).click();
   assert.equal(await desk.locator('.plotTabs .switches button').nth(1).getAttribute('aria-pressed'),'true');
   await desk.locator('.plotTabs .seg button').nth(2).click();
   assert.equal(await desk.locator('.plotTabs .seg button').nth(2).getAttribute('aria-pressed'),'true');
   await desk.locator('.plotTabs .switches button').nth(7).click();
   await desk.getByRole('combobox',{name:'Машина'}).selectOption('101');
   await desk.locator('#tele').waitFor();
   // This wait ensures the request actually executed instead of just rendering the controls.
   if(!requests.some(r=>r[1]==='/api2/json/nodes/pve/qemu/101/rrddata'))await page.waitForRequest(r=>r.url().includes('/qemu/101/rrddata'),{timeout:5000});
   assert.ok(requests.some(r=>r[1]==='/api2/json/nodes/pve/rrddata'));
   if(width===1280){
     await native.locator('#orb-standard').click();
     await native.locator('iframe.ob-desk').waitFor({state:'hidden'});
     await native.locator('#orb-return').click();
     await desk.getByRole('heading',{name:'Мониторинг',exact:true}).waitFor();
     await native.locator('#orb-nav [data-mode="0"]').click();
     await desk.getByRole('heading',{name:'Обзор',exact:true}).waitFor();
   }
   await desk.locator('#orb-settings').click();
   await desk.locator('#orb-node').selectOption('pve');
   await desk.locator('#orb-interval').selectOption('10');
   await Promise.all([
      page.waitForEvent('framenavigated',{predicate:f=>f===page.mainFrame(),timeout:10000}),
      desk.getByRole('button',{name:'Сохранить и перезагрузить',exact:true}).click()
   ]);
   await desk.getByText('demo-web',{exact:true}).first().waitFor();
   await desk.locator('#status').filter({hasText:'каждые 10 с'}).waitFor();
   const persistedAfterReload=await desk.locator('body').evaluate(()=>JSON.parse(localStorage.getItem('orbit.web.public.settings.v1')));
   assert.deepEqual(persistedAfterReload,{node:'pve',interval:10});
   // Simulated loss of native session removes the desk and returns to the login guard.
   await native.locator('body').evaluate(()=>{window.Proxmox.UserName=''});
   await page.locator('#message').filter({hasText:'Для входа используйте форму Proxmox.'}).waitFor();
   await native.locator('iframe.ob-desk').waitFor({state:'detached'});
 } finally {
   await context.close();
   assert.deepEqual(badRequests,[],'non-fixture traffic / mutation rejected');
   assert.deepEqual(errors,[],'page exceptions');
 }
}
(async()=>{
 const options={headless:true,args:['--disable-background-networking','--disable-sync','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND']};
 if(process.env.CHROMIUM_EXECUTABLE)options.executablePath=process.env.CHROMIUM_EXECUTABLE;
 const browser=await chromium.launch(options);
 try{
  for(const [w,auth] of [[1280,false],[1280,true],[390,true]]){
   await scenario(browser,w,auth);
   console.log('PASS '+w+'px '+(auth?'synthetic signed-in wrapper + desk':'login guard'));
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
