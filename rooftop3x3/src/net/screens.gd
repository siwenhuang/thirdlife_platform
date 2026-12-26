extends RefCounted
const Internet=preload("res://src/net/internet.gd")
var public_mode=OS.has_feature("web")
var invited=""
var copied
var latency_label
var resume_label
var pending_action=""
const Session=preload("res://src/net/session.gd")
const Check=preload("res://src/net/check.gd")
const Career=preload("res://src/career.gd")
var m
var room
var checker
var status
var address
var pin
var last_ip=""
var revision=-1
var ips=[]
var ip_index=0

func _init(main):
	m=main

func cleanup():
	if checker: checker.done(false,"")
	checker=null
	if room: room.close()
	room=null
	revision=-1

func leave():
	cleanup()
	m.home()

func launch():
	var loc=JavaScriptBridge.get_interface("location")
	var fragment=str(loc.hash).trim_prefix("#")
	if fragment.length()==6 and fragment.is_valid_int(): invited=fragment
	var previous=Internet.cached()
	if previous and (invited=="" or invited==previous[1]):
		connect_cloud(previous[1],previous[2])
	elif invited!="": join_screen()
	elif fragment in ["pg","dunk","layup"]:
		m.lab.open()
		if fragment!="pg":
			m.lab.change_position(4 if fragment=="dunk" else 2)
			m.lab.select(15 if fragment=="dunk" else 13)
	elif fragment=="free": m.free_play()
	elif fragment=="cut": m.begin_drill(9)
	elif fragment=="talents": m.gym.open()
	elif m.mode!="home": m.home()

func join_screen():
	cleanup()
	pending_action=""
	m.overlay("join")
	var p=m.panel
	m.plate(p,320,139,640,442,"0e1d36",23,"395476",2)
	m.words(p,"加入好友房",358,174,564,62,36,m.GOLD)
	m.words(p,"請輸入朋友提供的六位數房號",350,239,580,48,21)
	pin=m.field(invited,380,520,6)
	pin.position.y=303
	pin.placeholder_text="六位數房號"
	pin.alignment=HORIZONTAL_ALIGNMENT_CENTER
	pin.text_submitted.connect(func(_s): join())
	status=m.words(p,"加入前可設定球員" if m.career.learned.is_empty() else "已帶入邀請房號" if invited!="" else "",355,370,570,55,18,m.CYAN)
	m.button(p,"返回主場",380,464,186,66,leave)
	m.button(p,"加入房間",579,464,321,66,join,m.GOLD,23)
	if invited=="": pin.grab_focus()


func connect_cloud(code="",token="",entry=""):
	cleanup()
	room=Internet.new(m.career)
	room.entry=entry
	room.open_public(code,token)
	wait_page()

func wait_page():
	m.overlay("connecting")
	m.plate(m.panel,315,220,650,280,m.INK)
	m.words(m.panel,"正在恢復原席位…" if room.token!="" else "正在連線至雲端球場…",330,253,620,66,26,m.CYAN)
	m.words(m.panel,"斷線後保留 45 秒，請保持此分頁開啟。" if room.token!="" else "首次連線可能需要幾秒鐘。",335,329,610,38,19)
	m.button(m.panel,"取消",492,399,296,58,menu)

func share():
	var loc=JavaScriptBridge.get_interface("location")
	var url=str(loc.origin)+"/games/basketball#"+room.room_code
	DisplayServer.clipboard_set(url)
	copied.text="邀請網址   "+url

