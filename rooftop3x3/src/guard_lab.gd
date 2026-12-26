extends RefCounted
const Finish=preload("res://src/finish.gd")
const Guard=preload("res://src/guard.gd")
const Career=preload("res://src/career.gd")
const TIPS=[
	"放開方向，右手控球","向左橫移，換到左手","推動方向移動，運球隨步速加快","向右按 K，從對手外肩切入","向左按 K，從對手外肩切入",
	"左切途中改向右，球經過身體中央","右切途中改向左，球經過身體中央","鬆開方向鍵收步，再按住 L","突破後再按一次 K，接 L 拔起","三對三無球時按方向加 K",
	"按住 L 收球，留意干擾圈","跳投指針到青綠區時放開 L","輕點 L 假投，等對手起跳再切","單腳起跳，同側提膝，單手挑球","上籃第一拍按 K 換手",
	"雙手舉球過框，下壓扣進。練習借用中鋒能力","三對三時朝隊友按 J","接球前按住 L 可接球即投","三對三時傳球後跑到空檔","三對三無球站定，按住 I 掩護",
	"防守時按住 J，放開方向站穩","按住 J，面向持球人向右滑步","按住 J，面向持球人向左滑步","按 I 回追，配合方向切換路線","靠近運球側按 K，抄空會減速",
	"看對手舉球，抓準時機按 L","搶板前用 J 卡在對手和落點之間","看白圈，按 L 起跳搶板","封阻後靠近地板球，按 K 飛撲","正面被擋下時，急停或傳球"]
var m
var rig
var pivot
var ball
var hoop
var shadow
var mode_buttons=[]
var items=[]
var title
var tip
var counter
var bar
var pause_btn
var rate_btn
var drill_btn
var index=0
var time=0.0
var rate=1.0
var paused=false
var angle=-0.34
var trial=false
var slot=0
var role_buttons=[]
var close_up=false
var zoom_button
var face_clock=0.0

func _init(main):
	m=main

func open():
	if m.net_ui.room: return
	m.practice=null
	m.training.visible=false
	m.overlay("guard_lab",false)
	m.arena.visible=false
	var p=m.panel
	m.plate(p,0,0,1280,720,"0a1428",0)
	m.plate(p,25,24,612,672,"132945",21)
	role_buttons.clear()
	for i in 5:
		role_buttons.append(m.button(p,Guard.CODES[i],49+i*114,43,105,48,change_position.bind(i),"213e5e",21))
	m.words(p,"07",32,79,593,431,322,"1c3b5d")
	stage(p,28,79,guest_profile())
	add_zoom(p,257,486,148,45)
	m.button(p,"左轉",51,486,91,45,turn.bind(-1),"234365",17)
	m.button(p,"右轉",523,486,91,45,turn.bind(1),"234365",17)
	title=m.words(p,"",51,546,375,49,26,"ffffff",true)
	counter=m.words(p,"",411,551,206,40,17,"b8cbdf")
	m.plate(p,51,606,561,4,"375272",2)
	bar=m.plate(p,51,606,1,4,m.CYAN,2)
	pause_btn=m.button(p,"暫停",51,629,173,46,toggle,"264562",19)
	rate_btn=m.button(p,"速度  1×",242,629,175,46,slower,"264562",19)
	m.button(p,"下一格   F",435,629,177,46,step,"264562",19)
	m.words(p,"球員動作室",677,30,368,56,32,"ffffff",true)
	m.button(p,"返回主場",1091,36,155,48,exit_lab,"233a5e",18)
	mode_buttons.clear()
	items.clear()
	for group in 3:
		mode_buttons.append(m.button(p,["控球","進攻","防守"][group],677+group*193,110,181,51,select.bind(group*10),"224262",21))
	for slot in 10:
		items.append(m.button(p,"",677+(slot%2)*290,180+floori(slot/2.0)*65,278,54,pick.bind(slot),"192e4d",20))
	tip=m.words(p,"",675,510,576,53,19,m.CYAN)
	m.words(p,"◆ 位置專屬動作　　試玩不計戰績，不更動存檔。",675,554,576,39,17,"9bb4cf")
	drill_btn=m.button(p,"練習",677,614,276,68,drill,"245b79",21)
	m.button(p,"單挑搶五    1v1",966,614,279,68,start.bind(8),m.GOLD,23)
	paused=false
	rate=1.0
	change_position(slot,true)

