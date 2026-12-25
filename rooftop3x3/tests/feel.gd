extends SceneTree
const Career=preload("res://src/career.gd")
const Game=preload("res://src/match.gd")
const Net=preload("res://src/net/internet.gd")
const DT=1.0/60.0
var failures=0
var count=0
var c=Career.new()

func check(ok,desc):
	count+=1
	if not ok:
		printerr("FAIL ",desc)
		failures+=1

func advance(g,n,dir=Vector2.ZERO):
	for t in n: g.step(DT,dir)

func inbound():
	var g=Game.new(c,8)
	g.owner=1
	g.give(0)
	return g

func catch_up(g):
	for t in 36:
		if g.phase!=Game.Phase.PASS: return
		g.step(DT,Vector2.ZERO)

func _init():
	c.enroll("夏",7,0,0,0)
	for role in 5:
		var model=Game.new(c,8)
		var player=model.actors[0]
		player.role=role
		advance(model,4,Vector2.RIGHT)
		check(is_equal_approx(player.velocity.x,player.speed()),"4 ticks full speed")
		advance(model,5,Vector2.LEFT)
		check(is_equal_approx(player.velocity.x,-player.speed()),"5 ticks full reversal")
		var before=player.pos
		advance(model,2)
		check(player.velocity.is_zero_approx() and player.pos.distance_to(before)<0.05,"plant within 5 cm")
	print("All five roles at 60 Hz: full speed <=4 ticks, stop <=2, full reversal <=5")
	var g=inbound()
	g.aim=Vector2.RIGHT
	g.action("dash")
	catch_up(g)
	check(g.owner==0 and g.actors[0].dash>0 and g.actors[0].burst==Vector2.RIGHT,"cut on catch")
	g=inbound()
	g.aim=Vector2.RIGHT
	g.action("dash")
	g.action("pass")
	advance(g,20)
	check(g.receiver==2 and g.actors[0].dash==0,"latest buffered command and aim")
	g=inbound()
	g.action("shot")
	g.action("shot",false)
	catch_up(g)
	check(g.fake_time>0 and g.charge<0,"catch fake, no stuck shot")
	g=Game.new(c,8)
	g.action("shot")
	advance(g,5)
	g.action("dash")
	check(g.charge<0 and g.moves.fake==1 and g.actors[0].dash>0,"fake drive without releasing first")
	g.setup(0)
	g.action("shot")
	advance(g,13)
	g.aim=Vector2.LEFT
	g.action("pass")
	g.action("shot",false)
	check(g.phase==Game.Phase.PASS and g.receiver==1 and g.origin.y>1.7 and g.charge<0,"air pass")
	g.setup(0)
	g.action("shot")
	advance(g,21)
	g.action("pass")
	check(g.phase==Game.Phase.LIVE and g.charge>0,"late shot commitment")
	g.setup(0)
	g.actors[0].rest=6*DT
	g.aim=Vector2.LEFT
	g.action("dash")
	advance(g,7)
	check(g.actors[0].dash>0 and g.actors[0].burst.x<0,"recovery buffer")
	g.setup(0)
	g.actors[0].rest=10*DT
	g.action("dash")
	advance(g,12)
	check(g.actors[0].dash==0,"no stale commands")
	g.setup(0)
	g.actors[0].freeze=4*DT
	g.action("shot")
	g.secure(4)
	advance(g,6)
	check(g.team==1 and g.owner==4 and g.actors[0].jump==0,"turnover cancels stale shot")
	g.setup(0)
	g.landing=g.actors[5].pos
	g.phase=Game.Phase.BOARD
	g.resolve()
	check(g.phase==Game.Phase.LIVE and g.owner==5 and g.team==1 and g.actors[5].pos==g.landing,"live rebound")
	g.setup(0)
	g.actors[4].pos=g.actors[0].pos+Vector2.LEFT
	for n in 100:
		g.steal(4)
		if g.team==1: break
	check(g.phase==Game.Phase.LIVE and g.owner==4 and g.actors[4].steals==1,"live steal")
	g=Game.new(c,8)
	var team=[]
	for i in 6: team.append({"role":0,"number":i+1,"skill":0,"rank":1,"nick":"P"})
	g.configure(team,0)
	g.control(0,"shot")
	g.control(1,"dash")
	check(g.actors[1].dash>0 and g.charge>=0,"teammate cuts while shooter gathers")
	g.setup(0)
	g.give(1)
	g.control(2,"dash")
	g.control(4,"skill")
	check(g.actors[2].dash>0 and g.actors[4].dash>0,"weak-side and chase during pass")
	g.setup(0)
	var net=Net.new(c)
	net.game=g
	net.seat=0
	var start=g.actors[0].pos
	for n in 18:
		net.serial+=1
		var pos=net.local_position(Vector2.RIGHT,DT)
		check(pos.x>start.x and pos.x-start.x<=0.661 and g.actors[0].pos==start,"prediction bounded")
	g.tick+=2
	net.last_ack=net.serial
	net.ack_ticks=1
	net.local_position(Vector2.LEFT,DT)
	check(net.inputs.size()==1,"discard acknowledged movement")
	net.blocked=true
	check(net.local_position(Vector2.LEFT,DT)==start and net.inputs.is_empty(),"pause clears prediction")
	print("Control checks ",count,", failures ",failures)
	quit(1 if failures else 0)
