"""Build the modular player in Blender. Local --reference uses the same design without bpy."""
import json, math, sys, os
from math import pi, sin, cos, sqrt
from pathlib import Path
out = Path(os.environ.get("PLAYER_BUILD", "player-build")).resolve()
out.mkdir(exist_ok=True, parents=True)
ref = "--reference" in sys.argv
if not ref:
    import bpy
    from mathutils import Matrix
    bpy.ops.wm.read_factory_settings(use_empty=True)

palette = dict(team="1553bf",shine="42caff",navy="0d2051",gold="ffc030",amber="c07127",iris="5a321e",stitch="dae2ef",black="19172b",
               cream="fffefa",grey="c0cfe1",white="ffffff",skin="ffb47e",blush="e67e53",
               hair="402334",lip="803231",wood="eea55b",leather="bb582a",palm="743024",lace="ffb967")
geometry={}
def part(name):
    global data
    data=geometry[name]=[[],[]]

# Surface of revolution with independent front and side profiles. Y is vertical.
def loft(color,rings,segments=20,center=(0,0,0),tilt=0,start=0,arc=2*pi):
    verts,faces=data
    base=len(verts)
    n=segments+int(arc<2*pi)
    for j,ring in enumerate(rings):
        y,rx,rz,*rest=ring
        for i in range(n):
            a=start+arc*i/segments
            x=rx*sin(a)+(rest[0] if rest else 0)
            z=rz*cos(a)+(rest[1] if len(rest)>1 else 0)
            verts.append([center[0]+x*cos(tilt)-y*sin(tilt),center[1]+x*sin(tilt)+y*cos(tilt),center[2]+z])
        if j:
            for i in range(segments):
                a=base+(j-1)*n+i
                b=base+(j-1)*n+(i+1)%n
                faces.append([color,a,b,b+n,a+n])
    if arc>=2*pi:
        faces.append([color]+list(range(base+n-1,base-1,-1)))
        faces.append([color]+list(range(len(verts)-n,len(verts))))
