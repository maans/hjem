/*\
title: $:/plugins/huwiki/abc/performance-timeline.js
type: application/javascript
module-type: library
\*/
(function(){
'use strict';
var Planner=require('$:/plugins/huwiki/abc/repeat-plan.js');
var ChordChart=require('$:/plugins/huwiki/abc/chord-chart.js');
var EPS=0.00002;

// Read the transport's already prepared clock. Never call setTiming here: a
// second timing calculation can replace the clock while audio is playing.
// Rebuild after onReady (including setWarp), using the SAME audioVisual.
// Written indices are zero-based; bar and occurrence are one-based. Only
// milliseconds/endMilliseconds are seek coordinates. A sourceChar identifies
// notation and deliberately cannot identify a repeated performance visit.
function build(ABC,source,tune,config){
 var result={ok:false,error:'',warnings:[],duration:0,entries:[],sections:[],written:[],timingEvents:[]};
 function fail(message){result.error=message;result.warnings.push(message);result.entries=[];result.sections=[];return result;}
 source=String(source||'').replace(/\r\n?/g,'\n');config=config||{};
 if(!ABC||typeof ABC.parseOnly!=='function')return fail('ABC-parseren er ikke klar.');
 var parsed,collected,plan,chart;
 try{
  parsed=ABC.parseOnly(source)[0];
  if(!parsed)return fail('Der er ingen ABC-melodi at lave en tidslinje for.');
  collected=Planner.collect(parsed);plan=Planner.build(ABC,source,config.repeatCounts);
  chart=ChordChart.extract(ABC,source);
 }catch(error){return fail('Sangformen kunne ikke læses: '+(error.message||String(error)));}
 var voice=collected.voices[collected.selected];
 if(!voice||!voice.measures.length)return fail('Sangen har ingen tidsbestemte takter.');
 result.warnings=(plan.warnings||[]).slice();
 // A body P: label is supported. A header P: traversal and navigation signs
 // need an explicit playback implementation before we can promise its form.
 if(parsed.metaText&&parsed.metaText.partOrder)return fail('P:-spillerækkefølgen kræver en eksplicit afspilningsplan.');
 var unsupported=false;
 collected.voices.forEach(function(v){v.measures.forEach(function(m){m.events.forEach(function(e){
  (e.decoration||[]).forEach(function(d){if(/^(?:dacapo|dalsegno|d\.\s*c\.?|d\.\s*s\.?|segno|coda|fine|tocoda)/i.test(String(d)))unsupported=true;});
 });});v.annotations.forEach(function(a){
  // Body P: text names a section; e.g. "To Coda – basopgang" can name an
  // explicitly written passage and does not instruct the player to jump.
  if(!a.part&&/^(?:D\.?\s*[CS]\.?\s*(?:$|al\b)|da\s+capo\b|dal\s+segno\b|to\s+coda\b)/i.test(a.name.trim()))unsupported=true;
 });});
 if(unsupported)return fail('D.C., D.S. eller coda/fine kræver en eksplicit afspilningsplan.');
 var sourceNotes=Object.create(null),parts=Object.create(null),chordsByBar=[];
 result.written=voice.measures.map(function(m,i){return {
  writtenIndex:i,bar:i+1,musicalTime:m.start,musicalDuration:m.duration,
  sourceChar:m.sourceStart,section:'',sectionKey:'start',sectionStart:0,chords:[]
 };});
 function writtenAt(time){
  var lo=0,hi=result.written.length-1,hit=-1;
  while(lo<=hi){var mid=(lo+hi)>>1;if(result.written[mid].musicalTime<=time+EPS){hit=mid;lo=mid+1;}else hi=mid-1;}
  var item=result.written[hit];
  return item&&time<item.musicalTime+item.musicalDuration-EPS?item:null;
 }
 var conflict='';
 collected.voices.forEach(function(v){
  var factor=1;
  v.measures.forEach(function(m){
   var time=m.start;
   m.events.forEach(function(e){
    if(e.el_type==='part'&&time>m.start+EPS)conflict='Et afsnitsnavn begynder inde i en takt; det kræver et særskilt springanker.';
    if(e.el_type!=='note')return;
    if(e.startTriplet)factor=Number(e.tripletMultiplier)||1;
    var written=writtenAt(time);
    if(written&&Number.isFinite(e.startChar))sourceNotes[String(e.startChar)]={
     writtenIndex:written.writtenIndex,offset:time-written.musicalTime,sourceChar:e.startChar
    };
    time+=Math.max(0,Number(e.duration)||0)*factor;if(e.endTriplet)factor=1;
   });
  });
  v.annotations.forEach(function(a){
   if(!a.part||!v.measures[a.bar])return;
   var written=writtenAt(v.measures[a.bar].start),name=String(a.name||'').trim();
   if(!written||!name)return;
   var previous=parts[written.writtenIndex];
   if(previous&&previous!==name)conflict='Flere afsnitsnavne angiver samme takt '+written.bar+'.';
   parts[written.writtenIndex]=name;
  });
 });
 if(conflict)return fail(conflict);
 var section='',sectionStart=0;
 result.written.forEach(function(w){
  if(Object.prototype.hasOwnProperty.call(parts,w.writtenIndex)){section=parts[w.writtenIndex];sectionStart=w.writtenIndex;}
  w.section=section;w.sectionStart=sectionStart;w.sectionKey='part-'+sectionStart;
 });
 (chart.chords||[]).forEach(function(c){
  var note=sourceNotes[String(c.startChar)];
  if(!note){conflict='En akkord kunne ikke forbindes med den skrevne takt.';return;}
  var w=result.written[note.writtenIndex],ref={
   name:c.name,chartIndex:c.index,sourceChar:c.startChar,startChar:c.startChar,
   writtenIndex:w.writtenIndex,bar:w.bar,offset:note.offset,musicalTime:c.time
  };
  w.chords.push(ref);(chordsByBar[w.writtenIndex]||(chordsByBar[w.writtenIndex]=[])).push(ref);
 });
 if(conflict)return fail(conflict);
 var timings=tune&&tune.noteTimings;
 if(!Array.isArray(timings)||!timings.length)return fail('Tidslinjen bliver klar, når afspilleren har klargjort sangen.');
 var end=timings.filter(function(e){return e&&e.type==='end'&&Number.isFinite(e.milliseconds);}).pop();
 if(!end||!(end.milliseconds>0))return fail('Afspilleren har endnu ikke en sikker sluttid.');
 result.duration=end.milliseconds;
 var events=timings.filter(function(e){return e&&e.type==='event'&&Number.isFinite(e.milliseconds);});
 result.timingEvents=events;
 if(!events.length)return fail('Afspilleren har ingen taktankre.');
 var visits=Object.create(null),current=null,previousTime=-Infinity;
 function eventNotes(event){
  var chars=(event.startCharArray||[]).slice();
  if(Number.isFinite(event.startChar)&&chars.indexOf(event.startChar)<0)chars.push(event.startChar);
  return chars.map(function(c){return sourceNotes[String(c)];}).filter(Boolean);
 }
 for(var ei=0;ei<events.length;ei++){
  var event=events[ei],ms=event.milliseconds,notes=eventNotes(event);
  if(ms<0||ms<previousTime||ms>=result.duration)return fail('Afspillerens tidsangivelser er ikke i gyldig rækkefølge.');
  previousTime=ms;
  if(!notes.length)return fail('Et afspilningsanker kunne ikke forbindes med ABC-kilden. Klargør sangen igen.');
  var indexes=Array.from(new Set(notes.map(function(n){return n.writtenIndex;})));
  if(indexes.length!==1)return fail('Samtidige stemmer angiver forskellige skrevne takter.');
  var wi=indexes[0],atStart=notes.some(function(n){return Math.abs(n.offset)<EPS;});
  if(atStart&&(!current||ms>current.milliseconds)){
   var w=result.written[wi],occurrence=(visits[wi]||0)+1;visits[wi]=occurrence;
   current={
    id:'bar-'+wi+'-visit-'+occurrence,performedIndex:result.entries.length,
    writtenIndex:wi,bar:wi+1,occurrence:occurrence,section:w.section,sectionKey:w.sectionKey,
    sectionStart:w.sectionStart,milliseconds:ms,time:ms,endMilliseconds:0,duration:0,
    sourceChar:notes.find(function(n){return Math.abs(n.offset)<EPS;}).sourceChar,
    chords:[],event:event,timingEvents:[]
   };
   result.entries.push(current);
  }
  if(!current||current.writtenIndex!==wi)return fail('En takt mangler et præcist startanker i afspillerens tidslinje.');
  current.timingEvents.push(event);
 }
 // A guessed written-to-performed traversal is never used for seeking. Check
 // the parser's expected form against the native source-tagged occurrences.
 var order=result.entries.map(function(entry){return entry.writtenIndex;});
 if(order.length!==plan.order.length||order.some(function(w,i){return w!==plan.order[i];}))
  return fail('Afspillerens rækkefølge passer ikke til sangens gentagelser. Klargør sangen med de valgte gentagelser.');
 var active=tune._huwabcRepeatPlayback&&tune._huwabcRepeatPlayback.plan;
 if(active&&(active.order.length!==order.length||active.order.some(function(w,i){return w!==order[i];})))
  return fail('Den aktive gentagelsesplan passer ikke til afspillerens tidslinje.');
 var held=[];
 result.entries.forEach(function(entry,i){
  entry.endMilliseconds=i+1<result.entries.length?result.entries[i+1].milliseconds:result.duration;
  entry.end=entry.endMilliseconds;entry.duration=entry.endMilliseconds-entry.milliseconds;
  var explicit=[];
  (chordsByBar[entry.writtenIndex]||[]).forEach(function(ref){
   var onset=entry.timingEvents.find(function(ev){return ev.startChar===ref.sourceChar||(ev.startCharArray||[]).indexOf(ref.sourceChar)>=0;});
   var when=onset?onset.milliseconds:Math.abs(ref.offset)<EPS?entry.milliseconds:null;
   if(when===null){result.warnings.push('Akkorden '+ref.name+' i takt '+entry.bar+' mangler et præcist springanker.');return;}
   explicit.push(Object.assign({},ref,{milliseconds:when,time:when,inherited:false,performedIndex:i,occurrence:entry.occurrence}));
  });
  explicit.sort(function(a,b){return a.milliseconds-b.milliseconds||a.chartIndex-b.chartIndex;});
  if(i&&entry.writtenIndex!==result.entries[i-1].writtenIndex+1&&(!explicit.length||explicit[0].milliseconds>entry.milliseconds)){
   // At a backward/volta jump an unannotated chord may depend on the audio
   // arrangement. Do not silently carry a harmony across that discontinuity.
   if(held.length)result.warnings.push('Takt '+entry.bar+', '+entry.occurrence+'. gang: akkord ved springet er ikke angivet.');
   held=[];
  }
  if(!explicit.length||explicit[0].milliseconds>entry.milliseconds){
   entry.chords=held.map(function(ref){return Object.assign({},ref,{
    sourceBar:ref.sourceBar||ref.bar,bar:entry.bar,writtenIndex:entry.writtenIndex,
    milliseconds:entry.milliseconds,time:entry.milliseconds,inherited:true,
    performedIndex:i,occurrence:entry.occurrence
   });});
  }
  entry.chords=entry.chords.concat(explicit);
  if(explicit.length){var last=explicit[explicit.length-1].milliseconds;held=explicit.filter(function(c){return c.milliseconds===last;});}
 });
 var segment=null,sectionVisits=Object.create(null);
 result.entries.forEach(function(entry,i){
  var prev=result.entries[i-1];
  if(!segment||segment.key!==entry.sectionKey||prev&&entry.writtenIndex<=prev.writtenIndex){
   var count=(sectionVisits[entry.sectionKey]||0)+1;sectionVisits[entry.sectionKey]=count;
   segment={key:entry.sectionKey,label:entry.section,occurrence:count,index:result.sections.length,
    performedIndex:i,startIndex:i,endIndex:i,bar:entry.bar,writtenIndex:entry.writtenIndex,
    partial:entry.writtenIndex!==entry.sectionStart,milliseconds:entry.milliseconds,time:entry.milliseconds,endMilliseconds:entry.endMilliseconds};
   result.sections.push(segment);
  }
  segment.endIndex=i;segment.endMilliseconds=entry.endMilliseconds;segment.duration=segment.endMilliseconds-segment.milliseconds;
  entry.sectionIndex=segment.index;entry.sectionOccurrence=segment.occurrence;
 });
 result.ok=true;return result;
}
function indexAt(model,milliseconds){
 if(!model||!model.ok||!Number.isFinite(milliseconds)||!model.entries.length)return -1;
 var lo=0,hi=model.entries.length-1,hit=-1;
 while(lo<=hi){var mid=(lo+hi)>>1;if(model.entries[mid].milliseconds<=milliseconds){hit=mid;lo=mid+1;}else hi=mid-1;}
 return hit;
}
function atTime(model,milliseconds){var i=indexAt(model,milliseconds);return i<0?null:model.entries[i];}
exports.build=build;exports.indexAt=indexAt;exports.atTime=atTime;
})();
