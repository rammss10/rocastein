const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const repo = path.resolve(__dirname, '../..');
const catalog = JSON.parse(readFileSync(path.join(repo, 'latest-universal.json')));
const zip = path.join(repo, catalog.file);
const readPackage = name => execFileSync('unzip', ['-p', zip, 'guia_rocabado_chrome/' + name], {encoding: 'utf8'});
const ctx = vm.createContext({});
vm.runInContext(readPackage('sync-core.js'), ctx);
const C = ctx.RocaSyncCore;
const refs = (from, n) => Array.from({length: n}, (_, i) => ({n: from + i}));

test('con 60 referencias en Drive, una nueva desplaza a la más antigua en vez de bloquear', () => {
  const merged = C.mergeArchive(refs(0, 60), [{n: 100}]);
  assert.equal(merged.length, 60);
  assert.equal(merged[0].n, 1);
  assert.equal(merged.at(-1).n, 100);
  assert.equal(C.sameBank(merged, refs(0, 60)), false, 'el archivo lleno cambia y debe subirse');
});

test('sin referencias nuevas no se reescribe el archivo de Drive', () => {
  const old = refs(0, 60);
  assert.equal(C.sameBank(C.mergeArchive(old, old.slice(-6)), old), true);
});

test('solo los cortes temporales conservan las referencias compartidas', () => {
  assert.equal(C.transient(vm.runInContext("new TypeError('Failed to fetch')", ctx)), true);
  for (const code of [429, 500, 503]) assert.equal(C.transient({code}), true);
  for (const code of [401, 403, 404]) assert.equal(C.transient({code}), false);
  assert.equal(C.transient(Error('Cambió la propiedad o los permisos del archivo.')), false);
});

test('sync-bg sube el archivo cuando cambia el contenido y protege las referencias en cortes', () => {
  const bg = readPackage('sync-bg.js');
  assert.match(bg, /if\(!C\.sameBank\(archive,previous\)\)/);
  assert.match(bg, /C\.transient\(e\)&&Array\.isArray\(await get\(REMOTE\)\)/);
});
