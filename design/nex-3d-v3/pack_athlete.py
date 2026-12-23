"""Encode the transparent Blender output for the Nextly mascot."""
from pathlib import Path
from PIL import Image

base = Path(__file__).resolve().parent
cache = base / '__pycache__' / 'athlete-app'
out = base.parents[1] / 'frontend/public/images/mascot/v3'
out.mkdir(parents=True, exist_ok=True)

def frame(name):
    with Image.open(cache / f'{name}.png') as im:
        assert im.mode == 'RGBA' and im.getpixel((0,0))[3] == 0
        return im.copy()

for pose in ['happy','calm','blink','encouraging','sad','rest','workout-done','celebrate']:
    frame(pose).save(out / f'athlete-{pose}.webp',quality=91)
for index,scene in enumerate(['wave','gym','party']):
    frames = [frame(f'{index*39+i:03}') for i in range(39)]
    path = out / f'athlete-{scene}.webp'
    frames[0].save(path,save_all=True,append_images=frames[1:],duration=[67,66,67]*13,
                   loop=1,quality=85,method=4)
    with Image.open(path) as im:
        assert im.n_frames==39
        elapsed=0
        for i in range(im.n_frames):
            im.seek(i)
            assert im.getpixel((0,0))[3]==0
            elapsed+=im.info['duration']
        assert elapsed==2600
        print(scene,im.n_frames,elapsed,path.stat().st_size)
