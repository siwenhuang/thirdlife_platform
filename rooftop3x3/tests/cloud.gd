extends SceneTree
const Career=preload("res://src/career.gd")
var fails=0
class Bridge:
	var raw=""
	func save(value):
		raw=value
		return true

func check(ok,label):
	if not ok:
		fails+=1
		printerr("FAIL ",label)

func _initialize():
	var a=Career.new()
	a.enroll("晨",21,1,3,1)
	for j in 4: a.reward(j==1,true)
	a.equip([2,1,0,2,0,0],[1,2])
	a.role=3
	a.equip([0,1,0,0,0,4],[1,2])
	a.cloud=Bridge.new()
	a.connected=true
	a.store_data()
	var b=Career.new()
	check(b.import_player(a.cloud.raw),"web JSON roundtrip")
	check(b.portable()==a.portable(),"all roles and paths")
	check(b.loadout()==[4,[0,1,0,0,0,4],[1,2]],"integer stats restored")
	var before=b.portable()
	for key in ["skill","role","learned","builds","paths","games","mastery"]:
		var data=JSON.parse_string(before)
		data[key]=null
		check(not b.import_player(JSON.stringify(data)) and b.portable()==before,"atomic restore")
	var bad=JSON.parse_string(before)
	bad.builds[1]=[5,5,0,0,0,0]
	check(not b.import_player(JSON.stringify(bad)) and b.portable()==before,"reject excess")
	print("Cloud career checks, failures ",fails)
	quit(1 if fails else 0)
