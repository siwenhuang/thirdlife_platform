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
var predict=Vector2.ZERO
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
	predict=Vector2.ZERO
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
			if not Wire.apply(game,data[5],data[6]):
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
			if not Wire.apply(game,data[2],data[3]): return
			game.wind=data[4] if data.size()>4 else 0.0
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

func render(arena,dt,direction):
	var p=game.actors[seat]
	var offset=Vector2.ZERO
	if not blocked and game.phase==Game.Phase.LIVE and p.dash<=0 and p.jump<=0 and p.freeze<=0 and not p.guard and (game.owner!=seat or game.charge<0):
		offset=direction*p.speed()*minf(0.105,rtt*0.001)
	predict=predict.lerp(offset,clampf(dt*24,0,1))
	# Split each two-tick network update over two draws. Never change physics coordinates.
	var fresh=visual_tick!=game.tick
	var continuous=visual_tick>=0 and game.tick-visual_tick<=4 and game.phase!=Game.Phase.RESET
	for i in 6:
		var target=game.actors[i].pos
		if visual.size()<=i: visual.append(target)
		if fresh and continuous and visual[i].distance_squared_to(target)<0.36:
			visual[i]=visual[i].lerp(target,0.5)
		else: visual[i]=target
	visual_tick=game.tick
	var positions=visual.duplicate()
	positions[seat]=(positions[seat]+predict).clamp(Vector2(-7.13,0.45),Vector2(7.13,10.54))
	arena.sync(game,dt,positions)
