/** Build a separate, editable MusicWiki from the current Forge Music Edition. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import crypto from 'node:crypto';
import {HAPPY_TITLE,HAPPY_LEGACY} from './consolidate_musik_song.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const forge=path.join(root,'.forge-source');
const target=path.join(root,'wiki','musik');
const source=path.join(target,'source');

async function localFetch(location){
 const url=new URL(location);
 if(url.origin!=='https://local.invalid'||!url.pathname.startsWith('/forge/'))
  return {ok:false,status:403};
 const relative=url.pathname.slice('/forge/'.length);
 const filename=path.join(forge,relative);
 try {
  const raw=await fs.readFile(filename,'utf8');
  return {ok:true,status:200,json:async()=>JSON.parse(raw)};
 }catch(error){
  return {ok:false,status:error.code==='ENOENT'?404:500};
 }
}

const chordSource=await fs.readFile(path.join(source,'lille-store-verden-em.abc'),'utf8');
if(!chordSource.includes('K:Em')||!chordSource.includes('"Em"')||
   !chordSource.includes('"D/F#"')||!chordSource.includes('"G/B"'))
 throw Error('Wrong tone or missing transposed slash chords');
const barDurations=chordSource.split(/^P:/m).slice(1)
 .flatMap(section=>section.split(/\|{1,2}|\|\]/))
 .map(fragment=>[...fragment.matchAll(/"[^"]+"z(\d*)/g)]
    .reduce((sum,match)=>sum+Number(match[1]||1),0))
 .filter(Boolean);
if(barDurations.length!==34||barDurations.some(beats=>beats!==4))
 throw Error('Invalid 4/4 bar lengths in the provisional chord chart');

const custom=JSON.parse(await fs.readFile(path.join(source,'tiddlers.json'),'utf8'));
if(!Array.isArray(custom)||custom.some(t=>!t||typeof t.title!=='string'||typeof t.text!=='string'))
 throw Error('Invalid wiki tiddlers');
const song=custom.find(t=>t.title==='Lille store verden');
if(!song||song['abc-source']!==chordSource||song['abc-key']!=='Em')
 throw Error('Chord source and song tiddler have diverged');
const seenCustom=new Set();
for(const t of custom){
 if(seenCustom.has(t.title))throw Error('Duplicate custom title: '+t.title);
 seenCustom.add(t.title);
}

const updates=new Map(custom.map(t=>[t.title,t]));
const happySource=await fs.readFile(path.join(source,'happy-xmas-c.abc'),'utf8');
const happyVersions=custom.filter(t=>t['abc-source-file']==='happy-xmas-c.abc');
if(happyVersions.length!==1||happyVersions[0].title!==HAPPY_TITLE||happyVersions.some(t=>t['abc-source']!==happySource||t['abc-key']!=='C'))
 throw Error('Happy Xmas must be one song matching the canonical C-major ABC source');
const happyAssets=JSON.parse(await fs.readFile(path.join(source,'happy-xmas-pdf.json'),'utf8'));
const happyHash=crypto.createHash('sha256').update(happySource).digest('hex');
if(!Array.isArray(happyAssets)||happyAssets.length!==3||happyAssets.some(t=>t['source-sha256']!==happyHash||!t.title.startsWith('$:/musik/assets/happy-xmas-c')))
 throw Error('Regenerate the public Happy Xmas PDF from the current ABC source');
for(const asset of happyAssets)updates.set(asset.title,asset);
for(const [filename,title,type,extra] of [
 ['chord-lyrics-above.js','$:/plugins/huwiki/abc/chord-overview.js','application/javascript',{'module-type':'library'}],
 ['chord-lyrics-above.css','$:/musik/chord-lyrics-above.css','text/css',{tags:'$:/tags/Stylesheet'}],
 ...['minimal-player.js','floating-mixer.js','performance-timeline.js','transport-follow.js','transport-controls.js','metronome.js','projector.js','projector-sources.js','song-views.js']
  .map(filename=>[filename,'$:/plugins/huwiki/abc/'+filename,'application/javascript',{'module-type':'library'}]),
 ['projector-view.js','$:/plugins/huwiki/abc/projector-view.js','application/javascript',{'module-type':'widget'}],
 ['projector.css','$:/musik/projector.css','text/css',{tags:'$:/tags/Stylesheet'}]
])updates.set(title,{title,type,...extra,text:await fs.readFile(path.join(source,filename),'utf8')});
// Page follow belongs to the shared Forge ABC plugin. Keep this explicit
// override in the published single-file wiki, which preserves installed core
// and plugin bundles instead of replacing them during the GitHub build.
const sharedPageView=await fs.readFile(path.join(forge,'plugins/abc/src/page-view.js'),'utf8');
if(!sharedPageView.includes('resumeFollowing:function')||!sharedPageView.includes('function isFollowing(){return followEnabled&&!followSuspended;}'))
 throw Error('Forge ABC page-view is missing the verified follow fix');
updates.set('$:/plugins/huwiki/abc/page-view.js',{
 title:'$:/plugins/huwiki/abc/page-view.js',type:'application/javascript',
 'module-type':'library',text:sharedPageView
});
const projectorTemplate=await fs.readFile(path.join(source,'projector-window.tid'),'utf8');
const projectorTemplateParts=projectorTemplate.replace(/\r\n/g,'\n').split(/\n\n/);
const projectorTemplateHeader=projectorTemplateParts.shift();
if(!/^title: \$:\/plugins\/huwiki\/abc\/projector-window$/m.test(projectorTemplateHeader)||
   !/^type: text\/vnd.tiddlywiki$/m.test(projectorTemplateHeader)||!projectorTemplateParts.join('\n\n').trim())
 throw Error('Invalid projector template header');
updates.set('$:/plugins/huwiki/abc/projector-window',{
 title:'$:/plugins/huwiki/abc/projector-window',type:'text/vnd.tiddlywiki',text:projectorTemplateParts.join('\n\n')
});
// This scoped startup bridge repairs printing in both chord and score modes.
// Forge's shared music plugin remains untouched.
const printBridge=await fs.readFile(path.join(source,'print-bridge.js'),'utf8');
updates.set('$:/musik/print/startup.js',{
 title:'$:/musik/print/startup.js',type:'application/javascript',
 'module-type':'startup',text:printBridge
});

// Content updates preserve the currently installed core, plugins, and save fixes.
// A deliberate full rebuild from Forge remains available without this option.
if(process.argv.includes('--preserve-installed')){
 const original=await fs.readFile(path.join(target,'index.html'),'utf8');
 const stores=[...original.matchAll(/<script\b[^>]*class="tiddlywiki-tiddler-store"[^>]*>([\s\S]*?)<\/script>/g)];
 if(!stores.length)throw Error('Missing installed TiddlyWiki store');
 const existing=new Map(stores.flatMap(m=>JSON.parse(m[1])).map(t=>[t.title,t]));
 if(!existing.has('$:/core')||!existing.has('$:/plugins/huwiki/abc'))throw Error('Incomplete installed wiki');
 if(existing.has('$:/plugins/huwiki/repertoire')){
  for(const [file,title,kind] of [
   ['repertoire-model.js','$:/plugins/huwiki/repertoire/model.js','library'],
   ['repertoire-book-widget.js','$:/plugins/huwiki/repertoire/book-widget.js','widget']
  ])updates.set(title,{title,type:'application/javascript','module-type':kind,text:await fs.readFile(path.join(source,file),'utf8')});
 }
 const pending=new Map(updates),edits=[];
 for(let i=0;i<stores.length;i++){
  const m=stores[i],originalItems=JSON.parse(m[1]),items=originalItems.filter(t=>!HAPPY_LEGACY.includes(t.title));
  let changed=items.length!==originalItems.length;
  for(let j=0;j<items.length;j++){
   const replacement=pending.get(items[j].title);
   if(replacement){pending.delete(items[j].title);if(JSON.stringify(items[j])!==JSON.stringify(replacement)){items[j]=replacement;changed=true;}}
  }
  if(i===stores.length-1&&pending.size){items.push(...pending.values());pending.clear();changed=true;}
  if(changed){
   const body=JSON.stringify(items).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
   const start=m.index+m[0].indexOf('>')+1;
   edits.push({start,end:start+m[1].length,body});
  }
 }
 let html=original;
 for(const edit of edits.reverse())html=html.slice(0,edit.start)+edit.body+html.slice(edit.end);
 await fs.writeFile(path.join(target,'index.html'),html);
 console.log('Updated MusicWiki content:',updates.size,'custom tiddlers; installed core and plugins preserved');
 process.exit(0);
}

const {assembleHtml,loadEdition}=await import('../.forge-source/assembler/assemble.mjs');
const loaded=await loadEdition('https://local.invalid/forge/editions/music/manifest.json',localFetch);
if(loaded.manifest.id!=='music'||loaded.manifest.coreVersion!=='5.4.1')
 throw Error('Expected the Forge Music Edition and official TiddlyWiki 5.4.1 core.');
const all=new Map(loaded.tiddlers.map(t=>[t.title,t]));
const locale=JSON.parse(await fs.readFile(path.join(forge,'languages/da-DK/plugin.json'),'utf8'));
if(!all.has(locale.title))all.set(locale.title,locale);
for(const [title,tiddler] of updates)all.set(title,tiddler);
for(const required of ['$:/plugins/huwiki/abc','$:/plugins/huwiki/music',
 '$:/languages/da-DK','$:/SiteTitle','Lille store verden'])
 if(!all.has(required))throw Error('Missing component: '+required);
const empty=await fs.readFile(path.join(forge,'core/empty.html'),'utf8');
const html=assembleHtml(empty,[...all.values()]);
if(html.length<3500000||!html.includes('Lille store verden')||
   !html.includes('tiddlywiki-tiddler-store'))
 throw Error('Output is incomplete');
await fs.writeFile(path.join(target,'index.html'),html);
console.log('Built MusicWiki:',html.length,'characters,',
 all.size,'tiddlers,',barDurations.length,'chord bars');
