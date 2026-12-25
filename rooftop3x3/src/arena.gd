extends Node3D
# Low-poly rooftop built from reusable materials and primitives.
const NAVY = "131d36"
const CHALK = "fff1ce"
const GOLD = "ffca39"
const SKY = preload("res://assets/taipei.jpg")
var materials = {}
var avatars = []
const Guard=preload("res://src/guard.gd")
var tags=[]
var court_font
var custom=[]
var sphere
var shadow
var indicator
var board_marker
var ball_holder
var hero_tag
var net
var cam
var target_ring
const Contest = preload("res://src/contest.gd")
var pressure_root
var rim_mat
var zone_mat
var block_glint
var live_coverage=0.0
var marked=-1
var zone_enabled=true
var lane_tag
var handler_tag
var dribble_age=0.0
var audio
var was_bouncing=false
var last_tick=-1
var juice=preload("res://src/juice.gd").new()
var last_holder=-1
var shown_hand=1.0
var spin_angle=0.0

func mat(hex, glow=false):
	var key = hex+str(glow)
	if not materials.has(key):
		var m = StandardMaterial3D.new()
		m.albedo_color = Color(hex)
		m.roughness = 0.89
		if glow:
			m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		materials[key] = m
	return materials[key]

func group(parent, at):
	var obj = Node3D.new()
	parent.add_child(obj)
	obj.position = at
	return obj

func add_shape(parent, mesh, at, color, glow=false):
	var obj = MeshInstance3D.new()
	obj.mesh = mesh
	obj.material_override = mat(color,glow)
	parent.add_child(obj)
	obj.position = at
	return obj

func box(parent, at, size, color, glow=false):
	var mesh = BoxMesh.new()
	mesh.size = size
	return add_shape(parent,mesh,at,color,glow)

func oval(parent, at, size, color, glow=false):
	var mesh = SphereMesh.new()
	mesh.radial_segments = 16
	mesh.rings = 8
	var obj = add_shape(parent,mesh,at,color,glow)
	obj.scale = size
	return obj

func tube(parent, at, lower, upper, height, color):
	var mesh = CylinderMesh.new()
	mesh.bottom_radius = lower
	mesh.top_radius = upper
	mesh.height = height
	mesh.radial_segments = 12
	return add_shape(parent,mesh,at,color)

func rod(parent,a,b,r,col,glow=false):
	var segment = box(parent,(a+b)*0.5,Vector3(r,r,a.distance_to(b)+0.007),col,glow)
	var v = (a-b).normalized()
	segment.basis = Basis.looking_at(v,Vector3.RIGHT if absf(v.y)>0.98 else Vector3.UP)
	return segment

func ring(parent, at, r, width, col, half=false):
	# One surface per ring instead of 36–56 individual mesh instances.
	var count = 56 if half else 36
	var step = (PI if half else TAU)/count
	var segment=BoxMesh.new()
	segment.size=Vector3(width,width,2*r*sin(step*0.5)+0.007)
	var surface=SurfaceTool.new()
	for j in count:
		var angle=step*(j+0.5)
		var radial=Vector3(cos(angle),0,sin(angle))
		var pose=Transform3D(Basis(Vector3.UP,-angle),radial*r*cos(step*0.5))
		surface.append_from(segment,0,pose)
	var line=add_shape(parent,surface.commit(),at,col,true)
	line.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return line

func text3(parent,at,words,px,color,face=false):
	var tag = Label3D.new()
	tag.text = words
	if court_font: tag.font=court_font
	tag.font_size = 64
	tag.pixel_size = px/64.0
	tag.position = at
	tag.modulate = Color(color)
	tag.outline_size = 7
	tag.outline_modulate = Color(NAVY)
	if face:
		tag.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		tag.no_depth_test = true
		tag.render_priority = 3
	parent.add_child(tag)
	return tag

