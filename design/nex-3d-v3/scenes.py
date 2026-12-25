"""Nex's poses (PNG) and stickers (WEBM).  python3 scenes.py <out folder> <scene ...> [--frames 0,12,40] [--size 512] [--skin lime] [--step 2]
--frames and --step leave the pictures in <out folder>/<scene> instead of making a sticker."""
import math, random, subprocess, sys, tempfile
from pathlib import Path
import bpy
from mathutils import Euler, Matrix, Vector
sys.path.insert(0, str(Path(__file__).resolve().parent))
import nex
from nex import Nex, ball, hexc, loft, mat, obj

FPS = 30
LIME, VIOLET, ORANGE, SKY = 'C6F24E', 'A98BFF', 'FF8A4C', '5CC8FF'
wave = lambda t, k=1, ph=0: math.sin(2 * math.pi * (k * t + ph))


def ease(t, *keys):
    """keys: (time, value); smooth in and out between them"""
    for (a, x), (b, y) in zip(keys, keys[1:]):
        if t <= b:
            q = max(0, min(1, (t - a) / (b - a))); return x + (y - x) * q * q * (3 - 2 * q)
    return keys[-1][1]


def cyl(name, r, h, material, axis='Z', bevel=.03, r2=None):
    """A rounded cylinder around its own centre; r2 is the top radius"""
    r2 = r2 or r; rows = [(-h / 2, r * .02, r * .02, 0, 0), (-h / 2, r - bevel, r - bevel, 0, 0)]
    rows += [(-h / 2 + bevel * (1 - math.cos(a)), r - bevel * (1 - math.sin(a)), r - bevel * (1 - math.sin(a)), 0, 0) for a in (.4, .8, 1.2, 1.57)]
    rows += [(h / 2 - bevel * (1 - math.cos(a)), r2 - bevel * (1 - math.sin(a)), r2 - bevel * (1 - math.sin(a)), 0, 0) for a in (1.57, 1.2, .8, .4)]
    rows += [(h / 2, r2 - bevel, r2 - bevel, 0, 0), (h / 2, r2 * .02, r2 * .02, 0, 0)]
    v, f = loft(rows, 56)
    if axis == 'X': v = [(z, y, -x) for x, y, z in v]
    return obj(name, v, f, material)


def group(name, parts):
    e = bpy.data.objects.new(name, None); nex.sc.collection.objects.link(e)
    for p in parts: p.parent = e
    return e


def put(o, loc, rot=(0, 0, 0), scale=1, frame=None):
    o.location = loc; o.rotation_euler = rot; o.scale = (scale,) * 3 if isinstance(scale, (int, float)) else scale
    if frame is not None:
        for p in ('location', 'rotation_euler', 'scale'): o.keyframe_insert(p, frame=frame)


def dumbbell(name, color=LIME):
    dark, col = mat('grip', (.05, .05, .07), .35, .6), mat('plate ' + name, hexc(color), .35)
    parts = [cyl(name + '.bar', .045, .62, dark, 'X')]
    for s in (-1, 1):
        for x, r, w in ((.20, .19, .10), (.295, .145, .08)):
            p = cyl(name + '.plate', r, w, col, 'X', .035); p.location.x = s * x; parts.append(p)
    return group(name, parts)


def glass():
    cup = cyl('cup', .185, .50, mat('glass', (.75, .9, 1), .05, alpha=.22, coat=1), r2=.235, bevel=.02)
    water = cyl('water', .165, .34, mat('water', hexc(SKY), .1, alpha=.88), r2=.20, bevel=.02); water.location.z = -.055
    straw = cyl('straw', .022, .62, mat('straw', hexc(ORANGE), .4), bevel=.01); straw.location = (.07, 0, .20); straw.rotation_euler[1] = .22
    return group('Glass', [cup, water, straw])


