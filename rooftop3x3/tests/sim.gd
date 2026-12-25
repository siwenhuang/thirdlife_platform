extends SceneTree
const Career = preload("res://src/career.gd")
const Game = preload("res://src/match.gd")
var errors = 0

func expect(ok,what):
	if not ok:
		printerr("FAIL ",what)
		errors += 1

func run_for(g,seconds):
	for i in ceili(seconds*60):
		g.step(1.0/60,Vector2.ZERO)

func _init():
	var c = Career.new()
	expect(c.enroll("阿風",7,0,0,0),"first skill")
	expect(not c.enroll("阿風",7,0,0,1),"no free second skill")
	var g = Game.new(c,21)
	g.action("skill")
	run_for(g,0.4)
	expect(g.used and g.actors[0].pos.y<5.6,"drive")
	g.action("pass")
	run_for(g,0.65)
	expect(g.active==0 and g.owner!=0,"fixed character after pass")
	run_for(g,0.1)
	g.action("pass")
	run_for(g,0.65)
	expect(g.owner==0,"call for pass")
	g.action("shot")
	run_for(g,0.083)
	g.action("shot",false)
	expect(g.fake_time>0 and g.phase==Game.Phase.LIVE,"pump fake")
	g.setup(0)
	g.actors[3].pos = Vector2(6,0.5)
	g.action("shot")
	run_for(g,0.34)
	g.action("shot",false)
	expect(g.phase==Game.Phase.SHOT and g.pts==3,"hold shot")
	g.good=true # Force the make for the scoring boundary test.
	run_for(g,2.2)
	expect(g.scores==[3,0] and g.team==1,"score and switch")
	g.actors[0].pos = g.actors[3].pos
	g.shoot(0.72)
	g.action("shot")
	run_for(g,5.0/60)
	expect(g.phase==Game.Phase.BOARD and g.stats.blocks==1,"block")
	for frame in 155:
		if g.phase!=Game.Phase.BOARD: break
		g.step(1.0/60,g.actors[0].pos.direction_to(g.landing))
	expect(g.phase==Game.Phase.LIVE and g.actors[g.owner].pos.distance_to(g.landing)<1.2,"loose ball recovered within reach")
	g.setup(0)
	g.possession=0.01
	run_for(g,0.1)
	expect(g.phase==Game.Phase.RESET and g.next_team==1,"shot violation")
	g.setup(0)
	g.scores = [5,5]
	g.clock = 0.01
	run_for(g,0.1)
	expect(g.overtime,"overtime")
	g.actors[3].pos = Vector2(6,0.5)
	g.shoot(0.72,1)
	run_for(g,1)
	expect(g.phase==Game.Phase.FINAL and g.scores[0]==8,"golden basket")
	g.setup(1)
	g.action("pass")
	var before=g.actors[0].pos.distance_to(g.actors[3].pos)
	var start=g.actors[0].pos
	run_for(g,0.1)
	expect(g.actors[0].pos==start,"stance holds ground")
	for n in 15: g.step(1.0/60,start.direction_to(g.actors[3].pos))
	expect(g.actors[0].pos.distance_to(g.actors[3].pos)<before,"manual defensive slide")
	g.action("pass",false)
	expect(not g.guarding,"release guard")
	g.setup(0)
	g.scores=[7,8]
	g.clock=0.42
	g.overtime=false
	g.actors[3].pos=Vector2(6,0.5)
	g.action("shot")
	run_for(g,0.36)
	run_for(g,0.09)
	# Force the result only once the clock has actually released this shot.
	g.good=true
	expect(g.clock<=0 and g.phase==Game.Phase.SHOT,"wait for buzzer shot")
	run_for(g,1.0)
	expect(g.phase==Game.Phase.FINAL and g.scores==[10,8],"count buzzer shot")
	c.reward(true,g.used)
	expect(c.mastery[0]==1 and c.enroll("晨",9,1,3,1),"skill progression")
	g = Game.new(c,11)
	g.action("skill")
	expect(g.phase==Game.Phase.SHOT and g.pts==3,"three")
	c.reward(false,g.used)
	c.enroll("晨",9,1,3,2)
	g = Game.new(c,49)
	g.action("skill")
	expect(not g.used,"out of range")
	g.actors[0].pos = Vector2(1,2)
	g.action("skill")
	expect(g.dunk and g.good and g.pts==2,"dunk")
	var tmp = "user://sim_%s.cfg"%Time.get_ticks_usec()
	c.store_data(tmp)
	var saved = Career.new()
	saved.restore(tmp)
	expect(saved.games==2 and saved.skill==2 and saved.number==9 and saved.learned.size()==3 and saved.nick=="晨","save roundtrip")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(tmp))
	var wins=0
	for n in 64:
		c.role = n%5
		c.skill = n%3
		g = Game.new(c,100+n)
		for frame in 12000:
			if frame%19==0 and n%5!=0:
				if g.charge>=0.0 and n%3==1:
					g.action("shot",false)
				elif g.charge<0:
					g.action(["skill","shot","shot","pass","dash"][g.rng.randi_range(0,4)])
			g.step(1.0/60,Vector2(0,-0.3) if n%2==1 else Vector2.ZERO)
			if frame%30==0:
				expect(g.ball_position().is_finite() and g.active<3 and g.active>=0,"finite")
				if g.phase==Game.Phase.LIVE:
					expect((g.owner<3)==(g.team==0),"owner")
			if g.phase==Game.Phase.FINAL:
				break
		expect(g.phase==Game.Phase.FINAL and g.scores[0]!=g.scores[1],"match %d"%n)
		if g.scores[0]>g.scores[1]:
			wins += 1
	print("64 matches, home wins: ",wins,", failures: ",errors)
	quit(1 if errors else 0)
