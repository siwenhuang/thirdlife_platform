extends RefCounted
const Wire=preload("res://src/net/wire.gd")
const Room=preload("res://server/room.gd")
const Career=preload("res://src/career.gd")
var rooms={}
var crypto=Crypto.new()

func receive(link,text):
	if text.length()>512:
		link.reject("訊息過長")
		return
	var msg=Wire.decode(text)
	if msg.is_empty(): return
	if link.id:
		if not rooms.has(link.code): return
		var room=rooms[link.code]
		if msg[0]=="leave":
			room.lost(link,true)
			link.reject("已離開房間")
		else: room.input_from(link,msg)
		return
	if msg.size()!=4 or msg[0] not in ["enter","rank"] or msg[1]!=Wire.VERSION or not msg[2] is String:
		link.reject("遊戲版本不同，請重新整理頁面")
		return
	var code=msg[2]
	var data=msg[3]
	var ranked=msg[0]=="rank"
	var create=code==""
	if ranked and (not data is Array or data.size()!=3 or not data[0] is String or data[0].length()!=48 or not data[1] is int or data[1]<0 or data[1]>5 or (data[1]==0)!=create):
		link.reject("配對失效")
		return
	if create:
		if rooms.size()>=12:
			link.reject("目前額滿，請稍後再試")
			return
		while code=="" or rooms.has(code):
			code=str(100000+crypto.generate_random_bytes(4).decode_u32(0)%900000)
		var fresh=Room.new(Career.new())
		fresh.room_code=code
		if ranked: fresh.duel=data[0]
		rooms[code]=fresh
	if not rooms.has(code) or rooms[code].destroyed:
		link.reject("找不到房間，請確認六位數房號")
		return
	var r=rooms[code]
	var error=""
	if ranked:
		error=r.admit_rank(link,data)
	elif data is String:
		error=r.resume_player(link,data)
	elif r.duel!="":
		error="排位場限配對玩家"
	else: error=r.admit(link,data)
	if error!="":
		if create: rooms.erase(code)
		link.reject(error)

func lost(link,voluntary=false):
	if rooms.has(link.code): rooms[link.code].lost(link,voluntary)

func advance():
	for code in rooms.keys():
		var r=rooms[code]
		if not r.destroyed: r.advance()
		if r.destroyed: rooms.erase(code)
