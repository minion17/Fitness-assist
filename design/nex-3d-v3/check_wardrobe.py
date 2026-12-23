"""blender -b out/NEX-Wardrobe.blend --disable-autoexec -P check_wardrobe.py"""
import bpy
from mathutils import Vector

scene = bpy.context.scene
objects = bpy.data.objects
control = objects['NEX • Wardrobe']
rig = objects['NEX_Rig']
for slot, items in [('outfit', ['sport','pilot']), ('head',['band','gold']),
                    ('hand.L',['dumbbell','glass','trophy']), ('hand.R',['dumbbell','glass','trophy'])]:
    initial = control[slot]
    for selected in range(len(items)+1):
        control[slot] = selected
        control.update_tag()
        bpy.context.view_layer.update()
        for i, name in enumerate(items, 1):
            root = objects[slot+' • '+name]
            for part in [root, *root.children_recursive]:
                assert part.hide_render == part.hide_viewport == (i != selected), (slot, selected, part.name)
    control[slot] = initial
    control.update_tag()

for frame in range(scene.frame_start,scene.frame_end+1):
    scene.frame_set(frame)
    for s in 'LR':
        b = rig.pose.bones['arm.'+s]
        target = rig.matrix_world @ (b.head + 1.35*(b.tail-b.head))
        m = objects['Grip.'+s].matrix_world
        assert (target-m.translation).length < 1e-4, (frame, s)
        assert (m.to_scale()-Vector((1,1,1))).length < 1e-4
print('PASS: independent controls, grip positions and rigid scale', scene.frame_end)
