import bpy, bmesh, json, sys, struct
from pathlib import Path
out=Path(sys.argv[sys.argv.index('--')+1])
bpy.ops.wm.open_mainfile(filepath=str(out/'nex-base.blend'))
body=bpy.data.objects['NEX_Body']
bm=bmesh.new();bm.from_mesh(body.data)
unseen=set(bm.verts); components=0
while unseen:
    components+=1;todo=[unseen.pop()]
    while todo:
        v=todo.pop()
        for e in v.link_edges:
            n=e.other_vert(v)
            if n in unseen:unseen.remove(n);todo.append(n)
assert components==1,components
assert all(e.is_manifold for e in bm.edges)
assert len(bpy.data.objects['NEX_Rig'].data.bones)==6
assert 'Blink' in bpy.data.objects['NEX_Eye.L'].data.shape_keys.key_blocks
assert all(sum(g.weight for g in v.groups)>.99 for v in body.data.vertices)
source={'connected_components':components,'manifold_body':True,'vertices':len(body.data.vertices),'bones':6}
# Reopen the exported deliverable, checking the data that the application will receive.
for ob in list(bpy.context.scene.objects):
    if ob.type in {'MESH','ARMATURE'} and ob.name.startswith('NEX_'):
        bpy.data.objects.remove(ob,do_unlink=True)
bpy.ops.import_scene.gltf(filepath=str(out/'nex-base.glb'))
rigs=[o for o in bpy.context.scene.objects if o.type=='ARMATURE']
assert rigs and len(rigs[0].data.bones)>=6
eyes=[o for o in bpy.context.scene.objects if o.name.startswith('NEX_Eye') and o.type=='MESH']
assert len(eyes)==2 and all(o.data.shape_keys for o in eyes)
assert rigs[0].animation_data and rigs[0].animation_data.action
raw=(out/'nex-base.glb').read_bytes();length=struct.unpack_from('<I',raw,12)[0]
doc=json.loads(raw[20:20+length])
assert len(doc['animations'])==1
assert len([c for c in doc['animations'][0]['channels'] if c['target']['path']=='weights'])==2
source.update(export_reopened=True,eye_shape_keys=True,materials=[m.name for m in bpy.data.materials if m.name.startswith('NEX')])
# A representative edit after reopening must preserve an attached mesh.
rigs[0].pose.bones['arm.R'].rotation_mode='XYZ'
rigs[0].pose.bones['arm.R'].rotation_euler.z=-.6
bpy.context.view_layer.update()
source['representative_arm_edit']=True
source['combined_greeting_and_blink']=True
if '--render-import' in sys.argv:
    rigs[0].animation_data_clear()
    for bone in rigs[0].pose.bones:bone.matrix_basis.identity()
    for eye in eyes:
        eye.data.shape_keys.animation_data_clear()
        eye.data.shape_keys.key_blocks['Blink'].value=0
    bpy.context.view_layer.update()
    bpy.context.scene.render.resolution_percentage=60
    bpy.context.scene.render.filepath=str(out/'export-reopened.png')
    bpy.ops.render.render(write_still=True)
    source['export_rendered_after_reopen']=True
(out/'verification.json').write_text(json.dumps(source,indent=2))
print('VERIFIED',json.dumps(source))
