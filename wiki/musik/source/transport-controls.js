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
 var state={},en=options.language==='en';
 function word(da,english){return en?english:da;}
 function node(tag,cls,value){var n=doc.createElement(tag);n.className=cls||'';if(value!==undefined)n.textContent=value;return n;}
 function button(cls,value,label){var n=node('button',cls,value);n.type='button';n.title=label||value;n.setAttribute('aria-label',n.title);return n;}
 function clock(ms){var sec=Math.max(0,Math.floor((Number(ms)||0)/1000));return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');}
 function clampTempo(value){return Math.max(20,Math.min(400,Math.round(Number(value)||state.bpm||120)));}
 var root=node('div','huwabc-transport');root.setAttribute('role','group');root.setAttribute('aria-label',word('Afspilning og tekstfølge','Playback and text following'));host.appendChild(root);
 var label=node('div','huwabc-transport-position'),section=node('span','huwabc-transport-section'),time=node('output','huwabc-transport-time');label.appendChild(section);label.appendChild(time);root.appendChild(label);
 var seek=node('input','huwabc-transport-seek');seek.type='range';seek.min='0';seek.max='10000';seek.step='1';seek.value='0';seek.setAttribute('aria-label',word('Position i sangen','Song position'));root.appendChild(seek);
 var details=node('div','huwabc-transport-details');root.appendChild(details);
 var row=node('div','huwabc-transport-actions'),restart=button('huwabc-transport-start','↤',word('Til sangens start','Go to song start'));
 var follow=button('huwabc-transport-follow',word('Følg tekst','Follow text')),sound=button('huwabc-transport-sound',word('Lyd til','Sound on'));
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
 sound.addEventListener('click',function(){if(options.onMute)options.onMute(!state.muted);update();});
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
  sound.disabled=!available;sound.textContent=state.muted?word('Lyd fra','Sound off'):word('Lyd til','Sound on');sound.setAttribute('aria-pressed',String(!state.muted));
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
