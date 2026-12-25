extends SceneTree
# Camera framing, impact pause and draw batching. None may alter the match.
const Main=preload("res://src/main.gd")
const Game=preload("res://src/match.gd")
const DT=1.0/60.0
var checks=0
var failures=0

func check(ok,why):
	checks+=1
	if not ok:
		failures+=1
		printerr("FAIL ",why)

func _initialize(): call_deferred("run")

func meshes(node):
	var n=int(node is MeshInstance3D)
	for c in node.get_children(): n+=meshes(c)
	return n

func settle(m):
	for i in 240: m.arena.juice.aim(m.game,DT,true)
	m.arena.juice.place()

func run():
	var m=Main.new()
	m.test_mode=true
	root.add_child(m)
	m.set_physics_process(false)
	await process_frame
	var j=m.arena.juice
	check(is_equal_approx(m.arena.cam.size,22.5) and absf(j.pan)<0.001,"menu keeps the wide view")
	check(meshes(m.arena)<170,"static parts are batched: %d"%meshes(m.arena))
	m.start()
	var g=m.game
	for x in [-7.13,-4.0,0.0,4.0,7.13]:
		for z in [0.45,3.0,6.0,9.0,10.54]:
			g.actors[0].pos=Vector2(x,z)
			settle(m)
			var foot=m.arena.cam.unproject_position(Vector3(x,0,z))
			var top=m.arena.cam.unproject_position(j.BOARD_TOP)
			check(foot.x>193 and foot.x<1087 and foot.y<612,"player in view %s at %s"%[foot,Vector2(x,z)])
			check(top.y>80 and top.y<110 and top.x>300 and top.x<980,"hoop in view %s"%top)
			for p in g.actors:
				var at=m.arena.cam.unproject_position(Vector3(p.pos.x,0,p.pos.y))
				check(at.x>20 and at.x<1260 and at.y<720,"teammates in view %s"%at)
			var sky=m.arena.juice.sky
			check(sky.position.x<=0.01 and sky.position.y<=0.01 and sky.position.x+sky.size.x>=1279.9,"sky covers the screen")
	# The same seeded match, with and without the local impact pause.
	var logs=[]
	for paused in [false,true]:
		m.start()
		g=m.game
		g.rng.seed=91
		var frames=0
		var held=0
		while g.tick<4200 and frames<9000 and g.phase!=Game.Phase.FINAL:
			frames+=1
			if m.arena.juice.holding(DT):
				held+=1
				if paused: continue
			g.step(DT,Vector2.ZERO)
			m.arena.sync(g,DT)
		logs.append([g.tick,g.scores.duplicate(),g.rng.state,g.actors[0].pos,g.actors[4].pos])
		check(held>0 and held<frames*0.03,"pause is rare: %d / %d"%[held,frames])
	check(logs[0]==logs[1],"impact pause never changes a match")
	m.start()
	g=m.game
	g.shoot(0.72)
	g.good=false
	for i in 2: m._physics_process(DT)
	g.deflect(3)
	m._physics_process(DT)
	var frozen=g.tick
	for i in 5: m._physics_process(DT)
	check(g.tick==frozen,"block holds five frames")
	m._physics_process(DT)
	check(g.tick==frozen+1,"play resumes")
	check(m.arena.juice.bits.size()>0 and m.arena.juice.bits.size()<=96,"bounded particles")
	m.abandon()
	check(is_equal_approx(m.arena.cam.size,22.5) and m.arena.juice.bits.is_empty(),"leaving clears effects")
	print("Feedback checks %d, failures %d"%[checks,failures])
	quit(1 if failures else 0)