func build(career,roster=[]):
	custom=roster
	name = "RooftopCourt"
	var sky_layer = CanvasLayer.new()
	sky_layer.layer = -3
	add_child(sky_layer)
	var bg = TextureRect.new()
	bg.texture = SKY
	bg.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	bg.size = Vector2(1280,283)
	sky_layer.add_child(bg)
	var world = WorldEnvironment.new()
	world.environment = Environment.new()
	world.environment.background_mode = Environment.BG_CANVAS
	world.environment.background_canvas_max_layer = -2
	world.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	world.environment.ambient_light_color = Color("fff2e6")
	world.environment.ambient_light_energy = 0.62
	add_child(world)
	var sun = DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-51,-39,0)
	sun.light_color = Color("ffe0bd")
	sun.light_energy = 1.14
	sun.shadow_enabled = true
	sun.directional_shadow_max_distance = 43
	sun.shadow_opacity = 0.52
	add_child(sun)
	cam = Camera3D.new()
	cam.projection = Camera3D.PROJECTION_ORTHOGONAL
	cam.keep_aspect = Camera3D.KEEP_WIDTH
	cam.size = 22.5
	cam.position = Vector3(0,15,23.73)
	cam.rotation_degrees.x = -36
	cam.current = true
	add_child(cam)
	build_floor()
	build_hoop()
	add_child(juice)
	juice.setup(cam,bg)
	var batch=preload("res://src/batch.gd").new()
	batch.flatten(self)
	for i in 6:
		avatars.append(player(i,career))
		batch.flatten(avatars[i].base)
		if not custom.is_empty():
			tags.append(text3(self,Vector3.ZERO,"",0.28,"ffffff",true))
	indicator = ring(self,Vector3.ZERO,0.74,0.064,GOLD)
	board_marker = ring(self,Vector3.ZERO,0.47,0.05,CHALK)
	target_ring = ring(self,Vector3.ZERO,0.61,0.04,"56ffff")
	build_pressure()
	hero_tag = text3(self,Vector3.ZERO,"",0.34,GOLD,true)
	shadow = oval(self,Vector3.ZERO,Vector3(0.43,0.02,0.3),"81523d")
	ball_holder = group(self,Vector3.ZERO)
	sphere = oval(ball_holder,Vector3.ZERO,Vector3.ONE*0.406,"ff6615")
	for i in 3:
		var seam = TorusMesh.new()
		seam.inner_radius = 0.192
		seam.outer_radius = 0.211
		seam.rings = 18
		seam.ring_segments = 5
		var stripe = add_shape(ball_holder,seam,Vector3.ZERO,"492330")
		if i>0:
			stripe.rotation[i-1] = PI/2
			if i==2:
				stripe.rotation.z = PI/2

func build_pressure():
	pressure_root=group(self,Vector3.ZERO)
	var band=TorusMesh.new()
	band.inner_radius=0.973
	band.outer_radius=1.0
	band.rings=84
	band.ring_segments=6
	var edge=add_shape(pressure_root,band,Vector3.ZERO,"ffffff",true)
	edge.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	rim_mat=edge.material_override.duplicate()
	edge.material_override=rim_mat
	var disc=CylinderMesh.new()
	disc.top_radius=0.985
	disc.bottom_radius=0.985
	disc.height=0.005
	disc.radial_segments=80
	var floor_zone=add_shape(pressure_root,disc,Vector3.ZERO,"ffffff",true)
	floor_zone.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	zone_mat=rim_mat.duplicate()
	zone_mat.transparency=BaseMaterial3D.TRANSPARENCY_ALPHA
	floor_zone.material_override=zone_mat
	lane_tag=text3(self,Vector3.ZERO,"",0.30,"ffffff",true)
	handler_tag=text3(self,Vector3.ZERO,"▼",0.39,"ffe181",true)
	block_glint=ring(self,Vector3.ZERO,0.31,0.039,"fff391")
	block_glint.rotation.x=PI*0.30

func sync_pressure(g):
	var flying=g.phase==g.Phase.SHOT
	var live=g.phase==g.Phase.LIVE
	var active=zone_enabled and (live or (flying and g.tick-g.release_tick<15))
	marked=-1
	pressure_root.visible=false
	handler_tag.visible=zone_enabled and g.owner!=g.active and live and not g.online and g.wind<=0
	handler_tag.position=avatars[g.owner].base.position+Vector3.UP*2.96
	lane_tag.visible=zone_enabled and (g.boxing_at(g.active)>=0 or g.screening(g.active)) and not flying
	if lane_tag.visible:
		lane_tag.text="掩護" if g.screening(g.active) else "卡位"
		lane_tag.position=avatars[g.active].base.position+Vector3(0.92,0.46,0.1)
	block_glint.visible=g.block_by>=0 and g.phase==g.Phase.BOARD and g.elapsed<0.19
	if block_glint.visible:
		block_glint.position=g.origin
		block_glint.scale=Vector3.ONE*(0.6+g.elapsed*6)
	if not active: return
	# With the ball, visualize the dominant defender. Defending, show my own reach.
	marked=g.active if g.defending(g.active) else (g.released_mark if flying else Contest.primary(g,g.owner))
	if marked<0: return
	pressure_root.visible=true
	var p=g.actors[marked]
	var radius=Contest.radius(g,marked)
	pressure_root.scale=Vector3(radius,1,radius)
	pressure_root.position=avatars[marked].base.position+Vector3.UP*0.069
	live_coverage=Contest.pressure(g,g.owner,marked)
	if flying: live_coverage=g.actors[marked].pressure_at_release if g.online else g.release_pressure
	var color=Color(Contest.COLORS[Contest.band(live_coverage)])
	rim_mat.albedo_color=color
	color.a=0.074+0.15*live_coverage
	zone_mat.albedo_color=color

