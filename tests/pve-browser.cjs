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
const capture=process.env.ORBIT_SMOKE_SCREENSHOT==='1';
const captureTime=Date.UTC(2026,11,25,10,42,0);
const inventory=[
 {id:'node/pve',type:'node',node:'pve',status:'online',cpu:.24,maxcpu:8,mem:6*G,maxmem:16*G,disk:25*G,maxdisk:100*G,uptime:91456},
 {id:'qemu/101',type:'qemu',node:'pve',vmid:101,name:'demo-web',uid:'b'.repeat(20),rtime:12345677,status:'running',cpu:.12,maxcpu:2,mem:1*G,maxmem:2*G,disk:8*G,maxdisk:32*G,uptime:78204,netin:10824,netout:9452,diskread:1024,diskwrite:256},
 {id:'qemu/102',type:'qemu',node:'pve',vmid:102,name:'demo-worker',uid:'a'.repeat(20),rtime:12345678,status:'stopped',cpu:0,maxcpu:2,mem:0,maxmem:4*G,disk:5*G,maxdisk:32*G,uptime:0},
 {id:'lxc/103',type:'lxc',node:'pve',vmid:103,name:'demo-db',status:'running',cpu:.08,maxcpu:1,mem:1*G,maxmem:3*G,disk:14*G,maxdisk:32*G,uptime:48204},
 {id:'storage/pve/local',type:'storage',node:'pve',storage:'local',status:'available',disk:25*G,maxdisk:100*G,content:'iso,vztmpl,backup'},
 {id:'storage/pve/local-lvm',type:'storage',node:'pve',storage:'local-lvm',status:'available',disk:87*G,maxdisk:500*G,content:'images,rootdir'}
];

const launch=()=>{
  const options={headless:true,args:[
    '--disable-background-networking','--disable-sync','--no-first-run',
    '--disable-component-update','--host-resolver-rules=MAP * ~NOTFOUND'
  ]};
  if(process.env.CHROMIUM_EXECUTABLE)options.executablePath=process.env.CHROMIUM_EXECUTABLE;
  return chromium.launch(options);
};

function rrd(timeframe) {
  const now=Math.floor((capture?captureTime:Date.now())/1000);
  const step={hour:60,day:1200,week:7200,month:43200}[timeframe]||60;
  return Array.from({length:60},(_,i)=>({
    time:now-(60-i)*step,
    cpu:.26+Math.sin(i/4)*.06+Math.cos(i/2)*.025+Math.sin(i*3)*.035,
    iowait:.014+Math.abs(Math.cos(i/4)*.021),
    mem:G,maxmem:2*G,memtotal:16*G,memused:G*(5.72+i/140+.12*Math.sin(i/7)+.05*Math.cos(i/1.43)),
    netin:2e6+Math.abs(Math.sin(i/5)*3e6+Math.cos(i/1.42)*1e6),netout:1e6+i*1200,
    diskread:2048,diskwrite:4096,rootused:G*(24.5+Math.floor(i/9)*.08+.02*Math.sin(i))
  }));
}

