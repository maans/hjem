/* Behavioral checks for the text-sheet scroller. DOM geometry is explicit;
   the real renderer and real song data come from the installed public wiki. */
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
const cache = new Map();
function load(title) {
  if (cache.has(title)) return cache.get(title);
  const record = modules.get(title);
  assert(record, 'Missing installed module: ' + title);
  const module = { exports: {} };
  cache.set(title, module.exports);
  vm.runInNewContext(record.text, { exports: module.exports, module, require: load, console }, { filename: title });
  cache.set(title, module.exports);
  return module.exports;
}
const lib = {};
vm.runInNewContext(fs.readFileSync(path.join(repo, 'wiki/musik/source/chord-lyrics-above.js'), 'utf8'), {
  exports: lib, require: load, console
}, { filename: 'chord-lyrics-above.js' });

function environment(nested = false) {
  const dom = new JSDOM('<!doctype html><html><body><main id="outer"><div id="host"><div id="paper"><section id="singer">Text sheet</section></div></div></main><footer>Another song below</footer></body></html>', {
    pretendToBeVisual: true, url: 'https://example.invalid/wiki/'
  });
  const win = dom.window, doc = win.document;
  const outer = doc.getElementById('outer'), paper = doc.getElementById('paper'), singer = doc.getElementById('singer');
  Object.defineProperty(doc, 'scrollingElement', { value: doc.documentElement });
  let hidden = false, now = 0, nextFrame = 0;
  const frames = new Map();
  Object.defineProperty(doc, 'hidden', { get: () => hidden });
  Object.defineProperty(doc, 'visibilityState', { get: () => hidden ? 'hidden' : 'visible' });
  Object.defineProperty(win, 'innerHeight', { value: 600, configurable: true });
  win.requestAnimationFrame = callback => { frames.set(++nextFrame, callback); return nextFrame; };
  win.cancelAnimationFrame = id => frames.delete(id);
  function geometry(element, height, total, top = 0) {
    let position = 0;
    Object.defineProperties(element, {
      clientHeight: { get: () => height }, clientWidth: { get: () => 800 },
      scrollHeight: { get: () => total }, clientTop: { get: () => 0 },
      scrollTop: { get: () => position, set: value => { position = Math.max(0, Math.min(total - height, Math.round(value))); } }
    });
    element.getBoundingClientRect = () => ({ top, bottom: top + height, left: 0, right: 800, width: 800, height });
    element.scrollTo = (...args) => { element.scrollTop = typeof args[0] === 'object' ? args[0].top : args[1]; };
  }
  geometry(doc.documentElement, 600, 5000);
  geometry(outer, nested ? 400 : 2400, 2400, nested ? 100 : 0);
  outer.style.overflowY = 'auto';
  const target = nested ? outer : doc.documentElement;
  let songTop = 200, songHeight = 1600;
  singer.getBoundingClientRect = () => {
    const top = songTop + (nested ? 100 : 0) - target.scrollTop;
    return { top, bottom: top + songHeight, height: songHeight, left: 0, right: 800, width: 800 };
  };
  singer.getClientRects = () => [singer.getBoundingClientRect()];
  paper.getBoundingClientRect = singer.getBoundingClientRect;
  win.scrollTo = (...args) => { doc.documentElement.scrollTop = typeof args[0] === 'object' ? args[0].top : args[1]; };
  const api = lib.mountAutoScroll(paper, singer, { language: 'da' });
  function frame(ms = 20) {
    now += ms;
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach(callback => callback(now));
  }
  function advance(ms) { for (let elapsed = 0; elapsed < ms; elapsed += 20) frame(Math.min(20, ms - elapsed)); }
  return { dom, win, doc, outer, paper, singer, target, api, frame, advance, frames,
    resizeSong: (top, height) => { songTop = top; songHeight = height; },
    hide: () => { hidden = true; doc.dispatchEvent(new win.Event('visibilitychange')); },
    close: () => { api.destroy(); dom.window.close(); } };
}

