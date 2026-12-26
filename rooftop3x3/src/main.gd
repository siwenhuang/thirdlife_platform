extends Node3D
const Contest = preload("res://src/contest.gd")
const Practice = preload("res://src/practice.gd")
var practice=null
var speed_mode=0
var advance_button
var skip_tick=false
var contest_bg
var training
var timeline
var window_bar
var hand_bar
var cursor
var timeline_title
var slow_button
var tally
const Career = preload("res://src/career.gd")
const Game = preload("res://src/match.gd")
const Arena = preload("res://src/arena.gd")
const INK = "101c36"
const GOLD = "ffce45"
const CYAN = "53f5df"
const RED = "ff7065"
const KEYS = {KEY_J:"pass",KEY_K:"dash",KEY_L:"shot",KEY_SPACE:"shot",KEY_I:"skill"}
const PAD={JOY_BUTTON_A:"pass",JOY_BUTTON_B:"dash",JOY_BUTTON_X:"shot",JOY_BUTTON_Y:"skill"}
var pad_id=-1
var pad_hints=false
var pressed_by={}
var joy_center=Vector2(151,573)
const JOY = Vector2(151,573)
var career = Career.new()
var game
var arena
var layer
var ui
var screen
var panel
var mode = "home"
var selected = 0
var buttons = {}
var badges = {}
var menu_cards = []
var name_field
var number_field
var role_field
var look_field
var guide
var error_label
var role_help
var knob
var joy_id = -99
var stick = Vector2.ZERO
const DIRECTIONS={KEY_A:Vector2.LEFT,KEY_LEFT:Vector2.LEFT,KEY_D:Vector2.RIGHT,KEY_RIGHT:Vector2.RIGHT,KEY_W:Vector2.UP,KEY_UP:Vector2.UP,KEY_S:Vector2.DOWN,KEY_DOWN:Vector2.DOWN}
var direction_order=[]
const STICK_TRAVEL=44.0
var fingers = {}
var test_mode = false
var net_ui
var pause_button
var online_edit=false
var lab
var lobby
var profile_only=false
var controls
var free_ui
var reset_button
var gym
var gear
var timing_meter
var meter_line
var hold_start=-1
var compact=false
var stick_pad
var stick_label
var cloud_button
var cloud_poll=0.0
var court_audio=preload("res://src/court_audio.gd").new()
var sound_button

func toggle_sound():
	court_audio.toggle()
	sound_button.text="音效 關" if court_audio.muted else "音效 開"

func _ready():
	add_child(court_audio)
	Input.use_accumulated_input=false
	Input.joy_connection_changed.connect(on_pad_connection)
	if not test_mode:
		career.restore()
	layer = CanvasLayer.new()
	layer.layer=4
	add_child(layer)
	var theme = Theme.new()
	theme.default_font_size=20
	if OS.has_feature("web") and ResourceLoader.exists("res://assets/court.ttf"):
		var ui_font=FontVariation.new()
		ui_font.base_font=load("res://assets/court.ttf")
		ui_font.variation_opentype={0x77676874:550.0}
		theme.default_font=ui_font
	ui = Control.new()
	ui.size=Vector2(1280,720)
	ui.theme=theme
	ui.mouse_filter=Control.MOUSE_FILTER_IGNORE
	layer.add_child(ui)
	net_ui=preload("res://src/net/screens.gd").new(self)
	gym=preload("res://src/training_room.gd").new(self)
	gear=preload("res://src/locker_kit.gd").new(self)
	lab=preload("res://src/guard_lab.gd").new(self)
	lobby=preload("res://src/lobby.gd").new(self)
	free_ui=preload("res://src/free_ui.gd").new(self)
	create_hud()
	rebuild()
	if OS.has_feature("web"):
		career.cloud=JavaScriptBridge.get_interface("CourtCloud")
	home()
	if OS.has_feature("web"):
		if career.cloud and career.cloud.resume(career.portable()):
			overlay("cloud_loading")
			words(panel,"正在讀取雲端球員…",300,303,680,80,28,CYAN)
		else: net_ui.launch()

func cloud_control(parent,x,y,w,h):
	if not career.cloud: return
	cloud_button=button(parent,str(career.cloud.label()),x,y,w,h,open_cloud,"29496b",18)

func open_rank():
	if career.cloud: career.cloud.rank()

func open_cloud():
	if career.cloud and mode in ["home","net_menu"]:
		career.cloud.open(career.portable())

func sync_account(dt):
	if not career.cloud or mode not in ["home","net_menu","cloud_loading"]: return
	cloud_poll-=dt
	if cloud_poll>0: return
	cloud_poll=0.15
	if is_instance_valid(cloud_button): cloud_button.text=str(career.cloud.label())
	var raw=career.cloud.take()
	if not raw is String or raw.is_empty(): return
	if raw.begins_with("rank:"):
		var invitation=raw.split(":")
		if invitation.size()==3: net_ui.connect_cloud(invitation[1],"",invitation[2])
		return
	var loading=mode=="cloud_loading"
	var network=mode=="net_menu"
	if raw=="guest":
		var guest=Career.new()
		guest.cloud=career.cloud
		guest.restore()
		career=guest
		gym=preload("res://src/training_room.gd").new(self)
	elif career.import_player(raw):
		career.connected=true
	else:
		career.cloud.reset()
		net_ui.menu("無法讀取雲端球員，本機存檔未變更。")
		return
	rebuild()
	if loading: net_ui.launch()
	elif network: net_ui.menu()
	else: home()

func rebuild(match_state=null,guest=null):
	if arena:
		remove_child(arena)
		arena.queue_free()
	arena=Arena.new()
	arena.audio=court_audio
	add_child(arena)
	var profile=guest if guest else career
	game=match_state if match_state else Game.new(profile)
	arena.court_font=ui.theme.default_font
	arena.build(profile,game.roster)
	arena.juice.badges=badges
	pause_button.text="離場  P" if game.online else "暫停  P"
	arena.sync(game,1)
	update_hud()

