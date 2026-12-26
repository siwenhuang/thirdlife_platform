extends RefCounted

# Per-player presentation only. Local +Z faces the play. All joints are
# solved in unscaled torso space, including on the five different builds.
var torso_angles=Vector3.ZERO
var hip_height=0.0
var prev_velocity=Vector2.ZERO
var previous_jump=false
var brake=0.0
var plant=Vector2.ZERO
var land=0.0
var initialized=false
var foot=[Vector3.ZERO,Vector3.ZERO]
var pinned=[false,false]
var arm_q=[Quaternion.IDENTITY,Quaternion.IDENTITY]
var elbow_q=[Quaternion.IDENTITY,Quaternion.IDENTITY]
var leg_q=[Quaternion.IDENTITY,Quaternion.IDENTITY]
var shin_q=[Quaternion.IDENTITY,Quaternion.IDENTITY]
var gait=0.0
var rate=0.0
var recoil=Vector2.ZERO
var impact=false
var was_hit=false
var rebound=Vector2.ZERO
var recoil_speed=Vector2.ZERO
var push_off=[Vector3.ZERO,Vector3.ZERO]
var previous_step=[0.0,0.0]
var turn_lift=[-1.0,-1.0]
var foot_yaw=[0.0,0.0]
var was_grounded=[false,false]
var did_brake=false
var settling=-1
var settle_time=0.0
var settle_start=Vector3.ZERO
var settle_yaw=0.0
var support=-1
var slide_sign=0.0
var catch_side=0.0
var fall=0.0
var slip=false

# Analytic two-link IK, with a pole to keep the knee forward or elbow out.
static func solve(upper,lower,end,pole,len_a,len_b):
	var q=links(end-upper.position,pole,len_a,len_b)
	upper.quaternion=q[0]
	lower.quaternion=q[1]

static func links(delta,pole,len_a,len_b):
	var axis=delta.normalized() if delta.length_squared()>0.00001 else Vector3.DOWN
	var length=clampf(delta.length(),absf(len_a-len_b)+0.003,len_a+len_b-0.0002)
	var along=(length*length+len_a*len_a-len_b*len_b)/(2.0*length)
	var bend=pole.slide(axis)
	if bend.length_squared()<0.00001: bend=axis.cross(Vector3.RIGHT if absf(axis.x)<0.8 else Vector3.UP)
	var joint=axis*along+bend.normalized()*sqrt(maxf(0,len_a*len_a-along*along))
	var q=Quaternion(Vector3.DOWN,joint.normalized())
	return [q,q.inverse()*Quaternion(Vector3.DOWN,(axis*length-joint).normalized())]

func prepare(a,p,motion,dt,reset):
	initialized=initialized and not reset
	var slow=prev_velocity.length()-motion.length()
	var reverse=prev_velocity.dot(motion)<0
	did_brake=initialized and brake<=0 and prev_velocity.length()>3.0 and (slow>1.72 or reverse) and p.jump<=0
	if did_brake:
		brake=0.16
		plant=prev_velocity.normalized()
	brake=maxf(0,brake-dt)
	if previous_jump and p.jump<=0 and initialized: land=0.165
	land=maxf(0,land-dt)
	previous_jump=p.jump>0
	prev_velocity=motion
	var was_falling=fall>0.001
	var loss=p.stumble and p.recover>0 and p.jump<=0
	var depth=smoothstep(0.0,0.14,p.recover)*smoothstep(0.0,0.078,0.28-p.recover) if loss else 0.0
	fall=move_toward(fall,depth,dt*16) if initialized and p.jump<=0 else depth
	slip=initialized and loss and fall>0.001 and not was_falling
	if loss:
		var across=Vector2(a.base.basis.x.x,a.base.basis.x.z)
		catch_side=signf(across.dot(p.overrun))
	impact=initialized and p.impact_left>0 and not was_hit
	was_hit=p.impact_left>0
	# A damped counter-motion after absorbing shoulder contact. This does
	# not add movement locks, even when we plant into the next drive.
	if impact:
		recoil_speed=(recoil_speed+p.impact*42.0).limit_length(42.0)
	if not initialized:
		rebound=Vector2.ZERO
		recoil_speed=Vector2.ZERO
		was_grounded=[false,false]
	else:
		var step=minf(dt,1.0/60)
		recoil_speed-=step*(rebound*548.0+recoil_speed*24.0)
		rebound+=step*recoil_speed
		if rebound.length_squared()<0.000004 and recoil_speed.length()<0.06:
			rebound=Vector2.ZERO
			recoil_speed=Vector2.ZERO
	recoil=rebound.limit_length(1.0)
	if not initialized:
		gait=0
		settling=-1
		support=-1
		brake=0
		land=0
		pinned=[false,false]
	rate=clampf(motion.length()/3.4,0,1)
	# A shuffle leads with the foot on the moving side. Keep the
	# opposite sole planted when switching directions under pressure.
	var local_speed=motion.dot(Vector2(a.base.basis.x.x,a.base.basis.x.z))
	var shuffling=a.stance>0.25 and absf(local_speed)>0.62 and p.jump<=0 and not loss
	var lead=signf(local_speed) if shuffling else 0.0
	if lead!=0 and slide_sign!=lead:
		gait=0.0 if lead>0 else PI
		for j in 2:
			push_off[j]=foot[j]
			turn_lift[j]=-1.0
	slide_sign=lead
	gait=fposmod(gait+minf(31.0,motion.length()*(5.7 if shuffling else 3.8))*dt,TAU)
	a.step=gait
	# Clear last frame's IK (the next pose starts from its own animation).
	for j in 2:
		a.legs[j].rotation=Vector3.ZERO
		a.knees[j].rotation=Vector3.ZERO
		a.arms[j].rotation=Vector3.ZERO
		a.elbows[j].rotation=Vector3.ZERO

