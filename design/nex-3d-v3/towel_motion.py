"""Bake a pinned towel's damped bending modes in local space at the scene FPS."""
import bpy
from mathutils import Vector
from math import sin, cos, pi

def bake(n):
    sc = bpy.context.scene
    dt = sc.render.fps_base / sc.render.fps
    body = n.rig.pose.bones['body']
    rest = body.bone.matrix_local.inverted()
    # Only the skeleton is needed to sample shoulder acceleration.
    fuse = n.body.modifiers['Fuse']
    enabled = fuse.show_viewport
    fuse.show_viewport = False
    poses = {}
    try:
        for frame in range(sc.frame_start, sc.frame_end+1):
            sc.frame_set(frame)
            poses[frame] = n.rig.matrix_world @ body.matrix @ rest
    finally:
        fuse.show_viewport = enabled
    cuts = sorted({sc.frame_start, *(m.frame for m in sc.timeline_markers), sc.frame_end+1})
    for flap in [o for o in sc.objects if 'towel_layer' in o]:
        layer = flap['towel_layer']
        flap.shape_key_add(name='Pinned rest')
        modes = [flap.shape_key_add(name=name) for name in ['Swing','Lift','Ripple']]
        for key in modes:
            key.slider_min = -1
        for i,vert in enumerate(flap.data.vertices):
            u, v = (i%33)/32, (i//33)/36
            # Zero displacement and slope where the front meets the shoulder.
            weight = v*v*(1.7-.7*v)
            modes[0].data[i].co += Vector((.15,0,.022*(u-.5)))*weight
            modes[1].data[i].co += Vector((-.023,-.19,.099))*weight
            modes[2].data[i].co += Vector((.016,-.042*sin(2*pi*u),.041*cos(pi*u)))*weight*v
        for start,stop in zip(cuts,cuts[1:]):
            anchor = Vector((-.53,-.76,.86+.07*layer))
            pos = [poses[f] @ anchor for f in range(start,stop)]
            state = Vector((0,0,0))
            velocity = state.copy()
            for i,p in enumerate(pos):
                inv = poses[start+i].to_3x3().inverted()
                accel = (pos[i+1]-2*p+pos[i-1])/(dt*dt) if 0<i<len(pos)-1 else Vector()
                # Acceleration of the anchor and local direction of gravity drive
                # bending. Keep inward travel small at the jacket contact plane.
                force = inv @ (Vector((0,0,-12))-accel)
                drive = Vector((force.x/12, (force.y+.46*(force.z+12))/10,
                                (force.x-.33*force.z-4)/13))
                for j in range(3):
                    drive[j]=min(.94,max(-.09 if j==1 else -.94,drive[j]))
                for _ in range(5):
                    for j,omega in enumerate((13,17,22)):
                        k=omega*(1-.095*layer)
                        velocity[j] += (k*k*(drive[j]-state[j])-1.08*k*velocity[j])*dt/5
                        state[j] += velocity[j]*dt/5
                        lower = -.09 if j==1 else -1
                        if state[j]<lower or state[j]>1:
                            state[j]=max(lower,min(1,state[j]))
                            velocity[j]=0
                for key,val in zip(modes,state):
                    key.value=val
                    key.keyframe_insert('value',frame=start+i)
    sc.frame_set(21)
