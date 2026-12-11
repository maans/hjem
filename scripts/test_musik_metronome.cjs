/* Native arrangement and meter checks for the three temporary audio modes. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {JSDOM}=require(process.env.JSDOM_MODULE||'jsdom');
const repo=path.resolve(__dirname,'..'),sourceDir=path.join(repo,'wiki/musik/source'),prefix='$:/plugins/huwiki/abc/';
const html=fs.readFileSync(path.join(repo,'wiki/musik/index.html'),'utf8');
const stored=[...html.matchAll(/<script\b[^>]*class="tiddlywiki-tiddler-store"[^>]*>([\s\S]*?)<\/script>/g)].flatMap(m=>JSON.parse(m[1]));
const records=new Map(stored.map(r=>[r.title,r]));
for(const r of stored)if(r['plugin-type']&&r.type==='application/json')for(const [title,tiddler] of Object.entries(JSON.parse(r.text).tiddlers||{}))if(!records.has(title))records.set(title,tiddler);
const dom=new JSDOM('<!doctype html><html><body></body></html>',{pretendToBeVisual:true,runScripts:'outside-only',url:'https://example.invalid/wiki/'});
dom.window.SVGElement.prototype.getBBox=()=>({x:0,y:0,width:20,height:10});
const cache=new Map(),wiki={getTiddlerText:(title,fallback)=>title==='$:/language'?'da':fallback,getTiddler:title=>records.has(title)?{fields:records.get(title)}:undefined};
function load(title){
 if(cache.has(title))return cache.get(title);
 const file=title.startsWith(prefix)?path.join(sourceDir,title.slice(prefix.length)):null,record=records.get(title);
 assert(file&&fs.existsSync(file)||record,'Missing module '+title);
 const module={exports:{}};cache.set(title,module.exports);
 vm.runInNewContext(file&&fs.existsSync(file)?fs.readFileSync(file,'utf8'):record.text,{exports:module.exports,module,require:load,
  window:dom.window,document:dom.window.document,console,URL,Map,Set,WeakMap,setTimeout,clearTimeout,$tw:{wiki,utils:{parseStringArray:value=>String(value||'').split(/\s+/).filter(Boolean)}}},{filename:title});
 cache.set(title,module.exports);return module.exports;
}
dom.window.eval(records.get(prefix+'vendor/abcjs.js').text);
const ABC=dom.window.ABCJS,Metro=load(prefix+'metronome.js'),Accompaniment=load(prefix+'accompaniment.js'),Timeline=load(prefix+'performance-timeline.js');
const plain=value=>JSON.parse(JSON.stringify(value));
function prepare(source,config={},bpm){
 const paper=dom.window.document.createElement('div');dom.window.document.body.appendChild(paper);
 const tune=ABC.renderAbc(paper,source,{add_classes:true})[0],arranged=Accompaniment.prepare(ABC,tune,source,config,true,{});
 tune.setUpAudio({chordsOff:true});tune.setTiming(bpm||tune.getBpm(),0);
 const model=Timeline.build(ABC,tune._huwabcPerformedSource||source,tune,config);assert(model.ok,model.error);
 return {tune,arranged,model,grid:Metro.build(ABC,tune._huwabcPerformedSource||source,model)};
}
let checks=0;
function check(name,run){run();checks++;console.log('PASS:',name);}
try{
 check('temporary modes preserve the stored mix, timbre, accent and click volume',()=>{
  const saved=Accompaniment.clean({enabled:true,metronome:false,metronomeSound:'bell',metronomeVolume:37,metronomeAccent:false,
   melodyVolume:85,bassVolume:60,chordVolume:50,drumVolume:40,droneEnabled:true,droneVolume:30,voiceSettings:{'1':{mode:'solo',volume:75}}});
  const baseline=JSON.stringify(saved),silent=Metro.configuration(saved,'silent'),click=Metro.configuration(saved,'metronome');
  for(const bus of ['voice:1','voice:2','score:bass:1','score:chords:1','bassVolume','chordVolume','drumVolume','metronomeVolume','droneVolume'])assert.equal(Accompaniment.channelGain(bus,silent),0,bus);
  for(const bus of ['voice:1','voice:2','score:bass:1','score:chords:1','bassVolume','chordVolume','drumVolume','droneVolume'])assert.equal(Accompaniment.channelGain(bus,click),0,bus);
  assert.equal(Accompaniment.channelGain('metronomeVolume',click),.37);
  assert.equal(click.metronomeSound,'bell');assert.equal(click.metronomeAccent,false);assert.equal(click.metronomeVolume,37);
  assert.equal(Metro.configuration(saved,'sound'),saved);assert.equal(JSON.stringify(saved),baseline);
 });
 check('native 6/8 arrangement already contains two metronome pulses per full measure',()=>{
  const source='X:1\nM:6/8\nL:1/8\nQ:3/8=50\nK:C\nC6 | D6 |]';
  const p=prepare(source,{metronome:false}),stem=p.arranged.parts.find(part=>part.name==='Metronom');
  assert(stem&&stem.notes.length,'The live arrangement must retain its muted metronome stem');
  const onsets=stem.notes.filter(n=>Number.isFinite(n.start)).map(n=>n.start);
  assert.equal(onsets.length,4);assert.deepEqual(plain(onsets),[0,.375,.75,1.125]);
  const first=Metro.atTime(p.grid,0,true),sub=Metro.atTime(p.grid,400,true),second=Metro.atTime(p.grid,1200,true);
  assert.deepEqual(plain(first.groups),[3,3]);assert.equal(first.cells.length,6);
  assert.equal(first.beat,1);assert.equal(sub.subdivision,2);assert.equal(second.beat,2);
 });
 check('4/4 uses four main beats with two subdivisions and preserves repeated visits',()=>{
  const p=prepare('X:1\nM:4/4\nL:1/4\nQ:1/4=120\nK:C\n|: C4 | D4 :| E4 |]');
  assert.equal(p.model.entries.length,5);
  assert.deepEqual(plain(Metro.atTime(p.grid,0,true).groups),[2,2,2,2]);
  const repeated=Metro.atTime(p.grid,p.model.entries[2].milliseconds,true);
  assert.equal(repeated.bar,1);assert.equal(repeated.occurrence,2);assert.equal(repeated.active,0);
 });
 check('pickup begins at the final subdivision instead of inventing a downbeat',()=>{
  const p=prepare('X:1\nM:4/4\nL:1/8\nQ:1/4=120\nK:C\nC | D8 |]');
  const pickup=Metro.atTime(p.grid,0,false);
  assert.equal(pickup.pickup,true);assert.equal(pickup.beat,4);assert.equal(pickup.subdivision,2);assert.equal(pickup.active,7);
  const full=Metro.atTime(p.grid,p.model.entries[1].milliseconds,true);
  assert.equal(full.pickup,false);assert.equal(full.active,0);
 });
 check('meter changes use the header of the currently performed written measure',()=>{
  const p=prepare('X:1\nM:4/4\nL:1/8\nQ:1/4=120\nK:C\nC8 | [M:6/8] D6 |]');
  const first=Metro.atTime(p.grid,0,true),changed=Metro.atTime(p.grid,p.model.entries[1].milliseconds,true);
  assert.equal(first.meter,'4/4');assert.equal(first.cells.length,8);
  assert.equal(changed.meter,'6/8');assert.deepEqual(plain(changed.groups),[3,3]);
 });
 check('tempo changes and paused seeks read the supplied performed clock without new timers',()=>{
  const source='X:1\nM:6/8\nL:1/8\nQ:3/8=50\nK:C\nC6 | D6 |]';
  const slow=prepare(source,{},50),fast=prepare(source,{},100);
  const a=Metro.atTime(slow.grid,1500,false),b=Metro.atTime(fast.grid,750,false);
  assert.equal(a.active,b.active);assert.equal(a.progress,b.progress);assert.equal(a.playing,false);
  assert.equal(Metro.atTime(slow.grid,slow.model.entries[1].milliseconds,false).active,0);
 });
 check('an ambiguous odd-meter grouping is not guessed',()=>{
  const unknown=Metro.meter({type:'specified',value:[{num:'7',den:'8'}]});assert.equal(unknown.available,false);
  const explicit=Metro.meter({type:'specified',value:[{num:'2+2+3',den:'8'}]});
  assert.equal(explicit.available,true);assert.deepEqual(plain(explicit.groups),[2,2,3]);
 });
 console.log(`${checks} metronome and beat-display checks passed.`);
}finally{dom.window.close();}
