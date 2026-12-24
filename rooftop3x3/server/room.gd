extends "res://src/net/session.gd"
# All six players, including the creator, are remote. No client sets the score.
const Wire=preload("res://src/net/wire.gd")
const Contest=preload("res://src/contest.gd")
const GRACE=45*60
const MAX_REWIND=9
var links={}
var deadlines={}
var tokens={}
var next_id=1
var history=[]
var destroyed=false
var idle=0

func _init(c):
	super(c)
	hosting=true
	state="lobby"

func broadcast(data,_fast=false):
	var packet=JSON.stringify(data)
	for link in links.values(): link.write(packet)

func roster():
	broadcast(["room",epoch,members,note,deadlines.keys(),state])
	dirty=false

func admit(link,card):
	if not valid_card(card): return "請檢查球員資料"
	if state!="lobby" or count()>=6: return "房間已滿或已開賽"
	var id=next_id
	next_id+=1
	register(id,card)
	tokens[id]=Crypto.new().generate_random_bytes(24).hex_encode()
	attach_client(link,id)
	return ""

func resume_player(link,token):
	if not token is String or token.length()!=48: return "重連憑證無效"
	for id in tokens:
		if tokens[id]==token:
			if deadlines.has(id) and tick>=deadlines[id]: break
			if links.has(id):
				var previous=links[id]
				previous.reject("此席位已在其他視窗恢復")
			attach_client(link,id)
			return ""
	return "重連時間已過或房間已關閉"

func attach_client(link,id):
	links[id]=link
	link.code=room_code
	link.id=id
	deadlines.erase(id)
	idle=0
	reset_input(id)
	link.write(JSON.stringify(["welcome",room_code,id,tokens[id]]))
	if state!="lobby":
		link.write(JSON.stringify(["restore",epoch,members,state,countdown,Wire.pack(game),game.notice,game.opening]))
	roster()

func reset_input(id):
	held.erase(id)
	action_ids.erase(id)
	movement_ids.erase(id)
	last_input.erase(id)
	if game and state!="lobby":
		var i=find_seat(id)
		if i<0: return
		game.actors[i].intent=Vector2.ZERO
		game.actors[i].guard=false
		if i==game.owner and game.charge>=0 and game.charge<game.FAKE: game.charge=-1
		if i==game.receiver: game.catch_press=false

func lost(link,voluntary=false):
	var id=link.id
	if links.get(id)!=link: return
	links.erase(id)
	if voluntary:
		expire(id)
		return
	deadlines[id]=tick+GRACE
	loaded.erase(id)
	for slot in tokens: reset_input(slot)
	roster()

func expire(id):
	deadlines.erase(id)
	tokens.erase(id)
	if id==1:
		destroyed=true
		for link in links.values(): link.reject("房主離開或未於 45 秒內重連，房間已關閉")
		links.clear()
		return
	drop(id)
	roster()

# Only consider geometry that actually existed during this particular shot.
func remember():
	if game.phase!=Game.Phase.SHOT:
		history.clear()
		return
	var reachable=0
	if game.tick-game.release_tick<=Contest.WINDOWS[game.shot_kind].y:
		for i in 6:
			if game.defending(i) and Contest.geometry(game,i)=="":
				reachable|=1<<i
	history.append([game.tick,game.release_tick,reachable])
	if history.size()>MAX_REWIND+1: history.pop_front()

func compensate(i,seen,rtt):
	var p=game.actors[i]
	if p.block_tick!=game.tick or p.jump<=0 or not game.defending(i): return
	var limit=mini(MAX_REWIND,ceili(rtt*0.06)+2)
	var start_at=clampi(seen,game.tick-limit,game.tick)
	p.block_tick=start_at
	p.jump=maxf(0.0,p.jump-(game.tick-start_at)/60.0)
	if game.phase!=Game.Phase.SHOT: return
	for entry in history:
		if entry[1]!=game.release_tick or not (entry[2] & (1<<i)): continue
		var frame=entry[0]-entry[1]
		if Contest.in_window(game.shot_kind,frame,entry[0]-start_at):
			game.deflect(i)
			game.block_frame=frame
			return

func input_from(link,data):
	var id=link.id
	if destroyed or links.get(id)!=link or data.size()<2 or not data[1] is int or data[1]!=epoch: return
	idle=0
	match data[0]:
		"start":
			if id==1 and deadlines.is_empty():
				history.clear()
				start()
		"again":
			if id==1 and deadlines.is_empty(): return_lobby()
		"ready","seat","loaded":
			if not deadlines.is_empty() and data[0]!="loaded": return
			handle_client(id,data)
		"key","move":
			if state!="play" or not deadlines.is_empty(): return
			var action=data[0]=="key"
			if data.size()!=(7 if action else 5): return
			var seen=data.pop_back()
			if not seen is int or seen<0 or seen>game.tick or game.tick-seen>90: return
			var v=data[-1]
			if not v is Array or v.size()!=2: return
			for n in v:
				if not (n is int or n is float) or absf(n)>1.01: return
			data[-1]=Vector2(v[0],v[1])
			var i=find_seat(id)
			var old=game.actors[i].block_tick
			handle_client(id,data)
			if action and game.actors[i].block_tick!=old:
				compensate(i,seen,link.rtt)

func advance():
	tick+=1
	idle+=1
	for id in deadlines.keys():
		if tick>=deadlines[id]: expire(id)
		if destroyed: return
	if idle>=60*900 and state in ["lobby","results"]:
		expire(1)
		return
	if dirty: roster()
	if not deadlines.is_empty(): return
	if state=="loading":
		wait_ticks+=1
		if loaded.size()==6:
			state="countdown"
			countdown=180
			broadcast(["count",epoch,countdown])
		elif wait_ticks>1800:
			state="lobby"
			epoch+=1
			for row in members: row.ready=false
			note="球員載入逾時，請重新準備"
			roster()
	elif state=="countdown":
		countdown-=1
		if countdown==0:
			state="play"
			broadcast(["go",epoch])
		elif countdown%60==0: broadcast(["count",epoch,countdown])
	elif state=="play":
		for i in 6:
			if tick-last_input.get(members[i].id,0)>15: game.actors[i].intent=Vector2.ZERO
		game.step(1.0/60.0,Vector2.ZERO)
		remember()
		var final=game.phase==Game.Phase.FINAL
		if final or game.tick%2==0:
			broadcast(["finish" if final else "frame",epoch,Wire.pack(game),game.notice])
		if final:
			state="results"
			idle=0