func skin(bg,r=12,edge="",stroke=0):
	var s=StyleBoxFlat.new()
	s.bg_color=Color(bg)
	s.set_corner_radius_all(r)
	if edge!="":
		s.border_color=Color(edge)
		s.set_border_width_all(stroke)
	return s

func place(parent,obj,x,y,w,h):
	parent.add_child(obj)
	obj.position=Vector2(x,y)
	obj.size=Vector2(w,h)
	return obj

func plate(parent,x,y,w,h,bg,r=12,edge="",stroke=0):
	var b=Panel.new()
	b.add_theme_stylebox_override("panel",skin(bg,r,edge,stroke))
	b.mouse_filter=Control.MOUSE_FILTER_IGNORE
	return place(parent,b,x,y,w,h)

func words(parent,value,x,y,w,h,px,col="ffffff",left=false):
	var b=Label.new()
	b.text=value
	b.add_theme_color_override("font_color",Color(col))
	b.add_theme_font_size_override("font_size",px)
	b.horizontal_alignment=HORIZONTAL_ALIGNMENT_LEFT if left else HORIZONTAL_ALIGNMENT_CENTER
	b.vertical_alignment=VERTICAL_ALIGNMENT_CENTER
	b.mouse_filter=Control.MOUSE_FILTER_IGNORE
	return place(parent,b,x,y,w,h)

func style_button(b,tone,r=10):
	var color = Color(INK if tone==GOLD or tone==CYAN else "ffffff")
	for k in ["font_color","font_pressed_color","font_hover_color","font_focus_color"]:
		b.add_theme_color_override(k,color)
	b.add_theme_stylebox_override("normal",skin(tone,r,"ffffff44",2))
	b.add_theme_stylebox_override("hover",skin(Color(tone).lightened(0.12).to_html(),r,"ffffff99",2))
	b.add_theme_stylebox_override("pressed",skin(Color(tone).darkened(0.08).to_html(),r,"ffffff",3))
	b.add_theme_stylebox_override("disabled",skin("1b2944c9",r,"7186a0",1))

func button(parent,value,x,y,w,h,callback,tone="263c61",px=20,r=10):
	var b=Button.new()
	b.text=value
	b.focus_mode=Control.FOCUS_NONE
	b.mouse_default_cursor_shape=Control.CURSOR_POINTING_HAND
	style_button(b,tone,r)
	b.add_theme_font_size_override("font_size",px)
	if callback.is_valid():
		b.pressed.connect(callback)
	return place(parent,b,x,y,w,h)

func create_hud():
	screen=Control.new()
	screen.size=ui.size
	screen.mouse_filter=Control.MOUSE_FILTER_IGNORE
	ui.add_child(screen)
	plate(screen,416,16,448,67,INK,14)
	plate(screen,416,76,151,6,CYAN,2)
	plate(screen,713,76,151,6,RED,2)
	words(screen,"海風",425,16,72,62,23,CYAN)
	words(screen,"赤焰",783,16,72,62,23,RED)
	badges.home=words(screen,"0",490,12,75,67,36)
	badges.away=words(screen,"0",715,12,75,67,36)
	plate(screen,568,10,144,77,"081125")
	badges.time=words(screen,"02:00",568,13,144,62,36)
	plate(screen,603,76,74,33,GOLD,8)
	badges.clock=words(screen,"18",603,73,74,36,22,INK)
	plate(screen,23,22,190,49,"101c36eb",9)
	badges.identity=words(screen,"",23,22,190,49,19,CYAN)
	badges.net=words(screen,"",1004,23,128,44,18,CYAN)
	badges.net.add_theme_constant_override("outline_size",7)
	badges.net.add_theme_color_override("font_outline_color",Color(INK))
	badges.block_tip=words(screen,"",363,590,480,48,22,GOLD)
	badges.block_tip.add_theme_constant_override("outline_size",10)
	badges.block_tip.add_theme_color_override("font_outline_color",Color(INK))
	sound_button=button(screen,"音效 關" if court_audio.muted else "音效 開",224,22,109,48,toggle_sound,INK,18)
	pause_button=button(screen,"暫停  P",1140,22,116,48,pause_game,INK)
	stick_pad=plate(screen,70,492,162,162,"10203d77",81,"ffffff9f",3)
	knob=plate(screen,116,538,70,70,"e1efffc3",35,"ffffff",3)
	stick_label=words(screen,"WASD  移動",77,663,148,32,16)
	controls=preload("res://src/controls.gd").new(self)
	controls.build()
	plate(screen,282,658,550,46,"0b162ef0",23)
	badges.hint=words(screen,"",282,658,550,46,17)
	badges.flash=words(screen,"",767,142,485,47,26,GOLD)
	badges.flash.add_theme_constant_override("outline_size",10)
	badges.flash.add_theme_color_override("font_outline_color",Color(INK))

	timing_meter=plate(screen,0,0,22,136,"091529ed",10,"91a6c0",1)
	plate(timing_meter,7,8,8,120,"485972",4)
	plate(timing_meter,5,128-120*(Game.PURE+Game.GREEN)/Game.RELEASE,12,120*2*Game.GREEN/Game.RELEASE,CYAN,3)
	meter_line=plate(timing_meter,1,126,20,4,"ffffff",2)
	timing_meter.visible=false
	contest_bg=plate(screen,23,81,190,45,"0a1832ee",9)
	badges.pressure=words(contest_bg,"",0,0,190,45,18,CYAN)
	training=Control.new()
	training.size=ui.size
	training.mouse_filter=Control.MOUSE_FILTER_IGNORE
	screen.add_child(training)
	training.visible=false
	plate(training,397,8,486,104,INK,16)
	tally=words(training,"",402,14,476,44,21,CYAN)
	badges.report=words(training,"",402,55,476,45,18,GOLD)
	reset_button=button(training,"重來  R",1007,22,120,48,retry,INK,19)
	slow_button=button(training,"速度  1×",892,22,106,48,toggle_speed,INK,17)
	advance_button=button(training,"下一格  F",892,79,123,43,advance_one,GOLD,17)
	timeline=plate(training,23,141,346,112,"0a1832f2",13)
	timeline_title=words(timeline,"",14,6,320,36,15,"ffffff",true)
	words(timeline,"出手",9,42,54,29,15,GOLD)
	words(timeline,"手臂",9,74,54,29,15,CYAN)
	for y in [51,83]: plate(timeline,70,y,258,12,"41516a",5)
	window_bar=plate(timeline,190,49,36,16,GOLD,4)
	hand_bar=plate(timeline,190,81,54,16,CYAN,4)
	cursor=plate(timeline,190,43,3,60,"ffffff",1)

	free_ui.build()

