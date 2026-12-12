"""Render the previous model through the same calibrated reference camera."""
import bpy,sys
from pathlib import Path
from mathutils import Vector
out=Path(sys.argv[sys.argv.index('--')+1])
bpy.ops.wm.open_mainfile(filepath=str(out.parent/'nex-3d-v1'/'nex-base.blend'))
s=bpy.context.scene;s.frame_set(1)
s.render.resolution_x=s.render.resolution_y=1254
s.render.film_transparent=True
bpy.data.objects['Studio_Floor'].hide_render=True
c=s.camera;c.data.type='ORTHO';c.data.ortho_scale=3.762
c.location=(0,-8,1.329);c.rotation_euler=(Vector((0,0,1.329))-c.location).to_track_quat('-Z','Y').to_euler()
s.render.filepath=str(out/'baseline-v1.png')
bpy.ops.render.render(write_still=True)
