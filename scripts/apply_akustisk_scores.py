"""Install the Akustisk duet views once. Future plugin syncs keep manual edits."""
from hashlib import sha256
import json
from pathlib import Path
import subprocess
from update_abc_plugin import SCRIPT, array_items
from akustisk_parts import combine

TITLES = ('EG Blues', 'Woke Up This Morning')
STANDARD_SUFFIX = ' · Fællespartitur i E'
SUFFIX = STANDARD_SUFFIX + '♭'


def encode(item):
    return json.dumps(item, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c').replace('\u2028', '\\u2028').replace('\u2029', '\\u2029')


def make_score(guitar, soprano, standard=False):
    original = guitar['abc-source']
    sax = soprano['abc-source']
    written = combine(original, sax, standard=standard)
    concert = combine(original, sax, concert=True, standard=standard)
    changes = {a: b for a, b in zip(written.splitlines(), concert.splitlines(), strict=True) if a != b}
    if '\n'.join(changes.get(a, a) for a in written.split('\n')) != concert:
        raise ValueError('Ambiguous concert spelling')
    config = json.loads(guitar['abc-tabs-config'])
    if config['preset'] != 'guitar' or config.get('capo', 0):
        raise ValueError('Expected standard guitar tuning without capo')
    config.update(capo=0, notation='source', notationExplicit=True)
    if not standard:
        config.update(preset='guitareb', tuning='Eb2 Ab2 Db3 Gb3 Bb3 Eb4')
    positions = json.loads(guitar['abc-tab-fingering'])
    for event in positions:
        for group in event:
            for pos in group:
                if [64, 59, 55, 50, 45, 40][pos[1] - 1] + pos[2] != pos[0]:
                    raise ValueError('Source fingerings do not match standard tuning')
                if not standard:
                    pos[0] -= 1
    score = {k: guitar[k] for k in (
        'abc-view', 'abc-show-notes', 'abc-tabs', 'abc-bars-per-line',
        'abc-print-bars-per-line', 'abc-reader-use-source', 'abc-reader-guitar-tab',
        'abc-reader-sax-e', 'abc-reader-sax-eb', 'huwiki-import-format') if k in guitar}
    score.update({
        'title': guitar['title'] + (STANDARD_SUFFIX if standard else SUFFIX),
        'type': 'text/vnd.tiddlywiki', 'tags': 'ABC RepertoireMelodi',
        'text': '<$huwiki-repertoire-piece tiddler=<<currentTiddler>> role="abc"/>',
        'abc-source': written, 'abc-key': 'E' if standard else 'Eb', 'abc-meter': '4/4',
        'abc-tab-fingering': encode(positions), 'abc-tabs-config': encode(config),
        'abc-tab-voices': 'mel bass',
        'abc-reader-score-mode': 'written', 'abc-reader-guitar-e': guitar['title'],
        'abc-reader-concert-lines': encode(list(changes.items())),
        'abc-accompaniment': encode(dict(enabled=False, metronome=False, bassSource='none',
                                         melodyInstrument='source')),
    })
    if standard:
        score['abc-reader-eb-capo'] = '1'
        score['abc-reader-ensemble'] = guitar['title'] + SUFFIX
    return score


def install_missing(html, standard=False):
    stores = [s for s in SCRIPT.finditer(html) if 'tiddlywiki-tiddler-store' in s['attrs']]
    items = {}
    for store in stores:
        offset = store.start('body')
        for item, start, end in array_items(store['body']):
            if item.get('title', '').startswith(TITLES):
                items[item['title']] = (item, start + offset, end + offset)
    edits = []
    suffix = STANDARD_SUFFIX if standard else SUFFIX
    link = 'abc-reader-ensemble-e' if standard else 'abc-reader-ensemble'
    part = 'abc-reader-sax-e' if standard else 'abc-reader-sax-eb'
    for title in TITLES:
        if title + suffix in items or title not in items:
            continue
        guitar, start, end = items[title]
        if 'abc-score-views' in guitar or guitar.get(link) or guitar.get(part) not in items:
            continue
        soprano, a, b = items[guitar[part]]
        score = make_score(guitar, soprano, standard=standard)
        guitar['abc-reader-eb-capo'] = '1'
        guitar[link] = soprano[link] = score['title']
        if standard and title + SUFFIX in items:
            flat, lo, hi = items[title + SUFFIX]
            flat[link] = score['title']
            edits.append((lo, hi, encode(flat)))
        edits.extend([(start, end, encode(guitar) + ',' + encode(score)), (a, b, encode(soprano))])
        print(f"Added {score['title']} using the existing soprano and guitar parts")
    for start, end, content in sorted(edits, reverse=True):
        html = html[:start] + content + html[end:]
    if edits:
        check = Path(__file__).with_name('check_akustisk_scores.cjs')
        subprocess.run(['node', str(check)], input=html.encode('utf-8'), check=True)
    return html


def revise_eg(guitar, soprano, higher):
    """Retain the original attacks and frets. Let the V and IV ring under the melody."""
    def edit(item, old, new):
        if item['abc-source'].count(old) != 1:
            raise ValueError(f"Unexpected EG Blues figure in {item['title']}")
        item['abc-source'] = item['abc-source'].replace(old, new)

    edit(guitar, '"B13sus4"A[ca]g2 e2c2', '"B9"x [c-a][c-g]2 [ce]2c2')
    edit(guitar, '"A13"x [Bc]!glissando(!f!glissando)!=g', '"A9"x2 "^H"(f=g)')
    edit(guitar, '!accent!!mf!B, x6 x B,2 x6 | !accent!A, x8 x3 FECE',
         '!accent!!mf![B,A]8 B,8 | !accent![A,-] [A,-B-c]7 [A,-B]2 [A,]2 FECE')
    for item, dominant, subdominant in [(soprano, 'C', 'Bb'), (higher, 'C#', 'B')]:
        if not item:
            continue
        edit(item, f'"{dominant}13sus4"', f'"{dominant}9"')
        edit(item, f'"{subdominant}13"', f'"{subdominant}9"')
        mark = '_a' if item is soprano else '=a'
        edit(item, '!glissando(!g!glissando)!' + mark, '(g' + mark + ')')

    # The saved TAB is ordered by system, then by voice. Reuse the original
    # fingerings for ties and for the chord tones moved into the lower voice.
    pins = json.loads(guitar['abc-tab-fingering'])
    def chord(*groups):
        return [[p for group in groups for p in group], []]
    a, ca, gs, e = (p[0] for p in pins[73:77])
    bc = pins[82][0]
    b_root, _, a_root = (p[0] for p in pins[98:101])
    pins[73:101] = [
        chord(ca), chord(ca[:1], gs), chord(ca[:1], e), *pins[77:82], *pins[83:98],
        chord(b_root, a), pins[99], pins[100], chord(a_root, bc), chord(a_root, bc[:1]), chord(a_root)
    ]
    guitar['abc-tab-fingering'] = encode(pins)


def revise_woke(guitar, soprano, higher):
    """Count the pickup as bar 1, then fit that pickup over the bass before chorus 4."""
    for item, third, rest, dominant in (
        (guitar, 'G', 'x', 'B7'), (soprano, 'A', 'z', 'C7'), (higher, 'A', 'z', 'C#7')
    ):
        lines = item['abc-source'].split('\n')
        index = next(i for i, line in enumerate(lines) if line.startswith('[V:mel]'))
        measures = lines[index].split('|')
        if not measures[3].endswith(rest + '16 '):
            raise ValueError(f"Check bar four of {item['title']}")
        measures[3] = measures[3].removesuffix(rest + '16 ') + third + '4 ' + rest + '12 '
        pickup = measures[0].split('!mp!', 1)[1].strip()
        # The last four eighths start on beat three, where the original V7 belongs.
        lead, *last_four = pickup.rsplit(' ', 4)
        lines[index] = '|'.join(measures)
        for i, line in enumerate(lines):
            if '[M:6/4]' in line:
                before, last = line.split('[M:6/4]')
                if line.startswith('[V:mel]'):
                    tonic = last.split('"')[1]
                    lines[i] = before + f'"{tonic}"{rest}2 {lead} "{dominant}"' + ' '.join(last_four) + ' ||'
                elif line.startswith('[V:bass]'):
                    # Keep all four attacks, lengths and TAB positions. The last
                    # B on fret two needs a natural after Bb inside the bar.
                    lines[i] = before + 'E2 A,2 _B,4 =B,4 x4 ||'
            elif '[M:4/4]' in line and '[M:3/4]' not in line:
                lines[i] = line.replace('[M:4/4] ', '')
        item['abc-source'] = '\n'.join(lines)
    pins = json.loads(guitar['abc-tab-fingering'])
    # Same position as the third in the first full bar, without its grace note.
    # Reuse the original seven pickup events. The four bass events stay intact.
    pins[315:323] = pins[:7]
    pins.insert(15, [pins[7][0], []])
    guitar['abc-tab-fingering'] = encode(pins)


def align_eg(guitar, soprano, higher):
    """The two rolled attacks are single beats, including the upper neighbor's grace note."""
    def edit(item, old, new):
        if item['abc-source'].count(old) != 1:
            raise ValueError(f"Check the opening of the last phrase in {item['title']}")
        item['abc-source'] = item['abc-source'].replace(old, new)

    edit(guitar, '"B9"x [c-a][c-g]2', '"B9"[c-a]2[c-g]2')
    edit(guitar, '"A9"x2 "^H"(f=g)', '"A9" "^H"{/f/8}=g4')
    edit(guitar, '!accent![A,-] [A,-B-c]7 [A,-B]2 [A,]2 FECE',
         '!accent![A,-AB]8 [A,]4 FECE')
    # The separate sax parts follow the top line, not the inner strum.
    for item, v, iv, natural in ((soprano, 'C', 'Bb', '_'), (higher, 'C#', 'B', '=')):
        edit(item, f'"{v}9"Bba2', f'"{v}9"b2a2')
        edit(item, f'"{iv}9"z d(g{natural}a)', f'"{iv}9"{{/g/8}}{natural}a4')

    pins = json.loads(guitar['abc-tab-fingering'])
    # Coda: three sixteenths in the space of two, starting on beat 3.
    edit(guitar, "!mf!e4 c'b=g2 eB", "!mf!e4 c'b=g2 (3^geB")
    edit(higher, "!mf!f4 d'c'=a2 fc", "!mf!f4 d'c'=a2 (3^afc")
    edit(soprano, "!mf!f4 d'c'_a2 fc", "!mf!f4 d'c'_a2 (3=afc")
    if pins[244] != [[[64, 1, 0]], []]:
        raise ValueError('Check the start of beat three in the coda')
    # Keep the first chord of the penultimate bar intact. The following
    # three-note shape has an open B and G# at fret 13 of the G string.
    edit(guitar, "[Acae']3", "[cae']3")
    edit(guitar, "!accent![=Be']4", "!accent![=B^ge']4")
    edit(guitar, 'E6 x8 x2 |]', 'E6 x2 E,8 |]')
    if pins[247][0][0] != [57, 5, 12] or pins[249][0][0] != [59, 2, 0]:
        raise ValueError('Check the last two coda shapes')
    pins[247][0].pop(0)
    pins[249][0].insert(1, [68, 3, 13])
    pins.append([[[40, 6, 0]], []])  # final fermata only
    pins.insert(244, [[[68, 1, 4]], []])
    # Last system before the coda (pickup = measure 1). The last low F#
    # belongs to the four-note melodic beam. One open G serves both roles.
    edit(guitar, '"B7"!mf!ac=fg ^fce=d ^dfB!accent!!glissando(!_B !glissando)!Ac"^gliss."{A}G x',
         '"F#m7b5"!mf!ac=fg ^fce=d "B7"^dfB!accent!_B Ac{A}GF')
    edit(guitar, '"B7"=GAB=d f^def a{=g}afe d=cBA',
         '"Gmaj7""_Bas"=GAB=d f^def "F#m7b5"a{=g}afe "B7b9"d=cBA')
    edit(guitar, 'F x6 x B, x6 F | x8 F x3 B, x3 | E, x4 x C2 =D2 x6',
         '.F2 x6 .B,2 x6 | x8 .F2 x2 .B,2 x2 | .E,2 x4 C2 =D2 x6')
    # Retain the natural D of the subsequent slide after removing the
    # chromatic pair that previously supplied its accidental.
    edit(guitar, 'Ge2!glissando(!e !glissando)!!glissando(!d!glissando)!=d x4',
         'Ge2e- e2 x4')
    edit(guitar, '"^Slide · 3 toner et helt trin op"[FBd]!slide![Gce]3 | "E7"x8',
         '"^Slide · 3 toner et helt trin op"[FB=d]!slide![Gce]3 | "E7"x8')
    edit(higher, '"C#7"!mf!bd=ga ^gdf=e ^egc!accent!!glissando(!=c !glissando)!Bd"^gliss."{B}A z',
         '"G#m7b5"!mf!bd=ga ^gdf=e "C#7"^egc!accent!=c Bd{B}AG')
    edit(higher, '"C#7"=ABc=e g^efg b{=a}bgf e=dcB',
         '"Amaj7"=ABc=e g^efg "G#m7b5"b{=a}bgf "C#7b9"e=dcB')
    edit(soprano, '"C7"!mf!bd^fa gd=f_e =egc!accent!!glissando(!=B !glissando)!_Bd"^gliss."{B}A z',
         '"Gm7b5"!mf!bd^fa gd=f_e "C7"=egc!accent!=B _Bd{B}AG')
    edit(soprano, '"C7"_ABc_e g=efg b{_a}bgf e^c=cB',
         '"Abmaj7"_ABc_e g=efg "Gm7b5"b{_a}bgf "C7b9"e^c=cB')
    for item, sign in ((higher, '='), (soprano, '_')):
        edit(item, 'Af2!glissando(!f !glissando)!!glissando(!e!glissando)!' + sign + 'e z4 !accent!f2 e!slide!',
             'Af2f- f2 z4 !accent!f2 ' + sign + 'e!slide!')
    # Tied E remains on the B string. Move the final F# from bass to
    # melody before adjusting the earlier, independently indexed bars.
    if pins[230] != [[[54, 4, 4]], []] or pins[221] != [[[64, 2, 5]], []]:
        raise ValueError('Check the ending fingerings')
    pins.insert(203, pins.pop(230))
    pins[223:225] = [pins[222]]

    # Last beat in measures 6 and 18, counting the opening pickup as 1.
    # Both hands touch strings 5, 3, 2 and 1 at the 12th fret together.
    guitar['abc-parts-new-line'] = 'no'  # "H" is a hammer-on, not section H.
    for old, new in [
        ("""!open!"^Flageoletter XII"=g!open![be']3""", """!open!"^Flageoletter XII"[=gbe']4"""),
        ('[V:bass] !mf!A,3 A3 F2 x8 |', '[V:bass] !mf!A,3 A3 F2 x4 !open!A4 |')
    ]:
        if guitar['abc-source'].count(old) != 2:
            raise ValueError('Review both harmonic attacks')
        guitar['abc-source'] = guitar['abc-source'].replace(old, new)
    for item, sign in ((soprano, '_'), (higher, '=')):
        old = f"!accent!ff3 {sign}af'3"
        if item['abc-source'].count(old) != 2:
            raise ValueError('Review the upper melody at both harmonics')
        item['abc-source'] = item['abc-source'].replace(old, "!accent!ff3 f'4")
    for start, bass in ((154, 177), (44, 62)):
        pins.insert(bass, [[[57, 5, 12]], []])
        pins[start:start + 2] = [[pins[start][0] + pins[start + 1][0], []]]
    # A2, A3, open B3 under G4. Release the inner voices before C# on string 2.
    pins[98:102] = [[[[45, 5, 0], [57, 3, 2], [59, 2, 0]], []], [[[45, 5, 0]], []]]
    pins[81:83] = [[pins[82][0], pins[81][0]]]
    guitar['abc-tab-fingering'] = encode(pins)
    # Keep the older text transcription in sync with the engraved TAB.
    raw = guitar.get('guitar-tab', '')
    if 'Takt 09 · B13sus4 · 0:23.95' in raw and 'Takt 11 ·' in raw:
        lo = raw.index('Takt 09 · B13sus4 · 0:23.95')
        hi = raw.index('Takt 11 ·', lo)
        def block(title, rows):
            return title + '\n' + ''.join(k + ' |' + ''.join(str(v).ljust(3, ' ' if i < 2 else '-')
                for v in values) + '|\n' for i, (k, values) in enumerate(zip('MBeBGDAE', rows, strict=True))) + '\n'
        guitar['guitar-tab'] = (raw[:lo] + block('Takt 09 · B9 · 0:23.95', [
            [2]*8, [8,'','','',8,'','',''], [5,4,0,'','','',0,2], [2,'','',2,0,2,'',''],
            [2]+['']*7, ['']*8, [2,'','','',2,'','',''], ['']*8]) +
            block('Takt 10 · A9 · 0:26.98', [
            ['f',4,1,'f',1,2,2,2,'','','',''], ['',12]+['']*6+[1]*4,
            ['2h',3,'2h',3,'p2',0]+['']*6, ['',0,'','','','',2,0,'','','',''],
            ['',2,'','','','','',0,'','','',''], ['']*8+[4,2,'',2],
            ['',0]+['']*8+[4,''], ['']*12]) + raw[hi:])
        for bar in ('05', '17'):
            text = guitar['guitar-tab']
            start = text.index('Takt ' + bar + ' · A7')
            end = text.index('Takt ', start + 1)
            label = text[start:].splitlines()[0]
            guitar['guitar-tab'] = text[:start] + label + '\n' + '\n'.join((
                'M |      2  1  3  4    |',
                'B |3  3  2        4    |',
                'e |---------0--0--<12>-|',
                'B |------2--------<12>-|',
                'G |---2-----0-----<12>-|',
                'D |------4-------------|',
                'A |0--------------<12>-|',
                'E |--------------------|',
            )) + '\n\n' + text[end:]
        # This older form numbers the first complete bar as 1, excluding the pickup.
        text = guitar['guitar-tab']
        lo = text.index('Takt 21 · B7 · 0:59.23')
        hi = text.index('Takt 26 · E7/Bb', lo)
        def ending(label, melody, bass, strings):
            rows = [melody.split(), bass.split()] + [row.split() for row in strings]
            if len(rows) != 8 or any(len(row) != len(rows[0]) for row in rows):
                raise ValueError('Check the ending TAB column count')
            return block(label, [['' if value == '-' else value for value in row] for row in rows])
        guitar['guitar-tab'] = (text[:lo] + ending('Takt 21 · F#m7b5 / B7 · 0:59.23',
            '1 1 1 1 1 1 1 1 1 1 1 1 1 1 f 1 1', '2· - - - - - - - 2· - - - - - - - -', [
                '5 - 1 4 2 - 0 - - 2 - - - - - - -',
                '- 2 - - - 2 - 3 4 - 0 - - 2 - - -',
                '- - - - - - - - - - - 3 2 - 2 1 -',
                '4 - - - - - - - - - - - - - - - 4',
                '- - - - - - - - 2 - - - - - - - -',
                '- - - - - - - - - - - - - - - - -']) +
            ending('Takt 22 · Gmaj7 / F#m7b5 / B7b9 · 1:02.15',
            '1 1 1 1 1 1 1 1 1 f 1 1 1 1 1 1 1', '1 - - - - - - - 2· - - - - 2· - - -', [
                '- - - - 2 - 0 2 5 3 5 2 0 - - - -',
                '- - 0 3 - 4 - - - - - - - 4 1 0 -',
                '0 2 - - - - - - - - - - - - - - 2',
                '- - - - - - - - 4 - - - - - - - -',
                '- - - - - - - - - - - - - 2 - - -',
                '- - - - - - - - - - - - - - - - -']) +
            ending('Takt 23 · E7 · 1:05.16', '1 2 1~ ~2 - - 2 1 3', '2· - - - 2 2 - - -', [
                '- 0 - - - - 0 - -', '- - 5 ~ - - 2 3 /5', '1 - - - - - 1 4 /6',
                '- - - - - 0 - 4 /6', '- - - - 4 - - - -', '0 - - - - - - - -']) +
            text[text.index('Takt 24 · E7', lo):text.index('Coda · Takt 25', lo)] +
            ending('Coda · Takt 25 · E7 · 1:11.79 · 3 × 1t = sekstendedelstriol',
            '4 1 1 2 1t 1t 1t 3 3', '4 - - - - - - - -', [
                '0 9 7 3 4 0 - 12 12', '- - - - - - 0 - 10', '- - - - - - - 13 -',
                '- - - - - - - 12 11', '- - - - - - - - -', '0 - - - - - - - -']) +
            text[hi:].replace('G |12-------9--|', 'G |12-13----9--|')
                     .replace('B |6     |', 'B |6  8  |')
                     .replace('E |12----|', 'E |12-0--|'))


def edition(guitar, soprano, higher, duet):
    fields = [guitar['abc-source'], guitar['abc-tab-fingering'], soprano['abc-source'],
              higher['abc-source'], duet['abc-source'], duet['abc-tab-fingering'],
              duet['abc-reader-concert-lines']]
    return sha256(encode(fields).encode('utf-8')).hexdigest()


# Only migrate these exact editions. Never overwrite subsequently edited ABC or TAB.
EDITIONS = {
    'EG Blues': ('256be21be23541209a2eae3cd26646f1843ca5bfed9a6757aacdd764498c423f', revise_eg),
    'Woke Up This Morning': ('5b57eb927ff44141627353f5b4b2305516a5e73068fe76d41a96c3a5cc108b6e', revise_woke),

}


def install_scores(html):
    html = install_missing(html)
    records = {}
    for store in SCRIPT.finditer(html):
        if 'tiddlywiki-tiddler-store' in store['attrs']:
            offset = store.start('body')
            for item, start, end in array_items(store['body']):
                if item.get('title', '').startswith(TITLES):
                    records[item['title']] = item, offset + start, offset + end
    replacements = []
    for name, (original, revise) in EDITIONS.items():
        if name not in records or name + SUFFIX not in records:
            continue
        guitar = records[name][0]
        names = [name, guitar.get('abc-reader-sax-eb'), guitar.get('abc-reader-sax-e'), name + SUFFIX]
        if not all(key in records for key in names):
            continue
        parts = [records[key][0] for key in names]
        fingerprint = edition(*parts)
        if name == 'EG Blues' and fingerprint == 'dfa5c3b8284108df40e0a0b929c3a5f63fa01d70cb00932c0f46e19f9c54c505':
            revise = align_eg
        elif fingerprint != original:
            continue
        guitar, soprano, higher, duet = parts
        standard = records.get(name + STANDARD_SUFFIX, [None])[0]
        expected = make_score(guitar, soprano)
        if standard is not None:
            expected['abc-reader-ensemble-e'] = name + STANDARD_SUFFIX
        if duet != expected:
            raise ValueError('Refusing to overwrite an edited flat edition')
        if standard is not None and standard != make_score(guitar, higher, standard=True):
            raise ValueError('Refusing to overwrite an edited standard edition')
        revise(guitar, soprano, higher)
        if revise is revise_eg:
            align_eg(guitar, soprano, higher)
        if standard is not None:
            standard.update(make_score(guitar, higher, standard=True))
            parts.append(standard)
        updated = make_score(guitar, soprano)
        for key in ('abc-source', 'abc-tab-fingering', 'abc-reader-concert-lines'):
            duet[key] = updated[key]
        for item in parts:
            _, start, end = records[item['title']]
            replacements.append((start, end, encode(item)))
        print(f"Corrected {name} with both sax parts and combined score")
    for start, end, content in sorted(replacements, reverse=True):
        html = html[:start] + content + html[end:]
    html = install_missing(html, standard=True)
    if replacements:
        check = Path(__file__).with_name('check_akustisk_scores.cjs')
        subprocess.run(['node', str(check)], input=html.encode('utf-8'), check=True)
    return match_turnarounds(shuffle_woke(align_eg_theme(tie_woke(inline_views(html)))))


def inline_views(html):
    """Fold reviewed editions into the work. Never remove an independently edited score."""
    edits = []
    for store in SCRIPT.finditer(html):
        if 'tiddlywiki-tiddler-store' not in store['attrs']:
            continue
        records = {t['title']: (t, a, b) for t, a, b in array_items(store['body'])
                   if t.get('title', '').startswith(TITLES)}
        offset = store.start('body')
        for name in TITLES:
            if name not in records or 'abc-score-views' in records[name][0]:
                continue
            if not all(name + suffix in records for suffix in (STANDARD_SUFFIX, SUFFIX)):
                continue
            guitar, start, end = records[name]
            views = []
            for standard, key, label, link, part in (
                (True, 'e', 'E', 'abc-reader-ensemble-e', 'abc-reader-sax-e'),
                (False, 'eb', 'E♭', 'abc-reader-ensemble', 'abc-reader-sax-eb')
            ):
                sax, a, b = records[guitar[part]]
                title = name + (STANDARD_SUFFIX if standard else SUFFIX)
                duet, lo, hi = records[title]
                expected = make_score(guitar, sax, standard)
                if not standard:
                    expected['abc-reader-ensemble-e'] = name + STANDARD_SUFFIX
                if duet != expected or guitar.get(link) != title or sax.get(link) != title:
                    raise ValueError(f'Preserving changed edition: {title}. Review before migration.')
                changes = dict(json.loads(duet['abc-reader-concert-lines']))
                concert = '\n'.join(changes.get(line, line) for line in duet['abc-source'].split('\n'))
                fields = {k: duet[k] for k in (
                    'abc-key', 'abc-meter', 'abc-tabs-config', 'abc-tab-fingering',
                    'abc-tab-voices', 'abc-accompaniment', 'abc-reader-guitar-tab', 'abc-tabs'
                )}
                fields['abc-reader-eb-capo'] = duet.get('abc-reader-eb-capo', '0')
                fields['abc-source'] = concert
                views.append(dict(id='score-' + key, label='Fællespartitur · ' + label + '-dur',
                                  fields=fields, parts={'sax': {'id': 'bb'}}))
                del guitar[link], sax[link]
                edits.append((offset+a, offset+b, encode(sax)))
                # Each generated duet was inserted immediately after the original.
                comma = len(store['body'][:lo].rstrip())-1
                if comma < 0 or store['body'][comma] != ',':
                    raise ValueError('Check the tiddler separator before migration')
                edits.append((offset+comma, offset+hi, ''))
            guitar['abc-score-views'] = encode(views)
            edits.append((offset+start, offset+end, encode(guitar)))
    for start, end, value in sorted(edits, reverse=True):
        html = html[:start] + value + html[end:]
    if edits:
        check = Path(__file__).with_name('check_akustisk_scores.cjs')
        subprocess.run(['node', str(check)], input=html.encode('utf-8'), check=True)
    return html


def tie_woke(html):
    """Tie the open third string into bars 5, 17 and 41 in the reviewed edition."""
    title = 'Woke Up This Morning'
    records = {}
    for store in SCRIPT.finditer(html):
        if 'tiddlywiki-tiddler-store' not in store['attrs']:
            continue
        offset = store.start('body')
        for t, start, end in array_items(store['body']):
            if t.get('title', '').startswith(title):
                records[t['title']] = t, start + offset, end + offset
    if title not in records:
        return html
    guitar = records[title][0]
    names = [title, guitar.get('abc-reader-sax-e'), guitar.get('abc-reader-sax-eb')]
    if not all(name in records for name in names):
        return html
    parts = [records[name][0] for name in names]
    # Protect any musician edits, including manual changes inside the score views.
    fields = [part.get('abc-source') for part in parts]
    fields += [guitar.get(k) for k in ('abc-tab-fingering', 'abc-score-views', 'guitar-tab')]
    if sha256(encode(fields).encode()).hexdigest() != '6982bcdfdc950b7808dd0f6a9202f583eaa37b8c21a61c250582a14461139325':
        return html

    for part in parts:
        lines = part['abc-source'].split('\n')
        systems = [i for i, line in enumerate(lines) if line.startswith('[V:mel]')]
        # The second chorus has a full bar of rest. Use the same continuation
        # as the first chorus, leaving its subsequent phrase and bass intact.
        continuation = lines[systems[1]].partition('|')[0]
        lines[systems[4]] = continuation + '|' + lines[systems[4]].partition('|')[2]
        for system in (0, 3, 10):
            i = systems[system]
            lines[i] = lines[i].removesuffix('2 |') + '2- |'
        part['abc-source'] = '\n'.join(lines)

    # TAB tracks written notes, including tied continuations. Reuse each attack.
    pins = json.loads(guitar['abc-tab-fingering'])
    pins[42], pins[369] = pins[21], pins[348]
    pins.insert(142, pins[123])
    guitar['abc-tab-fingering'] = encode(pins)
    blocks = guitar['guitar-tab'].split('\n\n')
    blocks[0] += '\n~ = overbundet fra forrige takt uden nyt anslag.'
    for i, block in enumerate(blocks):
        if block.startswith(('Takt 05 · A7', 'Takt 17 · A7', 'Takt 41 · A7')):
            blocks[i] = block.replace('M | ', 'M |6').replace('G |-', 'G |~').replace('D |5', 'D |-')
    guitar['guitar-tab'] = '\n\n'.join(blocks)

    views = json.loads(guitar['abc-score-views'])
    for view in views:
        standard = view['id'] == 'score-e'
        sax = parts[1 if standard else 2]
        view['fields']['abc-source'] = combine(guitar['abc-source'], sax['abc-source'],
                                               concert=True, standard=standard)
        view['fields']['abc-tab-fingering'] = make_score(guitar, sax, standard)['abc-tab-fingering']
    guitar['abc-score-views'] = encode(views)
    for part, start, end in sorted((records[name] for name in names), key=lambda r: -r[1]):
        html = html[:start] + encode(part) + html[end:]
    check = Path(__file__).with_name('check_akustisk_scores.cjs')
    subprocess.run(['node', str(check), '--check-ties'], input=html.encode('utf-8'), check=True)
    return html


def align_eg_theme(html):
    """Match the supplied F chart in both choruses. Keep the guitar-only ending."""
    title = 'EG Blues'
    records = {}
    for store in SCRIPT.finditer(html):
        if 'tiddlywiki-tiddler-store' not in store['attrs']:
            continue
        offset = store.start('body')
        for t, start, end in array_items(store['body']):
            if t.get('title', '').startswith(title):
                records[t['title']] = t, start + offset, end + offset
    if title not in records:
        return html
    guitar = records[title][0]
    names = [title, guitar.get('abc-reader-sax-eb'), guitar.get('abc-reader-sax-e')]
    if not all(name in records for name in names):
        return html
    parts = [records[name][0] for name in names]
    fields = [part.get('abc-source') for part in parts]
    fields += [guitar.get(k) for k in ('abc-tab-fingering', 'abc-score-views')]
    if sha256(encode(fields).encode()).hexdigest() != 'b36f63936940fdebae30d5cafde925e973b7314f7b726970351460c7e91ba0b2':
        return html
    # Only replace the musical systems. Keep instrument definitions and metadata.
    for part, systems in zip(parts, (
        """[V:mel] "^Swing" !mp!x8 x3 =G ^GBc2 | [P:1. kor] "E7"e4- e2cB !glissando(![c=g]!glissando)![=d^g] x2 x4 | "E7"x8 "^H/P"(3a_ba =ge =dBA=G | "E7"Ge x e- e6 [Gce]2 [FB=d]!slide![Gce]3 | "E7"x8 x2 c2 e2b=g- |
[V:bass] x16 | E,3 E3 C2 =D3 x4 x | !mf!E,3 E3 C2 =D x6 x | E,E2 x3 C2 =D2 x6 | E,3 E3 C2 =D2 x6 |
[V:mel] "A7"=g6 c2 [=Ge]4 !open!"^Flageoletter XII"[=gbe']4 | "A7"x8 [=Ge']2=d'2 _ba=ge- | "E7"e8 x2 [Gce]2 [FB=d]!slide![Gce]3 | "E7"x8 x2 c2 e2[cg]2 |
[V:bass] !mf!A,3 A3 F2 x4 !open!A4 | !mp!A,3 A3 F2 x8 | E,3 E3 C2 =D2 x6 | E,3 E3 C2 =D2 x6 |
[V:mel] "B9"[c-a]2[c-g]2 [ce]2cB- B2c2 e2f2 | "A9""^H"{/f/8}=g2f2 e2c2 =G2F2 E2CE- | "E7"E8 x2 [Gce]2 [FB=d]!slide![Gce]3 | "E7"x8 "B9sus4"[Ace]2 x =G ^GBc2 ||
[V:bass] !accent!!mf![B,A]8 B,8 | !accent![A,-AB]4 A,4 x8 | !mp!E,3 x3 C2 =D2 x6 | E,3 E3 C2 B,2 x6 ||
[V:mel] [P:2. kor] !mf!"E7"e4- e2cB !glissando(![c=g]!glissando)![=d^g] x2 x4 | "E7"x8 "^H/P"(3a_ba =ge =dBA=G | "E7"Ge x e- e6 [Gce]2 [FB=d]!slide![Gce]3 | "E7"x8 x2 c2 e2b=g- |
[V:bass] E,3 E3 C2 =D3 x4 x | E,3 E3 C2 =D x6 x | E,E2 x3 C2 =D2 x6 | E,3 E3 C2 =D2 x6 |
[V:mel] "A7"=g6 c2 [=Ge]4 !open!"^Flageoletter XII"[=gbe']4 | "A7"x8 [=Ge']2=d'2 _ba=ge- | "E7"e8 x2 [Gce]2 [FB=d]!slide![Gce]3 | "E7"x8 gabc' =d'e'c'b |
[V:bass] !mf!A,3 A3 F2 x4 !open!A4 | A,3 A3 F2 x8 | !mp!E,3 E3 C2 =D2 x6 | E,3 E3 C2 =D x6 x |
[V:mel] "F#m7b5"a2=fg ^f2e=d "B7"^dfB_B AcGF | "Gmaj7"=GAB=d fe^de "F#m7b5"a=gfe "B7b9"dBA=G | "E7"Ge x e- e4 x2 [Gce]2 [FB=d]!slide![Gce]3 | "E7"x8 !accent!!fermata!"B9sus4"[Ace]8 ||
[V:bass] .F2 x6 .B,2 x6 | x8 .F2 x2 .B,2 x2 | .E,2 x4 C2 =D2 x6 | E,3 E3 C2 B,8 ||
[V:mel] [P:Coda] "^Frit · hold igen" "E7"!mf!e4 c'b=g2 (3^geB !accent![=d^ge']3 "A"[cae']3 | "E7/Bb"!accent!!f![_B=ge']2 !accent![=B^ge']4 x3 e3 x4 | "E7"!mp![=dbe']6 x2 !fermata![Gd_be']8 |]
[V:bass] E,4 x12 | x6 B,3 E3 x4 | E6 x2 E,8 |]
""",
        """[V:mel] "^Swing" !mp!z8 z3 _A =Acdc | [P:1. kor] "F7"f4- f2dc _a=a z2 z4 | "F7"z8 (3b=b_b _af _ec_B_A | "F7"=Af z f- f12 | "F7"z8 z2 d2 f2c'_a- |
[V:mel] "Bb7"_a6 d2 f4 z4 | "Bb7"z8 f'2_e'2 =b_b_af- | "F7"f8 z8 | "F7"z8 z2 d2 f2a2 |
[V:mel] "C9"b2a2 f2dc- c2d2 f2g2 | "Bb9"_a2g2 f2d2 _A2G2 F2DF- | "F7"F8 z8 | "F7"z8 "C9sus4"z3 _A =Acdc ||
[V:mel] [P:2. kor] !mf!"F7"f4- f2dc _a=a z2 z4 | "F7"z8 (3b=b_b _af _ec_B_A | "F7"=Af z f- f12 | "F7"z8 z2 d2 f2c'_a- |
[V:mel] "Bb7"_a6 d2 f4 z4 | "Bb7"z8 f'2_e'2 =b_b_af- | "F7"f8 z8 | "F7"z8 =abc'd' _e'f'd'c' |
[V:mel] "Gm7b5"b2^fa g2=f_e "C7"=egc=B _BdAG | "Abmaj7"_ABc_e gf=ef "Gm7b5"_b_agf "C7b9"ecB_A | "F7"=Af z f- f4 z8 | "F7"z8 "C9sus4"z8 ||
[V:mel] [P:Coda] z16 | z16 | z16 |]
""",
        """[V:mel] "^Swing" !mp!z8 z3 =A ^Acdc | [P:1. kor] "F#7"f4- f2dc =a^a z2 z4 | "F#7"z8 (3b=c'b =af =ecB=A | "F#7"Af z f- f12 | "F#7"z8 z2 d2 f2c'=a- |
[V:mel] "B7"=a6 d2 f4 z4 | "B7"z8 f'2=e'2 =c'b=af- | "F#7"f8 z8 | "F#7"z8 z2 d2 f2a2 |
[V:mel] "C#9"b2a2 f2dc- c2d2 f2g2 | "B9"=a2g2 f2d2 =A2G2 F2DF- | "F#7"F8 z8 | "F#7"z8 "C#9sus4"z3 =A ^Acdc ||
[V:mel] [P:2. kor] !mf!"F#7"f4- f2dc =a^a z2 z4 | "F#7"z8 (3b=c'b =af =ecB=A | "F#7"Af z f- f12 | "F#7"z8 z2 d2 f2c'=a- |
[V:mel] "B7"=a6 d2 f4 z4 | "B7"z8 f'2=e'2 =c'b=af- | "F#7"f8 z8 | "F#7"z8 abc'd' =e'f'd'c' |
[V:mel] "G#m7b5"b2=ga ^g2f=e "C#7"^egc=c BdAG | "Amaj7"=ABc=e gf^ef "G#m7b5"b=agf "C#7b9"ecBA | "F#7"Af z f- f4 z8 | "F#7"z8 "C#9sus4"z8 ||
[V:mel] [P:Coda] z16 | z16 | z16 |]
""",
    ), strict=True):
        part['abc-source'] = part['abc-source'].split('% Optakt')[0] + systems
    guitar['abc-tab-fingering'] = (
        '[[[[55,4,5]],[]],[[[56,4,6]],[]],[[[59,3,4]],[]],[[[61,3,6]],[]],[[[64,2,5]],[]],[[[64,2,5]],[]],[[[61,2,2]],[]],[[[59,3,4]],[]],[[[61,3,6],[67,2,8]],[]],[[[62,3,7],[68,2,9]],[]],'
        '[[[69,1,5]],[]],[[[70,1,6]],[]],[[[69,1,5]],[]],[[[67,1,3]],[]],[[[64,1,0]],[]],[[[62,2,3]],[]],[[[59,2,0]],[]],[[[57,3,2]],[]],[[[55,3,0]],[]],[[[56,3,1]],[]],'
        '[[[64,1,0]],[]],[[[64,1,0]],[]],[[[64,1,0]],[]],[[[56,3,1],[61,2,2],[64,1,0]],[]],[[[54,4,4],[59,3,4],[62,2,3]],[]],[[[56,4,6],[61,3,6],[64,2,5]],[]],[[[61,2,2]],[]],[[[64,1,0]],[]],[[[71,1,7]],[]],[[[67,1,3]],[]],'
        '[[[40,6,0]],[]],[[[52,4,2]],[]],[[[49,5,4]],[]],[[[50,4,0]],[]],[[[40,6,0]],[]],[[[52,4,2]],[]],[[[49,5,4]],[]],[[[50,4,0]],[]],[[[40,6,0]],[]],[[[52,4,2]],[]],'
        '[[[49,5,4]],[]],[[[50,4,0]],[]],[[[40,6,0]],[]],[[[52,4,2]],[]],[[[49,5,4]],[]],[[[50,4,0]],[]],[[[67,1,3]],[]],[[[61,2,2]],[]],[[[55,3,0],[64,1,0]],[]],[[[67,3,12],[71,2,12],[76,1,12]],[]],'
        '[[[55,3,0],[76,1,12]],[]],[[[74,1,10]],[]],[[[70,1,6]],[]],[[[69,1,5]],[]],[[[67,1,3]],[]],[[[64,1,0]],[]],[[[64,1,0]],[]],[[[56,3,1],[61,2,2],[64,1,0]],[]],[[[54,4,4],[59,3,4],[62,2,3]],[]],[[[56,4,6],[61,3,6],[64,2,5]],[]],'
        '[[[61,2,2]],[]],[[[64,1,0]],[]],[[[61,2,2],[68,1,4]],[]],[[[45,5,0]],[]],[[[57,3,2]],[]],[[[54,4,4]],[]],[[[57,5,12]],[]],[[[45,5,0]],[]],[[[57,3,2]],[]],[[[54,4,4]],[]],'
        '[[[40,6,0]],[]],[[[52,4,2]],[]],[[[49,5,4]],[]],[[[50,4,0]],[]],[[[40,6,0]],[]],[[[52,4,2]],[]],[[[49,5,4]],[]],[[[50,4,0]],[]],[[[61,2,2],[69,1,5]],[]],[[[61,2,2],[68,1,4]],[]],'
        '[[[61,2,2],[64,1,0]],[]],[[[61,2,2]],[]],[[[59,2,0]],[]],[[[59,2,0]],[]],[[[61,2,2]],[]],[[[64,1,0]],[]],[[[66,1,2]],[]],[[[67,1,3]],[[66,1,2]]],[[[66,1,2]],[]],[[[64,1,0]],[]],'
        '[[[61,2,2]],[]],[[[55,3,0]],[]],[[[54,4,4]],[]],[[[52,4,2]],[]],[[[49,5,4]],[]],[[[52,4,2]],[]],[[[52,4,2]],[]],[[[56,3,1],[61,2,2],[64,1,0]],[]],[[[54,4,4],[59,3,4],[62,2,3]],[]],[[[56,4,6],[61,3,6],[64,2,5]],[]],'
        '[[[57,3,2],[61,2,2],[64,1,0]],[]],[[[55,4,5]],[]],[[[56,4,6]],[]],[[[59,3,4]],[]],[[[61,3,6]],[]],[[[47,5,2],[57,3,2]],[]],[[[47,5,2]],[]],[[[45,5,0],[57,3,2],[59,2,0]],[]],[[[45,5,0]],[]],[[[40,6,0]],[]],'
        '[[[49,5,4]],[]],[[[50,4,0]],[]],[[[40,6,0]],[]],[[[52,4,2]],[]],[[[49,5,4]],[]],[[[47,5,2]],[]],[[[64,2,5]],[]],[[[64,2,5]],[]],[[[61,2,2]],[]],[[[59,3,4]],[]],'
        '[[[61,3,6],[67,2,8]],[]],[[[62,3,7],[68,2,9]],[]],[[[69,1,5]],[]],[[[70,1,6]],[]],[[[69,1,5]],[]],[[[67,1,3]],[]],[[[64,1,0]],[]],[[[62,2,3]],[]],[[[59,2,0]],[]],[[[57,3,2]],[]],'
        '[[[55,3,0]],[]],[[[56,3,1]],[]],[[[64,1,0]],[]],[[[64,1,0]],[]],[[[64,1,0]],[]],[[[56,3,1],[61,2,2],[64,1,0]],[]],[[[54,4,4],[59,3,4],[62,2,3]],[]],[[[56,4,6],[61,3,6],[64,2,5]],[]],[[[61,2,2]],[]],[[[64,1,0]],[]],'
        '[[[71,1,7]],[]],[[[67,1,3]],[]],[[[40,6,0]],[]],[[[52,4,2]],[]],[[[49,5,4]],[]],[[[50,4,0]],[]],[[[40,6,0]],[]],[[[52,4,2]],[]],[[[49,5,4]],[]],[[[50,4,0]],[]],'
        '[[[40,6,0]],[]],[[[52,4,2]],[]],[[[49,5,4]],[]],[[[50,4,0]],[]],[[[40,6,0]],[]],[[[52,4,2]],[]],[[[49,5,4]],[]],[[[50,4,0]],[]],[[[67,1,3]],[]],[[[61,2,2]],[]],'
        '[[[55,3,0],[64,1,0]],[]],[[[67,3,12],[71,2,12],[76,1,12]],[]],[[[55,3,0],[76,1,12]],[]],[[[74,1,10]],[]],[[[70,1,6]],[]],[[[69,1,5]],[]],[[[67,1,3]],[]],[[[64,1,0]],[]],[[[64,1,0]],[]],[[[56,3,1],[61,2,2],[64,1,0]],[]],'
        '[[[54,4,4],[59,3,4],[62,2,3]],[]],[[[56,4,6],[61,3,6],[64,2,5]],[]],[[[68,1,4]],[]],[[[69,1,5]],[]],[[[71,1,7]],[]],[[[73,1,9]],[]],[[[74,1,10]],[]],[[[76,1,12]],[]],[[[73,1,9]],[]],[[[71,1,7]],[]],'
        '[[[45,5,0]],[]],[[[57,3,2]],[]],[[[54,4,4]],[]],[[[57,5,12]],[]],[[[45,5,0]],[]],[[[57,3,2]],[]],[[[54,4,4]],[]],[[[40,6,0]],[]],[[[52,4,2]],[]],[[[49,5,4]],[]],'
        '[[[50,4,0]],[]],[[[40,6,0]],[]],[[[52,4,2]],[]],[[[49,5,4]],[]],[[[50,4,0]],[]],[[[69,1,5]],[]],[[[65,1,1]],[]],[[[68,1,4]],[]],[[[66,1,2]],[]],[[[64,1,0]],[]],'
        '[[[62,2,3]],[]],[[[63,2,4]],[]],[[[66,1,2]],[]],[[[59,2,0]],[]],[[[58,3,3]],[]],[[[57,3,2]],[]],[[[61,2,2]],[]],[[[56,3,1]],[]],[[[54,4,4]],[]],[[[55,3,0]],[]],'
        '[[[57,3,2]],[]],[[[59,2,0]],[]],[[[62,2,3]],[]],[[[66,1,2]],[]],[[[64,1,0]],[]],[[[63,2,4]],[]],[[[64,1,0]],[]],[[[69,1,5]],[]],[[[67,1,3]],[]],[[[66,1,2]],[]],'
        '[[[64,1,0]],[]],[[[63,2,4]],[]],[[[59,2,0]],[]],[[[57,3,2]],[]],[[[55,3,0]],[]],[[[56,3,1]],[]],[[[64,1,0]],[]],[[[64,1,0]],[]],[[[64,1,0]],[]],[[[56,3,1],[61,2,2],[64,1,0]],[]],'
        '[[[54,4,4],[59,3,4],[62,2,3]],[]],[[[56,4,6],[61,3,6],[64,2,5]],[]],[[[57,3,2],[61,2,2],[64,1,0]],[]],[[[54,4,4]],[]],[[[47,5,2]],[]],[[[54,4,4]],[]],[[[47,5,2]],[]],[[[40,6,0]],[]],[[[49,5,4]],[]],[[[50,4,0]],[]],'
        '[[[40,6,0]],[]],[[[52,4,2]],[]],[[[49,5,4]],[]],[[[47,5,2]],[]],[[[64,1,0]],[]],[[[73,1,9]],[]],[[[71,1,7]],[]],[[[67,1,3]],[]],[[[68,1,4]],[]],[[[64,1,0]],[]],'
        '[[[59,2,0]],[]],[[[62,4,12],[68,3,13],[76,1,12]],[]],[[[61,4,11],[69,2,10],[76,1,12]],[]],[[[58,5,13],[67,3,12],[76,1,12]],[]],[[[59,2,0],[68,3,13],[76,1,12]],[]],[[[64,3,9]],[]],[[[62,4,12],[71,2,12],[76,1,12]],[]],[[[56,5,11],[62,4,12],[70,2,11],[76,1,12]],[]],[[[40,6,0]],[]],[[[47,6,7]],[]],'
        '[[[52,5,7]],[]],[[[52,6,12]],[]],[[[40,6,0]],[]]]'
    )
    views = json.loads(guitar['abc-score-views'])
    for view in views:
        standard = view['id'] == 'score-e'
        sax = parts[2 if standard else 1]
        view['fields']['abc-source'] = combine(guitar['abc-source'], sax['abc-source'],
                                               concert=True, standard=standard)
        view['fields']['abc-tab-fingering'] = make_score(guitar, sax, standard)['abc-tab-fingering']
    guitar['abc-score-views'] = encode(views)
    for part, start, end in sorted((records[name] for name in names), key=lambda r: -r[1]):
        html = html[:start] + encode(part) + html[end:]
    check = Path(__file__).with_name('check_akustisk_scores.cjs')
    subprocess.run(['node', str(check), '--check-ties'], input=html.encode('utf-8'), check=True)
    return html


def shuffle_woke(html):
    """Correct the walking bass only in the reviewed third chorus."""
    name = 'Woke Up This Morning'
    records = {}
    for store in SCRIPT.finditer(html):
        if 'tiddlywiki-tiddler-store' not in store['attrs']:
            continue
        offset = store.start('body')
        for t, start, end in array_items(store['body']):
            if t.get('title', '').startswith(name):
                records[t['title']] = t, start + offset, end + offset
    if name not in records:
        return html
    guitar, start, end = records[name]
    fields = [guitar.get(k) for k in ('abc-source', 'abc-tab-fingering', 'abc-score-views')]
    if sha256(encode(fields).encode()).hexdigest() != '6251f1a7fa5a21245f78a3bec16d4b33144bdbeb25b7d798199032ecbabc74f2':
        return html
    lines = guitar['abc-source'].split('\n')
    first = next(i for i, line in enumerate(lines) if '[P:3. kor' in line)
    tonic = 'E,2 x2 G,2 x2 B,2 x2 C2 x2'
    lines[first+1] = '[V:bass] ' + ' | '.join([tonic]*3) + ' |'
    lines[first+3] = lines[first+3].replace('E2 x2 F2 x2 =G,', 'E,2 x2 F,2 x2 =G,')
    # The sixth of B is already played under the high E. Give it to the bass
    # at the same fret, without doubling it in the melody.
    lines[first+4] = lines[first+4].replace('[Ge]2', 'e2')
    lines[first+5] = f'[V:bass] {tonic} | {tonic} | B,2 x2 D2 x2 F2 x2 G2 x2 |'
    lines[first+7] = lines[first+7].replace('E2 x2 G,2 x8 x2', tonic)
    guitar['abc-source'] = '\n'.join(lines)
    pins = json.loads(guitar['abc-tab-fingering'])
    walk = [pins[i] for i in (231,232,233,235)]
    pins[328:330] = walk
    pins.insert(303, [[pins[290][0][0]], []])
    pins[290] = [[pins[290][0][1]], []]
    pins[292:300] = walk*2
    pins[264:266] = [[[[40,6,0]],[]], [[[42,6,2]],[]]]
    pins[227:240] = walk*3
    guitar['abc-tab-fingering'] = encode(pins)
    views = json.loads(guitar['abc-score-views'])
    for view in views:
        standard = view['id'] == 'score-e'
        sax = records[guitar['abc-reader-sax-e' if standard else 'abc-reader-sax-eb']][0]
        view['fields']['abc-source'] = combine(guitar['abc-source'], sax['abc-source'],
                                               concert=True, standard=standard)
        view['fields']['abc-tab-fingering'] = make_score(guitar, sax, standard)['abc-tab-fingering']
    guitar['abc-score-views'] = encode(views)
    html = html[:start] + encode(guitar) + html[end:]
    check = Path(__file__).with_name('check_akustisk_scores.cjs')
    subprocess.run(['node', str(check), '--check-ties', '--shuffle'], input=html.encode(), check=True)
    return html


def match_turnarounds(html):
    """Reuse bars 11-12 of chorus four at the end of chorus three."""
    title = 'Woke Up This Morning'
    records = {}
    for store in SCRIPT.finditer(html):
        if 'tiddlywiki-tiddler-store' not in store['attrs']:
            continue
        offset = store.start('body')
        for t, start, end in array_items(store['body']):
            if t.get('title', '').startswith(title):
                records[t['title']] = t, start + offset, end + offset
    if title not in records:
        return html
    guitar = records[title][0]
    names = [title, guitar.get('abc-reader-sax-eb'), guitar.get('abc-reader-sax-e')]
    if not all(name in records for name in names):
        return html
    parts = [records[name][0] for name in names]
    fields = [guitar.get(k) for k in ('abc-source','abc-tab-fingering','abc-score-views')]
    fields += [p.get('abc-source') for p in parts[1:]]
    if sha256(encode(fields).encode()).hexdigest() != '04e3674a63e449f16ff09fc2add9ee03bb0793f14a84088c9da6eed8d41ee192':
        return html
    for part in parts:
        lines = part['abc-source'].split('\n')
        for voice in ('[V:mel]', '[V:bass]'):
            systems = [i for i,line in enumerate(lines) if line.startswith(voice)]
            if not systems:
                continue
            target, source = systems[9], systems[12]
            lines[target] = lines[target].split('|',1)[0] + '|' + lines[source].split('|',2)[2]
        part['abc-source'] = '\n'.join(lines)
    pins = json.loads(guitar['abc-tab-fingering'])
    # TAB event order is per system, first upper voice, then lower voice.
    pins[309:336] = pins[415:422] + pins[324:328] + pins[432:441]
    guitar['abc-tab-fingering'] = encode(pins)
    views = json.loads(guitar['abc-score-views'])
    for view in views:
        standard = view['id'] == 'score-e'
        sax = parts[2 if standard else 1]
        view['fields']['abc-source'] = combine(guitar['abc-source'], sax['abc-source'],
                                               concert=True, standard=standard)
        view['fields']['abc-tab-fingering'] = make_score(guitar, sax, standard)['abc-tab-fingering']
    guitar['abc-score-views'] = encode(views)
    for part, start, end in sorted((records[name] for name in names), key=lambda r: -r[1]):
        html = html[:start] + encode(part) + html[end:]
    check = Path(__file__).with_name('check_akustisk_scores.cjs')
    subprocess.run(['node', str(check), '--check-ties', '--turnaround'], input=html.encode(), check=True)
    return html
