"""Run in the saved athlete scene. Render alternating frames at 15 fps."""
import bpy
from pathlib import Path
sc=bpy.context.scene
out=Path(bpy.data.filepath).parent
kit=bpy.data.objects['NEX • Wardrobe']
sc.render.resolution_x=sc.render.resolution_y=480
sc.cycles.samples=7
sc.render.film_transparent=False
sc.world.use_nodes=True
sc.world.node_tree.nodes['Background'].inputs['Color'].default_value=(.019,.018,.036,1)
sc.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.8
bpy.data.objects['NEX_Body'].modifiers['Fuse'].voxel_size=.019
for start,end,left,right in [(1,79,0,0),(79,157,1,1),(157,235,0,3)]:
    kit['hand.L']=left
    kit['hand.R']=right
    kit.update_tag()
    for frame in range(start,end,2):
        sc.frame_set(frame)
        sc.render.filepath=str(out/'frames-athlete'/f'{frame//2:03}.png')
        bpy.ops.render.render(write_still=True)
