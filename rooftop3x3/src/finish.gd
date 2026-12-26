extends RefCounted

# Live origin is the ball's offset at the start of the gather. It travels
# with the hips and is already part of the LAN and web keyframes. In flight
# origin goes back to world space.
const PLANT=6
const PUMP_PEAK=0.095
const PUMP_DOWN=0.29
const RETREAT_WINDOW=4
var shot_start=-1000
var reacted=-1
var fooled=-1
var counter_ready=true
var escape=false
var last_drive=-1000
var rim_run=false
var step_shot=false
var linked=false

func clear():
	shot_start=-1000
	reacted=-1
	fooled=-1
	counter_ready=true
	escape=false
	last_drive=-1000
	rim_run=false
	step_shot=false
	linked=false

func retreating(g,p):
	return p.stepback and (p.dash>0 or g.stop_window>0)

func can_retreat(g,p):
	return not p.stepback and p.contact_load<=0 and (p.dash>0 or g.tick-last_drive<=RETREAT_WINDOW)

func start(g,p):
	g.origin=g.ball_position()-g.ball_at(p.pos,0)
	shot_start=g.tick
	reacted=-1
	fooled=-1
	escape=false
	step_shot=retreating(g,p)
	linked=p.dash>0 or g.tick-last_drive<=10 or step_shot
	rim_run=running_in(g,p)
	var inside=in_range(g,p)
	if not step_shot: p.dash=0.0
	last_drive=-1000
	return inside

func running_in(g,p):
	return not retreating(g,p) and (p.dash>0 or g.tick-last_drive<=RETREAT_WINDOW) and p.velocity.dot(p.pos.direction_to(g.RIM))>3.1

func in_range(g,p):
	if g.charge>=0: return g.at_rim()
	var run=running_in(g,p)
	var reach=g.RIM_RANGE+(minf(0.48,p.velocity.length()*0.044) if run else 0.0)
	return not retreating(g,p) and p.pos.distance_to(g.RIM)<=reach

# Grounded braking continues through real collision resolution. Never put
# speed back after a defender or the baseline stopped the gather.
static func plant(previous,frame,inside,forward):
	if frame>PLANT and not inside: return Vector2.ZERO
	if inside:
		var run=maxf(0,previous.dot(forward))
		var push=forward*minf(run,4.3)
		return previous.lerp(push,0.31).limit_length(6.6)
	return previous*maxf(0.0,(PLANT-frame)/float(PLANT-frame+1))

func move(g,p,previous,dt):
	var f=g.gather_frame()
	if step_shot and p.dash>0:
		p.velocity=g.Feet.burst_velocity(p,p.speed(),false)
	else:
		p.velocity=plant(previous,f,g.at_rim(),p.pos.direction_to(g.RIM))
		if g.at_rim():
			p.velocity=p.velocity.limit_length(maxf(0,p.pos.distance_to(g.RIM)-1.05)/dt)
	p.pos+=p.velocity*dt
	p.stride+=p.velocity.length()*dt*3.7

static func lift(g):
	if g.charge>=0:
		return smoothstep(0.0,0.175,g.charge)
	if g.fake_time>0:
		var t=g.Feet.COUNTER_WINDOW-g.fake_time
		return (0.62+0.38*smoothstep(0.0,PUMP_PEAK,t))*(1.0-smoothstep(PUMP_PEAK,PUMP_DOWN,t))
	return 0.0

static func ball(g,p):
	var base=g.ball_at(p.pos,0)
	var forward=p.pos.direction_to(g.RIM)
	var off=g.Feet.lateral_axis(p.pos,g.RIM)*g.hand_side
	var target=g.ball_at(p.pos+forward*0.26+off*0.14,1.3+0.75*lift(g))
	if g.charge>=0:
		target.y+=0.92*sin(PI*clampf(p.jump/0.64,0,1))
		return (base+g.origin).lerp(target,smoothstep(0.0,0.115,g.charge))
	var t=g.Feet.COUNTER_WINDOW-g.fake_time
	var raised=(base+g.origin).lerp(target,smoothstep(0.0,PUMP_PEAK,t))
	var bounce=g.dribble_position(g.dribble_phase(),g.dribble_hand())
	return raised.lerp(bounce,smoothstep(PUMP_PEAK,PUMP_DOWN,t))

func pump(g,p):
	g.origin=g.ball_position()-g.ball_at(p.pos,0)
	g.charge=-1.0
	g.fake_time=g.Feet.COUNTER_WINDOW
	g.pull_up=false
	g.drifting=false
	p.dash=0.0
	p.stepback=false
	escape=counter_ready and p.rest>0
	g.msg("假投",0.32)
	observe(g)

func can_escape(g):
	return escape and g.fake_time>0

