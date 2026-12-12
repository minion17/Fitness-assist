"""Measure silhouette overlap only; this does not score materials or overall likeness."""
from collections import deque
from pathlib import Path
from PIL import Image
import json

HERE=Path(__file__).parent
def mask(path):
    im=Image.open(path).convert('RGBA')
    assert im.size==(1254,1254)
    w,h=im.size
    bits=bytearray(im.getchannel('A').point([0]*225+[1]*31).tobytes())
    biggest=[]
    for seed in range(w*h):
        if not bits[seed]:continue
        bits[seed]=0;q=deque([seed]);component=[]
        while q:
            v=q.popleft();component.append(v)
            for n in (v-w,v+w,v-1 if v%w else -1,v+1 if v%w!=w-1 else -1):
                if 0<=n<w*h and bits[n]:bits[n]=0;q.append(n)
        if len(component)>len(biggest):biggest=component
    out=bytearray(w*h)
    for n in biggest:out[n]=1
    return out

ref=mask(HERE/'reference.png')
stats={}
for name,file in [('previous_model','baseline-v1.png'),('revised_model','nex-front.png')]:
    m=mask(HERE/file)
    intersection=sum(a&b for a,b in zip(ref,m));union=sum(a|b for a,b in zip(ref,m))
    stats[name]={'silhouette_iou':round(intersection/union,4),'reference_camera':'1254×1254; orthographic 3.762; x=0 z=1.329'}
stats['scope']='Alpha silhouette overlap only. Does not assess materials, eye shape, lighting, hidden surfaces or artistic fidelity.'
(HERE/'silhouette-comparison.json').write_text(json.dumps(stats,indent=2))
print(json.dumps(stats,indent=2))
