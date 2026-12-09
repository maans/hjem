/*\
title: $:/musik/print/startup.js
type: application/javascript
module-type: startup
\*/
(function(){
"use strict";
var TITLE="Lille store verden", BASE="https://måns.dk/wiki/musik/print/", current=null;
function el(tag,cls,value) {
  var n=document.createElement(tag);if(cls)n.className=cls;if(value!==undefined)n.textContent=value;return n;
}
function parts(abc) {
  var out=[],part=null;
  abc.split(/\r?\n/).forEach(function(line){
    if(line.startsWith("P:")){part={title:line.slice(2).trim(),bars:[]};out.push(part);}
    else if(part&&line.indexOf('"')>=0)line.split(/\|+/).forEach(function(bit){
      var chords=[...bit.matchAll(/"([^"]+)"z(\d*)/g)].map(function(m){return {name:m[1],beats:Number(m[2]||1)};});
      if(chords.length)part.bars.push(chords);
    });
  });
  return out;
}
function style() {
 if(document.getElementById("musik-print-css"))return;
 var s=el("style");s.id="musik-print-css";
 s.textContent=[
 '#musik-print-preview{position:fixed;inset:0;z-index:2147483640;overflow:auto;background:#e8eeee;color:#193e39;font:15px/1.5 system-ui,sans-serif}',
 '#musik-print-preview .mp-actions{position:sticky;top:0;z-index:3;display:flex;flex-wrap:wrap;align-items:center;gap:12px;padding:12px;background:white;border-bottom:1px solid #bbd1cb}',
 '#musik-print-preview .mp-actions button,#musik-print-preview .mp-actions a{border:1px solid #589083;background:white;color:#1b534a;padding:9px 13px;border-radius:7px;cursor:pointer;text-decoration:none;font:600 14px system-ui,sans-serif}',
 '#musik-print-preview .mp-actions button.mp-primary{background:#1b534a;color:white}',
 '#musik-print-preview .mp-paper{box-sizing:border-box;width:210mm;max-width:calc(100vw - 24px);margin:18px auto;padding:16mm 13mm;background:white;box-shadow:0 3px 14px #0002}',
 '#musik-print-preview .mp-head{border-bottom:1px solid #aac8bd;padding-bottom:10px;margin-bottom:12px}',
 '#musik-print-preview .mp-head h1{font:700 26px system-ui,sans-serif;margin:0;color:#163e39}',
 '#musik-print-preview .mp-head p{margin:4px 0;color:#276b5c}',
 '#musik-print-preview h2{font:650 16px system-ui,sans-serif;margin:12px 0 7px;color:#186252}',
 '#musik-print-preview .mp-section{break-inside:avoid-page;padding-bottom:10px}',
 '#musik-print-preview .mp-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px}',
 '#musik-print-preview .mp-bar{display:flex;align-items:center;justify-content:space-around;min-width:0;min-height:44px;gap:1px;padding:3px;border:1px solid #c9dcd5;border-radius:4px;font:700 12px system-ui,sans-serif;white-space:nowrap;box-sizing:border-box}',
 '#musik-print-preview .mp-bar.mp-many{font-size:8px}',
 '#musik-print-preview .mp-notes{break-inside:avoid-page;margin-bottom:22px}',
 '#musik-print-preview .mp-notes svg{display:block;width:100%!important;height:auto!important;max-width:100%}',
 '#musik-print-preview .mp-note{font-size:12px;color:#526960}',
 '@media print{@page{size:A4 portrait;margin:13mm}body.musik-print-active>:not(#musik-print-preview){display:none!important}body.musik-print-active #musik-print-preview{position:static!important;overflow:visible!important;background:white!important}#musik-print-preview .mp-actions{display:none!important}#musik-print-preview .mp-paper{width:100%!important;max-width:none!important;margin:0!important;padding:0!important;box-shadow:none!important}#musik-print-preview .mp-section,#musik-print-preview .mp-notes{break-inside:avoid-page}}'
 ].join("\n");
 document.head.appendChild(s);
}
function open(mode) {
 if(current)current();
 var record=$tw.wiki.getTiddler(TITLE),abc=record&&record.fields["abc-source"],sections=parts(abc||"");
 if(!sections.length){window.alert("ABC-kilden er tom.");return;}
 style();
 var outer=el("section");outer.id="musik-print-preview";outer.setAttribute("role","dialog");outer.setAttribute("aria-modal","true");
 var toolbar=el("nav","mp-actions");
 toolbar.appendChild(el("strong","",mode==="chords"?"Akkordark · Em":"Nodeark · Em"));
 var print=el("button","mp-primary","Udskriv");print.type="button";toolbar.appendChild(print);
 var pdf=el("a","",mode==="chords"?"Hent akkordark · PDF":"Hent nodeark · PDF");
 pdf.href=BASE+(mode==="chords"?"lille-store-verden-em-akkorder.pdf":"lille-store-verden-em-noder.pdf");
 pdf.setAttribute("download","");toolbar.appendChild(pdf);
 var close=el("button","","Luk");close.type="button";toolbar.appendChild(close);
 var note=el("span","mp-note","PDF-linket er en udgave af den publicerede sang. Printerdialogen bruger de aktuelle ABC-akkorder.");toolbar.appendChild(note);
 outer.appendChild(toolbar);
 var paper=el("article","mp-paper"),head=el("header","mp-head");
 head.appendChild(el("h1","","Lille store verden"));
 head.appendChild(el("p","",mode==="chords"?"Akkordark · Em":"Nodeark · Em"));
 head.appendChild(el("small","","Efterskolesangbogen nr. 128 · fra F#m til Em · 34 takter fra håndskrevet ark · ingen transskriberet melodi"));
 paper.appendChild(head);
 if(mode==="chords"){
   sections.forEach(function(sec){
     var block=el("section","mp-section"),grid=el("div","mp-grid");
     block.appendChild(el("h2","",sec.title));
     sec.bars.forEach(function(chords){
       var bar=el("div","mp-bar"+(chords.length>2?" mp-many":""));
       chords.forEach(function(ch){bar.appendChild(el("span","",ch.name));});grid.appendChild(bar);
     });
     block.appendChild(grid);paper.appendChild(block);
   });
 }else{
   var abcjs;
   try{abcjs=require("$:/plugins/huwiki/abc/vendor/abcjs.js");}catch(e){note.textContent="ABC-rendereren kunne ikke åbnes: "+e.message;}
   var index=abc.search(/^P:/m),header=index<0?abc:abc.slice(0,index);
   sections.forEach(function(sec){
     for(var start=0;start<sec.bars.length;start+=4){
       var block=el("section","mp-notes");
       block.appendChild(el("h2","",sec.title+(start?" (fortsat)":"")));
       var host=el("div","mp-score");
       block.appendChild(host);paper.appendChild(block);
       if(abcjs){
         try{
           var bars=sec.bars.slice(start,start+4).map(function(events){
             return events.map(function(e){return '"'+e.name+'"z'+(e.beats===1?"":e.beats);}).join(" ");
           });
           var tune=header+"\nP:"+sec.title+"\n"+bars.join(" | ")+" |]";
           abcjs.renderAbc(host,tune,{responsive:"resize",staffwidth:660,scale:.9,paddingtop:0,paddingbottom:0});
         }catch(e){host.textContent="Kunne ikke tegne ABC-nodearket: "+e.message;}
       }
     }
   });
 }
 outer.appendChild(paper);document.body.appendChild(outer);
 document.body.classList.add("musik-print-active");
 var prior=document.activeElement;
 function key(e){if(e.key==="Escape"){e.preventDefault();end();}}
 function end(){
   document.removeEventListener("keydown",key,true);
   document.body.classList.remove("musik-print-active");
   outer.remove();if(current===end)current=null;
   if(prior&&prior.isConnected)try{prior.focus({preventScroll:true});}catch(e){}
 }
 close.addEventListener("click",end);document.addEventListener("keydown",key,true);
 print.addEventListener("click",function(){try{window.print();}catch(e){note.textContent="Printerdialogen blev ikke åbnet. Brug Hent PDF: "+e.message;}});
 close.focus();current=end;
}
function click(e){
 var b=e.target&&e.target.closest&&e.target.closest("button");if(!b)return;
 var direct=b.getAttribute("data-musik-print");
 if(direct==="chords"||direct==="notes"){e.preventDefault();e.stopImmediatePropagation();open(direct);return;}
 var frame=b.closest('.tc-tiddler-frame[data-tiddler-title="'+TITLE+'"]');
 if(!frame||!b.closest(".huwabc-score"))return;
 var label=(b.getAttribute("aria-label")||b.textContent||"").trim();
 if(!b.classList.contains("huwabc-print-score")&&!/^(Udskriv|Print)$/.test(label))return;
 e.preventDefault();e.stopImmediatePropagation();
 var score=b.closest(".huwabc-score");
 open(score.querySelector(".huwabc-chord-overview")?"chords":"notes");
}
exports.name="musik-print-bridge";exports.after=["load-modules"];exports.before=["startup"];exports.synchronous=true;
exports.startup=function(){if(typeof document!=="undefined"&&!document._musikPrintBridge){document._musikPrintBridge=true;document.addEventListener("click",click,true);}};
})();