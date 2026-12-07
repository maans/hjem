/** Build the published Olav wiki from the current HUWiki Forge Repertoire Edition. */
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {assembleHtml,loadEdition} from '../.forge-source/assembler/assemble.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const forge=path.join(root,'.forge-source');
const target=path.join(root,'wiki/olav');
const media=path.join(target,'media');
const mp3=path.join(media,'ring-them-bells.mp3');
// Keep the full original as an archival source, but publish only take two as the score's recording.
// The first strong musical attack was measured at ≈0.38s in the old take-2 file.
// Remove that lead-in from the actual MP3; the first downbeat now belongs at t=0.
// The original recording ends at the same timestamp as before.
const take2Start=255.175,take2Duration=249.725;
const take2File=path.join(media,'ring-them-bells-take2.mp3');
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
// Stream-copy the actual second performance (no lossy re-encoding) with no
// audible pre-roll; preserve the end of the old cut and the full source MP3.
const cut=spawnSync('ffmpeg',['-hide_banner','-nostdin','-loglevel','error','-y',
 '-ss',String(take2Start),'-t',String(take2Duration),'-i',mp3,
 '-map','0:a:0','-c:a','copy',take2File],{encoding:'utf8'});
if(cut.status!==0)throw Error('Could not extract take 2: '+(cut.stderr||cut.error||''));
const take2Size=fs.statSync(take2File).size;
if(take2Size<4000000||take2Size>6000000)throw Error('Unexpected length for extracted second take: '+take2Size);
// Validate decoded audio at the VERY START, not only its duration.
// Old copy had ~0.38s of near-silence. This clip must sound immediately.
const head=spawnSync('ffmpeg',['-hide_banner','-nostdin','-v','error',
 '-i',take2File,'-t','0.06','-ac','1','-ar','44100','-f','f32le','pipe:1'],{
 encoding:'buffer',maxBuffer:1024*1024});
if(head.status!==0)throw Error('Cannot inspect start of trimmed recording: '+String(head.stderr));
const floats=new Float32Array(head.stdout.buffer,head.stdout.byteOffset,Math.floor(head.stdout.length/4));
let headPower=0;
for(var sample of floats)headPower+=sample*sample;
const headRms=Math.sqrt(headPower/Math.max(1,floats.length));
if(floats.length<1800||headRms<0.005)
 throw Error('Second recording still starts with silence (first 60ms RMS: '+headRms+').');

const localFetch=async url=>{
 const parsed=new URL(url);
 if(parsed.origin!=='https://local.invalid'||!parsed.pathname.startsWith('/forge/'))return {ok:false,status:403};
 const filename=path.join(forge,parsed.pathname.slice('/forge/'.length));
 try{return {ok:true,status:200,json:async()=>JSON.parse(fs.readFileSync(filename,'utf8'))};}
 catch(err){return {ok:false,status:err.code==='ENOENT'?404:500};}
};
const loaded=await loadEdition('https://local.invalid/forge/editions/repertoire/manifest.json',localFetch);
const custom=JSON.parse(fs.readFileSync(path.join(target,'source/tiddlers.json'),'utf8'));
const buckets=custom.find(t=>t.title==='Buckets of Rain');
const completeBucketsText=custom.find(t=>t.title==='Buckets of Rain – Sangtekst (lyttekladde)');
const bucketsLineList=JSON.parse(buckets&&buckets['repertoire-lyrics-draft']||'[]');
if(!completeBucketsText||bucketsLineList.length!==29||
   !bucketsLineList.every(line=>typeof line==='string'&&line.trim())||
   completeBucketsText.text.replace(/\n\n/g,'\n').trim()!==bucketsLineList.join('\n')||
   !completeBucketsText.text.startsWith('Buckets of rain\n')||
   !completeBucketsText.text.trim().endsWith("Honey baby, can't you tell?"))
 throw Error('Buckets of Rain: the full 5-verse user-supplied lyric text is missing or inconsistent');
const updatedBucketsAbc=fs.readFileSync(path.join(target,'source/buckets-of-rain.abc'),'utf8');
const bucketsChords=[...updatedBucketsAbc.matchAll(/"([^"]+)"(?=z)/g)].map(m=>m[1]);
if(!updatedBucketsAbc.includes('K:G')||bucketsChords.includes('C9')||
   !bucketsChords.includes('Cadd9')||!bucketsChords.join(' ').includes('D C Bm Am G')||
   !buckets||buckets['abc-source']!==updatedBucketsAbc)
 throw Error('Buckets of Rain: G-dur source chord chart is outdated or missing descent');

if(!buckets||!buckets['repertoire-lyrics-draft']||
   JSON.parse(buckets['repertoire-lyrics-draft']).length<3||
   !String(buckets.text||'').includes('olav-lyrics-draft'))
 throw Error('Buckets of Rain partial user-recording lyrics missing');
const repertoireSet=custom.find(t=>t.title==='Repertoire/Saetlister/Olav/Oeverepertoire');
const titles=['Ring Them Bells','Buckets of Rain','Locked Away'];
const repertoireList=String(repertoireSet&&repertoireSet.list||'');
for(const title of titles){
 if(!custom.some(t=>t.title===title)||
    !custom.some(t=>t['repertoire-kind']==='orchestra-item'&&t['music-title']===title)||
    !repertoireList.includes('[[Repertoire/Poster/Olav/'+title+']]'))
  throw Error('Olav repertoire missing song or setlist item: '+title);
}

