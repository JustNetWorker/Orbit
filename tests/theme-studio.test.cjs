'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const studio=require('../src/theme-studio.js');
const {fresh,validate,parse,load,css,foreground,KEY,MAX_JSON}=studio;
test('round trip independent light and dark palettes',()=>{
  const p=fresh(); p.light.accent='#ff0044'; p.dark.accent='#000abc';
  const n=parse(JSON.stringify(p));
  assert.equal(n.light.accent,'#FF0044');
  assert.equal(n.dark.accent,'#000ABC');
  assert.notEqual(fresh().light.accent,n.light.accent);
  assert.notStrictEqual(n.light,p.light);
});
test('rejects unknown, missing, non-string, injected or short colors',()=>{
  for(const change of [
    p=>p.light.extra='#000000', p=>delete p.dark.surface,
    p=>p.light.accent='red',p=>p.light.accent='#abc',
    p=>p.light.accent='#000000; color:red',p=>p.light.accent=123,
    p=>p.version=2,p=>p.dark=[],
    p=>Object.defineProperty(p.light,'__proto__',{value:{},enumerable:true}),
    p=>p.light.accent='#001122\n'
  ]){const p=fresh(); change(p);assert.throws(()=>validate(p));}
});
test('bounded input checked before parse',()=>{
  assert.throws(()=>parse(' '.repeat(MAX_JSON+1)),/4096/);
  assert.throws(()=>parse('not json'));
  assert.throws(()=>parse('null'));
});
test('storage safely returns defaults on missing, inaccessible or invalid values',()=>{
  assert.deepEqual(load({getItem:()=>null}),fresh());
  assert.deepEqual(load({getItem(){throw Error('disabled')}}),fresh());
  assert.deepEqual(load({getItem:()=>'{broken'}),fresh());
  const p=fresh();p.light.accent='#123456';
  assert.equal(load({getItem:k=>(assert.equal(k,KEY),JSON.stringify(p))}).light.accent,'#123456');
});
test('desk and parent styles scope palette properties and shell to Orbit only',()=>{
  const p=fresh();p.dark.surface='#010203';p.light.graph1='#ABCDEF';
  const d=css(p,'desk'),s=css(p,'parent');
  assert.match(d,/body\.dark\{[^}]*--surface:#010203;/);
  assert.match(d,/body:not\(\.dark\)\{[^}]*--ots-graph1:#ABCDEF;/);
  assert.match(d,/stroke:var\(--ots-graph1\)!important/);
  assert.match(s,/html\.orb\.orb-dark\{[^}]*--ob-pane:#010203;/);
  for(const rule of s.trim().split('\n').filter(Boolean))
    assert.ok(rule.startsWith('html.orb'),rule.slice(0,100));
});
test('contrast chooses black or white on accent and danger',()=>{
  assert.equal(foreground('#000000'),'#FFFFFF');
  assert.equal(foreground('#FFFFFF'),'#000000');
  assert.equal(foreground('#FFFF00'),'#000000');
  assert.equal(foreground('#0000FF'),'#FFFFFF');
});

test('v1 graph colors map to semantic metrics in both themes without changing saved values',()=>{
 const p=fresh();
 for(const [i,n] of ['cpu','ram','disk','net','gpu','other'].entries()){
  p.light['graph'+(i+1)]='#00000'+i; p.dark['graph'+(i+1)]='#ABCDE'+i;
  const d=css(p,'desk');
  assert.match(d,new RegExp('body:not\\(\\.dark\\)\\{[^}]*--metric-'+n+':#00000'+i+';'));
  assert.match(d,new RegExp('body\\.dark\\{[^}]*--metric-'+n+':#ABCDE'+i+';'));
 }
 assert.deepEqual(parse(JSON.stringify(p)),p);
});
