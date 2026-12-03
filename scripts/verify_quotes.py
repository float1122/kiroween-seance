"""Check every quote in data/quotes.json appears word for word in the edition its source_url cites.
Punctuation, case, whitespace and footnote markers like [A] are ignored; words must match exactly.
Usage: python3 scripts/verify_quotes.py <cache_dir>   (cache holds pg<ID>.txt and seneca-ws-<N>.txt)"""
import json, re, sys, os

def norm(s):
    s = re.sub(r'\[[A-Z0-9]{1,2}\]', ' ', s.replace('﻿', ''))
    s = s.replace('’', "'").replace('_', ' ')
    return re.sub(r'\s+', ' ', re.sub(r"[^\w\s]", ' ', s)).strip().lower()

def cache_file(url, cache):
    m = re.search(r'gutenberg\.org/ebooks/(\d+)$', url)
    if m:
        return os.path.join(cache, f'pg{m.group(1)}.txt')
    m = re.search(r'wikisource\.org/wiki/Moral_letters_to_Lucilius/Letter_(\d+)$', url)
    if m:
        return os.path.join(cache, f'seneca-ws-{m.group(1)}.txt')
    return None

cache = sys.argv[1]
data = json.load(open('data/quotes.json', encoding='utf-8'))
seen, bad = {}, 0
for p in data['philosophers']:
    for q in p['quotes']:
        f = cache_file(q['source_url'], cache)
        if not f or not os.path.exists(f):
            bad += 1; print('NO SOURCE', q['id'], q['source_url']); continue
        if f not in seen:
            seen[f] = norm(open(f, encoding='utf-8', errors='replace').read())
        if norm(q['text']) in seen[f]:
            print('OK  ', q['id'])
        else:
            bad += 1; print('MISS', q['id'], q['source_url'])
total = sum(len(p['quotes']) for p in data['philosophers'])
print(f'{total - bad}/{total} verbatim')
sys.exit(1 if bad else 0)