func clear_panel():
	if mode in ["home","locker"]:
		lobby.preview=null
		arena.cam.cull_mask=1
		arena.visible=true
	if is_instance_valid(panel):
		ui.remove_child(panel)
		panel.queue_free()
	panel=null
	joy_id=-99
	joy_center=JOY
	stick_pad.position=JOY-Vector2(81,81)
	hold_start=-1
	pressed_by.clear()
	direction_order.clear()
	stick=Vector2.ZERO
	fingers.clear()
	for b in buttons.values(): b.scale=Vector2.ONE
	knob.position=JOY-Vector2(35,35)

func overlay(next,shade=true):
	clear_panel()
	mode=next
	screen.visible=false
	panel=Control.new()
	panel.size=ui.size
	ui.add_child(panel)
	if shade:
		plate(panel,0,0,1280,720,"071229a8",0)

func home():
	overlay("home",false)
	practice=null
	training.visible=false
	arena.zone_enabled=false
	arena.sync(game,1)
	arena.cam.cull_mask=0
	lobby.draw()

func free_play():
	begin_drill(Game.FREE)

func edit_profile():
	locker(false,true)

func start_or_enroll():
	if career.learned.is_empty():
		locker()
	else:
		start()

func start():
	practice=null
	training.visible=false
	arena.zone_enabled=true
	clear_panel()
	mode="play"
	screen.visible=true
	game=Game.new(career)
	game.msg("海風先攻",1.1)
	arena.sync(game,1.0)
	update_hud()

func drill_menu():
	if practice and practice.index==Game.FREE: practice=null
	if lab.trial:
		lab.open()
		return
	overlay("drills")
	plate(panel,62,35,1156,650,"0c1932fa",22)
	words(panel,"專項練習",106,64,337,60,37,"ffffff",true)
	words(panel,"挑一個想練的動作，完成後會自動重來。",107,125,685,40,20,"bcd2ea",true)
	button(panel,"返回主場",1000,72,168,60,abandon)
	var groups=[[0,9,1,11,10],[12,13,6,8],[2,3,4,7,5]]
	for group in 3:
		var x=107+group*361
		words(panel,["運球與跳投","攻框與實戰","防守與籃板"][group],x,177,323,49,23,CYAN,true)
		for j in groups[group].size():
			var id=groups[group][j]
			button(panel,Practice.NAMES[id],x,238+j*75,339,62,begin_drill.bind(id),"245070" if id==8 else "1b3353",22)
	button(panel,"自由練球",468,538,339,62,free_play,GOLD,23)
	words(panel,"T   切換速度　　　 F   逐格　　　 R   重來　　　 P   暫停",125,616,1030,45,18,"bbcee2")

func begin_drill(i,guest=null):
	clear_panel()
	speed_mode=0
	advance_button.visible=false
	slow_button.text="速度  1×"
	practice=Practice.new(guest if guest else career,i)
	free_ui.configure(i==Game.FREE)
	mode="play"
	screen.visible=true
	training.visible=true
	arena.zone_enabled=true
	game=practice.game
	arena.sync(game,1)
	update_hud()

func retry():
	if not practice: return
	clear_panel()
	practice.reset_rep()
	game=practice.game
	arena.sync(game,1)
	update_hud()

func toggle_speed():
	speed_mode=(speed_mode+1)%3
	slow_button.text=["速度  1×","速度  ½×","逐格"][speed_mode]
	advance_button.visible=speed_mode==2

func advance_one():
	if practice and mode=="play" and speed_mode==2:
		if practice.active: update_rep(1.0/60)
		else: retry()

func update_rep(dt):
	var previous=game
	practice.step(dt,movement())
	game=practice.game
	if previous!=game: clear_panel()
	arena.sync(game,dt)
	update_hud()

