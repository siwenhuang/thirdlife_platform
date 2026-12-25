extends RefCounted
# One peer owns one seat, including the host. Clients never submit player indices
# with gameplay commands. Only the host runs Game.step or changes the roster.
const Growth=preload("res://src/growth.gd")
const Game=preload("res://src/match.gd")
const Snapshot=preload("res://src/net/snapshot.gd")
const PORT=28731
const VERSION=7
const KEYS=["pass","dash","shot","skill"]
const ORDER=[0,3,1,4,2,5]
const EMPTY=[null,null,null,null,null,null]
var state="idle"
var hosting=false
var peer
var local_id=0
var seat=-1
var room_code=""
var address=""
var members=EMPTY.duplicate()
var profile
var game
var problem=""
var note=""
var revision=0
var epoch=0
var countdown=0
var next_opening=0
var wait_ticks=0
var serial=0
var last_move=Vector2.ZERO
var hello_sent=false
var pending={}
var loaded={}
var movement_ids={}
var action_ids={}
var held={}
var last_seen={}
var last_input={}
var last_packet=0
var tick=0
var stats_committed=false
var dirty=false
var ending=false

func _init(c):
	profile=c

func local_card():
	return [profile.nick,profile.number,profile.role,profile.hair,profile.skill,profile.mastery[profile.skill],profile.loadout()]

func valid_card(c):
	if not c is Array or c.size() not in [6,7] or not c[0] is String: return false
	if c[0].strip_edges().is_empty() or c[0].length()>8 or c[0]!=c[0].strip_escapes(): return false
	for n in range(1,6):
		if not c[n] is int or c[n]<0 or c[n]>[0,99,4,3,2,4][n]: return false
	return c[1]>0 and (c.size()==6 or Growth.valid(c[6],c[5]))

func find_seat(id):
	for i in 6:
		if members[i]!=null and members[i].id==id: return i
	return -1

func valid_members(rows):
	if not rows is Array or rows.size()!=6: return false
	var seen={}
	for row in rows:
		if row==null: continue
		if not row is Dictionary or not row.get("id") is int or not row.get("ready") is bool: return false
		if not row.get("swap") is int or row.swap < -1 or row.swap >= 6: return false
		if seen.has(row.id) or row.id<1: return false
		seen[row.id]=true
		if not valid_card([row.get("nick"),row.get("number"),row.get("role"),row.get("hair"),row.get("skill"),row.get("rank")]): return false
		if row.has("growth") and not Growth.valid(row.growth,row.rank): return false
	return seen.has(1) and seen.has(local_id)

func count():
	return 6-members.count(null)

func ready_count():
	var total=0
	for row in members:
		if row!=null and row.ready: total+=1
	return total

func close(reason=""):
	if peer:
		if peer.get_connection_status()!=MultiplayerPeer.CONNECTION_DISCONNECTED:
			peer.close()
		peer=null
	state="closed"
	problem=reason
	revision+=1

func open_host(code,port=PORT):
	if not valid_card(local_card()):
		close("請先設定有效的球員資料。")
		return ERR_INVALID_PARAMETER
	var link=ENetMultiplayerPeer.new()
	var err=link.create_server(port,8)
	if err!=OK:
		close("無法開房，請確認 UDP %d 可用且沒有其他房主佔用。"%port)
		return err
	attach(link,true,code)
	return OK

func open_client(ip,code,port=PORT):
	address=ip.strip_edges()
	if not address.is_valid_ip_address() or address.contains(":") or code.length()!=6 or not code.is_valid_int() or str(code.to_int())!=code or code.to_int()<100000:
		close("請填入房主的 IP 和六位數房號。")
		return ERR_INVALID_PARAMETER
	var link=ENetMultiplayerPeer.new()
	var err=link.create_client(address,port)
	if err!=OK:
		close("無法建立連線，請檢查網路設定。")
		return err
	attach(link,false,code)
	return OK

func attach(link,is_host,code):
	peer=link
	hosting=is_host
	room_code=code
	peer.peer_connected.connect(on_connected)
	peer.peer_disconnected.connect(on_lost)
	local_id=peer.get_unique_id()
	if hosting:
		state="lobby"
		register(1,local_card())
	else:
		state="connecting"
	revision+=1

