/* Native transport gate using two short original compositions. The supplied
   wiki is read only; source overrides and synthetic records live in a temp copy. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {applySongTools} from './apply_musik_song_tools.mjs';
const require=createRequire(import.meta.url),repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const temporary=await fs.mkdtemp(path.join(os.tmpdir(),'musik-arrangements-'));
const file=path.join(temporary,'runtime.html');
await applySongTools(process.env.MUSIK_HTML||path.join(repo,'wiki/musik/index.html'),file);
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
let checks=0;
async function check(label,run){await run();checks++;console.log('PASS:',label);}
try{
 const context=await browser.newContext({viewport:{width:1280,height:900}}),page=await context.newPage();
 await page.goto(pathToFileURL(file).href,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.$tw?.wiki&&window.$tw?.rootWidget);
 await page.evaluate(()=>{$tw.saverHandler.saveWiki=()=>true;$tw.wiki.addTiddler(new $tw.Tiddler($tw.wiki.getTiddler('$:/StoryList'),{title:'$:/StoryList',list:[]}));});
 await page.waitForFunction(()=>$tw.wiki.getSizeOfTiddlerEventQueue()===0);
 await page.evaluate(async()=>{
  const p='$:/plugins/huwiki/abc/',ABC=await $tw.modules.execute(p+'loader.js').load(),title='Original arrangement fixture';
  const source='X:1\nT:Original chart fixture\nM:6/8\nL:1/8\nQ:3/8=50\nK:C\nP:First form\n"^First words""C"z6 | "F"z6 | "G"z6 | "C"z6 |]';
  const melody='X:1\nT:Original melody fixture\nM:12/8\nL:1/8\nQ:3/8=66\nK:C\nP:Second form\n"C"C3 E3 G3 c3 | "F"F3 A3 c3 f3 |]\nw: New words follow this mel- o- dy now\n';
  const child='$:/test/arrangement-source',pdf='$:/test/arrangement.pdf',png='$:/test/arrangement-page';
  $tw.wiki.addTiddler(new $tw.Tiddler({title:'$:/config/huwiki/abc/audio-engine-mode',text:'tiny'}));
  $tw.wiki.addTiddler(new $tw.Tiddler({title:'$:/state/sidebar',text:'no'}));
  const fields={title,'repertoire-kind':'piece','abc-source':source,'abc-key':'C','abc-chords-overview':'yes','abc-chord-lyrics':'chords-above','abc-playback-transpose':'2','repertoire-capo':'2',
   'repertoire-audio-lyrics':'[{"text":"Unrelated recording words","start":0}]',
   'repertoire-song-views':JSON.stringify([{id:'chart',kind:'chords',label:'Chart'},
    {id:'melody',kind:'notation',label:'Melody',abcSource:child},
    {id:'melody-pdf',kind:'pdf',label:'Melody PDF',source:pdf,key:'D',abcSource:child},
    {id:'missing',kind:'notation',label:'Missing version',abcSource:'$:/test/unavailable-source'}])};
  $tw.wiki.addTiddler(new $tw.Tiddler(fields));
  $tw.wiki.addTiddler(new $tw.Tiddler({title:child,type:'text/vnd.abc',text:melody,'repertoire-kind':'arrangement','repertoire-work-title':title,'abc-key':'C','abc-playback-transpose':'2','repertoire-capo':'2'}));
  $tw.wiki.addTiddler(new $tw.Tiddler({title:pdf,type:'application/pdf',text:btoa('%PDF-1.4\n%%EOF\n'),'repertoire-work-title':title,'repertoire-pdf-pages':'[['+png+']]'}));
  $tw.wiki.addTiddler(new $tw.Tiddler({title:png,type:'image/png',text:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg=='}));
  const host=document.createElement('main');host.id='arrangement-native-test';host.style.cssText='position:relative;background:white;padding:16px;min-height:90vh;z-index:3000';document.body.prepend(host);
  const isolation=document.createElement('style');isolation.textContent='#arrangement-native-mixer{z-index:20000!important}';document.head.appendChild(isolation);
  const Floating=$tw.modules.execute(p+'floating-mixer.js'),mount=Floating.mount;
  Floating.mount=function(options){const mixer=mount.call(this,options);if(options.title===title)mixer.element.id='arrangement-native-mixer';return mixer;};
  const player=$tw.modules.execute(p+'minimal-player.js').mount(host,{ABC,wiki:$tw.wiki,source,fields,audio:true,follow:true,followChordsOnly:true,mixerButton:true,mixerTitle:title,songView:'chart'});
  window.__arrangementTest={host,player,title,child,fields,melody,canonical:JSON.stringify($tw.wiki.getTiddler(title).getFieldStrings())};player.openMixer();
 });
 const select=page.locator('#arrangement-native-test .huwabc-song-view-select');
 async function start(){await page.locator('#arrangement-native-mixer .huwabc-mini-mixer-play').click();await page.waitForFunction(()=>window.__arrangementTest.player.controller.isStarted&&window.__arrangementTest.player.controller.percent>0,null,{timeout:95000});}
 await check('native playing source changes to a stopped new form at its own tempo',async()=>{
  await start();await page.locator('#arrangement-native-mixer .huwabc-transport-sound').click();await page.locator('#arrangement-native-mixer .huwabc-transport-sound').click();
  await select.selectOption('melody');await page.waitForFunction(()=>window.__arrangementTest.player.controller.visualObj&&!window.__arrangementTest.player.controller.isStarted&&Number(document.querySelector('#arrangement-native-mixer .huwabc-transport-bpm')?.value)===66);
  const state=await page.evaluate(()=>{const t=window.__arrangementTest,a=t.player.getArrangement();return {position:t.player.controller.percent,title:a.sourceTitle,source:a.source,oldLyrics:a.fields['repertoire-audio-lyrics'],key:t.host.querySelector('.huwabc-song-key-status').textContent,mode:document.querySelector('#arrangement-native-mixer .huwabc-transport-sound').dataset.audioMode};});
  assert.equal(state.position,0);assert.equal(state.title,'$:/test/arrangement-source');assert.match(state.source,/M:12\/8/);assert.equal(state.oldLyrics,undefined);assert.equal(state.mode,'metronome');assert.match(state.key,/Greb C · Capo 2 · Klinger D/);
 });
 await check('native melody and paired PDF retain the same metronome buffer and advancing clock',async()=>{
  await start();
  // Regression: a chord overview may still be mounted in memory but hidden.
  // Playback must visibly highlight its current ABC note, not the hidden text.
  await page.waitForFunction(()=>window.__arrangementTest.player.element.querySelectorAll('.huwabc-playing-note').length>0,null,{timeout:10000});
  await page.evaluate(()=>{const t=window.__arrangementTest;t.controller=t.player.controller;t.buffer=t.controller.midiBuffer;t.position=t.controller.percent;});
  for(const id of ['melody-pdf','melody']){
   await select.selectOption(id);
   const state=await page.evaluate(()=>{const t=window.__arrangementTest,c=t.player.controller;return {same:c===t.controller&&c.midiBuffer===t.buffer,running:c.isStarted,position:c.percent,previous:t.position,mode:document.querySelector('#arrangement-native-mixer .huwabc-transport-sound').dataset.audioMode,pages:t.player.getPager()?.info?.().count};});
   assert(state.same);assert(state.running);assert(state.position>=state.previous);assert.equal(state.mode,'metronome');if(id==='melody-pdf')assert.equal(state.pages,1);
  }
 });
 await check('native missing-source selection stops instead of playing canonical audio, then recovers paused',async()=>{
  await select.selectOption('missing');
  assert(await page.evaluate(()=>{const t=window.__arrangementTest;return !t.player.controller.isStarted&&!t.player.controller.visualObj&&!t.player.visual&&t.player.getArrangement().source==='';}));
  await select.selectOption('melody-pdf');await page.waitForFunction(()=>window.__arrangementTest.player.controller.visualObj);
  assert(await page.evaluate(()=>{const t=window.__arrangementTest;return !t.player.controller.isStarted&&t.player.controller.percent===0&&JSON.stringify($tw.wiki.getTiddler(t.title).getFieldStrings())===t.canonical;}));
 });
 const repertoire=await page.evaluate(()=>!!$tw.wiki.getTiddler('$:/plugins/huwiki/repertoire'));
 if(repertoire){
  await page.evaluate(()=>{
   const t=window.__arrangementTest;t.player.destroy();t.host.textContent='';
   const orchestra='Repertoire/Orkestre/Arrangement-test',item='Repertoire/Poster/Arrangement-test',set='Repertoire/Saetlister/Arrangement-test';
   $tw.wiki.addTiddler(new $tw.Tiddler({title:orchestra,'repertoire-kind':'orchestra',name:'Arrangement test'}));
   $tw.wiki.addTiddler(new $tw.Tiddler({title:item,'repertoire-kind':'orchestra-item','music-title':t.title,'orchestra-title':orchestra}));
   $tw.wiki.addTiddler(new $tw.Tiddler({title:set,'repertoire-kind':'setlist','orchestra-title':orchestra,list:[item],'repertoire-source-role':'chart','repertoire-overrides':'{}'}));
   const Book=$tw.modules.execute('$:/plugins/huwiki/repertoire/book-widget.js')['huwiki-repertoire-book'];
   const book=t.book=new Book({type:'huwiki-repertoire-book',attributes:{setlist:{type:'string',value:set}}},{wiki:$tw.wiki,parentWidget:$tw.rootWidget,document});
   t.refresh=changes=>book.refresh(changes);$tw.wiki.addEventListener('change',t.refresh);book.render(t.host,null);
  });
  await page.waitForFunction(()=>window.__arrangementTest.book._songPlayer?.controller);
  await check('Book selector resolves the linked source and fullscreen preserves its PDF session',async()=>{
   await page.locator('#arrangement-native-test .huwrep-book-source').selectOption('melody-pdf');
   await page.waitForFunction(()=>window.__arrangementTest.book._songPlayer.getArrangement().sourceTitle==='$:/test/arrangement-source'&&window.__arrangementTest.book._songPlayer.controller.visualObj);
   const state=await page.evaluate(()=>{const t=window.__arrangementTest;t.player=t.book._songPlayer;return {tempo:t.book.host.querySelector('.huwrep-book-agreement-tempo').textContent,identity:$tw.modules.execute('$:/plugins/huwiki/repertoire/model.js').songs($tw.wiki).filter(x=>x.fields.title===t.title||x.fields.title===t.child).map(x=>x.fields.title)};});
   assert.match(state.tempo,/66/);assert.deepEqual(state.identity,['Original arrangement fixture']);
   await page.evaluate(()=>window.__arrangementTest.player.openMixer());await start();
   await page.evaluate(()=>{const t=window.__arrangementTest;t.controller=t.player.controller;t.buffer=t.controller.midiBuffer;});
   await page.locator('#arrangement-native-test .huwrep-book-fullscreen-button').click();
   assert(await page.evaluate(()=>{const t=window.__arrangementTest;return t.book.host.classList.contains('huwrep-book-fullscreen')&&t.player.controller===t.controller&&t.controller.midiBuffer===t.buffer&&t.controller.isStarted&&!!t.book.host.querySelector('.huwabc-song-pdf-page img');}));
   await page.locator('.huwrep-book-fullscreen .huwrep-book-source').selectOption('melody');
   assert(await page.evaluate(()=>{const t=window.__arrangementTest;return t.book._songPlayer.controller===t.controller&&t.controller.midiBuffer===t.buffer&&t.controller.isStarted;}));
  });
 }
 await page.evaluate(()=>{const t=window.__arrangementTest;if(t.book){$tw.wiki.removeEventListener('change',t.refresh);t.book.onDestroy();}else t.player.destroy();t.host.remove();});
 console.log('Passed '+checks+' native arrangement checks.');await context.close();
}finally{await browser.close();await fs.rm(temporary,{recursive:true,force:true});}
