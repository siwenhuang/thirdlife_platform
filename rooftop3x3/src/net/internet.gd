extends "res://src/net/session.gd"
const Wire=preload("res://src/net/wire.gd")
const RETRY_LIMIT=45000
const CACHE="court.v4"
var ws
var url=""
var token=""
var entry=""
var ranked=false
var absent=[]
var outage=0
var retry_at=0
var tries=0
var heard=0
var rtt=0
var blocked=false
const Feet=preload("res://src/footwork.gd")
# Keep enough input to cross a missed 30 Hz snapshot at high latency.
# The displacement cap below remains independent of the history length.
const MAX_PREDICTION=12
var inputs=[]
var supports_timing=false
var shot_started=-1
var last_ack=0
var ack_ticks=0
var previous_serial=-1
var held_ticks=0
var predicted_at=-1
var predicted_pos=Vector2.ZERO
var motion=Game.Athlete.new(0,0)
# Render-only copy. Replay writes to motion and its own ball clock.
# Never lend an authoritative actor to the local animation controller.
var view
var preview_frame=-1
var preview_inside=false
var preview_escape=false
var preview_retreat=0
var button_edges=[]
var predicted_owner=-1
var visual_hand=1.0
var visual=[]
var visual_tick=-1
var grace={}
var grace_at=0
var tip=""
var tip_good=false
var tip_until=0

static func storage():
	if not OS.has_feature("web"): return null
	return JavaScriptBridge.get_interface("sessionStorage")

static func cached():
	var db=storage()
	if not db: return []
	var data=db.getItem(CACHE)
	if not data is String: return []
	var record=Wire.decode(data)
	if record.size()!=4 or record[0]!="seat" or not record[3] is int: return []
	if int(Time.get_unix_time_from_system())-record[3]>60: return []
	return record

func cache():
	var db=storage()
	if db and token!="":
		db.setItem(CACHE,JSON.stringify(["seat",room_code,token,int(Time.get_unix_time_from_system())]))

func open_public(code="",resume_token="",endpoint=""):
	room_code=code
	token=resume_token
	url=endpoint
	if url=="" and OS.has_feature("web"):
		var loc=JavaScriptBridge.get_interface("location")
		url=("wss://" if loc.protocol=="https:" else "ws://")+str(loc.host)+"/games/basketball/court"
	if url=="":
		close("請從試玩網站開啟公網對戰。")
		return
	state="connecting"
	connect_socket()

func connect_socket():
	ws=WebSocketPeer.new()
	ws.inbound_buffer_size=262144
	hello_sent=false
	heard=Time.get_ticks_msec()
	if ws.connect_to_url(url)!=OK: lost()

func lost():
	if ws: ws.close()
	ws=null
	var now=Time.get_ticks_msec()
	if not outage: outage=maxi(1,now)
	tries+=1
	retry_at=now+mini(3500,350*tries)
	blocked=true
	state="connecting"

func close(reason=""):
	if ws:
		if ws.get_ready_state()==WebSocketPeer.STATE_OPEN and reason=="":
			ws.send_text(JSON.stringify(["leave"]))
			ws.close(4000,"leave")
		else: ws.close()
		ws=null
	var db=storage()
	if db: db.removeItem(CACHE)
	super(reason)

func write(data):
	if ws and ws.get_ready_state()==WebSocketPeer.STATE_OPEN:
		ws.send_text(JSON.stringify(data))

func start():
	if hosting and not blocked and ready_count()==6: write(["start",epoch])
	return true

func start_with_bots():
	if hosting and not blocked and count()<6 and ready_count()==count(): write(["fill",epoch])

func remaining(id):
	return maxi(0,ceili((grace.get(str(id),2700)-(tick-grace_at))/60.0))

func create_game(opening):
	super(opening)
	view=null
	inputs.clear()
	button_edges.clear()
	predicted_owner=-1
	shot_started=-1
	last_ack=0
	previous_serial=-1
	ack_ticks=0
	predicted_at=-1
	visual.clear()
	visual_tick=-1
	tip_until=0

func return_lobby():
	if hosting and not blocked: write(["again",epoch])