func build_floor():
	box(self,Vector3(0,-0.15,7),Vector3(26,0.23,16),"22757b",true)
	box(self,Vector3(0,0.025,-0.84),Vector3(24,0.19,0.13),NAVY)
	box(self,Vector3(0,0.134,-0.84),Vector3(24,0.03,0.14),"ffa04b",true)
	var rng = RandomNumberGenerator.new()
	rng.seed = 73
	var colors = ["e99e5c","f0b16d","eea765","e89c57","edac66"]
	for j in 40:
		var x = -7.5
		while x<7.49:
			var w = minf(7.5-x,rng.randf_range(1.3,4.2))
			box(self,Vector3(x+w*0.5,-0.022,(j+0.5)*0.275),Vector3(maxf(w-0.008,0.002),0.04,0.268),colors[rng.randi_range(0,4)],true)
			x+=w
	box(self,Vector3(0,0.002,2.87),Vector3(4.9,0.012,5.74),"d75c46",true)
	for side in [-1,1]:
		for data in [[7.5,11.0],[2.45,5.74],[6.55,1.45]]:
			box(self,Vector3(side*data[0],0.017,data[1]*0.5),Vector3(0.072,0.015,data[1]),CHALK,true)
		for z in [1.6,2.46,3.55,4.45]:
			box(self,Vector3(2.6*side,0.017,z),Vector3(0.31,0.016,0.065),CHALK,true)
		for j in 10:
			box(self,Vector3(8.0*side,0,j*1.0+0.56),Vector3(0.5,0.015,0.24),"ffc575",true).rotation.y = -side*0.48
		for x in [8.9,10.15]:
			box(self,Vector3(side*x,0.23,0.44),Vector3(0.13,0.46,0.3),NAVY)
		box(self,Vector3(side*9.53,0.5,0.44),Vector3(2.05,0.14,0.61),"ab583a")
		for k in 2:
			tube(self,Vector3(side*(9.7+k*0.22),0.76,0.46),0.07,0.065,0.37,"daf8ff")
	for z in [0,11,5.74]:
		box(self,Vector3(0,0.018,z),Vector3(4.9 if z==5.74 else 15.07,0.016,0.07),CHALK,true)
	ring(self,Vector3(0,0.022,1.45),6.55,0.065,CHALK,true)
	ring(self,Vector3(0,0.022,1.45),1.25,0.055,CHALK,true)
	ring(self,Vector3(0,0.022,5.74),1.79,0.06,CHALK)
	ring(self,Vector3(0,0.022,11),1.75,0.06,CHALK,true).rotation.y=PI
	var logo = text3(self,Vector3(0,0.035,10.32),"ROOFTOP   /   3×3",0.49,"ffe4a9")
	logo.rotation.x=-PI/2

func build_hoop():
	box(self,Vector3(0,1.42,-0.38),Vector3(0.26,2.9,0.26),NAVY)
	box(self,Vector3(0,0.88,-0.38),Vector3(0.62,1.74,0.58),"224672")
	rod(self,Vector3(0,2.14,-0.38),Vector3(0,3.38,0.94),0.22,NAVY)
	box(self,Vector3(0,3.51,0.91),Vector3(2.32,1.38,0.13),NAVY)
	box(self,Vector3(0,3.51,0.99),Vector3(2.2,1.26,0.05),"b2d2df",true)
	for z in [1.03]:
		for w in [1.05,0.43]:
			var h = 0.56 if w>1 else 0.31
			var y = 3.51 if w>1 else 3.36
			for s in [-1,1]:
				box(self,Vector3(s*w,y,z),Vector3(0.05,2*h,0.025),"ffffff",true)
				box(self,Vector3(0,y+s*h,z),Vector3(2*w,0.046,0.025),"ffffff",true)
	box(self,Vector3(0,3.04,1.11),Vector3(0.31,0.115,0.16),"c62c1a")
	ring(self,Vector3(0,3.05,1.45),0.347,0.057,"ff4922")
	net=group(self,Vector3(0,3.03,1.45))
	for i in 12:
		var a = TAU*i/12
		for s in [-1,1]:
			rod(net,Vector3(cos(a)*0.33,0,sin(a)*0.33),Vector3(cos(a+s*0.85)*0.205,-0.51,sin(a+s*0.85)*0.205),0.016,"fff9ed",true)
	ring(net,Vector3(0,-0.51,0),0.213,0.016,CHALK)

