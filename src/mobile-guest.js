/* A native guest link is the only possible result. This module has no transport. */
const OrbitMobileGuest=(()=>{
 'use strict';
 const proofs=new WeakMap();
 const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
 const zero=x=>x===0||x===false;
 const ordinary=x=>record(x)&&x.lock==null&&(x.template===undefined||zero(x.template));
 function requireMatch(ok){if(!ok)throw Error('changed')}

 async function reselect(target,read,resources){
  const view=resources(await read('cluster/resources'));
  const found=view.guests.find(g=>g.vmid===target.vmid)?.target;
  const fields=['id','node','type','vmid','name','status','uid','rtime'];
  requireMatch(found&&fields.every(key=>found[key]===target[key]));
  return found;
 }

 function validateCurrent(g,st){
  requireMatch(ordinary(st)&&st.vmid===g.vmid&&st.uid===g.uid&&st.status===g.status&&
   record(st.ha)&&zero(st.ha.managed));
  for(const key of ['node','type','name','rtime']){
   requireMatch(!Object.hasOwn(st,key)||st[key]===g[key]);
  }
  if(g.type==='qemu'){
   // PVE offers Resume for prelaunch, paused and suspended QMP states.
   requireMatch(st.qmpstatus===g.status||(g.status==='stopped'&&st.qmpstatus===undefined));
  }
 }

 function validateConfig(g,cfg,pending){
  const label=g.type==='qemu'?'name':'hostname';
  requireMatch(ordinary(cfg)&&cfg[label]===g.name&&typeof cfg.digest==='string'&&
   /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(cfg.digest)&&typeof cfg.meta==='string');
  const parts=cfg.meta.split(',');
  for(const key of ['uid','rtime']){
   const entries=parts.filter(s=>s.startsWith(key+'='));
   requireMatch(entries.length===1&&entries[0]===key+'='+g[key]);
  }
  requireMatch(Array.isArray(pending)&&pending.length>0);
  const values=new Map();
  for(const row of pending){
   requireMatch(record(row)&&typeof row.key==='string'&&row.key.length>0&&!values.has(row.key)&&
    Object.hasOwn(row,'value')&&!Object.hasOwn(row,'pending')&&(row.delete===undefined||zero(row.delete)));
   values.set(row.key,row.value);
  }
  requireMatch(values.get(label)===g.name&&values.get('meta')===cfg.meta);
  // The pending view can already show a lock or conversion missed by the parallel reads.
  requireMatch(ordinary({lock:values.get('lock'),template:values.get('template')}));
 }

 async function observe(target,read,resources){
  const g=await reselect(target,read,resources);
  const base='nodes/'+g.node+'/'+g.type+'/'+g.vmid+'/';
  const [cfg,st,changes]=await Promise.all([
   read(base+'config?current=1'),read(base+'status/current'),read(base+'pending')
  ]);
  validateCurrent(g,st);
  if(st.uptime!==undefined)requireMatch(Number.isSafeInteger(st.uptime)&&st.uptime>=0);
  if(g.status==='stopped')requireMatch(st.uptime===undefined||st.uptime===0);
  validateConfig(g,cfg,changes);

  // Check the exact current principal's grants last. Zero means the grant
  // does not propagate to children. Absence of the privilege means denial.
  const path='/vms/'+g.vmid;
  const permissions=await read('access/permissions?path='+encodeURIComponent(path));
  const rights=record(permissions)&&Object.hasOwn(permissions,path)&&permissions[path];
  if(!record(rights)||!['VM.Audit','VM.PowerMgmt'].every(k=>
   Object.hasOwn(rights,k)&&[0,1,false,true].includes(rights[k])))throw Error('denied');
  return cfg.digest;
 }

 async function check(target,read,resources){
  const digest=await observe(target,read,resources);
  const actions=target.status==='stopped'?['start']:['shutdown','reboot'];
  const proof=Object.freeze({actions:Object.freeze(actions)});
  proofs.set(proof,{target,digest});
  return proof;
 }

 async function confirm(target,proof,action,read,resources){
  const saved=proofs.get(proof);
  proofs.delete(proof); // consume before the first await, including failed attempts
  requireMatch(saved&&saved.target===target&&proof.actions.includes(action));
  requireMatch(await observe(target,read,resources)===saved.digest);
  // PVE power endpoints cannot take an expected registration. Transfer no
  // intent or credentials, and let the user recheck the guest in native PVE.
  return '/?mobile=1#/resources/'+target.type+'/'+target.node+'/'+target.vmid;
 }

 // The archive can include tasks from other users. Only examine a complete
 // non-token reference that predates neither the guest nor this archive.
 function matchesTask(g,job){
  if(!g||!job||job.status!=='OK'||job.tokenid!=null||job.node!==g.node||
     job.id!==String(g.vmid)||typeof job.user!=='string'||!/^[\w.+-]+@[\w.-]+$/.test(job.user)||
     typeof job.upid!=='string'||job.upid.length>256)return false;
  const now=Math.floor(Date.now()/1000),parts=job.upid.split(':');
  return parts.length===9&&parts[0]==='UPID'&&parts[1]===g.node&&parts[8]===''&&
   /^[\da-f]{8}$/i.test(parts[2])&&/^[\da-f]{8,9}$/i.test(parts[3])&&/^[\da-f]{8}$/i.test(parts[4])&&
   parseInt(parts[4],16)===job.starttime&&job.starttime>=now-86400&&g.rtime<job.starttime*1000&&
   Number.isSafeInteger(job.endtime)&&job.starttime<=job.endtime&&job.endtime<=now&&
   parts[5]===job.type&&parts[6]===job.id&&parts[7]===job.user&&
   (g.type==='qemu'?/^qm(start|shutdown|reboot)$/:/^vz(start|shutdown|reboot)$/).test(job.type);
 }

 async function readback(target,job,read,resources){
  requireMatch(matchesTask(target,job));
  const g=await reselect(target,read,resources);
  const root='nodes/'+g.node+'/';
  const result=await read(root+'tasks/'+encodeURIComponent(job.upid)+'/status');
  const parts=job.upid.split(':');
  requireMatch(record(result)&&result.status==='stopped'&&result.exitstatus==='OK'&&result.tokenid==null&&
   (result.endtime===undefined||result.endtime===job.endtime)&&
   result.pid===parseInt(parts[2],16)&&result.pstart===parseInt(parts[3],16)&&
   ['upid','node','type','id','user','starttime'].every(k=>result[k]===job[k]));
  // The guest may have been sampled anywhere inside this request. A delayed
  // response must not shift a previous boot into the task's time window.
  const requested=Math.floor(Date.now()/1000);
  const st=await read(root+g.type+'/'+g.vmid+'/status/current');
  validateCurrent(g,st);
  const observed=Math.floor(Date.now()/1000);
  requireMatch(observed>=requested);
  const consistent=job.type.endsWith('shutdown')
   ? st.status==='stopped'&&(st.uptime===undefined||st.uptime===0)
   : st.status==='running'&&Number.isSafeInteger(st.uptime)&&st.uptime>0&&
     requested-st.uptime>=job.starttime&&observed-st.uptime<=job.endtime;
  // This is a comparison, never attribution of a prior request to this login.
  return {status:st.status,consistent};
 }

 return Object.freeze({check,confirm,matchesTask,readback});
})();
