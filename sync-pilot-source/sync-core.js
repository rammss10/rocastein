globalThis.RocaSyncCore=(function makeCore(){
 const FORMAT='ROCASTEIN-PRIVATE-BANK-1',MARK='rocastein-private-sync-v1',LIMIT=6;
 const email=x=>String(x||'').trim().toLowerCase();
 function validEmail(x){return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)&&x.length<255}
 function clean(r,R){const restored=R.restore(r),points={},patches={};for(const k of [...R.anchors,...R.keys]){if(restored.points[k])points[k]=restored.points[k].slice();if(R.keys.includes(k)){const p=r.patches[k];patches[k]={x:p.x,y:p.y,data:p.data.slice()}}}return {version:1,w:r.w,h:r.h,points,patches}}
 function bank(rs,R){if(!Array.isArray(rs)||rs.length>LIMIT)throw Error('Banco incompatible');return rs.map(r=>clean(r,R))}
 function payload(rs,R){return JSON.stringify({format:FORMAT,references:bank(rs,R)})}
 function parse(s,R){if(typeof s!=='string'||s.length>1500000)throw Error('Archivo de aprendizaje inválido');const a=JSON.parse(s);if(a.format!==FORMAT)throw Error('Formato de aprendizaje inválido');return bank(a.references,R)}
 function metaOK(f,owner){return f&&!f.trashed&&f.appProperties?.rocastein===MARK&&Array.isArray(f.owners)&&f.owners.length===1&&email(f.owners[0].emailAddress)===email(owner)}
 function aclOK(ps,owner,peer){if(!Array.isArray(ps)||ps.length!==2)return false;return ps.every(p=>p.type==='user'&&!p.deleted&&!p.pendingOwner)&&ps.some(p=>p.role==='owner'&&email(p.emailAddress)===email(owner))&&ps.some(p=>p.role==='reader'&&email(p.emailAddress)===email(peer))}
 return {FORMAT,MARK,email,validEmail,bank,payload,parse,metaOK,aclOK};
})();
