#!/usr/bin/env node
/** Regression coverage for installing code into an existing, privately edited wiki. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import test from 'node:test';
import {patchSongToolsHtml} from './apply_musik_song_tools.mjs';

const moduleFiles=['minimal-player.js','floating-mixer.js','performance-timeline.js','transport-follow.js','transport-controls.js','metronome.js','projector.js','projector-sources.js','song-views.js','projector-view.js'];
const moduleTitle=file=>'$:/plugins/huwiki/abc/'+file;
const moduleType=file=>file==='projector-view.js'?'widget':'library';
const overviewTitle=moduleTitle('chord-overview.js'),cssTitle='$:/musik/chord-lyrics-above.css';
const templateTitle='$:/plugins/huwiki/abc/projector-window',projectorCssTitle='$:/musik/projector.css';
const newTitles=[...moduleFiles.map(moduleTitle),templateTitle,projectorCssTitle];
const approvedTitles=new Set([overviewTitle,cssTitle,...newTitles]);
const encode=value=>JSON.stringify(value).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
function jsSource(title,marker='new',kind='library'){
 return '/*\\\ntitle: '+title+'\ntype: application/javascript\nmodule-type: '+kind+'\n\\*/\nexports.marker='+JSON.stringify(marker)+';\n';
}
function sources(){
 return {
  'chord-lyrics-above.js':jsSource(overviewTitle),
  'chord-lyrics-above.css':'.music-tools { color: green; }\n',
  ...Object.fromEntries(moduleFiles.map(file=>[file,jsSource(moduleTitle(file),'new',moduleType(file))])),
  'projector-window.tid':'title: '+templateTitle+'\ntype: text/vnd.tiddlywiki\n\n<$huwabc-projector-view/>\n',
  'projector.css':'.projector { color: white; background: black; }\n',
  'repertoire-model.js':jsSource('$:/plugins/huwiki/repertoire/model.js'),
  'repertoire-book-widget.js':jsSource('$:/plugins/huwiki/repertoire/book-widget.js','new','widget')
 };
}
function fixtureStores(){
 return [
  [{title:'$:/core',type:'application/json','plugin-type':'plugin',text:encode({tiddlers:{'$:/boot/test':{text:'core fixture'}}})},
   ...Array.from({length:5},(_,i)=>({title:'$:/core-store-'+i,text:'core neighbour '+i,custom:'keep'}))],
  [{title:overviewTitle,type:'application/javascript','module-type':'library',modified:'20261211090000000',custom:'private metadata',text:jsSource(overviewTitle,'old')},
   {title:cssTitle,type:'text/css',tags:'$:/tags/Stylesheet',custom:'keep css metadata',text:'.old { color: red; }'},
   {title:'$:/plugins/huwiki/abc',type:'application/json','plugin-type':'plugin',version:'0.3.119',text:encode({tiddlers:Object.fromEntries(moduleFiles.map(file=>[moduleTitle(file),{title:moduleTitle(file),text:'bundled original'}]))})},
   ...Array.from({length:68},(_,i)=>({title:'Private song '+i,type:'text/vnd.tiddlywiki',text:'User text '+i+' with { braces }, quote " and \\ slash\nsecond line',tags:'[[school songs]]',custom:'unknown field '+i}))]
 ];
}
function makeWiki(stores=fixtureStores()){
 const fake='<script class="tiddlywiki-tiddler-store" type="application/json">[{"title":"inert","tags":[]}]</script>';
 return '<!DOCTYPE html>\n<html><head><title>Private MusicWiki</title><style>body{color:black}</style></head>\n<body>\n'+
  '<!-- '+fake+' -->\n<template>'+fake+'</template>\n<textarea>'+fake+'</textarea>\n'+
  stores.map((records,i)=>'<script data-fixture="store-'+i+'" class="other tiddlywiki-tiddler-store" type="application/json">\n[\n  '+records.map(record=>JSON.stringify(record,null,1).replace(/</g,'\\u003c')).join(',\n \t')+'\n]\n</script>').join('\n<div data-between="keep">unchanged shell</div>\n')+
  '\n<script>window.fixtureBoot=true;</script>\n</body></html>\n';
}
const realStorePattern=()=>/(<script data-fixture="store-\d+"[^>]*>)([\s\S]*?)(<\/script>)/g;
function readStores(html){return [...html.matchAll(realStorePattern())].map(match=>JSON.parse(match[2]));}
function shell(html){return html.replace(realStorePattern(),'$1[STORE BODY]$3');}
function assertStrings(stores){
 for(const record of stores.flat())for(const [field,value] of Object.entries(record))assert.equal(typeof value,'string',record.title+' '+field);
}

