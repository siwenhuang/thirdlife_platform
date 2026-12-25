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
		if cycle>g.dribble_phase(): taps+=1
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
		if cycle>g.dribble_phase(): floor_hits+=1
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
	impact()
	board()
	print("Motion checks ",count,", failures ",failures)
	quit(1 if failures else 0)
