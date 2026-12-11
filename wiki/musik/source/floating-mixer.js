/*\
title: $:/plugins/huwiki/abc/floating-mixer.js
type: application/javascript
module-type: library
\*/
(function () {
  'use strict';
  var Routing = require('$:/plugins/huwiki/abc/voice-routing.js');
  var VoiceControls = require('$:/plugins/huwiki/abc/voice-controls.js');
  var Accompaniment = require('$:/plugins/huwiki/abc/accompaniment.js');
  var ChordChart = require('$:/plugins/huwiki/abc/chord-chart.js');
  var PlaybackFeedback = require('$:/plugins/huwiki/abc/playback-feedback.js');
  var MiniYoutube = require('$:/plugins/huwiki/abc/mini-youtube.js');
  var MiniRecording = require('$:/plugins/huwiki/abc/mini-recording.js');
  var TransportControls = require('$:/plugins/huwiki/abc/transport-controls.js');
  var PerformanceTimeline = require('$:/plugins/huwiki/abc/performance-timeline.js');
  var Projector = require('$:/plugins/huwiki/abc/projector.js');
  var positions = new WeakMap();
  var mixerSerial = 0;
  // All paths share a 24px view box. Eye states differ in shape as well as colour.
  var eyePath = 'M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12z M14.5 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z';
  var iconPaths = {
    voices:'M9 17V5l11-2v12 M9 9l11-2 M9 17c0 1.7-1.7 3.2-3.7 3.2-1.6 0-2.6-.9-2.4-2.2.2-1.5 1.8-2.8 3.7-2.8 1.4 0 2.4.7 2.4 1.8z M20 15c0 1.7-1.7 3.2-3.7 3.2-1.6 0-2.6-.9-2.4-2.2.2-1.5 1.8-2.8 3.7-2.8 1.4 0 2.4.7 2.4 1.8z',
    accompaniment:'M5 3l12 4 M19 2L8 7 M3 11c0-1.7 4-3 9-3s9 1.3 9 3-4 3-9 3-9-1.3-9-3z M3 11v6c0 1.7 4 3 9 3s9-1.3 9-3v-6 M6 13l3 6 3-5 3 5 3-6',
    chords:'M12 6c-1.2-1.3-2.5-1.7-4-1.7C4 4.3 2 7.6 2 12s2 7.7 6 7.7c1.7 0 3-.6 4-1.9 M15 5h7l-5 8',
    notation:eyePath,
    projector:'M3 3h18v13H3z M12 16v5 M7 21h10 M6 7h12 M6 11h9',
    youtube:'M6 5h12q4 0 4 4v6q0 4-4 4H6q-4 0-4-4V9q0-4 4-4z M10 9l5 3-5 3z',
    recording:'M5 8v8 M9 4v16 M13 9v6 M17 6v12 M21 10v4',
    normal:eyePath,
    solo:'M2 7V3h4 M18 3h4v4 M22 17v4h-4 M6 21H2v-4 M4 12s3-4.5 8-4.5 8 4.5 8 4.5-3 4.5-8 4.5S4 12 4 12z M14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
    hidden:'M3 3l18 18 M9.5 6.4A11 11 0 0 1 12 6c6 0 10 6 10 6a22 22 0 0 1-3.2 3.6 M6 7.8A22 22 0 0 0 2 12s4 6 10 6a13 13 0 0 0 4.3-.8'
  };
  function icon(doc,kind) {
    var ns='http://www.w3.org/2000/svg',svg=doc.createElementNS(ns,'svg'),path=doc.createElementNS(ns,'path');
    svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
    path.setAttribute('d',iconPaths[kind]);svg.appendChild(path);return svg;
  }


  // Compatibility for older wikis with orchestra-prefixed source titles.
  // Shared library pieces use their own titles; other separators stay whole.
  function displayMusicTitle(wiki,fullTitle) {
    var full=String(fullTitle||""),separator=" · ",at=full.indexOf(separator);
    if(at<1)return full;
    var orchestra=full.slice(0,at),song=full.slice(at+separator.length);
    if(!song||!wiki||typeof wiki.getTiddler!=="function")return full;
    var orchestraRecord=wiki.getTiddler("Repertoire/Orkestre/"+encodeURIComponent(orchestra));
    if(orchestraRecord&&orchestraRecord.fields&&orchestraRecord.fields["repertoire-kind"]==="orchestra")return song;
    var score=wiki.getTiddler(full),tags=score&&(score.fields&&score.fields.tags||score.tags)||[];
    if(typeof tags==="string"){
      // Serialized demo tiddlers have space-separated tags; the live wiki uses arrays.
      tags=tags.split(/\s+/);
    }
    return Array.isArray(tags)&&tags.indexOf(orchestra)>=0&&tags.indexOf(orchestra+"Track")>=0?song:full;
  }

  // Match TiddlyWiki's actual sidebar visibility (not merely its presence
  // in the DOM). Used before building a mixer so an open score can dock
  // immediately instead of briefly covering the notation.
  function sidebarAvailable(doc,wiki){
    if(!doc||!doc.querySelector)return false;
    var sidebar=doc.querySelector('.tc-sidebar-scrollable');
    var wrapper=sidebar&&sidebar.firstElementChild;
    var header=wrapper&&wrapper.querySelector('.tc-sidebar-header');
    var dock=header?wrapper:sidebar;
    if(!dock||!dock.isConnected)return false;
    var state=wiki&&wiki.getTiddlerText&&wiki.getTiddlerText('$:/state/sidebar','yes');
    if(/^(?:no|hide|hidden|closed)$/i.test(String(state)))return false;
    // TiddlyWiki may keep the "show sidebar" button in the DOM even while
    // it is hidden. Only a visibly rendered button indicates a collapsed
    // sidebar. This also handles narrow iPad layouts where the sidebar is
    // offscreen but still has dimensions.
    var win=doc.defaultView,showButton=doc.querySelector('.tc-show-sidebar-btn');
    if(showButton&&win&&win.getComputedStyle){
      var buttonStyle=win.getComputedStyle(showButton),buttonRect=showButton.getBoundingClientRect();
      if(buttonStyle.display!=='none'&&buttonStyle.visibility!=='hidden'&&
         Number(buttonStyle.opacity)!==0&&buttonRect.width>0&&buttonRect.height>0&&
         buttonRect.right>0&&buttonRect.left<win.innerWidth&&
         buttonRect.bottom>0&&buttonRect.top<win.innerHeight)return false;
    }
    var target=header||sidebar,rect=target.getBoundingClientRect();
    var style=win&&win.getComputedStyle?win.getComputedStyle(target):null;
    return !!style&&style.display!=='none'&&style.visibility!=='hidden'&&
      rect.width>0&&rect.height>0&&rect.right>24&&rect.left<win.innerWidth-24&&
      rect.bottom>0&&rect.bottom<win.innerHeight-40;
  }
  function mount(options) {
    options = options || {};
    var doc = options.host && options.host.ownerDocument || document;
    var win = doc.defaultView || window;
    if (!options.host || !options.ABC&&!options.videoOnly) return { update: function () {}, destroy: function () {}, show: function () {}, toggle: function () {} };
    var wiki = options.wiki;
    var isDanish = !wiki || !wiki.getTiddlerText || /da/i.test(wiki.getTiddlerText('$:/language', 'da'));
    function word(da, en) { return isDanish ? da : en; }
    function node(tag, cls, value) { var e = doc.createElement(tag); if (cls) e.className = cls; if (value !== undefined) e.textContent = value; return e; }
    var musicTitle=String(options.stateTitle||options.title||word('Mixer','Mixer'));
    var caption=displayMusicTitle(wiki,String(options.title||musicTitle));
    // Persist layout by the complete source ID, independently of its caption.
    var storeKey='huwabc-mini-mixer-layout-v3-'+musicTitle;
    function safeState() { try { return JSON.parse(win.sessionStorage.getItem(storeKey) || 'null'); } catch (_) { return null; } }
    function saveState() { try { win.sessionStorage.setItem(storeKey, JSON.stringify({floating:floating,x:x,y:y,collapsed:collapsed})); } catch (_) {} }
    var initial = safeState() || positions.get(doc) || {};
    // Opening a new score prefers the visible sidebar, even if a different
    // tiddler was detached earlier. Retain its last floating coordinates,
    // but do not remember the detached state across tiddler openings.
    // Explicit initialFloating (e.g. fullscreen/desk) still takes priority.
    var manuallyDetached=!!options.initialFloating;
    var floating=manuallyDetached;
    var floatingAnchor=options.anchor||null;
    var overlap=doc.querySelectorAll('.huwabc-mini-mixer--floating').length;
    var x = Number.isFinite(initial.x) ? initial.x : 100+overlap*26;
    var y = Number.isFinite(initial.y) ? initial.y : 105+overlap*26;
    var collapsed=!!initial.collapsed,skipTitleClick=false,currentlyPlaying=false,currentlyPreparing=false,activeChord=-1;
    var visibleRequested = options.initiallyVisible !== false;
    var closed = false, dragging = null, voices = [], rows = [], backingRows = [],chordNodes=[];
    var chart={chords:[],measures:[],noteTimes:{}};
    var performanceGrid=null,performanceRows=[],activePerformance=-1;
    var current = Accompaniment.clean(options.getConfig && options.getConfig());
    var sidebar = doc.querySelector('.tc-sidebar-scrollable');
    var wrapper = sidebar && sidebar.firstElementChild;
    var dockHeader = wrapper && wrapper.querySelector('.tc-sidebar-header');
    var dock = dockHeader ? wrapper : sidebar;
    var canDock = !!dock;
    if (!canDock) floating = true; // Published static pages have no TiddlyWiki sidebar.
    var selectedTab = 'voices',projectorMediaMode=false;
    var recordingInfo=typeof MiniRecording.recording==='function'?MiniRecording.recording(wiki,musicTitle):null;
    if(options.recordingScope==='source'&&recordingInfo&&recordingInfo.workTitle!==musicTitle)recordingInfo=null;
    var hasRecording=!!(recordingInfo&&recordingInfo.src),mediaTab=hasRecording?'recording':'youtube';
    // The projector tab is a view of the current output, not a change of
    // playback source. Retain the media transport when entering its preview.
    function mediaSelected(){return selectedTab===mediaTab||selectedTab==='projector'&&projectorMediaMode;}
    var lastRecordingScoreBar=null,latestRecordingSync=recordingInfo?recordingInfo.sync.slice():[];
    function recordingTime(seconds,measure,cursor){
      if(!hasRecording)return;
      var scoreRoot=options.host.closest&&options.host.closest('.huwabc-score,.huwrep-book')||options.host;
      // Display the estimated current spoken/sung word on its own lyric line.
      // Saved downbeat-word corrections take priority exactly at their cue.
      if(recordingInfo.lyrics&&recordingInfo.lyrics.length&&scoreRoot&&scoreRoot.querySelector){
       var current=MiniRecording.wordAtTime&&MiniRecording.wordAtTime(recordingInfo.lyrics,seconds);
       var old=scoreRoot.querySelector('.huwabc-song-word--current');
       if(old){old.classList.remove('huwabc-song-word--current');old.classList.remove('huwabc-song-word--estimated');}
       if(current){
        var pins=MiniRecording.downbeatWordAnchors?MiniRecording.downbeatWordAnchors(latestRecordingSync,recordingInfo.lyrics):[];
        var pin=null;
        pins.forEach(function(a){if(a.lyricLine===current.line&&a.word&&
          Math.abs(a.time-seconds)<.36&&(!pin||Math.abs(a.time-seconds)<Math.abs(pin.time-seconds)))pin=a;});
        var targetWord=pin?pin.lyricWord:current.word;
        var at=scoreRoot.querySelector('.huwabc-song-lyrics-line[data-lyric-line="'+current.line+'"] .huwabc-song-word[data-word-index="'+targetWord+'"]');
        if(at){at.classList.add('huwabc-song-word--current');
         if(!pin||!pin.confirmed)at.classList.add('huwabc-song-word--estimated');}
       }
      }
      function clear(root,selector){
        if(!root||!root.querySelectorAll)return;
        Array.prototype.forEach.call(root.querySelectorAll(selector),function(cell){
          cell.classList.remove('huwabc-recording-follow','huwabc-recording-estimated');
          cell.style.removeProperty('--huwabc-playhead');
          var chip=cell.querySelector('.huwabc-recording-beat-cursor');
          if(chip)chip.remove();
        });
      }
      function follow(cell){
        if(!cell)return;
        cell.classList.add('huwabc-recording-follow');
        if(!cursor)return;
        cell.classList.toggle('huwabc-recording-estimated',!!cursor.estimated);
        cell.style.setProperty('--huwabc-playhead',String(cursor.progress));
        var chip=cell.querySelector('.huwabc-recording-beat-cursor');
        if(!chip){
          chip=node('span','huwabc-recording-beat-cursor');
          chip.setAttribute('aria-hidden','true');
          cell.appendChild(chip);
        }
        chip.textContent=String(cursor.beat)+'/'+String(cursor.beats)+(cursor.occurrence>1?' · '+cursor.occurrence+'. gang':'');
        chip.title='Takt '+measure+' · slag '+cursor.beat+' af '+cursor.beats+
          (cursor.estimated?' · beregnet':' · markeret');
      }
      clear(scoreRoot,'.huwabc-chord-overview-bar.huwabc-recording-follow');
      clear(chordList,'.huwabc-mini-mixer-chordbar.huwabc-recording-follow');
      lastRecordingScoreBar=measure;
      if(measure===null)return;
      if(scoreRoot&&scoreRoot.querySelectorAll)Array.prototype.forEach.call(
        scoreRoot.querySelectorAll('.huwabc-chord-overview-bar[data-bar="'+measure+'"]'),follow);
      follow(chordList.querySelector('.huwabc-mini-mixer-chordbar[data-bar="'+measure+'"]'));
      var target=chart.measures.find(function(bar){return bar.number===measure;});
      if(target&&target.chords&&target.chords[0])updateEvent({musicalTime:target.chords[0].time+0.00001});
    }

    var panel = node('section','huwabc-mini-mixer');
    panel.setAttribute('role','region');
    panel.setAttribute('aria-label',word('Minimixer','Mini mixer'));
    var header = node('div','huwabc-mini-mixer-header');
    var title = node('button','huwabc-mini-mixer-title',caption);title.type='button';
    var syncBadge=node('span','huwabc-mini-mixer-sync-badge','');
    syncBadge.hidden=true;
    syncBadge.setAttribute('aria-live','polite');
    title.title=word('Fold mixer sammen eller ud','Collapse or expand mixer');
    title.setAttribute('aria-label',caption+' · '+title.title);
    var count = node('span','huwabc-mini-mixer-count');
    var tools = node('div','huwabc-mini-mixer-tools');
    var play=node('button','huwabc-mini-mixer-play');play.type='button';
    var playSymbol=node('span','huwabc-mini-mixer-play-symbol','▶');play.appendChild(playSymbol);
    play.title=word('Afspil','Play');play.setAttribute('aria-label',play.title);
    var toggleDock = node('button','huwabc-mini-mixer-detach');toggleDock.type = 'button';
    var close = node('button','huwabc-mini-mixer-close','×');close.type = 'button';
    close.title = word('Skjul mixeren','Close mixer');close.setAttribute('aria-label',close.title);
    header.appendChild(title);header.appendChild(count);header.appendChild(syncBadge);header.appendChild(tools);
    tools.appendChild(play);tools.appendChild(toggleDock);tools.appendChild(close);panel.appendChild(header);
    // Transport remains outside the independently scrolling mixer tabs and
    // keeps its position when the song sheet underneath is scrolled.
    var transport=typeof options.getTransportState==='function'?TransportControls.mount(panel,{
      language:isDanish?'da':'en',getState:options.getTransportState,onSeek:options.onSeek,onTempo:options.onTempo,onMute:options.onMute,onAudioMode:options.onAudioMode,onFollow:options.onFollow
    }):null;
    var content=node('div','huwabc-mini-mixer-content');panel.appendChild(content);
    var tabbar = node('div','huwabc-mini-mixer-tabs');tabbar.setAttribute('role','tablist');
    var hasNotation=typeof options.getInstrumentViews==='function'&&typeof options.onInstrumentViewChange==='function';
    var tabNames=['voices','accompaniment','chords'].concat(hasNotation?['notation']:[]).concat(['projector',mediaTab]),tabId='huwabc-mini-'+(++mixerSerial)+'-';
    var tabLabels=[word('Stemmer','Voices'),word('Akkompagnement','Accompaniment'),word('C7 · Akkorder','C7 · Chords')].concat(hasNotation?[word('Instrumentvisning','Instrument notation')]:[]).concat([word('Projektor','Projector'),hasRecording?word('Optagelse','Recording'):'YouTube']);
    var tabs=tabNames.map(function(name,index){
      var tab=node('button','huwabc-mini-mixer-tab');tab.type='button';tab.id=tabId+name;
      tab.title=tabLabels[index];tab.setAttribute('aria-label',tab.title);tab.setAttribute('role','tab');
      tab.setAttribute('aria-controls',tab.id+'-panel');tab.appendChild(icon(doc,name));tabbar.appendChild(tab);
      tab.addEventListener('click',function(){chooseTab(name);});
      tab.addEventListener('keydown',function(event){
        var target={ArrowLeft:(index+tabNames.length-1)%tabNames.length,ArrowRight:(index+1)%tabNames.length,Home:0,End:tabNames.length-1}[event.key];
        if(target===undefined)return;
        event.preventDefault();tabs[target].focus();chooseTab(tabNames[target]);
      });
      return tab;
    });
    content.appendChild(tabbar);
    var list = node('div','huwabc-mini-mixer-list');list.setAttribute('role','tabpanel');content.appendChild(list);
    var backingList = node('div','huwabc-mini-mixer-list huwabc-mini-mixer-backing');backingList.setAttribute('role','tabpanel');content.appendChild(backingList);
    var chordList=node('div','huwabc-mini-mixer-chordlist');chordList.setAttribute('role','tabpanel');content.appendChild(chordList);
    var notationList=hasNotation?node('div','huwabc-mini-mixer-notation'):null;
    if(notationList){notationList.setAttribute('role','tabpanel');content.appendChild(notationList);}
    var projectorList=node('div','huwabc-mini-mixer-projector');projectorList.setAttribute('role','tabpanel');content.appendChild(projectorList);
    var youtubeList=node('div','huwabc-mini-mixer-youtube');youtubeList.setAttribute('role','tabpanel');youtubeList.style.cssText='padding:8px;max-width:100%;overflow:auto';content.appendChild(youtubeList);
    [list,backingList,chordList].concat(notationList?[notationList]:[]).concat([projectorList,youtubeList]).forEach(function(section,index){
      section.id=tabs[index].id+'-panel';section.setAttribute('aria-labelledby',tabs[index].id);
    });
    var projector=Projector.mount(projectorList,{
      wiki:wiki,ABC:options.ABC,title:options.title||musicTitle,source:options.source,language:isDanish?'da':'en',
      getSource:function(){return options.getProjectorSource?options.getProjectorSource():(lastSource===undefined?options.source:lastSource);},
      getFields:function(){return options.getProjectorFields?options.getProjectorFields():(wiki&&wiki.getTiddler&&wiki.getTiddler(musicTitle)||{}).fields||{};},
      getPerformanceTimeline:options.getPerformanceTimeline,getTransportState:options.getTransportState
    });
    var youtube=(hasRecording?MiniRecording.mount(youtubeList,{wiki:wiki,title:musicTitle,
      getMeasureCount:function(){return chart.measures.length;},
      getBeatsPerMeasure:function(){
        var meter=/^M:\s*(\d+)\s*\/\s*(\d+)/m.exec(String(options.getChordSource?options.getChordSource():options.source||''));
        return meter?Math.max(1,Math.min(12,Number(meter[1]))):4;
      },
      getPerformanceOrder:function(){
        try{
          if(!options.ABC||!options.source)return [];
          var plan=require('$:/plugins/huwiki/abc/repeat-plan.js').build(options.ABC,
            String(options.getChordSource?options.getChordSource():options.source),{});
          var count=chart.measures.length;
          if(plan&&Array.isArray(plan.order)&&plan.order.length&&
             (!count||plan.written.length===count))return plan.order.map(function(i){return i+1;});
        }catch(error){ /* The manual bar picker remains available when the source has uncertain repeats. */ }
        return [];
      },
      onTime:recordingTime,
      onSyncChanged:function(marks){lastRecordingScoreBar=null;latestRecordingSync=marks.slice();updateSyncBadge();if(options.onRecordingSyncChanged)options.onRecordingSyncChanged(marks);},
      onAlignmentChanged:function(){updateSyncBadge();},
      // The sync-start button controls the complete workflow: start from
      // zero, then expose the score immediately instead of making the
      // musician waste the intro reopening/collapsing controls.
      onSyncStart:function(){setCollapsed(true);},
      onState:function(playing){updatePlayback(playing,true);},
      onPlay:function(){if((currentlyPlaying||currentlyPreparing)&&options.onStopPlayback)options.onStopPlayback();}
    }):MiniYoutube.mount(youtubeList,{wiki:wiki,title:musicTitle,
      onState:function(playing){if(mediaSelected())updatePlayback(playing,true);},
      onPlay:function(){if((currentlyPlaying||currentlyPreparing)&&options.onStopPlayback)options.onStopPlayback();}
    })),youtubeVisible=false;
    function syncYoutube(){
      // Local recordings can continue while the musician opens the chord tab.
      var want=(hasRecording||mediaSelected())&&visibleRequested&&!closed;
      if(want===youtubeVisible)return;
      youtubeVisible=want;if(want)youtube.show();else youtube.hide();
    }
    var roomRow=node('label','huwabc-mini-mixer-reverb');
    var roomLabel=word('Rumklang','Reverb');
    roomRow.appendChild(node('span','',roomLabel));
    var roomSlider=node('input','huwabc-mini-mixer-slider');
    roomSlider.type='range';roomSlider.min='0';roomSlider.max='100';roomSlider.step='1';
    roomSlider.setAttribute('aria-label',roomLabel);
    var roomValue=node('output','huwabc-mini-mixer-output');
    roomRow.appendChild(roomSlider);roomRow.appendChild(roomValue);content.appendChild(roomRow);
    roomSlider.addEventListener('input',function(){changeBacking('reverb',Number(roomSlider.value),false);});
    roomSlider.addEventListener('change',function(){changeBacking('reverb',Number(roomSlider.value),true);});
    var info = node('div','huwabc-mini-mixer-info');content.appendChild(info);
     // Minimal chord zoom; controls use the existing footer, not a new toolbar.
     var chordFontConfig='$:/config/huwiki/abc/chord-font-size';
     var chordFontSize=Number(wiki&&wiki.getTiddlerText&&wiki.getTiddlerText(chordFontConfig,'10'))||10;
     var zoomOut=node('button','huwabc-mini-mixer-zoom','−'),zoomIn=node('button','huwabc-mini-mixer-zoom','+');
     zoomOut.type=zoomIn.type='button';
     zoomOut.title=word('Mindre akkorder','Smaller chords');zoomOut.setAttribute('aria-label',zoomOut.title);
     zoomIn.title=word('Større akkorder','Larger chords');zoomIn.setAttribute('aria-label',zoomIn.title);
     function setChordFontSize(value,persist){
       chordFontSize=Math.max(8,Math.min(15,Math.round(Number(value)||10)));
       chordList.style.setProperty('--huwabc-chord-font-size',chordFontSize+'px');
       chordList.style.setProperty('--huwabc-chord-cell-min',Math.round(chordFontSize*9.2)+'px');
       zoomOut.disabled=chordFontSize===8;zoomIn.disabled=chordFontSize===15;
       if(persist&&wiki&&wiki.addTiddler){wiki.addTiddler(new $tw.Tiddler({title:chordFontConfig,text:String(chordFontSize)}));}
       if(activeChord>=0&&selectedTab==='chords')ensureChordVisible(chordNodes[activeChord]);
     }
     zoomOut.addEventListener('click',function(e){e.stopPropagation();setChordFontSize(chordFontSize-1,true);});
     zoomIn.addEventListener('click',function(e){e.stopPropagation();setChordFontSize(chordFontSize+1,true);});
     setChordFontSize(chordFontSize,false);
    function updatePlayback(value,video){
      if(!video&&value&&mediaSelected())chooseTab('voices');
      if(!video)currentlyPlaying=!!value;
      var shown=(mediaSelected()||hasRecording&&youtube.isPlaying())?youtube.isPlaying():currentlyPlaying;playSymbol.textContent=shown?'⏸':'▶';
      play.title=word(shown?'Pause':'Afspil',shown?'Pause':'Play')+(mediaSelected()?' · '+(hasRecording?word('Optagelse','Recording'):'YouTube'):'');
      play.setAttribute('aria-label',caption+' · '+play.title);
      play.setAttribute('aria-pressed',String(shown));
      if(options.onTransportState)options.onTransportState(shown,mediaSelected()||hasRecording&&youtube.isPlaying());
      PlaybackFeedback.update(play,!mediaSelected()&&currentlyPreparing,{language:isDanish?'da':'en',caption:caption});
      if(transport)transport.setMediaActive(mediaSelected()||hasRecording&&(selectedTab==='chords'||youtube.isPlaying()));
    }
    function updatePreparing(value){
      currentlyPreparing=!!value;
      PlaybackFeedback.update(play,!mediaSelected()&&currentlyPreparing,{language:isDanish?'da':'en',caption:caption});
      if(!currentlyPreparing)updatePlayback(currentlyPlaying);
    }
    function togglePlayback(){
      Array.prototype.forEach.call(doc.querySelectorAll('.huwrep-note-settings[open]'),function(menu){menu.open=false;});
      if(mediaSelected()||hasRecording&&selectedTab==='chords')return youtube.toggle();
      if(hasRecording&&youtube.isPlaying())youtube.stop();
      if(options.videoOnly)return false;
      if(typeof options.onTogglePlayback==='function')options.onTogglePlayback();
      return true;
    }
    play.addEventListener('click',function(e){e.stopPropagation();togglePlayback();});
    updatePlayback(options.getPlaying&&options.getPlaying());
    updatePreparing(options.getPreparing&&options.getPreparing());
    function updateSyncBadge(){
      var armed=!!(hasRecording&&youtube&&youtube.isAligning&&youtube.isAligning());
      syncBadge.hidden=!(armed&&collapsed&&visibleRequested&&!closed);
      if(!syncBadge.hidden){
       syncBadge.textContent='T/Y aktiv · '+(youtube.cues?youtube.cues().length:0);
       syncBadge.title='T og Y registreres, mens mixeren er foldet sammen. Fold ud for at gemme HTML-filen.';
      }
    }
    function setCollapsed(value){
      if(value)closeSoundPicker(false);
      collapsed=!!value;content.hidden=collapsed;count.hidden=collapsed;
      panel.classList.toggle('huwabc-mini-mixer--collapsed',collapsed);
      title.setAttribute('aria-expanded',String(!collapsed));
      title.title=word(collapsed?'Fold mixer ud':'Fold mixer sammen',collapsed?'Expand mixer':'Collapse mixer');
      syncYoutube();updateSyncBadge();
      if(floating)clamp();saveState();
    }
    title.addEventListener('click',function(e){
      if(skipTitleClick){skipTitleClick=false;e.preventDefault();return;}
      setCollapsed(!collapsed);
    });

    function sidebarVisible(){return canDock&&sidebarAvailable(doc,wiki);}

    var lastReportedVisible;
    function isVisible() { return !closed && visibleRequested && (floating || sidebarVisible()); }
    function syncVisibility() {
      panel.hidden = !isVisible();
      syncYoutube();updateSyncBadge();
      if (lastReportedVisible !== !panel.hidden) {
        lastReportedVisible = !panel.hidden;
        if (typeof options.onVisibilityChange === 'function') options.onVisibilityChange(!panel.hidden, floating);
      }
    }
    function clamp() {
      var rect = panel.getBoundingClientRect(), width = rect.width || 330, height = rect.height || 280;
      x = Math.max(4, Math.min(x, Math.max(4, win.innerWidth - Math.min(width,win.innerWidth) - 4)));
      y = Math.max(4, Math.min(y, Math.max(4, win.innerHeight - Math.min(height,win.innerHeight) - 4)));
      panel.style.left = Math.round(x) + 'px';panel.style.top = Math.round(y) + 'px';
    }
    function floatingParent() {
      var native=doc.fullscreenElement||doc.webkitFullscreenElement;
      if(native)return native;
      var anchor=floatingAnchor&&floatingAnchor.closest&&floatingAnchor.closest('.huwabc-fullscreen-surface');
      var own=options.host.closest&&options.host.closest('.huwabc-fullscreen-surface');
      var retained=panel.parentNode&&panel.parentNode.classList&&panel.parentNode.classList.contains('huwabc-fullscreen-surface')?panel.parentNode:null;
      return anchor||own||retained||doc.querySelector('.huwabc-fullscreen-surface')||doc.body;
    }
    function movePanel(parent,before) {
      before=before||null;
      if(before===panel||panel.parentNode===parent&&panel.nextSibling===before)return;
      // An ordinary remove/reinsert reloads an iframe and disconnects its API.
      if(panel.isConnected&&parent.isConnected&&typeof parent.moveBefore==='function'){
        try{parent.moveBefore(panel,before);return;}catch(ignore){}
      }
      var resume=youtube&&youtube.checkpoint&&youtube.checkpoint();
      parent.insertBefore(panel,before);
      if(resume&&youtube.restoreAfterMove)youtube.restoreAfterMove(resume);
    }
    function placeFloating() {
      movePanel(floatingParent(),null);
    }
    function onFullscreenChange() {
      if(closed||!floating)return;
      placeFloating();clamp();
    }
    function layout(nextFloating) {
      floating = !canDock || !!nextFloating || !sidebarVisible();
      panel.classList.toggle('huwabc-mini-mixer--floating',floating);
      if (floating) {
        placeFloating();
        panel.style.position = 'fixed';panel.style.maxHeight='';panel.style.overflow='';
        clamp();
      } else {
        panel.style.position = '';panel.style.left = '';panel.style.top = '';var dockTop=(dockHeader||sidebar).getBoundingClientRect().bottom;panel.style.maxHeight=Math.max(160,win.innerHeight-dockTop-24)+'px';panel.style.overflow='auto';
        if (dockHeader && dockHeader.parentNode === dock) movePanel(dock,dockHeader.nextSibling);
        else movePanel(dock,null);
      }
      toggleDock.hidden = !canDock;
      toggleDock.textContent = floating ? word('I sidepanel','Dock') : word('Frigør','Detach');
      toggleDock.title = floating ? word('Sæt mixeren tilbage i sidepanelet','Return mixer to sidebar') : word('Frigør mixeren, så den kan flyttes','Detach and move mixer');
      header.title = floating ? word('Træk her for at flytte mixeren','Drag to move mixer') : '';
      syncVisibility();saveState();
    }
    function positionFromSidebar() {
      var box = panel.getBoundingClientRect();
      x = Math.max(4,Math.min(win.innerWidth-300,box.left||win.innerWidth-330));
      y = Math.max(4,Math.min(win.innerHeight-150,box.top||90));
    }
    function positionFromAnchor(anchor) {
      if (!anchor || !anchor.getBoundingClientRect) return;
      var r = anchor.getBoundingClientRect();
      x = Math.max(4,Math.min(win.innerWidth-335,r.left));
      y = Math.max(4,Math.min(win.innerHeight-330,r.bottom+7));
    }
    function revealDocked(anchor) {
      if(closed||!visibleRequested||floating)return;
      // A tall mixer may extend past the viewport *inside* the sidebar;
      // the dock is scrollable and must not undock over the notation.
      // Only a genuinely hidden/sidebar-offscreen state requires fallback.
      if(!sidebarVisible()){
        if(anchor)positionFromAnchor(anchor);else positionFromSidebar();
        layout(true);clamp();
      }
    }
    function show(opts) {
      opts = opts || {};
      if (closed) return;
      if(opts.anchor)floatingAnchor=opts.anchor;
      if (opts.anchor && !visibleRequested && !options.sidebarMixer) positionFromAnchor(opts.anchor);
      visibleRequested = true;
      var immersive=options.host.closest&&options.host.closest('.huwabc-fullscreen-surface');
      if(opts.floating){
        manuallyDetached=true;
        layout(true);
      }else if(!manuallyDetached&&!immersive&&floating&&sidebarVisible()){
        // The sidebar may have become visible after initial rendering.
        layout(false);
      }else if(!floating&&(!sidebarVisible()||immersive))layout(true);
      else syncVisibility();
      // WebKit can finish responsive sidebar layout after the tap. Verify the
      // panel itself, both now and after that layout, rather than its container.
      revealDocked(opts.anchor);
      win.requestAnimationFrame(function(){revealDocked(opts.anchor);});
      if (floating) {placeFloating();clamp();panel.style.zIndex = '10100';}
    }
    function hide() { if (closed) return;closeSoundPicker(false);visibleRequested = false;syncVisibility(); }
    function toggle(opts) {if (isVisible()) hide();else show(opts);}
    toggleDock.addEventListener('click',function(){
      if (!floating) positionFromSidebar();
      manuallyDetached=!floating;
      layout(!floating);
    });
    close.addEventListener('click',hide);
    function endDrag(e) {
      if (!dragging || e && e.pointerId !== dragging.id) return;
      var moved=dragging.moved;dragging=null;
      panel.classList.remove('huwabc-mini-mixer--dragging');
      doc.removeEventListener('pointermove',dragMove,true);
      doc.removeEventListener('pointerup',endDrag,true);
      doc.removeEventListener('pointercancel',endDrag,true);
      if(moved){skipTitleClick=true;win.setTimeout(function(){skipTitleClick=false;},100);}
      saveState();
    }
    function dragMove(e) {
      if (!dragging || dragging.id !== e.pointerId) return;
      var dx=e.clientX-dragging.clientX,dy=e.clientY-dragging.clientY;
      if(!dragging.moved){
        if(Math.hypot(dx,dy)<(e.pointerType==='touch'?9:5))return;
        dragging.moved=true;
        if(!floating){
          // An explicit drag detaches the mixer until the musician docks it.
          manuallyDetached=true;
          x=dragging.left;y=dragging.top;layout(true);
        }
        panel.classList.add('huwabc-mini-mixer--dragging');
      }
      x=dragging.left+dx;y=dragging.top+dy;
      clamp();e.preventDefault();
    }
    header.addEventListener('pointerdown',function(e){
      if(e.button!==0)return;
      var clicked=e.target.closest&&e.target.closest('button');
      if(clicked&&clicked!==title)return;
      var rect=panel.getBoundingClientRect();
      dragging={id:e.pointerId,left:floating?x:rect.left,top:floating?y:rect.top,
        clientX:e.clientX,clientY:e.clientY,moved:false};
      doc.addEventListener('pointermove',dragMove,true);
      doc.addEventListener('pointerup',endDrag,true);
      doc.addEventListener('pointercancel',endDrag,true);
    });
    header.tabIndex = 0;
    header.addEventListener('keydown',function(e){
      if (!floating || ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].indexOf(e.key)<0) return;
      var delta = e.shiftKey ? 48 : 12;
      if (e.key==='ArrowLeft') x-=delta;
      if (e.key==='ArrowRight') x+=delta;
      if (e.key==='ArrowUp') y-=delta;
      if (e.key==='ArrowDown') y+=delta;
      clamp();saveState();e.preventDefault();
    });
    function notify(next,persist) {
      current = Accompaniment.clean(next);
      refreshControls();
      if (typeof options.onPreview==='function') options.onPreview(current);
      if (persist && typeof options.onChange==='function') options.onChange(current);
    }
    function changeVoice(index,values,persist) {
      var next=Accompaniment.clean(current),key=String(index);
      var item=Object.assign({instrument:'inherit',volume:100,mode:'normal'},next.voiceSettings[key]);
      Object.keys(values).forEach(function(k){item[k]=values[k];});next.voiceSettings[key]=item;
      notify(next,persist);
    }
    function changeBacking(key,value,persist) {
      var next=Accompaniment.clean(current);next[key]=value;notify(next,persist);
    }
    function changeBackingMode(channel,mode,persist) {
      var next=Accompaniment.clean(current);
      next.backingModes[channel]=mode;
      if(channel==='metronome')next.metronome=mode!=='mute';
      else if(channel==='drone')next.droneEnabled=mode!=='mute';
      else if(mode!=='mute')next.enabled=true;
      notify(next,persist);
    }
    var soundPicker=null;
    function sourceProgram(voice){
      var source=options.voiceProgram&&options.voiceProgram(voice);
      return Number.isInteger(source)?source:voice.isPercussion?128:voice.program;
    }
    function effectiveProgram(voice) {
      var v=Routing.clean(current.voiceSettings)[String(voice.index)] || {};
      var program=v.instrument;
      if (program===undefined || program==='inherit') {
        if(options.voiceProgramForMix)return options.voiceProgramForMix(voice,current);
        var src=Routing.bassSource(current.bassSource)==='voice:'+voice.index?'source':current.melodyInstrument;
        program=typeof src==='number'&&!voice.isPercussion?src:sourceProgram(voice);
      }
      return program==='source'?sourceProgram(voice):program;
    }
    function programName(program){
      return program===128?word('Trommesæt','Drum kit'):VoiceControls.programName(options.ABC,program);
    }
    function closeSoundPicker(refocus){
      if(!soundPicker)return;
      var picker=soundPicker;soundPicker=null;
      picker.opener.setAttribute('aria-expanded','false');
      doc.removeEventListener('pointerdown',picker.outside,true);
      picker.releaseScroll();
      picker.select.remove();
      if(refocus&&picker.opener.isConnected)picker.opener.focus({preventScroll:true});
    }
    function programChoices(){
      return Array.from({length:128},function(_,i){return [i,programName(i)];});
    }
    function openSoundPicker(voice,opener){
      var source=sourceProgram(voice),program=effectiveProgram(voice);
      var choices=[['inherit',word('Følg mixeren','Follow mixer')],['source',word('Som noteret','As written')+' · '+programName(source)]].concat(programChoices());
      openPicker(opener,choices,program===128?'source':program,function(selected){
        changeVoice(voice.index,{instrument:selected},true);
      });
    }
    function openBackingPicker(opener,key){
      var config=current;
      if(current.style==='auto'&&(key==='bassInstrument'||key==='chordInstrument')){
        var t=wiki&&wiki.getTiddler&&wiki.getTiddler(musicTitle);
        config=Accompaniment.resolve(current,lastSource,t&&t.fields||{});
      }
      var choices;
      if(key==='droneTimbre')choices=[['shruti','Shruti box'],['tanpura','Tanpura']];
      else if(key==='metronomeSound'){
        var english={wood:'Wood block',click:'Dry click',hihat:'Hi-hat',bell:'Bell',shaker:'Shaker'};
        choices=Object.entries(Accompaniment.metronomeSounds).map(function(entry){return [entry[0],word(entry[1].label,english[entry[0]])];});
      }else if(key==='drumSound'){
        var sounds='Acoustic bass drum|Bass drum|Side stick|Acoustic snare|Hand clap|Electric snare|Low floor tom|Closed hi-hat|High floor tom|Pedal hi-hat|Low tom|Open hi-hat|Low-mid tom|Hi-mid tom|Crash cymbal 1|High tom|Ride cymbal 1|Chinese cymbal|Ride bell|Tambourine|Splash cymbal|Cowbell|Crash cymbal 2|Vibraslap|Ride cymbal 2|High bongo|Low bongo|Mute high conga|Open high conga|Low conga|High timbale|Low timbale|High agogo|Low agogo|Cabasa|Maracas|Short whistle|Long whistle|Short guiro|Long guiro|Claves|High wood block|Low wood block|Mute cuica|Open cuica|Mute triangle|Open triangle'.split('|');
        choices=[['kit',word('Trommesæt','Drum kit')]].concat(sounds.map(function(name,i){return [35+i,name];}));
      }else choices=programChoices();
      openPicker(opener,choices,config[key],function(value){
        notify(Accompaniment.withBackingSound(current,key,value),true);
      });
    }
    function openPicker(opener,choices,value,onSelect){
      if(soundPicker&&soundPicker.opener===opener){closeSoundPicker(true);return;}
      closeSoundPicker(false);
      var select=node('select','huwabc-mini-sound-picker');select.size=Math.min(8,choices.length);
      select.setAttribute('aria-label',word('Instrumentlyd','Instrument sound')+' · '+opener.textContent);
      choices.forEach(function(entry){var option=node('option','',entry[1]);option.value=String(entry[0]);select.appendChild(option);});
      select.value=String(value);
      var initial=select.value;
      function commit(){
        var selected=choices[select.selectedIndex];
        closeSoundPicker(true);
        if(selected&&initial!==String(selected[0]))onSelect(selected[0]);
      }
      function outside(event){if(!select.contains(event.target)&&!opener.contains(event.target))closeSoundPicker(false);}
      soundPicker={select:select,opener:opener,outside:outside,releaseScroll:require('$:/plugins/huwiki/abc/popup-behavior.js').bind(select,{containScroll:true})};
      opener.setAttribute('aria-expanded','true');
      select.addEventListener('keydown',function(event){
        if(event.key==='Escape'||event.key==='Enter'){
          event.preventDefault();event.stopPropagation();
          if(event.key==='Enter')commit();else closeSoundPicker(true);
        }
      });
      select.addEventListener('click',function(event){if(event.target.tagName==='OPTION')commit();});
      // Browsers with native touch selection can send change without an option click.
      var pointerChoice=false;
      select.addEventListener('pointerdown',function(){pointerChoice=true;});
      select.addEventListener('keydown',function(){pointerChoice=false;});
      select.addEventListener('change',function(){if(pointerChoice)commit();});
      select.addEventListener('blur',function(){if(soundPicker&&soundPicker.select===select)closeSoundPicker(false);});
      (doc.fullscreenElement||doc.webkitFullscreenElement||doc.body).appendChild(select);
      var rect=opener.getBoundingClientRect(),height=select.offsetHeight;
      select.style.left=Math.max(4,Math.min(rect.left,win.innerWidth-select.offsetWidth-4))+'px';
      select.style.top=Math.max(4,rect.bottom+height+4<=win.innerHeight?rect.bottom+2:rect.top-height-2)+'px';
      select.focus({preventScroll:true});
      var selectedOption=select.options[select.selectedIndex];
      var offset=selectedOption.getBoundingClientRect().top-select.getBoundingClientRect().top;
      select.scrollTop+=offset-(select.clientHeight-selectedOption.offsetHeight)/2;
      doc.addEventListener('pointerdown',outside,true);

    }
    var viewGroups=node('div','huwabc-mini-mixer-view-groups');
    viewGroups.setAttribute('role','group');viewGroups.setAttribute('aria-label',word('Partiturgrupper','Score groups'));
    var viewParts=node('div','huwabc-mini-mixer-view-parts');
    viewParts.setAttribute('role','group');viewParts.setAttribute('aria-label',word('Øvrige partiturstemmer','Other score parts'));
    function createViewButton(labelled) {
      var button=node('button','huwabc-mini-mixer-view');button.type='button';
      if(labelled)button.appendChild(node('span','huwabc-mini-mixer-view-name'));
      button.addEventListener('click',function(){
        options.cycleScoreView(button.dataset.viewKey);
        refreshScoreView();
        panel.querySelectorAll('details.huwabc-staff-groups[open],.huwabc-staff-groups details[open]').forEach(function(menu){menu.open=false;});
      });
      return button;
    }
    function updateViewButton(button,item,modes) {
      var mode=modes[item.key]||'normal',glyph=button.querySelector('svg');
      if(!glyph||button.dataset.viewMode!==mode){
        if(glyph)glyph.remove();
        button.insertBefore(icon(doc,mode),button.firstChild);
      }
      button.dataset.viewKey=item.key;button.dataset.viewMode=mode;
      var outsideView=mode==='normal'&&item.visible===false;
      button.classList.toggle('huwabc-mini-mixer-view--outside',outsideView);
      var name=button.querySelector('.huwabc-mini-mixer-view-name');
      if(name&&name.textContent!==item.label)name.textContent=item.label;
      var currentLabel={normal:word('Normal','Normal'),solo:word('Solo','Solo'),hidden:word('Skjult','Hidden')}[mode];
      var nextLabel={normal:word('Vis kun ','Show only ')+item.label,solo:word('Skjul ','Hide ')+item.label,hidden:word('Gendan normal visning','Restore normal view')}[mode];
      if(outsideView)currentLabel+=word(' (ikke vist)',' (out of view)');
      button.title=item.label+' · '+word('Nodevisning','Score view')+' · '+currentLabel+'. '+nextLabel;
      button.setAttribute('aria-label',button.title);
    }
    function updateViewList(box,items,modes,before) {
      if(!items.length){box.remove();box.textContent='';return;}
      if(!box.parentNode)list.insertBefore(box,before);
      items.forEach(function(item,i){
        var button=box.children[i];
        if(!button){button=createViewButton(true);box.appendChild(button);}
        updateViewButton(button,item,modes);
      });
      while(box.children.length>items.length)box.lastChild.remove();
    }
    function refreshScoreView() {
      var view=options.getScoreView&&options.cycleScoreView&&options.getScoreView();
      var modes=view&&view.modes||{},represented=new Set();
      rows.forEach(function(row){
        var item=view&&view.voices[row.voice.index];
        if(!item){
          if(row.eye){row.eye.remove();row.eye=null;}
          return;
        }
        represented.add(item.key);
        if(!row.eye){row.eye=createViewButton(false);row.actions.appendChild(row.eye);}
        updateViewButton(row.eye,item,modes);
      });
      var firstRow=rows.length?rows[0].row:null;
      var otherParts=(view&&view.parts||[]).filter(function(item){return !represented.has(item.key);});
      updateViewList(viewParts,otherParts,modes,firstRow);
      updateViewList(viewGroups,view&&view.groups||[],modes,viewParts.parentNode?viewParts:firstRow);
    }
    var groupEditor=null, editorGrouping;
    function mountGroupEditor(record) {
      if(groupEditor){groupEditor.destroy();groupEditor=null;}
      editorGrouping=record&&record.fields&&record.fields['abc-staff-groups'];
      if(options.videoOnly||!record||!record.fields||!record.fields['abc-source']||
          (options.host.closest&&options.host.closest('.huwrep-audio-only')))return;
      var grouping=require('$:/plugins/huwiki/abc/staff-groups.js');
      if(typeof grouping.mount!=='function')return;
      groupEditor=grouping.mount(list,{
        wiki:wiki,title:musicTitle,
        source:typeof options.groupingSource==='function'?options.groupingSource():undefined,
        onChange:function(){editorGrouping=wiki.getTiddler(musicTitle).fields['abc-staff-groups'];}
      });
      if(groupEditor)list.insertBefore(groupEditor.element,list.firstChild);
    }
    function rebuild(source) {
      closeSoundPicker(false);
      try {voices=Routing.describe(options.ABC,source||'')||[];} catch (_) {voices=[];}
      // Multi-voice instruments often print their name only on the first staff.
      var partLabels=[];
      if(voices.some(function(voice){return !voice.name||/^V:\d+$/.test(voice.name);})){
        try{require('$:/plugins/huwiki/abc/staff-groups.js').parse(source).units.forEach(function(unit){
          var shared=unit.voices.length>1&&unit.label!==unit.voices.join(' + ')?unit.label:'';
          unit.voices.forEach(function(){partLabels.push(shared);});
        });}catch(ignore){}
      }
      rows=[];list.textContent='';count.textContent=voices.length?'('+voices.length+')':'';
      voices.forEach(function(voice){
        var row=node('div','huwabc-mini-mixer-row');row.dataset.voiceIndex=String(voice.index);
        var label=node('span','huwabc-mini-mixer-name');label.appendChild(node('b','',String(voice.index+1)));
        var editable=!options.canChooseSound||options.canChooseSound(voice);
        var instr=node(editable?'button':'span','huwabc-mini-mixer-instrument');
        var name=options.voiceLabel&&options.voiceLabel(voice)||voice.name;
        instr.textContent=name&&!/^V:\d+$/.test(name)?name:partLabels[voice.index]||programName(sourceProgram(voice));
        if(editable){
          instr.type='button';instr.setAttribute('aria-haspopup','listbox');instr.setAttribute('aria-expanded','false');
          instr.addEventListener('click',function(){openSoundPicker(voice,instr);});
        }
        label.appendChild(instr);row.appendChild(label);
        var sliderWrap=node('div','huwabc-mini-mixer-level');
        var slider=node('input','huwabc-mini-mixer-slider');slider.type='range';slider.min='0';slider.max='100';slider.step='1';
        slider.setAttribute('aria-label',word('Stemme ','Voice ')+(voice.index+1)+' · '+word('lydstyrke','volume'));
        var output=node('output','huwabc-mini-mixer-value');
        slider.addEventListener('input',function(){output.textContent=slider.value+'%';changeVoice(voice.index,{volume:Number(slider.value)},false);});
        slider.addEventListener('change',function(){changeVoice(voice.index,{volume:Number(slider.value)},true);});
        sliderWrap.appendChild(slider);sliderWrap.appendChild(output);row.appendChild(sliderWrap);
        var group=node('div','huwabc-mini-mixer-modes');
        var modeButton=node('button','huwabc-mini-mixer-mode huwabc-mini-mixer-mode--cycle','N ↻');modeButton.type='button';
        modeButton.addEventListener('click',function(){
          var saved=Routing.clean(current.voiceSettings)[String(voice.index)]||{mode:'normal'};
          changeVoice(voice.index,{mode:nextMode(saved.mode)},true);
        });
        group.appendChild(modeButton);
        var actions=node('div','huwabc-mini-mixer-channel-actions');
        actions.appendChild(group);row.appendChild(actions);list.appendChild(row);
        rows.push({voice:voice,row:row,slider:slider,output:output,instr:instr,modeButton:modeButton,actions:actions});
      });
      mountGroupEditor(wiki&&wiki.getTiddler&&wiki.getTiddler(musicTitle));
      if (!voices.length) list.appendChild(node('p','huwabc-mini-mixer-empty',word('Ingen noterede stemmer','No notated voices')));
      refreshScoreView();
      refreshControls();
    }
    function createBacking() {
      var master=node('div','huwabc-mini-mixer-master');
      var masterText=node('span','',word('Akkompagnement','Accompaniment'));
      var masterSwitch=node('button','huwabc-mini-mixer-switch');masterSwitch.type='button';
      masterSwitch.addEventListener('click',function(){changeBacking('enabled',!current.enabled,true);});
      master.appendChild(masterText);master.appendChild(masterSwitch);backingList.appendChild(master);
      [['bassVolume','bass','Bas','Bass'],['chordVolume','chords','Akkorder','Chords'],
       ['drumVolume','drums','Slagtøj','Drums'],['metronomeVolume','metronome','Metronom','Metronome'],
       ['droneVolume','drone','Drone','Drone']].forEach(function(spec){
        var key=spec[0],channel=spec[1],row=node('div','huwabc-mini-mixer-backing-row');
        var soundKey={bass:'bassInstrument',chords:'chordInstrument',drums:'drumSound',metronome:'metronomeSound',drone:'droneTimbre'}[channel];
        var label=node('button','huwabc-mini-mixer-backing-name huwabc-mini-mixer-instrument',word(spec[2],spec[3]));
        label.type='button';label.setAttribute('aria-haspopup','listbox');label.setAttribute('aria-expanded','false');
        label.title=word('Skift instrumentlyd','Change instrument sound');
        label.addEventListener('click',function(){openBackingPicker(label,soundKey);});
        var sliderWrap=node('div','huwabc-mini-mixer-level');
        var slider=node('input','huwabc-mini-mixer-slider');slider.type='range';slider.min='0';slider.max='100';slider.step='1';
        slider.setAttribute('aria-label',word(spec[2],spec[3])+' · '+word('lydstyrke','volume'));
        var output=node('output','huwabc-mini-mixer-value');
        slider.addEventListener('input',function(){output.textContent=slider.value+'%';changeBacking(key,Number(slider.value),false);});
        slider.addEventListener('change',function(){changeBacking(key,Number(slider.value),true);});
        sliderWrap.appendChild(slider);sliderWrap.appendChild(output);
        row.appendChild(label);row.appendChild(sliderWrap);
        var group=node('div','huwabc-mini-mixer-modes');
        var modeButton=node('button','huwabc-mini-mixer-mode huwabc-mini-mixer-mode--cycle','N ↻');modeButton.type='button';
        modeButton.addEventListener('click',function(){
          changeBackingMode(channel,nextMode(current.backingModes[channel]),true);
        });
        group.appendChild(modeButton);
        row.appendChild(group);backingList.appendChild(row);
        backingRows.push({key:key,channel:channel,row:row,slider:slider,output:output,modeButton:modeButton});
      });
      return masterSwitch;
    }
    var masterSwitch=createBacking();
    function performanceLabel(entry){
      return [(entry.section||''),word('Takt ','Bar ')+entry.bar,entry.occurrence>1?entry.occurrence+word('. gang',' pass'):''].filter(Boolean).join(' · ');
    }
    function buildPerformanceGrid(model){
      performanceGrid=model;performanceRows=[];activePerformance=-1;var previous=null;
      model.entries.forEach(function(entry){
        if(!previous||entry.section!==previous.section||entry.occurrence!==previous.occurrence){
          var label=entry.section||(entry.occurrence>1?word('Gentagelse','Repeat'):'');
          if(label){
            var heading=node('button','huwabc-mini-mixer-section',label+(entry.occurrence>1?' · '+entry.occurrence+word('. gang',' pass'):''));heading.type='button';
            heading.title=word('Hop til ','Jump to ')+performanceLabel(entry);
            heading.addEventListener('click',function(){options.onSeek(entry.milliseconds);});chordList.appendChild(heading);
          }
        }
        previous=entry;
        var row=node('div','huwabc-mini-mixer-chordbar');row.dataset.bar=String(entry.bar);row.dataset.occurrence=String(entry.occurrence);row.dataset.performedIndex=String(entry.performedIndex);
        var number=node('button','huwabc-mini-mixer-barnum',String(entry.bar));number.type='button';number.title=performanceLabel(entry);number.setAttribute('aria-label',number.title);
        number.addEventListener('click',function(){options.onSeek(entry.milliseconds);});row.appendChild(number);
        var names=node('div','huwabc-mini-mixer-chordnames'),refs=entry.chords&&entry.chords.length?entry.chords:[{name:'—',milliseconds:entry.milliseconds}];
        refs.forEach(function(chord){
          var at=Number.isFinite(chord.milliseconds)?chord.milliseconds:entry.milliseconds;
          var name=node('button','huwabc-mini-mixer-chord',chord.name);name.type='button';name.dataset.milliseconds=String(at);name.title=performanceLabel(entry)+' · '+chord.name;name.setAttribute('aria-label',name.title);
          name.addEventListener('click',function(e){e.stopPropagation();options.onSeek(at);});names.appendChild(name);
        });
        row.appendChild(names);chordList.appendChild(row);performanceRows.push(row);
      });
    }
    function rebuildChords(source){
      chart=options.getChordChart?options.getChordChart():ChordChart.extract(options.ABC,options.getChordSource?options.getChordSource():source);chordList.textContent='';chordNodes=[];activeChord=-1;
      performanceGrid=null;performanceRows=[];activePerformance=-1;
      var performed=!hasRecording&&options.getPerformanceTimeline&&options.getPerformanceTimeline();
      if(performed&&(performed.warnings||[]).length){var warning=node('p','huwabc-mini-mixer-timeline-warning',performed.warnings.join(' · '));chordList.appendChild(warning);}
      if(performed&&performed.ok&&typeof options.onSeek==='function'){buildPerformanceGrid(performed);return;}
      var canNavigate=typeof options.onChordNavigate==='function'&&(!performed||performed.ok||hasRecording);
      chart.measures.forEach(function(measure){
        var row=node('div','huwabc-mini-mixer-chordbar');
        row.setAttribute('data-bar',String(measure.number));
        row.appendChild(node('span','huwabc-mini-mixer-barnum',String(measure.number)));
        var names=node('div','huwabc-mini-mixer-chordnames');
        measure.chords.forEach(function(c){
          var name=node(canNavigate?'button':'span','huwabc-mini-mixer-chord',c.name);if(canNavigate){name.type='button';name.style.cssText='border:0;cursor:pointer';name.setAttribute('aria-label',word('Takt ','Bar ')+measure.number+' · '+c.name);name.addEventListener('click',function(e){
            e.stopPropagation();
            // During alignment the musician can tap the actual chord/bar row.
            if(hasRecording&&youtube.isAligning&&youtube.isAligning()&&youtube.tapMeasure(measure.number))return;
            // Later, clicking the same bar seeks the recording; otherwise use ABC.
            if(hasRecording&&youtube.seekToMeasure&&youtube.seekToMeasure(measure.number,true))return;
            options.onChordNavigate(c);
          });}name.dataset.measure=measure.number;name.dataset.time=c.time;
          name.dataset.kind=c.kind||'chord';name.title=word('Takt ','Bar ')+measure.number+' · '+c.name;
          chordNodes[c.index]=name;names.appendChild(name);
        });
        row.appendChild(names);chordList.appendChild(row);
      });
      if(!chart.chords.length)chordList.appendChild(node('p','huwabc-mini-mixer-empty',word('Ingen becifringer i nummeret','No chord symbols in this tune')));
    }
    function updateEvent(event){
      if(performanceGrid&&event&&Number.isFinite(event.milliseconds)){updatePerformance(event.milliseconds);return;}
      var next=event&&Number.isFinite(event.musicalTime)?chart.chords.reduce(function(hit,c,i){return c.time<=event.musicalTime+.00001?i:hit;},-1):ChordChart.atEvent(chart,event);
      if(next<0||next===activeChord)return;
      if(chordNodes[activeChord]){
        chordNodes[activeChord].classList.remove('huwabc-mini-mixer-chord--active');
        chordNodes[activeChord].removeAttribute('aria-current');
      }
      activeChord=next;
      var item=chordNodes[next];if(!item)return;
      item.classList.add('huwabc-mini-mixer-chord--active');
      item.setAttribute('aria-current','true');
      if(selectedTab==='chords')ensureChordVisible(item);
    }
    function updatePerformance(ms){
      if(!performanceGrid)return;
      var entry=PerformanceTimeline.atTime(performanceGrid,ms),index=entry?entry.performedIndex:-1;
      if(activePerformance!==index){
        if(performanceRows[activePerformance]){performanceRows[activePerformance].classList.remove('huwabc-mini-mixer-chordbar--active');performanceRows[activePerformance].removeAttribute('aria-current');}
        activePerformance=index;
        var row=performanceRows[index];if(row){row.classList.add('huwabc-mini-mixer-chordbar--active');row.setAttribute('aria-current','true');if(selectedTab==='chords')ensureChordVisible(row.querySelector('button'));}
      }
      var active=performanceRows[index];if(!active)return;
      var buttons=Array.prototype.slice.call(active.querySelectorAll('.huwabc-mini-mixer-chord')),current=null;
      buttons.forEach(function(b){if(Number(b.dataset.milliseconds)<=ms+.01)current=b;});
      Array.prototype.forEach.call(chordList.querySelectorAll('.huwabc-mini-mixer-chord--active'),function(b){if(b!==current)b.classList.remove('huwabc-mini-mixer-chord--active');});
      if(current)current.classList.add('huwabc-mini-mixer-chord--active');
    }
    function updateTransport(){
      if(typeof options.getTransportState!=='function')return;
      var state=options.getTransportState();if(transport)transport.update(state);if(performanceGrid)updatePerformance(state.position);
      if(projector)projector.updateTransport(state);
    }
    function refreshPerformance(){if(closed)return;rebuildChords(lastSource);updateTransport();}
    function ensureChordVisible(item){
      if(!item||chordList.hidden||!chordList.clientHeight)return;
      var row=item.closest('.huwabc-mini-mixer-chordbar');
      if(!row)return;
      // offsetTop may refer to the panel instead of the scrolling chord list.
      // Rectangles share a viewport origin and remain correct for grid rows,
      // hidden sidebar transitions and a freely floating mixer.
      var viewport=chordList.getBoundingClientRect();
      var rect=row.getBoundingClientRect();
      var margin=Math.min(10,Math.floor(chordList.clientHeight/7));
      if(rect.top<viewport.top+margin){
        chordList.scrollTop+=rect.top-viewport.top-margin;
      }else if(rect.bottom>viewport.bottom-margin){
        chordList.scrollTop+=rect.bottom-viewport.bottom+margin;
      }
    }
    function nextMode(mode) {
      var order=['normal','solo','mute'];
      return order[(Math.max(0,order.indexOf(mode))+1)%3];
    }
    function setModeButton(button, mode, label) {
      mode=mode||'normal';
      button.dataset.mode=mode;
      button.textContent=({normal:'N',solo:'S',mute:'M'}[mode]||'N')+' ↻';
      button.title=word('Klik: Normal → Solo → Mute → Normal','Click: Normal → Solo → Mute → Normal');
      button.setAttribute('aria-label',label+' · '+mode+'. '+button.title);
    }
    function refreshInstrumentViews() {
      if(!notationList||closed)return;
      var scrollTop=notationList.scrollTop,active=doc.activeElement;
      var activePart=active&&notationList.contains(active)&&active.closest('.huwabc-mini-notation-part');
      var activeField=activePart&&['instrument','capo','transpose'].find(function(name){return active.classList.contains('huwabc-mini-notation-'+name);});
      var activeKey=activePart&&activePart.dataset.part;
      var open=new Set(Array.from(notationList.querySelectorAll('details[open]')).map(function(item){return item.dataset.part;}));
      var entries=options.getInstrumentViews()||[],profiles=require('$:/plugins/huwiki/abc/instrument-view.js').profiles||{};
      notationList.textContent='';
      if(options.onEditScore){
        var edit=node('button','huwabc-mini-notation-edit','✎');edit.type='button';
        edit.title=word('Redigér ABC-noder','Edit ABC notation');edit.setAttribute('aria-label',edit.title);
        edit.addEventListener('click',function(){options.onEditScore();});notationList.appendChild(edit);
      }
      entries.forEach(function(entry){
        var value=entry.value||{},card=node('details','huwabc-mini-notation-part'),summary=node('summary');
        card.dataset.part=entry.key;card.open=open.has(entry.key)||entries.length===1;
        summary.appendChild(node('span','huwabc-mini-notation-name',entry.label));
        var description=[];
        if(value.id&&value.id!=='source')description.push(profiles[value.id]?profiles[value.id].button:value.id);
        if(value.capo)description.push('Capo '+value.capo);
        if(value.transpose)description.push((value.transpose>0?'+':'')+value.transpose);
        summary.appendChild(node('small','huwabc-mini-notation-current',description.join(' · ')));card.appendChild(summary);
        if(entry.disabled){card.appendChild(node('p','huwabc-mini-mixer-empty',entry.hint||word('Slagtøj · ingen transponering','Percussion · no transposition')));notationList.appendChild(card);return;}
        var grid=node('div','huwabc-mini-notation-fields');card.appendChild(grid);
        function field(label,name){var wrap=node('label'),select=node('select');wrap.appendChild(node('span','',label));select.className='huwabc-mini-notation-'+name;select.setAttribute('aria-label',entry.label+' · '+label);wrap.appendChild(select);grid.appendChild(wrap);return select;}
        function option(select,id,label){var o=node('option','',label);o.value=String(id);select.appendChild(o);}
        var instrument=field(word('Instrumentnoder','Written instrument'),'instrument');
        option(instrument,'source',word('Følg nodearket','Follow score'));
        Object.keys(profiles).forEach(function(id){option(instrument,id,profiles[id][isDanish?'labelDa':'labelEn']);});
        instrument.value=value.id||'source';
        var capo=field('Capo','capo');option(capo,0,word('Fra','Off'));for(var fret=1;fret<=8;fret++)option(capo,fret,'Capo '+fret);capo.value=String(value.capo||0);
        var shift=field(word('Visning ±','Display ±'),'transpose');for(var semitone=-11;semitone<=11;semitone++)option(shift,semitone,semitone===0?'0':(semitone>0?'+':'')+semitone);shift.value=String(value.transpose||0);
        var error=node('p','huwabc-mini-notation-error');error.setAttribute('role','status');card.appendChild(error);
        function changed(){
          var next={id:instrument.value,capo:Number(capo.value),transpose:Number(shift.value)};
          try{var result=options.onInstrumentViewChange(entry.key,next);if(result&&typeof result.then==='function')result.then(refreshInstrumentViews,function(e){error.textContent=e.message;});else refreshInstrumentViews();}
          catch(e){error.textContent=e.message;}
        }
        [instrument,capo,shift].forEach(function(select){select.addEventListener('change',changed);});
        notationList.appendChild(card);
      });
      if(!entries.length)notationList.appendChild(node('p','huwabc-mini-mixer-empty',word('Ingen instrumentnoder i dette nummer.','No instrument notation in this tune.')));
      if(activeField){
        var replacement=Array.from(notationList.querySelectorAll('.huwabc-mini-notation-part')).find(function(item){return item.dataset.part===activeKey;});
        var field=replacement&&replacement.querySelector('.huwabc-mini-notation-'+activeField);
        if(field)field.focus({preventScroll:true});
      }
      notationList.scrollTop=scrollTop;
    }
    function chooseTab(tab) {
      closeSoundPicker(false);
      var nextTab=tabNames.indexOf(tab)>=0?tab:'voices';
      // Stop ABC while its tab is still selected: cancelling preparation can
      // synchronously report the previous playing state before Stop completes.
      if(nextTab===mediaTab&&(currentlyPlaying||currentlyPreparing||options.getPlaying&&options.getPlaying()||options.getPreparing&&options.getPreparing())){if(options.onStopPlayback)options.onStopPlayback();}
      if(nextTab==='projector'&&selectedTab!=='projector')projectorMediaMode=selectedTab===mediaTab||hasRecording&&(selectedTab==='chords'||youtube.isPlaying());
      selectedTab=nextTab;
      var backing=selectedTab==='accompaniment',chords=selectedTab==='chords',video=selectedTab===mediaTab,notation=selectedTab==='notation',projection=selectedTab==='projector';
      panel.classList.toggle('huwabc-mini-mixer--projector',projection);
      list.hidden=backing||chords||video||notation||projection;backingList.hidden=!backing;chordList.hidden=!chords;youtubeList.hidden=!video;projectorList.hidden=!projection;
      if(notationList){notationList.hidden=!notation;if(notation)refreshInstrumentViews();}
      roomRow.hidden=video||notation||projection||!!options.videoOnly;play.hidden=false;play.disabled=mediaSelected()?(hasRecording?false:!MiniYoutube.video(wiki,musicTitle).id):!!options.videoOnly;
      tabs.forEach(function(tab,index){
        var active=selectedTab===tabNames[index];
        tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;
      });
      syncYoutube();updatePlayback(currentlyPlaying,true);
      if(chords&&activeChord>=0)ensureChordVisible(chordNodes[activeChord]);
      if(chords&&performanceRows[activePerformance])ensureChordVisible(performanceRows[activePerformance].querySelector('button'));
      count.textContent=selectedTab==='voices'&&voices.length?'('+voices.length+')':'';
       if(chords){
         info.textContent='';info.classList.add('huwabc-mini-mixer-info--chord');
         info.appendChild(zoomOut);info.appendChild(zoomIn);
       }else if(video||notation||projection){info.classList.remove('huwabc-mini-mixer-info--chord');info.textContent=notation?word('Noder og udskrift · hvert instrument har sin egen visning','Notation and print · each instrument has its own view'):'';
       }else{
         info.classList.remove('huwabc-mini-mixer-info--chord');
         info.textContent=word('Tryk på N / S / M for at skifte · solo virker på tværs af faner',
          'Tap N / S / M to cycle · solo works across tabs');
       }
    }
    var selectTabBase=chooseTab;chooseTab=function(tab){selectTabBase(tab);if(floating)clamp();};
    function refreshControls() {
      roomSlider.value=String(current.reverb||0);roomValue.textContent=roomSlider.value+'%';
      var settings=Routing.clean(current.voiceSettings);
      var solos=Accompaniment.activeSolo(current);
      rows.forEach(function(r){
        var s=settings[String(r.voice.index)]||{volume:100,mode:'normal'};
        if (r.slider !== doc.activeElement || !r.slider.matches(':active')) r.slider.value=String(s.volume);
        r.output.textContent=s.volume+'%';r.instr.title=word('Instrumentlyd','Instrument sound')+' · '+programName(effectiveProgram(r.voice));
        setModeButton(r.modeButton,s.mode,word('Stemme ','Voice ')+(r.voice.index+1));
        var isBass=current.bassSource==='voice:'+r.voice.index;
        r.row.classList.toggle('huwabc-mini-mixer-row--silent',s.mode==='mute'||isBass&&current.backingModes.bass==='mute'||solos&&s.mode!=='solo'&&!(isBass&&current.backingModes.bass==='solo'));
        r.row.classList.toggle('huwabc-mini-mixer-row--solo',s.mode==='solo');
      });
      masterSwitch.textContent=current.enabled?word('Til','On'):word('Fra','Off');
      masterSwitch.setAttribute('aria-pressed',String(current.enabled));
      masterSwitch.setAttribute('aria-label',word('Akkompagnement til eller fra','Toggle accompaniment'));
      backingRows.forEach(function(r){
        var amount=current[r.key],mode=current.backingModes[r.channel]||'normal';
        if (r.slider !== doc.activeElement || !r.slider.matches(':active')) r.slider.value=String(amount);
        r.output.textContent=amount+'%';
        var on=r.channel==='metronome'?current.metronome:r.channel==='drone'?current.droneEnabled:
          r.channel==='bass'&&current.bassSource.indexOf('voice:')===0?true:current.enabled;
        r.row.classList.toggle('huwabc-mini-mixer-backing-row--silent',!on||mode==='mute'||solos&&mode!=='solo');
        r.row.classList.toggle('huwabc-mini-mixer-backing-row--solo',mode==='solo'&&on);
        setModeButton(r.modeButton,mode,word('Kanal ','Channel ')+r.channel);
      });
    }
    function update(next,source) {
      if (closed) return;
      current=Accompaniment.clean(next||options.getConfig&&options.getConfig());
      if(options.getChordChart)rebuildChords(lastSource);
      if (source!==undefined && String(source)!==lastSource) {lastSource=String(source);rebuild(lastSource);rebuildChords(lastSource);}
      else refreshControls();
      if(projector)projector.refresh();
    }
    function onWikiChange(changes) {
      if(changes&&changes[musicTitle]&&groupEditor){
        var record=wiki.getTiddler(musicTitle);
        if(!record||record.fields['abc-staff-groups']!==editorGrouping)mountGroupEditor(record);
      }
      if (changes && changes['$:/state/sidebar']) {onResize();win.requestAnimationFrame(onResize);}
      if(changes&&(changes[musicTitle]||changes[(hasRecording?recordingInfo:MiniYoutube.video(wiki,musicTitle)).workTitle])){youtube.refresh();play.disabled=mediaSelected()?(hasRecording?false:!MiniYoutube.video(wiki,musicTitle).id):!!options.videoOnly;}
    }
    function onResize(){
      if(!manuallyDetached&&floating&&sidebarVisible()&&!doc.fullscreenElement&&
         !(options.host.closest&&options.host.closest('.huwabc-fullscreen-surface')))layout(false);
      else if(floating)clamp();
      else if(visibleRequested&&!sidebarVisible())layout(true);
      else syncVisibility();
    }
    // The mixer is a persistent transport, not a dismiss-on-outside dialog.
    var dismissPopups=require('$:/plugins/huwiki/abc/popup-behavior.js').bind(panel,{containScroll:true,keepOpen:function(menu,target){
      // Collapsing the preceding instrument on pointerdown moves the next
      // summary away before pointerup, so its native click never opens it.
      return !!(notationList&&notationList.contains(target)&&menu.classList.contains('huwabc-mini-notation-part'));
    }});
    function onViewportScroll(){if(!closed&&visibleRequested&&!floating)revealDocked();}
    function tapScoreBar(event){
      if(!hasRecording||!youtube.isAligning||!youtube.isAligning())return;
      var cell=event.target&&event.target.closest&&event.target.closest('.huwabc-chord-overview-bar[data-bar]');
      if(!cell)return;
      var scoreRoot=options.host.closest&&options.host.closest('.huwrep-book,.huwabc-score')||options.host;
      if(scoreRoot.contains&&!scoreRoot.contains(cell))return;
      var bar=Number(cell.getAttribute('data-bar'));
      if(youtube.tapMeasure(bar)){event.preventDefault();event.stopPropagation();}
    }
    if(hasRecording)doc.addEventListener('click',tapScoreBar,true);
    function destroy() {
      if (closed) return;
      if(hasRecording)doc.removeEventListener('click',tapScoreBar,true);
      endDrag();positions.set(doc,{floating:floating,x:x,y:y});
      if(transport)transport.destroy();
      if(projector)projector.destroy();
      closed=true;closeSoundPicker(false);dismissPopups();youtube.destroy();if (panel.parentNode) panel.parentNode.removeChild(panel);
      win.removeEventListener('resize',onResize);
      win.removeEventListener('scroll',onViewportScroll,true);
      doc.removeEventListener('fullscreenchange',onFullscreenChange);
      doc.removeEventListener('webkitfullscreenchange',onFullscreenChange);
      if (wiki && wiki.removeEventListener) wiki.removeEventListener('change',onWikiChange);
    }
    var lastSource=String(options.source||'');
    if(!options.videoOnly){rebuild(lastSource);rebuildChords(lastSource);}
    else{
      list.appendChild(node('p','huwabc-mini-mixer-empty',word('Dette nummer har ingen ABC-stemmer. YouTube kan stadig afspilles.','This tune has no ABC voices. YouTube is still available.')));
      backingList.appendChild(node('p','huwabc-mini-mixer-empty',word('Akkompagnement kræver en ABC-udgave af nummeret.','Accompaniment requires an ABC version of this tune.')));
      chordList.appendChild(node('p','huwabc-mini-mixer-empty',word('Akkordvisningen kræver becifringer i en ABC-udgave.','The chord view requires chord symbols in an ABC version.')));
    }
    chooseTab(options.videoOnly||hasRecording?mediaTab:options.initialTab||'voices');setCollapsed(collapsed);
    if (options.initialFloating && options.anchor && !Number.isFinite(initial.x)) positionFromAnchor(options.anchor);
    layout(floating);
    win.addEventListener('resize',onResize);
    win.addEventListener('scroll',onViewportScroll,{passive:true,capture:true});
    doc.addEventListener('fullscreenchange',onFullscreenChange);
    doc.addEventListener('webkitfullscreenchange',onFullscreenChange);
    if (wiki && wiki.addEventListener) wiki.addEventListener('change',onWikiChange);
    return {element:panel,update:update,refreshScoreView:refreshScoreView,refreshInstrumentViews:refreshInstrumentViews,destroy:destroy,redock:function(){layout(false);},
      show:show,hide:hide,toggle:toggle,isVisible:isVisible,isFloating:function(){return floating;},updateTransport:updateTransport,refreshPerformance:refreshPerformance,
      tapRecordingWord:function(line,word){return !!(hasRecording&&youtube&&youtube.tapWord&&youtube.tapWord(line,word));},
      isVideoPlaying:function(){return (mediaSelected()||hasRecording)&&youtube.isPlaying();},stopVideo:function(){youtube.stop();if(mediaSelected())youtube.refresh();},togglePlayback:togglePlayback,isPlaying:function(){return mediaSelected()||hasRecording&&youtube.isPlaying()?youtube.isPlaying():currentlyPlaying;},selectTab:chooseTab,updateEvent:updateEvent,updatePlayback:updatePlayback,updatePreparing:updatePreparing,collapse:setCollapsed};
  }
  exports.sidebarAvailable=sidebarAvailable;
  exports.displayMusicTitle=displayMusicTitle;
  exports.mount=mount;
})();


