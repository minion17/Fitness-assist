"""blender -b out/athlete-v2/NEX-Athlete.blend -P athlete_app.py"""
from pathlib import Path
import sys
import bpy

base = Path(__file__).resolve().parent
sys.path.insert(0, str(base))
cache = base / '__pycache__' / 'athlete-app'
cache.mkdir(parents=True, exist_ok=True)
sc = bpy.context.scene
sc.render.resolution_x = sc.render.resolution_y = 288
sc.render.film_transparent = True
sc.render.image_settings.file_format = 'PNG'
sc.render.image_settings.color_mode = 'RGBA'
sc.cycles.samples = 6
bpy.data.objects['NEX_Body'].modifiers['Fuse'].voxel_size = .019
# Leave one LED eye open during the greeting's blink.
eye = bpy.data.objects['NEX_Eye.happy.L'].data.shape_keys
eye.animation_data_clear()
eye.key_blocks['Blink'].value = 0
for frame in range(35,39,2) if 'wink-only' in sys.argv else range(1,235,2):
    sc.frame_set(frame)
    sc.render.filepath = str(cache/f'{frame//2:03}.png')
    bpy.ops.render.render(write_still=True)

if 'wink-only' in sys.argv:
    bpy.ops.wm.quit_blender()
    raise SystemExit(0)
from wardrobe import Nex, Wardrobe
from athlete import KIT
n = Nex()
w = Wardrobe(n)
w.equip(**KIT)
n.frame_camera(z=1.4,width=3.65)
for name, eyes, pose in [
    ('happy','happy',{}), ('blink','happy',{}), ('calm','open',{}),
    ('encouraging','happy',dict(lean=-4,armR=(134,12,1.2))),
    ('sad','sad',dict(lean=4,nod=8)),
    ('rest','sleep',dict(lean=-7,nod=6,armL=(35,40,1),armR=(35,40,1))),
    ('workout-done','happy',dict(armL=(57,14,1.12),armR=(57,14,1.12))),
    ('celebrate','star',dict(lean=-4,armR=(140,12,1.35),armL=(58,5,1.12)))]:
    if name=='workout-done':
        w.equip(**{'hand.L':'dumbbell','hand.R':'dumbbell'})
        n.frame_camera(z=1.42,width=4.1)
    if name=='celebrate':
        w.equip(**{'hand.L':'none','hand.R':'trophy'})
    n.pose(**pose)
    n.look(eyes, blink=int(name=='blink'))
    n.render(cache/f'{name}.png',384,10)
