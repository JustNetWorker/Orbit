'use strict';
// Exercise the actual built wrapper, injected panel, and nested Orbit desk.
const assert=require('node:assert/strict');
const {launch,synthetic,origin}=require('./pve-browser.cjs');

async function russian({page,native,desk,width,requests,screenshot}){
   await desk.getByText('demo-web',{exact:true}).first().waitFor({timeout:15000});
   await desk.getByText('demo-db',{exact:true}).first().waitFor();
   await page.locator('body.ready').waitFor();
   assert.ok(requests.some(r=>r.pathname==='/api2/json/cluster/resources'));
   // Native wrapper, real panel source and nested desk rendered, not a stand-alone HTML approximation.
   const viewport=await native.locator('iframe.ob-desk').evaluate(e=>e.getBoundingClientRect().width);
   assert.ok(viewport>0, 'desk visible');
   if(width===390)assert.ok(viewport<=390,'mobile nested desk must fit viewport: '+viewport);
   await desk.locator('#wbPlanner summary').waitFor();
   const compact=await desk.locator('#wbPlanner details').evaluate(el=>({open:el.open,height:el.getBoundingClientRect().height,summary:el.querySelector('summary').getBoundingClientRect().height}));
   assert.equal(compact.open,false);
   assert.ok(compact.height<=56&&compact.summary>=44,'compact, tappable memory planner '+JSON.stringify(compact));
   const rings=await desk.locator('.rings circle[transform]').evaluateAll(nodes=>nodes.map(el=>getComputedStyle(el).stroke));
   assert.deepEqual(rings,['rgb(23, 102, 204)','rgb(117, 72, 200)','rgb(168, 91, 16)']);
   assert.equal(await native.locator('#orb-brand svg.logo ellipse').getAttribute('transform'),'rotate(-32 18 18)');
   if(width===390){
     const targets=await desk.locator('#orb-mobile-pages button,.release68 button').evaluateAll(nodes=>nodes.map(el=>el.getBoundingClientRect().height));
     assert.ok(targets.every(h=>h>=44),'mobile navigation targets: '+targets);
   }
   await fits(desk,'RU overview');
   await screenshot(width===1280?'preview':'overview-ru-mobile');
   // Theme Studio / driver checks are supplied by the actual built desk.
   const theme=desk.locator('#orb-theme-studio');
   await theme.waitFor({state:'attached'});
   await theme.click();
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
   palette.light.graph1='#123456';
   palette.light.graph2='#643211';
   palette.light.graph3='#682461';
   palette.light.graph4='#126F58';
   palette.dark.graph1='#ABCDEF';
   await area.fill(JSON.stringify(palette));
   await studio.locator('[data-action=import]').click();
   const ringColors=()=>desk.locator('.rings circle[transform]').evaluateAll(nodes=>nodes.map(el=>getComputedStyle(el).stroke));
   assert.deepEqual(await ringColors(),['rgb(18, 52, 86)','rgb(100, 50, 17)','rgb(104, 36, 97)'],'import previews graph palette');
   await studio.locator('[data-action=reset]').click();
   assert.deepEqual(await ringColors(),['rgb(23, 102, 204)','rgb(117, 72, 200)','rgb(168, 91, 16)'],'reset previews semantic defaults');
   await area.fill(JSON.stringify(palette));
   await studio.locator('[data-action=import]').click();
   await studio.locator('[data-action=save]').click();
   await studio.waitFor({state:'detached'});
   const persisted=await desk.locator('body').evaluate(()=>JSON.parse(localStorage.getItem('orbit.theme-studio.v1')));
   assert.equal(persisted.light.accent,'#125BAC');
   assert.equal(await native.locator('html').evaluate(el=>getComputedStyle(el).getPropertyValue('--ob-accent').trim()),'#125BAC');
   assert.deepEqual(await desk.locator('.rings circle[transform]').evaluateAll(nodes=>nodes.map(el=>getComputedStyle(el).stroke)),['rgb(18, 52, 86)','rgb(100, 50, 17)','rgb(104, 36, 97)']);
   assert.equal(await desk.locator('.meter[data-metric=cpu] > div').first().evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(18, 52, 86)');
   assert.equal(await desk.locator('.meter[data-metric=ram] > div').first().evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(100, 50, 17)');
   await native.locator('#orb-theme').click();
   await desk.locator('body.dark').waitFor();
   assert.deepEqual(await ringColors(),['rgb(171, 205, 239)','rgb(174, 139, 255)','rgb(251, 181, 107)'],'separate custom dark CPU and default RAM/disk');
   await native.locator('#orb-theme').click();
   await desk.locator('body:not(.dark)').waitFor();
   assert.deepEqual(await ringColors(),['rgb(18, 52, 86)','rgb(100, 50, 17)','rgb(104, 36, 97)']);
   await fits(desk,'RU palette');
   const drivers=desk.locator('#orb-driver-center');
   await drivers.click();
   const driver=desk.locator('#orbitDriverCenterDialog[open]');
   await driver.waitFor();
   await driver.getByText('6.14.0-demo',{exact:true}).waitFor();
   await driver.getByText('demo-driver',{exact:true}).waitFor();
   await driver.getByText('API не сообщает',{exact:true}).first().waitFor();
   assert.equal(requests.filter(r=>r.pathname==='/api2/json/nodes/pve/hardware/pci').length,1);
   await driver.getByRole('button',{name:'Закрыть',exact:true}).click();
   await driver.waitFor({state:'detached'});
   // Overview -> actual monitor toolbar, then scope/range/history switches.
   await desk.locator('#nodes').getByRole('button',{name:'Мониторинг',exact:true}).click();
   await desk.getByRole('heading',{name:'Мониторинг',exact:true}).waitFor();
   await desk.locator('[data-series="root"] .orb-chart').waitFor();
   await checkSeries(desk,{load:'rgb(18, 52, 86)',ram:'rgb(100, 50, 17)',network:'rgb(18, 111, 88)',root:'rgb(104, 36, 97)'});

   // Storage meters share the disk identity even when graph colors are customized.
   await desk.locator('body').evaluate(()=>parent.OrbitVE.page(2));
   await desk.locator('.sd64-card').first().click();
   const diskMeter=desk.locator('meter[data-metric=disk]');
   await diskMeter.waitFor();
   assert.equal(await diskMeter.evaluate(el=>getComputedStyle(el).accentColor),'rgb(104, 36, 97)');
   await desk.locator('body').evaluate(()=>parent.OrbitVE.page(1));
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
   if(!requests.some(r=>r.pathname==='/api2/json/nodes/pve/qemu/101/rrddata'))await page.waitForRequest(r=>r.url().includes('/qemu/101/rrddata'),{timeout:5000});
   assert.ok(requests.some(r=>r.pathname==='/api2/json/nodes/pve/rrddata'));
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
}

const languageKey='orbit.web.public.language.v1';

async function checkSeries(desk,colors){
  for(const [key,color] of Object.entries(colors)){
    const card=desk.locator('[data-series="'+key+'"]');
    assert.equal(await card.locator('.plotNumber h2').evaluate(el=>getComputedStyle(el).color),color,key);
    assert.equal(await card.locator('svg.plot path[stroke]').first().evaluate(el=>getComputedStyle(el).stroke),color,key+' trace');
  }
}
async function fits(desk,label){
  const measurements=await desk.locator('html').evaluate(root=>{
    const over=[...root.querySelectorAll('dialog[open], #orb-mobile-pages button, .release68 button, header button')]
      .filter(el=>el.getClientRects().length&&
        (el.getBoundingClientRect().right>innerWidth+1||el.getBoundingClientRect().left< -1||el.scrollWidth>el.clientWidth+1))
      .map(e=>[e.id||e.title,e.clientWidth,e.scrollWidth]);
    return {extra:root.scrollWidth-innerWidth,over};
  });
  assert.deepEqual(measurements,{extra:0,over:[]},label+' must fit the desk');
}

async function englishText(desk,label){
  const leaked=await desk.locator('body').evaluate(body=>{
    const text=[body.innerText];
    for(const el of body.querySelectorAll('[title],[aria-label],[placeholder],[alt]')){
      for(const attr of ['title','aria-label','placeholder','alt'])text.push(el.getAttribute(attr)||'');
    }
    return text.join('\n').split('\n').filter(line=>/[а-яё]/i.test(line));
  });
  assert.deepEqual(leaked,[],label+' has untranslated Orbit labels');
  await fits(desk,label);
}

async function switchTo(desk,lang){
  await desk.locator('#orb-language').click();
  await desk.locator('html[lang="'+lang+'"] #orb-language').waitFor();
}

async function languageFlow({page,native,desk,width,count,requests,screenshot,settings}){
  await page.getByText('Для входа используйте форму Proxmox.',{exact:true}).waitFor();
  assert.equal(await page.locator('#fallback svg.logo ellipse').getAttribute('transform'),'rotate(-32 18 18)');
  const nativeLogin=native.locator('#fixture-login');
  await nativeLogin.waitFor();
  await native.locator('#native-edit').fill('Do not replace native UI');
  await page.locator('#orbit-language').click();
  await page.getByText('Use the Proxmox form to sign in.',{exact:true}).waitFor();
  assert.equal(await nativeLogin.textContent(),'Anmelden');
  assert.equal(await nativeLogin.getAttribute('lang'),'de');
  assert.equal(await native.locator('iframe.ob-desk').count(),0);
  assert.equal(requests.filter(u=>u.pathname.startsWith('/api2/')).length,0,'no API while signed out');
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),languageKey),'en');
  settings.authenticated=true; // the synthetic session must survive the explicit page reload later
  await nativeLogin.click();
  await desk.getByText('demo-web',{exact:true}).first().waitFor();
  await page.locator('body.ready').waitFor();
  assert.equal(await desk.locator('html').getAttribute('lang'),'en');
  assert.equal(await desk.locator('h1').innerText(),'Overview');
  await desk.locator('#wbPlanner summary').waitFor();
  await englishText(desk,'overview');
  for(const id of ['orb-brand','orb-standard','orb-theme','orb-shell']){
    const b=await native.locator('#'+id).boundingBox();
    assert.ok(b&&b.x>=0&&b.x+b.width<=width,'header clipped: '+id+' '+JSON.stringify(b));
  }
  await screenshot(width===1280?'overview-en':'overview-en-mobile');
  const nativeText=await native.locator('#orb-nav,.ob-web-brand,.ob-shell,.ob-actions').evaluateAll(nodes=>
    nodes.map(n=>[n.textContent,...[...n.querySelectorAll('button,a')].map(e=>[e.title,e.getAttribute('aria-label')])]));
  assert.doesNotMatch(JSON.stringify(nativeText),/[а-яё]/i);

  const search=desk.getByRole('searchbox',{name:'Search guests'});
  await search.fill('demo-db');
  await desk.locator('[data-state61="running"]').click();
  await desk.locator('#filters button').nth(2).click();
  assert.equal(await desk.locator('#items tbody tr').count(),1);
  await switchTo(desk,'ru');
  await desk.getByText('demo-db',{exact:true}).first().waitFor();
  assert.equal(await desk.locator('h1').innerText(),'Обзор');
  assert.equal(await desk.locator('.search input').inputValue(),'demo-db');
  assert.equal(await desk.locator('[data-state61="running"]').getAttribute('aria-pressed'),'true');
  assert.match(await desk.locator('#filters button.on').innerText(),/LXC/);
  assert.equal(await native.locator('html').getAttribute('lang'),'en','native document locale unchanged');
  assert.equal(await native.locator('#orb-nav [data-mode="0"]').textContent().then(s=>s.trim()),'Обзор');
  assert.equal(await native.locator('#native-edit').inputValue(),'Do not replace native UI');
  await switchTo(desk,'en');
  await search.fill('');
  await desk.locator('#filters button').first().click();
  await desk.locator('[data-state61="all"]').click();
  await desk.getByText('demo-web',{exact:true}).first().waitFor();
  assert.equal(count('/'),1,'changing language must not reload the native frame');
  assert.equal(await page.evaluate(()=>localStorage.length),1,'filters and API data stay out of storage');

  await desk.locator('#orb-theme-studio').click();
  const theme=desk.locator('dialog.ots-dialog[open]');
  await theme.getByText('Theme Studio',{exact:true}).waitFor();
  await theme.getByText('Dark',{exact:true}).click();
  await theme.locator('summary').click();
  await theme.locator('textarea').fill('{invalid json}');
  await theme.getByRole('button',{name:'Import',exact:true}).click();
  await theme.getByText('Import failed. Check the JSON syntax.',{exact:true}).waitFor();
  assert.equal(await native.locator('body').evaluate(()=>window.OrbitVE.language()),false,'modal owns the desk');
  assert.equal(await theme.isVisible(),true);
  await englishText(desk,'theme studio');
  await theme.getByRole('button',{name:'Cancel',exact:true}).click();
  await theme.waitFor({state:'detached'});

  await desk.locator('#orb-driver-center').click();
  const driver=desk.locator('#orbitDriverCenterDialog');
  await driver.getByText('Not reported by the API',{exact:true}).first().waitFor();
  await driver.getByText(/does not confirm assignment/).waitFor();
  await englishText(desk,'driver center');
  settings.driverError=403;
  await driver.getByRole('button',{name:'Refresh'}).click();
  await driver.getByText('Insufficient permissions.',{exact:true}).waitFor();
  assert.doesNotMatch(await driver.innerText(),/demo-driver/);
  settings.driverError=0;
  await driver.getByRole('button',{name:'Close',exact:true}).click();

  await desk.locator('#orb-settings').click();
  await desk.getByText('Orbit settings',{exact:true}).waitFor();
  await englishText(desk,'settings');
  await desk.getByRole('button',{name:'Close',exact:true}).click();

  await desk.locator('#wbPlanner summary').click();
  await desk.locator('#wbPlanner input[type=checkbox]').first().check();
  await englishText(desk,'resource planner');
  // A selected planner calculation is not carried into the replacement desk.
  // Declining the warning preserves the current language and selection; acceptance
  // clears only the local planning state, never sends a guest action.
  await desk.locator('#orb-language').click();
  const plannerWarning=desk.locator('dialog[open]');
  await plannerWarning.getByText('Reset planner on language change',{exact:true}).waitFor();
  await plannerWarning.getByRole('button',{name:'Cancel'}).click();
  assert.equal(await desk.locator('html').getAttribute('lang'),'en');
  assert.equal(await desk.locator('#wbPlanner input[type=checkbox]:checked').count(),1);
  await desk.locator('#orb-language').click();
  await plannerWarning.locator('#orb-language-confirm').click();
  await desk.locator('html[lang=ru] #orb-language').waitFor();
  assert.equal(await desk.locator('#wbPlanner input[type=checkbox]:checked').count(),0);
  await desk.locator('#wbPlanner summary').click();
  await desk.locator('#wbPlanner input[type=checkbox]').first().check();
  await desk.locator('#orb-language').click();
  await plannerWarning.getByText('Сброс расчёта при смене языка',{exact:true}).waitFor();
  await plannerWarning.locator('#orb-language-confirm').click();
  await desk.locator('html[lang=en] #orb-language').waitFor();
  assert.equal(await desk.locator('#wbPlanner input[type=checkbox]:checked').count(),0);

  await desk.locator('#ops64 summary').click();
  await desk.locator('#ops64Passport').click();
  await desk.locator('#ops64Select').selectOption('qemu/101');
  await desk.locator('#ops64Body').filter({hasText:'RAM limit'}).waitFor();
  await englishText(desk,'guest details');
  await desk.locator('#ops64Journal').click();
  await desk.locator('#ops64Read').click();
  await desk.locator('#ops64Body').filter({hasText:'No verified tasks'}).waitFor();
  await englishText(desk,'task log');
  await desk.locator('#ops64Copies').click();
  await englishText(desk,'backup evidence');
  await desk.locator('#ops64Network').click();
  await desk.locator('#ops65Detail select').selectOption({index:1});
  await desk.getByRole('button',{name:'Read selected guest network'}).click();
  await desk.locator('#ops65Detail').filter({hasText:'vmbr0'}).waitFor();
  await englishText(desk,'network map');
  await desk.locator('#ops64Finder').click();
  await desk.getByRole('searchbox',{name:'Search guests and storage'}).fill('demo-web');
  await desk.locator('.orbit65-star').first().click();
  await desk.locator('.orbit65-star[aria-pressed=true]').first().waitFor();
  await englishText(desk,'search and favorites');
  await desk.locator('#ops64 summary').click();

  // Two-phase power flow on a fake stopped guest. A wrong ID may never issue a POST.
  await desk.locator('button[title="Start 102"]').click();
  await desk.getByRole('button',{name:'Check',exact:true}).click();
  const confirmation=desk.locator('dialog[open]');
  await confirmation.locator('input[name=check]').fill('101');
  await confirmation.getByRole('button',{name:'Start',exact:true}).click();
  await confirmation.locator('#err').filter({hasText:'No request sent.'}).waitFor();
  await englishText(desk,'power safeguards');
  assert.equal(await page.evaluate(()=>window.OrbitLanguage.switchLanguage()),false);
  await confirmation.getByRole('button',{name:'Cancel'}).click();

  const nav=width===390?desk.locator('#orb-mobile-pages'):native.locator('#orb-nav');
  await nav.locator('[data-mode="2"]').click();
  await desk.locator('.sd64-card').first().click();
  await desk.getByText('Allowed content types',{exact:true}).waitFor();
  await englishText(desk,'storage');
  await desk.locator('.sd64-back').click();
  await desk.locator('#wbBackup summary').click();
  await desk.locator('#wbRead').click();
  await desk.locator('#wbRows').filter({hasText:'No verified records'}).waitFor();
  await englishText(desk,'backup history');
  await nav.locator('[data-mode="1"]').click();
  await desk.locator('.plotTabs .seg button').nth(2).click();
  await desk.locator('#tele .orb-chart').first().waitFor();
  await desk.locator('[data-series="root"] .orb-chart').waitFor();
  await checkSeries(desk,{load:'rgb(23, 102, 204)',ram:'rgb(117, 72, 200)',network:'rgb(8, 121, 110)',root:'rgb(168, 91, 16)'});
  if(width===1280&&process.env.ORBIT_SMOKE_SCREENSHOT==='1'){
    await native.locator('#orb-note').waitFor({state:'hidden'});
    await screenshot('monitor-en');
  }
  await desk.locator('#load64 summary').click();
  await englishText(desk,'node charts');
  await desk.locator('.plotTabs .switches button').nth(1).click();
  await switchTo(desk,'ru');
  await desk.getByRole('heading',{name:'Мониторинг',exact:true}).waitFor();
  assert.equal(await desk.locator('.plotTabs .seg button').nth(2).getAttribute('aria-pressed'),'true');
  assert.equal(await desk.locator('.plotTabs .switches button').nth(1).getAttribute('aria-pressed'),'true');
  await switchTo(desk,'en');
  await desk.locator('.plotTabs .switches button').nth(7).click();
  await desk.getByRole('combobox',{name:'Guest',exact:true}).selectOption('101');
  await desk.locator('#tele .orb-chart').first().waitFor();
  await desk.locator('[data-series="guest-net"] .orb-chart').waitFor();
  await checkSeries(desk,{'guest-cpu':'rgb(23, 102, 204)','guest-ram':'rgb(117, 72, 200)','guest-disk':'rgb(168, 91, 16)','guest-net':'rgb(8, 121, 110)'});
  await englishText(desk,'guest charts');
  await page.reload({waitUntil:'domcontentloaded'});
  await desk.getByRole('heading',{name:'Overview',exact:true}).waitFor();
  await desk.getByText('demo-web',{exact:true}).first().waitFor();
  assert.equal(await desk.locator('.search input').inputValue(),'');
  await desk.locator('#orb-driver-center').click();
  await desk.getByText('demo-driver',{exact:true}).waitFor();
  await native.locator('body').evaluate(()=>{window.Proxmox.Utils.authOK=()=>false});
  await page.getByText('Use the Proxmox form to sign in.',{exact:true}).waitFor();
  await native.locator('iframe.ob-desk').waitFor({state:'detached'});
  assert.equal(await native.locator('.sh-frame').count(),0);
  assert.deepEqual(await page.evaluate(()=>Object.keys(localStorage)),[languageKey]);
  await page.locator('#orbit-language').click();
  await page.getByText('Для входа используйте форму Proxmox.',{exact:true}).waitFor();
}

