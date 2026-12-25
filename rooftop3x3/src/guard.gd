extends RefCounted
# One GLB skin and 30 actions. Frame time comes from the match, never the
# length of a video or an AnimationPlayer callback.
const MODEL=preload("res://assets/yao.glb")
const SHADER=preload("res://src/guard.gdshader")
const IDS=["BounceR","BounceL","Push","DriveR","DriveL","CrossR","CrossL","Plant","Retreat","Cut",
	"Gather","Jumper","Fake","Layup","Reverse","Slam","Pass","Receive","Run","Screen",
	"Guard","SlideR","SlideL","Chase","Swipe","Block","Box","Board","Dive","Bump"]
const TITLES=["右手控球","左手控球","推進運球","右路突破","左路突破","換到右手","換到左手","急停煞車","後撤步","無球空切",
	"收球起手","跳投壓腕","假投","跨步上籃","空中拉桿","雙手灌籃","胸前傳球","迎球接應","無球跑動","站定掩護",
	"防守預備","向右滑步","向左滑步","轉身回追","伸手抄球","起跳封阻","背身卡位","雙手搶板","飛撲救球","對抗卸力"]
const Pose=preload("res://src/pose.gd")
const STYLES=["Uniform","Shooter","Wing","Power","Center"]
const HAIR=["182039","79402a","a6abbf","563779"]
const WIDTH=[0.89,0.90,0.94,1.00,1.055]
var role=0
var model
var sk
var player
var clips=[]
var channels=[]
var bones={}
var angles=[]
var numbers=[]
var current=-1
var position=0.0
var progress=0.0
var previous=[]
var transition=1.0

func _init(arena,parent,number,red=false,look="142440",kit=[],position_id=0):
	role=position_id
	model=MODEL.instantiate()
	sk=model.get_node("Skeleton3D")
	# All five jerseys share one skin and one set of clips. Drop unused
	# surfaces before they enter the scene, so each player costs one mesh.
	var uniform=sk.get_node("Uniform")
	uniform.mesh=sk.get_node(STYLES[role]).mesh
	for j in range(1,STYLES.size()): sk.get_node(STYLES[j]).free()
	parent.add_child(model)
	player=model.get_node("AnimationPlayer")
	player.active=false
	var mat=ShaderMaterial.new()
	mat.shader=SHADER
	uniform.material_override=mat
	mat.set_shader_parameter("band",Color(["36e3c6","ffe9cb","4de3ff","ffbd58","e7eef5"][role]) if not red else Color("ffbb53"))
	mat.set_shader_parameter("wrist",Color("ffbf58" if not red else "ffdfaa"))
	for pair in [["jersey","dc2544" if red else "1459da"],["shorts","761738" if red else "102e79"],["accent","ffb947" if red else "51ffde"],["hair",look]]:
		mat.set_shader_parameter(pair[0],Color(pair[1]))
	if kit.size()==3:
		for j in 3:
			if kit[j]!="": mat.set_shader_parameter(["shoes","wrist","band"][j],Color(kit[j]))
	for j in sk.get_bone_count():
		bones[String(sk.get_bone_name(j))]=j
		angles.append(Quaternion.IDENTITY)
	for name in IDS:
		var clip=player.get_animation(name)
		clips.append(clip)
		var mapping=[]
		for j in clip.get_track_count():
			var path=clip.track_get_path(j)
			if path.get_subname_count()==0: continue
			var idx=sk.find_bone(path.get_subname(0))
			if idx>=0: mapping.append([j,idx,clip.track_get_type(j)])
		channels.append(mapping)
	for side in [1,-1]:
		var tag=arena.text3(model,Vector3.ZERO,str(number),0.184 if side==1 else 0.248,"ffffee")
		tag.outline_size=10
		tag.double_sided=false
		numbers.append(tag)

func sample(index,t,dt):
	if current!=index:
		transition=1.0 if current<0 or dt>0.12 else 0.0
		previous=angles.duplicate()
		current=index
	transition=minf(1,transition+dt*16.0)
	if dt>0.12: transition=1
	progress=clampf(t,0,1)
	var clip=clips[index]
	position=progress*clip.length
	var hip=Vector3(0,0.73,0)
	angles.fill(Quaternion.IDENTITY)
	for entry in channels[index]:
		if entry[2]==Animation.TYPE_ROTATION_3D:
			angles[entry[1]]=clip.rotation_track_interpolate(entry[0],position)
		elif entry[2]==Animation.TYPE_POSITION_3D and entry[1]==bones.Hips:
			hip=clip.position_track_interpolate(entry[0],position)
	for j in angles.size():
		if transition<1: angles[j]=previous[j].slerp(angles[j],transition).normalized()
		sk.set_bone_pose_rotation(j,angles[j])
	sk.set_bone_pose_position(bones.Hips,hip)
	return hip