def orb(color,x,y,z,w,h,d,a=0,n=14):
    l=max(6,n//2)
    loft(color,[(h*sin(t),w*cos(t),d*cos(t)) for t in [-pi*.499+pi*.998*i/l for i in range(l+1)]],n,(x,y,z),a)
def rod(color,a,b,r,n=8):
    dx,dy,dz=[b[i]-a[i] for i in range(3)]
    length=math.hypot(dx,dy,dz)
    if length<.01:return
    u=[dx/length,dy/length,dz/length]
    v=[-u[1],u[0],0] if abs(u[2])<.99 else [0,-u[2],u[1]]
    v=[x/math.hypot(*v) for x in v]
    k=[v[(i+1)%3]*u[(i+2)%3]-v[(i+2)%3]*u[(i+1)%3] for i in range(3)]
    vs,fs=data
    p=len(vs)
    for origin in [a,b]:
        for i in range(n):
            t=2*pi*i/n
            vs.append([origin[j]+r*(v[j]*sin(t)+k[j]*cos(t)) for j in range(3)])
    for i in range(n):
        j=(i+1)%n
        fs.append([color,p+i,p+j,p+j+n,p+i+n])
    for z in [0,n]:fs.append([color]+[p+z+i for i in (range(n) if z else reversed(range(n)))])
def cord(color,points,r):
    for a,b in zip(points,points[1:]):rod(color,a,b,r)
def stripe(color,x,y,z,w,h,d,ang=0):
    loft(color,[(-h,w,d),(h,w,d)],10,(x,y,z),ang)

part('head')
orb('hair',0,1,-7,60,59,57,n=32)
loft('skin',[(-51,10,14,0,14),(-48,27,25,0,13),(-40,43,40,0,10),(-25,54,48,0,7),(-10,56,52,0,5),(12,55,52,0,4),(29,47,45),(42,27,25)],36)
for i in [-1,1]:
    orb('skin',i*55,-14,0,10,14,9)
    orb('blush',i*58,-14,6,5,8,4)
    orb('hair',i*51,-2,19,6,20,8,-i*.18)
    for j in range(3):orb('hair',i*(21+12*j),-30,-38+j*6,10,17-j,11,-i*.45)
    for j in range(3):
        orb('hair',i*(50-j*6),-1,-19-7*j,12,22,12,-i*.33)
orb('skin',0,-21,54.5,3.25,3.1,4)
# Face markings are fitted to the curved cheeks, so a side view has a natural silhouette.
def face(x,y):
    t=max(0,min(1,(-y-10)/15))
    r=56-2*t
    v=max(0,min(1,(-y-25)/15))
    return 5+2*t+3*v+(52-4*t-8*v)*sqrt(max(.01,1-(x/(r-11*v))**2))
def patch(color,cx,cy,w,h,z,slant=0,steps=24):
    vs,fs=data
    start=len(vs)
    vs.append([cx,cy,face(cx,cy)+z+.18])
    for n in range(steps):
        t=2*pi*n/steps
        x=cx+w*cos(t)
        y=cy+h*sin(t)+slant*(x-cx)
        vs.append([x,y,face(x,y)+z])
    for n in range(steps):fs.append([color,start,start+n+1,start+1+(n+1)%steps])
def stroke(color,pts,z,size):
    cord(color,[(x,y,face(x,y)+z) for x,y in pts],size)
for i in [-1,1]:
    stroke('navy',[(i*27,-23),(i*34,-22),(i*40,-20)],.7,1.65)
    for j in range(2):stroke('blush',[(i*(31+5*j),-26),(i*(28+5*j),-30)],.4,.95)
part('eyes')
for i in [-1,1]:
    patch('black',i*22,-9.7,12.8,11.7,1,.13*i)
    patch('white',i*22,-10.7,12.5,11.1,1.45,.13*i)
    patch('black',i*20,-10,8.8,10.8,2.2)
    patch('iris',i*20,-11,7.5,9.3,2.8)
    patch('amber',i*20,-15.4,6,4.5,3.2)
    patch('black',i*20,-8.4,5.4,8.5,3.8)
    patch('white',i*20-3,-5.2,2.85,3.1,4.45)
    patch('cream',i*20+3,-14,1.1,1.4,4.1)
    stroke('hair',[(i*7,-.5),(i*22,5.3),(i*33,6.2)],1.6,2.65)
part('smile')
stroke('lip',[(-8,-32),(-3,-33),(4,-33),(10,-29.6)],.7,1.22)
part('grit')
patch('lip',0,-31,10.5,4.1,.94)
patch('cream',0,-30,8.4,2.1,1.65)
part('cap')
loft('team',[(7,62,61),(12,64,63),(27,62,61),(43,56,55),(58,44,43),(68,27,27),(73,5,5)],44)
loft('navy',[(6,63,62),(12,64.6,63.6)],44)
for a in [0,1.03,-1.03,2.09,-2.09,pi]:
    profile=[(64.4,12),(62.3,27),(56.4,43),(44.4,58),(27.2,68),(5,73)]
    cord('navy',[(sin(a)*r,y,cos(a)*(r-1)) for r,y in profile],.62)
    if abs(a)>0:
        for (r,y),(nr,ny) in zip(profile,profile[1:]):
            for j in range(3):
                cord('shine',[(sin(a+.046)*(r+(nr-r)*q),y+(ny-y)*q,cos(a+.046)*(r+(nr-r)*q-1)) for q in [j/3,j/3+.14]],.32)
orb('gold',0,73,0,6,3,6)
orb('navy',0,10,49,65,4.7,42,0,38)
orb('gold',0,11.6,50,65.7,4.4,42,0,38)
orb('team',0,14.5,49,65.8,4.5,42,0,38)
for j in range(22):
    cord('shine',[(59*sin(a),16.9,49+34*cos(a)) for a in [-1.37+j*.124,-1.31+j*.124]],.47)
# Raised T with a gold lightning stroke. The mark follows the crown.
def crest(x,y,z,k,outline,fill):
    def project(a,b,dz):
        return (x+(a+.15*b)*k,y+b*k,z+dz*k-.34*b*k-.008*a*a*k)
    for color,w,depth in [(outline,4.3,0),(fill,2.9,2)]:
        cord(color,[project(a,b,depth) for a,b in [(-13,11),(0,12),(14,11)]],w*k)
        rod(color,project(0,12,depth),project(0,-12,depth),w*k)
    cord('gold',[project(a,b,5) for a,b in [(-13,-7),(-1,-2),(6,-2),(13,4)]],1.9*k)
crest(0,36,60,1,'navy','cream')
for i in [-1,1]:
    orb('navy',i*44,43,34,3,3,3)
    orb('shine',i*45,44,35,1.7,1.7,1.7)
    rod('gold',(i*51,12,-39),(i*45,12,-46),1)
orb('navy',0,16,-62,18,7,2)
rod('gold',(-12,16,-64),(12,16,-64),1.65)
for i in [-1,0,1]:orb('cream',i*7,16,-65,1.15,1.15,1)

part('helmet')
for i in [-1,1]:
    orb('team',i*57,-5,1,11,31,24,.03)
    orb('navy',i*67,-10,4,2,6,6)
    cord('shine',[(i*63,15,19),(i*64,-16,22),(i*63,-26,15)],1.9)
part('mask')
for y in [5,-13,-29,-41]:
    cord('black',[(-53,y,30),(-35,y,65),(0,y,75),(35,y,65),(53,y,30)],2.3)
for x in [-36,-10,10,36]:rod('black',(x,12,75-abs(x)*.23),(x,-43,75-abs(x)*.23),2)
orb('navy',0,-44,60,27,10,8)

part('jersey')
jersey=[(-42,35,24),(-34,42,30),(-24,43,29.5),(-18,41.3,29),(1,37,28),(23,46,29),(32,38,26),(39,20,18)]
loft('cream',jersey,36)
loft('team',[(32,26,21),(38,23,20),(41,17,18)])
loft('navy',[(-41,41,30),(-33,43.5,31),(-30,44,32)],36)
stripe('gold',0,-35,31,8,4,2)
stripe('navy',0,-35,33,5.5,2.2,1.4)
for i in [-1,1]:
    for side in [1,-1]:
        for j in [1,2,3,4]:
            x=i*(j*8+1)
            cord('grey',[(x,y,side*(z*sqrt(1-(x/r)**2)+.12)) for y,r,z in jersey[2:-1]],.45)
        stripe('cream',i*23,-35,side*27,2,6,1.2)
        cord('team',[(i*42,24,side*10),(i*36,0,side*8),(i*42,-27,side*8)],3)
        cord('gold',[(i*41,23,side*13),(i*35,0,side*11),(i*41,-27,side*12)],1)
    cord('team',[(i*36,28,17),(i*25,25,24),(i*10,18,29),(0,9,30)],3)
    cord('gold',[(i*33,27,20),(i*20,21,27),(i*9,16,29),(0,8,31)],1)
    cord('navy',[(i*39,29,8),(i*37,32,-8),(i*27,30,-19)],3)
    cord('team',[(i*37,29,-12),(i*20,22,-27),(0,21,-30)],2.6)
rod('team',(0,10,29),(0,-29,31),1.55)
for y in [-23,-10,3]:orb('cream',0,y,32,2,2,1.5,0,8)
crest(18,1,26,.58,'cream','team')
stripe('navy',-19,-16,26,7,3.6,1)
rod('gold',(-23,-16,28),(-15,-16,28),1)

part('bib')
orb('navy',0,0,21,43,43,18)
for y in [-25,-10,5,20]:orb('team',0,y,35-abs(y)*.13,33,6,6)

# Two-joint limbs share local geometry. Each segment extends 50 units up.
part('sleeve')
orb('team',0,17,0,16.5,28,16.5)
loft('cream',[(24,16.5,16.5),(27,16.4,16.4)])
loft('navy',[(27,16,16),(31,15,15)])
loft('gold',[(31,15,15),(33,14.6,14.6)])
orb('navy',0,41,0,12,19,12)
part('arm')
orb('skin',0,22,0,11.7,31,11.7)
loft('team',[(29,12,12),(44,12,12)])
loft('cream',[(36,12.6,12.6),(40,12.6,12.6)])
part('thigh')
orb('cream',0,20,0,21,36,21)
orb('cream',0,40,0,17,22,17)
part('shin')
orb('team',0,25,0,14,33,14)
loft('cream',[(-4,17,17),(16,16,16)])
loft('gold',[(17,15,15),(20,15,15)])
part('shoe')
orb('navy',0,11,5,17,13,29)
orb('team',0,15,-6,17,14,17)
orb('cream',0,6,6,18,5,30)
orb('team',0,12,19,16.5,9.2,16.5)
orb('navy',0,16,6,11,10,16)
for i in [-1,1]:
    cord('gold',[(i*16,18,-13),(i*17,12,3),(i*16,15,18)],2.2)
    rod('shine',(i*17,9,-9),(i*17,10,9),.9)
    for j in [-10,14]:orb('black',i*10,2,j,4,2,4)
for j in range(3):
    for i in [-1,1]:rod('cream',(-7,25-1.4*j,5+j*5+i*2),(7,25-1.4*j,5+j*5-i*2),1.23)
part('hand')
orb('skin',0,0,0,13,14,12)
orb('skin',9,-1,6,5,8,6)
part('grip')
orb('cream',0,0,0,15,14,14)
for j in [-6,0,6]:rod('grey',(-9,j,11),(9,j,11),1)
orb('team',9,0,5,6,11,8)
part('mitt')
orb('leather',0,0,0,28,29,16)
for i in range(-2,3):
    orb('leather',i*10,18-i*i*2,4,9,21,13,-i*.21)
    rod('lace',(i*10,14,17),(i*11,29-i*i*2,14),1.7)
orb('leather',-22,4,11,12,23,12,.6)
orb('palm',0,-2,12,18,20,6)
for j in range(12):
    cord('lace',[(17*cos(a),-2+17*sin(a),16) for a in [.52*j,.52*j+.29]],.91)
for j in range(-1,3):
    rod('palm',(j*10-8,12,17),(j*10-4,31,17),1.3)
    rod('lace',(j*10-9,22,18),(j*10,27,18),1.35)
stripe('palm',1,-22,10,15,6,4)
stripe('gold',1,-22,14,7,2,1)
for y in [-10,0,10]:rod('lace',(-24,y,-10),(22,y,-10),1.5)
part('ball')
orb('white',0,0,0,10,10,10,n=20)
for x in [-4,4]:cord('lip',[(x,7,6),(x,0,9),(x,-7,6)],.8)
part('bat')
loft('navy',[(-26,9,9),(-22,9,9),(-20,5.4,5.4),(24,6,6)])
loft('wood',[(24,6,6),(55,7,7),(118,13,13),(159,13,13),(163,11,11),(165,7,7)])
for y,r in [(26,6.4),(63,8.6),(69,9),(141,13.3)]:loft('palm',[(y,r,r),(y+3,r,r)])
part('boxing')
orb('team',0,0,0,25,24,24)
orb('team',-15,-5,10,13,15,13)
loft('navy',[(-24,17,17),(-14,19,19)])
loft('gold',[(-17,20,20),(-14,20,20)])

# Build editable objects in the scene, then export triangulated Blender mesh data.
meshes={}
materials={}
if not ref:
    for key,hexcolor in palette.items():
        m=bpy.data.materials.new(key)
        m.diffuse_color=[(v/255)**2.2 for v in bytes.fromhex(hexcolor)]+[1]
        materials[key]=m
for name,(verts,faces) in geometry.items():
    if not ref:
        mesh=bpy.data.meshes.new(name)
        mesh.from_pydata([(x,-z,y) for x,y,z in verts],[],[f[1:] for f in faces])
        for mat in materials.values():mesh.materials.append(mat)
        for p,f in zip(mesh.polygons,faces):
            p.material_index=list(palette).index(f[0])
            p.use_smooth=True
        mesh.update()
        mesh.calc_loop_triangles()
        meshes[name]=mesh
        verts=[(v.co.x,v.co.z,-v.co.y) for v in mesh.vertices]
        tris=[[mesh.materials[mesh.polygons[t.polygon_index].material_index].name,*t.vertices] for t in mesh.loop_triangles]
    else:
        tris=[[f[0],f[1],f[i],f[i+1]] for f in faces for i in range(2,len(f)-1)]
    geometry[name]=[[[round(x,4) for x in v] for v in verts],tris]
if not ref:
    scene=bpy.context.scene
    scene.render.fps=30
    conv=Matrix(((1,0,0,0),(0,0,-1,0),(0,1,0,0),(0,0,0,1)))
    poses=json.loads((out/'poses.json').read_text())
    for label,frames in poses.items():
        collection=bpy.data.collections.new(label)
        collection.hide_viewport=collection.hide_render=label!='bat'
        scene.collection.children.link(collection)
        for i,(shape,_) in enumerate(frames[0]):
            obj=bpy.data.objects.new(label+'_'+shape,meshes[shape])
            collection.objects.link(obj)
            obj.rotation_mode='QUATERNION'
            for j,frame in enumerate(frames):
                assert frame[i][0]==shape
                m=frame[i][1]
                mat=Matrix([m[k:k+4] for k in range(0,16,4)])
                obj.matrix_world=conv @ mat @ conv.inverted()
                for key in ['location','rotation_quaternion','scale']:obj.keyframe_insert(data_path=key,frame=j+1)

    scene.frame_end=max(map(len,poses.values()))
    scene.frame_set(1)
    bpy.ops.wm.save_as_mainfile(filepath=str(out/'diamond.blend'))
(out/'mesh.json').write_text(json.dumps(dict(palette=palette,parts=geometry,engine='reference' if ref else 'Blender '+bpy.app.version_string),separators=(',',':')))
print('diamond',len(geometry),'parts',sum(len(f) for _,f in geometry.values()),'triangles')
