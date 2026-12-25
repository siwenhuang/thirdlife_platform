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
var category=0
var message=""

func _init(main):
	m=main
	c=m.career

func open(from_network=false):
	online=from_network
	category=0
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
	var before=points.duplicate()
	points[i]+=delta
	var changes=[]
	for id in G.LINKS.size():
		var tier=G.tier(points,id)
		if G.tier(before,id)!=tier:
			changes.append(G.LINKS[id][0]+(" Lv.%d"%tier if tier else " 暫停"))
	message="、".join(changes)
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

func switch(i):
	category=i
	message=""
	draw()

func cost(id):
	var rank=G.tier(points,id)
	if rank>=G.NEED.size(): return 0
	var pair=G.NEED[rank]
	var index=floori(id/2.0)
	return maxi(0,pair[0]-points[G.ROOTS[index]])+maxi(0,pair[1]-points[G.PARTNERS[index][id%2]])

func unlock(id):
	var n=G.tier(points,id)
	if n>=G.NEED.size() or cost(id)>spare(): return
	var group=floori(id/2.0)
	var indices=[G.ROOTS[group],G.PARTNERS[group][id%2]]
	for i in 2:
		points[indices[i]]=maxi(points[indices[i]],G.NEED[n][i])
	message="已點亮 %s Lv.%d，儲存後生效。"%[G.LINKS[id][0],n+1]
	draw()

func stat_node(p,idx,x,y,w,h,locked=false):
	var n=points[idx]
	var active=n>0 and not locked
	var tint=m.CYAN if active else "536989"
	m.plate(p,x,y,w,h,CARD,16,tint,2)
	m.words(p,G.STATS[idx],x+14,y+8,85,38,23,"ffffff",true)
	m.words(p,"%d / 5"%n,x+w-85,y+10,70,34,18,tint if active else DIM)
	for j in 5:
		var length=(w-48)/5.0
		m.plate(p,x+16+j*(length+4),y+51,length,6,m.CYAN if j<n else "405675",3)
	m.words(p,G.effect(idx,n),x+4,y+61,w-8,34,16,DIM)
	m.button(p,"−",x+14,y+h-56,(w-38)/2,45,adjust.bind(idx,-1),"294365",25).disabled=n==0
	var b=m.button(p,"+",x+w/2+5,y+h-56,(w-38)/2,45,adjust.bind(idx,1),m.CYAN,25)
	b.disabled=locked or spare()==0 or n>=5

func tree(p):
	var root=G.ROOTS[category]
	var on=points[root]>0
	var edge=m.CYAN if on else "405675"
	m.words(p,"共同能力",347,243,264,42,19,m.GOLD)
	m.plate(p,600,366,33,4,edge,0)
	m.plate(p,630,305,4,185,edge,0)
	for side in 2:
		var id=2*category+side
		var other=G.PARTNERS[category][side]
		var tier=G.tier(points,id)
		var y=228+side*182
		var tone=m.CYAN if tier else "405675"
		m.plate(p,630,y+77,32,4,edge,0)
		m.plate(p,853,y+77,44,4,tone,0)
		m.plate(p,871,y+73,12,12,tone,6)
		stat_node(p,other,660,y,199,157,not on)
		m.plate(p,893,y,303,157,"173e46" if tier else "132640",16,tone,2)
		var info=G.LINKS[id]
		for step in 3:
			m.plate(p,1023+step*19,y+21,14,14,m.CYAN if tier>step else "476082",7)
		m.words(p,info[0],911,y+8,111,40,22,"ffffff",true)
		m.words(p,"Lv.%d"%tier if tier else "未解鎖",1080,y+9,105,37,17,m.CYAN if tier else DIM)
		var effect=info[1]%(info[2]*maxi(1,tier))
		if tier>0 and tier<3:
			var unit=" cm" if id>=8 else "%"
			effect+=" → %d"%((tier+1)*info[2])+unit
		m.words(p,effect,897,y+46,296,31,16,m.CYAN if tier else DIM)
		if tier==G.NEED.size():
			m.words(p,"已滿級",911,y+92,267,42,20,m.GOLD)
		else:
			var pair=G.NEED[tier]
			var label="下級  %s %d  +  %s %d"%[G.STATS[root],pair[0],G.STATS[other],pair[1]]
			m.words(p,label,901,y+75,288,31,16,DIM)
			var price=cost(id)
			var can=price<=spare()
			var txt=("升級" if tier else "點亮")+"   −%d 點"%price if can else "還差 %d 點"%(price-spare())
			var b=m.button(p,txt,910,y+109,269,38,unlock.bind(id),"266067",17)
			b.disabled=not can
			b.add_theme_color_override("font_disabled_color",Color(DIM))
	stat_node(p,root,352,287,253,158)
	m.words(p,"點 + 投入 1 點，或直接點亮分支。",332,459,299,37,16,DIM)
	var guide=["減少掉球或提升急停命中","強化定點三分或接球即投","強化切入或滑步干擾","強化抄球或舉手干擾","搶高點或站穩卡位"][category]
	m.words(p,guide,326,197,311,42,19,m.CYAN)

