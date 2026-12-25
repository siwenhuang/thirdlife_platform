extends SceneTree
const Game=preload("res://src/match.gd")
const Career=preload("res://src/career.gd")
const Net=preload("res://src/net/internet.gd")
const Snap=preload("res://src/net/snapshot.gd")
const DT=1.0/60
var c=Career.new()
var count=0
var errors=0

func check(ok,label):
	count+=1
	if not ok:
		printerr("FAIL ",label)
		errors+=1

func court(role=0):
	var g=Game.new(c,14)
	var seats=[]
	for i in 6: seats.append({"role":role,"nick":"P","number":i+1,"skill":0,"rank":1})
	g.configure(seats,0)
	return g

func move(g,i,d,n):
	g.actors[i].intent=d
	for j in n: g.step(DT,Vector2.ZERO)

func latency(delay,jitter=false):
	var g=court()
	var n=Net.new(c)
	n.game=court()
	n.seat=0
	n.state="play"
	var history=[]
	var last_seq=0
	var age=0
	var last=Vector2.ZERO
	var peak=0.0
	for frame in 55:
		var dir=Vector2.RIGHT if frame<5 else (Vector2.LEFT if frame<12 else (Vector2.RIGHT if frame<16 else Vector2.ZERO))
		var lag=delay+([0,1,2,0,-1,1][frame%6] if jitter else 0)
		var sample=frame-lag
		if sample>=0 and sample+1>n.game.tick and frame%2==0 and (not jitter or frame%10!=4):
			var h=history[sample]
			Snap.apply(n.game,h[0],"")
			n.read_bursts([h[1]])
			n.last_ack=h[2]
			n.ack_ticks=h[3]
		n.tick+=1
		n.move(dir)
		g.actors[0].intent=dir
		if frame==0:
			n.press("dash",true,dir)
			g.control(0,"dash")
		if frame==1:
			n.press("dash",false,dir)
			g.control(0,"dash",false)
		var before=n.game.actors[0].pos
		var visual=n.local_position(dir,DT)
		if frame==0: check(visual.x>0.15,"immediate burst preview")
		if frame==5: check(visual.x<last.x,"instant cross preview")
		check(n.game.actors[0].pos==before,"preview mutated authority")
		g.step(DT,Vector2.ZERO)
		var p=g.actors[0]
		var state=[0,roundi(p.burst.x*1000),roundi(p.burst.y*1000),roundi(p.cut_time*60),roundi(p.last_cut*60),p.cut_used,p.directed,p.stepback]
		if last_seq!=n.serial: age=0
		last_seq=n.serial
		age+=1
		history.append([Snap.encode(g),state,last_seq,age])
		peak=maxf(peak,visual.distance_to(p.pos))
		last=visual
	print("Variable " if jitter else "Fixed ","RTT ",delay," ticks / peak error ",snappedf(peak,0.001)," m / final ",snappedf(last.distance_to(g.actors[0].pos),0.001))
	check(peak<0.24,"bounded cross error")
	check(last.distance_to(g.actors[0].pos)<0.005,"settled")

func _init():
	c.enroll("夏",7,0,0,0)
	for role in 5:
		var g=court(role)
		var p=g.actors[0]
		p.intent=Vector2.RIGHT
		g.control(0,"dash")
		move(g,0,Vector2.RIGHT,5)
		var start=p.pos
		move(g,0,Vector2.LEFT,1)
		check(g.moves.cross==1 and p.pos.x<start.x,"plant on direction change")
		move(g,0,Vector2.LEFT,6)
		move(g,0,Vector2.RIGHT,1)
		check(g.moves.cross==2 and p.velocity.x>0,"double cross")
		move(g,0,Vector2.ZERO,2)
		check(p.dash==0 and p.velocity.is_zero_approx(),"brake out of burst")
		g.setup(0)
		p.intent=Vector2.RIGHT
		g.control(0,"dash")
		move(g,0,Vector2.RIGHT,4)
		move(g,0,Vector2.LEFT,3)
		g.control(0,"dash")
		move(g,0,Vector2.LEFT,1)
		check(p.stepback and p.velocity.y>0 and g.stop_window>0,"cross into retreat")
		var duration=p.dash
		g.control(0,"dash")
		check(p.dash==duration,"no retreat reset")
		g.setup(0)
		var crosses=g.moves.cross
		p.intent=Vector2.UP
		g.control(0,"dash")
		move(g,0,Vector2.UP,3)
		move(g,0,Vector2(1,-1).normalized(),3)
		check(p.velocity.x>4 and p.velocity.y<0 and g.moves.cross==crosses,"45 degree steering without hand spam")
		move(g,0,Vector2.LEFT,5)
		move(g,0,Vector2.RIGHT,8)
		move(g,0,Vector2.LEFT,12)
		check(p.dash==0,"no infinite burst")
		g.setup(0)
		var prev=g.ball_position()
		var low=10.0
		for f in 18:
			move(g,0,Vector2.LEFT,1)
			var ball=g.ball_position()
			low=minf(low,ball.y)
			check(prev.distance_to(ball)<0.42 and ball.y>=0.20,"continuous crossover")
			prev=ball
		check(low<0.36 and prev.x<p.pos.x and g.hand_side<0,"low bounce and outside hand")
		g.setup(0)
		var mark=g.actors[3]
		g.control(3,"pass")
		var old=mark.pos
		move(g,3,Vector2.ZERO,12)
		check(mark.pos==old,"no guard drift")
		move(g,3,Vector2.RIGHT,3)
		check(mark.velocity.length()>mark.speed()*0.91,"slide acceleration")
		move(g,3,Vector2.LEFT,2)
		check(mark.velocity.x<0,"slide reversal")
		move(g,3,Vector2.ZERO,2)
		check(mark.velocity.is_zero_approx(),"plant guard")
		g.control(3,"skill")
		move(g,3,Vector2.LEFT,4)
		move(g,3,Vector2.RIGHT,1)
		check(mark.velocity.x>0,"chase steering")
		g.control(3,"dash")
		move(g,3,Vector2.LEFT,1)
		check(mark.hand>0 and mark.rest>0 and mark.freeze==0 and mark.velocity.x<0,"swipe out of chase")
		var hand=mark.hand
		g.control(3,"dash")
		check(mark.hand==hand,"cannot spam steal")
		g.setup(0)
		g.control(3,"dash")
		g.control(3,"skill")
		check(mark.dash>0 and mark.hand>0,"chase after missed swipe")
		g.setup(0)
		mark.pos=p.pos+Vector2.UP*1.02
		g.control(3,"pass")
		p.intent=Vector2.UP
		g.control(0,"dash")
		move(g,0,Vector2.UP,1)
		check(p.dash==0 and p.pos.y>mark.pos.y and p.freeze==0,"square drive rejected")
		move(g,0,Vector2.RIGHT,1)
		check(p.velocity.x>0,"unlocked tangent")
		g.setup(0)
		mark.pos=p.pos+Vector2.UP*1.12
		mark.intent=Vector2.ZERO
		g.control(3,"skill")
		move(g,3,Vector2.ZERO,1)
		check(mark.dash==0 and mark.velocity.is_zero_approx(),"no auto overshoot")
	for delay in [2,4,6,8]:
		latency(delay)
		latency(delay,true)
	print("Handling checks ",count,", failures ",errors)
	quit(1 if errors else 0)
