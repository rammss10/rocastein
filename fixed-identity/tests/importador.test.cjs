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

async function register({
  hasImage = true, failure = '', previous = '', activeRecord = false,
  auditStage = 'record-empty-confirmed', auditHit = 'match', pagination = 'end',
  actions = ['register'], completed = false, followingRows = [],
} = {}) {
  let clock = 0;
  let url = activeRecord ? root : list;
  let afterAudit = false;
  const calls = [], fields = new Map(), data = new Map();
  const row = {...request, file: {webkitRelativePath:'Lote/test.png',name: 'test.png',size:10,type:'image/png'}, hash: 'fake-hash',
    previous, phase:completed?'complete':'',
    state:completed?'Carga detectada':previous?'Revisar envío anterior':'Pendiente', flags:[]};
  const sequence = followingRows.map((state,i)=>({...request,first:'Otra'+i,id:'TST-00'+(i+2),
    file:{name:'otra-'+i+'.png'},hash:'siguiente-'+i,state,flags:[],
    auditError:state==='Por verificar'?'Completa el nombre antes de registrar.':''}));
  if(previous)data.set('roca-import-checkpoints-v1', JSON.stringify({[row.hash]:{phase:previous,at:1}}));
  function getNode(id) {
    if (!fields.has(id)) fields.set(id, {value: '', add() {}, replaceChildren() {}, scrollIntoView() {}});
    return fields.get(id);
  }
  class FileReader {
    readAsDataURL() { this.result = 'data:image/png;base64,ZmFrZQ=='; this.onload(); }
  }
  class TestDate extends Date { static now() { return clock; } }
  const context = vm.createContext({
    row, sequence, Blob, crypto:require('node:crypto').webcrypto, Date:TestDate, URL, URLSearchParams, FileReader,
    document: {getElementById: getNode, querySelectorAll: q => q==='[data-gender]' ?
      ['Masculino','Femenino'].map(gender=>Object.assign(getNode(gender),{dataset:{gender}})):[]},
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
        query: async () => activeRecord ? [{id:8,url}] : [],
        update: async () => ({id:7}),
        onRemoved: {addListener() {}},
        sendMessage: async (id, {kind,target:bound,...rest}) => {
          calls.push(kind);
          if(kind==='resumeCheck') return {ok:true,stage:'list'};
          if(kind==='fill') return {ok:true,stage:failure==='id-conflict'?'id-conflict':'consent',message:'Formulario comprobado'};
          if(kind==='create') {
            assert.equal(rest.authorization,true);
            if(failure==='create-timeout')throw Error('The message port closed before a response was received.');
            url=root;
            return {ok:true,stage:'submitted'};
          }
          if(kind==='auditList')return {ok:true,stage:'list',token:'page-1',pagination,indexWords:['ana','existente'].map(w=>[...w].reduce((a,c)=>(31*a+c.charCodeAt(0))>>>0,0)),results:rest.items.map(()=>({
            id:request.id,stage:auditHit,
          })),occupiedIds:auditHit==='not-visible'?[]:[request.id]};
          if(kind==='searchPatient')return {ok:true,stage:'search-filled'};
          if(kind==='auditCase'){
            if(failure==='blocked-slot')return {ok:true,stage:'waiting'};
            if(failure==='slow-modal'&&calls.filter(k=>k==='auditCase').length<4)return {ok:true,stage:'waiting'};
            if(failure==='image-arrived'&&afterAudit)return {ok:true,stage:'image'};
            if(activeRecord)assert.equal(id,8);
            if(failure==='changed-after-audit'&&afterAudit)return {ok:true,stage:'image'};
            afterAudit=true;
            return {ok:true,stage:auditStage};
          }
          if(kind==='locate') {url=root;return {ok:true,stage:'patient'};}
          if(kind==='record') {
            auditStage='record-empty-confirmed';
            if(failure==='record-timeout'||failure==='record-uncertain')throw Error('The message port closed before a response was received.');
            return {ok:true,stage:'submitted'};
          }
          if(kind==='recordStatus')return {ok:true,stage:failure==='record-uncertain'?'waiting':'record'};
          if(kind==='confirmationTarget') return {ok:true,stage:'target',url:target};
          if(kind==='upload') {
            if(previous==='uploadSubmitted')assert.equal(rest.requireEmpty,true);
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
  vm.runInContext(panel + '\nrows=[row,...sequence];activeFiles=new Set(rows.map(r=>r.file));workTabId=7;show(0);', context);
  for(const action of actions){
    if(typeof action==='function')await action(getNode,calls);
    else await getNode(action).onclick();
  }
  const selectedRow=vm.runInContext('rows[selected]',context);
  return {calls, row, url, getNode, selectedRow, phase: JSON.parse(data.get('roca-import-checkpoints-v1')||'{}')[row.hash]?.phase};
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


test('al perder la respuesta de Añadir registro, verifica antes de enviar la imagen', async () => {
  const result=await register({failure:'record-timeout'});
  assert.deepEqual(writeCalls(result.calls), ['create','record','upload']);
  assert(result.calls.includes('recordStatus'));
  assert.equal(result.phase,'complete');
});

test('un registro incierto se recupera desde Verificar solo esta ficha', async () => {
  const result=await register({failure:'record-uncertain', actions:['register','auditSelected']});
  assert.deepEqual(writeCalls(result.calls), ['create','record']);
  assert(result.calls.includes('auditList'));
  assert.equal(result.phase,'recordSubmitted');
  assert.equal(result.row.state,'Registro sin radiografía');
  assert.equal(result.getNode('register').disabled,false);
});

test('un intento previo sin paciente visible ofrece búsqueda y preparación confirmada', async () => {
  const options={previous:'uploadSubmitted',auditHit:'not-visible',pagination:'unknown'};
  const before=await register({...options,actions:['auditSelected','findRecoveryPatient']});
  assert.deepEqual(writeCalls(before.calls), []);
  assert(before.calls.includes('searchPatient'));
  assert.equal(before.getNode('register').disabled,true);
  assert.equal(before.getNode('prepareRegistration').hidden,false);
  const after=await register({...options,actions:['auditSelected','prepareRegistration']});
  assert.deepEqual(writeCalls(after.calls), []);
  assert.equal(after.row.state,'Pendiente');
  assert.equal(after.getNode('register').disabled,false);
});

test('una coincidencia ambigua bloquea la preparación de otro paciente', async () => {
  const result=await register({previous:'uploadSubmitted',auditHit:'conflict',actions:['auditSelected']});
  assert.deepEqual(writeCalls(result.calls), []);
  assert.equal(result.getNode('prepareRegistration').hidden,true);
  assert.equal(result.getNode('register').disabled,true);
});

test('Verificar ficha abierta usa la pestaña visible y reconoce una carga existente', async () => {
  const result=await register({previous:'uploadSubmitted',activeRecord:true,
    auditStage:'image',actions:['auditOpen']});
  assert.deepEqual(writeCalls(result.calls), []);
  assert.equal(result.phase,'uploadSubmitted');
  assert.equal(result.row.state,'Imagen por comparar');
});

test('un registro confirmado vacío reanuda solo la carga tras la autorización', async () => {
  const result=await register({previous:'uploadSubmitted',activeRecord:true,actions:['auditOpen','register']});
  assert.deepEqual(writeCalls(result.calls), ['upload']);
  assert.equal(result.phase,'complete');
});

test('si aparece una imagen después de verificar, el registro vuelve a bloquear la carga', async () => {
  const result=await register({previous:'uploadSubmitted',activeRecord:true,
    failure:'changed-after-audit',actions:['auditOpen','register']});
  assert.deepEqual(writeCalls(result.calls), []);
  assert.match(result.getNode('message').textContent,/Cambió el estado/);
});

test('un recuadro genérico de radiografía no autoriza repetir una carga incierta', async () => {
  const result=await register({previous:'uploadSubmitted',activeRecord:true,hasImage:false,
    auditStage:'record-empty',actions:['auditOpen']});
  assert.deepEqual(writeCalls(result.calls), []);
  assert.equal(result.phase,'uploadSubmitted');
  assert.equal(result.getNode('register').disabled,true);
});


test('una ficha cargada y luego borrada se puede verificar y preparar otra vez', async () => {
  const options={previous:'complete',completed:true,auditHit:'not-visible',pagination:'unknown'};
  const checked=await register({...options,actions:['auditSelected']});
  assert(checked.calls.includes('auditList'));
  assert.deepEqual(writeCalls(checked.calls), []);
  assert.equal(checked.phase,'complete');
  assert.equal(checked.getNode('findRecoveryPatient').hidden,false);
  assert.equal(checked.getNode('register').disabled,true);
  const prepared=await register({...options,actions:['auditSelected','prepareRegistration']});
  assert.deepEqual(writeCalls(prepared.calls), []);
  assert.equal(prepared.phase,'complete');
  assert.equal(prepared.row.state,'Pendiente');
  assert.equal(prepared.getNode('register').disabled,false);
});

test('una ficha cargada con imagen existente sigue protegida al verificarla otra vez', async () => {
  const result=await register({previous:'complete',completed:true,auditStage:'image',actions:['auditSelected']});
  assert(result.calls.includes('auditCase'));
  assert.deepEqual(writeCalls(result.calls), []);
  assert.equal(result.row.state,'Imagen por comparar');
  assert.equal(result.getNode('register').disabled,true);
  assert.equal(result.getNode('prepareRegistration').hidden,true);
});

test('cuando solo fue borrado el registro de la fecha, se recupera la ficha del paciente existente', async () => {
  const result=await register({previous:'complete',completed:true,activeRecord:true,
    auditStage:'patient-only',actions:['auditOpen','register']});
  assert.deepEqual(writeCalls(result.calls), ['record','upload']);
  assert.equal(result.row.state,'Carga detectada');
});

test('al terminar una carga se muestra la siguiente ficha aunque requiera revisar el nombre', async () => {
  const result=await register({followingRows:['Por verificar','Pendiente']});
  assert.equal(result.selectedRow.id,'TST-002');
  assert.equal(result.selectedRow.state,'Por verificar');
  assert.equal(result.getNode('register').disabled,true);
  assert.match(result.getNode('message').textContent,/Completa el nombre/);
});

test('edad pegada al apellido y año de toma distinto del archivo',()=>{
 const ctx={};vm.runInNewContext(readPackage('importador/parser.js'),ctx);
 for(const marker of ['26AÑOS','26anos ','26 años']){
  const r=ctx.RocaParser.parse('ANA '+marker+'PEREZ LUNA_20261116_195322.TOMADA 2023.jpg');
  assert.equal(r.reportedAge,26);assert.equal(r.first,'ANA');assert.equal(r.last,'PEREZ LUNA');
  assert.equal(r.birthEstimated,true);assert(r.flags.some(x=>x.includes('2023')));
 }
 const normal=ctx.RocaParser.parse('PEREZ_LUNA_ANA_20250501_123456,24AÑOS.png');
 assert.equal(normal.first,'ANA');assert.equal(normal.last,'PEREZ LUNA');assert.equal(normal.reportedAge,24);
});
test('al registrar no recorre el lote y espacia los intentos sin duplicar la carga',async()=>{
 const {calls}=await register({hasImage:false});
 assert(!calls.includes('auditList')&&!calls.includes('auditNext'));
 assert(calls.filter(k=>k==='verify').length<=26);
 assert.deepEqual(writeCalls(calls),['create','record','upload']);
});

test('ventana de telerradiografía repite el encabezado sin duplicar el registro',()=>{
 const header='Registro 1 : 2025-05-12';
 const root={innerText:header+'\nTelerradiografía\nSuba aquí esta foto. Podrá volver en cuanto termine la carga.\nElegir un archivo',contains:()=>true};
 const choice={classList:{contains:()=>false},getAttribute:()=>null,parentElement:root,innerText:'Elegir un archivo',textContent:'Elegir un archivo',closest:()=>null};
 const body={innerText:header+'\n'+root.innerText};
 const ctx={document:{body,querySelectorAll:()=>[choice]}};
 vm.runInNewContext(page.slice(0,page.indexOf('chrome.runtime.onMessage.addListener'))+
 'visible=()=>true;globalThis.check=recordDates;globalThis.action=lateralAction;})();',ctx);
 assert.deepEqual([...ctx.check()],['2025-05-12']);
 assert.equal(ctx.action(),choice);
 body.innerText+='\n'+header;
 assert.throws(()=>ctx.check(),/Cierra/);
 body.innerText=header.replace('1 :','2 :')+'\n'+root.innerText;
 assert.throws(()=>ctx.check(),/Cierra/);
 body.innerText=header.replace('05-12','05-11')+'\n'+root.innerText;
 assert.throws(()=>ctx.check(),/Cierra/);
});

test('Subir en aviso lateral entrega el archivo una vez sin abrir el visor vacío',async()=>{
 let listener, changes=0;
 const box={innerText:'Siguiente paso: suba una telerradiografía lateral. Las fotos subidas se guardan reducidas para WebCeph. Subir',querySelectorAll:()=>[btn]};
 class Input {type='file';isConnected=true;dispatchEvent(e){if(e.type==='change')changes++;}}
 const input=new Input();
 const btn={innerText:'Subir',textContent:'Subir',parentElement:box,classList:{contains:()=>false},getAttribute:()=>null,
 click(){listener({target:input,preventDefault(){},stopImmediatePropagation(){}})}};
 const body={innerText:'Registro 1 : 2025-05-12'};
 const ctx={document:{body,querySelectorAll:q=>q.startsWith('button')?[btn]:[]},
 location:new URL('https://webceph.com/es/records/demo/?page=1'),URL,HTMLInputElement:Input,HTMLLabelElement:class{},
 window:{addEventListener(k,f){listener=f},removeEventListener(){}},Event,DataTransfer:class{files=[];items={add:f=>this.files.push(f)}}};
 vm.runInNewContext(page.slice(0,page.indexOf('chrome.runtime.onMessage.addListener'))+
 'visible=()=>true;identity=()=>true;fileFrom=f=>f;globalThis.api={auditCase,upload,openVerification,emptyLateralActions};})();',ctx);
 const d={exam:'2025-05-12'};
 assert.equal(ctx.api.auditCase(d).stage,'record-empty-confirmed');
 assert.equal(ctx.api.openVerification(d,'https://webceph.com/es/records/demo/2025-05-12/digitization/').stage,'waiting');
 await ctx.api.upload(d,{name:'demo.jpg',size:10},true);
 assert.equal(changes,1);
 await assert.rejects(ctx.api.upload({...d,exam:'2025-05-13'},{},true),/fecha/);
 box.innerText='Siguiente paso: suba una panorámica. Subir';
 assert.equal(ctx.api.emptyLateralActions().length,0);
 assert.equal(changes,1);
});

test('al avanzar, cambiar género no vuelve a buscar ni modifica la verificación',async()=>{
 const result=await register({followingRows:['Pendiente'],actions:['register',(get,calls)=>{
  const checkpoint=calls.slice();
  for(const gender of ['Masculino','Femenino']){
   get(gender).onclick();
   assert.equal(get('gender').value,gender);
   assert.equal(get('register').disabled,false);
  }
  get('gender').value='Masculino';get('gender').oninput();
  assert.deepEqual(calls,checkpoint);
 }]});
 assert.equal(result.selectedRow.gender,'Masculino');
 assert.equal(result.row.gender,'Femenino');
});
test('salir de una edición hacia género no inicia búsquedas y mantiene bloqueo de identidad',async()=>{
 for(const k of ['first','last','exam','id']){
  const result=await register({actions:[get=>{
   get(k).value=k==='exam'?'2025-01-01':'Cambio';
   get(k).oninput();get(k).onblur?.();get('Masculino').onclick();
  }]});
  assert.equal(result.row.gender,'Masculino');
  assert.equal(result.getNode('register').disabled,true);
  assert.deepEqual(result.calls,[]);
 }
});

test('un solo recorrido al inicio para dos altas, género y corrección de apellido',async()=>{
 const result=await register({auditHit:'not-visible',followingRows:['Por verificar'],
  actions:['audit','register',get=>{
   get('last').value='Corregido';get('last').oninput();
   get('Masculino').onclick();
   assert.equal(get('register').disabled,false);
  },'register']});
 assert.equal(result.calls.filter(k=>k==='auditList').length,1);
 assert.deepEqual(writeCalls(result.calls),['create','record','upload','create','record','upload']);
 assert.equal(result.selectedRow.gender,'Masculino');
 assert.equal(result.selectedRow.state,'Carga detectada');
});
test('se conserva el bloqueo ante coincidencia posible, cambio de ID o lista parcial',async()=>{
 for(const [field,value,pagination] of [['last','Existente','end'],['id','Otro','end'],['first','Cambio','unknown'],['exam','2025-05-12','end']]){
  const result=await register({pagination,auditHit:'not-visible',actions:['audit',get=>{
   get(field).value=value;get(field).oninput();
   assert.equal(get('register').disabled,true);
  }]});
  // A partial list adds a surname search (read-only); with no changed result it stays blocked.
  if(pagination==='end')assert.equal(result.calls.filter(k=>k==='auditList').length,1);
  assert.deepEqual(writeCalls(result.calls),[]);
 }
});

test('espera al cierre del diálogo al crear y envía una sola imagen',async()=>{
 const r=await register({failure:'slow-modal'});
 assert.equal(r.phase,'complete');
 assert.equal(r.calls.slice(0,r.calls.indexOf('upload')).filter(k=>k==='auditCase').length,5);
 assert.deepEqual(writeCalls(r.calls),['create','record','upload']);
});
test('si aparece una imagen en la segunda lectura, no envía ni marca envío',async()=>{
 const r=await register({failure:'image-arrived'});
 assert.equal(r.phase,'recordSubmitted');
 assert.deepEqual(writeCalls(r.calls),['create','record']);
 assert.match(r.getNode('message').textContent,/Verificar ficha abierta/);
});
test('si WebCeph sigue ocupado, conserva el registro y termina sin pedir otra alta',async()=>{
 const r=await register({failure:'blocked-slot'});
 assert.equal(r.phase,'recordSubmitted');
 assert.deepEqual(writeCalls(r.calls),['create','record']);
 assert.match(r.getNode('message').textContent,/No se envió/);
});

test('año explícito de toma, códigos finales y conservación de identificador',()=>{
 const ctx={};vm.runInNewContext(readPackage('importador/parser.js'),ctx);
 for(const [tag,year] of [['TOMADA 2025 - C1 (2)',2025],['TOMADO 2019 - H2',2019],['TOMADO2026',2026],['tomada en 2023',2023],['TOMADO 2015',2015],['',2026]]){
  const r=ctx.RocaParser.parse('ANA LUZ EDAD 22 AÑOSPEREZ LUNA_20261116_201045.'+tag+'.jpg');
  const d=tag?year+'-01-01':'2026-11-16';
  assert.equal(r.exam,d);assert.equal(r.id,d.replaceAll('-',''));
  assert.equal(r.first,'ANA LUZ');assert.equal(r.last,'PEREZ LUNA');
  assert.equal(r.birth,(year-22)+'-01-01');assert.equal(r.birthEstimated,true);
 }
 const parse=ctx.RocaParser.parse;
 assert.equal(parse('PEREZ LUNA ANA_20240229 TOMADA 2025.jpg').exam,'2025-01-01');
 assert.equal(parse('PEREZ LUNA ANA_20261116 TOMADA 2025 TOMADO 2024.jpg').exam,'');
 assert.equal(parse('PEREZ LUNA ANA_20261116 NAC 05022001 TOMADA 2023.jpg').birth,'2001-02-05');
});
test('registro con fecha de archivo anterior bloquea otra alta',async()=>{
 const result=await register({activeRecord:true,auditStage:'old-date',actions:['auditOpen','register']});
 assert.equal(result.getNode('register').disabled,true);
 assert.deepEqual(writeCalls(result.calls),[]);
});

test('fecha amarilla DD/MM/AAAA, desacuerdo, año y fecha referencial',()=>{
 const ctx={};vm.runInNewContext(readPackage('importador/parser.js'),ctx);
 const p=ctx.RocaParser;
 const hit=str=>({str,weak:.6,margin:.1,score:.7});
 const read=p.chooseDate([hit('04/07/2023'),hit('04/07/2023')]);
 assert.equal(read,'2023-07-04');
 assert.equal(p.chooseDate([hit('04/07/2023'),hit('09/07/2023')]),'');
 assert.equal(p.chooseDate([hit('31/02/2023'),hit('31/02/2023')]),'');
 const row=p.parse('ANA 23 AÑOS PEREZ LUNA_20261117_104525 TOMADA 2023.jpg');
 for(const iso of [read,'2024-07-04','']){
  p.applyDate(row,iso);
  assert.equal(row.exam,'2023-01-01');assert.equal(row.birth,'2000-01-01');assert.equal(row.id,'20230101');assert.equal(row.datePending,false);
 }
});

test('lectura vacía conserva año de toma y nacimiento referencial sin confirmar la fecha',()=>{
 const ctx={};vm.runInNewContext(readPackage('importador/parser.js'),ctx);
 const p=ctx.RocaParser,r=p.parse('ANA 22 AÑOS PEREZ LUNA_20261116_201045 TOMADA 2025 - C1 (2).jpg');
 p.applyDate(r,'');
 assert.equal(r.exam,'2025-01-01');assert.equal(r.birth,'2003-01-01');
 assert.equal(r.datePending,false);assert.equal(r.reportedAge,22);
 assert.equal(r.first,'ANA');assert.equal(r.last,'PEREZ LUNA');
 assert.match(readPackage('importador/panel.html'),/id="confirmDate"/);
});

test('fecha junto a hora requiere coincidencia de día y mes en varios ajustes',()=>{
 const ctx={};vm.runInNewContext(readPackage('importador/parser.js'),ctx);
 const p=ctx.RocaParser;
 const hits=[40,65,65].map(threshold=>({timed:true,str:'21/08/2024',score:.7,weak:.51,margin:.09,threshold}));
 assert.equal(p.timedDate(hits,'2024'),'2024-08-21');
 assert.equal(p.timedDate(hits,'2025'),'');
 assert.equal(p.timedDate([...hits,{...hits[0],str:'27/08/2024'}],'2024'),'');
 assert.equal(p.timedDate(hits.map(h=>({...h,str:'31/04/2024'})),'2024'),'');
 const r=p.parse('ANA 22 AÑOS PEREZ LUNA_20261116_201045 TOMADA 2024.jpg');
 p.applyDate(r,p.timedDate(hits,r.takenYear));
 assert.equal(r.exam,'2024-01-01');assert.equal(r.datePending,false);
});

test('la fecha impresa cambia el ID propuesto antes de contar repeticiones',()=>{
 const ctx={};vm.runInNewContext(readPackage('importador/parser.js'),ctx);
 const p=ctx.RocaParser,r=p.parse('ANA 22 AÑOS PEREZ LUNA_20261116_201045.jpg');
 p.applyDate(r,'2025-12-10');
 assert.equal(r.exam,'2025-12-10');assert.equal(r.id,'20251210');assert.equal(r.fileDate,'2026-11-16');
});
test('editar fecha recalcula ID y conserva IDs escritos manualmente',async()=>{
 const r=await register({actions:[get=>{
   get('exam').value='2025-12-10';get('exam').oninput();
   assert.equal(get('id').value,'20251210');
   get('id').value='PROPIO';get('id').oninput();
   get('exam').value='2025-12-11';get('exam').oninput();
   assert.equal(get('id').value,'PROPIO');
 }]});
 assert.deepEqual(writeCalls(r.calls),[]);
});

test('dos botones para el mismo registro: usa solo el del aviso de creación',async()=>{
 let listener, changes=0;
 const box={innerText:'Siguiente paso: suba una telerradiografía lateral. Las fotos subidas se guardan reducidas para WebCeph. Subir',querySelectorAll:()=>[btn]};
 class Input {type='file';isConnected=true;dispatchEvent(e){if(e.type==='change')changes++;}}
 const input=new Input();
 const btn={innerText:'Subir',textContent:'Subir',parentElement:box,classList:{contains:()=>false},getAttribute:()=>null,
 click(){listener({target:input,preventDefault(){},stopImmediatePropagation(){}})}};
 const body={innerText:'Registro 1 : 2025-05-12'};
 const card={innerText:'Registro 1 · 2025-05-12 ¿Subir fotos a este registro? Empiece con una telerradiografía lateral. Subir una telerradiografía lateral Más tarde'};
 const action={...btn,innerText:'Subir una telerradiografía lateral',textContent:'Subir una telerradiografía lateral',parentElement:card,contains:()=>false};
 btn.contains=()=>false;btn.click=()=>assert.fail('No debe pulsar el segundo botón');
 body.innerText+='\n'+card.innerText;
 const ctx={document:{body,querySelectorAll:q=>q.startsWith('button')?[btn,action]:[]},
 location:new URL('https://webceph.com/es/records/demo/?page=1'),URL,HTMLInputElement:Input,HTMLLabelElement:class{},
 window:{addEventListener(k,f){listener=f},removeEventListener(){}},Event,DataTransfer:class{files=[];items={add:f=>this.files.push(f)}}};
 vm.runInNewContext(page.slice(0,page.indexOf('chrome.runtime.onMessage.addListener'))+
 'visible=()=>true;identity=()=>true;fileFrom=f=>f;globalThis.api={auditCase,upload,openVerification,emptyLateralActions};})();',ctx);
 const d={exam:'2025-05-12'};
 assert.equal(ctx.api.auditCase(d).stage,'record-empty-confirmed');
 assert.equal(ctx.api.openVerification(d,'https://webceph.com/es/records/demo/2025-05-12/digitization/').stage,'waiting');
 await ctx.api.upload(d,{name:'demo.jpg',size:10},true);
 assert.equal(changes,1);
 for(const other of ['Registro 2 · 2025-05-12','Registro 1 · 2025-05-13']){
  body.innerText=other+'\n'+card.innerText;
  await assert.rejects(ctx.api.upload(d,{name:'demo.jpg',size:10},true),/Cierra/);
 }
 assert.equal(changes,1);
});

test('botón azul con cierre y segundo paso Elegir un archivo: una sola entrega',async()=>{
 let listener, changes=0;
 const box={innerText:'Siguiente paso: suba una telerradiografía lateral. Las fotos subidas se guardan reducidas para WebCeph. Subir',querySelectorAll:()=>[btn]};
 class Input {type='file';isConnected=true;dispatchEvent(e){if(e.type==='change')changes++;}}
 const input=new Input();
 const btn={innerText:'Subir',textContent:'Subir',parentElement:box,classList:{contains:()=>false},getAttribute:()=>null,
 click(){listener({target:input,preventDefault(){},stopImmediatePropagation(){}})}};
 const body={innerText:'Registro 1 : 2025-05-12'};
 const card={innerText:'Registro 1 · 2025-05-12 × ¿Subir fotos a este registro? Empiece con una telerradiografía lateral. Subir una telerradiografía lateral Más tarde'};
 const action={...btn,innerText:'Subir una telerradiografía lateral',textContent:'Subir una telerradiografía lateral',parentElement:card,contains:()=>false};
 btn.contains=()=>false;btn.click=()=>assert.fail('No debe pulsar el segundo botón');
 body.innerText+='\n'+card.innerText;
 const steps=[];
 const second={innerText:'Registro 1 · 2025-05-12 Telerradiografía Suba aquí esta foto. Elegir un archivo',contains:()=>true};
 const picker={...action,innerText:'Elegir un archivo',textContent:'Elegir un archivo',parentElement:second,closest:()=>null,
  click(){steps.push('archivo');listener({target:input,preventDefault(){},stopImmediatePropagation(){}})}};
 let current=action;
 action.click=()=>{steps.push('azul');current=picker;body.innerText='Registro 1 : 2025-05-12\n'+second.innerText;};
 const ctx={document:{body,querySelectorAll:q=>q.startsWith('button')?[btn,current]:[]},
 location:new URL('https://webceph.com/es/records/demo/?page=1'),URL,HTMLInputElement:Input,HTMLLabelElement:class{},
 window:{addEventListener(k,f){listener=f},removeEventListener(){}},Event,DataTransfer:class{files=[];items={add:f=>this.files.push(f)}}};
 vm.runInNewContext(page.slice(0,page.indexOf('chrome.runtime.onMessage.addListener'))+
 'visible=()=>true;identity=()=>true;fileFrom=f=>f;globalThis.api={auditCase,upload,openVerification,emptyLateralActions};})();',ctx);
 const d={exam:'2025-05-12'};
 assert.equal(ctx.api.auditCase(d).stage,'record-empty-confirmed');
 assert.equal(ctx.api.openVerification(d,'https://webceph.com/es/records/demo/2025-05-12/digitization/').stage,'waiting');
 await ctx.api.upload(d,{name:'demo.jpg',size:10},true);
 assert.equal(changes,1);
 assert.deepEqual(steps,['azul','archivo']);
 assert.equal(input.files[0].name,'demo.jpg');
});

test('una imagen sin historial no completa la fila ni permite un envío duplicado',async()=>{
 const r=await register({auditStage:'image',actions:['audit']});
 assert.equal(r.row.state,'Imagen por comparar');
 assert.equal(r.getNode('register').disabled,true);
 assert.equal(r.phase,undefined);
 assert.deepEqual(writeCalls(r.calls),[]);
});
test('el lote vuelve a consultar incluso los antiguos positivos sin comprobante',async()=>{
 const r=await register({previous:'complete',completed:true,auditStage:'image',actions:['audit']});
 assert(r.calls.includes('auditList'));
 assert.equal(r.row.state,'Imagen por comparar');
 assert.equal(r.getNode('confirmExisting').hidden,false);
 assert.deepEqual(writeCalls(r.calls),[]);
});
test('confirmación explícita y verificación posterior conservan comprobante de identidad',async()=>{
 const r=await register({activeRecord:true,auditStage:'image',actions:['auditOpen','confirmExisting','auditOpen']});
 assert.equal(r.row.state,'Ya se encuentra registrada');
 assert.equal(r.phase,'complete');
 assert.deepEqual(writeCalls(r.calls),[]);
});
test('la huella de un archivo no acredita una fecha distinta',async()=>{
 const r=await register({activeRecord:true,auditStage:'image',actions:['auditOpen','confirmExisting',get=>{
  get('exam').value='2025-02-02';get('exam').oninput();
 },'auditOpen']});
 assert.equal(r.row.state,'Imagen por comparar');
 assert.deepEqual(writeCalls(r.calls),[]);
});

test('casilla Telerradiografía con encabezado de aviso repetido durante el clic',async()=>{
 let listener, changes=0;
 const box={innerText:'Siguiente paso: suba una telerradiografía lateral. Las fotos subidas se guardan reducidas para WebCeph. Subir',querySelectorAll:()=>[btn]};
 class Input {type='file';isConnected=true;dispatchEvent(e){if(e.type==='change')changes++;}}
 const input=new Input();
 const btn={innerText:'Subir',textContent:'Subir',parentElement:box,classList:{contains:()=>false},getAttribute:()=>null,
 click(){listener({target:input,preventDefault(){},stopImmediatePropagation(){}})}};
 const body={innerText:'Registro 1 : 2025-05-12'};
 const tile={...btn,innerText:'Telerradiografía',textContent:'Telerradiografía',closest:()=>null,
 click(){body.innerText+='\nRegistro 1 · 2025-05-12';listener({target:input,preventDefault(){},stopImmediatePropagation(){}})}};
 btn.click=()=>assert.fail('Se esperaba el recuadro de telerradiografía');
 const ctx={document:{body,querySelectorAll:q=>q.startsWith('button')?[btn,tile]:[]},
 location:new URL('https://webceph.com/es/records/demo/?page=1'),URL,HTMLInputElement:Input,HTMLLabelElement:class{},
 window:{addEventListener(k,f){listener=f},removeEventListener(){}},Event,DataTransfer:class{files=[];items={add:f=>this.files.push(f)}}};
 vm.runInNewContext(page.slice(0,page.indexOf('chrome.runtime.onMessage.addListener'))+
 'visible=()=>true;identity=()=>true;fileFrom=f=>f;globalThis.api={auditCase,upload,openVerification,emptyLateralActions};})();',ctx);
 const d={exam:'2025-05-12'};
 assert.equal(ctx.api.auditCase(d).stage,'record-empty-confirmed');
 assert.equal(ctx.api.openVerification(d,'https://webceph.com/es/records/demo/2025-05-12/digitization/').stage,'waiting');
 await ctx.api.upload(d,{name:'demo.jpg',size:10},true);
 assert.equal(changes,1);
 for(const heading of ['Registro 2 · 2025-05-12','Registro 1 · 2025-05-13','Registro 1 : 2025-05-12']){
  body.innerText='Registro 1 : 2025-05-12\n'+heading;
  await assert.rejects(ctx.api.upload(d,{name:'demo.jpg',size:10},true),/varios registros/);
 }
 assert.equal(changes,1);
});

test('el aviso se cierra al hacer clic: conserva el destino y rechaza cambios reales',async()=>{
 for(const change of ['close','redraw','current','patient','number','date','occupied','duplicate']){
  let listener,delivered=0,modal=true;
  const location=new URL('https://webceph.com/es/records/demo/?current=700');
  const body={innerText:'Registro 1 : 2025-05-12\nRegistro 1 · 2025-05-12'};
  const box={innerText:'Siguiente paso: suba una telerradiografía lateral. Subir',querySelectorAll:()=>[btn]};
  const card={innerText:'Registro 1 · 2025-05-12 ¿Subir fotos a este registro? Subir una telerradiografía lateral'};
  class Input {type='file';isConnected=true;dispatchEvent(e){if(e.type==='change')delivered++;}}
  const input=new Input();
  const btn={innerText:'Subir',textContent:'Subir',parentElement:box,classList:{contains:()=>false},getAttribute:()=>null,contains:()=>false};
  const action={...btn,innerText:'Subir una telerradiografía lateral',textContent:'Subir una telerradiografía lateral',parentElement:card,click(){
    modal=false;body.innerText='Registro 1 : 2025-05-12';
    if(change==='current')location.search='?current=701';
    if(change==='patient')location.pathname='/es/records/other/';
    if(change==='number')body.innerText='Registro 2 : 2025-05-12';
    if(change==='date')body.innerText='Registro 1 : 2025-05-13';
    if(change==='duplicate')body.innerText+='\nRegistro 2 : 2025-05-12';
    if(change==='occupied')input.files=[{}];
    listener({target:input,preventDefault(){},stopImmediatePropagation(){}});
  }};
  const ctx={document:{body,querySelectorAll:q=>q.startsWith('button')?(modal?[btn,action]:[change==='redraw'?{...btn}:btn]):[]},
   location,URL,HTMLInputElement:Input,HTMLLabelElement:class{},
   window:{addEventListener(k,f){listener=f},removeEventListener(){}},Event,DataTransfer:class{files=[];items={add:f=>this.files.push(f)}}};
  vm.runInNewContext(page.slice(0,page.indexOf('chrome.runtime.onMessage.addListener'))+
   'visible=()=>true;identity=()=>true;fileFrom=f=>f;globalThis.submit=upload;})();',ctx);
  const attempt=ctx.submit({exam:'2025-05-12'},{name:'demo.jpg',size:10},true);
  if(['close','redraw'].includes(change)){await attempt;assert.equal(delivered,1);}
  else{await assert.rejects(attempt);assert.equal(delivered,0);}
 }
});
test('recuperación automática limitada al selector sin entrega de la ficha actual',async()=>{
 for(const mode of ['ok','miss','lost','changed','occupied','twice','stop']){
  let attempts=0,checks=0;
  const ctx={stopRequested:false,chrome:{tabs:{get:async()=>({url:'demo'})}},checkpoint(){},msg(){},navTransient:()=>false,
   waitForSlot:async()=>{checks++;if(mode==='occupied')throw Error('imagen');if(mode==='stop')ctx.stopRequested=true;},
   send:async(tid,kind,r,opts)=>{
    if(kind==='confirmationTarget')return {url:mode==='changed'?'other':'demo'};
    assert.equal(kind,'upload');assert.equal(opts.expectedUrl,'demo');attempts++;
    if(mode==='lost')throw Error('sin respuesta');
    return {stage:mode==='ok'||(mode!=='twice'&&attempts===2)?'uploaded-request':'picker-missed'};
   }};
  vm.runInNewContext(panel.slice(panel.indexOf('async function uploadCurrent'),panel.indexOf('async function run()')),ctx);
  const r={uploadTarget:'demo'},job=ctx.uploadCurrent(1,r,{});
  if(['changed','occupied','twice','stop'].includes(mode))await assert.rejects(job);
  else {await job;assert.equal(r.phase,'uploadSubmitted');}
  assert.equal(attempts,['miss','twice'].includes(mode)?2:1);
  assert.equal(checks,['ok','lost'].includes(mode)?0:1);
 }
});
test('carpeta activa excluye subcarpetas y bloquea archivos anteriores incluso con igual nombre',()=>{
 const nodes={filename:{textContent:'Lote/a.jpg'},preview:{src:'blob:a'}};
 const f={name:'a.jpg',webkitRelativePath:'Lote/a.jpg'},old={...f},nested={...f,webkitRelativePath:'Lote/copia/a.jpg'};
 const ctx={$:k=>nodes[k],rows:[{file:f}],selected:0,url:'blob:a'};
 vm.runInNewContext(panel.slice(panel.indexOf('function folderBatch'),panel.indexOf("$('files').onchange"))+';activeFiles.add(rows[0].file)',ctx);
 const batch=ctx.folderBatch([f,nested]);
 assert.equal(batch.direct.length,1);assert.equal(batch.direct[0],f);assert.equal(batch.skipped,1);
 assert.equal(ctx.folderBatch([f,{...f,webkitRelativePath:'Otro/a.jpg'}]),null);
 assert.equal(ctx.folderBatch([{name:'a.jpg'}]),null);
 ctx.checkSource(ctx.rows[0]);ctx.rows[0].file=old;assert.throws(()=>ctx.checkSource(ctx.rows[0]));
 ctx.rows[0].file=f;nodes.preview.src='blob:other';assert.throws(()=>ctx.checkSource(ctx.rows[0]));
});

test('envío anterior a 5.8.2.35 conserva fecha e ID ya registrados', async () => {
  const {webcrypto} = require('node:crypto');
  const digest = async b => Buffer.from(await webcrypto.subtle.digest('SHA-256', await b.arrayBuffer())).toString('hex');
  const ctx = {Blob, Date, isNaN, digest, P:{normalize:s=>String(s).toUpperCase()}};
  vm.runInNewContext(panel.slice(panel.indexOf('// Rows sent before 5.8.2.35'), panel.indexOf('function checkpoint')), ctx);
  const base = {hash:'h1', first:'Dany', last:'Medina', takenYear:2024, fileDate:'2026-11-17', exam:'2024-01-01', id:'20240101', flags:[]};
  const old = {...base, exam:'2024-11-17', id:'20261117'};
  const r = {...base, flags:[]};
  await ctx.restorePrevious(r, {phase:'complete', proof:await ctx.proofFor(old)});
  assert.equal(r.exam, '2024-11-17'); assert.equal(r.id, '20261117');
  const other = {...base, flags:[]};
  await ctx.restorePrevious(other, {phase:'complete', proof:'otra'});
  assert.equal(other.exam, '2024-01-01');
  const saved = {...base, flags:[]};
  await ctx.restorePrevious(saved, {phase:'complete', proof:'x', exam:'2024-05-02', id:'20240502'});
  assert.equal(saved.id, '20240502');
});

test('lista incompleta permite confirmar paciente nuevo tras buscar por apellido', () => {
  assert.match(panel, /if\(!r\.previous&&!idOccupied\)\{\s*r\.registrationCandidate=\{occupied:\[\.\.\.reserved\],newId:false\}/);
  assert.match(panel, /if\(\(r\.previous&&!hasSubmissionHistory\(r\.previous\)\)\|\|occupied\.has/);
  assert.match(panel, /searchPatient',r\.previous\?r:\{\.\.\.r,query:r\.last\}/);
  assert.match(page, /const q=d\.query\|\|d\.id;/);
});

test('lista incompleta: búsqueda automática por apellido e ID', async () => {
  const src = panel.slice(panel.indexOf('// Read-only: filter a freshly loaded'), panel.indexOf('async function inspectListedRecord'));
  const run = async (byName, byId, filled='search-filled', reserved=new Set()) => {
    const sent = []; let phase = 0, seq = [];
    const ctx = {stopRequested:false, isBlocked:()=>false, delay:async()=>{}, goListPage:async()=>{seq=[];}, chrome:{tabs:{}},
      P:{normalize:x=>String(x).toUpperCase()}, isGeneratedId:()=>true,
      prepareDateId:(r,id)=>{r.id=id;}, nextDateId:r=>r.id+'-02',
      send:async(t,k,d)=>{sent.push(d.query);phase++;return {stage:filled};},
      auditPage:async()=>{const pages=phase===0?[]:phase===1?byName:byId;seq.push(1);
        return seq.length===1?{token:'base',pagination:'next',results:[{stage:'not-visible'}],occupiedIds:[]}:pages;}};
    vm.runInNewContext(src, ctx);
    const r = {last:'QUISPE MAMANI', first:'ANA', id:'20150101'};
    return [await ctx.quickAbsent(1,'b',r,reserved), sent, r];
  };
  const empty = {token:'f', pagination:'unknown', results:[{stage:'not-visible'}], occupiedIds:[]};
  let [res, sent, r] = await run(empty, empty);
  assert.equal(res.result, 'absent'); assert.deepEqual(sent, ['QUISPE','20150101']); assert.equal(r.id, '20150101');
  [res, , r] = await run(empty, {...empty, token:'g', occupiedIds:['20150101']});
  assert.equal(res.result, 'absent'); assert.equal(r.id, '20150101-02');
  [res] = await run({...empty, results:[{stage:'conflict'}]}, empty);
  assert.equal(res.result, 'seen');
  [res] = await run({...empty, pagination:'next'}, empty);
  assert.equal(res.result, 'unknown');
  [res] = await run(empty, empty, 'waiting');
  assert.equal(res.result, 'unknown');
});

test('WebCeph 429/403: una pausa y luego solo se detiene, sin bloqueo forzado', async () => {
  assert.match(page, /if\(\/too many requests\/i\.test\(t\)\)return 'rate-limited';if\(\/\^\\s\*403\\s\+forbidden\\b\/i/);
  assert.match(page, /let out;const limit=rateLimited\(\);if\(limit\)out=\{stage:limit\};else switch/);
  assert.match(panel, /prior=a\.token;await delay\(1500\);await send\(tid,'auditNext'/);
  const src = panel.slice(panel.indexOf('let lastCool=0;'), panel.indexOf('async function sendRaw'));
  const ctx = {Error, String, sendRaw:async()=>({stage:'blocked'})};
  vm.runInNewContext(src, ctx);
  await assert.rejects(ctx.send(1,'ping',{}), /Proceso detenido/);
  ctx.sendRaw = async()=>({stage:'list'});
  assert.equal((await ctx.send(1,'ping',{})).stage, 'list');
  assert.match(panel, /async function coolDown\(tid\)\{if\(Date\.now\(\)-lastCool<5\*60000\)throw Error\(blockedText\);/);
  assert.doesNotMatch(panel, /blockedUntil/);
});

test('tras una carga, la siguiente ficha nueva se verifica sola', () => {
  assert.match(panel, /setTimeout\(\(\)=>\{if\(!busy&&rows\[selected\]===n&&!runnable\(n\)\)audit\(true\);\},5000\)/);
  assert.doesNotMatch(panel, /Carga anterior detectada/);
});