func drill_hud():
	var i=practice.index
	if i==Game.FREE:
		free_ui.refresh()
		return
	if i==8:
		timeline.visible=false
		advance_button.text="下一格  F" if practice.active else "再戰  F"
		tally.text="海風   %d      %s      %d   赤焰"%[game.scores[0],badges.time.text,game.scores[1]]
		badges.report.text="1 對 1 搶五    /    進攻剩 %d 秒"%ceili(game.possession) if practice.active else practice.result+"    "+practice.report
		if not practice.active:
			badges.hint.text="R 再戰    /    P 切換練習項目"
			badges.flash.text=""
		elif game.phase==Game.Phase.LIVE and game.team==0:
			if game.fake_time>0 and game.actors[0].dash<=0:
				badges.hint.text="看防守是否起跳　 /　 K 切入　 /　 L 再投"
			elif game.chain.in_range(game,game.actors[0]):
				badges.hint.text="按住 L 攻框   /   抬球時按 K 拉桿"
			else: badges.hint.text="K 突破後左右連切   /   再按 K 後撤   /   L 跳投"
		return
	tally.text="%s    %d / %d 成功"%[Practice.NAMES[i],practice.hits,practice.attempts]
	badges.report.text=practice.report if not practice.active else ("按 R 重來   ·   P 暫停" if i<2 or i in [5,6] else "黃條是出手窗口，綠條是手臂有效期")
	if i>=10 and practice.active:
		var state="按 K 起步"
		var p=game.actors[0]
		if game.phase==Game.Phase.SHOT: state="出手"
		elif game.at_rim(): state="強力起跳" if game.power_takeoff else "收球跨步"
		elif game.charge>=0: state="綠區放開 L"
		elif i==11 and p.dash>0 and not p.stepback: state="再按 K 後撤"
		elif game.chain.retreating(game,p): state="後撤接 L"
		elif i>=12:
			state=("中鋒" if i==13 else "小前鋒")+"　·　"+("按住 L" if game.chain.in_range(game,p) and (i==12 or p.pos.distance_to(Game.RIM)<2.24) else "靠近籃框")
		elif p.dash>0: state="按住 L 收球"
		badges.report.text=state+"　 ·　 距籃框 %.2f 公尺"%p.pos.distance_to(Game.RIM)
	if i==1 and practice.active:
		badges.report.text="騙起成功　 ·　 切過肩膀再出手" if game.moves.bait>0 else "輕點 L　 ·　 觀察對手雙腳"
	if i==9 and practice.active:
		var mark=game.actors[3]
		var late=mark.recover>0
		var tip="先向左或右移動"
		if absf(mark.load_velocity.x)>2.2: tip="反向突破 K"
		if late: tip="防守失位，斜切"
		if game.moves.beat>0: tip="往籃框切入"
		badges.report.text=tip+"   ·   相距 %.2f m"%absf(mark.pos.x-game.actors[0].pos.x)
	if not practice.active:
		badges.flash.text=practice.result
		
	advance_button.text="下一格  F" if practice.active else "重來  F"
	badges.hint.text=Practice.GUIDE[i] if practice.active else ("按 R 重來" if speed_mode==2 else "即將自動重練　・　按 R 立即重來")
	timeline.visible=(i>=2 and i<=4) or (i==7 and game.release_tick>=0)
	if not timeline.visible: return
	var w=Contest.WINDOWS[game.shot_kind if i==7 else i-2]
	var frame=game.tick-game.release_tick
	if game.release_tick<0:
		frame=-ceili(game.wind*60) if game.wind>0 else -(ceili(game.ai_wait*60)+ceili(0.46*60)-1)
	var press=frame-(game.tick-game.actors[0].block_tick)
	var left=clampi(press+Contest.HAND.x,-22,21)
	var right=clampi(press+Contest.HAND.y+1,-22,21)
	window_bar.position.x=70+6*(22+w.x)
	window_bar.size.x=6*(w.y-w.x+1)
	hand_bar.position.x=70+6*(22+left)
	hand_bar.size.x=6*(right-left)
	hand_bar.visible=right>left and game.actors[0].block_tick>=0
	cursor.position.x=70+6*(22+clampi(frame,-22,20))+2
	timeline_title.text="有效影格  %d–%d    /    "%[w.x,w.y]+("準備" if frame< -22 else "目前 %d 格"%frame)

func field(value,x,w,cap):
	var edit=LineEdit.new()
	edit.max_length=cap
	edit.text=value
	edit.alignment=HORIZONTAL_ALIGNMENT_CENTER
	edit.add_theme_stylebox_override("normal",skin("0b162a",8,"5c7190",1))
	return place(panel,edit,x,172,w,53)

func options(items,index,x,w):
	var box=OptionButton.new()
	for item in items:
		box.add_item(item)
	box.selected=index
	style_button(box,"1f3455")
	return place(panel,box,x,172,w,53)

func locker(for_network=false,profile=false):
	profile_only=profile
	online_edit=for_network
	overlay("locker")
	plate(panel,34,40,1212,640,INK,20,"546b8a",2)
	plate(panel,52,58,290,604,"152e4d",16)
	words(panel,"我的球員",372,65,390,59,35,GOLD,true)
	words(panel,("生涯     /     %d 場   %d 勝" if online_edit else "海風隊     /     %d 場   %d 勝")%[career.games,career.wins],870,72,350,50,20,CYAN)
	for pair in [["暱稱",372],["背號",601],["位置",731],["髮色",993]]:
		words(panel,pair[0],pair[1],130,166,34,18,"c0d4ec",true)
	name_field=field(career.nick,372,212,8)
	number_field=field(str(career.number),601,113,2)
	role_field=options(Career.POSITIONS,career.role,731,245)
	look_field=options(Career.HAIR,career.hair,993,216)
	role_help=words(panel,Career.TRAITS[career.role],372,230,830,39,18,CYAN,true)
	role_field.item_selected.connect(func(idx): role_help.text=Career.TRAITS[idx])
	lobby.show_kit()
	words(panel,"拜師學招",372,277,250,47,26,"ffffff",true)
	words(panel,"首招自選，完賽一場可再學一招，每場裝備一招",584,279,625,42,18,"c8d9ee")
	menu_cards.clear()
	for i in 3:
		var status = "可拜師" if career.can_learn(i) else "再完成一場解鎖"
		if i in career.learned:
			status="已學會    Lv."+str(1+career.mastery[i])
		var title=Career.MASTERS[i]+"   /   "+Career.SKILLS[i]+"\n"+status
		var card=button(panel,title,372+i*284,334,269,108,choose.bind(i),"263c61",21)
		card.disabled=not career.can_learn(i)
		menu_cards.append(card)
	guide=words(panel,"",372,448,837,47,20,CYAN,true)
	words(panel,"使用招式並完賽後升 1 級，最高 5 級。"+("已啟用雲端同步。" if career.connected else "進度儲存在這台裝置。"),372,497,837,36,18,"c7d3e9",true)
	error_label=words(panel,"",372,538,837,40,19,RED,true)
	button(panel,"返回",372,589,159,59,cancel_locker)
	var save_label="儲存球員" if profile_only else ("儲存並開房" if net_ui.pending_action=="host" else "儲存並加入" if net_ui.pending_action=="join" else "儲存並返回連線") if online_edit else "裝備上場"
	button(panel,save_label,933,585,276,65,submit,GOLD,24)
	if not online_edit or net_ui.pending_action=="":
		button(panel,"儲存並培養",552,589,212,59,submit.bind(true),"235a73",20)
	choose(career.skill)

