'use strict';
const $=id=>document.getElementById(id), P=RocaParser, fields=['id','first','last','birth','exam','gender','race'];let rows=[],selected=-1,url=null,busy=false,stopRequested=false,auditBusy=false, workTabId=null, workWindowId=null, workOpening=null;
const complete=r=>r.state==='Carga detectada'||r.state==='Ya se encuentra registrada';
const runnable=r=>!r.datePending&&!r.hashError&&!r.sameFile&&!complete(r)&&!['Imagen por comparar','Omitida','Por verificar','Revisar coincidencia','Identidad por confirmar','Imagen existente por ID','Revisar envío anterior','Registro por comprobar'].includes(r.state);
const historyKey='roca-import-checkpoints-v1';
const lastFileKey='roca-import-last-file-v1';
function history(){try{const h=JSON.parse(localStorage.getItem(historyKey)||'{}');return h&&typeof h==='object'&&!Array.isArray(h)?h:{};}catch{return {};}}
async function digest(file){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()))].map(x=>x.toString(16).padStart(2,'0')).join('');}
// Rows sent before 5.8.2.35 used the file's day/month and the file-date ID; keep what WebCeph already has.
async function restorePrevious(r,prev){
 let old=null;
 if(prev.exam&&prev.id)old={exam:prev.exam,id:prev.id};
 else if(r.takenYear&&r.fileDate){
  const exam=r.takenYear+r.fileDate.slice(4);
  if(isNaN(Date.parse(exam+'T00:00:00Z'))||new Date(exam+'T00:00:00Z').toISOString().slice(0,10)!==exam)return;
  old={exam,id:r.fileDate.replaceAll('-','')};
  if(prev.proof&&prev.proof!==await proofFor({...r,...old}))return;
 }
 if(!old||(old.exam===r.exam&&old.id===r.id))return;
 r.exam=old.exam;r.id=old.id;r.datePending=false;
 r.flags.push('Fecha e ID del envío anterior: '+old.exam+' · '+old.id);
}
async function proofFor(r){
 return digest(new Blob([JSON.stringify([r.hash,r.id.trim(),P.normalize(r.first),P.normalize(r.last),r.exam])]));
}
function checkpoint(r,phase,proof=''){if(!r.hash)return;const h=history();h[r.hash]={phase,at:Date.now(),proof,id:r.id,exam:r.exam};try{localStorage.setItem(historyKey,JSON.stringify(h));}catch{msg('No se pudo guardar el historial local; verifica WebCeph antes de reanudar.');throw Error('No se pudo conservar el avance local.');}r.previous=phase;}
function rememberFile(row) {
 if(!row.hash)return;
 try{localStorage.setItem(lastFileKey,row.hash);}catch{}
}
function resumeIndex(items, checkpoints) {
 let lastHash;
 try{lastHash=localStorage.getItem(lastFileKey);}catch{}
 const last=items.findIndex(r=>r.hash&&r.hash===lastHash);
 if(last>=0)return last;
 let newest=0, index=-1;
 items.forEach((row,i)=>{
  const time=checkpoints[row.hash]?.at;
  if(Number.isFinite(time)&&time>newest){newest=time;index=i;}
 });
 return index;
}
const msg=s=>{$('message').textContent=s;};
function save(){if(selected<0)return;let r=rows[selected];for(const k of fields)r[k]=$(k).value.trim();}
function render(){let n=rows.filter(complete).length;$('count').textContent=`${rows.length} archivos · ${n} confirmadas · ${rows.length-n} restantes`;$('progress').max=rows.length||1;$('progress').value=n;const q=P.normalize($('search').value);$('queue').replaceChildren();rows.forEach((r,i)=>{if(q&&!P.normalize([r.first,r.last,r.id,r.exam,r.file.name].join(' ')).includes(q))return;const o=new Option(`${complete(r)?'✓':r.state==='Omitida'?'–':r.state==='Por verificar'?'◌':r.state==='Imagen existente por ID'?'≈':runnable(r)?'○':'!'} ${r.last} ${r.first} · ${r.state} · ${r.exam||'sin fecha'}`,i);o.selected=i===selected;$('queue').add(o);});}
function datePreview(r){
 const crop=$('dateCrop'),button=$('confirmDate');
 crop.hidden=true;
 button.hidden=!r.datePending||!P.validISO(r.exam);
 $('dateHint').textContent=r.datePending?'No se pudo leer la fecha. El día y mes vienen del archivo. Comprueba la imagen antes de continuar.':'';
 if(!crop.getContext)return;
 const img=$('preview'),source=url;
 img.onload=()=>{
  if(source!==url||rows[selected]!==r||!img.naturalWidth)return;
  const width=Math.ceil(img.naturalWidth*.36),height=Math.min(img.naturalHeight,Math.max(65,Math.ceil(img.naturalHeight*.10)));
  crop.width=width;crop.height=height;
  crop.getContext('2d').drawImage(img,img.naturalWidth-width,0,width,height,0,0,width,height);
  crop.hidden=false;
 };
}
$('confirmDate').onclick=()=>{
 const r=rows[selected];
 if(busy||!r?.datePending||!P.validISO(r.exam)||r.exam!==$('exam').value)return;
 if(!r.idFromUser&&!r.auditStage&&!r.webIdentity&&!isDateId(r)){
  const base=r.exam.replaceAll('-','');
  const used=new Set(rows.filter(x=>x!==r).map(x=>P.normalize(x.id)));
  r.id=used.has(P.normalize(base))?nextDateId(r,used):base;
  r.state='Por verificar';r.auditError='ID actualizado. Pulsa «Verificar solo esta ficha».';
  r.registrationCandidate=null;delete r.initialCheck;
 }
 r.datePending=false;
 r.flags=r.flags.filter(x=>!x.includes('comprueba día y mes')&&!x.startsWith('Comprueba la fecha impresa'));
 show(selected);
};
$('confirmExisting').onclick=async()=>{
 const r=rows[selected];
 if(busy||!r||r.state!=='Imagen por comparar'||r.sameFile||r.hashError||r.datePending)return;
 stopRequested=false;lock(true);
 try{
  const [active]=await chrome.tabs.query({active:true,currentWindow:true});
  if(!active?.id||!workURL(active.url))throw Error('Abre la radiografía en Digitalización y compara ambas imágenes.');
  const result=await chrome.tabs.sendMessage(active.id,{source:'roca-import-pilot',kind:'auditCase',data:{id:r.id,first:r.first,last:r.last,exam:r.exam}});
  if(!result?.ok||result.stage!=='image')throw Error('Abre Digitalización con el mismo paciente y fecha para confirmar la imagen.');
  checkpoint(r,'complete',await proofFor(r));
  r.state='Ya se encuentra registrada';r.auditError='Imagen confirmada por comparación manual.';show(selected);
 }catch(e){msg(e.message);}finally{lock(false);render();}
};
function show(i){selected=i;const r=rows[i];$('detail').hidden=!r;if(!r)return;rememberFile(r);$('confirmExisting').hidden=r.state!=='Imagen por comparar';$('skip').textContent=complete(r)?'Continuar con siguiente ficha':'Omitir por ahora';$('register').disabled=!runnable(r);$('register').textContent=r.auditStage==='patient-only'||emptyRecord(r.auditStage)?'Confirmo consentimiento y continuar carga':'Confirmo consentimiento y registro';for(const k of fields)$(k).value=r[k];$('status').textContent=r.state;$('acceptWebCephName').hidden=!r.webIdentity;$('prepareRegistration').hidden=!r.registrationCandidate;$('findRecoveryPatient').hidden=!(hasSubmissionHistory(r.previous)||r.registrationCandidate)||complete(r)||runnable(r)||!r.id;$('prepareRegistration').textContent=r.registrationCandidate?.newId?'Es otro paciente · preparar nuevo ID':'Ya comprobé que no existe · preparar registro';$('genderSource').textContent=r.genderSource||'Sin dato explícito';$('filename').textContent=r.file.webkitRelativePath;$('flags').textContent=r.flags.join(' · ')||'Sin avisos del lector (datos por confirmar).';if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(r.file);datePreview(r);$('preview').src=url;updateAge();msg(r.auditError||'');render();}
function updateAge(){let r=rows[selected];if(!r)return;const estimated=r.birthEstimated;let a=P.age($('birth').value,$('exam').value);$('refNotice').hidden=!estimated;$('age').textContent=estimated?`Edad al examen (dato original): ${r.reportedAge===null?'pendiente':r.reportedAge+' años'} · nacimiento referencial, no documentado`:`Edad al examen: ${a===null?(r.reportedAge===null?'pendiente':r.reportedAge+' años (archivo)'):a+' años'}${r.reportedAge===null?'':` · edad en nombre: ${r.reportedAge}`}`;}