test('adds only the approved transport and projector tiddlers without changing private data',()=>{
 const stores=fixtureStores(),html=makeWiki(stores),result=patchSongToolsHtml(html,sources());
 const after=readStores(result.html),byTitle=new Map(after.flat().map(record=>[record.title,record]));
 assert.deepEqual(result.report.sourceStoreCounts,[6,71]);
 assert.deepEqual(result.report.outputStoreCounts,[6,83]);
 assert.equal(result.report.sourceTiddlers,77);
 assert.equal(result.report.outputTiddlers,89);
 assert.equal(result.report.unchangedTiddlers,75);
 assert.deepEqual(result.report.addedTitles,newTitles);
 assert.deepEqual(result.report.updatedTitles,[overviewTitle,cssTitle]);
 assert.equal(result.report.protectedDataAndShellUnchanged,true);
 assert.equal(shell(result.html),shell(html));
 assert.equal([...result.html.matchAll(realStorePattern())][0][2],[...html.matchAll(realStorePattern())][0][2]);
 for(const record of stores.flat()){
  const actual=byTitle.get(record.title);
  if(approvedTitles.has(record.title)){
   assert.deepEqual({...actual,text:record.text},record,'existing override metadata must survive');
  }else{
   assert.deepEqual(actual,record);
   assert.ok(result.html.includes(JSON.stringify(record,null,1).replace(/</g,'\\u003c')),'original record bytes: '+record.title);
  }
 }
 // The complete original private-data block, including its separators, is unchanged.
 const oldBody=[...html.matchAll(realStorePattern())][1][2];
 const protectedBlock=oldBody.slice(oldBody.indexOf(JSON.stringify(stores[1][2],null,1).replace(/</g,'\\u003c')),oldBody.lastIndexOf('}')+1);
 assert.ok(result.html.includes(protectedBlock));
 for(const file of moduleFiles)assert.deepEqual(byTitle.get(moduleTitle(file)),{
  title:moduleTitle(file),type:'application/javascript','module-type':moduleType(file),text:sources()[file]
 });
 assert.deepEqual(byTitle.get(templateTitle),{title:templateTitle,type:'text/vnd.tiddlywiki',text:'<$huwabc-projector-view/>\n'});
 assert.deepEqual(byTitle.get(projectorCssTitle),{title:projectorCssTitle,type:'text/css',tags:'$:/tags/Stylesheet',text:sources()['projector.css']});
 assertStrings(after);
});

test('a repeated installation is byte-identical and does not add duplicate overrides',()=>{
 const first=patchSongToolsHtml(makeWiki(),sources()),second=patchSongToolsHtml(first.html,sources());
 assert.equal(second.html,first.html);
 assert.equal(second.report.sourceSha256,second.report.outputSha256);
 assert.deepEqual(second.report.addedTitles,[]);
 assert.deepEqual(second.report.changedTitles,[]);
 assert.deepEqual(second.report.outputStoreCounts,[6,83]);
 assert.equal(second.report.unchangedTiddlers,89);
});

