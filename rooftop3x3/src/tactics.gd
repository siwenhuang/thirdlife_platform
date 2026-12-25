extends RefCounted

# The host plans from a single frozen court before any player moves.
# Marks are one-to-one. Humans never inherit a movement or jump command.
var marks=[3,4,5,0,1,2]
var heat=[0,0,0,0,0,0]
var spots=[Vector2.ZERO,Vector2.ZERO,Vector2.ZERO,Vector2.ZERO,Vector2.ZERO,Vector2.ZERO]
var coverage_lock=0
var pick=-1
var anchor=Vector2.ZERO
var planted=-1
var rolling=-1
var roll_until=0
var cut=-1
var cut_until=0
var next_screen=0
var shot_read=-1
var jump_at=0
var switches=0
var helps=0
var screens=0
var rolls=0
var kickouts=0

func reset(g):
	marks=[3,4,5,0,1,2]
	coverage_lock=g.tick
	pick=-1
	planted=-1
	rolling=-1
	cut=-1
	next_screen=g.tick+8
	shot_read=-1

func remember(g):
	if g.drill>=0: return
	var i=g.owner
	if g.pts==3 and g.passes==0 and g.possession>16.4:
		heat[i]=mini(3,heat[i]+1)
	else:
		heat[i]=maxi(0,heat[i]-1)

func after_pass(g,from_id):
	if g.drill>=0: return
	if from_id==rolling or from_id==cut: return
	if not g.human(from_id):
		cut=from_id
		cut_until=g.tick+74

func defend(g,ball):
	var first=(1-g.team)*3
	var carrier=g.actors[ball]
	var here=carrier.start_pos
	var rim_dist=here.distance_to(g.RIM)
	var primary=marks.find(ball)
	var d=g.actors[primary]
	var gap=d.start_pos.distance_to(here)
	var beaten=d.recover>0 or d.jump>0 or g.Contest.lane(here,d.start_pos,g.RIM)<0.05 or gap>2.35
	var drive=rim_dist<4.65 and (beaten or carrier.dash>0 or g.at_rim())
	var screen_id=-1
	for i in range(g.team*3,g.team*3+3):
		if g.screening(i) and g.actors[i].start_pos.distance_to(d.start_pos)<1.48:
			screen_id=i
			break
	var screen=screen_id>=0
	var helper=-1
	if g.tick>=coverage_lock and (drive or screen or gap>3.2):
		var best=gap+(0.95 if beaten else 0.0)
		for j in range(first,first+3):
			var h=g.actors[j]
			if j==primary or g.human(j) or not h.enabled or h.jump>0 or h.recover>0: continue
			var cost=h.start_pos.distance_to(here)
			if g.Contest.lane(here,h.start_pos,g.RIM)<0.0: cost+=1.0
			if drive and h.role>=3: cost-=0.58
			if screen and marks[j]==screen_id: cost-=0.82
			if cost+0.32<best:
				best=cost
				helper=j
		if helper>=0:
			marks[primary]=marks[helper]
			marks[helper]=ball
			primary=helper
			coverage_lock=g.tick+32
			switches+=1
			if drive: helps+=1
	for j in range(first,first+3):
		var mark=marks[j]
		var man=g.actors[mark]
		var pos=man.start_pos
		var dest=pos.move_toward(g.RIM,1.42 if man.role==1 else 1.68)
		if mark==ball:
			var space=1.23-0.095*heat[ball]
			if pos.distance_to(g.RIM)<3.3: space=0.94
			dest=pos.move_toward(g.RIM,space)
			if g.charge<0 and g.wind<=0:
				var side=g.Feet.lateral_axis(pos,g.RIM)
				dest+=side*clampf(man.load_velocity.dot(side)*0.082,-0.61,0.61)
		elif drive and not g.human(j) and g.actors[j].role>=3 and pos.distance_to(g.RIM)>3.8:
			# Show help at the rim without teleporting back to the weak side.
			dest=dest.lerp(g.RIM.move_toward(here,1.2),0.57)
		spots[j]=dest

