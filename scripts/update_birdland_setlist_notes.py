"""Update Birdland setlist pages without rebuilding the repertoire or plugins."""
import json,re
from pathlib import Path
from urllib.parse import quote

ROOT=Path(__file__).resolve().parents[1]
STORE=re.compile(r'(<script\b[^>]*class=["\'][^"\']*\btiddlywiki-tiddler-store\b[^"\']*["\'][^>]*>)([\s\S]*?)(</script>)')


def add_guitar_abc(index, setlist, item, piece, variants):
    defaults = {
        'type': 'text/vnd.tiddlywiki', 'music-template': 'off',
        'repertoire-work-title': piece['title'], 'abc-rhythm-playback': 'written',
        'abc-view': 'minimal', 'abc-meter': '4/4', 'abc-key': 'Cm', 'abc-tempo': '144',
        'abc-accompaniment': json.dumps({
            'enabled': False, 'style': 'swing', 'melodyInstrument': 'source',
            'backingModes': {'bass': 'mute', 'chords': 'mute', 'drums': 'mute'},
        }),
    }
    for role, field in [('guitar', 'repertoire-chord-stabs-source'), ('piano', 'repertoire-score-source')]:
        variant = variants[role]
        title = variant['title']
        path = ROOT / 'wiki/birdland/guitar' / variant['file']
        url = f"https://xn--mns-ula.dk/wiki/birdland/guitar/{variant['file']}"
        old = index.get(title, {})
        index[title] = {
            **defaults, **old, 'title': title, 'caption': variant['caption'],
            'abc-title': variant['caption'], 'repertoire-abc-label': variant['caption'],
            'abc-source': path.read_text(),
            'text': f'<$huwiki-abc tiddler="{title}" view="minimal"/>\n\n[ext[Hent ABC|{url}]]\n',
        }
        piece[field] = title

    start = f'<$huwiki-repertoire-piece tiddler="{piece["title"]}"/>'
    piece['text'] = piece['text'].replace(start, start[:-2] + ' role="chord-stabs"/>', 1)
    overrides = json.loads(setlist.get('repertoire-overrides', '{}'))
    preference = overrides.setdefault(item, {})
    preference.setdefault('sourceRole', 'chord-stabs')
    preference.setdefault('sheetFormat', 'abc')
    setlist['repertoire-overrides'] = json.dumps(overrides, ensure_ascii=False)


def add_score_draft(index, piece, draft):
    title = draft['title']
    path = ROOT / 'wiki/birdland' / draft['file']
    source = path.read_text()
    if not source.startswith('X:') or '%%score ' not in source:
        raise ValueError(f'Invalid ABC score: {path.name}')
    score = re.search(r'^%%score\s+([^\n]+)', source, re.MULTILINE)
    voices = re.findall(r'[^\s\[\]{}()|]+', score[1])
    volumes = draft['voice_volumes']
    if set(voices) != set(volumes):
        raise ValueError(f'Provide a mixer volume for every voice in {path.name}')
    mixer = json.loads(index.get(title, {}).get('abc-accompaniment', '{}'))
    mixer.setdefault('enabled', False)
    mixer.setdefault('melodyInstrument', 'source')
    voice_settings = mixer.setdefault('voiceSettings', {})
    for position, voice in enumerate(voices):
        voice_settings.setdefault(str(position), {}).setdefault('volume', volumes[voice])
    index[title] = {
        **index.get(title, {}), 'title': title,
        'type': 'text/vnd.tiddlywiki', 'music-template': 'off',
        'abc-title': title, 'abc-view': 'minimal',
        'abc-rhythm-playback': 'written', 'abc-meter': '4/4', 'abc-key': 'Cm',
        'abc-tempo': '144', 'abc-source': source,
        'abc-accompaniment': json.dumps(mixer),
        'abc-staff-groups': json.dumps(draft['staff_groups'], ensure_ascii=False),
        'text': (
            f"''{draft['proofread']}''\n\n"
            '[[Se originalpartituret|Stolen Moments]].\n\n'
            'Bas og trommer spiller en enkel øverytme i de åbne solopassager.\n\n'
            f'<$huwiki-abc tiddler="{title}" view="minimal"/>\n\n'
            f'[ext[Hent ABC-kladden|https://xn--mns-ula.dk/wiki/birdland/{draft["file"]}]]\n'
        ),
    }
    link = f'[[Åbn bigband-ABC (kladde)|{title}]]'
    if link not in piece['text']:
        piece['text'] = f'{link}\n\n{piece["text"]}'


