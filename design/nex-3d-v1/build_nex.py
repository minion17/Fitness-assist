"""Editable NEX study: real connected geometry, armature and eye shape keys.
Run with Blender --background --python build_nex.py -- <output directory>.
"""
import bpy, bmesh, math, sys, json, struct
from pathlib import Path
from mathutils import Vector

OUT = Path(sys.argv[sys.argv.index('--') + 1]) if '--' in sys.argv else Path(__file__).parent
OUT.mkdir(parents=True, exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 40
scene.cycles.use_denoising = True
scene.render.resolution_x = 900
scene.render.resolution_y = 1000
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.film_transparent = False
scene.render.fps = 30
scene.frame_start, scene.frame_end = 1, 84
scene.view_settings.view_transform = 'AgX'
scene.world.color = (.09, .09, .09)

def material(name, color, roughness=.3, metallic=0, emission=None):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color, 1)
    m.use_nodes = True
    bs = m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value = (*color, 1)
    bs.inputs['Roughness'].default_value = roughness
    bs.inputs['Metallic'].default_value = metallic
    bs.inputs['Coat Weight'].default_value = .35
    bs.inputs['Coat Roughness'].default_value = .18
    if emission:
        bs.inputs['Emission Color'].default_value = (*color, 1)
        bs.inputs['Emission Strength'].default_value = emission
    return m

pearl = material('NEX • pearl white', (.72,.72,.91), .32, .06)
glass = material('NEX • obsidian visor', (.003,.005,.012), .25, .10)
edge = material('NEX • face rim', (.36,.38,.53), .25, .28)
led = material('NEX • ice blue LED', (.46,.74,1), .23, .0, 3.2)
ground = material('Stage • charcoal', (.025,.028,.04), .7)

# Cross-sections define depth as well as silhouette, including a swept crest.
P = [(.37,.14,.23,0),(.45,.51,.46,0),(.63,.78,.59,0),(.95,.96,.68,0),
     (1.3,1.0,.70,0),(1.6,.98,.69,0),(1.86,.87,.61,.0),
     (2.1,.69,.50,.02),(2.3,.49,.38,.02),(2.48,.30,.27,-.015),
     (2.63,.18,.18,-.15),(2.73,.09,.105,-.30),(2.79,.035,.05,-.43),
     (2.80,.003,.004,-.51)]

def profile(z):
    for k in range(len(P)-1):
        if z <= P[k+1][0]:
            t = max(0,(z-P[k][0])/(P[k+1][0]-P[k][0]))
            # Catmull-Rom interpolation for a rounded continuous surface.
            a,b,c,d=P[max(0,k-1)],P[k],P[k+1],P[min(len(P)-1,k+2)]
            return tuple(.5*((2*b[j])+(-a[j]+c[j])*t+(2*a[j]-5*b[j]+4*c[j]-d[j])*t*t+(-a[j]+3*b[j]-3*c[j]+d[j])*t*t*t) for j in (1,2,3))
    return P[-1][1:]

verts, faces = [], []
NZ, NA = 120, 96
for i in range(NZ):
    z=P[0][0]+(P[-1][0]-P[0][0])*i/(NZ-1)
    rx,ry,cx=profile(z)
    for j in range(NA):
        a=2*math.pi*j/NA
        verts.append((cx+rx*math.cos(a),ry*math.sin(a),z))
for i in range(NZ-1):
    for j in range(NA):
        n=(j+1)%NA
        faces.append((i*NA+j,i*NA+n,(i+1)*NA+n,(i+1)*NA+j))
faces += [tuple(reversed(range(NA))),tuple((NZ-1)*NA+j for j in range(NA))]
mesh=bpy.data.meshes.new('NEX_drop_surface'); mesh.from_pydata(verts,[],faces); mesh.update()
body=bpy.data.objects.new('NEX_Body',mesh); bpy.context.collection.objects.link(body)

def ellipsoid(name, pos, scale, tilt=0):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48,ring_count=32,location=pos)
    o=bpy.context.object; o.name=name; o.scale=scale; o.rotation_euler[1]=tilt
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    return o

parts=[body]
for s in (-1,1):
    parts.append(ellipsoid('Hand', (s*.99,-.10,.91),(.29,.30,.37),s*-.42))
    parts.append(ellipsoid('Foot', (s*.48,-.10,.30),(.32,.43,.30),s*.10))
bpy.ops.object.select_all(action='DESELECT')
for o in parts:o.select_set(True)
bpy.context.view_layer.objects.active=body
bpy.ops.object.join()
# Union the hands/feet into the body: the shoulder is an actual continuous surface.
mod=body.modifiers.new('Continuous shoulder and foot contacts','REMESH')
mod.mode='VOXEL'; mod.voxel_size=.017; mod.use_smooth_shade=True
bpy.ops.object.modifier_apply(modifier=mod.name)
mod=body.modifiers.new('Sculpt smoothing','SMOOTH'); mod.factor=.75; mod.iterations=18
bpy.ops.object.modifier_apply(modifier=mod.name)
bm=bmesh.new();bm.from_mesh(body.data)
unseen=set(bm.verts);islands=[]
while unseen:
    todo=[unseen.pop()];island=[]
    while todo:
        v=todo.pop();island.append(v)
        for e in v.link_edges:
            other=e.other_vert(v)
            if other in unseen:unseen.remove(other);todo.append(other)
    islands.append(island)
