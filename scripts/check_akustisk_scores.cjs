/* Validate the generated parts with the ABCJS bundled in the wiki. No playback. */
'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const checkTies = process.argv.includes('--check-ties');
const html = fs.readFileSync(process.argv.slice(2).find(arg => arg !== '--check-ties') || 0, 'utf8');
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
  verify(guitar, false);
  if(guitar['abc-reader-ensemble-e']||guitar['abc-score-views']) verify(guitar, true);
}

function verify(guitar, standard) {
  const title = guitar.title;
  const pitch = standard ? 'E' : 'Eb';
  const link = standard ? 'abc-reader-ensemble-e' : 'abc-reader-ensemble';
  const soprano = records.get(guitar[standard ? 'abc-reader-sax-e' : 'abc-reader-sax-eb']);
  const view = JSON.parse(guitar['abc-score-views'] || '[]').find(v => v.id === (standard ? 'score-e' : 'score-eb'));
  let duet;
  if (view) {
    assert.equal(view.parts.sax.id,'bb');
    assert.ok(!guitar[link] && !soprano[link]);
    assert.ok(!records.has(title+' · Fællespartitur i '+(standard?'E':'E♭')));
    duet=view.fields;
  } else {
    duet = records.get(guitar[link]);
    assert.ok(duet && duet.title === soprano[link]);
    if(standard){
      const lower = records.get(guitar['abc-reader-ensemble']);
      assert.equal(lower[link],duet.title);
      assert.equal(duet['abc-reader-ensemble'],lower.title);
    }
    assert.equal(duet['abc-reader-score-mode'], 'written');
  }
  const config = JSON.parse(duet['abc-tabs-config']);
  assert.equal(config.tuning, standard ? 'E2 A2 D3 G3 B3 E4' : 'Eb2 Ab2 Db3 Gb3 Bb3 Eb4');
  assert.equal(config.capo, 0);
  assert.equal(duet['abc-tab-voices'], 'mel bass');
  const pins = JSON.parse(guitar['abc-tab-fingering']);
  if(!standard) for (const event of pins) for (const group of event) for (const p of group) p[0]--;
  assert.deepEqual(JSON.parse(duet['abc-tab-fingering']), pins);
  const original = [...read(soprano['abc-source']).tracks, ...read(guitar['abc-source']).tracks];
  const changes = new Map(JSON.parse(duet['abc-reader-concert-lines']||'[]'));
  const concert = duet['abc-source'].split('\n').map(l => changes.get(l) || l).join('\n');
  const written = view ? concert.replace(/^(V:sax .*)$/m, '$1 score=_B transpose=-2') : duet['abc-source'];
  for (const [source, key] of [[written, standard ? 'F#' : 'F'], [concert, pitch]]) {
    const {staves, tracks} = read(source);
    assert.ok(staves.length > 0);
    for (const pair of staves) {
      assert.deepEqual(Array.from(pair, s => s.key.root + s.key.acc), [key, pitch]);
      assert.deepEqual(Array.from(pair, s => s.voices.length), [1, 2]);
      assert.deepEqual(Array.from(pair, s => s.clef.type), ['treble', 'treble-8']);
    }
    assert.equal(tracks.length, 3);
    const signature = (n, shift) => [n.pitch + shift, n.start, n.duration, n.instrument];
    tracks.forEach((track, i) => {
      assert.equal(track.length, original[i].length);
      track.forEach((n, j) => assert.deepEqual(signature(n, 0), signature(original[i][j], i && !standard ? -1 : 0)));
    });
    if (view && title === 'EG Blues') checkAttacks(staves, tracks, pins, standard ? 0 : -1);
    if (checkTies && title === 'Woke Up This Morning') {
      assert.ok(view);
      checkThemeTies(tracks, pins, standard ? 0 : -1);
    }
    console.log(title, key, 'over', pitch, staves.length, 'systems,', tracks.flat().length, 'notes,', pins.length, 'TAB events verified');
  }
}

function checkThemeTies(tracks, pins, shift) {
  // In each theme chorus the open third string rings across the change to IV.
  for (const [time, attack, continuation] of [[4.75,21,42], [16.75,123,142], [40.75,349,370]]) {
    for (const index of [attack, continuation]) {
      assert.deepEqual(pins[index], [[[55 + shift, 3, 0]], []]);
    }
    for (const [part, pitch] of [[tracks[0], 67], [tracks[1], 55]]) {
      const span = part.filter(n => n.start >= time && n.start < time + 0.5);
      assert.equal(span.length, 1, 'No new melody attack on beat one');
      assert.equal(span[0].start, time);
      assert.equal(span[0].pitch, pitch + shift);
      assert.equal(span[0].duration, 0.5);
    }
    assert.ok(tracks[2].some(n => n.start === time + 0.125 && n.pitch === 45 + shift));
  }
}

// ABCJS times are fractions of a whole note, including the opening pickup.
// Check the sounding pitches as well as equality between different editions.
function checkAttacks(staves, tracks, pins, shift) {
  const [sax, melody, bass] = tracks;
  const guitar = [...melody, ...bass];
  function chord(time, pitches, duration) {
    const notes = guitar.filter(n => n.start === time).sort((a, b) => a.pitch - b.pitch);
    assert.deepEqual(notes.map(n => n.pitch), pitches.map(p => p + shift), 'Guitar at ' + time);
    if (duration) assert.ok(notes.every(n => n.duration === duration), 'Duration at ' + time);
  }
  for (const time of [5, 17]) chord(time, [57, 67, 71, 76], 0.25);
  chord(8.25, [47, 57, 61, 69]);
  chord(9.25, [45, 57, 59, 67]);
  const shortBass = staves.at(-2)[1].voices[1].filter(n => n.pitches).slice(0, 5);
  assert.equal(shortBass.length, 5);
  assert.ok(shortBass.every(n => n.duration === 0.125 && n.decoration?.includes('staccato')));
  assert.equal(melody.find(n => n.start === 21.1875)?.pitch, 54 + shift);
  assert.equal(melody.find(n => n.start === 22.4375)?.duration, 0.1875);
  chord(24.25, [40, 64], 0.25);
  for (const [part, octave] of [[melody, 0], [sax, 12]]) {
    const triplet = part.filter(n => n.start >= 24.75 && n.start < 24.875);
    assert.deepEqual(Array.from(triplet, n => n.pitch), [68, 64, 59].map(p => p + shift + octave));
    assert.ok(triplet.every(n => Math.abs(n.duration - 1 / 24) < 0.000001));
  }
  chord(25.0625, [61, 69, 76]);
  chord(25.375, [59, 68, 76]);
  chord(26.75, [40, 56, 62, 70, 76], 0.5);
  assert.ok(staves.at(-1)[1].voices[0].filter(n => n.pitches).at(-1).decoration.includes('fermata'));
  assert.deepEqual(pins.at(-1)[0], [[40 + shift, 6, 0]]);
}
