'use strict';
// Built-wrapper browser coverage; all traffic is intercepted by the same
// synthetic PVE fixture. No genuine hosts/credentials or write requests.
const assert=require('node:assert/strict');
const {launch,synthetic}=require('./pve-browser.cjs');
async function run(){
 const browser=await launch();
 try{
  for(const [width,lang] of [[390,'ru'],[1280,'en']]){
   const init=lang==='en'?()=>localStorage.setItem('orbit.web.public.language.v1','en'):undefined;
   await synthetic(browser,width,{init},async({desk,page,native,data,settings,requests})=>{
    const ru=lang==='ru',sheet=desk.locator('#guest-worksheet'),cards=sheet.locator('#worksheet-cards article'),
      pick=sheet.locator('#worksheet-pick'),note=sheet.locator('#worksheet-note'),all=sheet.locator('#worksheet-all');
    const refresh=async()=>{
     const updated=page.waitForResponse(r=>r.url().endsWith('/cluster/resources'));
     await desk.locator('header .line button').first().click();await updated;
    };
    const selected=n=>note.filter({hasText:ru?('Выбрано '+n+' из 3'):('Selected '+n+' of 3')}).waitFor();
    await desk.locator('#items').getByText('demo-web',{exact:true}).waitFor();
    await sheet.locator('summary').click();await selected(0);
    const reads=requests.filter(u=>u.pathname!=='/api2/json/cluster/resources').length;
    await pick.selectOption({index:1});
    await pick.focus();await pick.press('Tab');
    assert.equal(await sheet.locator('#worksheet-add').evaluate(e=>e===document.activeElement),true);
    await sheet.locator('#worksheet-add').click();await selected(1);
    await cards.first().getByRole('button').click();await selected(0);
    await all.click();await selected(3);
    assert.equal(await cards.count(),3);
    const text=await sheet.locator('#worksheet-cards').innerText();
    assert.match(text,/demo-web/);assert.match(text,/demo-worker/);assert.match(text,/demo-db/);
    assert.match(text,ru?/Снимок без подтверждённого ID/:/Snapshot without verified identity/);
    assert.equal(await pick.isDisabled(),true);
    // Refresh a verified guest without moving header focus; the same Remove
    // action must stay keyboard-focused even though its displayed allocation changes.
    const webRemove=cards.filter({hasText:'demo-web'}).getByRole('button');
    await webRemove.focus();data[1].maxcpu=4;
    await desk.locator('body').evaluate(()=>sync(true));
    assert.match(await cards.filter({hasText:'demo-web'}).innerText(),/4 vCPU/);
    assert.equal(await webRemove.evaluate(e=>document.activeElement===e),true,'poll preserves the selected guest remove focus');
    const brand=native.locator('#orb-brand');
    await brand.focus();data[1].maxcpu=5;
    await desk.locator('body').evaluate(()=>sync(true));
    assert.match(await cards.filter({hasText:'demo-web'}).innerText(),/5 vCPU/);
    assert.equal(await brand.evaluate(e=>document.activeElement===e),true,'a background worksheet repaint cannot steal parent toolbar focus');
    const geometry=await sheet.evaluate(e=>({right:e.getBoundingClientRect().right,width:innerWidth,overflow:document.documentElement.scrollWidth-innerWidth}));
    assert.ok(geometry.right<=geometry.width+1&&geometry.overflow===0,'worksheet fits '+JSON.stringify(geometry));
    assert.equal(requests.filter(u=>u.pathname!=='/api2/json/cluster/resources').length,reads,'no extra API calls');
    assert.doesNotMatch(await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage])),/demo-web|demo-worker|demo-db|12345677/);
    // The unverified selected snapshot cannot be rebound to a replacement on a refresh.
    data[3].name='new-occupant';await refresh();await selected(2);
    assert.doesNotMatch(await sheet.locator('#worksheet-cards').textContent(),/demo-db|new-occupant/);
    await desk.locator('.search input').fill('demo-web');await selected(1);
    await desk.locator('.search input').fill('');await selected(1);
    await all.click();await selected(3);
    settings.inventoryError=403;await refresh();
    await note.filter({hasText:ru?'Нужны свежие видимые гости':'Current visible guests required'}).waitFor();
    assert.equal(await cards.count(),0);
    assert.doesNotMatch(await pick.textContent(),/demo-web|demo-worker|new-occupant/);
    settings.inventoryError=0;await refresh();await selected(0);
    assert.equal(await cards.count(),0);
    await all.click();await selected(3);
    await sheet.locator('summary').click();
    await cards.first().waitFor({state:'detached'});
    assert.equal(await cards.count(),0);
    await sheet.locator('summary').click();await selected(0);
    await all.click();await selected(3);
    await native.locator('body').evaluate(()=>{window.Proxmox.UserName='second@pve'});
    // Wait for the replacement desk to have authenticated inventory.
    await page.waitForFunction(()=>document.querySelector('#workspace').contentDocument
      .querySelector('.ob-desk')?.contentDocument?.querySelector('#guest-worksheet')?.open===false);
    await sheet.locator('summary').click();await selected(0);
    assert.equal(await cards.count(),0);
   });
   console.log('PASS '+width+'px '+lang+' · local worksheet, frozen unverified comparison, filtering, 403, account change');
  }
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
