// Only extension's own popup may request native updates. No WebCeph data sent.
const RocaUpdate=(()=>{
 const ROOT='https://raw.githubusercontent.com/rammss10/rocastein/main/';
 const HOST='com.rocastein.universal';const PENDING='rocaUpdatePendingV56';
 const CHECK_ALARM = 'roca-version';
 const CHECK_INTERVAL_MINUTES = 5;
 const valid=x=>!!x&&typeof x.version==='string'&&/^\d+\.\d+(?:\.\d+){0,2}$/.test(x.version)&&typeof x.file==='string'&&/^Guia_Rocabado_Chrome_v\d+\.\d+(?:\.\d+){0,2}\.zip$/.test(x.file)&&typeof x.sha256==='string'&&/^[a-f0-9]{64}$/i.test(x.sha256);
 const compare=(a,b)=>{let x=a.split('.').map(Number),y=b.split('.').map(Number);for(let i=0;i<4;i++){let d=(x[i]||0)-(y[i]||0);if(d)return Math.sign(d)}return 0};
 const web=u=>/^https:\/\/(?:www\.)?webceph\.com\//i.test(u||'');
 const ver=()=>chrome.runtime.getManifest().version;
 let busy=false;
 async function catalog(){const r=await fetch(ROOT+'latest-universal.json?nocache='+Date.now(),{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('No se pudo consultar GitHub.');const x=await r.json();if(!valid(x))throw Error('Catálogo no válido.');return x;}
 async function check(){const x=await catalog();const available=compare(x.version,ver())>0;await chrome.action.setBadgeText({text:available?'!':''});if(available)await chrome.action.setBadgeBackgroundColor({color:'#176b50'});return {ok:true,available,version:x.version,installed:ver(),busy};}
 function native(action){return new Promise((resolve,reject)=>{let port;try{port=chrome.runtime.connectNative(HOST)}catch(e){reject(e);return}let done=false;const finish=(error,v)=>{if(done)return;done=true;clearTimeout(timer);try{port.disconnect()}catch{};error?reject(error):resolve(v)};const timer=setTimeout(()=>finish(Error('El actualizador no respondió. Comprueba la instalación antes de reintentar.')),180000);port.onMessage.addListener(v=>finish(null,v));port.onDisconnect.addListener(()=>finish(Error(chrome.runtime.lastError?.message||'Conexión con Windows interrumpida.')));try{port.postMessage({action})}catch(e){finish(e)}})}
 async function hash(s){let b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('')}
 async function update(){if(busy)return {ok:false,message:'Ya hay una actualización en curso.'};busy=true;try{const x=await catalog();if(compare(x.version,ver())<=0)return {ok:false,message:'Ya tienes la última versión.'};let t=(await chrome.tabs.query({active:true,currentWindow:true}))[0];const pending=web(t?.url)?{tabId:t.id,urlHash:await hash(t.url),version:x.version,expires:Date.now()+180000}:null;const r=await native('update');if(!r?.ok)return {ok:false,message:r?.message||'No se pudo actualizar.'};if(!r.changed)return {ok:false,message:r.message||'No se modificaron archivos.'};if(pending&&r.version===x.version)await chrome.storage.local.set({[PENDING]:pending});await chrome.action.setBadgeText({text:''});return {ok:true,message:'Actualización instalada. Recargando ROCASTEIN...',reload:true};}catch(e){return {ok:false,message:/native messaging host|specified native|Access to the specified/i.test(e.message)?'Falta conectar ROCASTEIN con Windows. Ejecuta una vez el instalador de ROCASTEIN Universal.':e.message};}finally{busy=false}}
 async function afterReload(){try{const p=(await chrome.storage.local.get(PENDING))[PENDING];if(!p)return;await chrome.storage.local.remove(PENDING);if(p.expires<Date.now()||p.version!==ver())return;const t=await chrome.tabs.get(p.tabId);if(web(t.url)&&await hash(t.url)===p.urlHash)await chrome.tabs.reload(t.id);}catch{}}
 chrome.runtime.onMessage.addListener((m,s,reply)=>{if(s.id!==chrome.runtime.id||s.url!==chrome.runtime.getURL('popup.html'))return;let work;if(m?.type==='roc-update-check')work=check;else if(m?.type==='roc-update-ping')work=()=>native('ping');else if(m?.type==='roc-update-apply'&&m.confirmed===true)work=update;else return;work().then(r=>{reply(r);if(r.reload)setTimeout(()=>chrome.runtime.reload(),600)},e=>reply({ok:false,message:e.message}));return true;});
 function checkInBackground() {
  check().catch(() => {});
 }
 function startChecking() {
  chrome.alarms.create(CHECK_ALARM, {periodInMinutes: CHECK_INTERVAL_MINUTES});
  checkInBackground();
 }
 chrome.runtime.onInstalled.addListener(() => {
  afterReload();
  startChecking();
 });
 chrome.runtime.onStartup.addListener(startChecking);
 chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === CHECK_ALARM) checkInBackground();
 });
 return {valid,compare};
})();
