#!/usr/bin/env node
/** Explicit, lossless migration of the two Happy Xmas views into one song. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {inspectWiki,replaceSpans,jsonForScript,sha256} from './apply_musik_song_tools.mjs';

export const HAPPY_TITLE='Happy Xmas (War Is Over)';
export const HAPPY_LEGACY=[HAPPY_TITLE+' – Akkordskema',HAPPY_TITLE+' – Sangark'];
export const HAPPY_PDF_C='$:/musik/assets/happy-xmas-c.pdf';
export const HAPPY_PDF_D='$:/musik/assets/happy-xmas-original-d.pdf';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const parseList=value=>[...String(value||'').matchAll(/\[\[([\s\S]*?)\]\]|([^\s]+)/g)].map(m=>m[1]??m[2]);
const writeList=values=>values.map(v=>/\s/.test(v)?'[['+v+']]':v).join(' ');
const replaceName=value=>HAPPY_LEGACY.includes(value)?HAPPY_TITLE:value;

function cleanNotes(value){
 return String(value||'').split('\n').filter(line=>!(line.includes('[[')&&HAPPY_LEGACY.every(title=>line.includes(title)))).join('\n').replace(/\n{3,}/g,'\n\n').trim();
}
function rewriteReferences(record){
 let next=record;
 function set(key,value){if(value!==record[key]){if(next===record)next={...record};next[key]=value;}}
 for(const [key,value] of Object.entries(record)){
  if(key==='title'||key==='abc-source'||key==='abc-accompaniment'||key==='repertoire-song-views'||key==='tags')continue;
  if(HAPPY_LEGACY.includes(value)){set(key,HAPPY_TITLE);continue;}
  if(key==='list'||key==='repertoire-list'){
   const list=parseList(value),mapped=list.map(replaceName);
   if(list.some((title,i)=>title!==mapped[i]))set(key,writeList([...new Set(mapped)]));
  }else if(key==='text'&&(!record.type||record.type==='text/vnd.tiddlywiki')&&!record['plugin-type']){
   let text=value;
   // Replace the known two-item navigation once, then rewrite exact link
   // targets elsewhere. Arbitrary prose and unrelated fields remain intact.
   const both='* [[Sangark – akkorder over teksten|'+HAPPY_LEGACY[1]+']]\n* [[Akkordskema – tekst over takterne|'+HAPPY_LEGACY[0]+']]';
   text=text.replace(both,'* [['+HAPPY_TITLE+']] — sangark, akkordskema og PDF.');
   text=text.replace(/\[\[([^\]]+)\]\]/g,(whole,inner)=>{
    const split=inner.lastIndexOf('|'),label=split<0?'':inner.slice(0,split),target=split<0?inner:inner.slice(split+1);
    return HAPPY_LEGACY.includes(target)?'[['+(label?label+'|':'')+HAPPY_TITLE+']]':whole;
   });
   if(record.title==='$:/DefaultTiddlers'){
    const list=parseList(text),mapped=list.map(replaceName);
    if(HAPPY_LEGACY.some(title=>value.includes(title)))text=writeList([...new Set(mapped)]);
   }
   set(key,text);
  }else if((key==='repertoire-overrides'||record.title==='$:/HistoryList'&&key==='text')&&HAPPY_LEGACY.some(t=>value.includes(t))){
   let parsed;try{parsed=JSON.parse(value);}catch{throw Error('Cannot safely migrate JSON references in '+record.title+' / '+key);}
   function visit(v){
    if(typeof v==='string')return replaceName(v);
    if(Array.isArray(v))return v.map(visit);
    if(v&&typeof v==='object'){
     const out={};for(const [k,item] of Object.entries(v)){const mapped=replaceName(k);if(own(out,mapped))throw Error('Conflicting merged reference in '+record.title);out[mapped]=visit(item);}return out;
    }
    return v;
   }
   set(key,JSON.stringify(visit(parsed)));
  }
 }
 return next;
}

function assertAssets(assets,source){
 if(!Array.isArray(assets)||!assets.length)throw Error('PDF assets are required');
 const seen=new Set(),byTitle=new Map();
 for(const asset of assets){
  if(!asset||!/^\$:\/musik\/assets\/happy-xmas-(?:c|original-d)(?:[.-])/.test(asset.title)||seen.has(asset.title)||
     Object.values(asset).some(v=>typeof v!=='string')||!['application/pdf','image/jpeg','image/png'].includes(asset.type))throw Error('Unexpected or duplicate Happy Xmas asset');
  if(asset['repertoire-generated']==='yes'&&asset['source-sha256']!==sha256(source))throw Error('Generated PDF does not match the current ABC source');
  seen.add(asset.title);byTitle.set(asset.title,asset);
 }
 for(const asset of assets.filter(a=>a.type==='application/pdf')){
  const pages=parseList(asset['repertoire-pdf-pages']);
  if(!pages.length||String(pages.length)!==asset['repertoire-pdf-page-count']||pages.some(t=>!/^image\//.test(byTitle.get(t)?.type||'')))throw Error('PDF page images are incomplete');
 }
 return byTitle;
}

/** Record transformation shared by fixture tests and the private HTML migration. */
export function consolidateHappyRecords(records,assets,options={}){
 const original=new Map(records.map(r=>[r.title,r]));
 if(original.size!==records.length)throw Error('Duplicate original title');
 const canonical=original.get(HAPPY_TITLE),legacy=HAPPY_LEGACY.map(t=>original.get(t)).filter(Boolean);
 if(!canonical&&!legacy.length)throw Error('Happy Xmas was not found; no content migration performed');
 const base=canonical||original.get(HAPPY_LEGACY[0])||legacy[0];
 const source=base['abc-source'];
 if(typeof source!=='string'||!/^K:C\s*$/m.test(source)||!/^M:6\/8\s*$/m.test(source))throw Error('Expected the verified C-major, 6/8 Happy Xmas source');
 let merged={...base};
 const presentation=new Set(['title','caption','text','abc-chord-lyrics','abc-accompaniment','created','modified','repertoire-song-views','repertoire-song-default-view']);
 for(const variant of legacy){
  if(variant['abc-source']!==source)throw Error('The Happy Xmas sources differ; preserve both until they are reconciled');
  if(cleanNotes(variant.text)!==cleanNotes(base.text)&&!canonical)throw Error('The Happy Xmas notes differ; preserve both until they are reconciled');
  for(const [key,value] of Object.entries(variant)){
   if(presentation.has(key))continue;
   if(!own(merged,key))merged[key]=value;
   else if(merged[key]!==value)throw Error('Conflicting song field: '+key);
  }
 }
 // The chord-chart record is the active edited arrangement in the legacy
 // wiki. Keep its saved mix rather than the untouched song-sheet default.
 if(!canonical&&original.get(HAPPY_LEGACY[0])?.['abc-accompaniment'])merged['abc-accompaniment']=original.get(HAPPY_LEGACY[0])['abc-accompaniment'];
 const byAsset=assertAssets(assets,source),pdfTitle=options.pdfTitle||(byAsset.has(HAPPY_PDF_D)?HAPPY_PDF_D:HAPPY_PDF_C);
 if(byAsset.get(pdfTitle)?.type!=='application/pdf')throw Error('The selected primary PDF is missing');
 const pdfKey=byAsset.get(pdfTitle)['repertoire-pdf-key'];
 const desired=[
  {id:'lyrics',kind:'lyrics',label:'Sangark · akkorder over teksten',key:'C'},
  {id:'chords',kind:'chords',label:'Akkordskema · tekst over takterne',key:'C'},
  {id:'pdf',kind:'pdf',label:pdfKey==='D'?'PDF · originale kornoder i D':'PDF · akkordskema med C-greb',source:pdfTitle,key:pdfKey}
 ];
 if(pdfTitle!==HAPPY_PDF_C&&byAsset.has(HAPPY_PDF_C))desired.push({id:'pdf-c',kind:'pdf',label:'PDF · akkordskema med C-greb',source:HAPPY_PDF_C,key:'C'});
 let views=[];
 if(canonical?.['repertoire-song-views']){
  try{views=JSON.parse(canonical['repertoire-song-views']);}catch{throw Error('Existing song view metadata is invalid');}
  if(!Array.isArray(views))throw Error('Existing song views are not a list');
 }
 for(const view of desired){const i=views.findIndex(v=>v.id===view.id);if(i<0)views.push(view);else if(options.pdfTitle&&view.kind==='pdf')views[i]={...views[i],...view};}
 merged={...merged,title:HAPPY_TITLE,caption:HAPPY_TITLE,
  'abc-chord-lyrics':'chords-above','abc-playback-transpose':'2','repertoire-capo':'2',
  'repertoire-song-views':JSON.stringify(views),
  'repertoire-song-default-view':canonical?.['repertoire-song-default-view']||'lyrics',
  'repertoire-pdf':pdfTitle,
  text:cleanNotes(base.text).replace("''C-dur · 6/8''","''C-greb · Capo 2 · klinger D · 6/8''")};
 // This field marks attached editions/assets in the repertoire model. The
 // actual song must not point at itself or it disappears from the catalogue.
 delete merged['repertoire-work-title'];
 const replacements=new Map([[HAPPY_TITLE,merged]]),deleted=new Set(HAPPY_LEGACY.filter(t=>original.has(t)));
 for(const record of records){
  if(deleted.has(record.title)||record.title===HAPPY_TITLE)continue;
  const next=rewriteReferences(record);if(next!==record)replacements.set(record.title,next);
 }
 for(const asset of assets){
  const previous=original.get(asset.title);
  if(previous&&JSON.stringify(previous)!==JSON.stringify(asset))throw Error('Existing asset differs: '+asset.title);
  replacements.set(asset.title,previous||asset);
 }
 const output=[];let inserted=false;
 for(const record of records){
  if(deleted.has(record.title)){
   if(!canonical&&!inserted){output.push(merged);inserted=true;}continue;
  }
  output.push(replacements.get(record.title)||record);
  if(record.title===HAPPY_TITLE)inserted=true;
 }
 if(!inserted)output.push(merged);
 for(const [title,record] of replacements)if(title!==HAPPY_TITLE&&!original.has(title))output.push(record);
 return {records:output,deletedTitles:[...deleted],canonical:merged};
}