def trophy():
    gold = mat('gold', (1, .58, .10), .22, .85)
    prof = [(0, .02), (0, .17), (.04, .18), (.07, .15), (.10, .06), (.20, .045), (.25, .09), (.31, .19), (.42, .25), (.56, .275), (.62, .28), (.635, .265), (.60, .24), (.45, .20), (.36, .02)]
    v, f = loft([(z, r, r, 0, 0) for z, r in prof], 64); parts = [obj('cup', v, f, gold)]
    for s in (-1, 1):  # handles
        c = [Vector((s * (.255 - .085 * a / math.pi + .17 * math.sin(a)), 0, .44 + .13 * math.cos(a))) for a in [math.pi * k / 90 for k in range(91)]]
        v, f = [], []
        for p in c:
            k = len(v); bv, bf = ball(p, (.032,) * 3, n=10); v += bv; f += [tuple(i + k for i in q) for q in bf]
        parts.append(obj('handle', v, f, gold))
    star = [(r * math.sin(math.pi * k / 5), -.262 - .02 * (r > .06), .47 + r * math.cos(math.pi * k / 5)) for k in range(10) for r in [.095 if k % 2 == 0 else .042]]
    parts.append(obj('star', star + [(0, -.30, .47)], [(k, (k + 1) % 10, 10) for k in range(10)], mat('star', (1, .93, .70), .3)))
    return group('Trophy', parts)


def text(ch, size, color):
    c = bpy.data.curves.new(ch, 'FONT'); c.body = ch; c.size = size; c.extrude = size * .07; c.bevel_depth = size * .035; c.bevel_resolution = 3; c.align_x = c.align_y = 'CENTER'
    o = bpy.data.objects.new(ch, c); nex.sc.collection.objects.link(o); c.materials.append(mat('z', hexc(color), .35, emit=.25)); return o


def pillow():
    v, f = ball((0, 0, 0), (1, 1, 1), n=60)
    v = [tuple(math.copysign(abs(c) ** p, c) * k for c, p, k in zip(q, (.55, .55, 1), (1.45, .75, .30))) for q in v]
    put(obj('Pillow', v, f, mat('pillow', hexc(VIOLET), .75, coat=0)), (-.10, .10, .14), (0, .03, 0))


def sparkle(color, size=.13):
    p = [(size * r * math.sin(math.pi * k / 4), 0, size * r * 1.15 * math.cos(math.pi * k / 4)) for k in range(8) for r in [1 if k % 2 == 0 else .30]]
    return obj('sparkle', p + [(0, -size * .3, 0), (0, size * .3, 0)], [(k, (k + 1) % 8, 8) for k in range(8)] + [((k + 1) % 8, k, 9) for k in range(8)], mat('sp' + color, hexc(color), .3, emit=.5))


# --- poses: one picture each ------------------------------------------------------------------------------------------
def pose_water(N):
    N.pose(yaw=-14, lean=-3, crest=4, armR=(98, 58, 1.35), armL=(52, -5, 1.05), footL=(.03, 6)); N.look('happy')
    put(glass(), N.hand('R', 1.45) + Vector((.02, -.16, .10)), (0, -.10, 0)); N.frame_camera(.05, 1.38, 3.45)


def pose_trophy(N):
    N.pose(yaw=10, lean=-5, z=.03, crest=-10, armR=(142, 12, 1.35), armL=(62, 5, 1.1), footL=(.12, 24), footR=(0, -4)); N.look('star')
    put(trophy(), N.hand('R', 1.25) + Vector((.05, -.06, .02)), (0, .16, 0), 1.15); N.frame_camera(.16, 1.48, 3.75)


def pose_sleep(N):
    N.pose(roll=-68, x=.95, z=.92, yaw=0, crest=10, armL=(60, 45, 1.1), armR=(35, 40, 1.1), footL=(0, -8), footR=(.03, 8)); N.look('sleep')
    pillow()
    for k, (x, z, s) in enumerate(((-.42, 2.62, .26), (-.08, 2.88, .36), (.38, 3.22, .48))):
        put(text('z', s * 1.25, VIOLET), (x, -.9, z), (math.pi / 2, .2, 0))
    N.frame_camera(-.08, 1.62, 4.0)


