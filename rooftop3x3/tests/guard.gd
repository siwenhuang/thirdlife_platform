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
	check(rig.sk.get_bone_count()==23 and rig.clips.size()==30,"16 body joints + 7 face controls, 30 action slots")
	for name in ["Head","Chest","Hips","Spine","ThighR","ThighL","ShinR","ShinL","FootR","FootL","ArmR","ArmL","ElbowR","ElbowL","HandR","HandL","EyeR","EyeL","BrowR","BrowL","GazeR","GazeL","Mouth"]:
		check(rig.bones.has(name),"rig joint "+name)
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
	check(m.mode=="home" and m.arena.visible and m.arena.avatars[0].rig.role==1 and m.arena.avatars[0].rig.numbers[0].text=="29","resume own player")
	check(m.career.portable()==old,"profile unchanged")
	styles(m)
	variants(m)
	print("PG rig checks ",checks,", 30 actions + 15 position variants, failures ",failures)
	quit(1 if failures else 0)

func variants(m):
	var before=m.career.portable()
	m.edit_profile()
	m.number_field.text="82"
	m.number_field.text_changed.emit("82")
	m.lobby.preview.turn(2)
	var facing=m.lobby.preview.angle
	var meshes=[]
	for role in 5:
		m.role_field.select(role)
		m.role_field.item_selected.emit(role)
		m.look_field.select(role%4)
		m.look_field.item_selected.emit(role%4)
		var view=m.lobby.preview
		var rig=view.rig
		view.update(DT)
		var uniform=rig.sk.get_node("Uniform")
		check(rig.sk.get_child_count()==1 and rig.role==role,"only selected mesh")
		check(uniform.mesh not in meshes,"different silhouette")
		meshes.append(uniform.mesh)
		check(uniform.material_override.get_shader_parameter("hair")==Color(Guard.HAIR[role%4]),"hair")
		check(rig.numbers[1].text=="82" and is_equal_approx(view.pivot.rotation.y,facing),"draft number and view angle")
		check(rig.clips.size()==30 and view.ball.position.is_finite(),"preview animations")
	m.cancel_locker()
	check(m.career.portable()==before and m.lobby.preview.rig.role==1,"cancel keeps profile")
	for role in 5:
		m.career.role=role
		m.rebuild()
		m.home()
		check(m.lobby.preview.rig.sk.get_node("Uniform").mesh==meshes[role],"home mesh")
		m.free_play()
		var rig=m.arena.avatars[0].rig
		check(rig.sk.get_node("Uniform").mesh==meshes[role],"court mesh")
		for i in 48:
			m.game.step(DT,Vector2.RIGHT)
			m.arena.sync(m.game,DT)
			check(rig.model.is_visible_in_tree() and rig.sk.get_bone_global_pose(rig.bones.HandR).is_finite(),"moving avatar")
		pivot_test(m,false)
		pivot_test(m,true)
		if role in [0,2,3,4]:
			for side in [-1,1]: live_finish(m,role,side)
			standing_slam(m)
	var players=[]
	for i in 6:
		players.append({"nick":"測%d"%i,"number":21+i,"role":i%5,"hair":i%4,"skill":0,"rank":0})
	var match_game=m.Game.new(m.career)
	match_game.configure(players,3)
	m.rebuild(match_game)
	for i in 6:
		var rig=m.arena.avatars[i].rig
		check(rig.sk.get_node("Uniform").mesh==meshes[i%5] and rig.numbers[0].text==str(21+i),"remote seat")
		check(rig.sk.get_node("Uniform").material_override.get_shader_parameter("jersey")==Color("dc2544" if i>=3 else "1459da"),"team")

# Drive through the centre of the rim. The direction to the rim reverses
# within one tick, both during a live bounce and when gathering immediately.
func pivot_test(m,gather):
	m.retry()
	var a=m.arena.avatars[0]
	var rig=a.rig
	var g=m.game
	var peak=0.0
	var last=Vector2.ZERO
	var crossed=false
	var stance=[false,false]
	var soles=[Vector3.ZERO,Vector3.ZERO]
	var planted=0
	var skid=0.0
	var lifted=false
	for k in 80:
		if not crossed and g.actors[0].pos.y<g.RIM.y:
			crossed=true
			if gather: m.command("shot",true)
		g.step(DT,Vector2.UP)
		m.arena.sync(g,DT)
		var delta=m.arena.ball_holder.position-a.base.position
		var offset=Vector2(delta.x,delta.z)
		if k>0: peak=maxf(peak,last.distance_to(offset))
		last=offset
		for j in 2:
			var bone=rig.bones["FootR" if j==0 else "FootL"]
			var sole=rig.sk.global_transform*rig.sk.get_bone_global_pose(bone)*Vector3(0,-0.0955,0.078)
			if a.pose.pinned[j] and stance[j]:
				skid=maxf(skid,sole.distance_to(soles[j]))
				planted+=1
			if crossed and a.pose.turn_lift[j]>=0 and sole.y>0.04: lifted=true
			soles[j]=sole
			stance[j]=a.pose.pinned[j]
	check(crossed and peak<0.28,"continuous pivot dribble and gather")
	if not gather:
		check(planted>=25 and skid<0.035,"pivot stance stability")
		check(lifted,"pivot recovery lifts the shoe")

