extends RefCounted
# Fixed 60 Hz animation timeline. Frame zero is the start of the finishing motion.
const Link=preload("res://src/growth.gd").Link
enum Kind { JUMPER, LAYUP, SLAM, REVERSE }
const NAMES = ["跳投","上籃","灌籃","拉桿"]
const WINDOWS = [Vector2i(0,5),Vector2i(2,8),Vector2i(6,11),Vector2i(1,6)]
const HAND = Vector2i(5,13)
const RADII = [2.20,2.23,2.32,2.40,2.48]
const REACH = [1.47,1.50,1.56,1.64,1.71]
const COLORS = ["52ecd3","ffb436","ff514a"]
const DESCRIPTIONS = ["空檔","輕微干擾","嚴重干擾"]

static func kind(d, dunk):
	return Kind.SLAM if dunk else (Kind.LAYUP if d<2.40 else Kind.JUMPER)

static func band(value):
	return 0 if value<=0 else (1 if value<0.56 else 2)

static func radius(g,i):
	var p=g.actors[i]
	var reach=RADII[p.role]+0.03*p.stats[4]+(0.18 if g.guarding_at(i) else 0.0)
	return reach-(0.69 if p.stumble else 0.43)*p.recover/g.Balance.RECOVERY

static func lane(pos,mark,rim):
	var v=pos.direction_to(rim)
	if v.length_squared()<0.001 or pos.distance_squared_to(mark)<0.01: return 1.0
	return v.dot(pos.direction_to(mark))

static func pressure(g,shooter,i):
	var d=g.actors[i]
	if not d.enabled or (i<3)==(shooter<3): return 0.0
	var point=g.actors[shooter].pos
	var gap=point.distance_to(d.pos)
	var r=radius(g,i)
	if gap>=r: return 0.0
	var front=clampf(0.58+lane(point,d.pos,g.RIM)*0.55,0.12,1.0)
	var value=clampf((r-gap)/(r-0.84),0.0,1.0)*front
	if d.freeze>0 or (d.jump>0 and not hand_up(g,i)):
		value*=0.32
	elif hand_up(g,i):
		value*=1.18*(1.0+d.links[Link.HAND])
	elif g.guarding_at(i):
		value*=1.10
		if d.velocity.length()>0.5: value*=1.0+d.links[Link.CHASE]
	return minf(value,1.0)

static func primary(g,shooter):
	# Only the strongest contest is counted. Outside all circles, show the closest one.
	var chosen=-1
	var best=-INF
	for i in 6:
		if (i<3)==(shooter<3) or not g.actors[i].enabled: continue
		var value=pressure(g,shooter,i)
		if value==0.0: value=-g.actors[shooter].pos.distance_to(g.actors[i].pos)
		if value>best:
			best=value
			chosen=i
	return chosen

static func hand_up(g,i):
	var age=g.tick-g.actors[i].block_tick
	return age>=HAND.x and age<=HAND.y

static func in_window(kind_id,shot_frame,hand_frame):
	var w=WINDOWS[kind_id]
	return shot_frame>=w.x and shot_frame<=w.y and hand_frame>=HAND.x and hand_frame<=HAND.y

static func offset(kind_id,start):
	# Signed error relative to the nearest legal button press, in simulation frames.
	var w=WINDOWS[kind_id]
	return start-clampi(start,w.x-HAND.y,w.y-HAND.x)

static func geometry(g,i):
	var p=g.actors[i]
	var side=lane(g.release_pos,p.pos,g.RIM)
	if side<(-0.48 if g.shot_kind!=Kind.JUMPER else -0.14):
		return "繞到出手者正面"
	var reach=REACH[p.role]+(0.08 if g.guarding_at(i) else 0.0)
	var ball=g.ball_position()
	var projected=Vector2(ball.x,ball.z)
	if g.release_pos.distance_to(p.pos)>reach+0.30 or projected.distance_to(p.pos)>reach:
		return "再靠近半步"
	return ""

static func timing_hint(kind_id,offset_frames):
	if offset_frames==0: return ""
	return NAMES[kind_id]+("・早了 " if offset_frames<0 else "・晚了 ")+str(absi(offset_frames))+" 格"

static func arm_angle(g,i):
	# The model is fully extended only during HAND. Never infer reach from render FPS.
	var frame=g.tick-g.actors[i].block_tick
	if frame<0 or frame>=38: return 0.0
	if frame<HAND.x: return lerpf(-0.35,-2.96,float(frame)/HAND.x)
	if frame<=HAND.y: return -2.96
	return lerpf(-2.96,-0.42,clampf(float(frame-HAND.y)/14,0,1))
