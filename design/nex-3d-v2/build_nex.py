"""Editable NEX study: real connected geometry, armature and eye shape keys.
Run with Blender --background --python build_nex.py -- <output directory>.
"""
import bpy, bmesh, math, sys, json, struct
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree

OUT = Path(sys.argv[sys.argv.index('--') + 1]) if '--' in sys.argv else Path(__file__).parent
OUT.mkdir(parents=True, exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 40
scene.cycles.use_denoising = True
scene.render.resolution_x = 1254
scene.render.resolution_y = 1254
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.film_transparent = True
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

pearl = material('NEX • pearl white', (.67,.63,.89), .22, .07)
pearl.node_tree.nodes.get('Principled BSDF').inputs['Coat Roughness'].default_value=.18
for name,value in [('Thin Film Thickness',380),('Thin Film IOR',1.3)]:
    if name in pearl.node_tree.nodes.get('Principled BSDF').inputs:
        pearl.node_tree.nodes.get('Principled BSDF').inputs[name].default_value=value
glass = material('NEX • obsidian visor', (.002,.003,.008), .23, .10)
glass.node_tree.nodes.get('Principled BSDF').inputs['Specular IOR Level'].default_value=.10
glass.node_tree.nodes.get('Principled BSDF').inputs['Coat Weight'].default_value=.04
edge = material('NEX • face rim', (.075,.070,.12), .27, .12)
led = material('NEX • ice blue LED', (.23,.55,1), .22, .0, 7)
ground = material('Stage • charcoal', (.025,.028,.04), .7)

# Cross-sections define depth as well as silhouette, including a swept crest.
# Measured silhouette of nex-white.png. Image and camera share a 0.003 unit/pixel scale.
silhouette=[(137,540,545),(140,513,573),(145,499,592),(155,487,619),(162,487,633),
 (175,506,655),(200,532,690),(225,542,718),(250,542,742),(275,533,764),
 (300,517,785),(350,464,824),(400,402,860),(450,352,895),(500,315,927),
 (550,290,952),(600,273,969),(650,267,975),(700,270,972),(725,276,966),
 (750,285,959),(800,305,940),(850,325,920),(900,351,895),(950,390,855),
 (980,455,793),(995,518,738),(1005,568,681),(1010,592,663),(1013,620,634)]
P=[]
for py,left,right in reversed(silhouette):
    rx=(right-left)*.0015;cx=((left+right)*.5-627)*.003
    ry=max(.012,rx*.65)
    P.append(((1070-py)*.003,rx,ry,cx))

def profile(z,table=None):
    T=P if table is None else table
    for k in range(len(T)-1):
        if z <= T[k+1][0]:
            t = max(0,(z-T[k][0])/(T[k+1][0]-T[k][0]))
            # Catmull-Rom interpolation for a rounded continuous surface.
            a,b,c,d=T[max(0,k-1)],T[k],T[k+1],T[min(len(T)-1,k+2)]
            return tuple(.5*((2*b[j])+(-a[j]+c[j])*t+(2*a[j]-5*b[j]+4*c[j]-d[j])*t*t+(-a[j]+3*b[j]-3*c[j]+d[j])*t*t*t) for j in (1,2,3))
    return T[-1][1:]

verts, faces = [], []
NZ, NA = 190, 128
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
foot_profiles=[]
def reference_foot(name,pixels):
    table=[]
    for py,left,right in reversed(pixels):
        rx=(right-left)*.0015
        table.append(((1070-py)*.003,rx,max(.008,rx*1.12),((left+right)*.5-627)*.003))
    foot_profiles.append(table)
    vv=[];ff=[];nz=72;na=64
    for i in range(nz):
        z=table[0][0]+(table[-1][0]-table[0][0])*i/(nz-1)
        rx,ry,cx=profile(z,table)
        for j in range(na):
            a=2*math.pi*j/na;vv.append((cx+rx*math.cos(a),-.07+ry*math.sin(a),z))
    for i in range(nz-1):
        for j in range(na):
            n=(j+1)%na;ff.append((i*na+j,i*na+n,(i+1)*na+n,(i+1)*na+j))
    ff += [tuple(reversed(range(na))),tuple((nz-1)*na+j for j in range(na))]
    me=bpy.data.meshes.new(name);me.from_pydata(vv,[],ff);me.update()
    ob=bpy.data.objects.new(name,me);bpy.context.collection.objects.link(ob)
    return ob
parts.append(reference_foot('Foot.L',[(900,400,560),(930,366,580),(950,374,582),(970,379,580),(990,385,576),(1005,390,572),(1020,396,564),(1040,407,548),(1060,429,521),(1068,452,501),(1070,471,479)]))
parts.append(reference_foot('Foot.R',[(900,680,840),(930,663,872),(950,661,865),(970,663,859),(990,666,852),(1005,670,847),(1020,674,840),(1040,689,828),(1060,713,804),(1068,735,780),(1070,752,762)]))
for s in (-1,1):
    hx=-.965 if s<0 else .940
    hw=.200 if s<0 else .180
    parts.append(ellipsoid('Hand', (hx,-.10,.68),(hw,.26,.28),s*-.55))
bpy.ops.object.select_all(action='DESELECT')
for o in parts:o.select_set(True)
bpy.context.view_layer.objects.active=body
bpy.ops.object.join()
# Union the hands/feet into the body: the shoulder is an actual continuous surface.
mod=body.modifiers.new('Continuous shoulder and foot contacts','REMESH')
mod.mode='VOXEL'; mod.voxel_size=.013; mod.use_smooth_shade=True
bpy.ops.object.modifier_apply(modifier=mod.name)
mod=body.modifiers.new('Sculpt smoothing','SMOOTH'); mod.factor=.7; mod.iterations=24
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
# Blend the depth envelope at the contacts instead of keeping a hard Boolean crease.
# X/Z stay on the measured silhouette; only depth is softened into a continuous shoulder/leg.
def smooth_min(a,b,k=.18):
    h=max(k-abs(a-b),0)/k
    return min(a,b)-h*h*k*.25
def section_bounds(x,z,table,cy=0):
    if not table[0][0]<=z<=table[-1][0]:return None
    rx,ry,cx=profile(z,table)
    q=1-((x-cx)/max(rx,.001))**2
    if q<=0:return None
    d=ry*math.sqrt(q);return cy-d,cy+d
def envelope(x,z):
    spans=[]
    base=section_bounds(x,z,P)
    if base:spans.append(base)
    for table in foot_profiles:
        span=section_bounds(x,z,table,-.07)
        if span:spans.append(span)
    for s in (-1,1):
        cx=-.965 if s<0 else .940;rx=.200 if s<0 else .180
        a=s*-.55;dx=x-cx;dz=z-.68
        lx=math.cos(a)*dx-math.sin(a)*dz
        lz=math.sin(a)*dx+math.cos(a)*dz
        q=1-(lx/rx)**2-(lz/.28)**2
        if q>0:
            d=.26*math.sqrt(q);spans.append((-.10-d,-.10+d))
    if len(spans)<2:return None
    lo,hi=spans[0]
    for a,b in spans[1:]:lo=smooth_min(lo,a);hi=-smooth_min(-hi,-b)
    return lo,hi
body.data.update()
for v in body.data.vertices:
    if v.co.z>1.10:continue
    bounds=envelope(v.co.x,v.co.z)
    if bounds and abs(v.normal.y)>.12:
        target=bounds[0] if v.normal.y<0 else bounds[1]
        delta=max(-.085,min(.085,target-v.co.y))
        v.co.y+=delta*min(1,abs(v.normal.y)/.35)
bpy.context.view_layer.objects.active=body
mod=body.modifiers.new('Soft contact transitions','SMOOTH');mod.factor=.55;mod.iterations=32
bpy.ops.object.modifier_apply(modifier=mod.name)
body.data.materials.append(pearl)
for p in body.data.polygons:p.use_smooth=True

body.data.update();bpy.context.view_layer.update()
surface=BVHTree.FromObject(body,bpy.context.evaluated_depsgraph_get())
def front_y(x,z):
    hit,normal,index,distance=surface.ray_cast(Vector((x,-4,z)),Vector((0,1,0)))
    if hit is not None:return hit.y
    rx,ry,cx=profile(z)
    return -ry*math.sqrt(max(.02,1-((x-cx)/rx)**2))

# Dark screen outline measured from the reference; the top is domed and the base flatter.
outline=[(627,465),(709,470),(777,490),(813,510),(838,530),(857,550),
 (870,570),(880,590),(887,610),(891,630),(891,650),(889,670),
 (882,690),(871,710),(853,730),(823,750),(759,770),(627,780),
 (481,770),(419,750),(391,730),(374,710),(364,690),(358,670),
 (356,650),(357,630),(362,610),(369,590),(380,570),(396,550),
 (416,530),(443,510),(481,490),(551,470)]
def panel(name,scale,offset,mat):
    vv=[]; ff=[]
    n=len(outline); rings=26
    for r in range(1,rings+1):
        t=r/rings
        for j in range(n):
            px,py=outline[j]
            x=(px-627)*.003*t*scale
            z=1.335+( (1070-py)*.003-1.335)*t*scale
            vv.append((x,front_y(x,z)-offset,z))
    ff.append(tuple(reversed(range(n))))
    for r in range(rings-1):
        for j in range(n):
            a0=r*n+j; b0=r*n+(j+1)%n
            ff.append((a0,b0,b0+n,a0+n))
    me=bpy.data.meshes.new(name); me.from_pydata(vv,[],ff); me.update()
    ob=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(ob)
    ob.data.materials.append(mat)
    for p in me.polygons:p.use_smooth=True
    return ob

rim=panel('NEX_VisorRim',1.022,.001,edge)
visor=panel('NEX_Visor',1.0,.002,glass)
for ob in [rim,visor]:
    sub=ob.modifiers.new('Soft screen contour','SUBSURF');sub.levels=2;sub.render_levels=2
    bpy.ops.object.select_all(action='DESELECT');ob.select_set(True)
    bpy.context.view_layer.objects.active=ob;bpy.ops.object.modifier_apply(modifier=sub.name)
    # Subdivision vertices are seated on the actual sculpted shell, not an approximate loft.
    offset=.001 if ob==rim else .002
    for v in ob.data.vertices:v.co.y=front_y(v.co.x,v.co.z)-offset
    solid=ob.modifiers.new('Inset glass contact','SOLIDIFY');solid.thickness=.018;solid.offset=-1
    bpy.ops.object.modifier_apply(modifier=solid.name)

def eye(name,cx):
    cu=bpy.data.curves.new(name,'CURVE');cu.dimensions='3D';cu.resolution_u=24
    cu.bevel_depth=.050;cu.bevel_resolution=6;cu.use_fill_caps=True
    sp=cu.splines.new('POLY');sp.points.add(56)
    positions=[]
    for i in range(57):
        a=math.pi*i/56
        x=cx+.160*math.cos(a);z=1.272+.132*math.sin(a);y=front_y(x,z)-.084
        positions.append((x,y,z));sp.points[i].co=(x,y,z,1)
    ob=bpy.data.objects.new(name,cu);bpy.context.collection.objects.link(ob)
    bpy.ops.object.select_all(action='DESELECT');ob.select_set(True);bpy.context.view_layer.objects.active=ob
    bpy.ops.object.convert(target='MESH')
    ob=bpy.context.object
    caps=[ellipsoid('Rounded LED end',p,(.050,.050,.050)) for p in (positions[0],positions[-1])]
    bpy.ops.object.select_all(action='DESELECT');ob.select_set(True)
    for cap in caps:cap.select_set(True)
    bpy.context.view_layer.objects.active=ob;bpy.ops.object.join()
    # LED geometry lies almost flush on the glass rather than protruding as a tube.
    for v in ob.data.vertices:
        fy=front_y(v.co.x,v.co.z)
        v.co.y=fy-.008+.06*(v.co.y-fy+.084)
    ob.data.materials.append(led)
    for p in ob.data.polygons:p.use_smooth=True
    ob.shape_key_add(name='Basis'); key=ob.shape_key_add(name='Blink')
    for v in key.data:v.co.z=1.32+(v.co.z-1.32)*.075
    return ob

eyes=[eye('NEX_Eye.L',-.381),eye('NEX_Eye.R',.339)]

arm=bpy.data.armatures.new('NEX_Armature')
rig=bpy.data.objects.new('NEX_Rig',arm);bpy.context.collection.objects.link(rig)
bpy.context.view_layer.objects.active=rig;rig.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
for name,head,tail,parent in [
 ('root',(0,0,0),(0,0,.4),None),('body',(0,0,.4),(0,0,1.8),'root'),
 ('arm.L',(-.86,0,.91),(-1.12,-.1,.55),'body'),('arm.R',(.86,0,.91),(1.12,-.1,.55),'body'),
 ('foot.L',(-.48,0,.35),(-.48,-.1,.1),'root'),('foot.R',(.48,0,.35),(.48,-.1,.1),'root')]:
    b=arm.edit_bones.new(name);b.head=head;b.tail=tail
    if parent:b.parent=arm.edit_bones[parent]
bpy.ops.object.mode_set(mode='OBJECT')
body.parent=rig
groups={n:body.vertex_groups.new(name=n) for n in ('body','arm.L','arm.R','foot.L','foot.R')}
for v in body.data.vertices:
    x,y,z=v.co
    weights={}
    # Soft shoulder blend retains the shared surface when an arm rises.
    aw=max(0,min(1,(abs(x)-.80)/.33))*max(0,min(1,(1.15-z)/.20)) if z>.42 else 0
    if aw:weights['arm.R' if x>0 else 'arm.L']=aw
    fw=max(0,min(.95,(.36-z)/.22)) if abs(x)>.20 else 0
    if fw:weights['foot.R' if x>0 else 'foot.L']=fw
    weights['body']=max(0,1-sum(weights.values()))
    for k,w in weights.items():
        if w:groups[k].add([v.index],w,'REPLACE')
mod=body.modifiers.new('NEX skeleton deformation','ARMATURE');mod.object=rig;mod.use_deform_preserve_volume=True
mod=body.modifiers.new('Surface subdivision','SUBSURF');mod.levels=0;mod.render_levels=0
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
area('Key • softbox',(-3,-2,5),430,(.80,.84,1),3)
area('Rim • cool',(-2,-.8,3.8),420,(.25,.36,1),2.2)
area('Rim • pearl pink',(3,-.4,3.3),500,(1,.50,.40),2.8)
area('Fill • warm',(-3,0,1.6),250,(1,.82,.59),2)
area('Diffuse front fill',(0,-5,1.3),100,(.83,.88,1),5)
if hasattr(bpy.data.lights['Diffuse front fill'],'specular_factor'):
    bpy.data.lights['Diffuse front fill'].specular_factor=0
scene.world.color=(.12,.12,.12)
bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.015));floor=bpy.context.object;floor.name='Studio_Floor';floor.data.materials.append(ground)
floor.hide_render=True
data=bpy.data.cameras.new('NEX_Camera');cam=bpy.data.objects.new('NEX_Camera',data);bpy.context.collection.objects.link(cam)
scene.camera=cam;data.type='ORTHO';data.ortho_scale=3.762
cam.location=(0,-8,1.329);aim(cam,(0,0,1.329))
# Restrained optical bloom gives the LED eyes their blue halo in rendered previews.
compositor=bpy.data.node_groups.new('NEX LED optical glow','CompositorNodeTree')
compositor.interface.new_socket(name='Image',in_out='OUTPUT',socket_type='NodeSocketColor')
layers=compositor.nodes.new('CompositorNodeRLayers')
glare=compositor.nodes.new('CompositorNodeGlare')
glare.inputs['Type'].default_value='Fog Glow';glare.inputs['Quality'].default_value='High'
glare.inputs['Threshold'].default_value=2;glare.inputs['Size'].default_value=.065
glare.inputs['Strength'].default_value=1.0
glare.inputs['Saturation'].default_value=1.5
glare.inputs['Tint'].default_value=(.15,.35,1,1)
output=compositor.nodes.new('NodeGroupOutput')
compositor.links.new(layers.outputs['Image'],glare.inputs['Image'])
compositor.links.new(glare.outputs['Image'],output.inputs['Image'])
scene.compositing_node_group=compositor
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
cam.location=(4,-7,2.2);aim(cam,(0,0,1.329));scene.render.filepath=str(OUT/'nex-three-quarter.png');bpy.ops.render.render(write_still=True)
scene.frame_set(38);scene.render.filepath=str(OUT/'nex-wave.png');bpy.ops.render.render(write_still=True)
cam.location=(0,-8,1.329);aim(cam,(0,0,1.329));scene.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'nex-base.blend'))
print('NEX_OUTPUT',json.dumps({'vertices':len(body.data.vertices),'faces':len(body.data.polygons),'bones':len(arm.bones),'files':[p.name for p in OUT.iterdir()]}))
