"""Athlete separates for NEX v3. All meshes are built in armature rest space."""
from math import atan2, pi, sin, cos, sqrt
from mathutils import Vector
from nex import obj, mat, hexc, ball, loft, body_rows, SHOULDER, REST_A, arm_dir


def install(w):
    n = w.model
    parts = []
    rows = body_rows()
    def fabric(name, rgb, scale):
        m = mat(name, hexc(rgb), .61, coat=.04)
        nodes = m.node_tree.nodes
        links = m.node_tree.links
        noise = nodes.new('ShaderNodeTexNoise')
        noise.inputs['Scale'].default_value = scale
        # Generated coordinates stay on the rest mesh during skeletal deformation.
        bsdf = nodes['Principled BSDF']
        bsdf.inputs['Sheen Weight'].default_value = .24 if name.startswith('Terry') else .115
        thread = nodes.new('ShaderNodeTexWave')
        thread.bands_direction = 'Z'
        thread.inputs['Scale'].default_value = 14
        thread.inputs['Distortion'].default_value = 1.6
        thread.inputs['Detail Scale'].default_value = 45
        weave = nodes.new('ShaderNodeMath')
        weave.operation = 'MULTIPLY'
        links.new(noise.outputs['Fac'], weave.inputs[0])
        links.new(thread.outputs['Fac'], weave.inputs[1])
        tint = nodes.new('ShaderNodeMixRGB')
        tint.inputs[1].default_value = (*[c*.80 for c in hexc(rgb)],1)
        tint.inputs[2].default_value = (*[c*1.38 for c in hexc(rgb)],1)
        links.new(noise.outputs['Fac'] if name.startswith('Terry') else weave.outputs[0], tint.inputs[0])
        links.new(tint.outputs[0], bsdf.inputs['Base Color'])
        bump = nodes.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value = .54
        bump.inputs['Distance'].default_value = .016
        links.new(noise.outputs['Fac'] if name.startswith('Terry') else weave.outputs[0], bump.inputs['Height'])
        links.new(bump.outputs['Normal'], nodes['Principled BSDF'].inputs['Normal'])
        return m
    blue = fabric('Track • cobalt','183C91',90)
    dark = fabric('Track • ink','102463',170)
    white = fabric('Track • ivory','F8F6FF',130)
    towel = fabric('Terry cotton','EDE8E3',64)
    silver = mat('Zip • brushed silver',(.8,.83,.91),.22,.78)
    rubber = mat('Cloud sole',(.91,.91,.97),.48)
    leather = mat('Royal leather',hexc('244AA9'),.4)
    def mesh(name, geo, material, bone='body', thickness=0):
        v, f = geo
        o = obj(name, v, f, material)
        weights = {bone: []}
        for i, (_,_,z) in enumerate(v):
            c = min(1,max(0,(z-1.95)/.75))**1.5 if bone=='body' else 0
            if c: weights.setdefault('crest',[]).append((i,c))
            weights[bone].append((i,1-c))
        n._bind(o, weights)
        if thickness:
            o.modifiers.new('Thickness','SOLIDIFY').thickness = thickness
            b = o.modifiers.new('Edge','BEVEL')
            b.width, b.segments = min(.006,thickness*.42), 3
        parts.append(o)
        return o
    def grid(name, fn, a, b, material, thick=.012, bone='body'):
        v = [fn(i/a,j/b) for j in range(b+1) for i in range(a+1)]
        f = [(k,k+1,k+a+2,k+a+1) for j in range(b) for i in range(a) for k in [j*(a+1)+i]]
        return mesh(name,(v,f),material,bone,thick)
    def tube(name, points, radius, material, bone='body'):
        p = list(map(Vector,points))
        v=[]; f=[]
        axis=Vector((0,1,0))
        for i,pt in enumerate(p):
            t=(p[min(i+1,len(p)-1)]-p[max(0,i-1)]).normalized()
            if abs(t.dot(axis))>.99: axis=Vector((1,0,0))
            axis=(axis-t*t.dot(axis)).normalized()
            cross=t.cross(axis)
            for j in range(12):
                v.append(pt+radius*(axis*cos(j*pi/6)+cross*sin(j*pi/6)))
                if i:
                    k=(i-1)*12+j; l=(i-1)*12+(j+1)%12
                    f.append((k,l,l+12,k+12))
        return mesh(name,(v,f),material,bone)
    def surface(z):
        t=(z-rows[0][0])/(rows[1][0]-rows[0][0])
        i=int(t)
        return [a+(b-a)*(t-i) for a,b in zip(rows[i][1:],rows[i+1][1:])]
    def front(x,z,d):
        r,h,c,_=surface(z)
        return (x,-(h+d)*sqrt(max(0,1-((x-c)/(r+d))**2)),z)
    def wrap(name,low,high,d,m,tilt=0,rib=0):
        def point(u,v):
            a=2*pi*u
            z=low+(high-low)*v+tilt*sin(a)
            r,h,c,_=surface(z)
            pad=d+rib*cos(144*a)
            if name == 'Track jacket':
                pad += .009*(sin(17*a+3*v)+.5*sin(27*a-7*v))*sin(pi*v)**2
            return (c+(r+pad)*sin(a),-(h+pad)*cos(a),z)
        grid(name,point,576 if rib else 128,max(4,int((high-low)*65)),m,.018)
    def logo(x,z,size,d):
        for i in range(3):
            grid('Speed mark',lambda u,v:front(x+size*(i*.105+.068*u+.074*v),z+size*.123*v,d),3,4,white,.008)
    wrap('Knit band',1.855,2.105,.052,blue,.045,.004)
    for start,end in [(-3.14,.33),(.86,3.14)]:
        def stripe(u,v):
            a=start+(end-start)*u
            z=1.947+.058*v+.045*sin(a)
            r,h,c,_=surface(z)
            return c+(r+.061)*sin(a),-(h+.061)*cos(a),z
        grid('Ivory inlay',stripe,90,5,white,.009)
    logo(.26,1.944,.86,.075)
    w.register('head','athlete',*parts)
    parts.clear()
    wrap('Warm-up shorts',.202,.44,.05,dark)
    wrap('Track jacket',.343,.836,.064,blue)
    wrap('Ribbed hem',.326,.396,.072,dark,0,.002)
    wrap('Hem piping',.394,.408,.072,blue)
    wrap('Collar',.796,.856,.069,dark)
    wrap('Collar edge',.838,.861,.078,white)
    for side,sign in [('L',-1),('R',1)]:
        bone='arm.'+side
        direction=arm_dir(side,REST_A,8)
        origin=SHOULDER[side]
        rot=direction.to_track_quat('Z','Y').to_matrix()
        def sleeve(t,a,pad=0):
            r=sqrt(max(.02,1-((t-.288)/.345)**2))
            return origin+rot@Vector(((.215*r+.03+pad)*cos(a),(.235*r+.03+pad)*sin(a),t))
        grid('Raglan sleeve',lambda u,v:sleeve(-.035+.394*v,2*pi*u),64,24,blue,.016,bone)
        grid('Cuff',lambda u,v:sleeve(.334+.043*v,2*pi*u,.008),64,4,dark,.014,bone)
        view = rot.transposed() @ Vector((sign*.5,-1,0))
        angle = atan2(view.y,view.x)
        for delta in [-.075,0,.075]:
            grid('Sleeve tape',lambda u,v:sleeve(.108+.20*v,angle+delta*3.2+u*.14,.007),4,16,white,.007,bone)
        for a in (1.04,1.17,1.30):
            grid('Shorts tape',lambda u,v:front(sign*(surface(.227+.117*v)[0]+.05)*sin(a+.055*u),.227+.117*v,.061),4,10,white,.01)
        tube('Stand collar',[front(sign*(.026+.37*t*t),.687+.16*t,.091) for t in [i/24 for i in range(25)]],.025,white)
        tube('Zipper tape',[front(sign*.023,.34+.36*i/16,.083) for i in range(17)],.012,white)
        for i in range(14):
            mesh('Zip tooth',ball(front(sign*.01,.36+.023*i,.09),(.012,.008,.007),n=5),silver)
    tube('Zip pull',[front(.031*cos(i*pi/14),.643+.046*sin(i*pi/14),.117) for i in range(29)],.012,silver)
    mesh('Slider',ball(front(0,.693,.111),(.041,.024,.026),n=10),silver)
    for index in range(2):
        grid('Chest flash',lambda u,v:front(.286+.105*index+.054*u+.068*v,.51+.116*v,.088),4,8,white,.01)
    grid('Chest bar',lambda u,v:front(.35+.135*u,.598+.032*v,.089),8,3,white,.01)
    for side,x in [('L',-.45),('R',.45)]:
        leg = 'foot.'+side
        mesh('Short leg',loft([(.214,.295,.356,x,-.05),(.231,.302,.36,x,-.05),
            (.31,.303,.36,x,-.05),(.375,.297,.352,x,-.05)],64),dark,leg)
        for a in [.58,.81,1.04]:
            grid('Short seam',lambda u,v:(x+(.309 if x>0 else -.309)*sin(a+.10*u),-.05-.37*cos(a+.10*u),.232+.112*v),4,8,white,.008,leg)
    w.register('outfit','athlete',*parts)
    parts.clear()
    # Folded towel, modelled as two overlapping layers with woven hems.
    for layer in range(2):
        def fold(u,v):
            x=-.532+(u-.5)*.31+.048*sin(pi*v)+.056*v-.035*layer
            z=.817-.44*v+.075*sin(pi*u)+.072*layer+.024*cos(3*pi*u)
            y=-.807+.058*(1-v)**8-.035*layer+.024*cos(4*pi*u)-.076*v
            return x,y,z
        def shoulder(u,v):
            x,y,z=fold(u,0)
            a = v*pi/2
            return (x-(.57+.19*(u-.5))*sin(a), y+.69*(1-cos(a)),
                    z+.195*sin(pi*v)-.11*v+.19*(u-.5)*sin(a))
        grid('Draped shoulder',shoulder,32,32,towel,.032)
        flap=grid('Towel fold',lambda u,v:fold(1-u,v),32,36,towel,.028)
        flap['towel_layer']=layer
        for face in flap.data.polygons:
            if face.index//32 in (31,33):
                if len(flap.data.materials)==1: flap.data.materials.append(white)
                face.material_index=1
    w.register('shoulder','towel',*parts)
    parts.clear()
    for side,x in [('L',-.45),('R',.45)]:
        bone='foot.'+side
        def shoe(name,profile,m):
            geo=loft([(z,r,h,x,y) for z,r,h,y in profile],72)
            mesh(name,geo,m,bone)
        # Low, rounded toe, lifted outsole and flared heel. Turn each toe slightly out.
        sign = -1 if side=='L' else 1
        start=len(parts)
        shoe('Tread',[(-.072,.235,.348,-.128),(-.063,.281,.411,-.123),(-.039,.297,.431,-.12)],dark)
        shoe('Foam midsole',[(-.059,.263,.401,-.128),(-.048,.296,.435,-.123),
            (-.026,.31,.446,-.12),(.009,.31,.45,-.12),(.031,.303,.447,-.12)],rubber)
        shoe('Toe rand',[(.022,.298,.445,-.12),(.034,.305,.45,-.12),(.06,.301,.448,-.12),(.075,.296,.441,-.12)],leather)
        shoe('Mesh upper',[(.061,.293,.439,-.12),(.091,.292,.433,-.12),(.127,.28,.405,-.109),
            (.155,.272,.376,-.09),(.20,.267,.336,-.056),(.23,.267,.32,-.05)],blue)
        shoe('Padded ankle',[(.173,.272,.34,-.064),(.192,.278,.338,-.056),(.21,.267,.33,-.05)],dark)
        shoe('Sock',[(.19,.277,.335,-.05),(.212,.287,.339,-.05),(.229,.284,.334,-.05)],white)
        def vamp(u,v):
            a=(u-.5)*3.6
            arch=.044*cos(2.45*a)+.014*cos(5*a)
            return (x+(.307-.025*v)*sin(a),-.12-(.453-.025*v)*cos(a),.034+v*(.065-arch*.64))
        grid('Pearl overlays',vamp,60,7,rubber,.009,bone)
        tube('Midsole groove',[(x+.31*sin(i/24),-.12-.449*cos(i/24),-.017+.012*cos(i/12)) for i in range(-42,43)],.006,leather,bone)
        for j in [-1,1]:
            tube('Eyestay',[(x+j*(.126+.014*sin(i*pi/12)),-.542+.013*i,.099+.009*i) for i in range(13)],.021,leather,bone)
            for k in range(2):
                grid('Side panel',lambda u,v:(x+j*(.302-.029*v)*sin(.69+.24*k+.14*u+.27*v),
                    -.116+.025*v-(.449-.066*v)*cos(.69+.24*k+.14*u+.27*v),.072+.077*v),5,8,white,.01,bone)
        for j in range(3):
            tube('Flat lace',[(x+i*.015,-.552+.047*j+.021*(i/8)**2,.127+.032*j-.011*(i/8)**2) for i in range(-8,9)],.011,white,bone)
        for part in parts[start:]:
            for vertex in part.data.vertices:
                px,py,pz=vertex.co
                a=sign*.14
                vertex.co=(x+(px-x)*cos(a)-py*sin(a),py*cos(a)+(px-x)*sin(a),
                           pz+.034*max(0,(-py-.36)/.21)**2)
    w.register('feet','trainers',*parts)


KIT = dict(outfit='athlete',head='athlete',shoulder='towel',feet='trainers')
