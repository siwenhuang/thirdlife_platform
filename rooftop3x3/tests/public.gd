extends SceneTree
const Hub=preload("res://server/hub.gd")
const Career=preload("res://src/career.gd")
const Client=preload("res://src/net/internet.gd")
class Link:
	var code=""
	var id=0
	var rtt=118
	var client
	var error=""
	func write(text): client.receive_text(text)
	func reject(reason): error=reason
class Player extends Client:
	var out=[]
	func poll(): tick+=1
	func write(data): out.append(JSON.stringify(data))
var hub=Hub.new()
var peers=[]
var fails=0
var checks=0

func check(ok,what):
	checks+=1
	if not ok:
		printerr("FAIL ",what)
		fails+=1

func enter(idx,code="",token=""):
	var link=Link.new()
	var profile=Career.new()
	profile.enroll("球員"+str(idx),20+idx,idx%5,idx%4,idx%3)
	if idx==0 and token=="":
		profile.reward(false,true)
		profile.equip([1,1,0,0,1,1],[2,0])
	link.client=Player.new(profile)
	var c=link.client
	c.state="connecting"
	hub.receive(link,JSON.stringify(["enter",4,code,c.local_card() if token=="" else token]))
	return link

func force_duration(client):
	var payload=JSON.parse_string(client.out.pop_back())
	check(payload.size()==8,"opt-in release duration")
	payload[-1]=370
	client.out.append(JSON.stringify(payload))

func pump(n):
	for i in n:
		for peer in peers:
			for cmd in peer.client.out: hub.receive(peer,cmd)
			peer.client.out.clear()
		hub.advance()

