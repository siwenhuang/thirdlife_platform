extends RefCounted
# Pure court model. Positions use metres on X/Z. Rendering does not decide possession.
const Contest = preload("res://src/contest.gd")
const Growth=preload("res://src/growth.gd")
const Finish=preload("res://src/finish.gd")
var chain=Finish.new()
var rhythm=preload("res://src/rhythm.gd").new()
var tactics=preload("res://src/tactics.gd").new()
const Balance=preload("res://src/balance.gd")
const Feet = preload("res://src/footwork.gd")
enum Phase { LIVE, PASS, SHOT, BOARD, RESET, FINAL }
const RIM = Vector2(0,1.45)
const ARC = 6.55
const OFFENSE = [Vector2(0,8.9),Vector2(-6.22,5.4),Vector2(4.3,3.75)]
const DEFENSE = [Vector2(1.23,7.3),Vector2(-4.72,4.28),Vector2(2.69,2.78)]
const SPEEDS = [4.9,4.42,4.55,4.22,3.97]
const GOAL = 11
const FREE = 14
var release_offset=0
var release_special=-1
var profile
var online=false
var roster=[]
var ball_target=-1
var opening=0

# Six independent controllers. "active" is the local view only.
func human(i):
	return not roster[i].get("bot",false) if online else i==0

func direction_of(i):
	return actors[i].intent if online else aim

func guarding_at(i):
	return actors[i].guard if online or i!=0 else (i==0 and guarding)

func screening(i):
	return phase==Phase.LIVE and not defending(i) and i!=owner and guarding_at(i)

func drop_pick(i):
	actors[i].plant=0
	if online or i!=0: actors[i].guard=false
	elif i==0: guarding=false

func boxing_at(i):
	return actors[i].box if online else (box_target if i==0 else -1)

func defending(i):
	return (i<3)!=(team==0)

func configure(players,local_seat,first=0):
	assert(players.size()==6)
	online=true
	roster=players.duplicate(true)
	active=local_seat
	opening=first
	for i in 6:
		actors[i].number=roster[i].number
		actors[i].role=roster[i].role
		actors[i].train(roster[i].get("growth",[1,Growth.BASE,Growth.NONE]))
	setup(first)
var rng = RandomNumberGenerator.new()
var actors = []
var phase = Phase.LIVE
var scores = [0,0]
var stats = {"shots":0,"hits":0,"steals":0,"blocks":0,"boards":0}
var clock = 120.0
var possession = 18.0
var overtime = false
var team = 0
var active = 0
var owner = 0
var receiver = 0
var assister=-1
var assist_until=0
var elapsed = 0.0
var duration = 0.0
var age = 0.0
var aim = Vector2.ZERO
# All control windows in seconds, simulation at 60 Hz.
const FAKE = 0.15
const RELEASE = 0.55
const PURE = 0.37
const GREEN = 0.045
var drifting=false
const RIM_RANGE=2.65
const FIRST_BEAT=22
const SECOND_BEAT=40
const TAKEOFF=9
var power_takeoff=false
var counter=false
var cpu_read=-1
var cpu_pass=-1

func at_rim():
	return phase==Phase.LIVE and charge>=0 and shot_kind in [Contest.Kind.LAYUP,Contest.Kind.REVERSE]

func gather_frame():
	return roundi(charge*60.0)

func gather(i):
	var p=actors[i]
	var inside=chain.start(self,p)
	charge=0.0
	fake_time=0.0
	shot_kind=Contest.Kind.LAYUP if inside else Contest.Kind.JUMPER
	power_takeoff=false
	counter=false
	cpu_pass=-1
	cpu_read=-1
	if not at_rim(): return
	power_takeoff=p.role>=3 and p.pos.distance_to(RIM)<(2.24 if chain.rim_run else 1.82)
	pull_up=false
	drifting=false
	hand_side=signf(p.pos.x) if absf(p.pos.x)>0.22 else hand_side
	# Decide on a defensive read before the attacker's branch is known.
	cpu_read=FIRST_BEAT-6 if rng.randf()<0.61 else SECOND_BEAT-5

func finish_hand():
	if shot_kind!=Contest.Kind.REVERSE: return hand_side
	if phase!=Phase.LIVE: return -hand_side
	var u=smoothstep(0.0,1.0,(gather_frame()-FIRST_BEAT)/float(SECOND_BEAT-FIRST_BEAT))
	return hand_side*(1.0-2.0*u)

func gather_ball():
	var p=actors[owner]
	var f=gather_frame()
	var forward=p.pos.direction_to(RIM)
	if forward.is_zero_approx(): forward=Vector2.UP
	var off=Finish.rim_gather(power_takeoff,f-FIRST_BEAT,hand_side)
	if power_takeoff:
		off.z+=Finish.rim_travel(true,f-FIRST_BEAT,p.pos.distance_to(RIM))*(1-smoothstep(0,5,f-FIRST_BEAT))
	if shot_kind==Contest.Kind.REVERSE:
		var u=clampf((f-FIRST_BEAT)/float(SECOND_BEAT-FIRST_BEAT),0,1)
		var switch=Vector3(-finish_hand()*0.36,2.76-0.91*sin(PI*u)-0.19*u,0.35)
		off=off.lerp(switch,smoothstep(0,0.24,u))
	var reach=ball_at(p.pos+forward*off.z+Vector2(forward.y,-forward.x)*off.x,off.y)
	return (ball_at(p.pos,0)+origin).lerp(reach,smoothstep(0.0,8.0,f))

func advance_finish():
	var f=gather_frame()
	var p=actors[owner]
	if f==TAKEOFF:
		# Decide on planted distance, before the airborne glide.
		if chain.rim_run: power_takeoff=power_takeoff and p.pos.distance_to(RIM)<1.86
		p.jump=0.76
		p.dash=0
	if f==FIRST_BEAT and counter: shot_kind=Contest.Kind.REVERSE
	if f>=TAKEOFF and f<=FIRST_BEAT:
		var travel=0.048
		if chain.rim_run: travel+=0.024*(1.0-smoothstep(9.0,15.0,f))
		p.pos=p.pos.move_toward(RIM,minf(travel,maxf(0,p.pos.distance_to(RIM)-0.92)))
	elif f>FIRST_BEAT:
		var side=Vector2(-hand_side,0)
		p.pos=(p.pos+side*(0.042*sin((f-FIRST_BEAT)*PI/18.0))).clamp(Vector2(-7.13,0.45),Vector2(7.13,10.54))
	if f==17 and cpu_pass>=0:
		give(cpu_pass)
		return
	if f==(SECOND_BEAT if counter else FIRST_BEAT):
		var late=shot_kind==Contest.Kind.REVERSE
		shoot(0.72,-1,-1.0,true)
		if block_by<0 and not dunk: msg("拉桿收球" if late else "第一拍上籃",0.51)

func bot_finish():
	gather(owner)
	var mark=nearest(actors[owner].pos,1-team)
	if mark>=0 and gap(owner)<1.9:
		counter=rng.randf()<0.47
		var wing=target()
		if wing>=0 and passes<2 and gap(wing)>2.0 and possession>2 and rng.randf()<0.24:
			cpu_pass=wing

