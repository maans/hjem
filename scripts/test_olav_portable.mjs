import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'/tmp/olav-browser/node_modules/playwright-core');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const media=path.join(root,'wiki/olav/media');
const audioFiles=fs.readdirSync(media).filter(n=>/\.(?:mp3|m4a|aac|ogg|oga|wav|flac)$/i.test(n)).sort();
assert.ok(audioFiles.length>=2,'source must contain both existing recordings');
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',
 headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--allow-file-access-from-files']});
try{
 const page=await browser.newPage({viewport:{width:1024,height:768},acceptDownloads:true});
 const api=/^https:\/\/api\.github\.com\/repos\/maans\/hjem\/contents\/wiki\/olav\/media/;
 await page.route(api,route=>route.fulfill({
  status:200,contentType:'application/json',
  headers:{'access-control-allow-origin':'*'},
  body:JSON.stringify(audioFiles.map(name=>({name,type:'file',size:fs.statSync(path.join(media,name)).size})))
 }));
 await page.route(/^https:\/\/raw\.githubusercontent\.com\/maans\/hjem\/main\/wiki\/olav\/media\//,
  route=>{
   const name=decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop());
   assert.ok(audioFiles.includes(name),'unexpected audio download '+name);
   return route.fulfill({status:200,path:path.join(media,name),contentType:'audio/mpeg',
    headers:{'access-control-allow-origin':'*'}});
  });
 await page.goto(pathToFileURL(path.join(root,'wiki/olav/index.html')).href+
  '#Olavs%20repertoire%20%E2%80%93%20Start',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.$tw&&$tw.wiki&&$tw.wiki.getTiddler('Ring Them Bells'),{timeout:30000});
 await page.waitForSelector('[data-olav-download="zip"]',{timeout:30000});
 await page.evaluate(()=>{
  const current=$tw.wiki.getTiddler('Ring Them Bells');
  $tw.wiki.addTiddler(new $tw.Tiddler(current,{'olav-export-smoke-test':'edited-in-browser'}));
  $tw.wiki.addTiddler(new $tw.Tiddler({title:'Min lokale ændring',text:'Denne tekst findes ikke på GitHub'}));
 });
 await page.locator('[data-olav-download="zip"]').click();
 await page.waitForSelector('[data-olav-download-ready="yes"]',{timeout:120000});
 const result=await page.evaluate(async()=>{
  const link=document.querySelector('[data-olav-download-ready="yes"]');
  const blob=await (await fetch(link.href)).blob();
  const JSZip=$tw.modules.execute('$:/olav/vendor/jszip.js');
  const archive=await JSZip.loadAsync(blob,{checkCRC32:true});
  const names=Object.keys(archive.files).sort();
  const saved=await archive.file('Olavs-repertoire.html').async('string');
  const first=await archive.file('ring-them-bells-take2.mp3').async('uint8array');
  return {name:link.download,names,archiveBytes:blob.size,
   currentEdit:saved.includes('olav-export-smoke-test')&&saved.includes('edited-in-browser'),
   newTiddler:saved.includes('Min lokale ændring')&&saved.includes('Denne tekst findes ikke på GitHub'),
   preservedAudioSrc:saved.includes('ring-them-bells-take2.mp3'),
   recordingSize:first.length,containsCore:saved.includes('tiddlywiki-tiddler-store')};
 });
 assert.equal(result.name,'Olavs-repertoire-med-lyd.zip');
 assert.deepEqual(result.names,['Olavs-repertoire.html',...audioFiles].sort());
 assert.ok(result.currentEdit&&result.newTiddler,'ZIP must contain unsynced in-browser changes, not GitHub HTML');
 assert.ok(result.preservedAudioSrc&&result.containsCore);
 assert.equal(result.recordingSize,fs.statSync(path.join(media,'ring-them-bells-take2.mp3')).size);
 assert.ok(result.archiveBytes>10000000,'ZIP unexpectedly small: '+result.archiveBytes);