func cancel_locker():
	if online_edit and net_ui.pending_action=="join": net_ui.join_screen()
	elif online_edit and net_ui.pending_action=="": net_ui.menu()
	else:
		net_ui.pending_action=""
		home()

func choose(i):
	selected=i
	for j in 3:
		style_button(menu_cards[j],GOLD if i==j else "263c61")
	var picks=career.paths[i] if not career.paths[i].is_empty() else Career.Growth.NONE
	var info=Career.HINTS[i]
	if i==2 and picks[0]==1: info=info.replace("2.6","2.9")
	guide.text=info+"    /    冷卻 %d 秒"%Career.Growth.cooldown(career.mastery[i],picks)

func submit(train=false):
	if not number_field.text.is_valid_int() or not career.enroll(name_field.text,number_field.text.to_int(),role_field.selected,look_field.selected,selected):
		error_label.text="請填寫暱稱與 1–99 的整數背號，11、35 號已由隊友使用。"
		return
	if not test_mode:
		career.store_data()
	rebuild()
	if train:
		gym.open(online_edit)
		return
	if profile_only:
		home()
		return
	if online_edit:
		net_ui.after_editor()
		return
	start()
	if not career.saved:
		game.msg("儲存失敗，本次僅保留在記憶體",3)

func help():
	overlay("help")
	plate(panel,117,33,1046,654,"0b1931fc",21)
	words(panel,"操作說明",165,59,355,60,37,"ffffff",true)
	button(panel,"返回主場",944,64,161,55,home)
	words(panel,"用 WASD、方向鍵或左搖桿移動。右下大鍵會跟著球權切換。",166,125,950,52,22,CYAN,true)
	for col in 3:
		words(panel,["鍵盤   /   手把","進攻","防守"][col],[166,401,789][col],190,285,38,19,GOLD,true)
	var rows=[
		["L   /   X","按住投籃，綠區放開","火鍋、搶籃板"],
		["K   /   B","突破，再按一次後撤","抄截、撲球"],
		["J   /   A","傳球、無球時要球","按住盯防或卡位"],
		["I    /   Y","招牌技、無球時掩護","加速回追"]]
	for i in rows.size():
		var y=239+i*57
		plate(panel,159,y,956,1,"304461",0)
		for col in 3:
			words(panel,rows[i][col],[168,401,789][col],y+2,[192,370,319][col],51,21,"ffffff",true)
	words(panel,"輕點投籃或按 U 假投。靠近籃框按住投籃可直接攻框，抬球時按 K 拉桿。",166,470,961,45,19,"c3d6ee",true)
	words(panel,"半場 3 對 3，兩分鐘搶 11 分。抄截或搶到籃板就能反攻。",166,516,963,41,19,"c3d6ee",true)
	button(panel,"授權資訊",164,588,154,54,licenses,"253656",17)
	button(panel,"開始練球",790,580,320,66,free_play,GOLD,24)

func licenses():
	overlay("credits")
	plate(panel,162,44,956,632,INK,18)
	words(panel,"Godot Engine   /   授權資訊",204,70,800,57,28,GOLD,true)
	var license_info=TextEdit.new()
	license_info.editable=false
	license_info.wrap_mode=TextEdit.LINE_WRAPPING_BOUNDARY
	license_info.add_theme_font_size_override("font_size",16)
	license_info.text=Engine.get_license_text()+"\n"
	var dict=Engine.get_license_info()
	for k in dict:
		license_info.text+="\n"+k+"\n"+dict[k]+"\n"
	place(panel,license_info,198,140,876,420)
	button(panel,"返回",480,586,320,60,help,GOLD)

func pause_game():
	if mode!="play":
		return
	if game.online:
		net_ui.confirm_exit()
		return
	game.charge=-1
	game.guarding=false
	game.drop_pick(game.active)
	game.catch_press=false
	game.actors[game.active].pending=""
	overlay("pause")
	if practice and practice.index==Game.FREE:
		free_ui.pause()
		return
	plate(panel,378,164,524,390,INK,18)
	words(panel,"練習暫停" if practice else "比賽暫停",385,192,510,59,33,GOLD)
	words(panel,"練習不影響生涯紀錄" if practice else "返回主場會放棄這場比賽的進度",390,253,500,45,19)
	button(panel,"繼續練習" if practice else "繼續比賽",435,325,410,67,resume,GOLD,24)
	button(panel,("回球員動作室" if lab.trial else "切換練習項目") if practice else "放棄本場並返回主場",435,417,410,62,drill_menu if practice else abandon)

func resume():
	clear_panel()
	mode="play"
	screen.visible=true

func abandon():
	game=Game.new(career)
	arena.sync(game,1)
	home()

