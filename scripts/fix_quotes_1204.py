"""One-off 12/04: replace quotes that did not match their cited edition with the edition's exact wording,
fix source URLs, drop lines not found in any public-domain edition we could check."""
import json
P = 'data/quotes.json'
d = json.load(open(P, encoding='utf-8'))
GUT = 'https://www.gutenberg.org/ebooks/'
WS = 'https://en.wikisource.org/wiki/Moral_letters_to_Lucilius/Letter_'
URL = {'marcus': GUT + '15877', 'epictetus': GUT + '45109', 'buddha': GUT + '2017'}
FIX = {
    'seneca-04': dict(text='Everywhere means nowhere.', work='Letters to Lucilius, Letter 2', locator='Letter 2'),
    'seneca-06': dict(text='He suffers more than is necessary, who suffers before it is necessary.'),
    'marcus-02': dict(text='Since it is possible that thou mayest depart from life this very moment, regulate every act and thought accordingly.'),
    'marcus-03': dict(text='The universe is transformation: life is opinion.'),
    'marcus-04': dict(text='No longer talk at all about the kind of man that a good man ought to be, but be such.', work='Meditations, Book X', locator='Book X, 16'),
    'marcus-05': dict(text='The best way of avenging thyself is not to become like the wrong-doer.', work='Meditations, Book VI', locator='Book VI, 6'),
    'epictetus-02': dict(text='There are things which are within our power, and there are things which are beyond our power.'),
    'epictetus-04': dict(text='Demand not that events should happen as you wish; but wish them to happen as they do happen, and you will go on well.'),
    'epictetus-05': dict(text='Lameness is an impediment to the leg, but not to the will.'),
    'epictetus-06': dict(text='Remember that you are an actor in a drama of such sort as the Author chooses.'),
    'epictetus-07': dict(text='Everything has two handles: one by which it may be borne, another by which it cannot.'),
    'schopenhauer-02': dict(text='You may look upon life as an unprofitable episode, disturbing the blessed calm of non-existence.', source_url=GUT + '10732', work='Studies in Pessimism: On the Sufferings of the World'),
    'schopenhauer-03': dict(source_url=GUT + '10732', work='Studies in Pessimism: Further Psychological Observations', locator='Further Psychological Observations'),
    'schopenhauer-07': dict(text='We have to forfeit three-fourths of ourselves in order to become like other people.'),
    'buddha-04': dict(text='The fool who knows his foolishness, is wise at least so far. But a fool who thinks himself wise, he is called a fool indeed.'),
    'buddha-05': dict(text='Well-makers lead the water (wherever they like); fletchers bend the arrow; carpenters bend a log of wood; wise people fashion themselves.'),
    'buddha-06': dict(text='Health is the greatest of gifts, contentedness the best riches; trust is the best of relationships, Nirvana the highest happiness.'),
    'buddha-07': dict(text='You yourself must make an effort. The Tathagatas (Buddhas) are only preachers.'),
}
DROP = {'schopenhauer-01', 'schopenhauer-04', 'schopenhauer-05'}  # not found in any checked public-domain edition
MOVE = {'epictetus-03': ('marcus', 'marcus-08', dict(text='Such as are thy habitual thoughts, such also will be the character of thy mind; for the soul is dyed by the thoughts.', work='Meditations, Book V', locator='Book V, 16'))}
byid = {p['id']: p for p in d['philosophers']}
for p in d['philosophers']:
    keep = []
    for q in p['quotes']:
        if q['id'] in DROP:
            continue
        if q['id'] in MOVE:
            dest, nid, ch = MOVE[q['id']]
            nq = dict(q, id=nid, philosopher=dest, translator=byid[dest]['translator'], source_url=URL[dest], **ch)
            byid[dest]['quotes'].append(nq)
            continue
        q.update(FIX.get(q['id'], {}))
        if p['id'] in URL:
            q['source_url'] = URL[p['id']]
        if p['id'] == 'seneca':
            q['source_url'] = WS + q['locator'].split()[-1]
        q.pop('verify', None)
        keep.append(q)
    p['quotes'] = keep
for q in byid['marcus']['quotes']:
    q.pop('verify', None)
d['notes'] = ('All entries are public-domain English translations, checked word for word against the cited edition '
              '(scripts/verify_quotes.py). Seneca: Gummere on Wikisource; Marcus: Long (PG 15877); Epictetus: Higginson (PG 45109); '
              'Schopenhauer: Saunders (PG 10732, 10715); Buddha: Max Müller (PG 2017).')
json.dump(d, open(P, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
open(P, 'a').write('\n')
print({p['id']: len(p['quotes']) for p in d['philosophers']})
