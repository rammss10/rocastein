(()=>{'use strict';
 const key='rocaAutoCalibrationV58',open=document.getElementById('importPatients'),toggle=document.getElementById('autoCalibration'),manual=document.getElementById('calibrate'),status=document.getElementById('calPreference'),msg=document.getElementById('msg');let win=null;
 chrome.windows.getCurrent().then(w=>{if(Number.isInteger(w.id)){win=w.id;open.disabled=false;}}).catch(()=>{msg.textContent='No se pudo identificar la ventana de Chrome.';});
 open.onclick=()=>{if(win===null)return;chrome.sidePanel.open({windowId:win}).then(()=>window.close(),e=>{msg.textContent='No se pudo abrir el importador: '+e.message;});};
 document.getElementById('transferRefs').onclick=()=>chrome.tabs.create({url:chrome.runtime.getURL('reference-transfer.html')}).catch(()=>{msg.textContent='No se pudo abrir la transferencia.';});
 document.getElementById('syncRefs').onclick=()=>chrome.tabs.create({url:chrome.runtime.getURL('sync.html')}).catch(()=>{msg.textContent='No se pudo abrir la sincronización.';});
 function display(enabled){toggle.checked=enabled;manual.disabled=!enabled;status.textContent=enabled?'Detecta la regla al abrir Calibrar imagen.':'Modo manual en WebCeph. La guía y ficha siguen activas.';}
 chrome.storage.local.get(key).then(v=>{display(v[key]!==false);toggle.disabled=false;}).catch(()=>{status.textContent='No se pudo leer la configuración.';manual.disabled=true;});
 toggle.onchange=async()=>{const enabled=toggle.checked;toggle.disabled=true;try{await chrome.storage.local.set({[key]:enabled});display(enabled);status.textContent+=enabled?'':' Si hay un arrastre en curso, termina antes de desactivarse.';}catch{display(!enabled);status.textContent='No se pudo guardar el cambio.';}finally{toggle.disabled=false;}};
})();
