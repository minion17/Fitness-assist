"""NEX v3 wardrobe. Blender-native controls and attachments, no playback scripts."""
from pathlib import Path
import sys
import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
import nex
from nex import ARM, Nex, body_rows, hexc, loft, mat, obj
from scenes import anim_gym, anim_hello, anim_winner, dumbbell, glass, trophy

SLOTS = {
    'outfit': ('none', 'sport', 'pilot', 'athlete'),
    'head': ('none', 'band', 'gold', 'athlete'),
    'feet': ('none', 'trainers'),
    'shoulder': ('none', 'towel'),
    'hand.L': ('none', 'dumbbell', 'glass', 'trophy'),
    'hand.R': ('none', 'dumbbell', 'glass', 'trophy'),
}


def empty(name):
    o = bpy.data.objects.new(name, None)
    nex.sc.collection.objects.link(o)
    o.empty_display_size = .07
    return o


def grip(n, side):
    # Bone parenting measures from the tail. A second empty removes the
    # nonuniform arm scale and keeps drinks upright relative to the character.
    tip = empty('Tip.' + side)
    tip.parent = n.rig
    tip.parent_type = 'BONE'
    tip.parent_bone = 'arm.' + side
    tip.location.y = .35 * ARM
    socket = empty('Grip.' + side)
    socket.constraints.new('COPY_LOCATION').target = tip
    rotation = socket.constraints.new('COPY_ROTATION')
    axis = empty('Orientation.' + side)
    axis.parent = n.rig
    axis.parent_type = 'BONE'
    axis.parent_bone = 'root'
    axis.rotation_mode = 'QUATERNION'
    axis.rotation_quaternion = n.rig.data.bones['root'].matrix_local.to_quaternion().inverted()
    rotation.target = axis
    return socket


def garment(n, name, bottom, top, fabric, trim, stripes, clearance=.033):
    # Same rest surface and crest weights as Nex._body, independent of voxel topology.
    rows = [(z, rx+clearance, ry+clearance, x, y)
            for z, rx, ry, x, y in body_rows() if bottom <= z <= top]
    verts, faces = loft(rows, 128)
    cloth = obj(name, verts, faces[:-2], fabric)
    cloth.data.materials.append(trim)
    for face in cloth.data.polygons:
        z = face.center.z
        if any(lo <= z <= hi for lo, hi in stripes):
            face.material_index = 1
    weights = {'body': [], 'crest': []}
    for i, (_, _, z) in enumerate(verts):
        c = min(1, max(0, (z - 1.95) / .75)) ** 1.5
        weights['body'].append((i, 1-c))
        if c:
            weights['crest'].append((i, c))
    n._bind(cloth, weights)
    cloth.modifiers.new('Fabric thickness', 'SOLIDIFY').thickness = .018
    edge = cloth.modifiers.new('Rounded seam', 'BEVEL')
    edge.width, edge.segments = .006, 3
    if bottom < 1:
        # Raised lightning insignia follows the same torso transform.
        points = [(.022,.735),(-.108,.555),(-.018,.555),(-.05,.435),(.106,.625),(.016,.625),(.072,.735)]
        def front(x, z):
            _, rx, ry, cx, cy = min(rows, key=lambda row: abs(row[0]-z))
            return cy - ry*(1-((x-cx)/rx)**2)**.5 - .018
        badge = obj(name + ' bolt', [(x, front(x,z), z) for x,z in points],
                    [tuple(range(len(points)))], trim)
        badge.parent = n.rig
        badge.parent_type = 'BONE'
        badge.parent_bone = 'body'
        bone = n.rig.data.bones['body']
        badge.matrix_parent_inverse = (bone.matrix_local @ nex.Matrix.Translation((0,bone.length,0))).inverted()
        badge.modifiers.new('Patch','SOLIDIFY').thickness = .008
        cloth['badge'] = badge
    return cloth