func add_zoom(p,x,y,w,h):
	close_up=false
	zoom_button=m.button(p,"看近景",x,y,w,h,toggle_zoom,"234365",17)

func toggle_zoom():
	close_up=not close_up
	zoom_button.text="看全身" if close_up else "看近景"
	show_frame()

func guest_profile():
	var guest=Career.new()
	guest.enroll(["林曜","江澈","尹翔","方鎮","陸岳"][slot],7,slot,[0,1,2,0,0][slot],0)
	return guest

func change_position(next,keep=false):
	slot=next
	for i in 5:
		m.style_button(role_buttons[i],m.CYAN if i==slot else "213e5e")
	if not keep: dress(guest_profile())
	select(index if keep else Guard.SPECIALS[slot][0])

func stage(p,x,y,profile=null):
	# Separate world keeps the showroom camera and lighting out of live play.
	var holder=SubViewportContainer.new()
	m.place(p,holder,x,y,606,483)
	holder.mouse_filter=Control.MOUSE_FILTER_IGNORE
	var view=SubViewport.new()
	view.size=Vector2i(606,483)
	view.own_world_3d=true
	view.transparent_bg=true
	view.msaa_3d=Viewport.MSAA_2X
	holder.add_child(view)
	var cam=Camera3D.new()
	view.add_child(cam)
	cam.projection=Camera3D.PROJECTION_ORTHOGONAL
	cam.size=2.54
	cam.position=Vector3(0,2.04,6)
	cam.look_at(Vector3(0,1.10,0))
	cam.current=true
	pivot=Node3D.new()
	view.add_child(pivot)
	pivot.rotation.y=angle
	rig=null
	if profile: dress(profile)
	else: rig=Guard.new(m.arena,pivot,7)
	hoop=null
	shadow=m.arena.oval(pivot,Vector3.ZERO,Vector3(1.19,0.016,0.89),"091829",true)
	m.arena.ring(pivot,Vector3(0,0.005,0),0.82,0.011,"397598")
	ball=m.arena.ball_holder.duplicate()
	pivot.add_child(ball)
	ball.scale=Vector3.ONE*0.89
	var light=DirectionalLight3D.new()
	light.rotation_degrees=Vector3(-42,-32,0)
	view.add_child(light)

	return holder

func dress(profile):
	if rig: rig.model.free()
	rig=m.arena.make_rig(pivot,0,profile)
	rig.model.scale=Vector3(Guard.WIDTH[rig.role]/0.94,1.0,1.0)

func exit_lab():
	m.arena.visible=true
	if trial:
		trial=false
		m.rebuild()
	m.abandon()

func start(n):
	var guest=guest_profile()
	trial=true
	m.arena.visible=true
	m.rebuild(null,guest)
	m.begin_drill(n,guest)

func drill_id():
	return [0,0,0,9,9,9,9,10,11,8,10,10,1,12,6,13,6,10,8,8,8,8,8,8,8,2,5,5,8,9][index]

func drill(): start(9 if drill_id()==8 else drill_id())

func select(n):
	index=posmod(n,30)
	time=0
	face_clock=0
	var category=floori(index/10.0)
	for i in 3: m.style_button(mode_buttons[i],m.CYAN if category==i else "224262")
	for j in 10:
		var id=category*10+j
		items[j].text="%02d   %s%s"%[id+1,Guard.TITLES[id],"  ◆" if id in Guard.SPECIALS[slot] else ""]
		m.style_button(items[j],m.GOLD if id==index else "192e4d")
	title.text=Career.POSITIONS[slot]+"  /  "+Guard.TITLES[index]
	tip.text=TIPS[index]
	var name=m.Practice.NAMES[drill_id()]
	drill_btn.text="實戰練習" if drill_id()==8 else "練習   "+name
	if drill_id()==8: drill_btn.text="練習   變向過人"
	show_frame()

