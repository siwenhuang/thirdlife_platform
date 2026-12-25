extends RefCounted

# Seconds and metres. The same rules run in drills and full matches.
const BRAKE_WINDOW = 0.24
const COUNTER_WINDOW = 0.36
const CROSS_OPEN = 0.04
const CROSS_CLOSE = 0.24
const BODY_RADIUS = 0.93

# Four ticks from rest, two to plant, five for a committed reversal.
static func respond(prior,desired,speed,dt):
	var rate=15.0
	if desired.length_squared()<0.01: rate=30.0
	elif prior.dot(desired)<0: rate=38.0
	elif prior.length()>speed: rate=23.0
	return prior.move_toward(desired,speed*rate*dt)

static func read_cut(g, p, _dt):
	if p.cut_used or p.cut_time<CROSS_OPEN or p.cut_time>CROSS_CLOSE or g.direction_of(g.owner).length()<0.52:
		return
	var steer=g.direction_of(g.owner).normalized()
	if steer.dot(p.burst)>0.48:
		return
	p.cut_used=true
	p.burst=steer
	p.dash=maxf(p.dash,0.155)
	p.lean=0.2
	g.moves.cross+=1
	g.msg("變向換手",0.43)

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
							driver.freeze=0.045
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
				var offset=line*(space-dist)
				a.pos+=offset*share
				b.pos-=offset*(1.0-share)
			a.pos=a.pos.clamp(Vector2(-7.13,0.45),Vector2(7.13,10.54))