func finish():
	if mode!="play":
		return
	var won=game.scores[0]>game.scores[1]
	career.reward(won,game.used)
	if not test_mode:
		career.store_data()
	overlay("final")
	plate(panel,300,66,680,588,INK,18,"687e9d",2)
	words(panel,"海風勝利！" if won else "赤焰勝利",311,92,658,60,34,GOLD)
	words(panel,"海風    %d    –    %d    赤焰"%game.scores,320,157,640,85,41)
	var s=game.stats
	words(panel,"海風數據     投籃 %d / %d     籃板 %d     抄截 %d     火鍋 %d"%[s.hits,s.shots,s.boards,s.steals,s.blocks],315,264,650,55,20,CYAN)
	words(panel,Career.SKILLS[career.skill]+"  Lv."+str(career.mastery[career.skill]+1)+"     /     生涯 %d 場   %d 勝"%[career.games,career.wins],319,330,642,55,22)
	var hint="可以再拜一位師父了！" if career.learned.size()<3 else "已集滿三招，可到球員頁換招。"
	words(panel,hint if career.saved else "暫時無法儲存，請回主場查看同步狀態。",319,402,642,48,20,GOLD)
	words(panel,career.summary,326,453,628,47,20,CYAN)
	button(panel,"主場",327,524,105,64,abandon)
	button(panel,"拜師換招",444,524,148,64,locker)
	button(panel,"球員天賦",604,524,152,64,gym.open,CYAN)
	button(panel,"再戰一場",768,524,179,64,start,GOLD,23)

func update_hud():
	var local=game.active
	badges.net.text=""
	badges.block_tip.text=""
	var own_side=0 if local<3 else 1
	var who=game.actors[local]
	var ability_cd=who.cd if game.online else game.cooldown
	var secs=ceili(game.clock)
	badges.home.text=str(game.scores[0])
	badges.away.text=str(game.scores[1])
	badges.time.text="OT" if game.overtime else "%02d:%02d"%[floori(secs/60.0),secs%60]
	badges.clock.text=str(ceili(game.possession))
	badges.identity.text=("%s #%d  "%[("海風" if local<3 else "赤焰"),who.number])+("進攻" if game.team==own_side else "防守")
	badges.identity.add_theme_color_override("font_color",Color(CYAN if local<3 else RED))
	badges.flash.text=game.notice if game.ttl>0 else ""
	contest_bg.visible=arena.pressure_root.visible
	if contest_bg.visible:
		var grade=Contest.band(arena.live_coverage)
		badges.pressure.text=("出手" if game.team==own_side else "防守")+"・"+Contest.DESCRIPTIONS[grade]
		badges.pressure.add_theme_color_override("font_color",Color(Contest.COLORS[grade]))
	var off=game.team==own_side
	var own = game.owner==local
	var held=(Time.get_ticks_msec()-hold_start)/1000.0 if hold_start>=0 else -1.0
	if not own or game.phase!=Game.Phase.LIVE or held>0.7: hold_start=-1
	var meter=held if hold_start>=0 and game.online else game.charge
	if game.online and hold_start<0 and not pressed_by.get("shot",{}).size(): meter=-1.0
	var inside=own and game.chain.in_range(game,who)
	timing_meter.visible=own and game.phase==Game.Phase.LIVE and meter>=0 and not inside
	if timing_meter.visible:
		var player=arena.avatars[local].base.position
		var at=arena.cam.unproject_position(player)
		timing_meter.position=(at+Vector2(48,-149)).clamp(Vector2(14,115),Vector2(1244,504))
		meter_line.position.y=126-120*clampf(meter/Game.RELEASE,0,1)
	var board = game.phase==Game.Phase.BOARD
	var shot=game.phase==Game.Phase.SHOT
	var coming=game.phase==Game.Phase.PASS and game.receiver==local
	var d = who.pos.distance_to(Game.RIM)
	var power=game.power_takeoff if game.at_rim() else (who.role>=3 and d<(2.24 if game.chain.running_in(game,who) else 1.82))
	var attack_shot="投籃" if not inside else ("灌籃" if power else "上籃")
	buttons["pass"].text="J\n"+("卡位" if board or shot else (("傳球" if own else "要球") if off else "盯防"))
	var recovery=who.rest if off else who.hand
	buttons.dash.text="K\n"+(("%.1f"%recovery) if recovery>Game.BUFFER_TICKS/60.0 else (("突破" if own else "切入") if off else "抄截"))
	buttons.shot.text="L\n"+("籃板" if board else ((attack_shot if own else "接球即投") if off else "火鍋"))
	buttons.shot.disabled=not board and off and (shot or (not own and not coming))
	buttons["pass"].disabled=game.drill>=0 and game.drill!=6 and off and not (board or shot)
	buttons.dash.disabled=board or shot or (game.phase==Game.Phase.PASS and not off)
	if coming:
		buttons.shot.text="L\n接球即投"
		buttons["pass"].text="J\n快傳"
		buttons.dash.text="K\n接球切入"
	elif own and game.charge>=0 and game.charge<=0.32:
		buttons["pass"].text="J\n分球"
		if game.charge<Game.FAKE and (who.rest<=0 or game.chain.counter_ready): buttons.dash.text="K\n假投真切"
	buttons.skill.text="I\n"+((Career.SKILLS[game.profile.skill] if ability_cd<=0 else "%d 秒"%ceili(ability_cd)) if off else ("回追" if who.rest<=Game.BUFFER_TICKS/60.0 else "%.1f"%who.rest))
	buttons.skill.disabled=game.phase not in [Game.Phase.LIVE,Game.Phase.PASS] or (off and (not (own or coming) or ability_cd>Game.BUFFER_TICKS/60.0)) or (not off and who.rest>Game.BUFFER_TICKS/60.0)
	if game.phase==Game.Phase.LIVE and off:
		if not own:
			buttons.skill.disabled=false
			buttons.skill.text="I\n掩護"
		elif game.at_rim():
			var switched=game.shot_kind==Contest.Kind.REVERSE
			buttons.shot.text="L\n"+("換手" if switched else ("灌籃" if power else "上籃"))
			buttons.dash.text="K\n拉桿"
			buttons["pass"].text="J\n分球"
			buttons.dash.disabled=switched
			buttons["pass"].disabled=buttons["pass"].disabled or switched
			buttons.skill.disabled=true
		elif game.charge<0 and game.fake_time>0 and (game.chain.can_escape(game) or who.rest<=0):
			buttons.dash.text="K\n真切"
		elif game.charge<0 and game.chain.can_retreat(game,who):
			buttons.dash.text="K\n後撤"
	if board and game.block_by>=0 and game.drill<0:
		buttons.dash.text="K\n撲球"
		buttons.shot.text="L\n籃板"
		buttons["pass"].disabled=true
		buttons.shot.disabled=true
		buttons.dash.disabled=who.pos.distance_to(game.landing)>3.55 or game.floor_delay(who)>Game.BUFFER_TICKS/60.0
	if board and game.block_by>=0 and game.drill<0:
		badges.hint.text="地板球　往白圈移動，靠近時按 K 撲球"
	elif board:
		badges.hint.text="J 卡位　L 搶板　籃下持續按住 L 補籃" if off and game.drill<0 else "按住 J 卡位，球落向白圈時按 L 搶板"
	elif game.phase==Game.Phase.RESET:
		badges.hint.text="我方發球" if game.next_team==own_side else "換邊防守"
	elif not off:
		badges.hint.text="按住 J 滑步   /   I 回追   /   K 抄截   /   L 封阻"
	elif not own:
		badges.hint.text="按 J 示意要球，接球前按住 L 直接投籃" if game.online else "跑位按 J 要球，接球前按住 L 可直接投籃"
	else:
		badges.hint.text="綠區放開 L   /   輕點假投   /   方向 + J 傳球"

	if coming:
		badges.hint.text="接球前可先按 J 快傳、K 切入或按住 L 跳投"
	elif game.phase==Game.Phase.LIVE and off:
		if not own: badges.hint.text="J 要球   /   按住 I 掩護，按 K 拆開切入"
		elif game.fake_time>0 and who.dash<=0:
			badges.hint.text="對手起跳就按 K 切入　 /　 按住 L 再投"
		elif inside:
			badges.hint.text="按住 L 攻框   /   抬球接 K 拉桿，或按 J 分球"
		elif game.charge>=0 and game.charge<0.32:
			badges.hint.text="方向 + J 分球   /   看準綠區放開 L"
		elif game.chain.retreating(game,who): badges.hint.text="後撤途中即可按住 L　 /　 綠區放開"
		elif who.dash>0 and not who.stepback: badges.hint.text="換方向切入   /   再按 K 後撤   /   L 急停拔起"
	if own and game.drill<0 and game.phase==Game.Phase.LIVE and game.charge<0 and game.fake_time<=0 and who.dash<=0:
		for j in range(own_side*3,own_side*3+3):
			if game.screening(j):
				badges.hint.text="隊友在%s側掩護　繞過他，留意順下傳球" % ("左" if game.actors[j].pos.x<who.pos.x else "右")
				break
		var teammate=game.target()
		if teammate>=0 and game.gap(teammate)>2.35 and game.gap(local)<1.85:
			badges.hint.text="青圈隊友空檔　按 J 傳給 #%d" % game.actors[teammate].number
	if who.recover>0 and not off:
		badges.hint.text="失去重心　按住 J 鬆開方向站穩，再回追"
	if practice: drill_hud()
	controls.update(off,own,board,shot,coming)
	if pad_hints:
		badges.hint.text=pad_text(badges.hint.text)

