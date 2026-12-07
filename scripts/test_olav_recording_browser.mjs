import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'/tmp/olav-browser/node_modules/playwright-core');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const file=pathToFileURL(path.join(root,'wiki/olav/index.html')).href+'#Ring%20Them%20Bells';
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--allow-file-access-from-files']});
try {
 const page=await browser.newPage({viewport:{width:1024,height:768}});
 const errors=[];page.on('pageerror',err=>errors.push(err.message));
 await page.goto(file,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.$tw&&$tw.wiki&&$tw.wiki.getTiddler('Ring Them Bells')&&$tw.modules,{timeout:30000});
 await page.waitForSelector('.huwrep-book-song-view',{state:'attached',timeout:30000});
 const downloadControls=await page.evaluate(()=>{
  const html=$tw.wiki.renderTiddler('text/html','Olavs repertoire – Start');
  const holder=document.createElement('div');holder.innerHTML=html;
  const zip=holder.querySelector('button[data-olav-download="zip"]');
  const plain=holder.querySelector('button[data-olav-download="html"]');
  const homeAudio=holder.querySelector('audio[data-olav-home-audio="ring-them-bells"]');
  return {zip:!!zip,plain:!!plain,updates:html.includes('de aktuelle lydfiler'),
    status:!!holder.querySelector('[data-olav-download-status]'),
    homeAudio:homeAudio?{src:homeAudio.getAttribute('src'),
      local:homeAudio.getAttribute('data-olav-local-src'),
      online:homeAudio.getAttribute('data-olav-online-src')}:null};
 });
 assert.ok(downloadControls.zip&&!downloadControls.plain&&downloadControls.status,
  'homepage must export the live wiki and audio at click time');
 assert.ok(downloadControls.updates,'homepage must explain live ZIP export');
 assert.deepEqual(downloadControls.homeAudio,{
  src:'https://xn--mns-ula.dk/wiki/olav/media/ring-them-bells-take2.mp3?cut=20261206-01',
  local:'./ring-them-bells-take2.mp3',
  online:'https://xn--mns-ula.dk/wiki/olav/media/ring-them-bells-take2.mp3?cut=20261206-01'},'homepage audio must default to online source');
 // The visible ⋯ button in Repertoire is NOT TiddlyWiki's ViewToolbar.
 // The three choices must be built by the exact book-widget menu in the screenshot.
 const songViewMenu=await page.evaluate(()=>{
  const module=$tw.wiki.getTiddler('$:/plugins/huwiki/repertoire/book-widget.js');
  const code=module&&module.fields.text||'';
  const selector=document.querySelector('.huwrep-book-song-view');
  return {library:!!module,sourceMenu:code.includes('huwrep-session-settings'),
   lyrics:code.includes('Sangtekst + akkorder'),
   chords:code.includes('Akkordoverblik'),
   selectedMenu:!!selector,options:selector?Array.from(selector.options,o=>o.textContent):[],
   duplicateSourceSelectors:document.querySelectorAll('.huwrep-book-source').length,
   extraButtons:document.querySelectorAll('.huwabc-song-view-button').length};
 });
 assert.ok(songViewMenu.library&&songViewMenu.sourceMenu&&songViewMenu.lyrics&&songViewMenu.chords,
  'Repertoire player ⋯ menu must contain song views: '+JSON.stringify(songViewMenu));
 assert.equal(songViewMenu.extraButtons,0,'no duplicate buttons inside the score');
 assert.equal(songViewMenu.duplicateSourceSelectors,0,
  'one-source Ring Them Bells must not show a second Noder · ABC dropdown');
 assert.equal(songViewMenu.selectedMenu,true,'Ring Them Bells must offer the song-view selector in the visible ⋯ menu');
 assert.deepEqual(songViewMenu.options,
  ['Noder · ABC','Akkordoverblik','Sangtekst + akkorder']);
 // Test the actual lyric presentation, not just its menu labels.
 await page.evaluate(()=>{
  const menu=document.querySelector('.huwrep-book-song-view');
  menu.value='lyrics';menu.dispatchEvent(new Event('change',{bubbles:true}));
 });
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('.huwabc-song-lyrics-line'))
  .some(line=>line.textContent.trim().length>0),{timeout:30000});
 const lyricsVisible=await page.evaluate(()=>Array.from(document.querySelectorAll('.huwabc-song-lyrics-line'))
  .filter(line=>getComputedStyle(line).display!=='none'&&getComputedStyle(line.closest('.huwabc-song-lyrics')).display!=='none').length);
 assert.ok(lyricsVisible>5,'Sangtekst + akkorder must actually render the recorded lyrics');
 await page.evaluate(()=>{
  const menu=document.querySelector('.huwrep-book-song-view');
  if(menu){menu.value='notes';menu.dispatchEvent(new Event('change',{bubbles:true}));}
 });
 const dockStatus=await page.evaluate(()=>{
  // An isolated document gives a stable, actually visible responsive
  // sidebar without changing the open TiddlyWiki story's sidebar.
  const frame=document.createElement('iframe');
  frame.width='1024';frame.height='768';
  frame.style.cssText='position:fixed;left:-2000px;top:0;width:1024px;height:768px';
  document.body.appendChild(frame);
  try{
   const d=frame.contentDocument,w=frame.contentWindow;
   const sidebar=d.createElement('div');sidebar.className='tc-sidebar-scrollable';
   sidebar.style.cssText='position:absolute;left:650px;top:0;width:340px;height:720px';
   const wrap=d.createElement('div');sidebar.appendChild(wrap);
   const header=d.createElement('div');header.className='tc-sidebar-header';
   header.style.cssText='height:48px;width:340px';wrap.appendChild(header);
   d.body.appendChild(sidebar);
   const box={left:650,right:990,top:10,bottom:58,width:340,height:48};
   header.getBoundingClientRect=()=>box;
   const fakeWiki=new Proxy($tw.wiki,{get(target,key){
    if(key==='getTiddlerText')return (name,fallback)=>name==='$:/state/sidebar'?'yes':target.getTiddlerText(name,fallback);
    const value=target[key];return typeof value==='function'?value.bind(target):value;
   }});
   const library=$tw.modules.execute('$:/plugins/huwiki/abc/floating-mixer.js');
   function mount(extra){
    const host=d.createElement('div');d.body.appendChild(host);
    const mixer=library.mount(Object.assign({wiki:fakeWiki,host,title:'Ring Them Bells',
      videoOnly:true,initiallyVisible:true,sidebarMixer:true},extra||{}));
    return {mixer,host};
   }
   const first=mount();
   const dockedInitial=!first.mixer.isFloating()&&first.mixer.element.parentNode===wrap;
   first.mixer.show();
   const dockedOnShow=!first.mixer.isFloating();
   first.mixer.element.querySelector('.huwabc-mini-mixer-detach').click();
   const manualDetach=first.mixer.isFloating();
   first.mixer.destroy();first.host.remove();
   // An older floating preference must NOT float a newly opened tiddler.
   const second=mount();
   const dockedAfterPreviousDetach=!second.mixer.isFloating()&&second.mixer.element.parentNode===wrap;
   second.mixer.destroy();second.host.remove();
   // Without a visible sidebar, open floating. When the sidebar appears,
   // show() must return the mixer to the sidebar unless detached manually.
   const hidden=d.createElement('button');hidden.className='tc-show-sidebar-btn';d.body.appendChild(hidden);
   const third=mount();
   const fallbackFloating=third.mixer.isFloating();
   hidden.remove();
   third.mixer.show();
   const autoReturn=!third.mixer.isFloating()&&third.mixer.element.parentNode===wrap;
   third.mixer.destroy();third.host.remove();
   const desk=mount({initialFloating:true});
   const forcedFloating=desk.mixer.isFloating();
   desk.mixer.destroy();desk.host.remove();
   return {dockedInitial,dockedOnShow,manualDetach,dockedAfterPreviousDetach,
     fallbackFloating,autoReturn,forcedFloating,frameWidth:w.innerWidth};
  }finally{frame.remove();}
 });
 assert.deepEqual(Object.fromEntries(Object.entries(dockStatus).filter(([k])=>k!=='frameWidth')),
  {dockedInitial:true,dockedOnShow:true,manualDetach:true,dockedAfterPreviousDetach:true,
   fallbackFloating:true,autoReturn:true,forcedFloating:true},
  'Visible sidebar must be the default for new mixers while manual detaching and hidden sidebar still work: '+JSON.stringify(dockStatus));
 const state=await page.evaluate(()=>{
  const title='Ring Them Bells',realWiki=$tw.wiki;
  // Isolate live TAP writes so the browser can exercise saving without
  // changing the score under test or the actual page's rendered song widget.
  const sandboxTiddlers=new Map();
  const originalSong=realWiki.getTiddler(title);
  function freshSandbox(){sandboxTiddlers.clear();sandboxTiddlers.set(title,new $tw.Tiddler(originalSong,{
    'repertoire-audio-sync':'[]','repertoire-audio-order':''
  }));}
  freshSandbox();
  const wiki=new Proxy(realWiki,{get(target,key){
    if(key==='getTiddler')return name=>sandboxTiddlers.get(name)||(
      String(name).startsWith('$:/huwiki/abc/recording-sync/')?null:target.getTiddler(name));
    if(key==='addTiddler')return t=>sandboxTiddlers.set(t.fields.title,t);
    if(key==='addEventListener'||key==='removeEventListener')return ()=>{};
    const value=target[key];return typeof value==='function'?value.bind(target):value;
  }});
  const raw=wiki.getTiddler(title).fields;
  const module=$tw.modules.execute('$:/plugins/huwiki/abc/mini-recording.js');
  const media=module.recording(wiki,title);
  const target=document.createElement('div');document.body.appendChild(target);
  const player=module.mount(target,{wiki,title,getMeasureCount:()=>20,onTime(){}});
  player.show();
  const audio=target.querySelector('audio'),lyricButtons=target.querySelectorAll('.huwabc-mini-recording-lyric');
  const names=Array.from(lyricButtons,b=>b.textContent);
  // The trimmed MP3 has its first downbeat at t=0. Starting a new alignment
  // automatically anchors that first beat; opening the editor or playing
  // without opening alignment must not create marks.
  const autoHost=document.createElement('div');document.body.appendChild(autoHost);
  const auto=module.mount(autoHost,{wiki,title,getMeasureCount:()=>29,onTime(){}});
  auto.show();
  const autoAudio=autoHost.querySelector('audio');
  const unarmed=auto.cues().length===0;
  autoAudio.dispatchEvent(new Event('play'));
  const stillUnarmed=auto.cues().length===0;
  const alignAuto=autoHost.querySelector('.huwabc-mini-recording-align');
  alignAuto.open=true;alignAuto.dispatchEvent(new Event('toggle'));
  autoAudio.dispatchEvent(new Event('play'));
  const autoFirst=auto.cues()[0]||null;
  const afterAuto=auto.cues().length;
  autoAudio.dispatchEvent(new Event('play'));
  const noDuplicate=auto.cues().length===afterAuto;
  autoHost.querySelector('.huwabc-mini-recording-first-adjust button').click();
  const adjustedFirst=auto.cues()[0]?.time;
  auto.destroy();autoHost.remove();
  freshSandbox(); // A second independent take-through starts without prior demo anchors.
  const autoStartResult={unarmed,stillUnarmed,autoFirst,adjustedFirst,noDuplicate};
  // The chosen performance is now a physically separate MP3:
  // there is no take selector and no old 3:39–4:15 break.
  const takeResult={count:media.takes.length,
   selectorHidden:!!target.querySelector('.huwabc-mini-recording-take-label[hidden]'),
   homeAudio:wiki.getTiddler('Olavs repertoire – Start').fields.text.includes('https://xn--mns-ula.dk/wiki/olav/media/ring-them-bells-take2.mp3'),
   firstCue:media.lyrics.length?media.lyrics[0].start:null,
   lastCue:media.lyrics.length?media.lyrics[media.lyrics.length-1].end:null};
  // Simulate human taps on an audio clock with a score that revisits written bars.
  // Browser metadata/seeking is separate from the tap/score time-mapping contract.
  const second=document.createElement('div');document.body.appendChild(second);
  const order=[1,2,3,1,2,4];
  const sync=module.mount(second,{wiki,title,getMeasureCount:()=>4,getPerformanceOrder:()=>order,onTime(){}});
  sync.show();
  const secondAudio=second.querySelector('audio');
  let fakeTime=0;
  Object.defineProperty(secondAudio,'currentTime',{configurable:true,get(){return fakeTime;},set(value){fakeTime=Number(value);}});
  const training=second.querySelector('.huwabc-mini-recording-align');
  training.open=true;
  training.dispatchEvent(new Event('toggle'));
  const tap=second.querySelector('.huwabc-mini-recording-tap');
  const played=[0,2,4,6,8,10];
  for(const time of played){fakeTime=time;tap.click();}
  const six=sync.cues();
  const nextAfterSix=tap.disabled;
  const undo=second.querySelector('.huwabc-mini-recording-undo');
  undo.click();
  const afterUndo=sync.cues().length;
  fakeTime=10;tap.click();
  const revised=sync.cues();
  const syncFields=wiki.getTiddler(module.syncTitle(title)).fields;
  const storedAfterTaps=JSON.parse(syncFields['repertoire-audio-sync']||'[]');
  const persistedOrder=JSON.parse(syncFields['repertoire-audio-order']||'[]');
  const autoSaveResult={storedAfterTaps:storedAfterTaps.length,persistedOrder:persistedOrder.length,
    savedFirst:storedAfterTaps[0]?.measure};
  const alignedRepeated=module.measureAtTime(revised,6.6,order);
  const playLater=module.timeAtMeasure(revised,2,7,order);
  // T identifies beat 1, Y fills beats 2–4 without a mode switch.
  const visit=second.querySelector('.huwabc-mini-recording-bar');
  const offbeat=second.querySelector('.huwabc-mini-recording-beat');
  visit.value='0';visit.dispatchEvent(new Event('change',{bubbles:true}));
  for(const [time,which] of [[20,tap],[20.5,offbeat],[21,offbeat],[21.5,offbeat],[22,tap]]){
   fakeTime=time;which.click();
  }
  const beatMarks=sync.cues().filter(m=>m.time>=20);
  // Real keyboard capture: T = 1, Y = following pulse, no conflict with Space.
  visit.value='0';visit.dispatchEvent(new Event('change',{bubbles:true}));
  fakeTime=24;
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'t',bubbles:true,cancelable:true}));
  const keyMark=sync.cues().find(m=>m.time===24);
  fakeTime=24.5;
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'y',bubbles:true,cancelable:true}));
  const keyOffbeat=sync.cues().find(m=>m.time===24.5);
  const afterY=sync.cues().length;
  // Space and modified Space are still for the existing ABC transport.
  fakeTime=25;
  document.dispatchEvent(new KeyboardEvent('keydown',{key:' ',bubbles:true,cancelable:true}));
  document.dispatchEvent(new KeyboardEvent('keydown',{key:' ',shiftKey:true,bubbles:true,cancelable:true}));
  const shiftSpaceSafe=sync.cues().length===afterY;
  // Closed synchronization editor: ordinary T/Y must not add markers.
  training.open=false;training.dispatchEvent(new Event('toggle'));
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'t',bubbles:true,cancelable:true}));
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'y',bubbles:true,cancelable:true}));
  const closedSpaceSafe=sync.cues().length===afterY;
  // Text input and dropdown focus must not be hijacked even while armed.
  training.open=true;training.dispatchEvent(new Event('toggle'));
  const field=document.createElement('input');second.appendChild(field);field.focus();
  field.dispatchEvent(new KeyboardEvent('keydown',{key:'t',bubbles:true,cancelable:true}));
  field.dispatchEvent(new KeyboardEvent('keydown',{key:'y',bubbles:true,cancelable:true}));
  const inputSpaceSafe=sync.cues().length===afterY;
  field.remove();
  const tapResult={played:revised.slice(0,6).map(m=>m.measure),
    visits:revised.slice(0,6).map(m=>m.visit),nextAfterSix,afterUndo,
    alignedRepeated,playLater,keyMark:keyMark&&keyMark.measure,
    keyOffbeat:keyOffbeat&&keyOffbeat.beat,shiftSpaceSafe,closedSpaceSafe,inputSpaceSafe,
    beatMarks:beatMarks.map(m=>({measure:m.measure,beat:m.beat}))};
  sync.destroy();second.remove();
  freshSandbox(); // The real 168-visit score is parsed from its own source.
  // Exercise the real minimixer path, including the conditional Optagelse tab.
  const mixerModule=$tw.modules.execute('$:/plugins/huwiki/abc/floating-mixer.js');
  const mixerHost=document.createElement('div');document.body.appendChild(mixerHost);
  const mixer=mixerModule.mount({host:mixerHost,wiki,title,videoOnly:true,initiallyVisible:false,initialFloating:true});
  mixer.show();
  const actualTabs=Array.from(mixer.element.querySelectorAll('[role=tab]'),e=>e.getAttribute('aria-label'));
  const actualRecordingAudio=!!mixer.element.querySelector('.huwabc-mini-recording audio');
  // Parse the real Olav ABC score and inspect its default performance walk.
  const realSource=raw['abc-source'];
  const ABC=$tw.modules.execute('$:/plugins/huwiki/abc/vendor/abcjs.js');
  const repeats=$tw.modules.execute('$:/plugins/huwiki/abc/repeat-plan.js');
  let scoreWalk=null,scoreWalkError=null,actualBarChoices=0,combinedScore=null,cursorVisual=null;
  try{
   const plan=repeats.build(ABC,realSource,{});
   scoreWalk={written:plan.written.length,performed:plan.order.length,first:plan.order.slice(0,20).map(n=>n+1),last:plan.order.slice(-4).map(n=>n+1),verseVisits:plan.order.filter(n=>n===8).length,sections:plan.sections.map(sec=>({count:sec.count,body:sec.bodyEnd-sec.start,endings:sec.endings.map(e=>({numbers:e.numbers,start:e.start+1,end:e.end}))}))};
   const overview=$tw.modules.execute('$:/plugins/huwiki/abc/chord-overview.js');
   const scoreFrame=document.createElement('section');scoreFrame.className='huwrep-book';document.body.appendChild(scoreFrame);
   const paper=document.createElement('div');paper.style.width='620px';scoreFrame.appendChild(paper);
   const assembled=overview.mount(paper,{ABC,source:realSource,fields:raw,barsPerLine:4});
   const writtenBars=assembled.model.rows.flatMap(row=>row.bars);
   const writtenBar43=writtenBars.find(bar=>bar.number===43);
   const dense=Array.from(paper.querySelectorAll('.huwabc-chord-overview-chords')).filter(x=>x.children.length>=4);
   const denseFits=dense.every(x=>Array.from(x.children).every(chord=>chord.scrollWidth<=chord.clientWidth+2));
   const parts=Array.from(paper.querySelectorAll('.huwabc-chord-overview-part-label'),x=>x.textContent);
   const scoreLyricLines=Array.from(paper.querySelectorAll('.huwabc-song-lyrics-line'),e=>e.textContent.trim());
   const recordingLyricLines=media.lyrics.map(line=>line.text.trim());
   combinedScore={lyrics:paper.querySelectorAll('.huwabc-chord-overview-text-line').length,
    canonicalLyrics:JSON.stringify(scoreLyricLines)===JSON.stringify(recordingLyricLines),
    duplicatedBarLyrics:paper.querySelectorAll('.huwabc-chord-overview-lyricline').length,
    lyricsInsideBars:Array.from(paper.querySelectorAll('.huwabc-chord-overview-bar')).some(el=>
     recordingLyricLines.some(text=>text&&el.textContent.includes(text))),
    rhythmCollapsed:!!paper.querySelector('.huwabc-chord-overview-rhythm:not([open])'),
    hasText:!!paper.querySelector('.huwabc-chord-overview-text'),
    hasChords:paper.querySelectorAll('.huwabc-chord-overview-chord').length>0,
    doubleBars:paper.querySelectorAll('.huwabc-chord-overview-internal-bar').length,
    voltas:paper.querySelectorAll('.huwabc-chord-overview-volta').length,
    bar43:writtenBar43&&writtenBar43.chords.map(chord=>chord.name),
    lastTwo:writtenBars.slice(-2).map(bar=>bar.chords.map(chord=>chord.name)),
    denseCount:dense.length,denseFits,parts};
   const live=document.createElement('div');scoreFrame.appendChild(live);
   const fullMixer=mixerModule.mount({host:live,ABC,source:realSource,wiki,title,initiallyVisible:false,initialFloating:true,onChordNavigate(){}});
   fullMixer.show();
   const align=fullMixer.element.querySelector('.huwabc-mini-recording-align');
   align.open=true;
   align.dispatchEvent(new Event('toggle'));
   actualBarChoices=fullMixer.element.querySelectorAll('.huwabc-mini-recording-bar option').length;
   const chordButton=fullMixer.element.querySelector('.huwabc-mini-mixer-chordbar[data-bar="2"] button.huwabc-mini-mixer-chord');
   if(!chordButton)throw Error('Missing clickable chord for second measure');
   const recordingAudio=fullMixer.element.querySelector('.huwabc-mini-recording audio');
   let checkTime=12;
   Object.defineProperty(recordingAudio,'currentTime',{configurable:true,get(){return checkTime;},set(value){checkTime=Number(value);}});
   chordButton.click();
   const marked=fullMixer.element.querySelector('.huwabc-mini-recording-mark span');
   const markedText=marked&&marked.textContent||'';
   if(!markedText.includes('takt 2'))throw Error('Clicking the visible chord did not mark bar 2: '+markedText);
   const cursor2=paper.querySelector('.huwabc-chord-overview-bar[data-bar="2"] .huwabc-recording-beat-cursor');
   const firstBeat=cursor2&&cursor2.textContent;
   checkTime=12.5;
   fullMixer.element.querySelector('.huwabc-mini-recording-beat').click();
   const secondBeat=paper.querySelector('.huwabc-chord-overview-bar[data-bar="2"] .huwabc-recording-beat-cursor')?.textContent;
   checkTime=14;
   paper.querySelector('.huwabc-chord-overview-bar[data-bar="3"]').click();
   const nextBar=paper.querySelector('.huwabc-chord-overview-bar[data-bar="3"] .huwabc-recording-beat-cursor')?.textContent;
   const lastBarMarked=Array.from(fullMixer.element.querySelectorAll('.huwabc-mini-recording-mark span')).at(-1)?.textContent;
   // A folded minimixer must NOT disarm T/Y. The user needs to see the
   // full chord sheet while tapping and each mark must enter the wiki.
   const collapse=fullMixer.element.querySelector('.huwabc-mini-mixer-title');
   if(!fullMixer.element.classList.contains('huwabc-mini-mixer--collapsed'))collapse.click();
   const folded=fullMixer.element.classList.contains('huwabc-mini-mixer--collapsed');
   const countBeforeFold=JSON.parse(wiki.getTiddler(module.syncTitle(title)).fields['repertoire-audio-sync']||'[]').length;
   checkTime=16;
   document.dispatchEvent(new KeyboardEvent('keydown',{key:'t',bubbles:true,cancelable:true}));
   checkTime=16.5;
   document.dispatchEvent(new KeyboardEvent('keydown',{key:'y',bubbles:true,cancelable:true}));
   const marksWhileFolded=JSON.parse(wiki.getTiddler(module.syncTitle(title)).fields['repertoire-audio-sync']||'[]');
   const foldedBadge=fullMixer.element.querySelector('.huwabc-mini-mixer-sync-badge');
   // Re-clicking the already played bar chooses its next performed visit;
   // it must not replace the first T after we have captured Y in this bar.
   checkTime=18;
   const clickCell=paper.querySelector('.huwabc-chord-overview-bar[data-bar="4"]');
   const clickRoot=live.closest('.huwrep-book,.huwabc-score')||live;
   const debugScore={connected:clickCell.isConnected,
     nested:clickRoot.contains(clickCell),
     panelHidden:fullMixer.element.hidden,
     alignmentOpen:align.open,
     selected:fullMixer.element.querySelector('.huwabc-mini-recording-bar')?.value,
     before:fullMixer.element.querySelector('.huwabc-mini-recording-status')?.textContent};
   clickCell.click();
   debugScore.after=fullMixer.element.querySelector('.huwabc-mini-recording-status')?.textContent;
   debugScore.cueCount=fullMixer.element.querySelectorAll('.huwabc-mini-recording-mark').length;
   const directScoreWhileFolded=JSON.parse(wiki.getTiddler(module.syncTitle(title)).fields['repertoire-audio-sync']||'[]').length;
   cursorVisual={firstBeat,secondBeat,nextBar,lastBarMarked,folded,debugScore,
     countBeforeFold,marksWhileFolded:marksWhileFolded.length,
     foldedLastBeat:marksWhileFolded.at(-1)?.beat,
     foldedBadge:foldedBadge?.textContent,
     foldedBadgeVisible:!!foldedBadge&&!foldedBadge.hidden,
     directScoreWhileFolded};
   fullMixer.destroy();assembled.destroy();scoreFrame.remove();
  }catch(e){scoreWalkError=e.message;}

  mixer.destroy();mixerHost.remove();
  const output={src:media.src,lyrics:media.lyrics.length,actualButtons:lyricButtons.length,
   audioSrc:audio.src,audioSources:Array.from(audio.querySelectorAll('source'),s=>s.getAttribute('src')),
   barControls:target.querySelectorAll('.huwabc-mini-recording-bar option').length,
   promptHallucination:names.some(text=>text.includes('Do not invent words in instrumental passages')),
   title:raw.title,
   safeCueFollow:module.measureAtTime([],45),
   recordingPresent:!!document.querySelector('.huwabc-mini-recording'),actualTabs,actualRecordingAudio,tapResult,takeResult,autoStartResult,autoSaveResult,scoreWalk,scoreWalkError,actualBarChoices,combinedScore,cursorVisual};
  player.destroy();target.remove();return output;
 });
 // Test a real TiddlyWiki write (rather than the isolated demo wiki above).
 // Only this test edits the loaded page and it restores the initial tiddler.
 const liveSave=await page.evaluate(async()=>{
  const wiki=$tw.wiki,title='Ring Them Bells',original=wiki.getTiddler(title);
  const score=document.querySelector('.tc-story-river .huwrep-book')||
    document.querySelector('.tc-story-river .huwabc-chord-overview');
  const playerElement=document.querySelector('.tc-story-river .huwabc-mini-recording-audio');
  const host=document.createElement('div');document.body.appendChild(host);
  const recording=$tw.modules.execute('$:/plugins/huwiki/abc/mini-recording.js');
  const player=recording.mount(host,{wiki,title,getMeasureCount:()=>56,onTime(){}});
  player.show();
  const align=host.querySelector('.huwabc-mini-recording-align');
  align.open=true;align.dispatchEvent(new Event('toggle'));
  const playerAudio=host.querySelector('audio');
  let clock=205;
  Object.defineProperty(playerAudio,'currentTime',{configurable:true,get(){return clock;},set(v){clock=Number(v);}});
  host.querySelector('.huwabc-mini-recording-tap').click();
  await new Promise(resolve=>setTimeout(resolve,350));
  const sidecar=wiki.getTiddler(recording.syncTitle(title));
  const saved=JSON.parse(sidecar?.fields['repertoire-audio-sync']||'[]');
  const currentScore=document.querySelector('.tc-story-river .huwrep-book')||
    document.querySelector('.tc-story-river .huwabc-chord-overview');
  const currentPlayer=document.querySelector('.tc-story-river .huwabc-mini-recording-audio');
  const result={saved:saved.length,activePlayerAlive:playerAudio.isConnected,
   scoreBefore:!!score,scoreStable:!score||score===currentScore,
   liveAudioBefore:!!playerElement,liveAudioStable:!playerElement||playerElement===currentPlayer};
  player.destroy();host.remove();if(sidecar)wiki.deleteTiddler(recording.syncTitle(title));
  return result;
 });
 const expectedAudioUrl='https://xn--mns-ula.dk/wiki/olav/media/ring-them-bells-take2.mp3?cut=20261206-01';
 assert.equal(state.src,expectedAudioUrl,'downloaded HTML must point to HTTPS-hosted audio');
 assert.deepEqual(state.audioSources,['./ring-them-bells-take2.mp3',expectedAudioUrl],
  'downloaded wiki must try sibling audio then HTTPS');
 assert.equal(state.audioSrc,'','file:// source selection must use ordered source elements');
 assert.ok(state.lyrics>=20,'timestamped transcript must be embedded');
 assert.equal(state.actualButtons,state.lyrics);
 assert.equal(state.promptHallucination,false);
 assert.equal(state.barControls,20);
 assert.equal(state.safeCueFollow,null);
 assert.equal(state.title,'Ring Them Bells');
 assert.equal(state.recordingPresent,true);
 assert.ok(state.actualTabs.includes('Optagelse'),state.actualTabs.join(', '));
 assert.ok(!state.actualTabs.includes('YouTube'),'Recording must replace rather than duplicate YouTube');
 assert.equal(state.actualRecordingAudio,true);
 assert.equal(state.autoStartResult.unarmed,true,'new editor starts without saved cues');
 assert.equal(state.autoStartResult.stillUnarmed,true,'normal playback does not create sync anchors');
 assert.equal(state.autoStartResult.autoFirst?.measure,1,'first bar anchored automatically');
 assert.equal(state.autoStartResult.autoFirst?.beat,1,'first beat anchored automatically');
 assert.equal(state.autoStartResult.autoFirst?.time,0,'trimmed recording anchors bar 1 at 0:00');
 assert.equal(state.autoStartResult.noDuplicate,true,'repeated play does not overwrite the initial downbeat');
 assert.equal(state.autoStartResult.adjustedFirst,0,'cannot move first beat before zero');
 assert.equal(state.takeResult.count,0,'single recording needs no separate take markers');
 assert.equal(state.takeResult.selectorHidden,true,'only one performance appears in controls');
 assert.ok(state.takeResult.homeAudio,'homepage plays the cut audio file');
 assert.ok(state.takeResult.firstCue>=0&&state.takeResult.lastCue<251,'lyrics re-based to the cut MP3 time axis');
 assert.equal(state.scoreWalkError,null,'actual score parsing and mixer: '+state.scoreWalkError);
 assert.equal(state.scoreWalk.written,58,'56 original written bars plus two rubato closing bars');
 assert.equal(state.scoreWalk.performed,170,'five complete passes then the two-bar rubato ending');
 assert.ok(state.actualBarChoices>=state.scoreWalk.written,'tap sequence must include real written score');
 assert.equal(state.cursorVisual.firstBeat,'1/4','score cursor after clicking chord bar shows beat 1');
 assert.equal(state.cursorVisual.secondBeat,'2/4','Y updates score cursor within the same bar');
 assert.equal(state.cursorVisual.nextBar,'1/4','clicking bar 3 places T and moves the cursor');
 assert.ok(state.cursorVisual.lastBarMarked.includes('takt 3'),'clicking the score marks the intended bar');
 assert.equal(state.cursorVisual.folded,true,'minimixer can be folded to expose chord sheet');
 assert.equal(state.cursorVisual.marksWhileFolded,state.cursorVisual.countBeforeFold+2,'T and Y keys must still record while folded');
 assert.equal(state.cursorVisual.foldedLastBeat,2,'Y remains beat 2 in folded mixer');
 assert.ok(state.cursorVisual.foldedBadgeVisible&&state.cursorVisual.foldedBadge.includes('T/Y aktiv'),'folded mixer shows active capture status');
 assert.equal(state.cursorVisual.directScoreWhileFolded,state.cursorVisual.marksWhileFolded+1,'clicking the written bar still records T while mixer is folded: '+JSON.stringify(state.cursorVisual.debugScore));
 assert.equal(state.scoreWalk.verseVisits,5,'the main verse must be tapped five times, including instrumental fourth pass');
 assert.ok(state.scoreWalk.sections.some(s=>s.endings.some(e=>e.numbers.includes(3)&&e.numbers.includes(4)&&e.numbers.includes(5))),'third, fourth and fifth endings must share the same ending');
 assert.deepEqual(state.tapResult.played,[1,2,3,1,2,4],'written repeat order');
 assert.deepEqual(state.tapResult.visits,[0,1,2,3,4,5],'performance occurrence numbers');
 assert.equal(state.tapResult.nextAfterSix,true,'last planned measure has been tapped');
 assert.equal(state.tapResult.afterUndo,5,'undo drops one tap');
 assert.equal(liveSave.saved,257,'real wiki adds a fifth-pass T to 256 preserved original markers');
 assert.equal(liveSave.activePlayerAlive,true,'actual TiddlyWiki edit cannot detach the MP3 transport');
 assert.equal(liveSave.scoreStable,true,'real song score does not rebuild during each TAP');
 assert.equal(liveSave.liveAudioStable,true,'actual playing song audio must retain DOM identity');
 assert.equal(state.autoSaveResult.storedAfterTaps,6,'every T tap is persisted in the wiki automatically');
 assert.equal(state.autoSaveResult.persistedOrder,6,'the repeated performance order persists too');
 assert.equal(state.autoSaveResult.savedFirst,1,'first bar is preserved during auto-saving');
 assert.equal(state.tapResult.alignedRepeated,1,'score follows repeated first bar');
 assert.equal(state.tapResult.playLater,8,'click a repeated bar seeks the closer occurrence');
 assert.deepEqual(state.tapResult.beatMarks.map(x=>x.measure),[1,1,1,1,2]);
 assert.deepEqual(state.tapResult.beatMarks.map(x=>x.beat),[1,2,3,4,1]);
 assert.equal(state.tapResult.keyMark,1,'T keyboard marks first beat of chosen measure');
 assert.equal(state.tapResult.keyOffbeat,2,'Y keyboard marks the second beat in the same measure');
 assert.ok(state.tapResult.shiftSpaceSafe,'Space and Shift+Space must not TAP');
 assert.ok(state.tapResult.closedSpaceSafe,'closed alignment panel cannot add T/Y marks');
 assert.ok(state.tapResult.inputSpaceSafe,'focused inputs do not accept T/Y');
 assert.ok(state.combinedScore?.hasText&&state.combinedScore?.hasChords,'lyrics and chord symbols belong to one score');
 assert.ok(state.combinedScore.lyrics>5,'unsynchronized lyrics from take two remain visible in the score');
 assert.ok(state.combinedScore.canonicalLyrics,'song sheet must show exactly the same ordered transcript as minimixer');
 assert.equal(state.combinedScore.duplicatedBarLyrics,0,'no duplicate lyric rows assigned to chord bars');
 assert.equal(state.combinedScore.lyricsInsideBars,false,'no transcript text in chord cells');
 assert.equal(state.combinedScore.rhythmCollapsed,true,'optional chord/slash chart stays collapsed below lyrics');
 assert.ok(state.combinedScore.parts.some(p=>p.startsWith('Intro')),'Intro part label present');
 assert.ok(state.combinedScore.parts.includes('Vers'),'Vers part label present');
 assert.ok(state.combinedScore.parts.some(p=>p.includes('3.')&&p.includes('4.')),'Third/fourth volta part label present');
 assert.ok(state.combinedScore.voltas>=2,'both volta labels are visible');
 assert.ok(state.combinedScore.bar43?.includes('C'),'bar 43 in third/fourth/fifth volta must be C major');
 assert.deepEqual(state.scoreWalk.last.slice(-2),[57,58],'playback cursor ends on B then E after all repeats');
 assert.deepEqual(state.combinedScore.lastTwo,[['B'],['E']],'written score ends with a separate B to E rubato coda');
 assert.ok(state.combinedScore.denseCount>=2&&state.combinedScore.denseFits,
   'four fast chord changes must remain legible on a 620px chord sheet');
 assert.ok(state.combinedScore.parts.some(p=>/Slutning.*rubato/.test(p)),'final section is explicitly labelled Rubato');

 assert.ok(state.combinedScore.doubleBars>=1,'double barlines are visible');
 assert.ok(!errors.some(x=>/mini-recording|floating-mixer|Unexpected token/.test(x)),JSON.stringify(errors));
 // A new song opens its mixer IN a visible sidebar, even after a previously
 // detached one. A hidden sidebar falls back to floating, and explicit
 // detaching by the musician still works. This checks real DOM placement.
 const sidebarTest=await page.evaluate(()=>{
  const api=$tw.modules.execute('$:/plugins/huwiki/abc/floating-mixer.js'),wiki=$tw.wiki;
  const fixture=document.createElement('div');fixture.className='tc-sidebar-scrollable';
  fixture.style.cssText='position:fixed;right:8px;top:15px;width:300px;height:520px;display:block;visibility:visible;z-index:5';
  const inner=document.createElement('div');inner.style.cssText='width:100%;height:auto';
  const header=document.createElement('div');header.className='tc-sidebar-header';
  header.style.cssText='height:32px;width:290px;display:block';
  inner.appendChild(header);fixture.appendChild(inner);document.body.prepend(fixture);
  const title='Ring Them Bells',key='huwabc-mini-mixer-layout-v3-'+title;
  const old=window.sessionStorage.getItem(key);
  window.sessionStorage.setItem(key,JSON.stringify({floating:true,x:100,y:100,collapsed:false}));
  const stub={getTiddler:wiki.getTiddler.bind(wiki),
   getTiddlerText(name,fallback){return name==='$:/state/sidebar'?'yes':wiki.getTiddlerText(name,fallback);}};
  const host=document.createElement('div');document.body.appendChild(host);
  let result={};
  try{
   result.available=api.sidebarAvailable(document,stub);
   const mini=api.mount({host,wiki:stub,title,videoOnly:true,initiallyVisible:false,sidebarMixer:true});
   try{
    mini.show();
    result.docked=inner.contains(mini.element)&&!mini.isFloating()&&mini.isVisible();
    fixture.style.display='none';mini.show();
    result.hiddenFallback=mini.isFloating();
    fixture.style.display='block';mini.show();
    result.redocked=inner.contains(mini.element)&&!mini.isFloating();
    mini.element.querySelector('.huwabc-mini-mixer-detach').click();
    result.manualFloat=mini.isFloating();
    mini.show();result.manualRespected=mini.isFloating();
   }finally{mini.destroy();}
  }finally{
   fixture.remove();host.remove();
   if(old===null)window.sessionStorage.removeItem(key);else window.sessionStorage.setItem(key,old);
  }
  return result;
 });
 assert.deepEqual(sidebarTest,{available:true,docked:true,hiddenFallback:true,redocked:true,manualFloat:true,manualRespected:true},'sidebar auto-docking and manual detach');
 console.log('Olav live TiddlyWiki MP3 recording / lyric timeline smoke: OK',state,'sidebar:',sidebarTest);
} finally {await browser.close();}
