extends RefCounted

# Seconds and metres. The same rules run in drills and full matches.
const BRAKE_WINDOW = 0.24
const COUNTER_WINDOW = 0.36
const Link=preload("res://src/growth.gd").Link
const Balance=preload("res://src/balance.gd")
const BODY_RADIUS = Balance.WIDTH
const HANDOFF = 7.0/60.0
const SWIPE = 0.86
const REACH_TIME = 0.22
const DRIVE = 0.265
const COURT_MIN=Vector2(-7.13,0.45)
const COURT_MAX=Vector2(7.13,10.54)

# Shared by the server, local match and unacknowledged input replay.
static func respond(prior,desired,speed,dt,stance=false):
	var rate=20.0 if stance else 15.0
	if desired.length_squared()<0.01: rate=42.0 if stance else 32.0
	elif prior.dot(desired)<0: rate=48.0 if stance else 39.0
	elif prior.length_squared()>1.0 and prior.normalized().dot(desired.normalized())<0.65:
		rate=31.0 if stance else 25.0
	elif prior.length()>speed: rate=30.0
	return prior.move_toward(desired,speed*rate*dt)

static func start_burst(p,stick,fallback,duration):
	p.cut_time=0.0
	p.cut_used=false
	p.stepback=false
	p.last_cut=-1.0
	p.directed=stick.length()>0.14
	p.burst=stick.normalized() if p.directed else fallback.normalized()
	if p.burst.is_zero_approx(): p.burst=Vector2.UP
	p.dash=duration

static func retreat(p,rim):
	p.stepback=true
	p.cut_used=true
	p.directed=false
	p.burst=rim.direction_to(p.pos)
	if p.burst.is_zero_approx(): p.burst=Vector2.DOWN
	p.dash=0.17
	p.rest=maxf(p.rest,0.90)

# Return true only on a planted crossover. Small corrections steer the
# current drive. Only the first committed change can extend its duration.
static func steer(p,stick,ball,chasing,target,dt):
	p.cut_time+=dt
	if p.stepback: return false
	var amount=stick.length()
	if not p.directed and amount>0.26: p.directed=true
	if p.directed and amount<0.12 and p.cut_time>=0.065:
		p.dash=0.0
		return false
	if chasing and not p.directed:
		if p.pos.distance_to(target)<1.17:
			p.dash=0.0
		else:
			p.burst=p.pos.direction_to(target)
		return false
	if amount<0.18: return false
	var steer_to=stick.normalized()
	var dot=p.burst.dot(steer_to)
	if ball and dot<0.55 and amount>=0.40 and p.cut_time>=0.03 and p.cut_time-p.last_cut>=HANDOFF-0.001:
		p.burst=steer_to
		p.last_cut=p.cut_time
		if not p.cut_used: p.dash=maxf(p.dash,0.166)
		p.cut_used=true
		return true
	# Defer a fresh hard change for one tick so it cannot be mistaken for a
	# soft steering correction. Never lock the stick after a previous cross.
	if ball and dot<0.55 and p.cut_time<0.03: return false
	if dot<0.0:
		p.burst=steer_to
	else:
		p.burst=p.burst.rotated(clampf(p.burst.angle_to(steer_to),-dt*27.0,dt*27.0)).normalized()
	return false

static func burst_velocity(p,speed,defense):
	if p.stepback:
		# Push off, travel, then land with the shooting foot underneath.
		var elapsed=0.17-p.dash
		var push=lerpf(0.44,1.0,smoothstep(0.0,0.048,elapsed))
		return p.burst*11.35*push*smoothstep(0.0,0.073,p.dash)
	var peak=10.9 if defense else 11.4
	var power=smoothstep(0.0,0.085,p.dash)
	var plant=lerpf(0.78,1.0,smoothstep(0.0,0.048,p.cut_time-p.last_cut))
	return p.burst*lerpf(speed,peak,power)*plant

# Lateral slides are faster than backpedalling. No magnetic movement when
# the stick is released, and the assist cannot oppose a player's direction.
static func ground(prior,stick,speed,pos,stance,target,swipe,dt):
	var desired=stick*speed
	if stance and not stick.is_zero_approx():
		var facing=pos.direction_to(target)
		var inward=stick.dot(facing)
		var across=stick-facing*inward
		# Take out only the inward component at shoulder distance.
		# Lateral control stays available even when the chests touch.
		var gap=pos.distance_to(target)
		var close=lerpf(0.10,0.95,smoothstep(BODY_RADIUS,1.38,gap))
		desired=(across*0.99+facing*inward*(close if inward>0 else 0.90))*speed
	if swipe>SWIPE-0.14: desired*=0.58
	return respond(prior,desired,speed,dt,stance)

static func lateral_axis(pos,rim):
	var f=pos.direction_to(rim)
	return Vector2(-f.y,f.x) if not f.is_zero_approx() else Vector2.RIGHT