islands.sort(key=len,reverse=True)
for island in islands[1:]:
    assert len(island)<100, 'Unexpected disconnected body part'
    bmesh.ops.delete(bm,geom=island,context='VERTS')
bm.to_mesh(body.data);bm.free()
body.data.materials.append(pearl)
for p in body.data.polygons:p.use_smooth=True

def front_y(x,z):
    rx,ry,cx=profile(z)
    return -ry*math.sqrt(max(.02,1-((x-cx)/rx)**2))

def panel(name,a,b,offset,mat):
    vv=[]; ff=[]
    n=96; rings=20; power=2.6
    for r in range(1,rings+1):
        t=r/rings
        for j in range(n):
            q=2*math.pi*j/n
            x=a*t*math.copysign(abs(math.cos(q))**(2/power),math.cos(q))
            z=1.56+b*t*math.copysign(abs(math.sin(q))**(2/power),math.sin(q))
            vv.append((x,front_y(x,z)-offset,z))
    ff.append(tuple(range(n)))
    for r in range(rings-1):
        for j in range(n):
            a0=r*n+j; b0=r*n+(j+1)%n
            ff.append((a0,a0+n,b0+n,b0))
    me=bpy.data.meshes.new(name); me.from_pydata(vv,[],ff); me.update()
    ob=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(ob)
    ob.data.materials.append(mat)
    for p in me.polygons:p.use_smooth=True
    return ob

rim=panel('NEX_VisorRim',.805,.443,.026,edge)
visor=panel('NEX_Visor',.78,.42,.040,glass)

def eye(name,cx):
    vv=[]; ff=[]; n=36; sides=12
    for i in range(n):
        a=math.radians(16+148*i/(n-1))
        x=cx+.153*math.cos(a); z=1.52+.135*math.sin(a)
        y=front_y(x,z)-.069
        # Rounded emissive geometry conforms to the visor; no painted texture.
        for j in range(sides):
            t=2*math.pi*j/sides
            vv.append((x+.034*math.cos(t)*math.cos(a), y-.034*math.sin(t), z+.034*math.cos(t)*math.sin(a)))
    for i in range(n-1):
        for j in range(sides):
            k=i*sides+j; q=i*sides+(j+1)%sides
            ff.append((k,k+sides,q+sides,q))
    ff += [tuple(range(sides)),tuple(reversed(tuple((n-1)*sides+j for j in range(sides))))]
    me=bpy.data.meshes.new(name);me.from_pydata(vv,[],ff);me.update()
    ob=bpy.data.objects.new(name,me);bpy.context.collection.objects.link(ob)
    ob.data.materials.append(led)
    for p in me.polygons:p.use_smooth=True
    ob.shape_key_add(name='Basis'); key=ob.shape_key_add(name='Blink')
    for v in key.data:v.co.z=1.57+(v.co.z-1.57)*.075
    return ob

eyes=[eye('NEX_Eye.L',-.31),eye('NEX_Eye.R',.31)]

arm=bpy.data.armatures.new('NEX_Armature')
rig=bpy.data.objects.new('NEX_Rig',arm);bpy.context.collection.objects.link(rig)
bpy.context.view_layer.objects.active=rig;rig.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
for name,head,tail,parent in [
 ('root',(0,0,0),(0,0,.4),None),('body',(0,0,.4),(0,0,1.8),'root'),
 ('arm.L',(-.81,0,1.08),(-1.16,-.1,.83),'body'),('arm.R',(.81,0,1.08),(1.16,-.1,.83),'body'),
 ('foot.L',(-.48,0,.43),(-.48,-.1,.1),'root'),('foot.R',(.48,0,.43),(.48,-.1,.1),'root')]:
    b=arm.edit_bones.new(name);b.head=head;b.tail=tail
    if parent:b.parent=arm.edit_bones[parent]
bpy.ops.object.mode_set(mode='OBJECT')
body.parent=rig
groups={n:body.vertex_groups.new(name=n) for n in ('body','arm.L','arm.R','foot.L','foot.R')}
for v in body.data.vertices:
    x,y,z=v.co
    weights={}
    # Soft shoulder blend retains the shared surface when an arm rises.
    aw=max(0,min(1,(abs(x)-.76)/.36))*max(0,min(1,(1.35-z)/.20)) if z>.53 else 0
    if aw:weights['arm.R' if x>0 else 'arm.L']=aw
    fw=max(0,min(.95,(.53-z)/.25)) if abs(x)>.20 else 0
    if fw:weights['foot.R' if x>0 else 'foot.L']=fw
    weights['body']=max(0,1-sum(weights.values()))
    for k,w in weights.items():
        if w:groups[k].add([v.index],w,'REPLACE')
