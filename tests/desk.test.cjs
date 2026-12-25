'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../src/desk.html'), 'utf8');
const script = source.split('<script>')[1].split('/* ORBIT_RELEASE_MODULES */')[0];

// Exercise the real desk functions in an isolated frame, up to (but excluding)
// the initial DOM render and polling. No browser, filesystem or network in the VM.
function desk(locale) {
  const parent = {
    location: new URL('https://orbit-desk.invalid/'),
    document: {},
    Proxmox: { UserName: 'demo@pve', Utils: { authOK: () => true } },
  };
  const dialog = { open: false };
  const document = {
    addEventListener() {},
    querySelector(selector) {
      if (selector === 'dialog' || (selector === 'dialog[open]' && dialog.open)) return dialog;
      return null;
    },
  };
  const frame = {
    ownerDocument: parent.document,
    isConnected: true,
    matches: selector => selector === 'iframe.ob-desk',
    hasAttribute: key => key === 'srcdoc',
  };
  const context = vm.createContext({
    parent, document, frameElement: frame, location: {href: 'about:srcdoc'},
    locale, tr: (ru, en) => locale === 'en' ? en : ru,
    matchMedia: () => ({matches: false}),
    URLSearchParams, addEventListener() {}, setInterval() {}, clearInterval() {},
  });
  vm.runInContext('window=globalThis; frameElement.contentWindow=window;', context);
  vm.runInContext(script.replaceAll('__ORBIT_NODE__', 'pve'), context);
  const evaluate = expression => vm.runInContext(expression, context);
  return {parent, dialog, frame, evaluate, context};
}

test('every desk label with Cyrillic text has an explicit English counterpart', () => {
  const untranslated = source.replace(/\btr\('([^']+)','([^']+)'\)/g, (_, ru, en) => {
    assert.doesNotMatch(en, /\p{Script=Cyrillic}/u, ru);
    assert.ok(ru.trim() && en.trim());
    return '';
  });
  assert.equal(untranslated.match(/.{0,30}\p{Script=Cyrillic}.{0,50}/u)?.[0], undefined);
});

for (const locale of ['ru', 'en']) {
  test(locale + ' guest identity checks, statuses and units keep their semantics', () => {
    const {evaluate} = desk(locale);
    const model = evaluate('orbit61');
    const guest = {
      type: 'qemu', id: 'qemu/101', vmid: 101, node: 'pve', name: 'Проект',
      rtime: 100, uid: 'aaaaaaaaaaaaaaaaaaaa', status: 'running',
    };
    const list = [guest, {...guest, vmid: 102, id: 'qemu/102', uid: null}];
    const ids = model.index(list, false);
    assert.equal(ids.get(guest), 'verified');
    assert.equal(ids.get(list[1]), 'unknown');
    assert.equal(model.index(list, true).get(guest), 'stale');
    assert.equal(model.index([...list, guest], false).get(guest), 'unknown');
    assert.match(model.hint(list, false, ids), locale === 'ru' ? /1 из 2/ : /1 of 2/);
    assert.equal(evaluate("statusHTML('online')"), locale === 'ru' ? 'В сети' : 'Online');
    assert.equal(evaluate("statusHTML('<b>')"), '&lt;b&gt;');
    assert.equal(evaluate('gb(1.5 * 2**30)'), locale === 'ru' ? '1,5 ГиБ' : '1.5 GiB');
    assert.equal(evaluate("unit(2500,'MHz')").endsWith(locale === 'ru' ? 'МГц' : 'MHz'), true);
    assert.match(evaluate('opsHealth64').guests(list)[0].title, /^Проект · VM 101$/);
    assert.equal(evaluate('guestPath')(guest), 'nodes/pve/qemu/101');
    assert.equal(evaluate('net65Model').path(guest), 'nodes/pve/qemu/101/config?current=1');
  });

  test(locale + ' journal diagnostics use task outcomes independent of translated text', () => {
    const {evaluate} = desk(locale);
    const start = 1_800_000_000;
    const task = {
      node: 'pve', type: 'vzdump', id: '101', status: 'failed (details omitted)',
      upid: 'UPID:pve:00000000:00000000:' + start.toString(16) + ':vzdump:101:demo@pve:',
      starttime: start, endtime: start + 10,
    };
    const journal = evaluate('opsJournal64').parse([task, task], start + 30);
    assert.equal(journal.duplicates, 1);
    assert.equal(journal.failures.length, 1);
    assert.equal(journal.archiveEvidence, 'not_checked');
    const result = evaluate('diag65').diagnostics({resources: [], journal}).at(-1);
    assert.equal(result.lines[0], journal.failures[0]);
    assert.match(result.lines[0], locale === 'ru' ? /ошибка задания/ : /task failed/);
    assert.doesNotMatch(result.lines[0], /details omitted|demo@pve|UPID/);
  });
}

test('language transfer excludes actions, sensitive data and invalid view options', () => {
  const {evaluate, dialog, context} = desk('en');
  const rawSearch = '"><img src=x>';
  context.query = rawSearch;
  evaluate("q=query;filter=2;status61='running';guestID=101;notice='temporary';");
  const state = context.orbitLanguageState();
  assert.ok(Object.isFrozen(state));
  assert.deepEqual(Object.keys(state).sort(), [
    'category','density','direction','filter','guestRange','hostRange','mode','orderKey','q','status61'
  ]);
  assert.equal(state.q, rawSearch);
  assert.doesNotMatch(evaluate('guestFilters()'), /<img/);
  const restore = evaluate('restoreView');
  for (const bad of [{mode: 9}, {q: 'a'.repeat(257)}, {orderKey: '__proto__'}, {category: -1},
    {hostRange: '1'}, {guestRange: 7}, {filter: 4}, {status61: 'constructor'}, {density: 'bad'}]) {
    assert.equal(restore(0, {...state, ...bad}), false);
  }
  dialog.open = true;
  assert.equal(context.orbitCanSwitchLanguage(), false);
  assert.equal(context.orbitLanguageState(), null);
  dialog.open = false;
  evaluate('pending=true');
  assert.equal(context.orbitCanSwitchLanguage(), false);
  assert.equal(context.orbitLanguageState(), null);
});

test('desk revocation blocks refresh and switching across sign-out or account changes', async () => {
  for (const change of ['logout', 'switch', 'detached']) {
    const {context, parent, frame, evaluate} = desk('en');
    assert.equal(context.orbitCanSwitchLanguage(), true);
    if (change === 'logout') parent.Proxmox.Utils.authOK = () => false;
    if (change === 'switch') parent.Proxmox.UserName = 'next@pve';
    if (change === 'detached') frame.isConnected = false;
    assert.equal(context.orbitCanSwitchLanguage(), false);
    parent.Proxmox.Utils.authOK = () => true;
    parent.Proxmox.UserName = 'demo@pve';
    frame.isConnected = true;
    assert.equal(context.orbitLanguageState(), null);
    await evaluate('sync(true)');
    await assert.rejects(evaluate("api('cluster/resources')"), /session or data changed/);
  }
});

test('fallback storage capacity bars use the disk metric rather than CPU',()=>{
 const {evaluate}=desk('en');
 const html=evaluate("orbit61.storage([{type:'storage',storage:'local',node:'pve',status:'available',disk:25,maxdisk:100}],false)");
 assert.match(html,/data-metric="disk"/);
 assert.match(html,/background:var\(--metric-disk\)/);
});