func menu(message="",success=false):
	pending_action=""
	cleanup()
	if m.game.online: m.rebuild()
	m.overlay("net_menu")
	var p=m.panel
	m.plate(p,85,49,1110,622,"0c1932fa",22)
	m.plate(p,130,86,7,44,m.GOLD,3)
	m.words(p,"天台鬥牛",157,73,208,66,39,"ffffff",true)
	m.button(p,"控衛試玩    /    30 招",372,82,250,54,m.lab.open,"235a73",20)
	m.words(p,"1–6 人連線" if public_mode else "區域網路   •   UDP 28731",670,87,267,45,20,m.CYAN)
	if public_mode: m.cloud_control(p,938,81,188,54)
	var c=m.career
	var fresh=c.learned.is_empty()
	m.plate(p,130,157,1020,86,"1c3052")
	var profile="先建立球員，再開房或加入好友。" if fresh and public_mode else "請先建立你的球員，選擇位置與招式。" if fresh else "Lv.%d   #%d   %s    /    %s    /    %s"%[c.level(),c.number,c.nick,Career.POSITIONS[c.role],Career.SKILLS[c.skill]]
	m.words(p,profile,157,173,760,54,22,m.GOLD,true)
	m.button(p,"建立球員" if fresh else "編輯球員",938,173,188,54,editor,m.GOLD if fresh else "375074")
	m.plate(p,130,269,380,228,"152843")
	m.words(p,"我是房主",154,288,315,47,26,m.CYAN,true)
	m.words(p,"分享邀請連結或六位數房號，\n讓五位朋友加入。" if public_mode else "開房後，將 IP 和房號分享給\n同一網路的其他五位玩家。",154,337,346,67,19,"d2e3f7",true)
	m.button(p,"建立房間",155,423,330,54,host,m.CYAN,22).disabled=fresh and not public_mode
	m.plate(p,530,269,620,228,"152843")
	m.words(p,"加入朋友的房間",556,288,477,47,26,m.GOLD,true)
	address=m.field(last_ip,556,342,15)
	address.position.y=347
	address.placeholder_text="房主 IPv4 位址"
	address.visible=not public_mode
	pin=m.field(invited,556 if public_mode else 913,567 if public_mode else 210,6)
	pin.position.y=347
	pin.placeholder_text="六位數房號"
	pin.text_submitted.connect(func(_s): join())
	m.button(p,"加入房間",556,423,567,54,join,m.GOLD,22).disabled=fresh and not public_mode
	var hint="每人操作自己的球員。六位真人全數準備後才會開賽。"
	if public_mode: hint="人還沒到齊？房主可以讓電腦補上空位，下一場再邀朋友。"
	if public_mode and invited!="": hint="已填入邀請房號，點「加入房間」即可。"
	status=m.words(p,message if message!="" else hint,130,509,1020,52,19,m.CYAN if success else (m.RED if message!="" else "d2e3f7"))
	m.button(p,"返回主場",130,581,185,56,leave)
	m.button(p,"球員天賦  ·  %d 點"%c.available(),328,581,203,56,m.gym.open.bind(true),"21605f",18)
	m.button(p,"裝備與潛能",545,581,189,56,m.gear.open.bind(true),"29496b",19)
	if public_mode: m.button(p,"排位賽    /    自動配對",754,581,396,56,m.open_rank,m.GOLD,21)
	else: m.button(p,"本機六席連線自測",874,581,276,56,self_test)

func after_editor():
	var action=pending_action
	pending_action=""
	if action=="join": connect_cloud(invited)
	elif action=="host": connect_cloud()
	else: menu()

func editor():
	cleanup()
	m.locker(true)

func self_test():
	if checker: return
	checker=Check.new()
	checker.start()

func host():
	if public_mode:
		if m.career.learned.is_empty():
			pending_action="host"
			editor()
			return
		connect_cloud()
		return
	cleanup()
	room=Session.new(m.career)
	if room.open_host(str(randi_range(100000,999999)))!=OK:
		menu(room.problem)
		return
	ips=[]
	for ip in IP.get_local_addresses():
		if ip.contains(":") or ip.begins_with("127.") or not ip.is_valid_ip_address(): continue
		if ip.begins_with("192.168.") or ip.begins_with("10."): ips.push_front(ip)
		else: ips.append(ip)
	if ips.is_empty(): ips.append("127.0.0.1")
	ip_index=0
	lobby()

