/* Experimental multi-reference proposals, not validated anatomical detection. */
(function(root){'use strict';
 const keys=['Occ_McG','Od_AntInf','Od_Apice','C1_Sup','C1_Inf','C2_Espin','C3','H','RGn'];
 const priorityRefinement = new Set(['Occ_McG', 'Od_AntInf', 'C1_Sup', 'C1_Inf', 'C2_Espin', 'C3', 'H', 'RGn']);
 const regions={Occ_McG:['Ba','Po','S','Co'],Od_AntInf:['Ba','Co','Xi','Po'],Od_Apice:['Ba','Po','Co','S'],C1_Sup:['Ba','Po','Co','S'],C1_Inf:['Ba','Po','Co','Xi'],C2_Espin:['Ba','Po','Co','Xi'],C3:['Ba','Co','Xi','Me'],H:['Me','Xi','Ba','PNS'],RGn:['Me','Xi','PNS','Co']};
 function fit(pairs){if(pairs.length<4)throw Error('Se necesitan al menos cuatro referencias automáticas.');let ax=0,ay=0,bx=0,by=0;for(const [a,b] of pairs){ax+=a[0];ay+=a[1];bx+=b[0];by+=b[1];}let n=pairs.length;ax/=n;ay/=n;bx/=n;by/=n;let d=0,c=0,s=0;for(const [a,b] of pairs){let x=a[0]-ax,y=a[1]-ay,u=b[0]-bx,v=b[1]-by;d+=x*x+y*y;c+=x*u+y*v;s+=x*v-y*u;}if(d<100)throw Error('Referencias demasiado próximas.');c/=d;s/=d;const scale=Math.hypot(c,s);if(scale<.55||scale>1.8||Math.abs(Math.atan2(s,c))>.55)throw Error('Orientación o escala incompatible.');const map=p=>[c*(p[0]-ax)-s*(p[1]-ay)+bx,s*(p[0]-ax)+c*(p[1]-ay)+by];const rms=Math.sqrt(pairs.reduce((sum,[a,b])=>{const p=map(a);return sum+(p[0]-b[0])**2+(p[1]-b[1])**2},0)/n);return {map,c,s,rms};}
 function pixel(im,x,y){if(x<0||y<0||x>=im.w-1||y>=im.h-1)return NaN;let i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j,k=j*im.w+i;return (1-v)*((1-u)*im.g[k]+u*im.g[k+1])+v*((1-u)*im.g[k+im.w]+u*im.g[k+im.w+1]);}
 const finite=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
 function regionFit(points,anchors,key,global){try{const pairs=regions[key].filter(k=>finite(points[k])&&finite(anchors[k])).map(k=>[points[k],anchors[k]]);const local=fit(pairs);const g=global.map(points[key]),l=local.map(points[key]);if(local.rms>22||Math.hypot(g[0]-l[0],g[1]-l[1])>85||Math.abs(Math.hypot(local.c,local.s)/Math.hypot(global.c,global.s)-1)>.28)return global;return {c:(local.c+global.c)/2,s:(local.s+global.s)/2,map:p=>{const a=global.map(p),b=local.map(p);return [a[0]*.4+b[0]*.6,a[1]*.4+b[1]*.6];},rms:Math.max(local.rms,global.rms)};}catch{return global;}}
 function normalize(a){const mean=a.reduce((s,v)=>s+v,0)/a.length,dev=a.map(v=>v-mean),norm=Math.sqrt(dev.reduce((s,v)=>s+v*v,0));return {dev,norm};}
 // Bounded fine registration of the learned landmark-centred patch. This is
 // not a generic nearest-edge snap: signed gradients preserve the learned edge orientation.
 function refine(ref,target,p,f,best,radius,name){
  const priority = priorityRefinement.has(name);
  const samples=[], sigma=priority||name==='Od_Apice'?5:7;
  const gradient=(im,x,y)=>[(pixel(im,x+1,y)-pixel(im,x-1,y))/2,(pixel(im,x,y+1)-pixel(im,x,y-1))/2];
  for(let y=-10;y<=10;y+=2)for(let x=-10;x<=10;x+=2){const v=pixel(ref,p[0]+x,p[1]+y),g=gradient(ref,p[0]+x,p[1]+y);if(!Number.isFinite(v+g[0]+g[1]))return best;const w=Math.exp(-(x*x+y*y)/(2*sigma*sigma));samples.push({x,y,v,g,w});}
  const c=f.c*best.scale,s=f.s*best.scale,limit=priority?9:5,sw=samples.reduce((a,b)=>a+b.w,0),rv=samples.reduce((a,b)=>a+b.w*b.v,0)/sw;
  const variance=samples.reduce((a,b)=>a+b.w*(b.v-rv)**2,0),energy=samples.reduce((a,b)=>a+b.w*(b.g[0]**2+b.g[1]**2),0);
  if(variance/sw<12||energy/sw<4)return best;
  function evaluate(x,y){const drift=Math.hypot(x-best.x,y-best.y);if(drift>limit||Math.hypot(best.dx+x-best.x,best.dy+y-best.y)>radius-2)return null;
   let sum=0,sq=0,cov=0,eg=0,dot=0;for(const a of samples){const u=x+c*a.x-s*a.y,v=y+s*a.x+c*a.y,t=pixel(target,u,v);const g=gradient(target,u,v);if(!Number.isFinite(t+g[0]+g[1]))return null;const gx=c*g[0]+s*g[1],gy=-s*g[0]+c*g[1];sum+=a.w*t;sq+=a.w*t*t;cov+=a.w*(a.v-rv)*t;eg+=a.w*(gx*gx+gy*gy);dot+=a.w*(a.g[0]*gx+a.g[1]*gy);}
   const tv=sq-sum*sum/sw;if(tv/sw<8||eg/sw<3)return null;const corr=cov/Math.sqrt(variance*tv),grad=dot/Math.sqrt(energy*eg);return {x,y,corr,grad,score:.45*corr+.55*grad-.012*drift};}
  const initial=evaluate(best.x,best.y);if(!initial||initial.corr<.40||initial.grad<.25)return best;
  let q = initial;
  if (priority) {
   // The coarse match may be on a neighbouring contour. Search the bounded
   // neighbourhood with the landmark-centred metric before the subpixel steps.
   for (let dy = -8; dy <= 8; dy += 2) {
    for (let dx = -8; dx <= 8; dx += 2) {
     const candidate = evaluate(best.x + dx, best.y + dy);
     if (candidate && candidate.score > q.score + 1e-5) q = candidate;
    }
   }
  }
  for(const step of [2,1,.5,.25]){for(let iteration=0;iteration<4;iteration++){let next=q;for(const dx of [-step,0,step])for(const dy of [-step,0,step]){if(!dx&&!dy)continue;const a=evaluate(q.x+dx,q.y+dy);if(a&&a.score>next.score+1e-5)next=a;}if(next===q)break;q=next;}}
  const shift=Math.hypot(q.x-best.x,q.y-best.y);if(shift<.1||shift>limit-.25||q.score<initial.score+.008||q.corr<initial.corr-.025||q.grad<initial.grad-.025)return best;
  return {...best,x:q.x,y:q.y,dx:best.dx+q.x-best.x,dy:best.dy+q.y-best.y,refined:true,refineShift:shift,refineGain:q.score-initial.score};
 }
 function match(ref,target,p,f,radius=44,name){const center=f.map(p),s=[],vals=[];for(let y=-12;y<=12;y+=3)for(let x=-12;x<=12;x+=3){const v=pixel(ref,p[0]+x,p[1]+y);if(!Number.isFinite(v))return null;s.push([x,y]);vals.push(v);}const n=s.length,base=normalize(vals);if(base.norm*base.norm/n<12)return null;
 // Signed finite differences emphasize local cortical edges, without claiming anatomical segmentation.
 const diffs=[];for(let y=0;y<9;y++)for(let x=0;x<9;x++){const i=y*9+x;if(x<8)diffs.push([i,i+1]);if(y<8)diffs.push([i,i+9]);}const gd=normalize(diffs.map(([a,b])=>vals[b]-vals[a]));const samples=new Float64Array(n),scales=[.9,1,1.1],candidates=[],seen=new Set();
 function score(dx,dy,scale){if(Math.hypot(dx,dy)>radius)return;const id=dx+','+dy+','+scale;if(seen.has(id))return;seen.add(id);let sum=0,sq=0,cov=0;for(let i=0;i<n;i++){const [x,y]=s[i],v=pixel(target,center[0]+dx+scale*(f.c*x-f.s*y),center[1]+dy+scale*(f.s*x+f.c*y));if(!Number.isFinite(v))return;samples[i]=v;sum+=v;sq+=v*v;cov+=v*base.dev[i];}const den=sq-sum*sum/n;if(den<1)return;const corr=cov/(base.norm*Math.sqrt(den));let gs=0,gq=0,gc=0;for(let i=0;i<diffs.length;i++){const [a,b]=diffs[i],v=samples[b]-samples[a];gs+=v;gq+=v*v;gc+=gd.dev[i]*v;}const gv=gq-gs*gs/diffs.length,grad=gv>1&&gd.norm>1?gc/(gd.norm*Math.sqrt(gv)):corr;const similarity=.65*corr+.35*grad;const quality=similarity-.09*Math.hypot(dx,dy)/radius;candidates.push({x:center[0]+dx,y:center[1]+dy,dx,dy,scale,corr,grad,similarity,quality});}
 for(const scale of scales)for(let y=-radius;y<=radius;y+=4)for(let x=-radius;x<=radius;x+=4)score(x,y,scale);
 const seeds=[];candidates.sort((a,b)=>b.quality-a.quality);for(const v of candidates){if(!seeds.some(p=>Math.hypot(p.dx-v.dx,p.dy-v.dy)<8))seeds.push(v);if(seeds.length===3)break;}for(const q of seeds)for(let y=q.dy-3;y<=q.dy+3;y++)for(let x=q.dx-3;x<=q.dx+3;x++)score(x,y,q.scale);
 candidates.sort((a,b)=>b.quality-a.quality);const best=candidates[0];if(!best)return null;const second=candidates.find(r=>Math.hypot(r.dx-best.dx,r.dy-best.dy)>6);const result={...best,margin:best.quality-(second?.quality??-1),edge:Math.hypot(best.dx,best.dy)>radius-4};return !result.edge&&result.similarity>=.48?refine(ref,target,p,f,result,radius,name):result;}
 // Rocabado cervical chain: each point is checked against its parent using the offsets seen in the references.
 const chain={Occ_McG:'Ba',Od_Apice:'Ba',Od_AntInf:'Od_Apice',C1_Sup:'Od_Apice',C1_Inf:'C1_Sup',C2_Espin:'Od_AntInf',C3:'Od_AntInf',H:'C3'};
 const order=['Occ_McG','Od_Apice','Od_AntInf','C1_Sup','C1_Inf','C2_Espin','C3','H','RGn'];
 const minTol={H:.22,C2_Espin:.15,Occ_McG:.15,Od_Apice:.1,RGn:.2};
 const median=a=>{const b=a.slice().sort((x,y)=>x-y),m=b.length>>1;return b.length%2?b[m]:(b[m-1]+b[m])/2;};
 function consensus(vs){const x=median(vs.map(v=>v[0])),y=median(vs.map(v=>v[1]));return {p:[x,y],spread:median(vs.map(v=>Math.hypot(v[0]-x,v[1]-y)))};}
 function propose(refs,target,anchors,maxRefs=10,fixed={}){const aligned=[];for(const r of refs){try{const pairs=Object.keys(anchors).filter(k=>finite(r.points[k])&&finite(anchors[k])).map(k=>[r.points[k],anchors[k]]),f=fit(pairs);if(f.rms<=38)aligned.push({...r,f});}catch{}}if(!aligned.length)throw Error('Las referencias de Steiner no son compatibles. Revisa la digitalización I.A.');
 aligned.sort((a,b)=>a.f.rms-b.f.rms);aligned.splice(maxRefs);
 const unit=finite(anchors.S)&&finite(anchors.Na)&&Math.hypot(anchors.Na[0]-anchors.S[0],anchors.Na[1]-anchors.S[1])>40?Math.hypot(anchors.Na[0]-anchors.S[0],anchors.Na[1]-anchors.S[1]):230;
 const options={};for(const name of keys){const opts=[];for(const r of aligned){const p=r.points[name];if(!finite(p))continue;const f=regionFit(r.points,anchors,name,r.f),base=f.map(p);if(!finite(base)||base[0]<3||base[0]>target.w-3||base[1]<3||base[1]>target.h-3)continue;const rad= name==='H'||name==='C3'||name==='C2_Espin'?64:48;const m=match(r.im,target,p,f,rad,name);const usable=m&&m.similarity>=.48&&!m.edge;opts.push(usable?{...m,base,quality:m.quality-.002*f.rms,method:'visual',ok:m.corr>=.78&&m.grad>=.55&&m.margin>=.035&&f.rms<=22}:{x:base[0],y:base[1],base,quality:-.5-.005*f.rms,method:'geometría',ok:false});}options[name]=opts;}
 const placed={},result={};
 for(const name of order){if(finite(fixed[name])){placed[name]=fixed[name].slice();result[name]={name,x:fixed[name][0],y:fixed[name][1],method:'manual',ok:true};continue;}const opts=options[name];if(!opts.length){result[name]={name,ok:false,method:'sin propuesta'};continue;}
  const parent=chain[name],pp=parent&&(placed[parent]||(finite(anchors[parent])?anchors[parent]:null));let exp;
  if(pp){const offs=aligned.filter(r=>finite(r.points[name])&&finite(r.points[parent])).map(r=>{const a=r.f.map(r.points[name]),b=r.f.map(r.points[parent]);return [a[0]-b[0],a[1]-b[1]];});exp=offs.length?consensus(offs):null;if(exp)exp.p=[pp[0]+exp.p[0],pp[1]+exp.p[1]];}
  if(!exp)exp=consensus(opts.map(o=>o.base));
  const tol=Math.max((minTol[name]||(pp?.12:.25))*unit,2.5*exp.spread);
  const dist=o=>Math.hypot(o.x-exp.p[0],o.y-exp.p[1]);
  const inside=opts.filter(o=>dist(o)<=tol).map(o=>({...o,chainScore:o.quality-.25*dist(o)/tol}));
  let best;
  if(inside.length){inside.sort((a,b)=>b.chainScore-a.chainScore);best=inside[0];const close=inside.filter(p=>p.method==='visual'&&Math.hypot(p.x-best.x,p.y-best.y)<12);const conflicting=inside.some(p=>p.method==='visual'&&p.chainScore>=best.chainScore-.06&&Math.hypot(p.x-best.x,p.y-best.y)>18);best={name,...best,ok:best.ok&&!conflicting&&dist(best)<=.6*tol,agreement:close.length,rejected:opts.length-inside.length};}
  else best={name,x:exp.p[0],y:exp.p[1],dx:0,dy:0,method:'cadena anatómica',ok:false,agreement:0,rejected:opts.length};
  delete best.base;delete best.chainScore;placed[name]=[best.x,best.y];result[name]=best;}
 return {references:aligned.length,points:keys.map(k=>result[k])};}
 function run(ref,target,points,anchors){return propose([{im:ref,points}],target,anchors);}
 root.RocaVisualEngine={run,propose,fit,match,refine,keys,chain};if(typeof module!=='undefined')module.exports=root.RocaVisualEngine;
})(globalThis);
