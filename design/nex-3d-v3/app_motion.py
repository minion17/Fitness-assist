"""After app_render.py run with Python + Pillow and ffmpeg with libvpx."""
from pathlib import Path
import subprocess
from PIL import Image

base = Path(__file__).resolve().parent
cache = base / '__pycache__' / 'nex-frames'
cache.mkdir(parents=True, exist_ok=True)
out = base.parents[1] / 'frontend/public/images/mascot/v3'

def encode(name, frames, duration):
    assert all(f.mode == 'RGBA' and f.getpixel((0, 0))[3] == 0 for f in frames)
    frames[0].save(out / f'{name}.webp', save_all=True, append_images=frames[1:],
                   duration=duration, loop=1, quality=83, method=4)
    print(name, len(frames), duration * len(frames))

for name in ['party', 'gym']:
    raw = subprocess.check_output(['ffmpeg', '-v', 'error', '-c:v', 'libvpx-vp9',
        '-i', str(base / 'out' / f'anim_{name}.webm'), '-vf', 'fps=20,scale=288:288',
        '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'])
    size = 288 * 288 * 4
    encode(name, [Image.frombytes('RGBA', (288,288), raw[i:i+size]) for i in range(0,len(raw),size)], 50)

for skin in ['original','lime','black']:
    frames = [Image.open(cache / f'nex-{skin}-{i}.webp') for i in range(15)]
    encode(skin+'-wave', frames + frames[-2::-1], 40)
