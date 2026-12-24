extends SceneTree
var test=preload("res://src/net/check.gd").new()

func _initialize():
	test.start()

func _physics_process(_dt):
	test.advance()
	if test.finished:
		print(test.label)
		quit(0 if test.passed else 1)
	return false
