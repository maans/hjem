import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';

// Measure the installed renderer and paginator in the actual Silba wiki.
// Only per-score layout fields change; all music and concert agreements stay intact.
const target='wiki/silba/index.html';
const original=await readFile(target,'utf8');
const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
let report;
try{
 const page=await browser.newPage({viewport:{width:1180,height:1050}});
 await page.goto(pathToFileURL(process.cwd()+'/'+target).href);
 await page.waitForFunction(()=>window.$tw&&$tw.wiki&&$tw.rootWidget);
 report=await page.evaluate(()=>{
  const module=n=>$tw.modules.execute('$:/plugins/huwiki/abc/'+n+'.js');
  const ABC=module('vendor/abcjs'),sheet=module('sheet-layout'),pager=module('page-view'),transposed=module('transposed-layout');
  const model=$tw.modules.execute('$:/plugins/huwiki/repertoire/model.js');
  const live=$tw.modules.execute('$:/plugins/huwiki/repertoire/live-score.js');
  const scores=$tw.wiki.allTitles().map(t=>$tw.wiki.getTiddler(t).fields).filter(f=>f['abc-source']&&(f.tags||[]).includes('SilbaÄtnoTrack'));
  const sets=$tw.wiki.allTitles().map(t=>$tw.wiki.getTiddler(t)).filter(t=>t.fields['repertoire-kind']==='setlist');
  const audio=t=>(t.setUpAudio({chordsOff:true}).tracks||[]).map(t=>t.filter(e=>e.cmd==='note').map(e=>[Math.round(e.start*1e7),Math.round(e.duration*1e7),e.pitch,e.instrument]).sort((a,b)=>a[0]-b[0]||a[2]-b[2]||a[1]-b[1]));
  const out=[];
  for(const fields of scores){
   const sources=[fields['abc-source']];
   for(const set of sets)for(const id of model.entries($tw.wiki,set.fields.title)){
    const item=$tw.wiki.getTiddler(id);
    if(item?.fields['music-title']!==fields.title)continue;
    const source=live.apply(ABC,fields['abc-source'],model.effective($tw.wiki,set.fields.title,id)).source;
    if(!sources.includes(source))sources.push(source);
   }
   const measure=(settings)=>{
    const variants=[];
    for(let sourceIndex=0;sourceIndex<sources.length;sourceIndex++)for(const shift of [0,2,9]){
     const source=sources[sourceIndex];
     const host=document.createElement('div');host.style.width='900px';document.body.appendChild(host);
     try{
      const options={staffwidth:720,visualTranspose:shift,responsive:'resize',add_classes:true,oneSvgPerLine:true,expandToWidest:true,jazzchords:true,format:{stretchlast:true,gchordfont:'Helvetica 18 bold'},wrap:{minSpacing:1.5,maxSpacing:2.8,preferredMeasuresPerLine:3},...sheet.options(ABC,source,settings),afterParsing:t=>{sheet.prepare(t,settings,source);t.formatting.staffsep=90;}};
      const tune=ABC.renderAbc(host,source,transposed.options(ABC,host,source,options))[0];
      const svgs=[...host.querySelectorAll('svg')].filter(s=>!s.ownerSVGElement);
      const blocks=svgs.map(s=>({height:s.viewBox.baseVal.height/s.viewBox.baseVal.width,system:!!s.querySelector('.abcjs-staff-wrapper'),footer:!!s.querySelector('.abcjs-meta-bottom')}));
      const plan=pager.pack(blocks,pager.geometry(settings));
      variants.push({sourceIndex,shift,pages:plan.length,systems:plan.map(p=>p.systems),maxWidth:Math.max(...svgs.map(s=>s.viewBox.baseVal.width)),scales:plan.map(p=>p.scale),_audio:JSON.stringify(audio(tune)),audioUnchanged:true});
     }finally{host.remove();}
    }
    return variants;
   };
   const baseline=measure(fields),candidates=[];
   for(const bars of [String(fields['abc-bars-per-line']||'4'),'balanced','3','6','8'].filter((v,i,a)=>a.indexOf(v)===i)){
    const changes={'abc-bars-per-line':bars,'abc-parts-new-line':'no','abc-lines-per-page':'0','abc-paper-size':'A4','abc-page-margin':'14'};
    const variants=measure({...fields,...changes});
    variants.forEach((v,i)=>{v.audioUnchanged=v._audio===baseline[i]._audio;});
    candidates.push({changes,variants,pages:Math.max(...variants.map(v=>v.pages)),maxWidth:Math.max(...variants.map(v=>v.maxWidth))});
   }
   // Prefer one page when notes retain at least ~90% of their normal size.
   // A readable two-page spread beats a heavily reduced one-page score.
   let readable=candidates.filter(c=>c.pages<=2&&c.maxWidth<=850&&c.variants.every(v=>v.scales.every(s=>s>=.999)));
   if(!readable.length)readable=candidates.filter(c=>c.pages<=2&&c.maxWidth<=900&&c.variants.every(v=>v.scales.every(s=>s>=.999)));
   readable.sort((a,b)=>a.pages-b.pages||a.maxWidth-b.maxWidth||candidates.indexOf(a)-candidates.indexOf(b));
   const chosen=readable[0];
   if(!chosen)throw Error('No readable two-page layout: '+fields.title+' '+JSON.stringify(candidates));
   if(!chosen.variants.every(v=>v.audioUnchanged))throw Error('Layout changed playback: '+fields.title);
   for(const v of baseline)delete v._audio;
   for(const c of candidates)for(const v of c.variants)delete v._audio;
   out.push({title:fields.title,baseline,chosen,candidates});
  }
  return out;
 });
}finally{await browser.close();}
assert.equal(report.length,18,'all 18 existing Silba scores must be measured');
await writeFile('silba-page-layout-report.json',JSON.stringify(report,null,2)+'\n');
for(const row of report)console.log('SILBA_LAYOUT '+JSON.stringify({title:row.title,before:Math.max(...row.baseline.map(v=>v.pages)),after:row.chosen.pages,bars:row.chosen.changes['abc-bars-per-line'],maxWidth:row.chosen.maxWidth}));

const changes=new Map(report.map(row=>[row.title,row.chosen.changes]));
let found=0;
const updated=original.replace(/(<script\b[^>]*class="tiddlywiki-tiddler-store"[^>]*>)([\s\S]*?)(<\/script>)/g,(whole,start,body,end)=>{
 const data=JSON.parse(body);
 for(const fields of data){
  const layout=changes.get(fields.title);if(!layout)continue;
  const before=JSON.stringify(fields);
  Object.assign(fields,layout);found++;
  for(const [k,v] of Object.entries(JSON.parse(before)))if(!Object.hasOwn(layout,k))assert.deepEqual(fields[k],v);
 }
 return start+JSON.stringify(data).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029')+end;
});
assert.equal(found,18);
await writeFile(target,updated);
await writeFile('research/silba/page-layout.json',JSON.stringify({date:'2026-11-30',scores:report.map(row=>({title:row.title,pages:row.chosen.pages,fields:row.chosen.changes,verifiedViews:['C','Bb','Eb alto'],agreementVariants:row.chosen.variants.length/3}))},null,2)+'\n');
console.log('Verified 18 layout-only changes; source notes, chords, repeats, timing and agreements preserved.');
