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
	return Marshalls.raw_to_base64(Snapshot.encode(game).to_byte_array())

static func apply(game,encoded,notice):
	if not encoded is String or encoded.length()>1200: return false
	var bytes=Marshalls.base64_to_raw(encoded)
	if bytes.size()!=(Snapshot.HEADER+6*Snapshot.STRIDE)*4: return false
	return Snapshot.apply(game,bytes.to_float32_array(),notice)