def publish_rehearsal(index, event, role):
    date = event['date']
    name = f"{date} · {event['event']}"
    page_title = f'Nodemappe · {name}'
    set_title = f"Birdland/Nodemapper/{event['id']}"
    orchestra = 'Repertoire/Orkestre/Start'
    home_title = {'score': 'Birdlands orkesterwiki', 'guitar': 'Birdland · Guitar'}[role]
    items = {
        row['music-title']: row['title'] for row in index.values()
        if row.get('repertoire-kind') == 'orchestra-item' and row.get('orchestra-title') == orchestra
    }
    ordered_titles = [title for section in event['sets'] for title in section['items']]
    setlist = index.get(set_title, {}).copy()
    setlist.update({
        'title': set_title, 'type': 'text/vnd.tiddlywiki', 'text': '',
        'repertoire-kind': 'setlist', 'orchestra-title': orchestra, 'name': name,
        'repertoire-event-date': date, 'repertoire-event': event['event'],
        'repertoire-programme-status': event['programme_status'],
        'repertoire-order-status': event['order_status'],
        'repertoire-sections': json.dumps(event['sets'], ensure_ascii=False),
        'description': event['notes'],
        'list': ' '.join(
            f'[[{item}]]' if any(char.isspace() for char in item) else item
            for item in (items[title] for title in ordered_titles)
        ),
    })
    setlist.setdefault('repertoire-source-role', role)
    setlist.setdefault('repertoire-sheet-format', 'pdf')
    index[set_title] = setlist

    other_wiki = 'https://xn--mns-ula.dk/wiki/birdland/'
    if role == 'score':
        other_wiki += 'guitar/'
    other_label = 'Guitarwikiens øvesæt' if role == 'score' else 'Orkesterwikiens øvesæt'
    cross_link = f'<a href="{other_wiki}#{quote(page_title)}">{other_label}</a>'
    source_links = '\n'.join(f'* {row}' for row in event['sources'][role])
    index[page_title] = {
        'title': page_title, 'type': 'text/vnd.tiddlywiki', 'tags': 'BirdlandNodemappe',
        'text': (
            f"! {name}\n\n{event['notes']}\n\n{cross_link}\n\n"
            f'<$huwiki-repertoire-book setlist="{set_title}"/>\n\n'
            f'!! Noder og stemmer\n\n{source_links}\n'
        ),
    }

    for title, source in event.get('piece_sources', {}).get(role, {}).items():
        piece = index[title]
        for field in ('text', 'repertoire-original-text'):
            piece[field] = piece[field].replace('Partitur mangler i det delte materiale.', source, 1)

    if role == 'score':
        for title, draft in event.get('score_drafts', {}).items():
            add_score_draft(index, index[title], draft)

    if role == 'guitar':
        for title, chart in event.get('guitar_charts', {}).items():
            piece = index[title]
            path = chart['path']
            if not (ROOT / 'wiki/birdland/guitar' / path).is_file():
                raise ValueError(f'Guitar chart not found: {path}')
            url = f'https://xn--mns-ula.dk/wiki/birdland/guitar/{path}'
            piece['repertoire-pdf'] = path
            piece['repertoire-guitar-pdf'] = url
            piece['repertoire-sheet-format'] = 'pdf'
            tags = piece.get('tags', '').split()
            if 'BirdlandGuitarPDF' not in tags:
                piece['tags'] = ' '.join([*tags, 'BirdlandGuitarPDF'])
            source = f"{chart['note']}\n\n[ext[Åbn guitarøvearket som PDF|{url}]]"
            original = piece.get('repertoire-original-text', '').rstrip()
            if source not in original:
                piece['repertoire-original-text'] = '\n\n'.join(filter(None, (original, source)))
                if '</details>' not in piece['text']:
                    piece['text'] = f"{piece['text'].rstrip()}\n\n{source}\n"
                else:
                    piece['text'] = piece['text'].replace('</details>', f'{source}\n\n</details>', 1)
            if chart.get('abc'):
                add_guitar_abc(index, setlist, items[title], piece, chart['abc'])

    archive = index['Nodemapper']
    archive_link = f'* [[{name}|{page_title}]]'
    if archive_link not in archive['text']:
        before, separator, after = archive['text'].partition('\n\nNordjysk Bigband Dag')
        archive['text'] = f'{before.rstrip()}\n{archive_link}{separator}{after}'.rstrip() + '\n'

    home = index[home_title]
    catalog = '\n\n!! ' + ('Partiturer i Bjarkes drev' if role == 'score' else 'Guitarcharts')
    header, separator, remainder = home['text'].partition(catalog)
    navigation, rehearsal_start, _ = header.partition('\n\n<div class="bird-head">')
    if not separator or not rehearsal_start:
        raise ValueError(f'Cannot locate the current rehearsal on {home_title}')
    songs = '\n'.join(f'# [[{title}]]' for title in ordered_titles)
    home['text'] = (
        f'{navigation}{rehearsal_start}\n<h2>{event["display_date"]}</h2>\n'
        f'<p>{event["home_subtitle"]}</p>\n</div>\n\n{songs}\n\n'
        f'<div class="bird-links">\n[[Åbn øvelistens nodemappe|{page_title}]] · {cross_link}\n</div>'
        f'{separator}{remainder}'
    )