// A homepage on the live HTTPS site must use the hosted media, not a
// missing sibling MP3. The same exported HTML uses local audio from ZIP.
async function homeAudioCheck(pageUrl,filesPresent,allowOnline){
 const probe=await browser.newPage({viewport:{width:980,height:720}});
 try{
  if(pageUrl.startsWith('https:')){
   await probe.route('https://xn--mns-ula.dk/wiki/olav/index.html*',r=>
    r.fulfill({path:path.join(root,'wiki/olav/index.html'),contentType:'text/html'}));
  }
  await probe.route('https://xn--mns-ula.dk/wiki/olav/media/ring-them-bells-take2.mp3*',r=>
   allowOnline?r.fulfill({path:path.join(media,'ring-them-bells-take2.mp3'),contentType:'audio/mpeg'}):r.abort());
  await probe.goto(pageUrl+'#Olavs%20repertoire%20%E2%80%93%20Start',{waitUntil:'domcontentloaded'});
  await probe.waitForSelector('audio[data-olav-home-audio][data-olav-audio-ready="yes"]',{timeout:30000});
  const initial=await probe.locator('audio[data-olav-home-audio]').evaluate(el=>({
    mode:el.getAttribute('data-olav-audio-source'),url:el.getAttribute('src')}));
  const mode=pageUrl.startsWith('https:')?'online':filesPresent?'local':'online-fallback';
  await probe.waitForFunction(expected=>{
    const a=document.querySelector('audio[data-olav-home-audio]');
    return a&&a.getAttribute('data-olav-audio-source')===expected;
  },mode,{timeout:30000});
  await probe.locator('audio[data-olav-home-audio]').evaluate(el=>el.load());
  await probe.waitForFunction(()=>{
    const a=document.querySelector('audio[data-olav-home-audio]');
    return a&&Number.isFinite(a.duration)&&a.duration>200;
  },{timeout:30000});
  // Metadata alone is insufficient: this is the regression for the broken
  // homepage. Exercise the visible play control and require advancing audio.
  await probe.locator('[data-olav-play="ring-them-bells"]').click();
  await probe.waitForFunction(()=>{
    const a=document.querySelector('audio[data-olav-home-audio]');
    return a&&!a.paused&&a.currentTime>0.15;
  },null,{timeout:15000});
  await probe.locator('[data-olav-play="ring-them-bells"]').click();
  const stopped=await probe.locator('audio[data-olav-home-audio]').evaluate(a=>a.paused);
  assert.ok(stopped,'homepage pause button must pause recording');
  const result=await probe.locator('audio[data-olav-home-audio]').evaluate(a=>({
    source:a.getAttribute('data-olav-audio-source'),src:a.getAttribute('src'),
    currentSrc:a.currentSrc,duration:a.duration,networkState:a.networkState}));
  assert.equal(result.source,mode);
  if(filesPresent)assert.ok(result.currentSrc.startsWith('file:'),'ZIP should use sibling audio');
  else assert.ok(result.currentSrc.startsWith('https:'),'Online and fallback audio must use HTTPS');
  return {initial,...result};
 }finally{await probe.close();}
}
const temp=fs.mkdtempSync(path.join(root,'wiki/olav','.olav-home-test-'));
try{
 const fileWithLocal=path.join(temp,'Olavs-repertoire.html');
 fs.copyFileSync(path.join(root,'wiki/olav/index.html'),fileWithLocal);
 fs.copyFileSync(path.join(media,'ring-them-bells-take2.mp3'),path.join(temp,'ring-them-bells-take2.mp3'));
 const local=await homeAudioCheck(pathToFileURL(fileWithLocal).href,true,false);
 const online=await homeAudioCheck('https://xn--mns-ula.dk/wiki/olav/index.html',false,true);
 fs.unlinkSync(path.join(temp,'ring-them-bells-take2.mp3'));
 const fallback=await homeAudioCheck(pathToFileURL(fileWithLocal).href,false,true);
 assert.equal(online.initial.mode,'online','website must not try the nonexistent sibling file');
 console.log('Olav homepage audio verified:',{online,local,fallback});
}finally{fs.rmSync(temp,{recursive:true,force:true});}

 console.log('Olav click-time ZIP with current in-browser tiddlers + current GitHub audio verified:',result);
}finally{await browser.close();}
