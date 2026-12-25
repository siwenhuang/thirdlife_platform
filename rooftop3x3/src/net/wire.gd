extends RefCounted
const VERSION=4
const Snapshot=preload("res://src/net/snapshot.gd")

# Decode JSON without instantiating remote engine objects. IDs and ticks are integral.
static func normalize(v,depth=0):
	if depth>5: return null
	if v is float:
		if not is_finite(v) or absf(v)>2147483647: return null
		return int(v) if v==floor(v) else v
	if v is Array or v is Dictionary:
		if v.size()>24: return null
		for k in (v.keys() if v is Dictionary else range(v.size())):
			v[k]=normalize(v[k],depth+1)
	return v

static func decode(s):
	var parsed=JSON.new()
	if parsed.parse(s)!=OK: return []
	var v=normalize(parsed.data)
	if not v is Array or v.is_empty() or not v[0] is String: return []
	return v

static func pack(game):
	# Retain the v4 frame shape for already-open tabs. New clients also
	# receive the actual finish ID on the frame and reconnect envelopes.
	var snapshot=Snapshot.encode(game)
	if game.shot_kind==game.Contest.Kind.REVERSE: snapshot[18]=game.Contest.Kind.LAYUP
	return Marshalls.raw_to_base64(snapshot.to_byte_array())

static func apply(game,encoded,notice,finish=null):
	if not encoded is String or encoded.length()>1200: return false
	var bytes=Marshalls.base64_to_raw(encoded)
	if bytes.size()!=(Snapshot.HEADER+6*Snapshot.STRIDE)*4: return false
	var snapshot=bytes.to_float32_array()
	if finish!=null:
		if not finish is int or finish<0 or finish>3: return false
		snapshot[18]=finish
	return Snapshot.apply(game,snapshot,notice)
