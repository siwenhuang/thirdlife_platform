extends SceneTree
const Game=preload("res://src/match.gd")
const Career=preload("res://src/career.gd")
const DT=1.0/60
var checks=0
var errors=0
var c=Career.new()

func check(ok,label):
	checks+=1
	if not ok:
		printerr("FAIL ",label)
		errors+=1

func step(g,n):
	for i in n: g.step(DT,Vector2.ZERO)

func seats(g,bots):
	var roster=[]
	for i in 6:
		roster.append({"nick":"P","number":i+1,"skill":0,"role":[0,1,4][i%3],"bot":i in bots,"rank":1})
	g.configure(roster,0)

func coverage():
	var g=Game.new(c,13)
	seats(g,[4,5])
	g.actors[0].pos=Vector2(0,4)
	g.actors[3].pos=Vector2(-3.3,6)
	g.actors[5].pos=Vector2(0.8,2.8)
	var manual=g.actors[3].pos
	step(g,1)
	check(g.tactics.marks[5]==0 and g.tactics.marks[3]==2 and g.tactics.helps==1,"rim help trades assignments")
	step(g,10)
	check(g.actors[3].pos==manual and g.actors[3].jump==0 and not g.actors[3].guard,"no CPU input to human")
	check(g.tactics.switches==1,"no switch oscillation")
	g.setup(0)
	check(g.tactics.marks==[3,4,5,0,1,2],"reset assignments")
	g=Game.new(c,2001)
	step(g,102)
	check(g.screening(2) and g.tactics.screens==1,"big plants")
	var before=g.actors[2].pos.distance_to(g.RIM)
	step(g,55)
	check(not g.screening(2) and g.tactics.rolls==1 and g.actors[2].pos.distance_to(g.RIM)<before-1.4,"roll toward rim")
	g.secure(3)
	check(g.tactics.cut==-1 and g.tactics.pick==-1 and g.tactics.rolling==-1,"clear routes on turnover")
	g.give(4)
	step(g,1)
	check(g.tactics.cut==3 and g.tactics.spots[3].distance_to(g.RIM)<2,"pass and cut")
	g.setup(1)
	g.actors[3].pos=Vector2(0,3.5)
	g.actors[0].pos=Vector2(0,2.4)
	g.actors[4].pos=Vector2(-6,5)
	g.actors[1].pos=Vector2(-1.1,3)
	g.actors[2].pos=Vector2(4,3)
	g.tactics.decide(g)
	check(g.cpu_pass==4 and g.tactics.kickouts>0,"read open wing")
	step(g,17)
	check(g.phase==Game.Phase.PASS and g.receiver==4,"drive then kick")

func opening():
	var blocks=0
	var makes=0
	for seed0 in range(2001,2065):
		var g=Game.new(c,seed0)
		g.action("shot")
		step(g,22)
		g.action("shot",false)
		check(g.last_pressure>0 and g.pts==3,"no free opening three")
		step(g,7)
		blocks+=int(g.block_by>=0)
		makes+=int(g.block_by<0 and g.good)
		check(g.tactics.heat[0]==1,"notice fast three")
		g.setup(0)
		check(g.tactics.heat[0]==1,"remember between possessions")
	check(blocks>0 and blocks<55 and makes>0 and makes<37,"mixed outcomes")
	print("64 immediate shots, blocks ",blocks,", makes ",makes)

func loose():
	var g=Game.new(c,24)
	seats(g,[])
	g.shoot(0.72)
	g.deflect(3)
	g.landing=Vector2(2,9)
	step(g,40)
	check(g.phase==Game.Phase.BOARD and g.ball_position().y<0.21,"no distant pickup")
	g.control(1,"dash")
	check(g.actors[1].dash==0,"no remote dive")
	g.control(0,"dash")
	step(g,5)
	check(g.actors[0].pos.x>0.75 and g.actors[0].diving,"committed floor dive")
	step(g,9)
	check(g.phase==Game.Phase.LIVE and g.owner==0 and not g.actors[0].diving and g.actors[0].rebounds==0,"recover by reach")
	g.setup(0)
	g.shoot(0.72)
	g.deflect(3)
	g.landing=Vector2(6.5,9.4)
	step(g,154)
	check(g.phase==Game.Phase.RESET and g.next_team==1,"unclaimed ball cannot stall overtime")
	g.setup(0)
	g.phase=Game.Phase.BOARD
	g.landing=Vector2(0,3)
	g.actors[2].pos=Vector2(-0.6,3)
	g.actors[5].pos=Vector2(0.6,3)
	for i in [2,5]:
		g.actors[i].jump=0.31
		g.actors[i].rebounding=true
	g.resolve()
	check(g.phase==Game.Phase.BOARD and g.loose_tips==1 and g.landing.distance_to(Vector2(0,3))>1.4,"tip under simultaneous challenge")
	step(g,28)
	check(g.phase==Game.Phase.LIVE and g.resolved_boards==2,"only one extra tip")

func putback():
	for keep in [true,false]:
		var g=Game.new(c,12)
		seats(g,[])
		g.actors[2].pos=Vector2(0,2.8)
		g.phase=Game.Phase.BOARD
		g.duration=0.31
		g.landing=g.actors[2].pos
		g.control(2,"shot")
		if not keep: g.control(2,"shot",false)
		step(g,30)
		check(g.owner==2 and g.actors[2].rebounds==1,"regular offensive board")
		check(g.at_rim()==keep,"only a held button commits to putback")

func _init():
	c.enroll("晨",7,1,1,0)
	coverage()
	opening()
	loose()
	putback()
	print("Tactics checks ",checks,", failures ",errors)
	quit(1 if errors else 0)
