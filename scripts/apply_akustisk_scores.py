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
        if guitar.get(link) or guitar.get(part) not in items:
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
        if edition(*parts) != original:
            continue
        guitar, soprano, higher, duet = parts
        revise(guitar, soprano, higher)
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
    return html
