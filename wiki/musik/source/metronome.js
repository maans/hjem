/*\
title: $:/plugins/huwiki/abc/metronome.js
type: application/javascript
module-type: library
\*/
(function(){
'use strict';
var Planner=require('$:/plugins/huwiki/abc/repeat-plan.js');
var EPS=.00002;
function mode(value){return value==='silent'||value==='metronome'?value:'sound';}
// Live arrangements already contain a separately routed metronome stem. Only
// its gain changes: no second scheduler, new AudioContext or song-data edit.
function configuration(config,value){
 config=config||{};value=mode(value);if(value==='sound')return config;
 var next=Object.assign({},config,{melodyVolume:0,bassVolume:0,chordVolume:0,drumVolume:0,droneVolume:0,droneEnabled:false});
 if(value==='silent')next.metronomeVolume=0;
 else{
  next.metronome=true;
  next.backingModes=Object.assign({},config.backingModes,{bass:'mute',chords:'mute',drums:'mute',drone:'mute',metronome:'solo'});
 }
 return next;
}
function meter(value){
 if(!value)return null;
 if(value.type==='common_time')value={value:[{num:'4',den:'4'}]};
 if(value.type==='cut_time')value={value:[{num:'2',den:'2'}]};
 if(!Array.isArray(value.value)||!value.value.length)return null;
 var den=null,parts=[],explicit=value.value.length>1;
 for(var i=0;i<value.value.length;i++){
  var item=value.value[i],text=String(item.num||''),d=Number(item.den);
  if(!/^\d+(?:\+\d+)*$/.test(text)||![1,2,4,8,16,32].includes(d)||den!==null&&den!==d)return null;
  den=d;if(text.indexOf('+')>=0)explicit=true;
  parts=parts.concat(text.split('+').map(Number));
 }
 var num=parts.reduce(function(a,b){return a+b;},0),groups,unit;
 if(!(num>0&&num<=32)||parts.some(function(n){return n<1;}))return null;
 if(explicit){groups=parts;unit=1/den;}
 else if(den>=8&&num%3===0){groups=Array(num/3).fill(3);unit=1/den;}
 else if(den>=8&&num>4)return {label:num+'/'+den,available:false};
 else{groups=Array(num).fill(2);unit=1/(den*2);}
 var cells=[];
 groups.forEach(function(count,beat){for(var sub=0;sub<count;sub++)cells.push({beat:beat+1,subdivision:sub+1,first:sub===0});});
 return {available:true,label:(explicit?parts.join('+'):num)+'/'+den,num:num,den:den,groups:groups,cells:cells,unit:unit,duration:num/den};
}
function build(ABC,source,timeline){
 var result={ok:false,entries:[]};
 if(!timeline||!timeline.ok||!Array.isArray(timeline.entries))return result;
 var collected,voice;
 try{collected=Planner.collect(ABC.parseOnly(String(source||''))[0]);voice=collected.voices[collected.selected];}catch(ignore){return result;}
 if(!voice||!voice.measures.length)return result;
 result.entries=timeline.entries.map(function(entry){
  var written=voice.measures[entry.writtenIndex],m=written&&meter(written.header&&written.header.meter);
  if(!written||!m||!m.available||!(entry.duration>0)||!(written.duration>0)||written.duration>m.duration+EPS)
   return {available:false,start:entry.milliseconds,end:entry.endMilliseconds,meter:m&&m.label||''};
  // An anacrusis occupies the END of the first written measure. Other short
  // bars retain their explicit beginning and are never stretched to a full bar.
  var offset=entry.writtenIndex===0&&written.duration<m.duration-EPS?m.duration-written.duration:0;
  return {available:true,start:entry.milliseconds,end:entry.endMilliseconds,duration:entry.duration,
   bar:entry.bar,occurrence:entry.occurrence,meter:m.label,groups:m.groups,cells:m.cells,
   musicalDuration:written.duration,nominalDuration:m.duration,offset:offset,pickup:offset>EPS};
 });
 result.ok=result.entries.length>0;return result;
}
function atTime(grid,position,playing){
 if(!grid||!grid.ok||!Number.isFinite(position))return {available:false,playing:!!playing};
 var lo=0,hi=grid.entries.length-1,hit=-1;
 while(lo<=hi){var mid=(lo+hi)>>1;if(grid.entries[mid].start<=position+.001){hit=mid;lo=mid+1;}else hi=mid-1;}
 var entry=grid.entries[hit];
 if(!entry||!entry.available)return {available:false,meter:entry&&entry.meter||'',playing:!!playing};
 var fraction=Math.max(0,Math.min(1,(position-entry.start)/entry.duration));
 var progress=Math.max(0,Math.min(1,(entry.offset+entry.musicalDuration*fraction)/entry.nominalDuration));
 var active=Math.min(entry.cells.length-1,Math.floor(progress*entry.cells.length+EPS)),cell=entry.cells[active];
 return {available:true,meter:entry.meter,groups:entry.groups,cells:entry.cells,active:active,progress:progress,
  beat:cell.beat,subdivision:cell.subdivision,pickup:entry.pickup,playing:!!playing,bar:entry.bar,occurrence:entry.occurrence};
}
exports.mode=mode;exports.configuration=configuration;exports.meter=meter;exports.build=build;exports.atTime=atTime;
})();
