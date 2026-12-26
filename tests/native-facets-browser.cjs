'use strict';
// Exercise the real compiled wrapper and its in-memory guest filters. The
// shared fixture intercepts all HTTP/WebSockets and rejects non-local reads.
const assert=require('node:assert/strict');
const {launch,synthetic}=require('./pve-browser.cjs');
async function run(){
 const browser=await launch();
 try{
  for(const [width,lang] of [[390,'ru'],[1280,'en']]){
   const init=lang==='en'?()=>localStorage.setItem('orbit.web.public.language.v1','en'):undefined;
   await synthetic(browser,width,{init},async({desk,page,data,settings,requests,native})=>{
    const ru=lang==='ru';
    const node=desk.getByRole('combobox',{name:ru?'Фильтр по узлу':'Filter by node',exact:true});
    const tag=desk.getByRole('combobox',{name:ru?'Фильтр по тегу':'Filter by tag',exact:true});
    const reset=desk.getByRole('button',{name:ru?'Сбросить фильтры':'Reset filters',exact:true});
    const summary=desk.locator('#guest-results');
    const rows=desk.locator('#items tbody tr');
    const refresh=async()=>{
     const updated=page.waitForResponse(r=>r.url().endsWith('/cluster/resources'));
     await desk.locator('header .line button').first().click();await updated;
    };
    await desk.locator('#items').getByText('demo-web',{exact:true}).waitFor();
    await node.waitFor();await tag.waitFor();
    data[1].tags='prod-web;dash';data[2].tags='prod';data[2].node='test-west';
    await refresh();
    await node.locator('option[value="=test-west"]').waitFor({state:'attached'});
    const reads=requests.filter(u=>u.pathname!=='/api2/json/cluster/resources').length;
    await tag.selectOption('=prod');
    assert.equal(await rows.count(),1);
    assert.match(await rows.innerText(),/demo-worker/);
    await node.selectOption('=pve');
    await summary.filter({hasText:ru?'Нет совпадений':'No matching guests'}).waitFor();
    assert.equal(await rows.count(),0);
    await node.focus();await node.press('Tab');
    assert.equal(await tag.evaluate(e=>document.activeElement===e),true,'keyboard can reach tag filter');
    await tag.selectOption('-');
    assert.equal(await rows.count(),1);
    assert.match(await rows.innerText(),/demo-db/);
    await desk.locator('.search input').fill('not-in-fixture');
    await reset.click();
    assert.equal(await desk.locator('.search input').inputValue(),'');
    assert.equal(await rows.count(),3);
    await desk.locator('[data-state61="running"]').click();
    await desk.locator('#filters button').nth(1).click();
    await tag.selectOption('=prod');
    await summary.filter({hasText:ru?'Нет совпадений':'No matching guests'}).waitFor();
    await reset.click();
    assert.equal(await rows.count(),3);
    assert.equal(await desk.locator('[data-state61="all"]').getAttribute('aria-pressed'),'true');
    assert.equal(requests.filter(u=>u.pathname!=='/api2/json/cluster/resources').length,reads,'filters request no guest details');
    const box=await desk.locator('#guest-facets').evaluate(el=>({right:el.getBoundingClientRect().right,width:innerWidth,over:document.documentElement.scrollWidth-innerWidth}));
    assert.ok(box.right<=box.width+1&&box.over===0,'no mobile overflow '+JSON.stringify(box));
    await node.selectOption('=test-west');await tag.selectOption('=prod');
    await node.focus();
    await refresh();
    assert.equal(await node.evaluate(e=>document.activeElement===e),false,'header button received focus');
    await node.focus();await desk.locator('body').evaluate(()=>paint());
    assert.equal(await node.evaluate(e=>document.activeElement===e),true,'painting does not replace focused controls');
    data.splice(2,1);await refresh();
    await node.locator('option[value="!"]').waitFor({state:'attached'});
    assert.equal(await rows.count(),0,'disappearing selection does not widen results');
    assert.doesNotMatch(await node.textContent(),/test-west/);
    assert.doesNotMatch(await tag.textContent(),/prod(?!-web)/);
    assert.doesNotMatch(await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage])),/test-west|prod/);
    await reset.click();
    await node.selectOption('=pve');await tag.selectOption('=prod-web');
    assert.equal(await rows.count(),1);
    // Exact choices are anonymized on denial. A subsequent nonempty 200
    // response in the SAME frame must not silently restore a wildcard scope.
    settings.inventoryError=403;await refresh();
    await summary.filter({hasText:ru?'Список гостей недоступен':'Guest list unavailable'}).waitFor();
    assert.equal(await node.inputValue(),'!');
    assert.equal(await tag.inputValue(),'!');
    assert.doesNotMatch(await node.textContent(),/pve/);
    assert.doesNotMatch(await tag.textContent(),/prod-web/);
    settings.inventoryError=0;await refresh();
    await summary.filter({hasText:ru?'Нет совпадений':'No matching guests'}).waitFor();
    assert.equal(await node.inputValue(),'!');
    assert.equal(await tag.inputValue(),'!');
    assert.equal(await rows.count(),0);
    await reset.click();
    assert.equal(await rows.count(),2);

    await tag.selectOption('-');
    settings.inventoryError=403;await refresh();
    await summary.filter({hasText:ru?'Список гостей недоступен':'Guest list unavailable'}).waitFor();
    assert.equal(await tag.inputValue(),'-');
    settings.inventoryError=0;await refresh();
    await summary.filter({hasText:ru?'1 из 2':'1 of 2'}).waitFor();
    assert.equal(await rows.count(),1);
    assert.match(await rows.innerText(),/demo-db/);

    // A genuine account change tears down the old desk, unlike a transient ACL denial.
    await node.selectOption('=pve');
    await native.locator('body').evaluate(()=>{window.Proxmox.UserName='second@pve'});
    await summary.filter({hasText:ru?'2 из 2':'2 of 2'}).waitFor();
    assert.equal(await node.inputValue(),'');
    assert.equal(await tag.inputValue(),'');
    data.splice(0,data.length);await refresh();
    await summary.filter({hasText:ru?'Нет видимых гостей':'No visible guests'}).waitFor();
    assert.doesNotMatch(await desk.locator('#items').textContent(),ru?/Нет доступных машин по выбранному фильтру/:/No guests match the selected filters/);
   });
   console.log('PASS '+width+'px '+lang+' · exact guest facets, keyboard, reset, disappearing choices and ACL denial');
  }
 }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
