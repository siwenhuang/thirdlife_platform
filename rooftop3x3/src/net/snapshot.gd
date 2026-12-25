extends RefCounted
# One complete keyframe. No state delta depends on an older datagram.
const HEADER=34
const STRIDE=25

static func encode(g):
	var f=PackedFloat32Array([
		g.tick,g.phase,g.team,g.owner,g.receiver,g.scores[0],g.scores[1],
		g.clock,g.possession,int(g.overtime),g.elapsed,g.duration,g.age,
		g.charge,g.fake_time,g.hand_side,g.stop_window,g.release_tick,g.shot_kind,
		g.release_pos.x,g.release_pos.y,g.released_mark,g.block_by,g.block_frame,
		g.origin.x,g.origin.y,g.origin.z,g.landing.x,g.landing.y,int(g.good),
		int(g.dunk),int(g.last_shot_hit),g.next_team,g.ttl])
	for p in g.actors:
		f.append_array(PackedFloat32Array([
			p.pos.x,p.pos.y,p.velocity.x,p.velocity.y,p.jump,p.hand,p.dash,
			p.freeze,p.rest,p.lean,p.stride,p.block_tick,int(p.guard),p.box,
			p.cd,p.called,p.pressure_at_release,int(p.used_skill),
			p.intent.x,p.intent.y,p.points,p.rebounds,p.blocks,p.steals,p.assists]))
	return f

static func valid(f):
	if not f is PackedFloat32Array or f.size()!=HEADER+6*STRIDE: return false
	for v in f:
		if not is_finite(v) or absf(v)>10000000: return false
	if f[1]<0 or f[1]>5 or f[2] not in [0.0,1.0] or f[18] not in [0.0,1.0,2.0,3.0]: return false
	for n in [3,4,21,22]:
		if f[n]<(-1 if n>4 else 0) or f[n]>5: return false
	for i in 6:
		if f[HEADER+STRIDE*i+13]<-1 or f[HEADER+STRIDE*i+13]>5: return false
	return true

static func apply(g,f,text):
	if not valid(f) or not text is String or text.length()>96 or int(f[0])<=g.tick:
		return false
	g.tick=int(f[0])
	g.phase=int(f[1])
	g.team=int(f[2])
	g.owner=int(f[3])
	g.receiver=int(f[4])
	g.scores=[int(f[5]),int(f[6])]
	g.clock=f[7]
	g.possession=f[8]
	g.overtime=f[9]>0
	g.elapsed=f[10]
	g.duration=f[11]
	g.age=f[12]
	g.charge=f[13]
	g.fake_time=f[14]
	g.hand_side=f[15]
	g.stop_window=f[16]
	g.release_tick=int(f[17])
	g.shot_kind=int(f[18])
	g.release_pos=Vector2(f[19],f[20])
	g.released_mark=int(f[21])
	g.block_by=int(f[22])
	g.block_frame=int(f[23])
	g.origin=Vector3(f[24],f[25],f[26])
	g.landing=Vector2(f[27],f[28])
	g.good=f[29]>0
	g.dunk=f[30]>0
	g.last_shot_hit=f[31]>0
	g.next_team=int(f[32])
	g.ttl=f[33]
	g.notice=text
	for i in 6:
		var p=g.actors[i]
		var j=HEADER+i*STRIDE
		p.pos=Vector2(f[j],f[j+1])
		p.velocity=Vector2(f[j+2],f[j+3])
		p.jump=f[j+4]
		p.hand=f[j+5]
		p.dash=f[j+6]
		p.freeze=f[j+7]
		p.rest=f[j+8]
		p.lean=f[j+9]
		p.stride=f[j+10]
		p.block_tick=int(f[j+11])
		p.guard=f[j+12]>0
		p.box=int(f[j+13])
		p.cd=f[j+14]
		p.called=f[j+15]
		p.pressure_at_release=f[j+16]
		p.used_skill=f[j+17]>0
		p.intent=Vector2(f[j+18],f[j+19])
		p.points=int(f[j+20])
		p.rebounds=int(f[j+21])
		p.blocks=int(f[j+22])
		p.steals=int(f[j+23])
		p.assists=int(f[j+24])
	return true
