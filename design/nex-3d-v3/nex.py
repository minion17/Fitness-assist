"""NEX v3: a poseable model. Body, arms and feet are separate shapes moved by the skeleton and fused again on every
frame (voxel remesh), so a raised arm keeps its form and never tears or swells at the shoulder.
Needs `pip install bpy==5.3.1` (or Blender itself). See README.md for the commands."""
import ast, math, sys
from pathlib import Path
import bpy
from mathutils import Euler, Matrix, Vector
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent


def _tables():
    """The silhouette and the screen outline measured from the original picture live in the v2 script."""
    tree = ast.parse((HERE.parent / 'nex-3d-v2' / 'build_nex.py').read_text())
    return {n.targets[0].id: ast.literal_eval(n.value) for n in tree.body
            if isinstance(n, ast.Assign) and getattr(n.targets[0], 'id', '') in ('silhouette', 'outline')}


T = _tables()
SHOULDER = {'L': Vector((-.80, -.06, .93)), 'R': Vector((.80, -.06, .93))}
MOUTH = 1.13        # height of the middle of the mouth
ARM = .40          # shoulder to the middle of the hand
REST_A = 28        # degrees the arm hangs away from straight down
sc = None


def mat(name, color, rough=.3, metal=0, emit=0, alpha=1, coat=.35):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']; i = b.inputs
    i['Base Color'].default_value = (*color, 1); i['Roughness'].default_value = rough
    i['Metallic'].default_value = metal; i['Alpha'].default_value = alpha
    i['Coat Weight'].default_value = coat; i['Coat Roughness'].default_value = .12
    if emit: i['Emission Color'].default_value = (*color, 1); i['Emission Strength'].default_value = emit
    return m


def hexc(h):
    f = lambda c: c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4
    return tuple(f(int(h[k:k + 2], 16) / 255) for k in (0, 2, 4))


def obj(name, verts, faces, material=None):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    for p in me.polygons: p.use_smooth = True
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
    if material: me.materials.append(material)
    return o


def loft(rows, na=96):
    """rows: (z, rx, ry, cx, cy) bottom to top"""
    v = [(cx + rx * math.cos(2 * math.pi * j / na), cy + ry * math.sin(2 * math.pi * j / na), z)
         for z, rx, ry, cx, cy in rows for j in range(na)]
    n = len(rows)
    f = [(i * na + j, i * na + (j + 1) % na, (i + 1) * na + (j + 1) % na, (i + 1) * na + j) for i in range(n - 1) for j in range(na)]
    return v, f + [tuple(reversed(range(na))), tuple((n - 1) * na + j for j in range(na))]


def ball(center, radii, rot=Matrix(), n=40):
    rows = []
    for i in range(n + 1):
        a = -math.pi / 2 + math.pi * (i + .5) / (n + 1)
        rows.append((math.sin(a), math.cos(a), math.cos(a), 0, 0))
    v, f = loft(rows, 48)
    return [tuple(Vector(center) + rot @ Vector((p[0] * radii[0], p[1] * radii[1], p[2] * radii[2]))) for p in v], f


def body_rows(n=170):
    P = [((1070 - y) * .003, (r - l) * .0015, ((l + r) / 2 - 627) * .003) for y, l, r in reversed(T['silhouette'])]
    # the lowest rows of the picture are the gap between the legs: close the belly as a round bottom instead
    P = [p for p in P if p[0] > .45]
    P = [(.15, .05, 0), (.165, .28, 0), (.22, .52, 0), (.33, .70, 0)] + P
    out = []
    for i in range(n):
        z = P[0][0] + (P[-1][0] - P[0][0]) * i / (n - 1)
        k = max(j for j in range(len(P) - 1) if P[j][0] <= z + 1e-9)
        a, b, c, d = P[max(0, k - 1)], P[k], P[k + 1], P[min(len(P) - 1, k + 2)]
        t = (z - b[0]) / (c[0] - b[0])
        h = lambda j: .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3)
        rx = max(.02, h(1)); out.append((z, rx, rx * .80, h(2), 0))
    return out


