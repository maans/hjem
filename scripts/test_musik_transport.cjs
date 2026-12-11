/* Integration checks for the shared minimixer transport. Sound preparation is
   stubbed; rendering, written/performed cues and UI code use installed modules. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require(process.env.JSDOM_MODULE || 'jsdom');
const repo = path.resolve(__dirname, '..');
const sourceDir = path.join(repo, 'wiki/musik/source');
const html = fs.readFileSync(path.join(repo, 'wiki/musik/index.html'), 'utf8');
const stored = [...html.matchAll(/<script\b[^>]*class="tiddlywiki-tiddler-store"[^>]*>([\s\S]*?)<\/script>/g)].flatMap(match => JSON.parse(match[1]));
const modules = new Map(stored.map(item => [item.title, item]));
for (const item of stored) if (item['plugin-type'] && item.type === 'application/json') {
  for (const [title, shadow] of Object.entries(JSON.parse(item.text).tiddlers || {})) if (!modules.has(title)) modules.set(title, shadow);
}
const prefix = '$:/plugins/huwiki/abc/';
const local = new Map([
  ['chord-overview.js', 'chord-lyrics-above.js'], ['transport-controls.js', 'transport-controls.js'],
  ['transport-follow.js', 'transport-follow.js'], ['performance-timeline.js', 'performance-timeline.js'],
  ['song-views.js', 'song-views.js'], ['metronome.js', 'metronome.js'], ['projector.js', 'projector.js'], ['projector-sources.js', 'projector-sources.js'],
  ['minimal-player.js', 'minimal-player.js'], ['floating-mixer.js', 'floating-mixer.js']
].map(([title, file]) => [prefix + title, path.join(sourceDir, file)]));
function environment(options = {}) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><main id="host"></main></body></html>', {
    pretendToBeVisual: true, runScripts: 'outside-only', url: 'https://example.invalid/wiki/'
  });
  const win = dom.window, doc = win.document, host = doc.getElementById('host'), cache = new Map();
  const stubs = Object.assign({}, options.stubs), timers = new Map();
  let now = 0, serial = 0;
  Object.defineProperty(win.performance, 'now', { value: () => now });
  win.setTimeout = (fn, delay) => { timers.set(++serial, { fn, at: now + Number(delay || 0) }); return serial; };
  win.clearTimeout = id => timers.delete(id);
  win.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 20, height: 10 });
  function advance(ms) {
    const end = now + ms;
    for (let guard = 0; guard < 1000; guard++) {
      const next = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      now = next[1].at; timers.delete(next[0]); next[1].fn();
    }
    now = end;
  }
  const wiki = {
    getTiddlerText: (title, fallback) => title === '$:/language' ? 'da' : fallback,
    getTiddler: title => modules.has(title) ? { fields: modules.get(title) } : undefined,
    addEventListener() {}, removeEventListener() {}, filterTiddlers() { return []; }
  };
  function load(title) {
    if (Object.hasOwn(stubs, title)) return stubs[title];
    if (cache.has(title)) return cache.get(title);
    const file = local.get(title), record = modules.get(title);
    assert(file && fs.existsSync(file) || record, 'Missing module ' + title);
    const code = file && fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : record.text;
    const module = { exports: {} }; cache.set(title, module.exports);
    vm.runInNewContext(code, {
      exports: module.exports, module, require: load, window: win, document: doc, console,
      $tw: { wiki, Tiddler:function(...records){this.fields=Object.assign({},...records.filter(Boolean).map(record=>record.fields||record));},utils: { parseStringArray: value => String(value || '').split(/\s+/).filter(Boolean) } },
      MutationObserver: win.MutationObserver, requestAnimationFrame: win.requestAnimationFrame.bind(win),
      cancelAnimationFrame: win.cancelAnimationFrame.bind(win), performance: win.performance,
      NodeFilter: win.NodeFilter, navigator: win.navigator,
      setTimeout: win.setTimeout, clearTimeout: win.clearTimeout, ResizeObserver: undefined
    }, { filename: title });
    cache.set(title, module.exports); return module.exports;
  }
  function abc() { if (!win.ABCJS) win.eval(modules.get(prefix + 'vendor/abcjs.js').text); return win.ABCJS; }
  return { dom, win, doc, host, wiki, stubs, timers, advance, load, abc, close: () => win.close() };
}
function controlsEnvironment() {
  const e = environment(), calls = { tempo: [], seek: [], follow: [], mute: [] };
  const closeEnvironment = e.close;
  let state = { available: true, bpm: 90, pulse: '♩.', position: 10000, duration: 120000, canFollow: true, following: true, muted: false, label: 'Vers 1 · Takt 4' };
  const controls = e.load(prefix + 'transport-controls.js').mount(e.host, {
    language: 'da', getState: () => state,
    onTempo: value => { calls.tempo.push(value); state = Object.assign({}, state, { bpm: value }); },
    onSeek: value => { calls.seek.push(value); state = Object.assign({}, state, { position: value }); },
    onFollow: value => { calls.follow.push(value); state = Object.assign({}, state, { following: value }); },
    onMute: value => { calls.mute.push(value); state = Object.assign({}, state, { muted: value }); }
  });
  return Object.assign(e, { controls, calls, state: () => state,
    setState: next => { state = Object.assign({}, state, next); controls.update(); },
    find: suffix => controls.element.querySelector('.huwabc-transport-' + suffix),
    close: () => { controls.destroy(); closeEnvironment(); } });
}
function prepare(e, source, config = {}, bpm) {
  const ABC = e.abc(), paper = e.doc.createElement('div'); e.host.appendChild(paper);
  const tune = ABC.renderAbc(paper, source, { add_classes: true })[0];
  const plan = e.load(prefix + 'repeat-plan.js').build(ABC, source, config.repeatCounts);
  e.load(prefix + 'repeat-playback.js').install(tune, plan);
  tune.setUpAudio({ chordsOff: true }); tune.setTiming(bpm || tune.getBpm(), 0);
  return { ABC, tune, model: e.load(prefix + 'performance-timeline.js').build(ABC, source, tune, config) };
}
function mixerEnvironment(legacy = false) {
  const e = environment(), source = 'X:1\nM:4/4\nL:1/4\nQ:1/4=120\nK:C\nP:Vers\n|:"C"C4 | "G"G4 :|\nP:Omkvæd\n"F"F4 |]';
  const prepared = prepare(e, source), calls = { seek: [] };
  const config = e.load(prefix + 'accompaniment.js').clean({});
  let state = { available: true, bpm: 120, position: 0, duration: prepared.model.duration, canFollow: true, following: true, label: 'Vers · Takt 1' };
  const options = { ABC: prepared.ABC, source, host: e.host, title: 'Unit song', wiki: e.wiki, initialFloating: true,
    getConfig: () => config, getPreparing: () => false, getPlaying: () => false };
  if (!legacy) Object.assign(options, { getPerformanceTimeline: () => prepared.model, getTransportState: () => state,
    onSeek: ms => { calls.seek.push(ms); state = Object.assign({}, state, { position: ms }); }, onTempo() {}, onMute() {}, onFollow() {} });
  const mixer = e.load(prefix + 'floating-mixer.js').mount(options), closeEnvironment = e.close;
  return Object.assign(e, { mixer, calls, prepared, state: () => state,
    setPosition: value => { state = Object.assign({}, state, { position: value }); mixer.updateTransport(); },
    close: () => { mixer.destroy(); closeEnvironment(); } });
}
function playerEnvironment(extraFields = {}, assets = {}) {
  const e = environment(), closeEnvironment = e.close;
  e.win.requestAnimationFrame = fn => e.win.setTimeout(() => fn(e.win.performance.now()), 16);
  e.win.cancelAnimationFrame = e.win.clearTimeout;
  class AudioContext {
    constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; this.sampleRate = 44100; }
    resume() { this.state = 'running'; return Promise.resolve(); }
  }
  e.win.AudioContext = AudioContext;
  const buffers = [], held = [], calls = { starts: 0, pauses: 0, seeks: [], configs: [] };
  let holdNext = false;
  e.stubs[prefix + 'reserve-mixer.js'] = {
    stopAuditions() {}, createMixer(ABC, getConfig) {
      const buffer = {
        duration: 0, pausedTimeSec: 0,
        init(options) { const tune = options.visualObj, qpm = tune.getBeatsPerMeasure() * 60000 / options.millisecondsPerMeasure;
          tune.setTiming(qpm, 0); this.duration = tune.noteTimings.at(-1).milliseconds / 1000; return Promise.resolve({ status: 'test-buffer' }); },
        prime() { if (holdNext) { holdNext = false; return new Promise(resolve => held.push(resolve)); } return Promise.resolve(); },
        start() { calls.starts++; }, pause() { calls.pauses++; }, stop() {}, cancel() {}, release() {},
        seek(value, units) { calls.seeks.push({ value, units }); },
        setVolumes() { calls.configs.push(getConfig()); }, getState() { return { phase: 'ready', engine: 'test' }; }
      };
      buffers.push(buffer); return buffer;
    }
  };
  const ABC = e.abc(), source = extraFields['abc-source']||fs.readFileSync(path.join(sourceDir, 'happy-xmas-c.abc'), 'utf8');
  const fields = Object.assign({ title: 'Unit song', 'abc-source': source, 'abc-chords-overview': 'yes', 'abc-chord-lyrics': 'chords-above', 'abc-bars-per-line': '4' }, extraFields);
  const readTiddler = e.wiki.getTiddler;
  assets[fields.title]=fields;
  e.wiki.getTiddler = title => assets[title] ? {fields: Object.assign({title}, assets[title])} : readTiddler(title);
  const listeners=new Set();e.wiki.addEventListener=(_event,handler)=>listeners.add(handler);e.wiki.removeEventListener=(_event,handler)=>listeners.delete(handler);
  e.wiki.addTiddler=record=>{assets[record.fields.title]=record.fields;Promise.resolve().then(()=>listeners.forEach(handler=>handler({[record.fields.title]:{modified:true}})));};
  e.wiki.allTitles=()=>Object.keys(assets);
  const player = e.load(prefix + 'minimal-player.js').mount(e.host, {
    ABC, source, fields, wiki: e.wiki, follow: true, followChordsOnly: true, mixerButton: true,
    mixerTitle: 'Unit song', floatingMixer: () => true, audio: true
  });
  player.openMixer();
  async function settle(steps = 15) { for (let i = 0; i < steps; i++) { await Promise.resolve(); e.advance(20); } }
  return Object.assign(e, { player, calls, buffers, held, settle, source, fields,
    holdNext: () => { holdNext = true; }, release: () => { assert(held.length, 'Expected a held sound preparation'); held.shift()(); },
    find: suffix => e.doc.querySelector('.huwabc-transport-' + suffix),
    close: () => { player.destroy(); closeEnvironment(); } });
}
let checks = 0;
async function check(name, run) { await run(); checks++; console.log('PASS:', name); }
async function main() {
  await check('tempo input, wheel and drag share one debounced numeric tempo without seeking', () => {
    const e = controlsEnvironment(), wheel = e.find('tempo-wheel');
    wheel.value = '105'; wheel.dispatchEvent(new e.win.Event('input', { bubbles: true }));
    e.advance(120); wheel.value = '110'; wheel.dispatchEvent(new e.win.Event('input', { bubbles: true }));
    e.controls.update(); assert.equal(wheel.value, '110'); e.advance(219); assert.deepEqual(e.calls.tempo, []);
    e.advance(1); assert.deepEqual(e.calls.tempo, [110]);
    const event = new e.win.WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -2, shiftKey: true });
    wheel.dispatchEvent(event); assert.equal(event.defaultPrevented, true); e.advance(220);
    assert.deepEqual(e.calls.tempo, [110, 115]);
    const bpm = e.find('bpm'); bpm.value = '82'; bpm.dispatchEvent(new e.win.Event('change', { bubbles: true }));
    assert.deepEqual(e.calls.tempo, [110, 115, 82]); assert.deepEqual(e.calls.seek, []); assert.equal(e.state().position, 10000);
    e.close();
  });
  await check('tap tempo uses measured intervals and resets after a gap', () => {
    const e = controlsEnvironment(), tap = e.find('tap');
    tap.click(); assert.deepEqual(e.calls.tempo, []); e.advance(500); tap.click(); e.advance(220);
    assert.deepEqual(e.calls.tempo, [120]); e.advance(4000); tap.click(); e.advance(220);
    assert.deepEqual(e.calls.tempo, [120]); e.advance(780); tap.click(); e.advance(220);
    assert.deepEqual(e.calls.tempo, [120, 60]); e.close();
  });
  await check('timeline preview does not seek until committed and uses exact displayed duration', () => {
    const e = controlsEnvironment(), seek = e.find('seek');
    seek.value = '7500'; seek.dispatchEvent(new e.win.Event('input', { bubbles: true }));
    assert.deepEqual(e.calls.seek, []); assert.match(e.find('time').textContent, /^1:30 \/ 2:00$/);
    e.setState({ position: 11000 }); assert.equal(seek.value, '7500');
    seek.dispatchEvent(new e.win.Event('change', { bubbles: true })); assert.deepEqual(e.calls.seek, [90000]);
    assert.equal(seek.value, '7500'); e.find('start').click(); assert.deepEqual(e.calls.seek, [90000, 0]); e.close();
  });
  await check('mute and follow change their own controls without restarting or seeking', () => {
    const e = controlsEnvironment(); e.find('sound').click(); e.find('follow').click();
    assert.deepEqual(e.calls.mute, [true]); assert.deepEqual(e.calls.follow, [false]);
    assert.equal(e.find('sound').textContent, 'Lyd fra'); assert.equal(e.find('follow').textContent, 'Følg igen');
    e.find('follow').click(); assert.deepEqual(e.calls.follow, [false, true]);
    assert.equal(e.find('follow').getAttribute('aria-pressed'), 'true'); assert.deepEqual(e.calls.seek, []); e.close();
  });
  await check('media tabs disable ABC transport and cancel pending tempo; old media playback remains separate', () => {
    const e = controlsEnvironment(), wheel = e.find('tempo-wheel');
    wheel.value = '160'; wheel.dispatchEvent(new e.win.Event('input', { bubbles: true }));
    e.controls.setMediaActive(true); e.advance(1000);
    assert.deepEqual(e.calls.tempo, []); assert(e.find('seek').disabled); assert(e.find('tap').disabled);
    e.find('tap').click(); e.find('start').click(); e.find('sound').click();
    assert.deepEqual(e.calls.seek, []); assert.deepEqual(e.calls.mute, []);
    e.controls.setMediaActive(false); assert(!e.find('seek').disabled); assert(!e.find('tap').disabled); e.close();
  });
  await check('destroy cancels deferred tempo and removes transport from the panel', () => {
    const e = controlsEnvironment(); e.find('faster').click(); e.controls.destroy(); e.advance(1000);
    assert.deepEqual(e.calls.tempo, []); assert.equal(e.host.querySelector('.huwabc-transport'), null); e.close();
  });
  await check('floating mixer stays fixed over a scrolling song and transport stays outside scrolling tabs', () => {
    const e = mixerEnvironment(), panel = e.mixer.element;
    e.mixer.show({ floating: true });
    assert.equal(panel.style.position, 'fixed'); assert.equal(panel.parentElement, e.doc.body);
    const top = panel.style.top, left = panel.style.left;
    e.doc.documentElement.scrollTop = 500; e.win.dispatchEvent(new e.win.Event('scroll'));
    assert.equal(panel.style.top, top); assert.equal(panel.style.left, left); assert(e.mixer.isFloating());
    const transport = panel.querySelector('.huwabc-transport'), content = panel.querySelector('.huwabc-mini-mixer-content');
    assert.equal(transport.parentElement, panel); assert(!content.contains(transport));
    e.mixer.collapse(true); assert(content.hidden); assert(!transport.hidden); assert(transport.querySelector('.huwabc-transport-seek'));
    e.mixer.collapse(false); assert(!content.hidden); e.close();
  });
  await check('performed chord rows and section headings seek distinct repeat visits', () => {
    const e = mixerEnvironment(); e.mixer.selectTab('chords');
    const rows = e.mixer.element.querySelectorAll('.huwabc-mini-mixer-chordbar');
    assert.equal(rows.length, 5);
    const repeat = e.mixer.element.querySelector('.huwabc-mini-mixer-chordbar[data-bar="1"][data-occurrence="2"]');
    assert(repeat); repeat.querySelector('button').click(); assert.equal(e.calls.seek.at(-1), 4000);
    const headings = [...e.mixer.element.querySelectorAll('.huwabc-mini-mixer-section')];
    assert.deepEqual(headings.map(node => node.textContent), ['Vers', 'Vers · 2. gang', 'Omkvæd']);
    headings[1].click(); assert.equal(e.calls.seek.at(-1), 4000);
    e.setPosition(4500); assert.equal(repeat.getAttribute('aria-current'), 'true');
    assert.equal(rows[0].getAttribute('aria-current'), null); e.close();
  });
  await check('legacy minimixer clients mount without transport callbacks; media tab controls remain usable', () => {
    const legacy = mixerEnvironment(true); assert.equal(legacy.mixer.element.querySelector('.huwabc-transport'), null);
    assert.equal(legacy.mixer.element.querySelectorAll('.huwabc-mini-mixer-chordbar').length, 3);
    legacy.mixer.selectTab('youtube'); assert.equal(legacy.mixer.element.querySelector('.huwabc-mini-mixer-youtube').hidden, false); legacy.close();
    const e = mixerEnvironment(); e.mixer.selectTab('youtube');
    assert(e.mixer.element.querySelector('.huwabc-transport-seek').disabled);
    e.mixer.selectTab('chords'); assert(!e.mixer.element.querySelector('.huwabc-transport-seek').disabled); e.close();
  });
  await check('minimal player mounts real Happy Xmas with shared transport and without the old independent toolbar', async () => {
    const e = playerEnvironment(); await e.settle();
    assert(e.player.visual, e.doc.querySelector('.huwabc-minimal-status')?.textContent);
    assert(e.player.controller, e.doc.querySelector('.huwabc-minimal-status')?.textContent);
    assert(e.find('seek')); assert(e.doc.querySelector('.huwabc-annotation-song'));
    assert.equal(e.doc.querySelector('.huwabc-autoscroll'), null);
    assert.equal(e.doc.querySelectorAll('.huwabc-mini-mixer-chordbar').length, 88);
    e.close();
  });
  await check('an unprepared repeat cue survives native audio preparation and paused seeks never start sound', async () => {
    const e = playerEnvironment(); await e.settle();
    const repeat = e.doc.querySelector('.huwabc-mini-mixer-chordbar[data-bar="73"][data-occurrence="2"]');
    repeat.querySelector('button').click();
    assert.equal(e.calls.starts, 0); assert.equal(e.player.controller.isStarted, false);
    assert(e.player.controller.percent > .90, 'Cue must retain the second ending visit');
    const play = e.player.controller.play(); await e.settle(30); await play;
    assert.equal(e.player.controller.isStarted, true); assert.equal(e.calls.starts, 1);
    assert(e.player.controller.percent > .90, 'Preparation must not reset the chosen repeat cue');
    e.player.controller.pause(); const starts = e.calls.starts;
    const bar25 = e.doc.querySelector('.huwabc-mini-mixer-chordbar[data-bar="25"][data-occurrence="1"]');
    bar25.querySelector('button').click(); await e.settle(10);
    assert.equal(e.player.controller.isStarted, false); assert.equal(e.calls.starts, starts);
    assert(Math.abs(e.player.controller.percent - 24 / 88) < .001);
    const position = e.player.controller.percent; e.advance(2000); assert.equal(e.player.controller.percent, position); e.close();
  });
  await check('rapid tempo changes serialize native preparation and preserve playing position', async () => {
    const e = playerEnvironment(); await e.settle();
    const play = e.player.controller.play(); await e.settle(30); await play;
    const bar25 = e.doc.querySelector('.huwabc-mini-mixer-chordbar[data-bar="25"][data-occurrence="1"]');
    bar25.querySelector('button').click(); const position = e.player.controller.percent;
    e.holdNext(); e.find('bpm').value = '150'; e.find('bpm').dispatchEvent(new e.win.Event('change', { bubbles: true }));
    await e.settle(20); assert.equal(e.held.length, 1); assert.equal(e.player.controller.isLoading, true);
    const pendingBuffers = e.buffers.length;
    e.find('bpm').value = '160'; e.find('bpm').dispatchEvent(new e.win.Event('change', { bubbles: true }));
    await e.settle(20); assert.equal(e.buffers.length, pendingBuffers, 'Second tempo must wait for the pending native preparation');
    e.release(); await e.settle(45);
    assert.equal(e.player.controller.isStarted, true, 'A queued tempo must retain the original running transport');
    assert.equal(Number(e.find('bpm').value), 160);
    assert(e.player.controller.percent >= position && e.player.controller.percent < position + .02, 'Tempo changes must preserve the performed-song fraction');
    e.close();
  });
  await check('sound, silence and metronome share the running timer without restarting', async () => {
    const e = playerEnvironment(); await e.settle();
    const play = e.player.controller.play(); await e.settle(30); await play;
    const starts = e.calls.starts, before = e.player.controller.percent;
    e.find('sound').click(); assert.equal(e.player.controller.isStarted, true); assert.equal(e.calls.starts, starts);
    assert.equal(e.calls.configs.at(-1).melodyVolume, 0); assert.equal(e.calls.configs.at(-1).bassVolume, 0);
    assert.equal(e.calls.configs.at(-1).chordVolume, 0); assert.equal(e.calls.configs.at(-1).drumVolume, 0);
    await e.settle(15); assert(e.player.controller.percent > before);
    e.find('sound').click(); assert.equal(e.find('sound').dataset.audioMode, 'metronome');
    assert.equal(e.calls.configs.at(-1).melodyVolume, 0); assert.equal(e.calls.configs.at(-1).backingModes.metronome, 'solo');
    assert.equal(e.calls.starts, starts); assert.equal(e.player.controller.isStarted, true);
    e.find('sound').click(); assert.equal(e.find('sound').dataset.audioMode, 'sound');
    assert(e.calls.configs.at(-1).melodyVolume > 0); assert.equal(e.calls.starts, starts); e.close();
  });
  await check('seeking during a queued tempo rebuild cancels its pending restart and retains the new paused cue', async () => {
    const e = playerEnvironment(); await e.settle();
    const play = e.player.controller.play(); await e.settle(30); await play;
    e.holdNext(); e.find('bpm').value = '150'; e.find('bpm').dispatchEvent(new e.win.Event('change', { bubbles: true })); await e.settle(20);
    e.find('bpm').value = '160'; e.find('bpm').dispatchEvent(new e.win.Event('change', { bubbles: true })); await e.settle(5);
    const seek = e.find('seek'); seek.value = '5000'; seek.dispatchEvent(new e.win.Event('change', { bubbles: true }));
    const starts = e.calls.starts; e.release(); await e.settle(30);
    assert.equal(e.calls.starts, starts); assert.equal(e.player.controller.isStarted, false);
    assert(Math.abs(Number(e.find('seek').value) - 5000) < 2, 'Cancelled tempo rebuild must not overwrite the new cue');
    e.close();
  });
  await check('editing song form refreshes the performed grid before any new Play gesture', async () => {
    const e = playerEnvironment(); await e.settle();
    const source = 'X:1\nM:4/4\nL:1/4\nQ:1/4=120\nK:C\nP:Nyt vers\n|:"C"C4 | "G"G4 :|';
    e.player.update(Object.assign({}, e.fields, { 'abc-source': source }), source, { score: true, audio: true }); await e.settle(25);
    assert.equal(e.doc.querySelectorAll('.huwabc-mini-mixer-chordbar').length, 4);
    assert.equal(e.doc.querySelector('.huwabc-mini-mixer-timeline-warning'), null);
    assert.equal(e.calls.starts, 0); e.close();
  });
  function visualFixture(defaultView = 'lyrics') {
    const views = [{id:'lyrics',kind:'lyrics',label:'Sangark'},{id:'chords',kind:'chords',label:'Akkordskema'},{id:'pdf',kind:'pdf',label:'PDF',source:'Fixture PDF'}];
    const pixel = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
    return playerEnvironment({'repertoire-song-views':JSON.stringify(views),'repertoire-song-default-view':defaultView}, {
      'Fixture PDF':{type:'application/pdf',text:Buffer.from('%PDF-1.4\n%%EOF\n').toString('base64'),'repertoire-pdf-pages':'[[Fixture page 1]] [[Fixture page 2]]'},
      'Fixture page 1':{type:'image/png',text:pixel},'Fixture page 2':{type:'image/png',text:pixel}
    });
  }
  await check('one song switches between lyrics, chart and PDF without replacing its running metronome transport', async () => {
    const e=visualFixture();await e.settle();
    const originalFields=JSON.stringify(e.fields),controller=e.player.controller;
    assert.deepEqual(Array.from(e.player.songViews(),v=>v.id),['lyrics','chords','pdf']);
    assert.equal(e.player.getSongView(),'lyrics');
    const play=controller.play();await e.settle(30);await play;
    e.find('sound').click();e.find('sound').click();
    const buffer=controller.midiBuffer,starts=e.calls.starts,position=controller.percent;
    assert(e.player.setSongView('pdf'));await e.settle(15);
    assert.equal(e.player.controller,controller);assert.equal(controller.midiBuffer,buffer);assert.equal(e.calls.starts,starts);
    assert.equal(controller.isStarted,true);assert(controller.percent>position);assert.equal(e.find('sound').dataset.audioMode,'metronome');
    assert.equal(e.doc.querySelector('.huwabc-song-pdf-host').hidden,false);
    assert(e.doc.querySelector('.huwabc-minimal-paper').classList.contains('huwabc-song-paper--background'));
    assert(e.find('follow').hidden,'PDF has manual pages, never a hidden text scroller');
    assert.equal(e.player.getPager().info().count,2);e.player.getPager().next();assert.equal(e.player.getPager().info().page,2);
    assert(e.player.setSongView('chords'));assert(e.doc.querySelector('.huwabc-chord-overview--lyrics-above'));
    assert(e.doc.querySelectorAll('.huwabc-lyrics-above-lane').length>0,'Chart keeps lyrics above the bars');
    assert(e.player.setSongView('lyrics'));assert(e.doc.querySelector('.huwabc-annotation-song'));
    assert(e.player.setSongView('pdf'));assert.equal(e.player.getPager().info().page,2,'PDF page survives a visual round trip');
    assert.equal(e.player.controller,controller);assert.equal(controller.midiBuffer,buffer);assert.equal(e.calls.starts,starts);
    assert.equal(JSON.stringify(e.fields),originalFields,'Visual choice does not modify song fields or saved accompaniment');e.close();
  });
  await check('opening directly in PDF still prepares the same ABC clock and allows metronome playback', async () => {
    const e=visualFixture('pdf');await e.settle();
    assert.equal(e.player.getSongView(),'pdf');assert(e.player.visual);assert(e.player.controller);
    e.find('sound').click();e.find('sound').click();assert.equal(e.find('sound').dataset.audioMode,'metronome');
    const controller=e.player.controller,play=controller.play();await e.settle(30);await play;
    assert.equal(controller.isStarted,true);const position=controller.percent;await e.settle(15);assert(controller.percent>position);
    const buffer=controller.midiBuffer;controller.pause();const paused=controller.percent;
    e.player.setSongView('lyrics');e.player.setSongView('pdf');await e.settle(5);
    assert.equal(controller.percent,paused);assert.equal(controller.isStarted,false);assert.equal(controller.midiBuffer,buffer);e.close();
  });
  function arrangementFixture(defaultView='chart') {
    const old='X:1\nT:Original test chart\nM:6/8\nL:1/8\nQ:3/8=50\nK:C\nP:Old form\n"^Old words""C"z6 | "F"z6 | "G"z6 | "C"z6 |]';
    const melody='X:1\nT:Original test melody\nM:12/8\nL:1/8\nQ:3/8=66\nK:C\nP:New form\n"C"C3 E3 G3 c3 | "F"F3 A3 c3 f3 |]\nw: New words follow this mel- o- dy now\n';
    const pixel='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
    const assets={
      'Alternate score':{type:'text/vnd.abc',text:melody,'repertoire-work-title':'Unit song','repertoire-kind':'arrangement','abc-key':'C','abc-playback-transpose':'2','repertoire-capo':'2','abc-accompaniment':JSON.stringify({voiceSettings:{'0':{volume:73}}})},
      'Alternate PDF':{type:'application/pdf',text:Buffer.from('%PDF-1.4\n%%EOF\n').toString('base64'),'repertoire-pdf-pages':'[[Alternate page]]','repertoire-work-title':'Unit song'},
      'Alternate page':{type:'image/png',text:pixel}
    };
    const e=playerEnvironment({'abc-source':old,'abc-key':'C','abc-playback-transpose':'2','repertoire-capo':'2',
      'repertoire-audio-lyrics':'[{"text":"Unrelated recording words","start":0}]',
      'repertoire-song-views':JSON.stringify([{id:'chart',kind:'chords',label:'Chart'},
        {id:'melody',kind:'notation',label:'Melody',abcSource:'Alternate score'},
        {id:'melody-pdf',kind:'pdf',label:'Melody PDF',source:'Alternate PDF',key:'D',abcSource:'Alternate score'},
        {id:'missing',kind:'notation',label:'Missing version',abcSource:'Unavailable score'}]),'repertoire-song-default-view':defaultView},assets);
    return Object.assign(e,{assets,melody});
  }
  await check('changing arrangement stops at its own start and reads its meter, tempo and text while preserving common mix preferences',async()=>{
    const e=arrangementFixture();await e.settle();
    e.player.updateConfig({melodyVolume:61,reverb:23,metronomeVolume:45,voiceSettings:{'0':{volume:31}}});
    const controller=e.player.controller,play=controller.play();await e.settle(30);await play;
    e.find('sound').click();e.find('sound').click();const starts=e.calls.starts;
    e.player.setSongView('melody');await e.settle(30);
    assert.equal(e.player.controller,controller);assert.equal(controller.isStarted,false);assert.equal(controller.percent,0);assert.equal(e.calls.starts,starts);
    assert.equal(e.find('sound').dataset.audioMode,'metronome');assert.equal(Number(e.find('bpm').value),66);
    const active=e.player.getArrangement(),mix=JSON.parse(active.fields['abc-accompaniment']);
    assert.equal(active.sourceTitle,'Alternate score');assert.match(active.source,/M:12\/8/);assert.match(active.source,/w: New words/);
    assert.equal(active.fields['repertoire-audio-lyrics'],undefined);assert.equal(mix.melodyVolume,61);assert.equal(mix.reverb,23);assert.equal(mix.metronomeVolume,45);assert.equal(mix.voiceSettings['0'].volume,73);
    assert.equal(e.doc.querySelector('.huwabc-annotation-song'),null,'The old chart text must be removed');
    assert.match(e.doc.querySelector('.huwabc-song-key-status').textContent,/Greb C · Capo 2 · Klinger D/);e.close();
  });
  await check('a linked melody and PDF preserve the exact running clock and metronome while both use the new source',async()=>{
    const e=arrangementFixture('melody');await e.settle();e.find('sound').click();e.find('sound').click();
    const controller=e.player.controller,play=controller.play();await e.settle(30);await play;
    const buffer=controller.midiBuffer,starts=e.calls.starts,position=controller.percent;
    e.player.setSongView('melody-pdf');await e.settle(10);
    assert.equal(controller.midiBuffer,buffer);assert.equal(controller.isStarted,true);assert(controller.percent>position);assert.equal(e.calls.starts,starts);
    assert.equal(e.player.getArrangement().source,e.melody);assert.equal(e.find('sound').dataset.audioMode,'metronome');
    assert.match(e.doc.querySelector('.huwabc-song-key-status').textContent,/PDF-noder D/);assert.equal(e.player.getPager().info().count,1);
    e.player.setSongView('melody');await e.settle(5);assert.equal(controller.midiBuffer,buffer);assert.equal(controller.isStarted,true);
    e.player.setSongView('chart');await e.settle(20);assert.equal(controller.isStarted,false);assert.equal(controller.percent,0);assert.equal(Number(e.find('bpm').value),50);assert.equal(e.find('sound').dataset.audioMode,'metronome');e.close();
  });
  await check('arrangement selection cancels an in-flight Play and rapid changes never restart the old source',async()=>{
    const e=arrangementFixture();await e.settle();e.holdNext();const play=e.player.controller.play();await e.settle(20);assert.equal(e.held.length,1);
    e.player.setSongView('melody');e.player.setSongView('chart');e.player.setSongView('melody-pdf');
    e.release();await e.settle(40);await play;
    assert.equal(e.calls.starts,0);assert.equal(e.player.controller.isStarted,false);assert.equal(e.player.controller.percent,0);assert.equal(e.player.getSongView(),'melody-pdf');assert.equal(Number(e.find('bpm').value),66);e.close();
  });
  await check('missing linked ABC fails closed on initial load and can recover to a valid paired PDF without autoplay',async()=>{
    const e=arrangementFixture('missing');await e.settle();
    assert.equal(e.player.visual,null);assert.equal(e.player.controller.visualObj,null);assert.equal(e.player.getArrangement().source,'');assert.match(e.doc.querySelector('.huwabc-minimal-status').textContent,/ikke tilgængelig/);
    e.player.setSongView('melody-pdf');await e.settle(25);assert(e.player.visual);assert.equal(e.player.getArrangement().sourceTitle,'Alternate score');assert.equal(e.calls.starts,0);
    const play=e.player.controller.play();await e.settle(25);await play;e.player.setSongView('missing');await e.settle(15);
    assert.equal(e.player.controller.isStarted,false);assert.equal(e.player.controller.visualObj,null);assert.equal(e.player.visual,null);e.close();
  });
  await check('linked arrangement mixer edits persist only on its source and source edits refresh its stopped clock',async()=>{
    const e=arrangementFixture('melody');await e.settle();const before=JSON.stringify(e.assets['Unit song']);
    const reverb=e.doc.querySelector('.huwabc-mini-mixer-reverb input');reverb.value='38';reverb.dispatchEvent(new e.win.Event('change',{bubbles:true}));await e.settle(20);
    assert.equal(JSON.stringify(e.assets['Unit song']),before);assert.equal(JSON.parse(e.assets['Alternate score']['abc-accompaniment']).reverb,38);
    const visual=e.player.visual;
    e.wiki.addTiddler({fields:Object.assign({title:'Alternate score'},e.assets['Alternate score'],{'repertoire-projector-label':'New arrangement slides'})});await e.settle(10);
    assert.equal(e.player.getArrangement().fields['repertoire-projector-label'],'New arrangement slides');assert.equal(e.player.visual,visual,'Metadata refresh must keep the same rendered tune');
    e.wiki.addTiddler({fields:Object.assign({title:'Alternate score'},e.assets['Alternate score'],{text:e.melody.replace('3/8=66','3/8=72')})});await e.settle(25);
    assert.equal(Number(e.find('bpm').value),72);assert.equal(e.player.controller.isStarted,false);assert.equal(e.calls.starts,0);assert.equal(JSON.stringify(e.assets['Unit song']),before);e.close();
  });
  await check('capo playback shifts every pitched track by two semitones, preserves drums and supports the drone', () => {
    const e=environment(),ABC=e.abc(),Views=e.load(prefix+'song-views.js');
    const source='X:1\nM:4/4\nL:1/4\nQ:1/4=120\nK:C\n"C"C4 | "G"G4 |]';
    const paper=e.doc.createElement('div');e.host.appendChild(paper);
    const tune=ABC.renderAbc(paper,source,{add_classes:true})[0];
    e.load(prefix+'accompaniment.js').prepare(ABC,tune,source,{enabled:true,style:'auto',metronome:true},true,{});
    const base=tune.setUpAudio({}),fields={'abc-key':'C','abc-playback-transpose':'2','repertoire-capo':'2'};
    Views.soundingAudio(tune,fields);const sounding=tune.setUpAudio({});
    assert.equal(sounding.totalDuration,base.totalDuration);assert.equal(sounding.tracks.length,base.tracks.length);
    let pitched=0,percussion=0,metronome=0;
    base.tracks.forEach((track,index)=>{
      const out=sounding.tracks[index],unpitched=track.huwabcPart==='drumVolume'||track.huwabcPart==='metronomeVolume'||track.some(event=>event.cmd==='program'&&(Number(event.instrument)===128||event.channel===9));
      assert.equal(out.huwabcPart,track.huwabcPart);assert.equal(out.huwabcVoice,track.huwabcVoice);
      track.forEach((event,n)=>{if(event.cmd!=='note')return;
        assert.equal(out[n].start,event.start);assert.equal(out[n].duration,event.duration);
        assert.equal(out[n].pitch,event.pitch+(unpitched?0:2));
        if(unpitched)percussion++;else pitched++;if(track.huwabcPart==='metronomeVolume')metronome++;
      });
    });
    assert(pitched>0&&percussion>0&&metronome>0,'Both pitched backing and click/percussion must be covered');
    Views.soundingAudio(tune,fields);assert.equal(JSON.stringify(tune.setUpAudio({})),JSON.stringify(sounding),'Decorator is idempotent');
    Views.soundingAudio(tune,{});assert.equal(JSON.stringify(tune.setUpAudio({})),JSON.stringify(base),'Shift can be removed without changing base sequence');
    assert.equal(Views.soundingConfig({droneSa:'auto'},fields,source).droneSa,'2');
    assert.equal(Views.soundingConfig({droneSa:'7'},fields,source).droneSa,'9');
    assert.equal(Views.keyStatus(source,fields,{kind:'pdf',key:'D'}),'Greb C · Capo 2 · Klinger D · PDF-noder D');
    assert.equal(Views.keyStatus(source.replace('K:C','K:E'),fields),'Greb E · Capo 2 · Klinger F♯');
    assert.equal(fields['abc-key'],'C');e.close();
  });
  console.log(`${checks} shared minimixer transport checks passed.`);
}
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
module.exports = { environment, prepare, prefix };
