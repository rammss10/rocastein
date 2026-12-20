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
(()=>{
'use strict';
let bank;
function templates(){
 const c=document.createElement('canvas');c.width=64;c.height=72;
 const g=c.getContext('2d',{willReadFrequently:true});
 return [...'0123456789/'].map(ch=>{
  g.clearRect(0,0,64,72);g.font='64px Arial, sans-serif';g.fillText(ch,5,58);
  const m=g.measureText(ch),left=5,top=58-m.actualBoundingBoxAscent;
  const a=g.getImageData(0,0,64,72).data;
  return Array.from({length:120},(_,i)=>{
   const x=left+(i%10+.5)*m.width/10,y=top+(Math.floor(i/10)+.5)*(58-top)/12;
   let v=0;for(let k=-1;k<=1;k++)for(let j=-1;j<=1;j++)v+=a[(Math.round(y+k)*64+Math.round(x+j))*4+3];
   return v/2295;
  });
 });
}
function corr(a,b){
 let x=0,y=0,z=0,u=0,v=0;
 for(let i=0;i<a.length;i++){x+=a[i];y+=b[i];z+=a[i]*b[i];u+=a[i]**2;v+=b[i]**2;}
 return (120*z-x*y)/Math.sqrt(Math.max(1,(120*u-x*x)*(120*v-y*y)));
}
function decode(data,w,h){
 bank??=templates();
 const color=new Float32Array(w*h),lum=new Float32Array(w*h);
 for(let i=0;i<w*h;i++){
  const l=Math.min(data[i*4],data[i*4+1]);lum[i]=l;color[i]=Math.max(0,l-data[i*4+2]);
 }
 const hits=[];
 for(const threshold of [40,65,100,155]){
  const rows=new Uint16Array(h);
  for(let i=0;i<w*h;i++)if(color[i]>=threshold)rows[Math.floor(i/w)]++;
  for(let y=0;y<h;y++){
   if(rows[y]<5)continue;
   const start=y;while(y<h&&rows[y]>=5)y++;
   const height=y-start;if(height<7||height>90)continue;
   let left=w,right=-1;
   for(let j=start;j<y;j++)for(let x=0;x<w;x++)if(color[j*w+x]>=threshold){left=Math.min(left,x);right=Math.max(right,x);}
   let width=right-left+1;
   const timed=width/height>9&&width/height<16;
   // DD/MM/YYYY HH:MM:SS. Read just the date, allowing for font metrics.
   for(const units of timed?[16,16.4,16.6]:[9]){
   const unit=(right-left+1)/units;
   const origin=timed?left-unit*.16:left;
   width=unit*(timed?9.2:9);
   if(width/height<5||width/height>9)continue;
   const step=unit;
   const bg=new Float32Array(w);
   if(timed)for(let k=left;k<=right;k++){
    let min=255;
    for(let j=start;j<y;j++)min=Math.min(min,lum[j*w+k]);
    bg[k]=min;
   }
   const sample=(x,y)=>{
    x=Math.max(0,Math.min(w-1.01,x));y=Math.max(0,Math.min(h-1.01,y));
    const i=Math.floor(y)*w+Math.floor(x),a=x%1,b=y%1;
    const at=k=>timed?Math.max(0,lum[k]-bg[k%w])+.6*color[k]:lum[k]+.5*color[k];
    return (1-b)*((1-a)*at(i)+a*at(i+1))+b*((1-a)*at(i+w)+a*at(i+w+1));
   };
   let str='',score=0,margin=1,weak=1,offset=0;
   for(let n=0;n<10;n++){
    const span=(n===2||n===5)?(timed?.6:.5):1;
    const best=bank.map(()=>-1);
    for(const dx of (timed?[-.16,-.08,0,.08,.16]:[-.1,0,.1]))for(const dy of [-.08,0,.08]){
     const a=Array.from({length:120},(_,i)=>sample(origin-.5+(offset+dx*span+(i%10+.5)*span/10)*step,start-.5+((Math.floor(i/10)+.5)/12+dy)*height));
     bank.forEach((b,i)=>best[i]=Math.max(best[i],corr(a,b)));
    }
    const val=Math.max(...best),id=best.indexOf(val);best[id]=-1;
    str+='0123456789/'[id];score+=val;weak=Math.min(weak,val);
    margin=Math.min(margin,val-Math.max(...best));offset+=span;
   }
   hits.push({str,score:score/10,weak,margin,timed,threshold,units});
   }
  }
 }
 return hits;
}

function choose(hits){
 const ok=hits.filter(x=>x.score>.54&&x.weak>.40&&x.margin>.025&&/^\d\d\/\d\d\/(?:19|20)\d\d$/.test(x.str));
 if(ok.length<2||new Set(ok.map(x=>x.str)).size!==1||!ok.some(x=>x.margin>.06&&x.score>.62))return '';
 const iso=ok[0].str.split('/').reverse().join('-');
 return RocaParser.validISO(iso)?iso:'';
}
function timedDate(hits,year){
 const good=hits.filter(x=>x.timed&&x.score>.60&&x.weak>.35&&/^\d\d\/\d\d\/(?:19|20)\d\d$/.test(x.str));
 if(new Set(good.map(x=>x.str.slice(0,5))).size!==1)return '';
 const agreement=good.filter(x=>!year||x.str.endsWith('/'+year));
 if(agreement.length<3||agreement.length<good.length*.55||
    new Set(agreement.map(x=>x.str)).size!==1||
    new Set(agreement.map(x=>x.scale+'-'+x.threshold)).size<2||
    !agreement.some(x=>x.margin>.035&&x.score>.63))return '';
 const iso=agreement[0].str.split('/').reverse().join('-');
 return RocaParser.validISO(iso)?iso:'';
}
async function readDate(file,year){
 let img;
 try{
  img=await createImageBitmap(file);
  const w=Math.ceil(img.width*.36),h=Math.min(img.height,Math.max(100,Math.ceil(img.height*.15)));
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const g=c.getContext('2d',{willReadFrequently:true});
  // Normalize the same corner shown in the panel before reading the native raster.
  if(w>300){
   for(const width of [432,648,756]){
    const height=Math.round(h*width/w);
    if(height>900)continue;
    c.width=width;c.height=height;
    g.imageSmoothingQuality='high';
    g.drawImage(img,img.width-w,0,w,h,0,0,width,height);
    const trial=decode(g.getImageData(0,0,width,height).data,width,height);
    const candidate=timedDate(trial,year)||choose(trial.filter(x=>!x.timed));
    if(candidate&&(!year||candidate.startsWith(year+'-')))return candidate;
   }
   c.width=w;c.height=h;
  }
  g.drawImage(img,img.width-w,0,w,h,0,0,w,h);
  const hits=decode(g.getImageData(0,0,w,h).data,w,h);
  const direct=choose(hits.filter(x=>!x.timed))||timedDate(hits,year);
  if(direct)return direct;
  const pending=[];
  for(const factor of [.72,1.5]){
   const width=Math.round(w*factor),height=Math.round(h*factor);
   if(width*height>2500000)continue;
   c.width=width;c.height=height;
   g.imageSmoothingQuality='high';
   g.drawImage(img,img.width-w,0,w,h,0,0,width,height);
   const retry=decode(g.getImageData(0,0,width,height).data,width,height);
   hits.push(...retry.map(x=>({...x,scale:factor})));
   const trial=choose(retry.filter(x=>!x.timed));
   if(trial)pending.push(trial);
  }
  const timed=timedDate(hits,year);if(timed)pending.push(timed);
  return pending.length&&new Set(pending).size===1?pending[0]:'';

 }catch{return '';}finally{img?.close();}
}
function apply(r,iso){
 if(!iso){
  r.datePending=true;
  r.flags=r.flags.filter(x=>!x.startsWith('Toma '));
  r.flags.unshift(r.takenYear?'Toma '+r.takenYear+' · comprueba día y mes en la imagen':'Comprueba la fecha impresa en la imagen');
  return;
 }
 r.flags=r.flags.filter(x=>!/^Toma \d|^Año distinto|^Edad no coincide|^Falta fecha de examen/.test(x));
 const conflict=r.flags.some(x=>x.startsWith('Varios años'))||(iso&&r.takenYear&&!iso.startsWith(r.takenYear+'-'));
 r.datePending=!!conflict;
 r.exam=conflict?'':iso;
 if(r.exam&&!r.idFromUser)r.id=r.exam.replaceAll('-','');
 if(r.birthEstimated)r.birth=r.exam?String(+r.exam.slice(0,4)-r.reportedAge)+'-01-01':'';
 if(!r.exam){
  r.flags.unshift(conflict?'Años en conflicto. Comprueba la fecha impresa.':'Toma '+r.takenYear+' · escribe la fecha exacta impresa antes de verificar');
  return;
 }
 r.flags.unshift('Fecha leída en la imagen: '+iso.split('-').reverse().join('/')+' · confirma antes de registrar');
 if(!iso.startsWith('2025-'))r.flags.push('Año distinto a 2025: verificar periodo de tesis');
 if(r.birth&&r.reportedAge!==null&&RocaParser.age(r.birth,iso)!==r.reportedAge)r.flags.push('Edad no coincide');
}
RocaParser.readDate=readDate;
RocaParser.applyDate=apply;
RocaParser.chooseDate=choose;RocaParser.timedDate=timedDate;
})();
