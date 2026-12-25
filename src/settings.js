;((global)=>{
 'use strict';
 const key='orbit.web.public.settings.v1';
 const nodeOK=x=>typeof x==='string' && x.length<=63 && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(x) && !/[\r\n]/.test(x);
 const sanitize=v=>({node:nodeOK(v?.node)?v.node:'',interval:[3,5,10].includes(v?.interval)?v.interval:5});
 const chooseNode=(pref,native)=>nodeOK(pref?.node)?pref.node:nodeOK(native)?native:null;
 function read(){try{const s=global.localStorage.getItem(key);return sanitize(s?.length<=180?JSON.parse(s):null)}catch{return sanitize(null)}}
 function write(v){if(v?.node!==''&&!nodeOK(v?.node)||![3,5,10].includes(v?.interval))return false;
 try{global.localStorage.setItem(key,JSON.stringify(sanitize(v)));return true}catch{return false}}
 const obj=Object.freeze({read,write,sanitize,chooseNode,nodeOK});
 if(typeof module==='object'&&module.exports)module.exports=obj;
 else Object.defineProperty(global,'OrbitSettings',{value:obj,configurable:true});
})(globalThis);
