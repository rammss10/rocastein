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

function engine() {
  const ctx = {module: undefined};
  ctx.globalThis = ctx;
  vm.runInNewContext(readPackage('roc-visual-engine.js'), ctx);
  return ctx.RocaVisualEngine;
}

// Flat images give no visual match, so every proposal is geometric: the chain decides.
const flat = (w, h) => ({w, h, g: new Float32Array(w * h).fill(120)});
const anchors = {S: [400, 300], Na: [630, 300], Po: [300, 330], Ba: [330, 420], Or: [590, 340], PNS: [460, 440], Me: [600, 700], Co: [340, 370], Xi: [420, 520]};
const rocabado = {Occ_McG: [260, 430], Od_Apice: [300, 450], Od_AntInf: [310, 510], C1_Sup: [270, 470], C1_Inf: [270, 500], C2_Espin: [250, 540], C3: [300, 580], H: [430, 640], RGn: [590, 690]};
const shift = (pts, dx, dy) => Object.fromEntries(Object.entries(pts).map(([k, p]) => [k, [p[0] + dx, p[1] + dy]]));

test('Rocabado: un punto anatómicamente imposible se descarta por la cadena cervical', () => {
  const E = engine();
  const im = flat(1000, 900);
  // Two references slightly noisy, one with exact Steiner fit but EP2 marked on Gonion.
  const good1 = {im, points: {...shift(anchors, 3, -2), ...shift(rocabado, 3, -2)}};
  const good2 = {im, points: {...shift(anchors, -2, 3), ...shift(rocabado, -2, 3)}};
  const wrong = {im, points: {...anchors, ...rocabado, Od_AntInf: [450, 620]}};
  const out = E.propose([wrong, good1, good2], im, anchors);
  const p = out.points.find(q => q.name === 'Od_AntInf');
  assert.ok(Math.hypot(p.x - 310, p.y - 510) < 15, `EP2 quedó en ${p.x},${p.y}`);
  assert.equal(p.ok, false);
  assert.equal(out.points.length, 9);
  assert.deepEqual(JSON.parse(JSON.stringify(out.points.map(q => q.name))), JSON.parse(JSON.stringify(E.keys)));
});

test('Rocabado: se usan como máximo las 10 referencias más compatibles', () => {
  const E = engine();
  const im = flat(1000, 900);
  const refs = Array.from({length: 14}, (_, i) => ({im, points: {...shift(anchors, i % 3, -(i % 2)), ...rocabado}}));
  assert.equal(E.propose(refs, im, anchors).references, 10);
});

test('Rocabado: aprende sola al guardar sólo tras la primera autorización', () => {
  const preview = readPackage('roc-visual-preview.js'), content = readPackage('content.js'), sync = readPackage('sync-bg.js');
  assert.match(preview, /LOCAL_MAX=30/);
  assert.match(preview, /async function autoLearn\(check\)\{if\(!\(await chrome\.storage\.local\.get\(AUTO\)\)\[AUTO\]\)return false/);
  assert.match(preview, /if\(!opts\.silent&&!confirm\('¿Revisaste/);
  assert.match(preview, /remove\(\[STORE,BANK,AUTO\]\)/);
  assert.match(content, /RocaAutoGuide\.autoLearn\([\s\S]*?\r?\n\s*if\(location\.href!==start\)return;\r?\n\s*setFlow\('Guardado confirmado\. Abriendo Análisis…'\)/);
  // Drive sync still uploads only the newest six.
  assert.match(sync, /\.slice\(-6\),R,6\)/);
});