test('repertoire overrides are installed only when the repertoire plugin exists',()=>{
 const records=fixtureStores(),title='$:/plugins/huwiki/repertoire';
 const absent=patchSongToolsHtml(makeWiki(records),sources());
 assert(!absent.report.addedTitles.some(t=>t.startsWith(title+'/')));
 records[1].push({title,type:'application/json','plugin-type':'plugin',text:encode({tiddlers:{fixture:{text:'repertoire'}}})});
 const present=patchSongToolsHtml(makeWiki(records),sources()),after=readStores(present.html).flat();
 assert(present.report.addedTitles.includes(title+'/model.js'));
 assert(present.report.addedTitles.includes(title+'/book-widget.js'));
 assert.deepEqual(after.find(t=>t.title===title),records[1].at(-1));
 assert.equal(patchSongToolsHtml(present.html,sources()).html,present.html);
});

test('partially installed modules are updated in place with all unknown metadata preserved',()=>{
 const stores=fixtureStores(),title=moduleTitle(moduleFiles[0]);
 stores[0].push({title,type:'application/javascript','module-type':'library',text:jsSource(title,'previous'),creator:'school',custom:'retain me'});
 const result=patchSongToolsHtml(makeWiki(stores),sources()),after=readStores(result.html);
 assert.deepEqual(result.report.sourceStoreCounts,[7,71]);
 assert.deepEqual(result.report.outputStoreCounts,[7,82]);
 assert.deepEqual(result.report.addedTitles,newTitles.slice(1));
 assert.equal(after[0].filter(record=>record.title===title).length,1);
 assert.deepEqual(after[0].at(-1),{...stores[0].at(-1),text:sources()[moduleFiles[0]]});
 assert.equal(patchSongToolsHtml(result.html,sources()).html,result.html);
});

test('an empty last store receives additions while earlier stores retain their counts',()=>{
 const stores=[...fixtureStores(),[]],html=makeWiki(stores);
 const result=patchSongToolsHtml(html,sources());
 assert.deepEqual(result.report.outputStoreCounts,[6,71,12]);
 assert.equal(shell(result.html),shell(html));
 assertStrings(readStores(result.html));
 assert.equal(patchSongToolsHtml(result.html,sources()).html,result.html);
});

test('source delimiters and Unicode separators cannot end the JSON store early',()=>{
 const source=sources();
 source['transport-controls.js']=jsSource(moduleTitle('transport-controls.js'),'</script><script>alert(1)</script>\u2028\u2029');
 const result=patchSongToolsHtml(makeWiki(),source);
 assert.ok(!result.html.includes('</script><script>alert(1)'));
 assert.ok(!result.html.includes('\u2028'));
 assert.ok(!result.html.includes('\u2029'));
 const record=readStores(result.html).flat().find(item=>item.title===moduleTitle('transport-controls.js'));
 assert.equal(record.text,source['transport-controls.js']);
 assert.equal(patchSongToolsHtml(result.html,source).html,result.html);
});

test('only explicitly approved new titles can be created; original view overrides remain mandatory',()=>{
 const source={...sources(),'unapproved.js':jsSource(moduleTitle('unapproved.js'))};
 const result=patchSongToolsHtml(makeWiki(),source);
 assert.ok(!readStores(result.html).flat().some(record=>record.title===moduleTitle('unapproved.js')));
 for(const title of [overviewTitle,cssTitle]){
  const stores=fixtureStores().map(records=>records.filter(record=>record.title!==title));
  assert.throws(()=>patchSongToolsHtml(makeWiki(stores),source),/Required existing song-view tiddler is missing/);
 }
});

test('invalid stores are rejected before any source can be installed',()=>{
 const cases=[
  ['non-string tags',stores=>{stores[1][2].tags=['bad'];},/Every tiddler field must be a string/],
  ['control in field',stores=>{stores[1][2]['bad\u0000field']='x';},/control characters/],
  ['control in title',stores=>{stores[1][2].title='bad\u0000title';},/Invalid tiddler title/],
  ['duplicate across stores',stores=>{stores[1][2].title=stores[0][1].title;},/Duplicate tiddler title/],
  ['missing core',stores=>{stores[0].shift();},/complete TiddlyWiki core/],
  ['invalid core JSON',stores=>{stores[0][0].text='broken';},/core payload is invalid/],
  ['empty core',stores=>{stores[0][0].text='{"tiddlers":{}}';},/core has no bundled tiddlers/],
  ['wrong existing module type',stores=>{stores[1][0]['module-type']='startup';},/Unexpected song-view tiddler metadata/],
  ['wrong preinstalled override type',stores=>{stores[1].push({title:moduleTitle('minimal-player.js'),type:'text/plain','module-type':'library',text:'bad'});},/Unexpected song-view tiddler metadata/]
 ];
 for(const [name,mutate,error] of cases){
  const stores=fixtureStores();mutate(stores);
  assert.throws(()=>patchSongToolsHtml(makeWiki(stores),sources()),error,name);
 }
 assert.throws(()=>patchSongToolsHtml('<html>no store</html>',sources()),/No TiddlyWiki JSON stores/);
});