func on_connected(id):
	if hosting and id!=1:
		pending[id]=tick
	# Clients send hello from poll() after ENet reports the connected state.

func hello():
	if hello_sent or state!="connecting": return
	hello_sent=true
	local_id=peer.get_unique_id()
	send(1,["hello",VERSION,room_code,local_card()])

func on_lost(id):
	if hosting:
		drop(id)
	elif id==1:
		ending=true

func register(id,card,fixed=-1):
	if not valid_card(card) or find_seat(id)>=0 or count()>=6: return
	for i in ORDER:
		if fixed>=0 and i!=fixed: continue
		if members[i]!=null: continue
		members[i]={"id":id,"nick":card[0].strip_edges(),"number":card[1],"role":card[2],"hair":card[3],"skill":card[4],"rank":card[5],"growth":card[6].duplicate(true) if card.size()==7 else [1,Growth.BASE,Growth.NONE],"ready":false,"swap":-1}
		break
	# Identical starting jerseys are common. Reserve a free number for this room only.
	renumber()
	pending.erase(id)
	last_seen[id]=tick
	seat=find_seat(1)
	note="點空位移動，或互點對方換位。六人準備後由房主開賽。"
	dirty=true

func renumber():
	for base in [0,3]:
		var used={}
		for j in range(base,base+3):
			if members[j]==null: continue
			var m=members[j]
			while used.has(m.number): m.number=m.number%99+1
			used[m.number]=true

func cancel_swap(slot):
	for row in members:
		if row!=null and row.swap==slot: row.swap=-1
	if members[slot]!=null: members[slot].swap=-1

func drop(id):
	pending.erase(id)
	last_seen.erase(id)
	var idx=find_seat(id)
	if idx<0 or id==1: return
	cancel_swap(idx)
	var nick=members[idx].nick
	members[idx]=null
	note=nick+" 已離開，等待其他人加入。"
	if state in ["loading","countdown","play"]:
		note=nick+" 斷線，本場中止，不計戰績。"
		epoch+=1
		game=null
		state="lobby"
		for row in members:
			if row!=null: row.ready=false
	elif state=="results":
		state="lobby"
		epoch+=1
		for row in members:
			if row!=null: row.ready=false
	dirty=true

func send(id,msg,fast=false):
	if not peer or peer.get_connection_status()!=MultiplayerPeer.CONNECTION_CONNECTED: return
	peer.transfer_mode=MultiplayerPeer.TRANSFER_MODE_UNRELIABLE_ORDERED if fast else MultiplayerPeer.TRANSFER_MODE_RELIABLE
	peer.set_target_peer(id)
	peer.put_packet(var_to_bytes(msg))

func broadcast(msg,fast=false):
	for row in members:
		if row!=null and row.id!=1: send(row.id,msg,fast)

func flush_lobby():
	if not dirty or not hosting: return
	dirty=false
	revision+=1
	broadcast(["lobby",epoch,members,note,state])

func ready_up():
	if state!="lobby" or seat<0: return
	request(["ready",epoch,not members[seat].ready])

func switch_to(slot):
	if state=="lobby": request(["seat",epoch,slot])

func request(data,fast=false):
	if hosting: handle_client(1,data)
	else: send(1,data,fast)

func start():
	if not hosting or state!="lobby" or ready_count()!=6: return false
	epoch+=1
	state="loading"
	dirty=false
	loaded={}
	wait_ticks=0
	broadcast(["start",epoch,members,next_opening])
	create_game(next_opening)
	next_opening=1-next_opening
	return true

func create_game(opening):
	game=Game.new(profile)
	game.configure(members,seat,opening)
	last_input.clear()
	held.clear()
	movement_ids.clear()
	action_ids.clear()
	serial=0
	last_move=Vector2.ZERO
	stats_committed=false
	revision+=1

func loaded_court():
	if state=="loading": request(["loaded",epoch])

