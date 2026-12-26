extends SceneTree
const Game=preload("res://src/match.gd")
const Career=preload("res://src/career.gd")
const Drill=preload("res://src/practice.gd")
const Net=preload("res://src/net/internet.gd")
const DT=1.0/60.0
var c=Career.new()
var checks=0
var failed=0

func check(ok,label):
	checks+=1
	if not ok:
		printerr("FAIL ",label)
		failed+=1

func pair(role,team):
	var g=Game.new(c,12)
	var seats=[]
	for i in 6: seats.append({"role":role,"nick":"P","number":i+1,"skill":0,"rank":1})
	g.configure(seats,0,team)
	for i in 6: g.actors[i].enabled=i%3==0
	g.actors[g.owner].pos=Vector2(0,7.6)
	g.actors[3-g.owner].pos=Vector2(0,6.31)
	return g

func step(g,attack,defend,n=1):
	g.actors[g.owner].intent=attack
	g.actors[3-g.owner].intent=defend
	for f in n: g.step(DT,Vector2.ZERO)

func shift(role,team,side,control=false,guard=false):
	var g=pair(role,team)
	var d=g.actors[3-g.owner]
	if guard: g.control(3-g.owner,"pass")
	step(g,side,side,9)
	if control: d.protect=0.6
	g.actors[g.owner].intent=-side
	g.control(g.owner,"dash")
	step(g,-side,side)
	return g

func matchup(role,team,side):
	var g=shift(role,team,side)
	var control=shift(role,team,side,true)
	var a=g.actors[g.owner]
	var d=g.actors[3-g.owner]
	check(d.recover>0 and d.freeze==0 and d.overrun.dot(side)>0.9,"wrong foot")
	check(g.moves.beat==0,"no label until clear")
	check(d.stumble,"full chase loses footing")
	var copy=pair(role,team)
	var rows=Game.Balance.pack(g)
	Game.Balance.apply(copy,rows)
	var mirror=copy.actors[3-g.owner]
	check(mirror.stumble and is_equal_approx(mirror.recover,d.recover),"restore stumble")
	Game.Balance.apply(copy,[rows[0].slice(0,5)])
	check(not mirror.stumble and mirror.recover>0,"legacy recovery")
	check(Game.Contest.radius(g,3-g.owner)<Game.Contest.radius(control,3-g.owner)-0.24,"contest follows weight")
	var net=Net.new(c)
	net.game=g
	net.seat=3-g.owner
	var before=d.pos
	var predicted=net.local_position(-side,DT)
	check(d.pos==before,"predictor isolated")
	step(g,-side,-side)
	check(predicted.distance_to(d.pos)<0.002,"predicted recovery")
	step(g,-side,-side,7)
	step(control,-side,-side,8)
	var actual=(d.pos-a.pos).dot(side)
	var baseline=(control.actors[3-g.owner].pos-control.actors[g.owner].pos).dot(side)
	if team==0 and side.x>0: print("Role ",role," lateral gap after 8 ticks ",snappedf(actual,0.01)," m / no inertia ",snappedf(baseline,0.01)," m")
	check(actual>baseline+0.38 and g.moves.beat==1,"created extra space")
	step(g,Vector2.UP,-side,10)
	check(d.velocity.dot(side)<0 and d.recover==0,"full recovery")
	var guarded=shift(role,team,side,false,true)
	check(not guarded.actors[3-guarded.owner].stumble,"slide limits fall")
	step(guarded,Vector2.UP,Vector2.ZERO,9)
	check(guarded.actors[3-guarded.owner].recover==0,"J plants faster")
	g=pair(role,team)
	d=g.actors[3-g.owner]
	g.control(3-g.owner,"pass")
	step(g,side,side,6)
	step(g,side,Vector2.ZERO,3)
	g.actors[g.owner].intent=-side
	g.control(g.owner,"dash")
	step(g,-side,Vector2.ZERO,7)
	check(g.moves.wrong_foot==0 and g.moves.beat==0,"read and plant")
	g=pair(role,team)
	d=g.actors[3-g.owner]
	a=g.actors[g.owner]
	g.control(3-g.owner,"pass")
	g.control(g.owner,"dash")
	step(g,Vector2.UP,Vector2.ZERO,15)
	check(g.moves.contact==1 and a.dash==0 and d.pos.y>6.27 and a.pos.y-d.pos.y>0.929,"square stop")
	step(g,side,Vector2.ZERO)
	check(a.velocity.dot(side)>0,"peel away immediately")
	g=pair(role,team)
	a=g.actors[g.owner]
	d=g.actors[3-g.owner]
	d.pos+=side*0.71
	g.control(3-g.owner,"pass")
	g.control(g.owner,"dash")
	var min_gap=INF
	for f in 14:
		step(g,Vector2.UP,Vector2.ZERO)
		min_gap=minf(min_gap,a.pos.distance_to(d.pos))
	check(min_gap>=0.929 and g.moves.contact==0 and a.pos.y<d.pos.y and (d.pos-a.pos).dot(side)>0.92,"attack outside hip")
	g=shift(role,team,side)
	g.secure(3-g.owner)
	check(g.actors[g.owner].recover==0 and g.actors[g.owner].protect==0,"turnover clears recovery")

