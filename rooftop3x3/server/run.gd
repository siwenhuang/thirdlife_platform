extends SceneTree
const Hub=preload("res://server/hub.gd")
var service=Hub.new()
var listener=TCPServer.new()
var sockets=[]

class Link:
	var ws=WebSocketPeer.new()
	var id=0
	var code=""
	var rtt=0
	var ping_at=-1
	var last=Time.get_ticks_msec()
	var closing=false
	var drain_until=0
	var budget=160.0
	var born=last
	var samples=[]

	func write(text):
		if closing or ws.get_ready_state()!=WebSocketPeer.STATE_OPEN: return
		if ws.get_current_outbound_buffered_amount()>98304 or ws.send_text(text)!=OK:
			closing=true

	func reject(reason):
		if closing: return
		write(JSON.stringify(["reject",reason]))
		# Keep polling until the client has read the termination notice. A proxy
		# can drop the last data frame if the TCP stream is torn down immediately.
		closing=true
		drain_until=Time.get_ticks_msec()+3000

	func pump(hub):
		ws.poll()
		var now=Time.get_ticks_msec()
		if ws.get_ready_state()==WebSocketPeer.STATE_CLOSED: return false
		if closing: return now<drain_until
		if ws.get_ready_state()==WebSocketPeer.STATE_CLOSING: return now-last<8000
		if now-last>8000 or (not id and now-born>10000): return false
		if ws.get_ready_state()!=WebSocketPeer.STATE_OPEN: return true
		budget=minf(160.0,budget+1.7)
		for i in mini(ws.get_available_packet_count(),32):
			var raw=ws.get_packet()
			budget-=1
			if budget<0 or raw.size()>1024 or not ws.was_string_packet(): return false
			var text=raw.get_string_from_utf8()
			last=now
			if text.begins_with("~"):
				if ping_at>=0 and text=="~"+str(ping_at):
					samples.append(mini(2000,now-ping_at))
					if samples.size()>6: samples.pop_front()
					rtt=samples.min()
					ping_at=-1
				continue
			hub.receive(self,text)
			if closing: break
		if id and ping_at<0 and now-born>=900:
			ping_at=now
			born=now
			write(JSON.stringify(["ping",str(ping_at),rtt]))
		return true

func _initialize():
	var port=int(OS.get_environment("COURT_PORT")) if OS.has_environment("COURT_PORT") else 9024
	if listener.listen(port,"127.0.0.1")!=OK:
		printerr("WebSocket listener unavailable")
		quit(1)
		return
	print("COURT_READY ",port)

func _physics_process(_dt):
	for i in 16:
		if not listener.is_connection_available(): break
		var tcp=listener.take_connection()
		if sockets.size()>=88:
			tcp.disconnect_from_host()
			continue
		tcp.set_no_delay(true)
		var link=Link.new()
		link.ws.inbound_buffer_size=16384
		link.ws.outbound_buffer_size=131072
		if link.ws.accept_stream(tcp)==OK: sockets.append(link)
	for i in range(sockets.size()-1,-1,-1):
		var link=sockets[i]
		if not link.pump(service):
			var left=link.ws.get_ready_state()==WebSocketPeer.STATE_CLOSED and link.ws.get_close_code()==4000
			service.lost(link,left)
			if link.ws.get_ready_state()==WebSocketPeer.STATE_OPEN: link.ws.close()
			sockets.remove_at(i)
	service.advance()
	return false
