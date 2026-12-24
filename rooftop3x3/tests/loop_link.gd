extends RefCounted
# Deterministic packet transport for headless tests. Uses the same serialized messages
# and poll/peer interface as the ENet room. Never used by the playable client.
signal peer_connected(id)
signal peer_disconnected(id)
var transfer_mode=0
var target=1
var id=0
var peers={}
var events=[]
var queue=[]
var connected=true
var max_frame_size=0
var loss=0
var sent=0

func _init(bus,my_id):
	id=my_id
	peers=bus
	bus[id]=self
	if id!=1:
		bus[1].events.append(id)
		events.append(1)

func get_connection_status(): return 2 if connected else 0
func get_unique_id(): return id
func poll():
	while not events.is_empty():
		var v=events.pop_front()
		if v<0: peer_disconnected.emit(-v)
		else: peer_connected.emit(v)
func disconnect_peer(other,force):
	if force and peers.has(other): peers[other].close()
func set_target_peer(to): target=to
func put_packet(data):
	if not peers.has(target): return ERR_UNAVAILABLE
	if transfer_mode==MultiplayerPeer.TRANSFER_MODE_UNRELIABLE_ORDERED:
		max_frame_size=maxi(max_frame_size,data.size())
		sent+=1
		if loss and sent%loss==0: return OK
	peers[target].queue.append([id,data.duplicate()])
	return OK
func get_packet_peer(): return queue[0][0]
func get_packet(): return queue.pop_front()[1]
func get_available_packet_count(): return queue.size()
func close():
	connected=false
	peers.erase(id)
	if id==1:
		for link in peers.values(): link.events.append(-1)
	elif peers.has(1):
		peers[1].events.append(-id)