test('canonical source must exist, have matching module headers, and parse as JavaScript',()=>{
 const html=makeWiki(),file='performance-timeline.js';
 for(const [name,change,error] of [
  ['missing',source=>{delete source[file];},/Missing source/],
  ['wrong title',source=>{source[file]=source[file].replace(moduleTitle(file),'$:/another-title');},/headers do not match/],
  ['wrong type',source=>{source[file]=source[file].replace('type: application/javascript','type: text/plain');},/headers do not match/],
  ['wrong module type',source=>{source[file]=source[file].replace('module-type: library','module-type: startup');},/headers do not match/],
  ['wrong template title',source=>{source['projector-window.tid']=source['projector-window.tid'].replace(templateTitle,'$:/another-template');},/template headers/],
  ['syntax error',source=>{source[file]+='function {';},/Unexpected token/]
 ]){
  const source=sources();change(source);
  assert.throws(()=>patchSongToolsHtml(html,source),error,name);
 }
});

test('file installation leaves the input intact, requires fresh output, and rejects aliases and invalid UTF-8',async t=>{
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'musik-tools-patch-'));
 t.after(()=>fs.rm(temp,{recursive:true,force:true}));
 await fs.mkdir(path.join(temp,'scripts'),{recursive:true});
 await fs.mkdir(path.join(temp,'wiki/musik/source'),{recursive:true});
 const copiedScript=path.join(temp,'scripts/apply_musik_song_tools.mjs');
 await fs.copyFile(fileURLToPath(new URL('./apply_musik_song_tools.mjs',import.meta.url)),copiedScript);
 for(const [file,text] of Object.entries(sources()))await fs.writeFile(path.join(temp,'wiki/musik/source',file),text);
 const {applySongTools}=await import(pathToFileURL(copiedScript).href);
 const input=path.join(temp,'backup.html'),output=path.join(temp,'installed.html'),original=Buffer.from(makeWiki());
 await fs.writeFile(input,original);
 await assert.rejects(applySongTools(input,input),/different files/);
 const hardlink=path.join(temp,'hardlink.html'),symlink=path.join(temp,'symlink.html');
 await fs.link(input,hardlink);await fs.symlink(input,symlink);
 await assert.rejects(applySongTools(input,hardlink),/same file/);
 await assert.rejects(applySongTools(input,symlink),/same file/);
 const report=await applySongTools(input,output);
 assert.equal(report.sourceTiddlers,77);assert.equal(report.outputTiddlers,89);
 assert.deepEqual(await fs.readFile(input),original);
 assert.equal((await fs.stat(output)).mode&0o777,0o600);
 const saved=await fs.readFile(output);
 await assert.rejects(applySongTools(input,output),/Output already exists/);
 assert.deepEqual(await fs.readFile(output),saved);
 const repeated=path.join(temp,'repeated.html');
 const second=await applySongTools(output,repeated);
 assert.equal(second.sourceSha256,second.outputSha256);
 assert.deepEqual(await fs.readFile(repeated),saved);
 const invalid=path.join(temp,'invalid.html'),invalidOutput=path.join(temp,'invalid-output.html');
 await fs.writeFile(invalid,Buffer.from([0xff,0xfe]));
 await assert.rejects(applySongTools(invalid,invalidOutput),/not lossless UTF-8/);
 await assert.rejects(fs.stat(invalidOutput),{code:'ENOENT'});
});
