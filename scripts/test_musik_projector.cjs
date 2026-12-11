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
    console,URL,Map,Set,WeakMap,setTimeout,clearTimeout,$tw:{wiki,utils:{parseStringArray:x=>Array.from(String(x||'').matchAll(/\[\[([\s\S]*?)\]\]|([^\s]+)/g),m=>m[1]||m[2])}}},{filename:title});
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
  check('note anchors locate pickup lines inside the correct prepared bar and repeat visit',()=>{
    const clock={...timeline,entries:timeline.entries.map((entry,index)=>({...entry,timingEvents:[
      {milliseconds:entry.milliseconds,startChar:10+index*10},
      {milliseconds:entry.milliseconds+375,startChar:11+index*10},
      {milliseconds:entry.milliseconds+900,startCharArray:[12+index*10]}
    ]}))};
    // The repeated bar contains the same written character offsets on its
    // second visit. The occurrence selects the current transport events.
    clock.entries[2].timingEvents=clock.entries[0].timingEvents.map(event=>({...event,milliseconds:event.milliseconds+4000}));
    const slides=[
      {id:'one',lines:['Opening pickup.','Next line.'],bar:1,occurrence:1,sourceChar:11,lineAnchors:[
        {line:0,bar:1,occurrence:1,sourceChar:11},{line:1,bar:1,occurrence:1,sourceChar:12}]},
      {id:'two',lines:['Repeated pickup.'],bar:1,occurrence:2,sourceChar:11,lineAnchors:[
        {line:0,bar:1,occurrence:2,sourceChar:11}]}
    ];
    const result=deck(slides,{},clock);
    assert.equal(result.followable,true);
    assert.deepEqual(Array.from(result.slides,s=>s.startMilliseconds),[375,4375]);
    assert.deepEqual(Array.from(result.slides[0].lineCues,c=>c.startMilliseconds),[375,900]);
    const slower={...clock,duration:clock.duration*1.6,entries:clock.entries.map(entry=>({...entry,
      milliseconds:entry.milliseconds*1.6,endMilliseconds:entry.endMilliseconds*1.6,
      timingEvents:entry.timingEvents.map(event=>({...event,milliseconds:event.milliseconds*1.6}))}))};
    const updated=deck(slides,{},slower);
    assert.equal(updated.followable,true);
    assert.deepEqual(Array.from(updated.slides,s=>s.startMilliseconds),[600,7000]);
    assert.deepEqual(Array.from(updated.slides[0].lineCues,c=>c.startMilliseconds),[600,1440]);
  });
  check('invalid, missing and ambiguous note anchors remain manual without bar-start fallback',()=>{
    const clock={...timeline,entries:timeline.entries.map(entry=>({...entry,timingEvents:[
      {milliseconds:entry.milliseconds+375,startChar:11},
      {milliseconds:entry.milliseconds+900,startChar:12,startCharArray:[12]}
    ]}))};
    for(const sourceChar of [99,null,-1,1.5,'11']){
      const result=deck([{text:'Exact pickup required.',bar:1,occurrence:1,sourceChar}],{},clock);
      assert.equal(result.followable,false,`Unexpected fallback for ${sourceChar}`);
      assert.equal(result.slides[0].startMilliseconds,null);
    }
    const missing=deck([{text:'Unavailable events.',bar:1,occurrence:1,sourceChar:11}],{},timeline);
    assert.equal(missing.followable,false);
    const duplicate={...clock,entries:clock.entries.map(entry=>({...entry,timingEvents:entry.timingEvents.concat({milliseconds:entry.milliseconds+600,startChar:11})}))};
    assert.equal(deck([{text:'Ambiguous pickup.',bar:1,occurrence:1,sourceChar:11}],{},duplicate).followable,false);
    const wrongLine=deck([{lines:['Opening.','Missing line.'],bar:1,occurrence:1,sourceChar:11,lineAnchors:[
      {line:0,bar:1,occurrence:1,sourceChar:11},{line:1,bar:1,occurrence:1,sourceChar:99}]}],{},clock);
    assert.equal(wrongLine.followable,false);assert.equal(wrongLine.slides[0].startMilliseconds,null);
    assert.equal(wrongLine.slides[0].lineCues.length,0);
    // A real source character from another performed bar is not a match.
    const wrongBar={...clock,entries:clock.entries.map((entry,index)=>({...entry,timingEvents:index===1?[{milliseconds:2375,startChar:77}]:entry.timingEvents}))};
    assert.equal(deck([{text:'Wrong bar.',bar:1,occurrence:1,sourceChar:77}],{},wrongBar).followable,false);
  });
  check('source-bound note metadata becomes manual after the ABC source changes',()=>{
    const source='X:1\nM:4/4\nK:C\nC4|',slides=[{text:'A sourced line.',bar:1,occurrence:1,sourceChar:11}];
    const clock={...timeline,entries:timeline.entries.map(entry=>({...entry,timingEvents:[{milliseconds:entry.milliseconds+375,startChar:11}]}))};
    const options={wiki,title:'Bound source',source,fields:{'repertoire-projector-slides':JSON.stringify({sourceAbc:source,slides})},timeline:clock,language:'da'};
    assert.equal(projector.buildDeck(options).followable,true);
    const changed=projector.buildDeck({...options,source:source.replace('C4','D4')});
    assert.equal(changed.followable,false);assert.equal(changed.slides.length,1);
    assert.equal(changed.slides[0].startMilliseconds,null);assert.equal(changed.anchorSourceMismatch,true);
    assert(changed.warnings.some(w=>w.includes('anden ABC-kilde')));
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
  check('PDF page editions keep their ordered image references without copying binary data into state',()=>{
    const pdf='Projector test sheet.pdf',pages=['Projector sheet page 1','Projector sheet page 2'];
    const image='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=';
    pages.forEach(title=>fixture.set(title,{title,type:'image/png',text:image}));
    fixture.set(pdf,{title:pdf,type:'application/pdf',text:'JVBERi0xLjQ=',
      'repertoire-work-title':'Projector test','repertoire-pdf-pages':pages.map(t=>'[['+t+']]').join(' ')});
    const result=projector.buildDeck({wiki,title:'Projector test',source:'',fields:{},sourceId:'pdf:'+pdf,timeline,language:'da'});
    assert.equal(result.followable,false);assert.equal(result.slides.length,2);
    assert.deepEqual(Array.from(result.slides,s=>s.imageTitle),pages);
    assert.equal(JSON.stringify(result).includes(image),false,'PDF images must remain references, not duplicate temporary payloads');
    const host=dom.window.document.createElement('div');
    projector.renderSlide(host,result.slides[0],{wiki,language:'da'});
    assert.match(host.querySelector('img')?.src||'',/^data:image\/png;base64,/);
  });
  check('line-level highlighting is explicit and pause output contains no lyric text',()=>{
    const host=dom.window.document.createElement('div'),slide={id:'line-sync',label:'Verse',lines:['First test line.','Second test line.']};
    projector.renderSlide(host,slide,{wiki,activeLine:1,language:'da'});
    const active=host.querySelectorAll('.huwabc-projector-line.is-active');
    assert.equal(active.length,1);assert.equal(active[0].textContent,'Second test line.');
    assert.equal(host.querySelectorAll('.huwabc-projector-word').length,0,'No word timing may be invented from line anchors');
    projector.renderSlide(host,slide,{wiki,pause:true,title:'Projector test',language:'da'});
    assert.match(host.textContent,/pause/i);assert.doesNotMatch(host.textContent,/First test line|Second test line/);
  });
  check('chart rows form complete verses with real line cues and separate performed repeat visits',()=>{
    const overview=load(prefix+'chord-overview.js'),describe=overview.describe;
    const bars=(start,parts)=>parts.map((line,i)=>({number:start+i,annotations:line?[line]:[]}));
    overview.describe=()=>({rows:[
      {name:'Verse',bars:bars(1,['First half.','Second half.'])},
      {name:'Verse',bars:bars(3,['Next line.',''])},
      {name:'Chorus',bars:bars(5,['All together.',''])}
    ]});
    const order=[1,2,3,4,5,6,1,2,3,4],visits={};
    const clock={ok:true,duration:10000,entries:order.map((bar,i)=>({bar,occurrence:visits[bar]=(visits[bar]||0)+1,
      milliseconds:i*1000,endMilliseconds:(i+1)*1000,duration:1000,performedIndex:i,writtenIndex:bar-1}))};
    try{
      const result=projector.buildDeck({wiki,title:'Section test',source:'',fields:{},sourceId:'text',timeline:clock,language:'da'});
      assert.equal(result.followable,true);assert.equal(result.slides.length,3);
      assert.deepEqual(Array.from(result.slides[0].lines),['First half. Second half.','Next line.']);
      assert.deepEqual(Array.from(result.slides[0].lineCues,c=>c.startMilliseconds),[0,2000]);
      assert.equal(result.slides[2].occurrence,2);assert.equal(result.slides[2].startMilliseconds,6000);
      assert.deepEqual(Array.from(result.slides[2].lineCues,c=>c.startMilliseconds),[6000,8000]);
    }finally{overview.describe=describe;}
  });
  console.log(`${checks} projector data checks passed.`);
}finally{dom.window.close();}
