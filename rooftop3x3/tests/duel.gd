extends SceneTree
const Game=preload("res://src/match.gd")
const Career=preload("res://src/career.gd")
const Contest=preload("res://src/contest.gd")
const Practice=preload("res://src/practice.gd")
const Wire=preload("res://src/net/wire.gd")
const Snapshot=preload("res://src/net/snapshot.gd")
const DT=1.0/60
var c=Career.new()
var count=0
var errors=0

func check(ok,desc):
	count+=1
	if not ok:
		errors+=1
		printerr("FAIL ",desc)

func players():
	var g=Game.new(c,97)
	var rows=[]
	for i in 6: rows.append({"nick":"P","number":10+i,"role":1,"skill":0,"rank":1})
	g.configure(rows,0)
	g.actors[0].pos=Vector2(0,3.85)
	g.actors[3].pos=Vector2(0,2.46)
	g.actors[5].pos=Vector2(5,1.2)
	return g

func step(g,n):
	for t in n: g.step(DT,Vector2.ZERO)

func drive(late,press):
	var g=players()
	g.control(0,"shot")
	for t in 54:
		if late and t==14: g.control(0,"dash")
		if t==15: g.control(0,"shot",false)
		if t==press: g.control(3,"shot")
		g.step(DT,Vector2.ZERO)
		if g.block_by>=0: break
	return g

func _init():
	c.enroll("夏",7,0,0,0)
	for late in [false,true]:
		for press in range(2,49):
			var trial=drive(late,press)
			var hit=(press>=28 and press<=41) if late else (press>=11 and press<=25)
			check((trial.block_by==3)==hit,"branch %s input %d block %d"%[late,press,trial.block_by])
			check(trial.release_tick==(40 if late else 22),"release tick")
			if hit: check(Contest.in_window(trial.shot_kind,trial.block_frame,trial.tick-press),"contact window")
	var g=players()
	var mirror=players()
	g.control(0,"shot")
	mirror.control(0,"shot")
	g.control(0,"dash")
	for i in 21:
		check(g.ball_position().is_equal_approx(mirror.ball_position()),"identical gather "+str(i))
		step(g,1)
		step(mirror,1)
	step(g,3)
	check(g.at_rim() and g.shot_kind==Contest.Kind.REVERSE,"reverse committed")
	var frame=Snapshot.encode(g)
	check(Snapshot.apply(mirror,frame,"") and mirror.ball_position().distance_to(g.ball_position())<0.002,"LAN motion")
	mirror=players()
	check(Wire.apply(mirror,Wire.pack(g),"",g.shot_kind) and mirror.at_rim() and mirror.shot_kind==Contest.Kind.REVERSE,"web restore")
	g.control(0,"pass")
	step(g,16)
	check(g.phase==Game.Phase.SHOT and g.release_tick==40,"no late pass")
	g=players()
	g.control(0,"shot")
	step(g,13)
	g.actors[0].intent=Vector2.RIGHT
	g.control(0,"pass")
	g.control(0,"shot",false)
	check(g.phase==Game.Phase.PASS and g.receiver==2 and g.origin.y>1.8,"kick out")
	step(g,30)
	check(g.owner==2 and g.charge<0 and g.release_tick<0,"pass never fires")
	g=players()
	g.control(0,"shot")
	step(g,5)
	g.control(0,"shot",false)
	check(g.charge<0 and g.fake_time>0,"fake still available")
	g=players()
	g.actors[0].role=4
	g.actors[0].pos=Vector2(0,3)
	g.control(0,"shot")
	step(g,22)
	check(g.shot_kind==Contest.Kind.SLAM and g.dunk,"power finish at rim")
	g=players()
	g.possession=0.5
	g.control(0,"shot")
	g.control(0,"dash")
	step(g,33)
	check(g.phase==Game.Phase.RESET and g.release_tick<0,"second beat costs clock")
	g=players()
	g.control(0,"dash")
	step(g,2)
	g.control(0,"dash")
	var before=g.actors[0].pos.distance_to(Game.RIM)
	step(g,10)
	check(g.actors[0].pos.distance_to(Game.RIM)>before+0.9 and g.stop_window>0,"step back creates space")
	g=players()
	g.actors[1].pos=Vector2(-2,4)
	g.actors[4].pos=Vector2(-3.10,4)
	g.control(1,"skill")
	step(g,5)
	check(not g.screening(1),"no instant screen")
	step(g,1)
	check(g.screening(1),"planted screen")
	g.actors[4].intent=Vector2.RIGHT
	step(g,12)
	check(g.actors[4].pos.x<=-3.07 and absf(g.actors[1].pos.x+2)<0.001,"screen absorbs pursuit")
	g.actors[1].intent=Vector2.UP
	g.control(1,"dash")
	step(g,2)
	check(not g.screening(1) and g.actors[1].pos.y<3.8,"roll out")
	g=players()
	g.control(1,"skill")
	step(g,7)
	g.give(1)
	check(not g.actors[1].guard and g.actors[1].plant==0,"no stance after pass")
	var rep=Practice.new(c,6)
	rep.game.action("shot")
	for i in 14: rep.step(DT,Vector2.ZERO)
	rep.game.action("pass")
	for i in 25: rep.step(DT,Vector2.ZERO)
	check(rep.hits==1 and rep.attempts==1,"kick drill")
	rep=Practice.new(c,7)
	var patterns={}
	for n in 10:
		for i in 165:
			g=rep.game
			if g.at_rim() and g.gather_frame()==(34 if g.counter else 17):
				patterns[g.counter]=1
				g.action("shot")
			rep.step(DT,Vector2.ZERO)
			if not rep.active: break
		check(rep.hits==n+1,"defensive read "+rep.report)
		rep.reset_rep()
	check(patterns.size()==2,"drill uses both endings")
	g=players()
	g.actors[3].pos=g.actors[0].pos+Vector2(0.98,0)
	var near_hand=g.steal_chance(3)
	g.actors[3].pos=g.actors[0].pos-Vector2(0.98,0)
	check(near_hand>g.steal_chance(3)+0.35,"exposed ball side")
	g.actors[3].pos=g.actors[0].pos+Vector2.DOWN
	check(g.steal_chance(3)==0,"no reach through back")
	for seed_id in 20:
		rep=Practice.new(c,8)
		g=rep.game
		g.rng.seed=seed_id+61
		var valid=true
		for frame_id in 7800:
			if not rep.active: break
			if g.owner not in [0,3] or not g.ball_position().is_finite(): valid=false
			if frame_id%36==0:
				if g.charge<0 and g.phase==g.Phase.LIVE: g.action("shot")
			if frame_id%36==22: g.action("shot",false)
			rep.step(DT,Vector2.UP if frame_id%60<22 else Vector2.ZERO)
		check(valid and rep.attempts==1 and g.phase==g.Phase.FINAL and g.scores[0]!=g.scores[1],"full duel "+str(seed_id))
		check(g.scores.max()>=5 or g.clock<=0,"score or time")
	print("Duel checks ",count,", failures ",errors)
	quit(1 if errors else 0)