function folderBatch(list){
 const direct=[],roots=new Set();
 let skipped=0;
 for(const f of list){
  const path=(f.webkitRelativePath||'').split('/');
  if(path.length<2||path.at(-1)!==f.name||path.some(x=>!x||x==='.'||x==='..'))return null;
  roots.add(path[0]);
  if(path.length===2)direct.push(f);
  else if(/\.(png|jpe?g)$/i.test(f.name))skipped++;
 }
 return roots.size===1?{root:[...roots][0],direct,skipped}:null;
}
let activeFiles=new Set();
function checkSource(r){
 if(!activeFiles.has(r.file)||rows[selected]!==r||$('filename').textContent!==r.file.webkitRelativePath||$('preview').src!==url)
  throw Error('La imagen no coincide con la selección activa. Selecciona de nuevo la carpeta.');
}
$('files').onchange=async()=>{
 if(busy)return;
 const batch=folderBatch(Array.from($('files').files));
 $('files').value='';
 if(!batch){$('folderNotice').textContent='Selección vacía o ruta sin verificar. Se conserva la selección anterior.';return;}
 const all=batch.direct;
 const files=all.filter(f=>/\.(png|jpe?g)$/i.test(f.name)).sort((a,b)=>a.name.localeCompare(b.name,'es',{numeric:true}));if(rows.length&&!confirm('¿Cambiar a «'+batch.root+'» con '+files.length+' imágenes directas?')){
 $('folderNotice').textContent='Cambio cancelado. Se conserva el lote anterior.';return;
}
activeFiles=new Set(files);
$('folder').textContent='Carpeta activa · '+batch.root+' · '+files.length+' imágenes JPG/PNG';
$('folderNotice').textContent='Imágenes excluidas de subcarpetas · '+batch.skipped;
$('search').value='';$('queue').replaceChildren();$('auditStatus').textContent='';
$('preview').removeAttribute('src');if(url)URL.revokeObjectURL(url);url=null;

const ids=new Map(),seen=new Set(),dicoms=new Map();for(const f of all.filter(f=>/\.(dcm|dicom)$/i.test(f.name))){const k=RocaMetadata.key(f);dicoms.set(k,[...(dicoms.get(k)||[]),f]);}batchIndex=null;selected=-1;rows=files.map(file=>{let r=P.parse(file.name);return {...r,file,state:'Por verificar'};});const checkpoints=history();busy=true;$('files').disabled=true;$('detail').hidden=true;try{if(workTabId!==null){try{await chrome.tabs.get(workTabId);}catch{workTabId=null;workStatus('Se abrirá otra pestaña de trabajo al verificar.');}}
for(let i=0;i<rows.length;i++){const r=rows[i],v=await RocaMetadata.resolve(r.file,dicoms.get(RocaMetadata.key(r.file))||[],r.gender);P.applyDate(r,await P.readDate(r.file,r.takenYear));const base=r.id;
 if(base){
  const n=(ids.get(base)||0)+1;ids.set(base,n);
  if(n>1)r.id=base+'-'+String(n).padStart(2,'0');
 }
 const key=P.normalize(r.last+' '+r.first)+'|'+r.exam;
 if(seen.has(key))r.flags.push('Posible duplicado dentro del lote');
 seen.add(key);
 r.gender=v.gender;r.genderSource=v.source;if(!r.gender&&v.source.startsWith("Sin dato de sexo explícito")){const guess=RocaNames.suggest(r.first);if(guess){r.gender=guess;r.genderSource="Sugerencia por nombre (no documentada): verifica antes de registrar";r.genderSuggested=true;}}try{r.hash=await digest(r.file);}catch{r.flags.push('No se pudo calcular la huella del archivo');r.state='Registro por comprobar';r.hashError=true;}if(r.hash&&rows.slice(0,i).some(x=>x.hash===r.hash)){r.flags.push('Archivo idéntico a otro del lote: revisar duplicado');r.sameFile=true;}r.previous=checkpoints[r.hash]?.phase||'';if(r.previous){await restorePrevious(r,checkpoints[r.hash]);r.state='Revisar envío anterior';}$('count').textContent=`Leyendo datos: ${i+1}/${rows.length}`;}}finally{busy=false;$('files').disabled=false;}const last=resumeIndex(rows,checkpoints);
show(last>=0?last:rows.length?0:-1);
render();
if(rows.length)await audit();};
// Only reuse negative matches from a complete scan in the current work tab.
function wordKey(word){
 let key=0;
 for(const ch of word)key=(Math.imul(key,31)+ch.codePointAt(0))>>>0;
 return key;
}
let batchIndex=null;
const localName=r=>P.normalize(r.last+' '+r.first);
function canReuse(r){
 const proof=r.initialCheck;
 if(!batchIndex||workTabId===null||workTabId!==batchIndex.tab||!proof||
   proof.index!==batchIndex||proof.id!==r.id||proof.exam!==r.exam||r.previous||r.phase||
   r.hashError||r.sameFile||!r.first||!r.last||!r.id||!P.validISO(r.exam))return false;
 const name=localName(r);
 if(!P.normalize(r.first)||!P.normalize(r.last)||rows.some(x=>x!==r&&
    (P.normalize(x.id)===P.normalize(r.id)||localName(x)===name||P.normalize(x.first+' '+x.last)===name)))return false;
 return name===proof.name||name.split(/ +/).some(word=>!batchIndex.words.has(wordKey(word)));
}
const identityFields = ['id','first','last','exam'];

