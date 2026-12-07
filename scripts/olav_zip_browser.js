/*\
title: $:/olav/zip-browser.js
type: application/javascript
module-type: startup
\*/
(function() {
"use strict";
exports.name="olav-zip-browser-download";
exports.platforms=["browser"];
exports.after=["startup"];
exports.synchronous=true;

var API="https://api.github.com/repos/maans/hjem/contents/wiki/olav/media?ref=main";
var RAW="https://raw.githubusercontent.com/maans/hjem/main/wiki/olav/media/";
var AUDIO=/\.(?:mp3|m4a|aac|ogg|oga|wav|flac)$/i;
var busy=false,lastUrl=null;

function currentHtml(){
  // Use exactly the same live wiki rendering as TiddlyWiki's SaveWiki button.
  // Never fetch the published index.html: it excludes the reader's changes.
  var wiki=$tw.wiki;
  var template=String(wiki.getTiddlerText("$:/config/SaveWikiButton/Template","$:/core/save/all")||"").trim();
  if(!template)template="$:/core/save/all";
  var html=wiki.renderTiddler("text/plain",template);
  if(!html||html.indexOf("tiddlywiki-tiddler-store")<0)
    throw new Error("Kunne ikke danne en fuldstændig wiki fra dine aktuelle ændringer.");
  return html;
}

async function mediaList(){
  var response=await fetch(API,{cache:"no-store"});
  if(!response.ok)throw new Error("Kunne ikke finde lydfiler på GitHub (HTTP "+response.status+").");
  var entries=await response.json();
  if(!Array.isArray(entries))throw new Error("GitHub returnerede ikke en liste over lydfiler.");
  var files=entries.filter(function(f){
    return f.type==="file"&&typeof f.name==="string"&&
      f.name!==""&&!f.name.includes("/")&&!f.name.includes("\\")&&
      !f.name.startsWith(".")&&AUDIO.test(f.name)&&Number(f.size)>0;
  }).sort(function(a,b){return a.name.localeCompare(b.name);});
  if(!files.length)throw new Error("Ingen lydfiler fundet på GitHub.");
  return files;
}

async function zipCurrentWiki(html,status){
  var JSZip=require("$:/olav/vendor/jszip.js");
  var zip=new JSZip();
  zip.file("Olavs-repertoire.html",html,{compression:"DEFLATE",compressionOptions:{level:6}});
  var files=await mediaList();
  for(var i=0;i<files.length;i++){
    var f=files[i];
    status.textContent="Henter lydfil "+(i+1)+" af "+files.length+": "+f.name;
    var url=RAW+encodeURIComponent(f.name);
    var response=await fetch(url,{cache:"no-store"});
    if(!response.ok)throw new Error("Kunne ikke hente "+f.name+" (HTTP "+response.status+").");
    var blob=await response.blob();
    if(blob.size!==Number(f.size))
      throw new Error("Lydfilen "+f.name+" er ændret under download. Prøv igen.");
    // Lossy audio is already compressed; STORE keeps its bytes unchanged.
    // The HTML is genuinely compressed with DEFLATE level 6.
    zip.file(f.name,blob,{compression:"STORE"});
  }
  status.textContent="Komprimerer wiki og "+files.length+" lydfil(er)…";
  return zip.generateAsync({type:"blob",compression:"DEFLATE",
    compressionOptions:{level:6},streamFiles:true},function(info){
    status.textContent="Pakker ZIP: "+Math.round(info.percent||0)+" %";
  });
}

function showDownload(blob,filename,status){
  if(lastUrl)URL.revokeObjectURL(lastUrl);
  lastUrl=URL.createObjectURL(blob);
  var link=document.createElement("a");
  link.href=lastUrl;
  link.download=filename;
  link.textContent="Hent "+filename;
  link.setAttribute("data-olav-download-ready","yes");
  status.textContent="Filen er klar. ";
  status.appendChild(link);
  // Autodownload where allowed, with a real link for iPad/Safari where
  // a second user gesture can be required after the asynchronous fetch.
  link.click();
}

async function handleDownload(button){
  if(busy)return;
  busy=true;
  var mode=button.getAttribute("data-olav-download");
  var label=button.textContent;
  var status=button.closest(".olav-home").querySelector("[data-olav-download-status]");
  if(!status){status=document.createElement("p");button.parentNode.appendChild(status);}
  button.disabled=true;
  button.textContent=mode==="zip"?"Danner ZIP…":"Gemmer wiki…";
  status.textContent="Henter den aktuelle wiki med dine ændringer…";
  try{
    var html=currentHtml(); // Snapshot at the moment of the click.
    if(mode==="zip"){
      var archive=await zipCurrentWiki(html,status);
      showDownload(archive,"Olavs-repertoire-med-lyd.zip",status);
    }else{
      showDownload(new Blob([html],{type:"text/html;charset=utf-8"}),"Olavs-repertoire.html",status);
    }
  }catch(error){
    status.textContent="Download mislykkedes: "+String(error&&error.message||error);
    if(typeof console!=="undefined")console.error("Olav download",error);
  }finally{
    button.disabled=false;
    button.textContent=label;
    busy=false;
  }
}

exports.startup=function(){
  if(typeof document==="undefined")return;
  document.addEventListener("click",function(event){
    var target=event.target;
    var button=target&&target.closest&&target.closest("[data-olav-download]");
    if(!button||button.disabled||!button.closest(".olav-home"))return;
    event.preventDefault();
    handleDownload(button);
  });
};
})();