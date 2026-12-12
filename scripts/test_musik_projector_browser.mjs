/* Projector browser gate: real TiddlyWiki store, core popup and widget refresh.
   Synthetic slides keep the test independent of licensed school materials. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const wikiFile=path.resolve(process.env.MUSIK_HTML||path.join(root,'wiki/musik/index.html'));
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const browser=await chromium.launch({
  headless:true,executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',
  args:['--no-sandbox','--disable-dev-shm-usage']
});
let checks=0;
async function check(name,run){await run();checks++;console.log('PASS:',name);}
async function closePopup(popup){
  // A normal user close dispatches beforeunload; Playwright's default close
  // deliberately skips it and would bypass TiddlyWiki's cleanup contract.
  await Promise.all([popup.waitForEvent('close'),popup.close({runBeforeUnload:true})]);
}

try{
  const context=await browser.newContext({viewport:{width:1100,height:850}});
  const page=await context.newPage(),errors=[];
  context.on('page',child=>child.on('pageerror',error=>errors.push(String(error))));
  page.on('pageerror',error=>errors.push(String(error)));
  await page.goto(pathToFileURL(wikiFile).href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.$tw?.wiki&&window.$tw?.rootWidget,{timeout:30000});
  await page.evaluate(async()=>{
    const prefix='$:/plugins/huwiki/abc/';
    const module=$tw.modules.execute(prefix+'projector.js');
    const ABC=await $tw.modules.execute(prefix+'loader.js').load();
    const source='X:1\nT:Projector test\nM:4/4\nL:1/4\nQ:1/4=120\nK:C\nP:Verse\n"C""^A new morning."C4 |\nP:Chorus\n"G""^Together we sing."G4 |\nP:Ending\n"F""^Our voices carry."F4 |]';
    const timeline={ok:true,duration:6000,warnings:[],entries:[
      {bar:1,occurrence:1,writtenIndex:0,performedIndex:0,milliseconds:0,endMilliseconds:2000,duration:2000,section:'Verse'},
      {bar:2,occurrence:1,writtenIndex:1,performedIndex:1,milliseconds:2000,endMilliseconds:4000,duration:2000,section:'Chorus'},
      {bar:3,occurrence:1,writtenIndex:2,performedIndex:2,milliseconds:4000,endMilliseconds:6000,duration:2000,section:'Ending'}
    ]};
    const slides=[
      {id:'verse',label:'Verse',lines:['A new morning.','Light over water.'],bar:1,occurrence:1},
      {id:'chorus',label:'Chorus',lines:['Together we sing.','Together we stay.'],bar:2,occurrence:1},
      {id:'ending',label:'Ending',lines:['Our voices carry.','A last gentle sound.'],bar:3,occurrence:1}
    ];
    const titleA='Projector test A',titleB='Projector test B';
    const fieldsA={title:titleA,'abc-source':source,'abc-chord-lyrics':'chords-above','repertoire-projector-slides':JSON.stringify(slides)};
    const fieldsB={title:titleB,'abc-source':source,'abc-chord-lyrics':'chords-above','repertoire-projector-slides':JSON.stringify(slides.map(s=>({...s,lines:s.lines.map(l=>'Other: '+l)})))};
    $tw.wiki.addTiddler(new $tw.Tiddler(fieldsA));$tw.wiki.addTiddler(new $tw.Tiddler(fieldsB));
    const pdfTitle='Projector test sheet.pdf',pdfPages=['Projector sheet page 1','Projector sheet page 2'];
    const image='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=';
    pdfPages.forEach(title=>$tw.wiki.addTiddler(new $tw.Tiddler({title,type:'image/png',text:image})));
    $tw.wiki.addTiddler(new $tw.Tiddler({title:pdfTitle,type:'application/pdf',text:'JVBERi0xLjQ=',
      'repertoire-work-title':titleA,'repertoire-pdf-pages':$tw.utils.stringifyList(pdfPages)}));
    const fixture=document.createElement('main');fixture.id='projector-test-fixture';
    fixture.style.cssText='position:relative;background:white;color:black;z-index:2000;padding:16px;display:grid;grid-template-columns:350px 350px;gap:12px';
    document.body.prepend(fixture);
    function host(id){const h=document.createElement('section');h.id=id;fixture.appendChild(h);return h;}
    const firstHost=host('projector-test-first'),secondHost=host('projector-test-second');
    let firstState={available:true,position:0,duration:6000},secondState={available:true,position:0,duration:6000};
    const first=module.mount(firstHost,{wiki:$tw.wiki,ABC,title:titleA,source,getSource:()=>source,getFields:()=>fieldsA,getPerformanceTimeline:()=>timeline,getTransportState:()=>firstState,language:'da'});
    const second=module.mount(secondHost,{wiki:$tw.wiki,ABC,title:titleB,source,getSource:()=>source,getFields:()=>fieldsB,getPerformanceTimeline:()=>timeline,getTransportState:()=>secondState,language:'da'});
    const saveCalls=[],messages=[];
    const originalSave=$tw.saverHandler.saveWiki;
    $tw.saverHandler.saveWiki=function(...args){saveCalls.push(args[0]?.method||'save');return true;};
    const originalDispatch=$tw.rootWidget.dispatchEvent;
    $tw.rootWidget.dispatchEvent=function(event){messages.push(event.type);return originalDispatch.apply(this,arguments);};
    const persistent=()=>JSON.stringify($tw.wiki.filterTiddlers($tw.wiki.getTiddlerText('$:/config/SaverFilter')).sort().map(title=>[$tw.wiki.getTiddler(title)?.fields]));
    window.__projectorTest={module,ABC,source,timeline,slides,fieldsA,fieldsB,pdfTitle,pdfPages,image,first,second,saveCalls,messages,persistent,
      setFirst(ms){firstState={...firstState,position:ms};first.updateTransport(firstState);},
      setSecond(ms){secondState={...secondState,position:ms};second.updateTransport(secondState);},
      restore(){first.destroy();second.destroy();$tw.saverHandler.saveWiki=originalSave;$tw.rootWidget.dispatchEvent=originalDispatch;}
    };
  });
  await page.waitForFunction(()=>$tw.wiki.getSizeOfTiddlerEventQueue()===0);
  await page.evaluate(()=>{
    const t=window.__projectorTest;
    t.baselineDirty=$tw.saverHandler.numChanges;t.baselinePersistent=t.persistent();
  });
  const first=page.locator('#projector-test-first'),second=page.locator('#projector-test-second');
  const action=(owner,name)=>owner.locator(`[data-projector-action="${name}"]`);
  const current=owner=>owner.locator('.huwabc-projector-preview-current');
  const state=()=>page.evaluate(()=>JSON.parse($tw.wiki.getTiddlerText(window.__projectorTest.module.STATE_TITLE,'null')));
  let popup;

  await check('passive mounts build previews without taking over output or opening a window',async()=>{
    assert.match(await current(first).innerText(),/A new morning/);
    assert.match(await current(second).innerText(),/Other: A new morning/);
    assert.equal(await state(),null);
    assert.equal(context.pages().length,1);
    assert.equal(await first.locator('.huwabc-projector-source').innerText().then(x=>x.trim().length>0),true,'Selected slide source must be visible');
  });

  await check('iPad projector preview is visible before navigation and buttons',async()=>{
    const order=await first.evaluate(node=>{
      const panel=node.querySelector('.huwabc-projector-panel');
      const current=panel.querySelector('.huwabc-projector-preview-current');
      const nav=panel.querySelector('.huwabc-projector-navigation');
      const controls=panel.querySelector('.huwabc-projector-controls');
      const heading=panel.querySelector('.huwabc-projector-preview-label');
      return {order:[...panel.children].map(element=>element.className),
        previewBeforeNav:!!(current.compareDocumentPosition(nav)&Node.DOCUMENT_POSITION_FOLLOWING),
        previewBeforeControls:!!(current.compareDocumentPosition(controls)&Node.DOCUMENT_POSITION_FOLLOWING),
        visibleHeading:!heading.hidden,
        previewHeight:current.getBoundingClientRect().height};
    });
    assert(order.previewBeforeNav&&order.previewBeforeControls,JSON.stringify(order.order));
    assert(order.visibleHeading);
    assert(order.previewHeight>120,'Current slide must have a readable 16:9 box');
  });

  await check('chord-only song defaults to its own PDF instead of an empty text preview',async()=>{
    await page.evaluate(()=>{
      const t=window.__projectorTest;
      const title='Chord-only projector regression',source='X:1\\nT:Chord-only projector regression\\nM:4/4\\nL:1/4\\nK:C\\n"C"z4 |]';
      const fields={title,'abc-source':source,'repertoire-pdf':t.pdfTitle};
      const host=document.createElement('section');host.id='projector-test-chord-only';
      document.getElementById('projector-test-fixture').appendChild(host);
      t.emptyChordSource=t.module.mount(host,{wiki:$tw.wiki,ABC:t.ABC,title,source,
        getSource:()=>source,getFields:()=>fields,getPerformanceTimeline:()=>null,
        getTransportState:()=>({available:false,position:0}),language:'da'});
    });
    const chordOnly=page.locator('#projector-test-chord-only');
    assert.match(await chordOnly.locator('.huwabc-projector-source-select').inputValue(),/^pdf:/);
    assert.equal(await chordOnly.locator('.huwabc-projector-preview-current img').count(),1);
    assert.equal(await action(chordOnly,'show').isEnabled(),true);
    await page.evaluate(()=>{window.__projectorTest.emptyChordSource.destroy();document.getElementById('projector-test-chord-only').remove();});
  });

  await check('six ABC lyric phrases split into two readable slides on the same timeline',async()=>{
    const result=await page.evaluate(()=>{
      const t=window.__projectorTest;
      const body=Array.from({length:6},(_,i)=>
       '"^Original line '+(i+1)+'.'+'"C"z4 | "F"z4 | "G"z4 | "C"z4 |'
      ).join('\\n');
      const source='X:1\\nT:Long original verse\\nM:4/4\\nL:1/4\\nK:C\\nP:Verse 1\\n'+body;
      const fields={title:'Long original verse','abc-source':source,'abc-chord-lyrics':'chords-above'};
      const entries=Array.from({length:24},(_,i)=>({bar:i+1,occurrence:1,writtenIndex:i,performedIndex:i,milliseconds:i*1000,endMilliseconds:(i+1)*1000,duration:1000,section:'Verse 1'}));
      const timeline={ok:true,duration:24000,entries,warnings:[]};
      const deck=t.module.buildDeck({wiki:$tw.wiki,ABC:t.ABC,title:fields.title,source,fields,timeline,language:'da',sourceId:'text'});
      return {follow:deck.followable,lengths:deck.slides.map(s=>s.lines.length),ids:deck.slides.map(s=>s.id)};
    });
    assert.equal(result.follow,true);
    assert.deepEqual(result.lengths,[4,2]);
    assert.equal(new Set(result.ids).size,2);
  });

  await check('Show uses the real TiddlyWiki popup and shares its current slide with preview',async()=>{
    [popup]=await Promise.all([page.waitForEvent('popup'),action(first,'show').click()]);
    await popup.waitForLoadState('domcontentloaded');
    await popup.waitForFunction(()=>document.body.textContent.includes('A new morning.'));
    const result=await page.evaluate(()=>({id:window.__projectorTest.module.WINDOW_ID,registered:!!$tw.windows[window.__projectorTest.module.WINDOW_ID],messages:window.__projectorTest.messages}));
    assert.equal(result.registered,true);assert(result.messages.includes('tm-open-window'));
    assert.match(await current(first).innerText(),/A new morning/);
    assert.match(await popup.locator('body').innerText(),/Light over water/);
    assert.doesNotMatch(await popup.locator('body').innerText(),/Other:/);
    if(process.env.PROJECTOR_SCREENSHOT_DIR){
      await fs.mkdir(process.env.PROJECTOR_SCREENSHOT_DIR,{recursive:true});
      await first.screenshot({path:path.join(process.env.PROJECTOR_SCREENSHOT_DIR,'projector-preview-350px.png')});
      await popup.screenshot({path:path.join(process.env.PROJECTOR_SCREENSHOT_DIR,'projector-popup.png')});
    }
  });

  await check('reopening reuses the same core window instead of spawning another popup',async()=>{
    const before=context.pages().length;
    await action(first,'show').click();
    await page.waitForFunction(()=>$tw.wiki.getSizeOfTiddlerEventQueue()===0);
    assert.equal(context.pages().length,before);assert.equal(popup.isClosed(),false);
  });

  await check('transport follows anchored slides; manual next stays fixed without seeking music',async()=>{
    await page.evaluate(()=>window.__projectorTest.setFirst(2100));
    await popup.waitForFunction(()=>document.body.textContent.includes('Together we sing.'));
    assert.match(await current(first).innerText(),/Together we sing/);
    await action(first,'next').click();
    await popup.waitForFunction(()=>document.body.textContent.includes('Our voices carry.'));
    await page.evaluate(()=>window.__projectorTest.setFirst(100));
    await page.waitForFunction(()=>$tw.wiki.getSizeOfTiddlerEventQueue()===0);
    assert.match(await popup.locator('body').innerText(),/Our voices carry/);
    assert.match(await first.locator('.huwabc-projector-status').innerText(),/Manuel/i);
    await action(first,'follow').click();
    await popup.waitForFunction(()=>document.body.textContent.includes('A new morning.'));
  });

  await check('blank output survives subsequent transport events and unblank restores the current slide',async()=>{
    await action(first,'blank').click();
    await page.evaluate(()=>window.__projectorTest.setFirst(4200));
    await page.waitForFunction(()=>$tw.wiki.getSizeOfTiddlerEventQueue()===0);
    assert.doesNotMatch(await popup.locator('body').innerText(),/A new morning|Together we sing|Our voices carry/);
    await action(first,'blank').click();
    await popup.waitForFunction(()=>document.body.textContent.includes('Our voices carry.'));
  });

  await check('direct selection changes slides in place; a passive second mixer cannot take output',async()=>{
    const options=await action(first,'select').locator('option').evaluateAll(nodes=>nodes.map(n=>n.value));
    assert.equal(options.length,3);await action(first,'select').selectOption(options[1]);
    await popup.waitForFunction(()=>document.body.textContent.includes('Together we sing.'));
    const before=await state();
    await page.evaluate(()=>window.__projectorTest.setSecond(4200));
    await action(second,'previous').click();
    await page.waitForFunction(()=>$tw.wiki.getSizeOfTiddlerEventQueue()===0);
    assert.deepEqual(await state(),before);
    assert.doesNotMatch(await popup.locator('body').innerText(),/Other:/);
    assert.match(await popup.locator('body').innerText(),/Together we sing/);
  });

  await check('an explicit song switch uses the same window and transfers output ownership once',async()=>{
    const before=context.pages().length;
    await action(second,'show').click();
    await popup.waitForFunction(()=>document.body.textContent.includes('Other:'));
    assert.equal(context.pages().length,before);
    const active=await state();
    await page.evaluate(()=>window.__projectorTest.setFirst(4500));
    await page.waitForFunction(()=>$tw.wiki.getSizeOfTiddlerEventQueue()===0);
    assert.deepEqual(await state(),active);
  });

  await check('projector interactions remain temporary and do not request save or modify persistent content',async()=>{
    const result=await page.evaluate(()=>{
      const t=window.__projectorTest;
      return {title:t.module.STATE_TITLE,dirty:$tw.saverHandler.numChanges,baselineDirty:t.baselineDirty,
        samePersistent:t.persistent()===t.baselinePersistent,saveCalls:t.saveCalls,
        saveMessages:t.messages.filter(x=>/^tm-(?:auto-save|save)-wiki$/.test(x))};
    });
    assert.match(result.title,/^\$:\/temp\//);assert.equal(result.dirty,result.baselineDirty);
    assert.equal(result.samePersistent,true);assert.deepEqual(result.saveCalls,[]);assert.deepEqual(result.saveMessages,[]);
  });

  await check('a closed popup can be reopened and a blocked popup gives visible feedback',async()=>{
    await closePopup(popup);
    await page.waitForFunction(()=>!$tw.windows[window.__projectorTest.module.WINDOW_ID]);
    assert.match(await second.locator('.huwabc-projector-status').innerText(),/lukket|closed/i);
    assert.match(await second.locator('.huwabc-projector-preview-label').first().innerText(),/Klargjort|Prepared/i);
    await action(first,'follow').click();
    await page.evaluate(()=>{window.__projectorOriginalOpen=window.open;window.open=()=>null;});
    await action(first,'show').click();
    assert.match(await first.locator('.huwabc-projector-status').innerText(),/blok|popup|vindue|window|tillad/i);
    await page.evaluate(()=>{window.open=window.__projectorOriginalOpen;});
    [popup]=await Promise.all([page.waitForEvent('popup'),action(first,'show').click()]);
    await popup.waitForFunction(()=>document.body.textContent.includes('Our voices carry.'));
    await closePopup(popup);
  });

  await check('editing a referenced slide version prepares new content without changing live output until Show',async()=>{
    await page.evaluate(()=>{
      const t=window.__projectorTest,reference='Projector test referenced source';
      const slides=[{id:'one',label:'Reference slide',lines:['Published first draft.'],bar:2,occurrence:1},
        {id:'two',label:'Reference ending',lines:['Later reference slide.'],bar:3,occurrence:1}];
      $tw.wiki.addTiddler(new $tw.Tiddler({title:reference,type:'application/json',text:JSON.stringify({label:'Reference edition',slides})}));
      const fields={title:'Projector test reference','repertoire-projector-slides-source':reference};
      const host=document.createElement('section');host.id='projector-test-reference';document.getElementById('projector-test-fixture').appendChild(host);
      t.reference=reference;t.referenceHost=host;
      t.referenced=t.module.mount(host,{wiki:$tw.wiki,ABC:t.ABC,title:fields.title,source:t.source,getFields:()=>fields,
        getPerformanceTimeline:()=>t.timeline,getTransportState:()=>({available:true,position:0,duration:6000}),language:'da'});
    });
    const referenced=page.locator('#projector-test-reference');
    assert.match(await referenced.locator('.huwabc-projector-source').innerText(),/Reference edition/);
    [popup]=await Promise.all([page.waitForEvent('popup'),action(referenced,'show').click()]);
    await popup.waitForFunction(()=>document.body.textContent.includes('Published first draft.'));
    await page.evaluate(()=>{
      const t=window.__projectorTest,record=$tw.wiki.getTiddler(t.reference),version=JSON.parse(record.fields.text);
      version.slides[0].lines=['Revised second draft.'];
      $tw.wiki.addTiddler(new $tw.Tiddler(record,{text:JSON.stringify(version)}));
    });
    await current(referenced).getByText('Revised second draft.',{exact:true}).waitFor();
    assert.match(await popup.locator('body').innerText(),/Published first draft/);
    assert.doesNotMatch(await popup.locator('body').innerText(),/Revised second draft/);
    assert.match(await referenced.locator('.huwabc-projector-status').innerText(),/ændret|changed/i);
    const count=context.pages().length;await action(referenced,'show').click();
    await popup.waitForFunction(()=>document.body.textContent.includes('Revised second draft.'));
    assert.equal(context.pages().length,count);
    await page.evaluate(()=>window.__projectorTest.referenced.updateTransport({available:true,position:4200,duration:6000}));
    await popup.waitForFunction(()=>document.body.textContent.includes('Later reference slide.'));
    await page.evaluate(()=>window.__projectorTest.referenced.updateTransport({available:true,position:0,duration:6000}));
    await popup.waitForFunction(()=>document.body.textContent.includes('Revised second draft.'));
    await closePopup(popup);
    await page.evaluate(()=>{window.__projectorTest.referenced.destroy();window.__projectorTest.referenceHost.remove();});
  });

  await check('PDF selection prepares a separate edition; page navigation and pause preserve the musical position',async()=>{
    [popup]=await Promise.all([page.waitForEvent('popup'),action(first,'show').click()]);
    await popup.waitForFunction(()=>document.body.textContent.includes('Our voices carry.'));
    const before=await state(),pdfTitle=await page.evaluate(()=>window.__projectorTest.pdfTitle);
    await action(first,'source').selectOption('pdf:'+pdfTitle);
    await current(first).locator('img').waitFor();
    assert.match(await popup.locator('body').innerText(),/Our voices carry/,'Choosing a source must only prepare it');
    assert.equal((await state()).index,before.index);
    await action(first,'show').click();
    await popup.locator('.huwabc-projector-output img').waitFor();
    let active=await state();
    assert.equal(active.slides[active.index].imageTitle,'Projector sheet page 1');
    assert.equal(JSON.stringify(active).includes(await page.evaluate(()=>window.__projectorTest.image)),false,'Temporary output must not duplicate PDF image bytes');
    await action(first,'next').click();
    await page.waitForFunction(()=>JSON.parse($tw.wiki.getTiddlerText(window.__projectorTest.module.STATE_TITLE)).index===1);
    active=await state();assert.equal(active.slides[1].imageTitle,'Projector sheet page 2');
    assert.equal(await action(first,'follow').isDisabled(),true,'PDF page navigation has no guessed lyric timing');
    await action(first,'pause').click();
    await popup.waitForFunction(()=>/pause/i.test(document.body.textContent));
    const paused=await state();assert.equal(paused.pause,true);assert.equal(paused.index,1);
    await page.evaluate(()=>window.__projectorTest.setFirst(4200));
    await page.waitForFunction(()=>$tw.wiki.getSizeOfTiddlerEventQueue()===0);
    assert.equal((await state()).pause,true);assert.equal((await state()).index,1);
    await action(first,'pause').click();
    await popup.locator('.huwabc-projector-output img').waitFor();
    assert.equal((await state()).index,1,'Returning from the break screen must keep the chosen PDF page');
    await closePopup(popup);
  });

  await check('a song without projector lyrics can choose a PDF or show a break screen',async()=>{
    await page.evaluate(()=>{
      const t=window.__projectorTest,host=document.createElement('section');host.id='projector-test-no-lyrics';
      document.getElementById('projector-test-fixture').appendChild(host);
      t.emptyHost=host;t.empty=t.module.mount(host,{wiki:$tw.wiki,ABC:t.ABC,title:'Instrumental test',
        source:'X:9\nT:Instrumental test\nM:4/4\nL:1/4\nQ:1/4=120\nK:C\nC4 |]',getFields:()=>({title:'Instrumental test'}),
        getPerformanceTimeline:()=>t.timeline,getTransportState:()=>({available:true,position:0,duration:6000}),language:'da'});
    });
    const empty=page.locator('#projector-test-no-lyrics');
    assert.equal(await action(empty,'show').isDisabled(),true);
    const pdfTitle=await page.evaluate(()=>window.__projectorTest.pdfTitle);
    assert.equal(await action(empty,'source').locator('option').filter({hasText:pdfTitle}).count(),1);
    await action(empty,'pause').click();assert.equal(await action(empty,'show').isDisabled(),false);
    [popup]=await Promise.all([page.waitForEvent('popup'),action(empty,'show').click()]);
    await popup.waitForFunction(()=>/pause/i.test(document.body.textContent));
    await action(empty,'source').selectOption('pdf:'+pdfTitle);
    await current(empty).locator('img').waitFor();
    assert.match(await popup.locator('body').innerText(),/pause/i,'Preparing the PDF must keep the audience break screen');
    await action(empty,'show').click();await popup.locator('.huwabc-projector-output img').waitFor();
    await closePopup(popup);
    await page.evaluate(()=>{window.__projectorTest.empty.destroy();window.__projectorTest.emptyHost.remove();});
  });

  // The actual mixer integration is tested independently of playback hardware:
  // changing its tab or slide must never call the musician's stop/seek actions.
  await check('the actual mixer projector tab preserves playing state and never seeks from a slide selection',async()=>{
    await page.evaluate(()=>{
      const t=window.__projectorTest,host=document.createElement('div');host.id='projector-test-mixer';document.body.prepend(host);
      t.mixerCalls={stop:0,seek:[],toggle:0};
      const c=$tw.modules.execute('$:/plugins/huwiki/abc/accompaniment.js').clean({});
      t.mixer=$tw.modules.execute('$:/plugins/huwiki/abc/floating-mixer.js').mount({
        host,wiki:$tw.wiki,ABC:t.ABC,source:t.source,title:t.fieldsA.title,initialFloating:true,getPlaying:()=>true,
        getPreparing:()=>false,getConfig:()=>c,getPerformanceTimeline:()=>t.timeline,
        getTransportState:()=>({available:true,position:2100,duration:6000,bpm:120,canFollow:true,following:true}),
        onStopPlayback(){t.mixerCalls.stop++;},onSeek(ms){t.mixerCalls.seek.push(ms);},onTogglePlayback(){t.mixerCalls.toggle++;}
      });
      t.mixer.selectTab('projector');
    });
    const mixer=page.locator('.huwabc-mini-mixer').filter({has:page.locator('.huwabc-mini-mixer-title').filter({hasText:'Projector test A'})}).last();
    await mixer.getByRole('tab',{name:/Projektor|Projector/i}).waitFor({state:'visible'});
    await action(mixer,'next').click();
    await action(mixer,'previous').click();
    await page.evaluate(()=>{window.__projectorTest.mixer.selectTab('chords');window.__projectorTest.mixer.selectTab('projector');});
    const result=await page.evaluate(()=>({calls:window.__projectorTest.mixerCalls,playing:window.__projectorTest.mixer.isPlaying()}));
    assert.deepEqual(result.calls,{stop:0,seek:[],toggle:0});assert.equal(result.playing,true);
    if(process.env.PROJECTOR_SCREENSHOT_DIR){
      await mixer.screenshot({path:path.join(process.env.PROJECTOR_SCREENSHOT_DIR,'projector-in-minimixer.png')});
    }
  });

  await check('projector preview keeps the chosen media source for both pause and resume',async()=>{
    const cases=await page.evaluate(()=>{
      const t=window.__projectorTest,prefix='$:/plugins/huwiki/abc/';
      const Recording=$tw.modules.execute(prefix+'mini-recording.js'),Youtube=$tw.modules.execute(prefix+'mini-youtube.js');
      const originalRecording=Recording.recording,originalRecordingMount=Recording.mount;
      const originalVideo=Youtube.video,originalYoutubeMount=Youtube.mount;
      const results=[];
      try{
        for(const kind of ['recording','youtube'])for(const initiallyPlaying of [true,false]){
          const calls={audioToggle:0,audioStop:0,mediaToggle:0,mediaStop:0,hide:0};
          let playing=initiallyPlaying;
          const makeMedia=(host,options)=>({
            isPlaying:()=>playing,isAligning:()=>false,show(){},refresh(){},destroy(){},
            hide(){calls.hide++;playing=false;},stop(){calls.mediaStop++;playing=false;options.onState(false);},
            toggle(){calls.mediaToggle++;playing=!playing;options.onState(playing);return true;}
          });
          Recording.recording=()=>kind==='recording'?{src:'https://example.invalid/test.wav',sync:[],lyrics:[],workTitle:t.fieldsA.title}:null;
          Recording.mount=makeMedia;Youtube.mount=makeMedia;Youtube.video=()=>({id:'synthetic-video',workTitle:t.fieldsA.title});
          const host=document.createElement('div');document.body.appendChild(host);
          const mixer=$tw.modules.execute(prefix+'floating-mixer.js').mount({
            host,wiki:$tw.wiki,ABC:t.ABC,source:t.source,title:t.fieldsA.title,initialFloating:true,
            getPlaying:()=>false,getPreparing:()=>false,getConfig:()=>$tw.modules.execute(prefix+'accompaniment.js').clean({}),
            getPerformanceTimeline:()=>t.timeline,getTransportState:()=>({available:true,position:0,duration:6000,bpm:120}),
            onTogglePlayback(){calls.audioToggle++;},onStopPlayback(){calls.audioStop++;}
          });
          mixer.selectTab(kind==='recording'?'chords':'youtube');
          // A real media source is set after its initial visibility setup.
          playing=initiallyPlaying;mixer.updatePlayback(playing,true);
          const hideBefore=calls.hide;
          mixer.selectTab('projector');
          const before=mixer.isPlaying();mixer.togglePlayback();const afterPause=mixer.isPlaying();
          mixer.togglePlayback();const afterResume=mixer.isPlaying();
          results.push({kind,initiallyPlaying,before,afterPause,afterResume,calls:{...calls},hideBefore});
          mixer.destroy();host.remove();
        }
      }finally{
        Recording.recording=originalRecording;Recording.mount=originalRecordingMount;
        Youtube.video=originalVideo;Youtube.mount=originalYoutubeMount;
      }
      return results;
    });
    assert.equal(cases.length,4);
    for(const result of cases){
      assert.equal(result.before,result.initiallyPlaying,JSON.stringify(result));
      assert.equal(result.afterPause,!result.initiallyPlaying,JSON.stringify(result));
      assert.equal(result.afterResume,result.initiallyPlaying,JSON.stringify(result));
      assert.equal(result.calls.audioToggle,0,JSON.stringify(result));assert.equal(result.calls.audioStop,0,JSON.stringify(result));
      assert.equal(result.calls.mediaStop,0,JSON.stringify(result));assert.equal(result.calls.mediaToggle,2,JSON.stringify(result));
      assert.equal(result.calls.hide,result.hideBefore,JSON.stringify(result));
    }
  });

  await page.evaluate(()=>{window.__projectorTest.mixer.destroy();window.__projectorTest.restore();});

  // Use the real song already present in the input wiki. Its lyrics are never
  // copied into this test or into a synthetic fixture.
  const live=await context.newPage();
  await live.goto(pathToFileURL(wikiFile).href,{waitUntil:'domcontentloaded'});
  await live.waitForFunction(()=>window.$tw?.wiki&&window.$tw?.rootWidget,{timeout:30000});
  await live.evaluate(async()=>{
    const prefix='$:/plugins/huwiki/abc/',ABC=await $tw.modules.execute(prefix+'loader.js').load();
    const title='Happy Xmas (War Is Over)',tiddler=$tw.wiki.getTiddler(title);
    if(!tiddler?.fields['abc-source'])throw new Error('The input wiki has no Happy Xmas ABC edition to verify');
    const fields=tiddler.getFieldStrings(),source=fields['abc-source'];
    $tw.wiki.addTiddler(new $tw.Tiddler({title:'$:/config/huwiki/abc/audio-engine-mode',text:'tiny'}));
    $tw.wiki.addTiddler(new $tw.Tiddler({title:'$:/state/sidebar',text:'yes'}));
    const style=document.createElement('style');style.textContent=
      '.tc-sidebar-scrollable{position:fixed!important;top:0!important;right:0!important;left:auto!important;width:350px!important;height:100vh!important;padding:0!important;z-index:3000!important;overflow:auto!important}'+
      '.tc-sidebar-header{box-sizing:border-box!important;height:240px!important;min-height:240px!important;max-height:240px!important;overflow:hidden!important;margin:0!important;padding-top:8px!important}'+
      '.tc-show-sidebar-btn{display:none!important}';document.head.appendChild(style);
    const host=document.createElement('section');host.id='projector-live-song';document.body.prepend(host);
    const Native=$tw.modules.execute(prefix+'reserve-mixer.js'),create=Native.createMixer,configs=new WeakMap();
    Native.createMixer=function(abc,getConfig,...args){const buffer=create.call(this,abc,getConfig,...args);configs.set(buffer,getConfig);return buffer;};
    const Floating=$tw.modules.execute(prefix+'floating-mixer.js'),mount=Floating.mount;
    Floating.mount=function(options){const mixer=mount.call(this,options);if(host.contains(options.host))mixer.element.id='projector-live-mixer';return mixer;};
    const player=$tw.modules.execute(prefix+'minimal-player.js').mount(host,{
      ABC,source,fields,wiki:$tw.wiki,follow:true,followChordsOnly:true,mixerButton:true,mixerTitle:title,audio:true,floatingMixer:()=>false
    });
    window.__liveProjector={player,title,fields,host,style,buffer:null,
      config(){return configs.get(player.controller.midiBuffer)?.();},
      destroy(){player.destroy();host.remove();style.remove();Native.createMixer=create;}};
    player.openMixer();Floating.mount=mount;
  });
  const liveMixer=live.locator('#projector-live-mixer');

  await check('native three-state audio uses one running buffer and retains 6/8 position, pause and tempo',async()=>{
    const play=liveMixer.locator('.huwabc-mini-mixer-play'),sound=liveMixer.locator('.huwabc-transport-sound');
    await play.click();
    await live.waitForFunction(()=>window.__liveProjector.player.controller.isStarted&&window.__liveProjector.player.controller.percent>.001,{timeout:30000});
    await live.evaluate(()=>{const t=window.__liveProjector;t.buffer=t.player.controller.midiBuffer;t.lastPercent=t.player.controller.percent;});
    for(const label of ['Lyd fra','Metronom','Lyd til']){
      await sound.click();
      assert.equal(await liveMixer.locator('.huwabc-transport-sound-label').textContent(),label);
      const state=await live.evaluate(()=>{
        const t=window.__liveProjector,c=t.player.controller,result={running:c.isStarted,sameBuffer:c.midiBuffer===t.buffer,previous:t.lastPercent,percent:c.percent,config:t.config()};t.lastPercent=c.percent;return result;
      });
      assert.equal(state.running,true);assert.equal(state.sameBuffer,true,'Audio mode must not replace/restart the running buffer');
      assert(state.percent>=state.previous-.0001,'Audio mode moved playback backwards');
      if(label==='Lyd fra')assert.equal(state.config.melodyVolume,0);
      if(label==='Metronom'){assert.equal(state.config.melodyVolume,0);assert.equal(state.config.metronome,true);assert(state.config.metronomeVolume>0);}
    }
    const beats=liveMixer.locator('.huwabc-transport-beats');
    assert.equal(await beats.getAttribute('data-meter'),'6/8');
    assert.equal(await beats.getAttribute('data-beats'),'2');
    assert.equal(await beats.getAttribute('data-subdivisions'),'3+3');
    assert.equal(await beats.locator('.huwabc-transport-beat-cell').count(),6);
    const active=await beats.getAttribute('data-active');
    await live.waitForFunction(initial=>document.querySelector('#projector-live-mixer .huwabc-transport-beats')?.dataset.active!==initial,active,{timeout:3000});
    await play.click();await live.waitForFunction(()=>!window.__liveProjector.player.controller.isStarted);
    const paused=await live.evaluate(()=>({position:window.__liveProjector.player.controller.percent,beat:document.querySelector('#projector-live-mixer .huwabc-transport-beats')?.dataset.active}));
    await live.waitForTimeout(220);
    assert.equal(await live.evaluate(()=>window.__liveProjector.player.controller.percent),paused.position);
    const seek=liveMixer.locator('.huwabc-transport-seek');
    await seek.evaluate(n=>{n.value='5000';n.dispatchEvent(new Event('input',{bubbles:true}));n.dispatchEvent(new Event('change',{bubbles:true}));});
    assert.equal(await live.evaluate(()=>window.__liveProjector.player.controller.isStarted),false);
    const position=await live.evaluate(()=>window.__liveProjector.player.controller.percent);
    await liveMixer.locator('.huwabc-transport-bpm').fill('60');await liveMixer.locator('.huwabc-transport-bpm').press('Enter');
    await live.waitForFunction(()=>{const c=window.__liveProjector.player.controller;return c.currentTempo===60&&!c.isLoading;});
    const after=await live.evaluate(()=>({playing:window.__liveProjector.player.controller.isStarted,position:window.__liveProjector.player.controller.percent,
      sameFields:JSON.stringify($tw.wiki.getTiddler(window.__liveProjector.title).getFieldStrings())===JSON.stringify(window.__liveProjector.fields)}));
    assert.equal(after.playing,false);assert(Math.abs(after.position-position)<.001);assert.equal(after.sameFields,true);
  });

  await check('a real verse fits preview and output while source, window and pause controls stay visible in a short dock',async()=>{
    await liveMixer.getByRole('tab',{name:/Projektor|Projector/i}).click();
    assert.equal(await liveMixer.evaluate(n=>n.classList.contains('huwabc-mini-mixer--floating')),false,'This gate must exercise the docked layout');
    const layout=await liveMixer.evaluate(panel=>{
      const box=panel.getBoundingClientRect();return {height:box.height,top:box.top,bottom:box.bottom,
        controls:['show','source','pause'].map(action=>{const n=panel.querySelector('[data-projector-action="'+action+'"]'),r=n.getBoundingClientRect();return {action,top:r.top,bottom:r.bottom,width:r.width};}),viewport:innerHeight};
    });
    assert(layout.height>=500&&layout.height<=650,'Expected about 550–650 px of mixer space: '+JSON.stringify(layout));
    for(const control of layout.controls){assert(control.width>0);assert(control.top>=layout.top-1&&control.bottom<=Math.min(layout.bottom,layout.viewport)+1,'Hidden projector control: '+JSON.stringify(control));}
    const previewSpace=await liveMixer.evaluate(panel=>{
      const preview=panel.querySelector('.huwabc-projector-preview-current'),toolbar=panel.querySelector('.huwabc-projector-toolbar');
      let scroll=preview.parentElement;
      while(scroll&&scroll!==panel&&!/(auto|scroll)/.test(getComputedStyle(scroll).overflowY))scroll=scroll.parentElement;
      return {viewport:scroll?.clientHeight||0,toolbar:toolbar.getBoundingClientRect().height,preview:preview.getBoundingClientRect().height};
    });
    assert(previewSpace.viewport-previewSpace.toolbar>=previewSpace.preview-1,'Sticky controls leave no position where the full preview can be seen: '+JSON.stringify(previewSpace));
    const initialPreview=await liveMixer.evaluate(panel=>{const p=panel.querySelector('.huwabc-projector-preview-current').getBoundingClientRect(),t=panel.querySelector('.huwabc-projector-toolbar').getBoundingClientRect(),b=panel.getBoundingClientRect();return {top:p.top,bottom:p.bottom,toolbarBottom:t.bottom,panelBottom:Math.min(b.bottom,innerHeight)};});
    assert(initialPreview.top>=initialPreview.toolbarBottom-1&&initialPreview.bottom<=initialPreview.panelBottom+1,'The initial projector view must show the whole preview without scrolling: '+JSON.stringify(initialPreview));
    const choices=await action(liveMixer,'select').locator('option').evaluateAll(nodes=>nodes.map(n=>({value:n.value,text:n.textContent})));
    const verse=choices.filter(x=>/\bVers 1\b/i.test(x.text));
    assert.equal(verse.length,1,'One performed verse must not be split into one slide per chart row');
    await action(liveMixer,'select').selectOption(verse[0].value);
    [popup]=await Promise.all([live.waitForEvent('popup'),action(liveMixer,'show').click()]);
    await popup.waitForSelector('.huwabc-projector-line');
    await popup.setViewportSize({width:1280,height:720});
    async function fit(target,selector){return target.locator(selector).evaluate(host=>{
      const content=host.querySelector('.huwabc-projector-slide-content'),r=content.getBoundingClientRect();
      const lines=Array.from(host.querySelectorAll('.huwabc-projector-line')).map(n=>{const b=n.getBoundingClientRect(),style=getComputedStyle(n);return {top:b.top,bottom:b.bottom,left:b.left,right:b.right,scrollWidth:n.scrollWidth,clientWidth:n.clientWidth,rows:Math.round(b.height/parseFloat(style.lineHeight))};});
      return {bounds:{top:r.top,bottom:r.bottom,left:r.left,right:r.right},lines,active:host.querySelectorAll('.huwabc-projector-line.is-active').length};
    });}
    const geometries=[await fit(liveMixer,'.huwabc-projector-preview-current'),await fit(popup,'.huwabc-projector-output')];
    for(const geometry of geometries){
      assert(geometry.lines.length>=4,'A complete verse should contain its full set of lyric lines');
      for(const line of geometry.lines){assert(line.top>=geometry.bounds.top-1&&line.bottom<=geometry.bounds.bottom+1,'Verse overflows vertically');assert(line.left>=geometry.bounds.left-1&&line.right<=geometry.bounds.right+1&&line.scrollWidth<=line.clientWidth+1,'Verse overflows horizontally');}
    }
    assert.deepEqual(geometries[0].lines.map(n=>n.rows),geometries[1].lines.map(n=>n.rows),'Preview and projector must wrap each lyric line identically');
    const cueData=await live.evaluate(verseIndex=>{
      const state=JSON.parse($tw.wiki.getTiddlerText('$:/temp/huwabc/projector'));
      return {index:Number(verseIndex),cues:state.slides[Number(verseIndex)].lineCues,duration:window.__liveProjector.player.controller.timer.lastMoment};
    },verse[0].value);
    assert(cueData.cues.length>=4,'A verse needs real per-line anchors to claim line following');
    async function seekCue(ms){await liveMixer.locator('.huwabc-transport-seek').evaluate((n,value)=>{n.value=String(value);n.dispatchEvent(new Event('input',{bubbles:true}));n.dispatchEvent(new Event('change',{bubbles:true}));},(ms+50)/cueData.duration*10000);}
    await seekCue(cueData.cues[0].startMilliseconds);await action(liveMixer,'follow').click();
    await live.waitForFunction(index=>{const s=JSON.parse($tw.wiki.getTiddlerText('$:/temp/huwabc/projector'));return s.index===index&&s.activeLine===0;},cueData.index);
    await seekCue(cueData.cues[1].startMilliseconds);
    await live.waitForFunction(index=>{const s=JSON.parse($tw.wiki.getTiddlerText('$:/temp/huwabc/projector'));return s.index===index&&s.activeLine===1;},cueData.index);
    await popup.waitForFunction(()=>Array.from(document.querySelectorAll('.huwabc-projector-line')).findIndex(n=>n.classList.contains('is-active'))===1);
    if(process.env.PROJECTOR_SCREENSHOT_DIR){
      await fs.mkdir(process.env.PROJECTOR_SCREENSHOT_DIR,{recursive:true});
      await liveMixer.screenshot({path:path.join(process.env.PROJECTOR_SCREENSHOT_DIR,'projector-real-song-docked-initial.png')});
    }
    const visiblePreview=await liveMixer.evaluate(async panel=>{
      const preview=panel.querySelector('.huwabc-projector-preview-current'),toolbar=panel.querySelector('.huwabc-projector-toolbar');
      let scroll=preview.parentElement;
      while(scroll&&scroll!==panel&&!/(auto|scroll)/.test(getComputedStyle(scroll).overflowY))scroll=scroll.parentElement;
      for(let i=0;i<2;i++){scroll.scrollTop+=preview.getBoundingClientRect().top-toolbar.getBoundingClientRect().bottom-6;await new Promise(requestAnimationFrame);}
      const p=preview.getBoundingClientRect(),t=toolbar.getBoundingClientRect(),s=scroll.getBoundingClientRect(),box=panel.getBoundingClientRect();
      return {top:p.top,bottom:p.bottom,toolbarBottom:t.bottom,availableBottom:Math.min(s.bottom,box.bottom,innerHeight)};
    });
    assert(visiblePreview.top>=visiblePreview.toolbarBottom-1&&visiblePreview.bottom<=visiblePreview.availableBottom+1,'The full preview must be reachable while controls remain sticky: '+JSON.stringify(visiblePreview));
    if(process.env.PROJECTOR_SCREENSHOT_DIR){
      await fs.mkdir(process.env.PROJECTOR_SCREENSHOT_DIR,{recursive:true});
      await liveMixer.screenshot({path:path.join(process.env.PROJECTOR_SCREENSHOT_DIR,'projector-real-song-docked.png')});
      await popup.screenshot({path:path.join(process.env.PROJECTOR_SCREENSHOT_DIR,'projector-real-verse-popup.png')});
    }
    await closePopup(popup);
  });
  await live.evaluate(()=>window.__liveProjector.destroy());await live.close();

  await check('native TiddlyWiki save and reload retain every original tiddler and exclude projector state',async()=>{
    const records=html=>[...html.matchAll(/<script\b[^>]*class="tiddlywiki-tiddler-store"[^>]*>([\s\S]*?)<\/script>/g)].flatMap(m=>JSON.parse(m[1]));
    const originals=records(await fs.readFile(wikiFile,'utf8')),titles=originals.map(r=>r.title).sort();
    const clean=await context.newPage();
    await clean.goto(pathToFileURL(wikiFile).href,{waitUntil:'domcontentloaded'});
    await clean.waitForFunction(()=>window.$tw?.wiki&&window.$tw?.saverHandler,{timeout:30000});
    const before=await clean.evaluate(titles=>Object.fromEntries(titles.map(title=>[title,$tw.wiki.getTiddler(title)?.getFieldStrings()])),titles);
    // Core creates this runtime record when HTTP support starts. Public builds
    // may not contain it yet; the Drive wiki already does. Observe it before
    // adding projector state, and permit only this known startup addition.
    const startupHttp=await clean.evaluate(()=>!!$tw.wiki.getTiddler('$:/state/http-requests'));
    const savedTitles=titles.concat(startupHttp&&!titles.includes('$:/state/http-requests')?['$:/state/http-requests']:[]).sort();
    await clean.evaluate(()=>{
      const stateTitle=$tw.modules.execute('$:/plugins/huwiki/abc/projector.js').STATE_TITLE;
      $tw.wiki.addTiddler(new $tw.Tiddler({title:stateTitle,type:'application/json',text:JSON.stringify({version:1,owner:'test-owner',title:'Projector test transient output marker',slides:[],index:0,mode:'manual',blank:true})}));
    });
    await clean.waitForFunction(()=>$tw.wiki.getSizeOfTiddlerEventQueue()===0);
    // Retain the native save/serialization pipeline, replacing only its final
    // storage endpoint. This gate must never call a Drive or network saver.
    const saved=await clean.evaluate(()=>{
      let html;
      $tw.saverHandler.savers=[{info:{name:'projector-test-capture',priority:10000,capabilities:['save']},save(text,method,done){html=text;done(null);return true;}}];
      const accepted=$tw.saverHandler.saveWiki({method:'save'});
      if(!accepted||!html)throw new Error('Native save did not produce HTML');
      return html;
    });
    const savedRecords=records(saved);
    assert.deepEqual(savedRecords.map(r=>r.title).sort(),savedTitles,'Native save lost original tiddlers or added unexpected records');
    assert.equal(savedRecords.some(r=>r.title.startsWith('$:/temp/huwabc/projector')),false);
    assert.equal(saved.includes('Projector test transient output marker'),false);
    const directory=await fs.mkdtemp(path.join(os.tmpdir(),'musik-projector-save-'));
    try{
      const savedFile=path.join(directory,'roundtrip.html');await fs.writeFile(savedFile,saved);
      await clean.goto(pathToFileURL(savedFile).href,{waitUntil:'domcontentloaded'});
      await clean.waitForFunction(()=>window.$tw?.wiki&&window.$tw?.rootWidget,{timeout:30000});
      const after=await clean.evaluate(titles=>({fields:Object.fromEntries(titles.map(title=>[title,$tw.wiki.getTiddler(title)?.getFieldStrings()])),state:$tw.wiki.getTiddler('$:/temp/huwabc/projector')?.fields||null}),titles);
      assert.deepEqual(after.fields,before,'Reload changed original tiddler fields');assert.equal(after.state,null);
      console.log(`  Preserved ${titles.length} original tiddlers through native save/reload.`);
    }finally{await clean.close();await fs.rm(directory,{recursive:true,force:true});}
  });
  assert.deepEqual(errors.filter(x=>!/AudioContext|soundfont/i.test(x)),[],'Page JavaScript errors');
  console.log(`${checks} projector browser checks passed with real TiddlyWiki popup and refresh.`);
}finally{await browser.close();}
