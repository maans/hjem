#!/usr/bin/env python3
"""Publish the reviewed Easy Money chart to the three Birdland music desks."""
import hashlib
import json
from pathlib import Path
from urllib.parse import quote

from publish_birdland_library import read, patch
from update_abc_plugin import atomic_write

ROOT = Path(__file__).resolve().parents[1]
WIKIS = ('wiki/bjarke/index.html', 'wiki/birdland/index.html', 'wiki/birdland/guitar/index.html')


def add_home_card(body, title):
    card_id = 'id="bjarke-easy-money"'
    if card_id in body:
        return body
    caption = 'Benny Carter · arr. Rory Mosher · 128 takter.'
    heading = '!! [[Easy Money|' + title + ']]'
    card = '\n'.join((
        '<div class="bj-forside" ' + card_id + '>',
        '<p class="bj-overlinje">BIRDLAND · BIGBANDSWING</p>',
        '<h2>Easy Money</h2>',
        '<p>' + caption + '</p>',
        '<div class="bj-knapper">[[Åbn partituret|' + title + ']] [[Åbn nodebogen|Repertoire – Nodebog]]</div>',
        '</div>',
    ))
    for old in (heading + '\n\n' + caption, heading):
        if old in body:
            return body.replace(old, card, 1)
    marker = '!! Ved dirigentpulten'
    if marker in body:
        return body.replace(marker, card + '\n\n' + marker, 1)
    return body.rstrip() + '\n\n' + card


def update(html, source, revision, site):
    rows = read(html)
    title = source['title']
    old = rows.get(title, {})
    changes = {}
    if old.get('repertoire-score-revision') != revision:
        score = {**old, **source, 'repertoire-score-revision': revision}
        if site != WIKIS[0]:
            score['repertoire-work-title'] = 'Easy Money'
        changes[title] = score
    if site == WIKIS[0]:
        home = rows['Bjarkes nodepult']
        body = add_home_card(home['text'], title)
        if body != home['text']:
            changes[home['title']] = dict(home, text=body)
        orchestra = 'Repertoire/Orkestre/Start'
        item = 'Repertoire/Poster/'+quote(orchestra,safe='')+'/'+quote(title,safe='')
        if item not in rows:
            changes[item] = {'title': item, 'type': 'text/vnd.tiddlywiki',
                             'repertoire-kind': 'orchestra-item', 'orchestra-title': orchestra, 'music-title': title}
    else:
        piece = dict(rows['Easy Money'])
        piece['repertoire-score-source'] = title
        for key in ('text', 'repertoire-original-text'):
            if key in piece:
                piece[key] = piece[key].replace('Fuldt orkesterpartitur mangler. ', '')
        changes[piece['title']] = piece
    return patch(html, changes)


def main():
    data = (ROOT/'scripts/scores/easy-money.json').read_bytes()
    source = json.loads(data)
    revision = hashlib.sha256(data).hexdigest()
    for site in WIKIS:
        path = ROOT/site
        html = path.read_bytes().decode('utf-8')
        updated = update(html, source, revision, site)
        if updated != html:
            atomic_write(path, updated.encode('utf-8'))
            print('Updated', site)


if __name__ == '__main__':
    main()