func pad_text(value):
	return value.replace("J","A").replace("K","B").replace("L","X").replace("I","Y")

func on_pad_connection(device,connected):
	if device==pad_id and not connected:
		for k in PAD:
			route(PAD[k],false,"pad"+str(k))
		pad_id=-1
		pad_hints=false

func radial(raw,deadzone):
	return raw.normalized()*clampf((raw.length()-deadzone)/(1.0-deadzone),0,1)

# Last pressed wins independently on each axis. Releasing it restores
# the previous key, even when arrows and WASD overlap.
func track_direction(code,down):
	direction_order.erase(code)
	if down: direction_order.append(code)

func keyboard_axis():
	var v=Vector2.ZERO
	for code in direction_order:
		var d=DIRECTIONS[code]
		if d.x!=0: v.x=d.x
		else: v.y=d.y
	return v

func movement():
	var v=keyboard_axis()
	var axis=(v+stick).limit_length(1)
	if pad_id>=0:
		var pad=radial(Vector2(Input.get_joy_axis(pad_id,JOY_AXIS_LEFT_X),Input.get_joy_axis(pad_id,JOY_AXIS_LEFT_Y)),0.16)
		if pad.length_squared()>axis.length_squared(): axis=pad
	return axis*0.48 if Input.is_physical_key_pressed(KEY_SHIFT) else axis

func _physics_process(dt):
	if mode=="guard_lab":
		lab.update(dt)
		return
	sync_account(dt)
	if net_ui and net_ui.update(dt): return
	if mode=="play":
		if practice:
			if speed_mode==2: return
			skip_tick=not skip_tick
			if speed_mode==1 and skip_tick: return
			update_rep(dt)
			return
		if arena.juice.holding(dt): return
		game.step(dt,movement())
		arena.sync(game,dt)
		update_hud()
		if game.phase==Game.Phase.FINAL:
			finish()
	elif mode in ["home","locker"] and lobby.preview:
		lobby.preview.update(dt)