def arm_dir(side, a, f):
    s = 1 if side == 'R' else -1; a, f = math.radians(a), math.radians(f)
    return Vector((s * math.sin(a) * math.cos(f), -math.sin(f), -math.cos(a) * math.cos(f)))


# body, screen, eyes, glow of the eyes (0 = drawn in ink on a light screen)
SKINS = {'white': ((.80, .79, .93), (.002, .002, .006), (.34, .68, 1), 3.2),
         'lime': ((.38, .80, .004), (.002, .002, .004), (.86, .95, 1), 1.5),
         'black': ((.018, .018, .020), (.86, .86, .88), (.004, .004, .005), 0)}


class Nex:
    def __init__(self, skin='white'):
        self.skin = skin; color, self.screen, self.ink, self.glow = SKINS[skin]
        global sc
        bpy.ops.wm.read_factory_settings(use_empty=True)
        sc = bpy.context.scene
        self.pearl = mat('NEX pearl', color, .24, .03)
        i = self.pearl.node_tree.nodes['Principled BSDF'].inputs
        i['Thin Film Thickness'].default_value = 380 if skin == 'white' else 0; i['Thin Film IOR'].default_value = 1.25
        i['Subsurface Weight'].default_value = .12 if self.skin == 'white' else 0; i['Subsurface Radius'].default_value = (.2, .16, .3)
        self._rig(); self._body(); self._face(); self._studio()
        for m in self.body.modifiers: m.show_viewport = m.type == 'ARMATURE'  # fusing is only for the picture; posing stays quick

    # --- skeleton -------------------------------------------------------------------------------------------------
    def _rig(self):
        arm = bpy.data.armatures.new('NEX_Armature'); self.rig = bpy.data.objects.new('NEX_Rig', arm)
        sc.collection.objects.link(self.rig); bpy.context.view_layer.objects.active = self.rig
        bpy.ops.object.mode_set(mode='EDIT')
        bones = [('root', (0, 0, 0), (0, 0, .2), None), ('body', (0, 0, .2), (0, 0, 1.2), 'root'), ('crest', (0, 0, 2.0), (0, 0, 2.7), 'body')]
        bones += [('arm.' + s, SHOULDER[s], SHOULDER[s] + arm_dir(s, REST_A, 8) * ARM, 'body') for s in 'LR']
        bones += [('foot.' + s, (x, 0, .42), (x, -.02, .1), 'root') for s, x in (('L', -.45), ('R', .45))]
        for n, h, t, p in bones:
            b = arm.edit_bones.new(n); b.head, b.tail = h, t
            if p: b.parent = arm.edit_bones[p]
            if n[:3] == 'arm': b.inherit_scale = 'NONE'
        bpy.ops.object.mode_set(mode='OBJECT')
        for pb in self.rig.pose.bones: pb.rotation_mode = 'QUATERNION'

    def _bind(self, o, weights):
        o.parent = self.rig
        for n, w in weights.items():
            g = o.vertex_groups.new(name=n)
            for i, x in w: g.add([i], x, 'REPLACE')
        m = o.modifiers.new('Skeleton', 'ARMATURE'); m.object = self.rig

    def _body(self):
        V, F, W = [], [], {}
        def add(part, bone):
            v, f = part; k = len(V); V.extend(v); F.extend(tuple(i + k for i in q) for q in f)
            for i, p in enumerate(v):
                c = min(1, max(0, (p[2] - 1.95) / .75)) ** 1.5 if bone == 'body' else 0
                if c: W.setdefault('crest', []).append((i + k, c))
                if c < 1: W.setdefault(bone, []).append((i + k, 1 - c))
        add(loft(body_rows(), 128), 'body')
        for s, x in (('L', -.45), ('R', .45)):
            add(ball((x, -.05, .33), (.275, .33, .345)), 'foot.' + s)
            d = arm_dir(s, REST_A, 8)
            add(ball(SHOULDER[s] + d * (ARM * .72), (.215, .235, .345), d.to_track_quat('Z', 'Y').to_matrix()), 'arm.' + s)
        self.body = obj('NEX_Body', V, F, self.pearl); self._bind(self.body, W)
        m = self.body.modifiers.new('Fuse', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = .016; m.use_smooth_shade = True
        m = self.body.modifiers.new('Soft joints', 'SMOOTH'); m.factor = .6; m.iterations = 22

    # --- face -----------------------------------------------------------------------------------------------------
    def _face(self):
        bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get()
        tree = BVHTree.FromObject(self.body, dg)
        def front(x, z):
            hit = tree.ray_cast(Vector((x, -4, z)), Vector((0, 1, 0)))[0]
            return hit.y if hit else 0
        pts = [((x - 627) * .003, (1070 - y) * .003) for x, y in T['outline']]
        # resample the outline smoothly
        n = len(pts); ring = []
        for i in range(n):
            a, b, c, d = pts[i - 1], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]
            for k in range(6):
                t = k / 6
                ring.append(tuple(.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3) for j in (0, 1)))
        for _ in range(12): ring = [tuple((ring[i - 1][j] + 2 * ring[i][j] + ring[(i + 1) % len(ring)][j]) / 4 for j in (0, 1)) for i in range(len(ring))]
        cz = 1.335; m = len(ring)
        def shell(name, profile, material):  # profile: (scale of the outline, height over the body)
            v, f = [], []
            for s, h in profile:
                for x, z in ring:
                    px, pz = x * s, cz + (z - cz) * s
                    v.append((px, front(px, pz) - h, pz))
            for r in range(len(profile) - 1):
                f += [(r * m + j, r * m + (j + 1) % m, (r + 1) * m + (j + 1) % m, (r + 1) * m + j) for j in range(m)]
            if profile[0][0] < .1: f.append(tuple(reversed(range(m))))
            o = obj(name, v, f, material); self._bind(o, {'body': [(i, 1) for i in range(len(v))]}); return o
        dome = [(s / 24, .034 * (1 - (s / 24) ** 6) + .008) for s in range(1, 24)] + [(1, .004), (1.004, -.03)]
        self.visor = shell('NEX_Visor', dome, mat('NEX visor', self.screen, .22, 0, coat=.25))
        shell('NEX_Rim', [(.985, -.02), (.992, .012), (1.004, .022), (1.018, .018), (1.03, .004), (1.04, -.02)], mat('NEX rim', tuple(c * .4 for c in self.pearl.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value[:3]), .25, .1))
        bpy.context.view_layer.update()
        vt = BVHTree.FromObject(self.visor, bpy.context.evaluated_depsgraph_get())
        self._vy = lambda x, z: (vt.ray_cast(Vector((x, -4, z)), Vector((0, 1, 0)))[0] or Vector((0, front(x, z), 0))).y
        self.led = mat('NEX LED', self.ink, .3, emit=self.glow, coat=0)
        self.eyes = {}
        W = .165
        arc = lambda up, w=W, h=.135: [(w * math.cos(math.pi * k / 40), (h if up else -h) * math.sin(math.pi * k / 40)) for k in range(41)]
        self._eye('happy', stroke=arc(True), dz=-.05)
        self._eye('sleep', stroke=arc(False, .15, .07), dz=0)
        self._eye('sad', stroke=[(-.15, -.075), (-.05, -.015), (.05, .035), (.13, .06)], dz=-.02, mirror=True)
        self._eye('strain', stroke=[(-.13, .12), (.10, 0), (-.13, -.12)], mirror=True)
        star = []
        for k in range(160):
            a = 2 * math.pi * k / 160; r = .235 / (abs(math.cos(a)) ** .55 + abs(math.sin(a)) ** .55) ** (1 / .55) * 1.0
            star.append((r * math.cos(a), r * math.sin(a) * 1.12))
        self._eye('star', fill=star)
        self._eye('open', fill=[(.105 * math.cos(2 * math.pi * k / 80), .15 * math.sin(2 * math.pi * k / 80)) for k in range(80)])
        self.look('happy')

    def _eye(self, name, stroke=None, fill=None, dz=0, mirror=False, r=.047):
        for side, cx in (('L', -.36), ('R', .36)):
            v, f = [], []
            flip = -1 if (mirror and side == 'R') else 1
            if fill:
                n = len(fill)
                for s in range(1, 13):
                    for x, z in fill: v.append((x * s / 12, z * s / 12))
                f = [(q * n + j, q * n + (j + 1) % n, (q + 1) * n + (j + 1) % n, (q + 1) * n + j) for q in range(11) for j in range(n)] + [tuple(reversed(range(n)))]
            else:  # a stroke with round ends, as a flat strip
                P = [Vector((x * flip, z)) for x, z in stroke]; D = [P[0]]
                for a, b in zip(P, P[1:]):
                    k = max(1, int((b - a).length / .012)); D += [a.lerp(b, (i + 1) / k) for i in range(k)]
                for p in D:  # overlapping discs: simple and always round
                    k = len(v); v += [(p.x + q * r / 3 * math.cos(2 * math.pi * j / 24), p.y + q * r / 3 * math.sin(2 * math.pi * j / 24)) for q in (1, 2, 3) for j in range(24)]
                    f += [tuple(k + j for j in range(24))] + [(k + q * 24 + j, k + q * 24 + (j + 1) % 24, k + (q + 1) * 24 + (j + 1) % 24, k + (q + 1) * 24 + j) for q in (0, 1) for j in range(24)]
            zc = 1.36 + dz
            pts = [(cx + x, self._vy(cx + x, zc + z) - .006, zc + z) for x, z in v]
            o = obj(f'NEX_Eye.{name}.{side}', pts, f, self.led); self._bind(o, {'body': [(i, 1) for i in range(len(pts))]})
            o.shape_key_add(name='Basis'); key = o.shape_key_add(name='Blink')
            for q in key.data: q.co.z = 1.35 + (q.co.z - 1.35) * .10
            if name == 'open':  # the round eyes can wander: see gaze()
                for turn, dx, dz2 in (('Up', 0, .1), ('Side', .1, 0)):
                    for q, (x, y, z) in zip(o.shape_key_add(name=turn).data, pts): q.co = (x + dx, self._vy(x + dx, z + dz2) - .006, z + dz2)
            self.eyes.setdefault(name, []).append(o)

    def look(self, left, right=None, blink=0, frame=None):
        right = right or left
        for n, pair in self.eyes.items():
            for o, want in zip(pair, (left, right)):
                o.hide_render = o.hide_viewport = n != want
                k = o.data.shape_keys.key_blocks['Blink']; k.value = blink
                if frame is not None:
                    o.keyframe_insert('hide_render', frame=frame); o.keyframe_insert('hide_viewport', frame=frame); k.keyframe_insert('value', frame=frame)

    def gaze(self, up=0, side=0, frame=None):
        """Where the open eyes look, 1 is a tenth of a unit."""
        for o in self.eyes['open']:
            K = o.data.shape_keys.key_blocks
            for k, v in (('Up', up), ('Side', side)):
                K[k].value = v
                if frame is not None: K[k].keyframe_insert('value', frame=frame)

    def mouth(self):
        """A mouth on the screen for scenes that need one: 0..1 of each shape key, mixed by say(). Without keys it is a small smile."""
        def patch(name, material, shapes, lift):  # an oval that shape keys widen, open, bend and push aside; it stays on the screen
            ring = [(r / 8 * math.cos(2 * math.pi * j / 48), r / 8 * math.sin(2 * math.pi * j / 48)) for r in range(1, 9) for j in range(48)]
            def at(w, h, bend=0, dx=0, z=0):
                P = [(dx + w * x, MOUTH + z + h * y + bend * x * x) for x, y in ring]
                return [(x, self._vy(x, z) - lift, z) for x, z in P]
            f = [(q * 48 + j, q * 48 + (j + 1) % 48, (q + 1) * 48 + (j + 1) % 48, (q + 1) * 48 + j) for q in range(7) for j in range(48)] + [tuple(reversed(range(48)))]
            v = at(**shapes['Basis']); o = obj(name, v, f, material); self._bind(o, {'body': [(i, 1) for i in range(len(v))]})
            for key, shape in shapes.items():
                k = o.shape_key_add(name=key)
                for q, co in zip(k.data, at(**shape)): q.co = co
            return o
        smile, tongue = dict(w=.115, h=.026, bend=.05, z=-.02), dict(w=.05, h=.008, z=-.05)
        self.lips = [patch('NEX_Mouth', self.led, {'Basis': smile, 'open': dict(w=.105, h=.12), 'left': dict(w=.095, h=.052, dx=-.055), 'right': dict(w=.095, h=.052, dx=.055), 'small': dict(w=.065, h=.030)}, .006),
                     patch('NEX_Tongue', mat('tongue', hexc('FF5C8A'), .4, emit=.6), {'Basis': dict(w=.001, h=.001), 'open': dict(w=.062, h=.042, z=-.068)}, .012)]
        self.blush = [obj('NEX_Blush', *self._spot(x), mat('blush', hexc('FF6FA5'), .5, emit=.5, alpha=.55, coat=0)) for x in (-.50, .50)]
        for o in self.blush: self._bind(o, {'body': [(i, 1) for i in range(len(o.data.vertices))]})

    def _spot(self, cx, cz=1.16):
        v = [(cx, self._vy(cx, cz) - .005, cz)] + [(cx + .075 * math.cos(a), self._vy(cx + .075 * math.cos(a), cz + .042 * math.sin(a)) - .005, cz + .042 * math.sin(a)) for a in (2 * math.pi * k / 40 for k in range(40))]
        return v, [(0, k + 1, (k + 1) % 40 + 1) for k in range(40)]

    def say(self, frame=None, **shape):
        for o in self.lips:
            for k in o.data.shape_keys.key_blocks[1:]:
                k.value = shape.get(k.name, 0)
                if frame is not None: k.keyframe_insert('value', frame=frame)

    # --- pose -----------------------------------------------------------------------------------------------------
    def pose(self, frame=None, z=0, x=0, yaw=0, roll=0, lean=0, nod=0, squash=0, crest=0, armL=(REST_A, 8, 1), armR=(REST_A, 8, 1), footL=(0, 0), footR=(0, 0)):
        """Degrees. yaw turns to the side, roll tips the whole figure, lean/nod bend the body over the feet.
        arm = (up from hanging, towards the viewer, stretch); foot = (lift, swing)."""
        B = self.rig.pose.bones; R = math.radians
        def rot(b, m):  # a turn given in model axes, put into the bone's own axes
            r = b.bone.matrix_local.to_3x3(); b.rotation_quaternion = (r.inverted() @ m.to_3x3() @ r).to_quaternion()
        rot(B['root'], Matrix.Rotation(R(roll), 3, 'Y') @ Matrix.Rotation(R(yaw), 3, 'Z'))
        B['root'].location = B['root'].bone.matrix_local.to_3x3().inverted() @ Vector((x, 0, z))
        rot(B['body'], Matrix.Rotation(R(lean), 3, 'Y') @ Matrix.Rotation(R(nod), 3, 'X'))
        k = 1 - squash; B['body'].scale = (k ** -.5, k, k ** -.5)
        rot(B['crest'], Matrix.Rotation(R(crest), 3, 'Y'))
        for s, (a, f, st) in (('L', armL), ('R', armR)):
            rot(B['arm.' + s], arm_dir(s, REST_A, 8).rotation_difference(arm_dir(s, a, f)).to_matrix())
            B['arm.' + s].scale = (st ** -.35, st, st ** -.35)
        for s, (lift, swing) in (('L', footL), ('R', footR)):
            b = B['foot.' + s]; rot(b, Matrix.Rotation(R(swing), 3, 'Y'))
            b.location = b.bone.matrix_local.to_3x3().inverted() @ Vector((0, 0, lift))
        if frame is not None:
            for b in B:
                for p in ('location', 'rotation_quaternion', 'scale'): b.keyframe_insert(p, frame=frame)
        bpy.context.view_layer.update()

    def hand(self, side, out=1.35):
        b = self.rig.pose.bones['arm.' + side]
        return self.rig.matrix_world @ (b.head + (b.tail - b.head) * out)

    # --- light and camera -------------------------------------------------------------------------------------------
    def _studio(self):
        aim = lambda o, p: setattr(o, 'rotation_euler', (Vector(p) - o.location).to_track_quat('-Z', 'Y').to_euler())
        def area(name, pos, power, color, size, shine=True):
            d = bpy.data.lights.new(name, 'AREA'); d.energy, d.color, d.shape, d.size = power, color, 'DISK', size
            o = bpy.data.objects.new(name, d); sc.collection.objects.link(o); o.location = pos; aim(o, (0, 0, 1.25)); o.visible_glossy = shine
        area('Key', (-2.6, -3.4, 5.4), 150, (.95, .95, 1), 1.6)
        area('Top strip', (2.0, -2.2, 5.2), 60, (1, .88, .95), .9)
        area('Rim cool', (-4, 1.2, 2.8), 210, (.36, .44, 1), 2.4)
        area('Rim warm', (4, 1.0, 1.9), 250, (1, .56, .34), 2.4)
        area('Low warm', (-3.4, -1.6, .2), 30, (1, .72, .52), 1.4, False)
        area('Front fill', (0, -7, 1.6), 125, (.95, .93, 1), 5, False)
        w = bpy.data.worlds.new('World'); sc.world = w; w.use_nodes = True
        w.node_tree.nodes['Background'].inputs[0].default_value = (.62, .62, .82, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .22
        c = bpy.data.cameras.new('Camera'); c.lens = 85; self.cam = bpy.data.objects.new('Camera', c); sc.collection.objects.link(self.cam); sc.camera = self.cam
        self.frame_camera()
        r = sc.render; r.engine = 'CYCLES'; r.film_transparent = True; r.fps = 30; r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA'
        sc.cycles.use_denoising = True; sc.cycles.samples = 32; sc.cycles.use_adaptive_sampling = True; sc.cycles.adaptive_threshold = .03
        sc.cycles.max_bounces = 5; sc.view_settings.view_transform = 'Standard'
        g = bpy.data.node_groups.new('LED glow', 'CompositorNodeTree'); g.interface.new_socket(name='Image', in_out='OUTPUT', socket_type='NodeSocketColor')
        rl = g.nodes.new('CompositorNodeRLayers'); gl = g.nodes.new('CompositorNodeGlare'); out = g.nodes.new('NodeGroupOutput')
        for k, v in {'Type': 'Bloom', 'Quality': 'High', 'Threshold': 1.0, 'Size': .30, 'Strength': .55, 'Saturation': 1.4, 'Tint': (.25, .45, 1, 1)}.items(): gl.inputs[k].default_value = v
        g.links.new(rl.outputs['Image'], gl.inputs['Image']); g.links.new(gl.outputs['Image'], out.inputs['Image']); sc.compositing_node_group = g

    def frame_camera(self, x=0, z=1.36, width=3.75, up=.35):
        """width: how much of the scene (in units) fits across the picture"""
        d = width * self.cam.data.lens / 36
        self.cam.location = (x, -d, z + up); self.cam.rotation_euler = (Vector((x, 0, z)) - self.cam.location).to_track_quat('-Z', 'Y').to_euler()

    def render(self, path, size=512, samples=None):
        sc.render.resolution_x = sc.render.resolution_y = size
        if samples: sc.cycles.samples = samples
        sc.render.filepath = str(path); bpy.ops.render.render(write_still=True)
