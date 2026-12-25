extends RefCounted
const G=preload("res://src/growth.gd")
const Career=preload("res://src/career.gd")
const DIM="b5c8e4"
const CARD="142846"
var m
var c
var online=false
var points=[]
var picks=[]
var skill=0
var message=""

func _init(main):
	m=main
	c=m.career

func open(from_network=false):
	online=from_network
	points=c.loadout()[1]
	picks=c.paths.duplicate(true)
	for i in 3:
		if picks[i].is_empty(): picks[i]=G.NONE.duplicate()
	skill=c.skill
	message=""
	draw()

func spare():
	return c.level()+2-points.reduce(func(a,b): return a+b,0)

func adjust(i,delta):
	if delta==1 and spare()<=0: return
	if points[i]+delta not in range(6): return
	points[i]+=delta
	message=""
	draw()

func preset(auto_fill):
	points=G.recommended(c.role,c.level()+2) if auto_fill else G.BASE.duplicate()
	message="已依位置分配，可再微調。" if auto_fill else "已退還此位置的能力點。"
	draw()

func select(i):
	if i not in c.learned: return
	skill=i
	message=""
	draw()

func pick(tier,side):
	if c.mastery[skill]+1<G.TIERS[tier]: return
	picks[skill][tier]=0 if picks[skill][tier]==side+1 else side+1
	message=""
	draw()

func cancel():
	if online: m.net_ui.menu()
	else: m.abandon()

func apply():
	for i in 3:
		if not G.valid([c.level(),points,picks[i]],c.mastery[i]): return
	c.skill=skill
	c.paths=picks.duplicate(true)
	c.equip(points,picks[skill])
	if not m.test_mode: c.store_data()
	if not c.saved:
		message="儲存失敗，配置暫留於本次遊戲。"
		draw()
		return
	if online: m.net_ui.menu("已套用培養配置，下次進房生效。",true)
	else: m.abandon()

func draw():
	m.overlay("growth")
	var p=m.panel
	m.plate(p,42,24,1196,672,"091831fc",23,"3d5776",2)
	m.plate(p,78,57,7,44,m.GOLD,3)
	m.words(p,"球員培養",101,43,183,67,36,"ffffff",true)
	m.words(p,"#%02d  %s   /   %s"%[c.number,c.nick,Career.POSITIONS[c.role]],290,51,455,50,21,m.CYAN,true)
	var xp=c.xp()%100
	var cap=c.level()==G.CAP
	m.words(p,"Lv.%02d"%c.level(),753,46,107,60,32,m.GOLD)
	m.words(p,"已達最高等級" if cap else "距離下級還差 %d XP"%(100-xp),885,44,300,33,17,DIM,true)
	m.plate(p,884,85,302,10,"32486a",5)
	if xp or cap: m.plate(p,884,85,302 if cap else maxf(4,3.02*xp),10,m.GOLD,5)
	m.plate(p,75,129,563,438,CARD,16)
	m.plate(p,655,129,547,438,CARD,16)
	m.words(p,"能力分配",99,141,160,46,24,"ffffff",true)
	m.words(p,"可用 %d 點"%spare(),251,143,115,42,18,m.CYAN)
	m.button(p,"重配",389,145,83,39,preset.bind(false),"263f62",17)
	m.button(p,"位置推薦",481,145,128,39,preset.bind(true),"21605f",17)
	for i in 6:
		var y=203+58*i
		var n=points[i]
		m.words(p,G.STATS[i],100,y,62,42,20,"ffffff",true)
		for j in 5:
			m.plate(p,164+24*j,y+14,20,14,m.CYAN if j<n else "30486a",3)
		m.words(p,G.effect(i,n),294,y,175,42,16,DIM if not n else m.CYAN,true)
		m.button(p,"−",468,y,43,42,adjust.bind(i,-1),"294365",23).disabled=n==0
		m.words(p,str(n),514,y,44,42,21)
		m.button(p,"+",560,y,48,42,adjust.bind(i,1),m.CYAN,23).disabled=n>=5 or spare()==0
	var rank=1+c.mastery[skill]
	m.words(p,"招牌技天賦",679,141,201,46,24,"ffffff",true)
	m.words(p,"Lv.%d    /    冷卻 %d 秒"%[rank,G.cooldown(rank-1,picks[skill])],955,145,226,39,18,m.GOLD)
	for i in 3:
		var locked=i not in c.learned and i!=c.skill
		var title=Career.SKILLS[i]+("・未學" if locked else "")
		var b=m.button(p,title,679+169*i,196,160,45,select.bind(i),m.GOLD if skill==i else "294567",17)
		b.disabled=locked
	for tier in 2:
		var y=249+134*tier
		var locked=rank<G.TIERS[tier]
		var unlock="招式 Lv.%d 解鎖"%G.TIERS[tier] if locked else "選擇一項，可隨時更換"
		m.words(p,("基礎   /   " if tier==0 else "進階   /   ")+unlock,680,y,490,38,16,DIM if locked else m.CYAN,true)
		for side in 2:
			var opt=G.option(skill,tier,side)
			var on=picks[skill][tier]==side+1
			var b=m.button(p,("已選・" if on else "")+opt[0]+"\n"+opt[1],679+254*side,y+40,243,76,pick.bind(tier,side),m.CYAN if on else "273f61",16)
			b.disabled=locked
			b.add_theme_color_override("font_disabled_color",Color("9fb1cf"))
	m.words(p,"完賽 +60 XP，勝利再加 25。首場額外 +40，每升一級獲得 1 點。",81,574,740,36,17,DIM,true)
	m.words(p,"使用招牌技並完賽可提升招式等級。",852,574,342,36,17,DIM,true)
	m.button(p,"取消",75,620,151,54,cancel)
	var tip="各位置分開配點，招式天賦可跨位置沿用。"+("已啟用雲端同步。" if c.connected else "進度儲存在本機。")
	if c.learned.is_empty(): tip="可先配點，建立球員時選擇相同位置即可套用。"
	m.words(p,message if message!="" else tip,239,619,718,55,18,m.CYAN if c.saved else m.RED)
	m.button(p,"儲存並套用",963,617,239,59,apply,m.GOLD,22)
