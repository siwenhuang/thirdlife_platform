extends SceneTree
const Main=preload("res://src/main.gd")
const Session=preload("res://src/net/session.gd")
const Link=preload("res://tests/loop_link.gd")
var players=[]
var bus={}
var count=0
var errors=0

func verify(ok,what):
	count+=1
	if not ok:
		printerr("FAIL ",what)
		errors+=1

func pump(n):
	for i in n:
		for m in players: m._physics_process(1.0/60)

func _initialize():
	call_deferred("run")

func run():
	for i in 6:
		var m=Main.new()
		m.test_mode=true
		root.add_child(m)
		m.set_physics_process(false)
		m.net_ui.menu()
		m.locker(true)
		m.name_field.text="測試"+str(i)
		m.number_field.text=str(40+i)
		m.choose(i%3)
		m.submit()
		verify(m.mode=="net_menu","create player")
		m.net_ui.address.text="bad"
		m.net_ui.join()
		verify(m.mode=="net_menu" and m.net_ui.room==null,"invalid address")
		m.net_ui.room=Session.new(m.career)
		m.net_ui.room.attach(Link.new(bus,i+1),i==0,"123456")
		players.append(m)
	pump(4)
	await process_frame
	var h=players[0].net_ui.room
	var visitor=players[1].net_ui.room
	verify(h.count()==6 and visitor.seat==3,"six in room")
	h.switch_to(3)
	pump(3)
	verify(h.seat==0 and visitor.members[0].swap==3,"offer")
	visitor.switch_to(0)
	pump(3)
	verify(h.seat==3 and visitor.seat==0 and h.members[3].swap==-1,"confirmed exchange")
	for m in players:
		verify(m.mode=="net_lobby","lobby visible")
		m.net_ui.room.ready_up()
	pump(3)
	verify(h.start(),"start")
	pump(6)
	for m in players: verify(m.mode=="net_loading","lineup")
	await process_frame
	pump(184)
	for i in 6:
		var m=players[i]
		var local=m.game.active
		verify(m.mode=="play" and m.game.online and m.game.actors[local].number==40+i,"local jersey")
		verify(m.arena.tags.size()==6 and not m.arena.tags[local].visible,"tag")
		verify(m.badges.identity.text.contains("赤焰")==(local>=3),"team")
		verify(m.buttons.shot.text.contains("火鍋")==(local>=3),"controls")
		verify(m.arena.indicator.position.x==m.arena.avatars[local].base.position.x,"ring")
	var g=h.game
	players[0].pause_game()
	var t=g.tick
	pump(6)
	verify(g.tick==t+6 and players[0].mode=="leaving","unpaused")
	players[0].net_ui.back_to_match()
	players[1].pointer(2,Vector2(1160,612),true,false)
	pump(4)
	players[1].pointer(2,Vector2(1160,612),false,false)
	pump(2)
	verify(g.fake_time>0 and visitor.game.fake_time>0,"remote touch")
	g.setup(1)
	g.scores=[8,10]
	g.shoot(0.72)
	g.good=true
	pump(90)
	for m in players:
		verify(m.mode=="net_results" and m.career.games==1,"result credited once")
		verify(m.career.wins==(1 if m.game.active>=3 else 0),"red win")
	h.return_lobby()
	pump(4)
	for m in players:
		verify(m.mode=="net_lobby" and m.net_ui.room.ready_count()==0,"rematch")
	players[0].net_ui.menu()
	pump(3)
	for m in players:
		verify(m.mode=="net_menu" and not m.game.online,"end room")
		m.net_ui.leave()
		m.start()
		verify(m.mode=="play" and not m.game.online,"back to solo")
		m.queue_free()
	await process_frame
	print("Multiplayer UI checks ",count,", errors ",errors)
	quit(1 if errors else 0)
