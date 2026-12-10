const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const repo = path.resolve(__dirname, '../..');
const catalog = JSON.parse(readFileSync(path.join(repo, 'latest-universal.json')));
const zip = path.join(repo, catalog.file);
const readPackage = name => execFileSync('unzip', ['-p', zip, 'guia_rocabado_chrome/' + name], {encoding: 'utf8'});
const panel = readPackage('importador/panel.js');
const page = readPackage('importador-webceph.js');

test('el ZIP publicado coincide con el catálogo y el manifiesto', () => {
  assert.equal(createHash('sha256').update(readFileSync(zip)).digest('hex'), catalog.sha256);
  assert.equal(JSON.parse(readPackage('manifest.json')).version, catalog.version);
});

test('el menú y el importador muestran la versión instalada según Chrome', () => {
  for (const [file, script] of [
    ['popup.html', 'version-label.js'],
    ['importador/panel.html', '../version-label.js'],
  ]) {
    const html = readPackage(file);
    assert.match(html, /<span id="rocaVersion"><\/span>/);
    assert(html.includes('<script src="' + script + '"></script>'));
    assert.doesNotMatch(html, /ROCASTEIN[^<]*\bv?\d+\.\d+\.\d+/);
    const source = readPackage(path.posix.normalize(path.posix.join(path.posix.dirname(file), script)));
    for (const version of [catalog.version, '9.9.9.9']) {
      const label = {};
      vm.runInNewContext(source, {
        document: {getElementById: id => {
          assert.equal(id, 'rocaVersion');
          return label;
        }},
        chrome: {runtime: {getManifest: () => ({version})}},
      });
      assert.equal(label.textContent, 'v' + version);
    }
  }
});

const origin = 'https://webceph.com';
const list = origin + '/es/records/';
const root = list + 'patient-a/';
const target = root + '2026-04-21/digitization/';
const wrong = list + 'patient-b/2026-04-21/digitization/';
const request = {id: 'TST-001', first: 'Ana', last: 'Ejemplo',
  birth: '2000-01-01', exam: '2026-04-21', gender: 'Femenino', race: 'Test'};

test('Digitalización verifica la imagen del paciente y fecha correctos', () => {
  let location, image, openModal = false;
  const visited = [];
  const node = () => ({
    isConnected: true, getClientRects: () => [1], closest: () => null,
    parentElement: null, complete: true, naturalWidth: 300,
  });
  function setURL(url) {
    location = new URL(url);
    location.assign = newUrl => visited.push(newUrl);
    context.location = location;
  }
  const context = vm.createContext({
    URL, request, target, wrong,
    document: {
      readyState: 'complete',
      querySelector: () => image,
      querySelectorAll: selector => selector.includes('.modal') && openModal ? [node()] : [],
    },
    getComputedStyle: () => ({display: 'block', visibility: 'visible', opacity: '1'}),
    setTimeout: fn => fn(),
    chrome: {runtime: {onMessage: {addListener() {}}}},
  });
  setURL(list);
  const expose = 'globalThis.test={uploaded,openVerification};';
  vm.runInContext(page.replace(/\}\)\(\);\s*$/, expose + '})();'), context);
  const run = code => vm.runInContext(code, context).stage;

  assert.equal(run('test.uploaded(request,target)'), 'waiting');
  assert.equal(run('test.openVerification(request,target)'), 'opening');
  assert.deepEqual(visited, [target]);
  setURL(wrong);
  image = node();
  assert.equal(run('test.uploaded(request,target)'), 'waiting');
  assert.equal(run('test.openVerification(request,target)'), 'unrelated');
  setURL(root + '2026-04-22/analysis/');
  assert.equal(run('test.openVerification(request,target)'), 'unrelated');
  setURL(target.slice(0,-1));
  assert.equal(run('test.uploaded(request,target)'), 'image');
  assert.equal(run('test.uploaded(request)'), 'waiting');
  image.complete = false;
  assert.equal(run('test.uploaded(request,target)'), 'waiting');
  assert.equal(run('test.openVerification(request,target)'), 'waiting');
  setURL(list);
  openModal = true;
  assert.equal(run('test.openVerification(request,target)'), 'waiting');
  assert.throws(() => run("test.openVerification(request,'https://example.net/es/records/patient-a/2026-04-21/digitization/')"), /no corresponde/);
  assert.equal(visited.length, 1);
});