func release_jump():
	var error=charge-PURE
	release_offset=roundi(error*60)
	var miss=maxf(0.0,absf(error)-GREEN)
	var label=("後撤跳投" if chain.step_shot else "急停跳投") if pull_up else ""
	var mark="完美出手" if miss<=0 else ("出手偏早" if error<0 else "出手偏晚")
	var timing=clampf(1.0-miss*5.5,0.0,1.0)
	shoot(0.55+0.25*timing,-1,timing)
	msg((label+"  " if label!="" else "")+mark+"  /  "+Contest.DESCRIPTIONS[Contest.band(last_pressure)],0.74)
var tick=0
var release_tick=-1000
var shot_kind=0
var block_frame=-1
var block_by=-1
var released_mark=-1
var personal_boards=0
var resolved_boards=0
var loose_tips=0
var loose_until=0
var moves={"bait":0,"wrong_foot":0,"beat":0,"brake":0,"cross":0,"fake":0,"contact":0,"box":0,"catch":0}
var box_target=-1
var box_credit=0.0
var stop_window=0.0
var pull_up=false
var release_pos=Vector2.ZERO
var block_hint=""
var last_pressure=0.0
var release_pressure=0.0
var last_rate=0.0
var hand_side=1.0
const BUFFER_TICKS=8
var catch_press=false
var catch_window=0.0
var drill=-1
var guarding = false
var call_lock = 0.0
var fake_time = 0.0
var charge = -1.0
var ai_wait = 0.0
var wind = 0.0
var passes = 0
var pts = 0
var good = false
var dunk = false
var cooldown = 0.0
var used = false
var origin = Vector3.ZERO
var landing = Vector2.ZERO
var notice = ""
var ttl = 0.0
var next_team = 0
var last_shot_hit = false

class Athlete:
	var read_again=-1
	var start_pos=Vector2.ZERO
	var entry_velocity=Vector2.ZERO
	var load_velocity=Vector2.ZERO
	var push_off=Vector2.ZERO
	var push_left=0.0
	var overrun=Vector2.ZERO
	var recover=0.0
	var stumble=false
	var protect=0.0
	var beaten=false
	var contact_load=0.0
	var impact=Vector2.ZERO
	var impact_left=0.0
	var stats=Growth.BASE
	var talents=Growth.NONE
	var links=Growth.bonuses(Growth.BASE)
	func train(data):
		links=Growth.bonuses(data[1])
		stats=preload("res://src/kit.gd").apply(data[1],data[3]) if data.size()==4 else data[1].duplicate()
		talents=data[2].duplicate()
	func speed():
		return SPEEDS[role]*(1.0+0.012*stats[0])
	var pending=""
	var board_key=""
	var board_until=0
	var board_released=false
	var expires=0
	var context=-1
	var queued_direction=Vector2.ZERO
	var tapped=false
	var directed=false
	var intent=Vector2.ZERO
	var guard=false
	var plant=0
	var box=-1
	var credit=0.0
	var landing_lock=false
	var cd=0.0
	var called=0.0
	var used_skill=false
	var pressure_at_release=0.0
	var points=0
	var rebounds=0
	var blocks=0
	var steals=0
	var assists=0
	var block_tick=-1000
	var enabled=true
	var rebounding=false
	var diving=false
	var putback=false
	var cut_used=false
	var last_cut=-1.0
	var stepback=false
	var cut_time=0.0
	var lean=0.0
	var pos = Vector2.ZERO
	var velocity = Vector2.ZERO
	var jump = 0.0
	var hand = 0.0
	var dash = 0.0
	var burst = Vector2.ZERO
	var freeze = 0.0
	var rest = 0.0
	var role = 0
	var stride = 0.0
	var number = 0
	func _init(r,n):
		role = r
		number = n

func _init(career, game_seed = 0):
	profile = career
	if game_seed:
		rng.seed = game_seed
	else:
		rng.randomize()
	for i in 6:
		actors.append(Athlete.new([profile.role,1,4,0,1,4][i],[profile.number,11,35,4,23,15][i]))
	actors[0].train(profile.loadout())
	setup(0)

func setup(t):
	rhythm.reset()
	chain.clear()
	tactics.reset(self)
	counter=false
	shot_kind=Contest.Kind.JUMPER
	team = t
	block_by=-1
	block_frame=-1
	release_tick=-1000
	box_target=-1
	box_credit=0.0
	stop_window=0.0
	block_hint=""
	catch_press=false
	catch_window=0.0
	pull_up=false
	hand_side=1.0
	dunk=false
	guarding = false
	call_lock=0.0
	fake_time=0.0
	if not online: active = 0
	assister=-1
	owner = t*3
	phase = Phase.LIVE
	charge = -1.0
	wind = 0.0
	age = 0.0
	passes = 0
	possession = 18.0
	ai_wait = 1.18
	last_shot_hit = false
	for i in 6:
		var p = actors[i]
		Balance.clear(p)
		p.impact_left=0.0
		if tick==0: p.read_again=-1
		p.pos = OFFENSE[i%3] if (i < 3) == (team == 0) else DEFENSE[i%3]
		p.velocity = Vector2.ZERO
		p.pending=""
		p.board_key=""
		p.guard=false
		p.plant=0
		p.box=-1
		p.credit=0.0
		p.called=0.0
		p.dash = 0.0
		p.cut_used=false
		p.stepback=false
		p.last_cut=-1.0
		p.rebounding=false
		p.diving=false
		p.putback=false
		p.block_tick=-1000
		p.lean=0.0
		p.freeze = 0.0
		p.jump = 0.0
		p.landing_lock=false
		p.hand = 0.0
		p.rest = 0.0

func msg(s, seconds = 0.88):
	notice = s
	ttl = seconds

func transition(new_phase, seconds):
	if phase==Phase.LIVE:
		for a in actors: Balance.clear(a)
		for i in 6:
			if not defending(i) and (screening(i) or actors[i].plant>0): drop_pick(i)
	phase = new_phase
	duration = seconds
	elapsed = 0.0
	charge = -1.0
	wind = 0.0

func check_end():
	if scores.max() >= (5 if drill==8 else GOAL) or (clock <= 0 and scores[0] != scores[1]):
		transition(Phase.FINAL,0)
		return true
	if clock <= 0 and not overtime:
		overtime = true
		msg("延長賽・下一球決勝",1.6)
	return false

func exchange(t):
	next_team = t
	guarding=false
	box_target=-1
	catch_press=false
	transition(Phase.RESET,0.62)

