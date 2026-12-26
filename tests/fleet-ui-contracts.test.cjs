'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const web = name => fs.readFileSync(path.join(__dirname, '../fleet/orbitfleet/web', name), 'utf8');

test('managed VM and LXC name uses an HTML Unicode Sets pattern and matches the API', () => {
  const pattern = web('index.html').match(/<input\b[^>]*\bid="createName"[^>]*\bpattern="([^"]+)"/)[1];
  // HTML pattern is a full-string regex with the ECMAScript v flag, not u.
  const allowed = new RegExp('^(?:' + pattern + ')$', 'v');
  for (const prefix of ['', 'a', 'Z', '0', '-', 'я']) {
    for (const body of ['', 'a', '0', '-', '_', '.', ' ', 'гость', '🚀']) {
      for (const repeat of [0, 1, 2, 31, 62, 63, 64]) {
        const name = prefix + body.repeat(repeat);
        assert.equal(allowed.test(name), /^[A-Za-z][A-Za-z0-9-]{0,62}$/.test(name), JSON.stringify(name));
      }
    }
  }
});

test('read-only network and storage labels are distinct from native configuration actions', () => {
  const env = {window: {}};
  vm.runInNewContext(web('locale.js'), env);
  for (const [locale, network, storage] of [['en','Network','Storage'],['ru','Сеть','Хранилища']]) {
    const words = env.window.fleetWords[locale];
    assert.equal(words.network, network);
    assert.equal(words.storage, storage);
    assert.ok(words.nativeNetwork && words.nativeNetwork !== words.network);
    assert.ok(words.nativeStorage && words.nativeStorage !== words.storage);
  }
});
