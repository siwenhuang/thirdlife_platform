"""In-place actions. The court simulation owns horizontal travel and release ticks."""
from math import pi,radians,sin,cos
from model import body_bones

clips=[
 ('BounceR',37),('BounceL',37),('Push',26),('DriveR',17),('DriveL',17),
 ('CrossR',13),('CrossL',13),('Plant',14),('Retreat',21),('Cut',22),
 ('Gather',16),('Jumper',32),('Fake',22),('Layup',32),('Reverse',43),
 ('Slam',35),('Pass',17),('Receive',15),('Run',27),('Screen',34),
 ('Guard',46),('SlideR',23),('SlideL',23),('Chase',18),('Swipe',17),
 ('Block',38),('Box',31),('Board',38),('Dive',29),('Bump',17)]
def ease(a,b,t):
    x=max(0,min(1,(t-a)/(b-a)))
    return x*x*(3-2*x)
def quat(x,y,z):
    a,b,c=[radians(v)*.5 for v in (x,y,z)]
    A,B,C=cos(a),cos(b),cos(c)
    u,v,w=sin(a),sin(b),sin(c)
    return (u*B*C+A*v*w,A*v*C-u*B*w,A*B*w-u*v*C,A*B*C+u*v*w)

def pose(i,t,style=None):
    q={k:(0,0,0,1) for k in body_bones}
    def rot(k,*v): q[k]=quat(*v)
    wave=sin(t*2*pi); cycle=cos(t*2*pi); beat=sin(pi*t)
    peak=ease(0,.32,t)*(1-ease(.53,1,t))
    drive=i in (3,4,9,23)
    running=i in (2,18) or drive
    cross=i in (5,6)
    slide=i in (21,22)
    shooting=i in (10,11,12)
    rim=i in (13,14,15)
    rise=0; drop=.06; incline=8; twist=0; tilt=0; lateral=0
    lead=-1 if i in (0,3,5,21) else 1
    lift=0
    if i in (0,1,2):
        drop=.072-.025*cycle
        tilt=-lead*(6+3*wave); twist=lead*8; incline=13-4*cycle
    if running:
        incline=27 if drive else 16
        twist=wave*15; tilt=4*cycle
        drop=.067-.045*wave**2
        if drive: twist+=lead*11; tilt-=lead*12*beat
    if cross:
        sway=lead*(ease(.18,.78,t)*2-1)
        drop=.08+.103*beat
        lateral=.115*sway; twist=25*sway; tilt=-17*sway; incline=14+13*beat
    if i==7:
        incline=24-32*peak; drop=.055+.143*peak; twist=17*beat
    if i==8:
        rise=.176*sin(pi*ease(.09,.69,t)); drop=.09+.097*sin(pi*ease(.56,.98,t))
        incline=17-29*peak; twist=12*wave
    if shooting:
        lift=ease(.08,.66,t) if i==10 else (1-ease(.32,1,t) if i==11 else peak*.94)
        incline=16-20*lift; twist=11*(1-lift); drop=.153*(1-lift)
        if i==11: rise=.69*sin(pi*(.24+t*.76)); drop=.12*ease(.69,1,t)
    if rim:
        lift=ease(.08,.51,t)*(1-ease(.75,1,t))
        rise=(1.13 if i==15 else .85)*sin(pi*ease(.12,.96,t))
        drop=.065+.065*cos(t*2*pi)
        incline=20-30*lift; tilt=14*lift; twist=21*wave
        if i==14: twist=46*wave; tilt=20*wave
    if i in (16,17):
        incline=7+13*(peak if i==16 else 1-peak); twist=(-21 if i==16 else 18)*wave
        drop=.067+.055*beat
    if i==19: incline=8+2*wave; drop=.105+.01*cycle
    if i in (20,21,22,24,26):
        drop=.155+.021*cycle; incline=17+3*wave
        if slide: tilt=-lead*13; lateral=lead*.067*wave; twist=10*lead
        if i==24: twist=-33*peak; tilt=16*peak; incline+=25*peak
        if i==26: incline=-5+5*wave; twist=18*wave; drop=.19
    if i in (25,27):
        lift=ease(0,.13 if i==25 else .35,t)*(1-ease(.53,.92,t))
        rise=1.04*sin(pi*t**.70) if i==25 else .89*beat
        drop=.1*(1-lift); incline=18-22*lift; twist=(15 if i==25 else 5)*wave
    if i==28:
        incline=13+67*peak; drop=.085+.455*peak; twist=-16*beat
    if i==29:
        tilt=17*peak; twist=26*beat; incline=14-41*peak; drop=.096+.085*peak
    # Key the same span as the base move: a style must never delay a
    # contest or give a player more time in the air.
    if style=='PG':
        # Low shoulder on entry, sell the wrong lane then look up early.
        if cross:
            fake=lead*sin(2*pi*t)*beat
            incline+=10*beat; twist+=24*fake; tilt+=14*fake
            drop+=.044*beat; lateral+=.052*fake
        else:
            incline+=9; twist+=9*wave; drop+=.035+.012*cycle
    elif style=='SG':
        # Square up during the pocket lift, hold a soft wrist after release.
        square=ease(.07,.52,t) if i==10 else (1-ease(.45,.96,t) if i==11 else peak)
        incline-=7*square; twist-=14*square; tilt+=6*square
    elif style=='SF':
        # Long gathering stride with an outside shoulder shielding the ball.
        shield=sin(pi*ease(.03,.94,t))
        twist+=27*shield*(-1 if i==14 else 1); tilt-=11*shield; lateral-=.054*shield
        incline+=9*shield
    elif style=='PF':
        # Brace the hips and seal the lane before exploding upward.
        brace=1-lift if i==15 else .85+.15*cycle
        drop+=.049*brace; incline+=13*brace; twist+=15*brace
        if i==15: incline-=12*lift; tilt-=11*lift
    elif style=='C':
        # Upright drop coverage and a two-handed reach directly overhead.
        incline-=10*(1-lift); twist*=.35; tilt*=.35
        drop+=.036*(1-lift); lateral*=.2
    rot('Hips',incline*.23,twist*.25,tilt*.31)
    rot('Spine',incline*.42,twist*.34,tilt*.35)
    rot('Chest',incline*.35,twist*.41,tilt*.34)
    rot('Head',-incline*.68,-twist*.64,-tilt*.56)
    for s,k in [(-1,'R'),(1,'L')]:
        thigh=-26; knee=48; spread=8; shoe=0
        arm=-20; out=19; elbow=-36; wrist=0; yaw=0
        if running:
            knee=18+max(0,s*cycle)*70
            thigh=-.52*knee+s*wave*(54 if drive else 41)
            shoe=19*max(0,s*cycle); arm=-14-s*wave*56; elbow=-69
        if i in (0,1,2,3,4):
            if s==lead:
                arm=-31-12*cycle; elbow=-26-31*cycle; out=17
                wrist=-25+34*wave; yaw=s*9
            else: arm=-43+6*wave; elbow=-59; out=48
        if cross:
            phase=t if s==lead else 1-t
            arm=-19-31*phase; elbow=-12-57*phase; out=17-52*beat; wrist=-16+34*wave
            knee=49+39*beat; spread=19+11*phase; thigh=-.54*knee
        if i in (7,8):
            knee=41+55*peak; thigh=-.56*knee-s*17*beat
            arm=-41-34*t; elbow=-48; out=12-19*t
        if shooting:
            arm=-41-(95 if s<0 else 74)*lift
            elbow=-48-24*lift; out=18-29*lift; wrist=21*lift
            knee=12+74*(1-lift); thigh=-knee*.57
            if i==11:
                arm-=lift*(34 if s<0 else 9); elbow+=lift*65
                wrist=-51*lift if s<0 else 0
                shoe=26*beat; thigh-=s*6
        if rim:
            reach=(1 if s<0 else 0) if i!=15 else 1
            tuck=0
            if i==14:
                switch=ease(.45,.79,t)
                reach=switch if s>0 else 1-switch
                tuck=sin(pi*switch)
            arm=-26-lift*(42+103*reach)+tuck*45
            out=21+lift*(46-68*reach); elbow=-60*(1-lift)-55*tuck
            wrist=-40*lift*reach
            thigh=-32+(s*58 if i!=15 else 41)*lift
            knee=41+lift*(37 if s>0 else 18); shoe=24*lift
        if i in (16,17,19):
            reach=peak if i==16 else ((1-t)**2 if i==17 else 0)
            arm=-43-50*reach; out=-27+16*reach; elbow=-80+77*reach; wrist=-15*reach
            if i==19: yaw=32*s; elbow=-104; arm=-30; out=-12; spread=22
        if i in (20,21,22,24,26):
            knee=72+9*cycle; thigh=-.56*knee
            spread=25+(lead*s*wave*13 if slide else 0)
            arm=-24+7*s*wave; out=71+8*s*wave; elbow=-22
            if slide: thigh+=s*wave*14; knee+=max(0,s*wave)*18
            if i==24 and s<0:
                arm-=55*peak; out-=91*peak; yaw=42*wave; wrist=32*peak
            if i==26: arm=38; out=62; elbow=-31; yaw=35*s
        if i in (25,27):
            arm=-36-(135 if i==25 else 123)*lift; out=31-39*lift
            elbow=-45*(1-lift); wrist=-19*lift
            thigh=-29-s*25*lift; knee=52-20*lift; shoe=31*lift
        if i==28:
            thigh=-30+78*peak; knee=54+20*peak; arm=-29-(125 if s<0 else 74)*peak
            out=24-14*peak; elbow=-32+27*peak
        if i==29:
            arm=-24+19*wave; out=24+31*beat; elbow=-45; knee=54+36*peak; thigh=-31-s*23*beat
        if style=='PG':
            knee+=14; thigh-=7; elbow-=15; wrist-=10*wave
            if cross: out+=13*phase*beat
            elif s!=lead: out+=14; elbow-=18
        elif style=='SG':
            if s<0:
                elbow-=16*square*(1 if i!=11 else 0)
                arm-=8*square; out-=9*square; wrist-=26*square if i==11 else 0
            else:
                out+=19*square; elbow+=12*square
                if i==11: arm+=32*square
        elif style=='SF':
            thigh+=s*23*shield; knee+=20*shield if s>0 else 0
            if s>0: out+=18*shield; elbow-=16*shield
            else: wrist-=18*shield
        elif style=='PF':
            knee+=17*brace; spread+=11*brace; thigh-=8*brace
            out+=17*brace; elbow-=18*brace
            if i==15: arm-=13*lift; wrist-=14*lift
        elif style=='C':
            spread+=8*(1-lift); knee+=9*(1-lift)
            if i==20: arm-=34; out-=15; elbow-=31
            else:
                out+=14*lift; arm-=9*lift; wrist+=10*lift
                thigh-=s*18*lift
        rot('Thigh'+k,thigh,0,spread*s)
        rot('Shin'+k,knee,0,0)
        rot('Foot'+k,-thigh-knee-incline*.23-shoe,7*s,-s*spread)
        rot('Arm'+k,arm,yaw,out*s)
        rot('Elbow'+k,elbow,0,0)
        rot('Hand'+k,wrist,0,s*5*wave)
    return ((lateral,rise-drop,0),q)

specials={'PG':(2,5,6),'SG':(10,11,12),'SF':(9,13,14),'PF':(15,19,26),'C':(20,25,27)}

def actions():
    def keys(i,style=None):
        span=clips[i][1]
        return [(n,*pose(i,n/span,style)) for n in sorted(set(range(0,span,2))|{span})]
    result={name:keys(i) for i,(name,_) in enumerate(clips)}
    for style,ids in specials.items():
        for i in ids: result[style+'_'+clips[i][0]]=keys(i,style)
    return result
