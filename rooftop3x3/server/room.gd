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
var hints={}
var hint_release=-1
var duel=""
var destroyed=false

func rank_event(action,value=0):
	if duel!="": print("COURT_RANK ",duel," ",action," ",value)

func admit_rank(link,data):
	var slot=data[1]
	if data[0]!=duel or state!="lobby" or members[slot]!=null or not valid_card(data[2]): return "配對資料無效"
	var id=slot+1
	register(id,data[2],slot)
	members[slot].ready=true
	tokens[id]=Crypto.new().generate_random_bytes(24).hex_encode()
	note="排位賽  /  等待其餘球員，自動開賽"
	attach_client(link,id)
	return ""

func stop_rank(reason):
	destroyed=true
	for link in links.values(): link.reject(reason)
	links.clear()
var idle=0

func _init(c):
	super(c)
	hosting=true
	state="lobby"

func broadcast(data,_fast=false):
	var packet=JSON.stringify(data)
	for link in links.values(): link.write(packet)

func roster():
	if state=="lobby":
		for i in 6:
			if members[i]!=null and members[i].get("bot",false): members[i]=null
	var remaining={}
	for id in deadlines: remaining[str(id)]=maxi(0,deadlines[id]-tick)
	broadcast(["room",epoch,members,note,deadlines.keys(),state,remaining])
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
	link.write(JSON.stringify(["welcome",room_code,id,tokens[id],duel!=""]))
	if state!="lobby":
		link.write(JSON.stringify(["restore",epoch,members,state,countdown,Wire.pack(game),game.notice,game.opening,game.wind,game.shot_kind,Game.Balance.pack(game),game.chain.pack(game),game.rhythm.pack(game)]))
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
		game.actors[i].plant=0
		game.actors[i].pending=""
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
	if duel!="":
		if state=="results":
			if links.is_empty(): destroyed=true
			return
		if state=="play":
			rank_event("quit",id-1)
			stop_rank("有球員離場，僅離場者扣 25 分")
		else:
			rank_event("cancel")
			stop_rank("開賽前有人離開，本場不計分")
		return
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

# Fill only vacant slots for this match. A reserved human slot is never replaced.
func begin_round(fill):
	if state!="lobby" or not deadlines.is_empty() or count()!=ready_count(): return
	if fill:
		if count()==6: return
		for i in 6:
			if members[i]!=null: continue
			members[i]={"id":2000000000+i,"number":70+i,"role":[0,1,4][i%3],
				"nick":"電腦"+["阿洛","小岑","大樹","小夏","阿凱","岩松"][i],
				"skill":i%3,"rank":0,"hair":i%4,"bot":true,"ready":true,"swap":-1}
		renumber()
	history.clear()
	hints.clear()
	hint_release=-1
	if start():
		for row in members:
			if row.get("bot",false): loaded[row.id]=true

# Give each defender private feedback after the last possible compensated frame.
func report_blocks():
	if game.release_tick<0 or game.phase not in [Game.Phase.SHOT,Game.Phase.BOARD]: return
	var age=game.tick-game.release_tick
	if game.release_tick!=hint_release:
		hints.clear()
		hint_release=game.release_tick
	if game.block_by<0 and age<=Contest.WINDOWS[game.shot_kind].y+MAX_REWIND: return
	for i in 6:
		if not game.defending(i) or not game.human(i) or hints.has(i): continue
		var press=game.actors[i].block_tick
		if press<0 or press-game.release_tick < -32: continue
		var message=""
		if game.block_by==i:
			message="%s封阻成功  ·  出手第 %d 格"%[Contest.NAMES[game.shot_kind],game.block_frame]
		elif game.block_by>=0: continue
		else:
			var diff=Contest.offset(game.shot_kind,press-game.release_tick)
			message=Contest.timing_hint(game.shot_kind,diff) if diff!=0 else "時機正確  ·  再靠近出手者正面"
		var id=members[i].id
		if links.has(id):
			links[id].write(JSON.stringify(["block_tip",epoch,message,game.block_by==i]))
			hints[i]=true

func input_from(link,data):
	var id=link.id
	if destroyed or links.get(id)!=link or data.size()<2 or not data[1] is int or data[1]!=epoch: return
	if duel!="" and data[0] not in ["loaded","key","move"]: return
	idle=0
	match data[0]:
		"start","fill":
			if id==1: begin_round(data[0]=="fill")
		"again":
			if id==1 and deadlines.is_empty(): return_lobby()
		"ready","seat","loaded":
			if not deadlines.is_empty() and data[0]!="loaded": return
			handle_client(id,data)
		"key","move":
			if state!="play" or not deadlines.is_empty(): return
			var action=data[0]=="key"
			var hold_ms=-1
			if action and data.size()==8:
				if data[3]!="shot" or data[4]!=false: return
				hold_ms=data.pop_back()
				if not hold_ms is int or hold_ms<0 or hold_ms>1000: return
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
			handle_client(id,data,hold_ms)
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
	if duel!="" and state in ["lobby","loading","countdown"] and tick>4200:
		rank_event("cancel")
		stop_rank("球員未到齊，請重新配對")
		return
	if duel!="" and state=="lobby" and count()==6 and deadlines.is_empty():
		begin_round(false)
	if dirty: roster()
	if not deadlines.is_empty(): return
	if state=="loading":
		wait_ticks+=1
		if loaded.size()==6:
			state="countdown"
			countdown=180
			broadcast(["count",epoch,countdown])
		elif wait_ticks>1800:
			if duel!="":
				rank_event("cancel")
				stop_rank("載入逾時，本場不計分")
				return
			state="lobby"
			epoch+=1
			for row in members: row.ready=false
			note="球員載入逾時，請重新準備"
			roster()
	elif state=="countdown":
		countdown-=1
		if countdown==0:
			state="play"
			rank_event("play")
			broadcast(["go",epoch])
		elif countdown%60==0: broadcast(["count",epoch,countdown])
	elif state=="play":
		for i in 6:
			if tick-last_input.get(members[i].id,0)>15: game.actors[i].intent=Vector2.ZERO
		game.step(1.0/60.0,Vector2.ZERO)
		remember()
		var final=game.phase==Game.Phase.FINAL
		report_blocks()
		if final or game.tick%2==0:
			var acks=[]
			var drives=[]
			for i in 6:
				var row=members[i]
				acks.append([movement_ids.get(row.id,0),clampi(tick-last_input.get(row.id,tick),0,16)])
				var p=game.actors[i]
				if p.dash>0 and game.human(i):
					drives.append([i,roundi(p.burst.x*1000),roundi(p.burst.y*1000),roundi(p.cut_time*60),roundi(p.last_cut*60),p.cut_used,p.directed,p.stepback])
			broadcast(["finish" if final else "frame",epoch,Wire.pack(game),game.notice,game.wind,acks,game.shot_kind,drives,Game.Balance.pack(game),game.chain.pack(game),game.rhythm.pack(game)])
		if final:
			rank_event("win",0 if game.scores[0]>game.scores[1] else 1)
			state="results"
			idle=0
