/*\
title: $:/plugins/huwiki/abc/transport-follow.js
type: application/javascript
module-type: library
\*/
(function(){
'use strict';

// The audio transport supplies each target. This module has no musical clock:
// animation frames only ease the short movement towards an already known cue.
exports.mount=function(root,options){
 options=options||{};
 var doc=root&&root.ownerDocument,win=doc&&doc.defaultView;
 if(!doc||!win)return null;
 var enabled=options.enabled!==false,playing=false,disposed=false,current=null,owner=null;
 var frame=null,motion=null,restoreBehavior=null,lastMilliseconds=null;
 function connected(node){return !!node&&(node.isConnected!==undefined?node.isConnected:doc.documentElement.contains(node));}
 function documentOwner(){return doc.scrollingElement||doc.documentElement||doc.body;}
 function scrollOwner(){
  var fallback=documentOwner();
  for(var node=root.parentElement;node&&node!==fallback;node=node.parentElement){
   var style=win.getComputedStyle(node);
   if(/^(auto|scroll|overlay)$/.test(style.overflowY||style.overflow)&&node.scrollHeight>node.clientHeight+1)return node;
  }
  return fallback;
 }
 function viewport(element){
  var height=win.innerHeight||doc.documentElement.clientHeight||element.clientHeight;
  if(element===documentOwner())return {top:0,height:height};
  var rect=element.getBoundingClientRect(),top=rect.top+(element.clientTop||0);
  var bottom=Math.min(height,top+element.clientHeight);
  return {top:Math.max(0,top),height:Math.max(0,bottom-Math.max(0,top))};
 }
 function available(target){
  if(disposed||doc.hidden||!connected(root)||!connected(target)||!root.contains(target))return false;
  if(target.closest&&target.closest('[hidden]'))return false;
  for(var node=target;node&&node.nodeType===1;node=node.parentElement){
   var style=win.getComputedStyle(node);
   if(style.display==='none'||style.visibility==='hidden')return false;
  }
  var rect=target.getBoundingClientRect();
  return rect.height>0&&rect.width>0;
 }
 function releaseBehavior(){if(restoreBehavior){restoreBehavior();restoreBehavior=null;}}
 function stopMotion(){
  if(frame!==null){win.cancelAnimationFrame(frame);frame=null;}
  motion=null;releaseBehavior();
 }
 function useOwner(){
  var next=scrollOwner();
  if(owner!==next){stopMotion();owner=next;}
  return owner;
 }
 function writePosition(value){
  if(!owner)return;
  // Ignore a page-level scroll-behavior:smooth; easing belongs to this cue and
  // must be cancellable immediately when the common transport pauses.
  owner.scrollTop=value;
 }
 function lockBehavior(){
  if(restoreBehavior||!owner||!owner.style)return;
  var style=owner.style,value=style.getPropertyValue('scroll-behavior'),priority=style.getPropertyPriority('scroll-behavior');
  style.setProperty('scroll-behavior','auto','important');
  restoreBehavior=function(){if(value)style.setProperty('scroll-behavior',value,priority);else style.removeProperty('scroll-behavior');};
 }
 function targetNode(){
  if(!current)return null;
  var token=current.closest&&current.closest('.huwabc-annotation-token,.huwabc-song-word');
  return token&&root.contains(token)&&available(token)?token:current;
 }
 function destination(force){
  var target=targetNode();
  if(!available(target))return null;
  useOwner();
  var view=viewport(owner),rect=target.getBoundingClientRect();
  if(view.height<48)return null;
  var top=Number(owner.scrollTop)||0,upper=view.top+view.height*.18,lower=view.top+view.height*.58;
  // Small cues within the current line do not move the paper. Once the next
  // line leaves the reading band, put its text near the upper third.
  if(!force&&rect.top>=upper&&rect.bottom<=lower)return null;
  var rootRect=root.getBoundingClientRect();
  var end=Math.max(0,top+rootRect.bottom-view.top-view.height+24);
  var maximum=Math.max(0,owner.scrollHeight-(owner===documentOwner()?view.height:owner.clientHeight));
  return Math.max(0,Math.min(maximum,end,top+rect.top-view.top-view.height*.30));
 }
 function reducedMotion(){try{return !!(win.matchMedia&&win.matchMedia('(prefers-reduced-motion: reduce)').matches);}catch(ignore){return false;}}
 function animate(timestamp){
  frame=null;
  if(!motion||!enabled||!playing||disposed||doc.hidden||!available(current)){stopMotion();return;}
  if(scrollOwner()!==owner){stopMotion();reveal(true,false);return;}
  if(motion.start===null)motion.start=timestamp;
  var progress=Math.max(0,Math.min(1,(timestamp-motion.start)/220));
  var eased=1-Math.pow(1-progress,3);
  writePosition(motion.from+(motion.to-motion.from)*eased);
  if(progress<1)frame=win.requestAnimationFrame(animate);
  else stopMotion();
 }
 function reveal(force,immediate){
  if(!enabled||disposed||!current)return false;
  var to=destination(!!force);
  if(to===null)return false;
  var at=Number(owner.scrollTop)||0;
  if(motion&&Math.abs(motion.to-to)<1)return true;
  stopMotion();
  if(Math.abs(to-at)<1)return true;
  lockBehavior();
  if(immediate||!playing||reducedMotion()||typeof win.requestAnimationFrame!=='function'){
   writePosition(to);releaseBehavior();return true;
  }
  motion={from:at,to:to,start:null};frame=win.requestAnimationFrame(animate);return true;
 }
 function changed(reason){if(typeof options.onChange==='function')options.onChange(enabled,reason||'control');}
 function setEnabled(value,reason){
  value=!!value;
  var was=enabled;enabled=value;
  if(!enabled)stopMotion();
  else reveal(true,true);
  if(value!==was)changed(reason);
  return enabled;
 }
 function followsArea(target){
  if(!target||target.nodeType!==1)return false;
  if(target.closest&&target.closest('.huwabc-mini-mixer,.huwabc-autoscroll,input,textarea,select,[contenteditable=""],[contenteditable="true"],[role="slider"]'))return false;
  var area=root.closest&&root.closest('.huwabc-minimal-player')||root;
  if(area.contains(target))return true;
  // A page scroll key can have the document as its target after a click on
  // blank paper. Do not let another song's focused player detach this one.
  return playing&&(target===doc.body||target===doc.documentElement);
 }
 function manual(event){
  if(!enabled||!current||disposed||!followsArea(event.target))return;
  if(event.type==='wheel'&&Number(event.deltaY)===0)return;
  setEnabled(false,'manual');
 }
 function key(event){
  if(event.altKey||event.ctrlKey||event.metaKey)return;
  // Space belongs to common play/pause, not to independent text scrolling.
  if(/^(ArrowUp|ArrowDown|PageUp|PageDown|Home|End)$/.test(event.key||''))manual(event);
 }
 function visibility(){if(doc.hidden)stopMotion();}
 function layout(){
  if(disposed)return;
  stopMotion();owner=null;
  // Fullscreen and responsive layout may change the scroll owner. They only
  // recalculate the visible anchor; the caller's musical position is intact.
  if(enabled&&current)reveal(false,true);
 }
 doc.addEventListener('wheel',manual,{capture:true,passive:true});
 doc.addEventListener('touchmove',manual,{capture:true,passive:true});
 doc.addEventListener('keydown',key,true);
 doc.addEventListener('visibilitychange',visibility);
 doc.addEventListener('fullscreenchange',layout);
 doc.addEventListener('webkitfullscreenchange',layout);
 win.addEventListener('resize',layout);
 return {
  follow:function(target,event){
   if(disposed)return false;
   if(target)current=target;
   var ms=event&&Number(event.milliseconds);
   var backwards=Number.isFinite(ms)&&lastMilliseconds!==null&&ms<lastMilliseconds-.1;
   if(Number.isFinite(ms))lastMilliseconds=ms;
   return reveal(!!(event&&(event.seek||event.force))||backwards,!!(event&&event.seek)||backwards);
  },
  setPlaying:function(value){playing=!!value;if(!playing)stopMotion();},
  setEnabled:setEnabled,
  isEnabled:function(){return enabled;},
  resume:function(){return setEnabled(true,'control');},
  reset:function(){stopMotion();current=null;lastMilliseconds=null;},
  destroy:function(){
   if(disposed)return;
   stopMotion();disposed=true;current=null;owner=null;
   doc.removeEventListener('wheel',manual,true);doc.removeEventListener('touchmove',manual,true);
   doc.removeEventListener('keydown',key,true);doc.removeEventListener('visibilitychange',visibility);
   doc.removeEventListener('fullscreenchange',layout);doc.removeEventListener('webkitfullscreenchange',layout);
   win.removeEventListener('resize',layout);
  }
 };
};
})();
