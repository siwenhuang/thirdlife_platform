"""Yao, original point guard. Metres, Y up, character facing +Z.
Each loft ring has an independent deform mix. UV.x holds a kit channel.
"""
from math import sin,cos,pi,sqrt

bones={}
def bone(name,parent,x,y,z=0):
    bones[name]=(parent,(x,y,z))
bone('Hips',None,0,.73)
bone('Spine','Hips',0,.86)
bone('Chest','Spine',0,1.07)
bone('Head','Chest',0,1.345)
for s,k in [(-1,'R'),(1,'L')]:
    bone('Arm'+k,'Chest',.348*s,1.20)
    bone('Elbow'+k,'Arm'+k,.348*s,.92)
    bone('Hand'+k,'Elbow'+k,.348*s,.68)
    bone('Thigh'+k,'Hips',.172*s,.73)
    bone('Shin'+k,'Thigh'+k,.172*s,.405)
    bone('Foot'+k,'Shin'+k,.172*s,.10)

verts=[]; faces=[]; weights=[]; colors=[]; tags=[]
skin='e99362'; face='ffb781'; ink='10172e'; hair='142440'; high='294976'
white='fff7e9'; gold='ffac33'; aqua='51ffde'; navy='101e3c'; blue='1657cb'
palette={blue:1,'102e79':2,aqua:3,hair:4,'edf5ff':5,'f7b232':6,'47eecb':7}
def add(co,tone,b):
    verts.append(co)
    tags.append(palette.get(tone,0))
    colors.append(tuple((int(tone[i:i+2],16)/255.)**2.2 for i in (0,2,4)))
    weights.append({b:1.0} if isinstance(b,str) else b)
    return len(verts)-1

def loft(b,tone,shape,n=14):
    # bottom to top: height, lateral/depth radii, lateral/depth shift, [weights]
    start=len(verts)
    for j,row in enumerate(shape):
        y,xr,zr,x,z=row[:5]
        for i in range(n):
            t=i*pi*2/n
            add((x+xr*sin(t),y,z+zr*cos(t)),tone,row[5] if len(row)>5 else b)
        a=start+j*n
        if j:
            for i in range(n):
                v=a+i; w=a+(i+1)%n
                faces.extend([(v-n,w-n,w),(v-n,w,v)])
    for i in range(1,n-1):
        faces.extend([(start,start+i+1,start+i),(a,a+i,a+i+1)])

def egg(b,c,x,y,z,w,h,d,n=12,r=7):
    shape=[]
    for j in range(r+1):
        t=(j/r-.5)*3.05
        shape.append((y+h*sin(t),w*cos(t),d*cos(t),x,z))
    loft(b,c,shape,n)

def band(b,c,x,y,z,w,h,d,n=14):
    loft(b,c,[(y-h/2,w,d,x,z),(y+h/2,w,d,x,z)],n)

def patch(b,c,points):
    ids=[add(p,c,b) for p in points]
    for j in range(1,len(ids)-1): faces.append((ids[0],ids[j],ids[j+1]))

def mix(a,b,t): return {a:1-t,b:t}
# tapered athletic torso, dropped armholes, inset collar and asymmetrical sweep
H='Hips'; C='Chest'; S='Spine'; F='Head'
loft(H,navy,[(.60,.266,.162,0,-.01),(.688,.291,.178,0,0),(.77,.234,.147,0,0)],20)
loft(S,blue,[(.725,.275,.165,0,0,H),(.757,.286,.17,0,0,mix(H,S,.35)),
    (.841,.242,.157,0,0),(.966,.25,.16,0,0,mix(S,C,.36)),(1.091,.294,.18,0,0,C),
    (1.192,.335,.177,0,0,C),(1.246,.316,.151,0,0,C),(1.294,.202,.124,0,0,C)],24)
band(H,aqua,0,.736,0,.278,.02,.169,24)
band(C,ink,0,1.289,0,.186,.03,.13,20)
band(C,white,0,1.305,0,.147,.018,.12,20)
band(C,skin,0,1.34,0,.11,.14,.103)
for side in (1,-1):
    patch(C,white,[(side*.127,1.292,.104),(side*.163,1.292,.081),(0,1.197,.181),(0,1.219,.174)])
    # angular side panels and racing piping
    for z in (-1,1):
        patch(C,'102e79',[(side*.317,1.219,z*.07),(side*.206,.955,z*.10),(side*.245,1.163,z*.126)])
        patch(C,aqua,[(side*.303,1.163,z*.085),(side*.201,.928,z*.104),(side*.252,1.104,z*.106)])
    for i in range(3):
        x=(.133+i*.018)*side
        patch(C,white,[(x,1.135,.165),(x+side*.012,1.135,.162),(x+side*.028,1.16,.151),(x+side*.016,1.16,.16)])

