extends SceneTree
const Arena=preload("res://src/arena.gd")
const Career=preload("res://src/career.gd")
const Game=preload("res://src/match.gd")
const Wire=preload("res://src/net/wire.gd")
const DT=1.0/60
var count=0
var failures=0
var career=Career.new()
var arena=Arena.new()

func _initialize(): call_deferred("run")
func check(ok,label):
	count+=1
	if not ok:
		failures+=1
		if failures<=10: printerr("FAIL ",label)

func court():
	var g=Game.new(career,121)
	var seats=[]
	for i in 6: seats.append({"role":1,"nick":"A","number":i+1,"skill":0,"rank":1,"hair":0})
	g.configure(seats,0)
	return g

func mirror(g):
	var copy=court()
	copy.tick=-1
	check(Wire.apply(copy,Wire.pack(g),g.notice,g.shot_kind),"wire restore")
	var packet=Wire.decode(JSON.stringify(["rhythm",g.rhythm.pack(g)]))
	copy.rhythm.apply(copy,packet[1])
	check(copy.ball_position().distance_to(g.ball_position())<0.003,"ball phase and pickup")
	for i in [0,3]:
		var p=copy.actors[i]
		check(absf(p.impact_left-g.actors[i].impact_left)<0.001 and (p.impact_left<=0 or p.impact.distance_to(g.actors[i].impact)<0.002),"contact echo")

func bounce():
	var g=court()
	var p=g.actors[0]
	var a=arena.avatars[0]
	arena.sync(g,1)
	var taps=0
	var peak=0.0
	for f in 180:
		var cycle=g.dribble_phase()
		g.step(DT,Vector2.ZERO)
		arena.sync(g,DT)
		var ball=g.ball_position()
		if g.rhythm.floor_contact(cycle,g.dribble_phase()):
			taps+=1
			check(absf(ball.y-g.rhythm.FLOOR)<0.001,"idle impact on floor")
		if ball.y>0.97:
			var palm=a.elbows[0].to_global(Vector3(0,-0.299,0))
			peak=maxf(peak,palm.distance_to(ball))
		check(ball.y>=0.21 and ball.y<=1.11 and ball.distance_to(arena.ball_holder.position)<0.001,"court height")
		check(a.shoes[0].global_position.y>0.095 and a.shoes[1].global_position.y>0.095,"idle sole")
	check(taps==5 and peak<0.29,"idle cadence and reach")
	print("Idle taps in 3 s ",taps,", peak palm distance ",peak)
	p.intent=Vector2.RIGHT
	for f in 10: g.step(DT,Vector2.ZERO)
	check(g.rhythm.hz()>2.3,"run tempo")
	p.intent=Vector2.LEFT
	g.control(0,"dash")
	var floor_hits=0
	for f in 12:
		var prev=g.ball_position()
		var cycle=g.dribble_phase()
		g.step(DT,Vector2.ZERO)
		arena.sync(g,DT)
		if g.rhythm.floor_contact(cycle,g.dribble_phase()):
			floor_hits+=1
			check(absf(arena.ball_holder.position.y-g.rhythm.FLOOR)<0.001,"visible crossover contacts floor")
			check(absf(g.dribble_hand())<0.25,"contact at handover")
		check(prev.distance_to(g.ball_position())<0.47,"cross continuity")
		check(a.body.transform.is_finite() and a.arms[1].transform.is_finite() and a.legs[0].transform.is_finite(),"finite IK")
		mirror(g)
	check(floor_hits==1 and g.rhythm.hz()>3.0 and g.dribble_hand()<-0.99,"one crossover bounce")
	p.intent=Vector2.ZERO
	for i in 10:
		g.step(DT,Vector2.ZERO)
		arena.sync(g,DT)
		check(a.pose.hip_height<0.01,"brake never hops")
	var start=g.ball_position()
	g.give(1)
	check(g.ball_position().distance_to(start)<0.001,"pass from palm")
	var dest=g.pass_target()
	while g.phase==Game.Phase.PASS: g.step(DT,Vector2.ZERO)
	check(g.ball_position().distance_to(dest)<0.001,"catch from flight")
	for i in 8:
		mirror(g)
		g.step(DT,Vector2.ZERO)
	g.rhythm.apply(g,[1,2,3,["bad"]])
	check(g.ball_position().is_finite(),"reject malformed motion")
	start=g.ball_position()
	g.wind_up()
	check(start.distance_to(g.ball_position())<0.001,"CPU gather continuity")