func join():
	if not public_mode: last_ip=address.text.strip_edges()
	var code=pin.text.strip_edges()
	if public_mode:
		if code.length()!=6 or not code.is_valid_int() or code.to_int()<100000:
			status.text="請輸入朋友提供的六位數房號。"
			return
		invited=code
		if m.career.learned.is_empty():
			pending_action="join"
			editor()
			return
		connect_cloud(code)
		return
	cleanup()
	room=Session.new(m.career)
	if room.open_client(last_ip,code)!=OK:
		menu(room.problem)
		return
	m.overlay("connecting")
	m.plate(m.panel,325,240,630,240,m.INK)
	m.words(m.panel,"正在連線至 "+last_ip,340,274,600,66,25,m.CYAN)
	m.button(m.panel,"取消",492,379,296,58,menu)

func cycle_ip():
	ip_index=(ip_index+1)%ips.size()
	lobby()

func lobby():
	m.overlay("net_lobby")
	revision=room.revision
	var p=m.panel
	var mine=room.members[room.seat]
	var ranked=room is Internet and room.ranked
	m.plate(p,68,43,1144,634,"0b1831fa",22)
	m.words(p,"3 × 3    排位" if ranked else "房號   "+room.room_code,111,69,325,56,32,m.GOLD,true)
	var ip=ips[ip_index] if room.hosting and not ips.is_empty() else room.address
	if room is Internet:
		if not ranked: m.button(p,"複製邀請連結",440,75,270,45,share,"25446c",19)
		latency_label=m.words(p,"測量中",718,75,130,45,17,m.CYAN)
	elif room.hosting and ips.size()>1:
		m.button(p,"房主 IP   "+ip+"    ›",442,75,397,45,cycle_ip,"20375a",19)
	else:
		m.words(p,"房主 IP   "+ip,442,75,397,45,20)
	m.words(p,"入場 %d / 6    準備 %d / 6"%[room.count(),room.ready_count()],866,75,308,45,20,m.CYAN)
	for side in 2:
		var x=109+side*542
		var tint=m.CYAN if side==0 else m.RED
		m.words(p,"海風隊" if side==0 else "赤焰隊",x,145,520,46,25,tint,true)
		for j in 3:
			var i=j+side*3
			var row=room.members[i]
			var y=200+j*94
			if row==null:
				if ranked: continue
				m.button(p,"＋    移到這個空位",x,y,520,82,room.switch_to.bind(i),"142542",19)
				continue
			var me=i==room.seat
			var away=room is Internet and row.id in room.absent
			var title=("#%02d   "%row.number)+row.nick+("  ·  你" if me else "")+("  ·  房主" if row.id==1 and not ranked else "")
			m.plate(p,x,y,520,82,"213955" if me else "192c49",11,tint if me else "354f72",2 if me else 1)
			m.words(p,title,x+16,y+6,391,39,20,tint,true)
			m.words(p,Career.POSITIONS[row.role]+"    /    "+Career.SKILLS[row.skill]+" Lv."+str(row.rank+1),x+16,y+42,320,33,16,"c4d4ed",true)
			m.words(p,"斷線" if away else ("已準備" if row.ready else "未準備"),x+323,y+19,86,44,17,m.CYAN if row.ready else "9eafcb")
			if not me and not ranked:
				var invite=row.swap==room.seat
				var label="同意" if invite else ("取消" if mine.swap==i else "換位")
				m.button(p,label,x+417,y+17,89,48,room.switch_to.bind(i),m.GOLD if invite else "304c72",18)
	var hint=room.note
	if room is Internet and room.count()<6 and (room.note.begins_with("點空位") or room.note.begins_with("再戰")):
		hint="可點空位換隊。真人全數準備後，可由房主補 %d 位電腦開賽。"%(6-room.count())
	for row in room.members:
		if row!=null and row.swap==room.seat: hint=row.nick+" 想和你換位，點選「同意」即可交換。"
	if mine.swap!=-1: hint="等待對方同意。取消邀請或按準備可撤回。"
	if room is Internet and room.blocked: hint="等待玩家重新連線，原席位保留 45 秒。"
	copied=m.words(p,hint,109,486,1062,59,20,"dce7f8")
	if ranked:
		m.words(p,"球員到齊後自動開賽",492,578,449,61,22,m.GOLD)
		m.button(p,"退出配對",109,578,181,61,menu)
		return
	m.button(p,"解散房間" if room.hosting else "離開房間",109,578,181,61,menu)
	m.button(p,"取消準備" if mine.ready else "我準備好了",665,578,234,61,room.ready_up,"31476b" if mine.ready else m.CYAN,22)
	if room.hosting and room is Internet and room.count()<6:
		m.button(p,"電腦補位開賽",918,578,253,61,room.start_with_bots,m.GOLD,22).disabled=room.ready_count()!=room.count() or room.blocked
	elif room.hosting:
		m.button(p,"開始比賽",918,578,253,61,room.start,m.GOLD,23).disabled=room.ready_count()!=6 or (room is Internet and room.blocked)
	else:
		m.words(p,"等待房主開賽",918,578,253,61,20,m.GOLD)

