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
  var label=button.textContent;
  var status=button.closest(".olav-home").querySelector("[data-olav-download-status]");
  if(!status){status=document.createElement("p");button.parentNode.appendChild(status);}
  button.disabled=true;
  button.textContent="Danner ZIP…";
  status.textContent="Henter den aktuelle wiki med dine ændringer…";
  try{
    var html=currentHtml(); // Snapshot at the moment of the click.
    var archive=await zipCurrentWiki(html,status);
    showDownload(archive,"Olavs-repertoire-med-lyd.zip",status);
  }catch(error){
    status.textContent="Download mislykkedes: "+String(error&&error.message||error);
    if(typeof console!=="undefined")console.error("Olav download",error);
  }finally{
    button.disabled=false;
    button.textContent=label;
    busy=false;
  }
}


/* Choose media according to where this wiki is running.
   A live website must never try a sibling file that does not exist there.
   A downloaded single-file wiki tries local audio, then HTTPS. */
function setUpHomeAudio(audio){
  if(!audio||audio.getAttribute("data-olav-audio-ready")==="yes")return;
  var online=audio.getAttribute("data-olav-online-src");
  var local=audio.getAttribute("data-olav-local-src");
  if(!online)return;
  audio.setAttribute("data-olav-audio-ready","yes");
  var isLocal=window.location.protocol==="file:"&&!!local;
  var remoteBackup="https://raw.githubusercontent.com/maans/hjem/main/wiki/olav/media/ring-them-bells-take2.mp3";
  var candidates=isLocal?[{url:local,mode:"local"},{url:online,mode:"online-fallback"},{url:remoteBackup,mode:"github-fallback"}]:
    [{url:online,mode:"online"},{url:remoteBackup,mode:"github-fallback"}];
  var sourceIndex=0;
  var playButton=document.createElement("button");
  playButton.type="button";
  playButton.className="olav-link olav-audio-play";
  playButton.setAttribute("data-olav-play","ring-them-bells");
  playButton.textContent="▶ Afspil optagelsen";
  var message=document.createElement("span");
  message.className="olav-note olav-audio-status";
  message.setAttribute("role","status");
  message.setAttribute("aria-live","polite");
  message.style.marginLeft=".6em";
  audio.parentNode.insertBefore(playButton,audio);
  audio.parentNode.insertBefore(message,audio);
  function source(index){
    sourceIndex=index;
    audio.setAttribute("data-olav-audio-source",candidates[index].mode);
    if(audio.getAttribute("src")!==candidates[index].url)audio.src=candidates[index].url;
  }
  async function play(){
    message.textContent="";
    try{
      if(audio.error&&sourceIndex+1<candidates.length)source(sourceIndex+1);
      await audio.play();
    }catch(error){
      // Try the same published MP3 from GitHub if the hosting endpoint is unavailable.
      if(sourceIndex+1<candidates.length){
        source(sourceIndex+1);
        try{await audio.play();return;}catch(fallbackError){error=fallbackError;}
      }
      message.textContent="Kunne ikke afspille lydfilen. Brug linket ‘Åbn optagelsen direkte’ nedenfor.";
      if(typeof console!=="undefined")console.warn("Olav home audio",error);
    }
  }
  playButton.addEventListener("click",function(event){
    event.preventDefault();
    event.stopPropagation();
    if(audio.paused)play();else audio.pause();
  });
  audio.addEventListener("play",function(){playButton.textContent="Ⅱ Pause optagelsen";message.textContent="";});
  audio.addEventListener("pause",function(){playButton.textContent="▶ Afspil optagelsen";});
  audio.addEventListener("ended",function(){playButton.textContent="▶ Afspil optagelsen";});
  audio.addEventListener("error",function(){
    if(sourceIndex+1>=candidates.length){
      message.textContent="Lydfilen kunne ikke indlæses. Prøv det direkte link nedenfor.";
      return;
    }
    var shouldContinue=!audio.paused;
    source(sourceIndex+1);
    audio.load();
    if(shouldContinue)play();
  });
  source(0);
}
function scanHomeAudio(node){
  if(!node)return;
  if(node.nodeType===1&&node.matches&&node.matches("audio[data-olav-home-audio]"))
    setUpHomeAudio(node);
  if(node.querySelectorAll)
    Array.prototype.forEach.call(node.querySelectorAll("audio[data-olav-home-audio]"),setUpHomeAudio);
}

exports.startup=function(){
  if(typeof document==="undefined")return;
  scanHomeAudio(document);
  // TiddlyWiki renders its story after startup and may rebuild it on navigation.
  if(typeof MutationObserver!=="undefined"){
    var observer=new MutationObserver(function(changes){
      changes.forEach(function(change){
        Array.prototype.forEach.call(change.addedNodes,scanHomeAudio);
      });
    });
    observer.observe(document.documentElement,{childList:true,subtree:true});
  }
  document.addEventListener("click",function(event){
    var target=event.target;
    var button=target&&target.closest&&target.closest('[data-olav-download="zip"]');
    if(!button||button.disabled||!button.closest(".olav-home"))return;
    event.preventDefault();
    handleDownload(button);
  });
};
})();