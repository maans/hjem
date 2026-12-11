/* Shared-transport scrolling: geometry is explicit because jsdom has no layout.
   No timer in this module advances music; only supplied cue targets move paper. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require(process.env.JSDOM_MODULE || 'jsdom');
const api = {};
vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../wiki/musik/source/transport-follow.js'), 'utf8'), { exports: api });

function environment(nested = false) {
  const dom = new JSDOM('<!doctype html><html><body><main id="outer"><section class="huwabc-minimal-player"><div class="huwabc-paper"><div id="root" class="huwabc-chord-overview"><section class="huwabc-annotation-song"><div class="huwabc-annotation-song-row"><span id="first" class="huwabc-annotation-token"><button class="huwabc-annotation-chord">C</button><span>First lyric line</span></span></div><div class="huwabc-annotation-song-row"><span id="later" class="huwabc-annotation-token"><button class="huwabc-annotation-chord">G</button><span>Later lyric line</span></span></div><div class="huwabc-annotation-song-row"><span id="last" class="huwabc-annotation-token"><button class="huwabc-annotation-chord">C7</button><span>Last lyric line</span></span></div></section></div></div></section></main><section class="huwabc-mini-mixer"><input type="number" value="90"><button>Tap</button></section><footer>Unrelated wiki content</footer></body></html>', { pretendToBeVisual: true });
  const win = dom.window, doc = win.document, root = doc.getElementById('root'), outer = doc.getElementById('outer');
  Object.defineProperty(doc, 'scrollingElement', { value: doc.documentElement });
  Object.defineProperty(win, 'innerHeight', { value: 600, configurable: true });
  let now = 0, serial = 0, hidden = false, reduced = false, actualOwner;
  const frames = new Map(), changes = [];
  Object.defineProperty(doc, 'hidden', { get: () => hidden });
  win.matchMedia = () => ({ matches: reduced });
  win.requestAnimationFrame = fn => { frames.set(++serial, fn); return serial; };
  win.cancelAnimationFrame = id => frames.delete(id);
  function geometry(element, height, total, top = 0) {
    let position = 0;
    Object.defineProperties(element, {
      clientHeight: { get: () => height, configurable: true },
      scrollHeight: { get: () => total, configurable: true },
      clientTop: { get: () => 0, configurable: true },
      scrollTop: { get: () => position, set: value => { position = Math.max(0, Math.min(total - height, value)); }, configurable: true }
    });
    element.getBoundingClientRect = () => ({ top, bottom: top + height, left: 0, right: 800, width: 800, height });
  }
  geometry(doc.documentElement, 600, 5000);
  geometry(outer, nested ? 400 : 2400, 2400, nested ? 100 : 0);
  outer.style.overflowY = 'auto';
  actualOwner = nested ? outer : doc.documentElement;
  function rect(top, height) {
    const origin = actualOwner === doc.documentElement ? 0 : actualOwner.getBoundingClientRect().top;
    const y = top + origin - actualOwner.scrollTop;
    return { top: y, bottom: y + height, left: 0, right: 800, width: 800, height };
  }
  root.getBoundingClientRect = () => rect(200, 1600);
  const first = doc.getElementById('first'), later = doc.getElementById('later'), last = doc.getElementById('last');
  [[first, 220], [later, 950], [last, 1740]].forEach(([token, top]) => {
    token.getBoundingClientRect = () => rect(top, 50);
    token.querySelector('button').getBoundingClientRect = () => rect(top, 18);
  });
  const follow = api.mount(root, { onChange: (enabled, reason) => changes.push({ enabled, reason }) });
  function frame(ms = 20) {
    now += ms;
    const pending = [...frames.values()]; frames.clear();
    pending.forEach(fn => fn(now));
  }
  function advance(ms) { for (let i = 0; i < ms; i += 20) frame(Math.min(20, ms - i)); }
  function moveToFullscreen() {
    const fullscreen = doc.createElement('div'); fullscreen.style.overflowY = 'auto';
    geometry(fullscreen, 400, 2400, 0); doc.body.appendChild(fullscreen); fullscreen.appendChild(root.parentNode.parentNode);
    actualOwner = fullscreen; doc.dispatchEvent(new win.Event('fullscreenchange'));
    return fullscreen;
  }
  return { dom, win, doc, root, outer, first, later, last, follow, frames, changes, frame, advance, geometry, moveToFullscreen,
    owner: () => actualOwner, reduced: value => { reduced = value; },
    hidden: value => { hidden = value; doc.dispatchEvent(new win.Event('visibilitychange')); },
    close: () => { follow.destroy(); win.close(); } };
}
let checks = 0;
function check(name, run) { run(); checks++; console.log('PASS:', name); }

check('supplied musical cues move the page; elapsed time alone never advances it', () => {
  const e = environment(); e.follow.setPlaying(true);
  e.follow.follow(e.first.querySelector('button'), { milliseconds: 0 }); e.advance(2000);
  assert.equal(e.owner().scrollTop, 0); assert.equal(e.frames.size, 0);
  e.follow.follow(e.later.querySelector('button'), { milliseconds: 12000 }); e.advance(280);
  assert.equal(e.owner().scrollTop, 770); assert.equal(e.frames.size, 0);
  e.advance(20000); assert.equal(e.owner().scrollTop, 770);
  e.close();
});
check('pause cancels pending visual motion without changing follow preference', () => {
  const e = environment(); e.follow.setPlaying(true);
  e.owner().style.setProperty('scroll-behavior', 'smooth');
  e.follow.follow(e.later.querySelector('button'), { milliseconds: 12000 }); e.advance(80);
  assert(e.owner().scrollTop > 0 && e.owner().scrollTop < 770);
  e.follow.setPlaying(false); const before = e.owner().scrollTop; e.advance(500);
  assert.equal(e.owner().scrollTop, before); assert.equal(e.frames.size, 0);
  assert.equal(e.owner().style.getPropertyValue('scroll-behavior'), 'smooth');
  assert.equal(e.follow.isEnabled(), true); e.close();
});
check('seek backwards and seek while paused immediately reveal the exact supplied cue', () => {
  const e = environment();
  e.follow.follow(e.later.querySelector('button'), { milliseconds: 12000, seek: true });
  assert.equal(e.owner().scrollTop, 770); assert.equal(e.frames.size, 0);
  e.follow.follow(e.first.querySelector('button'), { milliseconds: 0, seek: true });
  assert.equal(e.owner().scrollTop, 40); assert.equal(e.frames.size, 0);
  assert.equal(e.follow.isEnabled(), true); e.close();
});
check('nested/fullscreen lyrics scroll their container and leave surrounding wiki still', () => {
  const e = environment(true); e.follow.setPlaying(true);
  e.follow.follow(e.later.querySelector('button'), { milliseconds: 12000 }); e.advance(280);
  assert.equal(e.outer.scrollTop, 830); assert.equal(e.doc.documentElement.scrollTop, 0);
  const fullscreen = e.moveToFullscreen();
  assert.equal(fullscreen.scrollTop, 830); assert.equal(e.follow.isEnabled(), true);
  e.follow.follow(e.last.querySelector('button'), { milliseconds: 22000 }); e.advance(280);
  assert(fullscreen.scrollTop > 830); assert.equal(e.doc.documentElement.scrollTop, 0);
  e.close();
});
check('wheel or a real touch drag over lyrics detaches only text follow; taps do not', () => {
  const e = environment(); e.follow.setPlaying(true);
  e.follow.follow(e.first.querySelector('button'), { milliseconds: 0 });
  e.first.dispatchEvent(new e.win.Event('touchstart', { bubbles: true }));
  assert.equal(e.follow.isEnabled(), true);
  e.first.querySelector('button').dispatchEvent(new e.win.WheelEvent('wheel', { bubbles: true, deltaY: 20 }));
  assert.equal(e.follow.isEnabled(), false);
  assert.deepEqual(e.changes.at(-1), { enabled: false, reason: 'manual' });
  e.follow.follow(e.later.querySelector('button'), { milliseconds: 12000 }); e.advance(500);
  assert.equal(e.owner().scrollTop, 0);
  e.follow.resume(); assert.equal(e.owner().scrollTop, 770);
  e.first.dispatchEvent(new e.win.Event('touchmove', { bubbles: true }));
  assert.equal(e.follow.isEnabled(), false); e.close();
});
check('mixer controls and Space do not detach text while manual navigation keys do', () => {
  const e = environment(); e.follow.setPlaying(true); e.follow.follow(e.first.querySelector('button'), { milliseconds: 0 });
  const tempo = e.doc.querySelector('.huwabc-mini-mixer input');
  tempo.dispatchEvent(new e.win.WheelEvent('wheel', { bubbles: true, deltaY: 20 }));
  tempo.dispatchEvent(new e.win.Event('touchmove', { bubbles: true }));
  tempo.dispatchEvent(new e.win.KeyboardEvent('keydown', { bubbles: true, key: 'ArrowDown' }));
  e.root.dispatchEvent(new e.win.KeyboardEvent('keydown', { bubbles: true, key: ' ' }));
  assert.equal(e.follow.isEnabled(), true); assert.equal(e.changes.length, 0);
  e.root.dispatchEvent(new e.win.KeyboardEvent('keydown', { bubbles: true, key: 'PageDown' }));
  assert.equal(e.follow.isEnabled(), false); e.close();
});
check('the follower never scrolls past this song into later wiki content', () => {
  const e = environment(); e.follow.setPlaying(true);
  e.follow.follow(e.last.querySelector('button'), { milliseconds: 22000 }); e.advance(280);
  assert.equal(e.owner().scrollTop, 1224); assert.equal(e.root.getBoundingClientRect().bottom, 576);
  e.close();
});
check('hidden or removed views are safe and reduced motion avoids animation', () => {
  const e = environment(); e.follow.setPlaying(true);
  e.root.style.display = 'none'; e.follow.follow(e.later.querySelector('button'), { milliseconds: 12000 });
  assert.equal(e.owner().scrollTop, 0); assert.equal(e.frames.size, 0);
  e.root.style.display = ''; e.reduced(true); e.follow.follow(e.later.querySelector('button'), { milliseconds: 12000 });
  assert.equal(e.owner().scrollTop, 770); assert.equal(e.frames.size, 0);
  e.root.remove(); e.follow.follow(e.first.querySelector('button'), { milliseconds: 0 });
  assert.equal(e.owner().scrollTop, 770); e.close();
});
check('hidden documents and destruction cancel motion and dispose listeners', () => {
  const e = environment(); e.follow.setPlaying(true); e.follow.follow(e.later.querySelector('button'), { milliseconds: 12000 });
  e.advance(60); e.hidden(true); const before = e.owner().scrollTop; e.advance(500);
  assert.equal(e.owner().scrollTop, before); assert.equal(e.frames.size, 0);
  e.hidden(false); e.follow.follow(e.later.querySelector('button'), { milliseconds: 12100 }); e.advance(40);
  e.follow.destroy(); const after = e.owner().scrollTop; e.advance(500);
  e.root.dispatchEvent(new e.win.WheelEvent('wheel', { bubbles: true, deltaY: 10 }));
  assert.equal(e.owner().scrollTop, after); assert.equal(e.frames.size, 0); assert.equal(e.changes.length, 0);
  e.close();
});
console.log(`${checks} shared-transport follower checks passed.`);
