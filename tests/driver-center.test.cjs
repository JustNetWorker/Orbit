'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const M=require('../src/driver-center.js');

test('only two endpoints for ordinary node names',()=>{
 assert.deepEqual(M.paths('pve-01'),['/api2/json/nodes/pve-01/status','/api2/json/nodes/pve-01/hardware/pci']);
 for(const v of ['../foo','a/b','a?x=1','a%2fb','..','.','a..b','a#x','a\\b','https://pve','a'.repeat(65),null,{}]) assert.throws(()=>M.paths(v));
});
test('current kernel release preferred; older kversion supported',()=>{
 assert.equal(M.kernel({'current-kernel':{release:'7.0.14-36-pve'},kversion:'Linux 6.8'}),'7.0.14-36-pve');
 assert.equal(M.kernel({kversion:'Linux 6.8.12 (build)'}),'Linux 6.8.12 (build)');
 assert.equal(M.kernel({kversion:123}),null);
});
test('PCI requires valid BDF and retains only explicitly returned data',()=>{
 const d=M.devices([{id:'0000:04:00.0',vendor:'0x10de',device:'0x1c02',class:'0x030000',vendor_name:'NVIDIA',device_name:'GPU',iommugroup:0,driver:'vfio-pci'}, {id:'04:00.1',vendor:'0x10de',device:'0x1234'}, {id:'../bad'}]);
 assert.equal(d.rows.length,2);
 assert.equal(d.rows[0].driver,'vfio-pci');
 assert.equal(d.rows[0].group,'0');
 assert.equal(d.rows[0].class,'0x030000');
 assert.equal(d.rows[1].driver,null);
 assert.equal(d.rows[1].group,null);
 assert.equal(d.ignored,1);
});
test('rejects malformed or oversized PCI records and ignores duplicates',()=>{
 assert.throws(()=>M.devices({}));
 const r=M.devices([{id:'0000:04:00.0',driver:'x'.repeat(200),iommugroup:-1}, {id:'0000:04:00.0',driver:'nvidia'}, {id:'0000:05:00.9'}]);
 assert.equal(r.rows.length,1); assert.equal(r.ignored,2); assert.equal(r.rows[0].driver,null);assert.equal(r.rows[0].group,null);
 const many=M.devices(Array.from({length:300},(_,i)=>({id:'0000:'+Math.floor(i/32).toString(16).padStart(2,'0')+':'+(i%32).toString(16).padStart(2,'0')+'.0'})));
 assert.equal(many.rows.length,256);assert.equal(many.truncated,true);
});
test('bounded JSON reader stops on limit and checks continued validity', async()=>{
 function response(s){return {ok:true,body:new ReadableStream({start(c){c.enqueue(Buffer.from(s));c.close()}})}}
 assert.deepEqual(await M.readPayload(response('{"data":{"kversion":"abc"}}'),()=>true),{kversion:'abc'});
 await assert.rejects(M.readPayload(response(' '.repeat(524289)),()=>true));
 await assert.rejects(M.readPayload(response('{"data":[]}'),()=>false));
 await assert.rejects(M.readPayload(response('{"noData":true}'),()=>true));
 await assert.rejects(M.readPayload({ok:false,status:403},()=>true),e=>e.status===403);
});