func return_lobby():
	if not hosting or state!="results": return
	state="lobby"
	note="再戰一場，請重新準備。"
	for row in members:
		if row!=null: row.ready=false
	dirty=true

func press(key,down,direction):
	if state!="play" or key not in KEYS: return
	serial+=1
	request(["key",epoch,serial,key,down,direction.limit_length(1)])

func move(direction):
	if state!="play": return
	if direction.distance_squared_to(last_move)<0.0001 and tick%4!=0: return
	last_move=direction
	serial+=1
	request(["move",epoch,serial,direction.limit_length(1)],true)

func handle_client(id,data,hold_ms=-1):
	if data.is_empty() or not data[0] is String: return
	var idx=find_seat(id)
	if idx==-1:
		if not pending.has(id) or data[0]!="hello" or data.size()!=4: return
		var denial=""
		if data[1]!=VERSION: denial="遊戲版本不同，請使用同一版。"
		elif data[2]!=room_code: denial="房號錯誤，請向房主確認。"
		elif state!="lobby" or count()>=6: denial="房間已滿或比賽進行中。"
		elif not valid_card(data[3]): denial="球員資料不完整，請重新建立球員。"
		if denial!="":
			send(id,["reject",denial])
			pending[id]=tick-240
			return
		register(id,data[3])
		return
	last_seen[id]=tick
	if data.size()<2 or data[1]!=epoch: return
	match data[0]:
		"ready":
			if state=="lobby" and data.size()==3 and data[2] is bool:
				members[idx].ready=data[2]
				if data[2]: cancel_swap(idx)
				dirty=true
		"seat":
			if state!="lobby" or data.size()!=3 or not data[2] is int: return
			var dest=data[2]
			if dest<0 or dest>=6 or dest==idx: return
			dirty=true
			if members[dest]!=null and members[dest].swap!=idx:
				members[idx].swap=-1 if members[idx].swap==dest else dest
				members[idx].ready=false
				return
			cancel_swap(idx)
			cancel_swap(dest)
			var other=members[dest]
			members[dest]=members[idx]
			members[idx]=other
			members[dest].ready=false
			if other!=null: other.ready=false
			seat=find_seat(1)
			renumber()
			dirty=true
		"loaded":
			if state=="loading": loaded[id]=true
		"key","move":
			if state!="play": return
			var action=data[0]=="key"
			if data.size()!=(6 if action else 4): return
			if not data[2] is int or data[2]<1 or data[2]>2147483647: return
			var direction=data[-1]
			if not direction is Vector2 or not direction.is_finite() or direction.length_squared()>1.01: return
			if action:
				if data[2]<=action_ids.get(id,0) or data[3] not in KEYS or not data[4] is bool: return
				action_ids[id]=data[2]
				if not held.has(id): held[id]={}
				if held[id].get(data[3],false)==data[4]: return
				held[id][data[3]]=data[4]
			elif data[2]<=movement_ids.get(id,0): return
			var p=game.actors[idx]
			if data[2]>movement_ids.get(id,0):
				p.intent=direction.limit_length(1)
				movement_ids[id]=data[2]
			last_input[id]=tick
			if action:
				var latest=p.intent
				p.intent=direction.limit_length(1)
				# Correct at most two simulation frames, after validating sequence,
				# release edge and possession. Never change a fake into a jump.
				if hold_ms>=0 and not game.at_rim() and idx==game.owner and game.phase==Game.Phase.LIVE and game.charge>=Game.FAKE and hold_ms>=150:
					var tolerance=2.0/60.0
					game.charge=clampf(hold_ms*0.001,maxf(Game.FAKE,game.charge-tolerance),minf(Game.RELEASE,game.charge+tolerance))
				game.control(idx,data[3],data[4])
				p.intent=latest

