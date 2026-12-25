extends RefCounted
# Snapshot format shared by saves, the room protocol and the match engine.
const CAP=20
const BASE=[0,0,0,0,0,0]
const NONE=[0,0]
const STATS=["腳步","控球","中投","三分","盯防","籃板"]
const PRIORITY=[[0,1,3,4,2,5],[3,2,0,1,4,5],[2,0,4,3,1,5],[5,1,2,4,0,3],[5,4,0,2,1,3]]
const TIERS=[2,4]
const OPTIONS=[
	[["長驅直入","疾風步延長 0.05 秒"],["收勢","疾風步後少等 0.2 秒"]],
	[["遠弧","空檔射程延至 9 公尺"],["逆風","干擾扣分係數減 0.1"]],
	[["滑翔","灌籃距離增至 2.9 公尺"],["強攻","干擾扣分係數減半"]]
]
const SPECIAL=[["連變","一般突破少等 0.2 秒"],["快接","接球即投加成提高 4%"],["搶點","卡位優勢增加 15 公分"]]

static func option(skill,tier,side):
	if tier==0: return OPTIONS[skill][side]
	return ["調息","招牌技冷卻減少 1 秒"] if side==0 else SPECIAL[skill]

static func effect(i,n):
	return ["移速 +%.1f%%"%(1.2*n),"突破冷卻 −%d ms"%(46*n),"兩分跳投 +%d%%"%n,"三分命中 +%d%%"%n,"干擾半徑 +%d cm"%(3*n),"爭搶優勢 +%d cm"%(4*n)][i]

static func valid(data,rank):
	if not data is Array or data.size() not in [3,4]: return false
	if not data[0] is int or data[0]<1 or data[0]>CAP: return false
	if not data[1] is Array or data[1].size()!=6: return false
	if data.size()==4 and not preload("res://src/kit.gd").valid(data[3],data[0]): return false
	var cost=0
	for n in data[1]:
		if not n is int or n<0 or n>5: return false
		cost+=n
	if cost>data[0]+2 or not data[2] is Array or data[2].size()!=2: return false
	for i in 2:
		var pick=data[2][i]
		if not pick is int or pick<0 or pick>2 or (pick>0 and rank+1<TIERS[i]): return false
	return true

static func recommended(role,budget):
	var points=BASE.duplicate()
	var order=PRIORITY[role]
	for target in [2,4,5]:
		for i in order:
			if target==2 and i not in order.slice(0,3): continue
			var add=mini(budget,target-points[i])
			points[i]+=add
			budget-=add
			if budget==0: return points
	return points

static func cooldown(rank,picks):
	return 16-2*rank-int(picks[1]==1)

# Nodes are derived from the player's paid ranks only, never equipment or
# client-supplied bonuses. The same six integers drive offline, cloud and rooms.
const CATEGORIES=["控球","投射","腳步","防守","籃板"]
const ROOTS=[1,3,0,4,5]
const PARTNERS=[[0,2],[2,0],[2,4],[1,5],[0,2]]
enum Link { PROTECT, PULL, SET_SHOT, CATCH_SHOT, DRIVE, CHASE, SWIPE, HAND, LEAP, BOX }
const LINKS=[
	["穩健護球","被抄機率降低 %d%%",6],["急停拔起","急停跳投命中 +%d%%",2],
	["定點遠射","綠區定點三分 +%d%%",2],["跑位接投","接球跳投命中 +%d%%",2],
	["穿切上籃","切入上籃命中 +%d%%",2],["滑步跟防","滑步干擾強度 +%d%%",4],
	["看準球路","抄截成功機率提高 %d%%",5],["高舉雙手","舉手干擾強度 +%d%%",5],
	["制空起跳","起跳爭搶優勢 +%d cm",4],["守住落點","卡位爭搶優勢 +%d cm",6]
]
const NEED=[[1,1],[3,2],[5,4]]
static func tier(values,id):
	var group=floori(id/2.0)
	var root=values[ROOTS[group]]
	var side=values[PARTNERS[group][id%2]]
	var rank=0
	for pair in NEED:
		if root<pair[0] or side<pair[1]: break
		rank+=1
	return rank

static func bonuses(values):
	var out=[]
	for id in LINKS.size(): out.append(LINKS[id][2]*tier(values,id)*0.01)
	return out
