/* Canonical-song presentation and repertoire refresh regression checks. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {JSDOM}=require(process.env.JSDOM_MODULE||'jsdom');
const root=path.resolve(__dirname,'..'),source=path.join(root,'wiki/musik/source');
const dom=new JSDOM('<!doctype html><html><body></body></html>',{url:'https://example.invalid/wiki/'});
function Tiddler(...values){this.fields=Object.assign({},...values.filter(Boolean).map(value=>value.fields||value));}
const records=new Map();
const wiki={allTitles:()=>Array.from(records.keys()),getTiddler:title=>records.get(title),tiddlerExists:title=>records.has(title),
 getTiddlerText:(title,fallback='')=>records.get(title)?.fields.text??fallback,
 getTiddlerList:title=>records.get(title)?.fields.list||[],getCreationFields:()=>({}),
 addTiddler:t=>records.set(t.fields.title,t)};
function add(fields){wiki.addTiddler(new Tiddler(fields));}
const tw={Tiddler,utils:{stringifyList:list=>list}};
const cache=new Map();
function load(title){
 if(cache.has(title))return cache.get(title);
 if(title==='$:/core/modules/widgets/widget.js')return {widget:function(){}};
 if(title==='$:/musik/embedded-pdf.js')return {reference:(_wiki,name)=>'data:application/pdf;base64,JVBERg==#huwiki-embedded-pdf='+encodeURIComponent(name)};
 const names={
  '$:/plugins/huwiki/repertoire/model.js':'repertoire-model.js',
  '$:/plugins/huwiki/repertoire/book-widget.js':'repertoire-book-widget.js',
  '$:/plugins/huwiki/abc/song-views.js':'song-views.js',
  '$:/plugins/huwiki/abc/projector-sources.js':'projector-sources.js'
 };
 if(!names[title])return {};
 const module={exports:{}};cache.set(title,module.exports);
 vm.runInNewContext(fs.readFileSync(path.join(source,names[title]),'utf8'),{module,exports:module.exports,require:load,$tw:tw,
  URL,Map,Set,WeakMap,console,document:dom.window.document,window:dom.window},{filename:title});
 cache.set(title,module.exports);return module.exports;
}
const model=load('$:/plugins/huwiki/repertoire/model.js'),Book=load('$:/plugins/huwiki/repertoire/book-widget.js')['huwiki-repertoire-book'];
const plain=value=>JSON.parse(JSON.stringify(value));
const abc='X:1\nT:Canonical test\nM:4/4\nL:1/4\nQ:1/4=100\nK:C\nC4 | D4 |]';
add({title:'One song','repertoire-kind':'piece','abc-source':abc,'repertoire-song-views':JSON.stringify([
 {id:'lyrics',kind:'lyrics',label:'Text'}, {id:'chords',kind:'chords',label:'Chart'},
 {id:'pdf-original',kind:'pdf',label:'Score PDF',source:'Score asset'}
])});
add({title:'Score asset',type:'application/pdf',text:'JVBERg==','repertoire-work-title':'One song'});
add({title:'Item','repertoire-kind':'orchestra-item','music-title':'One song'});
add({title:'Set','repertoire-kind':'setlist',list:['Item'],'repertoire-overrides':JSON.stringify({Item:{tempo:'96',cues:'Keep the last chord'}})});
let checks=0;
function check(name,run){run();checks++;console.log('PASS:',name);}
try{
 check('one canonical song exposes three view choices without extra repertoire songs',()=>{
  const views=model.availableViews(wiki,'One song');
  assert.deepEqual(plain(views.map(view=>view.role)),['lyrics','chords','pdf-original']);
  assert(views.every(view=>view.sourceTitle==='One song'));
  assert.equal(views[2].format,'pdf');assert.equal(views[2].songKind,'pdf');
  assert.deepEqual(plain(model.songs(wiki).map(t=>t.fields.title)),['One song']);
 });
 check('named PDF ids retain PDF format and unrelated set agreements',()=>{
  model.setPresentation(wiki,'Set','Item','pdf-original');
  const stored=JSON.parse(wiki.getTiddler('Set').fields['repertoire-overrides']).Item;
  assert.deepEqual(stored,{tempo:'96',cues:'Keep the last chord',sourceRole:'pdf-original',sheetFormat:'pdf'});
  assert.equal(model.presentation(wiki,'Set','Item').role,'pdf-original');
  assert.equal(wiki.getTiddler('One song').fields['abc-source'],abc);
  assert.deepEqual(wiki.getTiddler('Set').fields.list,['Item']);
 });
 check('legacy ABC plus PDF keeps its existing repertoire roles',()=>{
  add({title:'Legacy song','repertoire-kind':'piece','abc-source':abc,'repertoire-sheet-format':'chords','repertoire-pdf':'Legacy PDF'});
  add({title:'Legacy PDF',type:'application/pdf',text:'JVBERg==','repertoire-work-title':'Legacy song'});
  assert.deepEqual(plain(model.availableViews(wiki,'Legacy song').map(view=>view.role)),['chord-stabs','pdf']);
  assert.deepEqual(plain(load('$:/plugins/huwiki/abc/song-views.js').choices(wiki,wiki.getTiddler('Legacy song').fields).map(view=>view.kind)),['chords','pdf']);
 });
 check('a legacy PDF-only song keeps its own key and tempo without an ABC fallback',()=>{
  add({title:'PDF only',type:'application/pdf',text:'JVBERg==','repertoire-key':'D','repertoire-tempo':'90'});
  const details=model.effective(wiki,'','PDF only');assert.equal(details.key,'D');assert.equal(details.tempo,'90');
 });
 check('linked ABC and PDF share one arrangement without inheriting the song clock or recording text',()=>{
  const views=load('$:/plugins/huwiki/abc/song-views.js');
  const melody='X:1\nT:Original synthetic melody\nM:12/8\nL:1/8\nQ:3/8=66\nK:C\nC3 E3 G3 c3 |]\nw: One two three four\n';
  add({title:'Arranged song','repertoire-kind':'piece','abc-source':abc,'abc-key':'G','repertoire-tempo':'1/4=50','repertoire-audio-lyrics':'["Old text"]',
   'repertoire-song-views':JSON.stringify([{id:'chart',kind:'chords'},{id:'melody',kind:'notation',abcSource:'Arrangement'},{id:'melody-pdf',kind:'pdf',source:'Melody PDF',abcSource:'Arrangement',key:'D'},{id:'missing',kind:'notation',abcSource:'Missing arrangement'}])});
  add({title:'Arrangement',type:'text/vnd.abc',text:melody,'repertoire-work-title':'Arranged song','repertoire-kind':'arrangement','abc-key':'C','abc-playback-transpose':'2','repertoire-capo':'2'});
  add({title:'Melody PDF',type:'application/pdf',text:'JVBERg==','repertoire-work-title':'Arranged song'});
  const choices=views.choices(wiki,wiki.getTiddler('Arranged song').fields),notation=views.resolve(wiki,wiki.getTiddler('Arranged song').fields,choices[1]),pdf=views.resolve(wiki,wiki.getTiddler('Arranged song').fields,choices[2]);
  assert.equal(notation.signature,pdf.signature);assert.equal(notation.source,melody);assert.equal(notation.fields['repertoire-audio-lyrics'],undefined);assert.equal(notation.fields['repertoire-tempo'],undefined);
  assert.equal(model.availableViews(wiki,'Arranged song')[1].sourceTitle,'Arrangement');assert.equal(model.availableViews(wiki,'Arranged song')[2].abcSourceTitle,'Arrangement');
  assert.equal(model.songs(wiki).filter(t=>t.fields.title==='Arrangement').length,0);
  const selected=model.availableViews(wiki,'Arranged song')[1];
  assert.equal(model.effective(wiki,'','Arranged song',selected).tempo,'3/8=66');assert.equal(model.effective(wiki,'','Arranged song',selected).key,'C');
 });
 check('an unavailable explicit arrangement never falls back to the canonical ABC',()=>{
  const views=load('$:/plugins/huwiki/abc/song-views.js'),fields=wiki.getTiddler('Arranged song').fields,selected=views.choices(wiki,fields).find(v=>v.id==='missing');
  const resolved=views.resolve(wiki,fields,selected);
  assert.equal(resolved.source,'');assert.equal(resolved.sourceTitle,'Missing arrangement');assert(resolved.error);
  const view=model.availableViews(wiki,'Arranged song').find(v=>v.role==='missing');assert.equal(view.playable,false);assert.equal(view.sourceTitle,'Missing arrangement');
 });
 let book,draws=0,modeChanges=0,current='pdf-original';
 check('Book view selection uses the same mounted song player',()=>{
  const host=dom.window.document.createElement('section');
  host.innerHTML='<select class="huwrep-book-source"><option value=""></option><option value="lyrics"></option><option value="chords"></option><option value="pdf-original"></option></select><span class="huwrep-book-source-caption"></span>';
  dom.window.document.body.appendChild(host);
  const player={controller:{position:12500,audioMode:'metronome'},setSongView(id){current=id;modeChanges++;return true;}};
  book=Object.create(Book.prototype);Object.assign(book,{wiki,host,document:dom.window.document,setlistTitle:'Set',activeItem:'Item',pieceTitle:'',
   _songPlayer:player,_songSession:{title:'One song',view:current,choices:load('$:/plugins/huwiki/abc/song-views.js').choices(wiki,wiki.getTiddler('One song').fields)},
   draw(){draws++;},updateMode(){},_score:{title:'One song',refresh(){return false;}}});
  book._notationSignature=JSON.stringify(model.availableViews(wiki,'One song').map(v=>[v.role,v.label,v.sourceTitle,v.pdf,v.video||null]));
  book.changeItemView('lyrics');
  assert.equal(current,'lyrics');assert.equal(book._songPlayer,player);
  assert.equal(player.controller.position,12500);assert.equal(player.controller.audioMode,'metronome');assert.equal(draws,0);
 });
 check('own persisted view refresh does not destroy or remount the Book',()=>{
  const result=book.refresh({Set:{modified:true}});
  assert.equal(result,false);assert.equal(draws,0);assert.equal(modeChanges,1);
  book.changeItemView('pdf-original');book.refresh({Set:{modified:true}});
  assert.equal(current,'pdf-original');assert.equal(draws,0);assert.equal(modeChanges,2);
 });
 check('collection preferences accept named view ids present in its songs',()=>{
  model.setPresentation(wiki,'Set',null,'pdf-original');
  assert.equal(wiki.getTiddler('Set').fields['repertoire-source-role'],'pdf-original');
  assert.equal(wiki.getTiddler('Set').fields['repertoire-sheet-format'],'pdf');
  assert.throws(()=>model.setPresentation(wiki,'Set',null,'does-not-exist'),/Ukendt/);
 });
 console.log('Passed '+checks+' canonical song / repertoire checks.');
}finally{dom.window.close();}
