extends RefCounted

const SAVE = "user://career_v1.cfg"
const POSITIONS = ["PG　控球後衛", "SG　得分後衛", "SF　小前鋒", "PF　大前鋒", "C　中鋒"]
const TRAITS = ["移動最快，適合切入分球", "擅長跑出空檔投三分", "移動均衡，中距離命中加成", "近投加成，籃下可灌籃", "搶板範圍最大，籃下可灌籃"]
const MASTERS = ["季航", "柳澄", "岳磊"]
const SKILLS = ["疾風步", "弧光三分", "雷霆扣籃"]
const HINTS = ["沿移動方向衝刺，未指定方向時直切籃下", "三分線外直接抓準出手時機，仍會受干擾", "距離籃框 2.6 公尺內起跳，任何位置都能灌籃"]
const HAIR = ["午夜藍", "焦糖棕", "霧銀灰", "葡萄紫"]
var nick = "阿風"
var number = 7
var role = 0
var hair = 0
var skill = 0
var games = 0
var wins = 0
var learned = []
var mastery = [0,0,0]
var saved = true
const Growth=preload("res://src/growth.gd")
var builds=[[],[],[],[],[]]
var paths=[[],[],[]]
var summary=""

func xp():
	return mini(1900,games*60+wins*25+(40 if games>0 else 0))

func level():
	return 1+floori(xp()/100.0)

func loadout():
	var stats=builds[role] if not builds[role].is_empty() else Growth.BASE
	var picks=paths[skill] if not paths[skill].is_empty() else Growth.NONE
	return [level(),stats.duplicate(),picks.duplicate()]

func available():
	return level()+2-loadout()[1].reduce(func(a,b): return a+b,0)

func equip(stats,picks):
	if not Growth.valid([level(),stats,picks],mastery[skill]): return false
	builds[role]=stats.duplicate()
	paths[skill]=picks.duplicate()
	return true

func restore(path = SAVE):
	var cfg = ConfigFile.new()
	if cfg.load(path) != OK:
		return
	nick = str(cfg.get_value("player","nick","阿風")).strip_edges().left(8)
	number = clampi(int(cfg.get_value("player","number",7)),1,99)
	role = clampi(int(cfg.get_value("player","role",0)),0,4)
	hair = clampi(int(cfg.get_value("player","hair",0)),0,3)
	skill = clampi(int(cfg.get_value("player","skill",0)),0,2)
	games = maxi(0,int(cfg.get_value("player","games",0)))
	wins = clampi(int(cfg.get_value("player","wins",0)),0,games)
	learned.clear()
	for i in 3:
		if cfg.get_value("player","learned"+str(i),false):
			learned.append(i)
		mastery[i] = clampi(int(cfg.get_value("player","xp"+str(i),0)),0,4)
	if not learned.is_empty() and skill not in learned:
		skill = learned[0]

	for i in 5:
		var stats=cfg.get_value("growth","role"+str(i),Growth.BASE)
		builds[i]=stats if Growth.valid([level(),stats,Growth.NONE],0) else []
	for i in 3:
		var picks=cfg.get_value("growth","skill"+str(i),Growth.NONE)
		paths[i]=picks if Growth.valid([level(),Growth.BASE,picks],mastery[i]) else []

func store_data(path = SAVE):
	var cfg = ConfigFile.new()
	for k in ["nick","number","role","hair","skill","games","wins"]:
		cfg.set_value("player",k,get(k))
	for i in 3:
		cfg.set_value("player","learned"+str(i),i in learned)
		cfg.set_value("player","xp"+str(i),mastery[i])
	for i in 5:
		if not builds[i].is_empty(): cfg.set_value("growth","role"+str(i),builds[i])
	for i in 3:
		if not paths[i].is_empty(): cfg.set_value("growth","skill"+str(i),paths[i])
	saved = cfg.save(path) == OK

func can_learn(i):
	return i >= 0 and i <= 2 and (i in learned or learned.size() < games+1)

func enroll(who, jersey, position_id, look, choice):
	if not can_learn(choice) or who.strip_edges().is_empty() or jersey in [11,35] or jersey < 1 or jersey > 99:
		return false
	nick = who.strip_edges().left(8)
	number = jersey
	role = clampi(position_id,0,4)
	hair = clampi(look,0,3)
	skill = choice
	if skill not in learned:
		learned.append(skill)
	return true

func reward(won, used):
	var before=xp()
	var old_level=level()
	var rank=mastery[skill]
	games += 1
	if won:
		wins += 1
	if used:
		mastery[skill] = mini(4,mastery[skill]+1)
	summary="球員 Lv.%d"%level()
	if xp()>before: summary+="  +%d XP"%(xp()-before)
	else: summary+="  已滿級"
	if level()>old_level: summary+="   能力點 +%d"%(level()-old_level)
	if mastery[skill]>rank:
		summary+="   "+("天賦解鎖" if mastery[skill]+1 in Growth.TIERS else "招式升級")