func request(data,_fast=false):
	if blocked and data[0]!="loaded": return
	if data[0] in ["move","key"]:
		var v=data[-1]
		if data[0]=="key" and data[3] in ["pass","skill","dash","shot"] and button_edges.size()<8:
			button_edges.append([data[2],data[3],data[4],v])
		data[-1]=[v.x,v.y]
		data.append(maxi(0,game.tick))
		if data[0]=="key" and data[3]=="shot":
			if data[4]:
				shot_started=Time.get_ticks_msec() if game.owner==seat and game.phase==Game.Phase.LIVE else -1
			elif shot_started>=0:
				if supports_timing: data.append(clampi(Time.get_ticks_msec()-shot_started,0,1000))
				shot_started=-1
	write(data)

func receive_text(text):
	var data=Wire.decode(text)
	if not data: return
	match data[0]:
		"ping":
			rtt=data[2]
			if ws: ws.send_text("~"+data[1])
			cache()
		"reject": close(str(data[1]))
		"welcome":
			ranked=data.size()>4 and data[4]==true
			entry=""
			room_code=data[1]
			local_id=data[2]
			token=data[3]
			cache()
			hosting=local_id==1
			outage=0
			tries=0
			# The roster may arrive in the next browser frame.
			state="connecting"
			blocked=false
		"room":
			if not valid_members(data[2]): return
			members=data[2]
			seat=find_seat(local_id)
			note=data[3]
			absent=data[4]
			grace=data[6] if data.size()>6 else {}
			grace_at=tick
			blocked=not absent.is_empty()
			if data[5]=="lobby":
				state="lobby"
			epoch=data[1]
			revision+=1
		"restore":
			if not valid_members(data[2]): return
			epoch=data[1]
			members=data[2]
			seat=find_seat(local_id)
			create_game(data[7])
			game.tick=-1
			if not Wire.apply(game,data[5],data[6],data[9] if data.size()>9 else null):
				close("同步失敗，請重新連線。")
				return
			Game.Balance.apply(game,data[10] if data.size()>10 else [])
			if data.size()>11: game.chain.apply(game,data[11])
			game.rhythm.apply(game,data[12] if data.size()>12 else null)
			state=data[3]
			countdown=data[4]
			game.wind=data[8] if data.size()>8 else 0.0
		"block_tip":
			if state=="play" and data[1]==epoch:
				tip=data[2]
				tip_good=data[3]
				tip_until=tick+84

		"frame","finish":
			if data[1]!=epoch or state!="play": return
			if not Wire.apply(game,data[2],data[3],data[6] if data.size()>6 else null): return
			game.wind=data[4] if data.size()>4 else 0.0
			if data.size()>5 and data[5] is Array and data[5].size()==6:
				var ack=data[5][seat]
				if ack is Array and ack.size()==2 and ack[0] is int and ack[1] is int:
					supports_timing=true
					last_ack=ack[0]
					ack_ticks=clampi(ack[1],0,16)
			if data.size()>7: read_bursts(data[7])
			Game.Balance.apply(game,data[8] if data.size()>8 else [])
			if data.size()>9: game.chain.apply(game,data[9])
			game.rhythm.apply(game,data[10] if data.size()>10 else null)
			if data[0]=="finish":
				state="results"
				revision+=1
		"start","count","go": handle_server(data)

func poll():
	if state=="closed": return
	tick+=1
	var now=Time.get_ticks_msec()
	if outage and now-outage>RETRY_LIMIT:
		close("重連逾時，請重新加入。")
		return
	if not ws:
		if now>=retry_at: connect_socket()
		return
	ws.poll()
	if ws.get_ready_state() in [WebSocketPeer.STATE_CLOSING,WebSocketPeer.STATE_CLOSED] or now-heard>(6000 if hello_sent else 15000):
		lost()
		return
	if ws.get_ready_state()!=WebSocketPeer.STATE_OPEN: return
	if not hello_sent:
		hello_sent=true
		if entry!="": write(["queue",Wire.VERSION,room_code,entry])
		else: write(["enter",Wire.VERSION,room_code,token if token!="" else local_card()])
	if state=="countdown" and not blocked: countdown=maxi(0,countdown-1)
	for i in mini(ws.get_available_packet_count(),128):
		var packet=ws.get_packet()
		heard=now
		receive_text(packet.get_string_from_utf8())
		if not ws: return

