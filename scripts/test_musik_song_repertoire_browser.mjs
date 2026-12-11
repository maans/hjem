/* Private repertoire integration gate. Reads the supplied complete wiki without
   saving it; existing score/PDF contents are never copied into this test. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
if(!process.env.MUSIK_HTML)throw new Error('Set MUSIK_HTML to the private repertoire candidate');
const wikiFile=path.resolve(process.env.MUSIK_HTML);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
let checks=0;
async function check(name,run){await run();checks++;console.log('PASS:',name);}
try{
 const context=await browser.newContext({viewport:{width:1280,height:900}}),page=await context.newPage();
 await page.goto(pathToFileURL(wikiFile).href,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.$tw?.wiki&&window.$tw?.rootWidget,{timeout:30000});
 // Keep saved open songs from creating a second floating mixer over the
 // isolated native player under test. This changes browser memory only.
 await page.evaluate(()=>{$tw.saverHandler.saveWiki=()=>true;$tw.wiki.addTiddler(new $tw.Tiddler($tw.wiki.getTiddler('$:/StoryList'),{title:'$:/StoryList',list:[]}));});
 await page.waitForFunction(()=>$tw.wiki.getSizeOfTiddlerEventQueue()===0);
 if(process.env.SONG_CANONICAL_ONLY!=='1'){
 await page.evaluate(async()=>{
  if(!$tw.wiki.getTiddler('$:/plugins/huwiki/repertoire'))throw new Error('This gate requires the installed repertoire plugin');
  const prefix='$:/plugins/huwiki/abc/';
  await $tw.modules.execute(prefix+'loader.js').load();
  $tw.wiki.addTiddler(new $tw.Tiddler({title:'$:/config/huwiki/abc/audio-engine-mode',text:'tiny'}));
  $tw.wiki.addTiddler(new $tw.Tiddler({title:'$:/state/sidebar',text:'no'}));
  $tw.saverHandler.saveWiki=()=>true;
  const Native=$tw.modules.execute(prefix+'reserve-mixer.js'),create=Native.createMixer,configs=new WeakMap();
  Native.createMixer=function(abc,getConfig,...args){const result=create.call(this,abc,getConfig,...args);configs.set(result,getConfig);return result;};
  const Floating=$tw.modules.execute(prefix+'floating-mixer.js'),mount=Floating.mount;
  Floating.mount=function(options){const mixer=mount.call(this,options);if(window.__bookTest?.host.contains(options.host))mixer.element.id='song-book-mixer';return mixer;};
  const host=document.createElement('main');host.id='song-book-test';host.style.cssText='position:relative;background:white;padding:12px;min-height:90vh;z-index:3000';document.body.prepend(host);
  const Book=$tw.modules.execute('$:/plugins/huwiki/repertoire/book-widget.js')['huwiki-repertoire-book'];
  const model=$tw.modules.execute('$:/plugins/huwiki/repertoire/model.js');
  const title='Det er risengrød',fields=$tw.wiki.getTiddler(title)?.getFieldStrings();if(!fields?.['abc-source']||!fields['repertoire-pdf'])throw new Error('Expected the existing legacy ABC+PDF song');
  const orchestra='Repertoire/Orkestre/Test-song-views',item='Repertoire/Poster/Test-song-views/item',set='Repertoire/Saetlister/Test-song-views';
  $tw.wiki.addTiddler(new $tw.Tiddler({title:orchestra,'repertoire-kind':'orchestra',name:'Test song views'}));
  $tw.wiki.addTiddler(new $tw.Tiddler({title:item,'repertoire-kind':'orchestra-item','music-title':title,'orchestra-title':orchestra}));
  $tw.wiki.addTiddler(new $tw.Tiddler({title:set,'repertoire-kind':'setlist','orchestra-title':orchestra,name:'Test song views',list:[item],'repertoire-source-role':'pdf','repertoire-sheet-format':'pdf','repertoire-overrides':'{}'}));
  const book=new Book({type:'huwiki-repertoire-book',attributes:{setlist:{type:'string',value:set}}},{wiki:$tw.wiki,parentWidget:$tw.rootWidget,document});
  const refresh=changed=>book.refresh(changed);$tw.wiki.addEventListener('change',refresh);
  window.__bookTest={host,book,model,title,fields,set,item,configs,controller:null,buffer:null,
   config(){return configs.get(this.book._songPlayer.controller.midiBuffer)?.();},
   cleanup(){$tw.wiki.removeEventListener('change',refresh);this.book.onDestroy();host.remove();Native.createMixer=create;Floating.mount=mount;}};
  book.render(host,null);
 });
 await page.waitForFunction(()=>window.__bookTest?.book._songPlayer?.controller,{timeout:30000});
 const book=page.locator('#song-book-test'),choice=book.locator('.huwrep-book-source');
 await check('legacy PDF opens with a measurable background ABC and a visible source selector',async()=>{
  await page.waitForSelector('#song-book-test .huwabc-song-pdf-page img');
  const state=await page.evaluate(()=>{
   const t=window.__bookTest,p=t.book._songPlayer,paper=t.host.querySelector('.huwabc-minimal-paper'),rect=paper.getBoundingClientRect();
   return {view:p.getSongView(),display:getComputedStyle(paper).display,width:rect.width,pdfVisible:!!Array.from(t.host.querySelectorAll('.huwabc-song-pdf')).find(n=>!n.hidden&&n.getBoundingClientRect().height>0)};
  });
  assert.equal(state.view,'pdf');assert.notEqual(state.display,'none');assert(state.width>0);assert(state.pdfVisible);
  assert(await choice.isVisible());
  await page.evaluate(()=>window.__bookTest.book._songPlayer.openMixer());
 });
 const mixer=page.locator('#song-book-mixer');
 await check('metronome starts while PDF stays visible using the native transport',async()=>{
  const prepareStarted=Date.now();
  await mixer.locator('.huwabc-mini-mixer-play').click();
  try{await page.waitForFunction(()=>window.__bookTest.book._songPlayer.controller.isStarted&&window.__bookTest.book._songPlayer.controller.percent>0,null,{timeout:95000});}
  catch(error){console.log('AUDIO DIAGNOSTIC',await page.evaluate(()=>{const t=window.__bookTest,c=t.book._songPlayer?.controller;return {view:t.book._songPlayer?.getSongView(),started:c?.isStarted,loading:c?.isLoading,loaded:c?.isLoaded,percent:c?.percent,tempo:c?.currentTempo,disposed:c?._disposed,engine:c?.midiBuffer?.getState?.(),visual:!!c?.visualObj,buffer:!!c?.midiBuffer,buttons:Array.from(t.host.querySelectorAll('button')).slice(0,8).map(n=>n.getAttribute('aria-label')||n.textContent),status:Array.from(t.host.querySelectorAll('[role=status],.huwrep-error,.huwabc-error')).map(n=>n.textContent),mixerText:document.querySelector('#song-book-mixer')?.innerText.slice(0,350)};}));throw error;}
  console.log('Native Tiny preparation ms:',Date.now()-prepareStarted);
  await mixer.locator('.huwabc-transport-sound').click();await mixer.locator('.huwabc-transport-sound').click();
  assert.equal(await mixer.locator('.huwabc-transport-sound-label').textContent(),'Metronom');
  const state=await page.evaluate(()=>{const t=window.__bookTest;t.controller=t.book._songPlayer.controller;t.buffer=t.controller.midiBuffer;t.position=t.controller.percent;return {config:t.config(),pdf:!!t.host.querySelector('.huwabc-song-pdf-page img')};});
  assert(state.pdf);assert.equal(state.config.melodyVolume,0);assert.equal(state.config.metronome,true);assert(state.config.metronomeVolume>0);
 });
 await check('set PDF to chart and back preserves controller, buffer, clock and metronome mode through wiki refresh',async()=>{
  for(const role of ['chord-stabs','pdf']){
   await choice.selectOption(role);
   await page.waitForFunction(()=>$tw.wiki.getSizeOfTiddlerEventQueue()===0);
   const state=await page.evaluate(()=>{const t=window.__bookTest,c=t.book._songPlayer.controller;return {sameController:c===t.controller,sameBuffer:c.midiBuffer===t.buffer,running:c.isStarted,position:c.percent,previous:t.position,view:t.book._songPlayer.getSongView(),config:t.config()};});
   assert(state.sameController);assert(state.sameBuffer);assert(state.running);assert(state.position>=state.previous-.001);
   assert.equal(state.view,role==='pdf'?'pdf':'chords');assert.equal(state.config.melodyVolume,0);assert.equal(state.config.metronome,true);
   assert.equal(await mixer.locator('.huwabc-transport-sound-label').textContent(),'Metronom');
  }
 });
 await check('Book fullscreen retains the same playing PDF session and image',async()=>{
  await book.locator('.huwrep-book-fullscreen-button').click();
  const result=await page.evaluate(()=>{const t=window.__bookTest;return {fullscreen:t.book.host.classList.contains('huwrep-book-fullscreen'),same:t.book._songPlayer.controller===t.controller,playing:t.controller.isStarted,pdf:!!t.book.host.querySelector('.huwabc-song-pdf-page img')};});
  assert(result.fullscreen);assert(result.same);assert(result.playing);assert(result.pdf);
  if(process.env.SONG_SCREENSHOT_DIR){await fs.mkdir(process.env.SONG_SCREENSHOT_DIR,{recursive:true});await page.screenshot({path:path.join(process.env.SONG_SCREENSHOT_DIR,'repertoire-pdf-metronome-fullscreen.png')});}
  await page.locator('.huwrep-book-fullscreen .huwrep-book-fullscreen-button').click();
 });
 await check('legacy song ABC and saved mix remain untouched',async()=>{
  assert(await page.evaluate(()=>{const t=window.__bookTest;return JSON.stringify($tw.wiki.getTiddler(t.title).getFieldStrings())===JSON.stringify(t.fields);}));
 });
 await page.evaluate(()=>window.__bookTest.cleanup());
 }
 await check('canonical Happy has one repertoire identity and all stored visual choices',async()=>{
  const result=await page.evaluate(()=>{
   const model=$tw.modules.execute('$:/plugins/huwiki/repertoire/model.js'),names=model.songs($tw.wiki).map(t=>t.fields.title).filter(title=>/Happy Xmas|War Is Over/i.test(title));
   const canonical=$tw.wiki.getTiddler('Happy Xmas (War Is Over)');
   return {names,views:canonical?model.availableViews($tw.wiki,canonical).map(v=>({id:v.role,format:v.format})):[]};
  });
  assert.deepEqual(result.names,['Happy Xmas (War Is Over)']);assert(result.views.length>=3);assert(result.views.some(v=>v.format==='pdf'));
 });
 await check('canonical standalone keeps C shapes/capo2, sounding D and metronome across all primary views',async()=>{
  await page.evaluate(async()=>{
   const prefix='$:/plugins/huwiki/abc/',ABC=await $tw.modules.execute(prefix+'loader.js').load(),title='Happy Xmas (War Is Over)';
   const fields=$tw.wiki.getTiddler(title).getFieldStrings(),Native=$tw.modules.execute(prefix+'reserve-mixer.js'),create=Native.createMixer,configs=new WeakMap();
   const Floating=$tw.modules.execute(prefix+'floating-mixer.js'),mount=Floating.mount;
   $tw.wiki.addTiddler(new $tw.Tiddler({title:'$:/config/huwiki/abc/audio-engine-mode',text:'tiny'}));
   $tw.wiki.addTiddler(new $tw.Tiddler({title:'$:/state/sidebar',text:'no'}));$tw.saverHandler.saveWiki=()=>true;
   const host=document.createElement('main');host.id='canonical-song-test';host.style.cssText='position:relative;background:white;padding:16px;min-height:90vh;z-index:3000';document.body.prepend(host);
   Native.createMixer=function(abc,getConfig,...args){const result=create.call(this,abc,getConfig,...args);configs.set(result,getConfig);return result;};
   Floating.mount=function(options){const mixer=mount.call(this,options);if(host.contains(options.host))mixer.element.id='canonical-song-mixer';return mixer;};
   const player=$tw.modules.execute(prefix+'minimal-player.js').mount(host,{ABC,wiki:$tw.wiki,source:fields['abc-source'],fields,audio:true,follow:true,followChordsOnly:true,mixerButton:true,mixerTitle:title,songView:'lyrics'});
   window.__canonicalSong={host,player,title,fields,configs,config(){return configs.get(player.controller.midiBuffer)?.();},
    cleanup(){player.destroy();host.remove();Native.createMixer=create;Floating.mount=mount;}};
   player.openMixer();
  });
  const host=page.locator('#canonical-song-test'),mixer=page.locator('#canonical-song-mixer'),select=host.locator('.huwabc-song-view-select');
  assert.equal(await select.inputValue(),'lyrics');
  await mixer.locator('.huwabc-mini-mixer-play').click();
  await page.waitForFunction(()=>window.__canonicalSong.player.controller.isStarted&&window.__canonicalSong.player.controller.percent>0,null,{timeout:95000});
  await mixer.locator('.huwabc-transport-sound').click();await mixer.locator('.huwabc-transport-sound').click();
  await page.evaluate(()=>{const t=window.__canonicalSong;t.controller=t.player.controller;t.buffer=t.controller.midiBuffer;t.position=t.controller.percent;});
  for(const view of ['chords','pdf','lyrics']){
   await select.selectOption(view);
   const state=await page.evaluate(()=>{const t=window.__canonicalSong,c=t.player.controller;return {view:t.player.getSongView(),same:c===t.controller&&c.midiBuffer===t.buffer,running:c.isStarted,position:c.percent,previous:t.position,config:t.config(),status:t.host.querySelector('.huwabc-song-key-status')?.textContent};});
   assert.equal(state.view,view);assert(state.same);assert(state.running);assert(state.position>=state.previous-.001);
   assert.equal(state.config.melodyVolume,0);assert.equal(state.config.metronome,true);assert.match(state.status,/Greb C/);assert.match(state.status,/Capo 2/);assert.match(state.status,/Klinger D/);
   assert.equal(await mixer.locator('.huwabc-transport-sound-label').textContent(),'Metronom');
   if(view==='pdf'){
    assert.match(state.status,/PDF-noder D/);assert.equal(await host.locator('.huwabc-song-pdf-page img').count(),2);
    await host.locator('.huwabc-song-pdf-page img').first().waitFor({state:'visible'});
    if(process.env.SONG_SCREENSHOT_DIR){await fs.mkdir(process.env.SONG_SCREENSHOT_DIR,{recursive:true});await page.screenshot({path:path.join(process.env.SONG_SCREENSHOT_DIR,'canonical-original-d-pdf-metronome.png')});}
   }
  }
  assert(await page.evaluate(()=>{const t=window.__canonicalSong;return JSON.stringify($tw.wiki.getTiddler(t.title).getFieldStrings())===JSON.stringify(t.fields);}));
  await page.evaluate(()=>window.__canonicalSong.cleanup());
 });
 console.log('Passed '+checks+' private repertoire browser checks.');
 await context.close();
}finally{await browser.close();}
