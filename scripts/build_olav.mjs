/** Build the published Olav wiki from the current HUWiki Forge Repertoire Edition. */
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {assembleHtml,loadEdition} from '../.forge-source/assembler/assemble.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const forge=path.join(root,'.forge-source');
const target=path.join(root,'wiki/olav');
const media=path.join(target,'media');
const mp3=path.join(media,'ring-them-bells.mp3');
const parts=path.join(media,'parts');
const expectedSize=10169908;
const expectedSha='7f1dec1d84e6ea184b45a73600a5016add9617ef436cb5ce2ed0e51e12838ec7';
if(fs.existsSync(parts)){
 const files=fs.readdirSync(parts).filter(n=>n.endsWith('.part')).sort();
 if(files.length!==20)throw Error('Missing parts for original MP3: '+files.length+'/20');
 fs.mkdirSync(media,{recursive:true});
 fs.writeFileSync(mp3,Buffer.concat(files.map(n=>fs.readFileSync(path.join(parts,n)))));
 fs.rmSync(parts,{recursive:true});
}
if(!fs.existsSync(mp3))throw Error('Original MP3 missing');
const sound=fs.readFileSync(mp3);
if(sound.length!==expectedSize||createHash('sha256').update(sound).digest('hex')!==expectedSha)
 throw Error('Original MP3 checksum mismatch');
const localFetch=async url=>{
 const parsed=new URL(url);
 if(parsed.origin!=='https://local.invalid'||!parsed.pathname.startsWith('/forge/'))return {ok:false,status:403};
 const filename=path.join(forge,parsed.pathname.slice('/forge/'.length));
 try{return {ok:true,status:200,json:async()=>JSON.parse(fs.readFileSync(filename,'utf8'))};}
 catch(err){return {ok:false,status:err.code==='ENOENT'?404:500};}
};
const loaded=await loadEdition('https://local.invalid/forge/editions/repertoire/manifest.json',localFetch);
const custom=JSON.parse(fs.readFileSync(path.join(target,'source/tiddlers.json'),'utf8'));
const abc=fs.readFileSync(path.join(target,'source/ring-them-bells.abc'),'utf8');
if(!abc.includes('"E/G#"')||!abc.includes('"B/D#"')||!abc.includes('K:E'))throw Error('Slash bass or E major missing');
const chordMatches=[...abc.matchAll(/"([^"]+)"(?=z)/g)].map(m=>m[1]);
if(!chordMatches.length||chordMatches.some(ch=>!['E','A','B','C#m','F#m'].includes(ch.split('/')[0])))
 throw Error('Unexpected root in ABC');
const song=custom.find(t=>t.title==='Ring Them Bells');
if(!song)throw Error('Song tiddler missing');
song['abc-source']=abc;
const combined=new Map(loaded.tiddlers.map(t=>[t.title,t]));
for(const t of custom)combined.set(t.title,t);
const core=fs.readFileSync(path.join(forge,'core/empty.html'),'utf8');
const html=assembleHtml(core,[...combined.values()]);
if(!html.includes('Ring Them Bells')||!html.includes('ring-them-bells.mp3')||html.length<3000000)
 throw Error('Unexpected published wiki size or missing content');
fs.writeFileSync(path.join(target,'index.html'),html);
console.log('Olav editable Forge Repertoire wiki published:',Buffer.byteLength(html),'bytes; MP3:',sound.length,'bytes');