async function synthetic(browser,width,options,visit){
  const context=await browser.newContext({
    viewport:{width,height:width===390?844:1080},colorScheme:'light',
    serviceWorkers:'block',timezoneId:'UTC',locale:'en-US'
  });
  const errors=[],badRequests=[],requests=[];
  const data=structuredClone(inventory);
  const settings={authenticated:true,node:'pve',...options};
  if(settings.guestName)data[1].name=settings.guestName;
  const pageUrl=settings.entry||entry;
  const count=path=>requests.filter(r=>r.pathname===path).length;
  context.setDefaultTimeout(7500);
  await context.route('**/*',async route=>{
    const request=route.request(),u=new URL(request.url());
    const html=body=>route.fulfill({contentType:'text/html; charset=utf-8',body});
    const json=data=>route.fulfill({json:{data}});
    const reject=()=>{
      badRequests.push(request.method()+' '+u.origin+u.pathname);
      return route.abort();
    };
    requests.push(u);
    // No route ever continues to a real network. Fail even for unknown same-origin GETs.
    if(request.method()!=='GET'||u.username||u.password||request.postData())return reject();
    if(u.href===pageUrl)return html(wrapper);
    if(u.origin!==origin)return reject();
    if(u.pathname==='/'&&u.searchParams.get('console')==='shell'&&settings.shell){
      return html('<html lang="de"><p>Native test terminal</p></html>');
    }
    if(u.pathname==='/'&&!u.search){
      return html(fixture.replace('/* AUTHENTICATED */',String(settings.authenticated))
        .replace("NodeName:'pve'",'NodeName:'+JSON.stringify(settings.node)));
    }
    if(u.pathname==='/api2/json/nodes')return json([{node:'pve'},{node:'mock-b'},{node:'not/a/node'}]);
    if(u.pathname==='/api2/json/cluster/resources'){
      if(settings.inventoryError)return route.fulfill({status:settings.inventoryError,json:{data:null}});
      return json(data);
    }
    if(/^\/api2\/json\/nodes\/pve\/(?:(?:qemu\/(?:101|102)|lxc\/103)\/)?rrddata$/.test(u.pathname)){
      if(!['hour','day','week','month'].includes(u.searchParams.get('timeframe'))||u.searchParams.get('cf')!=='AVERAGE')return reject();
      return json(rrd(u.searchParams.get('timeframe')));
    }
    if(u.pathname==='/api2/json/nodes/pve/disks/list')return json([]);
    if(u.pathname==='/api2/json/nodes/pve/status')return json({
      'current-kernel':{release:'6.14.0-demo'},wait:.014,
      memory:{free:9*G},swap:{used:0},rootfs:{avail:70*G}
    });
    if(u.pathname==='/api2/json/nodes/pve/hardware/pci'){
      if(settings.driverError)return route.fulfill({status:settings.driverError,json:{data:null}});
      return json([
        {id:'0000:01:00.0',vendor:'0x1234',device:'0x1111',device_name:'Demo PCI adapter',vendor_name:'Synthetic',driver:'demo-driver',iommugroup:2},
        {id:'0000:02:00.0',vendor:'0x1234',device:'0x2222',device_name:'Demo PCI bridge'},
        {id:'0000:03:00.0',device_name:'Demo graphics',driver:'vfio-pci',iommugroup:3}
      ]);
    }
    if(u.pathname==='/api2/json/nodes/pve/tasks'&&u.searchParams.get('source')==='archive'&&u.searchParams.get('limit')==='50')return json([]);
    if(u.pathname==='/api2/json/nodes/pve/qemu/101/config'&&u.search==='?current=1')return json({name:'demo-web',net0:'virtio=02:00:00:00:00:01,bridge=vmbr0',ipconfig0:'ip=dhcp'});
    if(settings.powerCheck){
      const uid='a'.repeat(20),meta='uid='+uid+',rtime=12345678';
      if(u.pathname==='/api2/json/nodes/pve/qemu/102/config'&&u.search==='?current=1')return json({name:'demo-worker',meta,digest:'c'.repeat(40)});
      if(u.pathname==='/api2/json/nodes/pve/qemu/102/status/current')return json({vmid:102,status:'stopped',ha:{managed:0},uid});
      if(u.pathname==='/api2/json/nodes/pve/qemu/102/pending')return json([{key:'name',value:'demo-worker'},{key:'meta',value:meta}]);
      if(u.pathname==='/api2/json/access/permissions'&&u.searchParams.get('path')==='/vms/102')return json({'/vms/102':{'VM.PowerMgmt':1}});
    }
    return reject();
  });
  assert.equal(typeof context.routeWebSocket,'function','Playwright 1.48+ required');
  await context.routeWebSocket('**/*',ws=>{badRequests.push('WebSocket '+ws.url());ws.close();});
  const page=await context.newPage();
  page.on('pageerror',error=>errors.push(String(error)));
  page.on('popup',popup=>{badRequests.push('unexpected popup');void popup.close();});
  const native=page.frameLocator('#workspace');
  const desk=native.frameLocator('iframe.ob-desk');
  const screenshot=async name=>{
    if(!capture)return;
    if(name.startsWith('overview-')||name==='preview'){
      // Populate the actual history via the ordinary refresh handler.
      for(const [cpu,mem] of [[.25,5.7],[.19,5.8],[.24,5.8],[.35,5.6],[.26,6.1],[.28,5.9],[.18,5.9],[.24,6]]){
        data[0].cpu=cpu;
        data[0].mem=G*mem;
        const refreshed=page.waitForResponse(r=>r.url().endsWith('/cluster/resources'));
        await desk.locator('header .line button').first().click();
        await refreshed;
      }
      await desk.locator('#nodes svg.spark').first().waitFor();
    }
    fs.mkdirSync(path.join(root,'docs'),{recursive:true});
    await page.screenshot({path:path.join(root,'docs',name+'.png'),animations:'disabled'});
  };
  try{
    if(settings.init)await context.addInitScript(settings.init);
    if(capture)await page.clock.setFixedTime(captureTime);
    await page.goto(pageUrl,{waitUntil:'domcontentloaded'});
    await visit({page,native,desk,width,count,settings,requests,data,screenshot});
  }finally{
    await context.close();
    assert.deepEqual(badRequests,[],'non-fixture traffic / mutation rejected');
    assert.deepEqual(errors,[],'page exceptions');
  }
}

module.exports={launch,synthetic,origin};