# Live changes of possession keep the rebounder or interceptor at the ball.
func secure(i):
	rhythm.reset(ball_position()-ball_at(actors[i].pos,0))
	chain.clear()
	tactics.reset(self)
	team=0 if i<3 else 1
	owner=i
	receiver=i
	phase=Phase.LIVE
	assister=-1
	charge=-1.0
	wind=0.0
	passes=0
	possession=18.0
	ai_wait=1.05
	call_lock=0.0
	catch_press=false
	guarding=false
	pull_up=false
	drifting=false
	stop_window=0.0
	catch_window=0.0
	fake_time=0.0
	box_credit=0.0
	box_target=-1
	for a in actors:
		Balance.clear(a)
		a.pending=""
		a.board_key=""
		a.putback=false
		a.guard=false
		a.plant=0
		a.box=-1
		a.credit=0.0
		a.called=0.0
	var p=actors[i]
	p.rest=0.0
	p.hand=0.0
	p.lean=0.0
	hand_side=1.0 if p.pos.x>=0 else -1.0
	if p.rebounding:
		p.jump=minf(p.jump,0.12)
	for a in actors:
		a.dash=0.0
		a.stepback=false
		if a.diving:
			a.freeze=maxf(a.freeze,0.09 if a==p else 0.18)
			a.diving=false

func nearest(pos, side, skip = -1):
	var chosen = -1
	var best = INF
	for j in range(side*3,side*3+3):
		if j == skip or not actors[j].enabled:
			continue
		var d = pos.distance_squared_to(actors[j].pos)
		if d < best:
			best = d
			chosen = j
	return chosen

func gap(i):
	var p = actors[i].pos
	var n=nearest(p,1 if i<3 else 0)
	return p.distance_to(actors[n].pos) if n>=0 else 100.0

func target():
	var best = -INF
	var to = -1
	for j in range(3*team,3*team+3):
		if j == owner or not actors[j].enabled:
			continue
		var value = gap(j) - actors[j].pos.distance_to(RIM)*0.13
		if human(owner):
			var facing=direction_of(owner)
			if facing.length()>0.25:
				value=16.0*facing.normalized().dot(actors[owner].pos.direction_to(actors[j].pos))+clampf(value,-1,1)*0.25
		if online and actors[j].called>0 and direction_of(owner).length()<0.25: value+=2.4
		if value > best:
			best = value
			to = j
	return to

func ball_at(v,h):
	return Vector3(v.x,h,v.y)

func dribble_phase():
	return rhythm.phase

func dribble_hand():
	return Feet.hand_offset(hand_side,actors[owner].lean)

func change_hand(side,committed=false):
	var p=actors[owner]
	if p.lean>0.001 and not committed: return
	if side==hand_side: return
	# A new direction mid-transfer reverses the curve at the current ball position.
	p.lean=maxf(0.0,Feet.HANDOFF-p.lean)
	hand_side=side

func handle_ball(p,stick):
	if p.stepback and p.dash>0: return
	var lateral=stick.dot(Feet.lateral_axis(p.pos,RIM))
	if absf(lateral)>0.46:
		change_hand(signf(lateral))

func dribble_position(cycle,hand):
	return rhythm.position(self,cycle,hand)

func ball_position():
	var p = actors[owner]
	var t = clampf(elapsed/maxf(duration,0.01),0,1)
	if phase == Phase.PASS:
		return origin.lerp(pass_target(),t)+Vector3.UP*(0.35+maxf(0,1.1-origin.y)*0.28)*sin(PI*t)
	if phase == Phase.SHOT:
		var dest = ball_at(RIM,3.06)
		if not good:
			dest.x += 0.29 if landing.x>0 else -0.29
		if shot_kind==Contest.Kind.SLAM:
			var frame=tick-release_tick
			var target=ball_at(RIM,3.05)
			var point=Finish.rim_flight(true,origin,target,frame,18)
			if not good and frame>Finish.STRIKE:
				var edge=smoothstep(Finish.STRIKE,Finish.CLEAR,frame)
				point.x+=(dest.x-target.x)*edge
				point.y=lerpf(point.y,3.22,edge)
			return point
		if shot_kind==Contest.Kind.REVERSE:
			return origin.lerp(dest,t)+Vector3.UP*0.73*4*t*(1-t)
		if shot_kind==Contest.Kind.LAYUP:
			return Finish.rim_flight(false,origin,dest,tick-release_tick,duration*60)
		return origin.lerp(dest,t)+Vector3.UP*1.56*4*t*(1-t)
	if phase == Phase.BOARD:
		if block_by>=0 and drill<0:
			if origin.y<0.25: return ball_at(landing,0.18)
			var loose=origin.lerp(ball_at(landing,0.18),t)
			loose.y=lerpf(origin.y,0.18,pow(minf(t/0.64,1.0),1.35))+0.26*sin(PI*clampf((t-0.64)/0.36,0,1))
			return loose
		if drill<0:
			return origin.lerp(ball_at(landing,2.28),t)+Vector3.UP*2.5*t*(1-t)
		return origin.lerp(ball_at(landing,0.4),t)+Vector3.UP*3.1*t*(1-t)
	if phase==Phase.RESET and drill==FREE:
		# A single bounce back to the moving ball handler.
		var dest=ball_at(p.pos,1.18)
		var u=clampf((t-0.13)/0.87,0.0,1.0)
		var point=origin.lerp(dest,u)
		point.y=0.21+(origin.y-0.21)*(1.0-pow(u/0.62,2)) if u<0.62 else 0.21+0.97*(1.0-pow((1.0-u)/0.38,2))
		return point
	if phase == Phase.RESET and last_shot_hit:
		if dunk:
			var rim=ball_at(RIM,3.05)
			var through=Finish.rim_flight(true,rim,rim,18,18)
			return ball_at(RIM,maxf(0.23,through.y-5.1*elapsed-4.9*elapsed*elapsed))
		return ball_at(RIM,maxf(0.23,3.05-7*elapsed*elapsed))
	if at_rim(): return gather_ball()
	if charge>=0 or fake_time>0: return Finish.ball(self,p)
	if wind>0:
		var lift=smoothstep(0.0,0.19,0.40-wind)
		var high=ball_at(p.pos,2.05+clampf((0.18-wind)/0.18,0,1)*0.70)
		return (ball_at(p.pos,0)+origin).lerp(high+Vector3(0.18*hand_side,0,0),lift)
	return dribble_position(dribble_phase(),dribble_hand())

func pass_target():
	var at=actors[receiver].pos
	return ball_at(at+at.direction_to(actors[owner].pos)*0.39,1.24)

func give(to):
	if to<0: return
	assister=owner
	tactics.after_pass(self,owner)
	var pass_origin=ball_position()
	fake_time=0.0
	catch_window=0.0
	actors[to].called=0.0
	stop_window=0
	pull_up=false
	catch_press=false
	origin=pass_origin
	chain.clear()
	receiver = to
	passes += 1
	transition(Phase.PASS,clampf(actors[to].pos.distance_to(actors[owner].pos)/22,0.12,0.44))

func signature(i):
	return roster[i].skill if online else profile.skill

