(()=>{'use strict';
if(globalThis.__rocaImport011)return;globalThis.__rocaImport011=true;
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim().toLowerCase();
const label=n=>norm(n?.innerText||n?.textContent);const pause=ms=>new Promise(r=>setTimeout(r,ms));
function visible(n){if(!n?.isConnected||!n.getClientRects().length||n.closest('[hidden],[aria-hidden="true"]'))return false;for(let p=n;p;p=p.parentElement){const c=getComputedStyle(p);if(c.display==='none'||c.visibility==='hidden'||+c.opacity===0)return false;}return true;}
const enabled=n=>!n.disabled&&!n.classList.contains('disabled')&&n.getAttribute('aria-disabled')!=='true';
function only(xs,what){const a=[...new Set(xs)];if(a.length!==1)throw Error(`${what}: ${a.length} coincidencias. Revisa WebCeph.`);return a[0];}
const unique=a=>a.filter(n=>!a.some(x=>x!==n&&n.contains(x)));
function controls(root,re){return unique([...root.querySelectorAll('button,a,[role="button"],.btn,input[type="button"],input[type="submit"]')].filter(n=>visible(n)&&enabled(n)&&re.test(norm(n.value||n.innerText||n.textContent).replace(/^\+\s*/,''))));}
function dialogs(title){return unique([...document.querySelectorAll('.modal,[role="dialog"]')].filter(n=>visible(n)&&[...n.querySelectorAll('.modal-title,h1,h2,h3,h4,h5,h6')].some(x=>label(x)===title)));}
async function wait(fn,ms=5000){let end=Date.now()+ms;do{let x=fn();if(x)return x;await pause(100);}while(Date.now()<end);return null;}
async function openModal(title,patterns){let found=dialogs(title);if(found.length===1){await pause(300);return only(dialogs(title),title);}if(found.length>1)throw Error('Varias ventanas de '+title);if([...document.querySelectorAll('.modal,[role="dialog"]')].some(visible))throw Error('Cierra la otra ventana antes de continuar.');let button=null;for(const re of patterns){const a=controls(document,re);if(a.length>1)throw Error('Varios botones '+re.source);if(a.length===1){button=a[0];break;}}if(!button)throw Error('No se encontró el botón para '+title);button.click();if(!await wait(()=>dialogs(title).length===1,6000))throw Error('WebCeph no abrió '+title);await pause(450);return only(dialogs(title),title);}
const inputQ='input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=file]):not([type=button]):not([type=submit]):not([type=reset])';
function fieldLabel(n){const c=n.cloneNode(true);c.querySelectorAll('input,select,textarea,button,svg').forEach(x=>x.remove());return norm(c.textContent);}
function candidates(root,re,q){let out=[];for(const l of root.querySelectorAll('label')){if(!re.test(fieldLabel(l)))continue;const linked=l.control||(l.htmlFor?document.getElementById(l.htmlFor):null);if(linked?.matches(q)&&root.contains(linked)&&visible(linked)){out.push(linked);continue;}for(let p=l.parentElement;p&&p!==root;p=p.parentElement){const a=[...p.querySelectorAll(q)].filter(visible);if(a.length===1){out.push(a[0]);break;}if(a.length>1)break;}}
return [...new Set(out)];}
const specs=[['id',/^id de paciente\b|^patient id\b/,inputQ],['first',/^nombre\s*\*?$|^first name\s*\*?$/,inputQ],['last',/^apellido\s*\*?$|^last name\s*\*?$/,inputQ],['race',/^raza\s*\*?$|^race\s*\*?$/,'select'],['gender',/^genero\s*\*?$|^gender\s*\*?$/,'select'],['birth',/^(date of birth|fecha de nacimiento)\b/,inputQ]];
function patientFields(root){const ins=[...root.querySelectorAll(inputQ)].filter(visible),sels=[...root.querySelectorAll('select')].filter(visible);const order={id:ins[0],first:ins[1],last:ins[2],birth:ins[3],race:sels[0],gender:sels[1]};const ordered=ins.length===4&&sels.length===2&&/id de paciente|patient id/.test(label(root))&&/date of birth|fecha de nacimiento/.test(label(root))&&/nombre|first name/.test(label(root))&&/apellido|last name/.test(label(root))&&/raza|race/.test(label(root))&&/genero|gender/.test(label(root));const result={};for(const [k,re,q] of specs){const a=candidates(root,re,q);if(a.length>1)throw Error('Campo ambiguo: '+k);if(a.length===1)result[k]=a[0];else if(ordered)result[k]=order[k];else throw Error('No se encontró el campo '+k);if(ordered&&result[k]!==order[k])throw Error('El orden del campo '+k+' no coincide.');}if(new Set(Object.values(result)).size!==6)throw Error('Los campos del formulario se superponen.');return result;}
function option(el,value){const a=[...el.options].filter(o=>norm(o.text)===norm(value)||norm(o.value)===norm(value));return only(a,'Opción '+value).value;}
function expected(fields,data){return Object.fromEntries(Object.entries(fields).map(([k,el])=>[k,el instanceof HTMLSelectElement?option(el,data[k]):data[k]]));}
function set(el,value){if(!el.isConnected||el.disabled||el.readOnly)throw Error('Campo no editable.');el.focus();const proto=el instanceof HTMLSelectElement?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));el.blur();}
function checkFields(fields,values){const bad=Object.keys(values).filter(k=>fields[k].value!==values[k]);if(bad.length)throw Error('WebCeph no conservó los datos: '+bad.join(', ')+'. No se registró.');}
const list=()=>/^\/(?:[a-z]{2}\/)?records\/?$/i.test(location.pathname);
function tokens(t){return norm(t).replace(/[^\p{L}\p{N}]+/gu,' ').trim();}
function patientNames(d) {
 const first=tokens(d.first),last=tokens(d.last);
 return first&&last?[last+' '+first,first+' '+last]:[];
}
function includesName(text,names) {
 const bounded=' '+text+' ';
 return names.some(name=>bounded.includes(' '+name+' '));
}
function containsName(text,d){return includesName(tokens(text),patientNames(d));}
function exactPatientLabel(text,names) {
 return names.some(name=>text===name||text.startsWith(name+' ')&&/^(?:[fm] )?\d{1,3} (?:yrs?|years?|anos)$/.test(text.slice(name.length+1)));
}
function containsID(t,id){return String(t||'').split(/\n|\s{2,}/).some(x=>norm(x)===norm(id))||new RegExp('(?:^|[^\\p{L}\\p{N}-])'+String(id).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?:$|[^\\p{L}\\p{N}-])','u').test(String(t||''));}
// Patient list uses cards, nested DIVs or tables depending on layout.
const nameOrder=d=>tokens(d.last+' '+d.first);
function textOf(n){if(!n)return '';const raw=n.innerText||n.textContent||'';if(raw.length>=700)return raw;const walker=document.createTreeWalker(n,NodeFilter.SHOW_TEXT);let parts=[];for(let t=walker.nextNode();t;t=walker.nextNode()){if(t.nodeValue.trim()&&visible(t.parentElement))parts.push(t.nodeValue.trim());}return parts.join(' ')||raw;}
function nameNodes(d) {
 const names=patientNames(d);
 return unique([...document.querySelectorAll('a,td,div,span,p,strong,b,h1,h2,h3,h4,h5,h6,header,[role="link"]')].filter(n=>{
  if(!visible(n))return false;
  const text=tokens(textOf(n));
  return names.some(name=>(text===name||text.startsWith(name+' '))&&text.length<=name.length+100);
 }));
}
function listRows(d,mode='both',names=nameNodes(d)){
 const match=n=>{const t=textOf(n);return visible(n)&&t.length<700&&(mode==='both'?containsName(t,d)&&containsID(t,d.id):containsName(t,d)||containsID(t,d.id));};
 const a=[...document.querySelectorAll('tr,[role="row"],.list-group-item')].filter(match);
 for(const n of names){const semantic=n.closest('tr,[role="row"],.list-group-item');if(semantic){if(match(semantic))a.push(semantic);continue;}for(let p=n;p&&p!==document.body;p=p.parentElement){if(textOf(p).length>=700)break;const idNodes=unique([...p.querySelectorAll('div,span,td,p,a')].filter(x=>visible(x)&&/^(?=[a-z0-9-]*\d)[a-z0-9-]{7,}(?:\s+sin nac)?$/i.test(norm(textOf(x)))));if(idNodes.length>1)break;if(idNodes.length===1){if(match(p))a.push(p);break;}if(match(p)){a.push(p);break;}}}
 return unique([...new Set(a)]);
}
function matchingRows(d,names){return listRows(d,'both',names);}
function duplicateVisible(d){if(listRows(d,'either').length)return true;return [...document.querySelectorAll('td,span,div,a,p')].some(n=>visible(n)&&norm(textOf(n))===norm(d.id));}
function patientIdConflict(root) {
 if (!root || !/(?:\besta\s+id\s+de\s+paciente\s+ya\s+esta\s+usada\b|\b(?:this\s+)?patient\s+id\s+(?:is\s+)?already\s+(?:in\s+use|used|taken|registered)\b)/.test(norm(root.innerText))) return null;
 return {stage:'id-conflict', message:'WebCeph indica que el ID del formulario ya está en uso. Cierra Nuevo paciente y verifica el nombre y el ID en la lista antes de continuar.'};
}
async function patient(d){if(!list())throw Error('Abre la lista de pacientes.');if(duplicateVisible(d))throw Error('Posible paciente o ID ya existente en la lista visible. Revisa antes de crear.');const root=await openModal('anadir nuevo paciente',[/^nuevo paciente$/,/^anadir nuevo paciente$/,/^new patient$/]);let f=patientFields(root),v=expected(f,d);for(const k of Object.keys(v)){set(f[k],v[k]);await pause(40);}await pause(450);const current=only(dialogs('anadir nuevo paciente'),'Ventana paciente');const conflict=patientIdConflict(current);if(conflict)return conflict;f=patientFields(current);v=expected(f,d);checkFields(f,v);return {message:'Datos verificados en WebCeph. Preparando creación autorizada.',stage:'consent'};}
function consent(d){if(!list()||!dialogs('anadir nuevo paciente').length)return {stage:'left'};const root=only(dialogs('anadir nuevo paciente'),'Ventana paciente');const f=patientFields(root);checkFields(f,expected(f,d));const box=only([...root.querySelectorAll('input[type=checkbox]')].filter(n=>n.isConnected&&!n.disabled),'Casilla de consentimiento');return {stage:box.checked?'consented':'consent'};}
async function create(d,authorization){if(authorization!==true)throw Error('Falta la confirmación expresa del consentimiento en el panel.');if(!list()||!dialogs('anadir nuevo paciente').length)throw Error('No está abierto el formulario de paciente.');const root=only(dialogs('anadir nuevo paciente'),'Ventana paciente');const conflict=patientIdConflict(root);if(conflict)return conflict;const f=patientFields(root);checkFields(f,expected(f,d));const box=only([...root.querySelectorAll('input[type=checkbox]')].filter(n=>n.isConnected&&!n.disabled),'Casilla de consentimiento');const descriptions=[...box.labels||[]].map(n=>label(n)).concat([label(box.parentElement),label(box.parentElement?.parentElement)]);if(!descriptions.some(t=>/consentimiento valido del paciente|valid (?:patient )?consent|valid consent (?:from|of) (?:the )?patient/.test(t)&&/he leido|have read|read and understood/.test(t)))throw Error('No se pudo identificar el texto de consentimiento. Confírmalo directamente en WebCeph.');if(!box.checked)box.click();await pause(250);const lateConflict=patientIdConflict(root);if(lateConflict)return lateConflict;if(consent(d).stage!=='consented')throw Error('WebCeph no confirmó la casilla. No se creó el paciente.');const button=only(controls(root,/^(crear|create)$/),'Crear paciente');setTimeout(()=>{try{if(button.isConnected&&enabled(button)&&!patientIdConflict(root)&&consent(d).stage==='consented')button.click();}catch{}},100);return {stage:'submitted'};}
function identity(d){if(list()||!/^\/(?:[a-z]{2}\/)?records\/[^/]+(?:\/[^/]+\/digitization)?\/?$/i.test(location.pathname))return false;
 const matches=[...document.querySelectorAll('h1,h2,h3,h4,h5,h6,header,.card-header,.patient-name')].filter(n=>visible(n)&&label(n).length<500&&containsName(textOf(n),d)&&containsID(textOf(n),d.id));for(const n of nameNodes(d)){for(let p=n;p&&p!==document.body;p=p.parentElement){const t=textOf(p);if(t.length>=500)break;if(containsName(t,d)&&containsID(t,d.id)){matches.push(p);break;}}}
 return unique([...new Set(matches)]).length===1;
}
let lastOpening=null;
function patientURL(a){try{const u=new URL(a.href,location.href);return u.origin===location.origin&&/^\/(?:[a-z]{2}\/)?records\/[^/]+\/?$/i.test(u.pathname)?u:null;}catch{return null;}}
function locate(d){if(identity(d))return {stage:'patient'};if(!list())return {stage:'waiting'};const open=dialogs('anadir nuevo paciente');if(open.length)return patientIdConflict(open[0])||{stage:'waiting'};
 const rows=matchingRows(d);if(rows.length>1)throw Error('Hay varias fichas con ese ID y nombre. Abre la correcta manualmente.');if(!rows.length)return {stage:'waiting'};
 const row=rows[0];const names=nameNodes(d).filter(n=>row.contains(n));
 // Prefer links with the exact patient name; otherwise all patient links in the row must resolve to one route.
 const links=[...(row.matches('a[href]')?[row]:[]),...row.querySelectorAll('a[href]')].filter(a=>visible(a)&&patientURL(a));
 const keyed=new Map();for(const a of links){const u=patientURL(a);keyed.set(u.pathname.replace(/\/$/,''),a);}
 if(keyed.size>1)throw Error('La fila contiene enlaces a distintos pacientes. Abre la ficha manualmente.');
 const sig=d.id+'|'+nameOrder(d);if(lastOpening?.sig===sig&&Date.now()-lastOpening.at<2500)return {stage:'opening'};
 let target=null;if(keyed.size===1){const a=[...keyed.values()][0];target=links.find(x=>containsName(textOf(x),d))||a;}else if(names.length===1){target=names[0];}
 if(!target)return {stage:'waiting'};lastOpening={sig,at:Date.now()};setTimeout(()=>{if(target.isConnected&&list()&&matchingRows(d).length===1)target.click();},100);return {stage:'opening'};
}
function requireIdentity(d){if(!identity(d))throw Error('No pude verificar el ID y nombre del paciente abierto.');}
// WebCeph repeats the record heading inside the empty lateral upload card.
function blueActions(){
 const full=/^subir una telerradiografia lateral$/;
 const found=controls(document,full);
 for(const n of document.querySelectorAll('label,span,div')){
  if(!full.test(norm(n.textContent))||!visible(n))continue;
  const candidate=n.closest('button,a,[role="button"],.btn,label,[onclick]')||n;
  if(visible(candidate)&&enabled(candidate)&&full.test(label(candidate)))found.push(candidate);
 }
 return unique([...new Set(found)]);
}
function lateralPrompt(){
 const choices=unique([...document.querySelectorAll('button,a,[role="button"],.btn,label,span,div')].filter(n=>norm(n.textContent)==='elegir un archivo'&&visible(n)&&enabled(n)&&label(n)==='elegir un archivo'));
 const cards=[];
 for(const choice of choices){
  for(let p=choice.parentElement;p&&p!==document.body;p=p.parentElement){
   const t=label(p);
   if(t.length>300)break;
   const m=t.match(/registro\s*(\d+)\s*[:·•]\s*(\d{4}-\d{2}-\d{2})\s*(?:[×✕x]\s*)?telerradiografia(?: lateral)?\s*suba aqui esta foto\b/);
   if(!m||!t.includes('elegir un archivo'))continue;
   const action=choice.closest('button,a,[role="button"],.btn,label')||choice;
   if(p.contains(action)&&enabled(action)&&visible(action))cards.push({root:p,action,num:m[1],date:m[2]});
   break;
  }
 }
 // Match the lateral action independently of close icons and explanatory copy.
 for(const action of blueActions()){
  for(let p=action.parentElement;p&&p!==document.body;p=p.parentElement){
   const t=label(p);
   if(t.length>900)break;
   const headings=[...t.matchAll(/registro\s*(\d+)\s*[:·•]\s*(\d{4}-\d{2}-\d{2})/g)];
   if(headings.length!==1||!t.includes('subir fotos a este registro'))continue;
   const m=headings[0];
   cards.push({root:p,action,num:m[1],date:m[2],intro:true});
   break;
  }
 }
 if(cards.length>1)throw Error('Hay varias ventanas de carga. Cierra las adicionales.');
 return cards[0];
}
function recordHeadings(){
 return [...document.body.innerText.matchAll(/(?:registro|record)\s*(\d+)\s*([:·•])\s*(\d{4}-\d{2}-\d{2})/gi)]
  .map(([,num,sep,date])=>({num,sep,date}));
}
function recordDates(){
 const headers=recordHeadings(),card=lateralPrompt();
 const main=headers.filter(h=>h.sep===':');
 const repeated=headers.length===2&&main.length===1&&headers.every(h=>h.num===main[0].num&&h.date===main[0].date);
 if(!card)return repeated?[main[0].date]:headers.map(h=>h.date);
 if(headers.length!==2||!headers.every(h=>h.num===card.num&&h.date===card.date)||
    (label(card.root).match(/registro\s*\d+\s*[:·•]/g)||[]).length!==1)
  throw Error('Cierra la ventana de carga y comprueba el registro y la fecha.');
 return [card.date];
}
function datePresent(d){return recordDates().includes(d.exam)||recordRoute(location.pathname)?.date===d.exam;}
async function record(d){requireIdentity(d);if(d.fileDate&&d.fileDate!==d.exam&&recordDates().includes(d.fileDate))throw Error('Existe un registro con la fecha del archivo. Revisa la ficha.');if(datePresent(d))return {stage:'record'};const root=await openModal('anadir nuevo registro',[/^anadir registro$/,/^crear un registro nuevo$/,/^add record$/]);requireIdentity(d);const a=candidates(root,/^fecha de los registros\b|^record date\b/,inputQ);const el=only(a.length?a:[...root.querySelectorAll(inputQ)].filter(visible),'Fecha del registro');set(el,d.exam);await pause(350);if(el.value!==d.exam||!visible(el))throw Error('No se conservó la fecha del registro.');const b=only(controls(root,/^anadir registro$|^add record$/),'Añadir registro');setTimeout(()=>{if(b.isConnected&&enabled(b)&&identity(d)&&el.value===d.exam)b.click();},100);return {stage:'submitted'};}
function recordIdentity(d){requireIdentity(d);if(!datePresent(d))throw Error('No pude confirmar fecha del registro.');const dates=recordDates();if(new Set(dates).size>1||dates.filter(x=>x===d.exam).length>1)throw Error('Hay varios registros visibles. Abre solo el registro correcto para evitar una carga equivocada.');}
function recordRoute(pathname){
 const match=pathname.match(/^(\/(?:[a-z]{2}\/)?records\/)([a-zA-Z0-9_-]+)(?:\/(\d{4}-\d{2}-\d{2})(?:\/([a-z-]+))?)?\/?$/);
 if(!match)return null;
 const [,prefix,patient,date,view]=match;
 return {prefix,patient,date,view};
}
function confirmationTarget(d){
 requireIdentity(d);
 const route=recordRoute(location.pathname);
 if(!route||!/^\d{4}-\d{2}-\d{2}$/.test(d.exam)||!datePresent(d)||recordDates().filter(date=>date===d.exam).length>1){
  throw Error('No pude identificar un registro único con esa fecha.');
 }
 return {stage:'target',url:location.origin+route.prefix+route.patient+'/'+d.exam+'/digitization/'};
}
function digitizationTarget(d,raw){
 const url=new URL(raw,location.href);
 const route=recordRoute(url.pathname);
 if(url.origin!==location.origin||url.username||url.password||url.search||url.hash||!route||route.date!==d.exam||route.view!=='digitization'){
  throw Error('La ruta de verificación no corresponde al registro.');
 }
 return {url,patient:route.patient};
}
function uploaded(d,raw){
 const route=recordRoute(location.pathname);
 const target=raw?digitizationTarget(d,raw):null;
 if(!route||route.date!==d.exam||route.view!=='digitization'||(target?route.patient!==target.patient:!identity(d)))return {stage:'waiting'};
 const original=document.querySelector('img#original');
 return {stage:visible(original)&&original.complete&&original.naturalWidth?'image':'waiting'};
}
function openVerification(d,raw){
 const target=digitizationTarget(d,raw),current=recordRoute(location.pathname);
 if(current?.patient===target.patient&&current.date===d.exam&&current.view==='digitization')return {stage:'waiting'};
 if(!list()&&!(current?.patient===target.patient&&(!current.date||current.date===d.exam)))return {stage:'unrelated'};
 const source=location.href;
 const clear=()=>document.readyState!=='loading'&&![...document.querySelectorAll('.modal,[role="dialog"],[aria-busy="true"]')].some(visible);
 if(current?.patient===target.patient&&!current.date&&emptyLateralActions().length)return {stage:'waiting'};
 if(!clear())return {stage:'waiting'};
 setTimeout(()=>{if(location.href===source&&clear())location.assign(target.url.href);},100);
 return {stage:'opening'};
}
function fileFrom(f){if(!f||!['image/png','image/jpeg'].includes(f.type)||typeof f.data!=='string'||f.data.length>22000000)throw Error('Archivo no válido.');const bytes=Uint8Array.from(atob(f.data),c=>c.charCodeAt(0));if(f.type==='image/png'&&!(bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71)||f.type==='image/jpeg'&&!(bytes[0]===255&&bytes[1]===216))throw Error('Firma del archivo incorrecta.');return new File([bytes],f.name,{type:f.type});}
// Prefer the actual empty lateral radiograph tile, not the general upload button.
function lateralTile(){const exact=/^(telerradiografia|teleradiografia|telerradiografia lateral|teleradiografia lateral|lateral cephalogram|lateral cephalometric radiograph)$/;const all=[...document.querySelectorAll('button,a,[role="button"],label,div,span')].filter(n=>visible(n)&&exact.test(norm(n.innerText||n.textContent||n.getAttribute('aria-label')||n.getAttribute('title'))));const leaves=unique(all);const targets=[...new Set(leaves.map(n=>{const interactive=n.closest('button,a,[role="button"],label,[onclick],.btn');return interactive&&visible(interactive)&&exact.test(label(interactive)||norm(interactive.getAttribute('title')))?interactive:n;}))];if(targets.length>1)throw Error('Hay varios recuadros Telerradiografía. Abre únicamente el registro correcto.');return targets[0]||null;}
function emptyLateralActions(){
 const prompt=lateralPrompt();
 if(prompt)return [prompt.action];
 const blue=blueActions();
 const full=controls(document,/^anadir una telerradiografia lateral$|^upload (?:a )?lateral cephalogram$/);
 const scoped=controls(document,/^subir$/).filter(button=>{
  for(let box=button.parentElement;box&&box!==document.body;box=box.parentElement){
   const text=label(box);
   if(text.length>330||/registro\s*\d+\s*:/.test(text))break;
   if(/^siguiente paso\s*:\s*suba una telerradiografia lateral\b/.test(text)&&
      !/reemplazar|sustituir|eliminar|panoramica|frontal/.test(text)&&
      controls(box,/^subir$/).length===1)return true;
  }
  return false;
 });
 // A unique explicit lateral action takes precedence over the short banner link.
 if(blue.length===1&&!full.length&&scoped.length<=1&&recordDates().length===1)return blue;
 return [...new Set([...blue,...full,...scoped])];
}
function verifiedTile(){
 const exact=/^telerr?adiografia(?: lateral)?$/;
 const nodes=[...document.querySelectorAll('button,a,label,div,span,img,[role="button"]')];
 const targets=new Set();
 for(const n of nodes){
  if(![n.textContent,n.getAttribute?.('title'),n.getAttribute?.('aria-label'),n.getAttribute?.('alt')].some(v=>exact.test(norm(v))))continue;
  const tile=n.closest?.('button,a,label,[role="button"],[onclick],.btn')||n;
  if(!visible(tile)||!enabled(tile)||typeof tile.click!=='function')continue;
  const rect=tile.getBoundingClientRect?.();
  if(rect&&(rect.width>360||rect.height>360||rect.width<20||rect.height<10))continue;
  if(/eliminar|reemplazar|panoramica|frontal/.test(label(tile)))continue;
  targets.add(tile);
 }
 return targets.size===1?[...targets][0]:null;
}
function lateralAction(){
 const actions=emptyLateralActions();
 return actions.length?only(actions,'Subir telerradiografía lateral'):only([lateralTile()].filter(Boolean),'Recuadro lateral');
}
async function upload(d,f,requireEmpty){
 recordIdentity(d);
 if(uploaded(d).stage==='image'||recordRoute(location.pathname)?.view==='digitization')throw Error('Ya estás en Digitalización; no se reemplazará una radiografía.');
 const file=fileFrom(f);
 const confirmedEmpty=emptyLateralActions().length>0;
 if(confirmedEmpty&&auditCase(d).stage!=='record-empty-confirmed')throw Error('Espera a que termine de cargar la ficha y verifica el registro.');
 const banner=requireEmpty?only(emptyLateralActions(),'Cargador vacío de la telerradiografía lateral'):lateralAction();
 const tile=confirmedEmpty&&!lateralPrompt()?verifiedTile():null;
 const b=tile||banner;
 const boundPath=location.pathname,boundRecord=new URL(location.href).searchParams.get('current');
 const boundNumber=recordHeadings()[0]?.num;
 let assigned=false,used=false,failure=null,active=b,opening=false;
 function openPicker(button){opening=true;try{button.click();}finally{opening=false;}}
 function deliver(input){if(used||!(input instanceof HTMLInputElement)||input.type!=='file'||input.multiple||input.disabled||!input.isConnected)return false;recordIdentity(d);
 const actions=emptyLateralActions();
 // WebCeph puede retirar el aviso durante el clic que abre el selector.
 if(location.pathname!==boundPath||new URL(location.href).searchParams.get('current')!==boundRecord||
    recordHeadings()[0]?.num!==boundNumber)throw Error('El registro cambió antes de cargar. Verifica la ficha de nuevo.');
 if(confirmedEmpty||requireEmpty||active!==b){
  const sameControl=actions[0]===active||(active===tile&&actions[0]===banner&&verifiedTile()===tile);
  if(actions.length!==1||(!sameControl&&(!opening||!boundNumber))||auditCase(d).stage!=='record-empty-confirmed')
   throw Error('No se confirmó una única casilla lateral vacía. Verifica la ficha abierta.');
 }
 if(input.files?.length)throw Error('El cargador ya contiene un archivo. Revisa antes de continuar.');const dt=new DataTransfer();dt.items.add(file);assigned=true;input.files=dt.files;if(input.files.length!==1||input.files[0].name!==file.name||input.files[0].size!==file.size)throw Error('No se confirmó el archivo seleccionado.');used=true;input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));return true;}
 function intercept(e){if(e.isTrusted||used||!(e.target instanceof HTMLInputElement)||e.target.type!=='file')return;try{if(e.target.multiple||e.target.disabled)return;e.preventDefault();e.stopImmediatePropagation();deliver(e.target);}catch(err){failure=err;}}
 window.addEventListener('click',intercept,true);try{const linked=b instanceof HTMLLabelElement?b.control:null;if(linked?.type==='file')deliver(linked);else {
  openPicker(b);
  await wait(()=>{
   if(used||failure)return true;
   const next=lateralPrompt();
   return next&&!next.intro&&next.action!==b;
  },2500);
  if(!used&&!failure){
   const card=lateralPrompt();
   if(card&&!card.intro&&card.action!==b&&card.date===d.exam&&auditCase(d).stage==='record-empty-confirmed'){
    active=card.action;
    if(active instanceof HTMLLabelElement&&active.control?.type==='file')deliver(active.control);
    else openPicker(active);
   }
   if(card&&!card.intro)await wait(()=>used||failure,2500);
  }
 }}finally{window.removeEventListener('click',intercept,true);}if(!assigned&&!used&&(!failure||/^No se confirmó una única casilla/.test(failure.message)))return {stage:'picker-missed'};
 if(failure)throw failure;
 if(!used)throw Error('Entrega sin confirmar.');
 return {stage:'uploaded-request'};}
