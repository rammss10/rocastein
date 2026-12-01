(function ui(){
 const q=x=>document.getElementById(x),keys=['rocaSyncConfigV1','rocaSyncStatusV1','rocaSyncRemoteV1','rocaVisualLocalBankV2','rocaVisualLocalReferenceV1'];let busy=false,enabled=false;
 const status=s=>q('status').textContent=s;
 function buttons(){q('connect').disabled=busy||enabled||!q('authorized').checked||!q('peer').validity.valid||!q('peer').value.trim();q('now').disabled=busy||!enabled;q('off').disabled=busy||!enabled;q('peer').disabled=q('role').disabled=q('authorized').disabled=busy||enabled}
 async function refresh(){const d=await chrome.storage.local.get(keys),c=d[keys[0]],s=d[keys[1]],local=Array.isArray(d[keys[3]])?d[keys[3]].length:d[keys[4]]?1:0,remote=Array.isArray(d[keys[2]])?d[keys[2]].length:0;enabled=!!c?.enabled;q('counts').textContent='Locales: '+local+' · Compartidas recibidas: '+remote;if(enabled){q('role').value=c.role;q('peer').value=c.peer}q('info').textContent=enabled?'Cuenta: '+c.me+' · '+(c.role==='owner'?'Publicador':'Receptor'):'No se enviarán datos hasta activar la sincronización.';if(s&&!busy)status(s.message+' · '+new Date(s.at).toLocaleTimeString());buttons()}
 async function act(fn){if(busy)return;busy=true;buttons();try{const r=await fn();if(!r?.ok)throw Error(r?.message||'No se completó la operación.')}catch(e){status(e.message+' · ID de Chrome: '+chrome.runtime.id)}finally{busy=false;await refresh().catch(()=>{})}}
 q('id').textContent='ID de extensión: '+chrome.runtime.id;
 for(const id of ['role','peer','authorized'])q(id).addEventListener('input',buttons);
 q('connect').onclick=()=>act(async()=>{if(!q('authorized').checked)throw Error('Confirma la autorización.');status('Abriendo autorización Google…');const t=await chrome.identity.getAuthToken({interactive:true});if(!t?.token)throw Error('Google no concedió el acceso.');return chrome.runtime.sendMessage({type:'roca-sync-connect',role:q('role').value,peer:q('peer').value,authorized:true})});
 q('now').onclick=()=>act(async()=>{status('Comprobando autorización y Drive…');const t=await chrome.identity.getAuthToken({interactive:true});if(!t?.token)throw Error('No se concedió acceso.');return chrome.runtime.sendMessage({type:'roca-sync-now'})});
 q('off').onclick=()=>act(()=>chrome.runtime.sendMessage({type:'roca-sync-off'}));
 chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&keys.some(k=>changes[k]))void refresh().catch(()=>{})});
 void refresh().catch(e=>status(e.message));
})();
