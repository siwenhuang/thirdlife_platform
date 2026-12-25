extends RefCounted

# Seconds and metres. The same rules run in drills and full matches.
const BRAKE_WINDOW = 0.24
const COUNTER_WINDOW = 0.36
const BODY_RADIUS = 0.93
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
	p.dash=0.155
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
	var peak=10.9 if defense else 11.4
	var power=smoothstep(0.0,0.085,p.dash)
	var plant=1.0 if p.stepback else lerpf(0.78,1.0,smoothstep(0.0,0.048,p.cut_time-p.last_cut))
	return p.burst*lerpf(speed,peak,power)*plant

# Lateral slides are faster than backpedalling. No magnetic movement when
# the stick is released, and the assist cannot oppose a player's direction.
static func ground(prior,stick,speed,pos,stance,target,swipe,dt):
	var desired=stick*speed
	if stance and not stick.is_zero_approx():
		var facing=pos.direction_to(target)
		var inward=stick.dot(facing)
		var across=stick-facing*inward
		desired=(across*0.98+facing*inward*(0.90 if inward>0 else 0.82))*speed
		if inward>0 and pos.distance_to(target)<1.08:
			desired-=facing*desired.dot(facing)*0.85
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
	var bonus=0.0
	if p.rebounding and p.jump>0:
		# Reach peaks near the apex. A jump taken at the rim can be too early.
		bonus=1.08*sin(PI*clampf(p.jump/0.64,0,1))
	if (p.credit>0 if g.online else (i==0 and g.box_credit>0)) and d<2.15:
		bonus+=0.40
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
				var bump=false
				if i<3 and j>=3 and g.phase==g.Phase.LIVE:
					var driver=a if i==g.owner else (b if j==g.owner else null)
					if driver:
						var other=b if driver==a else a
						var normal=-line if driver==a else line
						var square=driver.burst.dot(normal)>0.93
						if driver.dash>0 and other.freeze<=0 and other.jump<=0 and square:
							driver.dash=0.0
							driver.freeze=0.0
							driver.velocity=driver.velocity.slide(normal)
							share=0.95 if driver==a else 0.05
							bump=true
							if not g.online and i==0:
								g.moves.contact+=1
								g.msg("防守擋下突破" if driver==a else "正面擋下！",0.5)
				if not bump and not box:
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
						runner.velocity=runner.velocity.slide(normal)
						if runner.dash>0: runner.dash=0.0
				# A planted defender holds the line. Preserve tangent velocity so
				# either player can immediately peel away from contact.
				if not pick and not box and i<3 and j>=3 and g.phase==g.Phase.LIVE:
					var mark=j if i==g.owner else (i if j==g.owner else -1)
					if mark>=0 and g.guarding_at(mark) and g.actors[mark].jump<=0:
						var attacker=g.actors[g.owner]
						var normal=line if i==g.owner else -line
						if attacker.velocity.dot(normal)<0:
							attacker.velocity=attacker.velocity.slide(normal)
							share=0.94 if i==g.owner else 0.06
				var offset=line*(space-dist)
				a.pos+=offset*share
				b.pos-=offset*(1.0-share)
			var limited=a.pos.clamp(COURT_MIN,COURT_MAX)
			if limited.x!=a.pos.x: a.velocity.x=0
			if limited.y!=a.pos.y: a.velocity.y=0
			a.pos=limited