func _initialize(): call_deferred("run")
func run():
	var partial=Player.new(Career.new())
	partial.receive_text(JSON.stringify(["welcome","112233",1,"a".repeat(48)]))
	check(partial.state=="connecting","do not render a lobby before roster")
	var creator=enter(0)
	var code=creator.code
	check(code.length()==6 and creator.id==1,"creator")
	if code=="": quit(1); return
	var r=hub.rooms[code]
	peers.append(creator)
	for i in range(1,6): peers.append(enter(i,code))
	check(enter(6,code).error!="","full")
	for p in peers:
		check(p.client.count()==6 and p.client.members[p.client.seat].id==p.id,"assigned")
		p.client.ready_up()
	pump(2)
	creator.client.start()
	pump(1)
	for p in peers: p.client.loaded_court()
	pump(190)
	for p in peers: check(p.client.state=="play" and p.client.game.tick>0,"live")
	var g=r.game
	check(g.actors[0].stats==[1,1,0,0,1,1] and g.actors[0].talents==[2,0],"server growth")
	for peer in peers:
		check(peer.client.game.actors[0].stats==g.actors[0].stats and peer.client.game.actors[0].talents==[2,0],"growth sync")
	var defender=peers[1].client
	var initial_x=creator.client.game.actors[3].pos.x
	defender.move(Vector2.RIGHT)
	pump(5)
	check(creator.client.game.actors[3].pos.x>initial_x+0.12,"movement broadcast")
	check(defender.last_ack==defender.serial and defender.ack_ticks>0,"server movement watermark")
	g.setup(0)
	pump(3)
	creator.client.press("dash",true,Vector2.RIGHT)
	creator.client.press("dash",false,Vector2.RIGHT)
	pump(5)
	check(creator.client.game.actors[0].burst.x>0.99 and creator.client.game.actors[0].directed,"remote burst state")
	creator.client.move(Vector2.LEFT)
	pump(4)
	for peer in peers:
		var runner=peer.client.game.actors[0]
		check(g.rhythm.pace>0.90 and absf(peer.client.game.rhythm.pace-g.rhythm.pace)<0.001 and absf(peer.client.game.rhythm.phase-g.rhythm.phase)<0.0001,"burst cadence synced")
		check(runner.cut_used and runner.burst.x<0 and peer.client.game.hand_side<0,"six clients agree on cut")
	creator.client.move(Vector2.ZERO)
	pump(4)
	check(g.actors[0].velocity.is_zero_approx(),"server plant")
	g.setup(0)
	g.actors[3].pos=g.actors[0].pos+Vector2.UP*1.29
	creator.client.move(Vector2.RIGHT)
	defender.move(Vector2.RIGHT)
	pump(9)
	creator.client.press("dash",true,Vector2.LEFT)
	creator.client.press("dash",false,Vector2.LEFT)
	pump(2)
	for peer in peers:
		var mark=peer.client.game.actors[3]
		check(mark.recover>0 and mark.overrun.x>0.9,"all six see overcommit")
	defender.move(Vector2.LEFT)
	pump(5)
	check(g.moves.beat>0,"server confirms open lane")
	creator.client.move(Vector2.ZERO)
	defender.move(Vector2.ZERO)
	pump(16)
	for peer in peers: check(peer.client.game.actors[3].recover==0,"recovery cleared")
	g.setup(0)
	pump(2)
	g.actors[3].pos=g.actors[0].pos+Vector2.UP*1.04
	creator.client.press("dash",true,Vector2.UP)
	creator.client.press("dash",false,Vector2.UP)
	pump(4)
	for peer in peers:
		var players=peer.client.game.actors
		check(players[0].impact_left>0 and players[0].impact.y>0 and players[3].impact.y<0,"opposite impulses on all seats")
	g.setup(0)
	creator.client.move(Vector2.ZERO)
	pump(2)
	defender.press("pass",true,Vector2.ZERO)
	defender.press("skill",true,Vector2.RIGHT)
	pump(3)
	defender.press("dash",true,Vector2.RIGHT)
	pump(2)
	check(g.actors[3].hand>0 and g.actors[3].rest>0 and g.actors[3].dash<=0,"network chase into steal")
	for key in ["skill","pass","dash"]: defender.press(key,false,Vector2.ZERO)
	pump(2)
	g.setup(0)
	creator.client.press("shot",true,Vector2.ZERO)
	pump(18)
	var measured=g.charge
	creator.client.shot_started=0
	creator.client.press("shot",false,Vector2.ZERO)
	force_duration(creator.client)
	pump(1)
	check(measured<0.325 and g.phase==g.Phase.SHOT and g.notice.contains("完美"),"two-frame jitter correction")
	g.setup(0)
	creator.client.press("shot",true,Vector2.ZERO)
	pump(11)
	creator.client.shot_started=0
	creator.client.press("shot",false,Vector2.ZERO)
	force_duration(creator.client)
	pump(1)
	check(g.notice.contains("偏早"),"cannot forge perfect timing beyond tolerance")
	g.setup(0)
	creator.client.press("dash",true,Vector2.ZERO)
	creator.client.press("dash",false,Vector2.ZERO)
	pump(5)
	creator.client.press("dash",true,Vector2.ZERO)
	creator.client.press("dash",false,Vector2.ZERO)
	creator.client.press("shot",true,Vector2.ZERO)
	pump(4)
	for peer in peers:
		var view=peer.client.game
		check(view.chain.step_shot and view.actors[0].stepback and view.charge>0 and view.actors[0].velocity.y>0,"retreat into jumper on all seats")
	creator.client.press("shot",false,Vector2.ZERO)
	pump(3)
	for peer in peers:
		var view=peer.client.game
		check(view.fake_time>0 and view.chain.can_escape(view) and view.actors[3].jump==0,"human reads pump, no forced jump")
	creator.client.press("dash",true,Vector2.LEFT)
	creator.client.press("dash",false,Vector2.LEFT)
	pump(4)
	for peer in peers:
		var view=peer.client.game
		check(view.actors[0].velocity.x<0 and view.actors[0].dash>0 and not view.chain.counter_ready,"single follow-up through cooldown")
	creator.client.move(Vector2.ZERO)
	pump(3)
	g.setup(0)
	g.actors[0].pos=Vector2(-0.4,3.77)
	pump(3)
	creator.client.press("shot",true,Vector2.ZERO)
	pump(14)
	creator.client.press("dash",true,Vector2.ZERO)
	creator.client.press("dash",false,Vector2.ZERO)
	creator.client.press("shot",false,Vector2.ZERO)
	pump(12)
	for peer in peers:
		check(peer.client.game.at_rim() and peer.client.game.shot_kind==3,"all seats see switched finish")
	pump(17)
	check(g.phase==g.Phase.SHOT and g.shot_kind==3 and g.tick-g.release_tick==3,"server owns second beat")
	defender.move(Vector2.ZERO)
	pump(2)
	g.setup(0)
	g.actors[3].pos=Vector2(0,7.79)
	g.shoot(0.72)
	r.remember()
	defender.press("shot",true,Vector2.ZERO)
	var delayed=defender.out.pop_back()
	pump(7)
	check(g.block_by==-1,"was not blocked before receipt")
	hub.receive(peers[1],delayed)
	check(g.block_by==3 and g.block_frame<=5,"historical block")
	check(g.tick-g.actors[3].block_tick<=9,"limited rewind")
	pump(2)
	check(defender.tip_good and defender.tip.contains("封阻成功"),"compensated feedback")
	check(creator.client.tip=="","only defender sees feedback")
	g.actors[1].pos=g.landing+Vector2(0,-1.9)
	pump(3)
	var diver=peers[2].client
	check(diver.seat==1,"wing seat")
	diver.press("dash",true,Vector2.ZERO)
	diver.press("dash",false,Vector2.ZERO)
	pump(5)
	for peer in peers:
		var view=peer.client.game
		check(view.phase==g.Phase.BOARD and view.actors[1].dash>0 and view.landing.distance_to(g.landing)<0.01,"six clients see floor dive")
	pump(28)
	for peer in peers:
		check(peer.client.game.phase==g.Phase.LIVE and peer.client.game.owner==1,"shared recovery")
	g.setup(0)
	g.actors[3].pos=Vector2(5,4)
	defender.press("shot",false,Vector2.ZERO)
	pump(1)
	g.shoot(0.72)
	r.remember()
	defender.press("shot",true,Vector2.ZERO)
	var far=defender.out.pop_back()
	pump(7)
	hub.receive(peers[1],far)
	check(g.block_by==-1 and g.phase==g.Phase.SHOT,"lag cannot extend reach")
	pump(10)
	check(not defender.tip_good and defender.tip.contains("正面"),"placement feedback")
	g.setup(0)
	g.actors[3].pos=Vector2(0,7.79)
	g.shoot(0.72)
	r.remember()
	defender.press("shot",false,Vector2.ZERO)
	pump(1)
	defender.press("shot",true,Vector2.ZERO)
	var late=defender.out.pop_back()
	pump(13)
	hub.receive(peers[1],late)
	check(g.block_by==-1 and g.tick-g.actors[3].block_tick<=9,"lag cannot revive expired shot")
	pump(2)
	check(defender.tip.contains("晚了"),"late feedback")
	var frozen=g.tick
	hub.lost(creator)
	pump(92)
	check(frozen==g.tick and defender.blocked,"disconnect pause")
	check(defender.remaining(creator.id)==45,"grace countdown")
	defender.tick+=120
	check(defender.remaining(creator.id)==43,"visible seconds")
	check(enter(0,code,"x".repeat(48)).error!="","token denied")
	var restored=enter(0,code,creator.client.token)
	check(absf(restored.client.game.rhythm.phase-g.rhythm.phase)<0.0001,"restore rhythm")
	check(restored.id==1 and restored.client.game.tick==frozen,"resumed")
	check(restored.client.game.actors[0].stats==[1,1,0,0,1,1] and restored.client.game.actors[0].talents==[2,0],"restore original growth")
	peers[0]=restored
	hub.receive(creator,JSON.stringify(["move",r.epoch,77,[-1,0],g.tick]))
	check(g.actors[0].intent==Vector2.ZERO,"stale socket")
	pump(6)
	check(g.tick==frozen+6 and not defender.blocked,"restart")
	g.setup(0)
	g.scores=[9,7]
	g.shoot(0.72)
	g.good=true
	pump(72)
	for p in peers: check(p.client.state=="results" and p.client.game.scores==g.scores,"finish")
	restored.client.return_lobby()
	pump(2)
	check(defender.state=="lobby","rematch")
	hub.lost(peers[4])
	pump(2701)
	check(r.count()==5,"release")
	hub.lost(restored)
	pump(2701)
	check(hub.rooms.is_empty(),"cleanup")
	for humans in range(1,6): mixed(humans)
	check_view()
	print("Public room checks ",checks,", errors ",fails)
	quit(1 if fails else 0)

