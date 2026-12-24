"""Install the Akustisk duet views once. Future plugin syncs keep manual edits."""
import json
from pathlib import Path
import subprocess
from update_abc_plugin import SCRIPT, array_items
from akustisk_parts import combine

TITLES = ('EG Blues', 'Woke Up This Morning')
SUFFIX = ' · Fællespartitur i E♭'


def encode(item):
    return json.dumps(item, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c').replace('\u2028', '\\u2028').replace('\u2029', '\\u2029')


def make_score(guitar, soprano):
    original = guitar['abc-source']
    sax = soprano['abc-source']
    written = combine(original, sax)
    concert = combine(original, sax, concert=True)
    changes = {a: b for a, b in zip(written.splitlines(), concert.splitlines(), strict=True) if a != b}
    if '\n'.join(changes.get(a, a) for a in written.split('\n')) != concert:
        raise ValueError('Ambiguous concert spelling')
    config = json.loads(guitar['abc-tabs-config'])
    if config['preset'] != 'guitar' or config.get('capo', 0):
        raise ValueError('Expected standard guitar tuning without capo')
    config.update(preset='guitareb', tuning='Eb2 Ab2 Db3 Gb3 Bb3 Eb4', capo=0,
                  notation='source', notationExplicit=True)
    positions = json.loads(guitar['abc-tab-fingering'])
    for event in positions:
        for group in event:
            for pos in group:
                if [64, 59, 55, 50, 45, 40][pos[1] - 1] + pos[2] != pos[0]:
                    raise ValueError('Source fingerings do not match standard tuning')
                pos[0] -= 1
    score = {k: guitar[k] for k in (
        'abc-view', 'abc-show-notes', 'abc-tabs', 'abc-bars-per-line',
        'abc-print-bars-per-line', 'abc-reader-use-source', 'abc-reader-guitar-tab',
        'abc-reader-sax-e', 'abc-reader-sax-eb', 'huwiki-import-format') if k in guitar}
    score.update({
        'title': guitar['title'] + SUFFIX,
        'type': 'text/vnd.tiddlywiki', 'tags': 'ABC RepertoireMelodi',
        'text': '<$huwiki-repertoire-piece tiddler=<<currentTiddler>> role="abc"/>',
        'abc-source': written, 'abc-key': 'Eb', 'abc-meter': '4/4',
        'abc-tab-fingering': encode(positions), 'abc-tabs-config': encode(config),
        'abc-tab-voices': 'mel bass',
        'abc-reader-score-mode': 'written', 'abc-reader-guitar-e': guitar['title'],
        'abc-reader-concert-lines': encode(list(changes.items())),
        'abc-accompaniment': encode(dict(enabled=False, metronome=False, bassSource='none',
                                         melodyInstrument='source')),
    })
    return score


def install_scores(html):
    stores = [s for s in SCRIPT.finditer(html) if 'tiddlywiki-tiddler-store' in s['attrs']]
    items = {}
    for store in stores:
        offset = store.start('body')
        for item, start, end in array_items(store['body']):
            if item.get('title', '').startswith(TITLES):
                items[item['title']] = (item, start + offset, end + offset)
    edits = []
    for title in TITLES:
        if title + SUFFIX in items or title not in items:
            continue
        guitar, start, end = items[title]
        if guitar.get('abc-reader-ensemble') or 'abc-reader-sax-eb' not in guitar:
            continue
        soprano, a, b = items[guitar['abc-reader-sax-eb']]
        score = make_score(guitar, soprano)
        guitar['abc-reader-eb-capo'] = '1'
        guitar['abc-reader-ensemble'] = soprano['abc-reader-ensemble'] = score['title']
        edits.extend([(start, end, encode(guitar) + ',' + encode(score)), (a, b, encode(soprano))])
        print(f"Added {score['title']} using the existing soprano and guitar parts")
    for start, end, content in sorted(edits, reverse=True):
        html = html[:start] + content + html[end:]
    if edits:
        check = Path(__file__).with_name('check_akustisk_scores.cjs')
        subprocess.run(['node', str(check)], input=html.encode('utf-8'), check=True)
    return html
