extends SceneTree
const Game=preload("res://src/match.gd")
const Drill=preload("res://src/practice.gd")
const Career=preload("res://src/career.gd")
const Net=preload("res://src/net/internet.gd")
const Wire=preload("res://src/net/wire.gd")
const DT=1.0/60
var c=Career.new()
var errors=0
var count=0

func check(ok,label):
	count+=1
	if not ok:
		errors+=1
		printerr("FAIL ",label)

func step(g,n,dir=Vector2.ZERO):
	for i in n: g.step(DT,dir)

func court(role=0,bot=false):
	var g=Game.new(c,48)
	var seats=[]
	for i in 6: seats.append({"role":role,"nick":"P","number":i+1,"skill":0,"rank":1,"bot":bot and i==3})
	g.configure(seats,0)
	for i in 6: g.actors[i].enabled=i in [0,3]
	g.actors[3].pos=Vector2(5,2)
	return g

func route(id,start,delay=0):
	var rep=Drill.new(c,id)
	var g=rep.game
	var p=g.actors[0]
	g.action("dash")
	step(g,start)
	if id==11:
		g.action("dash")
		step(g,delay)
	var before=p.pos
	var ball=g.ball_position()
	g.action("shot")
	check(g.ball_position().distance_to(ball)<0.001,"no snap into gather")
	check(g.at_rim()==(id>=12),"branch "+str(id))
	var peak=0.0
	for f in 22:
		var old=p.pos
		rep.step(DT,Vector2.ZERO)
		check(old.distance_to(p.pos)<0.2,"continuous feet")
		peak=maxf(peak,ball.distance_to(g.ball_position()))
		ball=g.ball_position()
		if f==4:
			var copy=court()
			check(Wire.apply(copy,Wire.pack(g),g.notice,g.shot_kind),"accepted frame")
			check(copy.ball_position().distance_to(ball)<0.002,"restored exact ball")
		if f==7 and id==10: check(p.velocity.length()<0.01,"two feet set before jumper")
	if id==10: check(before.y>p.pos.y and before.y-p.pos.y<0.50,"brake distance")
	if id==11 and delay==0: check(p.pos.y-before.y>1.10,"L never steals retreat")
	if id>=12: check(g.release_tick-g.chain.shot_start==22,"preserve rim block window")
	g.action("shot",false)
	check(g.ball_position().distance_to(ball)<0.001,"release from hand")
	check(peak<0.52,"peak ball delta "+str(peak))
	for t in 64:
		rep.step(DT,Vector2.ZERO)
		if not rep.active: break
	check(rep.hits==1,"finish drill "+str(id)+" "+str(start)+" "+str(delay)+" "+rep.report)

func pump(g,n):
	g.control(0,"shot")
	step(g,n)
	var ball=g.ball_position()
	g.control(0,"shot",false)
	check(g.ball_position().distance_to(ball)<0.002,"pump lift continuous")

func test_reads():
	var g=court(0,true)
	g.actors[3].pos=g.actors[0].pos+Vector2.UP*1.30
	var d=g.actors[3]
	pump(g,4)
	check(d.jump<=0,"bot cannot react on button release")
	step(g,8)
	check(d.jump>0 and d.block_tick==10 and d.freeze<=0 and g.moves.bait==1,"visible read, real block")
	step(g,43)
	pump(g,4)
	step(g,12)
	check(d.jump<=0 and g.moves.bait==1,"discipline after having bitten")
	g=court()
	d=g.actors[3]
	d.pos=g.actors[0].pos+Vector2.UP*1.25
	g.control(3,"pass")
	pump(g,5)
	step(g,13)
	check(d.jump<=0 and d.freeze==0 and g.moves.bait==0,"no forced human jump")
	g.control(0,"shot")
	step(g,4)
	g.control(3,"shot")
	g.control(0,"shot",false)
	check(g.moves.bait==1 and d.jump>0,"manual early jump")
	g.control(0,"dash")
	step(g,14)
	check(absf(g.actors[0].pos.x)>0.9 and g.actors[0].pos.y<d.pos.y,"exploit airborne defender")
	g=court(0,true)
	d=g.actors[3]
	pump(g,2)
	step(g,15)
	check(d.jump==0,"no remote bite")
	g=court()
	var a=g.actors[0]
	g.control(0,"dash")
	step(g,5)
	pump(g,3)
	g.control(0,"dash")
	check(a.dash>0 and g.moves.fake==1 and a.rest>0,"one extra cut through drive recovery")
	step(g,4)
	pump(g,3)
	g.control(0,"dash")
	check(a.dash==0 and g.moves.fake==1,"no infinite dash")
	g.secure(3)
	check(g.fake_time==0 and g.chain.counter_ready,"clear on turnover")

