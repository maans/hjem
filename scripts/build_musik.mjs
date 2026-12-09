/** Build a separate, editable MusicWiki from the current Forge Music Edition. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {assembleHtml,loadEdition} from '../.forge-source/assembler/assemble.mjs';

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

const loaded=await loadEdition('https://local.invalid/forge/editions/music/manifest.json',localFetch);
if(loaded.manifest.id!=='music'||loaded.manifest.coreVersion!=='5.4.1')
 throw Error('Expected the Forge Music Edition and official TiddlyWiki 5.4.1 core.');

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

const all=new Map(loaded.tiddlers.map(t=>[t.title,t]));
const locale=JSON.parse(await fs.readFile(path.join(forge,'languages/da-DK/plugin.json'),'utf8'));
if(!all.has(locale.title))all.set(locale.title,locale);
for(const t of custom)all.set(t.title,t);
// This scoped startup bridge repairs printing in both chord and score modes.
// Forge's shared music plugin remains untouched.
const printBridge=await fs.readFile(path.join(source,'print-bridge.js'),'utf8');
all.set('$:/musik/print/startup.js',{
 title:'$:/musik/print/startup.js',type:'application/javascript',
 'module-type':'startup',text:printBridge
});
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
