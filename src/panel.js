(()=>{
'use strict'
if(window.OrbitVE||location.protocol!=='https:'||window.parent===window||parent.location.origin!==location.origin||parent.location.pathname!=='/pve2/js/orbit-public.html'||location.pathname!=='/'||new URLSearchParams(location.search).has('console'))return
const language=parent.OrbitLanguage
if(!language)return
const {tr}=language
const icons={"activity": "<svg\n  class=\"lucide lucide-activity\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2\" />\n</svg>", "columns-2": "<svg\n  class=\"lucide lucide-columns-2\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\" />\n  <path d=\"M12 3v18\" />\n</svg>", "component": "<svg\n  class=\"lucide lucide-component\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M15.536 11.293a1 1 0 0 0 0 1.414l2.376 2.377a1 1 0 0 0 1.414 0l2.377-2.377a1 1 0 0 0 0-1.414l-2.377-2.377a1 1 0 0 0-1.414 0z\" />\n  <path d=\"M2.297 11.293a1 1 0 0 0 0 1.414l2.377 2.377a1 1 0 0 0 1.414 0l2.377-2.377a1 1 0 0 0 0-1.414L6.088 8.916a1 1 0 0 0-1.414 0z\" />\n  <path d=\"M8.916 17.912a1 1 0 0 0 0 1.415l2.377 2.376a1 1 0 0 0 1.414 0l2.377-2.376a1 1 0 0 0 0-1.415l-2.377-2.376a1 1 0 0 0-1.414 0z\" />\n  <path d=\"M8.916 4.674a1 1 0 0 0 0 1.414l2.377 2.376a1 1 0 0 0 1.414 0l2.377-2.376a1 1 0 0 0 0-1.414l-2.377-2.377a1 1 0 0 0-1.414 0z\" />\n</svg>", "external-link": "<svg\n  class=\"lucide lucide-external-link\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M15 3h6v6\" />\n  <path d=\"M10 14 21 3\" />\n  <path d=\"M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6\" />\n</svg>", "hard-drive": "<svg\n  class=\"lucide lucide-hard-drive\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M10 16h.01\" />\n  <path d=\"M2.212 11.577a2 2 0 0 0-.212.896V18a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5.527a2 2 0 0 0-.212-.896L18.55 5.11A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z\" />\n  <path d=\"M21.946 12.013H2.054\" />\n  <path d=\"M6 16h.01\" />\n</svg>", "home": "<svg\n  class=\"lucide lucide-home\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8\" />\n  <path d=\"M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z\" />\n</svg>", "layers": "<svg\n  class=\"lucide lucide-layers\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z\" />\n  <path d=\"M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12\" />\n  <path d=\"M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17\" />\n</svg>", "layout-grid": "<svg\n  class=\"lucide lucide-layout-grid\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <rect width=\"7\" height=\"7\" x=\"3\" y=\"3\" rx=\"1\" />\n  <rect width=\"7\" height=\"7\" x=\"14\" y=\"3\" rx=\"1\" />\n  <rect width=\"7\" height=\"7\" x=\"14\" y=\"14\" rx=\"1\" />\n  <rect width=\"7\" height=\"7\" x=\"3\" y=\"14\" rx=\"1\" />\n</svg>", "maximize-2": "<svg\n  class=\"lucide lucide-maximize-2\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M15 3h6v6\" />\n  <path d=\"m21 3-7 7\" />\n  <path d=\"m3 21 7-7\" />\n  <path d=\"M9 21H3v-6\" />\n</svg>", "minimize-2": "<svg\n  class=\"lucide lucide-minimize-2\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"m14 10 7-7\" />\n  <path d=\"M20 10h-6V4\" />\n  <path d=\"m3 21 7-7\" />\n  <path d=\"M4 14h6v6\" />\n</svg>", "minus": "<svg\n  class=\"lucide lucide-minus\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M5 12h14\" />\n</svg>", "monitor": "<svg\n  class=\"lucide lucide-monitor\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <rect width=\"20\" height=\"14\" x=\"2\" y=\"3\" rx=\"2\" />\n  <line x1=\"8\" x2=\"16\" y1=\"21\" y2=\"21\" />\n  <line x1=\"12\" x2=\"12\" y1=\"17\" y2=\"21\" />\n</svg>", "moon": "<svg\n  class=\"lucide lucide-moon\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401\" />\n</svg>", "orbit": "<svg\n  class=\"lucide lucide-orbit\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M20.341 6.484A10 10 0 0 1 10.266 21.85\" />\n  <path d=\"M3.659 17.516A10 10 0 0 1 13.74 2.152\" />\n  <circle cx=\"12\" cy=\"12\" r=\"3\" />\n  <circle cx=\"19\" cy=\"5\" r=\"2\" />\n  <circle cx=\"5\" cy=\"19\" r=\"2\" />\n</svg>", "pencil": "<svg\n  class=\"lucide lucide-pencil\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z\" />\n  <path d=\"m15 5 4 4\" />\n</svg>", "plus": "<svg\n  class=\"lucide lucide-plus\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M5 12h14\" />\n  <path d=\"M12 5v14\" />\n</svg>", "refresh-cw": "<svg\n  class=\"lucide lucide-refresh-cw\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8\" />\n  <path d=\"M21 3v5h-5\" />\n  <path d=\"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16\" />\n  <path d=\"M8 16H3v5\" />\n</svg>", "scale": "<svg\n  class=\"lucide lucide-scale\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M12 3v18\" />\n  <path d=\"m19 8 3 8a5 5 0 0 1-6 0zV7\" />\n  <path d=\"M3 7h1a17 17 0 0 0 8-2 17 17 0 0 0 8 2h1\" />\n  <path d=\"m5 8 3 8a5 5 0 0 1-6 0zV7\" />\n  <path d=\"M7 21h10\" />\n</svg>", "search": "<svg\n  class=\"lucide lucide-search\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"m21 21-4.34-4.34\" />\n  <circle cx=\"11\" cy=\"11\" r=\"8\" />\n</svg>", "section": "<svg\n  class=\"lucide lucide-section\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M16 5a4 3 0 0 0-8 0c0 4 8 3 8 7a4 3 0 0 1-8 0\" />\n  <path d=\"M8 19a4 3 0 0 0 8 0c0-4-8-3-8-7a4 3 0 0 1 8 0\" />\n</svg>", "server": "<svg\n  class=\"lucide lucide-server\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <rect width=\"20\" height=\"8\" x=\"2\" y=\"2\" rx=\"2\" ry=\"2\" />\n  <rect width=\"20\" height=\"8\" x=\"2\" y=\"14\" rx=\"2\" ry=\"2\" />\n  <line x1=\"6\" x2=\"6.01\" y1=\"6\" y2=\"6\" />\n  <line x1=\"6\" x2=\"6.01\" y1=\"18\" y2=\"18\" />\n</svg>", "shell": "<svg\n  class=\"lucide lucide-shell\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M14 11a2 2 0 1 1-4 0 4 4 0 0 1 8 0 6 6 0 0 1-12 0 8 8 0 0 1 16 0 10 10 0 1 1-20 0 11.93 11.93 0 0 1 2.42-7.22 2 2 0 1 1 3.16 2.44\" />\n</svg>", "square-terminal": "<svg\n  class=\"lucide lucide-square-terminal\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"m7 11 2-2-2-2\" />\n  <path d=\"M11 13h4\" />\n  <rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\" ry=\"2\" />\n</svg>", "summary": "<svg\n  class=\"lucide lucide-summary\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M15 4H7\" />\n  <path d=\"m18 16 3 3-3 3\" />\n  <path d=\"M3 4v13a2 2 0 0 0 2 2h16\" />\n  <path d=\"M7 14h7\" />\n  <path d=\"M7 9h12\" />\n</svg>", "sun": "<svg\n  class=\"lucide lucide-sun\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <circle cx=\"12\" cy=\"12\" r=\"4\" />\n  <path d=\"M12 2v2\" />\n  <path d=\"M12 20v2\" />\n  <path d=\"m4.93 4.93 1.41 1.41\" />\n  <path d=\"m17.66 17.66 1.41 1.41\" />\n  <path d=\"M2 12h2\" />\n  <path d=\"M20 12h2\" />\n  <path d=\"m6.34 17.66-1.41 1.41\" />\n  <path d=\"m19.07 4.93-1.41 1.41\" />\n</svg>", "terminal": "<svg\n  class=\"lucide lucide-terminal\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M12 19h8\" />\n  <path d=\"m4 17 6-6-6-6\" />\n</svg>", "type": "<svg\n  class=\"lucide lucide-type\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M12 4v16\" />\n  <path d=\"M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2\" />\n  <path d=\"M9 20h6\" />\n</svg>", "x": "<svg\n  class=\"lucide lucide-x\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M18 6 6 18\" />\n  <path d=\"m6 6 12 12\" />\n</svg>"}
const ico=k=>icons[k]||''
const style=document.createElement('style')
style.id='orbit-ve-theme'
style.textContent=/* ORBIT_PANEL_CSS */
const $=q=>document.querySelector(q)
const elem=(tag,cls,parent)=>{const a=document.createElement(tag);a.className=cls;if(parent)parent.appendChild(a);return a}
const text=(el,v)=>{if(el&&el.textContent!==String(v))el.textContent=v}
const deskHTML=/* ORBIT_DESK_HTML */
let ws,west,north,south,content,tree,headerParts,orig,brand,tools,nav,desk,themeLink
let session='',rejectedUser='',suspended=false
let screen='native',styleMode=true,dark=matchMedia('(prefers-color-scheme: dark)').matches
let pendingLayout=0,navChoice=0,fullDesk=false,started=false,version='',lastPage=0,loaded=false
let switchBack,webLast=null,orbitSizes=null
let sessionGeneration=0,metrics={},panelHook=null,lastDetail=null
let appearance=matchMedia('(prefers-color-scheme: dark)')
const hasAccess=()=>!!(window.Proxmox?.UserName&&Proxmox.Utils?.authOK?.())
const rootEl=document.documentElement
const setVisible=(el,yes)=>{if(el)el.hidden=!yes}
function announce(msg){
 const toast=$('#orb-note')
 if(!toast)return
 text(toast,msg);toast.hidden=false;clearTimeout(toast.hide)
 toast.hide=setTimeout(()=>toast.hidden=true,3700)
}
function control(icon,label,fn,cls='ob-icon'){
 const el=elem('button',cls)
 el.type='button'
 el.orbitLabel=()=>setLabel(el,typeof label==='function'?label():label)
 el.orbitLabel()
 el.innerHTML=ico(icon);el.addEventListener('click',fn);return el
}
function setLabel(el,caption){
 el.title=caption
 el.setAttribute('aria-label',caption)
}
function component(target,index,items){
 return target.insert(index,{xtype:'component',...items})
}
function tag(){
 const v=window.PVE?.VersionInfo?.version||$('#versioninfo')?.innerText.match(/\d+\.\d+(?:\.\d+)?/)?.[0]||''
 if(v&&version!==v){version=v;$('#orb-brand').title=tr('Обзор Orbit','Orbit overview')+' · Proxmox VE '+v}
}
function hostName(){
 return '__ORBIT_NODE__'
}
function getNode(){
 let d=window.PVE?.curSelectedNode?.data
 if(d?.node&&/^[\w.-]+$/.test(d.node))return d.node
 return hostName()
}
function holdLayout(fn){
 Ext.suspendLayouts()
 try{fn()}finally{Ext.resumeLayouts(true)}
 align()
}
function colorTheme(){
 rootEl.classList.toggle('orb-dark',dark)
 rootEl.classList.toggle('orb-light',!dark)
 if(themeLink)themeLink.media=session&&styleMode?(dark?'all':'not all'):orig.media
 const btn=$('#orb-theme')
 if(btn){btn.innerHTML=ico(dark?'sun':'moon');setLabel(btn,dark?tr('Светлая тема','Light theme'):tr('Тёмная тема','Dark theme'))}
 try{desk?.contentWindow?.orbitTheme?.(dark)}catch{}
}
function switchView(){
 if(!session)return
 if(styleMode){
  webLast={kind:screen,under:shellBack,page:navChoice,id:window.PVE?.curSelectedNode?.data?.id}
  setMode(false)
 }else{
  setMode(true)
  if(webLast&&webLast.id===window.PVE?.curSelectedNode?.data?.id){
   if(webLast.kind==='desk')openPage(webLast.page)
   if(webLast.kind==='shell'&&shells.size){
    if(webLast.under==='desk')openPage(webLast.page)
    shellToggle()
   }
  }else if(!webLast)openPage(0)
 }
}
function setMode(on){
 if(!ws)return
 styleMode=!!on
 const enabled=styleMode&&!!session
 rootEl.classList.toggle('orb',enabled)
 rootEl.classList.toggle('orb-ready',enabled)
 if(!enabled&&styleMode===false&&session){
  orbitSizes={west:west.getWidth(),south:south.getHeight()}
 }
 if(!enabled){screen='native';fullDesk=false;hideShell(false)}
 holdLayout(()=>{
   for(const c of [brand,tools,nav])c.setVisible(enabled)
   switchBack.setVisible(!!session&&!styleMode)
   if(!enabled&&orbitSizes){
    west.setWidth(orig.west);south.setHeight(orig.south)
   }else if(enabled&&orbitSizes){
    west.setWidth(orbitSizes.west);south.setHeight(orbitSizes.south)
   }
   for(let j=0;j<2;j++)headerParts[j].setVisible(!enabled)
   north.setHeight(enabled?55:orig.height)
   if(panelHook&&!panelHook.destroyed)panelHook.setVisible(enabled)
   if(session)compactHeader()
   else {headerParts[5].setVisible(!orig.noHelp);headerParts[3].setVisible(true)}
 })
 colorTheme()
 align()
}
function compactHeader(){
 if(!session)return
 const w=innerWidth
 if(!styleMode){
  headerParts[5].setVisible(!orig.noHelp&&w>=1210)
  headerParts[3].setVisible(w>=1020)
  return
 }
 const hideHelp=w<1310,hideSearch=w<1010
 headerParts[5].setVisible(!hideHelp)
 headerParts[3].setVisible(!hideSearch)
 const brandWidth=w<=610?166:w<1030?176:238,toolsWidth=w<=610?76:156
 if(brand.getWidth()!==brandWidth)brand.setWidth(brandWidth)
 if(tools.getWidth()!==toolsWidth)tools.setWidth(toolsWidth)
}
function installHeader(){
 headerParts=[...north.items.items]
 const nativeLogo=headerParts[0]
 if(!nativeLogo||!headerParts[5]||headerParts[1]?.id!=='versioninfo')throw Error('Unsupported header')
 themeLink=$('link[rel="stylesheet"][href*="theme-proxmox-dark"]')
 orig={height:north.getHeight(),media:themeLink?.media||'',noHelp:headerParts[5].hidden,west:west.getWidth(),south:south.getHeight()}
 north.addCls('ob-top');west.addCls('ob-west');south.addCls('ob-log');content.addCls('ob-core')
 headerParts[6]?.addCls('ob-create');headerParts[7]?.addCls('ob-create-alt')
 brand=component(north,0,{hidden:true,width:238,height:44,cls:'ob-mount',html:`<div class="ob-web-brand">
   <button type="button" class="ob-brand" id="orb-brand"><svg class="logo" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="12" stroke-width="4"/><ellipse cx="18" cy="18" rx="18" ry="6" transform="rotate(-32 18 18)"/><circle cx="30" cy="7" r="3.5" class="satellite"/></svg><strong>Orbit</strong></button>
   <button type="button" id="orb-standard">Proxmox</button>
   <a href="/" class="ob-direct" target="_blank" rel="noopener noreferrer">${ico('external-link')}</a>
 </div>`})
 switchBack=component(north,north.items.indexOf(headerParts[3]),{hidden:true,width:86,height:30,html:`<button type="button" id="orb-return">${ico('layers')}Orbit</button>`})
 tools=component(north,north.items.indexOf(headerParts[5]),{hidden:true,width:156,height:38,cls:'ob-mount',html:`<div class="ob-actions">
   <button type="button" id="orb-theme"></button>
   <button type="button" id="orb-shell">${ico('square-terminal')}<span class="ob-shell-label">Shell</span><span class="ob-session-count"></span></button>
 </div>`})
 nav=component(west,0,{hidden:true,height:108,cls:'ob-mount',html:`<nav id="orb-nav" class="ob-shortcuts" aria-label="Orbit">
   <div class="ob-nav-grid">
     <button data-mode="0">${ico('layout-grid')}<span></span></button>
     <button data-mode="1">${ico('activity')}<span></span></button>
     <button data-mode="2">${ico('hard-drive')}<span></span></button>
   </div>
   <div class="ob-quick">
     <button id="orb-host">${ico('server')}<b></b></button>
     <button id="orb-meters"><span>CPU —</span><span>GPU —</span></button>
   </div>
 </nav>`})
}
// Update only elements Orbit owns. Never change Ext's locale, the native document
// language, its widgets, text supplied by guests, or a terminal's document.
function localizePanel(){
 for(const el of [$('#orb-return'),$('#orb-nav'),$('#orb-note'),shellSpace,
                  $('.ob-web-brand'),$('.ob-actions')])el.lang=language.value
 setLabel($('#orb-brand'),tr('Открыть обзор Orbit','Open Orbit overview'))
 version='';tag()
 setLabel($('#orb-standard'),tr('Штатный вид Proxmox','Native Proxmox interface')+' · Alt+Shift+P')
 setLabel($('.ob-web-brand .ob-direct'),tr('Открыть Proxmox в отдельной вкладке','Open Proxmox in a new tab'))
 setLabel($('#orb-return'),tr('Вернуться в Orbit','Return to Orbit')+' · Alt+Shift+P')
 setLabel($('#orb-shell'),tr('Shell узла','Node shell')+' · Alt+Shift+J')
 setLabel($('#orb-host'),tr('Открыть сводку узла','Open node summary'))
 setLabel($('#orb-meters'),tr('Открыть мониторинг','Open monitoring'))
 const captions=[
  [tr('Обзор','Overview'),tr('Сводка и список машин','Summary and guest list')],
  [tr('Мониторинг','Monitoring'),tr('Показатели оборудования','Hardware metrics')],
  [tr('Диски','Storage'),tr('Хранилища и свободное место','Storage and free space')]
 ]
 for(const button of $('#orb-nav').querySelectorAll('[data-mode]')){
  const [name,title]=captions[button.dataset.mode]
  text(button.querySelector('span'),name)
  button.title=title
 }
 if(panelHook&&!panelHook.destroyed)panelHook.setText?.(tr('Мониторинг Orbit','Orbit monitoring'))
 shellSpace.setAttribute('aria-label',tr('Терминалы узла Proxmox','Proxmox node terminals'))
 text($('.sh-title strong'),tr('Shell узла','Node shell'))
 text($('#sh-hint'),tr('Сверните терминал кнопкой «−»','Use “−” to minimize the terminal'))
 text($('.sh-info-title span'),tr('Состояние узла','Node status'))
 setLabel($('.sh-info-title button'),tr('Скрыть показатели','Hide metrics'))
 text($('#sh-show-monitor span'),tr('Все графики','All charts'))
 text($('.sh-reset'),shellSize+tr(' пт',' pt'))
 for(const button of shellSpace.querySelectorAll('button'))button.orbitLabel?.()
 tickShell()
 updateInfo()
 colorTheme()
}
function canSwitchLanguage(){
 if(!session)return (!hasAccess()||!!rejectedUser)&&!desk
 if(!loaded||!hasAccess()||session!==Proxmox.UserName||screen!=='desk'||shellView)return false
 if(!frameAPI()?.orbitCanSwitchLanguage?.()){
  announce(tr('Закройте диалог или дождитесь завершения операции.','Close the dialog or wait for the operation to finish.'))
  return false
 }
 return true
}
function languageChanged(warning){
 if(!canSwitchLanguage())return
 localizePanel()
 if(!session)return
 const state=frameAPI().orbitLanguageState?.()
 frameAPI().orbitExit()
 desk.remove()
 loaded=false
 metrics={}
 makeDesk(state,true)
 align()
 if(warning)announce(warning)
}
function wireHeader(){
 $('#orb-brand').onclick=()=>openPage(0)
 $('#orb-standard').onclick=switchView
 $('#orb-return').onclick=switchView
 $('#orb-theme').onclick=()=>{dark=!dark;colorTheme()}
 $('#orb-shell').onclick=()=>shellToggle()
 $('#orb-host').onclick=()=>nativeSelect('node/'+hostName(),'summary')
 $('#orb-meters').onclick=()=>showHistory(null)
 for(let b of document.querySelectorAll('#orb-nav [data-mode]'))b.onclick=()=>openPage(Number(b.dataset.mode))
 text($('#orb-host b'),hostName())
 tag()
}
function frameAPI(){return desk?.contentWindow}
function openPage(j){
 earlyInteraction=true
 if(!session||!desk)return
 if(!styleMode)setMode(true)
 if(j!==navChoice||screen!=='desk')fullDesk=false
 navChoice=lastPage=j
 screen='desk'
 hideShell(false)
 align()
 if(loaded)frameAPI().orbitPage?.(j)
}
function nativeSelect(id,tab){
 toNative()
 if(!session||!ws)return
 let node=tree.store.getRootNode().findChild('id',id,true)
 if(!node&&id!=='root'){announce(tr('Объект не найден в выбранном виде дерева','Object not found in the selected tree view'));return}
 ws.selectById(id)
 if(tab)setTimeout(()=>{
   if(PVE.curSelectedNode?.data?.id===id)content.getLayout().getActiveItem()?.selectById?.(tab)
 },90)
}
function toNative(){
 screen='native';fullDesk=false
 hideShell(false);align()
}
function lay(el,x,y,w,h){
 if(!el)return
 Object.assign(el.style,{left:Math.round(x)+'px',top:Math.round(y)+'px',width:Math.max(1,Math.floor(w))+'px',height:Math.max(1,Math.floor(h))+'px'})
}
function align(){
 cancelAnimationFrame(pendingLayout)
 pendingLayout=requestAnimationFrame(()=>{
  if(!content?.el?.dom)return
  const c=content.el.dom.getBoundingClientRect()
  let show=!!session&&styleMode
  let dash=show&&screen==='desk'
  let sh=show&&!!shellView
  let hideCenter=dash||sh
  content.el.dom.inert=hideCenter
  content.el.dom.style.visibility=hideCenter?'hidden':''
  rootEl.classList.toggle('orb-overlay',hideCenter)
  setVisible(desk,dash)
  if(dash)lay(desk,fullDesk?0:c.x,fullDesk?0:c.y,fullDesk?innerWidth:c.width,fullDesk?innerHeight:c.height)
  if(desk)desk.classList.toggle('ob-wide',fullDesk)
  for(const el of document.querySelectorAll('#orb-nav [data-mode]'))el.classList.toggle('is-current',dash&&Number(el.dataset.mode)===navChoice)
  layoutShell(c,sh)
  updateShellButton()
 })
}
function makeDesk(state=null,restoreFocus=false){
 let localGeneration=++sessionGeneration
 const page=desk=elem('iframe','ob-desk')
 page.title=tr('Orbit · Панель узла','Orbit · Node dashboard')
 page.lang=language.value
 page.hidden=true;page.allowFullscreen=true
 page.addEventListener('load',()=>{
  if(localGeneration!==sessionGeneration||!hasAccess()||session!==Proxmox.UserName)return
  loaded=true
  page.contentWindow.addEventListener('keydown',browserKeys,true)
  // Layout must precede mounting views which require a visible, authenticated frame.
  if(screen==='desk'&&styleMode&&!shellView)page.hidden=false
  page.contentWindow.orbitTheme?.(dark)
  page.contentWindow.orbitPage?.(navChoice,state)
  state=null
  if(restoreFocus)page.contentDocument.getElementById('orb-language')?.focus({preventScroll:true})
  align()
 })
 page.srcdoc=deskHTML
 document.body.appendChild(page)
}
function refreshMeter(values){
 if(!session||!$('#orb-meters'))return
 if(values===null){
  const [a,b]=$('#orb-meters').children
  text(a,tr('Нет данных','No data'));text(b,'')
  a.classList.remove('ob-hot')
  return
 }
 let [a,b]=$('#orb-meters').children
 let [cpu,gpu,load,ram]=values
 text(a,'CPU '+(cpu!=null?cpu+'°':load!=null?Math.round(load*100)+'%':'—'))
 text(b,gpu!=null?'GPU '+gpu+'°':'RAM '+(ram!=null?Math.round(ram*100)+'%':'—'))
 for(let [el,v] of [[a,cpu],[b,gpu]])el.classList.toggle('ob-hot',v!=null&&v>=85)
}
function begin(){
 session=Proxmox.UserName
 navChoice=lastPage=0
 loaded=false
 setMode(styleMode)
 wireHeader()
 localizePanel()
 makeDesk()
 let first=++begin.count
 if(styleMode){
  holdLayout(()=>{
   if(south.getHeight()>=195)south.setHeight(innerHeight<760?114:146)
   if(west.getWidth()===300)west.setWidth(innerWidth<1200?236:264)
  })
 }
 let attempts=0
 const init=()=>{
  if(!session||first!==begin.count)return
  let n=tree.store.getRootNode().findChild('id','node/'+hostName(),true)
  if(!n&&attempts++<24){setTimeout(init,250);return}
  if(n&&!n.isExpanded()&&styleMode)n.expand()
  if(styleMode&&!earlyInteraction&&!shellView)openPage(0)
 }
 init()
}
begin.count=0
function end(){
 webLast=null;orbitSizes=null
 session='';metrics={};sessionGeneration++;screen='native';loaded=false;fullDesk=false;earlyInteraction=false
 killAll()
 try{frameAPI()?.orbitExit?.()}catch{}
 desk?.remove();desk=null
 text($('#orb-host b'),'')
 text($('#sh-name'),'')
 text($('#sh-state'),'')
 $('#sh-state').removeAttribute('title')
 $('#sh-readings').replaceChildren()
 for(const el of $('#orb-meters').children)text(el,'')
 const note=$('#orb-note')
 clearTimeout(note.hide);note.hidden=true;text(note,'')
 setMode(styleMode)
}
let earlyInteraction=false
function installNodeLink(){
 const cfg=content?.getLayout?.().getActiveItem?.()
 if(lastDetail===cfg&&panelHook&&!panelHook.destroyed){
    if(!!panelHook.hidden===styleMode)panelHook.setVisible(styleMode)
    return
 }
 const resource=cfg?.pveSelNode?.data
 const guest=['PVE.qemu.Config','pveLXCConfig'].includes(cfg?.xtype)&&!resource?.template&&Number.isInteger(Number(resource?.vmid))
 const host=resource?.id==='node/__ORBIT_NODE__'&&cfg?.xtype==='PVE.node.Config'
 if(!cfg?.rendered||(!host&&!guest))return
 const menu=cfg.down('#menu')?.up('toolbar')
 if(!menu)return
 lastDetail=cfg
 panelHook=menu.insert(0,{xtype:'button',itemId:'orbitNodeMon',text:tr('Мониторинг Orbit','Orbit monitoring'),iconCls:'fa fa-fw fa-line-chart',cls:'orb-node-monitor',height:30,margin:'4 5 3 5',textAlign:'left',hidden:!styleMode,handler:()=>showHistory(guest?Number(resource.vmid):null)})
}
function heartbeat(){
 if(ws?.destroyed||suspended)return
 const name=hasAccess()?Proxmox.UserName:''
 // A stale native authOK() must not restart polling after an API denial.
 // Wait for a sign-out, a different principal, or an explicit page reload.
 if(rejectedUser&&name!==rejectedUser)rejectedUser=''
 if(session&&session!==name)end()
 if(name&&!session&&!rejectedUser)begin()
 if(session){
  installNodeLink()
  tag()
  const b=$('#orb-shell')
  if(b)b.title='Shell · '+getNode()+'  Alt+Shift+J'
 }
}
function showHistory(id){
 openPage(1)
 frameAPI()?.orbitHistory?.(id)
}
function doAction(cmd){
 if(!ws||!session)return
 if(cmd==='theme'){dark=!dark;colorTheme();return}
 if(cmd==='stock'){setMode(false);return}
 if(cmd==='switchMode'){switchView();return}
 if(!styleMode)setMode(true)
 if(cmd==='home')openPage(0)
 if(cmd==='monitor')showHistory(null)
 if(cmd==='guests')showHistory(0)
 if(cmd==='search'){
  if(screen!=='desk'||shellView||navChoice!==0)openPage(0)
  requestAnimationFrame(()=>frameAPI()?.orbitFind?.())
 }
 if(cmd==='closeShell'&&shellView)closeShell(shellNow())
 if(cmd==='splitShell'&&shellView)toggleSplit()
 if(cmd==='sensorInfo'&&shellView)toggleInfo()
 
 if(cmd==='larger'&&shellView)fontSize(1)
 if(cmd==='smaller'&&shellView)fontSize(-1)
 if(cmd==='nextTab'&&shellView){
   let ids=Array.from(shells.keys())
   chooseShell(ids[(ids.indexOf(activeShell)+1)%ids.length])
 }
 if(cmd==='shell')shellToggle()
 if(cmd==='newShell')addShell(getNode())
 if(cmd==='fullShell'&&shellView)toggleMax()
 if(cmd==='resume')screen==='native'&&!shellView?openPage(lastPage):toNative()
}
function browserKeys(e){
 if(!session||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||e.repeat)return
 if(e.target.closest?.('input,textarea,select,[contenteditable=true]'))return
 const command=({KeyP:'switchMode',KeyO:'home',KeyM:'monitor',KeyV:'guests',KeyJ:'shell',KeyK:'search'})[e.code]
 if(command){e.preventDefault();e.stopPropagation();doAction(command)}
}
function init(){
 ws=window.Ext?.ComponentQuery?.query('pveStdWorkspace')?.[0]
 if(!ws?.rendered)return false
 west=ws.down('#west');north=ws.items.items.find(p=>p.region==='north')
 content=ws.down('#content');south=ws.down('#south');tree=ws.down('pveResourceTree')
 if(!west||!north||!tree||!south||!content)return false
 document.head.appendChild(style)
 holdLayout(installHeader)
 const note=elem('div','ob-note',document.body);note.id='orb-note';note.hidden=true;note.setAttribute('role','status')
 createShellSpace()
 rootEl.classList.add('orb');colorTheme()
 const r=new ResizeObserver(align)
 for(let box of [west,south,north,content])r.observe(box.el.dom)
 window.addEventListener('resize',()=>{compactHeader();align()})
 window.addEventListener('keydown',browserKeys,true)
 tree.on('itemclick',()=>{earlyInteraction=true;toNative()})
 tree.getSelectionModel().on('selectionchange',(_,list)=>{if(list.length&&session&&list[0]?.data?.id!=='root')toNative()})
 headerParts[3].on('select',toNative)
 tree.el.dom.addEventListener('pointerdown',e=>{if(e.target.closest('.x-grid-row')&&!e.target.closest('.x-tree-expander')){earlyInteraction=true;toNative()}},true)
 window.addEventListener('pagehide',()=>{
  suspended=true
  if(session)end()
 })
 window.addEventListener('pageshow',()=>{
  suspended=false
  heartbeat()
 })
 window.OrbitVE={
  get locale(){return language.value},
  language:language.switchLanguage,canSwitchLanguage,languageChanged,refreshSession:heartbeat,
  loginNeeded:()=>!!rejectedUser,
  doAction,webReady:()=>session&&loaded&&frameAPI()?.orbitPage?(styleMode?'orbit':'standard'):'',refresh:force=>frameAPI()?.orbitResume?.(force),summary:v=>{metrics=v;updateInfo()},meters:refreshMeter,go:nativeSelect,page:openPage,original:toNative,shell:()=>doAction('shell'),zoom:()=>{fullDesk=!fullDesk;align();return fullDesk},setTheme:()=>doAction('theme')}
 window.orbitShow=on=>on?doAction('home'):toNative()
 window.orbitReady=()=>{}
 window.orbitLogin=()=>{
  if(!session)return
  rejectedUser=session
  end()
  if(!ws.login&&!window.PVE?.Utils?.silenceAuthFailures)ws.showLogin?.()
 }
 heartbeat();setInterval(heartbeat,900)
 return true
}
let shellSpace,shellStrip,shellFooter,shellFrames,shellTools,shellView=false
let split=false,maxShell=false,shellSeq=0,activeShell=0,secondary=0,shellBack='native',shellSize=14
const shells=new Map()
const shellNow=()=>shells.get(activeShell)
const shellLive=s=>s&&['live','starting','waiting'].includes(s.state)
function shellLink(name){
 const u=new URL('/',location.origin)
 u.search=new URLSearchParams({console:'shell',node:name,resize:'scale',xtermjs:'1'})
 return u.href
}
function createShellSpace(){
 shellSpace=elem('section','ob-shell',document.body)
 shellSpace.hidden=true
 shellSpace.innerHTML=`<header class="sh-head">
 <span class="sh-symbol">${ico('square-terminal')}</span>
 <div class="sh-title"><strong></strong><small id="sh-name"></small></div>
 <div class="sh-tools"></div></header>
 <div class="sh-row"><div class="sh-tabs"></div></div><div class="sh-frames"></div>
 <div class="sh-bottom"><div id="sh-state" role="status"></div><div id="sh-hint"></div><div class="sh-font"></div></div>`
 shellTools=$('.sh-tools');shellStrip=$('.sh-tabs');shellFrames=$('.sh-frames');shellFooter=$('#sh-state')
 $('.sh-row').append(control('plus',()=>tr('Новый сеанс','New session'),()=>addShell(shellNow()?.node||getNode()),'ob-icon sh-plus'))
 const parts=[
  ['activity',()=>tr('Показатели узла','Node metrics'),toggleInfo,'sh-inspect'],
  ['columns-2',()=>tr('Два терминала рядом','Split terminals'),toggleSplit,'sh-split'],
  ['refresh-cw',()=>tr('Переподключиться к узлу','Reconnect to node'),()=>restartShell(shellNow()),'sh-restart'],
  ['external-link',()=>tr('Новый Shell в отдельном окне','New shell in a separate window'),()=>window.open(shellLink(shellNow()?.node||getNode()),'_blank'),'sh-window'],
  ['maximize-2',()=>tr('Развернуть или восстановить','Maximize or restore'),toggleMax,'sh-max'],
  ['minus',()=>tr('Свернуть без отключения','Minimize without disconnecting'),()=>hideShell(true),'sh-hide']
 ]
 for(let [icon,name,fn,id] of parts){let b=control(icon,name,fn);b.id=id;shellTools.append(b)}
 const font=$('.sh-font')
 font.append(control('minus',()=>tr('Уменьшить шрифт','Decrease font size'),()=>fontSize(-1)),control('type',()=>tr('Вернуть 14 пт','Reset to 14 pt'),()=>fontSize(0),'ob-icon sh-reset'),control('plus',()=>tr('Увеличить шрифт','Increase font size'),()=>fontSize(1)))
 text($('.sh-reset'),shellSize+tr(' пт',' pt'))
 initInfo();setInterval(tickShell,900)
}
function updateShellButton(){
 const b=$('#orb-shell')
 if(!b)return
 b.classList.toggle('ob-open',shellView)
 b.classList.toggle('ob-has-session',Array.from(shells.values()).some(s=>s.state==='live'))
 text(b.querySelector('.ob-session-count'),shells.size||'')
}
function addShell(node){
 if(!styleMode)setMode(true)
 if(!session||!hasAccess()||!/^[a-zA-Z0-9._-]+$/.test(node))return
 if(shells.size>=8){announce(tr('Открыто восемь сеансов. Закройте ненужный терминал.','Eight sessions are open. Close an unused terminal.'));return}
 if(!shellView)shellBack=screen
 shellView=true;screen='shell';fullDesk=false
 const id=++shellSeq
 const cell=elem('div','sh-pane')
 shellFrames.insertBefore(cell,$('.sh-info'))
 const s={id,node,cell,title:node+' · '+id,state:'starting',start:Date.now(),connectedAt:0,frame:null,custom:false}
 shells.set(id,s)
 const header=elem('button','sh-pane-title',cell)
 header.type='button';header.onclick=()=>chooseShell(id);text(header,s.title)
 const tab=elem('div','sh-tab',shellStrip);s.tab=tab
 s.choose=control('terminal',()=>s.title,()=>chooseShell(id),'sh-choose')
 s.dot=elem('span','sh-led',s.choose);s.cap=elem('span','sh-cap',s.choose);text(s.cap,s.title)
 s.choose.ondblclick=()=>renameShell(s)
 s.rename=control('pencil',()=>tr('Переименовать вкладку','Rename tab'),()=>renameShell(s),'sh-rename')
 tab.append(s.choose,s.rename,control('x',()=>tr('Закрыть ','Close ')+s.title,()=>closeShell(s),'sh-close'))
 mountShell(s)
 chooseShell(id)
}
function renameShell(s){
 if(s.tab.querySelector('input'))return
 let inp=elem('input','sh-edit');inp.setAttribute('aria-label',tr('Имя вкладки','Tab name'));inp.maxLength=28;inp.value=s.title
 s.choose.hidden=true;s.tab.prepend(inp);inp.focus();inp.select()
 let done=false
 let finish=save=>{
  if(done)return;done=true
  if(save&&inp.value.trim()){s.title=inp.value.trim();text(s.cap,s.title);text(s.cell.querySelector('.sh-pane-title'),s.title);s.choose.orbitLabel();s.tab.querySelector('.sh-close').orbitLabel()}
  inp.remove();s.choose.hidden=false
 }
 inp.onkeydown=e=>{if(e.key==='Enter'||e.key==='Escape'){e.preventDefault();finish(e.key==='Enter')}}
 inp.onblur=()=>finish(true)
}
function mountShell(s){
 if(s.frame)s.frame.remove()
 s.start=Date.now();s.connectedAt=0;s.custom=false;s.state='starting';s.reason=''
 const frame=elem('iframe','sh-frame')
 s.frame=frame
 frame.title='Proxmox Shell · '+s.node+' · '+s.id
 frame.src=shellLink(s.node)
 frame.addEventListener('load',()=>{if(frame===s.frame){tickShell();resizeShell(s,s.id===activeShell)}})
 s.cell.appendChild(frame)
 s.cell.onpointerdown=()=>{if(s.id!==activeShell)chooseShell(s.id,false)}
 s.cell.onfocusin=()=>{if(s.id!==activeShell)chooseShell(s.id,false)}
}
function tickShell(){
 if(!shells.size)return
 for(let s of shells.values()){
  let st=s.state
  try{
   let w=s.frame.contentWindow
   if(!w)continue
   if(w.states&&w.state===w.states.connected)st='live'
   else if(w.states&&w.state===w.states.disconnected){
    st='closed'
    s.reason=w.document.querySelector('#status_bar')?.textContent?.trim().slice(0,120)||''
   }else if(Date.now()-s.start>16000)st='waiting'
   if(st==='live'&&!s.custom){
    s.custom=true
    resizeShell(s,shellView&&s.id===activeShell)
   }
  }catch{st='waiting'}
  if(st!==s.state){s.state=st;if(st==='live')s.connectedAt=Date.now();updateShellButton()}
  s.tab.dataset.state=s.state
 }
 let s=shellNow()
 if(!s)return
 let sec=Math.max(0,Math.floor((Date.now()-(s.connectedAt||s.start))/1000))
 let time=[Math.floor(sec/3600),Math.floor(sec/60)%60,sec%60].map(n=>String(n).padStart(2,'0')).join(':')
 let msgs={
  live:tr('Подключено','Connected')+' · '+time,
  starting:tr('Подключение…','Connecting…'),
  waiting:tr('Проверьте соединение и права Shell','Check the connection and shell permissions'),
  closed:tr('Сеанс завершён · переподключитесь для продолжения','Session closed · reconnect to continue')
 }
 text(shellFooter,msgs[s.state])
 shellFooter.dataset.state=s.state;shellFooter.title=s.reason||''
 text($('#sh-name'),s.node+'  ·  '+session)
 if(split&&shellView){
  const focused=Array.from(shells.values()).find(v=>v.frame===document.activeElement)
  if(focused&&focused.id!==activeShell&&Date.now()-selectedAt>600)chooseShell(focused.id,false)
 }
}
function resizeShell(s,focus){
 if(!s||!shellView||s.cell.hidden)return
 requestAnimationFrame(()=>{
  if(!s.frame?.isConnected||!shellView||s.cell.hidden)return
  try{
   const w=s.frame.contentWindow
   if(w.term?.options){
    if(Number(w.term.options.fontSize)!==shellSize)w.term.options.fontSize=shellSize
    if(!s.frame.contentDocument.querySelector('#orb-terminal-style')){
     const style=w.document.createElement('style');style.id='orb-terminal-style'
     style.textContent='html,body,#terminal-container{background:#0b0f17!important}'
     w.document.head.append(style)
     w.term.options.theme={...(w.term.options.theme||{}),background:'#0b0f17',foreground:'#e0e8f4',cursor:'#66b6ff',selectionBackground:'#36587a'}
    }
   }
   w.dispatchEvent(new w.Event('resize'))
   if(focus&&s.id===activeShell&&!s.tab.querySelector('input'))w.term?.focus()
  }catch{}
 })
}
function fontSize(delta){
 shellSize=delta===0?14:Math.max(10,Math.min(26,shellSize+delta))
 text($('.sh-reset'),shellSize+tr(' пт',' pt'))
 for(let s of shells.values())resizeShell(s,s.id===activeShell)
}
function layoutShell(c,visible){
 if(!shellSpace)return
 setVisible(shellSpace,visible)
 if(!visible)return
 updateInfo()
 lay(shellSpace,maxShell?0:c.x,maxShell?0:c.y,maxShell?innerWidth:c.width,maxShell?innerHeight:c.height)
 shellSpace.classList.toggle('is-max',maxShell)
 shellSpace.classList.toggle('is-split',split)
 $('#sh-split').classList.toggle('sh-on',split)
 $('#sh-max').innerHTML=ico(maxShell?'minimize-2':'maximize-2')
 markShell()
 for(let s of shells.values())resizeShell(s,false)
}
function markShell(){
 for(let [id,item] of shells){
  item.cell.hidden=id!==activeShell&&(!split||id!==secondary)
  item.tab.classList.toggle('is-active',id===activeShell)
  item.cell.classList.toggle('is-active',id===activeShell)
  item.choose.setAttribute('aria-pressed',String(id===activeShell))
 }
}
let selectedAt=0
function chooseShell(id,focus=true){
 selectedAt=Date.now()
 if(!shells.has(id))return
 if(split&&id===secondary)secondary=activeShell
 activeShell=id;markShell()
 if(!focus)return
 align();updateShellButton();tickShell()
 const s=shellNow()
 s.tab.scrollIntoView({block:'nearest',inline:'nearest'})
 requestAnimationFrame(()=>resizeShell(s,true))
}
function toggleSplit(){
 if(split){split=false;secondary=0}
 else {
  let prev=activeShell
  let next=Array.from(shells.keys()).find(id=>id!==prev)
  if(!next){addShell(shellNow()?.node||getNode());if(activeShell===prev)return;secondary=prev}
  else secondary=next
  split=true
 }
 chooseShell(activeShell)
}
function restartShell(s){
 if(!s||shellLive(s)&&!window.confirm(tr(
  `Переподключиться к ${s.node}? Текущий Shell закроется. Выполняемые в нём процессы могут остановиться.`,
  `Reconnect to ${s.node}? The current shell will close. Its running processes may stop.`)))return
 mountShell(s);chooseShell(s.id)
}
function closeShell(s){
 if(!s)return
 if(shellLive(s)&&!window.confirm(tr(
  `Закрыть Shell «${s.title}»? Команды в этой вкладке могут прерваться. Чтобы оставить сеанс открытым, сверните терминал кнопкой «−».`,
  `Close shell “${s.title}”? Commands in this tab may stop. Use “−” to minimize the terminal and keep the session open.`)))return
 s.cell.remove();s.tab.remove();shells.delete(s.id)
 if(secondary===s.id||activeShell===s.id){split=false;secondary=0}
 if(!shells.size){activeShell=0;hideShell(true);return}
 chooseShell(shells.has(activeShell)?activeShell:Array.from(shells.keys()).at(-1))
}
function hideShell(returnTo){
 if(!shellView)return
 shellView=false;maxShell=false
 if(returnTo)screen=shellBack==='desk'?'desk':'native'
 align()
}
function toggleMax(){
 maxShell=!maxShell;chooseShell(activeShell)
}
function shellToggle(){
 if(!session||!hasAccess())return
 if(shellView){hideShell(true);return}
 if(!shells.size){addShell(getNode());return}
 shellBack=screen;fullDesk=false;screen='shell';shellView=true;chooseShell(activeShell)
}
function killAll(){
 for(let s of shells.values()){s.cell.remove();s.tab.remove()}
 shells.clear();activeShell=0;shellSeq=0;split=false;secondary=0;maxShell=false;shellView=false
 if(shellSpace)shellSpace.hidden=true
}

let infoOpen=true
function initInfo(){
 let pane=elem('aside','sh-info')
 pane.innerHTML=`<div class="sh-info-title"><span></span><button class="ob-icon">${ico('x')}</button></div><div id="sh-readings"></div><p class="sh-note"></p><button id="sh-show-monitor">${ico('activity')} <span></span></button>`
 shellFrames.append(pane)
 pane.querySelector('.ob-icon').onclick=toggleInfo
 $('#sh-show-monitor').onclick=()=>openPage(1)
 updateInfo()
}
function toggleInfo(){
 infoOpen=!infoOpen;updateInfo();align()
}
function updateInfo(){
 let node=shellNow()?.node
 const pane=$('.sh-info')
 if(!pane)return
 let show=infoOpen&&shellView&&node===hostName()&&!split
 pane.hidden=!show
 $('#sh-inspect').classList.toggle('sh-on',show)
 $('#sh-inspect').disabled=split
 setLabel($('#sh-inspect'),split?tr('Сначала отключите разделение экрана','Turn off split view first'):tr('Показатели узла','Node metrics'))
 if(!show)return
 const m=metrics,fmt=(n,u,precision=1)=>Number.isFinite(n)?Number(n.toFixed(precision)).toLocaleString(language.value)+' '+u:'—'
 const scale=(value,factor)=>Number.isFinite(value)?value*factor:null
 const load=Number.isFinite(m.load)&&m.load>=0&&m.load<=1?m.load:null
 const used=Number.isFinite(m.used)&&m.used>=0?m.used:null
 const ramRatio=used!==null&&Number.isFinite(m.ram)&&m.ram>0&&used<=m.ram?used/m.ram:null
 const data=[['CPU',fmt(scale(load,100),'%'),load,'#579aff'],[tr('ОЗУ','RAM'),fmt(scale(used,1/1073741824),tr('ГиБ','GiB'),2),ramRatio,'#ae83fa'],[tr('CPU · макс.','CPU · max.'),fmt(m.temp,'°C')],['GPU',fmt(m.gpu,'°C')],[tr('Частота','Frequency'),fmt(scale(m.mhz,1/1000),tr('ГГц','GHz'),2)],['CPU Package',fmt(m.watts,tr('Вт','W'))]]
 $('#sh-readings').innerHTML=data.map(([label,val,frac,c])=>`<div class="sh-read"><span>${label}</span><b>${val}</b></div>${Number.isFinite(frac)?`<div class="sh-gauge"><div style="background:${c};width:${Math.max(0,Math.min(100,frac*100))}%"></div></div>`:''}`).join('')
 text($('.sh-note'),m.stale?tr('Нет связи с API. Обновляю данные…','API unavailable. Refreshing…'):
      m.stream||tr('Доступны только штатные показатели Proxmox.','Only native Proxmox metrics are available.'))
}

let tries=0
const boot=()=>{if(!init()&&tries++<120)setTimeout(boot,220)}
boot()
})()
