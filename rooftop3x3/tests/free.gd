extends SceneTree
const Main=preload("res://src/main.gd")
const DT=1.0/60
var checks=0
var failures=0
var m
func _initialize(): call_deferred("run")
func check(ok,label):
	checks+=1
	if not ok:
		failures+=1
		if failures<12: printerr("FAIL ",label)
func step(n):
	for j in n: m._physics_process(DT)
func click(x,y):
	for b in m.panel.get_children():
		if b is Button and b.get_global_rect().has_point(Vector2(x,y)):
			b.pressed.emit()
			return
	check(false,"no button at %s"%Vector2(x,y))
func tap(id):
	var pos=m.buttons[id].get_global_rect().get_center()
	m.pointer(7,pos,true,false)
	m.pointer(7,pos,false,false)
func run():
	m=Main.new()
	m.test_mode=true
	root.add_child(m)
	m.set_physics_process(false)
	await process_frame
	var save=m.career.portable()
	m.net_ui.public_mode=true
	m.home()
	click(319,450)
	check(m.mode=="locker" and m.net_ui.pending_action=="host","new host onboarding")
	m.cancel_locker()
	click(405,475)
	check(m.mode=="join","dedicated invite")
	m.net_ui.pin.text="1"
	m.net_ui.join()
	check(m.mode=="join" and m.net_ui.room==null,"incomplete invite")
	m.net_ui.leave()
	click(235,367)
	var p=m.practice
	var g=m.game
	check(m.mode=="play" and g.drill==g.FREE and p.active,"first click with no profile")
	check(m.arena.visible and m.arena.cam.cull_mask!=0 and m.arena.avatars[0].base.is_visible_in_tree(),"visible half court")
	for i in range(1,6): check(not g.actors[i].enabled and not m.arena.avatars[i].base.visible,"solo")
	check(not m.buttons["pass"].visible and m.buttons.fake.visible,"no empty pass")
	check(m.buttons.shot.get_global_rect().has_point(Vector2(1160,612)),"main action bottom right")
	tap("fake")
	check(g.fake_time>0 and g.charge<0,"dedicated fake")
	for i in 8000: p.step(DT,Vector2.ZERO)
	check(g.phase==g.Phase.LIVE and g.possession==18 and g.clock==120,"no game or possession clock")
	for i in 9:
		m.command("shot",true)
		step(22 if i<8 else 14)
		m.command("shot",false)
		check(g.phase==g.Phase.SHOT,"release")
		g.good=i!=7
		step(56)
		check(g.phase==g.Phase.RESET and p.attempts==i+1,"exactly one shot counted")
		step(48)
		check(g.phase==g.Phase.LIVE and g.owner==0 and g.team==0 and g.ball_position().is_finite(),"auto return")
	check(p.hits==8 and p.best==7 and p.streak==1 and g.scores[0]>11 and p.report.contains("偏早"),"no score cap and remembers timing")
	for i in 6:
		m.free_ui.move_to(i)
		check(m.game.actors[0].pos==p.SPOTS[i] and p.hits==8,"warp without losing stats")
	m.command("shot",true)
	step(45)
	m.command("shot",false)
	step(82)
	check(p.attempts==10 and p.report.contains("上籃"),"layup auto return")
	m.pause_game()
	m.free_ui.move_to(1)
	check(m.mode=="play" and m.game.actors[0].pos.distance_to(g.RIM)>g.ARC,"pause to corner")
	m.free_ui.restart()
	check(m.practice.attempts==0 and m.practice.best==0,"reset session")
	check_contacts()
	m.abandon()
	check(m.mode=="home" and m.career.portable()==save,"save isolated")
	m.begin_drill(2)
	check(not m.free_ui.home_button.visible and m.buttons.shot.text.contains("火鍋"),"defense changes")
	var pos=m.buttons["pass"].get_global_rect().get_center()
	m.pointer(9,pos,true,false)
	m.game.setup(0)
	m.update_hud()
	m.pointer(9,pos,false,false)
	check(m.pressed_by["pass"].is_empty() and m.fingers.is_empty(),"possession switch releases original binding")
	m.abandon()
	click(1025,198)
	click(945,617)
	check(m.mode=="home" and not m.career.learned.is_empty(),"save profile returns home")
	click(428,608)
	check(m.mode=="growth","growth")
	m.gym.cancel()
	click(631,607)
	check(m.mode=="kit","kit")
	print("Free court checks ",checks,", failures ",failures)
	quit(1 if failures else 0)

func check_contacts():
	var a=m.arena.avatars[0]
	var rig=a.rig
	var g=m.game
	var skid=[]
	var touch=[]
	var last=[Vector3.ZERO,Vector3.ZERO]
	var pinned=[false,false]
	for k in 80:
		g.step(DT,Vector2.RIGHT)
		m.arena.sync(g,DT)
		for j in 2:
			var side="R" if j==0 else "L"
			var foot=rig.sk.global_transform*rig.sk.get_bone_global_pose(rig.bones["Foot"+side])
			var sole=foot*Vector3(0,-0.0955,0.078)
			if a.pose.pinned[j] and pinned[j]: skid.append(sole.distance_to(last[j]))
			pinned[j]=a.pose.pinned[j]
			last[j]=sole
			if absf(g.dribble_phase()-0.5)<0.10 and g.dribble_hand()*(1.0 if j==0 else -1.0)>0.95:
				var wrist=rig.sk.global_transform*rig.sk.get_bone_global_pose(rig.bones["Hand"+side])
				var palm=wrist*Vector3(0,-0.056,0.008)
				touch.append(absf(m.arena.ball_holder.position.distance_to(palm)-0.265))
	check(skid.size()>20 and skid.reduce(func(x,y): return x+y)/skid.size()<0.008,"planted shoe average")
	check(touch.size()>10 and touch.max()<0.012,"visible hand on rising ball")
	var player=g.actors[0]
	g.Balance.Rhythm.hit(player,Vector2.LEFT,0.9)
	step(3)
	check(a.pose.recoil.x< -0.45 and player.freeze==0,"absorbs impact without stun")
	step(26)
	check(a.pose.recoil.length()<0.02,"returns to balance")