func handle_server(data):
	if data.is_empty() or not data[0] is String: return
	last_packet=tick
	match data[0]:
		"reject":
			if state=="connecting" and data.size()==2: close(str(data[1]).left(64))
		"lobby":
			if data.size()!=5 or not data[1] is int or data[1]<epoch or not valid_members(data[2]): return
			if data[4]!="lobby": return
			epoch=data[1]
			members=data[2]
			seat=find_seat(local_id)
			state="lobby"
			note=str(data[3]).left(80)
			revision+=1
		"start":
			if data.size()!=4 or not data[1] is int or data[1]<=epoch or state!="lobby": return
			if not valid_members(data[2]) or data[2].has(null) or data[3] not in [0,1]: return
			epoch=data[1]
			members=data[2]
			seat=find_seat(local_id)
			state="loading"
			create_game(data[3])
		"count":
			if data.size()!=3 or data[1]!=epoch or state not in ["loading","countdown"]: return
			countdown=clampi(int(data[2]),0,180)
			state="countdown"
		"go":
			if data.size()==2 and data[1]==epoch and state=="countdown": state="play"
		"frame","finish":
			if data.size() not in [4,5,6,7] or state!="play" or data[1]!=epoch: return
			if not Snapshot.apply(game,data[2],data[3]): return
			Game.Balance.apply(game,data[4] if data.size()>4 else [])
			if data.size()>5: game.chain.apply(game,data[5])
			game.rhythm.apply(game,data[6] if data.size()>6 else null)
			if data[0]=="finish" and game.phase==Game.Phase.FINAL:
				state="results"
				revision+=1

func receive(id,bytes):
	if bytes.size()> (512 if hosting else 8192) or bytes.is_empty(): return
	if not hosting and id!=1: return
	var msg=bytes_to_var(bytes)
	if not msg is Array: return
	if hosting: handle_client(id,msg)
	else: handle_server(msg)

func poll():
	if not peer or state=="closed": return
	tick+=1
	if peer.get_connection_status()!=MultiplayerPeer.CONNECTION_DISCONNECTED:
		peer.poll()
	if ending or peer.get_connection_status()==MultiplayerPeer.CONNECTION_DISCONNECTED:
		close("與房主中斷連線，請重新加入。" if state!="connecting" else "連線失敗，請檢查房主 IP 與網路。")
		return
	if state=="connecting" and peer.get_connection_status()==MultiplayerPeer.CONNECTION_CONNECTED: hello()
	if peer.get_connection_status()==MultiplayerPeer.CONNECTION_CONNECTED:
		for n in mini(peer.get_available_packet_count(),256):
			var sender=peer.get_packet_peer()
			var bytes=peer.get_packet()
			receive(sender,bytes)
			if not peer: return
	if not hosting:
		if state=="countdown": countdown=maxi(0,countdown-1)
		if tick-last_packet>600:
			close("連線逾時，請檢查房主 IP 與網路。")
			return
		if tick%60==0 and seat>=0: send(1,["ping",epoch],true)
		return
	for id in pending.keys():
		if tick-pending[id]>300:
			pending.erase(id)
			peer.disconnect_peer(id,true)
	for id in last_seen.keys():
		if id!=1 and tick-last_seen[id]>600:
			drop(id)
			peer.disconnect_peer(id,true)
	flush_lobby()
	if tick%60==0: broadcast(["ping",epoch],true)
	if state=="loading":
		wait_ticks+=1
		if loaded.size()==6:
			state="countdown"
			countdown=180
			broadcast(["count",epoch,countdown])
		elif wait_ticks>900:
			state="lobby"
			epoch+=1
			for row in members: row.ready=false
			note="載入逾時，請重新準備。"
			dirty=true
	elif state=="countdown":
		countdown-=1
		if countdown==0:
			state="play"
			broadcast(["go",epoch])
		elif countdown%60==0: broadcast(["count",epoch,countdown])
	elif state=="play":
		for j in 6:
			var id=members[j].id
			if tick-last_input.get(id,0)>15: game.actors[j].intent=Vector2.ZERO
		game.step(1.0/60.0,Vector2.ZERO)
		var final=game.phase==Game.Phase.FINAL
		broadcast(["finish" if final else "frame",epoch,Snapshot.encode(game),game.notice,Game.Balance.pack(game),game.chain.pack(game),game.rhythm.pack(game)],not final)
		if final:
			state="results"
			revision+=1