const vm=require('node:vm');
const fs=require('node:fs');
const source=fs.readFileSync(require.resolve('../src/driver-center.js'),'utf8');
class Element {
 constructor(tag){this.tagName=tag;this.children=[];this.handlers={};this.textContent='';this.isConnected=true;this.open=false;this.disabled=false}
 append(...nodes){this.children.push(...nodes)}
 replaceChildren(...nodes){this.children=nodes}
 addEventListener(name,fn){this.handlers[name]=fn}
 removeEventListener(name){delete this.handlers[name]}
 setAttribute(){}
 matches(sel){return sel==='iframe.ob-desk'}
 hasAttribute(k){return k==='srcdoc'}
 getClientRects(){return [1]}
 showModal(){this.open=true}
 close(){this.open=false;this.handlers.close?.()}
 focus(){}
 remove(){this.isConnected=false}
}
function browser(fetcher){
 const body=new Element('body'),doc=new Element('document'),frame=new Element('iframe'),win=new Element('window');
 doc.body=body;doc.createElement=t=>new Element(t);doc.activeElement=new Element('button');doc.hidden=false;
 const parent={location:{protocol:'https:',pathname:'/',search:'',origin:'https://example.test'},document:{},Proxmox:{UserName:'test@pam',Utils:{authOK:()=>true}}};
 win.parent=parent;win.location={href:'about:srcdoc'};win.frameElement=frame;frame.contentWindow=win;frame.ownerDocument=parent.document;
 const calls=[];const box={window:win,document:doc,fetch:(url,opts)=>{calls.push({url,opts});return fetcher(url,opts)},URLSearchParams,AbortController,TextDecoder,Date,setInterval,clearInterval,setTimeout,clearTimeout,MutationObserver:class{observe(){}disconnect(){}}};
 vm.runInNewContext(source,box);
 return {api:box.OrbitDriverCenter,doc,body,parent,frame,calls,find:()=>body.children.at(-1),text:function(){function visit(n){return [n.textContent,...n.children.flatMap(visit)]}return visit(this.find()).join(' ')}};
}
const tick=()=>new Promise(r=>setImmediate(r));
const reply=(data)=>new Response(JSON.stringify({data}));
test('runtime enforces HTTPS parent, exact GETs, and safely displays only API evidence',async()=>{
 const b=browser(u=>Promise.resolve(u.endsWith('/status')?reply({'current-kernel':{release:'test-kernel'}}):reply([{id:'0000:01:00.0',vendor_name:'<img onerror=bad>',driver:'vfio-pci'}])));
 try{
  b.parent.location.protocol='http:'; assert.equal(b.api.open({node:'pve'}),false);assert.equal(b.calls.length,0);
  b.parent.location.protocol='https:';assert.equal(b.api.open({node:'pve'}),true);
  await tick();await tick();
  assert.equal(b.calls.length,2);
  assert.deepEqual(b.calls.map(c=>c.url),['https://example.test/api2/json/nodes/pve/status','https://example.test/api2/json/nodes/pve/hardware/pci']);
  for(const {opts} of b.calls){assert.equal(opts.method,'GET');assert.equal(opts.mode,'same-origin');assert.equal(opts.credentials,'same-origin');assert.equal(opts.redirect,'error');assert.equal(opts.cache,'no-store');assert.equal(opts.body,undefined);assert.equal(opts.headers,undefined)}
  assert.match(b.text(),/test-kernel/);assert.match(b.text(),/<img onerror=bad>/);assert.match(b.text(),/не доказывает назначение/);
 }finally{b.api.close()}
});
test('runtime keeps 403 separate, but 401 wipes and disables refresh',async()=>{
 for(const code of [403,401]){
  const b=browser(u=>Promise.resolve(u.endsWith('/status')?reply({kversion:'kernel evidence'}):new Response('',{status:code})));
  try{assert.equal(b.api.open({node:'pve'}),true);await tick();await tick();
   if(code===403){assert.match(b.text(),/kernel evidence/);assert.match(b.text(),/Недостаточно прав/)}
   else {assert.doesNotMatch(b.text(),/kernel evidence/);assert.match(b.text(),/Сеанс Proxmox истёк/)}
  }finally{b.api.close()}
 }
});
test('runtime cancellation or user change discards in-flight evidence',async()=>{
 for(const hide of [true,false]){
  const resolvers=[];const b=browser(()=>new Promise(r=>resolvers.push(r)));
  try{assert.equal(b.api.open({node:'pve'}),true);
   if(hide)b.doc.hidden=true;else b.parent.Proxmox.UserName='other@pam';
   b.doc.handlers.visibilitychange();
   assert.equal(b.find().isConnected,false);
   for(const c of b.calls)assert.equal(c.opts.signal.aborted,true);
   for(const resolve of resolvers)resolve(reply({kversion:'do not disclose'}));
   await tick();await tick();assert.doesNotMatch(b.text(),/do not disclose/);
  }finally{b.api.close()}
 }
});