func shoot(strength, special = -1, timing = -1.0, rim_finish=false):
	var p = actors[owner]
	var hand_pos=ball_position()
	fake_time=0.0
	var d = p.pos.distance_to(RIM)
	released_mark=Contest.primary(self,owner)
	var tight=Contest.pressure(self,owner,released_mark) if released_mark>=0 else 0.0
	release_tick=tick
	release_special=special
	block_by=-1
	block_frame=-1
	last_pressure=tight
	release_pressure=Contest.pressure(self,owner,0) if team==1 else tight
	if online:
		for j in 6:
			actors[j].pressure_at_release=Contest.pressure(self,owner,j) if defending(j) else tight
	release_pos=p.pos
	block_hint=""
	box_credit=0.0
	var perfect = strength>=0.68
	pts = 3 if d>ARC else 2
	tactics.remember(self)
	dunk = not rim_finish and timing<0 and (special==2 or (perfect and d<1.82 and p.role>=3))
	if rim_finish and power_takeoff and shot_kind==Contest.Kind.LAYUP:
		dunk=true
		shot_kind=Contest.Kind.SLAM
	if not rim_finish: shot_kind=Contest.Kind.JUMPER if timing>=0 else Contest.kind(d,dunk)
	var rate = 0.61 if pts==3 else (0.94 if d<2.0 else 0.77)
	if (p.role==1 and pts==3) or (p.role==2 and pts==2) or (p.role>=3 and d<2):
		rate += 0.12
	rate -= tight*0.35 + maxf(0,d-7.5)*0.11
	if (drill<0 or drill==FREE) and pts==3:
		# Range, defensive position and balance apply to both sides.
		rate-=0.07+0.21*tight+0.052*maxf(0,d-ARC)
		if p.role>=3: rate-=0.11
		if p.role==0: rate+=0.04
	elif drill<0 and d>=2.4:
		rate-=0.08*tight
	if pts==3: rate+=0.01*p.stats[3]
	elif d>=2.4: rate+=0.01*p.stats[2]
	if team==0:
		stats.shots += 1
	if human(owner):
		if timing>=0:
			rate+=0.12-0.42*(1.0-timing)
			if drifting: rate-=0.13
			elif pts==3 and timing>=1.0 and p.velocity.length()<0.5 and not pull_up and catch_window<=0:
				rate+=p.links[Growth.Link.SET_SHOT]
		else: rate += 0.09 if perfect else -0.08
		drifting=false
		if special==1:
			if p.talents[0]==2: rate+=tight*0.10
			if tight<=0.0 and d<(9.0 if p.talents[0]==1 else 8.4): rate=1.0
		var label=Contest.DESCRIPTIONS[Contest.band(tight)]
		if pull_up and special<0 and d>=2:
			rate+=0.09*(1.0-tight)+p.links[Growth.Link.PULL]
			moves.brake+=1
			label="急停跳投・"+label
		if catch_window>0 and special<0:
			var quick=signature(owner)==1 and p.talents[1]==2
			rate+=(0.105 if quick else 0.065)*(1.0-tight)
			if shot_kind==Contest.Kind.JUMPER: rate+=p.links[Growth.Link.CATCH_SHOT]
			moves["catch"]+=1
			label="接球即投"
		msg(label,0.61)
	else:
		rate += 0.04 if drill<0 else -0.05
	pull_up=false
	var penalty=0.08 if special==2 and p.talents[0]==2 else 0.16
	# Switching hands costs touch. Its advantage comes from making a
	# defender jump early, not from bypassing coverage or block checks.
	if rim_finish:
		rate=0.91+0.008*p.stats[2]-0.42*tight
		if shot_kind==Contest.Kind.REVERSE: rate-=0.085
		elif chain.rim_run and shot_kind==Contest.Kind.LAYUP: rate+=p.links[Growth.Link.DRIVE]
	last_rate=1.0-tight*penalty if dunk else clampf(rate,0.035,1.0)
	good = rng.randf()<last_rate
	p.jump = clampf(p.jump,0.22,0.56) if rim_finish else (p.jump if timing>=0 else (0.48 if not human(owner) else 0.64))
	p.dash = 0.0
	origin = hand_pos if rim_finish or timing>=0 or special==2 else ball_at(p.pos,2.75 if p.jump<0.6 else 2.12)
	if dunk and not rim_finish and special!=2:
		var approach=p.pos.direction_to(RIM)
		if approach.is_zero_approx(): approach=Vector2.UP
		origin=ball_at(p.pos+approach*(0.50+Finish.rim_travel(true,0,d)),2.75)
	landing = Vector2(rng.randf_range(-3.2,3.2),rng.randf_range(2.6,4.3))
	transition(Phase.SHOT,0.30 if dunk else (0.46 if rim_finish else (0.66 if d<3 else 0.86)))
	if dunk:
		msg("灌籃！",0.46)
func begin_block(i):
	var p=actors[i]
	p.block_tick=tick
	p.jump=0.64
	p.landing_lock=true
	p.dash=0.0
	p.rebounding=false
	if not online and i==0 and phase==Phase.SHOT:
		var offset_frames=Contest.offset(shot_kind,tick-release_tick)
		if offset_frames>0:
			block_hint=Contest.timing_hint(shot_kind,offset_frames)
			msg(block_hint,0.72)

func check_blocks():
	var frame=tick-release_tick
	var w=Contest.WINDOWS[shot_kind]
	if frame>w.y: return
	for i in range(3*(1-team),3*(1-team)+3):
		var p=actors[i]
		if not p.enabled or p.block_tick<0 or tick-p.block_tick>60: continue
		var hand_frame=tick-p.block_tick
		if not Contest.in_window(shot_kind,frame,hand_frame):
			if not online and i==0 and frame==0:
				var err=Contest.offset(shot_kind,p.block_tick-release_tick)
				if err<0:
					block_hint=Contest.timing_hint(shot_kind,err)
					msg(block_hint,0.58)
			continue
		var reason=Contest.geometry(self,i)
		if reason!="":
			if not online and i==0:
				block_hint=reason
				msg(reason,0.46)
			continue
		deflect(i)
		break

func deflect(i):
	block_by=i
	actors[i].blocks+=1
	block_frame=tick-release_tick
	block_hint=""
	origin = ball_position()
	var away=actors[i].pos.direction_to(release_pos)
	if away.is_zero_approx(): away=RIM.direction_to(release_pos)
	if drill<0:
		var side=Vector2(-away.y,away.x)
		var spin=1 if hand_side>0 else -1
		landing=release_pos+away*1.28+side*spin*rng.randf_range(1.68,2.75)
		loose_until=tick+150
		for a in actors:
			a.dash=0.0
			a.guard=false
			a.box=-1
			a.diving=false
			a.credit=0
		guarding=false
		box_target=-1
	else:
		landing=actors[owner].pos+Vector2(rng.randf_range(-1.8,1.8),2.1)
	landing = landing.clamp(Vector2(-7,0.7),Vector2(7,10.4))
	transition(Phase.BOARD,0.56 if drill<0 else 0.52)
	if i<3:
		stats.blocks += 1
	msg(roster[i].nick+"  火鍋！" if online else ("火鍋！" if i<3 else "出手被封阻"))

