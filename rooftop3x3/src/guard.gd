extends RefCounted
# 30 action slots plus three overrides per position. Frame time comes from the match, never the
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
const CODES=["PG","SG","SF","PF","C"]
const SPECIALS=[[5,6,2],[11,10,12],[13,9,14],[15,19,26],[27,20,25]]
var role=0
var face_phase=0.0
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
var previous_hip=Vector3.ZERO
var sampled_hip=Vector3.ZERO
var blend_rate=16.0
var sink=0.0

func _init(arena,parent,number,red=false,look="142440",kit=[],position_id=0):
	role=position_id
	face_phase=fposmod(number*0.387+role*0.57+(1.3 if red else 0.0),4.17)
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
	for slot in IDS.size():
		var name=IDS[slot]
		if slot in SPECIALS[role]: name=CODES[role]+"_"+name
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

# Clock is supplied by the court or the preview, so pausing, stepping and
# rewinding a clip also pause, step and rewind the player's expression.
func expression(clock):
	var t=progress
	var hit=current==29
	var effort=current in [3,4,5,6,9,13,14,15,23,24,25,27,28,29]
	var up=current in [10,11,12,13,14,15,25,27]
	var idle=current in [0,1,19,20,26]
	var pulse=sin(PI*t) if not idle else 0.0
	var strain=pulse if effort else 0.0
	var focus=0.44 if current in [19,20,21,22,26] else (0.0 if idle else 0.5+0.5*strain)
	var blink=0.0
	if idle:
		var phase=fposmod(clock+face_phase,4.17)
		blink=1.0-smoothstep(0.016,0.093,absf(phase-2.0))
	if hit: blink=1.0-smoothstep(0.05,0.21,absf(t-0.27))
	var open=lerpf(1.0-0.18*focus-0.13*strain,0.075,blink)
	var glance=0.006*sin(clock*2.05+face_phase) if idle else 0.0
	if current in [3,4,5,6,21,22]:
		glance=(-1 if current in [3,5,21] else 1)*0.011*pulse
	for j in 2:
		var suffix="R" if j==0 else "L"
		var side=2*j-1
		var eye=bones["Eye"+suffix]
		var gaze=bones["Gaze"+suffix]
		var brow=bones["Brow"+suffix]
		sk.set_bone_pose_scale(eye,Vector3(1,open,1))
		sk.set_bone_pose_position(gaze,sk.get_bone_rest(gaze).origin+Vector3(glance,0.005 if up else 0.0,-0.043*blink))
		sk.set_bone_pose_position(brow,sk.get_bone_rest(brow).origin+Vector3(0,0.004-0.013*focus-0.006*blink,0.004))
		sk.set_bone_pose_rotation(brow,Quaternion(Vector3.BACK,side*(-0.13+focus*0.22)))
	var jaw=0.19+0.70*strain+0.12*pulse
	if idle: jaw+=0.055*(1.0+sin(clock*3.2))
	sk.set_bone_pose_scale(bones.Mouth,Vector3(1.0-0.17*strain,jaw,1))

