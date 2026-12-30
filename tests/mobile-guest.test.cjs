'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ctx = vm.createContext({URLSearchParams, URL, TextDecoder, Uint8Array});
const load = file => vm.runInContext(fs.readFileSync(path.join(__dirname, '../src', file), 'utf8'),ctx);
load('mobile.js');
const {resources} = ctx.OrbitMobile;
const node = {node:'pve-a', id:'node/pve-a', type:'node', status:'online'};
const guest = {node:node.node, id:'qemu/101', type:'qemu', vmid:101, name:'fixture-a', status:'running',
  uid:'abcdefghijklmnopqrst', rtime:1700000000000};
const target = (g=guest, n=node, more=[]) => resources([...(n?[n]:[]),g,...more]).guests[0].target;

test('a card binds the first complete registration independently of its display label', () => {
  const value = target();
  assert.ok(value, 'original guest evidence missing');
  assert.equal(value.uid, guest.uid);
  assert.equal(value.rtime, guest.rtime);
  assert.ok(Object.isFrozen(value));
  assert.notDeepEqual(value, target({...guest,rtime:guest.rtime+1}));
  assert.notDeepEqual(value, target({...guest,uid:'zyxwvutsrqponmlkjihg'}));
});

test('unsafe cards remain readable but have no target, including both duplicate registrations', () => {
  for (const change of [{uid:null}, {uid:'a'.repeat(19)}, {uid:'9'.repeat(20)}, {rtime:0},
    {rtime:null}, {rtime:Date.now()+1e6}, {rtime:'12e3'}, {name:''}, {name:'host\u202e101'},
    {name:'<img>'}, {lock:'backup'}, {ha:{managed:1}}, {hastate:'started'}, {template:1},
    {status:'paused'}, {status:'suspended'}, {status:'unknown'}]) {
    assert.equal(target({...guest,...change}), null, JSON.stringify(change));
  }
  assert.equal(target(guest,null),null);
  assert.equal(target(guest,{...node,status:'offline'}),null);
  assert.equal(target({...guest,node:'pve..a'},{...node,node:'pve..a',id:'node/pve..a'}),null);
  const other = {...guest,id:'lxc/102',type:'lxc',vmid:102};
  assert.ok(resources([node,guest,other]).guests.every(g=>g.target===null));
  assert.equal(resources([node,{...guest,name:''}]).guests[0].name, 'qemu/101');
});

load('mobile-guest.js');
const policy = vm.runInContext('OrbitMobileGuest',ctx);
function fixture(type='qemu',status='running') {
  const g = {...guest,type,id:type+'/101',status}, key=type==='lxc'?'hostname':'name';
  const prefix = 'nodes/pve-a/'+type+'/101/';
  const meta='creation-qemu=10.0.2,ctime=1700000000,uid='+g.uid+',rtime='+g.rtime;
  const rights={'VM.Audit':1,'VM.PowerMgmt':0};
  const cfg={[key]:g.name,digest:'d'.repeat(40),meta};
  const pending=[{key,value:g.name},{key:'meta',value:meta}];
  const current={uid:g.uid,vmid:g.vmid,name:g.name,ha:{managed:0},status,uptime:status==='running'?100:0};
  if(type==='qemu')current.qmpstatus=status;
  const acl='/vms/101',permission='access/permissions?path=%2Fvms%2F101';
  const replies={'cluster/resources':[node,g],[permission]:{[acl]:rights},
    [prefix+'config?current=1']:cfg,[prefix+'pending']:pending,[prefix+'status/current']:current};
  const requests=[];
  const read=async path=>{
    requests.push(path);
    assert.ok(Object.hasOwn(replies,path),'unapproved request '+path);
    return replies[path];
  };
  const selected=target(g);
  const check=()=>policy.check(selected,read,resources);
  const confirm=(proof,intent)=>policy.confirm(selected,proof,intent,read,resources);
  return {g,selected,requests,read,check,confirm,rights,acl,permission,replies,pending,current,cfg};
}

