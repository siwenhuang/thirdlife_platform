extends RefCounted
const Game = preload("res://src/match.gd")
const Contest = preload("res://src/contest.gd")
const NAMES = ["急停與變向","假投真切","跳投封阻","上籃封阻","灌籃封阻","卡位搶板","籃下三選一","兩拍封阻","單挑搶五","變向過人","急停跳投","後撤跳投","切入上籃","突破灌籃","自由練球"]
const GUIDE = [
	"橫移後放開方向，立即按住 L。也可按 K 突破再反向。",
	"點一下 L 騙起防守者，接著按 K，切入後按住 L。",
	"按住 J 盯防。看對手起跳，在投籃離手前按 L。",
	"保持正面。等對手的球舉過頭頂再按 L。",
	"比跳投慢半拍，看到持球者往籃框移動再按 L。",
	"按住 J 卡住身後對手，白圈出現後稍等再按 L。",
	"按住 L 上籃，抬球時接 K 拉桿，或按 J 分球。",
	"看球決定起跳。直接上籃抓第一拍，收球換手等第二拍。",
	"先得 5 分獲勝，搶下籃板或抄截就能反攻。",
	"先橫移引防守跟上，反向＋突破 K，再斜切過肩。",
	"按 K 突破，途中按住 L，綠區放開。",
	"連按兩次 K 後撤，接著按住 L，綠區放開。",
	"按 K 往前切，進入上籃距離後按住 L。",
	"按 K 衝向籃框，靠近籃框時按住 L 完成灌籃。",
	"按住 L 投籃，指針到綠區時放開。"
]
const SPOTS=[Vector2(0,5.74),Vector2(0,8.57),Vector2(-5.58,5.85),Vector2(5.58,5.85),Vector2(-1.22,3.05),Vector2(1.22,3.05)]
const LOCATIONS=["罰球線","弧頂三分","左翼三分","右翼三分","籃下左側","籃下右側"]
var spot=0
var streak=0
var best=0
var feedback=0.0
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
var passed_in_air=false
var peak_space=0.0
var stumbled=false
var started=false

func _init(career, drill_index):
	profile=career
	index=drill_index
	reset_rep()

func reset_rep():
	active=true
	countdown=0.0
	took_shot=false
	passed_in_air=false
	peak_space=0.0
	stumbled=false
	started=false
	result=""
	report=""
	game=Game.new(profile,1700+index*10+attempts)
	game.setup(0 if index<2 or (index==6 or index>=8) else 1)
	game.drill=mini(index,2)
	for i in 6:
		game.actors[i].enabled=i==0 or (i==3 and index!=0 and index<10)
	var me=game.actors[0]
	var rival=game.actors[3]
	if index==Game.FREE:
		game.drill=Game.FREE
		game.rng.randomize()
		me.pos=SPOTS[spot]
		feedback=0
		game.msg(LOCATIONS[spot],0.95)
		return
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
	if index>=10 and index<Game.FREE:
		game.drill=index
		me.pos=Vector2(0,[7.65,6.65,5.72,5.12][index-10])
		if index>=12: me.role=2 if index==12 else 4
	if index==9:
		game.drill=9
		me.pos=Vector2(0,7.6)
		rival.pos=Vector2(0,6.31)
	if index==8:
		game.drill=8
		game.clock=60.0
		game.rng.randomize()
		game.msg("單挑搶五   /   海風先攻",1.2)
	if index==6:
		game.drill=6
		me.pos=Vector2(-0.45,3.88)
		rival.pos=Vector2(-0.1,2.60)
		game.actors[2].enabled=true
		game.actors[2].pos=Vector2(4.75,4.25)
	if index==7:
		game.drill=7
		rival.pos=Vector2(0.36,3.86)
		me.pos=game.RIM.lerp(rival.pos,0.39)
		game.ai_wait=1.20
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

func free_step(dt,direction):
	var g=game
	feedback=maxf(0.0,feedback-dt)
	g.step(dt,direction)
	# The return starts exactly once when the shot reaches the rim.
	if g.phase!=Game.Phase.RESET or g.elapsed!=0.0: return
	attempts+=1
	if g.good: hits+=1
	streak=streak+1 if g.good else 0
	best=maxi(best,streak)
	var move=Contest.NAMES[g.shot_kind]
	if g.shot_kind==Contest.Kind.JUMPER:
		move="三分" if g.pts==3 else "跳投"
		if g.dunk: move="灌籃"
		elif g.release_special==1: move="弧光三分"
		elif absi(g.release_offset)<=Game.GREEN*60: move+="・完美出手"
		else: move+="・%s %d 格"%["偏早" if g.release_offset<0 else "偏晚",absi(g.release_offset)]
	report="%s   %.1f m"%[move,g.release_pos.distance_to(Game.RIM)]
	result="命中" if g.good else "未進"
	feedback=2.2
	g.msg(result+"   "+report,1.25)