mod=body.modifiers.new('NEX skeleton deformation','ARMATURE');mod.object=rig;mod.use_deform_preserve_volume=True
mod=body.modifiers.new('Surface subdivision','SUBSURF');mod.levels=0;mod.render_levels=1
for ob in [rim,visor]+eyes:
    ob.parent=rig;mod=ob.modifiers.new('Follow NEX body','ARMATURE');mod.object=rig
    vg=ob.vertex_groups.new(name='body');vg.add(list(range(len(ob.data.vertices))),1,'REPLACE')

# A small editable greeting action. Arms deform shared shoulder vertices.
for pb in rig.pose.bones:pb.rotation_mode='XYZ'
for f,angle in [(1,0),(9,.10),(23,-1.15),(32,-.87),(42,-1.27),(52,-.90),(61,-1.15),(78,0),(84,0)]:
    pb=rig.pose.bones['arm.R'];pb.rotation_euler[2]=angle;pb.keyframe_insert('rotation_euler',frame=f,group='Right arm')
for f,ang in [(1,0),(10,-.025),(25,.035),(58,.018),(80,0),(84,0)]:
    pb=rig.pose.bones['body'];pb.rotation_euler[1]=ang;pb.keyframe_insert('rotation_euler',frame=f,group='Body')
if rig.animation_data and rig.animation_data.action:rig.animation_data.action.name='NEX_Greeting'
for i,ob in enumerate(eyes):
    k=ob.data.shape_keys.key_blocks['Blink']
    for f,val in [(1,0),(30,0),(33,1),(36,0),(48,0),(51,1 if i==1 else 0),(55,0),(84,0)]:
        k.value=val;k.keyframe_insert('value',frame=f)
    ob.data.shape_keys.animation_data.action.name='NEX_EyeMotion.'+str(i)

def aim(o,p):o.rotation_euler=(Vector(p)-o.location).to_track_quat('-Z','Y').to_euler()
def area(name,pos,power,color,size,target=(0,0,1.3)):
    data=bpy.data.lights.new(name,'AREA');data.energy=power;data.color=color;data.shape='DISK';data.size=size
    ob=bpy.data.objects.new(name,data);bpy.context.collection.objects.link(ob);ob.location=pos;aim(ob,target)
area('Key • softbox',(-3,-4,6),520,(.83,.87,1),4)
area('Rim • cool',(3,1,4),650,(.60,.69,1),3)
area('Fill • warm',(-3,1,2.4),430,(1,.76,.53),3)
area('Front fill',(1,-4,2),90,(1,1,1),2.5)
bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.015));floor=bpy.context.object;floor.name='Studio_Floor';floor.data.materials.append(ground)
data=bpy.data.cameras.new('NEX_Camera');cam=bpy.data.objects.new('NEX_Camera',data);bpy.context.collection.objects.link(cam)
scene.camera=cam;data.type='ORTHO';data.ortho_scale=3.55
cam.location=(.20,-7,2.85);aim(cam,(0,0,1.38))
scene.frame_set(1)
# Character-only GLB, keeping skeleton and shape keys; lighting lives in .blend.
bpy.ops.object.select_all(action='DESELECT')
for o in [body,rig,rim,visor]+eyes:o.select_set(True)
bpy.context.view_layer.objects.active=rig
bpy.ops.export_scene.gltf(filepath=str(OUT/'nex-base.glb'),export_format='GLB',use_selection=True,export_animations=True,export_morph=True,export_skins=True)
# One playback clip contains both the skeleton and the independent eye morphs.
raw=(OUT/'nex-base.glb').read_bytes()
length,kind=struct.unpack_from('<II',raw,12)
doc=json.loads(raw[20:20+length])
combined={'name':'NEX_Greeting','samplers':[],'channels':[]}
for action in doc.get('animations',[]):
    offset=len(combined['samplers']);combined['samplers']+=action['samplers']
    for channel in action['channels']:
        channel['sampler']+=offset;combined['channels'].append(channel)
doc['animations']=[combined]
encoded=json.dumps(doc,separators=(',',':')).encode();encoded+=b' '*((-len(encoded))%4)
tail=raw[20+length:]
(OUT/'nex-base.glb').write_bytes(struct.pack('<III',0x46546c67,2,20+len(encoded)+len(tail))+struct.pack('<II',len(encoded),kind)+encoded+tail)
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'nex-base.blend'))
scene.render.filepath=str(OUT/'nex-front.png');bpy.ops.render.render(write_still=True)
cam.location=(4,-6,2.9);aim(cam,(0,0,1.38));scene.render.filepath=str(OUT/'nex-three-quarter.png');bpy.ops.render.render(write_still=True)
scene.frame_set(38);scene.render.filepath=str(OUT/'nex-wave.png');bpy.ops.render.render(write_still=True)
cam.location=(.2,-7,2.85);aim(cam,(0,0,1.38));scene.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'nex-base.blend'))
print('NEX_OUTPUT',json.dumps({'vertices':len(body.data.vertices),'faces':len(body.data.polygons),'bones':len(arm.bones),'files':[p.name for p in OUT.iterdir()]}))
