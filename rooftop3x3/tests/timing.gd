extends SceneTree
const Career = preload("res://src/career.gd")
const Game = preload("res://src/match.gd")
const Contest = preload("res://src/contest.gd")
const Drill = preload("res://src/practice.gd")
const DT=1.0/60.0
var c=Career.new()
var errors=0
var checked=0

func verify(ok,desc):
	checked+=1
	if not ok:
		printerr("FAIL ",desc)
		errors+=1

func sample(i,offset_frames,release):
	var rep=Drill.new(c,i+2)
	var g=rep.game
	for n in 175:
		if g.tick==release+offset_frames: g.action("shot")
		rep.step(DT,Vector2.ZERO)
		if not rep.active: break
	var expected=[[ -13,0],[-11,3],[-7,6]][i]
	var hit=offset_frames>=expected[0] and offset_frames<=expected[1]
	verify(g.shot_kind==i and rep.attempts==1,"kind/rep %d"%i)
	verify(hit==(g.block_by==0) and hit==(rep.hits==1),"kind %d offset %d. %s"%[i,offset_frames,rep.report])
	if hit:
		verify(Contest.in_window(i,g.block_frame,g.tick-g.actors[0].block_tick),"hand overlap")
	else:
		var off=offset_frames-clampi(offset_frames,expected[0],expected[1])
		verify(rep.report.contains(str(absi(off))+" 格") and rep.report.contains("早" if off<0 else "晚"),"timing feedback %s"%rep.report)

func _init():
	c.enroll("夏",7,0,0,0)
	for i in 3:
		var rep=Drill.new(c,i+2)
		for n in 140:
			rep.step(DT,Vector2.ZERO)
			if rep.game.release_tick>=0: break
		var tick=rep.game.release_tick
		verify(tick>60 and tick<120,"release tick")
		for offset_frames in range(-22,17):
			sample(i,offset_frames,tick)
		print("Checked 39 inputs for ",Contest.NAMES[i],", F0 at tick ",tick)
	var g=Game.new(c,16)
	g.setup(1)
	g.actors[3].pos=Vector2(0,6)
	g.actors[0].pos=Vector2(0,3)
	verify(Contest.pressure(g,3,0)==0,"outside circle")
	g.actors[0].pos=Vector2(0,4.20)
	var mid=Contest.pressure(g,3,0)
	verify(Contest.band(mid)==1,"light pressure")
	g.actors[0].pos=Vector2(0,4.90)
	var close=Contest.pressure(g,3,0)
	verify(Contest.band(close)==2,"heavy pressure")
	g.actors[0].pos=Vector2(0,7.10)
	verify(Contest.pressure(g,3,0)<mid,"defending from behind")
	g.shoot(0.72)
	g.action("shot")
	for i in 9: g.step(DT,Vector2.ZERO)
	verify(g.stats.blocks==0 and g.block_hint.contains("正面"),"rear rejection")
	g.setup(1)
	g.actors[0].pos=Vector2(0,6.5)
	g.shoot(0.72)
	g.action("shot")
	for i in 9: g.step(DT,Vector2.ZERO)
	verify(g.stats.blocks==0 and g.block_hint.contains("靠近"),"no remote block")
	g.setup(1)
	g.actors[0].pos=Vector2(0,7.8)
	g.shoot(0.72)
	for i in 10: g.step(DT,Vector2.ZERO)
	verify(g.stats.blocks==0 and g.last_pressure>0.5,"pressure alone cannot block")
	g.setup(0)
	g.actors[3].pos=Vector2(0,7.55)
	g.action("dash")
	for j in 14: g.step(DT,Vector2.UP)
	verify(g.moves.contact==1 and g.actors[0].pos.y>g.actors[3].pos.y,"square contact")
	var p=Drill.new(c,0)
	g=p.game
	g.aim=Vector2.RIGHT
	g.action("dash")
	for j in 6: p.step(DT,Vector2.RIGHT)
	for j in 14: p.step(DT,Vector2.LEFT)
	verify(g.moves.cross==1 and g.hand_side<0 and g.actors[0].pos.x<0.1,"crossover")
	p.step(DT,Vector2.ZERO)
	g.action("shot")
	for j in 100: p.step(DT,Vector2.ZERO)
	verify(g.moves.brake==1 and p.attempts==1,"brake shot")
	p=Drill.new(c,1)
	g=p.game
	g.action("shot")
	for j in 4: p.step(DT,Vector2.ZERO)
	g.action("shot",false)
	g.action("dash")
	for j in 22: p.step(DT,Vector2.ZERO)
	verify(g.moves.fake==1 and g.actors[0].pos.y<g.actors[3].pos.y,"fake and drive")
	p=Drill.new(c,5)
	g=p.game
	g.action("pass")
	for j in 69: p.step(DT,Vector2.ZERO)
	verify(g.box_credit>0 and g.box_target==5,"body box out")
	g.action("shot")
	for j in 45: p.step(DT,Vector2.ZERO)
	verify(p.attempts==1 and p.hits==1 and g.moves.box==1,"jump for rebound")
	g=Game.new(c,2)
	g.owner=1
	g.give(0)
	g.action("shot")
	for j in 57: g.step(DT,Vector2.ZERO)
	verify(g.moves["catch"]==1,"buffered catch and shoot")
	print("Total checks ",checked,", failures ",errors)
	quit(1 if errors else 0)

