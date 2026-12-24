extends SceneTree
const Session=preload("res://src/net/session.gd")
const Check=preload("res://src/net/check.gd")
const Career=preload("res://src/career.gd")
const Link=preload("res://tests/loop_link.gd")
const Game=preload("res://src/match.gd")
const Snapshot=preload("res://src/net/snapshot.gd")
var bus={}
var players=[]
var errors=0
var tests=0

func check(ok,what):
	tests+=1
	if not ok:
		errors+=1
		printerr("FAIL ",what)

func pump(n=1):
	for f in n:
		for r in players: r.poll()

func add_user(i,code="123456"):
	var c=Career.new()
	c.enroll("球員"+str(i),7,i%5,i%4,i%3)
	var r=Session.new(c)
	r.attach(Link.new(bus,1 if i==0 else 300+i),i==0,code)
	players.append(r)
	return r

func press(r,k,d=Vector2.ZERO):
	r.press(k,true,d)
	r.press(k,false,d)

func get_user(slot):
	for r in players:
		if r.seat==slot and r.state!="closed": return r
	return null

func begin(h):
	for r in players:
		if r.state=="lobby": r.ready_up()
	pump(3)
	check(h.start(),"start six")
	pump(2)
	for r in players:
		if r.state=="loading": r.loaded_court()
	pump(184)
	check(h.state=="play","countdown complete")

func _initialize():
	call_deferred("run")

func run():
	var test=Check.new()
	test.start(func(i): return Link.new(bus,i+1))
	for j in 500:
		test.advance()
		if test.finished: break
	check(test.passed,"self-test: "+test.label)
	check(bus.is_empty(),"sockets freed")
	var h=add_user(0)
	var invalid=add_user(8,"111111")
	pump(4)
	check(invalid.state=="closed" and h.count()==1,"pin rejected")
	for i in range(1,5): add_user(i)
	pump(4)
	check(not h.start() and h.count()==5,"five cannot start")
	h.switch_to(5)
	pump(3)
	check(h.seat==5,"host can take red seat")
	add_user(5)
	pump(4)
	var extra=add_user(7)
	pump(4)
	check(extra.state=="closed" and h.count()==6,"seventh rejected")
	check(not h.start(),"six unready cannot start")
	for base in [0,3]:
		var seen=[]
		for j in range(base,base+3):
			var num=h.members[j].number
			check(num not in seen,"unique jersey")
			seen.append(num)
	begin(h)
	var g=h.game
	for i in 6:
		var r=get_user(i)
		check(r.game.active==i and r.members[i].nick==r.profile.nick,"unique viewpoint")
		check(r.game.actors[i].role==r.profile.role,"role")
	var sender=get_user(2)
	h.handle_client(sender.local_id,["key",h.epoch,99,"shot",true,Vector2.ZERO,0])
	h.handle_client(sender.local_id,["move",h.epoch,50,Vector2(INF,0)])
	h.handle_client(sender.local_id,["move",h.epoch-1,51,Vector2.RIGHT])
	check(g.charge<0 and g.actors[2].intent==Vector2.ZERO,"spoof/invalid/stale ignored")
	var point=get_user(0)
	press(sender,"pass")
	pump(2)
	check(g.owner==0 and g.actors[2].called>0,"calling cannot take ball")
	point.press("shot",true,Vector2.ZERO)
	pump(2)
	press(sender,"shot")
	press(get_user(4),"shot")
	pump(3)
	check(g.charge>0 and g.actors[4].jump>0,"independent releases")
	point.press("shot",false,Vector2.ZERO)
	pump(2)
	check(g.fake_time>0,"fake by owner")
	press(point,"pass",Vector2.LEFT)
	pump(41)
	check(g.owner==1,"pass left")
	press(get_user(1),"pass",Vector2.RIGHT)
	pump(41)
	check(g.owner==2,"pass right")
	g.setup(1)
	press(get_user(3),"pass",Vector2.LEFT)
	pump(41)
	check(g.owner==4,"red pass")
	g.setup(1)
	var defender=get_user(2)
	defender.press("pass",true,Vector2.ZERO)
	g.actors[2].pos=Vector2(0,7.77)
	pump(2)
	check(g.guarding_at(2) and not g.guarding_at(0),"seat-specific guard")
	g.actors[2].pos=g.actors[3].pos.move_toward(g.RIM,1.02)
	g.actors[2].velocity=Vector2.ZERO
	defender.move(Vector2.RIGHT)
	pump(2)
	check(g.actors[2].velocity.x>0.5,"guard uses own stick")
	defender.move(Vector2.ZERO)
	g.shoot(0.72)
	press(defender,"shot")
	pump(7)
	check(g.block_by==2 and g.actors[2].blocks==1,"remote block")
	for i in 6: check(get_user(i).game.block_by==2,"shared block")
	for i in 6:
		g.setup(0 if i<3 else 1)
		g.owner=i
		var k=g.roster[i].skill
		if k==2: g.actors[i].pos=Vector2(0.5,2.1)
		elif k==1: g.actors[i].pos=Vector2(-1,9)
		press(get_user(i),"skill")
		pump(3)
		check(g.actors[i].used_skill and g.actors[i].cd>0,"own skill "+str(i))
	var frame=Snapshot.encode(g)
	pump(3)
	check(not Snapshot.apply(sender.game,frame,"late"),"out-of-order ignored")
	h.peer.loss=7
	for j in 9600:
		if h.state=="results": break
		if j%38==0 and g.phase==Game.Phase.LIVE:
			get_user(g.owner).press("shot",true,Vector2.ZERO)
		if j%38==23:
			for r in players:
				if r.state=="play": r.press("shot",false,Vector2.ZERO)
		pump()
	pump(3)
	check(h.state=="results","full match")
	for i in 6:
		var r=get_user(i)
		check(r.state=="results" and r.game.scores==g.scores and r.game.tick==g.tick,"same final")
		check(r.game.actors[i].points==g.actors[i].points,"personal stats")
	var largest=h.peer.max_frame_size
	check(largest<1200,"datagram budget")
	h.return_lobby()
	pump(3)
	begin(h)
	check(h.game.team==1,"alternate first possession")
	get_user(2).close()
	pump(3)
	check(h.state=="lobby" and h.count()==5 and h.ready_count()==0,"disconnect resets match")
	add_user(12)
	pump(3)
	check(h.count()==6,"vacancy refill")
	h.close()
	pump(3)
	for r in players: check(r.state=="closed","lost host")
	print("Six-player checks ",tests,", errors ",errors,", largest realtime packet ",largest," bytes, result ",g.scores)
	quit(1 if errors else 0)

