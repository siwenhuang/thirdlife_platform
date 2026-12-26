extends Node3D
# Presentation only: camera framing, impact and particles. Reads the match,
# never writes to it, so local games, LAN and public rooms share one feel.
const WIDE=22.5
const CLOSE=16.4
const SCREEN=Vector2(1280,720)
const BOARD_TOP=Vector3(0,4.2,0.97)
const BOARD_Y=95.0
# Half-width, as a share of the screen, between the stick and the buttons.
const SAFE=0.343
const SKY_SIZE=Vector2(1280,283)
const CAPACITY=96
var cam
var sky
var badges
var up
var origin
var horizon=0.0
var size=WIDE
var pan=0.0
var punch=0.0
var trauma=0.0
var hold=0
var clock=0.0
var bits=[]
var cloud
var rings=[]
var seen=-1
var phase=-1
var block=-1
var scores=[0,0]
var release=-1000
var dashes=[0.0,0.0,0.0,0.0,0.0,0.0]
var jumps=[0.0,0.0,0.0,0.0,0.0,0.0]
var slips=[false,false,false,false,false,false]
var loads=[0.0,0.0,0.0,0.0,0.0,0.0]
var pops={}
var flash=""
# Cosmetic randomness must not advance the match's seeded generator.
var rng=RandomNumberGenerator.new()

func setup(camera,backdrop):
	cam=camera
	sky=backdrop
	origin=cam.position
	up=cam.basis.y
	horizon=project_y(Vector3(0,0,-1),WIDE)
	cloud=MultiMeshInstance3D.new()
	var many=MultiMesh.new()
	many.transform_format=MultiMesh.TRANSFORM_3D
	many.use_colors=true
	var bead=SphereMesh.new()
	bead.radial_segments=8
	bead.rings=4
	many.mesh=bead
	many.instance_count=CAPACITY
	many.visible_instance_count=0
	cloud.multimesh=many
	cloud.custom_aabb=AABB(Vector3(-14,-1,-3),Vector3(28,12,20))
	cloud.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var look=StandardMaterial3D.new()
	look.shading_mode=BaseMaterial3D.SHADING_MODE_UNSHADED
	look.vertex_color_use_as_albedo=true
	look.vertex_color_is_srgb=true
	cloud.material_override=look
	add_child(cloud)
	for i in 3:
		var hoop=MeshInstance3D.new()
		var band=TorusMesh.new()
		band.inner_radius=0.90
		band.outer_radius=1.0
		band.rings=40
		band.ring_segments=5
		hoop.mesh=band
		var glow=StandardMaterial3D.new()
		glow.shading_mode=BaseMaterial3D.SHADING_MODE_UNSHADED
		glow.transparency=BaseMaterial3D.TRANSPARENCY_ALPHA
		hoop.material_override=glow
		hoop.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		hoop.visible=false
		add_child(hoop)
		rings.append({"node":hoop,"life":0.0,"span":1.0,"reach":1.0})

# --- Camera. The board stays pinned under the scoreboard; only width and
# horizontal position move, so stick directions never change meaning.
static func height(point,axis):
	return point.dot(axis)

func center_height(width):
	return height(BOARD_TOP,up)-(SCREEN.y*0.5-BOARD_Y)*width/SCREEN.x

func project_y(point,width):
	return SCREEN.y*0.5-(height(point,up)-center_height(width))*SCREEN.x/width

func frame(g):
	var want=[g.active,g.receiver if g.phase==g.Phase.PASS else g.owner]
	# The hoop is always part of the shot. "left/right" bound the ball and my
	# player, "west/east" everyone else.
	var left=0.0
	var right=0.0
	var west=0.0
	var east=0.0
	var need=CLOSE
	for i in 6:
		var p=g.actors[i]
		if not p.enabled: continue
		var key=i in want
		var low=height(BOARD_TOP,up)-height(Vector3(p.pos.x,0,p.pos.y),up)
		# The ball and my player clear the touch buttons. Others stay visible.
		need=maxf(need,low*SCREEN.x/((590.0 if key else 688.0)-BOARD_Y))
		west=minf(west,p.pos.x-0.4)
		east=maxf(east,p.pos.x+0.4)
		if key:
			left=minf(left,p.pos.x)
			right=maxf(right,p.pos.x)
	need=maxf(need,maxf((right-left)/(2.0*SAFE),maxf(east-left,right-west)/(0.5+SAFE)))
	need=minf(WIDE,need)
	var low_pan=maxf(right-SAFE*need,east-0.5*need)
	var high_pan=minf(left+SAFE*need,west+0.5*need)
	var middle=clampf((left+right)*0.5,-0.9,0.9)
	var limit=maxf(0.0,12.8-need*0.5)
	return Vector2(clampf(clampf(middle,minf(low_pan,high_pan),maxf(low_pan,high_pan)),-limit,limit),need)

