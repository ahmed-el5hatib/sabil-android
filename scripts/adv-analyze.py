import json, sys, statistics

lines = json.load(open('/workspace/core2/src/shared/content/qcf4/lines.json'))

def print_rows(p):
    d = lines.get(str(p))
    if not d: return None
    rows = d['lines'] if isinstance(d, dict) else d
    out = []
    for r in rows:
        if isinstance(r, list) and len(r) >= 3:
            out.append(r[2] - r[1])
    return out

data = {}
for line in open(sys.argv[1], encoding='utf-8', errors='replace'):
    i = line.find('QCFFIXED ')
    if i < 0: continue
    try: d = json.loads(line[i+9:])
    except Exception: continue
    data[d['page']] = d

print('pages with data:', len(data))
TOL = 0.005
results = []
for p in sorted(data):
    pr = print_rows(p)
    if not pr: continue
    rows = data[p]['rows']
    pairs = [(i, w) for i, w in rows if i < len(pr) and w > 0 and pr[i] > 0]
    if len(pairs) < 5: continue
    ratios = [pr[i]/w for i, w in pairs]
    lo, hi = min(ratios), max(ratios)
    s = (lo + hi) / 2.0
    res = [(abs(s*w - pr[i]) / pr[i], i) for i, w in pairs]
    worst = max(res)
    results.append({'page': p, 'rows': len(pairs), 'spread': hi/lo, 's': s,
                    'max_rel_resid': worst[0], 'median_rel_resid': statistics.median(r for r, _ in res),
                    'raw_max': max(abs(w - pr[i]) / pr[i] for i, w in pairs)})
results.sort(key=lambda r: -r['max_rel_resid'])
print(f"{'page':>5} {'rows':>5} {'spread':>7} {'scalar':>7} {'maxres':>7} {'medres':>7} {'rawmax':>7}")
for r in results:
    print(f"{r['page']:>5} {r['rows']:>5} {r['spread']:7.4f} {r['s']:7.4f} {r['max_rel_resid']*100:6.2f}% {r['median_rel_resid']*100:6.2f}% {r['raw_max']*100:6.2f}%")
ok = [r for r in results if r['max_rel_resid'] <= TOL]
print()
print(f"pages: {len(results)}  within {TOL*100:.1f}% after one scalar: {len(ok)}  needing per-row: {len(results)-len(ok)}")
if results:
    med = statistics.median(r['max_rel_resid'] for r in results)
    worst = results[0]
    print(f"median max-residual {med*100:.2f}%  worst page {worst['page']} at {worst['max_rel_resid']*100:.2f}%  ({worst['max_rel_resid']/med:.1f}x median)")
