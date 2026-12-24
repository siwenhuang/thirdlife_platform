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
	link.client=Player.new(profile)
	var c=link.client
	c.state="connecting"
	hub.receive(link,JSON.stringify(["enter",4,code,c.local_card() if token=="" else token]))
	return link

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
	var defender=peers[1].client
	defender.move(Vector2.RIGHT)
	pump(5)
	check(creator.client.game.actors[3].pos.x>1.6,"movement broadcast")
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
	g.setup(0)
	g.actors[3].pos=Vector2(5,4)
	g.shoot(0.72)
	r.remember()
	defender.press("shot",false,Vector2.ZERO)
	pump(1)
	defender.press("shot",true,Vector2.ZERO)
	var far=defender.out.pop_back()
	pump(7)
	hub.receive(peers[1],far)
	check(g.block_by==-1 and g.phase==g.Phase.SHOT,"lag cannot extend reach")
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
	var frozen=g.tick
	hub.lost(creator)
	pump(92)
	check(frozen==g.tick and defender.blocked,"disconnect pause")
	check(enter(0,code,"x".repeat(48)).error!="","token denied")
	var restored=enter(0,code,creator.client.token)
	check(restored.id==1 and restored.client.game.tick==frozen,"resumed")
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
	print("Public room checks ",checks,", errors ",fails)
	quit(1 if fails else 0)