func stumble(side):
	var g=court()
	for i in 6: g.actors[i].enabled=i%3==0
	var p=g.actors[0]
	var d=g.actors[3]
	p.pos=Vector2(0,7.6)
	d.pos=Vector2(0,6.31)
	var a=arena.avatars[3]
	var rig=a.rig
	var lowest=INF
	var peak=0.0
	var slips=0
	arena.sync(g,1)
	for t in range(-10,30):
		p.intent=side if t<0 else -side
		d.intent=side if t<=0 else -side
		if t==0: g.control(0,"dash")
		g.step(DT,Vector2.ZERO)
		arena.sync(g,DT)
		var bone=rig.bones.HandL if side.x>0 else rig.bones.HandR
		var hand=rig.sk.global_transform*rig.sk.get_bone_global_pose(bone)
		lowest=minf(lowest,(hand*Vector3(0,-0.056,0.008)).y)
		peak=maxf(peak,a.pose.fall)
		if a.pose.slip: slips+=1
		check(d.freeze==0,"fall leaves input active")
	check(peak>0.8 and lowest<0.14 and lowest> -0.02,"catch weight with outside hand")
	check(slips==1 and a.pose.fall<0.05 and not d.stumble,"single slip and recovery")
	g.control(3,"pass")
	p.intent=Vector2.ZERO
	for axis in [side,-side,Vector2.ZERO]:
		d.intent=axis
		for t in 12:
			g.step(DT,Vector2.ZERO)
			arena.sync(g,DT)
		if axis==Vector2.ZERO: check(d.velocity.is_zero_approx() and a.pose.slide_sign==0,"slide stops")
		else: check(a.stance>0.5 and a.pose.slide_sign!=0,"slide leads on moving side")

func impact():
	var g=court()
	var a=g.actors[0]
	var b=g.actors[3]
	b.pos=a.pos+Vector2.UP*1.08
	g.control(3,"pass")
	a.intent=Vector2.UP
	g.control(0,"dash")
	g.step(DT,Vector2.ZERO)
	check(a.impact.y>0.85 and b.impact.y< -0.4 and b.impact.length()<a.impact.length(),"braced reactions")
	check(a.freeze==0 and b.freeze==0 and a.dash==0,"no forced stun")
	mirror(g)
	var first=a.impact_left
	g.step(DT,Vector2.ZERO)
	check(a.impact_left<first,"no retrigger")
	g.control(0,"pass")
	check(g.phase==Game.Phase.PASS,"kickout on contact")
	g.setup(0)
	a.pos=Vector2(0,8)
	b.pos=a.pos+Vector2.UP*1.02
	a.intent=Vector2(0.71,-0.71)
	g.control(0,"dash")
	g.step(DT,Vector2.ZERO)
	check(a.impact.length()>0 and a.impact.length()<0.6 and a.velocity.x>6,"glancing drive")
	g.setup(0)
	for p in g.actors: p.enabled=false
	var pick=g.actors[1]
	pick.enabled=true
	b.enabled=true
	pick.pos=Vector2(2,6)
	pick.guard=true
	b.pos=Vector2(2,7.12)
	b.intent=Vector2.UP
	g.control(3,"skill")
	g.step(DT,Vector2.ZERO)
	check(b.impact.y>0 and pick.impact.y<0 and pick.pos==Vector2(2,6),"screen anchors")