func player(i,career):
	var root = group(self,Vector3.ZERO)
	var torso = group(root,Vector3.ZERO)
	var style=preload("res://src/kit.gd")
	var build=custom[i].get("growth",[]) if not custom.is_empty() else (career.loadout() if i==0 else [])
	var outfit=build[3] if build.size()==4 else style.EMPTY
	var colors=["f9f7ed",CHALK,""]
	for n in 3:
		if outfit[n]: colors[n]=style.COLORS[(outfit[n]-1)>>1]
	var jersey = "1374dc" if i<3 else "ef3b48"
	var shorts = "133365" if i<3 else "791d38"
	var trim = "61ffff" if i<3 else "ffbb57"
	var skin = ["ffc596","f5ae82","ba6942","f5b383","ef9969","ba6742"][i]
	var hair = ["182039","6f3621","a6abbf","563779"][custom[i].hair if not custom.is_empty() else career.hair] if (i==0 or not custom.is_empty()) else ["","623223","171827","3d2732","453567","251923"][i]
	tube(torso,Vector3(0,1.0,0),0.31,0.365,0.64,jersey)
	tube(torso,Vector3(0,0.725,0),0.34,0.34,0.072,trim)
	tube(torso,Vector3(0,1.31,0),0.266,0.26,0.07,CHALK)
	var arms = []
	var legs = []
	var knees=[]
	var elbows=[]
	var shoes=[]
	for s in [-1,1]:
		var leg = group(torso,Vector3(s*0.183,0.73,0))
		legs.append(leg)
		tube(leg,Vector3(0,-0.16,0),0.18,0.16,0.33,shorts)
		tube(leg,Vector3(0,-0.32,0),0.181,0.181,0.044,trim)
		var knee=group(leg,Vector3(0,-0.325,0))
		knees.append(knee)
		tube(knee,Vector3(0,-0.11,0),0.096,0.121,0.28,skin)
		tube(knee,Vector3(0,-0.23,0),0.106,0.115,0.14,CHALK)
		var shoe=group(knee,Vector3(0,-0.305,0))
		shoes.append(shoe)
		oval(shoe,Vector3(0,0,0.05),Vector3(0.26,0.214,0.42),colors[0])
		box(shoe,Vector3(0,-0.06,0.07),Vector3(0.253,0.065,0.37),shorts)
		box(shoe,Vector3(0,0.06,0.155),Vector3(0.22,0.066,0.065),jersey)
		var arm = group(torso,Vector3(s*0.348,1.20,0))
		arms.append(arm)
		oval(arm,Vector3(0,-0.127,0),Vector3(0.226,0.45,0.226),skin)
		var elbow=group(arm,Vector3(0,-0.28,0))
		elbows.append(elbow)
		tube(elbow,Vector3(0,-0.115,0),0.084,0.108,0.296,skin)
		tube(elbow,Vector3(0,-0.18,0),0.101,0.104,0.098,colors[1])
		oval(elbow,Vector3(0,-0.299,0),Vector3.ONE*0.222,skin)
		var tag = text3(torso,Vector3(0,1.006,s*0.354),str(custom[i].number if not custom.is_empty() else [career.number,11,35,4,23,15][i]),0.29,"ffffff")
		if s<0:
			tag.rotation.y=PI
	var head = group(torso,Vector3(0,1.715,0))
	head.scale=Vector3(0.57,0.626,0.59)
	head.position.y=1.586
	if outfit[2]: tube(head,Vector3(0,0.108,-0.05),0.514,0.514,0.116,colors[2])
	oval(head,Vector3.ZERO,Vector3(0.91,0.885,0.844),skin)
	oval(head,Vector3(0,0.195,-0.052),Vector3(1.0,0.79,0.914),hair)
	oval(head,Vector3(0,-0.014,-0.17),Vector3(0.92,0.696,0.655),hair)
	for s in [-1,1]:
		oval(head,Vector3(0.438*s,-0.013,0.02),Vector3(0.164,0.224,0.14),skin)
		oval(head,Vector3(0.169*s,-0.015,0.397),Vector3(0.143,0.194,0.059),"fff9eb")
		oval(head,Vector3(0.153*s,-0.009,0.426),Vector3(0.086,0.162,0.035),NAVY)
		box(head,Vector3(0.17*s,0.098,0.414),Vector3(0.175,0.04,0.044),NAVY).rotation.z=s*0.19
	box(head,Vector3(0,-0.203,0.373),Vector3(0.119,0.023,0.02),"9b4937")
	for k in 7:
		var a = k*TAU/7.0
		var tuft=tube(head,Vector3(cos(a)*0.295,0.438,sin(a)*0.227),0.158,0.014,0.31 if i%3!=2 else 0.14,hair)
		tuft.rotation.z=-cos(a)*0.58
		tuft.rotation.x=sin(a)*0.58
	var short_hair=(i==0 or i==4) if custom.is_empty() else custom[i].hair==0
	if short_hair:
		tube(head,Vector3(0,0.207,-0.025),0.505,0.505,0.118,CHALK if i==0 else "ffb337")
	var role=custom[i].role if not custom.is_empty() else (career.role if i==0 else (4 if i%3==2 else (0 if i==3 else 1)))
	var size = [0.94,0.985,1.0,1.05,1.09][role]
	torso.scale=Vector3(0.89,1.06,0.92)*size
	var rig=null
	if role==0:
		# Keep the procedural joints as IK targets. Only the skinned mesh renders.
		torso.visible=false
		var kit=colors.duplicate()
		for slot in 3:
			if not outfit[slot]: kit[slot]=""
		rig=Guard.new(self,root,custom[i].number if not custom.is_empty() else career.number,i>=3,hair,kit)
	return {"rig":rig,"pose":preload("res://src/pose.gd").new(),"head":head,"shoes":shoes,"base":root,"body":torso,"arms":arms,"legs":legs,"knees":knees,"elbows":elbows,"step":0.0,"weight":0.0,"stance":0.0,"load":0.0}

