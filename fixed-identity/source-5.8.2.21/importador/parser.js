(()=>{'use strict';
const clean=s=>String(s||'').normalize('NFC').trim();
const date=(y,m,d)=>{y=+y;m=+m;d=+d;const t=new Date(Date.UTC(y,m-1,d));return y>=1900&&y<=2100&&t.getUTCFullYear()===y&&t.getUTCMonth()===m-1&&t.getUTCDate()===d?`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`:'';};
const validISO=s=>{const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(s);return m&&date(m[1],m[2],m[3])===s;};
const age=(birth,exam)=>{if(!validISO(birth)||!validISO(exam)||birth>exam)return null;let a=+exam.slice(0,4)-+birth.slice(0,4);if(exam.slice(5)<birth.slice(5))a--;return a;};
function parse(name){const original=clean(name).replace(/\.(jpe?g|png)$/i,'');let s=original;const flags=[];let birth='',exam='',time='',reportedAge=null;
 const bm=s.match(/(?:^|[\s_,.-])nac(?:imiento)?[\s_.:-]*(\d{2})[.\/-]?(\d{2})[.\/-]?(\d{4})(?!\d)/i);
 if(bm){birth=date(bm[3],bm[2],bm[1]);if(!birth)flags.push('Nacimiento inválido');s=s.replace(bm[0],' ');}
 const em=s.match(/(?:^|[^\d])(20\d{2})(\d{2})(\d{2})(?!\d)(?:[_ -](\d{6}|\d{4})(?!\d))?/);if(em){exam=date(em[1],em[2],em[3]);time=em[4]||'';if(!exam)flags.push('Fecha de examen inválida');if(time&&(+time.slice(0,2)>23||+time.slice(2,4)>59||+time.slice(4)>59)){time='';flags.push('Hora inválida');}s=s.replace(em[0],' ');}
 // A standalone dd.mm.yyyy / ddmmyyyy after exam is only a candidate until reviewed.
 if(!bm){const tail=s.match(/(?:^|[\s_,.])(\d{2})[.\/-]?(\d{2})[.\/-]?(\d{4})(?!\d)/);if(tail){birth=date(tail[3],tail[2],tail[1]);s=s.replace(tail[0],' ');if(birth)flags.push('Nacimiento sin etiqueta nac: confirmar');}}
 const fileDate=exam;
 const years=new Set();
 s=s.replace(/(?:^|[\s_,.-])tomad[ao][\s_.:-]*(?:en[\s_.:-]*)?((?:19|20)\d{2})(?!\d)(?:\s*-\s*[ch]\d+\b)?(?:\s*\(\d+\))?/giu,(_,year)=>{years.add(year);return ' ';});
 const takenYear=years.size===1?[...years][0]:'';
 if(years.size>1){
  exam='';flags.push('Varios años de toma: confirma la fecha original');
 }else if(takenYear){
  exam=fileDate?date(takenYear,fileDate.slice(5,7),fileDate.slice(8)):'';
  flags.push(exam?'Toma '+takenYear+' · día y mes del archivo, confirmar fecha original':'Toma '+takenYear+' · falta día y mes válidos');
 }
 // Preserve the surname even if it touches the age marker.
 s=s.replace(/([\s_,.-])edad\s*(\d{1,2})(?=\p{L})(?!a[ñn]os)/giu,(m,sep,num)=>sep+'EDAD '+num+' AÑOS ');
 const order=s.match(/^([\p{L}’' -]+?)[\s_,.-]+(?:edad[\s_:-]*)?\d{1,2}[\s_]*a[ñn]os(?=[\p{L}\s_,.-])/iu);
 s=s.replace(/(^|[\s_,.-])(\d{1,2}[\s_]*a[ñn]os)(?=\p{L})/iu,'$1$2 ');
 const am=s.match(/(?:^|[\s_,.-])(?:edad[\s_:-]*)?(\d{1,2})[\s_]*(?:a(?:ñ|n)os|a)(?=$|[\s_,.-])/i);if(am){reportedAge=+am[1];s=s.replace(am[0],' ');}
 const gm=s.match(/(?:^|[\s_,.-])(?:(?:sexo|g[eé]nero)[\s_:=.-]*(masculino|femenino|m|f)|(?:masculino|femenino))(?=$|[\s_,.-])/iu);let gender='';if(gm){gender=/^(?:m|masculino)$/i.test(gm[1]||gm[0].trim().replace(/^[_,.-]+/,''))?'Masculino':'Femenino';s=s.replace(gm[0],' ');flags.push('Género indicado en archivo: confirmar');}
 const obs=s.match(/\b(?:no[\s_]*en[\s_]*reposo|llevo[\s_]*ortodoncia|llevó[\s_]*ortodoncia|sin[\s_]*nac)\b/iu);if(obs){flags.push(obs[0].replace(/_/g,' '));s=s.replace(obs[0],' ');}
 const parts=s.replace(/\bedad\b/ig,' ').split(/[\s_,.-]+/u).filter(Boolean);if(parts.some(x=>/\d/.test(x)))flags.push('Texto no reconocido: revisar');const words=parts.filter(x=>/^[\p{L}’']+$/u.test(x));let last=words.slice(0,2).join(' '),first=words.slice(2).join(' ');
 if(order&&am){
  const n=order[1].trim().split(/[ -]+/).length;
  if(n>=1&&n<=3&&words.length===n+2){first=words.slice(0,n).join(' ');last=words.slice(n).join(' ');flags.push('Verificar orden de nombres y apellidos');}
 }if(words.length<3)flags.push('Nombre incompleto');
 const calculated=age(birth,exam);if(reportedAge!==null&&calculated!==null&&reportedAge!==calculated)flags.push('Edad no coincide');let birthEstimated=false;if(!birth&&!bm&&exam&&reportedAge!==null&&reportedAge>=0&&reportedAge<=99){birth=date(+exam.slice(0,4)-reportedAge,1,1);birthEstimated=!!birth;}if(birthEstimated)flags.push('Nacimiento referencial (no real): confirmar uso autorizado');else if(!birth)flags.push('Falta nacimiento');if(!exam)flags.push('Falta fecha de examen');else if(!exam.startsWith('2025-'))flags.push('Año distinto a 2025: verificar periodo de tesis');
 return {last,first,birth,exam,fileDate,takenYear,time,reportedAge,flags,gender,race:'Hispánico',birthEstimated,referenceAccepted:false,id:fileDate.replaceAll('-',''),approved:false};}
function normalize(x){return clean(x).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();}
globalThis.RocaParser={parse,age,validISO,normalize};if(typeof module!=='undefined')module.exports=globalThis.RocaParser;
})();