func read_bursts(drives):
	if not drives is Array or drives.size()>6: return
	for info in drives:
		if not info is Array or info.size()!=8: continue
		if not info[0] is int or info[0]<0 or info[0]>=6: continue
		if not info[1] is int or not info[2] is int or not info[3] is int or not info[4] is int: continue
		if not info[5] is bool or not info[6] is bool or not info[7] is bool: continue
		var p=game.actors[info[0]]
		if p.dash<=0: continue
		p.burst=Vector2(info[1],info[2]).normalized()
		p.cut_time=info[3]/60.0
		p.last_cut=info[4]/60.0
		p.cut_used=info[5]
		p.directed=info[6]
		p.stepback=info[7]

func start_view(p):
	if view==null or view.actors[seat]!=motion:
		view=Game.new(profile,1)
		view.actors[seat]=motion
	view.active=seat
	view.online=true
	view.roster=game.roster
	view.tick=game.tick
	view.age=game.age
	view.phase=game.phase
	view.team=game.team
	view.owner=game.owner
	view.receiver=game.receiver
	view.charge=game.charge
	view.fake_time=game.fake_time
	view.wind=game.wind
	view.origin=game.origin
	view.stop_window=game.stop_window
	view.hand_side=game.hand_side
	view.shot_kind=game.shot_kind
	view.power_takeoff=game.power_takeoff
	view.rhythm.phase=game.rhythm.phase
	view.rhythm.pace=game.rhythm.pace
	view.rhythm.pickup=game.rhythm.pickup
	view.rhythm.blend=game.rhythm.blend
	if seat!=game.owner: view.actors[game.owner].pos=game.actors[game.owner].pos
	motion.jump=p.jump
	motion.impact=p.impact
	motion.impact_left=p.impact_left
	motion.box=p.box
	motion.landing_lock=p.landing_lock
	motion.enabled=p.enabled
	motion.rebounding=p.rebounding
	motion.block_tick=p.block_tick

func begin_fake():
	view.origin=view.ball_position()-view.ball_at(motion.pos,0)
	view.fake_time=Feet.COUNTER_WINDOW
	view.charge=-1.0
	preview_frame=-1
	preview_retreat=0
	motion.dash=0
	motion.stepback=false
	preview_escape=game.chain.counter_ready

func replay_edge(edge,defense,ball,target):
	var key=edge[1]
	if edge[0]<=last_ack: return
	if key=="pass" and defense:
		motion.guard=edge[2]
		return
	if key=="shot":
		if not ball: return
		if edge[2] and preview_frame<0:
			preview_frame=0
			preview_inside=game.chain.in_range(game,motion)
			view.origin=view.ball_position()-view.ball_at(motion.pos,0)
			view.charge=0.0
			view.fake_time=0.0
			view.shot_kind=Game.Contest.Kind.LAYUP if preview_inside else Game.Contest.Kind.JUMPER
			view.power_takeoff=preview_inside and motion.role>=3 and motion.pos.distance_to(Game.RIM)<(2.24 if game.chain.running_in(game,motion) else 1.82)
			if preview_inside and absf(motion.pos.x)>0.22: view.hand_side=signf(motion.pos.x)
			if not motion.stepback: motion.dash=0
			preview_retreat=0
		elif not edge[2] and preview_frame>=0 and preview_frame<Game.TAKEOFF:
			begin_fake()
		return
	if not edge[2]: return
	if preview_frame>=0:
		if key!="dash" or preview_inside or preview_frame>=Game.TAKEOFF or (motion.rest>0 and not game.chain.counter_ready): return
		begin_fake()
	if key=="dash" and defense:
		if motion.hand<=0 and game.phase==Game.Phase.LIVE:
			motion.hand=Feet.SWIPE
			motion.velocity=motion.velocity.limit_length(game.actors[seat].speed()*0.28)
			motion.dash=0.0
		return
	if key=="dash" and ball and (motion.dash>0 or preview_retreat>0) and not motion.stepback and game.actors[seat].contact_load<=0:
		Feet.retreat(motion,Game.RIM)
		view.stop_window=0.39
		return
	if key=="skill" and not defense:
		if not ball or game.signature(seat)!=0 or game.actors[seat].cd>0: return
		Feet.start_burst(motion,edge[3],Game.RIM-motion.pos,0.37)
		motion.rest=0.45
	elif (motion.rest<=0 or (ball and preview_escape)) and (key=="dash" or defense):
		preview_escape=false
		Feet.start_burst(motion,edge[3],target-motion.pos,Feet.DRIVE)
		motion.rest=0.9
		if ball and view.fake_time>0: motion.dash+=0.047
	else: return
	if ball:
		view.stop_window=0
		view.handle_ball(motion,motion.burst)

