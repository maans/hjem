import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
import {HAPPY_TITLE,HAPPY_LEGACY,HAPPY_PDF_C,consolidateHappyRecords,consolidateHappyHtml} from './consolidate_musik_song.mjs';
import {inspectWiki} from './apply_musik_song_tools.mjs';
const source=await fs.readFile(new URL('../wiki/musik/source/happy-xmas-c.abc',import.meta.url),'utf8');
const assets=JSON.parse(await fs.readFile(new URL('../wiki/musik/source/happy-xmas-pdf.json',import.meta.url),'utf8'));
const mix=JSON.stringify({enabled:true,metronome:true,metronomeVolume:60,metronomeSound:'wood',backingModes:{chords:'mute'}});
function songs(){return HAPPY_LEGACY.map((title,i)=>({title,type:'text/vnd.tiddlywiki',text:'User notes stay intact',tags:'Musik ABC',
 'abc-source':source,'abc-key':'C','abc-accompaniment':i?'{}':mix,'abc-chord-lyrics':i?'chords-above':'above',custom:'private field'}));}
const core={title:'$:/core',type:'application/json','plugin-type':'plugin',text:JSON.stringify({tiddlers:{fixture:{text:'core stays intact'}}})};
const untouched={title:'Another song',text:'Keep this exactly! { } </script>',custom:'user value'};
const encode=v=>JSON.stringify(v,null,1).replace(/</g,'\\u003c');
function wiki(stores){return '<!doctype html><html><body>KEEP SHELL\n'+stores.map(a=>'<script type="application/json" class="tiddlywiki-tiddler-store">\n[\n'+a.map(encode).join(',\n \t')+'\n]\n</script>').join('\n<p>Between stores stays</p>\n')+'\n</body></html>';}

test('one identity preserves source, edited mix and private metadata with three views',()=>{
 const result=consolidateHappyRecords([core,...songs(),untouched],assets),song=result.canonical;
 assert.equal(result.records.filter(t=>t['abc-source-file']==='happy-xmas-c.abc'||t.title===HAPPY_TITLE).length,1);
 assert(!result.records.some(t=>HAPPY_LEGACY.includes(t.title)));
 assert.equal(song['abc-source'],source);assert.equal(song['abc-accompaniment'],mix);assert.equal(song.custom,'private field');
 assert.equal(song['abc-playback-transpose'],'2');assert.equal(song['repertoire-capo'],'2');assert.equal(song['abc-key'],'C');
 assert.equal(song['repertoire-work-title'],undefined,'the song itself must remain visible in the repertoire');
 assert.deepEqual(JSON.parse(song['repertoire-song-views']).map(v=>v.kind),['lyrics','chords','pdf']);
 assert.equal(song['repertoire-pdf'],HAPPY_PDF_C);assert.deepEqual(result.records.find(t=>t.title===untouched.title),untouched);
});
test('set order, exact references and open-song lists migrate without duplicate songs',()=>{
 const list='[[Before]] [['+HAPPY_LEGACY[0]+']] [['+HAPPY_LEGACY[1]+']] [[After]]';
 const records=[...songs(),{title:'Set',list,text:'[[Old name|'+HAPPY_LEGACY[0]+']]'},
  {title:'Entry','source-title':HAPPY_LEGACY[1],custom:'keep'},
  {title:'$:/DefaultTiddlers',text:list},{title:'$:/StoryList',list},
  {title:'$:/HistoryList',type:'application/json',text:JSON.stringify({stack:[{title:HAPPY_LEGACY[0]}]})}];
 const out=consolidateHappyRecords(records,assets).records,find=title=>out.find(r=>r.title===title);
 assert.equal(find('Set').list,'Before [['+HAPPY_TITLE+']] After');
 assert.equal(find('$:/DefaultTiddlers').text,find('Set').list);assert.equal(find('$:/StoryList').list,find('Set').list);
 assert.equal(find('Entry')['source-title'],HAPPY_TITLE);assert.equal(find('Entry').custom,'keep');
 assert.equal(find('Set').text,'[[Old name|'+HAPPY_TITLE+']]');
 assert.equal(JSON.parse(find('$:/HistoryList').text).stack[0].title,HAPPY_TITLE);
});
test('different sources, notes or unknown metadata stop consolidation before loss',()=>{
 for(const [field,value] of [['abc-source',source+'\nN:Private edit'],['text','Other user notes'],['custom','different value']]){
  const records=songs();records[1][field]=value;assert.throws(()=>consolidateHappyRecords(records,assets),/differ|Conflicting/);
 }
});
test('generated PDF freshness, complete page images and asset namespace are enforced',()=>{
 const stale=structuredClone(assets);stale[0]['source-sha256']='wrong';assert.throws(()=>consolidateHappyRecords(songs(),stale),/does not match/);
 assert.throws(()=>consolidateHappyRecords(songs(),assets.slice(0,2)),/incomplete/);
 const bad=structuredClone(assets);bad[1].title='Another user file';assert.throws(()=>consolidateHappyRecords(songs(),bad),/Unexpected/);
});
test('HTML migration handles first, last and whole-store removals and preserves all other bytes',()=>{
 for(const stores of [[ [core,...songs(),untouched] ],[ [core,untouched,...songs()] ],[ [core,untouched],songs() ],[ [core,songs()[0]],[songs()[1],untouched],[] ]]){
  const html=wiki(stores),result=consolidateHappyHtml(html,assets),out=inspectWiki(result.html);
  assert.equal(out.records.filter(e=>e.record.title===HAPPY_TITLE).length,1);
  assert(!out.records.some(e=>HAPPY_LEGACY.includes(e.record.title)));
  assert(result.html.includes(encode(core)));assert(result.html.includes(encode(untouched)));
  assert.equal(result.report.htmlShellUnchanged,true);
  const twice=consolidateHappyHtml(result.html,assets);assert.equal(twice.html,result.html);assert.deepEqual(twice.report.removedTitles,[]);
 }
});
test('later extra view versions survive a repeated migration',()=>{
 const first=consolidateHappyRecords(songs(),assets),song=first.canonical;
 const views=JSON.parse(song['repertoire-song-views']);views.push({id:'extra-text',kind:'lyrics',label:'My later text version'});song['repertoire-song-views']=JSON.stringify(views);
 const second=consolidateHappyRecords(first.records,assets);
 assert.deepEqual(JSON.parse(second.canonical['repertoire-song-views']),views);
 assert.equal(second.canonical['abc-accompaniment'],mix);
});