for(const kind of ['qemu','lxc'])for(const [status,actions] of [
  ['stopped',['start']],['running',['shutdown','reboot']]
])test(kind+' '+status+' requires two independent observations and permits only a guest page',async()=>{
  for(const action of actions){
    const f=fixture(kind,status), before=await f.check();
    assert.deepEqual([...before.actions],actions);
    assert.deepEqual(f.requests.toSorted(),Object.keys(f.replies).sort());
    const verified=await f.confirm(before,action);
    assert.equal(verified,'/?mobile=1#/resources/'+kind+'/pve-a/101');
    assert.equal(f.requests.length,10);
    assert.equal(f.requests.at(-1),f.permission);
    await assert.rejects(f.confirm(before,action));
    assert.equal(f.requests.length,10,'spent proof cannot be replayed');
  }
});

test('read rights on the exact VM path, including non-propagating grants',async()=>{
  for(const grant of [0,1,true,false]){
    const f=fixture();
    f.rights['VM.Audit']=f.rights['VM.PowerMgmt']=grant;
    assert.ok(await f.check());
  }
  for(const rights of [{},{'VM.Audit':1},{'VM.PowerMgmt':1},{'VM.Audit':1,'VM.PowerMgmt':'1'},
    null,[],Object.create({'VM.Audit':1,'VM.PowerMgmt':1})]){
    const f=fixture();
    f.replies[f.permission][f.acl]=rights;
    await assert.rejects(f.check(),/denied/);
  }
  for(const acl of ['/', '/vms','/vms/102','/vms/101/']){
    const f=fixture();
    f.replies[f.permission]={[acl]:f.rights};
    await assert.rejects(f.check(),/denied/);
  }
});

test('keep original selection through a replacement before either check',async()=>{
  for(const mutation of [
    {name:'renamed'}, {status:'stopped'}, {type:'lxc',id:'lxc/101'}, {node:'pve-b'},
    {uid:'b'.repeat(20)}, {rtime:guest.rtime+1}, {lock:'migrate'}, {template:1}
  ])for(const pass of [1,2]){
    const f=fixture(), proof=pass===2?await f.check():null;
    Object.assign(f.g,mutation);
    await assert.rejects(proof?f.confirm(proof,'reboot'):f.check(),/changed/);
    assert.equal(f.requests.at(-1),'cluster/resources');
  }
});

test('withhold navigation on changed configuration, suspended state, HA or pending edits',async()=>{
  const mutations=[
    f=>{f.current.vmid++}, f=>{f.current.name='elsewhere'}, f=>{f.current.status='stopped'},
    f=>{f.current.qmpstatus='paused'},f=>{f.current.lock='suspended'}, f=>{f.current.template=1},
    f=>{delete f.current.ha},f=>{f.current.ha.managed=1},f=>{delete f.current.uid},
    f=>{f.current.uid='c'.repeat(20)},f=>{f.current.rtime=guest.rtime+1},
    f=>{f.cfg.lock='backup'},f=>{f.cfg.template=1},f=>{f.cfg.name='replacement'},
    f=>{f.cfg.digest='z'.repeat(40)},f=>{f.cfg.digest='e'.repeat(40)},
    f=>{f.pending[1].value='changed'}, f=>{f.pending[0].pending='rename'},
    f=>{f.pending[0].delete=1}, f=>{f.pending.push(f.pending[0])},f=>{f.pending.pop()},
    f=>{f.pending[1].value=f.cfg.meta+=',uid='+f.g.uid},
    f=>{f.pending[1].value=f.cfg.meta=f.cfg.meta.replace('1700000000000','1700000000200')},
    f=>{delete f.rights['VM.PowerMgmt']}
  ];
  for (const change of mutations){
    const f=fixture(), proof=await f.check();
    change(f);
    await assert.rejects(f.confirm(proof,'shutdown'),/changed|denied/,String(change));
  }
});

for(const kind of ['qemu','lxc'])test(kind+' checks current lock and template flags in pending on both reads',async()=>{
  for(const row of [{key:'lock',value:'backup'},{key:'template',value:1}]){
    const f=fixture(kind),proof=await f.check();
    f.pending.push(row);
    await assert.rejects(f.confirm(proof,'reboot'),/changed/);
    await assert.rejects(f.check(),/changed/);
    assert.equal(f.requests.filter(x=>x===f.permission).length,1);
  }
  const normal=fixture(kind);
  normal.pending.push({key:'template',value:0});
  assert.ok(await normal.check());
});

