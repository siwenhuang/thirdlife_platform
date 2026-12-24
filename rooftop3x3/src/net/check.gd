extends RefCounted
# Can run from the lobby on a real Mac without six machines. Only binds loopback.
const Session=preload("res://src/net/session.gd")
const Career=preload("res://src/career.gd")
var rooms=[]
var finished=false
var passed=false
var label=""
var age=0
var step_id=0
var initial=[]
var port=0

func start(link_factory=Callable()):
	port=randi_range(31000,49000)
	var code=str(randi_range(100000,999999))
	for i in 6:
		var c=Career.new()
		c.enroll("測試"+str(i),20+i,i%5,i%4,i%3)
		var room=Session.new(c)
		rooms.append(room)
		if link_factory.is_valid():
			room.attach(link_factory.call(i),i==0,code)
		elif i==0:
			var socket=ENetMultiplayerPeer.new()
			socket.set_bind_ip("127.0.0.1")
			if socket.create_server(port,5)!=OK:
				done(false,"無法開啟本機 UDP 埠。")
				return
			room.attach(socket,true,code)
		elif room.open_client("127.0.0.1",code,port)!=OK:
			done(false,"無法建立本機客戶端。")
			return
	label="正在連接 1 位房主與 5 位玩家…"

func done(success,why):
	finished=true
	passed=success
	label=why
	for r in rooms: r.close()

func advance():
	if finished: return
	age+=1
	if age>1200:
		done(false,"自測逾時，請檢查系統網路權限。")
		return
	var h=rooms[0]
	for r in rooms:
		r.poll()
		if r.state=="closed":
			done(false,r.problem)
			return
	match step_id:
		0:
			for r in rooms:
				if r.count()!=6 or r.state!="lobby": return
			for r in rooms: r.ready_up()
			step_id=1
		1:
			if h.ready_count()!=6: return
			label="六席就緒，正在檢查同步與操作權…"
			h.start()
			step_id=2
		2:
			for r in rooms:
				if r.state!="loading": return
			for r in rooms: r.loaded_court()
			step_id=3
		3:
			for r in rooms:
				if r.state!="play": return
			for r in rooms:
				initial.append(r.game.actors[r.seat].pos)
			step_id=4
			age=0
		4:
			for i in 6:
				var dir=Vector2.RIGHT if i%2==0 else Vector2.LEFT
				rooms[i].move(dir if age<12 else Vector2.ZERO)
			if age<36: return
			for i in 6:
				var r=rooms[i]
				var a=r.game.actors[r.seat]
				if a.number!=20+i or (a.pos.x-initial[i].x)*(1 if i%2==0 else -1)<0.28:
					done(false,"席位與操作權檢查失敗。")
					return
			h.press("pass",true,Vector2.LEFT)
			h.press("pass",false,Vector2.LEFT)
			step_id=5
		5:
			for r in rooms:
				if r.game.owner!=1: return
			done(true,"六席連線、移動與傳球同步通過。僅測試本機。")