func test_link():
	for role in 5:
		var g=court(role)
		var p=g.actors[0]
		p.pos=Game.RIM+Vector2.DOWN*3.84
		g.control(0,"dash")
		step(g,5)
		g.control(0,"shot")
		check(g.at_rim(),"running start outside static radius")
		step(g,22)
		check(g.shot_kind==1,"long stride layup")
		g=court(role)
		p=g.actors[0]
		p.pos=Game.RIM+Vector2.DOWN*3.78
		g.control(0,"dash")
		step(g,9)
		g.control(0,"shot")
		step(g,22)
		check(g.dunk==(role>=3),"power eligibility")
		g=court(role)
		p=g.actors[0]
		p.pos=Game.RIM+Vector2.DOWN*2.28
		g.control(0,"dash")
		step(g,2)
		g.control(0,"dash")
		g.control(0,"shot")
		check(not g.at_rim(),"stepback takes priority near hoop")
		step(g,22)
		g.control(0,"shot",false)
		check(g.shot_kind==0 and not g.dunk and g.moves.brake==1,"jumper stays jumper")
	var g=court()
	g.control(0,"dash")
	step(g,17)
	g.control(0,"dash")
	check(g.actors[0].stepback,"forgiving late K")
	g=court()
	g.control(0,"dash")
	step(g,22)
	g.control(0,"dash")
	check(not g.actors[0].stepback,"expired follow-up")
	var net=Net.new(c)
	net.state="play"
	net.game=court()
	net.seat=0
	g=court()
	for f in 10:
		if f in [0,3,4]:
			var key="shot" if f==4 else "dash"
			net.press(key,true,Vector2.ZERO)
			g.control(0,key)
			if key=="dash": net.press(key,false,Vector2.ZERO)
		var predicted=net.local_position(Vector2.ZERO,DT)
		step(g,1)
		check(predicted.distance_to(g.actors[0].pos)<0.02,"predict stepback to shot "+str(f))

func _init():
	c.enroll("林",7,0,0,0)
	for start in [4,7,10]:
		route(10,start)
		for delay in [0,3,6,10]: route(11,start,delay)
	for start in [9,11,13]:
		route(12,start)
		route(13,start)
	for role in 5:
		for direction in [Vector2(-0.75,1),Vector2(0.75,1)]:
			rim_path(role,direction.normalized())
	test_link()
	test_reads()
	print("Finish checks ",count,", failures ",errors)
	quit(1 if errors else 0)

func rim_path(role,direction):
	var g=court(role)
	var power=role>=3
	g.actors[0].pos=Game.RIM+direction*1.60
	g.control(0,"shot")
	var hoop=g.ball_at(Game.RIM,3.05)
	var previous=g.ball_position()
	var copy=court(role)
	for frame in range(-21,19):
		step(g,1)
		if frame==0:
			g.good=true
			check(g.shot_kind==(2 if power else 1),"release branch")
		var point=g.ball_position()
		check(previous.distance_to(point)<0.39,"continuous finish "+str(frame))
		if frame<18:
			check(Wire.apply(copy,Wire.pack(g),g.notice,g.shot_kind),"frame decoded")
			copy.chain.apply(copy,g.chain.pack(g))
			check(copy.ball_position().distance_to(point)<0.002,"same ball on receiver")
		if power:
			if frame in [1,2,3,4,5]: check(Vector2(point.x,point.z).distance_to(Game.RIM)>0.55,"outside rim on rise")
			if frame in [10,11,12]: check(point.y>3.43,"above rim before press")
			if frame>=12: check(point.y<previous.y,"power finish downward")
			if frame==16: check(point.distance_to(hoop)<0.005,"ball through centre")
		else:
			if frame==0: check(point.y<2.72 and point.distance_to(hoop)>0.56,"layup release below rim")
			if frame in [1,2,3]: check(point.y>previous.y+0.075,"immediate finger roll")
			if frame==16: check(point.y>3.5,"soft high arc")
		previous=point
