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


def nap(N, show):
    """One layer of the sleeping Nex for the app, which moves the layers itself, as smoothly as the screen can (SleepingNex in frontend/src/Mascot.tsx)"""
    N.pose(roll=-68, x=.95, z=.912, crest=10, armL=(30, -35, .75), armR=(35, 40, 1.1), footL=(0, -8), footR=(.03, 8)); N.look('sleep'); pillow()
    if show == 'z': put(text('z', .52, VIOLET), (-.10, -.9, 2.75), (math.pi / 2, .2, 0))
    for o in nex.sc.objects:
        if o.type not in ('MESH', 'FONT'): continue
        soft = o.name == 'Pillow'
        if show == 'nex': o.is_holdout = soft                    # cut out where the pillow hides him
        elif show == 'bare': o.hide_render = not soft            # the pillow without his shadow
        else: o.visible_camera = o.type == 'FONT' if show == 'z' else soft
    N.frame_camera(-.08, 1.62, 4.0)


def pose_nap_nex(N): nap(N, 'nex')
def pose_nap_pillow(N): nap(N, 'pillow')
def pose_nap_bare(N): nap(N, 'bare')
def pose_nap_z(N): nap(N, 'z')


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
    """A deep bowl of grain, cherry tomatoes, cucumber, half an egg, salad leaves and sesame"""
    white, grain = mat('bowl', hexc('F2F4FA'), .22, coat=.8), mat('grain', hexc('E2A24E'), .6)
    parts = [cyl('bowl', .20, .30, white, r2=.42, bevel=.03), cyl('stripe', .348, .05, mat('stripe', hexc(ORANGE), .35), r2=.385, bevel=.01)]
    parts[1].location.z = .06
    red, leaf, dark, pale, egg, yolk, seed = (mat(n, hexc(c), r, coat=k) for n, c, r, k in (
        ('tomato', 'FF3B22', .18, .9), ('leaf', '4FB52A', .45, .3), ('peel', '2F8F2B', .4, .3), ('cucumber', 'CDEB9A', .35, .5), ('egg', 'FFFDF6', .3, .6), ('yolk', 'FFB51A', .3, .6), ('sesame', 'FFF1CF', .5, 0)))
    def dot(loc, r, m, rot=(0, 0, 0)):
        v, f = ball(loc, r if isinstance(r, tuple) else (r,) * 3, Euler(rot).to_matrix(), n=20); o = obj('food', v, f, m); parts.append(o); return o
    def slice_(loc, rot):
        for r, h, m in ((.115, .030, dark), (.100, .036, pale)): o = cyl('slice', r, h, m, bevel=.008); o.location = loc; o.rotation_euler = rot; parts.append(o)
    dot((0, 0, .10), (.37, .37, .155), grain)
    rnd = random.Random(3)
    for _ in range(46):  # loose grains break up the smooth mound
        a, r = rnd.uniform(0, 6.28), rnd.uniform(.05, .33); dot((r * math.cos(a), r * math.sin(a), .10 + .155 * math.sqrt(1 - (r / .37) ** 2)), (.030, .018, .016), grain, (0, 0, rnd.uniform(0, 3)))
    for x, y, r in ((-.24, -.17, .095), (-.07, -.28, .085), (.03, .12, .10)): dot((x, y, .235), r, red)
    for x, y, z, rx, rz in ((-.30, .06, .27, .5, .4), (-.17, .20, .31, .8, -.5), (.27, .12, .29, .7, 2.2), (.12, .25, .31, .9, 1.2)): dot((x, y, z), (.15, .085, .022), leaf, (rx, .2, rz))
    slice_((.12, -.25, .255), (.75, .25, 0)); slice_((.24, -.17, .275), (.70, .55, 0)); slice_((-.12, -.05, .30), (.45, -.3, 0))
    dot((.13, -.04, .27), (.125, .10, .075), egg, (.35, 0, .3)); dot((.125, -.075, .315), (.062, .056, .045), yolk, (.35, 0, .3))
    for x, y, z in ((-.20, -.22, .325), (-.05, -.33, .30), (.05, .06, .34), (-.10, -.08, .335), (-.02, .0, .28), (.2, -.03, .33)): dot((x, y, z), (.018, .011, .009), seed, (0, 0, x * 40))
    return group('Bowl', parts)


def fork():
    """The tip is the origin, the handle runs down -Z; the bite sits on the tines: a cherry tomato on a leaf"""
    steel = mat('steel', (.62, .64, .72), .2, .9)
    parts = [cyl('handle', .032, .66, steel, bevel=.012), obj('neck', *ball((0, 0, -.235), (.078, .026, .075), n=16), steel)]; parts[0].location.z = -.55
    for x in (-.055, 0, .055):
        t = cyl('tine', .016, .22, steel, bevel=.006); t.location = (x, 0, -.11); parts.append(t)
    v, f = ball((0, 0, .02), (.105,) * 3, n=20); red = obj('bite', v, f, bpy.data.materials['tomato'])
    v, f = ball((0, .01, -.055), (.15, .085, .022), Euler((.3, .25, 0)).to_matrix(), n=20); leaf = obj('bite.leaf', v, f, bpy.data.materials['leaf'])
    g, bite = group('Fork', parts), group('Bite', [red, leaf]); bite.parent = g
    return g, bite


