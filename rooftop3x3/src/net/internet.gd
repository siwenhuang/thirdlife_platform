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
const MAX_PREDICTION=9
var inputs=[]
var supports_timing=false
var shot_started=-1
var last_ack=0
var ack_ticks=0
var previous_serial=-1
var held_ticks=0
var predicted_at=-1
var predicted_pos=Vector2.ZERO
var predicted_velocity=Vector2.ZERO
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
	inputs.clear()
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

# Re-simulate only directions that the server has not processed. This is
# presentation state. Contact, shot timing and possession use server positions.
func local_position(direction,dt):
	var p=game.actors[seat]
	if blocked or game.screening(seat) or game.phase in [Game.Phase.RESET,Game.Phase.FINAL] or p.dash>0 or p.jump>0 or p.freeze>0 or (game.owner==seat and game.charge>=0):
		inputs.clear()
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
	inputs.append([serial,direction,held_ticks])
	if inputs.size()>MAX_PREDICTION: inputs.pop_front()
	var speed=p.speed()*(0.82 if p.guard and game.defending(seat) else 1.0)
	var target=p.pos
	var velocity=p.velocity
	for row in inputs:
		velocity=Feet.respond(velocity,row[1]*speed,speed,1.0/60.0)
		target+=velocity/60.0
	if predicted_at>=0 and predicted_pos.distance_squared_to(target)<0.64:
		var next=Feet.respond(predicted_velocity,direction*speed,speed,dt)
		var path=predicted_pos+next*dt
		target=path.lerp(target,clampf(18*dt,0,1))
		velocity=next
	var displacement=(target-p.pos).limit_length(0.66)
	for j in 6:
		if j==seat or not game.actors[j].enabled: continue
		var delta=p.pos-game.actors[j].pos
		if (delta+displacement).length_squared()<Feet.BODY_RADIUS*Feet.BODY_RADIUS and delta.dot(displacement)<0:
			displacement=displacement.slide(delta.normalized())
	predicted_at=game.tick
	predicted_velocity=velocity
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
	arena.sync(game,dt,visual)