func sprint(i, direction, fast = false):
	var p = actors[i]
	var fallback=defense_target(i) - p.pos if defending(i) else RIM-p.pos
	Feet.start_burst(p,direction,fallback,0.37 if fast else Feet.DRIVE)
	p.rest = 0.45 if fast else (0.98-0.046*p.stats[1] if human(i) else 2.4-0.1*p.stats[1])
	if fast and owner==i and signature(i)==0:
		if p.talents[0]==1: p.dash+=0.05
		if p.talents[0]==2: p.rest-=0.2
	elif not fast and signature(i)==0 and p.talents[1]==2:
		p.rest-=0.2
	if human(i) and owner==i:
		chain.last_drive=tick
		stop_window=0.0
		catch_window=0.0
		handle_ball(p,p.burst)
		if fake_time>0 and not fast:
			chain.counter_ready=false
			chain.escape=false
			var mark=nearest(p.pos,1-team)
			if mark>=0 and (direction_of(i).length()<0.2 or (actors[mark].jump>0 and p.burst.dot(p.pos.direction_to(RIM))>0.97)):
				var forward=p.pos.direction_to(RIM)
				var across=Feet.lateral_axis(p.pos,RIM)
				var side=1 if across.dot(actors[mark].pos-p.pos)<=0 else -1
				p.burst=(forward+across*0.94*side).normalized()
				handle_ball(p,p.burst)
			p.dash+=0.047
			moves.fake+=1
			msg("騙起後切入" if chain.fooled>=0 else "假投真切",0.47)

func steal_chance(i):
	var carrier=actors[owner]
	var defender=actors[i]
	if phase!=Phase.LIVE or not defending(i) or carrier.jump>0 or carrier.dash>0 or wind>0: return 0.0
	var gap_to_body=carrier.pos.distance_to(defender.pos)
	if gap_to_body>1.50 or Contest.lane(carrier.pos,defender.pos,RIM)<-0.28: return 0.0
	var ball=ball_position()
	var gap_to_ball=Vector2(ball.x,ball.z).distance_to(defender.pos)
	var exposed=clampf((1.63-gap_to_ball)/0.98,0.0,1.0)
	if exposed<=0: return 0.0
	var rate=(0.10+0.61*exposed)*(1.0-0.65*defender.recover/Balance.RECOVERY)
	rate*=(1.0-carrier.links[Growth.Link.PROTECT])*(1.0+defender.links[Growth.Link.SWIPE])
	if fake_time>0 or charge>=0: rate*=0.48
	return rate if human(i) else rate*0.42

func steal(i):
	var p = actors[i]
	if not human(i): p.rest=1.8
	p.hand=Feet.SWIPE
	p.velocity=p.velocity.limit_length(p.speed()*0.28)
	p.dash=0.0
	if rng.randf()<steal_chance(i):
		if i<3:
			stats.steals += 1
		p.steals+=1
		msg(roster[i].nick+"  抄截！" if online else ("抄截成功！" if i<3 else "被抄截了"))
		secure(i)
	elif human(i):
		if not online: msg("抄截落空",0.47)

func defense_target(i):
	var idx=receiver if phase==Phase.PASS else owner
	if idx==i: return RIM
	return actors[idx].pos

func recovery(i,key):
	var p=actors[i]
	if key=="dash" and i==owner and chain.can_escape(self): return 0.0
	if key=="dash": return p.hand if defending(i) else p.rest
	if key=="skill" and defending(i): return p.rest
	return 0.0

func action(key, down = true):
	control(active,key,down)

# Only the most recent intent survives. Never reinterpret a shot as a block.
func queue_action(i,key,catching=false):
	var p=actors[i]
	p.pending=key
	p.context=i if catching else owner
	p.queued_direction=direction_of(i)
	p.expires=tick+BUFFER_TICKS+(ceili((duration-elapsed)*60) if catching else 0)
	p.tapped=false
	if catching: catch_press=key=="shot"

func consume(i):
	var p=actors[i]
	if p.pending=="": return
	if tick>p.expires or phase!=Phase.LIVE or owner!=p.context:
		p.pending=""
		return
	if p.jump>0 or p.freeze>0: return
	if recovery(i,p.pending)>0: return
	if p.pending=="skill" and not defending(i) and (p.cd if online else cooldown)>0: return
	var key=p.pending
	var tapped=p.tapped
	var old=direction_of(i)
	p.pending=""
	if online: p.intent=p.queued_direction
	else: aim=p.queued_direction
	control(i,key)
	if tapped and key=="shot": control(i,key,false)
	if online: p.intent=old
	else: aim=old

# Scope landing inputs to the current board. A dive cannot turn into
# a steal or a drive if possession changes before the player lands.
func floor_delay(p):
	var ready=maxf(p.jump,p.freeze)
	if p.landing_lock:
		# At 60 Hz the first frame below 80 ms begins a six-tick brace.
		ready=maxf(ready,(maxi(1,floori((p.jump-0.08)*60)+1)+6)/60.0)
	return maxf(ready,maxf(p.rest,p.dash) if block_by>=0 and drill<0 else 0.0)

func consume_board(i):
	var p=actors[i]
	if p.board_key=="": return
	if tick>p.board_until:
		p.board_key=""
		return
	if floor_delay(p)>0: return
	var key=p.board_key
	p.board_key=""
	control(i,key)
	if p.board_released: p.putback=false

