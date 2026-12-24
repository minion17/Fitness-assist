"""Nex for the app and the bot's cards, from the 3D scenes.  python3 app.py render <folder>, then python3 app.py pack <folder>
render: ~3 hours on two cores; pack: loops and stills into frontend/public/images/nex, moods for the cards into backend/bot/assets/nex."""
import subprocess, sys
from pathlib import Path
from PIL import Image

HERE = Path(__file__).resolve().parent; ROOT = HERE.parents[1]
# mood in the app: (scene, every which frame at 30 fps, the frame for the still picture, ms the loop rests at its end)
MOODS = {'idle': ('idle', 2, 0, 0), 'happy': ('hello', 1, 24, 2200), 'celebrate': ('party', 1, 22, 0), 'encouraging': ('gym', 1, 56, 500),
         'calm': ('calm', 2, 42, 0), 'sad': ('sad', 2, 28, 0), 'rest': ('sleep', 1, 20, 0), 'workout-done': ('winner', 1, 20, 0)}
SKINS = ('white', 'lime', 'black')


def render(out):
    run = lambda *a: subprocess.run([sys.executable, HERE / 'scenes.py', *map(str, a)], check=True)
    for skin in SKINS:
        run(out / 'still' / skin, 'pose_water', '--size', 900, '--skin', skin)
        for scene, step, frame, _ in MOODS.values():
            run(out / 'still' / skin, 'anim_' + scene, '--frames', frame, '--size', 900, '--skin', skin)
            run(out / 'app' / skin, 'anim_' + scene, '--step', step, '--size', 448, '--skin', skin)


def pack(out):
    for skin in SKINS:
        to = ROOT / 'frontend/public/images/nex' / skin; to.mkdir(parents=True, exist_ok=True)
        stills = {mood: out / 'still' / skin / ('anim_' + m[0]) / f'{m[2]:04d}.png' for mood, m in MOODS.items()} | {'water': out / 'still' / skin / 'pose_water.png'}
        for mood, src in stills.items():
            Image.open(src).convert('RGBA').resize((720, 720), Image.LANCZOS).save(to / f'{mood}-still.webp', quality=82, method=6)
        for mood, (scene, step, _, rest) in MOODS.items():
            files = sorted((out / 'app' / skin / ('anim_' + scene)).glob('*.png'))
            pics = [Image.open(f).convert('RGBA').resize((448, 448), Image.LANCZOS) for f in files]
            ms = [round(1000 / 30 * step)] * len(pics); ms[-1] += rest
            pics[0].save(to / f'{mood}.webp', save_all=True, append_images=pics[1:], duration=ms, loop=0, quality=58, method=5, kmin=9, kmax=17)
            print(skin, mood, len(pics), (to / f'{mood}.webp').stat().st_size // 1024, 'KB')
    for mood in (*MOODS, 'water'):
        src = out / 'still/white' / ('pose_water.png' if mood == 'water' else f'anim_{MOODS[mood][0]}/{MOODS[mood][2]:04d}.png')
        im = Image.open(src).convert('RGBA'); im = im.crop(im.getchannel('A').point(lambda a: 255 * (a > 20)).getbbox())
        im.resize((round(im.width * 380 / im.height), 380), Image.LANCZOS).save(ROOT / 'backend/bot/assets/nex' / f'{mood}.png', optimize=True)


if __name__ == '__main__':
    {'render': render, 'pack': pack}[sys.argv[1]](Path(sys.argv[2]))
