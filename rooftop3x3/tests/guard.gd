extends SceneTree
const Main=preload("res://src/main.gd")
const Guard=preload("res://src/guard.gd")
const DT=1.0/60
var failures=0
var checks=0
func check(ok,label):
	checks+=1
	if not ok:
		failures+=1
		if failures<10: printerr("FAIL ",label)

func _initialize(): call_deferred("run")
func run():
	var m=Main.new()
	m.test_mode=true
	root.add_child(m)
	m.set_physics_process(false)
	await process_frame
	m.career.enroll("測",29,1,2,2)
	m.rebuild()
	var old=m.career.portable()
	m.lab.open()
	await process_frame
	var lab=m.lab
	var rig=lab.rig
	check(rig.sk.get_bone_count()==16 and rig.clips.size()==30,"16 bones and all 30 actions")
	var unique={}
	for id in 30:
		lab.select(id)
		var clip=rig.clips[id]
		check(clip.length>0.17 and clip.get_track_count()>=8,"animated "+Guard.IDS[id])
		var fingerprint=[]
		for j in 13:
			lab.time=clip.length*j/12.0
			lab.show_frame()
			check(lab.ball.position.is_finite(),"ball pose")
			for bone in rig.sk.get_bone_count():
				var pose=rig.sk.get_bone_global_pose(bone)
				if not pose.is_finite(): check(false,"invalid bone "+Guard.IDS[id])
				fingerprint.append(pose.basis.y.snapped(Vector3.ONE*0.01))
		unique[hash(fingerprint)]=true
	check(unique.size()==30,"distinct poses")
	lab.select(0)
	lab.step()
	check(lab.paused and is_equal_approx(lab.time,DT),"frame step")
	lab.slower()
	lab.toggle()
	lab.update(DT)
	check(is_equal_approx(lab.time,1.5*DT),"half speed")
	lab.turn(1)
	check(lab.pivot.rotation.y>0,"turntable")
	lab.start(8)
	await process_frame
	check(m.mode=="play" and m.game.drill==8 and m.game.profile.nick=="林曜","direct 1v1")
	var a=m.arena.avatars[0]
	check(a.rig!=null and not a.body.visible and a.rig.model.is_visible_in_tree(),"one visible PG")
	m.game.aim=Vector2.RIGHT
	m.track_direction(KEY_D,true)
	m.game.action("dash")
	for f in 3: m._physics_process(DT)
	check(a.rig.current==3 and a.base.position.x>0.2,"burst drives the rig")
	m.track_direction(KEY_A,true)
	m._physics_process(DT)
	check(a.rig.current==6,"cross left")
	m.game.action("shot")
	m._physics_process(DT)
	check(a.rig.current==10,"shot gather")
	m.pause_game()
	m.drill_menu()
	await process_frame
	check(m.mode=="guard_lab","return to lab")
	lab.select(15)
	lab.drill()
	check(m.practice.index==13 and m.arena.avatars[0].rig!=null,"slam drill")
	m.retry()
	m.pause_game()
	m.drill_menu()
	lab.exit_lab()
	check(m.mode=="home" and m.arena.visible and m.arena.avatars[0].rig==null,"resume own player")
	check(m.career.portable()==old,"profile unchanged")
	print("PG rig checks ",checks,", 30 distinct actions, failures ",failures)
	quit(1 if failures else 0)
