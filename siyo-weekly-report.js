/* Rapport hebdomadaire. Calcul et rendu sur le lot de rapports déjà autorisé. */
(() => {
'use strict';
const num = n => typeof n === 'number' && Number.isFinite(n);
const fmt = n => n.toLocaleString('fr-FR',{maximumFractionDigits:2});
const ml = n => n===null ? '—' : fmt(n)+' ml';
const esc = v => String(v ?? '').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const dateOK = d => /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d+'T00:00:00Z')) && new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
function shift(d,n){const x=new Date(d+'T00:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10);}
const dd = d=>d.split('-').reverse().join('/');
const unique=(items)=>[...new Set(items)];
const stages=[['f','Fouille'],['s','Soudure'],['ess','Essais conformes']];
const preferred=['315','225','160','63','110'];
const precision = x => Math.round(x*1000)/1000;
function calendar(from,to){
  const by=[]; if(!dateOK(from)||!dateOK(to)||from>to)return by;
  if((Date.parse(to)-Date.parse(from))/86400000>12000)return by;
  for(let d=from;d<=to;d=shift(d,1))by.push(d);
  return by;
}
function model({locs=[],reports={},constraints=[],project,monday,to,start,materialTracking=false}){
  if(!dateOK(monday)||!dateOK(to)) throw new Error('Période non valide.');
  const sunday=shift(monday,6), stop=to<sunday?to:sunday, from=dateOK(start)&&start>monday?start:monday;
  const all=Object.keys(reports).filter(d=>dateOK(d)&&d<=stop&&reports[d]?.loc).sort();
  const week=all.filter(d=>d>=from), weekSet=new Set(week);
  const workday=d=>new Date(d+'T00:00:00Z').getUTCDay()!==0;
  const expected=calendar(from,stop).filter(workday);
  const historic=dateOK(start)?calendar(start,stop).filter(workday):[];
  const groups=new Map();
  const qualified=(id,d)=>['complete','idle'].includes(reports[d]?.entryStatus?.[id]);
  const weekConfirmed=expected.filter(d=>locs.length>0 && locs.every(l=>qualified(l.id,d)));
  for(const l of locs)for(const z of l.zones||[])for(const [raw,ref] of Object.entries(z.dn||{})){
    const dia=String(raw).replace(/^DN\s*/i,'');
    const g=groups.get(dia)||{dia,target:0,targetGood:true,segments:0,cumAll:true,weekAll:true,anomaly:false,mats:new Set(),rows:{}};
    groups.set(dia,g);g.segments++;
    if((typeof ref==='number'||(typeof ref==='string'&&ref.trim()))&&Number.isFinite(Number(ref))&&Number(ref)>0)g.target+=Number(ref);else g.targetGood=false;
    if(materialTracking)g.mats.add(z.material==='PVC'?'PVC':'PEHD');
    for (const field of ['r',...stages.map(v=>v[0])]){
      if(field==='s'&&materialTracking&&z.material==='PVC')continue;
      const s=g.rows[field]??={weekly:0,cum:0,wKnown:false,cKnown:false,adjust:0,perDate:new Set()};
      const wSeen=new Set(),cSeen=new Set();let part=0;
      for(const d of all){
        const rp=reports[d], status=rp.entryStatus?.[l.id];
        const value=rp.loc[l.id]?.zones?.[z.zid]?.[raw]?.[field];
        const good=num(value)&&(value!==0||qualified(l.id,d)||rp.kind==='correction');
        const trustedZero=status==='idle'&&!num(value)&&rp.kind!=='correction';
        if(good||trustedZero){
          const val=good?value:0;part+=val;s.cum+=val;s.cKnown=true;
          if(qualified(l.id,d)&&rp.kind!=='correction')cSeen.add(d);
          if(weekSet.has(d)){
            if(rp.kind==='correction'||val<0)s.adjust+=val;
            else{s.weekly+=val;s.wKnown=true;if(val>0)s.perDate.add(d);}
            if(qualified(l.id,d)&&rp.kind!=='correction')wSeen.add(d);
          }
        }
      }
      if(field==='r'){
        g.cumAll &&= historic.length>0 && historic.every(d=>cSeen.has(d)) && all.filter(d=>d>=start&&!workday(d)&&reports[d].kind!=='correction').every(d=>cSeen.has(d));
        g.weekAll &&= expected.length>0 && expected.every(d=>wSeen.has(d)) && week.filter(d=>!workday(d)&&reports[d].kind!=='correction').every(d=>wSeen.has(d));
        if((Number(ref)>0&&part>Number(ref)+.005)||part<-.005)g.anomaly=true;
      }
    }
  }
  const gs=[...groups.values()].sort((a,b)=>(preferred.includes(a.dia)?preferred.indexOf(a.dia):20)-(preferred.includes(b.dia)?preferred.indexOf(b.dia):20)||a.dia.localeCompare(b.dia,'fr',{numeric:true}));
  const partial=(v,known,full)=>known?ml(precision(v))+(full?'':'*'):'—';
  const pose=gs.map(g=>{const s=g.rows.r;return {diameter:'DN'+g.dia,weekly:partial(s.weekly,s.wKnown,g.weekAll),total:partial(s.cum,s.cKnown,g.cumAll),remaining:s.cKnown&&g.targetGood&&!g.anomaly?partial(Math.max(0,precision(g.target-s.cum)),true,g.cumAll):'—',target:g.targetGood?ml(precision(g.target)):'—'};});
  const stats=gs.flatMap(g=>stages.filter(([id])=>g.rows[id]?.cKnown||g.rows[id]?.wKnown).map(([id,label])=>{const s=g.rows[id];return {diameter:'DN'+g.dia,activity:label,weekly:s.wKnown?ml(precision(s.weekly)):'—',total:s.cKnown?ml(precision(s.cum)):'—',target:'—',rate:'—'};}));
  const sums=gs.reduce((a,g)=>({pose:a.pose+g.rows.r.cum,weekly:a.weekly+g.rows.r.weekly,target:a.target+g.target,correct:a.correct+g.rows.r.adjust}),{pose:0,weekly:0,target:0,correct:0});
  const pos=sum=>precision(sum);
  const goalGood=gs.length>0&&gs.every(g=>g.targetGood)&&sums.target>0;
  const cumulative=gs.some(g=>g.rows.r.cKnown);
  const definitive=goalGood&&gs.every(g=>g.cumAll&&!g.anomaly);
  const rate=goalGood&&cumulative&&sums.pose>=0?sums.pose/sums.target*100:null;
  const status=definitive?'Taux global':gs.some(g=>g.anomaly)?'Écart à vérifier':'Sur les saisies disponibles';
  const remaining=definitive?ml(Math.max(0,pos(sums.target-sums.pose))):'Non calculable';
  const progress=(cumulative?ml(pos(sums.pose)):'Posé non renseigné')+' / '+(goalGood?ml(pos(sums.target)):'objectif non renseigné')+' · '+(rate===null?'Taux non calculable':fmt(rate)+' % · '+status)+' · Reste global : '+remaining;
  const daysWithPose=unique(gs.flatMap(g=>[...g.rows.r.perDate])).length;
  const activities=gs.filter(g=>g.rows.r.wKnown&&g.rows.r.weekly>0).map(g=>'DN'+g.dia+' : '+ml(pos(g.rows.r.weekly))+' de pose déclarée cette semaine.');
  stages.forEach(([id,label])=>gs.filter(g=>g.rows[id]?.wKnown&&g.rows[id].weekly>0).forEach(g=>activities.push('DN'+g.dia+' : '+ml(pos(g.rows[id].weekly))+' · '+label+'.')));
  const cs=new Map();
  for(const c of constraints) {
    if(!dateOK(c.date)||c.date<from||c.date>stop||!dateOK(c.reportDate)||c.reportDate>stop||!String(c.observation||'').trim())continue;
    const scope=locs.find(l=>l.id===c.localite)?.nm||'Ensemble du chantier',key=[c.localite,c.observation.trim().toLocaleLowerCase('fr'),c.action||''].join('\u001f');
    const v=cs.get(key)||{scope,dates:[],refs:[],observation:c.observation,action:c.action||''};v.dates.push(dd(c.date));if(c.reference)v.refs.push(c.reference);cs.set(key,v);
  }
  const notes=['Source : rapports journaliers du projet dans SIYO Pilot et linéaires du paramétrage actif. Les cumuls sont nets des corrections.',
    '— : donnée non renseignée ou non calculable. * : donnée partielle ; reste indicatif = objectif moins cumul documenté. Un zéro confirmé n’est pas une saisie manquante.'];
  if(!definitive&&rate!==null)notes.push('La barre porte sur les mètres documentés, pas sur un taux d’avancement définitif.');
  if (gs.some(g=>g.anomaly))notes.push('Un cumul est négatif ou dépasse son linéaire. Vérifier les corrections et le paramétrage ; les chiffres ne sont pas plafonnés.');
  if (sums.correct||gs.some(g=>g.rows.r.adjust))notes.push('Corrections de pose distinctes de la production de la semaine : '+ml(pos(sums.correct))+' (net).');
  if (stop<sunday)notes.push('Semaine en cours : données arrêtées au '+dd(stop)+'.');
  if (!dateOK(start))notes.push('Date de début du projet non renseignée : le caractère exhaustif du cumul ne peut pas être confirmé.');
  const summary=week.length?week.length+' rapport(s) journalier(s) entrant dans la période ; '+weekConfirmed.length+' / '+expected.length+' journées de référence confirmées sur tous les fronts.':'Aucun rapport journalier enregistré dans cette période.';
  const weekAny=gs.some(g=>g.rows.r.wKnown),weekFull=gs.length>0&&gs.every(g=>g.weekAll);
  const cadence=daysWithPose?ml(pos(sums.weekly)/daysWithPose)+'/jour avec pose déclarée ('+daysWithPose+' j)'+(!weekFull?' · indicatif':''):'Non calculée : aucun jour avec pose positive renseignée';
  const conclusion=weekAny?'Pose déclarée cette semaine : '+ml(pos(sums.weekly))+(weekFull?'.':' (données disponibles).')+' Cadence : '+cadence+'.':'Pose hebdomadaire non renseignée. Consulter les saisies avant diffusion.';
  const hasAnomaly=gs.some(g=>g.anomaly),clientNotes=[];
  if([...pose,...stats].some(row=>Object.values(row).includes('—')))clientNotes.push('— : donnée non disponible.');
  if(pose.some(row=>[row.weekly,row.total,row.remaining].some(v=>v.endsWith('*'))))clientNotes.push('* : données partielles.');
  if(hasAnomaly)clientNotes.push('Écart entre cumul et objectif sur un ou plusieurs tronçons.');
  if(sums.correct||gs.some(g=>g.rows.r.adjust))clientNotes.push('Corrections nettes de linéaire : '+ml(pos(sums.correct))+'.');
  const clientProgress=[(cumulative?ml(pos(sums.pose)):'Cumul non renseigné')+' / '+(goalGood?ml(pos(sums.target)):'objectif non renseigné'),
    rate===null?'Taux non calculable':fmt(rate)+' %'+(definitive?'':hasAnomaly?' (avec écart)':' (partiel)'),
    definitive?'Reste : '+remaining:''].filter(Boolean).join(' · ');
  const clientConclusion=weekAny?'Pose hebdomadaire'+(weekFull?'':' (partielle)')+' : '+ml(pos(sums.weekly))+'.'+
    (daysWithPose?' Cadence'+(weekFull?'':' indicative')+' : '+ml(pos(sums.weekly)/daysWithPose)+'/jour de pose ('+daysWithPose+' j).':''):'Pose hebdomadaire non renseignée.';
  const client={summary:stop<sunday?'Situation au '+dd(stop)+'.':'',progress:clientProgress,conclusion:clientConclusion,notes:clientNotes};
  return {title:'Rapport hebdomadaire de suivi des travaux',project,period:'Du '+dd(monday)+' au '+dd(sunday),summary,progress,progressRate:rate,
    pose,stats,activities,constraints:[...cs.values()].map(v=>({title:v.scope+' · '+unique(v.dates).join(', '),text:v.observation+(v.refs.length?' Réf. : '+unique(v.refs).join(', '):'')})),
    actions:unique([...cs.values()].filter(v=>String(v.action).trim()).map(v=>v.scope+' : '+v.action)),photos:[],conclusion,notes,
    hasData:week.length>0,dates:week,remaining,client};
}
const exportModel=m=>({...m,...m.client,annexes:[]});
const poseHeads=['Diamètre','Posé semaine','Total posé','Reste à poser','Objectif'];
const statsHeads=['Diamètre','Activité','Semaine','Total','Objectif','Taux'];
const poseValues=m=>m.pose.map(x=>[x.diameter,x.weekly,x.total,x.remaining,x.target]);
const statsValues=m=>m.stats.map(x=>[x.diameter,x.activity,x.weekly,x.total,x.target,x.rate]);
function html(m){
 const table=(h,rows)=>rows.length?'<div class="sw-table"><table class="tb"><thead><tr>'+h.map(v=>'<th scope="col">'+esc(v)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map((v,i)=>i===0?'<th scope="row">'+esc(v)+'</th>':'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<p>Non renseigné dans les saisies de la période.</p>';
 const list=arr=>arr.length?'<ul>'+arr.map(v=>'<li>'+esc(v)+'</li>').join('')+'</ul>':'<p>Aucun élément renseigné.</p>';
 const section=(n,t,h)=>'<section><h2><span>'+n+'</span> '+t+'</h2>'+h+'</section>';
 const track=m.progressRate===null?'':'<progress max="100" value="'+Math.min(100,Math.max(0,m.progressRate))+'" aria-label="Avancement documenté"></progress>';
 return '<article class="sw-report"><header><small>SIYO | SUIVI DES TRAVAUX</small><h1>'+esc(m.title)+'</h1><p><strong>'+esc(m.project)+'</strong> · '+esc(m.period)+'</p></header>'+
 section('01','Synthèse des activités','<p>'+esc(m.summary)+'</p>'+table(poseHeads,poseValues(m))+'<div class="sw-progress"><b>Avancement global sur le linéaire objectif</b><p>'+esc(m.progress)+'</p>'+track+'</div>')+
 section('02','Tableau statistique des autres activités',table(statsHeads,statsValues(m)))+
 section('03','Activités réalisées',list(m.activities))+
 section('04','Difficultés rencontrées',m.constraints.length?m.constraints.map(c=>'<p><b>'+esc(c.title)+'</b><br>'+esc(c.text)+'</p>').join(''):'<p>Aucune difficulté renseignée.</p>')+
 section('05','Actions recommandées',list(m.actions))+
 section('06','Illustrations du chantier','<p>Les photos sélectionnées seront intégrées aux fichiers exportés.</p>')+
 section('07','Conclusion','<p>'+esc(m.conclusion)+'</p>')+'<aside>'+list(m.notes)+'</aside></article>';
}
async function pdf(m,P,bodySafe){
 const doc=await P.PDFDocument.create(), normal=await doc.embedFont(P.StandardFonts.Helvetica), bold=await doc.embedFont(P.StandardFonts.HelveticaBold);
 const navy=P.rgb(.07,.20,.36), dark=P.rgb(.13,.21,.29), gray=P.rgb(.28,.38,.47), teal=P.rgb(0,.41,.43), light=P.rgb(.92,.96,.98), pale=P.rgb(.96,.98,.99),white=P.rgb(1,1,1);
 const size=P.PageSizes.A4,w=size[0],h=size[1],x=42,width=w-84;
 let page,y;
 const safe=s=>bodySafe(String(s??'')).replace(/ +/g,' ').trim();
 function font(b){return b?bold:normal;}
 function t(s,xx,yy,fs=10,b=false,color=dark){page.drawText(safe(s),{x:xx,y:yy,size:fs,font:font(b),color});}
 function wrap(s,max,fs,b=false){
  const out=[]; let row=''; const words=safe(s).split(/\s+/);
  for(let word of words){
   while(word&&font(b).widthOfTextAtSize(word,fs)>max){
     if(row){out.push(row);row='';} let n=word.length;
     while(n>1&&font(b).widthOfTextAtSize(word.slice(0,n),fs)>max)n--;
     out.push(word.slice(0,n));word=word.slice(n);
   }
   if(row&&font(b).widthOfTextAtSize(row+' '+word,fs)>max){out.push(row);row=word;}
   else if(word)row+=(row?' ':'')+word;
  }if(row)out.push(row);return out.length?out:[''];
 }
 function newPage(){
  page=doc.addPage(size);y=h-49;
  page.drawRectangle({x:0,y:h-6,width:w,height:6,color:navy});
  t('SIYO | SUIVI DES TRAVAUX',x,h-27,8.5,true,navy);
  if(doc.getPageCount()>1){t('Rapport hebdomadaire · suite',x,y,12,true,navy);y-=19;}
 }
 function need(n){if(y-n<55)newPage();}
 function para(s,{fs=10,b=false,color=dark,indent=0}={}){
  for(const row of wrap(s,width-indent,fs,b)){need(fs+5);t(row,x+indent,y,fs,b,color);y-=fs+4;}y-=3;
 }
 function section(no,s){need(44);t(no,x,y,9.5,true,teal);t(s,x+23,y,13,true,navy);y-=23;}
 function table(heads,rows,ww){
  if(!rows.length){para('Non renseigné.');return;}
  function add(row,header,i){
   const fs=8.6;const lines=row.map((z,j)=>wrap(z,ww[j]-12,fs,header));
   const high=Math.max(...lines.map(a=>a.length))*11+10;
   if(!header&&y-high<55){newPage();add(heads,true,0);} else need(high);
   page.drawRectangle({x,y:y-high+5,width,height:high,color:header?navy:i%2?white:pale});
   let xx=x;
   lines.forEach((ls,j)=>{ls.forEach((v,k)=>t(v,xx+6,y-10-k*11,fs,header,header?white:dark));xx+=ww[j];});
   y-=high;
  }
  need(58);add(heads,true,0);rows.forEach((r,i)=>add(r,false,i));y-=12;
 }
 newPage();para(m.title,{fs:21,b:true,color:navy});
 para(m.project+' | '+m.period,{fs:11,b:true,color:navy});y-=8;
 section('01','Synthèse des activités');if(m.summary)para(m.summary);
 table(poseHeads,poseValues(m),[69,110,111,110,width-400]);
 need(76);page.drawRectangle({x,y:y-64,width,height:72,color:light});
 t('Avancement global sur le linéaire objectif',x+10,y-9,11,true,navy);y-=26;
 for(const row of wrap(m.progress,width-20,9.2,false)){t(row,x+10,y,9.2);y-=12;}
 if(m.progressRate!==null){page.drawRectangle({x:x+10,y:y-6,width:width-20,height:5,color:P.rgb(.8,.87,.91)});
 const fill=(width-20)*Math.max(0,Math.min(100,m.progressRate))/100;
 if(fill>0)page.drawRectangle({x:x+10,y:y-6,width:fill,height:5,color:teal});}y-=37;
 section('02','Tableau statistique des autres activités');table(statsHeads,statsValues(m),[58,139,90,80,77,width-444]);
 section('03','Activités réalisées');if(m.activities.length)m.activities.forEach(v=>para('• '+v));else para('Non renseigné.');
 if(doc.getPageCount()===1&&m.photos.length&&y<h-260)newPage();
 section('04','Difficultés rencontrées');
 if(m.constraints.length)m.constraints.forEach(q=>{need(35);para(q.title,{b:true});para(q.text);});else para('Aucune difficulté renseignée.');
 section('05','Actions recommandées');if(m.actions.length)m.actions.forEach(v=>para('• '+v));else para('Aucune action renseignée.');
 if(m.photos.length)need(185);
 section('06','Illustrations du chantier');
 if(!m.photos.length)para('Aucune illustration jointe.');
 const pw=(width-20)/3;
 for(let i=0;i<m.photos.length;i+=3){
   const row=m.photos.slice(i,i+3), captions=row.map((f,j)=>wrap('Photo '+(i+j+1)+' : '+f.caption,pw-12,8.6,true));
   const box=132+Math.max(...captions.map(c=>c.length))*11;
   need(box+14);
   for(let j=0;j<row.length;j++){
     const f=row[j],im=await doc.embedJpg(f.dataUrl), fit=im.scaleToFit(pw-12,112),xx=x+j*(pw+10);
     page.drawRectangle({x:xx,y:y-box+5,width:pw,height:box,color:pale});
     page.drawImage(im,{x:xx+(pw-fit.width)/2,y:y-114+(112-fit.height)/2,width:fit.width,height:fit.height});
     captions[j].forEach((caption,k)=>t(caption,xx+6,y-126-k*11,8.6,true,gray));
   }
   y-=box+11;
 }
 section('07','Conclusion');para(m.conclusion);
 m.notes.forEach(note=>para(note,{fs:8.5,color:gray}));
 doc.getPages().forEach((p,i)=>{p.drawLine({start:{x,y:42},end:{x:w-x,y:42},thickness:.7,color:light});
 p.drawText('SIYO Pilot | Rapport hebdomadaire',{x,y:28,size:8,font:normal,color:gray});
 p.drawText((i+1)+' / '+doc.getPageCount(),{x:w-x-28,y:28,size:8,font:bold,color:gray});});
 doc.setTitle(safe(m.project)+' | Rapport hebdomadaire');doc.setCreator('SIYO Pilot');
 return doc.save();
}
const api=Object.freeze({model,html,pdf,exportModel});
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else window.SiyoWeeklyReport=api;
})();
