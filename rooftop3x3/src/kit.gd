extends RefCounted
const EMPTY=[0,0,0,0,0,0]
const SLOTS=["球鞋","護腕","頭帶"]
const GRADES=["普通","稀有","史詩","傳說"]
const COLORS=["b7cee3","5cceff","c397ff","ffd257"]
const UNLOCK=[1,3,7,12]
const SOCKETS=[1,4,8]
const ITEMS=[["逐風","變向"],["柔弧","遠星"],["鎖域","高塔"]]
const RUNES=["疾行","巧運","穩手","穿雲","緊迫","制空"]
const PAIRS=["疾速","神射","鐵壁"]
static func valid(a,lv):
	if not a is Array or a.size()!=6: return false
	var seen=[]
	for i in 6:
		var v=a[i]
		if not v is int or v<0: return false
		if v==0: continue
		if i<3:
			if v>8 or UNLOCK[(v-1)>>1]>lv: return false
		else:
			if v>6 or SOCKETS[i-3]>lv or v in seen: return false
			seen.append(v)
	return true

static func boost(a):
	var bonus=[0.0,0.0,0.0,0.0,0.0,0.0]
	for i in 3:
		if a[i]>0:
			var item=a[i]-1
			bonus[2*i+(item%2)]+=0.5*(1+(item>>1))
	var gems=a.slice(3)
	for v in gems:
		if v>0: bonus[v-1]+=1.5 if (((v-1)^1)+1) in gems else 1.0
	return bonus

static func apply(values,a):
	var stats=values.duplicate()
	var more=boost(a)
	for i in 6: stats[i]+=more[i]
	return stats