async function edgeCases(browser){
  const guestName='Обзор <img src=x>';
  await synthetic(browser,390,{guestName},async({page,native,desk})=>{
    await page.locator('body.ready').waitFor();
    await desk.locator('#items').getByText(guestName,{exact:true}).waitFor();
    await desk.locator('.search input').fill(guestName);
    await switchTo(desk,'en');
    await desk.locator('#items').getByText(guestName,{exact:true}).waitFor();
    assert.equal(await desk.locator('#items img').count(),0);
    assert.equal(await desk.locator('.search input').inputValue(),guestName);
    assert.equal(await native.locator('#native-edit').inputValue(),'Kept by Proxmox');
    assert.equal(await page.evaluate(()=>sessionStorage.length),0);
    assert.equal(await page.evaluate(()=>document.cookie),'');
    assert.doesNotMatch(await page.evaluate(()=>JSON.stringify(localStorage)),/img|Обзор/);
  });
  await synthetic(browser,1280,{inventoryError:401},async({page,native,desk,count,settings})=>{
    // A native client may still claim authentication after repeated HTTP 401s.
    await desk.locator('#warning').filter({hasText:'Проверяю сеанс'}).waitFor();
    await desk.locator('#warning button').click();
    await native.locator('iframe.ob-desk').waitFor({state:'detached'});
    await page.locator('#message').filter({hasText:'Сеанс Proxmox истёк'}).waitFor({timeout:3000});
    await page.locator('#orbit-language').click();
    await page.locator('#message').filter({hasText:'Proxmox session expired'}).waitFor();
    await native.locator('body').evaluate(()=>window.OrbitVE.refreshSession());
    assert.equal(count('/api2/json/cluster/resources'),2);
    assert.equal(await native.locator('iframe.ob-desk').count(),0);
    await native.locator('body').evaluate(()=>{window.Proxmox.UserName=''});
    await page.locator('#message').filter({hasText:'Use the Proxmox form'}).waitFor();
    settings.inventoryError=0;
    await native.locator('body').evaluate(()=>{window.Proxmox.UserName='demo@pve'});
    await desk.getByText('demo-web',{exact:true}).first().waitFor();
  });
  await synthetic(browser,390,{node:'',init:()=>{
    localStorage.setItem('orbit.web.public.language.v1','en-invalid');
    localStorage.setItem('orbit.web.public.settings.v1','{"node":"../malformed","interval":5}');
  }},async({page,native,desk,count})=>{
    const nodes=page.locator('#cluster-node');
    await nodes.waitFor();
    assert.equal(await nodes.locator('option').count(),3,'invalid node excluded');
    assert.equal(await count('/api2/json/cluster/resources'),0);
    await page.locator('#orbit-language').click();
    assert.equal(await nodes.locator('option').first().innerText(),'Select a node…');
    await nodes.selectOption('pve');
    await desk.getByText('demo-web',{exact:true}).first().waitFor();
    await desk.locator('.search input').fill('stay with original account');
    await native.locator('body').evaluate(()=>{window.Proxmox.UserName='other@pve'});
    await page.waitForFunction(()=>document.querySelector('#workspace').contentDocument
      .querySelector('.ob-desk')?.contentWindow?.orbitLanguageState?.()?.mode===0);
    await desk.getByRole('heading',{name:'Overview',exact:true}).waitFor();
    await desk.getByText('demo-web',{exact:true}).first().waitFor();
    assert.equal(await desk.locator('.search input').inputValue(),'');
    assert.equal(await native.locator('.ob-desk').count(),1);
  });
  await synthetic(browser,1280,{shell:true,init:()=>{
    Object.defineProperty(window,'localStorage',{get(){throw new Error('test storage blocked')}});
  }},async({page,native,desk,count})=>{
    await page.locator('body.ready').waitFor();
    await native.locator('#orb-shell').click();
    const terminal=native.frameLocator('iframe.sh-frame');
    await terminal.getByText('Native test terminal').waitFor();
    await native.locator('#sh-hide').click();
    await switchTo(desk,'en');
    await native.locator('#orb-note').filter({hasText:'Could not save your language'}).waitFor();
    assert.equal(await native.locator('.sh-frame').count(),1);
    assert.equal(await terminal.locator('html').getAttribute('lang'),'de');
    assert.equal(await native.locator('#sh-restart').getAttribute('title'),'Reconnect to node');
    assert.equal(count('/'),2,'shell and native frame each loaded once');
    await page.reload();
    await desk.getByRole('heading',{name:'Обзор',exact:true}).waitFor();
  });
  for(const entry of [origin+'/index.html','http://orbit-smoke.invalid/pve2/js/orbit-public.html']){
    await synthetic(browser,390,{entry},async({page,requests})=>{
      await page.locator('#orbit-language').click();
      await page.getByText(/Open Orbit directly over HTTPS/).waitFor();
      assert.equal(requests.length,1);
    });
  }
}

(async()=>{
  const browser=await launch();
  try{
    for(const width of [390,1280]){
      await synthetic(browser,width,{},russian);
      console.log('PASS '+width+'px RU · native switch, palette, drivers, monitor, settings, logout');
      await synthetic(browser,width,{authenticated:false,powerCheck:true},languageFlow);
      console.log('PASS '+width+'px EN/RU · login, language, all pages, dialogs, guards, logout');
    }
    await edgeCases(browser);
    console.log('PASS escaping, repeated 401s, re-login, node discovery, blocked storage, shell continuity and wrapper isolation');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
