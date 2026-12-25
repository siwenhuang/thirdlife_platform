extends SceneTree
const Main=preload("res://src/main.gd")
const Career=preload("res://src/career.gd")
const Game=preload("res://src/match.gd")
const Hub=preload("res://server/hub.gd")
const K=preload("res://src/kit.gd")
class Link:
	var id=0
	var code=""
	var rtt=0
	var error=""
	func write(_text): pass
	func reject(reason): error=reason
var checks=0
var errors=0
func check(ok,label):
	checks+=1
	if not ok:
		errors+=1
		printerr("FAIL ",label)
func _initialize(): call_deferred("run")
func run():
	var c=Career.new()
	c.enroll("曜",7,1,2,0)
	check(not K.valid([3,0,0,0,0,0],1),"rarity gate")
	check(not K.valid([1,1,1,1,1,0],20),"no duplicates")
	check(not K.valid([1,1,1,1,2,0],3),"socket gate")
	check(K.valid([7,8,7,1,2,4],12),"unlocked")
	for i in 30: c.reward(true,true)
	c.kit=[7,8,7,1,2,4]
	var back=Career.new()
	check(back.import_player(c.portable()) and back.kit==c.kit,"cloud")
	var path="user://kit_%d.cfg"%Time.get_ticks_usec()
	c.store_data(path)
	var guest=Career.new()
	guest.restore(path)
	check(guest.kit==c.kit,"local")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(path))
	var g=Game.new(c,6)
	check(g.actors[0].stats==[3.5,1.5,0.0,3.0,2.0,0.0],"set")
	g.aim=Vector2.LEFT
	check(g.target()==1,"direction pass")
	var rates=[]
	for time in [0.19,0.37,0.53]:
		g=Game.new(c,6)
		g.actors[3].pos=Vector2(6,0.8)
		g.charge=time
		g.action("shot",false)
		check(g.phase==Game.Phase.SHOT,"manual release")
		rates.append(g.last_rate)
	check(rates[1]>rates[0]+0.2 and rates[1]>rates[2]+0.2,"timing matters")
	g=Game.new(c,6)
	g.actors[0].velocity=Vector2.RIGHT*4
	g.aim=Vector2.RIGHT
	g.action("shot")
	g.charge=0.37
	g.action("shot",false)
	check(g.last_rate<rates[1],"off balance")
	var m=Main.new()
	m.career=c
	m.test_mode=true
	root.add_child(m)
	m.set_physics_process(false)
	await process_frame
	m.gear.open(true)
	m.gear.select(3)
	m.gear.change(2)
	check(m.gear.draft.slice(3)==[2,1,4],"swap")
	m.gear.select(0)
	m.gear.change(0)
	m.gear.save()
	check(c.kit==[0,8,7,2,1,4] and m.mode=="net_menu","save kit")
	m.free()
	var hub=Hub.new()
	var players=[]
	var code=""
	for i in 6:
		var link=Link.new()
		hub.receive(link,JSON.stringify(["rank",4,code,["c".repeat(48),i,[c.nick,10+i,c.role,c.hair,0,4,c.loadout()]]]))
		check(link.id==i+1,"seat")
		if i==0: code=link.code
		players.append(link)
	var room=hub.rooms[code]
	var guest_link=Link.new()
	hub.receive(guest_link,JSON.stringify(["enter",4,code,["訪客",8,0,0,0,0]]))
	check(guest_link.error!="","reject bystanders")
	hub.advance()
	check(room.state=="loading","auto start")
	for link in players: hub.receive(link,JSON.stringify(["loaded",room.epoch]))
	for i in 182: hub.advance()
	check(room.state=="play","go")
	room.game.scores=[11,6]
	room.game.clock=0.001
	hub.advance()
	check(room.state=="results","winner")
	print("Equipment and ranked checks ",checks,", failures ",errors)
	quit(1 if errors else 0)
