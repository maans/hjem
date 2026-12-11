/* Projector data checks: explicit slides keep their provenance and use the
   performed timeline (including repeat visits), without guessed timing. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {JSDOM}=require(process.env.JSDOM_MODULE||'jsdom');
const repo=path.resolve(__dirname,'..'),sourceDir=path.join(repo,'wiki/musik/source');
const html=fs.readFileSync(path.join(repo,'wiki/musik/index.html'),'utf8');
const stored=[...html.matchAll(/<script\b[^>]*class="tiddlywiki-tiddler-store"[^>]*>([\s\S]*?)<\/script>/g)].flatMap(m=>JSON.parse(m[1]));
const records=new Map(stored.map(r=>[r.title,r]));
for(const r of stored)if(r['plugin-type']&&r.type==='application/json'){
  for(const [title,tiddler] of Object.entries(JSON.parse(r.text).tiddlers||{}))if(!records.has(title))records.set(title,tiddler);
}
const prefix='$:/plugins/huwiki/abc/';
const dom=new JSDOM('<!doctype html><html><body></body></html>',{pretendToBeVisual:true,url:'https://example.invalid/wiki/'});
const cache=new Map(),fixture=new Map();
const wiki={
  getTiddler:title=>fixture.has(title)?{fields:fixture.get(title)}:records.has(title)?{fields:records.get(title)}:undefined,
  getTiddlerText(title,fallback){return this.getTiddler(title)?.fields.text??fallback;},
  allTitles:()=>[...fixture.keys()],filterTiddlers:()=>[],addEventListener(){},removeEventListener(){}
};
function load(title){
  if(cache.has(title))return cache.get(title);
  let file=title.startsWith(prefix)?path.join(sourceDir,title.slice(prefix.length)):null;
  if(title===prefix+'chord-overview.js')file=path.join(sourceDir,'chord-lyrics-above.js');
  const record=records.get(title);
  assert(file&&fs.existsSync(file)||record,'Missing module '+title);
  const text=file&&fs.existsSync(file)?fs.readFileSync(file,'utf8'):record.text;
  const module={exports:{}};cache.set(title,module.exports);
  vm.runInNewContext(text,{exports:module.exports,module,require:load,window:dom.window,document:dom.window.document,
    console,URL,Map,Set,WeakMap,setTimeout,clearTimeout,$tw:{wiki,utils:{parseStringArray:x=>String(x||'').split(/\s+/).filter(Boolean)}}},{filename:title});
  cache.set(title,module.exports);return module.exports;
}
const projector=load(prefix+'projector.js');
const timeline={ok:true,duration:6000,warnings:[],entries:[
  {bar:1,occurrence:1,writtenIndex:0,performedIndex:0,milliseconds:0,endMilliseconds:2000,duration:2000,section:'Verse'},
  {bar:2,occurrence:1,writtenIndex:1,performedIndex:1,milliseconds:2000,endMilliseconds:4000,duration:2000,section:'Chorus'},
  {bar:1,occurrence:2,writtenIndex:0,performedIndex:2,milliseconds:4000,endMilliseconds:6000,duration:2000,section:'Verse'}
]};
function deck(slides,extra={},clock=timeline){
  return projector.buildDeck({wiki,title:'Projector test',source:'',fields:{'repertoire-projector-slides':JSON.stringify(slides),...extra},timeline:clock,language:'da'});
}
let checks=0;
function check(name,run){run();checks++;console.log('PASS:',name);}

try{
  check('repeat occurrences have distinct slide cue positions',()=>{
    const result=deck([
      {id:'verse-one',label:'Verse first visit',lines:['A new morning.'],bar:1,occurrence:1},
      {id:'chorus',label:'Chorus',lines:['Together we sing.'],bar:2,occurrence:1},
      {id:'verse-two',label:'Verse second visit',lines:['A new morning again.'],bar:1,occurrence:2}
    ]);
    assert.equal(result.followable,true);assert.equal(result.slides.length,3);
    assert.deepEqual(Array.from(result.slides,s=>s.startMilliseconds),[0,2000,4000]);
    assert.deepEqual(Array.from(result.slides,s=>s.endMilliseconds),[2000,4000,6000]);
  });
  check('tempo changes use the supplied timeline rather than fixed slide times',()=>{
    const doubled={...timeline,duration:12000,entries:timeline.entries.map(e=>({...e,milliseconds:e.milliseconds*2,endMilliseconds:e.endMilliseconds*2,duration:e.duration*2}))};
    const result=deck([
      {id:'a',text:'A new morning.',bar:1,occurrence:1},
      {id:'b',text:'Together we sing.',bar:1,occurrence:2}
    ],{},doubled);
    assert.equal(result.followable,true);assert.deepEqual(Array.from(result.slides,s=>s.startMilliseconds),[0,8000]);
  });
  check('unanchored imported slides remain manually usable without invented timings',()=>{
    const result=deck([{id:'a',text:'A new morning.\nLight over water.'},{id:'b',text:'Together we sing.'}]);
    assert.equal(result.slides.length,2);assert.equal(result.followable,false);
    assert(result.slides.every(s=>!Number.isFinite(s.startMilliseconds)));
    assert.deepEqual(Array.from(result.slides[0].lines),['A new morning.','Light over water.']);
  });
  check('a missing performed anchor does not silently follow another bar or repeat visit',()=>{
    const result=deck([{id:'unavailable',text:'An unmatched slide.',bar:1,occurrence:3}]);
    assert.equal(result.slides.length,1);assert.equal(result.followable,false);
    assert(!Number.isFinite(result.slides[0].startMilliseconds));
  });
  check('referenced slide versions retain their named source',()=>{
    const title='School slide test edition';
    fixture.set(title,{title,type:'application/json',text:JSON.stringify({label:'School edition 26/27',slides:[{id:'one',text:'A sourced line.',bar:1,occurrence:1}]})});
    const result=projector.buildDeck({wiki,title:'Projector test',source:'',fields:{'repertoire-projector-slides-source':title},timeline,language:'da'});
    assert.equal(result.slides.length,1);assert.match(result.sourceLabel,/School edition 26\/27/);
    assert.deepEqual(Array.from(result.slides[0].lines),['A sourced line.']);
  });
  check('the shared slide renderer treats text as text and honours blackout',()=>{
    const host=dom.window.document.createElement('div');dom.window.document.body.appendChild(host);
    const slide={id:'plain',label:'Text',lines:['<strong>literal text</strong>','A new morning.']};
    projector.renderSlide(host,slide,{blank:false,language:'da'});
    assert.match(host.textContent,/<strong>literal text<\/strong>/);assert.equal(host.querySelector('strong'),null);
    projector.renderSlide(host,slide,{blank:true,language:'da'});
    assert.doesNotMatch(host.textContent,/literal text|A new morning/);host.remove();
  });
  console.log(`${checks} projector data checks passed.`);
}finally{dom.window.close();}