func _exit_tree():
	if net_ui and not OS.has_feature("web"): net_ui.cleanup()

func _notification(what):
	if what==NOTIFICATION_APPLICATION_FOCUS_OUT and mode=="play":
		if game.online:
			net_ui.neutral()
			clear_panel()
		else: pause_game()

# Different physical switches may map to the same action. Release on last up.
func route(k,down,source):
	if not pressed_by.has(k): pressed_by[k]={}
	var group=pressed_by[k]
	var was=not group.is_empty()
	if down: group[source]=true
	else: group.erase(source)
	var is_down=not group.is_empty()
	if was==is_down or mode!="play": return
	command(k,is_down)
	buttons[k].pivot_offset=buttons[k].size*0.5
	buttons[k].scale=Vector2.ONE*(0.91 if down else 1.0)

func command(k,down):
	if k=="shot":
		hold_start=Time.get_ticks_msec() if down and game.owner==game.active else -1
	if game.online:
		if not net_ui.room: return
		net_ui.room.press(k,down,movement())
	else:
		game.aim=movement()
		game.action(k,down)

func pointer(index,pos,down,moving):
	if index==joy_id:
		if not down:
			joy_id=-99
			joy_center=JOY
			stick=Vector2.ZERO
		else:
			joy_center=pos+(joy_center-pos).limit_length(STICK_TRAVEL)
			stick=radial((pos-joy_center)/STICK_TRAVEL,0.085)
	elif not down:
		if fingers.has(index):
			route(fingers[index],false,index)
			fingers.erase(index)
	elif not moving and (not practice or practice.active):
		if pos.x<520 and pos.y>370 and joy_id==-99:
			joy_id=index
			joy_center=pos+(JOY-pos).limit_length(STICK_TRAVEL) if pos.distance_to(JOY)<=102 else pos
			stick=radial((pos-joy_center)/STICK_TRAVEL,0.085)
		else:
			for k in buttons:
				if buttons[k].visible and not buttons[k].disabled and buttons[k].get_global_rect().get_center().distance_to(pos)<=buttons[k].size.x*0.5+6:
					if k=="fake":
						controls.fake()
						break
					fingers[index]=k
					route(k,true,index)
					break
	stick_pad.position=joy_center-Vector2(81,81)
	knob.position=joy_center-Vector2(35,35)+stick*50

func set_compact(value):
	if compact==value: return
	compact=value
	controls.device(value)
	stick_pad.visible=not value
	stick_label.visible=not value
	knob.visible=not value

func _input(e):
	if mode=="play":
		if e is InputEventKey and e.pressed:
			pad_hints=false
			set_compact(true)
		elif e is InputEventScreenTouch or e is InputEventMouseButton:
			pad_hints=false
			set_compact(false)
		elif e is InputEventJoypadButton or (e is InputEventJoypadMotion and e.axis in [JOY_AXIS_LEFT_X,JOY_AXIS_LEFT_Y] and absf(e.axis_value)>0.18):
			pad_id=e.device
			pad_hints=true
			set_compact(true)
			if e is InputEventJoypadButton and e.button_index in PAD and (not practice or practice.active or not e.pressed):
				route(PAD[e.button_index],e.pressed,"pad"+str(e.button_index))
				get_viewport().set_input_as_handled()
				return
	if e is InputEventKey and not e.echo:
		var key=e.physical_keycode if e.physical_keycode!=0 else e.keycode
		if mode=="guard_lab":
			if e.pressed: lab.key(key)
			get_viewport().set_input_as_handled()
			return
		if mode=="play" and key in DIRECTIONS:
			track_direction(key,e.pressed)
			get_viewport().set_input_as_handled()
			return
		if e.pressed and key==KEY_ESCAPE and mode=="kit":
			gear.cancel()
			return
		if e.pressed and key==KEY_ESCAPE and mode=="growth":
			gym.cancel()
			return
		if e.pressed and key in [KEY_P,KEY_ESCAPE] and mode=="leaving":
			net_ui.back_to_match()
			return
		if e.pressed and key in [KEY_P,KEY_ESCAPE] and mode in ["play","pause"]:
			if mode=="pause": resume()
			else: pause_game()
			return
		if e.pressed and key==KEY_ESCAPE and mode in ["drills","join","help","net_menu","locker","credits"]:
			if mode=="credits": help()
			elif mode=="drills": abandon()
			elif mode=="net_menu": net_ui.leave()
			elif mode=="locker": cancel_locker()
			else: home()
			return
		if mode=="home" and key==KEY_ENTER and e.pressed:
			free_play()
			return
		if mode=="play" and practice and practice.index==Game.FREE and key==KEY_Q and e.pressed:
			free_ui.next_spot()
			return
		if mode=="play" and practice and e.pressed and key in [KEY_T,KEY_F]:
			if key==KEY_T: toggle_speed()
			else: advance_one()
			return
		if mode=="play" and practice and key==KEY_R and e.pressed:
			retry()
			return
		if mode=="play" and key==KEY_U and e.pressed and not buttons.fake.disabled and (not practice or practice.active):
			controls.fake()
			return
		if mode=="play" and key in KEYS and (not practice or practice.active or not e.pressed):
			route(KEYS[key],e.pressed,"key"+str(key))
			get_viewport().set_input_as_handled()
	if mode!="play" or e.device==InputEvent.DEVICE_ID_EMULATION:
		return
	if e is InputEventScreenTouch:
		pointer(e.index,e.position,e.pressed,false)
	elif e is InputEventScreenDrag:
		pointer(e.index,e.position,true,true)
	elif e is InputEventMouseButton and e.button_index==MOUSE_BUTTON_LEFT:
		pointer(-1,e.position,e.pressed,false)
	elif e is InputEventMouseMotion and joy_id==-1:
		pointer(-1,e.position,true,true)
