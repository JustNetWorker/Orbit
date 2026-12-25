/* Orbit Theme Studio: local preference only; no network or dynamic code. */
(function (global, tr) {
  'use strict';
  const KEY = 'orbit.theme-studio.v1';
  const MAX_JSON = 4096;
  const FIELDS = Object.freeze({
    accent:tr('Акцент', 'Accent'), text:tr('Основной текст', 'Main text'), muted:tr('Второстепенный текст', 'Secondary text'),
    background:tr('Фон', 'Background'), surface:tr('Карточки', 'Cards'), secondary:tr('Панели и поля', 'Panels and inputs'),
    border:tr('Границы', 'Borders'), success:tr('Успех', 'Success'), warning:tr('Предупреждение', 'Warning'), danger:tr('Ошибка', 'Error'),
    graph1:tr('График 1 · CPU', 'Chart 1 · CPU'), graph2:tr('График 2 · RAM', 'Chart 2 · RAM'), graph3:tr('График 3 · Диск', 'Chart 3 · Disk'),
    graph4:tr('График 4 · Сеть', 'Chart 4 · Network'), graph5:tr('График 5 · GPU', 'Chart 5 · GPU'), graph6:tr('График 6 · Прочее', 'Chart 6 · Other')
  });
  const MODES = ['light','dark'];
  const defaults = Object.freeze({
    light:Object.freeze({
      accent:'#166EDC',text:'#17243A',muted:'#677890',background:'#F7F9FC',
      surface:'#FFFFFF',secondary:'#F0F4FA',border:'#E1E7F0',success:'#058858',
      warning:'#A76108',danger:'#C33444',graph1:'#1766CC',graph2:'#7548C8',
      graph3:'#A85B10',graph4:'#08796E',graph5:'#BC4066',graph6:'#667A99'
    }),
    dark:Object.freeze({
      accent:'#68ACFF',text:'#E6EDF9',muted:'#9EAFC6',background:'#121A27',
      surface:'#182231',secondary:'#202D40',border:'#293548',success:'#48CF94',
      warning:'#FBB456',danger:'#FF757B',graph1:'#63ADFF',graph2:'#AE8BFF',
      graph3:'#FBB56B',graph4:'#31C9B5',graph5:'#FE91AF',graph6:'#93A6C1'
    })
  });
  function fresh(){ return {version:1,light:{...defaults.light},dark:{...defaults.dark}}; }
  function exactKeys(v, keys){
    return !!v && typeof v === 'object' && !Array.isArray(v)
      && Object.keys(v).length === keys.length
      && keys.every(k=>Object.prototype.hasOwnProperty.call(v,k));
  }
  function validate(v){
    if (!exactKeys(v,['version','light','dark']) || v.version!==1) throw Error(tr('Неверный формат палитры Orbit.', 'Invalid Orbit palette format.'));
    const result = {version:1};
    for (const mode of MODES) {
      if (!exactKeys(v[mode],Object.keys(FIELDS))) throw Error(tr('Палитра должна содержать все известные поля.', 'Include every supported palette field.'));
      result[mode]={};
      for (const name of Object.keys(FIELDS)) {
        const color=v[mode][name];
        if(typeof color!=='string'||!/^#[0-9a-f]{6}$/i.test(color)) throw Error(tr('Цвета должны быть в формате #RRGGBB.', 'Use #RRGGBB for each color.'));
        result[mode][name]=color.toUpperCase();
      }
    }
    return result;
  }
  function parse(raw){
    if(typeof raw!=='string'||raw.length>MAX_JSON) throw Error(tr('JSON слишком большой (максимум 4096 символов).', 'JSON is too large (4096 characters maximum).'));
    let parsed;
    try { parsed=JSON.parse(raw); }
    catch { throw Error(tr('Проверьте синтаксис JSON.', 'Check the JSON syntax.')); }
    return validate(parsed);
  }
  function load(storage){
    try {const raw=storage.getItem(KEY); return raw===null?fresh():parse(raw);} catch(_){return fresh();}
  }
  function foreground(hex){
    const c=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);
    return .2126*c[0]+.7152*c[1]+.0722*c[2]>.179?'#000000':'#FFFFFF';
  }
  const deskMap={
    '--b':'accent','--accent':'accent','--canvas':'background','--mainText':'text',
    '--ink':'text','--m':'muted','--surface':'surface','--faint':'secondary',
    '--edge':'border','--line':'border','--l':'border','--wash':'secondary','--green':'success',
    '--metric-cpu':'graph1','--metric-ram':'graph2','--metric-disk':'graph3',
    '--metric-net':'graph4','--metric-gpu':'graph5','--metric-other':'graph6'
  };
  const shellMap={
    '--ob-canvas':'background','--ob-side':'secondary','--ob-pane':'surface','--ob-pane2':'secondary',
    '--ob-hover':'secondary','--ob-line':'border','--ob-stroke':'border','--ob-control':'secondary',
    '--ob-input':'surface','--ob-selected':'secondary','--ob-text':'text','--ob-sub':'muted',
    '--ob-fade':'muted','--ob-accent':'accent','--ob-tint':'accent','--ob-ok':'success',
    '--ob-bad':'danger','--ob-glass':'surface'
  };
  function variables(p,map){
    return Object.entries(p).map(([k,v])=>'--ots-'+k+':'+v+';').join('')
      +Object.entries(map).map(([k,v])=>k+':'+p[v]+';').join('')
      +'--ots-onAccent:'+foreground(p.accent)+';--ots-onDanger:'+foreground(p.danger)+';';
  }
  const groups = [
    ['#248aff','#388eff','#4094ff','#087aff','#509eff'],
    ['#9c71ff','#9a76ff','#9f81ff','#8852f5','#ad83ff'],
    ['#10bca7','#20c8ab','#09afa5','#31ceba'],
    ['#fc476d','#ff647f'],['#f89935','#fa8b16','#fbb456'],['#4a67ed','#8396ff']
  ];
  function graphRules(){
    return groups.map((group,i)=>{
      const v='var(--ots-graph'+(i+1)+')';
      const selectors=(prefix,value)=>group.map(c=>'body '+prefix+'['+value+'="'+c+'" i]').join(',');
      return selectors('svg *','stroke')+'{stroke:'+v+'!important}'
        +selectors('svg stop','stop-color')+'{stop-color:'+v+'!important}'
        +group.map(c=>'body [style*="--series:'+c+'" i]').join(',')+'{--series:'+v+'!important}'
        +group.map(c=>'body .dot[style*="background:'+c+'" i],body .meter div[style*="background:'+c+'" i]').join(',')+'{background:'+v+'!important}'
        +group.map(c=>'body small[style*="color:'+c+'" i]').join(',')+'{color:'+v+'!important}';
    }).join('\n');
  }
  function css(value,kind){
    const v=validate(value);
    if(kind==='parent') return 'html.orb.orb-light,html.orb:not(.orb-dark){'+variables(v.light,shellMap)+'}\nhtml.orb.orb-dark{'+variables(v.dark,shellMap)+'}\n'+parentRules;
    return 'body:not(.dark){'+variables(v.light,deskMap)+'}\nbody.dark{'+variables(v.dark,deskMap)+'}\n'+deskRules+'\n'+graphRules()+'\n'+dialogRules;
  }
  const deskRules = `
body,body.dark{background:var(--ots-background);color:var(--ots-text)}
body .primary,body.dark .primary,body aside .active{background:var(--ots-accent)!important;color:var(--ots-onAccent)!important}
body aside .active svg{color:inherit!important}
body .card,body.dark .card,body dialog:not(.ots-dialog),body.dark dialog:not(.ots-dialog){background:var(--ots-surface);border-color:var(--ots-border);color:var(--ots-text)}
body .search,body.dark .search,body .seg .on,body.dark .seg .on{background:var(--ots-surface);border-color:var(--ots-border);color:var(--ots-text)}
body .search input,body.dark .search input{color:var(--ots-text)}
body button:not(.primary,.active,.plain,.danger),body.dark button:not(.primary,.active,.plain,.danger){background-color:var(--ots-secondary);color:var(--ots-text)}
body input:not([type=color],[type=checkbox]),body select,body.dark input:not([type=color],[type=checkbox]),body.dark select{background-color:var(--ots-secondary);color:var(--ots-text);border-color:var(--ots-border)}
body .shell input,body.dark .shell input,body .search input,body.dark .search input{background:transparent}
body .shell input,body.dark .shell input{color:white}
body .metric b,body.dark .metric b,body label,body.dark label{color:var(--ots-text)}
body .meter,body.dark .meter,body .seg,body.dark .seg,body footer button:not(.primary),body.dark footer button:not(.primary){background:var(--ots-secondary);color:var(--ots-text)}
body .graphs .plot,body.dark .graphs .plot{background:repeating-linear-gradient(var(--ots-border) 0 1px,transparent 1px 32px)}
body .pill,body .dot:not([style]){color:var(--ots-success)}
body .dot:not(.off):not([style]){background:var(--ots-success)}
body .danger,body #err{color:var(--ots-danger)}
body dialog button.danger{background:var(--ots-danger)!important;color:var(--ots-onDanger)!important}
body .alert,body #capacity.warn{color:var(--ots-warning)}
body .lost{border-left-color:var(--ots-warning)}
body button:focus-visible,body input:focus-visible,body textarea:focus-visible{outline:2px solid var(--ots-accent);outline-offset:2px}
`;
  const parentRules = `
html.orb .ob-shell{background:var(--ots-background);color:var(--ots-text);border-color:var(--ots-border)}
html.orb .ob-shell .sh-head,html.orb .ob-shell .sh-row,html.orb .ob-shell .sh-bottom,html.orb .ob-shell .sh-info{background:var(--ots-secondary);color:var(--ots-muted);border-color:var(--ots-border)}
html.orb .ob-shell .sh-pane,html.orb .ob-shell .sh-frames{background:var(--ots-background)}
html.orb .ob-shell .sh-tab,html.orb .ob-shell .sh-read,html.orb .ob-shell .sh-note,html.orb .ob-shell .sh-title small,html.orb .ob-shell .ob-icon{color:var(--ots-muted)}
html.orb .ob-shell .sh-tab.is-active,html.orb .ob-shell .sh-read b,html.orb .ob-shell .sh-title strong{color:var(--ots-text);background:var(--ots-surface)}
html.orb .ob-shell .sh-gauge{background:var(--ots-border)}
html.orb .ob-shell .sh-gauge div[style*="background:#579aff" i]{background:var(--ots-graph1)!important}
html.orb .ob-shell .sh-gauge div[style*="background:#ae83fa" i]{background:var(--ots-graph2)!important}
html.orb .ob-shell .sh-symbol,html.orb .ob-shell .sh-pane.is-active .sh-pane-title{color:var(--ots-accent)}
html.orb .ob-shell .sh-led,html.orb .ob-shell #sh-state:before{background:var(--ots-warning)}
html.orb .ob-shell .sh-tab[data-state=live] .sh-led,html.orb .ob-shell #sh-state[data-state=live]:before{background:var(--ots-success)}
html.orb .ob-shell .sh-tab[data-state=closed] .sh-led,html.orb .ob-shell #sh-state[data-state=closed]:before{background:var(--ots-danger)}
html.orb .ob-shell .sh-info button#sh-hw,html.orb .ob-shell .sh-info button#sh-show-monitor{background:var(--ots-surface);color:var(--ots-accent);border-color:var(--ots-border)}
`;
  const dialogRules = `
body dialog.ots-dialog{color:var(--ots-text);background:var(--ots-surface);border:1px solid var(--ots-border);width:min(640px,95vw);max-height:92dvh;overflow:auto;padding:20px;border-radius:20px;box-shadow:0 12px 48px #0003}
.ots-dialog h2{margin:0}.ots-dialog p{color:var(--ots-muted);font-size:13px;margin:8px 0 14px;line-height:1.55}
.ots-dialog .ots-actions,.ots-dialog .ots-mode{display:flex;flex-wrap:wrap;gap:7px;align-items:center;margin:10px 0}
body .ots-dialog button,body.dark .ots-dialog button{background:var(--ots-secondary);color:var(--ots-text);border:1px solid var(--ots-border);border-radius:9px;padding:9px 12px;font-size:13px}
body .ots-dialog button[aria-pressed=true],body .ots-dialog button.ots-save{background:var(--ots-accent);color:var(--ots-onAccent);border-color:var(--ots-accent)}
.ots-dialog .ots-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}
body .ots-dialog label{display:flex;margin:0;padding:7px 9px;min-width:0;gap:8px;align-items:center;justify-content:space-between;color:var(--ots-text);border:1px solid var(--ots-border);border-radius:10px;font-size:12px}
body .ots-dialog label input[type=color]{margin:0;padding:0;display:block;width:40px;height:34px;background:transparent;border:0;cursor:pointer;flex:none}
.ots-dialog .ots-status{min-height:20px;color:var(--ots-muted);font-size:12px;line-height:1.5;margin:8px 0}
.ots-dialog .ots-status.error{color:var(--ots-danger)}
body .ots-dialog textarea{display:block;width:100%;height:100px;border-radius:9px;resize:vertical;min-height:70px;padding:9px;font:12px/1.5 monospace;background:var(--ots-secondary);color:var(--ots-text);border:1px solid var(--ots-border)}
.ots-dialog details{margin:14px 0;font-size:13px}.ots-dialog summary{cursor:pointer;color:var(--ots-accent);padding:4px 0}
@media(max-width:430px){body dialog.ots-dialog{padding:14px}.ots-dialog .ots-grid{grid-template-columns:1fr}.ots-dialog .ots-actions button{flex:1 1 36%}}
`;
  const api = { fresh,validate,parse,load,css,foreground,KEY,MAX_JSON };
  if(typeof module==='object'&&module.exports) module.exports=api;
  if(!global.document) return;
  const doc=global.document;
  let stored;
  try {stored=load(global.localStorage);} catch(_) {stored=fresh();}
  function putStyle(d,id,content){
    let st=d.getElementById(id);
    if(!st){st=d.createElement('style');st.id=id;(d.head||d.documentElement).appendChild(st);}
    st.textContent=content;
  }
  function apply(value){
    putStyle(doc,'orbit-theme-studio-desk',css(value,'desk'));
    try{
      // about:srcdoc has no URL origin of its own. Verify the embedding Orbit
      // frame before styling Orbit controls on the parent document.
      const host=global.parent, frame=global.frameElement;
      if(global.location.href==='about:srcdoc' && host.location.protocol==='https:' &&
         host.location.pathname==='/' && frame?.matches('iframe.ob-desk[srcdoc]') &&
         frame.ownerDocument===host.document && frame.contentWindow===global && host.OrbitVE)
        putStyle(host.document,'orbit-theme-studio-parent',css(value,'parent'));
    }catch(_){}
  }
  apply(stored);
  let dialog;
  function open(){
    if(dialog?.open) return;
    let draft=validate(stored);
    let mode=doc.body.classList.contains('dark')?'dark':'light';
    const previous=doc.activeElement;
    dialog=doc.createElement('dialog');
    dialog.className='ots-dialog';
    dialog.setAttribute('aria-labelledby','ots-title');
    dialog.innerHTML=`
      <h2 id="ots-title">${tr('Студия темы', 'Theme Studio')}</h2>
      <p>${tr('Настрой светлую и тёмную палитры Orbit. Изменения хранятся только в этом браузере.',
              'Adjust the light and dark Orbit palettes. Changes are saved only in this browser.')}</p>
      <div class="ots-mode" role="group" aria-label="${tr('Палитра', 'Palette')}">
        <button type="button" data-mode="light">${tr('Светлая', 'Light')}</button>
        <button type="button" data-mode="dark">${tr('Тёмная', 'Dark')}</button>
      </div>
      <div class="ots-grid"></div>
      <details>
        <summary>${tr('Импорт и экспорт JSON', 'Import and export JSON')}</summary>
        <p>${tr('Экспортируй обе палитры или вставь JSON из сохранённого файла.',
                'Export both palettes or paste JSON from a saved file.')}</p>
        <textarea maxlength="4096" aria-label="${tr('JSON палитры', 'Palette JSON')}"></textarea>
        <div class="ots-actions">
          <button type="button" data-action="export">${tr('Экспорт', 'Export')}</button>
          <button type="button" data-action="import">${tr('Импорт', 'Import')}</button>
        </div>
      </details>
      <div class="ots-status" role="status" aria-live="polite"></div>
      <div class="ots-actions">
        <button type="button" data-action="reset">${tr('Сбросить палитры', 'Reset palettes')}</button>
        <button type="button" data-action="cancel">${tr('Отмена', 'Cancel')}</button>
        <button type="button" class="ots-save" data-action="save">${tr('Сохранить', 'Save')}</button>
      </div>`;
    const grid=dialog.querySelector('.ots-grid'),status=dialog.querySelector('.ots-status'),area=dialog.querySelector('textarea');
    function say(msg,error=false){status.textContent=msg;status.classList.toggle('error',error);}
    function draw(){
      grid.replaceChildren();
      for(const [name,title] of Object.entries(FIELDS)){
        const label=doc.createElement('label'),span=doc.createElement('span'),input=doc.createElement('input');
        span.textContent=title; input.type='color';input.value=draft[mode][name];
        input.addEventListener('input',()=>{draft[mode][name]=input.value.toUpperCase();apply(draft);});
        label.append(span,input);grid.appendChild(label);
      }
      dialog.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
      apply(draft);
    }
    dialog.querySelectorAll('[data-mode]').forEach(b=>b.addEventListener('click',()=>{mode=b.dataset.mode;draw();say('');}));
    function on(action,fn){dialog.querySelector('[data-action="'+action+'"]').addEventListener('click',fn);}
    on('export',()=>{area.value=JSON.stringify(draft,null,2);area.focus();area.select();say(tr('JSON готов к копированию.', 'JSON is ready to copy.'));});
    on('import',()=>{try{draft=parse(area.value);draw();say(tr('Палитры загружены. Нажми «Сохранить».', 'Palettes imported. Select Save to keep them.'));}catch(e){say(tr('Не удалось импортировать. ', 'Import failed. ')+e.message,true);}});
    on('reset',()=>{draft=fresh();draw();say(tr('Палитры сброшены. Нажми «Сохранить».', 'Palettes reset. Select Save to keep them.'));});
    on('cancel',()=>dialog.close());
    on('save',()=>{
      try{const next=validate(draft);global.localStorage.setItem(KEY,JSON.stringify(next));stored=next;dialog.close();}
      catch(_){say(tr('Не удалось сохранить в браузере. Палитры не записаны.', 'The browser could not save the palettes.'),true);}
    });
    dialog.addEventListener('close',()=>{apply(stored);dialog.remove();dialog=null;if(previous?.isConnected)previous.focus();},{once:true});
    doc.body.appendChild(dialog);draw();dialog.showModal();
  }
  global.OrbitThemeStudio=Object.freeze({open});
})(globalThis, typeof tr === 'function' ? tr : ru => ru);
