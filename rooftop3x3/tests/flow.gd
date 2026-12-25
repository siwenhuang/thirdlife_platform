extends SceneTree
const Main = preload("res://src/main.gd")
var failures = 0
func verify(condition,what):
	if not condition:
		failures+=1
		printerr("FAIL ",what)

func _initialize():
	call_deferred("run")
func run():
	var m=Main.new()
	m.test_mode=true
	root.add_child(m)
	m.set_physics_process(false)
	await process_frame
	verify(m.mode=="home","home")
	m.help()
	m.licenses()
	m.home()
	m.start_or_enroll()
	verify(m.mode=="locker","locker")
	m.number_field.text="11"
	m.submit()
	verify(m.mode=="locker","invalid number")
	m.number_field.text="57"
	m.name_field.text="海風"
	m.choose(1)
	m.submit()
	verify(m.mode=="play" and m.game.actors[0].number==57,"career")
	m.pointer(1,Vector2(88,566),true,false)
	m.pointer(2,Vector2(1160,612),true,false)
	for j in 5: m._physics_process(1.0/60)
	m.pointer(2,Vector2(1160,612),false,false)
	verify(m.game.fake_time>0 and m.stick.length()>0,"multi touch fake")
	m.pointer(1,Vector2(88,566),false,false)
	m.pointer(6,Vector2(330,490),true,false)
	m.pointer(6,Vector2(393,490),true,true)
	verify(m.stick.x>0.98,"floating thumb stick")
	m.pointer(6,Vector2(342,490),true,true)
	verify(m.stick.x<0,"reverse with short thumb motion")
	m.pointer(6,Vector2(342,490),false,false)
	for row in [[KEY_D,true,Vector2.RIGHT],[KEY_A,true,Vector2.LEFT],[KEY_UP,true,Vector2(-1,-1)],[KEY_A,false,Vector2(1,-1)],[KEY_D,false,Vector2.UP],[KEY_UP,false,Vector2.ZERO]]:
		var event=InputEventKey.new()
		event.physical_keycode=row[0]
		event.pressed=row[1]
		m._input(event)
		verify(m.movement().is_equal_approx(row[2].normalized()),"overlapping physical keys")
	m.route("shot",true,"space")
	m.route("shot",true,"L")
	m.route("shot",false,"space")
	verify(m.game.charge>=0,"held second binding")
	m.route("shot",false,"L")
	verify(m.game.charge<0,"last key releases")
	var pad=InputEventJoypadButton.new()
	pad.device=0
	pad.button_index=JOY_BUTTON_X
	pad.pressed=true
	m._input(pad)
	verify(m.pad_hints and m.game.charge>=0,"gamepad shot")
	m.on_pad_connection(0,false)
	verify(not m.pad_hints and m.game.charge<0,"disconnect neutralizes buttons")
	m.pause_game()
	verify(m.mode=="pause" and m.stick.is_zero_approx(),"pause")
	m.resume()
	m.game.scores=[10,8]
	m.game.actors[3].pos=Vector2(6,0.5)
	m.pointer(3,m.buttons.skill.get_global_rect().get_center(),true,false)
	m.pointer(3,m.buttons.skill.get_global_rect().get_center(),false,false)
	for j in 70: m._physics_process(1.0/60)
	await process_frame
	verify(m.mode=="final" and m.career.games==1 and m.career.wins==1,"finish")
	m.locker()
	m.choose(2)
	m.submit()
	verify(m.game.profile.skill==2 and m.game.scores==[0,0],"replay")
	m.abandon()
	verify(m.mode=="home","return")
	for id in [6,7,8]:
		m.drill_menu()
		m.begin_drill(id)
		verify(m.game.drill==id,"new practice")
		if id==6:
			m.pointer(11,Vector2(1160,610),true,false)
			for j in 13: m._physics_process(1.0/60)
			verify(not m.timing_meter.visible and m.buttons.dash.text.contains("拉桿"),"context controls")
			m.pointer(12,m.buttons.dash.get_global_rect().get_center(),true,false)
			m.pointer(12,m.buttons.dash.get_global_rect().get_center(),false,false)
			m.pointer(11,Vector2(1160,610),false,false)
			for j in 14: m._physics_process(1.0/60)
			verify(m.game.shot_kind==3 and m.game.at_rim(),"multi-touch reverse")
		if id==7:
			for j in 115: m._physics_process(1.0/60)
			verify(m.timeline.visible,"block frame display")
		if id==8:
			verify(m.game.clock==60 and m.badges.report.text.contains("搶五"),"duel score")
			m.game.scores=[4,3]
			m.game.shoot(0.72)
			m.game.good=true
			for j in 74: m._physics_process(1.0/60)
			verify(not m.practice.active and m.practice.hits==1 and m.career.games==1,"duel isolated")
			m.retry()
			verify(m.game.scores==[0,0] and m.practice.active,"duel rematch")
		m.abandon()
	print("UI flow failures: ",failures)
	quit(1 if failures else 0)
