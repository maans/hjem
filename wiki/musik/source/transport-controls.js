/*\
title: $:/plugins/huwiki/abc/transport-controls.js
type: application/javascript
module-type: library
\*/
(function(){
'use strict';
// Presentation only: the player's existing clock owns progress and tempo.
exports.mount=function(host,options){
 options=options||{};
 var doc=host.ownerDocument,win=doc.defaultView,closed=false,dragging=false,tempoTimer=null,pendingTempo=null,taps=[],media=false;
 var state={},en=options.language==='en',beatKey='',beatCells=[];
 function word(da,english){return en?english:da;}
 function node(tag,cls,value){var n=doc.createElement(tag);n.className=cls||'';if(value!==undefined)n.textContent=value;return n;}
 function button(cls,value,label){var n=node('button',cls,value);n.type='button';n.title=label||value;n.setAttribute('aria-label',n.title);return n;}
 function clock(ms){var sec=Math.max(0,Math.floor((Number(ms)||0)/1000));return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');}
 function clampTempo(value){return Math.max(20,Math.min(400,Math.round(Number(value)||state.bpm||120)));}
 var root=node('div','huwabc-transport');root.setAttribute('role','group');root.setAttribute('aria-label',word('Afspilning og tekstfølge','Playback and text following'));host.appendChild(root);
 var style=node('style');style.textContent='.huwabc-transport-sound{position:relative;min-height:44px;display:flex!important;flex-direction:column;justify-content:center;align-items:stretch;gap:5px;overflow:hidden}.huwabc-transport-sound-label{position:relative;z-index:1;line-height:1.2}.huwabc-transport-sound[data-audio-mode="metronome"]{background:#876009!important;color:#fff!important}.huwabc-transport-sound[data-audio-mode="silent"]{background:#58645f!important;color:#fff!important}.huwabc-transport-beats{position:relative;display:flex;height:9px;min-height:9px;gap:2px;isolation:isolate}.huwabc-transport-beats[hidden]{display:none}.huwabc-transport-beat-cell{flex:1;min-width:0;background:#ffffff40;border-radius:1px}.huwabc-transport-beat-cell.is-main{border-left:2px solid #fff9}.huwabc-transport-beat-cell.is-past{background:#ffffff80}.huwabc-transport-beat-cell.is-active{background:#ffe5a0}.huwabc-transport-beat-cursor{position:absolute;z-index:1;left:0;top:-2px;bottom:-2px;width:2px;min-width:2px;background:#fff;box-shadow:0 0 0 1px #172f27;pointer-events:none}.huwabc-transport-sound:focus-visible{outline:2px solid currentColor;outline-offset:2px}@media(prefers-reduced-motion:reduce){.huwabc-transport-beat-cursor{display:none}}';root.appendChild(style);
 var label=node('div','huwabc-transport-position'),section=node('span','huwabc-transport-section'),time=node('output','huwabc-transport-time');label.appendChild(section);label.appendChild(time);root.appendChild(label);
 var seek=node('input','huwabc-transport-seek');seek.type='range';seek.min='0';seek.max='10000';seek.step='1';seek.value='0';seek.setAttribute('aria-label',word('Position i sangen','Song position'));root.appendChild(seek);
 var details=node('div','huwabc-transport-details');root.appendChild(details);
 var row=node('div','huwabc-transport-actions'),restart=button('huwabc-transport-start','↤',word('Til sangens start','Go to song start'));
 var follow=button('huwabc-transport-follow',word('Følg tekst','Follow text')),sound=button('huwabc-transport-sound',word('Lyd til','Sound on'));
 sound.textContent='';var soundLabel=node('span','huwabc-transport-sound-label'),beats=node('span','huwabc-transport-beats'),beatCursor=node('span','huwabc-transport-beat-cursor');
 beats.setAttribute('aria-hidden','true');beats.hidden=true;sound.appendChild(soundLabel);sound.appendChild(beats);
 row.appendChild(restart);row.appendChild(follow);row.appendChild(sound);details.appendChild(row);
 var tempoRow=node('div','huwabc-transport-tempo'),tempoLabel=node('label','huwabc-transport-tempo-label',word('Tempo','Tempo'));
 var unit=node('span','huwabc-transport-unit'),tempo=node('input','huwabc-transport-bpm');tempo.type='number';tempo.inputMode='numeric';tempo.min='20';tempo.max='400';tempo.step='1';tempo.setAttribute('aria-label',word('Tempo i slag pr. minut','Tempo in beats per minute'));
 tempoLabel.appendChild(unit);tempoLabel.appendChild(tempo);
 var slower=button('huwabc-transport-slower','−',word('Langsommere','Slower')),faster=button('huwabc-transport-faster','+',word('Hurtigere','Faster')),tap=button('huwabc-transport-tap','Tap',word('Tryk i takt for at sætte tempo','Tap the beat to set the tempo'));
 tempoRow.appendChild(tempoLabel);tempoRow.appendChild(slower);tempoRow.appendChild(faster);tempoRow.appendChild(tap);details.appendChild(tempoRow);
 var tempoWheel=node('input','huwabc-transport-tempo-wheel');tempoWheel.type='range';tempoWheel.min='20';tempoWheel.max='400';tempoWheel.step='1';tempoWheel.setAttribute('aria-label',word('Tempohjul','Tempo wheel'));details.appendChild(tempoWheel);
 var message=node('div','huwabc-transport-message');message.setAttribute('role','status');root.appendChild(message);
 function displayPosition(ms){
  time.textContent=clock(ms)+' / '+clock(state.duration);
  seek.setAttribute('aria-valuetext',clock(ms)+' '+word('af','of')+' '+clock(state.duration));
 }
 function seekTo(ms){if(!closed&&!media&&options.onSeek)options.onSeek(ms);}
 seek.addEventListener('input',function(){dragging=true;displayPosition(Number(seek.value)/10000*(state.duration||0));});
 seek.addEventListener('change',function(){var ms=Number(seek.value)/10000*(state.duration||0);dragging=false;seekTo(ms);update();});
 seek.addEventListener('pointercancel',function(){dragging=false;update();});
 restart.addEventListener('click',function(){seekTo(0);});
 follow.addEventListener('click',function(){if(options.onFollow)options.onFollow(!state.following);update();});
 function audioMode(){return state.audioMode==='metronome'?'metronome':state.audioMode==='silent'||!state.audioMode&&state.muted?'silent':'sound';}
 sound.addEventListener('click',function(){
  if(media)return;
  if(options.onAudioMode){var order=['sound','silent','metronome'];options.onAudioMode(order[(order.indexOf(audioMode())+1)%order.length]);}
  else if(options.onMute)options.onMute(!state.muted);
  update();
 });
 function updateBeat(value){
  var valid=!!(value&&value.available&&Array.isArray(value.cells)&&value.cells.length);
  beats.hidden=!valid;if(!valid)return;
  var key=JSON.stringify(value.groups||value.cells.map(function(cell){return [cell.beat,cell.subdivision];}));
  if(key!==beatKey){
   beatKey=key;while(beats.firstChild)beats.removeChild(beats.firstChild);
   beatCells=value.cells.map(function(cell){var part=node('span','huwabc-transport-beat-cell'+(cell.first?' is-main':''));part.dataset.beat=String(cell.beat);part.dataset.subdivision=String(cell.subdivision);beats.appendChild(part);return part;});
   beats.appendChild(beatCursor);beats.dataset.beats=String((value.groups||[]).length);beats.dataset.subdivisions=(value.groups||[]).join('+');
  }
  beatCells.forEach(function(cell,i){cell.classList.toggle('is-active',i===value.active);cell.classList.toggle('is-past',i<value.active);});
  var progress=Math.max(0,Math.min(1,Number(value.progress)||0));beatCursor.style.left='calc('+String(progress*100)+'% - '+(progress*2)+'px)';
  beats.dataset.meter=value.meter||'';beats.dataset.playing=String(!!value.playing);beats.dataset.active=String(value.active);beats.dataset.pickup=String(!!value.pickup);
 }
 function flushTempo(){
  if(tempoTimer!==null){win.clearTimeout(tempoTimer);tempoTimer=null;}
  if(pendingTempo===null||closed||media)return;
  var value=pendingTempo;pendingTempo=null;
  if(options.onTempo)options.onTempo(value);
 }
 function setTempo(value,immediate){
  if(closed||media)return;
  pendingTempo=clampTempo(value);tempo.value=String(pendingTempo);tempoWheel.value=tempo.value;
  if(tempoTimer!==null)win.clearTimeout(tempoTimer);
  if(immediate)flushTempo();else tempoTimer=win.setTimeout(flushTempo,220);
 }
 tempo.addEventListener('change',function(){setTempo(tempo.value,true);});
 tempo.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();setTempo(tempo.value,true);tempo.blur();}});
 tempoWheel.addEventListener('input',function(){setTempo(tempoWheel.value,false);});
 tempoWheel.addEventListener('change',flushTempo);
 slower.addEventListener('click',function(){setTempo(Number(tempo.value)-1,false);});
 faster.addEventListener('click',function(){setTempo(Number(tempo.value)+1,false);});
 function wheel(e){if(media||e.ctrlKey||!e.deltaY)return;e.preventDefault();setTempo(Number(tempo.value)+(e.deltaY<0?1:-1)*(e.shiftKey?5:1),false);}
 tempoRow.addEventListener('wheel',wheel,{passive:false});tempoWheel.addEventListener('wheel',wheel,{passive:false});
 tap.addEventListener('click',function(){
  var now=win.performance.now();if(taps.length&&now-taps[taps.length-1]>3200)taps=[];
  if(taps.length&&now-taps[taps.length-1]<140)return;
  taps.push(now);if(taps.length>7)taps.shift();
  if(taps.length<2){tap.textContent=word('Igen','Again');return;}
  var gaps=taps.slice(1).map(function(t,i){return t-taps[i];}).sort(function(a,b){return a-b;});
  var middle=Math.floor(gaps.length/2),median=gaps.length%2?gaps[middle]:(gaps[middle-1]+gaps[middle])/2;
  tap.textContent='Tap';setTempo(60000/median,false);
 });
 function update(next){
  if(closed)return;state=next||options.getState&&options.getState()||state;
  var available=!media&&state.available!==false;
  seek.disabled=!available||!(state.duration>0);
  restart.disabled=!available;follow.hidden=!state.canFollow;follow.disabled=!available;
  follow.textContent=state.following?word('Følg tekst','Follow text'):word('Følg igen','Follow again');follow.setAttribute('aria-pressed',String(!!state.following));
  var mode=audioMode(),labels={sound:word('Lyd til','Sound on'),silent:word('Lyd fra','Sound off'),metronome:word('Metronom','Metronome')};
  sound.disabled=!available;soundLabel.textContent=labels[mode];sound.dataset.audioMode=mode;sound.setAttribute('aria-pressed',String(mode!=='silent'));
  var next=options.onAudioMode?{sound:'silent',silent:'metronome',metronome:'sound'}[mode]:(mode==='silent'?'sound':'silent');
  sound.title=labels[mode]+' · '+word('Næste: ','Next: ')+labels[next];sound.setAttribute('aria-label',sound.title);
  updateBeat(media?null:state.beat);
  [tempo,tempoWheel,slower,faster,tap].forEach(function(n){n.disabled=!available;});
  if(pendingTempo===null&&doc.activeElement!==tempo){tempo.value=String(Math.round(state.bpm||120));tempoWheel.value=tempo.value;}
  unit.textContent=state.pulse||'♩';
  section.textContent=state.label||word('Sangens start','Song start');
  if(!dragging){seek.value=String(state.duration>0?Math.round(Math.max(0,Math.min(1,(state.position||0)/state.duration))*10000):0);displayPosition(state.position);}
  message.textContent=media?word('Brug medieafspillerens betjening','Use the media player controls'):(state.message||'');message.hidden=!message.textContent;
 }
 update();
 return {element:root,update:update,setMediaActive:function(value){media=!!value;if(media){if(tempoTimer!==null)win.clearTimeout(tempoTimer);tempoTimer=null;pendingTempo=null;}update();},destroy:function(){closed=true;if(tempoTimer!==null)win.clearTimeout(tempoTimer);root.remove();}};
};
})();
