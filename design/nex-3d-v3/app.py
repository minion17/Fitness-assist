"""Nex for the app and the bot's cards, from the 3D scenes.  python3 app.py render <folder>, then python3 app.py pack <folder>
render: ~4 hours on two cores; pack: loops and stills into frontend/public/images/nex, moods for the cards into backend/bot/assets/nex."""
import subprocess, sys
from pathlib import Path
from PIL import Image, ImageChops

HERE = Path(__file__).resolve().parent; ROOT = HERE.parents[1]
# mood in the app: (scene, the frame for the still picture, ms the loop rests at its end); every loop runs at 30 fps
MOODS = {'idle': ('idle', 0, 0), 'happy': ('hello', 24, 2200), 'celebrate': ('party', 22, 0), 'encouraging': ('gym', 56, 500),
         'calm': ('calm', 42, 0), 'eating': ('eat', 60, 0), 'thinking': ('think', 45, 0), 'sad': ('sad', 28, 0), 'workout-done': ('winner', 20, 0)}
LAYERS = 'pose_nap_pillow', 'pose_nap_bare', 'pose_nap_z'   # asleep he is a still and layers the app moves itself; these three are the same for every skin
SKINS = ('white', 'lime', 'black')


def slope(im, a, b):
    """Fades the picture in between two columns (parts of the width), a may be to the right of b"""
    x = Image.new('L', (im.width, 1)); x.putdata([round(255 * min(1, max(0, (k / im.width - a) / (b - a)))) for k in range(im.width)])
    im = im.copy(); im.putalpha(ImageChops.multiply(im.getchannel('A'), x.resize(im.size))); return im


def nap(out):
    """Asleep: body and crest overlap where the crest starts, so it can swing without a seam."""
    pic = lambda skin, name: Image.open(out / 'still' / skin / f'pose_nap_{name}.png').convert('RGBA')
    shaded, bare = pic('white', 'pillow'), pic('white', 'bare')  # under him the pillow is black: never darker than 70% of the bare one
    soft = ImageChops.lighter(shaded.convert('RGB'), bare.convert('RGB').point(lambda c: c * .7)); soft.putalpha(bare.getchannel('A'))
    save = lambda im, to: im.resize((640, 640), Image.LANCZOS).save(to, quality=84, method=6)
    to = ROOT / 'frontend/public/images/nex'; save(soft, to / 'nap-pillow.webp')
    z = pic('white', 'z'); z.crop(z.getbbox()).save(to / 'nap-z.webp', quality=84, method=6)
    for skin in SKINS:
        nex = pic(skin, 'nex'); save(slope(nex, .13, .18), to / skin / 'nap-body.webp'); save(slope(nex, .295, .20), to / skin / 'nap-crest.webp')
        still = Image.alpha_composite(soft, nex)
        for x, y, k in ((.375, .215, .62), (.43, .145, .85), (.55, .065, 1.1)):
            q = z.crop(z.getbbox()); q = q.resize((round(q.width * k), round(q.height * k)), Image.LANCZOS); still.alpha_composite(q, (round(x * 900 - q.width / 2), round(y * 900 - q.height / 2)))
        still.resize((720, 720), Image.LANCZOS).save(to / skin / 'rest-still.webp', quality=82, method=6)
        if skin == 'white': card(still, 'rest')


def card(im, mood):
    im = im.crop(im.getchannel('A').point(lambda a: 255 * (a > 20)).getbbox())
    im.resize((round(im.width * 380 / im.height), 380), Image.LANCZOS).save(ROOT / 'backend/bot/assets/nex' / f'{mood}.png', optimize=True)


def render(out):
    run = lambda *a: subprocess.run([sys.executable, HERE / 'scenes.py', *map(str, a)], check=True)
    for skin in SKINS:
        run(out / 'still' / skin, 'pose_water', 'pose_nap_nex', *(LAYERS if skin == 'white' else ()), '--size', 900, '--skin', skin)
        for scene, frame, _ in MOODS.values():
            run(out / 'still' / skin, 'anim_' + scene, '--frames', frame, '--size', 900, '--skin', skin)
            run(out / 'app' / skin, 'anim_' + scene, '--step', 1, '--size', 448, '--skin', skin)


def pack(out):
    for skin in SKINS:
        to = ROOT / 'frontend/public/images/nex' / skin; to.mkdir(parents=True, exist_ok=True)
        stills = {mood: out / 'still' / skin / ('anim_' + m[0]) / f'{m[1]:04d}.png' for mood, m in MOODS.items()} | {'water': out / 'still' / skin / 'pose_water.png'}
        for mood, src in stills.items():
            Image.open(src).convert('RGBA').resize((720, 720), Image.LANCZOS).save(to / f'{mood}-still.webp', quality=82, method=6)
        for mood, (scene, _, rest) in MOODS.items():
            files = sorted((out / 'app' / skin / ('anim_' + scene)).glob('*.png'))
            pics = [Image.open(f).convert('RGBA').resize((448, 448), Image.LANCZOS) for f in files]
            ms = [33] * len(pics); ms[-1] += rest
            pics[0].save(to / f'{mood}.webp', save_all=True, append_images=pics[1:], duration=ms, loop=0, quality=58, alpha_quality=60, method=5, kmin=9, kmax=17)
            print(skin, mood, len(pics), (to / f'{mood}.webp').stat().st_size // 1024, 'KB')
    for mood in (*MOODS, 'water'):
        src = out / 'still/white' / ('pose_water.png' if mood == 'water' else f'anim_{MOODS[mood][0]}/{MOODS[mood][1]:04d}.png')
        card(Image.open(src).convert('RGBA'), mood)
    nap(out)


if __name__ == '__main__':
    {'render': render, 'pack': pack}[sys.argv[1]](Path(sys.argv[2]))
