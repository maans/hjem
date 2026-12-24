/* Validate the generated parts with the ABCJS bundled in the wiki. No playback. */
'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const html = fs.readFileSync(process.argv[2] || 0, 'utf8');
const records = new Map();
for (const store of html.matchAll(/<script\b[^>]*class=["'][^"']*\btiddlywiki-tiddler-store\b[^"']*["'][^>]*>([\s\S]*?)<\/script>/g)) {
  for (const t of JSON.parse(store[1])) records.set(t.title, t);
}
const modules = JSON.parse(records.get('$:/plugins/huwiki/abc').text).tiddlers;
const box = {module:{exports:{}}};
vm.runInNewContext(modules['$:/plugins/huwiki/abc/vendor/abcjs.js'].text, box);
function read(source) {
  const tune = box.module.exports.parseOnly(source)[0];
  assert.ok(tune && !tune.warnings?.length, 'Check ABC warnings');
  const staves = tune.lines.filter(l => l.staff).map(l => l.staff);
  const tracks = tune.setUpAudio({chordsOff:true}).tracks.map(t => t.filter(n => n.cmd === 'note'));
  return {staves,tracks};
}

for (const title of ['EG Blues', 'Woke Up This Morning']) {
  const guitar = records.get(title);
  const soprano = records.get(guitar['abc-reader-sax-eb']);
  const duet = records.get(guitar['abc-reader-ensemble']);
  assert.ok(duet && duet.title === soprano['abc-reader-ensemble']);
  assert.equal(duet['abc-reader-score-mode'], 'written');
  const config = JSON.parse(duet['abc-tabs-config']);
  assert.equal(config.tuning, 'Eb2 Ab2 Db3 Gb3 Bb3 Eb4');
  assert.equal(config.capo, 0);
  assert.equal(duet['abc-tab-voices'], 'mel bass');
  const pins = JSON.parse(guitar['abc-tab-fingering']);
  for (const event of pins) for (const group of event) for (const p of group) p[0]--;
  assert.deepEqual(JSON.parse(duet['abc-tab-fingering']), pins);
  const original = [...read(soprano['abc-source']).tracks, ...read(guitar['abc-source']).tracks];
  const changes = new Map(JSON.parse(duet['abc-reader-concert-lines']));
  const written = duet['abc-source'];
  const concert = written.split('\n').map(l => changes.get(l) || l).join('\n');
  for (const [source, key] of [[written, 'F'], [concert, 'Eb']]) {
    const {staves, tracks} = read(source);
    assert.ok(staves.length > 0);
    for (const pair of staves) {
      assert.deepEqual(Array.from(pair, s => s.key.root + s.key.acc), [key, 'Eb']);
      assert.deepEqual(Array.from(pair, s => s.voices.length), [1, 2]);
      assert.deepEqual(Array.from(pair, s => s.clef.type), ['treble', 'treble-8']);
    }
    assert.equal(tracks.length, 3);
    const signature = (n, shift) => [n.pitch + shift, n.start, n.duration, n.instrument];
    tracks.forEach((track, i) => {
      assert.equal(track.length, original[i].length);
      track.forEach((n, j) => assert.deepEqual(signature(n, 0), signature(original[i][j], i ? -1 : 0)));
    });
    console.log(title, key, 'over Eb:', staves.length, 'systems,', tracks.flat().length, 'notes,', pins.length, 'TAB events verified');
  }
}