let checks = 0;
function check(name, run) { run(); checks++; console.log('PASS:', name); }
check('document scrolling is opt-in and uses elapsed time, including fractional movement', () => {
  const e = environment();
  assert.equal(e.target.scrollTop, 0);
  assert.equal(e.frames.size, 0);
  e.api.start(); e.advance(5020);
  assert.equal(e.api.getState().scrollTarget, e.doc.documentElement);
  assert(e.target.scrollTop >= 48 && e.target.scrollTop <= 52, 'Expected about 50px after five seconds, got ' + e.target.scrollTop);
  e.api.pause(); const paused = e.target.scrollTop; e.advance(2000);
  assert.equal(e.target.scrollTop, paused); assert.equal(e.frames.size, 0);
  e.api.start(); e.advance(1020);
  assert(e.target.scrollTop >= paused + 9 && e.target.scrollTop <= paused + 11);
  e.close();
});
check('speed can change while running without restarting or jumping', () => {
  const e = environment(); e.api.start(); e.advance(1020);
  const before = e.target.scrollTop;
  e.api.setSpeed(4); e.advance(1000);
  assert.equal(e.api.getState().pixelsPerSecond, 20);
  assert(e.target.scrollTop >= before + 19 && e.target.scrollTop <= before + 21);
  e.frame(9000);
  assert(e.target.scrollTop < before + 40, 'Background delay must not skip several lines');
  e.close();
});
check('fullscreen or nested scrolling leaves the surrounding document still', () => {
  const e = environment(true); e.api.start(); e.advance(2020);
  assert.equal(e.api.getState().scrollTarget, e.outer);
  assert(e.outer.scrollTop >= 19 && e.outer.scrollTop <= 21);
  assert.equal(e.doc.documentElement.scrollTop, 0);
  e.close();
});
check('the scroller stops at the song end, before later wiki content', () => {
  for (const nested of [false, true]) {
    const e = environment(nested); e.api.setSpeed(10); e.api.start(); e.advance(60000);
    assert.equal(e.api.getState().running, false);
    const visibleBottom = nested ? 500 : 600;
    assert(e.singer.getBoundingClientRect().bottom <= visibleBottom + 2);
    assert(e.singer.getBoundingClientRect().bottom > visibleBottom - 100, 'Must not continue through the next song');
    assert.equal(e.frames.size, 0);
    e.close();
  }
});
check('fractional layout heights still finish, and a changed fullscreen owner pauses safely', () => {
  const e = environment(); e.resizeSong(200, 1600.4);
  e.api.setSpeed(10); e.api.start(); e.advance(60000);
  assert.equal(e.api.getState().running, false); e.close();
  const f = environment(); f.api.start(); f.advance(1000);
  const clip = f.doc.createElement('div'); clip.style.overflowY = 'auto';
  Object.defineProperties(clip, { clientHeight: { value: 300 }, scrollHeight: { value: 2500 } });
  f.paper.parentNode.parentNode.insertBefore(clip, f.paper.parentNode);
  clip.appendChild(f.paper.parentNode);
  f.frame(); assert.equal(f.api.getState().running, false);
  f.api.start(); assert.equal(f.api.getState().scrollTarget, clip);
  f.close();
});
check('touch/wheel navigation pauses; controls themselves remain usable', () => {
  const e = environment(); e.api.start(); e.advance(1000);
  const slider = e.api.root.querySelector('input[type="range"]');
  slider.dispatchEvent(new e.win.Event('touchstart', { bubbles: true }));
  assert.equal(e.api.getState().running, true);
  e.singer.dispatchEvent(new e.win.Event('touchstart', { bubbles: true }));
  assert.equal(e.api.getState().running, false);
  e.api.start(); e.singer.dispatchEvent(new e.win.WheelEvent('wheel', { bubbles: true, deltaY: 20 }));
  assert.equal(e.api.getState().running, false);
  e.close();
});
check('hidden tab, hidden view, and removal cancel pending animation', () => {
  const e = environment(); e.api.start(); e.hide();
  assert.equal(e.api.getState().running, false); assert.equal(e.frames.size, 0); e.close();
  const f = environment(); f.api.start(); f.api.setVisible(false);
  assert.equal(f.api.getState().running, false); assert(f.api.root.hidden);
  f.api.setVisible(true); assert.equal(f.api.getState().running, false);
  f.api.start(); f.paper.remove(); f.frame();
  assert.equal(f.api.getState().running, false); assert.equal(f.frames.size, 0); f.close();
});
check('only one song scrolls at a time; destroy removes the external controls', () => {
  const e = environment();
  const paper2 = e.paper.cloneNode(true); e.paper.parentNode.appendChild(paper2);
  const singer2 = paper2.querySelector('section');
  singer2.getBoundingClientRect = e.singer.getBoundingClientRect;
  singer2.getClientRects = e.singer.getClientRects;
  const second = lib.mountAutoScroll(paper2, singer2, { language: 'da' });
  e.api.start(); second.start();
  assert.equal(e.api.getState().running, false); assert.equal(second.getState().running, true);
  second.destroy(); assert.equal(second.root.isConnected, false); assert.equal(e.frames.size, 0);
  e.api.destroy(); assert.equal(e.api.root.isConnected, false); e.close();
});
check('Til start pauses and returns to this song, including in a nested container', () => {
  const e = environment(true); e.target.scrollTop = 650; e.api.start(); e.advance(20); e.api.toStart();
  assert.equal(e.api.getState().running, false);
  assert(e.target.scrollTop >= 80 && e.target.scrollTop <= 220);
  assert.equal(e.doc.documentElement.scrollTop, 0); e.close();
});
check('real song renderer adds controls to both text forms, never plain chord charts', () => {
  const ABC = load('$:/plugins/huwiki/abc/vendor/abcjs.js');
  const fields = modules.get('Happy Xmas (War Is Over) – Sangark');
  assert(fields && fields['abc-source']);
  for (const kind of ['annotation', 'transcript', 'chords']) {
    const e = environment(); e.api.destroy(); e.paper.textContent = '';
    const selected = Object.assign({}, fields);
    if (kind !== 'annotation') delete selected['abc-chord-lyrics'];
    if (kind === 'transcript') selected['repertoire-lyrics-draft'] = JSON.stringify(['A sample line for testing']);
    const view = lib.mount(e.paper, { ABC, source: fields['abc-source'], fields: selected, barsPerLine: 4 });
    if (kind === 'chords') assert(!view.autoScroll);
    else {
      assert(view.autoScroll, kind + ' is missing its autoscroll control');
      assert.equal(view.autoScroll.root.parentNode, e.paper.parentNode, 'Controls must sit outside the paper overflow wrapper');
      view.setView('chords'); assert(view.autoScroll.root.hidden);
      view.setView('lyrics'); assert(!view.autoScroll.root.hidden);
      assert.equal(view.autoScroll.getState().running, false);
    }
    view.destroy(); e.close();
  }
});
console.log('MusikWiki autoscroll:', checks, 'behavioral checks passed.');