func sample(index,t,dt,clock=0.0):
	if current!=index:
		transition=1.0 if current<0 or dt>0.12 else 0.0
		previous=angles.duplicate()
		previous_hip=sampled_hip
		# A cut must read before the seven-tick hand transfer ends.
		# Recovery blends are longer than attack starts.
		blend_rate=24.0 if index in [3,4,5,6,7,8,10,12,21,22,24] else 15.0
		current=index
	transition=minf(1,transition+dt*blend_rate)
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
	# Off-hand posture and shoulder rhythm also distinguish positions at rest.
	if index in [0,1]:
		var sign_dir=1.0 if index==0 else -1.0
		var free_arm=bones.ArmL if index==0 else bones.ArmR
		var wave=sin(TAU*progress)
		var tilt=[0.115,-0.06,0.025,0.07,-0.095][role]
		var shield=[0.19,-0.12,0.05,0.28,-0.24][role]
		angles[bones.Spine]*=Quaternion(Vector3.RIGHT,tilt+wave*0.022)
		angles[free_arm]*=Quaternion(Vector3.BACK,sign_dir*(shield+0.055*wave))
	var weight=smoothstep(0.0,1.0,transition)
	sampled_hip=previous_hip.lerp(hip,weight) if weight<1 else hip
	hip=sampled_hip
	for j in angles.size():
		if transition<1: angles[j]=previous[j].slerp(angles[j],weight).normalized()
		sk.set_bone_pose_rotation(j,angles[j])
	sk.set_bone_pose_position(bones.Hips,hip)
	expression(clock)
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
		if g.shot_kind==g.Contest.Kind.SLAM: return [15,0.50+t*1.24]
		if g.shot_kind==g.Contest.Kind.REVERSE: return [14,0.85+t*0.62]
		if g.shot_kind==g.Contest.Kind.LAYUP: return [13,0.55+t]
		if t<0.50: return [11,t/0.50]
	if owns and g.phase==g.Phase.LIVE:
		if g.at_rim():
			if g.shot_kind==g.Contest.Kind.REVERSE: return [14,g.gather_frame()/46.0]
			return [15 if g.power_takeoff else 13,g.gather_frame()/(44.0 if g.power_takeoff else 40.0)]
		if g.fake_time>0 and p.dash<=0: return [12,1-g.fake_time/g.Feet.COUNTER_WINDOW]
		if p.stepback and g.stop_window>0.18 and g.charge<0: return [8,(0.39-g.stop_window)/0.21]
		if g.charge>=0 or g.wind>0: return [10,g.charge/0.32 if g.charge>=0 else (0.46-g.wind)/0.46]
		if g.rhythm.blend>0 and p.dash<=0: return [17,1-g.rhythm.blend*0.37]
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
# Keep the hip within the two-link reach of the planted ankle.
# Lower immediately under load, release the bend over the following steps.
func fit_stance(a,pelvis,root,dt,air):
	var depth=0.0
	if not air:
		for j in 2:
			if not a.pose.pinned[j]: continue
			var thigh=bones.ThighR if j==0 else bones.ThighL
			var delta=root+pelvis*sk.get_bone_rest(thigh).origin-sk.to_local(a.pose.foot[j])
			var reach=sqrt(maxf(0,0.627*0.627-delta.x*delta.x-delta.z*delta.z))
			depth=maxf(depth,delta.y-reach)
	sink=0.0 if air or not a.pose.initialized else maxf(minf(0.115,depth),sink-dt*1.4)
	return root-Vector3.UP*sink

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

# Brace on the chasing side and spread the free arm for balance.
# Solve after the jersey scale and final torso tilt have been applied.
func brace(a,j,arm,elbow,suffix):
	var weight=a.pose.fall
	var side=2*j-1
	if side*a.pose.catch_side<=0:
		var spread=Quaternion(Vector3.BACK,side*1.63)
		sk.set_bone_pose_rotation(arm,sk.get_bone_pose_rotation(arm).slerp(spread,weight))
		return
	var chest=sk.get_bone_global_pose(bones.Chest)
	var origin=chest*sk.get_bone_rest(arm).origin
	var wrist=Vector3(origin.x+side*0.07,0.092/model.scale.y,origin.z+0.075)
	var q=Pose.links(wrist-origin,Vector3(side*0.48,0,-1),0.28,0.24)
	var upper=chest.basis.get_rotation_quaternion().inverse()*q[0]
	sk.set_bone_pose_rotation(arm,sk.get_bone_pose_rotation(arm).slerp(upper,weight))
	sk.set_bone_pose_rotation(elbow,sk.get_bone_pose_rotation(elbow).slerp(q[1],weight))
	var hand=bones["Hand"+suffix]
	var flat=(q[0]*q[1]).inverse()*Quaternion(Vector3.RIGHT,-1.18)
	sk.set_bone_pose_rotation(hand,angles[hand].slerp(flat,weight))

func match_pose(g,i,a,motion,dt,air,blocking,ball,ball_pos,cycle,hand):
	var state=choose(g,i,a,motion)
	var hip=sample(state[0],state[1],dt,g.age)
	var body=a.body
	var origin=body.transform*Vector3(0,0.73,0)
	model.scale=body.scale
	var core=body.quaternion
	var pelvis=core.slerp(angles[bones.Hips],0.42)
	var root=origin/model.scale+Vector3(hip.x*0.42,0,0)
	sk.set_bone_pose_position(bones.Hips,fit_stance(a,pelvis,root,dt,air))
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
		if current==11 and role==1 and g.phase==g.Phase.SHOT:
			mix=0.78*smoothstep(0.0,0.12,progress)
		elif current in [19,20,26] and current in SPECIALS[role]:
			mix=0.8
		var arm=bones["Arm"+suffix]
		var elbow=bones["Elbow"+suffix]
		sk.set_bone_pose_rotation(arm,(adjust*a.arms[j].quaternion).slerp(angles[arm],mix))
		sk.set_bone_pose_rotation(elbow,a.elbows[j].quaternion.slerp(angles[elbow],mix))
		sk.set_bone_pose_scale(arm,Vector3.ONE*(1.17 if blocking and g.Contest.hand_up(g,i) else 1.0))
		if a.pose.fall>0.001 and not air and g.defending(i):
			brace(a,j,arm,elbow,suffix)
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