func neutral():
	if room and room.state=="play":
		for k in Session.KEYS: room.press(k,false,Vector2.ZERO)
		room.move(Vector2.ZERO)

func confirm_exit():
	neutral()
	m.overlay("leaving")
	var p=m.panel
	m.plate(p,309,203,662,304,m.INK,18)
	m.words(p,"比賽仍在進行",340,231,600,59,31,m.GOLD)
	m.words(p,"排位中途離場會扣 25 分，並記一敗。" if room is Internet and room.ranked else "你是房主，離場將解散房間，本場不計戰績。" if room.hosting else "離開後其餘玩家會回到房間，本場不計戰績。",320,304,640,57,20)
	m.button(p,"確定離場",364,393,241,63,menu)
	m.button(p,"繼續比賽",651,393,262,63,back_to_match,m.CYAN,22)

func back_to_match():
	m.clear_panel()
	m.mode="play"
	m.screen.visible=true

func results():
	var g=room.game
	var side=0 if room.seat<3 else 1
	var won=g.scores[side]>g.scores[1-side]
	var db=Internet.storage() if room is Internet else null
	var record=room.room_code+"-"+str(room.epoch)
	if db and db.getItem("reward-"+room.token)==record: room.stats_committed=true
	if not room.stats_committed:
		if db: db.setItem("reward-"+room.token,record)
		room.stats_committed=true
		m.career.reward(won,g.actors[room.seat].used_skill)
		if not m.test_mode: m.career.store_data()
	m.overlay("net_results")
	var p=m.panel
	m.plate(p,127,38,1026,645,"0b1831fb",22)
	m.words(p,"勝利" if won else "落敗",178,70,200,66,38,m.GOLD if won else "c5d3f0",true)
	m.words(p,"海風   %d   —   %d   赤焰"%g.scores,381,70,518,66,32)
	m.words(p,"全場數據",916,76,184,53,21,"afc4e7")
	m.words(p,"球員",189,149,270,46,18,"b3c7e4",true)
	for j in 5:
		m.words(p,["得分","助攻","籃板","火鍋","抄截"][j],522+j*116,149,116,46,18,"b3c7e4")
	for i in 6:
		var y=201+i*56
		var row=room.members[i]
		var a=g.actors[i]
		var me=i==room.seat
		var color=m.CYAN if i<3 else m.RED
		m.plate(p,170,y,940,50,"233956" if me else "152744",8,color if me else "",1 if me else 0)
		m.words(p,"#%02d   "%row.number+row.nick+("    ·    你" if me else ""),190,y,330,50,20,color,true)
		for j in 5:
			m.words(p,str([a.points,a.assists,a.rebounds,a.blocks,a.steals][j]),522+j*116,y,116,50,21)
	if room is Internet and room.ranked:
		m.words(p,"排位勝利   +20" if won else "排位落敗   −20（最低 0 分）",174,587,425,58,23,m.GOLD)
		m.words(p,m.career.summary,194,539,893,40,19,m.CYAN)
		m.button(p,"返回大廳查詢積分",768,589,342,59,menu,m.CYAN,20)
		return
	m.button(p,"解散房間" if room.hosting else "離開房間",171,589,195,59,menu)
	m.words(p,m.career.summary if m.career.saved else "本機存檔失敗",194,539,893,40,19,m.CYAN)
	m.words(p,"離房後可調整培養配置",383,589,350,59,18,"cedff8")
	if room.hosting: m.button(p,"全員返回房間",768,589,342,59,room.return_lobby,m.GOLD,22)
	else: m.words(p,"等候房主帶隊返回房間",768,589,342,59,20,m.GOLD)

