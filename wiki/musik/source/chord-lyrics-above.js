/*\
title: $:/plugins/huwiki/abc/chord-overview.js
type: application/javascript
module-type: library
\*/
(function(){
'use strict';
var ChordChart=require('$:/plugins/huwiki/abc/chord-chart.js');
var Recording=require('$:/plugins/huwiki/abc/mini-recording.js');
function readArray(value){
 try{var arr=JSON.parse(String(value||'[]'));return Array.isArray(arr)?arr:[];}catch(ignore){return [];}
}
function transcript(fields){
 fields=fields||{};
 var recording=readArray(fields['repertoire-audio-lyrics']).map(function(item){
  return {start:Number(item.start),end:Number(item.end),text:String(item.text||'').trim()};
 }).filter(function(x){return Number.isFinite(x.start)&&x.start>=0&&Number.isFinite(x.end)&&x.end>x.start&&x.text;})
 .sort(function(a,b){return a.start-b.start;});
 if(recording.length)return recording;
 // An unfinished cover without timestamps can still have readable lyrics.
 // Synthetic ordering indexes are NOT song timings and create no beat markers.
 return readArray(fields['repertoire-lyrics-draft']).map(function(item,index){
  return {start:index,end:index+1,text:String(typeof item==='string'?item:item&&item.text||'').trim()};
 }).filter(function(item){return !!item.text;});
}
function transcription(fields,measures){
 var rows=transcript(fields),marks=Recording.cues(fields&&fields['repertoire-audio-sync']),order=readArray(fields&&fields['repertoire-audio-order']);
 var groups=Recording.takes?Recording.takes(fields&&fields['repertoire-audio-takes']):[];
 var byMeasure={},unplaced=[];
 rows.forEach(function(line){
  var takeIndex=groups.length&&Recording.takeIndexAtTime?Recording.takeIndexAtTime(groups,line.start):-1;
  if(groups.length&&takeIndex<0){unplaced.push(line);return;}
  // Two complete recordings share the written chart but never share clock
  // anchors across the silent break.
  var within=groups.length?marks.filter(function(mark){
   var selected=groups[takeIndex];
   return mark.take!==undefined?Number(mark.take)===selected.id:
      mark.time>=selected.start&&mark.time<selected.end;
  }):marks;
  var bar=within.length>=2?Recording.measureAtTime(within,line.start,order):null;
  if(!bar||bar>measures.length){unplaced.push(line);return;}
  if(!byMeasure[bar])byMeasure[bar]=[];
  // Keep different verses and repeated passes; avoid duplicate ASR phrases.
  if(byMeasure[bar].indexOf(line.text)<0)byMeasure[bar].push(line.text);
 });
 return {byMeasure:byMeasure,unplaced:unplaced,hasSync:marks.length>=2,
  lines:rows,wordAnchors:Recording.downbeatWordAnchors?
   Recording.downbeatWordAnchors(marks,rows):[]};
}

// A full-song overview for chord-only tunes. The original ABCJS score and its
// event timing stay mounted; only their screen presentation is replaced.
function scanWrittenStructure(source){
 var parts=[],bars={},count=0,inside=false;
 function bar(n){return bars[n]||(bars[n]={number:n,startRepeat:false,endRepeat:false,double:false,ending:''});}
 String(source||'').split(/\r?\n/).forEach(function(raw){
  var line=raw.replace(/%.*$/,'').replace(/"[^"]*"/g,'');
  if(/^\s*K:/.test(line)){inside=true;return;}
  if(!inside||!line.trim())return;
  var part=/^\s*P:\s*(.+?)\s*$/.exec(line);
  if(part){parts.push({name:part[1],start:count+1});return;}
  if(/^\s*[A-Za-z]:/.test(line))return;
  var volta=/^\s*\[(\d+(?:\s*,\s*\d+)*)/.exec(line);
  if(volta)bar(count+1).ending=volta[1];
  var matches=line.match(/\|:|:\||\|\]|\|\||\|/g)||[];
  matches.forEach(function(token){
   if(token==='|:')bar(count+1).startRepeat=true;
   else {
    count++;
    var meta=bar(count);
    if(token===':|')meta.endRepeat=true;
    if(token==='||'||token==='|]')meta.double=true;
   }
  });
 });
 return {parts:parts,bars:bars,written:count};
}
// This MusicWiki-only option keeps a chord sheet's text in the ABC itself.
// Positioned annotations are prose, not chord names or an invented melody.
// Count written bars exactly as chord-chart.js does, including silent bars.
function writtenLyrics(ABC,source){
 var tune,tracks={};
 try{tune=ABC.parseOnly(String(source||''))[0];}catch(ignore){return {byMeasure:{},segments:{},pulses:{}};}
 function pulseCount(meter){
  if(!meter)return 0;
  if(meter.type==='common_time')return 4;
  if(meter.type==='cut_time')return 2;
  var values=meter.value;
  if(!Array.isArray(values)||!values.length)return 0;
  var count=values.reduce(function(sum,item){
   var n=String(item.num||'').split('+').reduce(function(total,part){return total+(Number(part)||0);},0);
   return sum+(Number(item.den)===8&&n>=6&&n%3===0?n/3:n);
  },0);
  return Number.isInteger(count)&&count>0&&count<=12?count:0;
 }
 (tune&&tune.lines||[]).forEach(function(line){
  (line.staff||[]).forEach(function(staff,si){
   (staff.voices||[]).forEach(function(events,vi){
    var key=si+':'+vi,track=tracks[key]||(tracks[key]={measure:1,hasNotes:false,
     count:4,chords:0,annotations:0,byMeasure:{},segments:{},pulses:{}});
    track.count=pulseCount(staff.meter)||track.count;
    (events||[]).forEach(function(event){
     if(event.el_type==='meter'){track.count=pulseCount(event)||track.count;return;}
     if(event.el_type==='bar'){
      if(track.hasNotes){track.measure++;track.hasNotes=false;}
      return;
     }
     if(event.el_type!=='note')return;
     if(!track.hasNotes)track.pulses[track.measure]=track.count;
     var before=[],words=[],names=[];
     (event.chord||[]).forEach(function(item){
      if(!item||!item.name)return;
      if(!item.position||item.position==='default'){
       track.chords++;names.push(String(item.name));return;
      }
      if(item.position!=='above'&&item.position!=='left')return;
      var phrase=String(item.name).trim();if(!phrase)return;
      (item.position==='left'?before:words).push(phrase);
      track.annotations++;
     });
     var phrase=before.concat(words).join(' ');
     if(phrase)(track.byMeasure[track.measure]||(track.byMeasure[track.measure]=[])).push(phrase);
     if(phrase||names.length)(track.segments[track.measure]||(track.segments[track.measure]=[]))
      .push({before:before.join(' '),text:words.join(' '),names:names,startChar:event.startChar});
     track.hasNotes=true;
    });
   });
  });
 });
 // A chord-only song has one voice. If a reader later adds other voices,
 // use its main text-bearing voice without duplicating text from every staff.
 var voices=Object.keys(tracks).map(function(key){return tracks[key];});
 voices.sort(function(a,b){return b.annotations-a.annotations||b.chords-a.chords;});
 var selected=voices[0];
 return selected?{byMeasure:selected.byMeasure,segments:selected.segments,pulses:selected.pulses}:{byMeasure:{},segments:{},pulses:{}};
}
function describe(ABC,source,barsPerLine,fields){
 var chart=ChordChart.extract(ABC,source),perLine=Math.max(1,Math.min(8,Number(barsPerLine)||4));
 var lyrics=transcription(fields,chart.measures||[]),structure=scanWrittenStructure(source);
 var mode=fields&&fields['abc-chord-lyrics'];
 var annotations=mode==='above'||mode==='chords-above'?writtenLyrics(ABC,source):null;
 var rows=[],measures=chart.measures||[],parts=structure.parts;
 for(var i=0;i<measures.length;){
  var first=measures[i].number,part=null,nextPart=Infinity;
  for(var k=0;k<parts.length;k++){
   if(parts[k].start<=first)part=parts[k];
   else {nextPart=parts[k].start;break;}
  }
  var rowBars=[],limit=Math.min(measures.length,i+perLine);
  for(var j=i;j<limit&&measures[j].number<nextPart;j++){
   var m=measures[j],bar=structure.bars[m.number]||{};
   rowBars.push({number:m.number,ending:bar.ending||'',double:!!bar.double,
    startRepeat:!!bar.startRepeat,endRepeat:!!bar.endRepeat,
    lyrics:(lyrics.byMeasure[m.number]||[]).slice(0,4),
    chords:(m.chords||[]).map(function(c){
     return {name:c.name,index:c.index,startChar:c.startChar};
    })});
   if(annotations){
    rowBars[rowBars.length-1].annotations=(annotations.byMeasure[m.number]||[]).slice();
    rowBars[rowBars.length-1].segments=(annotations.segments[m.number]||[]).slice();
    rowBars[rowBars.length-1].pulses=annotations.pulses[m.number]||4;
   }
  }
  if(!rowBars.length){i++;continue;}
  var name=part&&part.name||String(rows.length+1),last=rowBars[rowBars.length-1];
  rows.push({name:name,startRepeat:!!rowBars[0].startRepeat,endRepeat:!!last.endRepeat,
   doubleTime:!!(fields&&fields['abc-double-time-section']===name),
   bars:rowBars});
  i+=rowBars.length;
 }
 var model={chart:chart,rows:rows,transcription:lyrics,structure:structure};
 if(annotations){model.annotationMode=mode;model.lyricsAbove=mode==='above';model.chordsAbove=mode==='chords-above';}
 return model;
}
var autoScrollDocuments=new WeakMap();
// Text scrolling is independent of audio, chord following and saved wiki data.
function mountAutoScroll(paper,singer,options){
 options=options||{};
 var doc=paper.ownerDocument,win=doc&&doc.defaultView;
 if(!doc||!win)return null;
 var language=options.language;
 if(!language&&typeof $tw!=='undefined'&&$tw.wiki)language=$tw.wiki.getTiddlerText('$:/language');
 var english=/^(?:en(?:-|$)|\$:\/languages\/en(?:-|$))/i.test(String(language||''));
 var shared=autoScrollDocuments.get(doc);
 if(!shared){shared={active:null,owner:null};autoScrollDocuments.set(doc,shared);}
 function node(tag,cls,text){var n=doc.createElement(tag);n.className=cls;if(text!==undefined)n.textContent=text;return n;}
 var bar=node('div','huwabc-autoscroll'),space=node('div','huwabc-autoscroll-space');
 bar.setAttribute('role','group');bar.setAttribute('aria-label',english?'Automatic text scrolling':'Automatisk rulning af sangtekst');
 space.setAttribute('aria-hidden','true');
 var toggle=node('button','huwabc-autoscroll-toggle','Autoscroll');toggle.type='button';toggle.setAttribute('data-action','toggle');
 var label=node('label','huwabc-autoscroll-speed');label.appendChild(node('span','',english?'Speed':'Hastighed'));
 var slider=node('input','huwabc-autoscroll-range');slider.type='range';slider.min='1';slider.max='10';slider.step='1';
 slider.setAttribute('aria-label',english?'Scrolling speed':'Hastighed');
 var output=node('output','huwabc-autoscroll-value');output.setAttribute('aria-hidden','true');
 label.appendChild(slider);label.appendChild(output);
 var top=node('button','huwabc-autoscroll-top',english?'To start':'Til start');top.type='button';top.setAttribute('data-action','top');
 bar.appendChild(toggle);bar.appendChild(label);bar.appendChild(top);
 var running=false,visible=true,destroyed=false,connectedOnce=false,engaged=false,floating=false;
 var speed=2,target=null,frameId=null,lastTime=null,fraction=0,expectedTop=0,restoreBehavior=null,observer=null;
 function connected(n){return n.isConnected!==undefined?n.isConnected:!!(doc.documentElement&&doc.documentElement.contains(n));}
 function mountControls(){
  if(destroyed)return;
  if(!bar.parentNode&&paper.parentNode){paper.parentNode.insertBefore(space,paper);paper.parentNode.insertBefore(bar,paper);}
  if(connected(paper)&&connected(singer)&&connected(bar))connectedOnce=true;
 }
 function available(){
  if(destroyed||!visible||doc.hidden||!connected(paper)||!connected(singer)||!connected(bar))return false;
  if(singer.closest&&singer.closest('[hidden]'))return false;
  var style=win.getComputedStyle(singer),rect=singer.getBoundingClientRect();
  return style.display!=='none'&&style.visibility!=='hidden'&&rect.bottom>rect.top;
 }
 function scrollElement(){
  var fallback=doc.scrollingElement||doc.documentElement||doc.body;
  for(var n=singer.parentElement;n&&n!==fallback;n=n.parentElement){
   var style=win.getComputedStyle(n);
   if(/^(auto|scroll|overlay)$/.test(style.overflowY||style.overflow)&&n.scrollHeight>n.clientHeight+1)return n;
  }
  return fallback;
 }
 function position(){return Math.max(0,Number(target&&target.scrollTop)||0);}
 function viewport(){
  var documentTarget=target===(doc.scrollingElement||doc.documentElement||doc.body);
  return {top:documentTarget?0:target.getBoundingClientRect().top+(target.clientTop||0),
   height:documentTarget?(win.innerHeight||doc.documentElement.clientHeight||target.clientHeight):target.clientHeight};
 }
 function limits(){
  var view=viewport(),rect=singer.getBoundingClientRect(),at=position();
  var maximum=Math.max(0,target.scrollHeight-view.height);
  return {start:Math.max(0,Math.min(maximum,at+rect.top-view.top)),
   end:Math.floor(Math.max(0,Math.min(maximum,at+rect.bottom-view.top-view.height+24))),view:view,rect:rect};
 }
 function undock(){
  if(!floating)return;
  floating=false;space.style.height='';bar.classList.remove('huwabc-autoscroll--floating');
  ['top','left','width'].forEach(function(name){bar.style.removeProperty(name);});
 }
 function dockControls(){
  if(!engaged||shared.owner!==api||!available()||!target){undock();return;}
  var bounds=limits(),box=bar.getBoundingClientRect(),height=box.height||box.bottom-box.top||44;
  var anchor=(floating?space:bar).getBoundingClientRect(),offset=Math.max(8,bounds.view.top+8);
  var paperBox=paper.getBoundingClientRect(),windowWidth=win.innerWidth||doc.documentElement.clientWidth;
  // An overflow ancestor can trap CSS sticky even when it does not scroll.
  // Keep the last-used controls reachable, within this song's visible bounds.
  if(anchor.top<offset-1&&bounds.rect.bottom>offset+height+8&&bounds.rect.top<bounds.view.top+bounds.view.height&&paperBox.width>0){
   if(!floating){
    var style=win.getComputedStyle(bar);
    space.style.height=(height+(parseFloat(style.marginTop)||0)+(parseFloat(style.marginBottom)||0))+'px';
    floating=true;bar.classList.add('huwabc-autoscroll--floating');
   }
   var width=Math.min(paperBox.width,Math.max(0,windowWidth-16));
   bar.style.top=offset+'px';bar.style.left=Math.max(8,Math.min(paperBox.left,windowWidth-width-8))+'px';bar.style.width=width+'px';
  }else undock();
 }
 function updateButton(){
  toggle.textContent=running?(english?'Pause':'Pause'):'Autoscroll';
  toggle.setAttribute('aria-pressed',String(running));
  toggle.title=running?(english?'Pause scrolling':'Sæt rulningen på pause'):(english?'Start automatic scrolling':'Start automatisk rulning');
 }
 function pause(){
  running=false;
  if(frameId!==null){win.cancelAnimationFrame(frameId);frameId=null;}
  lastTime=null;fraction=0;
  if(restoreBehavior){restoreBehavior();restoreBehavior=null;}
  if(shared.active===api)shared.active=null;
  updateButton();
 }
 function releaseDock(){engaged=false;if(shared.owner===api)shared.owner=null;undock();}
 function scrollOwnerChanged(){
  var next=scrollElement();
  if(target&&next!==target){pause();releaseDock();target=next;return true;}
  return false;
 }
 function tick(time){
  frameId=null;if(!running)return;
  if(!available()){pause();undock();return;}
  // Fullscreen and nodepult can change the scroll owner without resizing.
  if(scrollOwnerChanged())return;
  var bounds=limits(),at=position();
  if(at>=bounds.end-0.01){pause();dockControls();return;}
  if(lastTime===null)lastTime=time;
  var elapsed=Math.max(0,Math.min(100,time-lastTime));lastTime=time;
  fraction+=speed*5*elapsed/1000;
  var pixels=Math.floor(fraction);
  if(pixels){
   fraction-=pixels;target.scrollTop=Math.min(bounds.end,at+pixels);expectedTop=position();
   dockControls();
   if(expectedTop>=bounds.end-0.01){pause();return;}
  }
  frameId=win.requestAnimationFrame(tick);
 }
 function start(){
  mountControls();
  if(running)return true;
  if(!available()||typeof win.requestAnimationFrame!=='function')return false;
  target=scrollElement();if(!target||position()>=limits().end-0.01)return false;
  if(shared.active&&shared.active!==api)shared.active.pause();
  if(shared.owner&&shared.owner!==api)shared.owner.releaseDock();
  shared.active=api;shared.owner=api;engaged=true;
  var style=target.style,oldValue=style.getPropertyValue('scroll-behavior'),oldPriority=style.getPropertyPriority('scroll-behavior');
  style.setProperty('scroll-behavior','auto','important');
  restoreBehavior=function(){if(oldValue)style.setProperty('scroll-behavior',oldValue,oldPriority);else style.removeProperty('scroll-behavior');};
  running=true;expectedTop=position();lastTime=null;fraction=0;updateButton();dockControls();
  frameId=win.requestAnimationFrame(tick);return true;
 }
 function setSpeed(value){
  speed=Math.max(1,Math.min(10,Math.round(Number(value)||2)));slider.value=String(speed);output.textContent=String(speed);
  slider.setAttribute('aria-valuetext',speed+(english?' of 10':' af 10'));
 }
 function toStart(){
  pause();if(!available())return;
  target=scrollElement();var bounds=limits(),box=bar.getBoundingClientRect();
  target.scrollTop=Math.max(0,bounds.start-(box.height||44)-16);expectedTop=position();dockControls();
 }
 function setVisible(show){
  pause();visible=!!show;bar.hidden=!visible;
  if(!visible)releaseDock();else mountControls();
 }
 function manual(event){if(running&&!bar.contains(event.target))pause();}
 function key(event){
  if(/^(ArrowUp|ArrowDown|PageUp|PageDown|Home|End| )$/.test(event.key||''))manual(event);
 }
 function scrolled(event){
  if(running&&(event.target===target||event.target===doc)&&Math.abs(position()-expectedTop)>1)pause();
  if(engaged)dockControls();
 }
 function visibility(){if(doc.hidden)pause();dockControls();}
 function resize(){if(running&&!available())pause();if(target&&scrollOwnerChanged())return;dockControls();}
 function destroy(){
  if(destroyed)return;pause();releaseDock();destroyed=true;
  doc.removeEventListener('wheel',manual,true);doc.removeEventListener('touchstart',manual,true);
  doc.removeEventListener('keydown',key,true);doc.removeEventListener('scroll',scrolled,true);
  doc.removeEventListener('visibilitychange',visibility);win.removeEventListener('resize',resize);
  if(observer)observer.disconnect();
  if(bar.parentNode)bar.parentNode.removeChild(bar);if(space.parentNode)space.parentNode.removeChild(space);
 }
 var api={root:bar,start:start,pause:pause,setVisible:setVisible,setSpeed:setSpeed,toStart:toStart,destroy:destroy,
  releaseDock:releaseDock,getState:function(){return {running:running,speed:speed,pixelsPerSecond:speed*5,scrollTarget:target};}};
 toggle.addEventListener('click',function(){if(running)pause();else start();});
 slider.addEventListener('input',function(){setSpeed(slider.value);});slider.addEventListener('change',function(){setSpeed(slider.value);});
 top.addEventListener('click',toStart);
 doc.addEventListener('wheel',manual,{capture:true,passive:true});doc.addEventListener('touchstart',manual,{capture:true,passive:true});
 doc.addEventListener('keydown',key,true);doc.addEventListener('scroll',scrolled,{capture:true,passive:true});
 doc.addEventListener('visibilitychange',visibility);win.addEventListener('resize',resize);
 if(win.MutationObserver&&doc.documentElement){
  observer=new win.MutationObserver(function(){
   if(connectedOnce&&(!connected(paper)||!connected(singer)||!connected(bar))){destroy();return;}
   mountControls();if(running&&!available()){pause();undock();}
  });
  observer.observe(doc.documentElement,{childList:true,subtree:true});
 }
 setSpeed(2);updateButton();mountControls();return api;
}
function mount(paper,opts){
 opts=opts||{};var doc=paper.ownerDocument||document;
 var model=describe(opts.ABC,opts.source,opts.barsPerLine,opts.fields),active=null,buttons=[],annotationButtons=[];
 function node(tag,cls,value){var result=doc.createElement(tag);result.className=cls;if(value!==undefined)result.textContent=value;return result;}
 var root=node('div','huwabc-chord-overview');root.setAttribute('role','group');root.setAttribute('aria-label','Hele becifringsarket');
 if(model.annotationMode)root.classList.add('huwabc-chord-overview--annotated');
 if(model.lyricsAbove)root.classList.add('huwabc-chord-overview--lyrics-above');
 // A singer-songwriter sheet is the default when lyric lines exist.
 // Chords appear above actual words; the slash-bar chart remains available
 // without placing prose inside its chord cells.
 var lyricRows=model.annotationMode?[]:model.transcription.lines||[],wordAnchors=model.transcription.wordAnchors||[],repaintWords=null;
 // A transcript belongs in one full-width lyric view, never repeated in bars.
 // Even a legacy chord-format song must not hide the recording's lyrics.
 var showAsLyrics=lyricRows.length>0||!!model.chordsAbove;
 var singer=null,rhythmContainer=null,viewMode=showAsLyrics?'lyrics':'chords',autoScroll=null;
 function chooseView(next){
  viewMode=next==='chords'?'chords':'lyrics';
  if(singer)singer.style.display=viewMode==='lyrics'?'':'none';
  if(rhythmContainer&&showAsLyrics)rhythmContainer.open=viewMode==='chords';
  if(model.lyricsAbove)root.classList.toggle('huwabc-chord-overview--hide-lyrics',viewMode==='chords');
  if(autoScroll)autoScroll.setVisible(viewMode==='lyrics');
 }
 if(lyricRows.length){
  singer=node('section','huwabc-chord-overview-text huwabc-song-lyrics');
  singer.setAttribute('aria-label','Sangtekst med akkorder over ord');
  singer.appendChild(node('div','huwabc-song-lyrics-label',
   opts.fields&&opts.fields['repertoire-audio-lyrics']&&readArray(opts.fields['repertoire-audio-lyrics']).length?
   'Sangtekst · optagelse':'Sangtekst · ufuldstændigt udkast'));
  var lyricList=node('div','huwabc-chord-overview-text-lines huwabc-song-lyrics-lines');
  var chordByBar={};(model.chart.measures||[]).forEach(function(bar){
   if(bar.chords&&bar.chords.length)chordByBar[bar.number]=bar.chords[0].name;
  });
  repaintWords=function(nextAnchors){
   lyricList.textContent='';wordAnchors=nextAnchors||[];
   lyricRows.forEach(function(line,lineIndex){
   var p=node('p','huwabc-chord-overview-text-line huwabc-song-lyrics-line');
   p.setAttribute('data-lyric-line',String(lineIndex));
   var tokens=String(line.text||'').match(/\s+|\S+/g)||[],wordIndex=0;
   tokens.forEach(function(token){
    if(/^\s+$/.test(token)){p.appendChild(doc.createTextNode(token));return;}
    var at=wordIndex++;
    var marks=wordAnchors.filter(function(m){return m.lyricLine===lineIndex&&m.lyricWord===at&&chordByBar[m.measure];});
    marks.sort(function(a,b){return Number(!!b.confirmed)-Number(!!a.confirmed);});
    var span=node('span','huwabc-song-word');span.setAttribute('data-word-index',String(at));
    // The full-size song sheet is itself the downbeat editor. One click
    // connects the chosen lyric word to T (first beat), no extra tap on Y.
    if(typeof opts.onWordTap==='function'){
     span.setAttribute('role','button');span.setAttribute('tabindex','0');
     span.setAttribute('title','Knyt ordet til taktens 1-slag');
     span.addEventListener('click',function(){opts.onWordTap(lineIndex,at);});
     span.addEventListener('keydown',function(event){
      if(event.key==='Enter'||event.key===' '){event.preventDefault();opts.onWordTap(lineIndex,at);}
     });
    }
    if(marks.length){
     var chord=node('span','huwabc-song-chord',chordByBar[marks[0].measure]);
     chord.setAttribute('title',marks[0].confirmed?'Bekræftet ord på 1-slaget':'Anslået ordplacering – skal kontrolleres');
     if(!marks[0].confirmed)chord.classList.add('huwabc-song-chord--estimated');
     span.appendChild(chord);
    }
    span.appendChild(doc.createTextNode(token));p.appendChild(span);
   });
   lyricList.appendChild(p);
   });
  };
  repaintWords(wordAnchors);
  singer.appendChild(lyricList);root.appendChild(singer);
 }
 if(model.chordsAbove){
  singer=node('section','huwabc-annotation-song');
  singer.setAttribute('aria-label','Sangtekst med akkorder over ordene');
  var lastChord='',lastChordButton=null;
  model.rows.forEach(function(row,rowIndex){
   var group=node('div','huwabc-annotation-song-row');
   group.setAttribute('data-part',row.name);
   if(rowIndex===0||model.rows[rowIndex-1].name!==row.name)
    group.appendChild(node('h3','huwabc-annotation-song-part',row.name));
   var textLine=node('div','huwabc-annotation-song-line');
   row.bars.forEach(function(bar){
    bar.segments.forEach(function(segment){
     var hits=bar.chords.filter(function(chord){return chord.startChar===segment.startChar;});
     var changed=hits.some(function(chord){return chord.name!==lastChord;});
     // Reprinting the held chord in every silent bar obscures the words.
     // Any actual harmonic change remains visible, including a textless tail.
     if(!segment.before&&!segment.text&&!changed){
      hits.forEach(function(chord){annotationButtons[chord.index]=lastChordButton;});
      return;
     }
     if(segment.before)textLine.appendChild(node('span','huwabc-annotation-prefix',segment.before));
     if(segment.text||hits.length){
      var token=node('span','huwabc-annotation-token');
      token.setAttribute('data-bar',String(bar.number));
      if(!segment.text)token.classList.add('huwabc-annotation-token--tail');
      var chordLine=node('span','huwabc-annotation-chords');
      hits.forEach(function(chord){
       var b=node('button','huwabc-chord-overview-chord huwabc-annotation-chord',chord.name);b.type='button';
       b.setAttribute('data-chord-index',String(chord.index));
       if(Number.isFinite(chord.startChar))b.setAttribute('data-huwabc-source-char',String(chord.startChar));
       b.setAttribute('aria-label',row.name+', takt '+bar.number+', '+chord.name);
       annotationButtons[chord.index]=b;lastChordButton=b;lastChord=chord.name;
       chordLine.appendChild(b);
      });
      token.appendChild(chordLine);
      token.appendChild(node('span','huwabc-annotation-word',segment.text||'\u00a0'));
      textLine.appendChild(token);
     }
    });
   });
   group.appendChild(textLine);singer.appendChild(group);
  });
  root.appendChild(singer);
 }
 rhythmContainer=showAsLyrics?node('details','huwabc-chord-overview-rhythm'):root;
 if(showAsLyrics){
  rhythmContainer.appendChild(node('summary','huwabc-chord-overview-rhythm-title','Taktark · akkorder og slag'));
  root.appendChild(rhythmContainer);
  chooseView(opts.viewMode||'lyrics');
 }
 if(model.lyricsAbove)chooseView(opts.viewMode||'lyrics');
 model.rows.forEach(function(row,i){
  var section=node('section','huwabc-chord-overview-row');
  section.setAttribute('data-part',row.name);
  var title=node('div','huwabc-chord-overview-part');
  title.appendChild(node('strong','huwabc-chord-overview-part-label',row.name));
  if(row.doubleTime)title.appendChild(node('span','huwabc-chord-overview-feel','Dobbelt tempo'));
  section.appendChild(title);
  if(model.lyricsAbove&&row.bars.some(function(bar){return bar.annotations.length;})){
   section.classList.add('huwabc-chord-overview-row--has-lyrics');
   var lyricLane=node('div','huwabc-lyrics-above-lane');
   lyricLane.style.setProperty('--huwabc-bar-count',String(row.bars.length));
   row.bars.forEach(function(bar,index){
    if(!bar.annotations.length)return;
    var end=index+1;
    while(end<row.bars.length&&!row.bars[end].annotations.length)end++;
    var phrase=node('div','huwabc-lyrics-above-phrase',bar.annotations.join(' '));
    phrase.setAttribute('data-bar',String(bar.number));
    phrase.style.gridColumn=(index+1)+' / span '+(end-index);
    lyricLane.appendChild(phrase);
   });
   section.appendChild(lyricLane);
  }
  var line=node('div','huwabc-chord-overview-line');
  if(row.startRepeat)line.appendChild(node('span','huwabc-chord-overview-repeat huwabc-chord-overview-repeat-start','|:'));
  var bars=node('div','huwabc-chord-overview-bars');
  bars.style.setProperty('--huwabc-bar-count',String(row.bars.length));
  row.bars.forEach(function(bar){
   var cell=node('div','huwabc-chord-overview-bar');cell.setAttribute('data-bar',String(bar.number));
   if(bar.ending)cell.appendChild(node('span','huwabc-chord-overview-volta',bar.ending+'.'));
   var chords=node('div','huwabc-chord-overview-chords');
   chords.style.setProperty('--huwabc-chord-count',String(Math.max(1,bar.chords.length)));
   bar.chords.forEach(function(chord){
    var b=node('button','huwabc-chord-overview-chord',chord.name);b.type='button';
    b.setAttribute('data-chord-index',String(chord.index));
    if(Number.isFinite(chord.startChar))b.setAttribute('data-huwabc-source-char',String(chord.startChar));
    b.setAttribute('aria-label',row.name+', takt '+bar.number+', '+chord.name);
    buttons[chord.index]=b;chords.appendChild(b);
   });
   cell.appendChild(chords);
   var pulse=node('div','huwabc-chord-overview-pulse');
   pulse.setAttribute('aria-hidden','true');
   var pulseCount=model.annotationMode?bar.pulses:4;
   if(model.annotationMode)pulse.style.setProperty('--huwabc-pulse-count',String(pulseCount));
   for(var beat=1;beat<=pulseCount;beat++)pulse.appendChild(node('span','huwabc-chord-overview-slash','/'));
   cell.appendChild(pulse);
   if(bar.double)cell.appendChild(node('span','huwabc-chord-overview-internal-bar','‖'));
   if(bar.endRepeat&&bar!==row.bars[row.bars.length-1])cell.appendChild(node('span','huwabc-chord-overview-internal-bar',':|'));
   if(bar.startRepeat&&bar!==row.bars[0])cell.appendChild(node('span','huwabc-chord-overview-internal-bar','|:'));
   bars.appendChild(cell);
  });
  line.appendChild(bars);
  if(row.endRepeat)line.appendChild(node('span','huwabc-chord-overview-repeat huwabc-chord-overview-repeat-end',':|'));
  section.appendChild(line);
  rhythmContainer.appendChild(section);
 });
 paper.appendChild(root);
 var hasSingerText=lyricRows.length>0||model.chordsAbove&&model.rows.some(function(row){
  return row.bars.some(function(bar){return bar.segments.some(function(segment){return !!(segment.before||segment.text);});});
 });
 if(singer&&hasSingerText&&!opts.sharedTransport){autoScroll=mountAutoScroll(paper,singer,{language:opts.language});if(autoScroll)autoScroll.setVisible(viewMode==='lyrics');}
 function clear(){
  if(active)active.classList.remove('huwabc-chord-overview-current');
  active=null;
 }
 function follow(event){
  var at=ChordChart.atEvent(model.chart,event);
  var target=model.chordsAbove&&viewMode==='lyrics'?annotationButtons[at]:buttons[at];if(!target)return null;
  if(active!==target){clear();active=target;target.classList.add('huwabc-chord-overview-current');}
  return target;
 }
 return {root:root,model:model,clear:clear,follow:follow,setView:chooseView,autoScroll:autoScroll,
  refreshWords:function(marks){
   if(repaintWords&&Recording.downbeatWordAnchors)
    repaintWords(Recording.downbeatWordAnchors(marks,lyricRows));
  },
  destroy:function(){if(autoScroll)autoScroll.destroy();clear();if(root.parentNode)root.parentNode.removeChild(root);}};
}
exports.describe=describe;
exports.mount=mount;
exports.mountAutoScroll=mountAutoScroll;
})();