func mixed(humans):
	peers.clear()
	var lead=enter(0)
	peers.append(lead)
	for j in range(1,humans): peers.append(enter(j,lead.code))
	var room=hub.rooms[lead.code]
	var host=lead.client
	hub.receive(lead,JSON.stringify(["fill",0]))
	check(room.state=="lobby","fill before ready denied")
	for p in peers: p.client.ready_up()
	pump(2)
	if humans>1:
		hub.receive(peers[1],JSON.stringify(["fill",0]))
		check(room.state=="lobby","nonhost denied")
	hub.receive(lead,JSON.stringify(["start",0]))
	check(room.state=="lobby","full match still requires six")
	host.start_with_bots()
	pump(1)
	for p in peers: p.client.loaded_court()
	pump(184)
	check(room.state=="play" and host.state=="play","filled match started")
	if not room.game: return
	var g=room.game
	for i in 6:
		check(g.human(i)==(i in room.ORDER.slice(0,humans)) and host.game.human(i)==g.human(i),"identity")
	if humans==1:
		g.rng.seed=47
		g.setup(0)
		g.owner=1
		host.press("pass",true,Vector2.ZERO)
		host.press("pass",false,Vector2.ZERO)
		pump(1)
		check(g.phase==g.Phase.PASS and g.receiver==0,"bot passes on request")
		g.setup(1)
		g.wind=0.37
		pump(2)
		check(host.game.wind>0,"windup visible")
		pump(28)
		check(g.phase==g.Phase.SHOT,"bot releases")
		g.clock=5.0
		for i in 1600:
			if room.state=="results": break
			if g.phase==g.Phase.LIVE and g.owner==0 and g.charge<0:
				host.press("shot",true,Vector2.ZERO)
			if g.charge>0.19: host.press("shot",false,Vector2.ZERO)
			pump(1)
		check(room.state=="results","bots finish play unaided")
	else:
		hub.lost(peers[-1])
		pump(6)
		check(room.deadlines.size()==1 and room.count()==6,"never fill disconnected human")
		var old=peers[-1]
		peers[-1]=enter(humans-1,lead.code,old.client.token)
		check(peers[-1].client.seat==old.client.seat and peers[-1].client.game.human(old.client.seat),"restore human")
		g.clock=0.02
		g.scores=[6,2]
		pump(4)
	check(host.state=="results","everyone receives results")
	host.return_lobby()
	pump(2)
	check(host.state=="lobby" and room.count()==humans and host.count()==humans,"bots vacate")
	check(room.ready_count()==0,"unready")
	hub.receive(lead,JSON.stringify(["leave"]))
	pump(1)
	check(hub.rooms.is_empty(),"release mixed room")