# Re-simulate only directions that the server has not processed. This is
# presentation state. Contact, shot timing and possession use server positions.
func local_position(direction,dt):
	var p=game.actors[seat]
	visual_hand=game.dribble_hand()
	if predicted_owner!=game.owner or (predicted_at>=0 and game.tick<predicted_at):
		inputs.clear()
		if predicted_owner>=0: button_edges.clear()
		predicted_owner=game.owner
		predicted_at=-1
	var shooting=game.owner==seat and game.phase==Game.Phase.LIVE and game.charge>=0 and not game.at_rim()
	if blocked or game.screening(seat) or game.phase in [Game.Phase.RESET,Game.Phase.FINAL] or (p.jump>0 and not shooting) or p.freeze>0:
		inputs.clear()
		button_edges.clear()
		predicted_at=-1
		return p.pos
	if predicted_at!=game.tick:
		while inputs.size()>0:
			var seq=inputs[0][0]
			if seq>last_ack: break
			if seq==last_ack and inputs[0][2]>=ack_ticks: break
			inputs.pop_front()
	# Keep a bounded scrollback even when a tab stalls or loses connectivity.
	held_ticks=held_ticks+1 if serial==previous_serial else 0
	previous_serial=serial
	inputs.append([serial,direction,held_ticks,button_edges])
	button_edges=[]
	if inputs.size()>MAX_PREDICTION: inputs.pop_front()
	var speed=p.speed()
	var active=game.phase in [Game.Phase.LIVE,Game.Phase.PASS]
	var defense=game.defending(seat) and active
	var ball=game.owner==seat and game.phase==Game.Phase.LIVE
	var focus=game.defense_target(seat) if defense else Game.RIM
	preview_frame=game.gather_frame() if ball and game.charge>=0 else -1
	preview_inside=ball and game.at_rim()
	preview_escape=ball and game.chain.can_escape(game)
	preview_retreat=Game.Finish.RETREAT_WINDOW if ball and game.chain.can_retreat(game,p) else 0
	start_view(p)
	motion.recover=p.recover
	motion.stumble=p.stumble
	motion.role=p.role
	motion.stats=p.stats
	motion.overrun=p.overrun
	motion.pos=p.pos
	motion.velocity=p.velocity
	motion.burst=p.burst if not p.burst.is_zero_approx() else p.velocity.normalized()
	motion.cut_used=p.cut_used
	motion.cut_time=p.cut_time
	motion.last_cut=p.last_cut
	motion.directed=p.directed
	motion.stepback=p.stepback
	motion.rest=p.rest
	motion.hand=p.hand
	motion.guard=p.guard
	motion.dash=p.dash
	motion.lean=p.lean
	var had_drive=p.dash>0
	const STEP=1.0/60.0
	for row in inputs:
		if active:
			for edge in row[3]: replay_edge(edge,defense,ball,focus)
		motion.entry_velocity=motion.velocity
		motion.dash=maxf(0,motion.dash-STEP)
		motion.hand=maxf(0,motion.hand-STEP)
		motion.lean=maxf(0,motion.lean-STEP)
		motion.rest=maxf(0,motion.rest-STEP)
		preview_retreat=maxi(0,preview_retreat-1)
		view.stop_window=maxf(0,view.stop_window-STEP)
		if view.stop_window<=0 and motion.dash<=0: motion.stepback=false
		view.fake_time=maxf(0,view.fake_time-STEP*(2 if motion.dash>0 else 1))
		if preview_frame>=0:
			preview_frame+=1
			# Animate the rise up to the apex. A shot never leaves the
			# player's hands without the server's release and trajectory.
			var limit=Game.TAKEOFF-1 if preview_inside else roundi(Game.PURE*60)
			view.charge=maxf(game.charge,minf(preview_frame,limit)*STEP)
			if not preview_inside and preview_frame>=Game.TAKEOFF:
				motion.jump=0.64-(view.charge-Game.FAKE)
				motion.dash=0
			if motion.stepback and motion.dash>0 and preview_frame<Game.TAKEOFF:
				had_drive=true
				motion.velocity=Feet.burst_velocity(motion,speed,false)
			elif preview_frame<Game.TAKEOFF:
				motion.velocity=Game.Finish.plant(motion.velocity,preview_frame,preview_inside,motion.pos.direction_to(Game.RIM))
				if preview_inside: motion.velocity=motion.velocity.limit_length(maxf(0,motion.pos.distance_to(Game.RIM)-1.05)/STEP)
			else:
				motion.velocity=Vector2.ZERO
			motion.pos+=motion.velocity*STEP
			continue
		if game.phase==Game.Phase.BOARD and game.block_by>=0 and motion.dash>0:
			motion.velocity=(game.landing-motion.pos).limit_length(9.8*STEP)/STEP
			motion.pos+=motion.velocity*STEP
			continue
		if motion.dash>0:
			had_drive=true
			if not motion.stepback: preview_retreat=Game.Finish.RETREAT_WINDOW
			if Feet.steer(motion,row[1],ball,defense,focus,STEP):
				view.change_hand(-view.hand_side,true)
			if motion.dash<=0: motion.velocity=motion.velocity.limit_length(speed)
		if motion.dash>0:
			motion.velocity=Feet.burst_velocity(motion,speed,defense)
		else:
			motion.velocity=Feet.ground(motion.velocity,row[1],speed,motion.pos,defense and motion.guard,focus,motion.hand,STEP)
		if ball and motion.dash<=0 and view.fake_time<=0: view.handle_ball(motion,row[1])
		if ball: view.rhythm.advance(view,STEP)
		if motion.recover>0:
			motion.velocity=Game.Balance.recover_step(motion,motion.velocity,motion.guard,STEP)
		motion.pos+=motion.velocity*STEP
	if ball: visual_hand=view.dribble_hand()
	var target=motion.pos
	if predicted_at>=0 and predicted_pos.distance_squared_to(target)<0.64:
		var path=predicted_pos+motion.velocity*dt
		target=path.lerp(target,clampf(18*dt,0,1))
	var displacement=(target-p.pos).limit_length(1.55 if had_drive else 0.66)
	for j in 6:
		if j==seat or not game.actors[j].enabled: continue
		var delta=p.pos-game.actors[j].pos
		if (delta+displacement).length_squared()<Feet.BODY_RADIUS*Feet.BODY_RADIUS and delta.dot(displacement)<0:
			var normal=delta.normalized()
			var available=maxf(0.0,delta.length()-Feet.BODY_RADIUS)
			displacement-=normal*minf(0.0,displacement.dot(normal)+available)
	predicted_at=game.tick
	predicted_pos=(p.pos+displacement).clamp(Vector2(-7.13,0.45),Vector2(7.13,10.54))
	return predicted_pos

func render(arena,dt,direction):
	var fresh=visual_tick!=game.tick
	var continuous=visual_tick>=0 and game.tick-visual_tick<=4 and game.phase!=Game.Phase.RESET
	for i in 6:
		var target=game.actors[i].pos
		if visual.size()<=i: visual.append(target)
		if fresh and continuous and visual[i].distance_squared_to(target)<0.36:
			visual[i]=visual[i].lerp(target,0.5)
		else: visual[i]=target
	visual_tick=game.tick
	visual[seat]=local_position(direction,dt)
	var live=predicted_at>=0 and game.phase==Game.Phase.LIVE and game.wind<=0
	if live: motion.pos=predicted_pos
	arena.sync(game,dt,visual,visual_hand,view if live else null)