func labels():
	var chest=sk.get_bone_global_pose(bones.Chest)
	for j in 2:
		var side=1-j*2
		numbers[j].transform=chest*Transform3D(Basis(Vector3.UP,PI*j),Vector3(0,-0.017,side*0.187))

func choose(g,i,a,velocity):
	var p=g.actors[i]
	var owns=g.owner==i
	var cycle=fposmod(a.step/TAU,1)
	var side=velocity.dot(g.Feet.lateral_axis(p.pos,g.RIM))
	if p.impact_left>0.04 and p.jump<=0 and g.charge<0: return [29,1-p.impact_left/0.18]
	if p.jump>0 and g.tick-p.block_tick<38: return [25,(g.tick-p.block_tick)/38.0]
	if g.phase==g.Phase.BOARD and g.block_by>=0 and g.drill<0 and p.hand>0 and p.rest>0 and p.jump<=0:
		return [28,1-p.hand/0.47]
	if g.boxing_at(i)>=0 and p.jump<=0: return [26,fposmod(g.age*1.8,1)]
	if p.rebounding or (p.jump>0 and g.phase==g.Phase.BOARD and not owns): return [27,1-p.jump/0.64]
	if g.phase==g.Phase.PASS:
		var flight=g.elapsed/maxf(0.01,g.duration)
		if owns: return [16,0.33+flight]
		if g.receiver==i: return [17,flight*0.63]
	if owns and g.phase==g.Phase.SHOT:
		var t=g.elapsed
		if g.shot_kind==g.Contest.Kind.SLAM: return [15,0.55+t*1.5]
		if g.shot_kind==g.Contest.Kind.REVERSE: return [14,0.85+t*0.62]
		if g.shot_kind==g.Contest.Kind.LAYUP: return [13,0.64+t]
		if t<0.50: return [11,t/0.50]
	if owns and g.phase==g.Phase.LIVE:
		if g.at_rim():
			if g.shot_kind==g.Contest.Kind.REVERSE: return [14,g.gather_frame()/46.0]
			return [15 if g.power_takeoff else 13,g.gather_frame()/36.0]
		if g.fake_time>0: return [12,1-g.fake_time/g.Feet.COUNTER_WINDOW]
		if p.stepback and g.stop_window>0.18: return [8,(0.39-g.stop_window)/0.21]
		if g.charge>=0 or g.wind>0: return [10,g.charge/0.32 if g.charge>=0 else (0.46-g.wind)/0.46]
		if g.rhythm.blend>0: return [17,1-g.rhythm.blend*0.37]
		if p.lean>0.001: return [5 if g.hand_side>0 else 6,1.0-p.lean/g.Feet.HANDOFF]
		if p.dash>0: return [3 if side>=0 else 4,1-p.dash/0.32]
		if a.pose.brake>0: return [7,1-a.pose.brake/0.16]
		if velocity.length()>2.5: return [2,cycle]
		return [0 if g.hand_side>0 else 1,fposmod(g.dribble_phase()+0.5,1)]
	if g.screening(i): return [19,fposmod(g.age*1.6,1)]
	if g.defending(i):
		if p.hand>g.Feet.SWIPE-g.Feet.REACH_TIME: return [24,(g.Feet.SWIPE-p.hand)/g.Feet.REACH_TIME]
		if p.dash>0: return [23,1-p.dash/0.28]
		if velocity.length()>0.7 and a.stance>0.1:
			var lateral=velocity.dot(Vector2(cos(a.base.rotation.y),-sin(a.base.rotation.y)))
			return [21 if lateral<0 else 22,cycle]
		if velocity.length()<0.7 or a.stance>0.1: return [20,fposmod(g.age*1.3,1)]
	elif p.dash>0: return [9,1-p.dash/0.28]
	return [18,cycle if velocity.length()>0.4 else 0.0]

# Solve against the final animated armature, including the kit's non-uniform
# scale. The original joint chain remains the target for unplanted limbs.
func plant(a,j,thigh,shin,foot):
	var hip=sk.get_bone_global_pose(bones.Hips)
	var origin=hip*sk.get_bone_rest(thigh).origin
	var ankle=sk.to_local(a.pose.foot[j])
	var pole=Vector3((2*j-1)*0.24,0,1)
	var q=Pose.links(ankle-origin,pole,0.325,0.305)
	sk.set_bone_pose_rotation(thigh,hip.basis.get_rotation_quaternion().inverse()*q[0])
	sk.set_bone_pose_rotation(shin,q[1])
	var turn=Quaternion(Vector3.UP,wrapf(a.pose.foot_yaw[j]-a.base.rotation.y,-PI,PI))
	sk.set_bone_pose_rotation(foot,(q[0]*q[1]).inverse()*turn)

