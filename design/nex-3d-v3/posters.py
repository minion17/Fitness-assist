"""Scenes for the bot's posters (backend/bot/posters.py): Nex in a dark room lit in the poster's colour.
python3 posters.py <out folder> [scene ...] [--draft]     without names: all. The JPEGs go to backend/bot/assets/posters."""
import math, sys
from pathlib import Path
import bpy
from mathutils import Vector
sys.path.insert(0, str(Path(__file__).resolve().parent))
import nex
import scenes as S
from nex import Nex, ball, hexc, loft, mat, obj

COLORS = {'list': 'FFC83D', 'food': 'A6E22E', 'night': '8B6BFF', 'pills': '2FE6A0', 'stats': '3DA9FF', 'fire': 'FF6A2A',
          'gym': 'FF7A2E', 'award': 'FFB52E', 'news': 'A6E22E'}


def light(pos, at, power, color, size):
    d = bpy.data.lights.new('Mood', 'AREA'); d.energy, d.color, d.shape, d.size = power, hexc(color), 'DISK', size
    o = bpy.data.objects.new('Mood', d); nex.sc.collection.objects.link(o); o.location = pos
    o.rotation_euler = (Vector(at) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler()


def room(color):
    """One set for every poster: a black mirror floor, a wall that is lit only on the right (the numbers stand on the dark left),
    and a strong coloured light behind Nex that draws his outline."""
    obj('floor', [(-9, -9, 0), (9, -9, 0), (9, 5, 0), (-9, 5, 0)], [(0, 1, 2, 3)], mat('floor', hexc('12141E'), .16, .1, coat=.5))
    obj('wall', [(-14, 4.2, -1), (14, 4.2, -1), (14, 4.2, 12), (-14, 4.2, 12)], [(0, 1, 2, 3)], mat('wall', hexc('20222F'), .8, coat=0))
    for o in nex.sc.objects:
        if o.type == 'LIGHT': o.data.energy *= {'Rim cool': .06, 'Rim warm': .35, 'Key': .34}.get(o.name, .26)
    w = nex.sc.world.node_tree.nodes['Background'].inputs; w[0].default_value = (.05, .06, .12, 1); w[1].default_value = .6
    light((3.0, 1.5, 3.1), (.1, 0, 1.4), 520, color, 1.1)
    light((-1.9, 1.7, 3.9), (0, .1, 1.6), 260, color, .7)
    light((3.6, .2, 4.2), (3.0, 4.2, 2.6), 950, color, 1.6)   # a pool of light on the wall


def slab(name, w, h, d, material, r=.12):
    """A rounded board, upright, centred"""
    ring = []
    for cx, cz, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        ring += [(cx + r * math.cos(math.radians(a0 + k * 9)), cz + r * math.sin(math.radians(a0 + k * 9))) for k in range(11)]
    n = len(ring); b = .025
    v = [(x * (1 - s), y, z * (1 - s)) for s, y in ((.03, -d / 2), (0, -d / 2 + b), (0, d / 2)) for x, z in ring]
    f = [tuple(range(n)), tuple(reversed(range(2 * n, 3 * n)))] + [(k * n + (i + 1) % n, k * n + i, (k + 1) * n + i, (k + 1) * n + (i + 1) % n) for k in (0, 1) for i in range(n)]
    o = obj(name, v, f, material)
    for p in o.data.polygons: p.use_smooth = False
    return o


def stroke(points, r, material):
    v, f = [], []
    for a, b in zip(points, points[1:]):
        a, b = Vector(a), Vector(b); n = max(1, int((b - a).length / (r * .4)))
        for i in range(n + 1):
            k = len(v); bv, bf = ball(a.lerp(b, i / n), (r,) * 3, n=8); v += bv; f += [tuple(j + k for j in q) for q in bf]
    return obj('stroke', v, f, material)


def ball_at(loc, r, material, squash=1):
    v, f = ball(loc, (r, r, r * squash)); return obj('ball', v, f, material)


def capsule(loc, rot, a, b, s=1):
    parts = []
    for side, m in ((-1, a), (1, b)):
        v, f = ball((side * .07, 0, 0), (.105, .085, .085), n=16); parts.append(obj('half', v, f, m))
    c = S.group('capsule', parts); S.put(c, loc, rot, s)


def list_(N):
    c = COLORS['list']
    board = slab('board', 1.42, 1.95, .09, mat('board', hexc('E9A21B'), .45)); paper = slab('paper', 1.2, 1.66, .02, mat('paper', (.86, .86, .92), .6, coat=0), .05)
    paper.location = (0, -.06, -.05); clip = slab('clip', .5, .2, .1, mat('clip', (.5, .5, .56), .25, .9), .06); clip.location = (0, -.07, .9)
    ink, done = mat('ink', hexc('8A8FA6'), .5, coat=0), mat('done', hexc('35C46A'), .35, emit=.5)
    parts = [board, paper, clip]
    for i in range(4):
        z = .5 - i * .37
        parts.append(stroke([(-.12, -.085, z), (.42 - .12 * (i % 2), -.085, z)], .028, ink))
        if i < 2: parts.append(stroke([(-.45, -.085, z), (-.38, -.085, z - .08), (-.25, -.085, z + .1)], .03, done))
        else:
            box = [(-.44, z - .09), (-.26, z - .09), (-.26, z + .09), (-.44, z + .09), (-.44, z - .09)]
            parts.append(stroke([(x, -.085, q) for x, q in box], .017, ink))
    g = S.group('list', parts); S.put(g, (-.98, -.62, 1.02), (-.12, .04, .30))
    N.pose(x=.42, yaw=-14, lean=3, crest=6, armL=(66, 40, 1.1), armR=(125, 12, 1.25)); N.look('happy')


def food(N):
    wood = mat('wood', hexc('17150F'), .22, coat=.6)
    t = S.cyl('table', 1.75, .14, wood, bevel=.05); S.put(t, (.05, -.95, .52), scale=(1, .55, 1)); leg = S.cyl('leg', .3, .5, wood); leg.location = (.05, -.9, .23)
    bowl = S.cyl('bowl', .24, .34, mat('bowl', hexc('E9ECF5'), .25), r2=.52, bevel=.03); bowl.location = (-.42, -1.05, .76)
    green, red, grain, yolk = mat('leaf', hexc('5FC22F'), .45), mat('tomato', hexc('FF4B2E'), .2, coat=.8), mat('grain', hexc('E2A24E'), .6), mat('egg', hexc('FFC21A'), .3)
    ball_at((-.42, -1.05, .82), .44, grain, .38)
    for x, y, r, m, q in ((-.68, -1.22, .15, red, 1), (-.46, -1.36, .13, red, 1), (-.2, -1.2, .19, yolk, .7), (-.62, -.88, .2, green, .7), (-.3, -.86, .22, green, .6), (-.12, -1.0, .15, green, .8)): ball_at((x, y, .98), r, m, q)
    ap = ball_at((.62, -1.3, .78), .2, mat('apple', hexc('A6E22E'), .2, coat=.8), .92); stroke([(.62, -1.3, .94), (.66, -1.3, 1.07)], .018, wood)
    g = S.glass(); S.put(g, (1.0, -.95, .86), scale=1.0)
    N.pose(z=.12, x=.12, yaw=-4, crest=5, armL=(62, 26, 1.05), armR=(128, 12, 1.25)); N.look('happy')


def night(N):
    bed = mat('bed', hexc('4B3A8F'), .75, coat=0)
    v, f = ball((0, -.1, .28), (2.1, 1.25, .42)); obj('mattress', v, f, bed)
    p = ball((-.98, -.12, .72), (.78, .72, .3)); obj('pillow', *p, mat('pillow', hexc('B9A8FF'), .8, coat=0))
    N.pose(roll=-68, x=.95, z=1.24, crest=14, armL=(30, -35, .75), armR=(35, 40, 1.1), footL=(0, -8), footR=(.03, 8)); N.look('sleep')
    glow = mat('moon', hexc('FFE9A8'), .5, emit=2.2, coat=0)
    pts = []
    for k in range(60): a = math.radians(70 + 220 * k / 59); pts.append((.42 * math.cos(a), .42 * math.sin(a)))
    for k in range(60): a = math.radians(268 - 176 * k / 59); pts.append((.19 + .36 * math.cos(a), .36 * math.sin(a)))
    obj('moon', [(1.25 + x, 2.0, 3.75 + z) for x, z in pts], [(i, i + 1, 118 - i, 119 - i) for i in range(59)], glow)
    for x, z, s in ((-.9, 4.0, .1), (.45, 3.3, .07), (1.75, 3.05, .08), (.35, 4.25, .06)): S.put(S.sparkle('CFC4FF', s), (x, 1.8, z))
    for k in range(3): S.put(S.text('z', .5, S.VIOLET), (-.55 + .3 * k, -.9, 2.6 + .3 * k), (math.pi / 2, .2, 0), .5 + .22 * k)


def pills(N):
    mint, white, amber = mat('mint', hexc(COLORS['pills']), .25, coat=.8), mat('white', (.85, .87, .93), .25, coat=.8), mat('amber', hexc('FFB13D'), .15, coat=1)
    jar = S.cyl('jar', .40, .86, mat('jar', hexc('12805C'), .2, coat=1), bevel=.08); lid = S.cyl('lid', .36, .22, white, bevel=.05); lid.location.z = .54
    label = S.cyl('label', .406, .44, white, bevel=.005); label.location.z = -.03
    sign = S.text('N', .34, COLORS['pills']); S.put(sign, (0, -.42, -.03), (math.pi / 2, 0, 0))
    g = S.group('jar', [jar, lid, label, sign]); S.put(g, (-.95, -.75, .44), (0, 0, .15), 1.0)
    for x, y, a, m in ((-.2, -1.25, .5, mint), (.35, -1.45, -.7, amber), (.95, -1.2, .2, mint), (-.62, -1.6, 1.2, amber), (1.3, -.75, 1.0, amber)): capsule((x, y, .11), (0, 0, a), m, white, 1.25)
    N.pose(x=.3, yaw=-6, crest=6, armL=(40, 30, 1), armR=(135, 14, 1.32)); N.look('happy')
    capsule(N.hand('R', 1.5) + Vector((0, -.12, .08)), (0, -.6, 0), mint, white, 2.1)


def stats(N):
    c = COLORS['stats']; m = mat('bars', hexc(c), .25, emit=.55, coat=.6)
    for i, h in enumerate((.7, 1.15, .95, 1.75)):
        b = slab('bar', .3, h, .3, m, .07); b.location = (-1.66 + i * .37, .62, h / 2)
    pod = S.cyl('podium', 1.02, .3, mat('podium', hexc('262A3D'), .3, .3), bevel=.05); pod.location = (.22, -.1, .15)
    ring = S.cyl('ring', 1.03, .035, mat('ring', hexc(c), .4, emit=2.5), bevel=.01); ring.location = (.22, -.1, .23)
    N.pose(x=.22, z=.27, yaw=9, lean=-4, crest=-8, armR=(140, 12, 1.35), armL=(70, 5, 1.12)); N.look('star')
    S.put(S.trophy(), N.hand('R', 1.25) + Vector((.05, -.06, .02)), (0, .1, 0), 1.0)


def fire(N):
    bark = mat('bark', hexc('4A2C1C'), .8, coat=0)
    for a in (-.5, .5, 1.6):
        l = S.cyl('log', .1, .95, bark, 'X', .03); S.put(l, (-.92, -.72, .11 + .05 * abs(a)), (0, 0, a))
    for k, (col, s, e) in enumerate((('FF5A1F', 1, 2.0), ('FF9A2E', .7, 3.2), ('FFE08A', .42, 5))):
        rows = []
        for i in range(40):
            t = i / 39; r = .40 * s * math.sin(math.pi * t ** .62) ** .9 * (1 - .25 * t) + .004
            rows.append((.14 + 1.45 * s * t, r, r, .13 * s * math.sin(t * 5) * t, -.12 * k))
        v, f = loft(rows, 40); o = obj('flame', v, f, mat('flame%d' % k, hexc(col), .6, emit=e, coat=0)); o.location = (-.92, -.72, 0)
    d = bpy.data.lights.new('Fire', 'POINT'); d.energy, d.color, d.shadow_soft_size = 95, hexc('FF8A3A'), .4
    o = bpy.data.objects.new('Fire', d); nex.sc.collection.objects.link(o); o.location = (-.9, -1.35, 1.0)
    N.pose(x=.45, yaw=-16, crest=6, squash=.02, armL=(80, 34, 1.15), armR=(50, 30, 1.05)); N.look('happy')


def gym(N):
    dark, plate = mat('rubber', hexc('1C1E28'), .45, coat=.3), mat('plate', hexc('FF7A2E'), .35)
    box = slab('box', 2.1, .62, 1.2, mat('box', hexc('23202A'), .5), .06); box.location = (.15, .05, .31)
    v, f = ball((1.32, -1.0, .30), (.32, .32, .30)); obj('bell', v, f, dark)
    stroke([(1.32 + .19 * math.cos(a), -1.0, .66 + .19 * math.sin(a)) for a in (math.radians(-35 + 250 * k / 24) for k in range(25))], .052, dark)
    ring = S.cyl('ring', .13, .02, plate, bevel=.005); S.put(ring, (1.32, -1.315, .32), (math.pi / 2, 0, 0))
    bar = [S.cyl('bar', .05, 2.0, mat('steel', (.55, .57, .65), .2, .9), 'X')]
    for side in (-1, 1):
        for x, rad, m in ((.62, .42, dark), (.76, .33, plate), (.88, .22, dark)):
            q = S.cyl('disc', rad, .12, m, 'X', .03); q.location.x = side * x; bar.append(q)
    S.put(S.group('bar', bar), (-1.0, -1.25, .43), (0, 0, .22), .95)
    N.pose(x=.2, z=.60, yaw=-8, lean=2, crest=4, squash=.02, armL=(70, 14, 1.1), armR=(118, 40, 1.4), footL=(0, -8), footR=(0, -8)); N.look('happy')
    flask = [S.cyl('flask', .15, .46, mat('flask', hexc('20232F'), .25, coat=.8)), S.cyl('cap', .11, .1, plate), S.cyl('band', .153, .06, plate, bevel=.005)]
    flask[1].location.z = .28; flask[2].location.z = -.06
    S.put(S.group('flask', flask), N.hand('R', 1.55) + Vector((.02, -.14, .14)), (0, .18, 0), 1.15)


def award(N):
    c = COLORS['award']; pod = S.cyl('podium', 1.1, .34, mat('podium', hexc('1D1B1A'), .2, .3), bevel=.05); pod.location = (.3, -.1, .17)
    ring = S.cyl('ring', 1.11, .035, mat('ring', hexc(c), .4, emit=2.5), bevel=.01); ring.location = (.3, -.1, .26)
    N.pose(x=.3, z=.31, yaw=-7, lean=4, crest=-8, armR=(140, 12, 1.3), armL=(140, 12, 1.3)); N.look('star')
    S.put(S.trophy(), N.hand('L', 1.2) + Vector((-.06, -.1, .0)), (0, -.12, 0), 1.35)
    import random; rnd = random.Random(5)
    for k in range(34):
        col = ('FFC83D', 'FF7A3A', 'F4F2FF', 'A78BFF')[k % 4]; q = slab('confetti', .1, .05, .012, mat('c' + col, hexc(col), .4, emit=.25), .01)
        S.put(q, (rnd.uniform(-1.9, 2.1), rnd.uniform(-1.2, 1.2), rnd.uniform(.9, 4.1)), (rnd.uniform(0, 6), rnd.uniform(0, 6), rnd.uniform(0, 6)))


def news(N):
    white, lime = mat('horn', hexc('E9ECF5'), .25, coat=.8), mat('horn lime', hexc(COLORS['news']), .3, coat=.6)
    N.pose(x=.55, yaw=-14, lean=4, crest=8, armR=(128, 14, 1.2), armL=(88, 52, 1.35)); N.look('happy')
    rows = [(-.34, .09, .09, 0, 0), (-.32, .13, .13, 0, 0), (0, .16, .16, 0, 0), (.30, .27, .27, 0, 0), (.52, .43, .43, 0, 0), (.55, .44, .44, 0, 0), (.54, .40, .40, 0, 0), (.28, .20, .20, 0, 0)]
    horn = obj('horn', *loft(rows, 56), white); back = S.cyl('back', .15, .16, lime, bevel=.04); back.location.z = -.36
    rim = S.cyl('rim', .45, .05, lime, bevel=.02); rim.location.z = .50; core = S.cyl('core', .1, .1, lime, bevel=.04); core.location.z = .34
    inner = S.cyl('dish', .39, .02, mat('dish', hexc('20232F'), .5), bevel=.005); inner.location.z = .53
    at = N.hand('L', 1.3) + Vector((-.12, -.24, .16))
    S.put(S.group('megaphone', [horn, back, rim, core, inner]), at, (0, -1.25, .80), .95)
    for k, a in enumerate((26, 0, -26)):  # what he shouts
        d = Vector((-.75 * math.cos(math.radians(a)), -.5, math.sin(math.radians(a)) + .28)); p = at + d * .85
        stroke([p, p + d * .2], .033, mat('ray', hexc(COLORS['news']), .4, emit=1.6))


def hall(N):
    """The empty gym behind the weekly 9:16 poster (backend/bot/week_poster.py lays a separate, moving Nex over it).
    Grey on purpose: the poster is tinted in the person's accent colour."""
    for o in nex.sc.objects:
        if o.type == 'MESH' and o.name.split('.')[0] not in ('floor', 'wall'): o.hide_render = True
        if o.type == 'LIGHT': o.data.energy *= .22
    steel, dark, rubber = mat('frame', hexc('3A3A3E'), .42, .7), mat('hole', hexc('0A0A0B'), .8), mat('rubber', hexc('232326'), .5, coat=.3)
    chrome, lamp = mat('chrome', (.6, .6, .62), .22, .95), mat('lamp', hexc('FFFFFF'), .5, emit=16, coat=0)

    def beam(x, y, z, w, d, h):
        b = slab('beam', w, h, d, steel, .015); b.location = (x, y, z)

    for x in (-.35, 1.45):        # the rack: four posts with holes, tied together
        for y in (.9, 2.3):
            beam(x, y, 1.75, .17, .17, 3.5)
            for k in range(22):
                h = S.cyl('hole', .03, .03, dark, bevel=.002); h.rotation_euler.x = math.pi / 2; h.location = (x, y - .09, .5 + k * .13)
        beam(x, 1.6, 3.4, .14, 1.4, .14); beam(x, 1.6, .08, .17, 1.7, .16)
    for y in (.9, 2.3): beam(.55, y, 3.42, 1.8, .14, .14)
    pull = S.cyl('pull', .035, 1.8, chrome, 'X'); pull.location = (.55, .8, 3.18)
    bar = [S.cyl('bar', .032, 3.9, chrome, 'X')]
    for side in (-1, 1):
        for x, rad, w in ((1.32, .56, .12), (1.46, .56, .12), (1.59, .40, .09), (1.69, .27, .07)):
            q = S.cyl('disc', rad, w, rubber, 'X', .03); q.location.x = side * x; bar.append(q)
        q = S.cyl('collar', .06, .1, chrome, 'X', .01); q.location.x = side * 1.78; bar.append(q)
    S.put(S.group('bar', bar), (.55, .72, 1.95))
    for z in (.42, .95):          # dumbbells on a stand by the wall
        beam(-2.5, 3.3, z - .2, 2.5, .5, .06)
        for k in range(7):
            for off in (-.13, .13):
                q = S.cyl('dumb', .16, .15, rubber, bevel=.03); q.rotation_euler.x = math.pi / 2; q.location = (-3.55 + k * .35, 3.2 + off, z)
    for x in (-5.4, -3.6, -1.8, 0, 1.8, 3.6):  # panel joints on the wall
        j = slab('joint', .025, 9, .02, dark, .005); j.location = (x, 4.18, 4)
    t = S.cyl('tube', .05, 2.3, lamp, 'X', .02); S.put(t, (.35, .9, 4.35), (0, .0, .35))
    case = slab('case', 2.5, .1, .2, dark, .02); S.put(case, (.35, .9, 4.45), (0, 0, .35))
    light((.35, .9, 4.2), (.5, 1.6, 0), 420, 'FFFFFF', 1.8)
    light((2.6, -.8, 3.6), (.6, 1.6, 1.4), 260, 'FFFFFF', 1.2)


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if a != '--draft']; out = Path(args[0]); out.mkdir(parents=True, exist_ok=True); draft = '--draft' in sys.argv
    for name in args[1:] or [*COLORS, 'hall']:
        N = Nex(); room(COLORS.get(name, 'FFFFFF')); globals()['list_' if name == 'list' else name](N)
        N.frame_camera(-.7, 1.72, 5.6, .55); r = nex.sc.render; r.film_transparent = False
        nex.sc.cycles.samples = 12 if draft else 48
        r.resolution_x, r.resolution_y = (400, 400) if draft else (1000, 1000)
        if name == 'hall':
            c = N.cam; c.location = (-4.6, -7.2, 1.35); c.rotation_euler = (Vector((-.95, 1.2, 2.2)) - c.location).to_track_quat('-Z', 'Y').to_euler()
            c.data.lens *= .86; r.resolution_x, r.resolution_y = (432, 480) if draft else (1080, 1200)
        r.filepath = str(out / f'{name}.png'); bpy.ops.render.render(write_still=True)
