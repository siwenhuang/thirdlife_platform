extends SceneTree
# Optional reproducible strategy comparison. No score, possession or shot
# outcome is forced. Players all use the same untrained shooting guard.
const Game=preload("res://src/match.gd")
const Career=preload("res://src/career.gd")
var c=Career.new()

func batch(mode):
	var wins=0
	var points=Vector2i.ZERO
	var completed=0
	for i in 100:
		var g=Game.new(c,2001+i)
		var ready=0
		var t_shot=-100
		var hold=22
		var jitter=RandomNumberGenerator.new()
		jitter.seed=68471+i
		for t in 21600:
			var aim=Vector2.ZERO
			if g.phase==Game.Phase.LIVE and g.owner==0 and g.charge<0 and g.actors[0].jump<=0 and g.actors[0].freeze<=0:
				if mode=="delay" and ready<12:
					ready+=1
				else:
					ready=0
					if mode=="team" and g.gap(0)<2.04 and g.passes<3:
						g.action("pass")
					else:
						g.action("shot")
						t_shot=t
						hold=22+jitter.randi_range(-4,4) if mode=="delay" else 22
			else: ready=0
			if t-t_shot==hold: g.action("shot",false)
			if mode=="team" and g.phase==Game.Phase.LIVE and g.owner!=0:
				var spot=Vector2(-6.35 if g.actors[g.owner].pos.x>0 else 6.35,4.7)
				if g.team==1:
					spot=g.actors[3].pos.move_toward(g.RIM,1.03)
					if g.owner==3 and g.wind>0.18 and g.wind<0.215: g.action("shot")
				if spot.distance_to(g.actors[0].pos)>0.18: aim=g.actors[0].pos.direction_to(spot)
			g.step(1.0/60,aim)
			if g.phase==Game.Phase.FINAL: break
		if g.phase!=Game.Phase.FINAL:
			printerr("Unfinished seed ",2001+i)
			continue
		completed+=1
		wins+=int(g.scores[0]>g.scores[1])
		points+=Vector2i(g.scores[0],g.scores[1])
	print(mode,": ",wins,"/",completed,", points ",points)
	return completed==100

func _init():
	c.enroll("晨",7,1,1,0)
	var ok=true
	var args=OS.get_cmdline_user_args()
	for mode in ["quick","delay","team"]:
		if args.is_empty() or mode in args:
			ok=batch(mode) and ok
	quit(0 if ok else 1)
