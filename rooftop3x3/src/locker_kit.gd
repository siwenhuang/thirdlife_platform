extends RefCounted
const K=preload("res://src/kit.gd")
const G=preload("res://src/growth.gd")
var m
var draft=[]
var online=false
var slot=0
var note=""
func _init(main):
	m=main
func open(net=false):
	online=net
	draft=m.career.kit.duplicate()
	select(0)
func select(i):
	slot=i
	note=""
	draw()
func change(v):
	var next=draft.duplicate()
	if slot>=3 and v>0:
		var old=next.find(v,3)
		if old>=3: next[old]=next[slot]
	next[slot]=v
	if K.valid(next,m.career.level()): draft=next
	note=""
	draw()
func cancel():
	if online: m.net_ui.menu()
	else: m.abandon()
func save():
	if not K.valid(draft,m.career.level()): return
	m.career.kit=draft.duplicate()
	if not m.test_mode: m.career.store_data()
	if not m.career.saved:
		note="暫時無法儲存，請確認同步狀態。"
		draw()
		return
	m.rebuild()
	cancel()
func draw():
	m.overlay("kit")
	var p=m.panel
	var lv=m.career.level()
	m.plate(p,52,32,1176,654,"09182efc",16,"3c516c",2)
	m.plate(p,82,61,6,42,m.GOLD,2)
	m.words(p,"裝備室",106,48,160,65,34,"ffffff",true)
	m.words(p,"Lv.%02d    %s     /     # %02d"%[lv,m.career.nick,m.career.number],278,54,479,55,22,m.CYAN,true)
	m.words(p,"裝備與符文加成",854,55,330,52,21,"eaf1ff")
	for i in 6:
		var v=draft[i]
		var label=K.SLOTS[i] if i<3 else "潛能 %d"%(i-2)
		var name="空槽"
		var color="9fb6d3"
		if i>=3 and lv<K.SOCKETS[i-3]: name="Lv.%d 解鎖"%K.SOCKETS[i-3]
		elif v and i>=3:
			name=K.RUNES[v-1]
			color=m.CYAN
		elif v:
			var tier=(v-1)>>1
			name=K.GRADES[tier]+"・"+K.ITEMS[i][(v-1)%2]
			color=K.COLORS[tier]
		var y=136+i*72
		m.button(p,label,82,y,276,62,select.bind(i),"255074" if i==slot else "172b47",18).alignment=HORIZONTAL_ALIGNMENT_LEFT
		m.plate(p,83,y+9,4,44,m.GOLD if slot==i else "345373",2)
		m.words(p,name,176,y,173,62,18,color)
	m.plate(p,377,133,467,431,"122641")
	var title="選擇"+K.SLOTS[slot]+"  /  品質隨球員等級解鎖" if slot<3 else "潛能符文  /  同一符文限用一次"
	m.words(p,title,392,141,437,48,19,m.GOLD)
	var count=8 if slot<3 else 6
	for j in count:
		var tier=j>>1
		var x=395+219*(j%2)
		var y=201+tier*80
		var req=K.UNLOCK[tier] if slot<3 else K.SOCKETS[slot-3]
		var col=K.COLORS[tier] if slot<3 else m.CYAN
		var name=K.ITEMS[slot][j%2]+"  "+K.GRADES[tier] if slot<3 else K.RUNES[j]+"  /  "+K.PAIRS[tier]
		var desc=G.STATS[slot*2+j%2]+" +%.1f"%(0.5*(tier+1)) if slot<3 else G.STATS[j]+" +1"
		if lv<req: desc+="   Lv.%d"%req
		elif draft[slot]==j+1: desc+="   已裝備"
		elif slot>=3 and draft.find(j+1,3)>=3: desc+="   交換"
		var b=m.button(p,name+"\n"+desc,x,y,207,69,change.bind(j+1),"265570" if draft[slot]==j+1 else "1f3855",17)
		b.disabled=lv<req
		b.add_theme_color_override("font_color",Color(col))
		b.add_theme_color_override("font_disabled_color",Color(col).darkened(0.2))
	if slot>=3:
		m.words(p,"同系兩枚共鳴，兩項各再加 0.5 點",386,448,450,54,17,m.CYAN)
	m.button(p,"卸下",552,520,115,36,change.bind(0),"273950",16).disabled=not draft[slot]
	var bonus=K.boost(draft)
	var pair="未啟動共鳴"
	var gems=draft.slice(3)
	for i in 3:
		if 2*i+1 in gems and 2*i+2 in gems: pair=K.PAIRS[i]+"共鳴  /  已啟動"
	for i in 6:
		var y=139+i*56
		m.words(p,G.STATS[i],878,y,80,38,19,"d7e5ff",true)
		m.words(p,"+ %.1f"%bonus[i],1090,y,86,38,19,m.CYAN if bonus[i]>0 else "92a9c6")
		m.plate(p,879,y+38,286,5,"2d4261",2)
		if bonus[i]>0: m.plate(p,879,y+38,286*bonus[i]/3.5,5,m.CYAN,2)
	m.words(p,pair,860,486,326,55,21,m.GOLD)
	m.button(p,"取消",83,594,146,57,cancel)
	m.words(p,note if note!="" else "每件裝備強化一項能力。變更會在下一場或下次進房生效。",240,591,719,62,18,"c1d4ed")
	m.button(p,"儲存並裝備",974,592,211,60,save,m.GOLD,21)