func control(i,key,down=true):
	var p=actors[i]
	var stick=direction_of(i)
	var defense=defending(i)
	if not down:
		if key=="skill" and (p.plant>0 or screening(i)): drop_pick(i)
		if key=="pass" and not screening(i):
			if online: p.guard=false
			else: guarding=false
		if key=="shot":
			p.putback=false
			if p.board_key=="shot": p.board_released=true
		if key=="shot" and p.pending=="shot": p.tapped=true
		if key=="shot" and owner==i and at_rim() and (counter or gather_frame()>=TAKEOFF): return
		if key=="shot" and owner==i and charge>=FAKE and phase==Phase.LIVE:
			release_jump()
			return
		if key=="shot" and owner==i and charge>=0 and charge<FAKE and phase==Phase.LIVE:
			chain.pump(self,p)
		return
	if phase in [Phase.FINAL,Phase.RESET]:
		return
	if drill>=0 and drill!=6 and phase==Phase.LIVE and team==0 and key=="pass": return
	if phase==Phase.BOARD:
		var loose=block_by>=0 and drill<0
		if loose and key!="dash": return
		if key==("dash" if loose else "shot") and not p.rebounding and not p.diving:
			var wait=floor_delay(p)
			if wait>0 and wait<=BUFFER_TICKS/60.0:
				p.board_key=key
				p.board_until=tick+BUFFER_TICKS
				p.board_released=false
				return
	if key=="pass" and (defense or phase in [Phase.SHOT,Phase.BOARD]):
		if online: p.guard=true
		else: guarding=true
		return
	if phase==Phase.PASS and receiver==i:
		queue_action(i,key,true)
		return
	if phase==Phase.PASS and not ((key=="dash" and not defense) or (key=="skill" and defense)):
		return
	if phase==Phase.SHOT and key!="shot": return
	if phase==Phase.LIVE and owner==i and charge>=0:
		if at_rim():
			if gather_frame()<FIRST_BEAT:
				if key=="pass":
					give(target())
				elif key=="dash" or (key=="shot" and gather_frame()>=TAKEOFF):
					counter=true
			return
		if key=="pass" and charge<=0.32:
			give(target())
		elif key=="dash" and charge<FAKE and (p.rest<=0 or chain.counter_ready):
			control(i,"shot",false)
			sprint(i,stick)
		return
	if phase==Phase.LIVE and not defense and owner!=i:
		if key=="skill":
			if p.jump<=0 and p.freeze<=0 and p.dash<=0:
				p.plant=1
				p.pending=""
			return
		if key=="dash": drop_pick(i)
	if phase==Phase.LIVE and owner==i and key=="dash" and charge<0 and p.jump<=0 and p.freeze<=0 and chain.can_retreat(self,p):
		# The player may finish any drive with one retreat, including after a cut.
		Feet.retreat(p,RIM)
		stop_window=0.39
		msg("後撤步",0.45)
		return
	if phase==Phase.LIVE:
		p.pending=""
		var delay=maxf(p.jump,p.freeze)
		delay=maxf(delay,recovery(i,key))
		if not defense and owner==i and key=="skill": delay=maxf(delay,p.cd if online else cooldown)
		if delay>0 and delay<=BUFFER_TICKS/60.0:
			queue_action(i,key)
			return
	if p.jump>0 or p.freeze>0:
		return
	if phase==Phase.BOARD:
		p.board_key=""
		if key=="dash" and block_by>=0 and drill<0 and p.rest<=0 and p.dash<=0:
			dive(p)
			return
		if key=="shot" and not (drill<0 and block_by>=0):
			p.jump=0.64
			p.rebounding=true
			p.putback=not defense and drill<0
			if (p.credit if online else box_credit)>0:
				moves.box+=1
				msg("卡位起跳",0.37)
			p.pos=p.pos.move_toward(landing,0.32)
		return
	if defense:
		if key=="shot" and phase in [Phase.LIVE,Phase.SHOT]:
			begin_block(i)
		if key=="dash" and phase==Phase.LIVE and p.hand<=0:
			steal(i)
		if key=="skill" and p.rest<=0:
			sprint(i,stick)
		return
	if phase not in [Phase.LIVE,Phase.PASS]: return
	if owner!=i or phase==Phase.PASS:
		if phase==Phase.PASS or charge>=0:
			if key=="dash" and p.rest<=0: sprint(i,stick)
			return
		if online and key=="pass":
			p.called=1.05
			if not human(owner) and call_lock<=0 and wind<=0 and possession>0.65:
				give(i)
				call_lock=0.8
			return
		if key=="pass" and call_lock<=0 and wind<=0 and possession>0.6:
			give(0)
			call_lock=0.75
			msg("要球！",0.36)
		if key=="dash" and p.rest<=0:
			sprint(i,stick)
		return
	match key:
		"pass":
			give(target())
			call_lock=0.65
		"shot":
			drifting=stick.length()>0.6 and p.velocity.length()>2.8 and p.dash<=0 and stop_window<=0
			pull_up=not drifting and (stop_window>0 or p.dash>0 or (stick.length()<0.16 and p.velocity.length()>3.0))
			gather(i)
		"dash":
			if p.rest<=0 or chain.can_escape(self):
				sprint(i,stick)
		"skill":
			if (p.cd if online else cooldown)>0:
				return
			var s = roster[i].skill if online else profile.skill
			var d = p.pos.distance_to(RIM)
			if s==1 and d<=ARC:
				if not online: msg("退到三分線外")
				return
			if s==2 and d>(2.9 if p.talents[0]==1 else 2.6):
				if not online: msg("再靠近籃框")
				return
			if s==0:
				sprint(i,stick,true)
			else:
				shoot(0.72,s)
			if online:
				p.cd=Growth.cooldown(roster[i].rank,p.talents)
				p.used_skill=true
			else:
				cooldown = Growth.cooldown(profile.mastery[s],p.talents)
				used = true
			msg(profile.SKILLS[s],0.65)

func wind_up(seconds=0.46):
	origin=ball_position()-ball_at(actors[owner].pos,0)
	wind=seconds

func think(dt):
	if wind>0:
		wind -= dt
		if wind<=0:
			shoot(0.72)
		return
	ai_wait -= dt
	if ai_wait>0 and possession>1.5:
		return
	if drill<0:
		tactics.decide(self)
		return
	if drill==8:
		var p=actors[owner]
		var to_rim=p.pos.direction_to(RIM)
		var defender=actors[0]
		if p.pos.distance_to(RIM)<=RIM_RANGE and p.jump<=0:
			bot_finish()
		elif p.rest<=0 and possession>2.5 and (gap(owner)<1.85 or rng.randf()<0.43):
			var side=Vector2(-to_rim.y,to_rim.x)
			if side.dot(defender.pos-p.pos)>0: side=-side
			sprint(owner,side+to_rim*0.32)
			handle_ball(p,p.burst)
			ai_wait=0.60
		elif gap(owner)<1.68 and defender.jump<=0 and possession>2.2 and rng.randf()<0.36:
			origin=ball_position()-ball_at(p.pos,0)
			fake_time=Feet.COUNTER_WINDOW
			ai_wait=0.39
		else:
			wind_up(0.40)
		return
	var to = target()
	if to>=0 and possession>3 and passes<2 and (gap(to)>gap(owner)+0.6 or rng.randf()<0.36):
		give(to)
	elif possession>3 and actors[owner].rest<=0 and actors[owner].pos.distance_to(RIM)>3.5 and rng.randf()<0.46:
		sprint(owner,Vector2.ZERO)
		ai_wait = 0.74
	elif actors[owner].pos.distance_to(RIM)<=RIM_RANGE and actors[owner].jump<=0:
		bot_finish()
	else:
		wind_up()
		msg(roster[owner].nick+" 準備投籃" if online else ("準備投籃" if team else "隊友出手"),0.24)

func dive(p):
	var toward=p.pos.direction_to(landing)
	if toward.length_squared()>0 and p.pos.distance_to(landing)<=3.55:
		Feet.start_burst(p,toward,toward,0.175)
		p.rest=0.75
		p.hand=0.47
		p.diving=true