/** Keep every untouched original record and the surrounding HTML byte-for-byte. */
export function consolidateHappyHtml(html,assets,options={}){
 const before=inspectWiki(html),result=consolidateHappyRecords(before.records.map(e=>e.record),assets,options);
 const next=new Map(result.records.map(r=>[r.title,r])),edits=[],changed=[],removed=[];
 for(const entry of before.records){
  const record=next.get(entry.record.title);
  if(!record){removed.push(entry.record.title);continue;}
  if(JSON.stringify(record)!==JSON.stringify(entry.record)){changed.push(record.title);edits.push({...entry,text:jsonForScript(record)});}
 }
 for(let store=0;store<before.stores.length;store++){
  const entries=before.records.filter(e=>e.store===store);
  for(let i=0;i<entries.length;i++){
   if(next.has(entries[i].record.title))continue;
   const first=i;while(i+1<entries.length&&!next.has(entries[i+1].record.title))i++;
   if(i+1<entries.length)edits.push({start:entries[first].start,end:entries[i+1].start,text:''});
   else if(first>0)edits.push({start:entries[first-1].end,end:entries[i].end,text:''});
   else edits.push({start:entries[first].start,end:entries[i].end,text:''});
  }
 }
 const additions=result.records.filter(r=>!before.byTitle.has(r.title)),last=before.stores.length-1;
 if(additions.length){const hasKept=before.records.some(e=>e.store===last&&next.has(e.record.title));edits.push({start:before.stores[last].appendAt,end:before.stores[last].appendAt,text:(hasKept?',':'')+additions.map(jsonForScript).join(',')});}
 const output=replaceSpans(html,edits),after=inspectWiki(output);
 if(after.records.length!==result.records.length||after.stores.length!==before.stores.length)throw Error('Migration changed unexpected record/store count');
 const mask=(value,inspection)=>replaceSpans(value,inspection.stores.map(s=>({start:s.bodyStart,end:s.bodyEnd,text:'[STORE]'})));
 if(mask(html,before)!==mask(output,after))throw Error('HTML shell changed');
 for(const record of result.records)if(JSON.stringify(after.byTitle.get(record.title)?.record)!==JSON.stringify(record))throw Error('Unexpected migrated record: '+record.title);
 let unchanged=0;
 for(const entry of before.records){
  const final=after.byTitle.get(entry.record.title);
  if(final&&JSON.stringify(final.record)===JSON.stringify(entry.record)){
   if(html.slice(entry.start,entry.end)!==output.slice(final.start,final.end))throw Error('Untouched record bytes changed: '+entry.record.title);unchanged++;
  }
 }
 return {html:output,report:{sourceSha256:sha256(html),outputSha256:sha256(output),sourceTiddlers:before.records.length,outputTiddlers:after.records.length,outputBytes:Buffer.byteLength(output),removedTitles:removed,changedTitles:changed,addedTitles:additions.map(r=>r.title),unchangedRecordsBytePreserved:unchanged,htmlShellUnchanged:true,canonicalTitle:HAPPY_TITLE}};
}

