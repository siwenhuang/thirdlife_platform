extends SceneTree
const Main=preload("res://src/main.gd")
const Game=preload("res://src/match.gd")
const Career=preload("res://src/career.gd")
const G=preload("res://src/growth.gd")
var checks=0
var failures=0
func check(ok,label):
	checks+=1
	if not ok:
		failures+=1
		if failures<12: printerr("FAIL ",label)
func _initialize(): call_deferred("run")
func click(m,x,y):
	for b in m.panel.get_children():
		if b is Button and not b.disabled and b.get_global_rect().has_point(Vector2(x,y)):
			b.pressed.emit()
			return
	check(false,"missing action")
func run():
	var m=Main.new()
	m.test_mode=true
	root.add_child(m)
	m.set_physics_process(false)
	await process_frame
	var c=m.career
	c.enroll("後衛",7,0,0,0)
	var t=m.gym
	t.open()
	click(m,542,163)
	check(t.points==[2,1,0,0,0,0],"starter preset")
	click(m,430,166)
	click(m,575,400)
	check(t.points==[0,1,0,0,0,0],"manual single point")
	click(m,430,166)
	click(m,160,239)
	click(m,533,407)
	check(t.points==[0,0,0,1,0,0],"second browser three-point allocation")
	t.switch(0)
	t.preset(false)
	click(m,1050,351)
	check(t.spare()==1 and t.points==[1,1,0,0,0,0],"one tap prerequisites")
	check(t.cost(1)==1 and t.cost(0)==3,"shared node discounts")
	t.unlock(0)
	check(t.spare()==1,"cannot overspend")
	t.unlock(1)
	check(t.spare()==0 and t.points==[1,1,1,0,0,0],"second link")
	t.adjust(1,-1)
	check(t.spare()==1 and G.tier(t.points,0)==0 and G.tier(t.points,1)==0,"deactivation and refund")
	t.cancel()
	check(c.available()==3,"cancel")
	c.games=33
	t.open()
	for id in 10:
		t.preset(false)
		t.switch(floori(id/2.0))
		for level in [1,2,3]:
			var before=t.spare()
			var price=t.cost(id)
			t.unlock(id)
			check(G.tier(t.points,id)==level and t.spare()==before-price,"upgrade %d @ %d"%[id,level])
			check(is_equal_approx(G.bonuses(t.points)[id],level*0.01*G.LINKS[id][2]),"effect")
			check(G.valid([20,t.points,G.NONE],0),"room budget")
		check(t.cost(id)==0,"no fourth upgrade")
		await process_frame
	t.switch(5)
	t.apply()
	var restored=Career.new()
	check(restored.import_player(c.portable()) and restored.loadout()==c.loadout(),"cloud roundtrip")
	var g=Game.new(restored,5)
	check(g.actors[0].links[9]>0,"applied")
	restored.role=2
	check(restored.available()==22,"position independence")
	var gear=[7,7,7,1,2,3]
	g.actors[0].train([20,G.BASE,G.NONE,gear])
	check(g.actors[0].links.max()==0,"no equipment unlock")
	var seats=[]
	for i in 6:
		seats.append({"nick":"A","number":i+1,"skill":0,"role":0,"rank":0,"growth":c.loadout()})
	g.configure(seats,0)
	for a in g.actors: check(a.links==G.bonuses(c.loadout()[1]),"network derivation")
	for id in 10:
		var base=scenario(id,false)
		var improved=scenario(id,true)
		check(improved>base,"on court "+G.LINKS[id][0]+" %s vs %s"%[base,improved])
	print("Talent tree checks ",checks,", failures ",failures)
	quit(1 if failures else 0)

# Compare identical shots and defensive positions with only one link changed.
func scenario(id,on):
	var g=Game.new(Career.new(),27)
	var p=g.actors[0]
	var d=g.actors[3]
	for i in [1,2,4,5]: g.actors[i].enabled=false
	p.pos=Vector2(0,8.55)
	d.pos=Vector2(0.48,7.25)
	g.online=true
	for i in 6: g.roster.append({"skill":0,"rank":0})
	var who=d if id in [5,6,7] else p
	if on: who.links[id]=0.01*G.LINKS[id][2]
	if id in [0,6]: return g.steal_chance(3)*(-1 if id==0 else 1)
	if id in [5,7]:
		d.guard=true
		d.velocity=Vector2.RIGHT
		if id==7: d.block_tick=g.tick-7
		return g.Contest.pressure(g,0,3)
	if id in [8,9]:
		g.landing=p.pos
		p.rebounding=true
		p.jump=0.32
		p.credit=0.2
		return -g.Feet.rebound_cost(g,0)
	if id==1: g.pull_up=true
	if id==3: g.catch_window=0.25
	if id==4:
		g.chain.rim_run=true
		g.shot_kind=g.Contest.Kind.LAYUP
	g.shoot(0.75,-1,1.0,id==4)
	return g.last_rate