test('malformed reported running uptime blocks a handoff without requiring the optional field',async()=>{
  for(const kind of ['qemu','lxc']){
    const f=fixture(kind);
    delete f.current.uptime;
    const proof=await f.check();
    f.current.uptime=-1;
    await assert.rejects(f.confirm(proof,'reboot'),/changed/);
    for(const value of [null,'30',1.25,Number.MAX_SAFE_INTEGER+1]){
      f.current.uptime=value;
      await assert.rejects(f.check(),/changed/);
    }
  }
});

test('refuse forged proofs, changed targets, wrong verbs and concurrent confirmations',async()=>{
  for(const action of ['start','stop','delete','reset','node','constructor','__proto__']){
    const f=fixture(), proof=await f.check();
    await assert.rejects(f.confirm(proof,action));
    assert.equal(f.requests.length,5);
  }
  const f=fixture(), proof=await f.check();
  await assert.rejects(f.confirm({...proof},'reboot'));
  await assert.rejects(fixture().confirm(proof,'reboot'));
  const second=await f.check();
  const results=await Promise.allSettled([f.confirm(second,'shutdown'),f.confirm(second,'reboot')]);
  assert.deepEqual(results.map(x=>x.status),['fulfilled','rejected']);
  assert.equal(f.requests.length,15);
});

function archive(type='qemu',action='reboot'){
  const f=fixture(type,action==='shutdown'?'stopped':'running');
  const starttime=Math.floor(Date.now()/1000)-20, worker=(type==='qemu'?'qm':'vz')+action;
  const upid='UPID:pve-a:0000000A:000000FF:'+starttime.toString(16)+':'+worker+':101:fixture@pve:';
  const job={node:'pve-a',type:worker,id:'101',user:'fixture@pve',upid,starttime,endtime:starttime+10,status:'OK'};
  const terminal={...job,pid:10,pstart:255,status:'stopped',exitstatus:'OK'};
  const statusPath='nodes/pve-a/tasks/'+encodeURIComponent(upid)+'/status';
  f.replies[statusPath]=terminal;f.current.uptime=action==='shutdown'?0:15;
  const compare=()=>policy.readback(f.selected,job,f.read,resources);
  return {...f,job,terminal,compare,statusPath};
}
test('a matching terminal UPID and a fresh guest observation are separate evidence',async()=>{
  for(const type of ['qemu','lxc'])for(const verb of ['start','shutdown','reboot']){
    const f=archive(type,verb);
    const result=await f.compare();
    assert.deepEqual({...result},{status:f.g.status,consistent:true});
    assert.deepEqual(f.requests,['cluster/resources',f.statusPath,'nodes/pve-a/'+type+'/101/status/current']);
    assert.doesNotMatch(JSON.stringify(result),/fixture|UPID|success|case-101|uid/);
  }
});

test('terminal completion time, when present, must match the selected archive entry',async()=>{
  const f=archive();
  for(const time of [f.job.starttime-1,f.job.endtime+1,null,String(f.job.endtime)]){
    f.terminal.endtime=time;
    await assert.rejects(f.compare(),/changed/);
    assert.equal(f.requests.at(-1),f.statusPath);
  }
  delete f.terminal.endtime;
  assert.equal((await f.compare()).consistent,true);
});

test('archive IDs reject object coercion and still accept numeric VMIDs',()=>{
  const {job}=archive(),parse=change=>ctx.OrbitMobile.tasks([{...job,...change}],job.node,job.endtime,job.endtime)[0];
  for(const id of [['101'],[101],{value:'101'}])assert.throws(()=>parse({id}),/invalid/);
  assert.equal(parse({id:101}).outcome,'ok');
});

