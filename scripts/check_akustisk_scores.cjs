/* Validate the generated parts with the ABCJS bundled in the wiki. No playback. */
'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const shuffle = process.argv.includes('--shuffle');
const checkTies = process.argv.includes('--check-ties');
const html = fs.readFileSync(process.argv.slice(2).find(arg => !arg.startsWith('--')) || 0, 'utf8');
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
  const matched = process.argv.includes('--turnaround') || pins.length === 451;
  if (matched) {
    for (const track of tracks) {
      const phrase = t => Array.from(track.filter(n=>n.start>=t && n.start<t+2),
        n=>[n.start-t,n.pitch,n.duration,n.style]);
      assert.ok(phrase(34.875).length);
      assert.deepEqual(phrase(34.875),phrase(46.875));
    }
    assert.deepEqual(pins.slice(309,316),pins.slice(408,415));
    assert.deepEqual(pins.slice(320,329),pins.slice(425,434));
  }
  const walking = matched || shuffle || pins.length === 458;
  if (walking) {
    const bass = tracks[2], E = [40,44,47,49], A = [45,49,52,54];
    const bars = [E,E,E,[40,42,43,44],A,A,E,E,[47,51,54,56],A,E];
    bars.slice(0,matched ? 10 : 11).forEach((pitches,i) => {
      const t = 24.875 + i;
      const events = bass.filter(n=>n.start>=t && n.start<t+1);
      assert.deepEqual(Array.from(events,n=>n.start-t),[0,.25,.5,.75]);
      assert.deepEqual(Array.from(events,n=>n.pitch-shift),pitches);
    });
    for (const [i,fret] of [[263,0],[264,2]]) {
      assert.deepEqual(pins[i],[[[40+shift+fret,6,fret]],[]]);
    }
    assert.equal(tracks[1].filter(n=>n.start===33.625 && n.pitch===56+shift).length,0);
  }
  // In each theme chorus the open third string rings across the change to IV.
  for (const [time, attack, continuation] of [[4.75,21,42], [16.75,123,142], [40.75,matched?344:walking?351:349,matched?365:walking?372:370]]) {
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
  if (sax[0].start === 0) return; // older edition, before the F chart was applied
  assert.equal(sax.length, 129);
  assert.ok(sax.every(n => n.start < 24 && n.style !== 'grace'));
  for (const n of sax) {
    if ([15/16,12+15/16].includes(n.start)) continue; // sax alone returns to the fifth
    if ([14/16,12+14/16].includes(n.start)) continue; // guitar holds the sixth
    const m = melody.find(m => m.start === n.start && m.pitch + 12 === n.pitch);
    assert.ok(m, 'Missing guitar melody attack at ' + n.start);
    // Guitar releases for two fills and a short hammer-on.
    if (![3.1875, 15.1875, 9.875].includes(n.start)) assert.equal(m.duration, n.duration);
  }
  for (const start of [0,12]) {
    const attacks = sax.filter(n => n.start >= start && n.start < start + 2);
    assert.deepEqual(Array.from(attacks, n => (n.start-start)*16), [11,12,13,14,15,16,22,23,24,25]);
    assert.deepEqual(Array.from(attacks,n => n.pitch-shift), [67,68,71,73,71,76,73,71,79,80]);
    const lead = melody.filter(n => n.start >= start + 11/16 && n.start < start + 1);
    assert.deepEqual(Array.from(lead, n => (n.start-start)*16), [11,12,13,14]);
    assert.deepEqual(Array.from(lead, n => n.pitch-shift), [55,56,59,61]);
    assert.equal(lead[3].duration, 2/16);
    assert.equal(attacks[5].duration, 6/16);
    const triplet = sax.filter(n => n.start>=start+2.5 && n.start<start+2.625);
    assert.equal(triplet.length,3);
    assert.ok(triplet.every(n => Math.abs(n.duration-1/24)<1e-6));
    assert.equal(sax.find(n=>n.start===start+4.9375).duration,7/16);
    assert.equal(sax.find(n=>n.start===start+6.9375).duration,9/16);
  }
  assert.equal(sax.find(n=>n.start===10.9375).duration,9/16);
  assert.equal(sax.at(-1).start,23.1875);
  assert.equal(sax.at(-1).duration,5/16);
  for (const time of [5.75, 17.75]) chord(time, [57, 67, 71, 76], 0.25);
  chord(9, [47, 57, 61, 69]);
  chord(10, [45, 57, 59, 67]);
  const shortBass = staves.at(-2)[1].voices[1].filter(n => n.pitches).slice(0, 5);
  assert.equal(shortBass.length, 5);
  assert.ok(shortBass.every(n => n.duration === 0.125 && n.decoration?.includes('staccato')));
  assert.equal(melody.find(n => n.start === 21.9375)?.pitch, 54 + shift);
  assert.equal(melody.find(n => n.start === 23.1875)?.duration, 0.3125);
  chord(25, [40, 64], 0.25);
  {
    const triplet = melody.filter(n => n.start >= 25.5 && n.start < 25.625);
    assert.deepEqual(Array.from(triplet, n => n.pitch), [68, 64, 59].map(p => p + shift));
    assert.ok(triplet.every(n => Math.abs(n.duration - 1 / 24) < 0.000001));
  }
  chord(25.8125, [61, 69, 76]);
  chord(26.125, [59, 68, 76]);
  chord(27.5, [40, 56, 62, 70, 76], 0.5);
  assert.ok(staves.at(-1)[1].voices[0].filter(n => n.pitches).at(-1).decoration.includes('fermata'));
  assert.deepEqual(pins.at(-1)[0], [[40 + shift, 6, 0]]);
}
