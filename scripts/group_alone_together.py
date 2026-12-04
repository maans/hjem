#!/usr/bin/env python3
"""Group the existing Alone Together staves without replacing any notes."""
import json
from pathlib import Path
import re
from update_abc_plugin import SCRIPT, ATTRIBUTE, array_items, atomic_write

OLD = '%%score 1 2 3 4 5 {6 7} 8 (9 10)'
NEW = '%%score [1 | 2] [3 | 4 | 5] [{6 | 7} 8 (9 10)]'
NAMES = ['Trompet 1', 'Trompet 2', 'Klarinet', 'Tenorsax', 'Barytonsax',
         'Klaver (højre)', 'Klaver (venstre)', 'Bas', 'Trommer']


def grouped(source):
    directive = re.search(r'^%%score[^\n]*', source, re.M)
    if not directive or directive[0] not in (OLD, NEW):
        return None
    header = source.split('\nK:', 1)[0]
    names = re.findall(r'^V:\d+\s+name="([^"]+)"', header, re.M)
    if names != NAMES:
        raise ValueError('Alone Together has different instruments; grouping needs review')
    return source[:directive.start()] + NEW + source[directive.end():]


def update(html):
    edits, found = [], 0
    for store in SCRIPT.finditer(html):
        attrs = {m['name'].lower(): m['value'] for m in ATTRIBUTE.finditer(store['attrs'])}
        if 'tiddlywiki-tiddler-store' not in attrs.get('class', '').split() or attrs.get('type', '').lower() != 'application/json':
            continue
        for item, start, end in array_items(store['body']):
            if not isinstance(item, dict) or item.get('title') != 'Alone Together':
                continue
            old = item.get('abc-source', '')
            source = grouped(old)
            if source is None:
                continue
            found += 1
            if old == source:
                continue
            # Only the score directive changes. Keep later edits and mixer settings.
            item['abc-source'] = source
            encoded = json.dumps(item, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c').replace('\u2028', '\\u2028').replace('\u2029', '\\u2029')
            edits.append((store.start('body') + start, store.start('body') + end, encoded))
    for start, end, encoded in sorted(edits, reverse=True):
        html = html[:start] + encoded + html[end:]
    return html, found


if __name__ == '__main__':
    plans, matches = [], {}
    for path in sorted(Path('wiki').rglob('index.html')):
        old = path.read_text()
        new, count = update(old)
        matches[path] = count
        if new != old:
            plans.append((path, new))
    if matches.get(Path('wiki/bjarke/index.html')) != 1:
        raise SystemExit('Expected the reviewed Alone Together arrangement in Bjarke wiki')
    for path, html in plans:
        atomic_write(path, html.encode())
        print('Grouped Alone Together:', path)
    print('Updated wikis:', len(plans))
