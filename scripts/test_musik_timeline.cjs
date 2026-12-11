/* Real ABCJS notation/timing and the installed HUWiki repeat adapter. No audio
   samples, network or mocked repeat traversal. Run with node; set JSDOM_MODULE
   when jsdom is installed outside this checkout. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require(process.env.JSDOM_MODULE || 'jsdom');
const repo = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(repo, 'wiki/musik/index.html'), 'utf8');
const stored = [...html.matchAll(/<script\b[^>]*class="tiddlywiki-tiddler-store"[^>]*>([\s\S]*?)<\/script>/g)]
  .flatMap(match => JSON.parse(match[1]));
const modules = new Map(stored.map(item => [item.title, item]));
for (const item of stored) {
  if (item['plugin-type'] && item.type === 'application/json') {
    for (const [title, shadow] of Object.entries(JSON.parse(item.text).tiddlers || {})) {
      if (!modules.has(title)) modules.set(title, shadow);
    }
  }
}
const dom = new JSDOM('<!doctype html><div id="score"></div>', {
  runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://example.invalid/'
});
dom.window.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 20, height: 10 });
dom.window.eval(modules.get('$:/plugins/huwiki/abc/vendor/abcjs.js').text);
const ABC = dom.window.ABCJS;
const cache = new Map();
function load(title) {
  if (cache.has(title)) return cache.get(title);
  const record = modules.get(title);
  assert(record, 'Missing installed module: ' + title);
  const module = { exports: {} };
  cache.set(title, module.exports);
  vm.runInNewContext(record.text, {
    exports: module.exports, module, require: load, console,
    window: dom.window, document: dom.window.document
  }, { filename: title });
  cache.set(title, module.exports);
  return module.exports;
}
const timeline = {};
vm.runInNewContext(fs.readFileSync(path.join(repo, 'wiki/musik/source/performance-timeline.js'), 'utf8'), {
  exports: timeline, require: load, console
}, { filename: 'performance-timeline.js' });
const Planner = load('$:/plugins/huwiki/abc/repeat-plan.js');
const RepeatPlayback = load('$:/plugins/huwiki/abc/repeat-playback.js');
const header = 'X:1\nM:4/4\nL:1/4\nQ:1/4=120\nK:C\n';
function prepare(source, config = {}, bpm) {
  const paper = dom.window.document.getElementById('score');
  const tune = ABC.renderAbc(paper, source, { add_classes: true })[0];
  const plan = Planner.build(ABC, source, config.repeatCounts);
  RepeatPlayback.install(tune, plan);
  tune.setUpAudio({ chordsOff: true });
  tune.setTiming(bpm || tune.getBpm(), 0);
  return { tune, plan, model: timeline.build(ABC, source, tune, config) };
}
const plain = value => JSON.parse(JSON.stringify(value));
function valid(model) { assert(model.ok, model.error || model.warnings.join('; ')); }
function bars(model) { return plain(model.entries.map(entry => entry.bar)); }
function times(model) { return plain(model.entries.map(entry => entry.milliseconds)); }
let checks = 0;
function check(name, run) { run(); checks++; console.log('PASS:', name); }

try {
  check('actual Happy Xmas retains all verse/chorus labels and the repeated ending', () => {
    const source = fs.readFileSync(path.join(repo, 'wiki/musik/source/happy-xmas-c.abc'), 'utf8');
    const { model } = prepare(source);
    valid(model);
    assert.equal(model.written.length, 80);
    assert.equal(model.entries.length, 88);
    assert.equal(model.duration, 211200);
    assert.deepEqual(plain(model.warnings), []);
    assert.deepEqual(plain(model.sections.slice(0, 7).map(section => section.label)), [
      'Vers 1', 'Omkvæd 1', 'Vers 2', 'Omkvæd 2', 'Vers 3', 'Omkvæd 3', 'Slutning – gentag efter behov'
    ]);
    assert.equal(model.sections.at(-1).occurrence, 2);
    assert.equal(model.entries[80].bar, 73);
    assert.equal(model.entries[80].occurrence, 2);
    assert.equal(timeline.atTime(model, model.entries[80].milliseconds).performedIndex, 80);
  });
  check('actual Lille store verden prepares before audio; To Coda is a body P: label', () => {
    const fields = modules.get('Lille store verden');
    assert(fields && fields['abc-source'], 'The generated wiki must contain its actual Lille store verden source');
    const Display = load('$:/plugins/huwiki/abc/display-source.js');
    const Accompaniment = load('$:/plugins/huwiki/abc/accompaniment.js');
    const source = fields['abc-source'], displayed = Display.presentation(source), config = Accompaniment.read(fields);
    const tune = ABC.renderAbc(dom.window.document.getElementById('score'), displayed, { add_classes: true })[0];
    Accompaniment.prepare(ABC, tune, source, config, true, fields);
    // Exactly the initial minimixer path: no synth/audio and no extra render.
    tune.setTiming(tune.getBpm(), 0);
    const model = timeline.build(ABC, displayed, tune, config);
    valid(model);
    assert.deepEqual(plain(model.warnings), []);
    assert.equal(model.duration, 81600);
    assert.equal(model.written.length, 34);
    assert.equal(model.entries.length, 34);
    assert.deepEqual(plain(model.sections.map(section => section.label)), [
      '1. del', '2. del', '3. del', 'To Coda – basopgang', 'C', 'Coda'
    ]);
    assert.equal(model.entries[0].chords[0].name, 'Em');
  });
  check('native repeats use separate performed visits and exact seek boundaries', () => {
    const source = header + 'P:A\n|:"C"C4 | "G"G4 :|\nP:B\n"F"F4 |]';
    const { model } = prepare(source);
    valid(model);
    assert.deepEqual(bars(model), [1, 2, 1, 2, 3]);
    assert.deepEqual(times(model), [0, 2000, 4000, 6000, 8000]);
    assert.deepEqual(plain(model.entries.map(entry => entry.occurrence)), [1, 1, 2, 2, 1]);
    assert.equal(model.entries[0].sourceChar, model.entries[2].sourceChar);
    assert.notEqual(model.entries[0].id, model.entries[2].id);
    assert.equal(timeline.indexAt(model, 3999.9), 1);
    assert.equal(timeline.indexAt(model, 4000), 2);
    assert.equal(timeline.atTime(model, 10000).bar, 3);
    assert.equal(timeline.atTime(model, -1), null);
    assert.equal(timeline.atTime(model, NaN), null);
    assert.equal(model.sections[1].occurrence, 2);
  });
  check('repeatCounts follow the real repeat adapter; stale native timings fail visibly', () => {
    const source = header + 'P:A\n|:"C"C4 | "G"G4 :|\nP:B\n"F"F4 |]';
    const id = Planner.build(ABC, source, {}).sections[0].id;
    const config = { repeatCounts: { [id]: 3 } };
    const { tune, model } = prepare(source, config);
    valid(model);
    assert.deepEqual(bars(model), [1, 2, 1, 2, 1, 2, 3]);
    assert.equal(model.duration, 14000);
    assert.equal(model.entries[4].occurrence, 3);
    const wrong = timeline.build(ABC, source, tune, {});
    assert.equal(wrong.ok, false);
    assert.match(wrong.error, /rækkefølge/);
    assert.equal(wrong.entries.length, 0);
    assert.equal(timeline.atTime(wrong, 4000), null);
  });
  check('first/second endings respect the selected repeat count', () => {
    const source = header + 'P:Verse\n|:"C"C4 |[1 "G"G4 :|[2 "F"F4 |]';
    const ordinary = prepare(source);
    valid(ordinary.model);
    assert.deepEqual(bars(ordinary.model), [1, 2, 1, 3]);
    const config = { repeatCounts: { [ordinary.plan.sections[0].id]: 3 } };
    const { model } = prepare(source, config);
    valid(model);
    assert.deepEqual(bars(model), [1, 2, 1, 2, 1, 3]);
    assert.equal(model.entries.at(-1).chords[0].name, 'F');
    assert.equal(model.entries.at(-1).milliseconds, 10000);
  });
  check('held chords retain every unannotated bar and within-bar chord change', () => {
    const source = header + 'P:Verse\n"C"z4 | z4 | "F"z2 "G"z2 | z4 |]';
    const { model } = prepare(source);
    valid(model);
    assert.deepEqual(bars(model), [1, 2, 3, 4]);
    assert.equal(model.entries[1].chords[0].name, 'C');
    assert.equal(model.entries[1].chords[0].inherited, true);
    assert.equal(model.entries[1].chords[0].milliseconds, 2000);
    assert.deepEqual(plain(model.entries[2].chords.map(c => [c.name, c.milliseconds])), [['F', 4000], ['G', 5000]]);
    assert.equal(model.entries[3].chords[0].name, 'G');
    assert.equal(model.entries[3].chords[0].milliseconds, 6000);
    assert.equal(model.entries[3].duration, 2000);
    const jumped = prepare(header + '"C"z4 |: z4 | "G"z4 :|]');
    valid(jumped.model);
    const returned = jumped.model.entries.find(entry => entry.bar === 2 && entry.occurrence === 2);
    assert(returned);
    assert.equal(returned.chords.length, 0, 'An unannotated repeat jump must not fabricate a held harmony');
    assert(jumped.model.warnings.some(warning => /akkord ved springet/.test(warning)));
  });
  check('pickup duration, ties and inline P: labels use native anchors', () => {
    const source = header + 'G | [P:Verse]"C"C4- | C4 | [P:Chorus]"F"F4 |]';
    const { model } = prepare(source);
    valid(model);
    assert.deepEqual(times(model), [0, 500, 2500, 4500]);
    assert.equal(model.entries[0].duration, 500);
    assert.equal(model.entries[1].section, 'Verse');
    assert.equal(model.entries[3].section, 'Chorus');
    assert.equal(model.entries[2].chords[0].name, 'C');
  });
  check('tempo changes rebuild from native timings without rendering or mutating the clock', () => {
    const source = header + '"C"C4 | [Q:1/4=60] "F"F4 | "G"G4 |]';
    const { tune, model } = prepare(source);
    valid(model);
    assert.deepEqual(times(model), [0, 2000, 6000]);
    assert.equal(model.duration, 10000);
    const notation = tune.engraver;
    tune.setTiming(240, 0);
    const timingArray = tune.noteTimings;
    const before = timingArray.map(e => e.milliseconds);
    const faster = timeline.build(ABC, source, tune, {});
    valid(faster);
    assert.equal(tune.engraver, notation);
    assert.equal(tune.noteTimings, timingArray);
    assert.deepEqual(timingArray.map(e => e.milliseconds), before);
    assert.deepEqual(times(faster), [0, 1000, 3000]);
    assert.equal(faster.duration, 5000);
    assert.equal(timeline.atTime(faster, 3000).bar, 3);
    assert.deepEqual(times(model), [0, 2000, 6000]);
  });
  check('simultaneous voices share written bars and preserve secondary-voice chord refs', () => {
    const source = 'X:1\nM:4/4\nL:1/4\nQ:1/4=120\n%%score (1 2)\nV:1\nV:2\nK:C\n' +
      'P:Verse\n[V:1]"C"C4 | C4 |\n[V:2]C,2 G,2 | "F"F,4 |]';
    const { model } = prepare(source);
    valid(model);
    assert.deepEqual(bars(model), [1, 2]);
    assert.equal(model.entries[1].chords[0].name, 'F');
    assert.equal(model.entries[1].chords[0].milliseconds, 2000);
    assert.equal(model.entries[0].section, 'Verse');
  });
  check('missing timings, missing bar anchors and unexplained forms never invent seek targets', () => {
    const source = header + '"C"C4 | "F"F4 | "G"G4 |]';
    const { tune } = prepare(source);
    const notReady = timeline.build(ABC, source, {}, {});
    assert.equal(notReady.ok, false);
    assert.match(notReady.error, /klargjort/);
    const missing = Object.assign({}, tune, { noteTimings: tune.noteTimings.filter((e, i) => i !== 1) });
    const broken = timeline.build(ABC, source, missing, {});
    assert.equal(broken.ok, false);
    assert.equal(broken.entries.length, 0);
    assert.match(broken.error, /rækkefølge/);
    const marker = prepare(header + '"C"C4 | !D.C.!"F"F4 |]');
    assert.equal(marker.model.ok, false);
    assert.match(marker.model.error, /eksplicit afspilningsplan/);
    const textMarker = prepare(header + '"C"C4 | "^D.C. al Fine""F"F4 |]');
    assert.equal(textMarker.model.ok, false);
    assert.match(textMarker.model.error, /eksplicit afspilningsplan/);
    const partOrder = prepare(header.replace('K:C', 'P:ABA\nK:C') + 'P:A\n"C"C4 |\nP:B\n"G"G4 |]');
    assert.equal(partOrder.model.ok, false);
    assert.match(partOrder.model.error, /P:-spillerækkefølgen/);
    const middle = prepare(header + '"C"C2 [P:Chorus]"F"F2 |]');
    assert.equal(middle.model.ok, false);
    assert.match(middle.model.error, /inde i en takt/);
  });
  check('CRLF source offsets and triplet onsets keep their actual timing', () => {
    const source = (header + 'P:Triplets\n"C"(3CDE "F"F2 | "G"G4 |]').replace(/\n/g, '\r\n');
    const { model } = prepare(source);
    valid(model);
    assert.deepEqual(times(model), [0, 2000]);
    assert.deepEqual(plain(model.entries[0].chords.map(c => [c.name, c.milliseconds])), [['C', 0], ['F', 1000]]);
    assert.equal(model.entries[1].section, 'Triplets');
  });
  console.log('MusikWiki performance timeline:', checks, 'behavioral checks passed.');
} finally {
  dom.window.close();
}
