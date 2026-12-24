extends SceneTree
const A = preload("res://src/arena.gd")
const C = preload("res://src/career.gd")
const G = preload("res://src/match.gd")
func _initialize():
	call_deferred("test")
func test():
	var c=C.new()
	var arena=A.new()
	root.add_child(arena)
	arena.build(c)
	var g=G.new(c)
	arena.sync(g,1.0)
	await process_frame
	await process_frame
	print(root.size,root.get_visible_rect(),arena.cam.size,arena.cam.keep_aspect,arena.cam.unproject_position(Vector3(7.5,0,11)))
	print("AVATARS ",arena.avatars.size()," CAMERA ",arena.cam.unproject_position(Vector3(0,0,0)), " RIM ",arena.cam.unproject_position(Vector3(0,3.05,1.45)))
	quit()
