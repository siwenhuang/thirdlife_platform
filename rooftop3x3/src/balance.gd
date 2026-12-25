extends RefCounted

# Court-space plant direction. Keep the previous step separate from the
# simulation order so a defender on either team has the same read.
const RECOVERY=0.28
const WIDTH=0.93
const Rhythm=preload("res://src/rhythm.gd")

static func clear(p):
	p.load_velocity=Vector2.ZERO
	p.overrun=Vector2.ZERO
	p.recover=0.0
	p.protect=0.0
	p.beaten=false
	p.contact_load=0.0

static func sample(p,dt):
	p.impact_left=maxf(0,p.impact_left-dt)
	p.start_pos=p.pos
	p.entry_velocity=p.velocity
	p.load_velocity=p.load_velocity.lerp(p.velocity,minf(1,dt*20))
	p.protect=maxf(0,p.protect-dt)
	p.contact_load=maxf(0,p.contact_load-dt)

# Only the part of a stride that would have to reverse is carried forward.
# The other axis remains steerable. Planting with J shortens recovery.
static func recover_step(p,wanted,bracing,dt):
	if p.recover<=0: return wanted
	var axis=p.overrun
	var weight=smoothstep(0.0,RECOVERY,p.recover)
	var along=wanted.dot(axis)
	var carry=maxf(0.0,p.entry_velocity.dot(axis))
	var residual=lerpf(along,carry,sqrt(weight))
	var brake=bracing and wanted.length()<p.speed()*0.42
	p.recover=maxf(0,p.recover-dt*(1.85 if brake else 1.0))
	return (wanted+axis*(maxf(along,residual)-along)).limit_length(maxf(wanted.length(),p.entry_velocity.length()))

# Require a sold first step, a committed defender and a real lateral cut.
# No random roll and no penalty to stationary help on the weak side.
static func read_cut(g):
	var a=g.actors[g.owner]
	if a.stepback or a.dash<=0 or g.charge>=0 or a.jump>0: return
	var rim=a.start_pos.direction_to(g.RIM)
	var side=Vector2(-rim.y,rim.x)
	if a.velocity.dot(rim)<-2.0: return
	if a.load_velocity.dot(side)<0: side=-side
	if a.load_velocity.dot(side)<2.32 or a.velocity.dot(side)>-4.2: return
	var best=2.25
	var mark=-1
	for j in range(3*(1-g.team),3*(1-g.team)+3):
		var d=g.actors[j]
		if not d.enabled or d.jump>0 or d.freeze>0 or d.protect>0: continue
		var offset=d.start_pos-a.start_pos
		var gap=offset.length()
		if gap>=best or offset.dot(rim)<0.44 or absf(offset.dot(side))>1.35: continue
		if d.entry_velocity.dot(side)<1.65 or d.load_velocity.dot(side)<1.48: continue
		# A defender already braking before the move is not caught.
		if d.velocity.dot(side)<maxf(0.35,d.entry_velocity.dot(side)*0.45): continue
		best=gap
		mark=j
	if mark<0: return
	var d=g.actors[mark]
	var commitment=clampf(d.load_velocity.dot(side)/d.speed(),0.0,1.0)
	d.overrun=side
	d.recover=minf(RECOVERY,0.17+0.105*commitment+(0.03 if d.dash>0 else 0.0))
	if g.guarding_at(mark): d.recover*=0.83
	d.protect=0.74
	d.beaten=false
	g.moves.wrong_foot+=1

# Confirm the new lane after contact resolution. Losing balance alone does
# not count as beating a defender, especially with the sideline behind you.
static func check_lane(g):
	var a=g.actors[g.owner]
	for j in range(3*(1-g.team),3*(1-g.team)+3):
		var p=g.actors[j]
		if p.beaten or p.recover<=0 or not p.enabled: continue
		var margin=(p.pos-a.pos).dot(p.overrun)
		if margin<WIDTH or a.velocity.dot(p.overrun)>-1.0: continue
		p.beaten=true
		g.moves.beat+=1
		g.msg("晃開防守！" if g.online or g.owner==0 else "失位，回追！",0.58)

# Normal points from ball handler to defender. Keep the tangent on a
# glancing blow. A balanced defender can hold ground without being pushed.
static func collide(g,driver,mark,normal,share):
	var d=g.actors[mark]
	var approach=driver.velocity.dot(normal)
	var closing=approach-d.velocity.dot(normal)
	if closing<=0: return share
	var planted=g.guarding_at(mark) and d.recover<=0 and d.dash<=0 and d.hand<=0.72
	var dot=driver.burst.dot(normal)
	var square=dot>(0.86 if planted else (0.98 if d.recover>0 else 0.93))
	var stop=driver.dash>0 and not driver.stepback and square and approach>0
	if closing>2.35:
		var power=clampf(closing/11.4,0.0,1.0)
		if not stop: power*=0.54
		Rhythm.hit(driver,-normal,power)
		Rhythm.hit(d,normal,power*(0.54 if planted else 0.88))
	if stop:
		driver.dash=0
		driver.contact_load=0.14
		g.moves.contact+=1
		g.msg("正面擋下！" if not g.online and mark==0 else "防守擋下突破",0.43)
	elif driver.dash>0 and approach>0 and not driver.stepback:
		var tangent=driver.burst.slide(normal)
		if tangent.length_squared()>0.02:
			driver.burst=tangent.normalized()
			# Preserve speed around the hip without boosting a near-head-on hit.
			var glide=lerpf(0.98,0.66,smoothstep(0.38,0.95,dot))
			driver.velocity=driver.burst*driver.velocity.length()*glide
			driver.contact_load=0.085
	if approach>0 and driver.velocity.dot(normal)>0:
		driver.velocity=driver.velocity.slide(normal)
	if d.velocity.dot(normal)<0:
		d.velocity=d.velocity.slide(normal)
		if d.dash>0 and d.burst.dot(normal)<-0.78: d.dash=0
	if planted and approach>0: return 0.98
	if stop: return 0.94
	if d.recover>0 and approach>0: return 0.32
	if approach<=0: return 0.14
	return share

# Sparse independent state for LAN, public games and reconnect. Original
# v4 keyframes keep their byte length for already-open browser clients.
static func pack(g):
	var rows=[]
	for i in 6:
		var p=g.actors[i]
		if p.recover>0 or p.contact_load>0:
			rows.append([i,roundi(p.overrun.x*1000),roundi(p.overrun.y*1000),roundi(p.recover*1000),roundi(p.contact_load*1000)])
	return rows

static func apply(g,rows):
	for p in g.actors:
		p.recover=0.0
		p.contact_load=0.0
	if not rows is Array or rows.size()>6: return
	for row in rows:
		if not row is Array or row.size()!=5: continue
		if not row.all(func(v): return v is int and v>=-1000 and v<=1000): continue
		if row[0]<0 or row[0]>=6: continue
		var p=g.actors[row[0]]
		p.overrun=Vector2(row[1],row[2]).normalized()
		p.recover=clampf(row[3]/1000.0,0,RECOVERY)
		p.contact_load=clampf(row[4]/1000.0,0,0.14)