func pick(slot): select(floori(index/10.0)*10+slot)
func turn(side):
	angle+=side*PI/4
	pivot.rotation.y=angle
	show_frame()
func toggle():
	paused=not paused
	pause_btn.text="播放" if paused else "暫停"
func slower():
	rate=1.0 if rate<0.5 else rate*0.5
	rate_btn.text="速度  "+str(rate).trim_suffix(".0")+"×"
func rim_preview():
	return index in [13,15]

func playback_length():
	return 57.0/60.0 if rim_preview() else rig.clips[index].length

func step():
	if not paused: toggle()
	face_clock+=1.0/60
	time=fposmod(time+1.0/60,playback_length())
	show_frame()

func key(k):
	match k:
		KEY_ESCAPE: exit_lab()
		KEY_LEFT: select(index-1)
		KEY_RIGHT: select(index+1)
		KEY_SPACE: toggle()
		KEY_F: step()
		KEY_T: slower()
		KEY_ENTER: start(8)

func update(dt):
	if paused: return
	var length=playback_length()
	face_clock+=dt*rate
	time=fposmod(time+dt*rate,length+(0.0 if index in [0,1,2,18,19,20,21,22] else 0.24))
	show_frame()

func hand(side):
	var bone=rig.bones["Hand"+side]
	return rig.model.basis*(rig.sk.get_bone_global_pose(bone)*Vector3(0,-0.062,0.005))

func show_frame():
	var length=playback_length()
	var at_rim=rim_preview()
	if hoop: hoop.visible=at_rim
	if not at_rim:
		pivot.rotation.y=angle
		ball.scale=Vector3.ONE*0.89
		shadow.position.z=0
	for arm in [rig.bones.ArmL,rig.bones.ArmR]:
		rig.sk.set_bone_pose_scale(arm,Vector3.ONE)
	var t=minf(time/length,1)
	var airborne=index in [8,11,13,14,15,25,27]
	var camera=pivot.get_viewport().get_camera_3d()
	camera.size=3.62 if airborne else 2.54
	camera.position.y=2.53 if airborne else 2.04
	rig.model.position=Vector3.ZERO
	var f=clampf(time*60.0-22.0,-22.0,35.0)
	var power=index==15
	var progress=t
	if at_rim:
		progress=(f+22)/(44.0 if power else 40.0) if f<0 else (0.5+f*1.24/60.0 if power else 0.55+f/60.0)
	var hip=rig.sample(index,progress,1.0,face_clock)
	var low=INF
	for k in ["FootR","FootL"]:
		var foot=rig.sk.get_bone_global_pose(rig.bones[k])
		for z in [-0.13,0.285]:
			low=minf(low,(foot*Vector3(0,-0.096,z)).y)
	var lift=maxf(0,hip.y-0.73) if airborne else 0.0
	rig.model.position.y=lift-low
	if at_rim:
		lift=show_finish(power,f,camera,low)
	rig.labels()
	if close_up:
		var head=rig.sk.global_transform*(rig.sk.get_bone_global_pose(rig.bones.Head)*Vector3(0,0.2,0))
		var focus=head-Vector3.UP*0.084
		camera.size=1.20
		camera.position=focus+Vector3(0,0.35,6)
		camera.look_at(focus)
	else:
		camera.position.x=0
		camera.position.z=6
		camera.rotation=Vector3(-atan2(0.94,6.0),0,0)
	shadow.scale.x=1.25-lift*0.37
	var r=hand("R")+rig.model.position
	var l=hand("L")+rig.model.position
	var pos=(r+l)*0.5+Vector3(0,0,0.12)
	ball.visible=index<=8 or index in [10,11,12,13,14,15,16,17,27,28]
	if index<=8:
		var left=index in [1,4,6]
		var cross=index in [5,6]
		var w=smoothstep(0.15,0.85,t) if cross else 1.0
		var pocket=r.lerp(l,w if left else 1-w)
		if index in [7,8]: pocket=pocket.lerp(pos,smoothstep(0.26,0.8,t))
		var u=absf(t-0.5)*2.0
		pos=pocket+Vector3(0,-0.14,0.06)
		pos.y=lerpf(0.19,maxf(0.53,pos.y),u*(2-u))
		if cross: pos.z+=0.21*sin(PI*t)
		if index in [7,8]: pos.y=lerpf(pos.y,pocket.y,smoothstep(0.23,0.65,t))
	elif index in [10,11,12]: pos=r+Vector3(0.095,0.137,0.075)
	elif index==14:
		pos=r.lerp(l,smoothstep(0.45,0.78,t))+Vector3(0,0.18,0.14)
	elif index==16: pos.z+=smoothstep(0.3,0.82,t)*2.2
	elif index==17: pos.z+=1.55*(1-smoothstep(0,0.6,t))
	elif index==27: pos.y+=0.13+1.4*(1.0-smoothstep(0,0.42,t))
	elif index==28: pos=Vector3(-0.27,0.19,1.18)
	if index in [11,14,16]:
		var start=0.20 if index==11 else (0.45 if index==16 else 0.72)
		var fly=maxf(0,t-start)
		pos+=Vector3(0,fly*4.1,fly*3.5)
		ball.visible=fly<0.31
	if not at_rim: ball.position=pos
	ball.rotation.x=-t*TAU
	if not is_instance_valid(counter): return
	counter.text="%02d / %02d 格   ·   60 Hz"%[roundi(t*length*60),roundi(length*60)]
	if at_rim:
		var cue="收球" if f< -13 else ("起跳" if f<0 else ("扣入" if power else "挑球"))
		if power and f>=0 and f<Finish.STRIKE: cue="舉球"
		if f>=(17 if power else 10): cue="落地"
		counter.text="%s   %02d / 57 格"%[cue,roundi(t*57)]
	bar.size.x=maxf(1,561*t)

