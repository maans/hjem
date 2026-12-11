/*\
title: $:/plugins/huwiki/abc/projector-sources.js
type: application/javascript
module-type: library
\*/
(function(){
'use strict';
function text(value){return typeof value==='string'?value:'';}
var snapshots=new WeakMap(),assetSerial=0;
function fields(wiki,title){return wiki&&wiki.getTiddler&&wiki.getTiddler(title)?.fields||{};}
function snapshot(wiki,title){
 if(!wiki||!title)return '';var data=snapshots.get(wiki);if(!data){data={current:Object.create(null),versions:Object.create(null)};snapshots.set(wiki,data);}
 var value=fields(wiki,title),current=data.current[title];if(current&&current.fields===value)return current.key;
 var key='asset-'+(++assetSerial);data.current[title]={key:key,fields:value};data.versions[key]=value;return key;
}
function assetFields(wiki,title,version){var data=wiki&&snapshots.get(wiki);return version&&data&&data.versions[version]||fields(wiki,title);}
function titles(value){
 if(Array.isArray(value))return value.filter(function(s){return typeof s==='string';});
 var result=[],match,re=/\[\[([\s\S]*?)\]\]|([^\s]+)/g;
 while((match=re.exec(text(value))))result.push(match[1]===undefined?match[2]:match[1]);
 return result;
}
function https(value){
 try{var url=new URL(text(value));return url.protocol==='https:'&&!url.username&&!url.password?url.href:'';}catch(ignore){return '';}
}
function rasterType(value){return /^image\/(?:png|jpeg|gif|webp|avif)$/.test(value);}
function cleanBase64(value){var data=text(value).replace(/\s+/g,'');return data&&data.length%4===0&&/^[a-z0-9+/]*={0,2}$/i.test(data)?data:'';}
function imageSource(wiki,title,version){
 var f=assetFields(wiki,title,version);if(!rasterType(f.type))return '';
 return https(f._canonical_uri)||(cleanBase64(f.text)?'data:'+f.type+';base64,'+cleanBase64(f.text):'');
}
function pdfSource(wiki,title,url,version){
 if(url)return https(url);
 var f=assetFields(wiki,title,version);if(f.type!=='application/pdf')return '';
 return https(f._canonical_uri)||(cleanBase64(f.text)?'data:application/pdf;base64,'+cleanBase64(f.text):'');
}
function pageTitles(wiki,title){return titles(fields(wiki,title)['repertoire-pdf-pages']);}
function sourceLabel(wiki,title){var f=fields(wiki,title);return text(f.caption)||text(f['repertoire-projector-label'])||title;}
function listSources(wiki,current,title,language){
 current=current||{};var en=/^en(?:-|$)/i.test(text(language)),out=[],seen=Object.create(null);
 function add(source){if(!seen[source.id]){seen[source.id]=true;out.push(source);}}
 add({id:'text',kind:'text',label:en?'Text from the chord sheet':'Tekst fra akkordarket',group:en?'Song':'Nummeret'});
 if(text(current['repertoire-projector-slides']).trim()||text(current['repertoire-projector-slides-source']).trim()){
  add({id:'custom',kind:'custom',label:text(current['repertoire-projector-label'])||text(current['repertoire-projector-slides-source'])||(en?'Own slides':'Egne slides'),group:en?'Song':'Nummeret'});
 }
 var references=titles(current['repertoire-projector-slide-sources']);
 references.forEach(function(ref){if(fields(wiki,ref).title)add({id:'custom:'+ref,kind:'custom-reference',ref:ref,label:sourceLabel(wiki,ref),group:en?'Slide versions':'Slideudgaver'});});
 var linked=Object.create(null),workNames=Object.create(null);
 [title,current.title,current['repertoire-work-title'],current['music-title']].forEach(function(value){if(value)workNames[String(value)]=true;});
 ['repertoire-pdf','repertoire-guitar-pdf','repertoire-score-pdf'].forEach(function(key){
  var ref=text(current[key]);if(!ref)return;
  if(fields(wiki,ref).type==='application/pdf')linked[ref]=true;
  else if(https(ref))add({id:'pdf-url:'+key,kind:'pdf',url:https(ref),label:text(current[key+'-label'])||text(current['repertoire-pdf-label'])||'PDF',group:en?'Song':'Nummeret'});
 });
 if(current.type==='application/pdf'&&current.title)linked[current.title]=true;
 var all=wiki&&wiki.allTitles?wiki.allTitles():[];
 all.forEach(function(name){var f=fields(wiki,name);if(f.type==='application/pdf'&&workNames[f['repertoire-work-title']])linked[name]=true;});
 Object.keys(linked).forEach(function(ref){add({id:'pdf:'+ref,kind:'pdf',ref:ref,label:sourceLabel(wiki,ref),group:en?'Song PDF':'Nummerets PDF'});});
 all.filter(function(name){return fields(wiki,name).type==='application/pdf'&&!linked[name];}).sort().forEach(function(ref){
  add({id:'pdf:'+ref,kind:'pdf',ref:ref,label:sourceLabel(wiki,ref),group:en?'Other PDFs in this wiki':'Andre PDF’er i wikien'});
 });
 add({id:'pause',kind:'pause',label:en?'Pause screen':'Pauseskærm',group:en?'Screen':'Skærm'});
 return out;
}
function pdfDeck(wiki,choice,title,language){
 var en=/^en(?:-|$)/i.test(text(language)),f=fields(wiki,choice.ref),pages=pageTitles(wiki,choice.ref),valid=pages.length&&pages.every(function(page){return !!imageSource(wiki,page);});
 var deck={title:title,sourceKind:'pdf',sourceLabel:'PDF · '+choice.label,sourceRef:choice.ref||'',slides:[],warnings:[],followable:false,manualDocument:false,pageCount:0};
 if(valid){
  deck.pageCount=pages.length;
  deck.slides=pages.map(function(page,index){return {id:'pdf-'+choice.id+'-'+(index+1),label:(en?'Page ':'Side ')+(index+1)+' / '+pages.length,lines:[],imageTitle:page,assetVersion:snapshot(wiki,page),alt:choice.label+' · '+(en?'page ':'side ')+(index+1),bar:null,occurrence:null,startMilliseconds:null,endMilliseconds:null};});
 }else if(pdfSource(wiki,choice.ref,choice.url)){
  var count=Number(f['repertoire-pdf-page-count']);deck.pageCount=Number.isInteger(count)&&count>0?count:0;deck.manualDocument=true;
  deck.slides=[{id:'pdf-'+choice.id,label:en?'Page 1':'Side 1',lines:[],pdfTitle:choice.ref||'',pdfUrl:choice.url||'',assetVersion:snapshot(wiki,choice.ref),pdfPage:1,bar:null,occurrence:null,startMilliseconds:null,endMilliseconds:null}];
  deck.warnings.push(en?'Manual PDF: choose the page number.':'Manuel PDF: vælg sidetal.');
 }else deck.warnings.push(en?'This PDF source is unavailable. Choose another source.':'PDF-kilden er ikke tilgængelig. Vælg en anden kilde.');
 return deck;
}
exports.fields=fields;exports.titles=titles;exports.https=https;exports.imageSource=imageSource;exports.pdfSource=pdfSource;
exports.pageTitles=pageTitles;exports.listSources=listSources;exports.pdfDeck=pdfDeck;
})();
