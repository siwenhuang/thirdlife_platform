extends RefCounted
# One action id per physical input. Reposition the display independently
# of release routing so a change of possession cannot strand a held key.
const Icon=preload("res://src/court_icon.gd")
const PRIMARY=Vector2(1164,608)
const LOW=Vector2(961,619)
const MID=Vector2(1009,492)
const HIGH=Vector2(1150,443)
const TOP=Vector2(1150,297)
var m
var faces={}
var desktop=false
func _init(main):
	m=main

func build():
	for k in ["shot","pass","dash","skill","fake"]:
		var d=144 if k=="shot" else (114 if k=="skill" else 108)
		var b=m.button(m.screen,"",0,0,d,d,Callable(),"00000000",12,d/2)
		b.mouse_filter=Control.MOUSE_FILTER_IGNORE
		b.pivot_offset=Vector2.ONE*d*0.5
		m.buttons[k]=b
		for state in ["normal","hover","pressed","disabled","focus"]:
			b.add_theme_stylebox_override(state,StyleBoxEmpty.new())
		for state in ["font_color","font_hover_color","font_disabled_color","font_pressed_color","font_focus_color"]:
			b.add_theme_color_override(state,Color.TRANSPARENT)
		var bg=m.plate(b,0,0,d,d,"091a33ed",d/2,"c2e5ff",2)
		var icon=m.place(b,Icon.new(k,"ffffff"),d/2-18,d*0.17,36,36)
		var label=m.words(b,"",1,d*0.53,d-2,d*0.34,24 if k=="shot" else 19)
		var badge=m.plate(b,-1,0,31,29,"0a162e",8,"86accc",1)
		var key=m.words(badge,"",0,0,31,28,17)
		faces[k]={"bg":bg,"icon":icon,"label":label,"key":key,"badge":badge,"state":""}
	m.buttons.fake.text="U\n假投"

func device(value):
	desktop=value
	for k in faces: faces[k].badge.visible=value

func fake():
	if m.mode!="play" or m.game.charge>=0 or not m.pressed_by.get("shot",{}).is_empty(): return
	# Send the same press/release as a quick tap through the normal input path.
	m.route("shot",true,"pump")
	m.route("shot",false,"pump")

func face(k,center,show,glyph,tone,ink):
	var b=m.buttons[k]
	b.visible=show
	if not show: return
	b.position=center-b.size/2
	var part=faces[k]
	var title=b.text.get_slice("\n",1) if k!="fake" else "假投"
	part.label.text=title
	part.key.text=m.pad_text(b.text.left(1)) if m.pad_hints else b.text.left(1)
	part.badge.visible=desktop or not DisplayServer.is_touchscreen_available()
	var state=glyph+tone+ink+str(b.disabled)
	if part.state==state: return
	part.state=state
	var edge="ffffff" if k=="shot" else ("ffc956" if glyph=="skill" else "add3ed")
	part.bg.add_theme_stylebox_override("panel",m.skin(tone,int(b.size.x/2),edge,3 if k=="shot" else 2))
	part.label.add_theme_color_override("font_color",Color(ink))
	part.icon.glyph=glyph
	part.icon.ink=Color(ink)
	part.icon.queue_redraw()
	b.modulate=Color(1,1,1,0.47 if b.disabled else 1.0)

func update(off,own,board,flying,coming):
	var g=m.game
	var free=g.drill==g.FREE
	var defense=not off
	var loose=g.block_by>=0 and board and g.drill<0
	var box=board or flying
	var live=g.phase==g.Phase.LIVE
	var main_tone=m.CYAN if defense or board else m.GOLD
	var normal="102448e6"
	var white="ffffff"
	var fake_ready=off and own and live and g.charge<0 and not m.pad_hints
	m.buttons.fake.disabled=not fake_ready
	if free and g.phase==g.Phase.RESET:
		m.buttons.shot.text="L\n回球中"
		m.buttons.shot.disabled=true
		m.buttons.dash.disabled=true
	face("shot",PRIMARY,true,"guard" if defense and not board else "shot",main_tone,m.INK)
	face("pass",LOW if defense or box else MID,not free and not loose and (defense or box or not m.buttons["pass"].disabled),"guard" if defense or box else "pass",normal,white)
	face("dash",MID if defense or loose else HIGH,not box or loose,"dash",normal,white)
	face("skill",HIGH if defense else TOP,not box and (defense or live or coming),"skill","302843f5","ffda77")
	face("fake",LOW,fake_ready,"fake",normal,white)