test('only explicit task error markers count as errors and raw details stay private',()=>{
  const {job}=archive();
  for(const [status,outcome] of [['ERROR','error'],['ERROR: PRIVATE','error'],['TASK ERROR: PRIVATE','error'],
    ['WARNINGS: 2','warning'],['PRIVATE','unknown'],['NOT AN ERROR: PRIVATE','unknown']]){
    const [row]=ctx.OrbitMobile.tasks([{...job,status}],job.node,job.endtime,job.endtime);
    assert.equal(row.outcome,outcome);
    assert.doesNotMatch(JSON.stringify(row),/PRIVATE|fixture@|UPID/);
  }
});

test('running alone is inconclusive for a reboot or start',async()=>{
  for(const uptime of [undefined,-2,1e6,0,'2',null,1.1]){
    const f=archive();
    f.current.uptime=uptime;
    assert.equal((await f.compare()).consistent,false);
  }
  const stopped=archive('lxc','shutdown');
  stopped.current.uptime=500;
  assert.equal((await stopped.compare()).consistent,false);
});

test('do not use a malformed, tokenized, wrong or old archive reference as a request path',async()=>{
  for(const change of [
    job=>job.user='other@pve', job=>job.id='102', job=>job.node='other', job=>job.type='vzreboot',
    job=>job.type='qmstop', job=>job.status='ERROR', job=>job.starttime++, job=>job.endtime+=1000,
    job=>job.upid=job.upid.replace('0000000A','../'),
    job=>{job.tokenid='fixture';job.upid=job.upid.replace('@pve','@pve!fixture')},
    job=>{job.upid=job.upid.replace('fixture@pve','../../access@pve');job.user='../../access@pve'},
    job=>{job.starttime=1600000000;job.endtime=1600000010;job.upid=job.upid.replace(/:[a-f0-9]{8}:qm/,':5f5e1000:qm')}
  ]){
    const f=archive();change(f.job);
    await assert.rejects(f.compare(),/changed/);
    assert.deepEqual(f.requests,[]);
  }
});

test('task pid, start ticks, owner, worker, identity, terminal exit and current guest must all match',async()=>{
  for(const change of [{upid:'UPID:other:'},{pid:12},{pstart:22},{node:'elsewhere'},{id:'102'},
    {type:'qmstart'},{user:'somebody@pve'},{starttime:1},{tokenid:'api'},{status:'running'},
    {exitstatus:'failed'},{exitstatus:undefined}]){
    const f=archive();
    Object.assign(f.terminal,change);
    await assert.rejects(f.compare(),/changed/);
    assert.equal(f.requests.length,2);
  }
  const f=archive();f.g.rtime++;
  await assert.rejects(f.compare(),/changed/);
  assert.deepEqual(f.requests,['cluster/resources']);
  const other=archive();other.current.uid='z'.repeat(20);
  await assert.rejects(other.compare(),/changed/);
});

test('stopped QEMU cannot be offered Start when PVE would offer Resume or reports a contradictory state',async()=>{
  for(const qmpstatus of ['prelaunch','paused','suspended','running','unknown',null]){
    const f=fixture('qemu','stopped');
    const proof=await f.check();
    f.current.qmpstatus=qmpstatus;
    await assert.rejects(f.confirm(proof,'start'),/changed/);
    await assert.rejects(f.check(),/changed/);
    const observed=archive('qemu','shutdown');
    observed.current.qmpstatus=qmpstatus;
    await assert.rejects(observed.compare(),/changed/);
  }
  const f=fixture('qemu','stopped');
  delete f.current.qmpstatus;
  assert.deepEqual([...(await f.check()).actions],['start']);
});
test('contradictory stopped uptime suppresses preflight on both guest types',async()=>{
  for(const type of ['qemu','lxc']){
    const f=fixture(type,'stopped');
    f.current.uptime=75;
    await assert.rejects(f.check(),/changed/);
    delete f.current.uptime;
    assert.ok(await f.check());
  }
});
test('a boot after the task ended cannot support that particular archive result',async()=>{
  for(const kind of ['qemu','lxc'])for(const action of ['start','reboot']){
    const f=archive(kind,action);
    f.current.uptime=2;
    assert.equal((await f.compare()).consistent,false);
  }
});
