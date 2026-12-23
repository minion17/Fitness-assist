import sys
from pathlib import Path
import bpy
base=Path(__file__).resolve().parent
sys.path.insert(0,str(base))
from wardrobe import Nex, Wardrobe, demo
from athlete import KIT
import nex
out=base/'out'/'athlete-v2'
out.mkdir(parents=True,exist_ok=True)
if 'draft' in sys.argv:
    n=Nex()
    w=Wardrobe(n)
    w.equip(**KIT)
    n.pose()
    n.frame_camera(z=1.34,width=3.42)
    n.render(out/'athlete-draft.png',540,10)
else:
    w=demo()
    w.equip(**KIT,**{'hand.L':'none','hand.R':'none'})
    n=w.model
    n.frame_camera(z=1.48,width=4.1)
    nex.sc.frame_set(21)
    for fr,l,r in [(1,0,0),(78,0,0),(79,1,1),(156,1,1),(157,0,3),(234,0,3)]:
        for side,value in [('L',l),('R',r)]:
            w.control['hand.'+side]=value
            w.control.keyframe_insert(data_path=f'["hand.{side}"]',frame=fr)
    nex.sc.frame_set(21)
    from towel_motion import bake
    bake(n)
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(out/'NEX-Athlete.blend'),compress=True)
    for label,fr,left,right in [('hello',18,'none','none'),('lift',96,'dumbbell','dumbbell'),('jump',176,'none','trophy')]:
        nex.sc.frame_set(fr)
        w.equip(**{'hand.L':left,'hand.R':right})
        n.render(out/f'athlete-{label}.png',576,14)
    n=Nex()
    w=Wardrobe(n)
    w.equip(**KIT)
    n.pose()
    n.look('happy')
    n.frame_camera(z=1.34,width=3.48)
    n.render(out/'athlete.png',1024,36)
