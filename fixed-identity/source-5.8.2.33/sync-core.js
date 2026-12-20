globalThis.RocaSyncCore=(function core(){
 const FORMAT='ROCASTEIN-PRIVATE-DEVICE-2',MARK='rocastein-private-sync-v2',LIMIT=60,ACTIVE=6,MAX=5000000;
 const email=x=>String(x||'').trim().toLowerCase(),validEmail=x=>/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)&&x.length<255;
 const validDevice=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
 function clean(r,R){const restored=R.restore(r),points={},patches={};for(const k of [...R.anchors,...R.keys]){if(restored.points[k])points[k]=restored.points[k].slice();if(R.keys.includes(k)){const p=r.patches[k];patches[k]={x:p.x,y:p.y,data:p.data.slice()}}}return {version:1,w:r.w,h:r.h,points,patches}}
 function bank(rs,R,limit=LIMIT){if(!Array.isArray(rs)||rs.length>limit)throw Error('Banco incompatible o excede el límite');return rs.map(r=>clean(r,R))}
 function unique(rs){const m=new Map();for(const r of rs){const k=JSON.stringify(r);if(!m.has(k))m.set(k,r)}return [...m.values()]}
 // Keep the newest LIMIT references. Only the newest ACTIVE per device are ever used, so older ones can roll off.
 function mergeArchive(old,local){return unique([...old,...local]).slice(-LIMIT)}
 function sameBank(a,b){return JSON.stringify(a)===JSON.stringify(b)}
 // fetch() rejects with TypeError when offline; timeouts and 429/5xx are temporary on Google's side.
 function transient(e){return e instanceof TypeError||e?.name==='TimeoutError'||e?.name==='AbortError'||[408,429,500,502,503,504].includes(e?.code)}
 function payload(rs,R){const s=JSON.stringify({format:FORMAT,references:bank(rs,R)});if(s.length>MAX)throw Error('Archivo de aprendizaje demasiado grande');return s}
 function parse(s,R){if(typeof s!=='string'||s.length>MAX)throw Error('Archivo de aprendizaje inválido');const a=JSON.parse(s);if(a.format!==FORMAT)throw Error('Formato de aprendizaje inválido');return bank(a.references,R)}
 function group(me,peer){return [email(me),email(peer)].sort().join('|')}
 function owner(f){return Array.isArray(f?.owners)&&f.owners.length===1?email(f.owners[0].emailAddress):''}
 function metaOK(f,me,peer){return !!f&&!f.trashed&&f.appProperties?.rocastein===MARK&&validDevice(f.appProperties.device)&&[email(me),email(peer)].includes(owner(f))}
 function aclOK(ps,owner,peer){return Array.isArray(ps)&&ps.length===2&&ps.every(p=>p.type==='user'&&!p.deleted&&!p.pendingOwner&&!p.expirationTime)&&ps.some(p=>p.role==='owner'&&email(p.emailAddress)===email(owner))&&ps.some(p=>p.role==='reader'&&email(p.emailAddress)===email(peer))}
 // Deterministic active set: newest available references first, round-robin devices.
 function active(banks){const sorted=banks.slice().sort((a,b)=>String(b.modifiedTime||'').localeCompare(String(a.modifiedTime||''))||String(a.id).localeCompare(String(b.id))),out=[],seen=new Set();for(let depth=0;depth<LIMIT&&out.length<ACTIVE;depth++){for(const b of sorted){const r=b.refs[b.refs.length-1-depth];if(!r)continue;const k=JSON.stringify(r);if(!seen.has(k)){seen.add(k);out.push(r);if(out.length===ACTIVE)break}}}return out.reverse()}
 return {FORMAT,MARK,LIMIT,ACTIVE,MAX,email,validEmail,validDevice,clean,bank,unique,mergeArchive,sameBank,transient,payload,parse,group,owner,metaOK,aclOK,active}
})();