func walk(i,dt):
	var p = actors[i]
	var speed = p.speed()
	var prior=p.velocity
	p.velocity = Vector2.ZERO
	for k in ["dash","freeze","rest","jump","hand","lean","cd","credit","called"]:
		p.set(k,maxf(0,p.get(k)-dt))
	if p.jump<=0: p.rebounding=false
	if p.diving and p.hand<=0: p.diving=false
	if p.landing_lock and p.jump<0.08:
		p.landing_lock=false
		p.freeze=maxf(p.freeze,0.085)
	if not p.enabled or p.jump>0.08 or p.freeze>0:
		p.recover=0.0
		p.stumble=false
		return
	if i==owner and phase==Phase.LIVE and charge>=0:
		chain.move(self,p,prior,dt)
		return
	if p.plant>0:
		if phase!=Phase.LIVE or i==owner or defending(i):
			drop_pick(i)
		else:
			p.plant=mini(p.plant+1,7)
			if p.plant>=7:
				if online: p.guard=true
				else: guarding=true
			return
	if phase==Phase.BOARD and block_by>=0 and drill<0:
		if not human(i) and p.rest<=0 and (elapsed>=0.19 or origin.y<0.25) and p.pos.distance_to(landing)>1.12:
			dive(p)
		if p.diving and p.dash>0:
			p.velocity=(landing-p.pos).limit_length(9.8*dt)/dt
			p.pos+=p.velocity*dt
			p.stride+=p.velocity.length()*dt*3.7
			return
	if human(i):
		var intent=direction_of(i)
		var live_ball=i==owner and phase==Phase.LIVE and charge<0
		var defense=defending(i) and phase in [Phase.LIVE,Phase.PASS]
		var target_pos=defense_target(i) if defense else RIM
		var stance=defense and guarding_at(i)
		if p.dash>0:
			var crossed=Feet.steer(p,intent,live_ball,defense,target_pos,dt)
			if crossed:
				change_hand(-hand_side,true)
				moves.cross+=1
				msg("變向換手",0.32)
			if p.dash<=0: prior=prior.limit_length(speed)
		if live_ball and p.dash>0 and not p.stepback: chain.last_drive=tick
		if live_ball and intent.length()<0.18 and prior.length()>3.0:
			stop_window=Feet.BRAKE_WINDOW
		if live_ball and p.dash<=0 and fake_time<=0: handle_ball(p,intent)
		if p.dash>0:
			p.velocity=Feet.burst_velocity(p,speed,defense)
		else:
			p.velocity=Feet.ground(prior,intent,speed,p.pos,stance,target_pos,p.hand,dt)
	elif p.dash>0:
		if drill==8 and i==owner and phase==Phase.LIVE:
			# Read a real step, never the defender's input. Attack the far
			# shoulder only if the marker followed the first move.
			var intent=p.burst
			if not p.cut_used and p.cut_time>=0.078:
				var forward=p.pos.direction_to(RIM)
				var side=Feet.lateral_axis(p.pos,RIM)
				if side.dot(p.burst)<0: side=-side
				var chasing=actors[0].load_velocity.dot(side)>1.6
				intent=(forward+side*(-1.12 if chasing else 0.86)).normalized()
			if Feet.steer(p,intent,true,false,RIM,dt):
				change_hand(-hand_side,true)
			p.velocity=Feet.burst_velocity(p,speed,false)
		else:
			p.velocity=p.burst*10.7
	else:
		var dest = p.pos
		var attack = (i<3)==(team==0)
		if drill in [2,7] and phase==Phase.LIVE:
			dest=p.pos
		elif phase==Phase.BOARD:
			dest = landing
			if drill<0 and block_by>=0 and origin.y>0.25 and elapsed<0.12: dest=p.pos
			if drill<0 and block_by<0 and duration-elapsed<=0.29 and p.pos.distance_to(landing)<1.07 and p.jump<=0 and not p.rebounding:
				p.jump=0.64
				p.rebounding=true
				return
		elif phase==Phase.SHOT:
			dest = Vector2((i%3-1)*1.75,2.35 if attack else 3.05)
		elif drill<0:
			dest=tactics.spots[i]
			if attack:
				if owner==i: speed*=0.48 if tactics.pick>=0 else 0.78
			else:
				var threat=receiver if phase==Phase.PASS else owner
				var on_ball=tactics.marks[i]==threat
				speed*=1.14 if on_ball else 0.92
				if on_ball and phase==Phase.LIVE:
					tactics.contest(self,i)
					if p.jump>0 or not defending(i): return
		elif attack:
			if owner==i:
				if wind<=0 and fake_time<=0 and phase==Phase.LIVE:
					dest = Vector2(p.pos.x*0.4+sin(age*1.7)*1.3,2.0)
					speed *= 0.36 if p.role==1 else 0.62
			elif not (phase==Phase.PASS and receiver==i):
				dest = OFFENSE[i%3]+Vector2(sin(age*1.8+i),cos(age*1.25+i))*1.2
				if i%3==2 and sin(age*1.32)>0.28 and actors[owner].pos.x<2.6:
					dest = Vector2(1.4,2.2)
				if dest.distance_to(actors[owner].pos)<2.4:
					dest = Vector2(-actors[owner].pos.x,5.8)
		else:
			var mark = team*3+i%3
			var opponent = actors[mark].start_pos
			dest = opponent.move_toward(RIM,1.29 if mark==owner else 2.25)
			if mark==owner and phase==Phase.LIVE and charge<0 and drill not in [2,7]:
				var side=Feet.lateral_axis(opponent,RIM)
				dest+=side*clampf(actors[mark].load_velocity.dot(side)*0.078,-0.59,0.59)
			speed *= 0.92 if mark==owner else 0.66
			if phase==Phase.LIVE and mark==owner and p.pos.distance_to(opponent)<1.47 and p.rest<=0:
				if at_rim():
					if gather_frame()==cpu_read and p.jump<=0: begin_block(i)
				elif ((wind>0 and wind<0.19) or (charge>0.18 and human(owner))) and rng.randf()<dt*2.3:
					begin_block(i)
				elif (drill<0 or drill==8) and charge<0 and fake_time<=0 and wind<=0 and rng.randf()<dt*0.41:
					steal(i)
		p.velocity = ((dest-p.pos)/dt).limit_length(speed*0.86)
		if not attack and phase==Phase.LIVE and drill not in [2,7]:
			p.velocity=prior.move_toward(p.velocity,dt*speed*18)
	if p.recover>0:
		p.velocity=Balance.recover_step(p,p.velocity,guarding_at(i),dt)
	p.pos += p.velocity*dt
	p.stride += p.velocity.length()*dt*3.7

func move_all(dt):
	var starting_team=team
	for p in actors: Balance.sample(p,dt)
	if drill<0: tactics.plan(self)
	for i in 6:
		walk(i,dt)
		if team!=starting_team or phase==Phase.RESET:
			return
	if online:
		for j in 6:
			actors[j].box=-1
			if phase in [Phase.BOARD,Phase.SHOT]:
				Feet.set_screen(self,j)
	elif phase in [Phase.BOARD,Phase.SHOT]:
		Feet.set_screen(self)
	else:
		box_target=-1
	if phase==Phase.LIVE: Balance.read_cut(self)
	Feet.separate(self)
	if phase==Phase.LIVE:
		Balance.check_lane(self)
		var carrier=actors[owner]
		if not human(owner) and charge<0 and fake_time<=0 and wind<=0 and carrier.velocity.length()>1.6:
			handle_ball(carrier,carrier.velocity.normalized())
		rhythm.advance(self,dt)