# --- stickers: t runs 0..1 and the last frame meets the first ------------------------------------------------------------
def anim_hello(N):
    N.frame_camera(.10, 1.40, 3.55)
    def step(t, fr):
        up = ease(t, (0, 0), (.16, 1), (.80, 1), (.96, 0)); w = math.sin(2 * math.pi * 4 * (t - .16) / .64) if .16 < t < .80 else 0
        dip = ease(t, (0, 0), (.06, 1), (.16, -.5), (.24, 0), (.80, 0), (.90, .6), (1, 0))
        N.pose(fr, squash=.05 * dip + .012 * wave(t, 2), lean=-5 * up + 1.5 * w * up, yaw=10 * up, crest=-7 * w * up + 5 * dip,
               armR=(28 + 112 * up + 20 * w, 8 + 6 * up, 1 + .28 * up), armL=(28 + 14 * up + 3 * w, 8, 1), footL=(.05 * up, 8 * up))
        blink = 1 if .44 < t < .49 else 0
        N.look('open' if t < .10 or t > .93 else 'happy', blink=blink, frame=fr)
    return 78, step


def anim_party(N):
    N.frame_camera(0, 1.62, 4.0); rnd = random.Random(7); bits = []
    mats = [mat('c' + c, hexc(c), .45, emit=.15) for c in (LIME, VIOLET, ORANGE, SKY, 'FF6FA5')]
    for i in range(34):
        s = rnd.uniform(.045, .075); long = rnd.choice((1, 1.8))
        q = obj('confetti', [(-s, 0, -s * long), (s, 0, -s * long), (s, 0, s * long), (-s, 0, s * long)], [(0, 1, 2, 3)], mats[i % 5])
        q.modifiers.new('t', 'SOLIDIFY').thickness = .012
        bits.append((q, rnd.uniform(-1.8, 1.8), rnd.choice((-1.1, -.9, .9, 1.2)), rnd.random(), rnd.uniform(.05, .15), rnd.randint(1, 2), rnd.randint(1, 2), rnd.random() * 6))
    def step(t, fr):
        p = t * 2 % 1; side = 1 if t < .5 else -1               # two jumps, turning left and right
        air = 0 if p < .22 or p > .78 else math.sin(math.pi * (p - .22) / .56)
        crouch = ease(p, (0, .35), (.12, 1), (.24, -.55), (.60, 0), (.76, -.3), (.86, 1), (1, .35))
        arms = ease(p, (0, .15), (.12, 0), (.34, 1), (.66, 1), (.88, .15), (1, .15))
        N.pose(fr, z=.52 * air, squash=.13 * crouch, yaw=20 * side * air, lean=5 * side * air, crest=12 * (crouch if p > .5 else -crouch) * side,
               armL=(38 + 104 * arms, 8, 1 + .28 * arms), armR=(38 + 104 * arms, 8, 1 + .28 * arms), footL=(0, 16 * air), footR=(0, -16 * air))
        N.look('star', frame=fr)
        for q, x, y, ph, sway, kx, ky, r in bits:
            u = (t + ph) % 1; size = min(1, u / .10, (1 - u) / .10)
            put(q, (x + sway * wave(t, 1, ph), y, 3.62 - 3.95 * u), (r + 2 * math.pi * kx * t, r, 2 * math.pi * ky * t), max(.001, size), fr)
    return 72, step


def anim_gym(N, *, props=True):
    N.frame_camera(0, 1.42, 3.85); D = {s: dumbbell('Dumbbell.' + s, VIOLET if N.skin == 'lime' else LIME) for s in 'LR'} if props else {}
    def step(t, fr):
        lift = {'L': ease(t, (0, 0), (.20, 1), (.28, 1), (.48, 0), (1, 0)), 'R': ease(t, (0, 0), (.50, 0), (.70, 1), (.78, 1), (.98, 0), (1, 0))}
        both = lift['R'] - lift['L']; work = max(lift.values())
        N.pose(fr, lean=-6 * both, yaw=-9 * both, crest=8 * both, squash=.05 * (1 - work) + .015 * wave(t, 4),
               armL=(52 + 88 * lift['L'], 14, 1.12 + .16 * lift['L']), armR=(52 + 88 * lift['R'], 14, 1.12 + .16 * lift['R']))
        N.look('strain' if work > .35 else 'open', frame=fr)
        for s in D: put(D[s], N.hand(s, 1.38) + Vector((0, -.17, 0)), (0, (-.14 if s == 'R' else .14) * lift[s], 0), 1.05, fr)
    return 78, step


