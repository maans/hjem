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
  // Exercise the real minimixer path, including the conditional Optagelse tab.
  const mixerModule=$tw.modules.execute('$:/plugins/huwiki/abc/floating-mixer.js');
  const mixerHost=document.createElement('div');document.body.appendChild(mixerHost);
  const mixer=mixerModule.mount({host:mixerHost,wiki,title,videoOnly:true,initiallyVisible:false,initialFloating:true});
  mixer.show();
  const actualTabs=Array.from(mixer.element.querySelectorAll('[role=tab]'),e=>e.getAttribute('aria-label'));
  const actualRecordingAudio=!!mixer.element.querySelector('.huwabc-mini-recording audio');
  mixer.destroy();mixerHost.remove();
  const output={src:media.src,lyrics:media.lyrics.length,actualButtons:lyricButtons.length,
   audioSrc:audio.src,barControls:target.querySelectorAll('.huwabc-mini-recording-bar option').length,
   promptHallucination:names.some(text=>text.includes('Do not invent words in instrumental passages')),
   title:raw.title,
   safeCueFollow:module.measureAtTime([],45),
   recordingPresent:!!document.querySelector('.huwabc-mini-recording'),actualTabs,actualRecordingAudio};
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
 assert.ok(!errors.some(x=>/mini-recording|floating-mixer|Unexpected token/.test(x)),JSON.stringify(errors));
 console.log('Olav live TiddlyWiki MP3 recording / lyric timeline smoke: OK',state);
} finally {await browser.close();}
