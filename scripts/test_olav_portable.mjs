import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'/tmp/olav-browser/node_modules/playwright-core');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'olav-portable-'));
const archive=path.join(root,'wiki/olav/olavs-repertoire-med-lyd.zip');
const expectedRemote='https://xn--mns-ula.dk/wiki/olav/media/ring-them-bells-take2.mp3?cut=20261206-01';
const unzip=spawnSync('unzip',['-q',archive,'-d',tmp],{encoding:'utf8'});
assert.equal(unzip.status,0,'ZIP extraction failed: '+unzip.stderr);
const audioFile=path.join(tmp,'ring-them-bells-take2.mp3');
const htmlFile=path.join(tmp,'Olavs-repertoire.html');
assert.ok(fs.statSync(audioFile).size>4000000,'ZIP must include playable MP3 beside HTML');
assert.ok(fs.statSync(path.join(tmp,'ring-them-bells.mp3')).size>10000000,'ZIP must include the original audio');
assert.ok(fs.statSync(htmlFile).size>3000000,'ZIP must include the complete HTML wiki');
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',
 headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--allow-file-access-from-files']});

async function check(html,allowInternet){
 const page=await browser.newPage({viewport:{width:960,height:640}});
 try{
  await page.route('https://xn--mns-ula.dk/wiki/olav/media/ring-them-bells-take2.mp3*',
   route=>allowInternet?route.fulfill({path:audioFile,contentType:'audio/mpeg'}):route.abort());
  await page.goto(pathToFileURL(html).href+'#Ring%20Them%20Bells',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.$tw&&$tw.wiki&&$tw.modules&&$tw.wiki.getTiddler('Ring Them Bells'),{timeout:30000});
  return await page.evaluate(async()=>{
   const api=$tw.modules.execute('$:/plugins/huwiki/abc/mini-recording.js');
   const host=document.createElement('div');document.body.appendChild(host);
   const player=api.mount(host,{wiki:$tw.wiki,title:'Ring Them Bells',getMeasureCount:()=>20});
   try{
    const audio=host.querySelector('audio');
    const sources=Array.from(audio.querySelectorAll('source'),x=>x.getAttribute('src'));
    await new Promise((resolve,reject)=>{
     const timeout=setTimeout(()=>reject(Error('Media metadata did not load')),15000);
     audio.addEventListener('loadedmetadata',()=>{clearTimeout(timeout);resolve();},{once:true});
     audio.addEventListener('error',()=>{clearTimeout(timeout);reject(Error('Audio playback source failed'));},{once:true});
     audio.load();
    });
    return {sources,currentSrc:audio.currentSrc,duration:audio.duration,
     cues:api.recording($tw.wiki,'Ring Them Bells').sync.length};
   }finally{player.destroy();host.remove();}
  });
 }finally{await page.close();}
}
try{
 const local=await check(htmlFile,false);
 assert.deepEqual(local.sources,['./ring-them-bells-take2.mp3',expectedRemote]);
 assert.ok(local.currentSrc.startsWith('file:')&&local.currentSrc.endsWith('/ring-them-bells-take2.mp3'),
  'ZIP playback should use the sibling MP3 without internet: '+JSON.stringify(local));
 assert.ok(local.duration>200&&local.duration<260,'wrong length of local recording');
 assert.equal(local.cues,256,'portable wiki must retain all T/Y markers');

 const noAudio=path.join(tmp,'html-only');fs.mkdirSync(noAudio);
 const bareHtml=path.join(noAudio,'Olavs-repertoire.html');fs.copyFileSync(htmlFile,bareHtml);
 const remote=await check(bareHtml,true);
 assert.deepEqual(remote.sources,['./ring-them-bells-take2.mp3',expectedRemote]);
 assert.equal(remote.currentSrc,expectedRemote,'HTML-only wiki must fall back to the online recording');
 assert.ok(remote.duration>200&&remote.duration<260,'wrong length of HTTPS recording');
 console.log('Olav ZIP local playback + HTML-only remote fallback verified',local,remote);
}finally{
 await browser.close();
 fs.rmSync(tmp,{recursive:true,force:true});
}