class Wardrobe:
    def __init__(self, n):
        self.model = n
        self.control = empty('NEX • Wardrobe')
        self.control.empty_display_size = .35
        self.items = {}
        self.grips = {}
        for slot, choices in SLOTS.items():
            self.control[slot] = 0
            self.control.id_properties_ui(slot).update(
                min=0, max=len(choices)-1,
                description=', '.join(f'{i} = {v}' for i, v in enumerate(choices)))
        violet = mat('Ultraviolet', hexc('6235CE'), .45)
        mint = mat('Mint piping', hexc('53FFCD'), .32, emit=.32)
        navy = mat('Midnight', hexc('18223D'), .38)
        gold = mat('Solar gold', hexc('FFB445'), .26, .52)
        self.register('outfit', 'sport', garment(n, 'Sprint', .32, .84, violet, mint, [(.35,.39),(.78,.82)]))
        self.register('outfit', 'pilot', garment(n, 'Pilot', .26, .83, navy, gold, [(.32,.36),(.4,.43),(.75,.83)]))
        self.register('head', 'band', garment(n, 'Sport band', 1.89, 2.08, violet, mint, [(1.96,2.0)]))
        self.register('head', 'gold', garment(n, 'Gold band', 1.92, 2.03, gold, navy, [(1.95,1.98)]))
        for side in 'LR':
            self.grips[side] = grip(n, side)
            self.attach(side, 'dumbbell', dumbbell('Weight.'+side), (0,-.17,0))
            self.attach(side, 'glass', glass(), (0,-.19,.09))
            self.attach(side, 'trophy', trophy(), (0,-.15,-.08), .88)
        from athlete import install
        install(self)
        n.wardrobe = self

    def attach(self, side, item, root, offset, size=1):
        root.parent = self.grips[side]
        root.location = offset
        root.scale = (size,)*3
        self.register('hand.'+side, item, root)

    def register(self, slot, item, root, *extras):
        index = SLOTS[slot].index(item)
        if not index or (slot, item) in self.items:
            raise ValueError((slot, item))
        self.items[slot, item] = root
        root.name = slot + ' • ' + item
        parts = [root, *root.children_recursive, *extras]
        if 'badge' in root:
            parts.append(root['badge'])
        for part in parts:
            for path in ('hide_viewport', 'hide_render'):
                driver = part.driver_add(path).driver
                var = driver.variables.new()
                var.name = 'choice'
                var.targets[0].id = self.control
                var.targets[0].data_path = f'["{slot}"]'
                driver.expression = f'choice != {index}'

    def equip(self, **choices):
        values = {slot: SLOTS[slot].index(item) for slot, item in choices.items()}
        for slot, value in values.items():
            self.control[slot] = value
        self.control.update_tag()
        bpy.context.view_layer.update()


def demo():
    n = Nex()
    w = Wardrobe(n)
    sc = nex.sc
    sc.frame_start = 1
    start = 1
    for name, make, options in [('Hello', anim_hello, {}), ('Gym', anim_gym, {'props': False}),
                                ('Victory', anim_winner, {'props': False})]:
        before = set(sc.objects)
        count, step = make(n, **options)
        for effect in set(sc.objects) - before:
            for path in ('hide_render', 'hide_viewport'):
                effect.driver_add(path).driver.expression = f'frame < {start} or frame >= {start+count}'
        sc.timeline_markers.new(name, frame=start)
        for i in range(count):
            step(i/count, start+i)
        start += count
    sc.frame_end = start-1
    n.frame_camera(0,1.55,4.25)
    sc.render.resolution_x = sc.render.resolution_y = 512
    sc.frame_set(95)
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == 'VIEW_3D':
                area.spaces.active.region_3d.view_perspective = 'CAMERA'
                area.spaces.active.overlay.show_overlays = False
                area.spaces.active.shading.color_type = 'MATERIAL'
            elif area.type == 'PROPERTIES':
                area.spaces.active.context = 'OBJECT'
    w.equip(outfit='sport', head='band', **{'hand.L':'dumbbell','hand.R':'dumbbell'})
    bpy.ops.object.select_all(action='DESELECT')
    w.control.select_set(True)
    bpy.context.view_layer.objects.active = w.control
    return w


if __name__ == '__main__':
    w = demo()
    out = Path(__file__).resolve().parent / 'out'
    out.mkdir(exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(out/'NEX-Wardrobe.blend'), compress=True)
    for label, frame, kit in [
        ('sport',95,{}), ('pilot',175,{'outfit':'pilot','head':'gold','hand.L':'none','hand.R':'trophy'}),
        ('drink',1,{'head':'none','hand.L':'glass','hand.R':'none'})]:
        nex.sc.frame_set(frame)
        w.equip(**kit)
        for side, socket in w.grips.items():
            assert (socket.matrix_world.translation-w.model.hand(side)).length < .0001
        w.model.render(out/f'kit-{label}.png', 480, 12)
