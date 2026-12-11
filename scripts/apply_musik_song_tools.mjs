#!/usr/bin/env node
/** Apply only the explicitly listed MusicWiki source overrides to a separate HTML copy. */
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const scriptPath=fileURLToPath(import.meta.url);
const sourceDirectory=path.resolve(path.dirname(scriptPath),'../wiki/musik/source');
const targets=[
 {title:'$:/plugins/huwiki/abc/chord-overview.js',file:'chord-lyrics-above.js',type:'application/javascript',moduleType:'library'},
 {title:'$:/musik/chord-lyrics-above.css',file:'chord-lyrics-above.css',type:'text/css'},
 ...['minimal-player.js','floating-mixer.js','performance-timeline.js','transport-follow.js','transport-controls.js','metronome.js','projector.js','projector-sources.js','song-views.js'].map(file=>({
  title:'$:/plugins/huwiki/abc/'+file,file,type:'application/javascript',moduleType:'library',allowCreate:true
 })),
 {title:'$:/plugins/huwiki/abc/projector-view.js',file:'projector-view.js',type:'application/javascript',moduleType:'widget',allowCreate:true},
 {title:'$:/plugins/huwiki/abc/projector-window',file:'projector-window.tid',type:'text/vnd.tiddlywiki',tidHeader:true,allowCreate:true},
 {title:'$:/musik/projector.css',file:'projector.css',type:'text/css',metadata:{tags:'$:/tags/Stylesheet'},allowCreate:true},
 {title:'$:/plugins/huwiki/repertoire/model.js',file:'repertoire-model.js',type:'application/javascript',moduleType:'library',allowCreate:true,requiresPlugin:'$:/plugins/huwiki/repertoire'},
 {title:'$:/plugins/huwiki/repertoire/book-widget.js',file:'repertoire-book-widget.js',type:'application/javascript',moduleType:'widget',allowCreate:true,requiresPlugin:'$:/plugins/huwiki/repertoire'}
];
const targetTitles=new Set(targets.map(target=>target.title));
const sha256=value=>crypto.createHash('sha256').update(value).digest('hex');
const jsonForScript=value=>JSON.stringify(value).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');

function sourceTextFor(target,source){
 if(typeof source!=='string'||!source.trim())throw Error('Missing source: '+target.file);
 if(!target.tidHeader)return source;
 const normal=source.replace(/\r\n/g,'\n'),end=normal.indexOf('\n\n');
 if(end<0)throw Error('Missing tiddler header: '+target.file);
 const header=normal.slice(0,end),body=normal.slice(end+2);
 if(/^title:\s*(.+)$/m.exec(header)?.[1]?.trim()!==target.title||
    /^type:\s*(.+)$/m.exec(header)?.[1]?.trim()!==target.type||!body.trim())
  throw Error('Canonical template headers do not match the target tiddler');
 return body;
}

