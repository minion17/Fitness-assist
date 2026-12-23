"""Check the baked garment with Blender auto-execution disabled."""
import bpy
from pathlib import Path
from mathutils import Vector
sc=bpy.context.scene
flaps=[o for o in sc.objects if 'towel_layer' in o]
assert len(flaps)==2
for flap in flaps:
    for key in list(flap.data.shape_keys.key_blocks)[1:]:
        assert all((key.data[i].co-flap.data.vertices[i].co).length < .00001 for i in range(33))
values = []
for frame in range(1,235):
    sc.frame_set(frame)
    values.append([tuple(k.value for k in list(f.data.shape_keys.key_blocks)[1:]) for f in flaps])
    assert all(-.091 <= val[1] <= 1 for val in values[-1])
for start in (0,78,156):
    segment=values[start:start+78]
    assert any(a!=b for a,b in segment)
    for layer in range(2):
        axis = list(zip(*(pair[layer] for pair in segment)))
        spans = [round(max(v)-min(v),4) for v in axis]
        assert max(spans)>.015
        print(start+1,layer,spans)
print('PASS: both towel layers animated, shoulder seam pinned')
