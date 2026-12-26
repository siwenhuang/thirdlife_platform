extends RefCounted

# Court-space plant direction. Keep the previous step separate from the
# simulation order so a defender on either team has the same read.
const RECOVERY=0.28
const WIDTH=0.93
const Rhythm=preload("res://src/rhythm.gd")

static func clear(p):
	p.load_velocity=Vector2.ZERO
	p.push_off=Vector2.ZERO
	p.push_left=0.0
	p.overrun=Vector2.ZERO
	p.recover=0.0
	p.protect=0.0
	p.beaten=false
	p.stumble=false
	p.contact_load=0.0

static func sample(p,dt):
	p.impact_left=maxf(0,p.impact_left-dt)
	p.start_pos=p.pos
	p.entry_velocity=p.velocity
	p.load_velocity=p.load_velocity.lerp(p.velocity,minf(1,dt*20))
	# Stick and burst may arrive a few ticks apart. Remember the last
	# planted stride, never the requested direction or a collision.
	p.push_left=maxf(0,p.push_left-dt)
	if p.contact_load>0 or p.jump>0 or p.freeze>0:
		p.push_left=0.0
	elif p.load_velocity.length()>2.32 and p.entry_velocity.dot(p.load_velocity.normalized())>2.32:
		p.push_off=p.load_velocity
		p.push_left=4.0/60.0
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
	var brake=bracing and wanted.length()<p.speed()*0.42
	# Let the trailing leg absorb momentum. A chasing sprint cannot
	# erase an already loaded step, but steering toward the rim still works.
	var drag=sqrt(weight) if not p.stumble else pow(weight,0.34)
	if brake: carry*=0.63
	var residual=lerpf(along,carry,drag)
	p.recover=maxf(0,p.recover-dt*(1.90 if brake else 1.0))
	if p.recover<=0: p.stumble=false
	return (wanted+axis*(maxf(along,residual)-along)).limit_length(maxf(wanted.length(),p.entry_velocity.length()))

# Require a sold first step, a committed defender and a real lateral cut.
# No random roll and no penalty to stationary help on the weak side.
static func read_cut(g):
	var a=g.actors[g.owner]
	if a.stepback or a.dash<=0 or g.charge>=0 or a.jump>0: return
	var rim=a.start_pos.direction_to(g.RIM)
	var side=Vector2(-rim.y,rim.x)
	if a.velocity.dot(rim)<-2.0: return
	if a.velocity.dot(side)>0: side=-side
	if a.velocity.dot(side)>-4.2: return
	var lead=a.load_velocity.dot(side)
	if a.push_left>0.0001 and a.cut_time<=0.034:
		lead=maxf(lead,a.push_off.dot(side))
	if lead<2.32: return
	var best=2.25
	var mark=-1
	for j in range(3*(1-g.team),3*(1-g.team)+3):
		var d=g.actors[j]
		if not d.enabled or d.jump>0 or d.freeze>0 or d.protect>0: continue
		var offset=d.start_pos-a.start_pos
		var gap=offset.length()
		if gap>=best or offset.dot(rim)<0.44 or absf(offset.dot(side))>1.35: continue
		if d.entry_velocity.dot(side)<1.65 or d.load_velocity.dot(side)<1.48: continue
		# Read weight carried INTO the tick. Pressing the opposite key on
		# this tick cannot undo it. Braking a step earlier still wins.
		if d.entry_velocity.dot(side)<d.load_velocity.dot(side)*0.64: continue
		if d.entry_velocity.dot(side)<d.speed()*0.46: continue
		if g.guarding_at(j) and d.velocity.length()<d.speed()*0.36: continue
		best=gap
		mark=j
	if mark<0: return
	var d=g.actors[mark]
	var commitment=clampf(d.load_velocity.dot(side)/d.speed(),0.0,1.0)
	var chasing=d.velocity.dot(side)>d.speed()*0.58
	var stance=g.guarding_at(mark)
	var cut=clampf(-a.velocity.dot(side)/10.0,0,1)
	var lunge=d.dash>0 or d.hand>g.Feet.SWIPE-g.Feet.REACH_TIME
	d.overrun=side
	d.stumble=chasing and commitment>0.71 and cut>0.70 and best<1.95 and (not stance or lunge)
	d.recover=clampf(0.105+0.105*commitment+0.055*cut,0.115,0.265)
	if d.stumble: d.recover=RECOVERY
	elif stance: d.recover*=0.82
	if not chasing: d.recover*=0.83
	if d.dash>0: d.dash=0.0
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
		# Check the path toward the basket in court space, after resolving
		# contacts. Spinning at the boundary cannot award an open lane.
		var nearest=Geometry2D.get_closest_point_to_segment(p.pos,a.pos,g.RIM)
		if p.pos.distance_to(nearest)<WIDTH or a.contact_load>0.09: continue
		p.beaten=true
		g.moves.beat+=1
		var title="晃倒防守！" if p.stumble else "晃開防守！"
		g.msg(title if g.online or g.owner==0 else "失位，回追！",0.58)

# Normal points from ball handler to defender. Keep the tangent on a
# glancing blow. A balanced defender can hold ground without being pushed.
static func collide(g,driver,mark,normal,share):
	var d=g.actors[mark]
	var approach=driver.velocity.dot(normal)
	var closing=approach-d.velocity.dot(normal)
	if closing<=0: return share
	var planted=g.guarding_at(mark) and d.recover<=0 and d.dash<=0 and d.hand<=0.72 and d.entry_velocity.length()<d.speed()*0.53
	var body=1.0+0.13*driver.role
	var resistance=(1.0+0.13*d.role)*(1.55 if planted else (0.68 if d.recover>0 else 1.0))
	var load=resistance/(body+resistance)
	var dot=driver.burst.dot(normal)
	var square=dot>(0.86 if planted else (0.98 if d.recover>0 else 0.93))
	var stop=driver.dash>0 and not driver.stepback and square and approach>0
	if closing>2.35:
		var power=clampf(closing/11.4,0.0,1.0)
		if not stop: power*=0.54
		Rhythm.hit(driver,-normal,power*minf(1.0,2.0*load))
		Rhythm.hit(d,normal,power*(1.0-load)*(1.25 if planted else 1.76))
		# A square collision transfers a limited part of the closing
		# velocity to both bodies. A planted defender holds the spot.
		if stop:
			var impulse=minf(2.45,closing*0.19)
			driver.velocity-=normal*(approach+impulse*load)
			if not planted:
				d.velocity+=normal*impulse*(1.0-load)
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
	if stop: return lerpf(0.53,0.88,load)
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
			var row=[i,roundi(p.overrun.x*1000),roundi(p.overrun.y*1000),roundi(p.recover*1000),roundi(p.contact_load*1000)]
			if p.stumble and p.recover>0: row.append(1)
			rows.append(row)
	return rows

static func apply(g,rows):
	for p in g.actors:
		p.recover=0.0
		p.stumble=false
		p.contact_load=0.0
	if not rows is Array or rows.size()>6: return
	for row in rows:
		if not row is Array or row.size() not in [5,6]: continue
		if not row.all(func(v): return v is int and v>=-1000 and v<=1000): continue
		if row[0]<0 or row[0]>=6: continue
		var p=g.actors[row[0]]
		p.overrun=Vector2(row[1],row[2]).normalized()
		p.recover=clampf(row[3]/1000.0,0,RECOVERY)
		p.stumble=row.size()==6 and row[5]==1 and p.recover>0
		p.contact_load=clampf(row[4]/1000.0,0,0.14)
