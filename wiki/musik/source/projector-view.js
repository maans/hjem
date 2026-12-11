/*\
title: $:/plugins/huwiki/abc/projector-view.js
type: application/javascript
module-type: widget
\*/
(function(){
'use strict';
var Widget=require('$:/core/modules/widgets/widget.js').widget;
var Projector=require('$:/plugins/huwiki/abc/projector.js');
var ProjectorView=function(parseTreeNode,options){this.initialise(parseTreeNode,options);};
ProjectorView.prototype=new Widget();
ProjectorView.prototype.render=function(parent,nextSibling){
 this.parentDomNode=parent;this.computeAttributes();this.execute();
 var host=this.document.createElement('div');host.className='huwabc-projector-output';
 var state=Projector.readState(this.wiki,this.stateTitle);
 Projector.renderSlide(host,state&&state.slides[state.index],{wiki:this.wiki,blank:!!(state&&state.blank),pause:!!(state&&state.pause),pauseSlide:state&&state.pauseSlide,title:state&&state.title,activeLine:state&&state.activeLine,language:state&&state.language||'da'});
 parent.insertBefore(host,nextSibling);this.domNodes.push(host);
};
ProjectorView.prototype.execute=function(){this.stateTitle=this.getAttribute('state',Projector.STATE_TITLE);};
ProjectorView.prototype.refresh=function(changedTiddlers){
 var changedAttributes=this.computeAttributes();
 if(changedAttributes.state||changedTiddlers[this.stateTitle]){this.refreshSelf();return true;}
 return false;
};
exports['huwabc-projector-view']=ProjectorView;
})();
