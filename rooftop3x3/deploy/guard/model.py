"""Five original court silhouettes, 16 body and seven facial joints. Metres, Y up, character facing +Z.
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

# The lids close over the irises, while the brows pivot independently.
body_bones=tuple(bones)
for s,k in [(-1,'R'),(1,'L')]:
    bone('Eye'+k,'Head',s*.084,1.52,.182)
    bone('Gaze'+k,'Eye'+k,s*.072,1.519,.2)
    bone('Brow'+k,'Head',s*.084,1.585,.19)
bone('Mouth','Head',0,1.421,.189)

verts=[]; faces=[]; weights=[]; colors=[]; tags=[]
skin='e99362'; face='ffb781'; ink='10172e'; hair='142440'; high='294976'
white='fff7e9'; gold='ffac33'; aqua='51ffde'; navy='101e3c'; blue='1657cb'
palette={blue:1,'102e79':2,aqua:3,hair:4,'edf5ff':5,'f7b232':6,'47eecb':7, high:8}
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

def jersey():
    # Cut the two helical folds into the waist. All vertices on each ring
    # share weights so the folds follow the ribs and compress at the hip.
    rows=[(.725,.275,.165,'Hips',0),(.757,.286,.17,mix('Hips','Spine',.35),0),
          (.782,.278,.168,'Spine',.5),(.81,.265,.168,'Spine',1),
          (.836,.261,.167,'Spine',1),(.87,.249,.163,'Spine',1),
          (.905,.245,.158,'Spine',.82),(.942,.249,.16,mix('Spine','Chest',.22),.7),
          (.973,.255,.161,mix('Spine','Chest',.4),.35),(1.016,.27,.168,mix('Spine','Chest',.7),0),
          (1.091,.294,.18,'Chest',0),(1.192,.335,.177,'Chest',0),
          (1.246,.316,.151,'Chest',0),(1.294,.202,.124,'Chest',0)]
    start=len(verts)
    n=32
    loft('Spine',blue,[(y,w,d,0,0,b) for y,w,d,b,_ in rows],n)
    for j,(y,w,d,b,a) in enumerate(rows):
        if not a: continue
        for i in range(n):
            t=i*pi*2/n
            v=start+n*j+i
            tension=.4+.6*abs(sin(t))
            ridge=sin(j*2.43+sin(t*2+.3)*2.1)
            r=a*tension*(.014*ridge+.009*cos(7*t-1.4*j))
            verts[v]=((w+r)*sin(t),y+.014*a*sin(2*t+.42*j),(d+r)*cos(t))
            # Interpolate fold shade, never mix discrete kit regions.
            tags[v]=(1,.5+a*tension*ridge*.16)

STYLES=['Uniform','Shooter','Wing','Power','Center']
def build(role):
    verts.clear(); faces.clear(); weights.clear(); colors.clear(); tags.clear()
    skin=['e99362','cf784f','c9794a','a45f44','cc7550'][role]
    face=['ffb781','f6a771','f2a878','cb865a','eb996a'][role]
    # tapered athletic torso, dropped armholes, inset collar and asymmetrical sweep
    H='Hips'; C='Chest'; S='Spine'; F='Head'
    loft(H,navy,[(.60,.266,.162,0,-.01),(.688,.291,.178,0,0),(.77,.234,.147,0,0)],20)
    jersey()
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
        # Piping on the shoulder and rear yoke, split side seam panels.
        patch(C,aqua,[(side*.104,1.267,-.126),(side*.242,1.22,-.116),
                      (side*.243,1.196,-.126),(side*.108,1.244,-.148)])
        patch(C,white,[(side*.10,1.267,-.127),(side*.117,1.262,-.125),
                       (side*.025,1.215,-.167),(0,1.212,-.17)])
        for i in range(3):
            x=(.133+i*.018)*side
            patch(C,white,[(x,1.135,.165),(x+side*.012,1.135,.162),(x+side*.028,1.16,.151),(x+side*.016,1.16,.16)])

    for s,k in [(-1,'R'),(1,'L')]:
        a,e,h,t,l,f=[b+k for b in ('Arm','Elbow','Hand','Thigh','Shin','Foot')]
        x=.348*s; u=.172*s
        sleeve=navy if s in [(1,),(-1,),(),(-1,1),()][role] else skin
        # Shoulder cap, biceps and triceps taper into the elbow. Keep the
        # elbow and wrist centres fixed to preserve the IK contact points.
        bulk=[.95,.98,1.01,1.10,1.14][role]
        upper=len(verts)
        loft(a,face,[(.885,.066,.068,x,0,e),(.931,.074,.075,x,0,mix(a,e,.4)),
            (.976,.078,.082,x,-.006,mix(a,e,.1)),
            (1.028,.088*bulk,.097*bulk,x,.003),(1.085,.093*bulk,.102*bulk,x,.008),
            (1.112,.089*bulk,.092*bulk,x,.002),(1.151,.105*bulk,.109*bulk,x+s*.006,0),
            (1.192,.113*bulk,.113*bulk,x,0),(1.228,.099*bulk,.094*bulk,x,0),
            (1.254,.067,.072,x-s*.017,-.004),(1.266,.032,.039,x-s*.038,0)],16)
        for v in range(upper,len(verts)):
            xx,y,z=verts[v]
            # Sculpt the triceps into the arm, with no intersecting cap.
            if .97<y<1.14 and z<0:
                bulge=max(0,1-((y-1.05)/.09)**2)
                verts[v]=(xx+s*.008*bulge,y,z*(1+.19*bulge))
        loft(e,sleeve,[(.661,.054,.05,x,0,h),(.72,.057,.056,x,0),
            (.781,.065,.071,x,-.003),(.846,.081*bulk,.082*bulk,x+s*.006,.001),
            (.881,.084*bulk,.082*bulk,x+s*.005,0,mix(e,a,.08)),
            (.92,.074,.074,x,-.004,mix(e,a,.30)),(.958,.073,.077,x,0,a)])
        if sleeve==navy:
            band(a,navy,x,.989,0,.094*bulk,.09,.103*bulk)
            band(a,aqua,x,1.035,0,.096*bulk,.018,.107*bulk)
        if role in (2,4):
            band(a,aqua if role==2 else navy,x,1.025,0,.099*bulk,.044,.109*bulk)
            band(a,white,x,1.002,0,.098*bulk,.012,.106*bulk)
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
        for z in (1,-1):
            patch(t,aqua,[(u+s*.107,.50,.123*z),(u+s*.134,.50,.105*z),(u+s*.14,.648,.06*z)])
        band(t,blue,u,.493,0,.169,.058,.17)
        band(t,white,u,.456,0,.163,.018,.164)
        band(t,aqua,u,.514,0,.171,.013,.172)
        loft(l,navy,[(.099,.065,.065,u,0),(.24,.081,.088,u,-.01),(.302,.1,.112,u,-.014),
            (.394,.105,.107,u,.005,mix(l,t,.35)),(.447,.11,.115,u,0,t),(.51,.115,.116,u,0,t)])
        band(l,white,u,.187,0,.089,.146,.099)
        for y in [.232,.25]: band(l,ink,u,y,0,.091,.009,.102)
        # Knee pads and taped seams. These move with the shin, not the shorts.
        if (role==0 and s==1) or role in (2,3):
            egg(l,ink,u,.336,.056,.109,.092,.077,12,6)
            egg(l,'102e79',u,.344,.084,.087,.071,.056,12,5)
            band(l,aqua,u,.272,0,.097,.012,.098)
        if role==4:
            band(l,blue,u,.24,0,.097,.095,.089)
            band(l,white,u,.263,0,.099,.014,.091)
        # sneaker toe, heel counter, tongue, lacing and sole
        loft(f,'edf5ff',[(.036,.115,.215,u,.079),(.075,.121,.218,u,.08),
             (.106,.114,.206,u,.078),(.127,.105,.158,u,.028),(.177,.096,.11,u,-.012)],16)
        band(f,ink,u,.021,.078,.122,.033,.219,16)
        band(f,aqua,u,.042,.078,.124,.021,.221,16)
        band(f,blue,u,.154,-.019,.103,.044,.113,16)
        for j in range(3): egg(f,navy,u,.137-j*.008,.11+.034*j,.075,.008,.011,8,4)
        band(f,ink,u,.083,.199,.105,.013,.088)
        for j in [-1,1]:
            xx=u+.122*j
            patch(f,blue,[(xx,.071,-.046),(xx,.14,-.02),(xx,.081,.161),(xx,.102,.015)])
    # face with defined temples, cheeks and jaw
    loft(F,face,[(1.346,.069,.084,0,.053),(1.382,.127,.128,0,.042),
     (1.452,.195,.173,0,.022),(1.558,.216,.198,0,0),(1.698,.207,.183,0,-.002),
     (1.755,.123,.138,0,-.02)],24)
    for s in (-1,1):
        egg(F,skin,.203*s,1.488,0,.042,.064,.038)
        if role in (0,1,3): egg(F,gold,.222*s,1.452,.026,.015,.015,.014,8,4)
        patch(F,skin,[(.159*s,1.421,.101),(.183*s,1.463,.098),(.118*s,1.42,.159)])
        k='R' if s<0 else 'L'
        eye='Eye'+k; gaze='Gaze'+k
        egg(eye,ink,s*.084,1.525,.181,.059,.043,.019)
        egg(eye,white,s*.084,1.519,.185,.055,.039,.019)
        egg(gaze,ink,s*.072,1.519,.2,.029,.037,.012)
        egg(gaze,['13949e','89552a','3576b5','754562','784326'][role],s*.072,1.506,.21,.02,.013,.006,8,5)
        egg(gaze,white,s*.063,1.534,.213,.009,.009,.005,8,4)
        patch(eye,ink,[(s*.024,1.537,.208),(s*.092,1.564,.199),(s*.152,1.546,.172),
                       (s*.094,1.552,.201)])
        patch('Brow'+k,ink,[(s*.018,1.56,.206),(s*.148,1.598,.161),(s*.156,1.609,.154),
                     (s*.068,1.594,.199),(s*.018,1.574,.209)])
        patch(F,skin,[(s*.102,1.458,.179),(s*.159,1.469,.15),(s*.146,1.45,.156)])
    egg(F,skin,0,1.466,.196,.018,.018,.019,9,5)
    egg('Mouth','602430',0,1.421,.189,.047,.024,.006,14,6)
    patch('Mouth',white,[(-.035,1.433,.196),(.035,1.433,.196),(.029,1.424,.196),(-.029,1.424,.196)])
    patch('Mouth','d66868',[(-.03,1.408,.195),(0,1.412,.196),(.03,1.408,.195),(0,1.4,.196)])

    # A band wrap with stitched edge and a small two-tone team crest.
    egg(F,hair,0,1.641,-.061,.232,.186,.214,20,9)
    band(F,'47eecb',0,1.639,0,.228,.061,.216,24)
    band(F,ink,0,1.611,0,.23,.008,.218,24)
    band(F,white,0,1.661,0,.229,.008,.218,24)
    patch(F,white,[(-.042,1.65,.219),(0,1.63,.221),(.041,1.65,.219),(0,1.618,.221)])
    for side in [-1,1]:
        patch(F,hair,[(side*.213,1.535,.062),(side*.242,1.68,.078),(side*.208,1.633,.121)])
    if role==0:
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

    elif role==1:
        # Swept fringe with a part above the left eyebrow.
        egg(F,hair,-.016,1.733,-.007,.247,.14,.219,18,8)
        for i in range(8):
            x=(i-3.5)*.053
            side=-1 if i<5 else 1
            z=.224-.092*(x/.2)**2
            loft(F,high if i in (1,5) else hair,[(1.60+.026*(i%3),.003,.002,x+side*.044,z),
                 (1.713,.053,.056,x+side*.02,z-.018),(1.789,.074,.093,x,z-.104),
                 (1.858-.034*abs(i-3.5),.038,.054,x*.64+.033,-.01)],10)
    elif role==2:
        # Tied crown with swept-back ridges and a short tail.
        egg(F,hair,0,1.721,-.036,.233,.148,.224,18,8)
        for i in range(7):
            x=.057*(i-3)
            loft(F,high if i in [1,5] else hair,[(1.665,.036,.049,x,.184-abs(x)*.38),
              (1.76,.05,.112,x*.93,.074),(1.855-abs(x)*.28,.044,.133,x*.65,-.055),
              (1.87,.031,.053,x*.2,-.16)],9)
        egg(F,aqua,0,1.86,-.161,.083,.045,.08)
        egg(F,hair,0,1.917,-.179,.114,.091,.11,14,7)
        egg(F,high,-.025,1.945,-.177,.075,.067,.069,10,6)
    elif role==3:
        # Tight curls and cropped temples.
        for i in range(13):
            a=i*2*pi/13
            egg(F,high if i in (1,5,10) else hair,.17*sin(a),1.762+.018*sin(a*4),.157*cos(a)-.011,.091,.094,.089,9,5)
        for i in range(7):
            a=i*2*pi/7
            egg(F,hair,.096*sin(a),1.828+.014*sin(a*3),.081*cos(a),.089,.081,.095,9,5)
    else:
        # Squared crew cut with clipped sides, wider jaw and temple slashes.
        loft(F,hair,[(1.666,.223,.21,0,-.01),(1.754,.23,.204,0,-.009),
            (1.80,.199,.172,0,-.004),(1.81,.149,.126,0,-.005)],24)
        for side in (-1,1):
            for j in range(2):
                z=.007-j*.042
                patch(F,high,[(side*.231,1.679,z),(side*.232,1.684,z-.014),
                              (side*.232,1.738,z+.014),(side*.232,1.734,z+.025)])
        for i,(x,y,z) in enumerate(verts):
            if 'Head' in weights[i] and y<1.46: verts[i]=(x*1.08,y,z)

build(0)
