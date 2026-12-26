"""Build an editable Blender armature, skin and Actions, then export a GLB.
Run from the project with Blender 4.3's bpy or blender -b -P deploy/guard/build.py.
--reference is a standalone smoke-test path for machines without Blender.
"""
import sys, math, json, struct
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from model import STYLES,build,body_bones
from model import bones, verts, weights, tags, colors, faces
from moves import actions
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'assets'/'yao.glb'
BLEND=ROOT/'build'/'yao.blend'

def xyz(v): return (v[0],-v[2],v[1])
def yup(v): return (v[0],v[2],-v[1])

def blender(clips):
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene
    scene.render.fps=60
    arm=bpy.data.armatures.new('Court23')
    rig=bpy.data.objects.new('Yao',arm)
    scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active=rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    for name,(parent,pos) in bones.items():
        b=arm.edit_bones.new(name)
        b.head=xyz(pos)
        # Parallel +Y axes give all joints an identity rest rotation.
        b.tail=(b.head.x,b.head.y+.081,b.head.z)
        if parent: b.parent=arm.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    arm.display_type='STICK'
    variants=[]
    for role,style in enumerate(STYLES):
        build(role)
        mesh=bpy.data.meshes.new('Kit_'+style)
        mesh.from_pydata([xyz(v) for v in verts],[],faces)
        mesh.update()
        obj=bpy.data.objects.new(style,mesh)
        scene.collection.objects.link(obj)
        mod=obj.modifiers.new('Court23','ARMATURE')
        mod.object=rig
        obj.parent=rig
        groups={n:obj.vertex_groups.new(name=n) for n in bones}
        for i,row in enumerate(weights):
            for name,w in row.items(): groups[name].add([i],w,'REPLACE')
        rgb=mesh.color_attributes.new(name='Uniform',type='FLOAT_COLOR',domain='POINT')
        for item,c in zip(rgb.data,colors): item.color=(*c,1)
        mat=bpy.data.materials.new('Court colours')
        mat.use_nodes=True
        node=mat.node_tree.nodes.new('ShaderNodeVertexColor')
        node.layer_name='Uniform'
        mat.node_tree.links.new(node.outputs['Color'],mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])
        mesh.materials.append(mat)
        for p in mesh.polygons: p.use_smooth=True
        obj.hide_render=role!=0
        bpy.context.view_layer.update()
        obj.hide_set(role!=0)
        variants.append(obj)
    rig.animation_data_create()
    for label,keys in clips.items():
        act=bpy.data.actions.new(label)
        act.use_fake_user=True
        rig.animation_data.action=act
        for frame,shift,rot in keys:
            for name,xyzw in rot.items():
                b=rig.pose.bones[name]
                b.rotation_mode='QUATERNION'
                b.rotation_quaternion=(xyzw[3],*xyz(xyzw))
                b.keyframe_insert('rotation_quaternion',frame=frame,group=name)
            hip=rig.pose.bones['Hips']
            hip.location=xyz(shift)
            hip.keyframe_insert('location',frame=frame,group='Hips')
        for fc in act.fcurves:
            for k in fc.keyframe_points: k.interpolation='LINEAR'
    # Read evaluated armature keyframes back from Blender. No baked root
    # displacement of the player's base, which belongs to the server.
    result={}
    for label,keys in clips.items():
        rig.animation_data.action=bpy.data.actions[label]
        samples=[]
        for frame,_,_ in keys:
            scene.frame_set(frame)
            pb=rig.pose.bones
            rotations={}
            for name in body_bones:
                q=pb[name].rotation_quaternion
                rotations[name]=(q.x,q.z,-q.y,q.w)
            samples.append((frame,yup(pb['Hips'].location),rotations))
        result[label]=samples
    rig.animation_data.action=bpy.data.actions['BounceR']
    scene.frame_start=0
    scene.frame_end=37
    scene.frame_set(0)
    BLEND.parent.mkdir(exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND))
    for role,obj in enumerate(variants):
        build(role)
        mesh=obj.data
        assert len(mesh.vertices)==len(tags)
        verts[:]=[yup(v.co) for v in mesh.vertices]
        faces[:]=[tuple(p.vertices) for p in mesh.polygons]
        weights[:]=[{obj.vertex_groups[g.group].name:g.weight for g in v.groups} for v in mesh.vertices]
        colors[:]=[tuple(c.color[:3]) for c in mesh.color_attributes['Uniform'].data]
        capture()
    for name,b in arm.bones.items(): bones[name]=(b.parent.name if b.parent else None,yup(b.head_local))
    print("Blender",bpy.app.version_string,len(bpy.data.actions),"Actions",len(arm.bones),"bones",len(parts),"styles",sum(len(p[0]) for p in parts),"vertices",flush=True)
    return result

