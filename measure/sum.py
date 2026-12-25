import json,sys,glob,os,statistics as st
def m(e): return e['args'].get('data',{}).get('message') or e['args'].get('data',{}).get('name')
print("%-22s %-7s %6s | %5s %7s %8s %6s %6s %6s"%("sample","phase","total","draws","drawms","blurms","backlg","own","encode"))
agg={}
for f in sorted(glob.glob(sys.argv[1]+'/*.trace.json')):
    ev=json.load(open(f)); mk={m(e):e['ts'] for e in ev if e['name']=='TimeStamp'}
    ev=[e for e in ev if e['ph']=='X' and 'dur' in e]
    names=[('barrier','pw-barrier','pw-first'),('first','pw-first','pw-second'),('second','pw-second','pw-third'),('third','pw-third','pw-end')]
    steps=json.load(open(f.replace('trace','steps')))
    for p,a,b in names:
        if a not in mk or b not in mk: continue
        s,t=mk[a],mk[b]
        enc=[e for e in ev if 'ScreenshotCaptured' in json.dumps(e.get('args',{})) and 'ThreadPool' in e['name'] and s<=e['ts']<=t]
        stop=enc[0]['ts'] if enc else t
        dr=[e for e in ev if e['name']=='DisplayScheduler::DrawAndSwap' and e['dur']>20000 and e['ts']+e['dur']>s and e['ts']<stop]
        bl=[max((q['dur'] for q in ev if q['name']=='SoftwareRenderer::DoDrawQuad' and d['ts']<=q['ts']<=d['ts']+d['dur']),default=0) for d in dr]
        back=(max(dr[-1]['ts'],s)-s)/1000 if dr else 0
        own=dr[-1]['dur']/1000 if dr else 0
        r=((t-s)/1000,len(dr),sum(min(d['dur'],d['ts']+d['dur']-s) for d in dr)/1000,sum(bl)/1000,back,own,sum(e['dur'] for e in enc)/1000)
        agg.setdefault(p,[]).append(r)
        print("%-22s %-7s %6.0f | %5d %7.0f %8.0f %6.0f %6.0f %6.0f %s"%((os.path.basename(f)[:-11],p)+r+((steps[p].get('error') or '')[:60].replace('\n',' '),)))
for p,v in agg.items(): print("MEDIAN",p,"n=%d"%len(v),[round(st.median(x)) for x in zip(*v)],"max",[round(max(x)) for x in zip(*v)])