function parseAttributes(source){
 const attrs=Object.create(null),pattern=/([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
 let match;
 while((match=pattern.exec(source))){
  const name=match[1].toLowerCase();
  if(!Object.prototype.hasOwnProperty.call(attrs,name))attrs[name]=match[2]??match[3]??match[4]??'';
 }
 return attrs;
}

function objectSpans(source){
 // JSON.parse has already validated this array. Locate each object without
 // reserializing its neighbours or parsing large plugin payloads a second time.
 let at=0;
 const whitespace=()=>{while(/[\t\n\r ]/.test(source[at]||'\0'))at++;};
 whitespace();
 if(source[at++]!=='[')throw Error('A tiddler store must be a JSON array');
 const spans=[];
 whitespace();
 while(source[at]!==']'){
  const start=at;
  if(source[at]!=='{')throw Error('Every tiddler must be an object');
  let depth=0,quoted=false,escaped=false;
  for(;at<source.length;at++){
   const ch=source[at];
   if(quoted){
    if(escaped)escaped=false;
    else if(ch==='\\')escaped=true;
    else if(ch==='"')quoted=false;
   }else if(ch==='"')quoted=true;
   else if(ch==='{')depth++;
   else if(ch==='}'&&--depth===0){at++;break;}
  }
  if(depth!==0||quoted)throw Error('Unterminated tiddler object');
  spans.push({start,end:at});
  whitespace();
  if(source[at]===','){at++;whitespace();}
  else if(source[at]!==']')throw Error('Invalid tiddler separator');
 }
 return {objects:spans,close:at};
}

function inspectWiki(html){
 // Standard TiddlyWiki JSON stores are script elements outside inert markup.
 // Ignore comments, raw-text examples and template contents.
 const tokens=/<!--[\s\S]*?-->|<(script|style|textarea|title|noscript)\b((?:"[^"]*"|'[^']*'|[^'">])*)>([\s\S]*?)<\/\1\s*>|<[^>]+>/gi;
 const stores=[],records=[],byTitle=new Map();
 let token,templateDepth=0;
 while((token=tokens.exec(html))){
  if(!token[1]){
   if(/^<template\b/i.test(token[0]))templateDepth++;
   else if(/^<\/template\s*>/i.test(token[0]))templateDepth=Math.max(0,templateDepth-1);
   continue;
  }
  if(templateDepth||token[1].toLowerCase()!=='script')continue;
  const attrs=parseAttributes(token[2]);
  if(!/(?:^|\s)tiddlywiki-tiddler-store(?:\s|$)/.test(attrs.class||''))continue;
  if(attrs.type!=='application/json')throw Error('Only standard application/json tiddler stores are supported');
  let items;
  try{items=JSON.parse(token[3]);}catch(error){throw Error('Invalid JSON in tiddler store '+(stores.length+1),{cause:error});}
  if(!Array.isArray(items))throw Error('A tiddler store must be a JSON array');
  for(const record of items){
   if(!record||typeof record!=='object'||Array.isArray(record)||
      !Object.prototype.hasOwnProperty.call(record,'title')||
      Object.keys(record).some(field=>typeof record[field]!=='string'||/[\x00-\x1F]/.test(field)))
    throw Error('Every tiddler field must be a string and field names must not contain control characters');
   if(!record.title.trim()||/[\x00-\x1F]/.test(record.title))throw Error('Invalid tiddler title');
   if(byTitle.has(record.title))throw Error('Duplicate tiddler title: '+record.title);
   byTitle.set(record.title,{record});
  }
  const bodyStart=token.index+token[1].length+token[2].length+2;
  const {objects:spans,close}=objectSpans(token[3]);
  if(spans.length!==items.length)throw Error('Tiddler span count differs from the JSON array');
  for(let i=0;i<items.length;i++){
   const entry={record:items[i],start:bodyStart+spans[i].start,end:bodyStart+spans[i].end,store:stores.length};
   records.push(entry);byTitle.set(items[i].title,entry);
  }
  stores.push({count:items.length,bodyStart,bodyEnd:bodyStart+token[3].length,appendAt:bodyStart+(spans.at(-1)?.end??close)});
 }
 if(!stores.length)throw Error('No TiddlyWiki JSON stores found');
 const core=byTitle.get('$:/core')?.record;
 if(!core||core['plugin-type']!=='plugin'||core.type!=='application/json')throw Error('The complete TiddlyWiki core is required');
 let coreData;
 try{coreData=JSON.parse(core.text);}catch(error){throw Error('The TiddlyWiki core payload is invalid',{cause:error});}
 if(!coreData?.tiddlers||typeof coreData.tiddlers!=='object'||Array.isArray(coreData.tiddlers)||!Object.keys(coreData.tiddlers).length)
  throw Error('The TiddlyWiki core has no bundled tiddlers');
 return {stores,records,byTitle};
}

function replaceSpans(html,edits){
 for(const edit of [...edits].sort((a,b)=>b.start-a.start))html=html.slice(0,edit.start)+edit.text+html.slice(edit.end);
 return html;
}

