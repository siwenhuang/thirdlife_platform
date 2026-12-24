extends SceneTree
const Main = preload("res://src/main.gd")
var failures=0
const DT=1.0/60.0

func check(ok,why):
	if not ok:
		failures+=1
		printerr("FAIL ",why)

func _initialize():
	call_deferred("run")

func run():
	var m=Main.new()
	m.test_mode=true
	root.add_child(m)
	m.set_physics_process(false)
	await process_frame
	m.drill_menu()
	for i in 6:
		m.begin_drill(i)
		check(m.training.visible,"practice overlay")
		check(m.arena.pressure_root.visible==(i>0),"circle visibility")
		if i>=2 and i<=4:
			check(m.timeline.visible and m.arena.marked==0,"my coverage")
			m.toggle_speed()
			for j in 200: m._physics_process(DT)
			check(m.game.tick==100,"half speed")
			m.toggle_speed()
			m._physics_process(DT)
			check(m.game.tick==100,"frame lock")
			for j in 8: m.advance_one()
			check(m.game.tick==108 and m.timeline_title.text.contains("-2 格"),"pre-release counter")
			m.pointer(2,Vector2(1160,610),true,false)
			m.pointer(2,Vector2(1160,610),false,false)
			for j in 16:
				m.advance_one()
				if not m.practice.active: break
			check(m.practice.hits==1,"valid block")
			check(m.hand_bar.visible and m.arena.block_glint.visible,"impact feedback")
			m.retry()
			check(m.game.tick==0 and m.practice.hits==1,"retry")
			m.toggle_speed()
		elif i==1:
			check(m.arena.marked==3 and m.arena.live_coverage>0.55,"front pressure")
			m.game.actors[3].pos=Vector2(0,1.6)
			m.arena.sync(m.game,DT)
			check(m.arena.live_coverage==0,"out of zone")
		for j in 175:
			m._physics_process(DT)
		m.pause_game()
		check(m.mode=="pause","pause drill")
		m.drill_menu()
	m.abandon()
	m.start()
	check(not m.training.visible and m.practice==null and m.career.games==0,"no career reward")
	check(m.arena.avatars[5].base.visible,"all six players visible")
	m.abandon()
	print("Practice and 3D feedback failures: ",failures)
	quit(1 if failures else 0)