func resolve():
	match phase:
		Phase.PASS:
			rhythm.reset(pass_target()-ball_at(actors[receiver].pos,0))
			owner = receiver
			chain.clear()
			actors[owner].lean=0.0
			hand_side=1.0 if actors[owner].pos.x>=0 else -1.0
			assist_until=tick+180
			ai_wait = rng.randf_range(0.22,0.45) if drill<0 else rng.randf_range(1.0,1.95)
			phase = Phase.LIVE
			catch_press=false
			if human(owner):
				catch_window=0.48
				consume(owner)
				if charge>=0: drifting=false
		Phase.SHOT:
			if drill==FREE:
				last_shot_hit=good
				if good:
					stats.hits+=1
					scores[0]+=pts
				origin=ball_position()
				transition(Phase.RESET,clampf(0.35+release_pos.distance_to(RIM)*0.048,0.48,0.82))
				return
			if good:
				scores[team] += pts
				actors[owner].points+=pts
				if assister>=0 and assister!=owner and tick<=assist_until:
					actors[assister].assists+=1
				last_shot_hit = true
				if team==0:
					stats.hits += 1
				msg(("海風" if team==0 else "赤焰")+"  +"+str(pts)+("  三分！" if pts==3 else ("  灌籃！" if dunk else "  命中！")),1.1)
				if not check_end():
					exchange(1-team)
			elif not check_end():
				loose_tips=0
				origin = ball_position()
				transition(Phase.BOARD,0.69)
		Phase.BOARD:
			var best = INF
			var winner=-1
			var best_side=[INF,INF]
			var best_player=[-1,-1]
			for j in 6:
				if not actors[j].enabled: continue
				var val = Feet.rebound_cost(self,j)
				var side=0 if j<3 else 1
				if val<best_side[side]:
					best_side[side]=val
					best_player[side]=j
				if val<best:
					best = val
					winner = j
			if drill<0 and block_by>=0 and best>0.86:
				# A ball on the floor remains live. No pickup from across the court.
				if tick>=loose_until:
					msg("地板球無人撿回，交換球權")
					exchange(1-team)
				else:
					origin=ball_at(landing,0.18)
					transition(Phase.BOARD,0.05)
				return
			if drill<0 and block_by<0 and loose_tips==0 and absf(best_side[0]-best_side[1])<0.17 and best<0.75:
				var one=actors[best_player[0]]
				var two=actors[best_player[1]]
				if one.rebounding and two.rebounding:
					loose_tips=1
					origin=ball_at(landing,2.28)
					var push=one.pos.direction_to(two.pos).orthogonal()
					landing=(landing+push*1.48).clamp(Feet.COURT_MIN,Feet.COURT_MAX)
					transition(Phase.BOARD,0.43)
					msg("點板！再搶一次",0.42)
					return
			owner=winner
			guarding=false
			box_target=-1
			resolved_boards+=1
			assister=-1
			var floor_ball=block_by>=0 and drill<0
			if not floor_ball: actors[owner].rebounds+=1
			if online:
				for p in actors:
					p.guard=false
					p.box=-1
					p.credit=0
			if owner==0 and not floor_ball: personal_boards+=1
			if owner<3 and not floor_ball:
				stats.boards += 1
			var held=actors[owner].putback and actors[owner].rebounding
			var second=team==(0 if owner<3 else 1) and block_by<0 and drill<0
			var label="海風" if owner<3 else "赤焰"
			msg(label+("撿到地板球" if block_by>=0 and drill<0 else ("進攻籃板" if second else "籃板")))
			secure(owner)
			if second and actors[owner].pos.distance_to(RIM)<RIM_RANGE:
				ai_wait=0.22
				catch_window=0.42
				if held and human(owner):
					control(owner,"shot")
					msg("進攻籃板・補籃",0.38)

# Exactly one physics step. All animation and input frames share this clock.
func step(dt,direction):
	if phase==Phase.FINAL or dt<=0:
		return
	tick+=1
	aim = direction.limit_length(1.0)
	ttl = maxf(0,ttl-dt)
	cooldown = maxf(0,cooldown-dt)
	if phase==Phase.RESET:
		elapsed += dt
		if drill==FREE:
			walk(0,dt)
			Feet.separate(self)
			if elapsed>=duration:
				rhythm.reset(ball_position()-ball_at(actors[0].pos,0))
				chain.clear()
				last_shot_hit=false
				phase=Phase.LIVE
			return
		if elapsed>=duration:
			setup(next_team)
		return
	age += dt
	if phase==Phase.LIVE and not at_rim() and charge>=FAKE and ((not overtime and clock<=dt) or possession<=dt):
		release_jump()
	if drill!=FREE: clock = maxf(0,clock-dt)
	if clock<=0 and not overtime and phase!=Phase.SHOT and check_end():
		return
	if phase in [Phase.LIVE,Phase.PASS]:
		if drill!=FREE: possession = maxf(0,possession-dt)
		if possession<=0:
			msg("進攻超時・交換球權")
			exchange(1-team)
			return
	stop_window=maxf(0,stop_window-dt)
	if stop_window<=0 and actors[owner].dash<=0: actors[owner].stepback=false
	catch_window=maxf(0,catch_window-dt)
	box_credit=maxf(0,box_credit-dt)
	call_lock=maxf(0,call_lock-dt)
	fake_time=maxf(0,fake_time-dt*(2.0 if actors[owner].dash>0 else 1.0))
	if actors[owner].rest<=0: chain.counter_ready=true
	if charge>=0:
		var was = charge
		charge = snappedf(charge+dt,0.000000001)
		if at_rim():
			advance_finish()
		else:
			if was<FAKE and charge>=FAKE:
				actors[owner].jump=0.65
				actors[owner].dash=0
			if charge>=RELEASE or (catch_window>0 and charge>=PURE):
				release_jump()
	if phase==Phase.LIVE and not human(owner) and charge<0:
		if drill==8 and fake_time>0 and actors[0].jump>0 and actors[owner].dash<=0:
			var runner=actors[owner]
			var fwd=runner.pos.direction_to(RIM)
			var side=Feet.lateral_axis(runner.pos,RIM)
			if side.dot(actors[0].pos-runner.pos)>0: side=-side
			sprint(owner,fwd+side*0.92)
			handle_ball(runner,runner.burst)
			ai_wait=0.45
		elif drill==7:
			ai_wait-=dt
			if ai_wait<=0:
				gather(owner)
				counter=rng.randf()<0.5
		elif drill==2:
			ai_wait-=dt
			if ai_wait<=0 and wind<=0:
				wind_up()
				msg("出手準備",0.42)
			if wind>0:
				wind-=dt
				if wind<=0: shoot(0.72)
		else:
			think(dt)
	if charge>=0 or fake_time>0: chain.observe(self)
	move_all(dt)
	if phase==Phase.LIVE:
		for i in 6:
			if actors[i].pending!="": consume(i)
	elif phase==Phase.BOARD:
		for i in 6: consume_board(i)
	if phase==Phase.SHOT:
		elapsed=(tick-release_tick)/60.0
		check_blocks()
		if phase==Phase.SHOT and elapsed>=duration:
			resolve()
		return
	if phase in [Phase.PASS,Phase.BOARD]:
		elapsed += dt
		if elapsed>=duration:
			resolve()