# Coordinates are in metres in the player's facing space. Both the lab
# and the match use the final, scaled armature (including the PF/C kits).
func finish_pose(power,f,hand,ball,hoop):
	var airborne=smoothstep(-13.0,-3.0,f)*(1.0-smoothstep(13,30 if power else 25,f))
	var grip=smoothstep(-22,-14,f)*(1.0-smoothstep(16 if power else 5,26 if power else 17,f))
	var swing=smoothstep(6,15,f)
	if power:
		# Square both shoulders so a bent or twisted source clip cannot
		# pull the far palm off the ball on the way up.
		var square=smoothstep(-14.0,-6.0,f)*(1.0-smoothstep(14,23,f))
		var chest_pitch=lerpf(0.03,0.19,swing)-0.09*smoothstep(11,15,f)
		for bone in [bones.Hips,bones.Spine,bones.Chest]:
			var upright=Quaternion(Vector3.RIGHT,chest_pitch if bone==bones.Hips else 0.0)
			sk.set_bone_pose_rotation(bone,sk.get_bone_pose_rotation(bone).slerp(upright,square))
		sk.set_bone_pose_rotation(bones.Head,sk.get_bone_pose_rotation(bones.Head).slerp(Quaternion(Vector3.RIGHT,-0.22),square))
	var hip=sk.get_bone_global_pose(bones.Hips).basis.get_rotation_quaternion()
	for j in 2:
		var suffix="R" if j==0 else "L"
		var side=2*j-1
		var strong=side*hand<0
		var thigh=bones["Thigh"+suffix]
		var shin=bones["Shin"+suffix]
		var foot=bones["Foot"+suffix]
		# The knee on the shooting side leads the layup. Both heels
		# tuck on a power jump, then swing forward under the rim.
		var knee=lerpf(-0.18,0.64,swing) if power else (1.29 if strong else -0.40)
		var bend=lerpf(1.18,0.80,swing) if power else (1.38 if strong else 0.84)
		var drive=Quaternion(Vector3.RIGHT,-knee)*Quaternion(Vector3.BACK,side*0.14)
		sk.set_bone_pose_rotation(thigh,sk.get_bone_pose_rotation(thigh).slerp(hip.inverse()*drive,airborne))
		sk.set_bone_pose_rotation(shin,sk.get_bone_pose_rotation(shin).slerp(Quaternion(Vector3.RIGHT,bend),airborne))
		sk.set_bone_pose_rotation(foot,sk.get_bone_pose_rotation(foot).slerp(Quaternion(Vector3.RIGHT,0.24),airborne))
		if grip<=0: continue
		var arm=bones["Arm"+suffix]
		var elbow=bones["Elbow"+suffix]
		var wrist=bones["Hand"+suffix]
		var chest=sk.get_bone_global_pose(bones.Chest)
		var shoulder=chest*sk.get_bone_rest(arm).origin
		var target=ball+Vector3(side*0.205,-0.056,-0.064)
		var pitch=-2.1
		if power:
			var press=smoothstep(8,14,f)
			target.y+=0.116*press
			# Fingers finish on the near edge as the ball clears the rim.
			target=target.lerp(hoop+Vector3(side*0.215,0.028,-0.266),smoothstep(12,16,f))
			pitch=lerpf(-2.98,-0.94,press)
		elif strong:
			var roll=smoothstep(-12,-2,f)
			target=target.lerp(ball+Vector3(side*0.016,-0.213,-0.034),roll)
			if f>0:
				var tip=smoothstep(0,5,f)
				target=Vector3(side*0.37,2.42+0.22*tip,0.27+0.10*tip)
			pitch=lerpf(-1.73,-2.82,smoothstep(-6,4,f))
		else:
			# Guide hand separates before release, opening to protect the ball.
			var shield=shoulder*model.scale+Vector3(side*0.40,-0.13,0.23)
			target=target.lerp(shield,smoothstep(-13,-3,f))
			pitch=-1.2
		var flat=Quaternion(Vector3.RIGHT,pitch)
		var delta=(target-model.position)/model.scale-shoulder-flat*Vector3(0,-0.056,0.008)
		var extension=lerpf(1.0,clampf(delta.length()/0.52,1.0,1.19),grip)
		sk.set_bone_pose_scale(arm,Vector3.ONE*extension)
		var q=Pose.links(delta/extension,Vector3(side*0.62,-0.8,-0.52),0.28,0.24)
		var upper=chest.basis.get_rotation_quaternion().inverse()*q[0]
		sk.set_bone_pose_rotation(arm,sk.get_bone_pose_rotation(arm).slerp(upper,grip))
		sk.set_bone_pose_rotation(elbow,sk.get_bone_pose_rotation(elbow).slerp(q[1],grip))
		sk.set_bone_pose_rotation(wrist,angles[wrist].slerp((q[0]*q[1]).inverse()*flat,grip))