def anim_idle(N):
    """What Nex does when nothing happens: breathes, looks around, blinks."""
    N.frame_camera(0, 1.36, 3.62)
    def step(t, fr):
        look = ease(t, (0, 0), (.30, 0), (.38, -1), (.52, -1), (.60, 1), (.74, 1), (.82, 0), (1, 0)); br = wave(t, 2, -.25)
        N.pose(fr, squash=-.014 * br, yaw=17 * look, lean=2.2 * look, crest=-5 * look + 2.5 * wave(t, 2, -.1),
               armL=(30 + 3 * br + 6 * max(0, -look), 8, 1), armR=(30 + 3 * br + 6 * max(0, look), 8, 1))
        N.look('open' if .33 < t < .80 else 'happy', blink=1 if any(a < t < a + .022 for a in (.12, .33, .545, .78)) else 0, frame=fr)
    return 144, step


def bowl():
    white, grain = mat('bowl', hexc('F2F4FA'), .22, coat=.8), mat('grain', hexc('E2A24E'), .6)
    parts = [cyl('bowl', .20, .30, white, r2=.42, bevel=.03), cyl('stripe', .335, .05, mat('stripe', hexc(ORANGE), .35), r2=.365, bevel=.01)]
    parts[1].location.z = .06
    def dot(loc, r, m, q=1):
        v, f = ball(loc, (r, r, r * q), n=16); parts.append(obj('food', v, f, m))
    dot((0, 0, .10), .37, grain, .42)
    red, leaf, yolk = mat('tomato', hexc('FF4B2E'), .2, coat=.8), mat('leaf', hexc('5FC22F'), .45), mat('yolk', hexc('FFC21A'), .3)
    for x, y, r, m, q in ((-.20, -.16, .11, red, 1), (.02, -.27, .10, red, 1), (.20, -.12, .13, yolk, .7), (-.22, .10, .14, leaf, .7), (.02, .05, .15, leaf, .7), (.20, .14, .11, leaf, .8)): dot((x, y, .22), r, m, q)
    return group('Bowl', parts)


def fork():
    """The tip is the origin, the handle runs down -Z; a cherry tomato sits on the tines"""
    steel = mat('steel', (.62, .64, .72), .2, .9)
    parts = [cyl('handle', .032, .66, steel, bevel=.012), cyl('neck', .085, .07, steel, bevel=.02)]; parts[0].location.z = -.55; parts[1].location.z = -.24
    for x in (-.055, 0, .055):
        t = cyl('tine', .016, .22, steel, bevel=.006); t.location = (x, 0, -.11); parts.append(t)
    v, f = ball((0, 0, .02), (.12,) * 3, n=16); bite = obj('bite', v, f, mat('bite', hexc('FF4B2E'), .2, coat=.8))
    g = group('Fork', parts); bite.parent = g
    return g, bite


def anim_eat(N):
    """A bowl at the belly, a fork in the other hand: takes a bite, chews, goes for the next one."""
    N.frame_camera(.08, 1.36, 3.55); dish = bowl(); tool, bite = fork()
    def step(t, fr):
        up = ease(t, (0, 0), (.10, 0), (.32, 1), (.42, 1), (.60, .35), (.85, .35), (1, 0)); chew = max(0, math.sin(2 * math.pi * 5 * (t - .42) / .5)) if .42 < t < .92 else 0
        N.pose(fr, squash=.05 * chew - .015 * up, lean=-2.5 * up, nod=4 - 6 * up, yaw=5, crest=6 * chew - 3 * up, armL=(38, 66, 1.3), armR=(56 + 12 * up, 62, 1.25))
        N.look('open' if t < .34 or t > .94 else 'happy', frame=fr)
        put(dish, (-.34, -1.02, .66), (.10, 0, 0), 1.05, fr)
        tip = Vector((-.12, -1.12, .92)).lerp(Vector((.16, -1.02, 1.12)), up); hand = N.hand('R', 1.35)
        put(tool, tip, (tip - hand).to_track_quat('Z', 'Y').to_euler(), 1.05, fr)
        put(bite, (0, 0, 0), scale=1 if .08 < t < .40 else .001, frame=fr)
    return 72, step