function parseWebCephName(text) {
 const clean=text.replace(/\s+/g,' ').replace(/\s+(?:[FM]\s*,?\s*)?\d{1,3}\s+(?:yrs?\.?|years?|años)\.?$/iu,'').trim();
 const parts=clean.split(',').map(part=>part.trim());
 if(parts.length!==2||!parts.every(part=>/^[\p{L}][\p{L} .’'-]{0,79}$/u.test(part)))return null;
 return {last:parts[0],first:parts[1]};
}
function patientListRow(node) {
 const row=node.closest('tr,[role="row"],.list-group-item')||node.parentElement?.closest('[data-patient-id],[data-record-id],.patient-row,.record-row,.row');
 return row&&textOf(row).length<500?row:null;
}
function identityAtIdCell(cell,id) {
 // Stay inside the record row. A name elsewhere on the page cannot identify this ID.
 const row=patientListRow(cell);
 if(!row)return null;
 const possible=unique([...row.querySelectorAll('a,td,span,div,p,b,strong,[role="link"]')]
  .filter(node=>visible(node)&&parseWebCephName(textOf(node))));
 const names=new Map();
 for(const node of possible){
  const name=parseWebCephName(textOf(node));
  names.set(tokens(name.last)+'|'+tokens(name.first),name);
 }
 if(names.size!==1)return null;
 return {id,...names.values().next().value};
}
// Read-only audit. Never infer an absent patient from an unrecognized paginator.
function wordKey(word){
 let key=0;
 for(const ch of word)key=(Math.imul(key,31)+ch.codePointAt(0))>>>0;
 return key;
}
function auditList(items){
 if(!list()||dialogs('anadir nuevo paciente').length||controls(document,/^(nuevo paciente|anadir nuevo paciente|new patient)$/).length!==1) return {stage:'waiting'};
 if(!Array.isArray(items)||items.length>500)throw Error('Lote de consulta inválido.');
 const bodyText=document.body.innerText||'',bodyNames=tokens(bodyText);
 const requestedIds=new Set(items.map(d=>norm(d.id)));
 const cells=unique([...document.querySelectorAll('td,span,div,a,p,[role="cell"]')].filter(n=>{
  if(!visible(n))return false;
  const text=textOf(n);
  if(text.length>85)return false;
  const id=norm(text).replace(/\s+sin nac$/,'');
  if(requestedIds.has(id)||/^20\d{6}(?:-\d{2,})?$/.test(id))return true;
  return /^(?=[a-z0-9-]{7,32}$)(?=.*[a-z])(?=.*\d)[a-z0-9-]+$/.test(id)&&!!patientListRow(n);
 }));
 const byId=new Map();
 for(const cell of cells){
  const id=norm(textOf(cell)).replace(/\s+sin nac$/,'');
  if(!byId.has(id))byId.set(id,[]);
  byId.get(id).push(cell);
 }
 const occupiedIds=cells.map(cell=>norm(textOf(cell)).replace(/\s+sin nac$/,''));
 const labels=[...document.querySelectorAll('a,td,div,span,p,strong,b,h1,h2,h3,h4,h5,h6,header,[role="link"]')].filter(n=>visible(n)&&textOf(n).length<180)
  .map(node=>({node,text:tokens(textOf(node))}));
 const results=items.map(d=>{
  const base=String(d.exam||'').replaceAll('-','');
  const key=norm(d.id),isDateId=/^20\d{6}$/.test(base)&&(key===base||key.startsWith(base+'-'));
  const ids=new Set([d.id,...(isDateId?occupiedIds.filter(id=>id===base||id.startsWith(base+'-')):[])]);
  const names=patientNames(d);
  const named=unique(labels.filter(item=>exactPatientLabel(item.text,names)).map(item=>item.node));
  if(d.generatedId){
   for(const name of named){
    const row=patientListRow(name);
    if(!row)continue;
    const candidates=cells.filter(cell=>row.contains(cell));
    if(candidates.length===1)ids.add(textOf(candidates[0]).trim().replace(/\s+sin nac$/i,''));
   }
  }
  const matches=[];
  for(const id of ids){
   for(const row of matchingRows({...d,id},named)){
    if(named.some(n=>row.contains(n)||row===n)&&!matches.some(x=>x.row===row&&norm(x.id)===norm(id)))matches.push({row,id});
   }
  }
  if(matches.length===1&&(byId.get(norm(matches[0].id))?.length||0)<=1)return {stage:'match',id:matches[0].id};
  if(matches.length)return {stage:'conflict'};
  const exact=byId.get(key)||[];
  if(exact.length===1){
   const identity=identityAtIdCell(exact[0],d.id);
   if(identity){
    if(d.generatedId&&names.length&&!named.length&&!includesName(bodyNames,names)){
     return {stage:'id-collision',id:d.id,identity};
    }
    return {stage:'id-match',id:d.id,identity};
   }
  }
  if(exact.length||named.length||includesName(bodyNames,names)||containsID(bodyText,d.id))return {stage:'conflict'};
  return {stage:'not-visible'};
 });
 const pager=[...document.querySelectorAll('.pagination,[aria-label*="pagination" i],[aria-label*="paginación" i],.dataTables_paginate')].filter(visible);
 const next=paginationControls();
 const active=next.filter(n=>enabled(n)&&!n.closest('.disabled,[aria-disabled="true"]'));
 let pagination='unknown';
 if(active.length===1)pagination='next';
 else if(next.length&&!active.length){
  const searchFields=document.querySelectorAll('input[type="search"],input[placeholder*="buscar paciente" i],input[placeholder*="search patient" i]');
  if(![...searchFields].some(field=>visible(field)&&field.value.trim()))pagination='end';
 }
 // Only use an explicit next/end signal; absence of a paginator is not evidence of completeness.
 const token=location.href+'|'+pager.map(n=>textOf(n)).join('|')+'|'+results.map(r=>r.stage+':'+(r.id||'')).join(',')+'|'+occupiedIds.join(',');
 // Unordered vocabulary for negative checks only, never persisted.
 const indexWords=[...new Set([bodyNames,...labels.map(x=>x.text)].join(' ').split(/ +/).filter(Boolean).map(wordKey))];
 return {stage:'list',results,pagination,token,occupiedIds,indexWords};
}
function paginationControls(){const groups=[...document.querySelectorAll('.pagination,[aria-label*="pagination" i],[aria-label*="paginación" i],.dataTables_paginate')].filter(visible);const controls=[...document.querySelectorAll('a[rel="next"],button[rel="next"]'),...groups.flatMap(g=>[...g.querySelectorAll('a,button,[role="button"],.disabled > span,[aria-disabled="true"] > span,span[aria-disabled="true"]')])];const next=unique([...new Set(controls)].filter(n=>visible(n)&&(/^(next|siguiente|next page|pagina siguiente|siguiente pagina|»|›|>)$/.test(norm(n.getAttribute('aria-label')||n.getAttribute('title')||n.innerText))||n.rel==='next'||n.classList.contains('next')||n.parentElement?.classList.contains('next'))));if(next.length)return next;
 // Some layouts expose only numbered page links. Follow only real links to the next list page.
 const now=new URL(location.href);const page=Number(now.searchParams.get('page')||1);if(!Number.isInteger(page)||page<1)return [];
 const links=[...document.querySelectorAll('a[href]')].filter(n=>{if(!visible(n))return false;try{const u=new URL(n.href,location.href);return u.origin===now.origin&&u.pathname===now.pathname&&u.searchParams.get('page')===String(page+1)&&/^(?:\d+|next|siguiente|»|›|>)$/.test(norm(n.innerText||n.getAttribute('aria-label')||n.getAttribute('title')));}catch{return false;}});
 return unique(links);}
// Read-only navigation initiated by the document, independent of tab focus.
function navigateList(raw){const u=new URL(raw,location.href),prefix=location.pathname.match(/^\/(?:[a-z]{2}\/)?records\//i)?.[0];if(!prefix||u.origin!==location.origin||u.pathname!==prefix||u.hash||u.username||u.password)throw Error('Destino de lista no autorizado.');
 if(document.querySelectorAll('.modal.show,[role="dialog"][aria-modal="true"]').length&&[...document.querySelectorAll('.modal.show,[role="dialog"][aria-modal="true"]')].some(visible))throw Error('Cierra la ventana abierta antes de volver a la lista.');
 if(u.href===location.href)return {stage:'list-navigation'};setTimeout(()=>location.assign(u.href),100);return {stage:'list-navigation'};}
function auditNext(){if(!list())throw Error('Abre la lista de pacientes.');const n=only(paginationControls().filter(n=>enabled(n)&&!n.closest('.disabled,[aria-disabled="true"]')),'Página siguiente');setTimeout(()=>{if(list()&&n.isConnected&&enabled(n))n.click();},100);return {stage:'opening'};}
function auditCase(d){if(!identity(d))return {stage:'waiting'};if(uploaded(d).stage==='image')return {stage:'image'};
 if(!datePresent(d)&&d.fileDate&&d.fileDate!==d.exam&&recordDates().includes(d.fileDate))return {stage:'old-date'};
 if(!datePresent(d)){if(/este paciente aun no tiene registros|this patient has no records|lista de registros|record list/.test(label(document.body)))return {stage:'patient-only'};return {stage:'waiting'};}
 if(location.pathname.includes('/digitization/'))return {stage:'waiting'};
 try{recordIdentity(d);}catch(e){return {stage:'review',reason:e.message};}
 const prompt=lateralPrompt();
 const actions=emptyLateralActions();
 if(actions.length>1)return {stage:'review',reason:'Hay varios botones de carga lateral. Cierra el aviso con Más tarde y verifica la ficha abierta.'};
 const action=actions[0];
 if(action){
  const blocked=[...document.querySelectorAll('.modal,[role="dialog"],[aria-busy="true"]')].some(n=>
   visible(n)&&(n.getAttribute('aria-busy')==='true'?n.contains(action)||action.contains(n):!n.contains(action)));
  if(blocked||document.readyState==='loading'||(prompt&&prompt.date!==d.exam))return {stage:'waiting'};
  return {stage:'record-empty-confirmed'};
 }
 if(lateralTile())return {stage:'record-empty'};
 return {stage:'check-image'};
}
// WebCeph answers bursts with a 429 page, then a plain 403 page, on the same URL.
const rateLimited=()=>{const t=document.body?.innerText||'';if(/too many requests/i.test(t))return 'rate-limited';if(/^\s*403\s+forbidden\b/i.test(t)||/^403 forbidden/i.test(document.title))return 'blocked';return '';};
function pageStatus(){
 if(!list()||document.readyState==='loading')return {stage:'ready'};
 if(dialogs('anadir nuevo paciente').length)return {stage:'patient-form-open'};
 return {stage:controls(document,/^(nuevo paciente|anadir nuevo paciente|new patient)$/).length===1?'list':'ready'};
}
function searchPatient(d){
 const q=d.query||d.id;
 if(!list()||!q)return {stage:'waiting'};
 const inputs=[...document.querySelectorAll('input[placeholder],input[aria-label]')].filter(input=>
  visible(input)&&enabled(input)&&/^(buscar paciente|search patient)$/.test(norm(input.placeholder||input.getAttribute('aria-label'))));
 if(inputs.length!==1)return {stage:'waiting'};
 set(inputs[0],q);
 inputs[0].focus();
 const input=inputs[0],form=input.form;
 const searchOnly=form&&String(form.method).toLowerCase()==='get'&&[...form.elements].filter(e=>e.type!=='hidden'&&e.tagName!=='BUTTON'&&e.type!=='submit').length===1;
 setTimeout(()=>{try{if(searchOnly)form.requestSubmit();else for(const type of ['keydown','keypress','keyup'])input.dispatchEvent(new KeyboardEvent(type,{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true}));}catch{}},50);
 return {stage:'search-filled'};
}
chrome.runtime.onMessage.addListener((m,s,reply)=>{if(s.id!==chrome.runtime.id||m?.source!=='roca-import-pilot')return;(async()=>{try{let out;const limit=rateLimited();if(limit)out={stage:limit};else switch(m.kind){case'navigateList':out=navigateList(m.url);break;case'auditList':out=auditList(m.items);break;case'searchPatient':out=searchPatient(m.data);break;case'auditNext':out=auditNext();break;case'auditCase':out=auditCase(m.data);break;case'ping':out=pageStatus();break;case'fill':out=await patient(m.data);break;case'consent':out=consent(m.data);break;case'create':out=await create(m.data,m.authorization);break;case'locate':out=locate(m.data);break;case'resumeCheck':out={stage:identity(m.data)?(datePresent(m.data)?'existing-record':'patient'):list()?'list':'waiting'};break;case'record':out=await record(m.data);break;case'recordStatus':out={stage:identity(m.data)&&datePresent(m.data)?'record':'waiting'};break;case'upload':if(m.expectedUrl&&m.expectedUrl!==location.href)throw Error('Cambió la ficha abierta.');out=await upload(m.data,m.file,m.requireEmpty===true);break;case'verify':out=uploaded(m.data,m.target);break;case'confirmationTarget':out=confirmationTarget(m.data);break;case'openVerification':out=openVerification(m.data,m.target);break;default:throw Error('Operación desconocida');}reply({ok:true,...out});}catch(e){reply({ok:false,message:e.message});}})();return true;});
})();
