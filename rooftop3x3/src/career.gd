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
const Kit=preload("res://src/kit.gd")
var kit=Kit.EMPTY.duplicate()
var connected=false
var cloud=null

func portable():
	var data={"kit":kit,"version":1,"builds":[],"paths":[]}
	for k in ["nick","number","role","hair","skill","games","wins","learned","mastery"]:
		data[k]=get(k)
	for stats in builds: data.builds.append(stats if stats.size()==6 else Growth.BASE)
	for picks in paths: data.paths.append(picks if picks.size()==2 else Growth.NONE)
	return JSON.stringify(data)

func import_player(raw):
	# Godot decodes JSON numbers as floats. Convert each field before applying
	# the same allocation limits used when entering a public match.
	var data=JSON.parse_string(raw)
	if not data is Dictionary or data.get("version")!=1: return false
	if not data.get("nick") is String or data.nick.strip_edges().is_empty() or data.nick.length()>8: return false
	for k in ["number","role","hair","skill","games","wins"]:
		if not data.get(k) is float or data[k]!=floor(data[k]) or data[k]<0 or data[k]>10000000: return false
		data[k]=int(data[k])
	if data.number<1 or data.number in [11,35] or data.number>99 or data.role>4 or data.hair>3 or data.skill>2 or data.wins>data.games: return false
	for k in ["builds","paths","mastery","learned"]:
		if not data.get(k) is Array: return false
	if data.builds.size()!=5 or data.paths.size()!=3 or data.mastery.size()!=3 or data.learned.size()>3: return false
	for row in data.builds+data.paths+[data.mastery,data.learned]:
		if not row is Array: return false
		for i in row.size():
			if not row[i] is float or row[i]!=floor(row[i]) or row[i]<0 or row[i]>5: return false
			row[i]=int(row[i])
	if data.skill not in data.learned or data.learned.size()>data.games+1: return false
	for n in data.learned:
		if n>2 or data.learned.count(n)>1: return false
	var lv=1+mini(19,floori((data.games*60+data.wins*25+(40 if data.games else 0))/100.0))
	var gear=Kit.EMPTY.duplicate()
	if data.has("kit"):
		if not data.kit is Array or data.kit.size()!=6: return false
		for i in 6:
			if not data.kit[i] is float or data.kit[i]!=floor(data.kit[i]) or data.kit[i]<0 or data.kit[i]>8: return false
			gear[i]=int(data.kit[i])
		if not Kit.valid(gear,lv): return false
	for stats in data.builds:
		if not Growth.valid([lv,stats,Growth.NONE],0): return false
	for i in 3:
		if data.mastery[i]>4 or not Growth.valid([lv,Growth.BASE,data.paths[i]],data.mastery[i]): return false
	for k in ["nick","number","role","hair","skill","games","wins","learned","mastery","builds","paths"]:
		set(k,data[k])
	kit=gear
	summary=""
	saved=true
	return true

func xp():
	return mini(1900,games*60+wins*25+(40 if games>0 else 0))

func level():
	return 1+floori(xp()/100.0)

func loadout():
	var stats=builds[role] if not builds[role].is_empty() else Growth.BASE
	var picks=paths[skill] if not paths[skill].is_empty() else Growth.NONE
	var data=[level(),stats.duplicate(),picks.duplicate()]
	if kit!=Kit.EMPTY: data.append(kit.duplicate())
	return data

func available():
	return level()+2-loadout()[1].reduce(func(a,b): return a+b,0)

func equip(stats,picks):
	if not Growth.valid([level(),stats,picks],mastery[skill]): return false
	builds[role]=stats.duplicate()
	paths[skill]=picks.duplicate()
	return true

# The web filesystem syncs asynchronously. Keep a small synchronous copy of
# career values only, never the room token. A later file save takes priority.
const WEB_KEY="thirdlife.basketball.career.v1"
func encode_backup(cfg):
	var data={}
	for section in ["player","growth"]:
		if not cfg.has_section(section): continue
		data[section]={}
		for k in cfg.get_section_keys(section):
			data[section][k]=cfg.get_value(section,k)
	return Marshalls.variant_to_base64(data,false)

func recover(cfg,encoded):
	if not encoded is String or encoded.is_empty() or encoded.length()>16384: return false
	var data=Marshalls.base64_to_variant(encoded,false)
	if not data is Dictionary or not data.get("player") is Dictionary: return false
	var version=data.player.get("updated",0)
	if not version is int or version<=int(cfg.get_value("player","updated",0)): return false
	if not data.player.get("nick") is String: return false
	for section in ["player","growth"]:
		if not data.get(section,{}) is Dictionary: return false
		for key in data.get(section,{}):
			if not key is String: return false
			var value=data[section][key]
			if section=="player" and not (value is int or value is bool or value is String): return false
	cfg.clear()
	for section in ["player","growth"]:
		for key in data.get(section,{}):
			cfg.set_value(section,key,data[section][key])
	return true

func restore(path = SAVE):
	var cfg = ConfigFile.new()
	var loaded=cfg.load(path)==OK
	if OS.has_feature("web") and path==SAVE:
		var db=JavaScriptBridge.get_interface("localStorage")
		if db and recover(cfg,db.getItem(WEB_KEY)): loaded=true
	if not loaded:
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

	var gear=cfg.get_value("growth","kit",Kit.EMPTY)
	kit=gear.duplicate() if Kit.valid(gear,level()) else Kit.EMPTY.duplicate()
	for i in 5:
		var stats=cfg.get_value("growth","role"+str(i),Growth.BASE)
		builds[i]=stats if Growth.valid([level(),stats,Growth.NONE],0) else []
	for i in 3:
		var picks=cfg.get_value("growth","skill"+str(i),Growth.NONE)
		paths[i]=picks if Growth.valid([level(),Growth.BASE,picks],mastery[i]) else []

func store_data(path = SAVE):
	if path==SAVE and connected:
		saved=cloud!=null and cloud.save(portable())
		return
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
	cfg.set_value("growth","kit",kit)
	cfg.set_value("player","updated",int(Time.get_unix_time_from_system()*1000000))
	saved = cfg.save(path) == OK
	if OS.has_feature("web") and path==SAVE:
		var db=JavaScriptBridge.get_interface("localStorage")
		if db:
			var encoded=encode_backup(cfg)
			db.setItem(WEB_KEY,encoded)
			saved=db.getItem(WEB_KEY)==encoded or saved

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