func attack(g,ball):
	var here=g.actors[ball].start_pos
	var inside=here.distance_to(g.RIM)<4.15
	var side=1.0 if here.x<=0 else -1.0
	var first=g.team*3
	if g.tick>=cut_until or cut==ball: cut=-1
	if g.tick>=roll_until or rolling==ball: rolling=-1
	if pick>=0:
		var body=g.actors[pick]
		if g.phase==g.Phase.PASS or pick==ball or inside or (planted<0 and g.tick>next_screen+108) or (planted>=0 and g.tick-planted>=33):
			if planted>=0 and g.tick-planted>=6 and pick!=ball:
				rolling=pick
				roll_until=g.tick+82
				rolls+=1
			body.guard=false
			pick=-1
			planted=-1
			next_screen=g.tick+105
	if g.tick>=next_screen and pick<0 and not inside and g.phase==g.Phase.LIVE and g.charge<0 and g.wind<=0:
		var best=INF
		for j in range(first,first+3):
			if j==ball or g.human(j) or not g.actors[j].enabled or j==cut or j==rolling: continue
			var a=g.actors[j]
			var score=a.start_pos.distance_to(here)-a.role*1.15
			if score<best:
				best=score
				pick=j
		if pick>=0:
			var forward=here.direction_to(g.RIM)
			var axis=Vector2(-forward.y,forward.x)
			if axis.dot(g.actors[pick].start_pos-here)<0: axis=-axis
			anchor=(here+forward*1.42+axis*1.03).clamp(g.Feet.COURT_MIN,g.Feet.COURT_MAX)
			next_screen=g.tick
	for j in range(first,first+3):
		var p=g.actors[j]
		if g.human(j): continue
		var lane=-1.0 if j%3==1 else 1.0
		if j%3==0: lane=-1.0 if ball%3==2 else 1.0
		var dest=Vector2(lane*6.45,4.25 if inside else 5.3)
		if j==ball:
			dest=here
			if g.phase==g.Phase.LIVE and g.charge<0 and g.wind<=0:
				var marker=g.actors[marks.find(j)].start_pos
				var turn=1 if marker.x<=here.x else -1
				dest=Vector2(here.x+turn*1.8,2.2)
				if pick>=0: dest=anchor+Vector2(signf(anchor.x-here.x)*1.18,0.35)
		elif j==pick:
			dest=anchor
			if planted<0 and p.start_pos.distance_to(anchor)<0.17:
				planted=g.tick
			if planted>=0:
				dest=p.start_pos
				p.guard=g.tick-planted>=6
				if g.tick-planted==6: screens+=1
		elif j==rolling or (j==cut and rolling<0):
			dest=Vector2(side*1.23,2.26) if not inside else Vector2(side*5.3,2.2)
		elif p.role>=3:
			dest=Vector2(side*2.3,2.28)
		elif absf(here.x)>3.4 and signf(here.x)==lane:
			dest=Vector2(-lane*0.7,8.64)
		spots[j]=dest

func plan(g):
	if g.phase not in [g.Phase.LIVE,g.Phase.PASS]: return
	var ball=g.receiver if g.phase==g.Phase.PASS else g.owner
	attack(g,ball)
	defend(g,ball)

# Pick a reaction once, using visible cues only. Never read future release
# time, made/missed state, or a player's buttons.
func contest(g,i):
	var p=g.actors[i]
	if p.jump>0 or p.freeze>0 or p.recover>0 or p.hand>0.62: return
	var a=g.actors[g.owner]
	var dist=p.start_pos.distance_to(a.start_pos)
	if g.at_rim():
		if dist<1.64 and g.gather_frame()==g.cpu_read: g.begin_block(i)
		return
	if g.charge<0 and g.wind<=0:
		if p.rest<=0 and dist<1.39 and g.fake_time<=0 and g.rng.randf()<0.006: g.steal(i)
		return
	var age=g.gather_frame() if g.charge>=0 else roundi((0.46-g.wind)*60)
	if age<9: return
	var start=g.tick-age
	if shot_read!=start:
		shot_read=start
		var early=g.rng.randf()<0.43+heat[g.owner]*0.135
		jump_at=g.rng.randi_range(12,19) if early else g.rng.randi_range(23,31)
		if g.wind>0: jump_at+=5
		if p.read_again>g.tick: jump_at=maxi(16,jump_at)
	if age<jump_at or dist>g.Contest.REACH[p.role]+0.05: return
	if g.Contest.lane(a.start_pos,p.start_pos,g.RIM)<0.06: return
	g.begin_block(i)

func decide(g):
	var i=g.owner
	var a=g.actors[i]
	var here=a.pos
	var dist=here.distance_to(g.RIM)
	var gap=g.gap(i)
	var to=g.target()
	var mark=g.Contest.primary(g,i)
	var pressure=g.Contest.pressure(g,i,mark) if mark>=0 else 0.0
	var can_pass=to>=0 and g.passes<4 and g.possession>1.7
	var better=can_pass and g.gap(to)>gap+0.42 and g.gap(to)>1.65
	if a.jump>0 or a.freeze>0:
		g.ai_wait=0.05
		return
	if dist<g.RIM_RANGE:
		g.bot_finish()
		if better and pressure>0.45:
			g.cpu_pass=to
			kickouts+=1
	elif g.possession<1.3 or (gap>2.11 and dist<7.85 and (dist<=g.ARC or a.role<=1)):
		g.wind_up()
	elif better or (can_pass and (to==rolling or to==cut) and g.gap(to)>1.42 and g.actors[to].pos.distance_to(g.RIM)<3.25):
		g.give(to)
	elif pick>=0 and planted<0 and g.tick-next_screen<99 and g.possession>4 and gap>=1.08:
		g.ai_wait=0.12
	elif a.rest<=0 and g.possession>2.0 and dist>3.1:
		var forward=here.direction_to(g.RIM)
		var across=Vector2(-forward.y,forward.x)
		if mark>=0 and across.dot(g.actors[mark].pos-here)>0: across=-across
		if pick>=0 and planted>=0:
			if across.dot(anchor-here)<0: across=-across
		g.sprint(i,forward+across*0.93)
		g.ai_wait=0.39
	elif can_pass and (pressure>0.38 or dist>7.85):
		g.give(to)
	else:
		g.wind_up()
