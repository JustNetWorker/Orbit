'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {KEY, create} = require('../src/locale.js');

test('only the two supported Orbit language codes are ever used or stored', () => {
  for (const raw of [null, '', 'en-US', 'en\n', 'RU', 'ru', 'en', '<script>', '__proto__', ['en'], {}, 1]) {
    const values = new Map([[KEY, raw], ['PVELang', 'de'], ['orbit.web.public.settings.v1', 'untouched']]);
    const browser = {localStorage: {getItem: k => values.get(k), setItem: (k,v) => values.set(k,v)}};
    const locale = create(browser);
    const {tr} = locale;
    assert.equal(locale.value, raw === 'en' ? 'en' : 'ru');
    assert.equal(tr('Обзор','Overview'), raw === 'en' ? 'Overview' : 'Обзор');
    assert.equal(locale.toggle(), true);
    assert.equal(locale.value, raw === 'en' ? 'ru' : 'en');
    assert.equal(create(browser).value, locale.value);
    assert.equal(values.get('PVELang'), 'de');
    assert.equal(values.get('orbit.web.public.settings.v1'), 'untouched');
    assert.equal(values.size, 3);
    assert.throws(() => { locale.value = 'fr'; });
  }
});

test('blocked or read-only storage still allows a session-local switch', () => {
  for (const browser of [
    {get localStorage() { throw new Error('denied'); }},
    {localStorage: {getItem: () => 'ru', setItem: () => { throw new Error('full'); }}},
    {localStorage: {getItem: () => null, setItem: () => {}}}
  ]) {
    const locale = create(browser);
    assert.equal(locale.toggle(), false);
    assert.equal(locale.value, 'en');
    assert.equal(locale.tr('Узел', 'Node'), 'Node');
    assert.equal(locale.toggle(), false);
    assert.equal(locale.value, 'ru');
  }
});
