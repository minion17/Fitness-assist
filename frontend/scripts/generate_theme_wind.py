"""Deterministic, original alpha-matte animation: fine moving dust, no UI pixels.
Requires Pillow and numpy only for regeneration; the two PNGs are checked in.
"""
from pathlib import Path
import numpy as np
from PIL import Image

W, H, N, GRID = 240, 440, 36, 6
out = Path(__file__).resolve().parents[1] / 'src'
rng = np.random.default_rng(20261226)
threshold = rng.random((H, W), dtype=np.float32)
# A few adjacent grains share threshold, giving organic flecks without big dots.
cluster = rng.random((H, W)) < .12
threshold = np.where(cluster, np.roll(threshold, 1, axis=1), threshold)
y = np.arange(H)[:, None] / H
x = np.arange(W)[None, :] / (W - 1)
warp = .035*np.sin(y*17.8) + .019*np.sin(y*36.1+1.6)
distance = np.clip(1-x+warp, 0, 1)
rtl = np.zeros((H*GRID, W*GRID), dtype=np.uint8)
ltr = np.zeros_like(rtl)
for i in range(N):
    t = i/(N-1)
    local = np.clip((t - distance*.50)/.50, 0, 1)
    # Linear arrival time by column; a long, dwindling tail of old-theme dust.
    coverage = 1-(1-local)**2.4
    noise = np.roll(threshold, -i*2, axis=1)
    # Quantize to 16 alpha levels for a small PNG. Neither source screenshot is embedded.
    alpha = np.clip((coverage-noise)*11+.5, 0, 1)
    alpha = np.where(local<=0,0,np.where(local>=1,1,alpha))
    frame = np.rint(alpha*15).astype(np.uint8)
    if i == 0: frame.fill(0)
    if i == N-1: frame.fill(15)
    row,col=divmod(i,GRID)
    rtl[row*H:(row+1)*H,col*W:(col+1)*W]=frame
    ltr[row*H:(row+1)*H,col*W:(col+1)*W]=frame[:,::-1]
    if i in (0,8,17,26,35): print('frame', i, 'coverage', round(float(frame.mean()/15),3), 'right',round(float(frame[:, -60:].mean()/15),3),'left',round(float(frame[:,:60].mean()/15),3))
for direction,sheet in [('rtl',rtl),('ltr',ltr)]:
    image=Image.fromarray(sheet).convert('P')
    image.putpalette([255,255,255]*256)
    image.save(out/f'theme-wind-{direction}.png', transparency=bytes([i*17 for i in range(16)]),bits=4,optimize=True)
    with Image.open(out/f'theme-wind-{direction}.png') as read:
        a=np.array(read.convert('RGBA'))[:,:,3]
        assert a[:H,:W].max()==0 and a[-H:,-W:].min()==255
        print(direction, read.size,(out/f'theme-wind-{direction}.png').stat().st_size)