func step(dt,direction):
	if index==Game.FREE:
		free_step(dt,direction)
		return
	if not active:
		countdown-=dt
		if countdown<=0:
			reset_rep()
		return
	if index==9 and not started:
		# A fresh rep waits for the first move, including after a restart.
		started=direction.length()>0.14 or game.actors[0].dash>0 or game.charge>=0 or game.fake_time>0
		if not started: return
	if index==6 and game.phase==Game.Phase.PASS:
		passed_in_air=game.origin.y>1.53 and game.actors[0].jump>0
	game.step(dt,direction)
	var g=game
	if index>=10 and index<Game.FREE:
		if g.phase==Game.Phase.SHOT:
			took_shot=true
			# Let the shot and landing finish before freezing the report.
			return
		if took_shot:
			# Scoring happens before a dunker has released the rim.
			if g.dunk and g.block_by<0 and g.tick-g.release_tick<g.Finish.LAND+3: return
			var types=[Contest.Kind.JUMPER,Contest.Kind.JUMPER,Contest.Kind.LAYUP,Contest.Kind.SLAM]
			var ok=g.chain.linked and g.shot_kind==types[index-10]
			if index<12: ok=ok and g.moves.brake>0 and g.chain.step_shot==(index==11)
			var detail="出手距離 %.2f 公尺"%g.release_pos.distance_to(g.RIM)
			if index<12:
				var f=g.release_tick-g.chain.shot_start
				detail+="　·　第 %d 格放球"%f
			record(ok,NAMES[index]+"銜接成功" if ok else "再試一次",detail if ok else GUIDE[index])
		elif g.age>9 or g.phase==Game.Phase.RESET:
			record(false,"再試一次",GUIDE[index])
		return
	if index==9:
		var me=g.actors[0]
		var d=g.actors[3]
		var lead=d.pos.distance_to(g.RIM)-me.pos.distance_to(g.RIM)
		stumbled=stumbled or d.stumble
		if d.recover>0:
			peak_space=maxf(peak_space,(d.pos-me.pos).dot(d.overrun))
		if g.moves.beat>0 and lead>0.24:
			record(true,"晃倒過人！" if stumbled else "甩開防守！","橫向拉開 %.2f m　·　超前 %.2f m"%[peak_space,lead])
		elif g.phase!=Game.Phase.LIVE or g.age>7:
			var tip="等防守者往一側移動，再反向切入"
			if g.moves.beat>0: tip="已晃開，再往籃框加速切入"
			elif g.moves.contact>0: tip="撞上正面，試著從外側肩膀切過"
			record(false,"再試一次",tip)
		return
	if index==8:
		if g.phase==Game.Phase.FINAL:
			var win=g.scores[0]>g.scores[1]
			record(win,"單挑勝利" if win else "單挑落敗","%d 比 %d    ·    R 再戰"%[g.scores[0],g.scores[1]])
			countdown=INF
		return
	if index==6 and g.owner==2:
		record(passed_in_air,"空中分球" if passed_in_air else "地面傳球","抬球吸引防守後送到隊友手中" if passed_in_air else "等雙腳離地再按 J")
		return
	if g.phase==Game.Phase.SHOT or g.block_by>=0:
		took_shot=true
	if index==6:
		if took_shot and g.phase!=Game.Phase.SHOT:
			var branch=Contest.NAMES[g.shot_kind]
			var won=g.good and g.block_by<0 and g.shot_kind in [Contest.Kind.LAYUP,Contest.Kind.REVERSE]
			var tip="對手先跳時，試著拉桿或分球" if g.block_by>=0 else "籃下抬球再決定出手"
			record(won,branch+("命中" if won else ("遭封阻" if g.block_by>=0 else "未完成")), "看準防守空檔" if won else tip)
		elif g.age>8: record(false,"換個選擇",GUIDE[index])
	elif index<2:
		if took_shot and g.phase!=Game.Phase.SHOT:
			var key=(g.moves.brake>0 or g.moves.cross>0) if index==0 else (g.moves.fake>0 and g.moves.bait>0)
			var info="出手時%s，預估命中率 %d%%"%[Contest.DESCRIPTIONS[Contest.band(g.last_pressure)],roundi(g.last_rate*100)]
			var goal=g.good and g.block_by<0
			if not key:
				record(false,"動作未完成",GUIDE[index])
			else:
				record(goal,"進球！" if goal else ("被封阻" if g.block_by>=0 else "動作完成，球沒進"),info)
		elif g.age>10 or g.phase==Game.Phase.RESET:
			record(false,"再試一次",GUIDE[index])
	elif index<=4 or index==7:
		if g.block_by==0:
			var hand=g.tick-g.actors[0].block_tick
			record(true,Contest.NAMES[g.shot_kind]+"封阻成功","出手第 %d 格與手臂第 %d 格重疊"%[g.block_frame,hand])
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