function protectedHtml(html,inspection,addition){
 const addedTitles=new Set(addition?.titles||[]);
 const edits=inspection.records.filter(entry=>targetTitles.has(entry.record.title)&&!addedTitles.has(entry.record.title))
  .map(entry=>({...entry,text:''}));
 if(addition?.titles.length){
  const first=inspection.byTitle.get(addition.titles[0]),last=inspection.byTitle.get(addition.titles.at(-1));
  // Appending adds exactly one comma before the first new record if the store
  // was nonempty. Remove that prefix with the new records for the byte check.
  const start=first.start-(addition.hadRecords?1:0);
  if(addition.hadRecords&&html[start]!==',')throw Error('Unexpected added-tiddler separator');
  edits.push({start,end:last.end,text:''});
 }
 return replaceSpans(html,edits);
}

/** Pure transformation; sourceText is keyed by the whitelisted canonical filenames. */
export function patchSongToolsHtml(html,sourceText){
 const before=inspectWiki(html),edits=[],changedTitles=[],updatedTitles=[],newRecords=[],sources=[];
 const activeTargets=targets.filter(target=>!target.requiresPlugin||before.byTitle.has(target.requiresPlugin));
 for(const target of activeTargets){
  const rawSource=sourceText[target.file],text=sourceTextFor(target,rawSource),entry=before.byTitle.get(target.title);
  if(!entry&&!target.allowCreate)throw Error('Required existing song-view tiddler is missing: '+target.title);
  if(entry&&(entry.record.type!==target.type||(target.moduleType&&entry.record['module-type']!==target.moduleType)))
   throw Error('Unexpected song-view tiddler metadata: '+target.title);
  if(target.moduleType){
   if(/^title:\s*(.+)$/m.exec(text)?.[1]?.trim()!==target.title||
      /^type:\s*(.+)$/m.exec(text)?.[1]?.trim()!==target.type||
      /^module-type:\s*(.+)$/m.exec(text)?.[1]?.trim()!==target.moduleType)
    throw Error('Canonical JavaScript headers do not match the target tiddler');
   new vm.Script(text,{filename:target.file});
  }
  sources.push({file:target.file,sha256:sha256(rawSource),installedTextSha256:sha256(text)});
  if(!entry){
   newRecords.push({title:target.title,type:target.type,...target.metadata,...(target.moduleType?{'module-type':target.moduleType}:{}),text});
   changedTitles.push(target.title);
  }else if(entry.record.text!==text){
   // Preserve every known and unknown metadata field; change only source text.
   edits.push({start:entry.start,end:entry.end,text:jsonForScript({...entry.record,text})});
   changedTitles.push(target.title);
   updatedTitles.push(target.title);
  }
 }
 const addedTitles=newRecords.map(record=>record.title),lastStore=before.stores.at(-1);
 if(newRecords.length){
  // Insert after the last original object, retaining the original trailing
  // whitespace. Existing store objects, including plugin JSON, stay untouched.
  edits.push({start:lastStore.appendAt,end:lastStore.appendAt,
   text:(lastStore.count?',':'')+newRecords.map(jsonForScript).join(',')});
 }
 const output=replaceSpans(html,edits),after=inspectWiki(output);
 if(before.records.length+newRecords.length!==after.records.length||before.stores.length!==after.stores.length||
    before.stores.some((store,i)=>after.stores[i].count!==store.count+(i===before.stores.length-1?newRecords.length:0))||
    protectedHtml(html,before)!==protectedHtml(output,after,{titles:addedTitles,hadRecords:lastStore.count>0}))
  throw Error('Protected wiki data or HTML shell changed');
 for(const {record} of before.records){
  const actual=after.byTitle.get(record.title)?.record;
  const target=activeTargets.find(target=>target.title===record.title);
  const expected=target?{...record,text:sourceTextFor(target,sourceText[target.file])}:record;
  if(JSON.stringify(actual)!==JSON.stringify(expected))throw Error('Unexpected record change: '+record.title);
 }
 for(const record of newRecords){
  const entry=after.byTitle.get(record.title);
  if(entry?.store!==before.stores.length-1||JSON.stringify(entry.record)!==JSON.stringify(record))
   throw Error('Unexpected added record: '+record.title);
 }
 return {html:output,report:{
  sourceSha256:sha256(html),outputSha256:sha256(output),
  sourceBytes:Buffer.byteLength(html),outputBytes:Buffer.byteLength(output),
  stores:before.stores.length,tiddlers:before.records.length,
  sourceTiddlers:before.records.length,outputTiddlers:after.records.length,
  sourceStoreCounts:before.stores.map(store=>store.count),outputStoreCounts:after.stores.map(store=>store.count),
  changedTitles,updatedTitles,addedTitles,unchangedTiddlers:before.records.length-updatedTitles.length,
  protectedDataAndShellUnchanged:true,sources
 }};
}