func trunk(a,dt,air,dive):
	var right=Vector2(a.base.basis.x.x,a.base.basis.x.z)
	var forward=Vector2(a.base.basis.z.x,a.base.basis.z.z)
	var stop=sin(PI*brake/0.16)
	var absorb=sin(PI*land/0.165)
	var lean=recoil*0.34+plant*(stop*0.135)
	var target=a.body.rotation
	target.x+=lean.dot(forward)+0.20*absorb+0.25*fall
	target.z=lerpf(target.z,-1.04*catch_side,fall)
	target.z-=lean.dot(right)
	target.y+=0.23*recoil.dot(right)+0.09*sin(gait)*rate*(1.0-a.stance)
	var height=a.body.position.y-0.085*recoil.length()-0.105*absorb-0.074*stop
	if not air and not dive:
		height=clampf(height-0.036-0.048*rate,-0.29,-0.014)
		height=lerpf(height,-0.42,fall)
	var weight=1.0-exp(-dt*31.0) if initialized else 1.0
	torso_angles=torso_angles.lerp(target,weight)
	hip_height=lerpf(hip_height,height,1.0 if air else weight)
	a.body.rotation=torso_angles
	# Bend at the pelvis. Rotating about the court used to drag both feet.
	var pivot=Vector3.UP*0.73
	a.body.position=Vector3.UP*(hip_height+0.73*a.body.scale.y)-a.body.basis*pivot
	if not air and not dive:
		var shift=a.base.basis.inverse()*Vector3(recoil.x,0,recoil.y)
		a.body.position+=shift*0.084+Vector3.RIGHT*catch_side*fall*0.075
	a.head.rotation=Vector3(-torso_angles.x*0.66,-torso_angles.y*0.48,-torso_angles.z*0.53)

# Leave one sole fixed on a stop. The higher foot completes a short
# recovery step first, the pivot only follows if it is outside the stance.
func settle(j,home,yaw,dt):
	if support<0:
		support=0 if foot[0].y<=foot[1].y else 1
		if pinned[1] and not pinned[0]: support=1
	if settling<0 and j!=support:
		var gap=home.distance_to(foot[j])
		if gap>0.058 or absf(angle_difference(foot_yaw[j],yaw))>0.46 or foot[j].y>home.y+0.005:
			settling=j
			settle_time=0.0
			settle_start=foot[j]
			settle_yaw=foot_yaw[j]
		elif not pinned[support] or foot[support].y>home.y+0.005:
			support=j
	if settling==j:
		settle_time=minf(1,settle_time+dt/0.10)
		var t=smoothstep(0.12,0.88,settle_time)
		foot[j]=settle_start.lerp(home,t)
		foot[j].y+=0.060*sin(PI*settle_time)
		foot_yaw[j]=lerp_angle(settle_yaw,yaw,t)
		pinned[j]=false
		if settle_time>=1.0:
			pinned[j]=true
			settling=-1
			support=j
	else:
		foot[j].y=home.y
		pinned[j]=true
	push_off[j]=foot[j]