def heart(size, color):
    p = [(16 * math.sin(a) ** 3 / 17 * size, 0, (13 * math.cos(a) - 5 * math.cos(2 * a) - 2 * math.cos(3 * a) - math.cos(4 * a)) / 17 * size) for a in (2 * math.pi * k / 60 for k in range(60))]
    o = obj('heart', p, [tuple(range(60))], mat('heart', hexc(color), .3, emit=.35)); m = o.modifiers.new('t', 'SOLIDIFY'); m.thickness = size * .5; m.offset = 0
    m = o.modifiers.new('b', 'BEVEL'); m.width = size * .16; m.segments = 4; return o


def anim_eat(N):
    """Looks into the bowl, forks a tomato, opens wide, chews from side to side with the eyes shut, swallows: one bite in three seconds."""
    N.frame_camera(.02, 1.36, 3.55); dish = bowl(); tool, bite = fork(); N.mouth(); love = heart(.15, 'FF5C8A'); B = N.rig.pose.bones['body']
    crumbs = [obj('crumb', *ball((0, 0, 0), (.024, .018, .018), n=8), mat('crumb', hexc('E2A24E'), .6)) for _ in range(5)]
    def step(t, fr):
        dip = ease(t, (0, 1), (.07, 1), (.17, 0), (.84, 0), (.97, 1), (1, 1)); up = ease(t, (0, 0), (.08, 0), (.29, 1), (.36, 1), (.54, 0), (1, 0))
        wide = ease(t, (0, 0), (.16, 0), (.28, 1), (.335, 1), (.385, 0), (1, 0)); busy = ease(t, (0, 0), (.37, 0), (.42, 1), (.74, 1), (.79, 0), (1, 0))
        jaw = math.sin(2 * math.pi * 4 * (t - .39) / .36) * busy; press = abs(jaw)          # four slow chews, left and right
        gulp = math.exp(-((t - .81) / .022) ** 2)
        N.pose(fr, squash=.012 * press - .012 * wide + .05 * gulp, lean=-2 * up + 2.2 * jaw - 2.5 * dip, nod=2 + 6 * dip - 5 * wide, yaw=5 - 9 * dip,
               crest=-4 * up + 5 * jaw + 6 * gulp, armL=(24 + 2 * press, 62, 1.3), armR=(30 + 34 * up, 60 + 4 * up, 1.28))
        N.look('open' if t < .36 or t > .86 else 'happy', blink=1 if .885 < t < .915 or .125 < t < .15 else 0, frame=fr)
        N.say(fr, open=wide, left=max(0, -jaw), right=max(0, jaw), small=max(0, busy - press) * .9 + .8 * gulp)
        put(dish, (-.36, -1.02, .47 + .015 * jaw), (.12, .02 * jaw, 0), 1.05, fr)
        M = B.matrix @ B.bone.matrix_local.inverted(); lip = M @ Vector((.01, N._vy(.01, nex.MOUTH) - .10, nex.MOUTH))
        poke = .10 * math.exp(-((t - .045) / .03) ** 2); rest, food = Vector((.26, -1.24, .72)), Vector((-.24, -1.24, .83 - poke))
        tip = rest.lerp(food, dip).lerp(lip, up) + Vector((0, -.16 * math.sin(math.pi * up), 0)); hand = N.hand('R', 1.35)
        put(tool, tip, (tip - hand).to_track_quat('Z', 'Y').to_euler(), 1.05, fr)
        put(bite, (0, 0, 0), (0, 0, 0), 1 if .05 < t < .315 else max(.001, 1 - (t - .315) / .04) if .315 <= t < .355 else .001, fr)
        for k, o in enumerate(crumbs):
            u = (t - .41 - .062 * k) / .17; side = (-1) ** k
            put(o, lip + Vector((side * (.05 + .16 * u), .02 - .08 * u, .02 + .16 * u - .85 * u * u)), (5 * u, 3 * u, 0), min(1, (1 - u) / .25) if 0 < u < 1 else .001, fr)
        u = (t - .50) / .34; put(love, (.92 + .05 * wave(u, 1), -.7, 1.95 + .42 * u), (0, .22 * wave(u, 1), 0), max(.001, min(1, u / .2, (1 - u) / .25)) if 0 < u < 1 else .001, fr)
    return 90, step


