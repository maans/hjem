/*\
title: $:/plugins/huwiki/abc/song-views.js
type: application/javascript
module-type: library
\*/
(function(){
'use strict';
var Assets=require('$:/plugins/huwiki/abc/projector-sources.js');
function value(text){return typeof text==='string'?text.trim():'';}
function readList(text){try{var list=JSON.parse(text||'[]');return Array.isArray(list)?list:[];}catch(ignore){return [];}}
function playbackShift(fields){var shift=Number(fields&&fields['abc-playback-transpose']);return Number.isInteger(shift)&&shift>=-24&&shift<=24?shift:0;}
function sourceKey(source,fields){
 var key=/^K:\s*([A-Ga-g])([#b]?)([^\s\r\n]*)/m.exec(String(source||''))||/^([A-Ga-g])([#b]?)(.*)$/.exec(value(fields&&fields['abc-key']));
 if(!key)return null;var root=key[1].toUpperCase(),pc={C:0,D:2,E:4,F:5,G:7,A:9,B:11}[root]+(key[2]==='#'?1:key[2]==='b'?-1:0);
 return {pc:(pc+12)%12,label:root+key[2]+key[3],mode:key[3]};
}
function keyStatus(source,fields,choice){
 var shift=playbackShift(fields),capo=Number(fields&&fields['repertoire-capo']),key=sourceKey(source,fields);
 if(!key||!shift&&!(capo>0))return '';
 var names=['C','D♭','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
 var parts=['Greb '+key.label];if(Number.isInteger(capo)&&capo>0)parts.push('Capo '+capo);
 parts.push('Klinger '+names[(key.pc+shift+24)%12]+key.mode);
 if(choice&&choice.kind==='pdf'&&choice.key)parts.push('PDF-noder '+choice.key);
 return parts.join(' · ');
}
function soundingConfig(config,fields,source){
 var shift=playbackShift(fields);if(!shift)return config;
 var key=sourceKey(source,fields),selected=config.droneSa;
 var root=selected!=='auto'&&/^(?:[0-9]|1[01])$/.test(String(selected))?Number(selected):key?key.pc:0;
 return Object.assign({},config,{droneSa:String((root+shift+24)%12)});
}
function shiftNotes(notes,shift){return (notes||[]).map(function(note){
 if(typeof note==='number')return Math.max(0,Math.min(127,note+shift));
 if(!note||!Number.isFinite(Number(note.pitch))||Number(note.instrument)===128||note.channel===9)return note;
 return Object.assign({},note,{pitch:Math.max(0,Math.min(127,Number(note.pitch)+shift))});
});}
function soundingAudio(tune,fields){
 if(!tune||typeof tune.setUpAudio!=='function')return;
 var shift=playbackShift(fields),base=tune.setUpAudio._huwabcSongPitchBase||tune.setUpAudio;
 if(!shift){tune.setUpAudio=base;return;}
 var decorated=function(options){
  var sequence=base.call(this,options),copy=Object.assign({},sequence);
  copy.tracks=(sequence.tracks||[]).map(function(track){
   var percussion=track.huwabcPart==='drumVolume'||track.huwabcPart==='metronomeVolume'||track.some(function(event){return event.cmd==='program'&&(Number(event.instrument)===128||event.channel===9);});
   var result=track.map(function(event){return !percussion&&event.cmd==='note'?shiftNotes([event],shift)[0]:event;});
   Object.keys(track).forEach(function(key){if(!/^\d+$/.test(key))result[key]=track[key];});return result;
  });return copy;
 };
 decorated._huwabcSongPitchBase=base;tune.setUpAudio=decorated;
}
function choices(wiki,fields){
 fields=fields||{};var result=[],seen=Object.create(null),labels={lyrics:'Sangark · akkorder over teksten',chords:'Akkordskema · tekst over takterne',notation:'Noder (ABC)',pdf:'PDF'};
 readList(fields['repertoire-song-views']).forEach(function(item){
  if(!item||typeof item!=='object'||!Object.prototype.hasOwnProperty.call(labels,item.kind))return;
  var id=value(item.id)||item.kind;if(seen[id]||id.length>120)return;seen[id]=true;
  result.push({id:id,kind:item.kind,label:value(item.label)||labels[item.kind],source:value(item.source),key:value(item.key),abcSource:value(item.abcSource)});
 });
 if(!result.length){
  var kind=fields['repertoire-sheet-format']==='chords'||fields['abc-chords-overview']==='yes'?'chords':'notation';
  result.push({id:kind,kind:kind,label:labels[kind],source:''});
  var pdfs=Object.create(null);
  ['repertoire-pdf','repertoire-guitar-pdf','repertoire-score-pdf'].forEach(function(key){
   var ref=value(fields[key]);if(!ref||pdfs[ref])return;pdfs[ref]=true;
   var f=Assets.fields(wiki,ref);result.push({id:result.length===1?'pdf':key,kind:'pdf',source:ref,label:value(fields[key+'-label'])||value(f.caption)||'PDF'});
  });
 }
 return result;
}
function abcSource(fields){
 fields=fields||{};
 if(typeof fields['abc-source']==='string'&&fields['abc-source'].trim())return fields['abc-source'];
 return fields.type==='text/vnd.abc'&&typeof fields.text==='string'?fields.text:'';
}
// A visual choice belongs to the song; its clock and notation belong to an
// arrangement. Never fill a missing linked arrangement with the song's ABC.
function resolve(wiki,canonical,choice,preparedSource){
 canonical=canonical||{};choice=choice||{};
 var canonicalTitle=value(canonical.title),sourceTitle=value(choice.abcSource)||canonicalTitle;
 var external=sourceTitle!==canonicalTitle,record=external&&wiki&&wiki.getTiddler?wiki.getTiddler(sourceTitle):null;
 var fields=external?record&&record.fields||{}:canonical;
 var source=!external&&preparedSource!==undefined?String(preparedSource):abcSource(fields);
 var error=source.trim()?'':'Nodekilden til denne visning er ikke tilgængelig.';
 return {canonicalTitle:canonicalTitle,sourceTitle:sourceTitle,viewId:choice.id||'',fields:fields,source:source,external:external,error:error,
  signature:JSON.stringify([sourceTitle,source,fields['abc-playback-transpose']||'',fields['repertoire-capo']||'',fields['abc-key']||''])};
}
function installStyle(host){
 var style=host.ownerDocument.createElement('style');style.textContent=
 '.huwabc-song-view-toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:8px 0 14px;padding:8px 10px;border:1px solid #d5e0dc;border-radius:7px;background:#f5faf7;color:#203e34}.huwabc-song-view-toolbar label{font-size:13px;font-weight:600}.huwabc-song-view-toolbar select{max-width:100%;min-width:180px;flex:1;padding:8px 10px;border:1px solid #aebfb7;border-radius:5px;background:#fff;color:#203e34;font:inherit}.huwabc-song-view-toolbar[hidden],.huwabc-song-pdf[hidden]{display:none!important}.huwabc-song-views-player{position:relative}.huwabc-song-paper--background{position:absolute!important;left:-100000px!important;top:0!important;width:760px!important;visibility:hidden!important;pointer-events:none!important}.huwabc-song-views-player .huwabc-chord-overview-source{position:absolute!important;left:-100000px!important;top:0!important;width:760px!important;display:block!important;visibility:hidden!important;pointer-events:none!important}.huwabc-song-pdf{width:100%;min-width:0}.huwabc-song-pdf-tools{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:8px;margin:6px 0 12px;font:inherit}.huwabc-song-pdf-tools button,.huwabc-song-pdf-tools select{font:inherit;padding:7px 10px;background:#fff;color:#214b3d;border:1px solid #b5c9bf;border-radius:5px}.huwabc-song-pdf-pages{display:grid;grid-template-columns:repeat(var(--huwabc-pdf-shown,1),minmax(0,1fr));gap:10px;align-items:start}.huwabc-song-pdf-page{margin:0;min-width:0;background:#fff;border:1px solid #d2d8d5;box-shadow:0 2px 6px #0001}.huwabc-song-pdf-page img{display:block;width:100%;height:auto}.huwabc-song-pdf-page figcaption{font-size:12px;padding:4px 8px;text-align:right;color:#46554f}.huwabc-song-pdf-object{width:100%;height:75vh;min-height:440px;border:1px solid #cbd9d1;background:white}.huwabc-song-pdf-source{font-size:13px;margin:8px 0}.huwabc-song-pdf-source a{color:inherit}.huwabc-song-pdf-error{color:#942f26}.huwabc-song-pdf-tools button:focus-visible,.huwabc-song-pdf-tools select:focus-visible,.huwabc-song-view-toolbar select:focus-visible{outline:3px solid #2a765b;outline-offset:2px}';
 host.appendChild(style);return style;
}
function pdf(host,options){
 options=options||{};var doc=host.ownerDocument,win=doc.defaultView,wiki=options.wiki,choice=options.choice||{},closed=false,page=1,spread=options.spread||'auto',url='',blobUrl='',figures=[],resize=null;
 var title=choice.source||'',field=Assets.fields(wiki,title),remote=Assets.https(title),pages=remote?[]:Assets.pageTitles(wiki,title);
 var valid=pages.length>0&&pages.every(function(name){return !!Assets.imageSource(wiki,name);});
 var count=valid?pages.length:(Number(field['repertoire-pdf-page-count'])||0),root=doc.createElement('section');root.className='huwabc-song-pdf';root.setAttribute('aria-label',choice.label||'PDF');host.appendChild(root);
 function node(tag,cls,text){var n=doc.createElement(tag);n.className=cls||'';if(text!==undefined)n.textContent=text;return n;}
 function button(text,label,action){var n=node('button','',text);n.type='button';n.title=label;n.setAttribute('aria-label',label);n.addEventListener('click',action);return n;}
 url=Assets.pdfSource(wiki,remote?'':title,remote);
 if(url.indexOf('data:application/pdf;base64,')===0&&win.URL&&win.URL.createObjectURL&&win.Blob){
  try{var binary=win.atob(url.slice(url.indexOf(',')+1)),bytes=new Uint8Array(binary.length);for(var n=0;n<binary.length;n++)bytes[n]=binary.charCodeAt(n);blobUrl=win.URL.createObjectURL(new win.Blob([bytes],{type:'application/pdf'}));url=blobUrl;}catch(ignore){}
 }
 var toolbar=node('div','huwabc-song-pdf-tools'),previous=button('‹','Forrige PDF-side',function(){go(page-shown()-1);}),next=button('›','Næste PDF-side',function(){go(page+shown()-1);}),position=node('output','huwabc-song-pdf-position'),layout=node('select','huwabc-song-pdf-layout');
 layout.setAttribute('aria-label','PDF-sider ved siden af hinanden');
 [['auto','Auto'],['1','1 side'],['2','2 sider']].forEach(function(pair){var option=node('option','',pair[1]);option.value=pair[0];layout.appendChild(option);});layout.value=String(spread);
 layout.addEventListener('change',function(){spread=layout.value;paint();});
 toolbar.appendChild(previous);toolbar.appendChild(position);toolbar.appendChild(next);toolbar.appendChild(layout);
 var paper=node('div','huwabc-song-pdf-pages');
 function shown(){return spread==='auto'?(host.clientWidth>=900?2:1):Number(spread)===2?2:1;}
 function notify(){if(options.onState)options.onState(api.info());}
 function paint(){
  if(closed||!valid)return;
  page=Math.max(1,Math.min(count,page));var number=shown(),last=Math.min(count,page+number-1);
  paper.style.setProperty('--huwabc-pdf-shown',String(Math.min(number,count)));
  figures.forEach(function(figure,index){figure.hidden=index<page-1||index>=last;});
  position.textContent=(page===last?'Side '+page:'Side '+page+'–'+last)+' / '+count;
  previous.disabled=page<=1;next.disabled=last>=count;notify();
 }
 function go(index){if(!valid||closed)return false;var target=Math.max(1,Math.min(count,Math.floor(Number(index)||0)+1));if(target===page)return false;page=target;paint();return true;}
 if(valid){
  root.appendChild(toolbar);root.appendChild(paper);
  pages.forEach(function(name,index){var figure=node('figure','huwabc-song-pdf-page'),img=node('img');img.src=Assets.imageSource(wiki,name);img.alt=(choice.label||'PDF')+' · side '+(index+1);img.loading=index<2?'eager':'lazy';figure.appendChild(img);figure.appendChild(node('figcaption','',String(index+1)));paper.appendChild(figure);figures.push(figure);});
 }else if(url){
  var object=node('object','huwabc-song-pdf-object');object.type='application/pdf';object.data=url;object.setAttribute('aria-label',choice.label||'PDF');root.appendChild(object);
 }else root.appendChild(node('p','huwabc-song-pdf-error','PDF-kilden er ikke tilgængelig. Vælg en anden visning.'));
 if(url){var source=node('p','huwabc-song-pdf-source'),link=node('a','','Åbn PDF');link.href=url;link.target='_blank';link.rel='noopener';source.appendChild(link);root.appendChild(source);}
 var api={element:root,info:function(){return {page:page,count:count,shown:valid?Math.min(shown(),Math.max(1,count-page+1)):1,mode:valid&&shown()===2?'spread':'single',ready:valid||!!url};},go:go,
  next:function(){return go(page+shown()-1);},previous:function(){return go(page-shown()-1);},setSpread:function(value){spread=Number(value)===2?2:Number(value)===1?1:'auto';layout.value=String(spread);paint();},setFullscreen:function(){},
  openPrintPreview:function(){if(!url||closed)return false;link.click();return true;},
  destroy:function(){if(closed)return;closed=true;if(resize)resize.disconnect();if(win)win.removeEventListener('resize',paint);if(blobUrl)win.URL.revokeObjectURL(blobUrl);root.remove();}
 };
 if(valid){page=Math.max(1,Math.min(count,Number(options.page)||1));if(win.ResizeObserver){resize=new win.ResizeObserver(paint);resize.observe(host);}else win.addEventListener('resize',paint);paint();}
 return api;
}
exports.choices=choices;exports.resolve=resolve;exports.abcSource=abcSource;exports.installStyle=installStyle;exports.pdf=pdf;
exports.playbackShift=playbackShift;exports.keyStatus=keyStatus;exports.soundingConfig=soundingConfig;exports.shiftNotes=shiftNotes;exports.soundingAudio=soundingAudio;
})();