func follow_ball(a,j,arm,elbow,suffix,ball_pos,cycle,hand):
	# The centre of the palm is one ball radius plus the palm pad above
	# the surface. Flatten the fingers into the upward catch and push.
	var side=1.0 if j==0 else -1.0
	var weight=smoothstep(0.52,0.99,hand*side)*(1.0-smoothstep(0.10,0.245,absf(cycle-0.5)))
	if weight<0.001: return
	var hand_id=bones["Hand"+suffix]
	var chest=sk.get_bone_global_pose(bones.Chest)
	var origin=chest*sk.get_bone_rest(arm).origin
	var palm=sk.to_local(ball_pos+Vector3.UP*0.265)
	var flat=Quaternion(Vector3.RIGHT,-1.50+0.6*(cycle-0.5))
	var wrist=palm-flat*Vector3(0,-0.056,0.008)
	var q=Pose.links(wrist-origin,Vector3(-side*0.46,-0.4,-1),0.28,0.24)
	var up=chest.basis.get_rotation_quaternion().inverse()*q[0]
	sk.set_bone_pose_rotation(arm,sk.get_bone_pose_rotation(arm).slerp(up,weight))
	sk.set_bone_pose_rotation(elbow,sk.get_bone_pose_rotation(elbow).slerp(q[1],weight))
	sk.set_bone_pose_rotation(hand_id,angles[hand_id].slerp((q[0]*q[1]).inverse()*flat,weight))

func match_pose(g,i,a,motion,dt,air,blocking,ball,ball_pos,cycle,hand):
	var state=choose(g,i,a,motion)
	var hip=sample(state[0],state[1],dt)
	var body=a.body
	var origin=body.transform*Vector3(0,0.73,0)
	model.scale=body.scale
	sk.set_bone_pose_position(bones.Hips,origin/model.scale+Vector3(hip.x*0.42,0,0))
	var core=body.quaternion
	var pelvis=core.slerp(angles[bones.Hips],0.42)
	sk.set_bone_pose_rotation(bones.Hips,pelvis)
	var torso=pelvis*angles[bones.Spine]*angles[bones.Chest]
	var adjust=torso.inverse()*core
	var head=adjust*a.head.quaternion
	sk.set_bone_pose_rotation(bones.Head,head.slerp(angles[bones.Head],0.28))
	var contact=blocking or current in [13,14,15,25,27,28]
	for j in 2:
		var suffix="R" if j==0 else "L"
		var active_hand=ball and (current in [10,11,12,16,17] or g.hand_side==(1 if j==0 else -1) or current in [5,6])
		var mix=0.0 if contact or active_hand else (0.52 if motion.length()>0.4 or current!=18 else 0.12)
		var arm=bones["Arm"+suffix]
		var elbow=bones["Elbow"+suffix]
		sk.set_bone_pose_rotation(arm,(adjust*a.arms[j].quaternion).slerp(angles[arm],mix))
		sk.set_bone_pose_rotation(elbow,a.elbows[j].quaternion.slerp(angles[elbow],mix))
		sk.set_bone_pose_scale(arm,Vector3.ONE*(1.17 if blocking and g.Contest.hand_up(g,i) else 1.0))
		var thigh=bones["Thigh"+suffix]
		var shin=bones["Shin"+suffix]
		var foot=bones["Foot"+suffix]
		var weight=0.28 if air else 0.0
		sk.set_bone_pose_rotation(thigh,(pelvis.inverse()*core*a.legs[j].quaternion).slerp(angles[thigh],weight))
		sk.set_bone_pose_rotation(shin,a.knees[j].quaternion.slerp(angles[shin],weight))
		sk.set_bone_pose_rotation(foot,a.shoes[j].quaternion.slerp(angles[foot],weight))
		if not air and a.pose.was_grounded[j]: plant(a,j,thigh,shin,foot)
		if ball and g.phase==g.Phase.LIVE and g.charge<0 and g.wind<=0 and g.fake_time<=0 and g.rhythm.blend<=0:
			follow_ball(a,j,arm,elbow,suffix,ball_pos,cycle,hand)
	labels()