def cloud():
    """A thought: a puffy cloud with a question mark on it"""
    white = mat('cloud', hexc('F4F2FF'), .55, emit=.12, coat=0)
    parts = [obj('puff', *ball(p, (r, r * .62, r * .9), n=26), white) for p, r in (((0, 0, .02), .36), ((-.34, .02, -.05), .24), ((.34, .02, -.04), .25), ((-.17, .02, .19), .25), ((.17, .02, .20), .27), ((-.14, .02, -.20), .22), ((.16, .02, -.20), .23))]
    q = text('?', .56, '7C5CF0'); put(q, (0, -.38, .02), (math.pi / 2, 0, 0)); return group('Cloud', parts + [q])


def bulb():
    glow, metal = mat('bulb', hexc('FFC928'), .15, emit=.9), mat('socket', (.45, .47, .55), .3, .8)
    parts = [obj('bulb', *loft([(z, r, r, 0, 0) for z, r in ((-.20, .10), (-.14, .12), (-.06, .18), (.03, .235), (.12, .255), (.20, .24), (.28, .19), (.33, .12), (.355, .04))], 56), glow)]
    for k in range(3): c = cyl('thread', .105 - .012 * k, .05, metal, bevel=.018); c.location.z = -.225 - .05 * k; parts.append(c)
    for k in range(7):  # rays
        a = math.radians(-105 + 35 * k); r = cyl('ray', .024, .13, glow, bevel=.02); put(r, (.41 * math.sin(a), 0, .11 + .41 * math.cos(a)), (0, a, 0)); parts.append(r)
    return group('Bulb', parts)


def anim_think(N):
    """Looks up at the question in the cloud and taps his chin; then the cloud bursts into a light bulb: got it."""
    N.frame_camera(.22, 1.60, 4.0); N.mouth(); thought, idea = cloud(), bulb()
    trail = [obj('dot', *ball((0, 0, 0), (1, .7, 1), n=20), bpy.data.materials['cloud']) for _ in range(2)]
    def step(t, fr):
        aha = ease(t, (0, 0), (.60, 0), (.67, 1), (.90, 1), (.99, 0), (1, 0)); dip = math.exp(-((t - .595) / .025) ** 2)
        muse = 1 - aha; look = ease(t, (0, 1), (.26, 1), (.32, -.7), (.44, -.7), (.50, 1), (1, 1))      # up at the cloud, aside, back again
        tap = max(0, math.sin(2 * math.pi * 5 * t)) ** 2 * muse; hop = max(0, math.sin(math.pi * (t - .62) / .13)) if .62 < t < .75 else 0
        N.pose(fr, z=.13 * hop, squash=.05 * dip - .03 * hop + .008 * wave(t, 2), yaw=(9 * look) * muse + 6 * aha, lean=(4 * look) * muse - 3 * aha, nod=-3 * muse,
               crest=(9 + 4 * wave(t, 2)) * muse - 7 * aha + 8 * dip, armR=(146, 12, 1.3), armL=(34 + 22 * aha, 40 * muse, 1.05), footL=(0, 10 * hop), footR=(0, -10 * hop))
        if muse > 0:                                             # the hand comes over the front to the chin and taps it
            a = nex.arm_dir('R', 146, 12).lerp(Vector((-.50, -.86, .0 + .07 * tap)), muse).normalized(); b = N.rig.pose.bones['arm.R']; r = b.bone.matrix_local.to_3x3(); st = 1.3 + .42 * muse
            b.rotation_quaternion = (r.inverted() @ nex.arm_dir('R', nex.REST_A, 8).rotation_difference(a).to_matrix() @ r).to_quaternion(); b.scale = (st ** -.35, st, st ** -.35)
            for p in ('rotation_quaternion', 'scale'): b.keyframe_insert(p, frame=fr)
            bpy.context.view_layer.update()
        N.look('happy' if .62 < t < .93 else 'open', blink=1 if .275 < t < .30 or .47 < t < .49 or .595 < t < .62 else 0, frame=fr)
        N.gaze(.75, .75 * look, fr); N.say(fr, small=muse, open=.55 * hop)
        size = ease(t, (0, 1), (.585, 1), (.61, 1.16), (.64, 0), (.94, 0), (.985, 1.08), (1, 1))
        put(thought, (1.42, -.35, 2.72 + .03 * wave(t, 2)), (0, .04 * wave(t, 1), 0), max(.001, size), fr)
        for k, o in enumerate(trail):
            s = ease((t - .02 * k) % 1, (0, 1), (.57, 1), (.61, 0), (.90, 0), (.95, 1), (1, 1)); put(o, ((.80, 1.0)[k], -.55, (2.06, 2.24)[k] + .02 * wave(t, 2, .2 * k)), (0, 0, 0), max(.001, (.055, .085)[k] * s), fr)
        lit = ease(t, (0, 0), (.615, 0), (.67, 1.18), (.71, 1), (.90, 1), (.94, 0), (1, 0))
        put(idea, (1.42, -.35, 2.62 + .04 * hop), (0, .10 * wave(t, 4) * lit, 0), max(.001, 1.12 * lit), fr)
    return 90, step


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