func legs(a,j,dt,grounded):
	var side=2*j-1
	var leg=a.legs[j]
	var shin=a.knees[j]
	var ankle=a.shoes[j]
	if grounded:
		var local=a.base.basis.inverse()*Vector3(prev_velocity.x,0,prev_velocity.y)
		var lateral=absf(local.normalized().x)
		var width=(0.19+0.118*a.stance+0.053*a.load)*a.body.scale.x
		# Gait advances in metres. Keep the shoe anchored in world space
		# throughout stance, then lift and pass the support foot.
		var stance=lerpf(0.37,0.355,lateral)+a.stance*0.083
		var stride=lerpf(0.215,0.175,a.stance)*smoothstep(0.0,1.8,prev_velocity.length())
		# Narrow builds have less lateral reach. Keep the inside foot
		# outside the centre line even at the instant of touchdown.
		stride*=lerpf(1.0,0.82,lateral)
		var u=fposmod(gait/TAU+0.5*j,1.0)
		var height=(0.0955 if a.rig else 0.107)*a.body.scale.y
		var center=Vector3(width*side,height,0.027*side)
		var home=a.base.transform*center
		var lead=local.normalized()*stride
		if slide_sign!=0:
			lead.x*=1.0 if side==slide_sign else 0.64
		if side*catch_side<0: lead.x+=side*fall*0.13
		lead.x=side*maxf(side*lead.x,0.087-width)
		var step_in=home+a.base.basis*lead
		var yaw=a.base.rotation.y
		if not was_grounded[j] or not initialized:
			foot[j]=home
			foot_yaw[j]=yaw
			push_off[j]=home
			pinned[j]=false
			support=-1
			settling=-1
		var moving=rate>0.1
		if moving:
			settling=-1
			support=-1
		# Pivot out of a planted stride by starting the recovery swing
		# early. Do not drag a planted ankle to follow the turning hip.
		if u<previous_step[j] or not moving or not initialized or not was_grounded[j]:
			turn_lift[j]=-1.0
		previous_step[j]=u
		if moving and pinned[j] and u<stance and (absf(angle_difference(foot_yaw[j],yaw))>0.52 or home.distance_to(foot[j])>0.29):
			turn_lift[j]=maxf(0.001,u-0.035)
		if not moving:
			settle(j,home,yaw,dt)
		elif u<stance and turn_lift[j]<0:
			if not pinned[j]:
				# Land close to the last airborne sample, not a fresh
				# stride ahead of the body after a sharp reversal.
				var end=foot[j].move_toward(step_in,0.11)
				var delta=a.base.basis.inverse()*(end-home)
				delta.y=0
				delta.x=side*maxf(side*delta.x,0.087-width)
				foot[j]=home+a.base.basis*delta.limit_length(0.24)
				foot_yaw[j]=yaw
			pinned[j]=true
			push_off[j]=foot[j]
		else:
			if pinned[j]: push_off[j]=foot[j]
			pinned[j]=false
			var swing=smoothstep(turn_lift[j] if turn_lift[j]>=0 else stance,1.0,u)
			var target=push_off[j].lerp(step_in,swing)
			# Lateral slides keep the passing ankle outside the knee.
			var offset=a.base.basis.inverse()*(target-home)
			offset.x=side*maxf(side*offset.x,0.108-width)
			target=home+a.base.basis*offset.limit_length(0.34)
			target.y=height+sin(PI*swing)*rate*lerpf(0.16,0.095,lateral)
			if turn_lift[j]>=0:
				var pivot_lift=smoothstep(0.0,0.12,u-turn_lift[j])*(1.0-smoothstep(0.5,0.88,u))
				target.y=maxf(target.y,height+0.115*pivot_lift)
			# Lift before moving the ankle horizontally. An early turn or
			# a late, stretched stride must not trace a line on the floor.
			var airborne=sin(PI*clampf((u-stance)/(1.0-stance),0,1))
			var clearance=lerpf(0.145,0.095,lateral)*maxf(0.52,rate)
			target.y=maxf(target.y,height+airborne*clearance)
			if slide_sign!=0:
				target.y=height+(target.y-height)*0.55
			if target.distance_to(foot[j])>0.04: target.y=maxf(target.y,height+0.034)
			foot[j]=foot[j].lerp(target,1.0-exp(-dt*68.0))
			foot[j].y=target.y
			foot_yaw[j]=lerp_angle(foot_yaw[j],yaw,minf(1.0,dt*26.0))
		var local_foot=a.body.transform.affine_inverse()*(a.base.transform.affine_inverse()*foot[j])
		solve(leg,shin,local_foot,Vector3(side*0.24,0,1),0.325,0.305)
	else:
		pinned[j]=false
		foot[j]=a.base.transform*(a.body.transform*(leg.transform*(shin.transform*ankle.position)))
	was_grounded[j]=grounded
	var follow=1.0 if not initialized or pinned[j] else 1.0-exp(-dt*(48.0 if grounded else 31.0))
	leg_q[j]=leg_q[j].slerp(leg.quaternion,follow).normalized()
	shin_q[j]=shin_q[j].slerp(shin.quaternion,follow).normalized()
	leg.quaternion=leg_q[j]
	shin.quaternion=shin_q[j]
	var level=(a.body.quaternion*leg.quaternion*shin.quaternion).inverse()
	ankle.quaternion=ankle.quaternion.slerp(level if grounded else Quaternion.IDENTITY,follow).normalized()

