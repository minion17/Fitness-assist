"""Regression check for the saved athlete demonstration."""
import bpy
from mathutils import Vector
sc = bpy.context.scene
objs = bpy.data.objects
rig = objs['NEX_Rig']
kit = objs['NEX • Wardrobe']
assert sc.frame_end == 234
for i in range(1,235):
    sc.frame_set(i)
    assert (kit['outfit'], kit['head'], kit['feet'], kit['shoulder']) == (3,3,1,1)
    expected = (0,0) if i < 79 else (1,1) if i < 157 else (0,3)
    for side,value in zip('LR',expected):
        assert kit['hand.'+side] == value, (i,side)
        for k,name in enumerate(['dumbbell','glass','trophy'],1):
            root = objs['hand.'+side+' • '+name]
            assert all(o.hide_render == (k!=value) for o in root.children_recursive), (i,side,name)
        b = rig.pose.bones['arm.'+side]
        tip = rig.matrix_world @ (b.head + 1.35*(b.tail-b.head))
        m = objs['Grip.'+side].matrix_world
        assert (tip-m.translation).length < .0001
        assert (m.to_scale()-Vector((1,1,1))).length < .0001
    for name in ['outfit • athlete','head • athlete','feet • trainers','shoulder • towel']:
        assert not objs[name].hide_render
print('PASS 234 frames, grip transforms, prop swaps, costume visibility')