static func hand_offset(side,lean):
	return side*(1.0-2.0*smoothstep(0.0,HANDOFF,lean))

static func set_screen(g,i=0):
	# Clamp the defender's path only when the player has actually got between
	# the rebound and an opponent. Contact must be maintained on the ground.
	if not g.online: g.box_target=-1
	var p=g.actors[i]
	if not g.guarding_at(i) or p.jump>0 or p.freeze>0 or p.dash>0:
		return
	var mark=g.landing if g.phase==g.Phase.BOARD else g.RIM
	if p.pos.distance_to(mark)>3.7:
		return
	var best=1.78
	for j in (range(3,6) if i<3 else range(0,3)):
		var q=g.actors[j]
		var d=p.pos.distance_to(q.pos)
		if d<best and q.jump<=0 and q.pos.distance_to(mark)>p.pos.distance_to(mark)+0.24:
			best=d
			if g.online: p.box=j
			else: g.box_target=j
	if g.online and p.box>=0:
		p.credit=0.52
	elif not g.online and g.box_target>=0:
		g.box_credit=0.52

static func rebound_cost(g,i):
	var p=g.actors[i]
	var d=p.pos.distance_to(g.landing)
	if g.phase==g.Phase.BOARD and g.block_by>=0 and g.drill<0:
		var reach=0.39 if p.diving and p.hand>0 and d<1.18 else 0.0
		return d-reach+(2.0 if p.jump>0.08 or p.freeze>0 else 0.0)
	var bonus=0.0
	if p.rebounding and p.jump>0:
		# Reach peaks near the apex. A jump taken at the rim can be too early.
		bonus=(1.08+p.links[Link.LEAP])*sin(PI*clampf(p.jump/0.64,0,1))
	if (p.credit>0 if g.online else (i==0 and g.box_credit>0)) and d<2.15:
		bonus+=0.40+p.links[Link.BOX]
		if g.signature(i)==2 and p.talents[1]==2: bonus+=0.15
	return d-p.role*0.078-bonus-0.04*p.stats[5]

static func separate(g):
	# Two passes stop chains of three players from pushing each other through.
	for sweep in 2:
		for i in 6:
			var a=g.actors[i]
			if not a.enabled: continue
			for j in range(i+1,6):
				var b=g.actors[j]
				if not b.enabled: continue
				var delta=a.pos-b.pos
				var dist=delta.length()
				var box_a=g.boxing_at(i)==j
				var box_b=g.boxing_at(j)==i
				var box=box_a or box_b
				var pick=i<3 and j>=3 and (g.screening(i) or g.screening(j)) and a.jump<=0 and b.jump<=0
				var space=1.18 if box else (1.08 if pick else BODY_RADIUS)
				if dist>=space:
					continue
				var line=delta/dist if dist>0.001 else Vector2.RIGHT
				var share=(1.0+0.13*b.role)/(2.0+0.13*(a.role+b.role))
				if box: share=0.06 if box_a else 0.94
				elif a.jump>0 and not a.rebounding: share=0.03
				elif b.jump>0 and not b.rebounding: share=0.97
				var mark=j if i==g.owner else (i if j==g.owner else -1)
				var matchup=not box and not pick and mark>=0 and i<3 and j>=3 and g.phase==g.Phase.LIVE and a.jump<=0 and b.jump<=0 and a.freeze<=0 and b.freeze<=0
				if matchup:
					if i==g.owner:
						share=Balance.collide(g,a,j,-line,share)
					else:
						share=1.0-Balance.collide(g,b,i,line,1.0-share)
				elif not box:
					if a.dash>0 or b.dash>0:
						var runner=a if a.dash>0 else b
						var tangent=runner.burst.slide(line)
						if tangent.length()>0.34 and tangent.length()<0.98 and runner.burst.dot(line)*(1 if runner==a else -1)<0:
							runner.burst=tangent.normalized()
						share=0.62 if runner==a else 0.38
				if pick:
					var anchor=g.screening(i)
					var runner=b if anchor else a
					var normal=-line if anchor else line
					share=0.0 if anchor else 1.0
					if runner.velocity.dot(normal)<0:
						var power=-runner.velocity.dot(normal)/10.9
						Balance.Rhythm.hit(runner,normal,power)
						Balance.Rhythm.hit(a if anchor else b,-normal,power*0.47)
						runner.velocity=runner.velocity.slide(normal)
						if runner.dash>0: runner.dash=0.0
				var offset=line*(space-dist)
				a.pos+=offset*share
				b.pos-=offset*(1.0-share)
			var limited=a.pos.clamp(COURT_MIN,COURT_MAX)
			if limited.x!=a.pos.x: a.velocity.x=0
			if limited.y!=a.pos.y: a.velocity.y=0
			a.pos=limited