def anim_calm(N):
    N.frame_camera(0, 1.52, 3.75); S = [sparkle((LIME, SKY)[i % 2], .13) for i in range(6)]
    ring = cyl('shadow', .62, .03, mat('halo', hexc(VIOLET), .6, emit=.35, alpha=.55), bevel=.01)
    def step(t, fr):
        up = wave(t, 1, -.25)                                   # -1 at the start, +1 in the middle: one slow breath
        N.pose(fr, z=.24 + .11 * up, squash=-.018 * up, lean=1.6 * wave(t), yaw=5 * wave(t), crest=4 * wave(t, 1, -.12),
               armL=(74 + 7 * up, 22, 1.12), armR=(74 + 7 * up, 22, 1.12), footL=(.09, -16), footR=(.09, 16))
        N.look('sleep', frame=fr)
        put(ring, (0, 0, -.02), scale=(1 - .10 * up, .55, 1), frame=fr)
        for i, q in enumerate(S):
            a = 2 * math.pi * (2 * t + i) / 6                   # each one arrives where the next of its colour started
            put(q, (1.42 * math.cos(a * 1.0), 1.1 * math.sin(a), 1.25 + .42 * math.sin(2 * a + 1)), (0, .5 * wave(t), 0), 1, fr)
    return 84, step


def anim_sad(N):
    N.frame_camera(0, 1.32, 3.55); B = N.rig.pose.bones['body']
    v, f = ball((0, 0, 0), (1, 1, 1), n=30); v = [(x * .080 * (1 - .75 * max(0, z)), y * .055, z * .105 + .045 * max(0, z)) for x, y, z in v]
    drops = [(obj('tear', v, f, mat('tear', hexc(SKY), .08, emit=.35, coat=1)), s, ph) for s, ph in ((-1, 0), (1, .5))]
    def step(t, fr):
        sob = max(0, math.sin(2 * math.pi * 3 * t)) ** 2 * (1 if t < .67 else 0)
        N.pose(fr, squash=.055 - .035 * sob, nod=9 - 2.5 * sob, lean=2.5 * wave(t), yaw=-7 + 4 * wave(t), crest=-13 + 5 * sob,
               armL=(20 + 6 * sob, 22, 1.03), armR=(20 + 6 * sob, 22, 1.03), footL=(0, 5), footR=(0, -5))
        N.look('sad', blink=1 if .80 < t < .85 else 0, frame=fr)
        M = B.matrix @ B.bone.matrix_local.inverted()
        for o, s, ph in drops:
            u = (t + ph) % 1; q = min(1, u / .8) ** 1.7; x = s * (.36 + .05 * q); z = 1.25 - .78 * q
            put(o, M @ Vector((x, N._vy(x, z) - .035, z)), (0, 0, 0), max(.001, min(1, u / .22, (.92 - u) / .12)), fr)
    return 84, step


def anim_sleep(N):
    N.frame_camera(-.08, 1.62, 4.0); pillow(); Z = [text('z', .52, VIOLET) for _ in range(3)]
    def step(t, fr):
        br = wave(t, 1, -.25)
        N.pose(fr, roll=-68 + 2.2 * br, x=.95, z=.912 + .012 * br, squash=-.045 * br, crest=10 + 13 * wave(t, 1, -.37),
               armL=(30, -35, .75), armR=(35 + 12 * wave(t, 1, -.30), 40, 1.1), footL=(0, -8 + 5 * wave(t, 1, .05)), footR=(.03, 8 + 10 * wave(t, 1, .1)))
        N.look('sleep', frame=fr)
        for k, o in enumerate(Z):
            u = (t + k / 3) % 1; size = (.42 + .75 * u) * min(1, u / .12, (1 - u) / .15)
            put(o, (-.50 + .95 * u + .07 * wave(u, 1.5), -.9, 2.50 + .82 * u), (math.pi / 2, .2 + .15 * wave(u, 1), 0), max(.001, size), fr)
    return 84, step


