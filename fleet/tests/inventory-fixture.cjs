'use strict';
 const fixed='2000-01-01T12:00:00Z';
 const slug=label=>label.toLowerCase().replaceAll(' ','-');
 const guest=(siteId,vmid,name,status,type='qemu',isTemplate=false)=>({siteId:slug(siteId),vmid,name,status,type,isTemplate,node:siteId+'-n1'});
 const site=(id,state,guests=[])=>({id:slug(id),label:id,state,reason:state==='stale'?'timeout':state==='unavailable'?'unreachable':null,attemptedAt:fixed,observationAgeMs:state==='fresh'?0:state==='stale'?30000:null,observedAt:['fresh','stale'].includes(state)?fixed:null,nodes:[],guests});
 const snapshot={schema:1,mode:'live',generatedAt:fixed,sites:[
  site('Alpha','fresh',[guest('Alpha',1000,'Apple','suspended'),guest('Alpha',100,'Original','stopped'),guest('Alpha',999,'Zebra','paused')]),
  site('Beta','fresh',[guest('Beta',100,'Duplicate ID','running','lxc'),guest('Beta',200,'Template','stopped','qemu',true),guest('Beta',300,'Unknown type','unknown','qemu',null)]),
  site('Cached','stale',[guest('Cached',100,'Cached guest','stopped')]),
  site('Cached empty','stale'),
  site('Empty','fresh'),site('Unavailable','unavailable'),site('Loading','loading')
 ],totals:{configuredSites:7,freshSites:3,staleSites:2,unavailableSites:1,visibleNodes:0,onlineNodes:0,visibleGuests:4,runningGuests:1,templates:1,unknownTemplates:1,cpuFraction:null,memoryFraction:null,cpuContributingNodes:0,memoryContributingNodes:0}};
 const capability=(siteId,vmid,actions,type='qemu')=>({siteId:slug(siteId),vmid,actions,type});

module.exports={snapshot,capability};
