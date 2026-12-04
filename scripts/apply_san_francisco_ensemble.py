#!/usr/bin/env python3
"""Install the reviewed San Francisco score; preserve unrelated tiddlers and later edits."""
from pathlib import Path
import argparse,json,re
from update_abc_plugin import SCRIPT,ATTRIBUTE,array_items,atomic_write
ROOT=Path(__file__).resolve().parents[1]
TARGETS=('wiki/bjarke/index.html','wiki/birdland/index.html','wiki/birdland/guitar/index.html')
def entries(s):
 for m in SCRIPT.finditer(s):
  attrs={x['name'].lower():x['value'] for x in ATTRIBUTE.finditer(m['attrs'])}
  if 'tiddlywiki-tiddler-store' in attrs.get('class','').split() and attrs.get('type','').lower()=='application/json':
   for t,a,b in array_items(m['body']):yield t,m.start('body')+a,m.start('body')+b
def encode(t):return json.dumps(t,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c').replace('\u2028','\\u2028').replace('\u2029','\\u2029')
def put(s,t):
 found={v['title']:(v,a,b) for v,a,b in entries(s)}
 if t['title'] in found:
  _,a,b=found[t['title']];return s[:a]+encode(t)+s[b:]
 last=list(entries(s))[-1][2];return s[:last]+','+encode(t)+s[last:]
def presentation(s,bjarke=False):
 title='I Left My Heart in San Francisco';view='$:/SanFrancisco/Partiturvisning'
 found={t['title']:t for t,_,_ in entries(s)};score=found[title]
 if score.get('san-francisco-presentation')!='2':
  pdf='https://xn--mns-ula.dk/wiki/birdland/pdf/i-left-my-heart-in-san-francisco.pdf'
  old=score.get('text','');widget='<$huwiki-abc tiddler=<<currentTiddler>> view="minimal"/>'
  piece='<$huwiki-repertoire-piece tiddler="I Left My Heart in San Francisco" role="abc"/>'
  if '{{'+view+'}}' in old:old=old.replace('{{'+view+'}}',widget,1)
  if old and widget not in old:raise ValueError('Unexpected score view before adding native view choice')
  score={**score,'text':old.replace(widget,piece,1) if old else piece,'music-template':'off','san-francisco-presentation':'2','repertoire-score-pdf':pdf}
  if bjarke:score.update({'repertoire-kind':'piece','repertoire-pdf':pdf,'repertoire-sheet-format':'abc'})
  s=put(s,score)
 if bjarke:
  if '$:/config/maans/repertoire/pdf-viewer' not in found:
   s=put(s,{'title':'$:/config/maans/repertoire/pdf-viewer','type':'text/plain','text':'https://xn--mns-ula.dk/wiki/birdland/pdf-viewer/'})
  guide=json.loads((ROOT/'scripts/scores/bjarke-san-francisco-guide.json').read_text())
  found={t['title']:t for t,_,_ in entries(s)}
  for t in guide:
   if t['title'] not in found:s=put(s,t)
  home=found['Bjarkes nodepult']
  if not home.get('san-francisco-example'):
   intro='''<div class="bj-forside">
<p class="bj-overlinje">BIRDLAND · PARTITUR OG ØVNING</p>
<h2>I Left My Heart in San Francisco</h2>
<p>17 stemmer · slow swing · din stemme, din sektion eller hele orkestret.</p>
<div class="bj-knapper">[[Åbn partituret|I Left My Heart in San Francisco]] [[Prøv mulighederne|Prøv partituret – I Left My Heart in San Francisco]]</div>
</div>

'''
   text=home['text'].replace('Forge Repertoire er en testversion. Alle 104 takter er importeret. Blæsereksemplerne er kontrolleret mod MusicXML-filen. Instrumenterne følger stemmerne. Trommerne vises samlet på ét femlinjet system.','Alone Together har 104 takter. Trommerne vises samlet på ét femlinjet system.')
   s=put(s,{**home,'text':intro+text,'san-francisco-example':'1'})
 return s

def repertoire_membership(s):
 title='I Left My Heart in San Francisco'
 found={t['title']:t for t,_,_ in entries(s)}
 orchestras=[t for t in found.values() if t.get('repertoire-kind')=='orchestra' and t.get('name','').casefold()=='birdland']
 for orchestra in orchestras:
  orchestra_title=orchestra['title']
  if any(t.get('repertoire-kind')=='orchestra-item' and t.get('orchestra-title')==orchestra_title and t.get('music-title')==title for t in found.values()):
   continue
  from urllib.parse import quote
  encode_id=lambda value:quote(value,safe="-_.!~*'()")
  item_title='Repertoire/Poster/'+encode_id(orchestra_title)+'/'+encode_id(title)
  if item_title in found:raise ValueError('Repertoire item id belongs to another record: '+item_title)
  s=put(s,{'title':item_title,'repertoire-kind':'orchestra-item','orchestra-title':orchestra_title,
   'music-title':title,'repertoire-key':'','repertoire-tempo':'','repertoire-form':'',
   'repertoire-instrumentation':'','repertoire-cues':'','text':''})
 return s

def install(s,data,score):
 found={t['title']:(t,a,b) for t,a,b in entries(s)};old=found.get(score['title'],({},0,0))[0]
 if old.get('abc-ensemble-data'):
  if old['abc-ensemble-data'] not in found:raise ValueError('Existing ensemble score has missing data')
  return s # Saved notation, mixer settings and structured edits are authoritative.
 if data['title'] in found:raise ValueError('Unattached score data already exists; review before replacing')
 merged={**old,**score};merged['tags']=' '.join(dict.fromkeys((old.get('tags','')+' '+score['tags']).split()))
 if old:
  if '<$huwiki-repertoire-piece ' not in old.get('text',''):raise ValueError('Unexpected existing San Francisco view; review before replacing')
  merged['text']=re.sub(r'<\$huwiki-repertoire-piece\b[^>]*?/>','<$huwiki-abc tiddler=<<currentTiddler>> view="minimal"/>',old['text'],count=1)
  merged['music-template']='off';merged['repertoire-sheet-format']='abc';_,a,b=found[score['title']];s=s[:a]+encode(merged)+s[b:]
 last=list(entries(s))[-1][2];insert=[data]+([] if old else [merged]);s=s[:last]+','+','.join(encode(t) for t in insert)+s[last:]
 after={t['title']:t for t,_,_ in entries(s)}
 for title,(t,_,_) in found.items():
  if title!=score['title'] and after[title]!=t:raise ValueError('Unrelated tiddler changed: '+title)
 return s
if __name__=='__main__':
 parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--check',action='store_true');args=parser.parse_args()
 data,score=json.loads((ROOT/'scripts/scores/san-francisco-ensemble.json').read_text());planned=[]
 for name in TARGETS:
  path=ROOT/name;original=path.read_text();updated=repertoire_membership(presentation(install(original,data,score),bjarke=name=='wiki/bjarke/index.html'))
  if args.check and original!=updated:raise SystemExit(name+': ensemble score missing')
  if original!=updated:planned.append((path,updated.encode()))
 for path,content in planned:atomic_write(path,content)
 print('San Francisco: three wikis verified; existing edits preserved;',len(planned),'installed')
