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
 const state=await page.evaluate(()=>{
  const title='Ring Them Bells',wiki=$tw.wiki,raw=wiki.getTiddler(title).fields;
  const module=$tw.modules.execute('$:/plugins/huwiki/abc/mini-recording.js');
  const media=module.recording(wiki,title);
  const target=document.createElement('div');document.body.appendChild(target);
  const player=module.mount(target,{wiki,title,getMeasureCount:()=>20,onTime(){}});
  player.show();
  const audio=target.querySelector('audio'),lyricButtons=target.querySelectorAll('.huwabc-mini-recording-lyric');
  const names=Array.from(lyricButtons,b=>b.textContent);
  // Each MP3 contains two full performances, separated by a long pause.
  const takesTarget=document.createElement('div');document.body.appendChild(takesTarget);
  const twoTakes=module.mount(takesTarget,{wiki,title,getMeasureCount:()=>29,onTime(){}});
  twoTakes.show();
  const takesAudio=takesTarget.querySelector('audio');let takesTime=15;
  Object.defineProperty(takesAudio,'currentTime',{configurable:true,get(){return takesTime;},set(v){takesTime=Number(v);}});
  const takesPanel=takesTarget.querySelector('.huwabc-mini-recording-align');
  takesPanel.open=true;takesPanel.dispatchEvent(new Event('toggle'));
  takesTarget.querySelector('.huwabc-mini-recording-tap').click();
  twoTakes.selectTake(1,true);
  takesTime=274;
  takesTarget.querySelector('.huwabc-mini-recording-tap').click();
  const takeMarks=twoTakes.cues().map(m=>({take:m.take,time:m.time,visit:m.visit}));
  takesTime=235;takesAudio.dispatchEvent(new Event('timeupdate'));
  const breakStatus=takesTarget.querySelector('.huwabc-mini-recording-current').textContent;
  takesTarget.querySelector('.huwabc-mini-recording-tap').click();
  const pauseDidNotMark=twoTakes.cues().length===2;
  const takeResult={count:media.takes.length,starts:media.takes.map(t=>t.start),
    takeMarks,breakStatus,pauseDidNotMark};
  twoTakes.destroy();takesTarget.remove();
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
  const alignedRepeated=module.measureAtTime(revised,6.6,order);
  const playLater=module.timeAtMeasure(revised,2,7,order);
  const beatMode=second.querySelector('.huwabc-mini-recording-mode');
  beatMode.value='beat';beatMode.dispatchEvent(new Event('change',{bubbles:true}));
  const visit=second.querySelector('.huwabc-mini-recording-bar');
  visit.value='0';visit.dispatchEvent(new Event('change',{bubbles:true}));
  for(const time of [20,20.5,21,21.5,22]){fakeTime=time;tap.click();}
  const beatMarks=sync.cues().filter(m=>m.time>=20);
  // Real Space key path: when the alignment fold is open it must mark a bar.
  beatMode.value='bar';beatMode.dispatchEvent(new Event('change',{bubbles:true}));
  visit.value='0';visit.dispatchEvent(new Event('change',{bubbles:true}));
  fakeTime=24;
  document.dispatchEvent(new KeyboardEvent('keydown',{key:' ',bubbles:true,cancelable:true}));
  const keyMark=sync.cues().find(m=>m.time===24);
  const afterSpace=sync.cues().length;
  // A modified Space is deliberately left to the existing ABC transport.
  fakeTime=25;
  document.dispatchEvent(new KeyboardEvent('keydown',{key:' ',shiftKey:true,bubbles:true,cancelable:true}));
  const shiftSpaceSafe=sync.cues().length===afterSpace;
  // Closed synchronization editor: ordinary Space must not add markers.
  training.open=false;training.dispatchEvent(new Event('toggle'));
  const normalSpace=new KeyboardEvent('keydown',{key:' ',bubbles:true,cancelable:true});
  document.dispatchEvent(normalSpace);
  // Outside TAP the ordinary ABC transport is allowed to consume Space,
  // so defaultPrevented is not evidence of a synchronization conflict.
  const closedSpaceSafe=sync.cues().length===afterSpace;
  // Text input and dropdown focus must not be hijacked even while armed.
  training.open=true;training.dispatchEvent(new Event('toggle'));
  const field=document.createElement('input');second.appendChild(field);field.focus();
  field.dispatchEvent(new KeyboardEvent('keydown',{key:' ',bubbles:true,cancelable:true}));
  const inputSpaceSafe=sync.cues().length===afterSpace;
  field.remove();
  const tapResult={played:revised.slice(0,6).map(m=>m.measure),
    visits:revised.slice(0,6).map(m=>m.visit),nextAfterSix,afterUndo,
    alignedRepeated,playLater,keyMark:keyMark&&keyMark.measure,shiftSpaceSafe,closedSpaceSafe,inputSpaceSafe,beatMarks:beatMarks.map(m=>({measure:m.measure,beat:m.beat}))};
  sync.destroy();second.remove();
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
  let scoreWalk=null,scoreWalkError=null,actualBarChoices=0,combinedScore=null;
  try{
   const plan=repeats.build(ABC,realSource,{});
   scoreWalk={written:plan.written.length,performed:plan.order.length,first:plan.order.slice(0,20).map(n=>n+1),verseVisits:plan.order.filter(n=>n===4).length,sections:plan.sections.map(sec=>({count:sec.count,body:sec.bodyEnd-sec.start,endings:sec.endings.map(e=>({numbers:e.numbers,start:e.start+1,end:e.end}))}))};
   const overview=$tw.modules.execute('$:/plugins/huwiki/abc/chord-overview.js');
   const paper=document.createElement('div');document.body.appendChild(paper);
   const assembled=overview.mount(paper,{ABC,source:realSource,fields:raw,barsPerLine:4});
   const writtenBar23=assembled.model.rows.flatMap(row=>row.bars).find(bar=>bar.number===23);
   const parts=Array.from(paper.querySelectorAll('.huwabc-chord-overview-part-label'),x=>x.textContent);
   combinedScore={lyrics:paper.querySelectorAll('.huwabc-chord-overview-text-line').length,
    hasText:!!paper.querySelector('.huwabc-chord-overview-text'),
    hasChords:paper.querySelectorAll('.huwabc-chord-overview-chord').length>0,
    doubleBars:paper.querySelectorAll('.huwabc-chord-overview-internal-bar').length,
    voltas:paper.querySelectorAll('.huwabc-chord-overview-volta').length,
    bar23:writtenBar23&&writtenBar23.chords.map(chord=>chord.name),parts};
   assembled.destroy();paper.remove();
   const live=document.createElement('div');document.body.appendChild(live);
   const fullMixer=mixerModule.mount({host:live,ABC,source:realSource,wiki,title,initiallyVisible:false,initialFloating:true,onChordNavigate(){}});
   fullMixer.show();
   const align=fullMixer.element.querySelector('.huwabc-mini-recording-align');
   align.open=true;
   align.dispatchEvent(new Event('toggle'));
   actualBarChoices=fullMixer.element.querySelectorAll('.huwabc-mini-recording-bar option').length;
   const chordButton=fullMixer.element.querySelector('.huwabc-mini-mixer-chordbar[data-bar="2"] button.huwabc-mini-mixer-chord');
   if(!chordButton)throw Error('Missing clickable chord for second measure');
   const recordingAudio=fullMixer.element.querySelector('.huwabc-mini-recording audio');
   Object.defineProperty(recordingAudio,'currentTime',{configurable:true,get(){return 12;},set(){}});
   chordButton.click();
   const marked=fullMixer.element.querySelector('.huwabc-mini-recording-mark span');
   const markedText=marked&&marked.textContent||'';
   if(!markedText.includes('takt 2'))throw Error('Clicking the visible chord did not mark bar 2: '+markedText);
   fullMixer.destroy();live.remove();
  }catch(e){scoreWalkError=e.message;}

  mixer.destroy();mixerHost.remove();
  const output={src:media.src,lyrics:media.lyrics.length,actualButtons:lyricButtons.length,
   audioSrc:audio.src,barControls:target.querySelectorAll('.huwabc-mini-recording-bar option').length,
   promptHallucination:names.some(text=>text.includes('Do not invent words in instrumental passages')),
   title:raw.title,
   safeCueFollow:module.measureAtTime([],45),
   recordingPresent:!!document.querySelector('.huwabc-mini-recording'),actualTabs,actualRecordingAudio,tapResult,takeResult,scoreWalk,scoreWalkError,actualBarChoices,combinedScore};
  player.destroy();target.remove();return output;
 });
 assert.equal(state.src,'./media/ring-them-bells.mp3');
 assert.ok(state.audioSrc.includes('/wiki/olav/media/ring-them-bells.mp3'),state.audioSrc);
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
 assert.equal(state.takeResult.count,2,'two full recordings in the MP3');
 assert.deepEqual(state.takeResult.starts,[0,255]);
 assert.deepEqual(state.takeResult.takeMarks.map(m=>m.take),[1,2],'timings must be tagged by take');
 assert.equal(state.takeResult.pauseDidNotMark,true,'a tap in the 220–255s break is ignored');
 assert.ok(state.takeResult.breakStatus.includes('Pause'),'pause must never display a score bar');
 assert.equal(state.scoreWalkError,null,'actual score parsing and mixer: '+state.scoreWalkError);
 assert.ok(state.actualBarChoices>=state.scoreWalk.written,'tap sequence must include real written score');
 assert.equal(state.scoreWalk.verseVisits,4,'the main verse must be tapped four times, not an extra take');
 assert.ok(state.scoreWalk.sections.some(s=>s.endings.some(e=>e.numbers.includes(3)&&e.numbers.includes(4))),'third and fourth endings must share the correct score passage');
 assert.deepEqual(state.tapResult.played,[1,2,3,1,2,4],'written repeat order');
 assert.deepEqual(state.tapResult.visits,[0,1,2,3,4,5],'performance occurrence numbers');
 assert.equal(state.tapResult.nextAfterSix,true,'last planned measure has been tapped');
 assert.equal(state.tapResult.afterUndo,5,'undo drops one tap');
 assert.equal(state.tapResult.alignedRepeated,1,'score follows repeated first bar');
 assert.equal(state.tapResult.playLater,8,'click a repeated bar seeks the closer occurrence');
 assert.deepEqual(state.tapResult.beatMarks.map(x=>x.measure),[1,1,1,1,2]);
 assert.deepEqual(state.tapResult.beatMarks.map(x=>x.beat),[1,2,3,4,1]);
 assert.equal(state.tapResult.keyMark,1,'Space keyboard marks first beat of chosen measure');
 assert.ok(state.tapResult.shiftSpaceSafe,'Shift+Space must not TAP');
 assert.ok(state.tapResult.closedSpaceSafe,'closed alignment panel cannot add TAP marks; ABC transport may still use Space');
 assert.ok(state.tapResult.inputSpaceSafe,'focused inputs do not TAP');
 assert.ok(state.combinedScore?.hasText&&state.combinedScore?.hasChords,'lyrics and chord symbols belong to one score');
 assert.ok(state.combinedScore.lyrics>5,'unsynchronized first-verse lyrics remain visible in score');
 assert.ok(state.combinedScore.parts.includes('Intro'),'Intro part label present');
 assert.ok(state.combinedScore.parts.includes('Vers'),'Vers part label present');
 assert.ok(state.combinedScore.parts.some(p=>p.includes('3.')&&p.includes('4.')),'Third/fourth volta part label present');
 assert.ok(state.combinedScore.voltas>=2,'both volta labels are visible');
 assert.ok(state.combinedScore.bar23?.includes('C'),'bar 23 (sixth bar in 3rd/4th volta) must be C major');
 assert.ok(state.combinedScore.doubleBars>=1,'double barlines are visible');
 assert.ok(!errors.some(x=>/mini-recording|floating-mixer|Unexpected token/.test(x)),JSON.stringify(errors));
 console.log('Olav live TiddlyWiki MP3 recording / lyric timeline smoke: OK',state);
} finally {await browser.close();}
