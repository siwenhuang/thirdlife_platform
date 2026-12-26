extends RefCounted

# One cycle per bounce. The server integrates speed, rather than multiplying
# an absolute time by a changing rate (which jumps on acceleration).
var phase=0.5
var pace=0.0
var pickup=Vector3.ZERO
var blend=0.0
const SETTLE=0.1333333333
const FLOOR=0.212
const IMPACT=0.18

func reset(offset=Vector3.ZERO):
	phase=0.5
	pace=0.0
	pickup=offset
	blend=1.0 if offset!=Vector3.ZERO else 0.0

func hz():
	return 1.62+1.60*pace

func floor_contact(previous,current):
	return blend<=0 and previous>0.65 and current<0.35

func advance(g,dt):
	var p=g.actors[g.owner]
	blend=maxf(0,blend-dt/SETTLE)
	pace=move_toward(pace,clampf(p.velocity.length()/9.0,0,1),dt*6.5)
	if g.phase!=g.Phase.LIVE or g.charge>=0 or g.wind>0: return
	if p.lean>0.001:
		# Force exactly one floor contact at the centre of a crossover.
		# Mirror a rising arc without teleporting the ball vertically.
		# A seven-tick handoff has its first sample past centre at tick
		# four. Land on that discrete sample rather than between frames.
		var left=p.lean-3.0/60.0
		if left>0.0001:
			phase=minf(0.99999,1.0-minf(phase,1.0-phase)*left/(left+dt))
		else:
			phase=maxf(0,-left)*5.3
	else:
		phase=fposmod(phase+dt*hz(),1.0)

func position(g,cycle,hand):
	var p=g.actors[g.owner]
	var side=g.Feet.lateral_axis(p.pos,g.RIM)
	var forward=Vector2(side.y,-side.x)
	var u=fposmod(cycle,1.0)
	# A fraction of the first rising tick compresses the ball against
	# the floor. Keep the unmodified phase for cadence and hand contact.
	var contact=hz()/60.0
	if u<contact+0.10: u*=smoothstep(contact,contact+0.10,u)
	var arc=4.0*u*(1.0-u)
	var height=FLOOR+arc*(0.89-0.32*pace)
	var offset=side*(0.49*hand)+forward*(0.18+0.12*pace+0.31*(1.0-absf(hand)))
	var ball=g.ball_at(offset,height)
	if blend>0: ball=ball.lerp(pickup,smoothstep(0,1,blend))
	return g.ball_at(p.pos,0)+ball

# A single pulse for each collision. Sustained pressure and the second
# separation pass cannot retrigger it. This never changes a player's lock.
static func hit(p,away,strength):
	if p.impact_left>0 or strength<0.12: return
	p.impact=away*minf(strength,1.0)
	p.impact_left=IMPACT

# Optional presentation data appended to a complete v4 keyframe.
func pack(g):
	var data=[roundi(phase*10000),roundi(pace*1000),roundi(blend*1000)]
	if blend>0: data.append([roundi(pickup.x*1000),roundi(pickup.y*1000),roundi(pickup.z*1000)])
	else: data.append([])
	for i in 6:
		var p=g.actors[i]
		if p.impact_left>0:
			data.append([i,roundi(p.impact.x*1000),roundi(p.impact.y*1000),roundi(p.impact_left*1000)])
	return data

func apply(g,data):
	for p in g.actors: p.impact_left=0.0
	reset()
	phase=fposmod(g.age*1.62+g.actors[g.owner].stride*0.045,1.0)
	if not data is Array or data.size()<4 or data.size()>10: return
	for j in 3:
		if not data[j] is int or data[j]<0 or data[j]>(10000 if j==0 else 1000): return
	if data[2]>0:
		var off=data[3]
		if not off is Array or off.size()!=3 or not off.all(func(v): return v is int and absf(v)<=5000): return
		pickup=Vector3(off[0],off[1],off[2])/1000.0
	phase=data[0]/10000.0
	pace=data[1]/1000.0
	blend=data[2]/1000.0
	for j in range(4,data.size()):
		var row=data[j]
		if not row is Array or row.size()!=4 or not row.all(func(v): return v is int and absf(v)<=1000): continue
		if row[0]<0 or row[0]>=6: continue
		var p=g.actors[row[0]]
		p.impact=Vector2(row[1],row[2]).limit_length(1000)/1000.0
		p.impact_left=clampf(row[3]/1000.0,0,IMPACT)