const abc=fs.readFileSync(path.join(target,'source/ring-them-bells.abc'),'utf8');
if(!abc.includes('"E/G#"')||!abc.includes('"B/D#"')||!abc.includes('K:E')||!abc.includes('"C"'))throw Error('Slash bass or E major missing');
const chordMatches=[...abc.matchAll(/"([^"]+)"(?=z)/g)].map(m=>m[1]);
if(!chordMatches.length||chordMatches.some(ch=>!['E','A','B','C#m','F#m','C'].includes(ch.split('/')[0])))
 throw Error('Unexpected root in ABC');
const song=custom.find(t=>t.title==='Ring Them Bells');
if(!song)throw Error('Song tiddler missing');
// Regression guard: rebuilding the lyrics-only presentation may never
// replace the musician's existing 256 T/Y performance markers.
const savedSync=JSON.parse(song['repertoire-audio-sync']||'[]');
if(savedSync.length!==256||!savedSync.every(m=>Number.isFinite(Number(m.time))&&Number(m.measure)>0))
 throw Error('Ring Them Bells: original 256 T/Y markers are missing or invalid');
if(song['repertoire-sheet-format']!=='lyrics')
 throw Error('Ring Them Bells must render its recording transcript as a lyric sheet');
song['abc-source']=abc;
// Make the time-coded recording transcript available as a separate editable
// tiddler. It is labelled as a draft: ASR on singing is not verified melody.
const transcriptPath=path.join(target,'source/ring-them-bells-lyrics-draft.json');
if(fs.existsSync(transcriptPath)){
 const transcript=JSON.parse(fs.readFileSync(transcriptPath,'utf8'));
 if(transcript.source_file!=='wiki/olav/media/ring-them-bells.mp3'||transcript.audio_sha256!==expectedSha)
  throw Error('Transcript does not match the original recording');
 // The recording tab consumes machine-readable lyric timestamps (not as final lyrics).
 // Some ASR models hallucinate the transcription prompt during instrumental breaks.
 const useful=(transcript.segments||[]).filter(function(s){
  if(!(Number(s.end)>take2Start&&Number(s.start)<take2Start+take2Duration))return false;
  const words=String(s.text||'').trim();
  return words&&!/^(?:Do not invent words|Transcribe the words you can hear)/i.test(words)&&
    !(words.split(/\s+/).length<=2&&(Number(s.no_speech_probability)>.6||Number(s.average_log_probability)<-.85));
 }).map(function(s){return {start:Math.max(0,Number(s.start)-take2Start),
   end:Math.min(take2Duration,Number(s.end)-take2Start),text:String(s.text||'').trim(),
   average_log_probability:Number(s.average_log_probability),no_speech_probability:Number(s.no_speech_probability)};});
 song['repertoire-audio-lyrics']=JSON.stringify(useful);
 const safe=value=>String(value||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
 const stamp=value=>{const secs=Math.round(Number(value)||0);return String(Math.floor(secs/60)).padStart(2,'0')+':'+String(secs%60).padStart(2,'0');};
 const lines=['<div class="olav-lyrics"><p class="olav-note"><strong>Arbejdsudgave:</strong> Automatisk transskription af Olavs egen indspilning. Kontrollér ord og taktplacering mod MP3, inden teksten bruges som endelig nodeunderlægning.</p>'];
 let previous=-100;
 for(const seg of useful){
  const start=Number(seg.start),end=Number(seg.end);
  const unsure=Number(seg.average_log_probability)<-0.75||Number(seg.no_speech_probability)>0.6;
  // Do not display low-confidence one-word speech hallucinations in instrumental gaps.
  if(unsure&&String(seg.text||'').trim().split(/\s+/).length<=2)continue;
  if(start>previous+27)lines.push('<h3>Passage fra '+stamp(start)+'</h3>');
  lines.push('<p class="olav-lyrics-line"><span class="olav-lyrics-time">'+stamp(start)+'</span> '+safe(seg.text)+(unsure?' <em>(usikkert)</em>':'')+'</p>');
  previous=end;
 }
 lines.push('</div>');
 custom.push({title:'Ring Them Bells – Sangtekst (udkast)',type:'text/vnd.tiddlywiki',tags:'Olav Sangtekst',text:lines.join('\n')});
}
const combined=new Map(loaded.tiddlers.map(t=>[t.title,t]));
for(const t of custom)combined.set(t.title,t);
// Ship a proven JSZip (3.10.2) and a click-time exporter inside the editable
// wiki. Neither the ZIP nor the user's HTML snapshot is built on GitHub.
combined.set("$:/olav/vendor/jszip.js",{
 title:"$:/olav/vendor/jszip.js",type:"application/javascript",
 "module-type":"library",
 text:fs.readFileSync(path.join(forge,"plugins/instantwiki/vendor/jszip.js"),"utf8")
});
combined.set("$:/olav/zip-browser.js",{
 title:"$:/olav/zip-browser.js",type:"application/javascript",
 "module-type":"startup",
 text:fs.readFileSync(path.join(root,"scripts/olav_zip_browser.js"),"utf8")
});
combined.set("$:/olav/vendor/jszip-license",{
 title:"$:/olav/vendor/jszip-license",type:"text/plain",
 text:fs.readFileSync(path.join(forge,"plugins/instantwiki/vendor/JSZIP-LICENSE.txt"),"utf8")
});
const core=fs.readFileSync(path.join(forge,'core/empty.html'),'utf8');
const html=assembleHtml(core,[...combined.values()]);
if(!html.includes('Ring Them Bells')||!html.includes('ring-them-bells-take2.mp3')||html.length<3000000)
 throw Error('Unexpected published wiki size or missing content');
fs.writeFileSync(path.join(target,'index.html'),html);
console.log('Olav editable Forge Repertoire wiki published:',Buffer.byteLength(html),
 'bytes; full backup MP3:',sound.length,'bytes; immediate-onset take 2:',take2Size,'bytes; head RMS:',headRms.toFixed(5));