# React to a visible rise. A bot cannot inspect the release button. Guards
# who bit recently wait for takeoff, and human defenders always choose.
func observe(g):
	if not g.human(g.owner) or g.phase!=g.Phase.LIVE: return
	var fake=g.fake_time>0
	if not fake and g.charge<0: return
	var age=g.tick-shot_start
	if age<0 or age>24: return
	var a=g.actors[g.owner]
	var j=g.nearest(a.pos,1-g.team)
	if j<0: return
	var d=g.actors[j]
	var gap=a.pos.distance_to(d.pos)
	if fake and d.jump>0 and d.block_tick>=shot_start-2 and gap<2.45 and fooled<0 and g.Contest.lane(a.pos,d.pos,g.RIM)>0:
		record_bite(g,j)
		return
	if reacted>=0 or g.human(j) or d.jump>0 or d.freeze>0 or d.recover>0 or d.hand>0.66: return
	if gap>2.08 or g.Contest.lane(a.pos,d.pos,g.RIM)<0.20: return
	var closing=d.velocity.dot(d.pos.direction_to(a.pos))
	var rush=closing>1.65 or d.dash>0
	var aggressive=g.drill==1 or rush or gap<1.42 or (gap<1.58 and (a.rest>0 or d.role>=3))
	var reaction=6 if rush or g.drill==1 else 10
	if g.drill<0 and (rush or g.tactics.heat[g.owner]>0):
		# A closing defender can bite, but does not jump on every pump.
		if age==reaction:
			if g.rng.randf()>0.39-0.10*g.tactics.heat[g.owner]:
				reacted=j
				return
	if d.read_again>g.tick or g.guarding_at(j): aggressive=false
	if not aggressive or age<reaction or age>reaction+3: return
	# A tap completes the same ball lift as the first stage of a real shot.
	if g.ball_position().y<1.49: return
	reacted=j
	g.begin_block(j)
	if fake:
		record_bite(g,j)

func record_bite(g,j):
	fooled=j
	g.moves.bait+=1
	g.actors[j].read_again=g.tick+180
	g.msg("騙起防守！",0.54)

# Bits only describe presentation and the available follow-up. Authoritative
# input validation, timers and defensive decisions stay on the host.
func pack(g):
	var p=g.actors[g.owner]
	return int(p.stepback)+2*int(step_shot)+4*int(g.power_takeoff)+8*int(can_escape(g))+16*int(can_retreat(g,p))+32*int(counter_ready)

func apply(g,bits):
	if not bits is int or bits<0 or bits>63: return
	g.actors[g.owner].stepback=(bits&1)!=0
	step_shot=(bits&2)!=0
	g.power_takeoff=(bits&4)!=0
	escape=(bits&8)!=0
	last_drive=g.tick if (bits&16)!=0 else -1000
	counter_ready=(bits&32)!=0

# Signed ticks relative to the first block cue. A dunk still has the ball
# between both hands during the block window. A layup leaves on tick zero.
const STRIKE=12
const CLEAR=16
const LAND=33

static func rim_gather(power,f,hand):
	# Local +Z faces the hoop. Local -X is the player's right hand.
	var load=smoothstep(-22.0,-13.0,f)
	var rise=smoothstep(-13.0,1.0,f)
	var start=Vector3(-hand*0.16*(1-load),1.08+0.55*load,0.50)
	var target=Vector3(0,2.86,0.50) if power else Vector3(-hand*0.36,2.65,0.30)
	return start.lerp(target,rise)

static func rim_flight(power,start,goal,f,frames):
	if not power:
		# Release immediately from the fingertips, then drop softly over the rim.
		var t=clampf(f/maxf(1.0,frames),0,1)
		return start.lerp(goal,t)+Vector3.UP*(3.18*t*(1-t))
	# Pull the ball above the cylinder before driving it straight down.
	# Finish the blockable part before committing to a make or miss.
	var point=start.lerp(goal,smoothstep(5.0,13.0,f))
	point.y=lerpf(start.y,3.51,smoothstep(0.0,10.0,f))
	if f<=0: return start
	if f>10: point.y-=0.46*pow((f-10.0)/(CLEAR-10.0),2)
	return point

static func rim_height(power,f,scale_y):
	var dip=sin(PI*clampf((f+22.0)/9.0,0,1))
	if power:
		var peak=3.51-1.65*scale_y
		return peak*smoothstep(-13.0,9.0,f)*(1.0-smoothstep(13.0,LAND,f))-0.145*dip
	return (2.65-1.68*scale_y)*smoothstep(-13.0,4.0,f)*(1.0-smoothstep(4.0,27.0,f))-0.087*dip

static func rim_travel(power,f,distance):
	if power:
		# Stay clear of the net even on a takeoff directly under the basket.
		var gather=minf(0,distance-1.12)*smoothstep(-13,0,f)
		return lerpf(gather,distance-0.56,smoothstep(5.0,13.0,f))*(1.0-smoothstep(16.0,LAND,f))
	return minf(0.34,maxf(0,distance-0.65))*smoothstep(0.0,10.0,f)*(1.0-smoothstep(11.0,27.0,f))
