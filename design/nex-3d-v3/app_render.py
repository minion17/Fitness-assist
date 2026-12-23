"""Run blender -b -t 6 -P app_render.py from this folder."""
import sys
from pathlib import Path
import bpy
base = Path(__file__).resolve().parent
sys.path.insert(0, str(base))
from nex import Nex, hexc
from scenes import pose_trophy, pose_sleep, pose_water

cache = base / '__pycache__' / 'nex-frames'
cache.mkdir(parents=True, exist_ok=True)
out = base.parents[1] / 'frontend/public/images/mascot/v3'
out.mkdir(exist_ok=True)
for skin, color in [('original', (.80,.79,.93)), ('lime', hexc('BBEF05')), ('black', (.009,.01,.015))]:
    n = Nex(color)
    if skin == 'black':
        for name, value in [('NEX visor', (.95,.96,1)), ('NEX LED', (.001,.001,.003))]:
            inputs = bpy.data.materials[name].node_tree.nodes['Principled BSDF'].inputs
            inputs['Base Color'].default_value = (*value,1)
            inputs['Emission Strength'].default_value = 0
    def save(name):
        bpy.context.scene.render.image_settings.file_format = 'WEBP'
        bpy.context.scene.render.image_settings.quality = 91
        n.render(out / f'{skin}-{name}.webp', 384, 10)
    n.frame_camera(z=1.40, width=3.65)
    n.pose()
    save('happy')
    for frame in range(15):
        import math
        u = (1 - math.cos(math.pi * frame / 14)) / 2
        n.pose(lean=-5*u, yaw=8*u, crest=-6*u, armR=(28+110*u,8+6*u,1+.28*u), armL=(28+14*u,8,1))
        n.look('happy')
        if frame >= 10:
            n.eyes['happy'][1].data.shape_keys.key_blocks['Blink'].value = (frame-10)/4
        n.render(cache / f'nex-{skin}-{frame}.webp', 288, 6)
    n.pose()
    n.look('happy', blink=1)
    save('blink')
    n.look('happy','sleep')
    n.pose(lean=-5, armR=(58,12,1.08))
    save('wink')
    if skin == 'original':
        n.pose()
        n.look('open')
        save('calm')
        n.pose(lean=5, nod=10)
        n.look('sleep')
        save('sad')
        n.pose(lean=-4, armR=(135,12,1.25))
        n.look('happy')
        save('encouraging')
        n.pose(armR=(119,10,1.25), armL=(119,10,1.25))
        n.look('star')
        save('celebrate')
        for name, pose in [('workout-done',pose_trophy), ('rest',pose_sleep), ('water',pose_water)]:
            n = Nex()
            pose(n)
            save(name)