def anim_winner(N, *, props=True):
    N.frame_camera(.14, 1.62, 3.95); cup = trophy() if props else None
    S = [(sparkle(c, z), x, h, ph) for c, z, x, h, ph in ((LIME, .15, -1.25, 2.35, .0), (SKY, .12, -1.45, 1.55, .35), ('FFD34D', .17, 1.62, 2.75, .15), ('FFD34D', .11, .62, 3.10, .55), (VIOLET, .14, 1.72, 1.35, .75))]
    def step(t, fr):
        p = t * 2 % 1; air = 0 if p < .25 or p > .75 else math.sin(math.pi * (p - .25) / .5)
        dip = ease(p, (0, 0), (.14, 1), (.27, -.5), (.60, 0), (.74, -.2), (.85, .8), (1, 0))
        N.pose(fr, z=.26 * air, squash=.09 * dip, yaw=9 + 6 * wave(t), lean=-5 + 2.5 * wave(t), crest=-8 - 8 * dip,
               armR=(140 + 8 * air - 5 * dip, 12, 1.35), armL=(58 + 58 * air, 5, 1.12), footL=(.03 * air, 16 * air), footR=(0, -10 * air))
        N.look('star', frame=fr)
        if cup: put(cup, N.hand('R', 1.25) + Vector((.05, -.06, .02)), (0, .16 - .10 * wave(t, 2), 0), 1.15, fr)
        for o, x, h, ph in S:
            u = (2 * t + ph) % 1; put(o, (x, -.3, h), (0, .7 * u, 0), max(.001, math.sin(math.pi * u) ** 1.5), fr)
    return 78, step


def encode(frames, out, limit=255_000):
    """VP9 with transparency, two passes, as good as fits into Telegram's 256 KB"""
    n = len(list(frames.glob('*.png'))); rate = int(limit * 8 / (n / FPS) * .92)
    while True:
        for p in (1, 2):
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-framerate', str(FPS), '-i', str(frames / '%04d.png'), '-an', '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p',
                            '-b:v', str(rate), '-auto-alt-ref', '0', '-deadline', 'good', '-cpu-used', '1', '-g', str(n), '-pass', str(p), '-passlogfile', str(frames / 'log'),
                            '-f', 'webm', '/dev/null' if p == 1 else str(out)], check=True)
        if out.stat().st_size <= limit: return
        rate = int(rate * .92)


if __name__ == '__main__':
    args = sys.argv[1:]; opt = {}
    while '--' in ''.join(a[:2] for a in args if a.startswith('--')) and any(a.startswith('--') for a in args):
        i = next(i for i, a in enumerate(args) if a.startswith('--')); opt[args[i][2:]] = args[i + 1]; del args[i:i + 2]
    out = Path(args[0]); out.mkdir(parents=True, exist_ok=True)
    for name in args[1:]:
        N = Nex(opt.get('skin', 'white')); made = globals()[name](N); size = int(opt.get('size', 512 if made else 1024))
        if not made:
            N.render(out / f'{name}.png', size, 64 if size > 600 else 24); continue
        n, step = made; nex.sc.frame_start, nex.sc.frame_end = 0, n - 1
        for fr in range(n): step(fr / n, fr)
        bpy.ops.wm.save_as_mainfile(filepath=str((out / f'{name}.blend').resolve()), compress=True)
        only = [int(x) for x in opt['frames'].split(',')] if 'frames' in opt else range(0, n, int(opt['step'])) if 'step' in opt else None
        folder = out / name if only else Path(tempfile.mkdtemp(prefix=name)); folder.mkdir(exist_ok=True)
        for fr in only or range(n):
            nex.sc.frame_set(fr); N.render(folder / f'{fr:04d}.png', size, 64 if size > 600 else 20)
            print(name, fr, flush=True)
        if not only: encode(folder, out / f'{name}.webm')
