/*\
title: $:/plugins/huwiki/repertoire/book-widget.js
type: application/javascript
module-type: widget
\*/
(function(){
"use strict";
var Widget=require("$:/core/modules/widgets/widget.js").widget;
var model=require("$:/plugins/huwiki/repertoire/model.js");
var Layout=require("$:/plugins/huwiki/repertoire/book-layout.js");
var Practice=require("$:/plugins/huwiki/repertoire/practice.js");
var Printing=require("$:/plugins/huwiki/repertoire/print.js");
var LiveScore=require("$:/plugins/huwiki/repertoire/live-score.js");
var Performance=require("$:/plugins/huwiki/repertoire/performance-surface.js");
var SongViews=require("$:/plugins/huwiki/abc/song-views.js");
var TEMP="$:/temp/huwiki/repertoire/active-setlist";
var MODE="$:/temp/huwiki/repertoire/book-mode";
function el(doc,tag,cls,label){
 var n=doc.createElement(tag);
 if(cls)n.className=cls;
 if(label!==undefined)n.textContent=String(label);
 return n;
}
function btn(doc,label,onClick,css){
 var b=el(doc,"button","huwrep-button "+(css||""),label);
 b.type="button";b.addEventListener("click",onClick);return b;
}
function choice(doc,id,label){
 var o=el(doc,"option","",label);o.value=id;return o;
}
// Inspect the displayed notation, never the ABC used only for PDF playback.
function singlePartNotation(notation,fields){
 if(!notation||!notation.abc||!fields||fields['abc-ensemble-data'])return false;
 var source=String(fields['abc-source']||'').replace(/%[^\n]*/g,'');
 if(!source.trim())return false;
 var voices=new Set(),match,pattern=/(?:^V:\s*|\[V:\s*)([^\s\]]+)/gm;
 while((match=pattern.exec(source)))voices.add(match[1]);
 return voices.size<=1;
}
var printerIcon='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M6 9V3h12v6M6 18H3V9h18v9M18 18v3H6v-7h12z"/><path d="M17 11h1"/></svg>';

function notationSignature(views){return JSON.stringify(views.map(function(v){return [v.role,v.label,v.sourceTitle,v.pdf,v.video||null];}));}
function printDisplayedScore(book,context){
 if(book._score&&book._score.openPrintPreview&&book._score.openPrintPreview(context))return;
 if(book._win&&book._win.alert)book._win.alert('Noderne er ikke klar til udskrift endnu. Prøv igen, når noderne er indlæst.');
}
function icon(doc,label,glyph,action,css){
 var b=btn(doc,glyph,action,css);b.title=label;b.setAttribute("aria-label",label);return b;
}
function name(wiki,item){
 var t=wiki.getTiddler(item);return t?t.fields["music-title"]||item:item;
}
function shortName(wiki,item){
 var original=name(wiki,item),post=wiki.getTiddler(item);
 var orchestra=post&&wiki.getTiddler(post.fields["orchestra-title"]),label=orchestra&&(orchestra.fields.name||orchestra.fields.title)||"";
 var prefix=label+" · ";
 return label&&original.indexOf(prefix)===0?original.slice(prefix.length):original;
}
function prefersFrameSeparatedEdit(win){
 var nav=win&&win.navigator,ua=String(nav&&nav.userAgent||"");
 // iPadOS can advertise itself as a desktop Mac even in Chrome on iPad.
 return /iPad|iPhone|iPod/i.test(ua)||(/Macintosh/.test(ua)&&Number(nav&&nav.maxTouchPoints)>1);
}
function Book(parseTreeNode,options){this.initialise(parseTreeNode,options);}
Book.prototype=new Widget();
Book.prototype.disposeScore=function(){
 if(this._dismissPopups){this._dismissPopups();this._dismissPopups=null;}
 this._mixerToken=(this._mixerToken||0)+1;
 this._songSession=null;this._songPlayer=null;
 if(this._notationControls){this._notationControls.destroy();this._notationControls=null;}
 if(this._videoMixer){this._videoMixer.destroy();this._videoMixer=null;}
 if(this._video){this._video.destroy();this._video=null;}
 if(this._pdfPager){this._pdfPager.destroy();this._pdfPager=null;}
 this._practiceBaseline=null;this._practiceAppliedKey=null;
 this._practiceWasEnabled=false;
 this._practiceScoreHost=null;this._practiceControls=null;
 if(this._observer){this._observer.disconnect();this._observer=null;}
 if(this._soundObserver){this._soundObserver.disconnect();this._soundObserver=null;}
 if(this._score){
  // Keep the immersive ABC reading state when a page turn changes melody.
  if(this._score._reader)this._readerCarry=this._score._reader.snapshot();
  try{this._score.onDestroy();}catch(_ignored){}
  this._score=null;
 }
 this.children=[];
};
Book.prototype.onDestroy=function(){
 if(this._editRaf&&this._win&&this._win.cancelAnimationFrame)this._win.cancelAnimationFrame(this._editRaf);
 this._editRaf=null;
 if(this._editCheck&&this._win)this._win.clearTimeout(this._editCheck);
 this._editCheck=null;this._editReturn=null;this._returnPage=null;
 this.disposeScore();
 if(this._fullscreen){this._fullscreen.destroy();this._fullscreen=null;}
 if(this.host&&this._boundKeys)this.host.removeEventListener("keydown",this._boundKeys);
 if(this.host&&this._readerBoundary)this.host.removeEventListener("huwabc-reader-boundary",this._readerBoundary);
 if(this.host&&this._swipeStart)this.host.removeEventListener("pointerdown",this._swipeStart);
 if(this.host&&this._swipeEnd)this.host.removeEventListener("pointerup",this._swipeEnd);
 this._boundKeys=null;this._readerBoundary=null;
 if(this._win&&this._resize)this._win.removeEventListener("resize",this._resize);
 if(this._win&&this._orientation)this._win.removeEventListener("orientationchange",this._orientation);
 this._win=null;this._resize=null;this._orientation=null;
 if(this.host)this.host.classList.remove("huwrep-book-fullscreen");
};
Book.prototype.render=function(parent,nextSibling){
 this.parentDomNode=parent;this.computeAttributes();
 var doc=this.document;
 var host=this.host=el(doc,"section","huwrep-book huwrep-session");
 parent.insertBefore(host,nextSibling);this.domNodes.push(host);
 host.tabIndex=-1;
 var startFullscreen=this.getAttribute("fullscreen","no")==="yes";
 if(doc.isTiddlyWikiFakeDom){
  host.appendChild(el(doc,"p","","Nodebogen er interaktiv. Åbn wikien i browseren for at bruge den."));
  return;
 }
 this._win=doc.defaultView;
 this.addEventListener("tm-edit-tiddler","handleEditTiddler");
 this.preference=this.wiki.getTiddlerText(MODE)||this.wiki.getTiddlerText("$:/config/maans/repertoire/default-page-mode","spread");
 if(["auto","single","spread"].indexOf(this.preference)<0)this.preference="auto";
 this.setlistTitle=this.getAttribute("setlist","")||this.wiki.getTiddlerText(TEMP)||"";
 this.pieceTitle=this.getAttribute("piece","");this.singleRole=this.getAttribute("role","");
 this.activeItem="";this._notationChoice=Object.create(null);
 this.practiceEnabled=false;this.practiceMetronome=false;
 this.practiceMuteByItem=Object.create(null);this.practiceOpen=false;
 this._resize=this.updateMode.bind(this);
 this._orientation=this.updateMode.bind(this);
 this._boundKeys=this._onKeyDown.bind(this);
 host.addEventListener("keydown",this._boundKeys);
 this._swipeStart=this.onSwipeStart.bind(this);this._swipeEnd=this.onSwipeEnd.bind(this);
 host.addEventListener("pointerdown",this._swipeStart,{passive:true});host.addEventListener("pointerup",this._swipeEnd,{passive:true});
 var self=this;
 this._fullscreen=require("$:/plugins/huwiki/abc/fullscreen.js").mount({host:host,onExit:function(){self.setFullscreen(false);}});
 this._readerBoundary=function(event){
  if(!event||!event.detail)return;
  var delta=Number(event.detail.direction);
  if(delta!==1&&delta!==-1)return;
  event.stopPropagation();
  self.changeSong(delta,delta<0);
 };
 host.addEventListener("huwabc-reader-boundary",this._readerBoundary);
 if(this._win){
  this._win.addEventListener("resize",this._resize);
  this._win.addEventListener("orientationchange",this._orientation);
 }
 this.draw();
 if(startFullscreen)this.setFullscreen(true);
};
Book.prototype.handleEditTiddler=function(event){
 var title=event.param||event.tiddlerTitle,score=this._score;
 // A second click from the old menu must not open another draft while the
 // first request is being handed to TiddlyWiki's normal navigator.
 if(this._editReturn&&this._editReturn.source===title)return false;
 if(!score||score.title!==title)return true;
 var pager=this.pager(),story=this.getVariable("tv-story-list")||"$:/StoryList";
 var reader=score._reader?score._reader.snapshot():this._readerCarry;
 if(reader)reader=Object.assign({},reader,{controlsOpen:false});
 var state={source:title,item:this.activeItem,setlist:this.setlistTitle,
  reader:reader,
  anchor:pager&&pager.anchor?pager.anchor():null,
  fullscreen:this.host.classList.contains("huwrep-book-fullscreen"),
  story:story,sourceWasOpen:this.wiki.getTiddlerList(story).indexOf(title)>=0,
  draft:null};
 this._editReturn=state;
 // Release the old SVG, audio and observers before the draft editor renders.
 // Merely leaving ABC's reader otherwise leaves the fullscreen book on top.
 this.disposeScore();
 this.setFullscreen(false);
 this.host.classList.remove("huwrep-reader-active","huwrep-reader-practice");
 this.host.hidden=true;this.host.textContent="";
 // On physical iPads a draft rendered in the SAME frame as the old animated
 // score can exhaust WebKit's tab memory. Let the old SVG/audio layers be
 // painted away over two frames before the native navigator creates a draft.
 // The original edit event is forwarded once, from our parent (bypassing this
 // book's own handler), without creating another editor or changing the source.
 if(prefersFrameSeparatedEdit(this._win)&&this._win.requestAnimationFrame&&this.parentWidget){
  var self=this,win=this._win,parent=this.parentWidget;
  state.pendingNavigation=true;
  this._editRaf=win.requestAnimationFrame(function(){
   self._editRaf=win.requestAnimationFrame(function(){
    self._editRaf=null;
    if(self._editReturn!==state||!self.host||!self.host.isConnected)return;
    state.pendingNavigation=false;
    parent.dispatchEvent(event);
    self.queueEditorCheck();
   });
  });
  return false;
 }
 this.queueEditorCheck();
 return true; // Desktop handoff stays native and synchronous.
};
Book.prototype.queueEditorCheck=function(){
 if(!this._editReturn||this._editCheck||!this._win)return;
 var self=this;
 // The navigator creates/reuses the draft synchronously after our handler.
 // Inspect on the next turn, never between edit-focus and draft creation.
 this._editCheck=this._win.setTimeout(function(){
  self._editCheck=null;self.checkEditorReturn();
 },0);
};
Book.prototype.checkEditorReturn=function(){
 var state=this._editReturn;
 if(!state||state.pendingNavigation||!this.host||!this.host.isConnected)return;
 var draft=this.wiki.findDraft(state.source),story=this.wiki.getTiddlerList(state.story);
 if(draft&&story.indexOf(draft)>=0){state.draft=draft;return;}
 // Save/cancel replace the draft with the original in the story. If the song
 // was opened just for this edit, the book remains its one reader on return.
 if(!state.sourceWasOpen&&story.indexOf(state.source)>=0){
  this.wiki.addTiddler(new $tw.Tiddler(this.wiki.getTiddler(state.story),{
   title:state.story,list:story.filter(function(title){return title!==state.source;})
  }));
  // A StoryList write schedules TiddlyWiki's DOM refresh. Let it dispose the
  // temporary standalone reader before mounting the embedded score again.
  state.returning=true;this.queueEditorCheck();return;
 }
 this._editReturn=null;
 this.activeItem=state.item;this.setlistTitle=state.setlist;
 this._readerCarry=state.reader;this._returnPage=state.anchor;
 this.host.hidden=false;
 this.draw();
 this.setFullscreen(state.fullscreen);
};
Book.prototype.navigate=function(title){
 this.dispatchEvent({type:"tm-navigate",navigateTo:title,
  navigateFromTitle:this.getVariable("currentTiddler"),navigateFromNode:this,
  navigateSuppressNavigation:false});
};
Book.prototype.leave=function(title){
 this.setFullscreen(false);
 var story=this.getVariable("storyTiddler")||this.getVariable("currentTiddler");
 this.navigate(title);
 if(story&&story!==title)this.dispatchEvent({type:"tm-close-tiddler",param:story});
};
Book.prototype.selectSetlist=function(title){
 this.setlistTitle=title;this.activeItem="";this._youtubeView=false;
 this._enterDesk=false;this._firstPage=false;this.lastPage=false;
 this.wiki.addTiddler(new $tw.Tiddler({title:TEMP,type:"text/plain",text:title}));
 this.draw();
};
Book.prototype.changeFolderView=function(role){
 this._youtubeView=!this.pieceTitle&&role==="youtube";
 if(this.pieceTitle)this.singleRole=role;else model.setPresentation(this.wiki,this.setlistTitle,null,role);
 if(this.applySongPresentation())return;
 this.draw();
};
Book.prototype.changeItemView=function(role){
 this._youtubeView=!this.pieceTitle&&role==="youtube";
 if(this.pieceTitle)this.singleRole=role;
 else if(!this._youtubeView)model.setPresentation(this.wiki,this.setlistTitle,this.activeItem,role);
 if(this.applySongPresentation())return;
 this.draw();
};
function songChoice(choices,notation){
 if(!notation||notation.role==="youtube")return null;
 var exact=choices.find(function(choice){return choice.id===notation.songView||choice.id===notation.role;});
 if(exact)return exact;
 if(notation.format==="pdf")return choices.find(function(choice){return choice.kind==="pdf";})||null;
 return choices.find(function(choice){return choice.kind===(notation.role==="chord-stabs"?"chords":"notation");})||
  choices.find(function(choice){return choice.kind!=="pdf";})||null;
}
Book.prototype.applySongPresentation=function(){
 var session=this._songSession;if(!session||this._youtubeView)return false;
 var views=model.availableViews(this.wiki,session.title),notation=this.pieceTitle?
  views.find(function(view){return view.role===this.singleRole;})||views[0]:model.presentation(this.wiki,this.setlistTitle,this.activeItem);
 var selected=songChoice(session.choices,notation);if(!selected)return false;
 session.view=selected.id;this._selectedNotation=notation;
 if(this._songPlayer&&!this._songPlayer.setSongView(selected.id))return false;
 this.updateSongAgreement(notation);
 var select=this.host.querySelector('.huwrep-book-source');
 if(select){var set=this.wiki.getTiddler(this.setlistTitle),overrides={};try{overrides=JSON.parse(set&&set.fields['repertoire-overrides']||'{}');}catch(ignore){}
  select.value=this.pieceTitle?notation.role:overrides[this.activeItem]&&overrides[this.activeItem].sourceRole||'';}
 var caption=this.host.querySelector('.huwrep-book-source-caption');if(caption)caption.textContent='Visning: '+notation.label;
 // A presentation choice writes only the selected source role. Its own wiki
 // refresh must not tear down the ABC controller which is already playing.
 var saved=this.wiki.getTiddler(this.setlistTitle);if(saved)this._notationSavedSet=JSON.stringify(saved.fields);
 this.updateMode();return true;
};
Book.prototype.updateSongAgreement=function(notation){
 var row=this.host&&this.host.querySelector('.huwrep-book-agreement');if(!row)return;
 var agreement=model.effective(this.wiki,this.setlistTitle,this.activeItem,notation),record=this.wiki.getTiddler(notation&&notation.abcSourceTitle||name(this.wiki,this.activeItem)),fields=record&&record.fields||{};
 var values={key:agreement.key?(Number(fields['repertoire-capo'])>0?'Greb: ':'Toneart: ')+agreement.key:'',tempo:agreement.tempo?'Tempo: '+agreement.tempo:''};
 Object.keys(values).forEach(function(key){
  var node=row.querySelector('.huwrep-book-agreement-'+key);
  if(!node&&values[key]){node=el(this.document,'span','huwrep-book-agreement-'+key);row.insertBefore(node,row.firstChild);}
  if(node){node.textContent=values[key];node.hidden=!values[key];}
 },this);
 if(this._songSession)this._songSession.agreement=agreement;
};
Book.prototype.selectItem=function(title,last){
 var pages=this._score&&(this._score._readingPages||this._score._pager);
 this._enterDesk=!!(pages&&pages.isDesk&&pages.isDesk());
 var scrollToTitle=!this._enterDesk&&this.host&&this.host.getBoundingClientRect&&this.host.getBoundingClientRect().top<0;
 this.activeItem=title;this.lastPage=!!last;this._firstPage=!last;
 this.draw();
 if(scrollToTitle&&this.host.scrollIntoView)this.host.scrollIntoView({block:"start"});
};
Book.prototype.adjacentItem=function(delta){
 if(this.pieceTitle||(delta!==-1&&delta!==1))return null;
 var items=this._entries||model.entries(this.wiki,this.setlistTitle),index=items.indexOf(this.activeItem);
 return index>=0?items[index+delta]||null:null;
};
Book.prototype.changeSong=function(delta,last){
 var title=this.adjacentItem(delta);
 if(!title)return false;
 this.selectItem(title,!!last);
 if(this.document&&this.document.activeElement===this.document.body&&this.host&&this.host.focus)
  this.host.focus({preventScroll:true});
 return true;
};
Book.prototype.connectReadingPages=function(score){
 var book=this;
 score._bookNavigation={
  adjacent:function(delta){var item=book.adjacentItem(delta);return item?shortName(book.wiki,item):null;},
  change:function(delta){
   var pager=book.pager();
   return book._score===score&&!!(pager&&pager.info().count)&&book.changeSong(delta,delta<0);
  },
  jump:function(delta){return book.changeSong(delta,false);},
  ready:function(){if(book._score===score)book.applyEntry(book.pager());}
 };
};
Book.prototype.applyEntry=function(pager){
 if(!pager)return;
 var pages=this._score&&(this._score._readingPages||this._score._pager);
 if(this._enterDesk&&(this._pdfPager||pages&&pages.setDesk)){
  this._enterDesk=false;
  if(this._pdfPager)this.setFullscreen(true,false);else pages.setDesk(true);
 }
 if(!this.lastPage&&!this._firstPage)return;
 var info=pager.info();
 if(!info.count)return;
 var spread=this._pdfPager&&info.mode==="spread"?2:info.shown||1;
 var target=this.lastPage?Math.floor((info.count-1)/spread)*spread:0;
 this.lastPage=false;this._firstPage=false;
 if(info.page!==target+1)pager.go(target,false);
};
Book.prototype.openMiniMixer=function(anchor){
 if(this._score&&this._score.openMiniMixer)return this._score.openMiniMixer(anchor);
 if(this._videoMixer){this._videoMixer.show({anchor:anchor,floating:true});return;}
 var source=name(this.wiki,this.activeItem);
 if(this._video){this._video.destroy();this._video=null;}
 this._videoMixer=require("$:/plugins/huwiki/abc/floating-mixer.js").mount({host:this.host,wiki:this.wiki,title:source,source:"",videoOnly:true,initiallyVisible:false,initialFloating:true,onTransportState:function(playing){if(anchor){anchor.textContent=playing?"⏸":"▶";anchor.title=playing?"Pause · YouTube":"Afspil · YouTube";anchor.setAttribute("aria-label",anchor.title);anchor.setAttribute("aria-pressed",String(playing));}}});
 this._videoMixer.show({anchor:anchor,floating:true});
};
Book.prototype.onSwipeStart=function(event){
 this._swipe=null;
 if(this._pdfPager||event.pointerType!=="touch"||!event.isPrimary||!event.target||!event.target.closest(".huwrep-book-stage")||
  event.target.closest(".huwabc-turn-surface,button,input,select,textarea,a,[contenteditable=true]"))return;
 this._swipe={id:event.pointerId,x:event.clientX,y:event.clientY};
};
Book.prototype.onSwipeEnd=function(event){
 var start=this._swipe;this._swipe=null;
 if(!start||start.id!==event.pointerId)return;
 var dx=event.clientX-start.x,dy=event.clientY-start.y;
 if(Math.abs(dx)>85&&Math.abs(dx)>Math.abs(dy)*1.4)this.turn(dx>0?-1:1);
};
Book.prototype.pager=function(){
 if(this._songPlayer)return this._songPlayer.getPager?this._songPlayer.getPager():this._songPlayer.pager;
 if(this._pdfPager)return this._pdfPager;
 if(this._score&&this._score._readingPages&&!this._score._pager)return this._score._readingPages;
 return this._score&&this._score._pager&&this._score._pager.element&&this._score._pager.element.isConnected?
  this._score._pager:null;
};
Book.prototype.openScoreEditor=function(){
 var score=this._score;if(!score)return;
 if(score._reader&&score._reader.openEditor){score._reader.openEditor();return;}
 // Chord sheets use the compact player, but edit through the same native
 // draft handoff so returning restores this number and its music stand.
 this.wiki.addTiddler(new $tw.Tiddler({title:"$:/temp/huwiki/abc/edit-focus",text:JSON.stringify({title:score.title,fromNodebog:true})}));
 this.dispatchEvent({type:"tm-edit-tiddler",param:score.title,tiddlerTitle:score.title});
};
Book.prototype.updatePageChoice=function(info){
 var select=this._pageSelect;if(!select)return;
 var count=Math.max(0,Number(info&&info.count)||0);
 select.hidden=!count;select.disabled=!count;
 if(this._pageStatus)this._pageStatus.hidden=!!count;
 if(select._pageCount!==count){
  select.textContent="";select._pageCount=count;
  for(var i=0;i<count;i++)select.appendChild(choice(this.document,String(i),"Side "+(i+1)+" / "+count));
 }
 if(count){var value=String(Math.max(0,Math.min(count-1,Number(info.activePage||info.page||1)-1)));if(select.value!==value)select.value=value;}
};
Book.prototype.setFullscreen=function(active,requestNative){
 var host=this.host;
 host.classList.toggle("huwrep-book-fullscreen",active);
 var settings=host.querySelector(".huwrep-session-settings");
 if(settings)settings.open=false;
 var controls=host.querySelector(".huwrep-reading-controls");
 host.classList.remove("huwrep-show-reading-controls");
 if(controls)controls.setAttribute("aria-expanded","false");
 var button=host.querySelector(".huwrep-book-fullscreen-button");
 if(button){
  button.textContent=active?"⛶":"⛶";
  button.title=active?"Luk fuldskærm":"Fuldskærm";
  button.setAttribute("aria-label",button.title);
  button.setAttribute("aria-pressed",String(active));
 }
 if(this._fullscreen){
  if(active)this._fullscreen.enter(!!requestNative);
  else this._fullscreen.exit();
 }
 this.updateMode();
 return active;
};
Book.prototype.placeSongSelector=function(){
 var selector=this.host.querySelector('.huwrep-book-song-view');if(!selector)return;
 var active=this.host.classList.contains('huwrep-book-fullscreen'),dock=this.host.querySelector('.huwrep-book-song-view-dock');
 if(active){
  if(!dock){dock=el(this.document,'div','huwrep-book-song-view-dock');dock.style.cssText='padding:4px 8px;flex:0 0 auto;min-width:0';this._toolbar.after(dock);}
  dock.hidden=false;if(selector.parentNode!==dock)dock.appendChild(selector);selector.style.width='100%';
 }else{
  var row=this.host.querySelector('.huwrep-book-agreement');if(row&&selector.parentNode!==row)row.appendChild(selector);
  selector.style.width='';if(dock)dock.hidden=true;
 }
};
Book.prototype.updateMode=function(){
 if(!this.host||!this.host.isConnected||!this._win)return;
 var width=this._win.innerWidth,height=this._win.innerHeight;
 var mode=Layout.mode(this.preference,width,height),selector;
 var pager=this.pager();
 if(this._songSession){
  this.placeSongSelector();
  var selected=this._songSession.choices.find(function(choice){return choice.id===this._songSession.view;},this);
  if(pager&&selected&&selected.kind==='pdf'&&pager.setSpread)pager.setSpread(mode==='spread'?2:1);
  if(this._displayMode)this._displayMode.textContent=mode==='spread'?'To sider':'Én side';
  if(pager)this.applyEntry(pager);this.updateNavigation();return;
 }
 if(!pager){this.updateNavigation();return;}
 if(this._pdfPager){
  if(pager.setSpread)pager.setSpread(mode==="spread"?2:1);
  if(pager.setFullscreen)pager.setFullscreen(this.host.classList.contains("huwrep-book-fullscreen"));
  this.updatePDFStatus();this.updateNavigation();return;
 }
 this.host.classList.toggle('huwrep-book-one-page',pager.info().count===1);
 selector=pager===this._score._pager&&!this._scoreOwnsLayout&&pager.element.querySelector(".huwabc-page-select");
 if(selector&&selector.value!==mode){
  selector.value=mode;
  selector.dispatchEvent(new this._win.Event("change",{bubbles:true}));
 }
 if(this._displayMode){
  this._displayMode.textContent=mode==="spread"?"To sider":"Én side";
 }
 this.applyEntry(pager);
 if(this._returnPage&&pager.info().count>0){
  var anchor=this._returnPage;this._returnPage=null;
  if(!Number.isInteger(anchor.event)||!pager.revealOrdinal||!pager.revealOrdinal(anchor.event,true))
   pager.go(Number(anchor.page)||0,false);
 }
 this.updateNavigation();
};
Book.prototype.updateNavigation=function(){
 if(!this._previousPage||!this._nextPage)return;
 var all=this._entries||[],index=all.indexOf(this.activeItem),pager=this.pager(),info=pager&&pager.info(),ready=!pager||!!info.count;
 this.updatePageChoice(info);
 this._previousPage.disabled=!ready||index<=0&&(!info||info.page<=1);
 this._nextPage.disabled=!ready||index>=all.length-1&&(!info||info.page+info.shown-1>=info.count);
 if(!pager&&this._selectedNotation&&this._selectedNotation.role==="youtube"&&this._pageStatus)this._pageStatus.textContent="YouTube · "+(index+1)+" / "+all.length;
 if(info&&info.count&&this._pageStatus){var text="Side "+info.page+(info.shown>1?"–"+Math.min(info.count,info.page+info.shown-1):"")+" / "+info.count;if(this._pageStatus.textContent!==text)this._pageStatus.textContent=text;}
};
Book.prototype.updatePDFStatus=function(){
 var pager=this._pdfPager;if(!pager||!this.host)return;
 var info=pager.info();this.host.classList.toggle('huwrep-book-one-page',info.count===1);
 if(this._displayMode)this._displayMode.textContent=info.mode==="spread"?"To sider":"Én side";
 if(this._pageStatus)this._pageStatus.textContent=info.count?"Side "+info.page+(info.shown>1?"–"+Math.min(info.count,info.page+info.shown-1):"")+" / "+info.count:"PDF-noderne indlæses …";
 this.applyEntry(pager);
};
Book.prototype.turn=function(delta){
 var all=this._entries||(this.pieceTitle?[this.pieceTitle]:model.entries(this.wiki,this.setlistTitle));
 var i=all.indexOf(this.activeItem),pager=this.pager();
 if(i<0)return false;
 if(!pager){
  if(this._score&&this._selectedNotation&&this._selectedNotation.abc)return false;
  return this.changeSong(delta,delta<0);
 }
 var info=pager.info(),target=Layout.direction(info.page,info.count,info.shown,delta,i,all.length);
 if(target.kind==="page"){
  if(delta>0)pager.next();else pager.previous();
  this.updateNavigation();return true;
 }
 if(target.kind==="song")return this.changeSong(delta,delta<0);
 if(target.kind==="unready"&&this._pageStatus)this._pageStatus.textContent="Noderne indlæses …";
 return false;
};
Book.prototype.applyPractice=function(){
 var score=this._score,control=score&&score._accompControls;
 if(!control||!control.config||!control.setConfig)return;
 if(!this._practiceBaseline||!this._practiceWasEnabled){
  // Preserve the original mix, without modifying its tiddler.
  this._practiceBaseline=JSON.parse(JSON.stringify(control.config()));
 }
 var chosen=this.practiceMuteByItem[this.activeItem]||"";
 var token=JSON.stringify({enabled:this.practiceEnabled,metro:this.practiceMetronome,
  mute:chosen,item:this.activeItem});
 if(this._practiceAppliedKey===token)return;
 var next=Practice.overlay(this._practiceBaseline,{
  enabled:this.practiceEnabled,metronome:this.practiceMetronome,voice:chosen
 });
 this._practiceAppliedKey=token;
 this._practiceWasEnabled=!!this.practiceEnabled;
 // The existing ABC mixer updates independent GainNodes during playback,
 // including the metronome channel. The score's visual clock is untouched.
 control.setConfig(next,false);
 if(this._practiceControls&&this._practiceControls.status){
  this._practiceControls.status.textContent=this.practiceEnabled?
   (chosen?"Den valgte stemme er lydløs. ":"Alle noterede stemmer kan høres. ")+
   (this.practiceMetronome?"Metronom til. ":"Metronom fra. ")+
   "Nodefølget fortsætter under afspilning.":
   "Øvetilstand er slået fra. Den almindelige lydblanding er gendannet.";
 }
};
Book.prototype.syncPracticeVoices=function(){
 if(!this._practiceControls||!this._practiceScoreHost)return;
 var voices=Array.from(this._practiceScoreHost.querySelectorAll(".huwabc-voice-row[data-voice-index]"))
  .map(function(row){return {id:row.getAttribute("data-voice-index"),
   name:(row.querySelector(".huwabc-voice-name")||row).textContent.trim()};})
  .filter(function(v){return /^(?:0|[1-9]\d*)$/.test(v.id);});
 if(!voices.length)return;
 var signature=voices.map(function(v){return v.id+":"+v.name;}).join("|");
 if(this._practiceVoiceSignature===signature)return;
 this._practiceVoiceSignature=signature;
 var select=this._practiceControls.voice,doc=this.document,selected=this.practiceMuteByItem[this.activeItem]||"";
 select.textContent="";
 select.appendChild(choice(doc,"","Ingen – alle stemmer høres"));
 voices.forEach(function(v){select.appendChild(choice(doc,v.id,v.name));});
 if(selected&&!voices.some(function(v){return v.id===selected;})){
  this.practiceMuteByItem[this.activeItem]="";selected="";
 }
 select.value=this.practiceEnabled?selected:"";
 this.applyPractice();
};
Book.prototype.practicePanel=function(doc){
 var self=this,box=el(doc,"details","huwrep-book-practice");
 box.open=!!this.practiceOpen;
 box.appendChild(el(doc,"summary","","Spil selv · dæmp en stemme"));
 box.addEventListener("toggle",function(){self.practiceOpen=box.open;});
 var controls=el(doc,"div","huwrep-book-practice-controls");
 var enabledLabel=el(doc,"label","huwrep-book-practice-check");
 var enabled=el(doc,"input");enabled.type="checkbox";enabled.checked=!!this.practiceEnabled;
 enabledLabel.append(enabled,doc.createTextNode(" Øvetilstand aktiv"));controls.appendChild(enabledLabel);
 var metronomeLabel=el(doc,"label","huwrep-book-practice-check");
 var metronome=el(doc,"input");metronome.type="checkbox";
 metronome.checked=!!this.practiceMetronome;metronome.disabled=!this.practiceEnabled;
 metronomeLabel.append(metronome,doc.createTextNode(" Metronom"));controls.appendChild(metronomeLabel);
 var muteLabel=el(doc,"label","huwrep-book-practice-voice");
 muteLabel.appendChild(el(doc,"span","","Spil selv – dæmp denne stemme"));
 var voice=el(doc,"select","huwrep-input");
 voice.setAttribute("aria-label","Music Minus One: vælge stemme der skal være lydløs");
 voice.appendChild(choice(doc,"","Ingen – alle stemmer høres"));
 voice.value=this.practiceEnabled?(this.practiceMuteByItem[this.activeItem]||""):"";
 muteLabel.appendChild(voice);controls.appendChild(muteLabel);
 var status=el(doc,"p","huwrep-muted","Vælg metronom og en stemme. Nodefølget fortsætter, selv om stemmen er lydløs.");
 status.setAttribute("role","status");controls.appendChild(status);
 box.appendChild(controls);
 this._practiceControls={enabled:enabled,metronome:metronome,voice:voice,status:status};
 enabled.addEventListener("change",function(){
  self.practiceEnabled=enabled.checked;metronome.disabled=!self.practiceEnabled;
  voice.value=self.practiceEnabled?(self.practiceMuteByItem[self.activeItem]||""):"";
  self._practiceAppliedKey=null;self.applyPractice();
 });
 metronome.addEventListener("change",function(){
  self.practiceMetronome=metronome.checked;self._practiceAppliedKey=null;self.applyPractice();
 });
 voice.addEventListener("change",function(){
  self.practiceMuteByItem[self.activeItem]=voice.value;
  if(voice.value!==""){self.practiceEnabled=true;enabled.checked=true;metronome.disabled=false;}
  self._practiceAppliedKey=null;self.applyPractice();
 });
 return box;
};
Book.prototype.mountPageFooter=function(){
 var self=this,doc=this.document;
 var footer=el(doc,"nav","huwrep-book-footer");footer.setAttribute("aria-label","Sider og numre");this._toolbar.insertBefore(footer,this._toolbar.querySelector(".huwrep-book-fullscreen-button"));
 var prev=icon(doc,"Forrige side / nummer","‹",function(){self.turn(-1);},'huwrep-book-page-turn');
 var next=icon(doc,"Næste side / nummer","›",function(){self.turn(1);},'huwrep-book-page-turn');
 this._pageStatus=el(doc,"span","huwrep-muted huwrep-book-page-status","Sidevisning følger iPadens skærmretning");
 var pageChoice=this._pageSelect=el(doc,"select","huwrep-input huwrep-book-page-select");pageChoice.setAttribute("aria-label","Vælg side");pageChoice.hidden=true;pageChoice.disabled=true;
 pageChoice.addEventListener("change",function(){
  var pager=self.pager();if(!pager||!pager.info().count)return;
  var page=Number(pageChoice.value);
  if(pager.selectPage)pager.selectPage(page);else pager.go(page,true);
  self.updateNavigation();
 });
 this._previousPage=prev;this._nextPage=next;
 footer.append(prev,pageChoice,this._pageStatus,next);

};
Book.prototype.mountSongPlayer=function(stage,source,agreement,choices,selected){
 var self=this,wiki=this.wiki,doc=this.document,title=source.fields.title;
 var session=this._songSession={title:title,fields:source.fields,choices:choices,view:selected,agreement:agreement},token=this._mixerToken;
 var scoreHost=el(doc,'div','huwrep-book-score huwrep-book-song');stage.appendChild(scoreHost);this._scoreHost=scoreHost;
 var wait=el(doc,'p','huwrep-muted','Indlæser afspiller …');scoreHost.appendChild(wait);
 var wrapper=this._score={title:title,onDestroy:function(){if(wrapper._minimalPlayer)wrapper._minimalPlayer.destroy();wrapper._minimalPlayer=null;},
  openMiniMixer:function(anchor){return wrapper._minimalPlayer&&wrapper._minimalPlayer.openMixer(anchor);},
  openPrintPreview:function(context){var player=wrapper._minimalPlayer;if(!player)return false;if(player.openPrintPreview)return player.openPrintPreview(context);var pager=player.getPager?player.getPager():player.pager;return !!(pager&&pager.openPrintPreview&&pager.openPrintPreview(require('$:/plugins/huwiki/abc/jazz-font.js').css(),null,context));},
  refresh:function(changed){
   if(!wrapper._minimalPlayer)return false;
   var active=wrapper._minimalPlayer.getArrangement&&wrapper._minimalPlayer.getArrangement();
   if(active&&active.external&&changed[active.sourceTitle]){wrapper._minimalPlayer.refreshArrangement();self.updateSongAgreement(self._selectedNotation);}
   if(!changed[title])return false;
   var current=wiki.getTiddler(title);if(!current)return false;
   var Refresh=require('$:/plugins/huwiki/abc/refresh-policy.js'),plan=Refresh.plan(session.fields,current.fields);
   session.fields=current.fields;
   if(plan.source||plan.score||plan.audio||plan.live||plan.pages||plan.controls){
    wrapper._minimalPlayer.update(current.fields,current.fields['abc-source'],plan);
   }
   return false;
  }};
 Object.defineProperty(wrapper,'_pager',{get:function(){return wrapper._minimalPlayer&&(wrapper._minimalPlayer.getPager?wrapper._minimalPlayer.getPager():wrapper._minimalPlayer.pager);}});
 this.children=[];
 require('$:/plugins/huwiki/abc/loader.js').load().then(function(ABC){
  if(self._songSession!==session||self._mixerToken!==token||!scoreHost.isConnected)return;
  session.ABC=ABC;
  var current=wiki.getTiddler(title)||source;
  wait.remove();
  var player=require('$:/plugins/huwiki/abc/minimal-player.js').mount(scoreHost,{
   ABC:ABC,source:current.fields['abc-source'],fields:current.fields,wiki:wiki,
   prepareArrangement:function(resolved){
    var notation=model.availableViews(wiki,title).find(function(view){return view.songView===resolved.viewId;})||self._selectedNotation;
    session.agreement=model.effective(wiki,self.setlistTitle,self.activeItem,notation);
    var prepared=LiveScore.apply(ABC,resolved.source,session.agreement);
    return {source:prepared.source,fields:Object.assign({},resolved.fields,{'abc-source':prepared.source})};
   },
   onArrangementChange:function(){self.updateSongAgreement(self._selectedNotation);},
   audio:true,showTitle:false,paged:true,controlsHost:self._toolbar,shortcutHost:self.host,instrumentView:self._instrumentView,
   followChordsOnly:current.fields['repertoire-sheet-format']==='chords'||current.fields['abc-chords-overview']==='yes',
   sidebarMixer:true,mixerButton:true,mixerTitle:title,songView:session.view,songViewControls:false,
   onPageState:function(){if(self._songSession===session)self.updateNavigation();},
   onMixerChange:function(config){var t=wiki.getTiddler(title);if(t)wiki.addTiddler(new $tw.Tiddler(t,{'abc-accompaniment':JSON.stringify(require('$:/plugins/huwiki/abc/accompaniment.js').clean(config))}));},
   isCurrent:function(){return self._songSession===session&&self._mixerToken===token&&scoreHost.isConnected;}
  });
  self._songPlayer=wrapper._minimalPlayer=player;player.setSongView(session.view);self.updateSongAgreement(self._selectedNotation);
  self.updateMode();
 }).catch(function(error){if(self._songSession===session){wait.textContent='Afspilleren kunne ikke indlæses: '+error.message;wait.classList.add('huwrep-error');if(!wait.isConnected)scoreHost.appendChild(wait);}});
};
Book.prototype.mountScore=function(scoreHost,sourceTitle,agreement,row,audioOnly){
 var self=this,doc=this.document,wiki=this.wiki,host=this.host;
 this._practiceVoiceSignature="";
 try{
  var Score=require("$:/plugins/huwiki/abc/score-widget.js")["huwiki-abc"];
  var source=wiki.getTiddler(sourceTitle),f=source&&source.fields||{};
  var tree={type:"huwiki-abc",attributes:{tiddler:{type:"string",value:sourceTitle},view:{type:"string",value:f["repertoire-sheet-format"]==="chords"?"chords":"full"},embedded:{type:"string",value:"yes"},audio:{type:"string",value:"all"},"show-title":{type:"string",value:"no"}}};
  this._score=new Score(tree,{wiki:wiki,parentWidget:this,document:doc});
  if(!audioOnly)this.connectReadingPages(this._score);
  this._score._instrumentView=this._instrumentView;
  this._score._repertoireTransport=this._toolbar;
  this._score._repertoireSettings=this._performance.element;
  this._score._repertoireScore=function(ABC,abcSource){
   try{var prepared=LiveScore.apply(ABC,abcSource,agreement);if(self._scoreError){self._scoreError.remove();self._scoreError=null;}return prepared.source;}
   catch(error){if(!self._scoreError){self._scoreError=el(doc,"span","huwrep-book-transform-error");self._scoreError.setAttribute("role","alert");row.appendChild(self._scoreError);}self._scoreError.textContent="Spilleaftalen kunne ikke anvendes: "+error.message;return abcSource;}
  };
  this.children=[this._score];this._score.render(scoreHost,null);
  // The book owns reading/fullscreen. Never enter a second fullscreen layer
  // whose Vis/Øv mode would hide the shared player and the book's controls.
  if(this._score._reader&&this._score._reader.active)this._score._reader.exit({notify:false});
  this._scoreHost=scoreHost;
  var audio=this._performance.attach(this._score,scoreHost);
  this._practiceScoreHost=audio||scoreHost;
  var win=this._win;
  if(win&&win.MutationObserver){
   var sync=function(){
    var moved=self._performance&&self._performance.attach(self._score,scoreHost);
    if(moved){self._practiceScoreHost=moved;if(self._soundObserver){self._soundObserver.disconnect();self._soundObserver.observe(moved,{childList:true,subtree:true});}}
    self.updateMode();self.syncPracticeVoices();self.applyPractice();
   };
   this._observer=new win.MutationObserver(sync);this._observer.observe(scoreHost,{childList:true,subtree:true});
   if(audio){this._soundObserver=new win.MutationObserver(sync);this._soundObserver.observe(audio,{childList:true,subtree:true});}
  }
  this.updateMode();this.syncPracticeVoices();this.applyPractice();
 }catch(error){
  if(this._score){try{this._score.onDestroy();}catch(ignore){}this._score=null;}this.children=[];
  scoreHost.appendChild(el(doc,"p","huwrep-muted","Noderne kunne ikke vises: "+error.message));
  if(this._performance)this._performance.element.appendChild(el(doc,"p","huwrep-error","Afspilleren kunne ikke indlæses: "+error.message));
 }
};
Book.prototype.draw=function(){
 var self=this,doc=this.document,wiki=this.wiki,host=this.host;
 if(!host||this._editReturn)return;
 this.disposeScore();host.textContent="";
 this._scoreOwnsLayout=false;
 this._pageStatus=null;this._pageSelect=null;
 var sets=model.collections(wiki);
 if(!this.pieceTitle&&!sets.some(function(s){return s.fields.title===self.setlistTitle;}))
  this.setlistTitle=sets.length?sets[0].fields.title:"";
 var set=this.pieceTitle?null:model.collection(wiki,this.setlistTitle),all=this.pieceTitle?[this.pieceTitle]:set?model.entries(wiki,this.setlistTitle):[];
 this._entries=all;this._previousPage=null;this._nextPage=null;
 if(all.indexOf(this.activeItem)<0)this.activeItem=all.length?all[0]:"";
 this._instrumentView=null;
 try{
  var library=require('$:/plugins/huwiki/abc/instrument-view.js'),viewSet=this.pieceTitle?'':this.setlistTitle,viewItem=this.activeItem;
  if(library.create)this._instrumentView=library.create(Object.assign({id:library.current().id},model.notationSettings(wiki,viewSet,viewItem)),function(value){
   model.setNotationSettings(wiki,viewSet,viewItem,value);
   var saved=viewSet&&wiki.getTiddler(viewSet);self._notationSavedSet=saved?JSON.stringify(saved.fields):null;
  });
 }catch(ignore){}
 var index=all.indexOf(this.activeItem);
 var toolbar=this._toolbar=el(doc,"header","huwrep-book-header huwrep-compact-header");host.appendChild(toolbar);
 toolbar.appendChild(icon(doc,"Nodemapper og numre","←",function(){
  self.leave("HUWiki Repertoire – Start");
 }));
 host.classList.remove("huwrep-show-reading-controls");
 var fullscreen=host.classList.contains("huwrep-book-fullscreen");
 var fullScreenButton=icon(doc,fullscreen?"Luk fuldskærm":"Fuldskærm","⛶",function(){
  self.setFullscreen(!host.classList.contains("huwrep-book-fullscreen"),true);
 },"huwrep-book-fullscreen-button");
 fullScreenButton.setAttribute("aria-pressed",String(fullscreen));
 toolbar.appendChild(fullScreenButton);
 var settings=el(doc,"details","huwrep-session-settings"),settingsSummary=el(doc,"summary","","⋯");
 settingsSummary.title="Visning og udskrift";settingsSummary.setAttribute("aria-label","Visning og udskrift");settings.appendChild(settingsSummary);
 var settingsBody=el(doc,"div","huwrep-session-settings-body");settings.appendChild(settingsBody);toolbar.appendChild(settings);
 // One entry opens the active score immediately; publication scope belongs
 // inside the preview, never in an absolutely positioned submenu.
 function printContext(scope,instrumentId){
  var choices=[{value:'piece',label:'Dette nummer'}];
  var selectedCollection=wiki.getTiddler(self.setlistTitle),knownOrchestra=selectedCollection&&(selectedCollection.fields['repertoire-kind']==='orchestra'?selectedCollection.fields.title:selectedCollection.fields['orchestra-title']);
  var orchestras=model.orchestras(wiki).filter(function(o){return knownOrchestra?o.fields.title===knownOrchestra:!self.pieceTitle||model.items(wiki,o.fields.title).some(function(item){return item.fields['music-title']===self.pieceTitle;});});
  if(!orchestras.length&&!knownOrchestra)orchestras=model.orchestras(wiki);
  orchestras.forEach(function(o){choices.push({value:'repertoire:'+encodeURIComponent(o.fields.title),label:'Hele repertoiret'+(orchestras.length>1?' · '+(o.fields.name||o.fields.title):'')});});
  if(!self.pieceTitle){if(!selectedCollection||selectedCollection.fields['repertoire-kind']!=='orchestra')choices.push({value:'set',label:'Hele sættets noder'});choices.push({value:'agreements',label:selectedCollection&&selectedCollection.fields['repertoire-kind']==='orchestra'?'Repertoireoversigt og aftaler':'Sætliste og aftaler'});}
  choices.push({value:'cues',label:'Stiknoder og stemmer…'});
  var context={value:scope||'piece',choices:choices,beforeOpen:function(){self.setFullscreen(false);},onChange:function(value){choosePrint(value,instrumentId);}};
  if(scope==='set'||String(scope).startsWith('repertoire:')){
   context.instrumentLabel=scope==='set'?'Tonehøjde for hele sættet':'Tonehøjde for hele repertoiret';
   context.instrumentId=instrumentId||'current';
   context.instrumentOptions=[['current','Hvert nummers nodeindstillinger'],['c','C-partitur · klingende toner'],['written','Skrevne stemmer · instrumenternes egne tonearter'],['bb','Hele partituret +2 halvtoner (B♭)'],['eb','Hele partituret −3 halvtoner (E♭)'],['ebalto','Hele partituret +9 halvtoner (E♭ alto)']];
   context.onInstrument=function(value){choosePrint(scope,value);};
  }
  return context;
 }
 function choosePrint(scope,instrumentId){
  settings.open=false;
  if(scope==='cues'){self.setFullscreen(false);if(self.pieceTitle){wiki.setText('$:/temp/huwiki/abc/cue-selection','text',undefined,self.pieceTitle);self.navigate(Printing.cueLabel(wiki)==='Cue sheets and parts'?'Cue sheets and parts':'Stiknoder');}else Printing.cues(wiki,self.setlistTitle,self);return;}
  if(scope==='set'||scope==='agreements'||String(scope).startsWith('repertoire:')){
   self.setFullscreen(false);
   var result=Printing.open(wiki,String(scope).startsWith('repertoire:')?decodeURIComponent(scope.slice(11)):self.setlistTitle,self,{scores:scope!=='agreements',instrumentId:instrumentId||'current',printContext:printContext(scope,instrumentId)});
   if(result&&result.error&&self._win&&self._win.alert)self._win.alert(result.error);
   return;
  }
  var context=printContext('piece');
  if(self._selectedNotation&&self._selectedNotation.pdf){Printing.singlePdf(self,self._selectedNotation.pdf,shortName(wiki,self.activeItem),context);return;}
  printDisplayedScore(self,context);
 }
 var printButton=icon(doc,'Udskriv','',function(){choosePrint('piece');},'huwrep-print-score');
 printButton.innerHTML=printerIcon;
 printButton.setAttribute('aria-label','Udskriv');toolbar.insertBefore(printButton,settings);
 settingsBody.appendChild(btn(doc,'Gem PDF',function(){choosePrint('piece');},'huwrep-save-pdf'));
 if(!this.pieceTitle&&wiki.getTiddler("$:/plugins/huwiki/site-publisher"))settingsBody.appendChild(btn(doc,"Udgiv site",function(){
  self.setFullscreen(false);
  var result=Printing.open(wiki,self.setlistTitle,self,{scores:true,site:true,instrumentId:"current"});
  if(result&&result.error&&self._win&&self._win.alert)self._win.alert(result.error);
 }));
 var selector=el(doc,"select","huwrep-input huwrep-book-select");
 selector.setAttribute("aria-label","Vælg sætliste");
 sets.forEach(function(s){
  var orch=wiki.getTiddler(s.fields["orchestra-title"]);
  selector.appendChild(choice(doc,s.fields.title,(orch?.fields.name||"Orkester")+" · "+(s.fields.name||s.fields.title)));
 });
 selector.value=this.setlistTitle;
 selector.addEventListener("change",function(){self.selectSetlist(this.value);});
 if(!this.pieceTitle)settingsBody.appendChild(selector);
 var folderView=el(doc,"select","huwrep-input huwrep-book-folder-view");folderView.setAttribute("aria-label","Visning for hele nodemappen");
 var folderRoles=new Map();all.forEach(function(id){model.availableViews(wiki,id).forEach(function(v){if(!folderRoles.has(v.role))folderRoles.set(v.role,v.label);});});
 var currentRole=this._youtubeView?"youtube":set&&set.fields["repertoire-source-role"]||wiki.getTiddlerText("$:/config/maans/repertoire/default-source-role","");
 if(!currentRole){var automatic=choice(doc,"","Foretrukken visning · efter nummerets noder");automatic.disabled=true;folderView.appendChild(automatic);}
 ["lyrics","chords","notation","leadsheet","guitar","chord-stabs","score","abc","pdf","youtube"].concat(Array.from(folderRoles.keys())).filter(function(role,i,allRoles){return allRoles.indexOf(role)===i;}).forEach(function(role){if(folderRoles.has(role))folderView.appendChild(choice(doc,role,"Foretrukken visning · "+folderRoles.get(role)));});
 if(currentRole&&!folderRoles.has(currentRole)){var unavailable=choice(doc,currentRole,"Visning · "+(model.viewLabels[currentRole]||currentRole)+" (ikke tilgængelig)");unavailable.disabled=true;folderView.appendChild(unavailable);}
 folderView.value=currentRole;folderView.addEventListener("change",function(){self.changeFolderView(folderView.value);});if(!this.pieceTitle)settingsBody.appendChild(folderView);
 var mode=el(doc,"select","huwrep-input huwrep-book-view");
 mode.setAttribute("aria-label","Visning på iPad");
 [["auto","Automatisk efter skærmretning"],["single","Én side"],["spread","To sider"]].forEach(function(x){mode.appendChild(choice(doc,x[0],x[1]));});
 mode.value=this.preference;
 mode.addEventListener("change",function(){
  self.preference=this.value;
  wiki.addTiddler(new $tw.Tiddler({title:MODE,type:"text/plain",text:this.value}));
  self.updateMode();
 });
 settingsBody.appendChild(mode);
 this._displayMode=el(doc,"span","huwrep-muted huwrep-book-mode","");settingsBody.appendChild(this._displayMode);
 settingsBody.appendChild(btn(doc,"Redigér sætlister og spilleaftaler",function(){self.leave("Repertoire – Sætlister");}));
 var header=el(doc,"div","huwrep-book-heading");toolbar.appendChild(header);
 if(!all.length){
  header.appendChild(el(doc,"h2","","Sætlisten er tom"));
  host.appendChild(el(doc,"p","huwrep-muted","Vælg en sætliste med numre i Repertoireværkstedet."));
  return;
 }
 header.appendChild(el(doc,"h2","",shortName(wiki,this.activeItem)));
 header.appendChild(el(doc,"span","huwrep-muted",(index+1)+" / "+all.length+" numre"));
 if(all.length>1){
  var songNav=el(doc,"nav","huwrep-song-nav");songNav.setAttribute("aria-label","Numre i sættet");
  [-1,1].forEach(function(delta){
   var item=self.adjacentItem(delta),label=delta<0?"Forrige nummer":"Næste nummer",direction=delta<0?"prev":"next";
   var button=icon(doc,label+(item?" · "+shortName(wiki,item):""),delta<0?"⏮︎":"⏭︎",function(){
    if(self.changeSong(delta,false)){
     var group=self.host.querySelector(".huwrep-song-nav");
     var focus=group&&(group.querySelector(".huwrep-song-"+direction+":enabled")||group.querySelector("button:enabled"));
     if(focus)focus.focus({preventScroll:true});
    }
   },"huwrep-song-"+direction);
   button.disabled=!item;songNav.appendChild(button);
  });
  toolbar.appendChild(songNav);
 }
 var listBox=el(doc,"aside","huwrep-book-list");listBox.hidden=true;
 listBox.setAttribute("aria-label","Numre i den aktuelle sætliste");host.appendChild(listBox);
 var listToggle=icon(doc,"Nummerliste","☷",function(){
  listBox.hidden=!listBox.hidden;
  listToggle.setAttribute("aria-expanded",String(!listBox.hidden));
  if(!listBox.hidden)search.focus();
 });
 listToggle.setAttribute("aria-expanded","false");if(all.length>1)toolbar.insertBefore(listToggle,settings);
 this._dismissPopups=require("$:/plugins/huwiki/abc/popup-behavior.js").bind(host,{
  detailsSelector:".huwrep-session-settings[open],.huwrep-note-settings[open]",
  onPointer:function(target){if(!listBox.contains(target)&&!listToggle.contains(target)){listBox.hidden=true;listToggle.setAttribute("aria-expanded","false");}}
 });

 var title=el(doc,"div","huwrep-book-list-heading");
 title.appendChild(el(doc,"strong","","Numre i sætlisten"));
 title.appendChild(btn(doc,"Luk ×",function(){
  listBox.hidden=true;listToggle.setAttribute("aria-expanded","false");
 }));
 listBox.appendChild(title);
 var search=el(doc,"input","huwrep-input huwrep-book-list-search");
 search.type="search";search.placeholder="Find et nummer…";
 search.setAttribute("aria-label","Søg i sætlisten");
 listBox.appendChild(search);
 var list=el(doc,"nav","huwrep-book-list-items");listBox.appendChild(list);
 all.forEach(function(id,i){
  var b=btn(doc,(i+1)+". "+shortName(wiki,id),function(){
   listBox.hidden=true;self.selectItem(id,false);
  },id===self.activeItem?"huwrep-primary":"");
  b.setAttribute("aria-current",id===self.activeItem?"true":"false");
  list.appendChild(b);
 });
 search.addEventListener("input",function(){
  var q=search.value.trim().toLocaleLowerCase();
  Array.from(list.children).forEach(function(b){b.hidden=!b.textContent.toLocaleLowerCase().includes(q);});
 });
 var row=el(doc,"div","huwrep-book-agreement"),agreement=model.effective(wiki,this.setlistTitle,this.activeItem);
 var agreementSource=wiki.getTiddler(name(wiki,this.activeItem)),agreementFields=agreementSource&&agreementSource.fields||{};
 if(agreement.key)row.appendChild(el(doc,"span","huwrep-book-agreement-key",(Number(agreementFields["repertoire-capo"])>0?"Greb: ":"Toneart: ")+agreement.key));
 if(agreement.tempo)row.appendChild(el(doc,"span","huwrep-book-agreement-tempo","Tempo: "+agreement.tempo));
 if(agreement.form)row.appendChild(el(doc,"span","huwrep-book-form","Form: "+agreement.form));
 if(agreement.instrumentation)row.appendChild(el(doc,"span","huwrep-book-form","Instrumentering: "+agreement.instrumentation));
 if(agreement.cues)row.appendChild(el(doc,"span","huwrep-book-form","Tegn: "+agreement.cues));
 if(row.childNodes.length)host.appendChild(row);
 var stage=el(doc,"main","huwrep-book-stage");host.appendChild(stage);
 var source=wiki.getTiddler(name(wiki,this.activeItem)),f=source&&source.fields;
 var notation=source?model.presentation(wiki,this.setlistTitle,this.activeItem):{abc:false,pdf:"",role:"",format:""};
 var variants=source?model.availableViews(wiki,source):[];
 this._notationSignature=notationSignature(variants);
 // A video choice in a tune book follows navigation without rewriting song overrides.
 if(this._youtubeView&&!this.pieceTitle)notation=variants.find(function(v){return v.role==="youtube";})||{abc:false,pdf:"",role:"youtube",format:"youtube",missing:true};
 if(this.pieceTitle){
  var wanted=this.singleRole||wiki.getTiddlerText("$:/config/maans/repertoire/default-source-role","");
  var linkedScore=wanted==="score"&&f["repertoire-score-source"]&&variants.find(function(v){return v.role==="abc"&&v.sourceTitle===f["repertoire-score-source"];});
  notation=variants.find(function(v){return v.role===wanted;})||linkedScore||variants.find(function(v){return v.role==="leadsheet";})||variants[0]||{abc:false,pdf:"",role:"",format:"",missing:true};
 }
 if(notation.label&&!notation.missing){row.appendChild(el(doc,"span","huwrep-book-source-caption",(notation.role==="youtube"?"Visning: ":"Noder: ")+notation.label));if(!row.isConnected)host.insertBefore(row,stage);}
 var overrides={};try{overrides=JSON.parse(set&&set.fields["repertoire-overrides"]||"{}");}catch(ignore){}
 var itemRole=this.pieceTitle?notation.role:this._youtubeView?"youtube":overrides[this.activeItem]&&overrides[this.activeItem].sourceRole||"";
 if(variants.length||notation.role){
  var sourceSelect=el(doc,"select","huwrep-input huwrep-book-source");sourceSelect.setAttribute("aria-label","Visning for dette nummer");
  if(!this.pieceTitle)sourceSelect.appendChild(choice(doc,"","Følg mappens foretrukne visning"));
  variants.forEach(function(v){sourceSelect.appendChild(choice(doc,v.role,(v.role==="youtube"?"":"Noder · ")+v.label));});
  if(itemRole&&!variants.some(function(v){return v.role===itemRole;})){var unavailable=choice(doc,itemRole,"Dette nummer · "+(model.viewLabels[itemRole]||itemRole)+" (ikke tilgængelig)");unavailable.disabled=true;sourceSelect.appendChild(unavailable);}
  sourceSelect.value=itemRole;sourceSelect.addEventListener("change",function(){self.changeItemView(sourceSelect.value);});settingsBody.insertBefore(sourceSelect,settingsBody.firstChild);
 }
 // One canonical ABC stays mounted while its lyric/chart/PDF view changes.
 // Legacy single-part ABC+PDF songs use this path too, retaining their labels.
 var songChoices=source?SongViews.choices(wiki,f):[],canonicalAbc=f&&String(f['abc-source']||'').trim();
 var hasSongViews=canonicalAbc&&songChoices.length>1&&(f['repertoire-song-views']||
  !f['abc-ensemble-data']&&singlePartNotation({abc:true},f)&&songChoices.some(function(view){return view.kind==='pdf';}));
 if(hasSongViews&&notation.role!=='youtube'&&!notation.missing&&(!notation.abc||notation.sourceTitle===f.title||notation.songView)){
  var selectedSongView=songChoice(songChoices,notation);
  if(selectedSongView){
   this._selectedNotation=notation;this._performance=null;
   if(sourceSelect){sourceSelect.classList.add('huwrep-book-song-view');row.appendChild(sourceSelect);if(!row.isConnected)host.insertBefore(row,stage);}
   this.mountSongPlayer(stage,source,agreement,songChoices,selectedSongView.id);
   this.mountPageFooter();this.updateMode();return;
  }
 }
 // The structured ABC reader owns its transport, parts and practice controls.
 // Keep this book's existing per-number source selector and PDF alternatives.
 var ensemble=notation.abc&&wiki.getTiddler(notation.sourceTitle||source.fields.title);
 if(ensemble&&ensemble.fields["repertoire-sheet-format"]!=="chords"&&(ensemble.fields["abc-ensemble-data"]||new Set(Array.from(String(ensemble.fields["abc-source"]||"").matchAll(/(?:^V:\s*|\[V:\s*)([^\s\]]+)/gm),function(m){return m[1];})).size>1)){
  this._selectedNotation=notation;this._scoreOwnsLayout=true;this._performance=null;
  mode.hidden=true;this._displayMode.hidden=true;
  var Score=require("$:/plugins/huwiki/abc/score-widget.js")["huwiki-abc"];
  var scoreHost=el(doc,"div","huwrep-book-score");stage.appendChild(scoreHost);
  this._score=new Score({type:"huwiki-abc",attributes:{tiddler:{type:"string",value:ensemble.fields.title},view:{type:"string",value:"minimal"}}},{wiki:wiki,parentWidget:this,document:doc});
  this.connectReadingPages(this._score);
  this._score._printContext=printContext('piece');this.children=[this._score];this._score.render(scoreHost,null);this._scoreHost=scoreHost;
  this.updateMode();
  return;
 }
 var audioView=notation.role==="youtube"?null:notation.abc?notation:variants.find(function(v){return notation.role==="guitar"&&v.role==="chord-stabs"||notation.role==="score"&&v.role==="abc";})||variants.find(function(v){return v.role==="leadsheet";})||variants.find(function(v){return v.abc;});
 this._selectedNotation=notation;
 if(notation.abc)toolbar.insertBefore(icon(doc,"Redigér ABC-noder","✎",function(){self.openScoreEditor();},"huwrep-edit-score"),settings);
 this._performance=Performance.create(this,notation,audioView);host.insertBefore(this._performance.element,stage);
 // Playback opens the mixer; no separate toolbar button is needed.
 if(!audioView){
  var videoPlay=icon(doc,"Afspil · YouTube","▶",function(){self.openMiniMixer(videoPlay);if(self._videoMixer){self._videoMixer.selectTab("youtube");self._videoMixer.togglePlayback();}},"huwrep-video-play");
  toolbar.insertBefore(videoPlay,settings);
 }
 var noteSource=notation.abc&&wiki.getTiddler(notation.sourceTitle||source.fields.title),noteFields=noteSource&&noteSource.fields||{};
 var singlePart=singlePartNotation(notation,noteFields);
 if(notation.abc&&!singlePart){try{self._instrumentView=require("$:/plugins/huwiki/abc/instrument-view.js").create({id:"c"});}catch(ignore){}}
 // A PDF audio source never grants editing tools for the visible PDF.
 var noteMenu=el(doc,"details","huwrep-note-settings"),noteSummary=el(doc,"summary","","♯");
 noteSummary.title="Nodeindstillinger · toneart, capo og tabulatur";noteSummary.setAttribute("aria-label",noteSummary.title);noteMenu.appendChild(noteSummary);
 var noteBody=el(doc,"div","huwrep-note-settings-body");noteMenu.appendChild(noteBody);if(singlePart)toolbar.insertBefore(noteMenu,settings);
 noteMenu.addEventListener("toggle",function(){if(noteMenu.open){settings.open=false;host.classList.remove("huwrep-show-reading-controls");}});
 settings.addEventListener("toggle",function(){if(settings.open)noteMenu.open=false;});
 noteMenu.addEventListener("keydown",function(event){if(event.key==="Escape"){noteMenu.open=false;noteSummary.focus();event.stopPropagation();}});
 if(singlePart){
  self._notationControls=(self._instrumentView||require("$:/plugins/huwiki/abc/instrument-view.js")).mount(noteBody,{wiki:wiki,key:noteFields["abc-key"]||(/^K:\s*(.+)$/m.exec(noteFields["abc-source"]||"")||[])[1]});
  noteBody.appendChild(el(doc,'small','huwrep-muted',this.pieceTitle?'Kun dette nummer.':'Kun dette nummer i sættet.'));

 }
 if(audioView){
  var readingControls=btn(doc,"Flere lydindstillinger",function(){
   var open=host.classList.toggle("huwrep-show-reading-controls");
   readingControls.setAttribute("aria-expanded",String(open));
   if(open){settings.open=false;noteMenu.open=false;}
  },"huwrep-reading-controls");
  readingControls.setAttribute("aria-expanded","false");
  settingsBody.appendChild(readingControls);
 }
 if(notation.abc){
  var fit=btn(doc,"Hele siden",function(){
   self.fitWholePage=host.classList.toggle("huwrep-fit-whole-page");
   fit.setAttribute("aria-pressed",String(self.fitWholePage));
  },"huwrep-reading-fit");
  host.classList.toggle("huwrep-fit-whole-page",!!this.fitWholePage);
  fit.setAttribute("aria-pressed",String(!!this.fitWholePage));
  settingsBody.appendChild(fit);
 }
 var selected=notation.format;
 // Keep video editing next to the other presentation choices.
 if(source){
  var videoEdit=el(doc,'details','huwrep-video-edit');videoEdit.appendChild(el(doc,'summary','',model.video(wiki,source).id?'Skift YouTube-video':'Tilføj YouTube-video'));
  var videoLabel=el(doc,'label','','Link til YouTube-video'),videoInput=el(doc,'input','huwrep-input');videoInput.type='url';videoInput.value=f['repertoire-youtube']||'';videoInput.placeholder='https://www.youtube.com/watch?v=…';videoInput.setAttribute('aria-label','Link til YouTube-video');videoLabel.appendChild(videoInput);videoEdit.appendChild(videoLabel);
  var videoError=el(doc,'p','huwrep-error');videoError.setAttribute('role','alert');videoEdit.appendChild(videoError);
  videoEdit.appendChild(btn(doc,'Gem videolink',function(){try{model.setVideo(wiki,source.fields.title,videoInput.value);self.draw();}catch(error){videoError.textContent=error.message;}}));settingsBody.appendChild(videoEdit);
 }
 host.classList.toggle('huwrep-video-active',selected==='youtube');
 if(selected==='youtube'&&!notation.missing){
  this._performance.element.hidden=true;
  this._video=require('$:/plugins/huwiki/repertoire/youtube-video.js').mount(stage,{video:notation.video,title:shortName(wiki,this.activeItem)});
 }else if(notation.missing&&notation.role){
  stage.appendChild(el(doc,"p","huwrep-muted huwrep-book-source-unavailable",(model.viewLabels[notation.role]||"Denne nodevisning")+" findes endnu ikke til dette nummer. Vælg en af nummerets tilgængelige visninger ovenfor."));
 }else if(selected==="pdf"&&notation.pdf){
  var pdfHost=el(doc,"section","huwrep-book-pdf");stage.appendChild(pdfHost);
  var PDF=require("$:/plugins/huwiki/repertoire/pdf-score.js");
  this._pdfPager=PDF.mount(pdfHost,{wiki:wiki,source:notation.pdf,title:shortName(wiki,this.activeItem),spread:Layout.mode(this.preference,this._win.innerWidth,this._win.innerHeight)==="spread"?2:1,
   adjacent:function(delta){var other=self.adjacentItem(delta);return other?shortName(wiki,other):null;},
   onState:function(){self.updatePDFStatus();self.updateNavigation();},onBoundary:function(direction){self.changeSong(direction,direction<0);},isFullscreen:function(){return host.classList.contains("huwrep-book-fullscreen");},onFullscreen:function(exit){return self.setFullscreen(!exit&&!host.classList.contains("huwrep-book-fullscreen"),!exit);}});
  if(audioView){var audioOnly=el(doc,"div","huwrep-audio-only");audioOnly.hidden=true;stage.appendChild(audioOnly);host.insertBefore(this.practicePanel(doc),stage);this.mountScore(audioOnly,audioView.sourceTitle,agreement,row,true);}
 }else if(notation.abc){
  host.insertBefore(this.practicePanel(doc),stage);
  var scoreHost=el(doc,"div","huwrep-book-score");stage.appendChild(scoreHost);
  this.mountScore(scoreHost,notation.sourceTitle||source.fields.title,agreement,row,false);
 }else{
  var imageTitle=f&&f["repertoire-image"]||"";
  var image=wiki.getTiddler(imageTitle)||source;
  var imageFields=image&&image.fields||{};
  var imageSrc="";
  if(/^image\//.test(imageFields.type||"")){
   var data=imageFields.text||"";
   if(/^data:image\//.test(data))imageSrc=data;
   else if(imageFields._canonical_uri&&/^https?:\/\//.test(imageFields._canonical_uri))imageSrc=imageFields._canonical_uri;
   else if(data&&!/^image\/svg\+xml$/.test(imageFields.type))imageSrc="data:"+imageFields.type+";base64,"+data;
   else if(data)imageSrc="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(data);
  }else if(imageTitle&&/^https?:\/\//.test(imageTitle)){imageSrc=imageTitle;}
  if(imageSrc){
   var img=el(doc,"img","huwrep-book-image");img.alt=shortName(wiki,this.activeItem);
   img.src=imageSrc;stage.appendChild(img);
  }else{
   stage.appendChild(el(doc,"p","huwrep-muted","Ingen ABC-noder eller scannet nodebillede knyttet til melodien. Aftalerne kan stadig læses her."));
  }
  if(source)stage.appendChild(btn(doc,"Åbn melodien",function(){self.navigate(source.fields.title);}));
 }
 this.mountPageFooter();
 var practice=host.querySelector(".huwrep-book-practice");if(practice)this._performance.element.appendChild(practice);
 this.updateMode();
};
Book.prototype.refresh=function(changed){
 changed=changed||{};
 if(changed[this.setlistTitle]&&this._notationSavedSet){
  var saved=this.wiki.getTiddler(this.setlistTitle);
  if(saved&&JSON.stringify(saved.fields)===this._notationSavedSet){changed=Object.assign({},changed);delete changed[this.setlistTitle];}
  this._notationSavedSet=null;
 }
 if(this._editReturn){
  var state=this._editReturn;
  if(state.pendingNavigation)return false;
  if(!state.draft||changed[state.draft]||changed[state.source]||changed[state.story])this.queueEditorCheck();
  return false;
 }
 var titles=Object.keys(changed||{});
 if(changed[this.setlistTitle]&&!this.pieceTitle){this.draw();return true;}
 if(titles.some(function(title){return title.indexOf("Repertoire/")===0;})){
  this.draw();return true;
 }
 if(changed["$:/config/maans/repertoire/default-source-role"]){this.draw();return true;}
 var canonicalTitle=name(this.wiki,this.activeItem);
 // The mixer can add a YouTube reference on first use. Refresh the source
 // choices without destroying the ensemble player that is starting audio.
 if(changed[canonicalTitle]&&this._score&&this._score._minimalPlayer&&this._score._minimalPlayer.session){
  var currentViews=model.availableViews(this.wiki,canonicalTitle),sourceChoice=this.host.querySelector('.huwrep-book-source');
  if(currentViews.some(function(v){return v.role==='abc';})&&sourceChoice){
   var selectedRole=sourceChoice.value;
   sourceChoice.textContent='';
   if(!this.pieceTitle)sourceChoice.appendChild(choice(this.document,'','Følg mappens foretrukne visning'));
   currentViews.forEach(function(v){sourceChoice.appendChild(choice(sourceChoice.ownerDocument,v.role,(v.role==='youtube'?'':'Noder · ')+v.label));});
   sourceChoice.value=selectedRole;this._notationSignature=notationSignature(currentViews);
  }
 }
 if(changed[canonicalTitle]&&this._notationSignature!==notationSignature(model.availableViews(this.wiki,canonicalTitle))){this.draw();return true;}
 if(this._score&&this._score.title!==canonicalTitle&&changed[canonicalTitle]){this.draw();return true;}
 if(this._video&&changed[canonicalTitle]){this.draw();return true;}
 if(this._pdfPager){
  var sourceTitle=name(this.wiki,this.activeItem),source=this.wiki.getTiddler(sourceTitle),asset=source&&source.fields["repertoire-pdf"];
  if(changed[sourceTitle]||asset&&changed[asset]){this.draw();return true;}
 }
 if(this._score&&this._score.refresh){
  try{return !!this._score.refresh(changed);}catch(_ignored){return false;}
 }
 return false;
};
Book.prototype._onKeyDown=function(event){
 if((this.pager()||this._entries&&this._entries.length>1)&&!event.defaultPrevented&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey){
  var target=event.target,tag=String(target&&target.tagName||"").toUpperCase();
  if(!/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(tag)&&!(target&&target.isContentEditable)){
   var delta=/^(ArrowRight|PageDown)$/.test(event.key)||this._pdfPager&&event.key===" "?1:/^(ArrowLeft|PageUp)$/.test(event.key)?-1:0;
   if(delta){event.preventDefault();event.stopPropagation();this.turn(delta);return;}
   if(this.pager()&&(event.key==="Home"||event.key==="End")){
    event.preventDefault();event.stopPropagation();var pager=this.pager(),info=pager.info(),spread=info.shown||1;
    pager.go(event.key==="Home"?0:Math.floor(Math.max(0,info.count-1)/spread)*spread,false);return;
   }
  }
 }
 if(event.key==="Escape"&&this.host&&this.host.classList.contains("huwrep-book-fullscreen")){
  this.setFullscreen(false);return;
 }
};
exports.singlePartNotation=singlePartNotation;
exports["huwiki-repertoire-book"]=Book;
})();