func skills(p):
	var rank=1+c.mastery[skill]
	for i in 3:
		var locked=i not in c.learned and i!=c.skill
		var label=Career.SKILLS[i]+("  /  未學" if locked else "")
		var b=m.button(p,label,355+284*i,223,269,52,select.bind(i),m.GOLD if skill==i else "294567",19)
		b.disabled=locked
	for tier in 2:
		var x=355+tier*431
		var locked=rank<G.TIERS[tier]
		var unlock="招式 Lv.%d 解鎖"%G.TIERS[tier] if locked else "二選一，可隨時更換"
		m.words(p,("基礎    /    " if tier==0 else "進階    /    ")+unlock,x,290,410,42,19,DIM if locked else m.CYAN)
		for side in 2:
			var opt=G.option(skill,tier,side)
			var on=picks[skill][tier]==side+1
			var b=m.button(p,("已選   " if on else "")+opt[0]+"\n"+opt[1],x,342+side*99,405,87,pick.bind(tier,side),m.CYAN if on else CARD,19)
			b.disabled=locked
			b.add_theme_color_override("font_disabled_color",Color("9fb1cf"))
	m.words(p,"招式 Lv.%d    /    冷卻 %d 秒    ·    使用招牌技並完賽可提升招式等級。"%[rank,G.cooldown(rank-1,picks[skill])],340,537,870,45,18,m.GOLD)

func draw():
	m.overlay("growth",false)
	var p=m.panel
	m.plate(p,0,0,1280,720,"09172e",0)
	m.plate(p,62,42,6,48,m.GOLD,3)
	m.words(p,"球員天賦",87,27,217,72,38,"ffffff",true)
	m.words(p,"#%02d   %s   /   %s"%[c.number,c.nick,Career.POSITIONS[c.role]],305,41,458,48,21,DIM,true)
	m.words(p,"Lv.%02d"%c.level(),778,38,105,56,28,m.GOLD)
	var xp=c.xp()%100
	var cap=c.level()==G.CAP
	m.words(p,"已達最高等級" if cap else "距離下級還差 %d XP"%(100-xp),905,35,300,33,17,DIM,true)
	m.plate(p,905,80,292,8,"32486a",4)
	if xp or cap: m.plate(p,905,80,292 if cap else maxf(4,2.92*xp),8,m.GOLD,4)
	m.plate(p,63,112,1134,2,"233d5c",1)
	for i in 5:
		var y=137+i*74
		var b=m.button(p,"",62,y,241,63,switch.bind(i),m.CYAN if i==category else "192f4e")
		var ink=m.INK if i==category else "ffffff"
		m.place(b,preload("res://src/court_icon.gd").new(["dash","shot","growth","guard","ball"][i],ink),18,16,31,31)
		m.words(b,G.CATEGORIES[i],67,6,98,49,23,ink,true)
		var sum_tiers=G.tier(points,2*i)+G.tier(points,2*i+1)
		m.words(b,"%d / 6"%sum_tiers,158,9,70,44,17,ink)
	m.button(p,"招牌技專精",62,517,241,54,switch.bind(5),m.GOLD if category==5 else "2e4163",19)
	m.button(p,"重配",373,139,98,49,preset.bind(false),"263f62",19)
	m.button(p,"位置推薦",481,139,136,49,preset.bind(true),"21605f",19)
	m.words(p,"可用  %d  點"%spare(),1018,134,178,56,24,m.GOLD)
	m.words(p,"每升一級多 1 點，同位置能力共用。",634,140,373,47,17,DIM)
	if category==5: skills(p)
	else: tree(p)
	m.plate(p,63,597,1134,2,"233d5c",1)
	m.button(p,"取消",65,620,151,56,cancel)
	var tip="退點會同步調整相連天賦。可免費重配，儲存後下場生效。"
	if c.learned.is_empty(): tip="可先配點，建立球員時選擇相同位置即可套用。"
	m.words(p,message if message!="" else tip,231,619,718,55,18,m.CYAN if c.saved else m.RED)
	m.button(p,"儲存並套用",958,616,239,61,apply,m.GOLD,22)