func arms(a,j,dt,g,i,ball,hand,handling,gather,blocking):
	var arm=a.arms[j]
	var elbow=a.elbows[j]
	var side=2*j-1
	var weight=0.0
	var palm=Vector3.ZERO
	var pole=Vector3(side*0.57,-1,-0.65)
	var shot=g.phase==g.Phase.SHOT and i==g.owner and g.shot_kind==g.Contest.Kind.JUMPER
	if handling or gather:
		var same=clampf(0.5-0.5*side*hand,0,1)
		var cradle=g.rhythm.blend if handling else g.Finish.lift(g)
		if g.wind>0: cradle=smoothstep(0.0,0.16,0.40-g.wind)
		if g.at_rim(): cradle=(1.0-smoothstep(0.10,0.30,g.charge))*smoothstep(0.0,0.09,g.charge)
		var active=smoothstep(0.10,0.73,same)
		weight=maxf(active,cradle) if handling or not g.at_rim() else maxf(cradle,same)
		palm=a.body.to_local(ball)
		var top=Vector3(side*0.038,0.215,-0.036)
		var guide=Vector3(side*0.195,-0.02,-0.073)
		var shooting=Vector3(side*0.046,-0.152,-0.119)
		var hold=guide.lerp(shooting,same) if gather else guide
		var turn=cradle if handling else maxf(cradle,smoothstep(0.0,0.10,g.charge))
		if g.fake_time>0: turn=cradle*smoothstep(0,0.08,g.Feet.COUNTER_WINDOW-g.fake_time)
		var contact=top.lerp(hold,turn)
		contact.z-=0.15*sin(PI*turn)
		palm+=contact.normalized()*0.221
		if handling:
			# Fingers follow the push, then wait above the free ball.
			palm.y=maxf(palm.y,0.68)
			pole.y=-0.12
	elif g.phase==g.Phase.PASS and (i==g.receiver or i==g.owner) and not blocking:
		var receiving=i==g.receiver
		var t=clampf(g.elapsed/g.duration,0,1)
		weight=smoothstep(0.38,0.88,t) if receiving else 1.0-smoothstep(0.12,0.78,t)
		palm=a.body.to_local(ball)+Vector3(side*0.19,-0.02,-0.09)
	elif shot and g.elapsed<0.39:
		# Hold the shooting wrist up. The guide arm drops first.
		var strong=side*g.hand_side<0
		var follow=1.0-smoothstep(0.07,0.39 if strong else 0.22,g.elapsed)
		arm.rotation.x=lerpf(-0.47,-2.79 if strong else -2.42,follow)
		arm.rotation.z=side*(0.38-0.62*follow)
		elbow.rotation.x=-0.26+follow*0.18
	if weight>0 and not blocking:
		var upper=arm.quaternion
		var lower=elbow.quaternion
		solve(arm,elbow,palm,pole,0.28,0.299)
		arm.quaternion=upper.slerp(arm.quaternion,weight).normalized()
		elbow.quaternion=lower.slerp(elbow.quaternion,weight).normalized()
	var blend=1.0 if blocking or not initialized else 1.0-exp(-dt*lerpf(29,82,weight))
	arm_q[j]=arm_q[j].slerp(arm.quaternion,blend).normalized()
	elbow_q[j]=elbow_q[j].slerp(elbow.quaternion,blend).normalized()
	arm.quaternion=arm_q[j]
	elbow.quaternion=elbow_q[j]