func update(dt):
	if checker:
		checker.advance()
		status.text=checker.label
		status.add_theme_color_override("font_color",Color(m.RED if checker.finished and not checker.passed else m.CYAN))
		if checker.finished: checker=null
	if not room: return false
	room.poll()
	if room is Internet:
		if room.state=="connecting" and m.mode!="connecting": wait_page()
		if room.state in ["play","results"] and m.game!=room.game:
			m.clear_panel()
			m.mode="net_loading"
			m.screen.visible=true
			m.rebuild(room.game)
			m.arena.zone_enabled=true
		if room.state in ["play","countdown","loading"] and room.blocked:
			if m.mode!="waiting":
				m.overlay("waiting")
				m.plate(m.panel,318,230,644,244,m.INK)
				m.words(m.panel,"比賽暫停   /   等待重連",330,255,620,60,29,m.GOLD)
				resume_label=m.words(m.panel,"",330,315,620,46,19)
				m.button(m.panel,"離開房間",514,381,252,57,menu)
			var missing=room.absent[0]
			var who=room.members[room.find_seat(missing)].nick
			var extra=" 等 %d 人"%room.absent.size() if room.absent.size()>1 else ""
			resume_label.text="等待 %s%s 回來    ·    保留席位 %d 秒"%[who,extra,room.remaining(missing)]
			return true
		elif m.mode=="waiting" and room.state in ["play","countdown","loading"]:
			m.clear_panel()
			m.screen.visible=true
			m.mode="net_loading"
	match room.state:
		"closed": menu(room.problem)
		"lobby":
			if m.mode!="net_lobby" or revision!=room.revision: lobby()
			if room is Internet and room.rtt>0:
				latency_label.text=str(room.rtt)+" ms"
				latency_label.add_theme_color_override("font_color",Color(m.CYAN if room.rtt<150 else m.GOLD))
		"loading","countdown":
			if m.game!=room.game:
				m.clear_panel()
				m.mode="net_loading"
				m.practice=null
				m.training.visible=false
				m.screen.visible=true
				m.rebuild(room.game)
				m.arena.zone_enabled=true
				room.loaded_court()
			m.arena.sync(m.game,dt)
			m.update_hud()
			m.badges.flash.text="等候球員入場" if room.state=="loading" else str(maxi(1,ceili(room.countdown/60.0)))
			m.badges.hint.text="你是 %s #%d   ·   %s"%["海風" if room.seat<3 else "赤焰",room.members[room.seat].number,m.career.nick]
		"play":
			if m.mode=="net_loading": back_to_match()
			var direction=m.movement() if m.mode=="play" else Vector2.ZERO
			room.move(direction)
			if room is Internet: room.render(m.arena,dt,direction)
			else: m.arena.sync(m.game,dt)
			m.update_hud()
			if room is Internet:
				m.badges.net.text="%d ms"%room.rtt if room.rtt else ""
				m.badges.net.add_theme_color_override("font_color",Color(m.RED if room.rtt>150 else m.CYAN))
				if room.tick<room.tip_until:
					m.badges.block_tip.text=room.tip
					m.badges.block_tip.add_theme_color_override("font_color",Color(m.CYAN if room.tip_good else m.GOLD))
		"results":
			if m.mode!="net_results": results()
	return true