def update(path,events):
    changed=0
    def replace(match):
        nonlocal changed
        rows=json.loads(match[2]);before=json.loads(json.dumps(rows));index={r['title']:r for r in rows}
        allowed=set()
        for event in events:
            if event.get('sources'):
                continue
            sid='Birdland/Nodemapper/'+event['id']
            if sid not in index:continue
            title='Nodemappe · '+event['date']+' · '+event['event']
            note=event.get('notes','')
            previous=index[sid].get('description','')
            if note==previous:continue
            index[sid]['description']=note
            allowed.add((sid,'description'))
            if title in index:
                page=index[title];body=page.get('text','')
                marker='<$huwiki-repertoire-book setlist="'+sid+'"/>'
                if marker not in body:raise ValueError('Unexpected setlist page: '+title)
                if previous and previous in body:
                    page['text']=body.replace(previous+'\n\n',note+'\n\n' if note else '',1)
                else:
                    raise ValueError('Setlist note differs from the reviewed source: '+title)
                allowed.add((title,'text'))
        for old,new in zip(before,rows):
            assert old['title']==new['title']
            for field in set(old)|set(new):
                if (old['title'],field) not in allowed:assert old.get(field)==new.get(field),(old['title'],field)
        for event in events:
            if event.get('sources') and 'Nodemapper' in index:
                role = 'guitar' if path.parent.name == 'guitar' else 'score'
                publish_rehearsal(index, event, role)
        rows=list(index.values())
        if rows==before:return match[0]
        changed+=1
        return match[1]+json.dumps(rows,ensure_ascii=False).replace('<','\\u003c')+match[3]
    original=path.read_text();result=STORE.sub(replace,original)
    if changed:path.write_text(result)
    return changed

if __name__=='__main__':
    events=json.loads((ROOT/'scripts/birdland-setlists.json').read_text())['events']
    for relative in ('wiki/birdland/index.html','wiki/birdland/guitar/index.html'):
        path=ROOT/relative
        print(relative,update(path,events),'stores updated')
        assert update(path,events)==0,'Setlist descriptions must be idempotent'