func check_view():
	peers.clear()
	var link=enter(0)
	peers.append(link)
	var client=link.client
	var m=preload("res://src/main.gd").new()
	m.test_mode=true
	m.career=client.profile
	root.add_child(m)
	m.set_physics_process(false)
	m.net_ui.public_mode=true
	m.net_ui.menu()
	m.net_ui.room=client
	m._physics_process(1.0/60)
	check(m.mode=="net_lobby","public lobby")
	client.ready_up()
	pump(1)
	client.start_with_bots()
	pump(1)
	m._physics_process(1.0/60)
	pump(187)
	m._physics_process(1.0/60)
	check(m.mode=="play" and m.game.active==0,"mixed game UI")
	var g=client.game
	var before=g.actors[2].pos
	g.actors[2].pos+=Vector2(0.12,0)
	var exact=g.actors[2].pos
	var mine=g.actors[0].pos
	client.rtt=100
	g.tick+=2
	client.render(m.arena,1.0/60,Vector2.RIGHT)
	check(is_equal_approx(m.arena.avatars[2].base.position.x,before.x+0.06),"frame halfway")
	check(m.arena.avatars[0].base.position.x>mine.x and g.actors[0].pos==mine,"local presentation only")
	client.render(m.arena,1.0/60,Vector2.ZERO)
	check(is_equal_approx(m.arena.avatars[2].base.position.x,exact.x) and g.actors[2].pos==exact,"converged")
	client.tip="跳投・早了 3 格"
	client.tip_until=client.tick+18
	m._physics_process(1.0/60)
	check(m.badges.block_tip.text==client.tip,"private block tip on HUD")
	hub.receive(link,JSON.stringify(["leave"]))
	pump(1)
	m.net_ui.menu()
	m.free()