# A fixed rim gives the player a visible target, even while frame-stepping
# or rotating the preview. Match ticks and the ball path use the court clock.
func show_finish(power,f,camera,low):
	if not hoop:
		hoop=m.arena.group(pivot,Vector3.ZERO)
		m.arena.ring(hoop,Vector3.ZERO,0.347,0.057,"ff4922")
		for i in 12:
			var u=TAU*i/12.0
			for side in [-1,1]:
				var v=u+side*0.85
				m.arena.rod(hoop,Vector3(cos(u)*0.33,0,sin(u)*0.33),Vector3(cos(v)*0.205,-0.51,sin(v)*0.205),0.013,"fff9ed",true)
		m.arena.ring(hoop,Vector3(0,-0.51,0),0.213,0.016,"fff9ed")
		m.arena.box(hoop,Vector3(0,0,0.5),Vector3(0.22,0.08,0.34),"ff4922")
	pivot.rotation.y=angle-0.80
	camera.size=4.85
	camera.position.y=2.95
	var distance=1.12 if power else 1.45
	hoop.position=Vector3(0,3.05,distance-0.36)
	var travel=Finish.rim_travel(power,f,distance)
	var lift=Finish.rim_height(power,f,rig.model.scale.y)
	var z=-0.36+travel-0.61*(1.0-smoothstep(-22,0,f))
	var air=smoothstep(-13.0,-6.0,f)*(1-smoothstep(21.0,33.0,f))
	# Replace the clip's baked vertical travel with the same pelvis
	# height as the playable rig, keeping feet planted on the gather.
	var pelvis=rig.sk.get_bone_global_pose(rig.bones.Hips).origin.y
	rig.model.position=Vector3(0,lerpf(-low,lift+0.73-pelvis,air),z)
	shadow.position.z=z
	ball.scale=Vector3.ONE
	if f<0:
		ball.position=Vector3(0,0,z)+Finish.rim_gather(power,f,1)
	else:
		var from=Vector3(0,0,-0.36)+Finish.rim_gather(power,0,1)
		var end=18 if power else 27.6
		ball.position=Finish.rim_flight(power,from,hoop.position,minf(f,end),end)
		if f>end: ball.position.y=maxf(0.212,ball.position.y-(f-end)*0.135)
	rig.finish_pose(power,f,1,ball.position,hoop.position)
	return lift