async function register({hasImage = true, failure = ''} = {}) {
  let clock = 0;
  let url = list;
  const calls = [], fields = new Map(), data = new Map();
  const row = {...request, file: {name: 'test.png',size:10,type:'image/png'}, hash: 'fake-hash',
    state:'Pendiente', flags:[]};
  function getNode(id) {
    if (!fields.has(id)) fields.set(id, {value: '', add() {}, replaceChildren() {}, scrollIntoView() {}});
    return fields.get(id);
  }
  class FileReader {
    readAsDataURL() { this.result = 'data:image/png;base64,ZmFrZQ=='; this.onload(); }
  }
  class TestDate extends Date { static now() { return clock; } }
  const context = vm.createContext({
    row, Date:TestDate, URL, URLSearchParams, FileReader,
    document: {getElementById: getNode, querySelectorAll: () => []},
    localStorage: {
      getItem: key => data.get(key),
      setItem(key,value) {
        if(failure==='storage'&&key==='roca-import-checkpoints-v1')throw Error('Storage full');
        data.set(key,value);
      },
    },
    setTimeout(fn,ms) { clock += ms; fn(); }, clearTimeout() {},
    RocaParser: {normalize: x => String(x).toLowerCase().trim(), validISO: () => true, age: () => 26},
    Option: function(){},
    chrome: {
      tabs: {
        get: async () => ({url,status:'complete'}),
        onRemoved: {addListener() {}},
        sendMessage: async (id, {kind,target:bound,destination,...rest}) => {
          calls.push(kind);
          if(kind==='resumeCheck') return {ok:true,stage:'list'};
          if(kind==='fill') return {ok:true,stage:failure==='id-conflict'?'id-conflict':'consent',message:'Formulario comprobado'};
          if(kind==='create') {
            assert.equal(rest.authorization,true);
            if(failure==='create-timeout')throw Error('The message port closed before a response was received.');
            url=root;
            return {ok:true,stage:'submitted'};
          }
          if(kind==='locate') return {ok:true,stage:'patient'};
          if(kind==='record') {
            if(failure==='record-timeout')throw Error('The message port closed before a response was received.');
            return {ok:true,stage:'submitted'};
          }
          if(kind==='recordStatus')return {ok:true,stage:'record'};
          if(kind==='confirmationTarget') return {ok:true,stage:'target',url:target};
          if(kind==='upload') {
            url = list;
            if(failure==='upload-response')throw Error('The message port closed before a response was received.');
            return {ok:true,stage:'uploaded-request'};
          }
          if(kind==='verify') {
            assert.equal(bound,target);
            return {ok:true,stage:hasImage&&url===target?'image':'waiting'};
          }
          if(kind==='openVerification') {
            assert.equal(bound,target);
            if(url!==target){url=target;return {ok:true,stage:'opening'};}
            return {ok:true,stage:'waiting'};
          }
          if(kind==='navigateList') { url = rest.url; return {ok:true,stage:'opening'}; }
          if(kind==='ping') return {ok:true,stage:'list'};
          throw Error('Unexpected ' + kind);
        },
      },
    },
  });
  URL.createObjectURL = () => 'blob:fake';
  URL.revokeObjectURL = () => {};
  vm.runInContext(panel + '\nrows=[row];workTabId=7;show(0);', context);
  await getNode('register').onclick();
  return {calls, row, url, getNode, phase: JSON.parse(data.get('roca-import-checkpoints-v1')||'{}')[row.hash]?.phase};
}

const writeCalls = calls => calls.filter(call => ['create','record','upload'].includes(call));

test('crea paciente, registro y carga una vez aunque WebCeph vuelva a la lista', async () => {
  const result=await register();
  assert.deepEqual(writeCalls(result.calls), ['create','record','upload']);
  assert(result.calls.includes('openVerification'));
  assert.equal(result.phase,'complete');
  assert.equal(result.row.state,'Carga detectada');
  assert.equal(result.url,list);
});

test('una respuesta interrumpida tras enviar la imagen se resuelve consultando el registro', async () => {
  const result=await register({failure:'upload-response'});
  assert.deepEqual(writeCalls(result.calls), ['create','record','upload']);
  assert.equal(result.phase,'complete');
});

test('si la imagen no aparece, conserva el estado pendiente de comprobación', async () => {
  const result=await register({hasImage:false});
  assert.deepEqual(writeCalls(result.calls), ['create','record','upload']);
  assert.equal(result.phase,'uploadSubmitted');
  assert.equal(result.row.state,'Revisar envío anterior');
  assert.equal(result.getNode('register').disabled,true);
  assert.match(result.getNode('message').textContent,/Verificar solo esta ficha/);
});

test('con un ID ocupado el formulario bloquea las escrituras siguientes', async () => {
  const result=await register({failure:'id-conflict'});
  assert.deepEqual(writeCalls(result.calls), []);
  assert.equal(result.row.state,'Revisar coincidencia');
});

test('si falla el almacenamiento local, se detiene antes de crear al paciente', async () => {
  const result=await register({failure:'storage'});
  assert.deepEqual(writeCalls(result.calls), []);
  assert.equal(result.phase,undefined);
  assert.match(result.getNode('message').textContent,/conservar el avance local/);
});

test('si se pierde la respuesta al crear al paciente, no se inicia una carga', async () => {
  const result=await register({failure:'create-timeout'});
  assert.deepEqual(writeCalls(result.calls), ['create']);
  assert.equal(result.phase,'patientSubmitted');
  assert.equal(result.getNode('register').disabled,true);
});