export async function consolidateHappyFile(input,output,privateAssetFile){
 input=path.resolve(input);output=path.resolve(output);
 if(input===output)throw Error('Keep the original file untouched');
 const bytes=await fs.readFile(input),html=bytes.toString('utf8');if(!Buffer.from(html).equals(bytes))throw Error('Input is not lossless UTF-8');
 let assets=JSON.parse(await fs.readFile(path.join(root,'wiki/musik/source/happy-xmas-pdf.json'),'utf8'));
 if(privateAssetFile)assets=assets.concat(JSON.parse(await fs.readFile(privateAssetFile,'utf8')));
 const result=consolidateHappyHtml(html,assets);
 await fs.writeFile(output,result.html,{flag:'wx',mode:0o600});
 if(!(await fs.readFile(input)).equals(bytes)||await fs.readFile(output,'utf8')!==result.html)throw Error('File changed during verified migration');
 return {...result.report,input,output};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2),usage='Usage: node scripts/consolidate_musik_song.mjs --input old.html --output new.html [--private-assets local.json]';
 const opts={};for(let i=0;i<args.length;i+=2){if(!['--input','--output','--private-assets'].includes(args[i])||!args[i+1]||opts[args[i]])throw Error(usage);opts[args[i]]=args[i+1];}
 if(!opts['--input']||!opts['--output'])throw Error(usage);
 console.log(JSON.stringify(await consolidateHappyFile(opts['--input'],opts['--output'],opts['--private-assets']),null,2));
}