// Reuse the validated, lossless TiddlyWiki store parser for explicit content
// migrations. The code-only installer above never performs those migrations.
export {inspectWiki,replaceSpans,jsonForScript,sha256};

export async function applySongTools(input,output){
 const inputPath=path.resolve(input),outputPath=path.resolve(output);
 if(inputPath===outputPath)throw Error('Input and output must be different files; keep the backup untouched');
 const inputReal=await fs.realpath(inputPath),inputStat=await fs.stat(inputPath);
 if(!inputStat.isFile())throw Error('Input must be a regular HTML file');
 let outputStat;
 try{outputStat=await fs.lstat(outputPath);}catch(error){if(error.code!=='ENOENT')throw error;}
 if(outputStat){
  let outputReal,followed;
  try{outputReal=await fs.realpath(outputPath);followed=await fs.stat(outputPath);}catch(error){if(error.code!=='ENOENT')throw error;}
  if(outputReal===inputReal||(followed?.dev===inputStat.dev&&followed?.ino===inputStat.ino))
   throw Error('Input and output identify the same file; keep the backup untouched');
  throw Error('Output already exists; choose a fresh output path');
 }
 const inputBytes=await fs.readFile(inputPath),html=inputBytes.toString('utf8');
 if(!Buffer.from(html,'utf8').equals(inputBytes))throw Error('Input is not lossless UTF-8');
 const sourceText=Object.fromEntries(await Promise.all(targets.map(async target=>[
  target.file,await fs.readFile(path.join(sourceDirectory,target.file),'utf8')
 ])));
 const result=patchSongToolsHtml(html,sourceText),outputBytes=Buffer.from(result.html,'utf8');
 await fs.mkdir(path.dirname(outputPath),{recursive:true});
 // Exclusive creation also closes the race with a concurrently created output.
 await fs.writeFile(outputPath,outputBytes,{flag:'wx',mode:0o600});
 if(!(await fs.readFile(outputPath)).equals(outputBytes))throw Error('Output readback differs from the verified HTML');
 if(!(await fs.readFile(inputPath)).equals(inputBytes))throw Error('Input changed during processing; do not install this output');
 return {...result.report,input:inputPath,output:outputPath};
}

async function main(args){
 const usage='Usage: node scripts/apply_musik_song_tools.mjs --input /path/to/backup.html --output /path/to/new-copy.html';
 if(args.length===1&&args[0]==='--help'){console.log(usage);return;}
 const values={};
 for(let i=0;i<args.length;i+=2){
  const key=args[i],value=args[i+1];
  if(!['--input','--output'].includes(key)||!value||value.startsWith('--')||values[key])throw Error(usage);
  values[key]=value;
 }
 if(!values['--input']||!values['--output'])throw Error(usage);
 console.log(JSON.stringify(await applySongTools(values['--input'],values['--output']),null,2));
}

if(process.argv[1]&&path.resolve(process.argv[1])===scriptPath){
 main(process.argv.slice(2)).catch(error=>{console.error(error.message);process.exitCode=1;});
}