func board():
	for loose in [true,false]:
		for tap in [true,false]:
			var g=court()
			var p=g.actors[0]
			p.jump=0.09
			p.landing_lock=true
			g.landing=p.pos+Vector2.UP*1.25
			g.block_by=3 if loose else -1
			g.transition(Game.Phase.BOARD,0.55)
			var key="dash" if loose else "shot"
			g.control(0,key)
			if tap: g.control(0,key,false)
			check(p.board_key==key and not p.diving and not p.rebounding,"buffer on descent")
			for f in 8: g.step(DT,Vector2.ZERO)
			check(p.diving if loose else (p.rebounding and p.putback!=tap),"landing follow-up and release")
			g.secure(3)
			check(p.board_key=="","clear old intention")
	var game=court()
	game.actors[0].jump=0.20
	game.transition(Game.Phase.BOARD,0.55)
	game.control(0,"shot")
	for f in 16: game.step(DT,Vector2.ZERO)
	check(not game.actors[0].rebounding,"stale input rejected")

func run():
	career.enroll("夏",7,1,0,0)
	root.add_child(arena)
	arena.build(career,court().roster)
	bounce()
	for side in [Vector2.RIGHT,Vector2.LEFT]: stumble(side)
	impact()
	board()
	for delay in [2,4,6,8]:
		for jitter in [false,true]: delayed(delay,jitter)
	transitions()
	soles()
	print("Motion checks ",count,", failures ",failures)
	quit(1 if failures else 0)

const Net=preload("res://src/net/internet.gd")

func client(seat=0):
	var n=Net.new(career)
	n.game=court()
	n.seat=seat
	n.game.active=seat
	n.state="play"
	arena.sync(n.game,1)
	return n

# Feed real snapshot envelopes at 30 Hz while rendering locally at 60 Hz.
# Check the actual rig and the ball, not just a predicted position.
func delayed(delay,jitter):
	var n=client()
	var server=court()
	var packets=[]
	var rig=arena.avatars[0].rig
	var previous=arena.ball_holder.position
	var age=0
	var last=0
	var last_progress=0.0
	for f in 39:
		var sample=f-delay-([0,1,2,0,-1,1][f%6] if jitter else 0)
		if sample>=0 and f%2==0 and (not jitter or f%10!=4):
			n.receive_text(packets[sample])
		var direction=Vector2.RIGHT if f<5 or (f>=12 and f<16) else (Vector2.LEFT if f<12 else Vector2.ZERO)
		n.tick+=1
		n.move(direction)
		var p=server.actors[0]
		p.intent=direction
		if f in [0,1,14]:
			var key="shot" if f==14 else "dash"
			n.press(key,f!=1,direction)
			server.control(0,key,f!=1)
		var before=Wire.pack(n.game)
		n.render(arena,DT,direction)
		check(before==Wire.pack(n.game),"preview changed authority")
		if f==0: check(rig.current==3,"same tick drive")
		if f==5: check(rig.current==6,"same tick left cross")
		if f==12: check(rig.current==5,"same tick right cross")
		if f>=14:
			check(rig.current==10 and rig.progress+0.001>=last_progress,"continuous gather %s/%s/%s"%[delay,jitter,f])
			last_progress=rig.progress
		check(previous.distance_to(arena.ball_holder.position)<0.54,"ball stays with the cut")
		previous=arena.ball_holder.position
		server.step(DT,Vector2.ZERO)
		age=age+1 if last==n.serial else 1
		last=n.serial
		var drive=[0,roundi(p.burst.x*1000),roundi(p.burst.y*1000),roundi(p.cut_time*60),roundi(p.last_cut*60),p.cut_used,p.directed,p.stepback]
		var ack=[[last,age],[],[],[],[],[]]
		packets.append(JSON.stringify(["frame",n.epoch,Wire.pack(server),"",0,ack,server.shot_kind,[drive],Game.Balance.pack(server),server.chain.pack(server),server.rhythm.pack(server)]))
	check(n.game.tick>20 and n.last_ack>0,"delayed frames received")