func styles(m):
	var snapshot=m.career.portable()
	var lab=m.lab
	lab.open()
	var all=lab.rig.player.get_animation_list()
	check(all.size()==45,"Blender library")
	var unique={}
	for role in 5:
		lab.role_buttons[role].pressed.emit()
		var rig=lab.rig
		check(lab.index==Guard.SPECIALS[role][0] and rig.role==role,"signature preview")
		check(lab.guest_profile().role==role,"same role in trial")
		for i in 30:
			var name=Guard.IDS[i]
			var base=rig.player.get_animation(name)
			var clip=rig.clips[i]
			if not i in Guard.SPECIALS[role]:
				check(clip==base,"shared "+name)
				continue
			var key=Guard.CODES[role]+"_"+name
			unique[key]=true
			check(clip==rig.player.get_animation(key) and is_equal_approx(clip.length,base.length),"timing "+key)
			var changed=false
			for track in clip.get_track_count():
				if clip.track_get_type(track)!=Animation.TYPE_ROTATION_3D: continue
				var ref=base.find_track(clip.track_get_path(track),Animation.TYPE_ROTATION_3D)
				if ref<0: continue
				var t=0.42*clip.length
				if clip.rotation_track_interpolate(track,t).angle_to(base.rotation_track_interpolate(ref,t))>0.07: changed=true
			check(changed,"distinct motion "+key)
			lab.select(i)
			lab.toggle_zoom()
			for j in 11:
				lab.time=clip.length*j/10.0
				lab.show_frame()
				check(lab.ball.position.is_finite() and rig.sk.get_bone_global_pose(rig.bones.Head).is_finite(),"finite special "+key)
			lab.toggle_zoom()
		check_finishes(lab)
		lab.select(0)
		lab.face_clock=2.0-rig.face_phase
		lab.show_frame()
		check(rig.sk.get_bone_pose_scale(rig.bones.EyeL).y<0.1,"blink")
		lab.face_clock+=0.2
		lab.show_frame()
		check(rig.sk.get_bone_pose_scale(rig.bones.EyeR).y>0.9,"eyes reopen")
		lab.select(29)
		lab.time=rig.clips[29].length*0.27
		lab.show_frame()
		check(rig.sk.get_bone_pose_scale(rig.bones.Mouth).y>0.7 and rig.sk.get_bone_pose_scale(rig.bones.EyeR).y<0.1,"collision response")
		lab.toggle()
		var stamp=lab.face_clock
		lab.update(0.14)
		check(lab.face_clock==stamp,"face clock paused")
		lab.toggle()
	check(unique.size()==15,"15 position-specific actions")
	lab.start(8)
	check(m.game.profile.role==4 and m.arena.avatars[0].rig.role==4,"trial as centre")
	m.pause_game()
	m.drill_menu()
	lab.exit_lab()
	check(snapshot==m.career.portable() and m.arena.avatars[0].rig.role==m.career.role,"exit restores career")

func check_finishes(lab):
	for power in [true,false]:
		lab.select(15 if power else 13)
		var rig=lab.rig
		var prev=0.0
		for f in range(-10,20):
			lab.time=(22+f)*DT
			lab.show_frame()
			var point=lab.ball.position
			var right=lab.hand("R")+rig.model.position
			var left=lab.hand("L")+rig.model.position
			if power:
				if f in [0,6,10,12]:
					for palm in [right,left]:
						var distance=point.distance_to(palm)
						check(distance>0.15 and distance<0.30,"dunk grip %d %.3f"%[f,distance])
				if f==16: check(point.distance_to(lab.hoop.position)<0.005,"dunk centred in hoop")
				if f>11: check(point.y<prev,"force through rim")
			else:
				if f==0:
					check(right.distance_to(point)<0.28 and left.distance_to(point)>0.55,"one hand lays in")
					var knee=rig.sk.get_bone_global_pose(rig.bones.ShinR).origin
					check(knee.y>rig.sk.get_bone_global_pose(rig.bones.ShinL).origin.y+0.13,"shooting knee leads")
				if f==4: check(point.distance_to(right)>0.41,"ball off fingers")
			prev=point.y
		lab.select(0)
		check(not lab.hoop.visible and rig.sk.get_bone_pose_scale(rig.bones.ArmR).is_equal_approx(Vector3.ONE),"no stale reach or hoop")

func live_finish(m,role,side):
	m.retry()
	var game=m.game
	var rig=m.arena.avatars[0].rig
	game.actors[0].pos=game.RIM+Vector2(side,1.24)
	m.arena.sync(game,1)
	m.command("shot",true)
	for f in range(-21,36):
		game.step(DT,Vector2.ZERO)
		m.arena.sync(game,DT)
		if f==0: game.good=true
		var ball=m.arena.ball_holder.position
		if role>=3 and f in [0,6,10,12,16]:
			for hand in [rig.bones.HandR,rig.bones.HandL]:
				var palm=rig.sk.global_transform*rig.sk.get_bone_global_pose(hand)*Vector3(0,-0.056,0.008)
				if f==16: check(absf(palm.y-3.05)<0.09,"hands stop at hoop")
				else: check(absf(palm.distance_to(ball)-0.22)<0.065,"both palms on live dunk")
		elif role<3 and f==0:
			var hand=rig.bones.HandR if side==1 else rig.bones.HandL
			var palm=rig.sk.global_transform*rig.sk.get_bone_global_pose(hand)*Vector3(0,-0.056,0.008)
			check(absf(palm.distance_to(ball)-0.22)<0.068 and palm.y<ball.y,"outside hand under layup")
	check(m.arena.avatars[0].pose.hip_height<0.035,"return to court")
	m.command("shot",false)

func standing_slam(m):
	m.retry()
	var g=m.game
	var old=g.profile.skill
	g.profile.skill=2
	g.actors[0].pos=g.RIM+Vector2.DOWN*2.4
	m.arena.sync(g,1)
	g.action("skill")
	g.profile.skill=old
	check(g.dunk,"standing signature dunk")
	for frame in range(1,41):
		g.step(DT,Vector2.ZERO)
		m.arena.sync(g,DT)
		if frame>g.Finish.LAND:
			check(m.arena.avatars[0].pose.hip_height<0.04,"no jump after signature landing")