$('queue').onchange=()=>{if(busy)return;save();show(+$('queue').value);};
$('search').oninput=()=>{save();render();};
function selectGender(value){
 if(busy||selected<0)return;
 const r=rows[selected];
 $('gender').value=value;
 r.gender=value;
 r.genderSuggested=false;
 $('genderSource').textContent=r.genderSource='Selección manual';
}
for(const k of fields)$(k).oninput=()=>{
 if(k==='birth'&&rows[selected])rows[selected].birthEstimated=false;
 if(k==='gender')return selectGender($('gender').value);
 const r=rows[selected];
 if(r&&(!r.phase||r.phase==='complete')&&identityFields.includes(k)&&r[k]!==$(k).value.trim()){
  r.phase='';
  if(k==='exam'){
   if(!r.idFromUser&&!r.auditStage&&!r.webIdentity&&P.validISO($('exam').value)){
    const exam=$('exam').value,base=exam.replaceAll('-','');
    const used=new Set(rows.filter(x=>x!==r).map(x=>P.normalize(x.id)));
    $('id').value=used.has(P.normalize(base))?nextDateId({exam},used):base;
   }
   r.datePending=!P.validISO($('exam').value);
   $('confirmDate').hidden=true;
   $('dateHint').textContent=r.datePending?'Completa la fecha impresa.':'Fecha editada. Comprueba solo esta ficha.';
   r.flags=r.flags.filter(x=>!x.includes('comprueba día y mes')&&!x.startsWith('Comprueba la fecha impresa')&&!x.startsWith('Fecha leída'));
   $('flags').textContent=r.flags.join(' · ');
  }
  if(k==='id'||k==='exam')delete r.initialCheck;
  if(k==='exam'&&r.birthEstimated&&P.validISO($('exam').value)&&r.reportedAge!==null){
   $('birth').value=String(+$('exam').value.slice(0,4)-r.reportedAge)+'-01-01';
  }
  if(k==='id')r.idFromUser=true;
  r.auditStage='';r.auditPage='';r.auditOpenUrl='';r.uploadTarget='';r.webIdentity=null;r.registrationCandidate=null;
  r.state='Por verificar';
  r.editedIdentity=true;
  $('confirmExisting').hidden=true;
  $('acceptWebCephName').hidden=true;
  $('prepareRegistration').hidden=true;
  $('status').textContent=r.state;
  $('register').disabled=true;
  msg(r.auditError='Cambiaste el ID, nombre, apellido o fecha. Al terminar pulsa «Verificar solo esta ficha».');
 }
 save();

 if(r?.editedIdentity&&identityFields.includes(k)&&canReuse(r)){
  r.state='Pendiente';
  r.editedIdentity=false;
  r.auditError='Datos comprobados con la revisión inicial. Revisa la ficha y confirma el registro.';
  $('status').textContent=r.state;
  $('register').disabled=!runnable(r);
  msg(r.auditError);
 }
 if(k==='first'&&r?.genderSuggested){
  r.gender=RocaNames.suggest(r.first);$('gender').value=r.gender;r.genderSuggested=!!r.gender;
  $('genderSource').textContent=r.genderSource=r.gender?'Sugerencia por nombre (no documentada): verifica antes de registrar':'Sin dato explícito; seleccionar manualmente';
 }
 updateAge();
};
$('acceptWebCephName').onclick=()=>{
 if(busy||selected<0)return;
 const r=rows[selected],identity=r.webIdentity;
 if(!identity||P.normalize($('id').value.trim())!==P.normalize(identity.id))return;

 $('first').value=identity.first;
 $('last').value=identity.last;
 save();
 r.uploadTarget='';
 r.webIdentity=null;
 void audit(true);
};
for(const b of document.querySelectorAll('[data-gender]')){b.type='button';b.onclick=()=>selectGender(b.dataset.gender);}
function isDateId(row) {
 const base=row.exam.replaceAll('-','');
 return /^20\d{6}$/.test(base)&&(row.id===base||row.id.startsWith(base+'-')&&/^\d{2,}$/.test(row.id.slice(base.length+1)));
}
const isGeneratedId=row=>!row.idFromUser&&isDateId(row);
const previousPatientCreation=row=>row.previous==='patientSubmitted';
const pendingSubmission=phase=>['patientSubmitted','recordSubmitted','uploadSubmitted'].includes(phase);
const hasSubmissionHistory=phase=>pendingSubmission(phase)||phase==='complete';
const emptyRecord=stage=>stage==='record-empty'||stage==='record-empty-confirmed';
function nextDateId(row, occupied) {
 const base=row.exam.replaceAll('-','');
 let n=2,id;
 do{id=base+'-'+String(n++).padStart(2,'0');}while(occupied.has(P.normalize(id)));
 return id;
}
function prepareDateId(row, id) {
 row.id=id;
 row.registrationCandidate=null;
 row.state='Pendiente';
 row.auditError='ID preparado: '+id+'. Revisa que los datos correspondan al paciente antes de registrar.';
 const flag='ID único asignado por fecha repetida';
 if(!row.flags.includes(flag))row.flags.push(flag);
}
$('prepareRegistration').onclick=()=>{
 if(busy||selected<0)return;
 save();
 const r=rows[selected], candidate=r.registrationCandidate;
 if(!candidate)return;
 const occupied=new Set(candidate.occupied);
 for(const other of rows)if(other!==r&&other.id)occupied.add(P.normalize(other.id));
 if(candidate.newId){
  if(!isGeneratedId(r))return;
  prepareDateId(r,nextDateId(r,occupied));
 }else{
  if((r.previous&&!hasSubmissionHistory(r.previous))||occupied.has(P.normalize(r.id)))return;
  r.registrationCandidate=null;
  r.state='Pendiente';
  r.auditError='Ficha preparada. Revisa los datos antes de confirmar el registro.';
 }
 show(selected);
};
function checked(kind){save();const r=rows[selected];if(!r)throw Error('Selecciona una radiografía.');if(r.initialCheck&&!r.phase&&r.state==='Pendiente'&&r.initialCheck.name!==localName(r)&&!canReuse(r))throw Error('Verifica solo esta ficha antes de continuar.');if(!runnable(r))throw Error('Esta ficha requiere verificación o ya está registrada.');if(!r.id||!r.first||!r.last||!P.validISO(r.exam))throw Error('Completa ID, nombres, apellidos y fecha de examen.');if(kind==='fill'&&(!r.gender||!r.race||!P.validISO(r.birth)||r.birth>r.exam))throw Error('Completa género, raza y fecha válida antes de preparar el paciente.');if(kind==='fill'&&r.birthEstimated&&(r.reportedAge===null||P.age(r.birth,r.exam)!==r.reportedAge))throw Error('La fecha referencial debe conservar la edad original.');if(rows.some((x,i)=>i!==selected&&P.normalize(x.id)===P.normalize(r.id)))throw Error('Hay otro ID igual en la cola. Corrígelo antes de continuar.');return r;}
const delay=ms=>new Promise(r=>setTimeout(r,ms));
// The worker tab is selected once and never inferred from the active tab.
const workStatus=s=>{$('workStatus').textContent=s;};
const workURL=u=>/^https:\/\/(www\.)?webceph\.com\/(?:[a-z]{2}\/)?records(?:\/|$)/i.test(u||'');
async function createWorkTab(){
 if(workOpening)return workOpening;
 workOpening=(async()=>{const w=await chrome.windows.getCurrent();workWindowId=w.id;const t=await chrome.tabs.create({windowId:workWindowId,url:'https://webceph.com/es/records/',active:false});if(!Number.isInteger(t.id))throw Error('No se pudo abrir la pestaña de trabajo.');workTabId=t.id;workStatus('Pestaña de trabajo separada · puedes navegar en otras pestañas.');$('viewWork').disabled=false;return t.id;})();
 try{return await workOpening;}finally{workOpening=null;}
}
async function tab(){
 if(workTabId===null)await createWorkTab();const id=workTabId;
 const end=Date.now()+35000;while(Date.now()<end){if(stopRequested)throw Error('Proceso detenido.');let t;try{t=await chrome.tabs.get(id);}catch{throw Error('Se cerró la pestaña de trabajo. Selecciona nuevamente la carpeta para verificar y recuperar el avance.');}
 if(t.discarded)throw Error('Chrome suspendió la pestaña de trabajo. Ábrela y verifica el avance antes de continuar.');
 if(workURL(t.url)&&t.status!=='loading')return id;
 if(t.status!=='loading'&&!workURL(t.pendingUrl)&&t.url&&!workURL(t.url)&&t.url!=='about:blank')throw Error('La pestaña de trabajo salió de WebCeph. Ábrela y comprueba la sesión.');
 await delay(350);}
 throw Error('WebCeph no terminó de abrir la pestaña de trabajo. Comprueba la sesión y vuelve a verificar.');
}
$('viewWork').onclick=async()=>{try{const id=workTabId===null?await createWorkTab():workTabId;const t=await chrome.tabs.get(id);await chrome.tabs.update(id,{active:true});if(Number.isInteger(t.windowId))await chrome.windows.update(t.windowId,{focused:true});}catch(e){workStatus('Pestaña no disponible. Selecciona nuevamente la carpeta para recuperar el avance.');}};
chrome.tabs.onRemoved.addListener(id=>{if(id!==workTabId)return;stopRequested=true;workStatus('Pestaña de trabajo cerrada. Vuelve a seleccionar la carpeta para recuperar el avance.');$('viewWork').disabled=true;});
let lastCool=0;
const blockedText='WebCeph bloqueó las consultas por un momento (demasiadas solicitudes). Proceso detenido: espera un par de minutos y vuelve a verificar.';
const isBlocked=e=>String(e?.message||e)===blockedText;
// Stop on WebCeph's 403 page; no extra waiting is imposed.
async function send(tid,kind,r,extra={}){const ans=await sendRaw(tid,kind,r,extra);if(ans?.stage==='blocked')throw Error(blockedText);return ans;}
async function sendRaw(tid,kind,r,extra={}){if(stopRequested)throw Error('Proceso detenido. No se repetirán envíos ya solicitados.');if(tid!==workTabId)throw Error('La pestaña no pertenece a este lote.');const t=await chrome.tabs.get(tid);if(t.discarded)throw Error('Chrome suspendió la pestaña de trabajo. Verifica antes de continuar.');if(!workURL(t.url))throw Error('La pestaña de trabajo dejó de estar en los registros de WebCeph.');const data=Object.fromEntries(fields.map(k=>[k,r[k]]));data.fileDate=r.fileDate;const payload={source:'roca-import-pilot',kind,data,...extra};let ans;try{ans=await chrome.tabs.sendMessage(tid,payload);}catch(e){if(!/receiving end does not exist|could not establish connection/i.test(e.message))throw e;await chrome.scripting.executeScript({target:{tabId:tid},files:['importador-webceph.js']});ans=await chrome.tabs.sendMessage(tid,payload);}if(!ans?.ok){const err=Error(ans?.message||'WebCeph no respondió.');err.rejected=ans?.ok===false;throw err;}return ans;}
async function poll(tid,kind,r,wanted,ms=40000){const end=Date.now()+ms;while(Date.now()<end){if(stopRequested)throw Error('Proceso detenido.');let a;try{a=await send(tid,kind,r);}catch(e){if(!/message port closed|frame was removed|document unloaded|receiving end|cannot access|could not establish/i.test(e.message))throw e;}if(a&&wanted.includes(a.stage))return a;await delay(450);}throw Error('WebCeph no confirmó '+kind+'. No se repetirá el envío. Abre el paciente/registro correcto y pulsa Registrar para continuar.');}
function lock(on){busy=on;$('files').disabled=on;$('queue').disabled=on;$('search').disabled=on;for(const k of fields)$(k).disabled=on;for(const b of document.querySelectorAll('button'))if(b.id!=='stop'&&b.id!=='viewWork')b.disabled=on;$('stop').hidden=!on||auditBusy;if(!on&&rows[selected])$('register').disabled=!runnable(rows[selected]);$('auditStop').hidden=!(on&&auditBusy);$('auditStop').disabled=false;}
async function fileData(r){checkSource(r);if(r.file.size>15*1024*1024)throw Error('Archivo mayor de 15 MB: carga manual necesaria.');const data=await new Promise((res,rej)=>{const f=new FileReader();f.onload=()=>res(String(f.result).split(',')[1]);f.onerror=rej;f.readAsDataURL(r.file);});checkSource(r);return {name:r.file.name,type:r.file.type||(/\.png$/i.test(r.file.name)?'image/png':'image/jpeg'),data};}
function stopAtIdConflict(r, result) {
 if(result.stage!=='id-conflict')return;
 r.phase='';
 r.auditStage='';
 r.auditPage='';
 r.auditOpenUrl='';
 const notice=result.message+' Pulsa «Verificar solo esta ficha» para volver a comprobar el ID.';
 r.auditError=notice;
 r.state=r.previous?'Revisar envío anterior':'Revisar coincidencia';
 show(selected);
 throw Error(notice);
}
async function waitForUploadedImage(tid,row,target,{settle=0,timeout=18000}={}){
 const started=Date.now();
 let nextOpen=started+settle,opened=0,interval=550;
 while(Date.now()<started+timeout){
  if(stopRequested)throw Error('Proceso detenido.');
  try{
   const current=await chrome.tabs.get(tid);
   if(current.status!=='loading'){
    if((await send(tid,'verify',row,{target})).stage==='image')return true;
    if(opened<2&&Date.now()>=nextOpen){
     const result=await send(tid,'openVerification',row,{target});
     if(result.stage==='unrelated')return false;
     if(result.stage==='opening')opened++;
     nextOpen=Date.now()+(result.stage==='opening'?6500:1500);
    }
   }
  }catch(e){if(!navTransient(e))throw e;}
  await delay(Math.min(interval,Math.max(0,started+timeout-Date.now())));
  interval=Math.min(2200,interval+550);
 }
 return false;
}
async function waitForSlot(tid,r){
 const until=Date.now()+15000;
 let stable=0;
 while(Date.now()<until){
  if(stopRequested)throw Error('Proceso detenido.');
  let stage,reason;
  try{({stage,reason}=await send(tid,'auditCase',r));}
  catch(e){if(!navTransient(e))throw e;}
  if(stage==='image'||(stage==='review'&&Date.now()>until-12000))throw Error(stage==='image'?'WebCeph ya muestra una imagen.':reason||'No se pudo distinguir el registro. Recarga WebCeph y verifica la ficha abierta.');
  stable=stage==='record-empty-confirmed'?stable+1:0;
  if(stable===2)return;
  await delay(500);
 }
 throw Error('WebCeph no confirmó que el espacio para la telerradiografía estuviera vacío.');
}
async function uploadCurrent(tid,r,file){
 const original=(await chrome.tabs.get(tid)).url;
 for(let attempt=0;attempt<2;attempt++){
  if(attempt){
   msg('3/4 · Comprobando automáticamente la casilla lateral de esta ficha…');
   await waitForSlot(tid,r);
   if((await chrome.tabs.get(tid)).url!==original||(await send(tid,'confirmationTarget',r)).url!==r.uploadTarget)
    throw Error('Cambió el destino de la radiografía.');
  }
  if(stopRequested)throw Error('Proceso detenido.');
  msg('3/4 · Cargando la telerradiografía lateral…');
  checkpoint(r,'uploadSubmitted');r.phase='uploadSubmitted';
  let result;
  try{result=await send(tid,'upload',r,{file,requireEmpty:true,expectedUrl:original});}
  catch(e){if(navTransient(e)||!e.rejected)return;throw e;}
  if(result.stage!=='picker-missed')return;
  // El selector nunca recibió el archivo. Solo en este caso se permite reabrirlo.
  r.phase='record';checkpoint(r,'recordSubmitted');
 }
 throw Error('WebCeph no abrió el selector. Usa Subir en el registro actual.');
}
async function run(){if(busy)return;stopRequested=false;let r;try{r=checked('fill');const sig=JSON.stringify(fields.map(k=>r[k]));if(r.phase&&r.signature!==sig)throw Error('La ficha cambió después de iniciar. No se reanudará con datos distintos. Revisa manualmente el registro.');if(complete(r))throw Error('Esta ficha ya tiene una carga detectada.');lock(true);const tid=await tab();const file=await fileData(r);
if(!r.phase&&(r.auditStage==='patient-only'||emptyRecord(r.auditStage))){
 if(r.auditOpenUrl){
  const current=await chrome.tabs.get(tid);
  if(current.url!==r.auditOpenUrl)throw Error('Cambió la ficha abierta. Vuelve a verificarla.');
 }else{
  if(!r.auditPage)throw Error('Verifica nuevamente la ficha existente.');
  await goListPage(tid,r.auditPage,r);
  await poll(tid,'locate',r,['patient'],45000);
 }
 const a=await send(tid,'auditCase',r);if(a.stage!==r.auditStage)throw Error('Cambió el estado de la ficha existente. Verifica nuevamente.');r.signature=sig;r.phase=emptyRecord(a.stage)?'record':'patient';}
if(!r.phase){const resume=await send(tid,'resumeCheck',r);if(resume.stage==='patient'){r.signature=sig;r.phase='patient';msg('Paciente existente verificado. Continuando sin volver a crearlo.');}else if(resume.stage==='existing-record'){throw Error('El paciente ya tiene registro en esa fecha. Comprueba la radiografía existente antes de cargar; no se sobrescribirá.');}else if(resume.stage!=='list'){throw Error('Abre la lista o la ficha existente que coincida con ID y nombre.');}}
if(!r.phase){msg('1/4 · Abriendo y completando Nuevo paciente…');const a=await send(tid,'fill',r);stopAtIdConflict(r,a);msg(a.message);r.signature=sig;r.phase='consent';}
if(r.phase==='consent'){msg('1/4 · Datos comprobados. Registrando con el consentimiento confirmado en el panel…');checkpoint(r,'patientSubmitted');r.phase='patientSubmitted';let result;try{result=await send(tid,'create',r,{authorization:true});}catch(e){if(e.rejected)r.phase='consent';throw e;}stopAtIdConflict(r,result);}
if(r.phase==='patientSubmitted'){msg('2/4 · Buscando al paciente creado…');const result=await poll(tid,'locate',r,['patient','id-conflict'],45000);stopAtIdConflict(r,result);r.phase='patient';}
if(r.phase==='patient'){
 msg('2/4 · Añadiendo registro con la fecha de la radiografía…');
 checkpoint(r,'recordSubmitted');r.phase='recordSubmitted';
 try{await send(tid,'record',r);}catch(e){if(!navTransient(e))throw e;}
}
if(r.phase==='recordSubmitted'){await poll(tid,'recordStatus',r,['record'],45000);r.phase='record';}
if(r.phase==='record'){
 msg('3/4 · Esperando que WebCeph habilite la telerradiografía de esta ficha…');
 await waitForSlot(tid,r);
 r.uploadTarget=(await send(tid,'confirmationTarget',r)).url;
 if(!r.uploadTarget)throw Error('No se identificó la ficha de destino.');
 await uploadCurrent(tid,r,file);
}
if(r.phase==='uploadSubmitted'){
 msg('4/4 · Verificando solo la radiografía actual en WebCeph…');
 if(!await waitForUploadedImage(tid,r,r.uploadTarget,{settle:6500,timeout:45000})){
  throw Error('WebCeph aún no muestra la radiografía en el registro esperado.');
 }
 checkpoint(r,'complete',await proofFor(r));r.phase='complete';r.state='Carga detectada';
 show(selected);await advanceAfterUpload(tid,r);return;
}
}catch(e){
 if(r?.phase==='record'){
  r.phase='';
  r.state='Registro por comprobar';
  r.auditError=(e.message||String(e))+' No se envió el archivo en este intento. Pulsa «Verificar ficha abierta» para continuar.';
  show(selected);
 }else if(r?.phase==='uploadSubmitted'){
  r.phase='';
  r.state='Revisar envío anterior';
  r.auditError=(e.message||String(e))+' Pulsa «Verificar solo esta ficha» para comprobar la carga.';
  show(selected);
 }else if(r?.phase==='recordSubmitted'){
  r.phase='';
  r.state='Revisar envío anterior';
  r.auditError='WebCeph no confirmó el registro de la fecha indicada. Pulsa «Verificar solo esta ficha» para revisar el intento.';
  show(selected);
 }else if(r?.phase==='patientSubmitted'){
  r.phase='';
  r.state='Revisar envío anterior';
  r.auditError='WebCeph no confirmó la creación. Pulsa «Verificar solo esta ficha» para recuperar el registro.';
  show(selected);
 }else msg(e.message||String(e));
 $('message').scrollIntoView({block:'nearest'});
}finally{lock(false);}}
// Navigation is read-only and never resubmits a completed patient.
function nextPending(){
 const pending=r=>!complete(r)&&r.state!=='Omitida';
 const next=rows.findIndex((r,i)=>i>selected&&pending(r));
 return next<0?rows.findIndex(pending):next;
}
async function advanceAfterUpload(tid,r){
 if(rows[selected]!==r||r.phase!=='complete'||r.state!=='Carga detectada')throw Error('No se confirmó la ficha actual.');
 if(stopRequested)throw Error('Carga detectada. Proceso detenido; pulsa Volver a lista y continuar para avanzar.');
 const t=await chrome.tabs.get(tid),u=new URL(t.url);if(!/^https:\/\/(www\.)?webceph\.com$/.test(u.origin))throw Error('La pestaña dejó de estar en WebCeph.');
 const prefix=u.pathname.match(/^\/(?:[a-z]{2}\/)?records\//i)?.[0];if(!prefix)throw Error('No se encontró la ruta de lista. Vuelve a WebCeph y continúa.');
 msg('✓ Radiografía confirmada. Preparando la siguiente ficha…');
 if(u.pathname!==prefix&&t.url!==r.uploadTarget){const check=await send(tid,'verify',r,{target:r.uploadTarget});if(check.stage!=='image')throw Error('La carga está confirmada. Abre la lista de pacientes para continuar.');}
 await goListPage(tid,u.origin+prefix,r);if(stopRequested)throw Error('Proceso detenido.');
 const i=nextPending();
 if(i>=0){
  $('search').value='';show(i);
  const n=rows[i];
  if(runnable(n))msg('✓ Radiografía cargada. Siguiente ficha lista: revísala y pulsa Registrar.');
  else if(!n.previous&&!n.auditError&&!n.hashError&&!n.sameFile&&n.first&&n.last){
   // New file: check it automatically (two filtered searches) once this upload releases the panel.
   msg('✓ Radiografía cargada. Verificando la siguiente ficha…');
   setTimeout(()=>{if(!busy&&rows[selected]===n&&!runnable(n))audit(true);},5000);
  }
  else if(!n.auditError)msg('✓ Radiografía cargada. La siguiente ficha necesita revisión: pulsa «Verificar solo esta ficha».');
  $('detail').scrollIntoView({block:'start'});
 }else{msg('✓ No quedan fichas pendientes. Revisa las cargas y las fichas omitidas.');render();}
}
$('register').onclick=run;$('stop').onclick=()=>{stopRequested=true;msg('Deteniendo…');};
$('skip').onclick=async()=>{if(busy||selected<0)return;stopRequested=false;save();const r=rows[selected];if(r.state==='Ya se encuentra registrada'){const i=nextPending();if(i>=0)show(i);else msg('No quedan fichas listas para continuar.');return;}if(r.state==='Carga detectada'){lock(true);try{await advanceAfterUpload(await tab(),r);}catch(e){msg(e.message);}finally{lock(false);}return;}if(r.phase){msg('Esta ficha tiene un proceso iniciado. Verifica el registro y reanuda antes de omitirla.');return;}r.state='Omitida';const i=nextPending();if(i>=0)show(i);else{show(selected);msg('No quedan fichas pendientes en esta sesión.');}render();};

const auditMsg=s=>{$('auditStatus').textContent=s;};
function listURL(url){const u=new URL(url);if(!/^https:\/\/(www\.)?webceph\.com$/.test(u.origin))throw Error('La pestaña no está en WebCeph.');const prefix=u.pathname.match(/^\/(?:[a-z]{2}\/)?records\//i)?.[0];if(!prefix)throw Error('Abre la lista de pacientes de WebCeph.');return u.origin+prefix;}
function atListPage(raw,target){
 try{
  const current=new URL(raw);
  if(current.origin!==target.origin||current.pathname!==target.pathname)return false;
  const listParams=url=>{
   const params=new URLSearchParams(url.search);
   if(!params.has('page'))params.set('page','1');
   params.sort();
   return params.toString();
  };
  return listParams(current)===listParams(target);
 }catch{return false;}
}
const navTransient=e=>/navigation rejected|message port closed|frame was removed|document unloaded|receiving end|cannot access|could not establish|tab was closed|no frame/i.test(e.message||String(e));
async function goListPage(tid,page,r){const target=new URL(page);if(tid!==workTabId)throw Error('Pestaña de trabajo incorrecta.');const t=await chrome.tabs.get(tid);if(listURL(t.url)!==target.origin+target.pathname||target.hash)throw Error('Ruta de lista no válida.');
 async function arrived(ms){let end=Date.now()+ms;while(Date.now()<end){if(stopRequested)throw Error('Proceso detenido.');const a=await chrome.tabs.get(tid);if(a.discarded)throw Error('Chrome suspendió la pestaña de trabajo.');if(!workURL(a.url)&&a.status!=='loading')throw Error('WebCeph salió de los registros. Comprueba la sesión.');if(a.status!=='loading'&&atListPage(a.url,target)){try{const reply=await send(tid,'ping',r);if(reply.stage==='rate-limited'){await coolDown(tid);end=Date.now()+ms;continue;}if(reply.stage==='list'){const now=await chrome.tabs.get(tid);if(now.status!=='loading'&&atListPage(now.url,target))return true;}}catch(e){if(!navTransient(e))throw e;}}await delay(350);}return false;}
 if(atListPage(t.url,target)&&await arrived(1500))return;
 // Prefer in-document navigation; the browser may reject tabs.update while a
 // background tab is navigating. Only retry this read-only operation.
 let last='';for(let attempt=0;attempt<2;attempt++){if(stopRequested)throw Error('Proceso detenido.');try{if(attempt===0)await send(tid,'navigateList',r,{url:target.href});else await chrome.tabs.update(tid,{url:target.href});}catch(e){if(!navTransient(e))throw e;last=e.message;}
 if(await arrived(12000))return;}
 throw Error('No se pudo abrir la página de lista '+(target.searchParams.get('page')||'1')+' en la pestaña de trabajo. '+(last?'Chrome: '+last+'. ':'')+'Pulsa Ver pestaña de trabajo y luego Verificar registros.');}
async function auditPage(tid,items,prior=null){let end=Date.now()+30000,cools=0;while(Date.now()<end){if(stopRequested)throw Error('Verificación detenida.');let a;try{a=await send(tid,'auditList',items[0],{items:items.map(r=>({id:r.id,first:r.first,last:r.last,exam:r.exam,fileDate:r.fileDate,generatedId:isGeneratedId(r)}))});}catch(e){if(!/message port closed|frame was removed|document unloaded|receiving end|could not establish/i.test(e.message))throw e;}if(a?.stage==='rate-limited'){await coolDown(tid);end=Date.now()+30000;continue;}if(a?.stage==='list'&&a.token!==prior)return a;await delay(300);}throw Error('No se confirmó la página de pacientes.');}
// One 60 s pause is allowed; a second 429 within 5 minutes stops the process.
async function coolDown(tid){if(Date.now()-lastCool<5*60000)throw Error(blockedText);lastCool=Date.now();for(let s=60;s>0;s--){if(stopRequested)throw Error('Verificación detenida.');auditMsg('WebCeph pidió esperar (demasiadas consultas). Reintento en '+s+' s…');await delay(1000);}await chrome.tabs.reload(tid);await delay(1500);}
async function applyAuditOutcome(r, result, where) {
 if(result.stage==='old-date'){
  r.state='Registro por comprobar';
  r.auditError='Ya hay un registro con la fecha del archivo ('+r.fileDate+'). Comprueba la imagen existente antes de usar el año de toma. No se creó otra ficha.';
  return;
 }
 if(result.stage==='image'&&r.datePending){
  r.state='Registro por comprobar';
  r.auditError='Hay una imagen en la fecha propuesta. Confirma la fecha impresa y verifica solo esta ficha.';
  return;
 }
 if(result.stage==='image'){
  const proof=await proofFor(r);
  const prior=history()[r.hash];
  if(!r.hash||r.sameFile||r.hashError||prior?.phase!=='complete'||prior.proof!==proof){
   r.state='Imagen por comparar';
   r.auditError='WebCeph muestra una imagen, pero falta confirmar que corresponde a este archivo. Compara la radiografía con la ficha abierta antes de confirmar.';
   return;
  }
  r.state='Ya se encuentra registrada';
 }else if(result.stage==='patient-only'||emptyRecord(result.stage)){
  const previousConfirmed=r.previous==='complete';
  if((previousConfirmed&&result.stage==='record-empty')||(r.previous==='uploadSubmitted'&&result.stage!=='record-empty-confirmed')){
   r.state='Revisar envío anterior';
   r.auditError='No se ha comprobado que el registro esté vacío. Abre Digitalización en la fecha indicada y usa «Verificar ficha abierta».';
  }else{
   r.auditStage=result.stage;
   r.auditPage=where.page||'';
   r.auditOpenUrl=where.url||'';
   r.state=emptyRecord(result.stage)?'Registro sin radiografía':'Paciente sin registro';
   if(previousConfirmed&&result.stage==='patient-only'){
    r.auditError='El paciente existe y la fecha indicada no figura en su ficha. Revisa la fecha y confirma para volver a agregar el registro.';
   }else if(previousConfirmed||r.previous==='uploadSubmitted'){
    r.auditError='WebCeph muestra el registro vacío. Revisa la fecha y confirma para continuar la carga.';
   }
  }
 }else{
  r.state='Registro por comprobar';
  r.auditError='Abre el paciente correcto y selecciona el registro de la fecha exacta.';
 }
}

// Read-only: filter a freshly loaded WebCeph list; trust only a changed, single-page result.
async function searchList(tid,base,r,q){
 try{
  await delay(2000);await goListPage(tid,base,r);
  const before=(await auditPage(tid,[r])).token;
  if((await send(tid,'searchPatient',{...r,query:q})).stage!=='search-filled')return {result:'unknown'};
  for(let t=0;t<24;t++){
   await delay(500);
   const a=await auditPage(tid,[r]);
   if(a.token===before)continue;
   if(a.pagination==='next')return {result:'unknown'};
   return {result:a.results[0]?.stage==='not-visible'?'absent':'seen',occupied:a.occupiedIds||[]};
  }
 }catch(e){if(stopRequested||isBlocked(e))throw e;}
 return {result:'unknown'};
}
// Without the full list: first surname absent and the ID free (or a new date ID) means ready to register.
async function quickAbsent(tid,base,r,reserved){
 const q=String(r.last||'').trim().split(/\s+/)[0]||'';
 if(q.length<3||!r.first)return {result:'unknown'};
 const byName=await searchList(tid,base,r,q);
 if(byName.result!=='absent')return {result:byName.result,q};
 const byId=await searchList(tid,base,r,r.id);
 if(byId.result==='unknown')return {result:'unknown',q};
 for(const id of byId.occupied)reserved.add(P.normalize(id));
 if(reserved.has(P.normalize(r.id))){
  if(!isGeneratedId(r))return {result:'unknown',q};
  prepareDateId(r,nextDateId(r,reserved));
 }
 reserved.add(P.normalize(r.id));
 return {result:'absent',q};
}
async function inspectListedRecord(tid, row, page) {
 await goListPage(tid,page,row);
 const screen=await auditPage(tid,[row]);
 const match=screen.results[0];
 if(match?.stage!=='match'||P.normalize(match.id||row.id)!==P.normalize(row.id)){
  throw Error('No se encontró nuevamente la ficha con el ID verificado.');
 }
 await poll(tid,'locate',row,['patient'],18000);
 const result=await poll(tid,'auditCase',row,['image','patient-only','record-empty','record-empty-confirmed','check-image','review','old-date'],18000);
 return inspectRecordImage(tid,row,result);
}
async function inspectRecordImage(tid,row,result){
 const priorImage=row.previous==='uploadSubmitted'||row.previous==='complete';
 if(result.stage!=='check-image'&&!(result.stage==='record-empty'&&priorImage))return result;
 const {url}=await send(tid,'confirmationTarget',row);
 if(url&&await waitForUploadedImage(tid,row,url,{timeout:12000}))return {stage:'image'};
 return result.stage==='record-empty'?result:{stage:'review'};
}

async function auditOpenedRecord() {
 if(busy||selected<0)return;
 save();
 const r=rows[selected];
 if(!r.id||!r.first||!r.last||!P.validISO(r.exam)||r.hashError||r.sameFile){
  msg('Completa la identidad y la fecha. Revisa si la imagen está duplicada en la cola.');return;
 }
 if(r.phase&&!hasSubmissionHistory(r.phase)){
  msg('Esta ficha tiene un proceso iniciado. Revisa su estado antes de continuar.');return;
 }
 stopRequested=false;lock(true);
 const previousTab=workTabId;
 let confirmedTab=false;
 try{
  const [active]=await chrome.tabs.query({active:true,currentWindow:true});
  if(active?.id&&workURL(active.url)&&new URL(active.url).pathname!==new URL(listURL(active.url)).pathname){
   workTabId=active.id;
  }
  if(workTabId===null)throw Error('Abre el paciente en WebCeph y vuelve a pulsar «Verificar ficha abierta».');
  const tid=await tab();
  const t=await chrome.tabs.get(tid);
  if(new URL(t.url).pathname===new URL(listURL(t.url)).pathname)throw Error('Abre la ficha del paciente en la pestaña de trabajo.');
  let result=r.uploadTarget?await send(tid,'verify',r,{target:r.uploadTarget}):{stage:'waiting'};
  if(result.stage!=='image'){
   for(let attempt=0;attempt<10;attempt++){
    result=await send(tid,'auditCase',r);
    if(result.stage!=='waiting')break;
    await delay(400);
   }
  }
  if(result.stage==='waiting')throw Error('No pude confirmar el nombre, el ID o la fecha en la ficha abierta. Copia el ID tal como figura en WebCeph.');
  result=await inspectRecordImage(tid,r,result);
  const confirmed=await chrome.tabs.get(tid);
  confirmedTab=['image','patient-only','record-empty','record-empty-confirmed'].includes(result.stage);
  if(confirmedTab&&tid!==previousTab){
   $('viewWork').disabled=false;
   workStatus('Ficha comprobada en la pestaña de WebCeph abierta.');
  }
  r.phase='';r.auditStage='';r.auditPage='';r.auditOpenUrl='';r.auditError='';
  await applyAuditOutcome(r,result,{url:confirmed.url});
  show(selected);
  if(!r.auditError)msg('Ficha verificada · '+r.state+'.');
 }catch(e){msg(e.message||String(e));}
 finally{
  if(!confirmedTab)workTabId=previousTab;
  lock(false);render();
 }
}

async function audit(onlySelected=false){
 if(busy||!rows.length)return;
 save();
 const selection=selected;
 const scoped=onlySelected?rows.slice(selection,selection+1):rows;
 const items=scoped.filter(r=>
  (!r.phase||pendingSubmission(r.phase)||r.phase==='complete')&&r.id&&P.validISO(r.exam));
 if(!items.length){
  const notice='No hay fichas pendientes con datos suficientes para verificar en esta selección.';
  auditMsg(notice);if(onlySelected)msg(notice);return;
 }
 const words=new Set();
 let indexed=true;
 if(!onlySelected)batchIndex=null;
 for(const r of items)delete r.initialCheck;
 // Keep the saved checkpoint until another submission or existing image is confirmed.
 for(const r of items)if(pendingSubmission(r.phase))r.phase='';
 stopRequested=false;auditBusy=true;lock(true);
 const progress=text=>{auditMsg(text);if(onlySelected)msg(text);};
 progress(onlySelected?'Verificando esta ficha en WebCeph…':'Verificando el lote en WebCeph…');
 let tid,base,coverage=false,scanned=0,scanError='';const found=new Map(),occupied=new Set(),idCounts=new Map(),collisions=new Map();try{
 if(workTabId!==null){try{await chrome.tabs.get(workTabId);}catch{workTabId=null;}}
 tid=await tab();
 if(onlySelected&&items[0].previous==='uploadSubmitted'&&items[0].uploadTarget){
  const r=items[0];
  if(await waitForUploadedImage(tid,r,r.uploadTarget,{timeout:12000})){
   r.auditError='';
   await applyAuditOutcome(r,{stage:'image'},{});
   show(selection);
   progress('Radiografía detectada en WebCeph.');
   return;
  }
 }
 // An interrupted form can cover the list. Verify in a fresh tab and leave the form untouched.
 if((await send(tid,'ping',items[0])).stage==='patient-form-open')tid=await createWorkTab();
 const t=await chrome.tabs.get(await tab());
 base=listURL(t.url);
 for(const r of items){
  if(r.previous==='complete'||r.phase==='complete'){r.phase='';r.uploadTarget='';}
  r.auditStage='';r.auditPage='';r.auditOpenUrl='';r.auditError='';r.webIdentity=null;r.registrationCandidate=null;r.editedIdentity=false;
  r.state=r.previous?'Revisar envío anterior':'Por verificar';
 }
 // A single new file: two filtered searches instead of paging the whole list.
 if(onlySelected&&!items[0].previous&&!items[0].hashError&&!items[0].sameFile){
  const r=items[0],reserved=new Set();
  for(const x of rows)if(x!==r&&x.id)reserved.add(P.normalize(x.id));
  progress('Buscando por apellido e ID en WebCeph…');
  const s=await quickAbsent(tid,base,r,reserved);
  if(s.result==='absent'){
   r.state='Pendiente';
   r.auditError='No apareció al buscar «'+s.q+'» ni el ID '+r.id+' en WebCeph. Ficha lista para registrar; revisa los datos.';
   await goListPage(tid,base,r);show(selection);return;
  }
 }
 await goListPage(tid,base,items[0]);let prior=null;const tokens=new Set();
 try{for(let p=0;p<100;p++){const a=await auditPage(tid,items,prior);if(tokens.has(a.token))break;tokens.add(a.token);scanned++;const page=(await chrome.tabs.get(tid)).url;
 if(!Array.isArray(a.indexWords))indexed=false;
 else for(const word of a.indexWords)words.add(word);
 for(const id of a.occupiedIds||[]){const key=P.normalize(id);occupied.add(key);idCounts.set(key,(idCounts.get(key)||0)+1);}
 a.results.forEach((result,i)=>{if(result.stage==='not-visible')return;const r=items[i],id=result.id||r.id;if(result.stage==='id-collision'){if(!collisions.has(r))collisions.set(r,new Set());collisions.get(r).add(P.normalize(id));occupied.add(P.normalize(id));return;}const old=found.get(r);if(old)found.set(r,{stage:'conflict'});else found.set(r,{stage:result.stage,page,id,identity:result.identity});if(result.stage==='match')occupied.add(P.normalize(id));});
 progress(`${onlySelected?'Buscando solo esta ficha':'Revisando el lote'} · página ${scanned}`);if(a.pagination==='end'){coverage=true;break;}if(a.pagination!=='next')break;prior=a.token;await delay(1500);await send(tid,'auditNext',items[0]);}}catch(e){if(stopRequested||!scanned)throw e;scanError=e.message||String(e);coverage=false;}
 let k=0;for(const [r,hit] of found){if(stopRequested)throw Error('Verificación detenida.');progress(`Comprobando fichas existentes: ${++k}/${found.size}`);
 if(hit.stage==='id-match'&&hit.identity&&(idCounts.get(P.normalize(hit.id))||0)<=1){
  r.state='Identidad por confirmar';
  r.webIdentity=hit.identity;
  const official=`${hit.identity.last}, ${hit.identity.first}`;
  const guidance='Si es la misma persona, pulsa «Usar el nombre de WebCeph».';
  r.auditError=`ID ${hit.id} encontrado. En WebCeph figura como ${official}. ${guidance}`;
  try{
   const row={...r,...hit.identity};
   const result=await inspectListedRecord(tid,row,hit.page);
   if(result.stage==='image'){
    r.state='Imagen existente por ID';
    r.auditError=`Ese ID ya muestra una radiografía en esta fecha. En WebCeph figura como ${official}. ${guidance}`;
   }
  }catch(e){if(stopRequested)throw e;}
  render();
  continue;
 }
 if(hit.stage!=='match'||(!coverage&&hit.id!==r.id)||collisions.get(r)?.has(P.normalize(hit.id))||(idCounts.get(P.normalize(hit.id))||0)>1){r.state='Revisar coincidencia';r.auditError='Compara el nombre completo y el ID con la ficha existente en WebCeph. Si el ID es distinto, copia el que figura en WebCeph y verifica esta ficha otra vez.';continue;}if(hit.id!==r.id){r.id=hit.id;r.idFromUser=true;if(!r.flags.includes('ID existente recuperado de WebCeph'))r.flags.push('ID existente recuperado de WebCeph');}try{
 const c=await inspectListedRecord(tid,r,hit.page);
 await applyAuditOutcome(r,c,{page:hit.page});
 }catch(e){r.state='Registro por comprobar';r.auditError=e.message||String(e);if(stopRequested)throw e;}render();}
 // Do not treat a missing patient as permission to repeat a previous submission.
 const candidates=items.filter(r=>!found.has(r)&&!r.hashError&&(!r.previous||hasSubmissionHistory(r.previous)));
 const reserved=new Set(occupied);
 for(const r of rows)if(!candidates.includes(r)&&r.id)reserved.add(P.normalize(r.id));
 for(const r of candidates){
  if(!r.first||!r.last){
   r.auditError='Completa el nombre y el apellido y verifica la ficha antes de registrar.';
   continue;
  }
  const duplicateName=rows.some(x=>x!==r&&P.normalize(x.last+' '+x.first)===P.normalize(r.last+' '+r.first)&&x.exam===r.exam);
  if(duplicateName||r.sameFile){
   r.state='Revisar coincidencia';
   r.auditError='Hay una coincidencia dentro del lote. Revisa esta ficha antes de registrar.';
   continue;
  }
  const idOccupied=reserved.has(P.normalize(r.id));
  const knownCollision=collisions.has(r)&&isGeneratedId(r);
  if(r.previous&&!previousPatientCreation(r)){
   r.state='Revisar envío anterior';
   if(!idOccupied||knownCollision){
    r.registrationCandidate={occupied:[...reserved],newId:knownCollision};
    r.auditError='La revisión no encontró al paciente. Usa «Buscar paciente en WebCeph» y comprueba el nombre y el ID. Si confirmas que el paciente no existe, puedes preparar el registro.';
   }else{
    r.auditError='El ID ingresado está ocupado. Busca al paciente y verifica su ficha.';
   }
   continue;
  }
  if(!coverage&&!r.previous&&!idOccupied&&!knownCollision&&!stopRequested){
   progress('Buscando por apellido e ID en WebCeph: '+r.last);
   const s=await quickAbsent(tid,base,r,reserved);
   if(s.result==='absent'){
    r.state='Pendiente';
    r.auditError='No apareció al buscar «'+s.q+'» en WebCeph. Ficha lista para registrar; revisa los datos.';
    continue;
   }
   if(s.result==='seen'){
    r.state='Revisar coincidencia';
    r.auditError='Al buscar «'+s.q+'» apareció un paciente parecido. Ábrelo en la pestaña de trabajo y pulsa «Verificar ficha abierta».';
    continue;
   }
  }
  if(!coverage){
   r.state=r.previous?'Revisar envío anterior':'Por verificar';
   r.auditError='La lista quedó incompleta. Si el paciente ya existe, ábrelo en la pestaña de trabajo y pulsa «Verificar ficha abierta».';
   if(!r.previous&&!idOccupied){
    r.registrationCandidate={occupied:[...reserved],newId:false};
    r.auditError='No se revisó toda la lista de WebCeph. Pulsa «Buscar paciente en WebCeph» (busca por apellido); si no aparece, pulsa «Ya comprobé que no existe · preparar registro».';
   }
   if(knownCollision||previousPatientCreation(r)&&!idOccupied){
    r.registrationCandidate={occupied:[...reserved],newId:knownCollision};
    r.auditError=knownCollision
     ?'El ID de la fecha pertenece a otra persona. Si comprobaste que este paciente aún no existe, pulsa «Es otro paciente · preparar nuevo ID».'
     :'WebCeph no confirmó la creación y la lista quedó incompleta. Si buscaste al paciente en WebCeph y confirmaste que no existe, puedes preparar el registro desde aquí.';
   }
   continue;
  }
  if(idOccupied){
   if(!isGeneratedId(r)){
    r.state='Revisar coincidencia';
    r.auditError='El ID ingresado ya está ocupado. Verifica la ficha del paciente.';
    continue;
   }
   prepareDateId(r,nextDateId(r,reserved));
  }else if(previousPatientCreation(r)){
   r.auditError='No encontré al paciente en la lista completa de WebCeph. La ficha está lista para registrar.';
  }
  reserved.add(P.normalize(r.id));
  r.state='Pendiente';
 }
 for(const r of items){
  if(r.state==='Revisar envío anterior'&&!r.auditError){
   r.auditError='Quedó un intento anterior pendiente de verificación. Busca al paciente en WebCeph y abre su ficha.';
  }
 }
 await goListPage(tid,base,items[0]);
 if(!onlySelected&&coverage&&indexed&&!scanError&&!stopRequested){
  batchIndex={tab:tid,words};
  for(const r of candidates){
   if(r.previous||r.hashError||r.sameFile||occupied.has(P.normalize(r.id))||
      (r.state!=='Pendiente'&&r.first&&r.last))continue;
   r.initialCheck={index:batchIndex,id:r.id,exam:r.exam,name:r.first&&r.last?localName(r):''};
  }
 }
 const next=nextPending();
 if(onlySelected)show(selection);
 else if(rows[selection]&&!complete(rows[selection])&&rows[selection].state!=='Omitida')show(selection);
 else if(next>=0)show(next);
 else if(rows[selection])show(selection);
 auditMsg(`${scanned} página(s) revisadas · ${items.filter(complete).length} confirmadas en esta revisión (${items.length} fichas). ${coverage?'Fin de paginación identificado.':'Cobertura no confirmada: verifica duplicados no visibles antes de registrar.'} ${scanError?'Verificación parcial: '+scanError+' ':''}Compara visualmente las imágenes existentes.`);
 if(onlySelected&&!rows[selection]?.auditError)msg('Verificación terminada. '+rows[selection].state+'.');
 }catch(e){
  const error=e.message||String(e);
  for(const r of items)if(!complete(r)&&!r.auditStage&&r.state!=='Revisar coincidencia'&&r.state!=='Revisar envío anterior'){
   r.state='Por verificar';r.auditError=error;
  }
  if(tid&&base&&!stopRequested)try{await goListPage(tid,base,items[0]);}catch{}
  const next=nextPending();
  if(onlySelected)show(selection);
  else if(next>=0)show(next);
  else if(rows[selection])show(selection);
  progress(error);
 }finally{auditBusy=false;lock(false);render();}
}
$('audit').onclick=()=>audit();$('auditSelected').onclick=()=>audit(true);$('auditOpen').onclick=auditOpenedRecord;$('auditStop').onclick=()=>{stopRequested=true;auditMsg('Deteniendo verificación…');};

$('findRecoveryPatient').onclick=async()=>{
 if(busy||selected<0)return;
 const r=rows[selected];
 stopRequested=false;lock(true);
 try{
  const tid=await tab(),current=await chrome.tabs.get(tid);
  const base=listURL(current.url);
  if(new URL(current.url).pathname!==new URL(base).pathname)await goListPage(tid,base,r);
  const stage=(await send(tid,'searchPatient',r.previous?r:{...r,query:r.last})).stage;
  const active=await chrome.tabs.update(tid,{active:true});
  if(Number.isInteger(active.windowId))await chrome.windows.update(active.windowId,{focused:true});
  msg((stage==='search-filled'?'Busca también por nombre si el ID no aparece.':'Busca por el ID o por el nombre en WebCeph.')+' Abre la ficha y pulsa «Verificar ficha abierta».');
 }catch(e){msg(e.message||String(e));}
 finally{lock(false);}
};