func transitions():
	var rig=arena.avatars[0].rig
	var n=client()
	n.press("shot",true,Vector2.ZERO)
	n.press("shot",false,Vector2.ZERO)
	n.render(arena,DT,Vector2.ZERO)
	check(rig.current==12,"instant fake")
	n.press("dash",true,Vector2.RIGHT)
	n.render(arena,DT,Vector2.RIGHT)
	check(rig.current==3,"cut out of fake")
	n.blocked=true
	n.render(arena,DT,Vector2.ZERO)
	check(n.inputs.is_empty() and rig.current not in [3,4,12],"discard on pause")
	n=client()
	n.press("dash",true,Vector2.RIGHT)
	for i in 4: n.render(arena,DT,Vector2.RIGHT)
	n.press("dash",true,Vector2.ZERO)
	n.render(arena,DT,Vector2.ZERO)
	check(rig.current==8,"preview retreat")
	n.press("shot",true,Vector2.ZERO)
	n.render(arena,DT,Vector2.ZERO)
	check(rig.current==10,"retreat to gather")
	n.last_ack=n.serial
	n.game.tick+=2
	n.ack_ticks=1
	n.render(arena,DT,Vector2.ZERO)
	check(rig.current not in [8,10],"denied shot clears")
	n=client(3)
	n.press("pass",true,Vector2.RIGHT)
	n.render(arena,DT,Vector2.RIGHT)
	check(arena.avatars[3].rig.current in [21,22] and not n.game.actors[3].guard,"defensive slide")
	n.press("dash",true,Vector2.RIGHT)
	n.render(arena,DT,Vector2.RIGHT)
	check(arena.avatars[3].rig.current==24 and n.game.actors[3].hand==0,"swipe")
	n.game.owner=3
	n.game.team=1
	n.render(arena,DT,Vector2.ZERO)
	check(arena.avatars[3].rig.current!=24,"turnover clears swipe")

func soles():
	for role in 5:
		var c=Career.new()
		c.enroll("步",7,role,0,0)
		var court_view=Arena.new()
		root.add_child(court_view)
		court_view.build(c)
		court_view.zone_enabled=false
		var g=Game.new(c,4)
		g.drill=Game.FREE
		g.actors[0].pos=Vector2(0,8)
		for i in range(1,6): g.actors[i].enabled=false
		court_view.sync(g,1)
		var a=court_view.avatars[0]
		var rig=a.rig
		var last=[Vector3.ZERO,Vector3.ZERO]
		var planted=[false,false]
		var peak=0.0
		var near=[]
		var steps=0
		for k in 180:
			var f=k%60
			var d=Vector2.RIGHT if f<18 else (Vector2.LEFT if f<43 else Vector2.ZERO)
			if f==0:
				g.aim=d
				g.action("dash")
			if f>=5 and f<18: d=Vector2.LEFT
			if f>=18 and f<43: d=Vector2.RIGHT
			g.step(DT,d)
			court_view.sync(g,DT)
			for j in 2:
				var bone=rig.bones["FootR" if j==0 else "FootL"]
				var sole=rig.sk.global_transform*rig.sk.get_bone_global_pose(bone)*Vector3(0,-0.0955,0.078)
				var distance=sole.distance_to(last[j])
				if planted[j] and a.pose.pinned[j]:
					peak=maxf(peak,distance)
					steps+=1
				if k>0 and last[j].y<0.018 and sole.y<0.018: near.append(distance)
				last[j]=sole
				planted[j]=a.pose.pinned[j]
		near.sort()
		check(steps>=80 and peak<0.010,"plant travel "+str(role))
		check(near.size()>=90 and near[int(near.size()*0.95)]<0.008,"low shoe travel "+str(role))
		print("Role ",role," contacts ",steps," peak mm ",snappedf(peak*1000,0.01)," low P95 mm ",snappedf(near[int(near.size()*0.95)]*1000,0.01))
		court_view.free()
