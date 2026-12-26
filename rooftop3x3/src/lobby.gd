extends RefCounted
const Icon=preload("res://src/court_icon.gd")
var m
var preview

func _init(main):
	m=main

func fade(p,vertical,stops,colors):
	var g=Gradient.new()
	g.offsets=PackedFloat32Array(stops)
	var c=PackedColorArray()
	for hex in colors: c.append(Color(hex))
	g.colors=c
	var tex=GradientTexture2D.new()
	tex.gradient=g
	tex.fill_to=Vector2.DOWN if vertical else Vector2.RIGHT
	tex.width=2 if vertical else 512
	tex.height=512 if vertical else 2
	image_layer(p,tex,0,0,1280,720)

func image_layer(p,tex,x,y,w,h):
	var image=TextureRect.new()
	image.expand_mode=TextureRect.EXPAND_IGNORE_SIZE
	image.texture=tex
	image.mouse_filter=Control.MOUSE_FILTER_IGNORE
	m.place(p,image,x,y,w,h)

func item(p,id,title,small,cb,x,y,w,h,tone="112440ef",accent="6debdc"):
	var b=m.button(p,"",x,y,w,h,cb,tone,18,15)
	b.tooltip_text=title
	m.place(b,Icon.new(id,accent),21,(h-34)/2.0,34,34)
	m.words(b,title,75,9,w-116,36,23,"ffffff",true)
	m.words(b,small,75,45,w-100,27,16,"bed0e6",true)
	m.place(b,Icon.new("arrow","87abc7"),w-43,(h-22)/2.0,22,22)
	return b

func draw():
	var p=m.panel
	var c=m.career
	m.plate(p,0,0,1280,720,"080f22",0)
	image_layer(p,m.Arena.SKY,-174,0,1628,542)
	fade(p,true,[0.0,0.32,0.54,0.75,1.0],["081630bb","0b1b3511","0c142533","0b182fff","080f22ff"])
	fade(p,false,[0.0,0.23,0.52,0.76,1.0],["08152cfb","0b1c36ec","0b1a330d","0b182fa1","091427ee"])
	m.place(p,Icon.new("ball",m.GOLD),58,50,52,52)
	m.words(p,"天台鬥牛",126,38,196,71,40,"ffffff",true)
	m.words(p,"ROOFTOP   /   3 × 3",319,53,250,46,18,m.GOLD,true)
	m.button(p,"操作說明",1084,53,138,60,m.help,"162845e8",19)
	m.cloud_control(p,872,53,198,60)
	m.plate(p,58,128,1164,2,"ffffff33",1)
	m.plate(p,61,156,6,25,m.CYAN,3)
	m.words(p,"第一次玩，從這裡開始" if c.learned.is_empty() else "單人練習    /    不計戰績",82,144,380,47,20,m.CYAN,true)
	m.words(p,"自由練球",54,182,442,92,68,"ffffff",true)
	m.words(p,"一人一球，無限時間，投完自動回球。",61,273,481,39,22,"e3edfc",true)
	var start=m.button(p,"開始練球",60,318,378,78,m.free_play,m.GOLD,31,14)
	m.place(start,Icon.new("play",m.INK),45,24,30,30)
	m.words(p,"好友對戰    /    3 對 3",62,401,377,36,18,m.CYAN,true)
	if m.net_ui.public_mode:
		m.button(p,"建立房間",60,440,270,69,m.net_ui.host,"23405dec",22)
		m.button(p,"輸入房號",342,440,161,69,m.net_ui.join_screen,"23405dec",22)
	else: m.button(p,"區域網路連線",60,458,378,61,m.net_ui.menu,"23405d",22)
	# A live skinned player doubles as an extra hit target for instant play.
	preview=preload("res://src/guard_lab.gd").new(m)
	preview.stage(p,377,72,c)
	preview.angle=-0.45
	preview.pivot.rotation.y=preview.angle
	preview.show_frame()
	var hot=m.button(p,"",510,138,338,413,m.free_play,"00000000")
	for state in ["normal","hover","pressed"]: hot.add_theme_stylebox_override(state,StyleBoxEmpty.new())
	var fresh=c.learned.is_empty()
	var name="建立球員" if fresh else c.nick+"    #"+str(c.number)
	item(p,"player",name,"練球可直接使用預設控衛" if fresh else "Lv.%d    %s    ·    編輯球員"%[c.level(),c.POSITIONS[c.role]],m.edit_profile,866,149,356,82,"203b5af4",m.GOLD)
	item(p,"court","單機比賽","和電腦打半場 3 對 3",m.start_or_enroll,866,247,356,82)
	item(p,"target","專項練習","運球、投籃、防守與單挑",m.drill_menu,866,345,356,82)
	item(p,"play","球員動作室","五個位置  ·  ◆ 專屬動作",m.lab.open,866,443,356,82)
	m.plate(p,58,555,1164,2,"89b6de52",1)
	item(p,"growth","球員天賦","可分配 %d 點能力值"%c.available(),m.gym.open,58,581,382,86)
	item(p,"kit","裝備與潛能","更換球鞋、護具與符文",m.gear.open,455,581,370,86)
	if m.net_ui.public_mode and c.cloud:
		item(p,"cup","排位賽","自動配對真人對手",m.open_rank,840,581,382,86,"21304bec",m.GOLD)
	else: item(p,"cup","單挑搶五","一對一，先拿 5 分獲勝",m.begin_drill.bind(8),840,581,382,86)

# Reuse the animation clock and camera while the user edits an unsaved look.
func show_kit():
	var p=m.panel
	var draft=m.Career.new()
	draft.kit=m.career.kit.duplicate()
	draft.number=m.career.number
	draft.role=m.career.role
	draft.hair=m.career.hair
	var position_name=m.words(p,draft.POSITIONS[draft.role],55,94,284,49,25,"ffffff")
	m.words(p,"造型預覽",55,141,284,37,17,m.CYAN)
	preview=preload("res://src/guard_lab.gd").new(m)
	var window=Control.new()
	window.mouse_filter=Control.MOUSE_FILTER_IGNORE
	window.clip_contents=true
	m.place(p,window,52,169,290,339)
	var holder=preview.stage(window,-67,0,draft)
	holder.scale=Vector2.ONE*0.70
	preview.show_frame()
	m.button(p,"左轉",64,558,76,55,preview.turn.bind(-1),"254665",18)
	preview.add_zoom(p,148,558,98,55)
	m.button(p,"右轉",254,558,76,55,preview.turn.bind(1),"254665",18)
	var change=func(_index):
		draft.role=m.role_field.selected
		draft.hair=m.look_field.selected
		position_name.text=draft.POSITIONS[draft.role]
		preview.dress(draft)
		preview.show_frame()
	m.role_field.item_selected.connect(change)
	m.look_field.item_selected.connect(change)
	m.number_field.text_changed.connect(func(value):
		draft.number=value.to_int() if value.is_valid_int() and value.to_int() in range(1,100) else m.career.number
		for tag in preview.rig.numbers: tag.text=str(draft.number))
