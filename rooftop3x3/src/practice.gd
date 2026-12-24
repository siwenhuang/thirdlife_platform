extends RefCounted
const Game = preload("res://src/match.gd")
const Contest = preload("res://src/contest.gd")
const NAMES = ["急停與變向","假投真切","跳投封阻","上籃封阻","灌籃封阻","卡位搶板"]
const GUIDE = [
	"橫移後放開方向，立即按住 L。也可按 K 突破再反向。",
	"點一下 L 騙起防守者，接著按 K，切入後按住 L。",
	"按住 J 盯防。看對手起跳，在投籃離手前按 L。",
	"保持正面。等對手的球舉過頭頂再按 L。",
	"比跳投慢半拍，看到持球者往籃框移動再按 L。",
	"按住 J 卡住身後對手，白圈出現後稍等再按 L。"
]
var index
var game
var profile
var attempts=0
var hits=0
var countdown=0.0
var result=""
var report=""
var took_shot=false
var active=true

func _init(career, drill_index):
	profile=career
	index=drill_index
	reset_rep()

func reset_rep():
	active=true
	countdown=0.0
	took_shot=false
	result=""
	report=""
	game=Game.new(profile,1700+index*10+attempts)
	game.setup(0 if index<2 else 1)
	game.drill=mini(index,2)
	for i in 6:
		game.actors[i].enabled=i==0 or (i==3 and index!=0)
	var me=game.actors[0]
	var rival=game.actors[3]
	if index==1:
		me.pos=Vector2(0,6.2)
		rival.pos=Vector2(0,4.85)
	if index>=2 and index<=4:
		var distance=[5.65,2.15,1.75][index-2]
		rival.role=4 if index==4 else 1
		var lane=Vector2(0.93,0.37).normalized()
		rival.pos=game.RIM+lane*distance
		me.pos=rival.pos-lane*1.16
		game.ai_wait=1.38
	if index==5:
		rival.pos=Vector2(0,7.7)
		me.pos=Vector2(0,3.25)
		game.shoot(0.72)
		game.good=false
		game.landing=Vector2(0,2.8)
		game.actors[5].enabled=true
		game.actors[5].pos=Vector2(0,4.45)
		game.drill=3

func record(ok,label,why):
	if not active: return
	active=false
	attempts+=1
	if ok: hits+=1
	result=label
	report=why
	countdown=2.25

func step(dt,direction):
	if not active:
		countdown-=dt
		if countdown<=0:
			reset_rep()
		return
	game.step(dt,direction)
	var g=game
	if g.phase==Game.Phase.SHOT or g.block_by>=0:
		took_shot=true
	if index<2:
		if took_shot and g.phase!=Game.Phase.SHOT:
			var key=(g.moves.brake>0 or g.moves.cross>0) if index==0 else g.moves.fake>0
			var info="出手時%s，預估命中率 %d%%"%[Contest.DESCRIPTIONS[Contest.band(g.last_pressure)],roundi(g.last_rate*100)]
			var goal=g.good and g.block_by<0
			if not key:
				record(false,"動作未完成",GUIDE[index])
			else:
				record(goal,"進球！" if goal else ("被封阻" if g.block_by>=0 else "動作完成，球沒進"),info)
		elif g.age>10 or g.phase==Game.Phase.RESET:
			record(false,"再試一次",GUIDE[index])
	elif index<=4:
		if g.block_by==0:
			var hand=g.tick-g.actors[0].block_tick
			record(true,"封阻成功","出手第 %d 格與手臂第 %d 格重疊"%[g.block_frame,hand])
		elif took_shot and (g.phase!=Game.Phase.SHOT or g.tick-g.release_tick>Contest.WINDOWS[g.shot_kind].y+12):
			var diff=Contest.offset(g.shot_kind,g.actors[0].block_tick-g.release_tick)
			var reason=g.block_hint
			if g.actors[0].block_tick<0: reason="沒有起跳，按 L 封阻"
			elif diff!=0: reason=Contest.timing_hint(g.shot_kind,diff)
			if reason=="": reason="再靠近出手點"
			record(false,"未封阻",reason)
	elif g.resolved_boards>0:
		var success=g.personal_boards>0 and g.moves.box>0
		record(success,"卡位搶板成功" if success else "再試一次","先卡位，再搶落點" if not success else "對手已被擋在身後")