for s,k in [(-1,'R'),(1,'L')]:
    a,e,h,t,l,f=[b+k for b in ('Arm','Elbow','Hand','Thigh','Shin','Foot')]
    x=.348*s; u=.172*s
    sleeve=navy if s>0 else skin
    loft(a,face,[(.885,.066,.068,x,0,e),(.931,.079,.075,x,0,mix(a,e,.4)),
        (1.074,.096,.094,x,.004),(1.17,.114,.114,x,0),(1.228,.096,.094,x,0),
        (1.263,.048,.05,x-s*.028,0)],14)
    loft(e,sleeve,[(.661,.054,.05,x,0,h),(.72,.057,.056,x,0),(.843,.083,.08,x,0),
        (.92,.074,.074,x,0,mix(e,a,.30)),(.967,.076,.079,x,0,a)])
    if s>0:
        band(a,navy,x,.989,0,.089,.09,.09)
        band(a,aqua,x,1.035,0,.092,.018,.092)
    band(e,'f7b232',x,.733,0,.07,.064,.071)
    band(e,white,x,.758,0,.072,.013,.072)
    egg(h,face,x,.624,.008,.062,.082,.076)
    for i in range(4):
        z=(i-1.5)*.034
        egg(h,face,x-s*.012,.553+.011*abs(i-1),z,.022,.063-.005*abs(i-1),.021,7,4)
    egg(h,skin,x-.042*s,.621,.061,.031,.057,.042,8,5)
    # Split hems and compression tights
    loft(t,'102e79',[(.449,.159,.16,u,0),(.515,.168,.165,u,0),
         (.647,.153,.163,u*.90,0),(.737,.142,.142,u*.8,0,mix(t,H,.64))])
    band(t,blue,u,.493,0,.169,.058,.17)
    band(t,white,u,.456,0,.163,.018,.164)
    band(t,aqua,u,.514,0,.171,.013,.172)
    loft(l,navy,[(.099,.065,.065,u,0),(.24,.081,.088,u,-.01),(.302,.1,.112,u,-.014),
        (.394,.105,.107,u,.005,mix(l,t,.35)),(.447,.11,.115,u,0,t),(.51,.115,.116,u,0,t)])
    band(l,white,u,.187,0,.089,.146,.099)
    for y in [.232,.25]: band(l,ink,u,y,0,.091,.009,.102)
    # sneaker toe, heel counter, tongue, lacing and sole
    loft(f,'edf5ff',[(.036,.115,.215,u,.079),(.075,.121,.218,u,.08),
         (.106,.114,.206,u,.078),(.127,.105,.158,u,.028),(.177,.096,.11,u,-.012)],16)
    band(f,ink,u,.021,.078,.122,.033,.219,16)
    band(f,aqua,u,.042,.078,.124,.021,.221,16)
    band(f,blue,u,.154,-.019,.103,.044,.113,16)
    for j in range(3): egg(f,navy,u,.137-j*.008,.11+.034*j,.075,.008,.011,8,4)
    for j in [-1,1]:
        xx=u+.122*j
        patch(f,blue,[(xx,.071,-.046),(xx,.14,-.02),(xx,.081,.161),(xx,.102,.015)])
# face with defined temples, cheeks and jaw
loft(F,face,[(1.346,.069,.084,0,.053),(1.382,.127,.128,0,.042),
 (1.452,.195,.173,0,.022),(1.558,.216,.198,0,0),(1.698,.207,.183,0,-.002),
 (1.755,.123,.138,0,-.02)],24)
for s in (-1,1):
    egg(F,skin,.203*s,1.488,0,.042,.064,.038)
    egg(F,gold,.222*s,1.452,.026,.015,.015,.014,8,4)
    # black upper eyelid, white, iris and glint
    egg(F,ink,s*.084,1.525,.181,.059,.043,.019)
    egg(F,white,s*.084,1.519,.185,.055,.039,.019)
    egg(F,ink,s*.072,1.519,.2,.029,.037,.012)
    egg(F,'13949e',s*.072,1.506,.21,.02,.013,.006,8,5)
    egg(F,white,s*.063,1.534,.213,.009,.009,.005,8,4)
    patch(F,ink,[(s*.018,1.56,.206),(s*.148,1.598,.161),(s*.156,1.609,.154),
                 (s*.068,1.594,.199),(s*.018,1.574,.209)])
    patch(F,skin,[(s*.102,1.458,.179),(s*.159,1.469,.15),(s*.146,1.45,.156)])
egg(F,skin,0,1.466,.196,.018,.018,.019,9,5)
patch(F,'8a3830',[(-.045,1.422,.189),(.055,1.428,.187),(.026,1.416,.19),(-.033,1.415,.19)])
# Wind-swept, layered blue-black hair with clipped sides and a woven band
egg(F,hair,0,1.644,-.052,.234,.211,.218,20,10)
band(F,'47eecb',0,1.639,0,.228,.068,.217,24)
band(F,ink,0,1.616,0,.23,.009,.219,24)
for i in range(16):
    a=i*pi/8
    x,z=sin(a),cos(a)
    y=1.697+.042*sin(a*3)
    loft(F,high if i%4==0 else hair,[(y-.065,.035,.037,.194*x,.157*z),
       (y+.014,.099,.084,.169*x,.138*z),(1.824+.034*cos(a*3),.061,.054,.155*x+.043,.102*z-.036),
       (1.89+.058*sin(a*5),.002,.002,.189*x+.104,.139*z-.11)],8)
for i in range(5):
    x=(i-2)*.083
    loft(F,hair,[(1.641+.021*cos(i*2),.002,.001,x-.04,.229-abs(x)*.3),
      (1.735,.068,.047,x,.179-abs(x)*.25),(1.80,.051,.039,x+.04,.097)],8)