def sub(a,b): return tuple(x-y for x,y in zip(a,b))
def normal_data():
    normals=[[0.,0.,0.] for v in verts]
    for i,j,k in faces:
        a,b,c=sub(verts[j],verts[i]); x,y,z=sub(verts[k],verts[i])
        for h in (i,j,k):
            v=normals[h]
            v[0]+=b*z-c*y; v[1]+=c*x-a*z; v[2]+=a*y-b*x
    for v in normals:
        n=math.hypot(*v)
        yield tuple(k/n for k in v) if n>1e-10 else (0,1,0)

parts=[]
def capture():
    parts.append((verts.copy(),colors.copy(),tags.copy(),weights.copy(),faces.copy(),list(normal_data())))

def write_glb(clips):
    # Minimal glTF writer for one skin. Do not bake materials or resample
    # actions at another FPS. Preserve the kit channel in TEXCOORD_0.
    data=bytearray()
    views=[]; access=[]; nodes=[]; animations=[]
    names=list(bones)
    def field(rows,fmt='f',bounds=False):
        rows=list(rows); size=len(rows[0])
        while len(data)%4: data.append(0)
        start=len(data)
        codec=struct.Struct('<'+fmt*size)
        for row in rows: data.extend(codec.pack(*row))
        attr=dict(bufferView=len(views),componentType=5126 if fmt=='f' else 5123,
                  count=len(rows),type={1:'SCALAR',2:'VEC2',3:'VEC3',4:'VEC4',16:'MAT4'}[size])
        if bounds:
            attr.update(min=list(map(min,zip(*rows))),max=list(map(max,zip(*rows))))
        views.append(dict(buffer=0,byteOffset=start,byteLength=len(data)-start))
        access.append(attr)
        return len(access)-1
    inv=[]
    for name,(parent,pos) in bones.items():
        node=dict(name=name,translation=sub(pos,bones[parent][1]) if parent else pos)
        children=[names.index(k) for k,(up,_) in bones.items() if up==name]
        if children: node['children']=children
        nodes.append(node)
        x,y,z=pos
        inv.append((1,0,0,0,0,1,0,0,0,0,1,0,-x,-y,-z,1))
    skin=dict(name='Court23',inverseBindMatrices=field(inv),skeleton=0,joints=list(range(len(names))))
    meshes=[]
    for role,style in enumerate(STYLES):
        verts,colors,tags,weights,faces,normals=parts[role]
        joints=[]; power=[]
        for row in weights:
            joints.append([names.index(n) for n in row]+[0]*(4-len(row)))
            power.append(list(row.values())+[0]*(4-len(row)))
        attrs=dict(POSITION=field(verts,bounds=True),NORMAL=field(normals),COLOR_0=field(colors),
                   TEXCOORD_0=field((tag[0]/8.,tag[1]) if isinstance(tag,tuple) else (tag/8.,.5) for tag in tags),
                   JOINTS_0=field(joints,'H'),WEIGHTS_0=field(power))
        indices=field(((v,) for tri in faces for v in tri),'H')
        prim=dict(attributes=attrs,indices=indices,material=0)
        nodes.append(dict(name=style,mesh=role,skin=0))
        meshes.append(dict(name=style,primitives=[prim]))
    for label,keys in clips.items():
        times=field(((n/60.,) for n,_,_ in keys),bounds=True)
        channels=[]; samplers=[]
        def channel(j,path,rows):
            channels.append(dict(sampler=len(samplers),target=dict(node=j,path=path)))
            samplers.append(dict(input=times,output=field(rows),interpolation='LINEAR'))
        channel(0,'translation',[(x,.73+y,z) for _,(x,y,z),_ in keys])
        for i,name in enumerate(body_bones):
            channel(i,'rotation',[q[name] for _,_,q in keys])
        animations.append(dict(name=label,channels=channels,samplers=samplers))
    spec=dict(asset=dict(version='2.0',generator='Rooftop / guard'),scene=0,scenes=[dict(nodes=[0]+list(range(len(names),len(nodes))))],
              nodes=nodes,skins=[skin],animations=animations,meshes=meshes,
              materials=[dict(name='Court',doubleSided=True,pbrMetallicRoughness=dict(metallicFactor=0))],
              buffers=[dict(byteLength=len(data))],bufferViews=views,accessors=access)
    s=json.dumps(spec,separators=(',',':'),allow_nan=False).encode()
    s+=b' '*(-len(s)%4); data+=b'\0'*(-len(data)%4)
    OUT.write_bytes(struct.pack('<4s4I',b'glTF',2,28+len(s)+len(data),len(s),0x4e4f534a)+s+struct.pack('<II',len(data),0x004e4942)+data)
    print('GLB',OUT.stat().st_size,len(animations),'actions')
if __name__=='__main__':
    source=actions()
    if '--reference' in sys.argv:
        for role in range(len(STYLES)):
            build(role)
            capture()
    else:
        source=blender(source)
    write_glb(source)
