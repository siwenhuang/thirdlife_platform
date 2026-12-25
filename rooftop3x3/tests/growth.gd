extends SceneTree
const G=preload("res://src/growth.gd")
const Career=preload("res://src/career.gd")
const Game=preload("res://src/match.gd")
const Session=preload("res://src/net/session.gd")
const Main=preload("res://src/main.gd")
var checks=0
var failures=0

func check(ok,label):
	checks+=1
	if not ok:
		failures+=1
		printerr("FAIL ",label)

func _initialize(): call_deferred("run")

func run():
	var c=Career.new()
	c.enroll("小許",17,0,2,0)
	check(c.level()==1 and c.available()==3,"starter")
	c.reward(false,true)
	check(c.level()==2 and c.available()==4 and c.xp()==100,"first match")
	check(not c.equip([5,0,0,0,0,0],[0,0]),"budget")
	check(not c.equip(G.BASE,[0,2]),"locked")
	check(c.equip([2,1,0,0,0,1],[1,0]),"starter talent")
	var path="user://growth_check_%d.cfg"%Time.get_ticks_usec()
	c.store_data(path)
	var fresh=Career.new()
	fresh.restore(path)
	check(fresh.nick==c.nick and fresh.loadout()==c.loadout(),"roundtrip")
	fresh.role=3
	check(fresh.available()==4 and fresh.loadout()[2]==[1,0],"position")
	var old=ConfigFile.new()
	old.load(path)
	var encoded=c.encode_backup(old)
	var restored=ConfigFile.new()
	check(c.recover(restored,encoded) and restored.get_value("growth","role0")==[2,1,0,0,0,1],"web backup")
	check(not c.recover(restored,encoded),"no stale overwrite")
	check(not c.recover(restored,null),"web without backup")
	old.erase_section("growth")
	old.save(path)
	fresh.restore(path)
	check(fresh.games==1 and fresh.mastery[0]==1 and fresh.available()==4,"migration")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(path))
	for i in 40: c.reward(true,true)
	check(c.level()==20 and c.xp()==1900 and c.mastery[0]==4,"cap")
	for role in 5:
		for lv in range(1,21):
			var stats=G.recommended(role,lv+2)
			check(G.valid([lv,stats,[0,0]],0) and stats.reduce(func(a,b): return a+b)==lv+2,"recommended")
	var s=Session.new(c)
	var card=s.local_card()
	check(s.valid_card(card) and s.valid_card(card.slice(0,6)),"old client")
	for bad in [[1,[-1,0,0,0,0,0],G.NONE],[1,[2,2,0,0,0,0],G.NONE],[21,G.BASE,G.NONE],[20,[6,0,0,0,0,0],G.NONE],[20,G.BASE,[1,3]],[1,[],[]],[1,G.BASE,null]]:
		card[6]=bad
		check(not s.valid_card(card),"bad data")
	c.equip([5,5,2,3,3,4],[1,1])
	var g=Game.new(c,11)
	check(g.actors[0].speed()>g.SPEEDS[0],"speed")
	check(is_equal_approx(g.Contest.radius(g,0),2.29),"contest")
	g.landing=g.actors[0].pos
	check(is_equal_approx(g.Feet.rebound_cost(g,0),-0.16),"board")
	g.action("skill")
	check(is_equal_approx(g.actors[0].dash,0.42) and g.cooldown==7,"skill duration")
	g.sprint(0,Vector2.RIGHT)
	check(is_equal_approx(g.actors[0].rest,0.75),"drive")
	c.enroll("小許",17,0,2,1)
	c.mastery[1]=3
	c.equip([0,0,2,3,0,0],[1,2])
	g=Game.new(c,12)
	g.actors[0].pos=g.RIM+Vector2(0,8.8)
	g.action("skill")
	check(g.last_rate==1.0,"long shot")
	g=Game.new(c,12)
	g.actors[0].pos=g.RIM+Vector2(0,7)
	g.actors[3].pos=Vector2(6,1)
	g.shoot(0.7)
	check(is_equal_approx(g.last_rate,0.73-0.07-0.052*0.45+0.04),"open three with training and distance")
	g=Game.new(c,12)
	g.actors[0].pos=g.RIM+Vector2(4,0)
	g.actors[5].enabled=false
	g.catch_window=0.3
	g.shoot(0.7)
	check(is_equal_approx(g.last_rate,0.985),"quick catch")
	c.enroll("小許",17,0,2,2)
	c.mastery[2]=1
	c.equip(G.BASE,[1,0])
	g=Game.new(c,13)
	g.actors[0].pos=g.RIM+Vector2(0,2.8)
	g.action("skill")
	check(g.dunk and g.used,"long dunk")
	var m=Main.new()
	m.test_mode=true
	m.career=c
	root.add_child(m)
	m.set_physics_process(false)
	await process_frame
	var gym=m.gym
	gym.open(true)
	gym.preset(true)
	gym.pick(1,1)
	check(gym.spare()==0 and gym.picks[2][1]==0,"UI locked")
	gym.cancel()
	check(c.available()==22 and m.mode=="net_menu","cancel")
	gym.open(true)
	gym.adjust(0,1)
	gym.select(0)
	gym.pick(0,1)
	gym.pick(1,1)
	gym.apply()
	check(m.mode=="net_menu" and c.skill==0 and c.loadout()==[20,[1,0,0,0,0,0],[2,2]],"UI save")
	gym.open()
	gym.preset(false)
	gym.apply()
	check(c.available()==22 and m.mode=="home","reset")
	m.free()
	print("Growth checks ",checks,", errors ",failures)
	quit(1 if failures else 0)
