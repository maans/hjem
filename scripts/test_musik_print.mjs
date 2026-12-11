/* Browser smoke: both print modes must display real content and launch native print. */
import assert from "node:assert/strict";
import path from "node:path";
import {pathToFileURL,fileURLToPath} from "node:url";
import {createRequire} from "node:module";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const require=createRequire(import.meta.url);
const browserModule=process.env.PLAYWRIGHT_MODULE||"playwright-core";
const {chromium}=require(browserModule);
const browser=await chromium.launch({
 headless:true,executablePath:process.env.CHROME_BIN||"/usr/bin/google-chrome",
 args:["--no-sandbox","--disable-dev-shm-usage"]
});
try{
 const page=await browser.newPage({viewport:{width:980,height:850}});
 const errors=[];
 page.on("pageerror",error=>errors.push(String(error)));
 await page.goto(pathToFileURL(path.join(root,"wiki/musik/index.html")).href,{waitUntil:"domcontentloaded"});
 await page.locator('[data-musik-print="chords"]').first().waitFor({timeout:30000});
 const chordButton=page.locator('button[data-musik-print="chords"]').first();
 await chordButton.click();
 await page.locator("#musik-print-preview .mp-grid .mp-bar").first().waitFor({timeout:15000});
 const bars=await page.locator("#musik-print-preview .mp-bar").count();
 const gridColumns=await page.locator('#musik-print-preview .mp-grid').first().evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(/\s+/).length);
 assert.equal(gridColumns,4,'Chord print preview must show four bars per row');
 const configBars=await page.evaluate(()=>$tw.wiki.getTiddler('Lille store verden').fields['abc-bars-per-line']);
 assert.equal(configBars,'4','Interactive ABC view must show four bars per staff');
 assert.equal(bars,34,"Expected exactly 34 handwritten ABC bars");
 assert.equal(await page.locator('#musik-print-preview a[href$="akkorder.pdf"]').count(),1);
 await page.locator("#musik-print-preview button").filter({hasText:"Luk"}).click();
 assert.equal(await page.locator("#musik-print-preview").count(),0);
 // The original ABC player's print icon must also route to the new preview.
 const original=page.locator('.tc-tiddler-frame[data-tiddler-title="Lille store verden"] button.huwabc-print-score').first();
 if(await original.count()){
  await original.click();
  await page.locator("#musik-print-preview .mp-bar").first().waitFor({timeout:15000});
  assert.equal(await page.locator("#musik-print-preview .mp-bar").count(),34);
  await page.locator("#musik-print-preview button").filter({hasText:"Luk"}).click();
 }
 await page.locator('button[data-musik-print="notes"]').first().click();
 await page.locator("#musik-print-preview .mp-notes svg").first().waitFor({timeout:15000});
 const systems=await page.locator("#musik-print-preview .mp-notes svg").count();
 assert.ok(systems>=4,"Expected actual ABCJS score systems, found "+systems);
 assert.equal(await page.locator('#musik-print-preview a[href$="noder.pdf"]').count(),1);
 await page.evaluate(()=>{window.print=()=>{window._musikPrintSmoke=true;}});
 await page.locator('#musik-print-preview button.mp-primary').click();
 assert.equal(await page.evaluate(()=>window._musikPrintSmoke),true,"Native print action did not fire");
 await page.locator("#musik-print-preview button").filter({hasText:"Luk"}).click();
 // Open the actual full text renderer and use the native player/clock. The
 // bundled tiny engine keeps this browser gate independent of soundfont hosts.
 await page.setViewportSize({width:768,height:600});
 await page.evaluate(()=>{
  $tw.wiki.addTiddler(new $tw.Tiddler({title:'$:/config/huwiki/abc/audio-engine-mode',text:'tiny'}));
  const module=$tw.modules.execute('$:/plugins/huwiki/abc/minimal-player.js'),original=module.mount;
  module.mount=function(host,options){const player=original(host,options);if(options.fields.title==='Happy Xmas (War Is Over) – Sangark')window._musikSongPlayer=player;return player;};
 });
 await page.getByRole('link',{name:'Sangark – akkorder over teksten',exact:true}).first().click();
 const songFrame=page.locator('.tc-tiddler-frame[data-tiddler-title="Happy Xmas (War Is Over) – Sangark"]');
 await songFrame.locator('.huwabc-annotation-song').waitFor({state:'visible',timeout:30000});
 assert.equal(await songFrame.locator('.huwabc-autoscroll').count(),0,'Shared playback must not mount a competing pixel scroller');
 await page.evaluate(()=>window._musikSongPlayer.openMixer());
 const mixer=page.locator('.huwabc-mini-mixer').filter({has:page.locator('.huwabc-mini-mixer-title').filter({hasText:'Happy Xmas'})}).first();
 await mixer.waitFor({state:'visible'});
 if(!await mixer.evaluate(e=>e.classList.contains('huwabc-mini-mixer--floating')))await mixer.locator('.huwabc-mini-mixer-detach').click();
 await mixer.getByRole('tab',{name:/C7/}).click();
 assert.equal(await mixer.locator('[data-performed-index]').count(),88,'Happy Xmas needs its second ending pass');
 assert.equal(await mixer.locator('.huwabc-mini-mixer-section').count(),8,'Verse/chorus and repeated ending must be navigable');
 const fixedBefore=await mixer.boundingBox();
 await page.evaluate(()=>window.scrollBy(0,200));
 const fixedAfter=await mixer.boundingBox();
 assert.ok(Math.abs(fixedBefore.y-fixedAfter.y)<1,'Floating mixer moved with the song');
 const play=mixer.locator('.huwabc-mini-mixer-play');
 await play.click();
 await page.waitForFunction(()=>window._musikSongPlayer.controller.isStarted,{timeout:30000});
 await page.waitForFunction(()=>window._musikSongPlayer.controller.percent>0.001,{timeout:5000});
 await play.click();
 await page.waitForFunction(()=>!window._musikSongPlayer.controller.isStarted);
 const paused=await page.evaluate(()=>window._musikSongPlayer.controller.percent);
 await page.waitForTimeout(180);
 assert.equal(await page.evaluate(()=>window._musikSongPlayer.controller.percent),paused,'Pause must stop the shared clock');
 await mixer.locator('.huwabc-mini-mixer-section').filter({hasText:'Omkvæd 2'}).click();
 assert.equal(await page.evaluate(()=>window._musikSongPlayer.controller.isStarted),false,'A paused seek must stay paused');
 assert.match(await mixer.locator('.huwabc-transport-section').textContent(),/Omkvæd 2/);
 const repeat=mixer.locator('[data-bar="73"][data-occurrence="2"] .huwabc-mini-mixer-chord').first();
 const repeatMs=Number(await repeat.getAttribute('data-milliseconds'));
 await repeat.click();
 const sought=await page.evaluate(()=>{const c=window._musikSongPlayer.controller;return c.percent*c.timer.lastMoment;});
 assert.ok(Math.abs(sought-repeatMs)<1,'Repeat jump must seek the second performed occurrence');
 const positionBeforeTempo=await page.evaluate(()=>window._musikSongPlayer.controller.percent);
 await mixer.locator('.huwabc-transport-bpm').fill('60');
 await mixer.locator('.huwabc-transport-bpm').press('Enter');
 await page.waitForFunction(()=>{const c=window._musikSongPlayer.controller;return c.currentTempo===60&&!c.isLoading;});
 assert.equal(await page.evaluate(()=>window._musikSongPlayer.controller.isStarted),false,'Tempo change must keep pause');
 const positionAfterTempo=await page.evaluate(()=>window._musikSongPlayer.controller.percent);
 assert.ok(Math.abs(positionBeforeTempo-positionAfterTempo)<.001,'Tempo change moved the musical position');
 await page.evaluate(()=>window._musikSongPlayer.openMixer());
 await mixer.locator('.huwabc-transport-follow').click();
 assert.equal(await mixer.locator('.huwabc-transport-follow').getAttribute('aria-pressed'),'false');
 await mixer.locator('.huwabc-transport-follow').click();
 assert.equal(await mixer.locator('.huwabc-transport-follow').getAttribute('aria-pressed'),'true');
 await page.emulateMedia({media:'print'});
 assert.equal(await mixer.isVisible(),false,'Mixer/transport controls must not be printed');
 await page.emulateMedia({media:'screen'});
 const failing=errors.filter(s=>!/AudioContext|soundfont/i.test(s));
 assert.deepEqual(failing,[],"Page JavaScript errors");
 console.log("MusikWiki browser smoke passed:",bars,"print bars,",systems,"score SVGs, 88 performed bars, fixed mixer, shared play/pause, repeat seek and tempo, native print called");
}finally{await browser.close();}
