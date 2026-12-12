/*\
title: $:/plugins/huwiki/abc/projector.js
type: application/javascript
module-type: library
\*/
(function(){
'use strict';
var ChordOverview=require('$:/plugins/huwiki/abc/chord-overview.js');
var Sources=require('$:/plugins/huwiki/abc/projector-sources.js');
var STATE_TITLE='$:/temp/huwabc/projector';
var WINDOW_ID='huwabc-music-projector';
var WINDOW_TEMPLATE='$:/plugins/huwiki/abc/projector-window';
var owners=new WeakMap(),serial=0;
function english(language){return /^(?:en(?:-|$)|\$:\/languages\/en(?:-|$))/i.test(String(language||''));}
function text(value){return typeof value==='string'?value:'';}
function integer(value){var n=Number(value);return Number.isInteger(n)&&n>0?n:null;}
function hasSourceChar(value){return !!value&&Object.prototype.hasOwnProperty.call(value,'sourceChar');}
function sourceChar(value){return Number.isInteger(value)&&value>=0?value:null;}
function readText(wiki,title){return wiki&&typeof wiki.getTiddlerText==='function'?wiki.getTiddlerText(title,''):'';}
function httpsUrl(value){
 value=text(value).trim();
 if(!/^https:\/\//i.test(value))return '';
 try{var url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password?url.href:'';}catch(ignore){return '';}
}
function imageUrl(value){
 value=text(value).trim();
 return httpsUrl(value)||(/^data:image\/(?:png|jpeg|gif|webp|avif);base64,[a-z0-9+/=\s]+$/i.test(value)?value:'');
}
function timelineValid(timeline){
 if(!timeline||!timeline.ok||!Array.isArray(timeline.entries)||!timeline.entries.length||!(timeline.duration>0))return false;
 var previous=-1,seen=Object.create(null);
 return timeline.entries.every(function(entry){
  if(!entry||!integer(entry.bar)||!integer(entry.occurrence)||!Number.isFinite(entry.milliseconds)||entry.milliseconds<0||entry.milliseconds<=previous||entry.milliseconds>=timeline.duration)return false;
  var key=entry.bar+':'+entry.occurrence;if(seen[key])return false;
  seen[key]=true;previous=entry.milliseconds;return true;
 });
}
function anchorSlides(slides,timeline){
 if(!timelineValid(timeline))return false;
 var anchors=Object.create(null),previous=-1;
 timeline.entries.forEach(function(entry,index){anchors[entry.bar+':'+entry.occurrence]={entry:entry,end:index+1<timeline.entries.length?timeline.entries[index+1].milliseconds:timeline.duration};});
 function resolve(cue){
  var found=anchors[cue.bar+':'+cue.occurrence];if(!found)return null;
  if(!hasSourceChar(cue))return found.entry.milliseconds;
  var character=sourceChar(cue.sourceChar);if(character===null)return null;
  // The prepared transport already contains the exact note onsets, including
  // tempo changes and repeated visits. Never interpolate a lyric within a bar.
  var events=(found.entry.timingEvents||[]).filter(function(event){
   return event&&(event.startChar===character||(event.startCharArray||[]).indexOf(character)>=0);
  });
  if(events.length!==1)return null;
  var when=events[0].milliseconds;
  return Number.isFinite(when)&&when>=found.entry.milliseconds&&when<found.end?when:null;
 }
 function clearAnchors(){slides.forEach(function(slide){slide.startMilliseconds=null;slide.endMilliseconds=null;slide.lineCues=[];});}
 var valid=slides.length>0&&slides.every(function(slide){
  var when=resolve(slide);
  if(when===null||when<=previous)return false;
  slide.startMilliseconds=when;previous=when;return true;
 });
 if(!valid){clearAnchors();return false;}
 var invalidNoteCue=false;
 slides.forEach(function(slide,index){
  slide.endMilliseconds=index+1<slides.length?slides[index+1].startMilliseconds:timeline.duration;
  var cues=slide.lineAnchors||[],last=-1;
  var valid=cues.length===slide.lines.length&&cues.every(function(cue,i){
   var when=resolve(cue);
   if(cue.line!==i||when===null||when<slide.startMilliseconds||when>=slide.endMilliseconds||when<=last)return false;
   cue.startMilliseconds=when;last=when;return true;
  });
  if(!valid&&cues.some(hasSourceChar))invalidNoteCue=true;
  slide.lineCues=valid?cues.map(function(cue,i){return {line:cue.line,startMilliseconds:cue.startMilliseconds,endMilliseconds:i+1<cues.length?cues[i+1].startMilliseconds:slide.endMilliseconds};}):[];
 });
 if(invalidNoteCue){clearAnchors();return false;}
 return true;
}
function emptySlide(id,label,lines,bar,occurrence){
 return {id:id,label:label,lines:lines,image:'',alt:'',bar:bar||null,occurrence:occurrence||null,startMilliseconds:null,endMilliseconds:null};
}
function customSlides(value,deck,isEnglish,source){
 var parsed;
 try{parsed=JSON.parse(value);}catch(ignore){deck.warnings.push(isEnglish?'The selected slide source is not valid JSON.':'Den valgte slidekilde er ikke gyldig JSON.');return;}
 var items=Array.isArray(parsed)?parsed:parsed&&parsed.slides;
 if(!Array.isArray(items)){deck.warnings.push(isEnglish?'The selected source must contain a slides array.':'Den valgte kilde skal indeholde en liste med slides.');return;}
 if(parsed&&!Array.isArray(parsed)&&text(parsed.label).trim())deck.versionLabel=parsed.label.trim();
 // Character positions belong to one precise ABC source. An optional source
 // snapshot prevents stale positions from following different notes after an
 // edit or a source transposition; the text remains available as manual slides.
 if(parsed&&!Array.isArray(parsed)&&Object.prototype.hasOwnProperty.call(parsed,'sourceAbc')&&
  (typeof parsed.sourceAbc!=='string'||parsed.sourceAbc.replace(/\r\n?/g,'\n')!==String(source||'').replace(/\r\n?/g,'\n'))){
  deck.anchorSourceMismatch=true;
  deck.warnings.push(isEnglish?'Manual slides: these note anchors belong to a different ABC source.':'Manuelle slides: disse noteankre tilhører en anden ABC-kilde.');
 }
 var ids=Object.create(null);
 items.forEach(function(item,index){
  if(!item||typeof item!=='object'||Array.isArray(item)){deck.warnings.push((isEnglish?'Invalid slide ':'Ugyldigt slide ')+(index+1)+'.');return;}
  var lines=Array.isArray(item.lines)&&item.lines.every(function(line){return typeof line==='string';})?item.lines.slice():
   typeof item.text==='string'?item.text.replace(/\r\n?/g,'\n').split('\n'):[];
  lines=lines.reduce(function(all,line){return all.concat(line.replace(/\r\n?/g,'\n').split('\n'));},[]);
  var image=imageUrl(item.image),id=text(item.id).trim()||'slide-'+(index+1);
  if(item.image&&!image)deck.warnings.push((isEnglish?'Unsupported image on slide ':'Billedformatet er ikke tilladt på slide ')+(index+1)+'.');
  if(!image&&!lines.some(function(line){return line.trim();})){deck.warnings.push((isEnglish?'Empty slide ':'Tomt slide ')+(index+1)+'.');return;}
  if(ids[id])id+='-'+(index+1);ids[id]=true;
  var slide=emptySlide(id,text(item.label).trim()||'Slide '+(index+1),lines,integer(item.bar),integer(item.occurrence));
  if(hasSourceChar(item))slide.sourceChar=sourceChar(item.sourceChar);
  if(Array.isArray(item.lineAnchors))slide.lineAnchors=item.lineAnchors.map(function(cue){
   var anchor={line:Number(cue&&cue.line),bar:integer(cue&&cue.bar),occurrence:integer(cue&&cue.occurrence)};
   if(hasSourceChar(cue))anchor.sourceChar=sourceChar(cue.sourceChar);
   return anchor;
  });
  slide.image=image;slide.alt=text(item.alt);deck.slides.push(slide);
 });
}
function pauseSlide(fields,title,isEnglish){
 return {id:'pause',label:title||'',lines:[text(fields&&fields['repertoire-projector-pause-title']).trim()||(isEnglish?'Pause':'Pause'),text(fields&&fields['repertoire-projector-pause-text']).trim()||(isEnglish?'We will sing again shortly':'Vi synger videre om lidt')],pause:true};
}
function buildDeck(options){
 options=options||{};
 var fields=options.fields||{},isEnglish=english(options.language),timeline=options.timeline;
 var deck={title:text(options.title)||text(fields.title),sourceKind:'chord-sheet',sourceLabel:isEnglish?'Text from the chord sheet':'Tekst fra akkordarket',versionLabel:'',sourceRef:'',slides:[],warnings:[],followable:false};
 var choice=options.sourceId&&Sources.listSources(options.wiki,fields,deck.title,options.language).find(function(item){return item.id===options.sourceId;});
 if(choice&&choice.kind==='pdf')return Sources.pdfDeck(options.wiki,choice,deck.title,options.language);
 if(choice&&choice.kind==='pause')return Object.assign(deck,{sourceKind:'pause',sourceLabel:isEnglish?'Pause screen':'Pauseskærm',slides:[pauseSlide(fields,deck.title,isEnglish)]});
 if(choice&&choice.kind==='custom-reference')fields=Object.assign({},fields,{'repertoire-projector-slides':'','repertoire-projector-slides-source':choice.ref,'repertoire-projector-label':choice.label});
 if(options.sourceId==='text')fields=Object.assign({},fields,{'repertoire-projector-slides':'','repertoire-projector-slides-source':''});
 var inline=text(fields['repertoire-projector-slides']).trim(),reference=text(fields['repertoire-projector-slides-source']).trim();
 if(inline||reference){
  deck.sourceKind=inline?'custom-inline':'custom-tiddler';deck.sourceRef=inline?'':reference;
  deck.versionLabel=text(fields['repertoire-projector-label']).trim();
  customSlides(inline||readText(options.wiki,reference),deck,isEnglish,options.source);
  deck.sourceLabel=[isEnglish?'Own slides':'Egne slides',deck.versionLabel,deck.sourceRef].filter(Boolean).join(' · ');
  deck.followable=!deck.anchorSourceMismatch&&anchorSlides(deck.slides,timeline);
  if(deck.slides.length&&!deck.followable&&!deck.anchorSourceMismatch)deck.warnings.push(isEnglish?'Manual slides: the slide and line anchors must match the prepared music timeline exactly.':'Manuelle slides: slide- og linjeankrene skal passe præcist til musikkens klargjorte tidslinje.');
  return deck;
 }
 var resolved=Object.assign({},fields),draftRef=text(fields['repertoire-lyrics-draft-source']).trim();
 if(!resolved['repertoire-lyrics-draft']&&draftRef)resolved['repertoire-lyrics-draft']=readText(options.wiki,draftRef);
 var model;
 try{model=ChordOverview.describe(options.ABC,String(options.source||''),4,resolved);}catch(ignore){
  deck.warnings.push(isEnglish?'The chord sheet text could not be read. Choose your own slide source.':'Akkordarkets tekst kunne ikke læses. Vælg en kilde med egne slides.');return deck;
 }
 var section=-1,lastLabel=null;
 var rows=(model.rows||[]).map(function(row,index){
  var named=!!row.name&&!/^\d+$/.test(row.name),label=named?row.name:(isEnglish?'Section ':'Afsnit ')+row.name;
  if(!named||row.name!==lastLabel)section++;
  lastLabel=named?row.name:null;
  return {index:index,section:section,label:label,
   bars:(row.bars||[]).map(function(bar){return {bar:bar.number,line:(bar.annotations||[]).join(' ').trim()};})};
 }).filter(function(row){return row.bars.some(function(bar){return bar.line;});});
 if(rows.length){
  var rowByBar=Object.create(null);
  rows.forEach(function(row){row.bars.forEach(function(bar){rowByBar[bar.bar]={row:row,line:bar.line};});});
  if(timelineValid(timeline)){
   // Follow the performed visits, including repeats and volta jumps. Text
   // from bars not visited on this pass must not leak into its slide.
   var group=null;
   timeline.entries.forEach(function(entry){
    var match=rowByBar[entry.bar];
    if(!match){group=null;return;}
    if(!group||group.section!==match.row.section||entry.bar<=group.lastBar||
       (match.line&&group.row!==match.row.index&&group.slide.lines.length>=4)){
     var occurrence=entry.occurrence;
     var label=match.row.label+(occurrence>1?' · '+(isEnglish?'pass '+occurrence:occurrence+'. gang'):'');
     var slide=emptySlide('section-'+match.row.section+'-bar-'+entry.bar+'-visit-'+entry.occurrence,label,[],entry.bar,entry.occurrence);
     slide.lineAnchors=[];
     deck.slides.push(slide);group={section:match.row.section,row:null,lastBar:entry.bar,slide:slide};
    }
    group.lastBar=entry.bar;
    if(match.line){
     if(group.row!==match.row.index){
      group.row=match.row.index;group.slide.lines.push(match.line);
      group.slide.lineAnchors.push({line:group.slide.lines.length-1,bar:entry.bar,occurrence:entry.occurrence});
     }else group.slide.lines[group.slide.lines.length-1]+=' '+match.line;
    }
   });
   deck.slides=deck.slides.filter(function(slide){return slide.lines.length;});
   deck.followable=anchorSlides(deck.slides,timeline);
  }
  if(!deck.slides.length){
   rows.forEach(function(row){
    var previous=deck.slides[deck.slides.length-1];
    if(!previous||previous.section!==row.section){previous=emptySlide('section-'+row.section,row.label,[],row.bars[0].bar,1);previous.section=row.section;deck.slides.push(previous);}
    previous.lines.push(row.bars.filter(function(bar){return bar.line;}).map(function(bar){return bar.line;}).join(' '));
   });
  }
 }else{
  // byMeasure merges/deduplicates takes. The original ordered lines retain
  // every verse. Recording/draft timestamps are NOT ABC transport anchors.
  var lines=(model.transcription&&model.transcription.lines||[]).map(function(line){return text(line.text);}).filter(function(line){return line.trim();});
  if(lines.length){
   deck.sourceKind='lyrics-draft';deck.sourceRef=draftRef;
   deck.sourceLabel=[isEnglish?'Existing lyric draft':'Eksisterende tekstkladde',draftRef].filter(Boolean).join(' · ');
   for(var i=0;i<lines.length;i+=4)deck.slides.push(emptySlide('text-'+i,(isEnglish?'Text ':'Tekst ')+(Math.floor(i/4)+1),lines.slice(i,i+4)));
  }
 }
 if(!deck.slides.length)deck.warnings.push(isEnglish?'No projector text in this source. Add your own slides or select a lyric source.':'Ingen projektortekst i denne kilde. Tilføj egne slides eller vælg en tekstkilde.');
 else if(!deck.followable)deck.warnings.push(isEnglish?'Manual slides: this text has no reliable anchors in the prepared music timeline.':'Manuelle slides: teksten har ingen sikre ankre i musikkens klargjorte tidslinje.');
 return deck;
}
function renderSlide(host,slide,options){
 options=options||{};var doc=host.ownerDocument,isEnglish=english(options.language);
 if(options.pause)slide=options.pauseSlide||pauseSlide({},options.title||'',isEnglish);
 while(host.firstChild)host.removeChild(host.firstChild);
 var frame=doc.createElement('div');frame.className='huwabc-projector-slide'+(options.blank?' is-blank':'')+(slide&&slide.pause?' is-pause':'');
 frame.setAttribute('role','group');frame.setAttribute('aria-label',options.blank?(isEnglish?'Black screen':'Sort skærm'):slide&&slide.label||'Slide');
 if(slide)frame.setAttribute('data-projector-slide-id',text(slide.id));
 host.appendChild(frame);
 if(options.blank)return frame;
 if(!slide){var empty=doc.createElement('div');empty.className='huwabc-projector-empty';empty.textContent=isEnglish?'No slide selected':'Intet slide valgt';frame.appendChild(empty);return frame;}
 var label=doc.createElement('div');label.className='huwabc-projector-slide-label';label.textContent=text(slide.label);frame.appendChild(label);
 var content=doc.createElement('div');content.className='huwabc-projector-slide-content';frame.appendChild(content);
 var safeImage=slide.imageTitle?Sources.imageSource(options.wiki,slide.imageTitle,slide.assetVersion):imageUrl(slide.image);
 if(safeImage){var image=doc.createElement('img');image.src=safeImage;image.alt=text(slide.alt);image.className='huwabc-projector-image';content.appendChild(image);}
 else if(slide.pdfTitle||slide.pdfUrl){
  var pdf=Sources.pdfSource(options.wiki,slide.pdfTitle,slide.pdfUrl,slide.assetVersion);
  if(pdf){
   var object=doc.createElement('object');object.type='application/pdf';object.className='huwabc-projector-pdf';object.data=pdf+'#page='+Math.max(1,Number(slide.pdfPage)||1)+'&view=Fit&toolbar=0&navpanes=0';
   object.setAttribute('aria-label',slide.label||'PDF');object.tabIndex=-1;
   var fallback=doc.createElement('div');fallback.className='huwabc-projector-empty';fallback.textContent=isEnglish?'This browser cannot display this PDF inline. Select a PDF with page images.':'Browseren kan ikke vise denne PDF indlejret. Vælg en PDF med sidebilleder.';object.appendChild(fallback);content.appendChild(object);
  }
 }
 else{
  var lines=Array.isArray(slide.lines)?slide.lines.filter(function(line){return typeof line==='string';}):[];
  var longest=lines.reduce(function(n,line){return Math.max(n,line.length);},0);
  var size=Math.max(1.7,Math.min(5.8,29/Math.max(4,lines.length),180/Math.max(25,longest)));
  frame.style.setProperty('--huwabc-projector-type',size.toFixed(2)+'cqw');
  var marked=Number.isInteger(options.activeLine)&&options.activeLine>=0&&!options.pause;
  lines.forEach(function(line,i){var item=doc.createElement('div');item.className='huwabc-projector-line'+(marked?(i===options.activeLine?' is-active':i<options.activeLine?' is-past':' is-future'):'');item.textContent=line||'\u00a0';if(marked&&i===options.activeLine)item.setAttribute('aria-current','true');content.appendChild(item);});
 }
 return frame;
}
function readState(wiki,title){
 try{var state=JSON.parse(readText(wiki,title||STATE_TITLE)||'null');return state&&Array.isArray(state.slides)&&Number.isInteger(state.index)?state:null;}catch(ignore){return null;}
}
function slideAt(deck,position){
 if(!deck.followable||!Number.isFinite(position))return -1;
 // Keep the first lyric ready during an instrumental introduction, including
 // after a seek back from a later verse. Manual slides never use this lookup.
 var index=0;
 for(var i=0;i<deck.slides.length;i++){if(deck.slides[i].startMilliseconds<=position)index=i;else break;}
 return index;
}
function lineAt(slide,position){
 if(!slide||!Array.isArray(slide.lineCues)||!Number.isFinite(position))return -1;
 var index=-1;slide.lineCues.forEach(function(cue){if(cue.startMilliseconds<=position&&position<cue.endMilliseconds)index=cue.line;});return index;
}
var sourceFields=['title','abc-chord-lyrics','repertoire-projector-slides','repertoire-projector-slides-source','repertoire-projector-slide-sources','repertoire-projector-label','repertoire-audio-lyrics','repertoire-lyrics-draft','repertoire-lyrics-draft-source','repertoire-pdf','repertoire-guitar-pdf','repertoire-score-pdf','repertoire-work-title','repertoire-projector-pause-title','repertoire-projector-pause-text'];
function mount(host,options){
 options=options||{};
 var wiki=options.wiki||(typeof $tw!=='undefined'?$tw.wiki:null),doc=host.ownerDocument,isEnglish=english(options.language);
 var shared=wiki&&owners.get(wiki);if(!shared){shared={owner:null};if(wiki)owners.set(wiki,shared);}
 var owner='projector-'+(++serial),destroyed=false,deck=null,index=0,activeLine=-1,mode='follow',blank=false,paused=false,pauseCard=null,lastSourceKey=null,lastTimeline=null,lastState=null,error='',changedSource=false,sourceId='',choices=[],sourceRevision=0,lastCatalog='';
 var watchedTitles=Object.create(null),activeTitles=Object.create(null),eventBus=typeof $tw!=='undefined'?$tw.eventBus:null;
 function node(tag,className,value){var n=doc.createElement(tag);n.className=className;if(value!==undefined)n.textContent=value;return n;}
 var panel=node('section','huwabc-projector-panel');host.appendChild(panel);
 var toolbar=node('div','huwabc-projector-toolbar');panel.appendChild(toolbar);
 var sourceChoice=node('label','huwabc-projector-content-label'),sourceSelect=node('select','huwabc-projector-source-select');
 sourceSelect.setAttribute('data-projector-action','source');sourceSelect.setAttribute('aria-label',isEnglish?'Projector content':'Projektorindhold');sourceChoice.appendChild(sourceSelect);
 var source=node('p','huwabc-projector-source'),external=node('a','huwabc-projector-external'),active=node('p','huwabc-projector-active');
 source.hidden=true;
 external.target='_blank';external.rel='noopener noreferrer';external.hidden=true;
 var currentLabel=node('div','huwabc-projector-preview-label'),current=node('div','huwabc-projector-preview-current');
 // Keep the slide preview caption visible; on iPad this is the primary
 // way to tell which source is prepared for the projector.
 current.tabIndex=0;current.setAttribute('aria-label',isEnglish?'Slide preview; arrow keys change slides':'Forhåndsvisning; piletaster skifter slide');
 var controls=node('div','huwabc-projector-controls'),navigation=node('div','huwabc-projector-navigation');
 function button(action,label,parent){var b=node('button','huwabc-projector-'+action,label);b.type='button';b.setAttribute('data-projector-action',action);parent.appendChild(b);return b;}
 var show=button('show',isEnglish?'Open window':'Åbn vindue',controls);
 var pause=button('pause',isEnglish?'Pause screen':'Pauseskærm',controls);pause.setAttribute('aria-pressed','false');
 var black=button('blank',isEnglish?'Black screen':'Sort skærm',controls);black.setAttribute('aria-pressed','false');
 var previous=button('previous',isEnglish?'Previous':'Forrige',navigation),select=node('select','huwabc-projector-select');
 select.setAttribute('data-projector-action','select');select.setAttribute('aria-label',isEnglish?'Choose slide':'Vælg slide');navigation.appendChild(select);
 var pageInput=node('input','huwabc-projector-page');pageInput.type='number';pageInput.inputMode='numeric';pageInput.min='1';pageInput.step='1';pageInput.value='1';pageInput.hidden=true;pageInput.setAttribute('data-projector-action','page');pageInput.setAttribute('aria-label',isEnglish?'PDF page':'PDF-side');navigation.appendChild(pageInput);
 var next=button('next',isEnglish?'Next':'Næste',navigation);
 var follow=button('follow',isEnglish?'Follow again':'Følg igen',controls);
 var status=node('p','huwabc-projector-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 var warnings=node('p','huwabc-projector-warnings'),nextLabel=node('div','huwabc-projector-preview-label',isEnglish?'Next slide':'Næste slide'),nextPreview=node('div','huwabc-projector-preview-next');
 var topRow=node('div','huwabc-projector-top');topRow.appendChild(sourceChoice);topRow.appendChild(show);topRow.appendChild(pause);
 // Keep the actual slide preview immediately beneath the source chooser.
 // Previously it came after navigation, blank/pause controls and status, so
 // narrow iPad mixer panels clipped it below their scrollable viewport.
 toolbar.appendChild(topRow);
 [active,currentLabel,current,status,navigation,controls,warnings,source,external,nextLabel,nextPreview].forEach(function(n){panel.appendChild(n);});
 function owns(){return shared.owner===owner;}
 function windowOpen(){var win=typeof $tw!=='undefined'&&$tw.windows&&$tw.windows[WINDOW_ID];return !!(win&&!win.closed);}
 function getState(){try{return options.getTransportState?options.getTransportState():lastState||{};}catch(ignore){return {};}}
 function getTimeline(){try{return options.getPerformanceTimeline?options.getPerformanceTimeline():null;}catch(ignore){return null;}}
 function followReady(){return !!(deck&&deck.followable&&(!lastState||lastState.available!==false));}
 function writeState(state){
  if(!wiki||typeof wiki.addTiddler!=='function')throw new Error(isEnglish?'This wiki cannot update the projector.':'Denne wiki kan ikke opdatere projektoren.');
  var value=JSON.stringify(state);if(readText(wiki,STATE_TITLE)===value)return;
  var fields={title:STATE_TITLE,type:'application/json',text:value};
  wiki.addTiddler(typeof $tw!=='undefined'&&$tw.Tiddler?new $tw.Tiddler(fields):fields);
 }
 function publish(){
  if(!owns()||!deck)return false;
  try{writeState({version:2,owner:owner,title:deck.title,sourceKind:deck.sourceKind,sourceLabel:deck.sourceLabel,slides:deck.slides,index:index,activeLine:activeLine,mode:mode,blank:blank,pause:paused,pauseSlide:pauseCard,language:options.language||'da'});return true;}
  catch(e){error=e.message||String(e);return false;}
 }
 function release(){
  if(!owns())return;
  shared.owner=null;
  var state=readState(wiki);
  if(state&&state.owner===owner){state.owner='';state.mode='manual';try{writeState(state);}catch(ignore){}}
 }
 function paint(){
  if(destroyed||!deck)return;
  source.textContent=deck.sourceLabel;
  var output=readState(wiki),open=windowOpen(),other=output&&output.title&&!owns();
  active.textContent=other?(open?(isEnglish?'On screen: ':'På skærmen: '):(isEnglish?'Last projector song (window closed): ':'Seneste projektorsang (vinduet er lukket): '))+output.title:'';active.hidden=!other;
  currentLabel.textContent=owns()&&open?(isEnglish?'On screen':'På skærmen'):(isEnglish?'Prepared':'Klargjort');
  currentLabel.title=deck.title;current.setAttribute('aria-label',(isEnglish?'Slide preview: ':'Forhåndsvisning: ')+deck.title);
  show.textContent=open?(isEnglish?'Show in window':'Vis i vindue'):(isEnglish?'Open window':'Åbn vindue');
  show.title=isEnglish?'Show this content in a separate projector window':'Vis dette indhold i et separat projektorvindue';
  sourceSelect.value=sourceId;
  select.value=String(index);
  renderSlide(current,deck.slides[index],{wiki:wiki,blank:blank,pause:paused,pauseSlide:pauseCard,title:deck.title,activeLine:activeLine,language:options.language});
  renderSlide(nextPreview,deck.slides[index+1],{wiki:wiki,language:options.language});
  nextLabel.hidden=nextPreview.hidden=paused||deck.manualDocument||index+1>=deck.slides.length;
  var page=deck.manualDocument&&deck.slides[0]?deck.slides[0].pdfPage:0;
  previous.disabled=deck.manualDocument?page<=1:index<=0;next.disabled=deck.manualDocument?!!deck.pageCount&&page>=deck.pageCount:index>=deck.slides.length-1;
  select.hidden=!!deck.manualDocument;pageInput.hidden=!deck.manualDocument;
  if(deck.manualDocument){pageInput.value=String(page);if(deck.pageCount)pageInput.max=String(deck.pageCount);else pageInput.removeAttribute('max');}
  select.disabled=!deck.slides.length;show.disabled=!deck.slides.length&&!paused&&!blank;
  follow.disabled=!followReady();follow.hidden=mode==='follow'||!followReady();black.setAttribute('aria-pressed',String(blank));
  pause.setAttribute('aria-pressed',String(paused));pause.textContent=paused?(isEnglish?'Resume display':'Vis indhold igen'):(isEnglish?'Pause screen':'Pauseskærm');
  black.textContent=blank?(isEnglish?'Restore slide':'Vis slide igen'):(isEnglish?'Black screen':'Sort skærm');
  var following=mode==='follow'&&followReady();
  var detail=following?(isEnglish?'Follows music':'Følger musikken'):(isEnglish?'Manual':'Manuel');
  if(blank)detail+=' · '+(isEnglish?'Black screen':'Sort skærm');
  else if(paused)detail+=' · '+(isEnglish?'Pause screen':'Pauseskærm');
  if(deck.manualDocument)detail+=' · '+(isEnglish?'Page ':'Side ')+page+(deck.pageCount?' / '+deck.pageCount:'');
  else if(deck.slides.length)detail+=' · '+(index+1)+' / '+deck.slides.length;
  if(output&&!open)detail+=' · '+(isEnglish?'Projector window closed':'Projektorvinduet er lukket');
  if(changedSource)detail+=' · '+(isEnglish?'Source changed. Choose Show to send it.':'Kilden er ændret. Vælg Vis for at sende den ud.');
  status.textContent=error||currentLabel.textContent+' · '+detail;status.classList.toggle('is-error',!!error);
  warnings.textContent=deck.warnings.join(' ');warnings.hidden=!warnings.textContent;
 }
 function selectionOptions(){
  while(select.firstChild)select.removeChild(select.firstChild);
  deck.slides.forEach(function(slide,i){var option=doc.createElement('option');option.value=String(i);option.textContent=(i+1)+'. '+slide.label;select.appendChild(option);});
 }
 function contentOptions(){
  var key=JSON.stringify(choices.map(function(item){return [item.id,item.label,item.group];}));if(key===lastCatalog)return;lastCatalog=key;
  while(sourceSelect.firstChild)sourceSelect.removeChild(sourceSelect.firstChild);
  var groups=Object.create(null);
  choices.forEach(function(item){var group=groups[item.group];if(!group){group=doc.createElement('optgroup');group.label=item.group;groups[item.group]=group;sourceSelect.appendChild(group);}var option=doc.createElement('option');option.value=item.id;option.textContent=item.label;group.appendChild(option);});
 }
 function refresh(){
  if(destroyed)return;
  var fields={},sourceValue=String(options.source||''),timeline=getTimeline();
  try{fields=options.getFields?options.getFields()||{}:(wiki&&wiki.getTiddler&&wiki.getTiddler(options.title)||{}).fields||{};
   if(options.getSource)sourceValue=String(options.getSource()||'');
  }catch(e){error=isEnglish?'The song source could not be refreshed.':'Sangkilden kunne ikke opdateres.';paint();return;}
  choices=Sources.listSources(wiki,fields,options.title||fields.title,options.language);contentOptions();
  // On chord-only songs an empty text source is not a useful preview.
  // Default to the SONG'S own linked PDF if there is no text; retain explicit
  // source selections and never select an unrelated PDF from this wiki.
  if(!sourceId||!choices.some(function(choice){return choice.id===sourceId;})){
   sourceId=choices.some(function(choice){return choice.id==='custom';})?'custom':'text';
   if(sourceId==='text'){
    var textDeck=buildDeck({wiki:wiki,ABC:options.ABC,title:options.title||fields.title,source:sourceValue,fields:fields,timeline:timeline,language:options.language,sourceId:'text'});
    if(!textDeck.slides.length){
     var ownPdf=choices.find(function(choice){return choice.kind==='pdf'&&choice.ref===text(fields['repertoire-pdf']);});
     if(ownPdf&&Sources.pdfDeck(wiki,ownPdf,options.title||fields.title,options.language).slides.length)sourceId=ownPdf.id;
    }
   }
  }
  var selected=choices.find(function(choice){return choice.id===sourceId;});
  pauseCard=pauseSlide(fields,options.title||fields.title,isEnglish);
  watchedTitles=Object.create(null);
  activeTitles=Object.create(null);
  [options.title,fields.title,fields['repertoire-projector-slides-source'],fields['repertoire-lyrics-draft-source']].forEach(function(title){if(title)watchedTitles[String(title)]=true;});
  Object.keys(watchedTitles).forEach(function(title){activeTitles[title]=true;});
  choices.forEach(function(choice){if(choice.ref)watchedTitles[choice.ref]=true;});
  if(selected&&selected.ref)activeTitles[selected.ref]=true;
  if(selected&&selected.kind==='pdf')Sources.pageTitles(wiki,selected.ref).forEach(function(title){watchedTitles[title]=true;activeTitles[title]=true;});
  var refs=[fields['repertoire-projector-slides-source'],fields['repertoire-lyrics-draft-source']].map(function(ref){return ref?readText(wiki,String(ref)):'';});
  var sourceKey=JSON.stringify([sourceValue,sourceFields.map(function(name){return fields[name]||'';}),refs,sourceId,sourceRevision]);
  var changed=lastSourceKey!==null&&sourceKey!==lastSourceKey;
  var url=httpsUrl(fields['repertoire-projector-external-url']);
  external.hidden=!url;external.removeAttribute('href');
  if(url){external.href=url;external.textContent=text(fields['repertoire-projector-external-label']).trim()||(isEnglish?'Open external slide source':'Åbn ekstern slidekilde');}
  if(!deck||sourceKey!==lastSourceKey||timeline!==lastTimeline){
   if(changed&&owns()){release();changedSource=true;}
   var old=deck,oldId=old&&old.slides[index]&&old.slides[index].id;
   var nextDeck=buildDeck({wiki:wiki,ABC:options.ABC,title:options.title||fields.title,source:sourceValue,fields:fields,timeline:timeline,language:options.language,sourceId:sourceId});
   // An unavailable clock freezes the existing performed deck. It must not
   // replace a repeated verse with a guessed written-order slide mid-song.
   if(old&&!changed&&old.followable&&!timelineValid(timeline))nextDeck=Object.assign({},old,{followable:false,warnings:nextDeck.warnings});
   deck=nextDeck;lastSourceKey=sourceKey;lastTimeline=timeline;
   index=changed?0:Math.max(0,deck.slides.findIndex(function(slide){return slide.id===oldId;}));
   if(changed){mode='follow';blank=false;paused=false;}
   selectionOptions();
   lastState=getState();
   if(mode==='follow'&&followReady()){var at=slideAt(deck,Number(lastState.position));if(at>=0)index=at;}
   activeLine=mode==='follow'&&followReady()?lineAt(deck.slides[index],Number(lastState.position)):-1;
   if(owns())publish();
  }
  paint();
 }
 function choose(nextIndex){
  if(destroyed||!deck||!deck.slides.length)return;
  index=Math.max(0,Math.min(deck.slides.length-1,Number(nextIndex)||0));mode='manual';activeLine=-1;error='';publish();paint();
 }
 function pageTo(value){
  if(!deck||!deck.manualDocument||!deck.slides[0])return;
  var page=Math.max(1,Math.floor(Number(value)||1));if(deck.pageCount)page=Math.min(deck.pageCount,page);
  deck.slides[0].pdfPage=page;deck.slides[0].label=(isEnglish?'Page ':'Side ')+page+(deck.pageCount?' / '+deck.pageCount:'');mode='manual';activeLine=-1;error='';publish();paint();
 }
 function open(){
  if(destroyed||!deck||!deck.slides.length&&!paused&&!blank)return;
  error='';
  if(!wiki||typeof wiki.addTiddler!=='function'||typeof $tw==='undefined'||!$tw.rootWidget||typeof $tw.rootWidget.dispatchEvent!=='function'){
   error=isEnglish?'The projector window is unavailable in this view.':'Projektorvinduet er ikke tilgængeligt i denne visning.';paint();return;
  }
  try{
   $tw.rootWidget.dispatchEvent({type:'tm-open-window',param:STATE_TITLE,tiddlerTitle:options.title,paramObject:{windowID:WINDOW_ID,template:WINDOW_TEMPLATE,windowTitle:isEnglish?'Music projector':'Musikprojektor',width:'1280',height:'720'}});
   var win=$tw.windows&&$tw.windows[WINDOW_ID];
   if(!win||win.closed)throw new Error(isEnglish?'The projector window was blocked. Allow pop-up windows and try Show again.':'Projektorvinduet blev blokeret. Tillad popupvinduer og prøv Vis igen.');
   var previousOwner=shared.owner;shared.owner=owner;
   if(publish())changedSource=false;else shared.owner=previousOwner;
  }catch(e){error=e.message||String(e);}
  paint();
 }
 function resume(){
  if(!deck)return;
  lastState=getState();if(!followReady()){paint();return;}
  mode='follow';error='';var at=slideAt(deck,Number(lastState.position));if(at>=0)index=at;activeLine=lineAt(deck.slides[index],Number(lastState.position));publish();paint();
 }
 function toggleBlack(){blank=!blank;error='';publish();paint();}
 function togglePause(){paused=!paused;blank=false;error='';publish();paint();}
 function changeSource(){sourceId=sourceSelect.value;error='';refresh();}
 function keydown(event){
  if(event.altKey||event.ctrlKey||event.metaKey||!event.target)return;
  var tag=String(event.target.tagName||'').toLowerCase();
  if(tag==='select'||tag==='input'||tag==='textarea'||event.target.isContentEditable)return;
  var amount=null;
  if(event.key==='ArrowRight'||event.key==='PageDown')amount=index+1;
  if(event.key==='ArrowLeft'||event.key==='PageUp')amount=index-1;
  if(event.key==='Home')amount=0;
  if(event.key==='End')amount=deck.slides.length-1;
  if(amount!==null){event.preventDefault();event.stopPropagation();if(deck.manualDocument){if(event.key==='Home')pageTo(1);else if(event.key==='End'){if(deck.pageCount)pageTo(deck.pageCount);}else pageTo(deck.slides[0].pdfPage+(event.key==='ArrowLeft'||event.key==='PageUp'?-1:1));}else choose(amount);}
 }
 function onChange(changes){
  if(destroyed)return;
  if(Object.keys(watchedTitles).some(function(title){return !!changes[title];})){if(Object.keys(activeTitles).some(function(title){return !!changes[title];}))sourceRevision++;refresh();}
  else if(Object.keys(changes).some(function(title){return Sources.fields(wiki,title).type==='application/pdf';}))refresh();
  else if(changes[STATE_TITLE])paint();
 }
 function onWindow(event){if(!destroyed&&event&&event.windowID===WINDOW_ID)paint();}
 function onPrevious(){if(deck.manualDocument)pageTo(deck.slides[0].pdfPage-1);else choose(index-1);}function onNext(){if(deck.manualDocument)pageTo(deck.slides[0].pdfPage+1);else choose(index+1);}function onSelect(){choose(Number(select.value));}function onPage(){pageTo(pageInput.value);}
 show.addEventListener('click',open);previous.addEventListener('click',onPrevious);next.addEventListener('click',onNext);
 select.addEventListener('change',onSelect);follow.addEventListener('click',resume);black.addEventListener('click',toggleBlack);
 sourceSelect.addEventListener('change',changeSource);pause.addEventListener('click',togglePause);pageInput.addEventListener('change',onPage);
 current.addEventListener('keydown',keydown);navigation.addEventListener('keydown',keydown);controls.addEventListener('keydown',keydown);
 if(wiki&&typeof wiki.addEventListener==='function')wiki.addEventListener('change',onChange);
 if(eventBus&&typeof eventBus.on==='function'){eventBus.on('window:opened',onWindow);eventBus.on('window:closed',onWindow);}
 refresh();
 return {element:panel,refresh:refresh,updateTransport:function(state){
  if(destroyed)return;
  var wasReady=followReady();
  if(getTimeline()!==lastTimeline)refresh();
  lastState=state||getState();
  if(mode==='follow'&&followReady()){
   var at=slideAt(deck,Number(lastState.position)),line=lineAt(deck.slides[at>=0?at:index],Number(lastState.position));if(at>=0&&(at!==index||line!==activeLine)){index=at;activeLine=line;publish();paint();return;}
  }
  if(wasReady!==followReady())paint();
 },destroy:function(){
  if(destroyed)return;release();destroyed=true;
  if(wiki&&typeof wiki.removeEventListener==='function')wiki.removeEventListener('change',onChange);
  if(eventBus&&typeof eventBus.off==='function'){eventBus.off('window:opened',onWindow);eventBus.off('window:closed',onWindow);}
  show.removeEventListener('click',open);previous.removeEventListener('click',onPrevious);next.removeEventListener('click',onNext);
  select.removeEventListener('change',onSelect);follow.removeEventListener('click',resume);black.removeEventListener('click',toggleBlack);
  sourceSelect.removeEventListener('change',changeSource);pause.removeEventListener('click',togglePause);pageInput.removeEventListener('change',onPage);
  current.removeEventListener('keydown',keydown);navigation.removeEventListener('keydown',keydown);controls.removeEventListener('keydown',keydown);
  if(panel.parentNode)panel.parentNode.removeChild(panel);
 }};
}
exports.STATE_TITLE=STATE_TITLE;exports.WINDOW_ID=WINDOW_ID;exports.WINDOW_TEMPLATE=WINDOW_TEMPLATE;
exports.buildDeck=buildDeck;exports.renderSlide=renderSlide;exports.readState=readState;exports.mount=mount;exports.lineAt=lineAt;
})();