func counter(role,team,side):
	for delay in [0,2,8]:
		var g=pair(role,team)
		step(g,side,side,9)
		step(g,-side,side,delay)
		g.actors[g.owner].intent=-side
		g.control(g.owner,"dash")
		step(g,-side,-side,8)
		var d=g.actors[3-g.owner]
		var gap=(d.pos-g.actors[g.owner].pos).dot(side)
		if delay<3:
			check(d.recover>0 and not d.stumble and gap>1.3 and g.moves.beat==1,"same tick turn, input gap %d"%delay)
		else:
			check(g.moves.wrong_foot==0,"expired first step")

func shoulder(role,brace):
	var g=pair(0,0)
	var d=g.actors[3]
	d.role=role
	d.pos=g.actors[0].pos+Vector2.UP*1.04
	if brace: g.control(3,"pass")
	g.actors[0].intent=Vector2.UP
	g.control(0,"dash")
	step(g,Vector2.UP,Vector2.ZERO)
	check(g.moves.contact==1 and g.actors[0].velocity.y>0,"normal rebound")
	return -d.velocity.y

func _init():
	c.enroll("林",7,0,0,0)
	for role in 5:
		for team in 2:
			for side in [Vector2.RIGHT,Vector2.LEFT]:
				matchup(role,team,side)
				counter(role,team,side)
	var heavy=shoulder(4,false)
	check(shoulder(0,false)>heavy and heavy>shoulder(4,true),"mass and brace reduce displacement")
	for side in [Vector2.RIGHT,Vector2.LEFT]:
		var drill=Drill.new(c,9)
		var g=drill.game
		for t in 430: drill.step(DT,Vector2.ZERO)
		check(drill.active and g.age==0,"drill waits for input")
		for t in range(-10,48):
			var stick=side if t<0 else (-side if t<5 else (Vector2.UP-side).normalized() if t<12 else Vector2.UP)
			if t==0:
				g.aim=stick
				g.action("dash")
			drill.step(DT,stick)
			if not drill.active: break
		check(drill.hits==1 and g.moves.beat==1,"drill requires actual lead")
		drill.reset_rep()
		check(drill.game.actors[3].recover==0 and drill.game.moves.beat==0,"clean retry")
		g=pair(0,0)
		g.actors[3].pos.y=3
		step(g,side,side,9)
		g.actors[0].intent=-side
		g.control(0,"dash")
		step(g,-side,side,3)
		check(g.moves.wrong_foot==0,"ignore distant defender")
		g=pair(0,0)
		g.actors[0].intent=side
		g.control(0,"dash")
		step(g,side,side,5)
		step(g,-side,side,7)
		check(g.moves.cross==1 and g.moves.beat==1,"cut during drive")
		step(g,side,-side,3)
		check(g.moves.wrong_foot==1,"cannot chain stumble")
	print("Balance checks ",checks,", failures ",failed)
	quit(1 if failed else 0)