func aim(g,dt,play):
	var goal=frame(g) if play else Vector2(0,WIDE)
	if dt>0.1:
		pan=goal.x
		size=goal.y
	else:
		pan=lerpf(pan,goal.x,1.0-exp(-dt*3.6))
		# Open up quickly, close in slowly, and ignore tiny changes.
		if goal.y>size: size=lerpf(size,goal.y,1.0-exp(-dt*5.0))
		elif goal.y<size-0.25: size=lerpf(size,goal.y,1.0-exp(-dt*1.9))

func place():
	var width=size*(1.0-0.085*punch)
	var force=trauma*trauma
	var shake=Vector2(sin(clock*71.0)+0.5*sin(clock*113.0),sin(clock*83.0+1.7)+0.5*sin(clock*127.0))*0.17*force
	var lift=center_height(width)-height(origin,up)
	cam.size=width
	cam.position=origin+Vector3.RIGHT*(pan+shake.x)+up*(lift+shake.y)
	# Paint the skyline against the rear edge of the roof.
	var line=project_y(Vector3(0,0,-1),width)+shake.y*SCREEN.x/width
	var zoom=maxf(WIDE/width,line/horizon)+0.012
	sky.size=SKY_SIZE*zoom
	sky.position=Vector2(SCREEN.x*0.5*(1.0-zoom)-clampf(pan*18.0,-SCREEN.x*0.5*(zoom-1.0),SCREEN.x*0.5*(zoom-1.0)),line-horizon*zoom)

# --- Impact
func hit(power,zoom=0.0,ticks=0):
	trauma=minf(1.0,maxf(trauma,power))
	punch=maxf(punch,zoom)
	hold=maxi(hold,ticks)

func buzz(ms):
	if DisplayServer.is_touchscreen_available(): Input.vibrate_handheld(ms)

func ring(at,tint,reach,span,upright=false):
	var pick=rings[0]
	for r in rings:
		if r.life<pick.life: pick=r
	pick.life=span
	pick.span=span
	pick.reach=reach
	pick.node.position=at
	pick.node.rotation.x=PI*0.3 if upright else 0.0
	pick.node.material_override.albedo_color=Color(tint)
	pick.node.visible=true

func bit(at,speed,span,wide,tint,fall=0.0):
	if bits.size()>=CAPACITY: bits.pop_front()
	bits.append([at,speed,span,span,wide,Color(tint),fall])

func dust(pos,away,count):
	for i in count:
		var spread=away.rotated(rng.randf_range(-0.8,0.8))*rng.randf_range(0.5,1.6)
		bit(Vector3(pos.x,0.07,pos.y),Vector3(spread.x,rng.randf_range(0.25,0.8),spread.y),rng.randf_range(0.20,0.34),rng.randf_range(0.12,0.21),"f7dcb4",0.4)

func sparks(at,tint,count,speed):
	for i in count:
		var way=Vector3(rng.randf_range(-1,1),rng.randf_range(-0.35,1),rng.randf_range(-1,1)).normalized()
		bit(at,way*rng.randf_range(0.45,1.0)*speed,rng.randf_range(0.24,0.46),rng.randf_range(0.08,0.17),tint,7.0)

func remember(g):
	seen=g.tick
	phase=g.phase
	block=g.block_by
	scores=g.scores.duplicate()
	release=g.release_tick
	flash=g.notice
	for i in 6:
		dashes[i]=g.actors[i].dash
		jumps[i]=g.actors[i].jump
		loads[i]=g.actors[i].contact_load
		slips[i]=g.actors[i].stumble

func clear():
	bits.clear()
	trauma=0.0
	punch=0.0
	hold=0
	for r in rings:
		r.life=0.0
		r.node.visible=false
	for id in pops: badges[id].scale=Vector2.ONE
	pops.clear()