func sync(game,dt,display_positions=[],local_hand=1.0):
	var t = game.age
	var bouncing=game.phase==game.Phase.LIVE and game.charge<0 and game.wind<=0 and game.fake_time<=0
	var local_view=not display_positions.is_empty()
	var wanted=local_hand if local_view and game.owner==game.active else game.dribble_hand()
	var reset=game.tick<last_tick or dt>0.1 or last_tick<0
	var fresh=game.owner!=last_holder or reset
	var previous_cycle=dribble_age
	if fresh or not local_view:
		dribble_age=fposmod(game.age*1.62+0.5,1.0) if not zone_enabled and game.tick==0 else game.dribble_phase()
		shown_hand=wanted
	else:
		var next=fposmod(dribble_age+dt*game.rhythm.hz(),1.0)
		var error=wrapf(game.dribble_phase()-next,-0.5,0.5)
		dribble_age=fposmod(next+error*minf(1,dt*16.0),1.0)
		var old_hand=shown_hand
		shown_hand=move_toward(shown_hand,wanted,dt*26)
		if absf(shown_hand)<0.99:
			if absf(shown_hand-game.dribble_hand())<0.05:
				dribble_age=game.dribble_phase()
			elif absf(shown_hand)<absf(old_hand):
				var ratio=absf(shown_hand)/maxf(absf(old_hand),0.001)
				dribble_age=1.0-minf(previous_cycle,1.0-previous_cycle)*ratio
			else:
				dribble_age=0.24*absf(shown_hand)
	var bounce=4.0*dribble_age*(1.0-dribble_age)
	var ball=game.dribble_position(dribble_age,shown_hand) if bouncing else game.ball_position()
	if local_view and game.phase==game.Phase.PASS:
		var to=game.receiver
		var drift=display_positions[to]-game.actors[to].pos
		ball+=Vector3(drift.x,0,drift.y)*smoothstep(0.0,game.duration,game.elapsed)
	if local_view and game.phase==game.Phase.LIVE:
		var offset=display_positions[game.owner]-game.actors[game.owner].pos
		ball+=Vector3(offset.x,0,offset.y)
	if audio and not reset and zone_enabled:
		var hit=bouncing and was_bouncing and not fresh and previous_cycle>0.65 and dribble_age<0.35 and game.rhythm.blend<=0
		audio.update(game,avatars,dt,hit,game.owner!=last_holder and game.phase==game.Phase.LIVE)
	was_bouncing=bouncing
	last_holder=game.owner
	last_tick=game.tick
	for i in 6:
		var a = avatars[i]
		var p = game.actors[i]
		a.base.visible=p.enabled
		if not p.enabled: continue
		var loc = p.pos if display_positions.is_empty() else display_positions[i]
		var motion=p.velocity
		if not display_positions.is_empty() and i==game.active and dt>0 and dt<0.1:
			var last=Vector2(a.base.position.x,a.base.position.z)
			if last.distance_to(loc)<0.25: motion=(loc-last)/dt
		var running = minf(1.0,motion.length()/3.0)
		var jump = sin(PI*clampf(p.jump/0.64,0,1))
		var owns = game.owner==i
		var finishing=owns and game.phase==game.Phase.SHOT
		var driving=owns and game.at_rim()
		var scoop=finishing and game.shot_kind==Contest.Kind.REVERSE
		var gather=owns and game.phase==game.Phase.LIVE and (game.charge>=0 or game.fake_time>0 or game.wind>0)
		var pump=gather and game.fake_time>0
		var lift_pose=game.Finish.lift(game) if gather else 0.0
		if owns and game.wind>0: lift_pose=smoothstep(0,0.19,0.40-game.wind)
		var charge_frame=game.gather_frame()
		var brake=0.0
		if gather and not pump:
			brake=sin(PI*clampf(charge_frame/9.0,0,1))
		elif pump:
			brake=lift_pose*0.70
		var retreat=owns and p.stepback and game.stop_window>0.215 and not driving and game.phase==game.Phase.LIVE
		var hop=sin(PI*clampf((0.39-game.stop_window)/0.17,0,1)) if retreat else 0.0
		var protected=game.screening(i)
		var attack = (i<3)==(game.team==0)
		var target_pos = game.RIM if attack else game.defense_target(i)
		if finishing and not scoop and game.shot_kind!=Contest.Kind.JUMPER:
			var glide=0.92 if game.dunk else 0.43
			var approach=game.release_pos.direction_to(game.RIM)
			var travel=maxf(0,game.release_pos.distance_to(game.RIM)-0.44)
			var flight=clampf(game.elapsed/game.duration,0,1)
			var drift=smoothstep(0.0,0.64,flight)*(1.0-smoothstep(0.68,1.0,flight))
			loc=game.release_pos+approach*travel*glide*drift
		var dir = target_pos - p.pos
		var checking=not attack and p.jump<=0 and game.phase==game.Phase.LIVE and (p.recover>0 or (not game.human(i) and dir.length()<2.35))
		if motion.length()>1.5 and not gather and not game.guarding_at(i) and not checking and p.jump<=0:
			if owns and bouncing:
				# Keep the ball and the torso on the same side on a retreat.
				var forward=dir.normalized()
				var across=forward.cross(motion.normalized())
				dir=forward.rotated(across*0.48)
			else: dir=motion
		if game.phase==game.Phase.PASS:
			if owns: dir=game.actors[game.receiver].pos-p.pos
			elif game.receiver==i: dir=game.actors[game.owner].pos-p.pos
		if game.boxing_at(i)>=0:
			dir=game.landing-p.pos
		var angle = atan2(dir.x,dir.y) if not dir.is_zero_approx() else a.base.rotation.y
		a.base.rotation.y = lerp_angle(a.base.rotation.y,angle,minf(1,dt*21))
		a.base.position = Vector3(loc.x,0,loc.y)
		a.pose.prepare(a,p,motion,dt,reset)
		var swing = sin(a.step)*running
		a.body.position.y = jump*0.92 + absf(swing)*0.042 + sin(t*3+i)*0.018
		a.body.rotation.x = 0.12*running + (0.18 if p.dash>0 else 0.0)
		a.body.rotation.z=0.0
		var handling=owns and bouncing
		var sideways=motion.dot(game.Feet.lateral_axis(loc,game.RIM))
		a.weight=lerpf(a.weight,clampf(sideways/6.0,-1,1) if handling else 0.0,minf(1,dt*21))
		if handling:
			var transfer=1.0-absf(shown_hand)
			a.body.rotation.z=0.17*a.weight+0.086*shown_hand
			a.body.rotation.x+=0.06+0.09*transfer
			a.body.position.y-=0.05+0.07*transfer+0.03*(1.0-bounce)
		a.load=lerpf(a.load,1.0 if handling else 0.0,minf(1,dt*24))
		var switch_phase=0.0
		if driving:
			var frame=game.gather_frame()
			switch_phase=clampf((frame-game.FIRST_BEAT)/float(game.SECOND_BEAT-game.FIRST_BEAT),0,1)
			var rise=clampf((frame-game.TAKEOFF)/45.0,0,1)
			a.body.position.y=0.91*sin(PI*rise)-0.09*sin(PI*clampf(frame/9.0,0,1))
			a.body.rotation.z=-0.19*game.finish_hand()
			a.body.rotation.x=0.14-0.26*sin(PI*switch_phase)
			a.body.rotation.y=0.34*sin(PI*switch_phase)*game.hand_side
		else:
			a.body.rotation.y=lerpf(a.body.rotation.y,0.0,minf(dt*18,1))
		if gather and not driving:
			a.body.position.y-=0.115*brake
			a.body.rotation.x+=0.13*brake
			a.body.rotation.z=0.12*a.weight*(1.0-lift_pose)
		if retreat:
			a.body.position.y+=0.14*hop
		if owns and game.wind>0:
			a.body.position.y+=clampf((0.18-game.wind)/0.18,0,1)*0.7
		if finishing and game.shot_kind!=Contest.Kind.JUMPER:
			var flight=clampf(game.elapsed/game.duration,0,1)
			var start_height=0.76 if scoop else 0.72
			var peak=1.22 if game.dunk else (0.76 if scoop else 0.91)
			var progress=smoothstep(0.0,0.53,flight)
			a.body.position.y=lerpf(start_height,peak,progress)*(1.0-smoothstep(0.56,1.0,flight))
			if game.dunk: a.body.position.y=maxf(a.body.position.y,0.83*jump)
		if p.jump>0 and game.tick-p.block_tick<38:
			var hand_age=game.tick-p.block_tick
			a.body.position.y=1.13*sin(PI*pow(clampf(hand_age/38.0,0,1),0.65))
		if p.freeze>0 and p.jump<=0:
			a.body.rotation.x=-0.18
		if owns and game.stop_window>0 and not driving and game.phase==game.Phase.LIVE:
			a.body.rotation.x-=0.17*hop+0.09*brake
		if protected:
			a.body.position.y-=0.075
			a.body.rotation.x+=0.12
		var diving=game.phase==game.Phase.BOARD and game.block_by>=0 and game.drill<0 and p.hand>0 and p.rest>0 and p.jump<=0
		var reach_floor=smoothstep(0.0,0.11,0.48-p.hand)*smoothstep(0.0,0.19,p.hand) if diving else 0.0
		if diving:
			a.body.position.y-=0.54*reach_floor
			a.body.rotation.x+=0.88*reach_floor
		if p.landing_lock and p.jump<0.13:
			a.body.position.y-=0.08*sin(PI*p.jump/0.13)
		var sliding=(checking or game.guarding_at(i)) and not attack and p.jump<=0
		var tilt=p.recover/game.Balance.RECOVERY
		var loaded=tilt*p.overrun.dot(Vector2(cos(a.base.rotation.y),-sin(a.base.rotation.y)))
		if tilt>0:
			a.body.rotation.z-=0.37*loaded
			a.body.position.y-=0.12*tilt
			a.body.rotation.y=lerpf(a.body.rotation.y,0.35*loaded,minf(1,dt*17))
		var lateral=clampf(motion.dot(Vector2(cos(angle),-sin(angle)))/4.0,-1,1)
		a.stance=move_toward(a.stance,1.0 if sliding else 0.0,dt*15)
		if a.stance>0:
			a.body.rotation.z-=0.135*lateral*a.stance
			a.body.position.y-=0.105*a.stance
			a.body.rotation.x+=0.105*a.stance
		var airborne=p.jump>0 or hop>0.06 or (owns and game.wind>0 and game.wind<0.18) or (driving and charge_frame>=game.TAKEOFF) or (finishing and a.body.position.y>0.08)
		var blocking=p.jump>0 and game.tick-p.block_tick<38
		a.pose.trunk(a,dt,airborne,diving)
		var hand=game.finish_hand() if driving else shown_hand
		if gather and not driving: hand=game.hand_side
		for j in 2:
			var side = 2*j-1
			a.legs[j].rotation.z=a.stance*(0.32*side+0.17*swing*lateral)+a.load*(0.14*side+0.16*swing*a.weight)
			var plant=0.16+0.51*a.stance+0.30*a.load
			var flex=plant+brake*0.68+hop*0.32+0.48*maxf(0.0,side*loaded)+maxf(0,side*cos(a.step))*running*(0.42 if sliding else 0.89)+jump*0.31
			a.knees[j].rotation.x=flex
			var travel=1.0
			if handling or sliding:
				travel=clampf(motion.dot(dir.normalized())/4.0,-1,1)
			a.legs[j].rotation.x = side*swing*0.57*travel+jump*0.36-0.5*flex
			a.elbows[j].rotation.x=-0.21-running*0.63 if attack else -0.12
			if (driving or finishing) and game.shot_kind!=Contest.Kind.JUMPER:
				var stride=clampf((charge_frame-4.0)/9.0,0,1) if driving else 1.0-smoothstep(0,0.27,game.elapsed)
				a.legs[j].rotation.x=lerpf(a.legs[j].rotation.x,-side*game.hand_side*0.76,stride)
				a.knees[j].rotation.x+=stride*(0.69 if side*game.hand_side<0 else 0.13)
			a.arms[j].scale.y=1.0
			a.arms[j].rotation.z = side*(0.24 if attack else (1.37 if game.guarding_at(i) else 1.0))
			a.arms[j].rotation.x = -side*swing*0.43
			if checking:
				a.arms[j].rotation.z=side*(1.24-0.38*tilt)+0.31*loaded
				a.legs[j].rotation.z+=0.19*loaded
			if blocking:
				a.elbows[j].rotation.x=0.0
				a.arms[j].rotation.x=Contest.arm_angle(game,i)
				if Contest.hand_up(game,i): a.arms[j].scale.y=1.17
				a.arms[j].rotation.z=-side*0.18
			elif diving:
				a.arms[j].rotation.x=-1.92*reach_floor
				a.arms[j].rotation.z=0.24*side
				a.elbows[j].rotation.x=-0.28
				a.knees[j].rotation.x+=0.73*reach_floor
			elif protected:
				a.arms[j].rotation.x=-0.62
				a.arms[j].rotation.z=-side*0.42
				a.elbows[j].rotation.x=-1.26
				a.legs[j].rotation.z=side*0.31
			elif gather and not driving:
				var raised=lift_pose
				if pump:
					var t_fake=game.Feet.COUNTER_WINDOW-game.fake_time
					raised*=smoothstep(0.0,0.083,t_fake+maxf(0,game.origin.y-0.9)*0.1)
				var extension=smoothstep(0.14,0.34,game.charge) if not pump else 0.0
				a.arms[j].rotation.x=-0.73-1.53*raised-0.58*extension
				a.arms[j].rotation.z=side*(0.43-0.64*raised)
				a.elbows[j].rotation.x=-0.36-0.76*raised+1.08*extension
			elif driving or scoop:
				var lift=smoothstep(0,1,game.gather_frame()/float(game.FIRST_BEAT)) if driving else 1.0
				var reach=clampf(0.5-0.5*side*game.finish_hand(),0,1)
				var tuck=sin(PI*switch_phase)
				var follow=1.0-clampf(game.elapsed*3.3,0,1) if scoop else 1.0
				a.arms[j].rotation.x=-0.63-(0.35+1.92*reach)*lift*follow+0.59*tuck
				a.arms[j].rotation.z=side*(0.23+0.64*(1-reach)*lift)
				a.elbows[j].rotation.x=-0.73*(1-lift)-0.62*tuck
			elif finishing and game.shot_kind!=Contest.Kind.JUMPER:
				var reach=clampf(0.5-0.5*side*game.hand_side,0,1)
				var follow=1.0-smoothstep(0.16 if game.dunk else 0.05,game.duration,game.elapsed)
				var power=smoothstep(0,0.10,game.elapsed) if game.dunk else 0.0
				a.arms[j].rotation.z=side*(0.23+0.64*(1.0-reach)*(1.0-power))
				a.arms[j].rotation.x=-0.62-(0.36+1.92*lerpf(reach,1.0,power))*follow
				a.elbows[j].rotation.x=-0.23*follow
			elif game.boxing_at(i)>=0:
				a.arms[j].rotation.x=0.47
				a.arms[j].rotation.z=side*1.24
			elif p.jump>0 or (owns and (game.charge>=0 or game.wind>0 or game.fake_time>0)):
				a.elbows[j].rotation.x=-0.68*(1.0-clampf(game.charge/0.25,0,1)) if owns and game.charge>=0 else -0.04
				a.arms[j].rotation.x = -1.5-1.34*clampf(game.charge/0.24,0,1) if owns and game.charge>=0 else -2.84
				a.arms[j].rotation.z = -side*0.23
			elif p.hand>game.Feet.SWIPE-game.Feet.REACH_TIME:
				var swipe=sin(PI*clampf((game.Feet.SWIPE-p.hand)/game.Feet.REACH_TIME,0,1))
				a.arms[j].rotation.x=-0.52-swipe*(1.13 if j==0 else 0.23)
				a.arms[j].rotation.z=side*(1.0-swipe*0.84)
			elif handling:
				var dribbling=0.5-0.5*side*shown_hand
				a.arms[j].rotation.x=lerpf(-0.82-0.15*swing,-0.29-0.76*bounce,dribbling)
				a.arms[j].rotation.z=side*lerpf(0.84,0.32,dribbling)-side*(1.0-absf(shown_hand))*0.83
				a.elbows[j].rotation.x=lerpf(-0.73,-0.12-0.82*bounce,dribbling)
			elif sliding:
				a.arms[j].rotation.z=side*(1.19+0.15*side*lateral+0.055*swing)
				a.arms[j].rotation.x=-0.55+0.22*side*lateral
				a.elbows[j].rotation.x=-0.33
			elif game.phase==game.Phase.PASS and (owns or game.receiver==i):
				var reach=clampf(game.elapsed/maxf(0.01,game.duration),0,1)
				a.arms[j].rotation.x=-1.37*(1.0-reach if owns else reach)
				a.elbows[j].rotation.x=-0.26
			a.pose.legs(a,j,dt,not airborne and not diving)
			a.pose.arms(a,j,dt,game,i,ball,hand,handling,gather,blocking)
		if a.rig:
			a.rig.match_pose(game,i,a,motion,dt,airborne,blocking,handling or gather or (game.phase==game.Phase.PASS and (owns or game.receiver==i)),ball,dribble_age,shown_hand)
		a.pose.initialized=true
	var pos = avatars[game.active].base.position
	indicator.position = pos+Vector3.UP*0.083
	hero_tag.position = pos+Vector3.UP*(avatars[game.active].body.position.y+2.78)
	hero_tag.visible=not (game.drill in [2,7] or game.actors[game.active].jump>0 or (game.owner==game.active and game.charge>=0))
	hero_tag.text = game.profile.nick
	if game.online:
		hero_tag.text="我  #"+str(game.actors[game.active].number)
		for j in 6:
			var tag=tags[j]
			tag.visible=j!=game.active
			tag.position=avatars[j].base.position+Vector3.UP*(avatars[j].body.position.y+2.65)
			var mine=(j<3)==(game.active<3)
			var call=mine and game.actors[j].called>0 and game.owner!=j
			var holder=game.owner==j and game.phase==game.Phase.LIVE
			tag.text=("要球！  " if call else ("▼ " if holder else ""))+custom[j].nick+" #"+str(custom[j].number)
			tag.modulate=Color("ffda4f" if call or holder else ("71fff5" if j<3 else "ffa393"))
	ball_holder.position=ball
	spin_angle+=dt*(5.8+4.5*game.rhythm.pace)*(-1 if game.hand_side<0 else 1)
	var squash=0.07*(1.0-smoothstep(0.21,0.32,ball.y)) if bouncing else 0.0
	ball_holder.basis=Basis(Vector3.BACK,spin_angle).scaled(Vector3(1.0+squash*0.48,1.0-squash,1.0+squash*0.48))
	shadow.position = Vector3(ball_holder.position.x,0.061,ball_holder.position.z)
	shadow.scale = Vector3(0.42,0.018,0.32)*(1.0-minf(0.52,ball_holder.position.y*0.10))
	board_marker.visible = game.phase==game.Phase.BOARD
	board_marker.position = Vector3(game.landing.x,0.067,game.landing.y)
	sync_pressure(game)
	target_ring.visible = (game.drill<0 or game.drill==6) and game.owner==game.active and game.phase==game.Phase.LIVE and (game.charge<0 or game.at_rim()) and game.target()>=0
	if target_ring.visible:
		target_ring.position = avatars[game.target()].base.position + Vector3.UP*0.069
	net.scale.y = 1.0+0.38*sin(minf(1.0,game.elapsed*2.6)*PI) if game.last_shot_hit else 1.0
	juice.update(game,dt,zone_enabled,ball_holder.position)
