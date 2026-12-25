const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../src/settings.js');
test('valid host and interval round trip', () => {
 const prefs=S.sanitize({node:'pve-02',interval:10});
 assert.deepEqual(prefs,{node:'pve-02',interval:10});
 assert.equal(S.chooseNode(prefs,'other'),'pve-02');
 assert.equal(S.chooseNode({node:''},'pve-1'),'pve-1');
 assert.equal(S.chooseNode({node:''},null),null);
});
test('untrusted hosts never reach compiled paths', () => {
 for(const s of ['../foo',"'pve'",'pve/a','pve.local','x\ny','x'.repeat(65),'pve-','<script>','-pve',Object.create(null)]){
  assert.equal(S.sanitize({node:s,interval:-3}).node,'');
  assert.equal(S.chooseNode({node:s},null),null);
 }
 assert.equal(S.sanitize({node:'pve',interval:60}).interval,5);
});