func watch(g,ball):
	var mine=g.active
	for i in 6:
		var p=g.actors[i]
		if not p.enabled: continue
		if p.dash>dashes[i]+0.05:
			dust(p.pos,-p.velocity.normalized() if p.velocity.length()>0.5 else Vector2.DOWN,5)
		if jumps[i]>0 and p.jump<=0: dust(p.pos,Vector2.RIGHT.rotated(rng.randf()*TAU),4)
		if p.stumble and not slips[i]:
			dust(p.pos,p.overrun,6)
		if p.contact_load>=0.12 and loads[i]<0.12:
			sparks(Vector3(p.pos.x,1.1,p.pos.y),"fff1ce",5,2.2)
			if i==mine or g.owner==mine or g.actors[mine].impact_left>0:
				var strength=clampf(p.impact.length(),0,1)
				hit(0.13+0.27*strength,0.22*strength)
				if strength>0.72: buzz(19)
	if g.block_by>=0 and (block<0 or phase!=g.phase) and g.phase==g.Phase.BOARD and g.elapsed<0.12:
		var close=g.block_by==mine or g.owner==mine
		hit(0.72 if close else 0.5,0.55,5)
		sparks(ball,"fff391",12,4.6)
		ring(ball,"fff391",0.95,0.24,true)
		if close: buzz(45)
	if g.phase==g.Phase.SHOT and g.release_tick!=release:
		if g.owner==mine and g.notice.contains("完美出手"):
			ring(Vector3(g.release_pos.x,0.09,g.release_pos.y),"53f5df",1.25,0.34)
			sparks(ball,"53f5df",7,2.0)
			buzz(18)
		if g.dunk: hit(0.0,1.0)
	if g.phase==g.Phase.SHOT and g.elapsed>0.05:
		bit(ball,Vector3.ZERO,0.17,0.26,"ffb14d")
	for side in 2:
		if g.scores[side]<=scores[side]: continue
		var rim=Vector3(0,3.05,1.45)
		pop("home" if side==0 else "away",0.34)
		if g.dunk:
			hit(0.95,1.0,6)
			sparks(rim,"ffce45",18,5.6)
			ring(rim+Vector3.DOWN*0.05,"ffce45",1.7,0.34)
			dust(Vector2(0,1.9),Vector2.DOWN,7)
			if g.owner==mine: buzz(70)
		else:
			hit(0.18,0.25)
			sparks(rim+Vector3.DOWN*0.4,"fff9ed",8,2.6)
			if g.scores[side]-scores[side]==3: ring(rim,"53f5df" if side==0 else "ff7065",1.15,0.32)
	if phase==g.Phase.SHOT and g.phase==g.Phase.BOARD and g.block_by<0:
		hit(0.22)
	if g.notice!=flash and g.ttl>0: pop("flash",0.26)

func pop(id,amount):
	if badges!=null and badges.has(id): pops[id]=amount

func animate(dt):
	clock+=dt
	trauma=maxf(0.0,trauma-dt*2.3)
	punch=maxf(0.0,punch-dt*1.7)
	for i in range(bits.size()-1,-1,-1):
		var b=bits[i]
		b[2]-=dt
		if b[2]<=0:
			bits.remove_at(i)
			continue
		b[1].y-=b[6]*dt
		b[0]+=b[1]*dt
		b[0].y=maxf(0.05,b[0].y)
	var many=cloud.multimesh
	many.visible_instance_count=bits.size()
	for i in bits.size():
		var b=bits[i]
		many.set_instance_transform(i,Transform3D(Basis.from_scale(Vector3.ONE*b[4]*b[2]/b[3]),b[0]))
		many.set_instance_color(i,b[5])
	for r in rings:
		if r.life<=0: continue
		r.life-=dt
		r.node.visible=r.life>0
		var u=1.0-maxf(0.0,r.life)/r.span
		r.node.scale=Vector3.ONE*lerpf(0.3,r.reach,1.0-(1.0-u)*(1.0-u))
		r.node.material_override.albedo_color.a=1.0-u*u
	for id in pops.keys():
		pops[id]=maxf(0.0,pops[id]-dt*1.5)
		badges[id].pivot_offset=badges[id].size*0.5
		badges[id].scale=Vector2.ONE*(1.0+pops[id])
		if pops[id]<=0: pops.erase(id)
	place()

# True while a local match should pause on contact. Input is still accepted;
# the simulation tick is untouched, so every timing window keeps its length.
func holding(dt):
	if hold<=0: return false
	hold-=1
	animate(dt)
	return true

func update(g,dt,play,ball):
	var jumped=seen<0 or g.tick<seen or g.tick-seen>8 or dt>0.1 or not play
	if jumped: clear()
	elif g.tick!=seen: watch(g,ball)
	remember(g)
	aim(g,dt,play)
	animate(minf(dt,0.05))
