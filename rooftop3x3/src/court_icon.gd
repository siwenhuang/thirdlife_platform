extends Control
# Single line art family, drawn at the actual UI scale.
var glyph
var ink
func _init(id,tone):
	mouse_filter=Control.MOUSE_FILTER_IGNORE
	glyph=id
	ink=Color(tone)

func line(points):
	var path=PackedVector2Array()
	for i in range(0,points.size(),2): path.append(Vector2(points[i],points[i+1]))
	draw_polyline(path,ink,2.4,true)

func circle(x,y,r):
	draw_arc(Vector2(x,y),r,0,TAU,42,ink,2.4,true)

func _draw():
	draw_set_transform(Vector2.ZERO,0,size/36)
	match glyph:
		"ball":
			circle(18,18,15)
			line([6,9,30,27])
			line([9,30,27,6])
			line([3,19,9,20,14,24,17,32])
			line([19,4,22,11,27,15,33,16])
		"play": draw_colored_polygon(PackedVector2Array([Vector2(8,4),Vector2(31,18),Vector2(8,32)]),ink)
		"player":
			circle(18,11,7)
			line([5,32,6,26,10,22,18,20,26,22,30,26,31,32])
		"court":
			line([3,31,3,6,33,6,33,31,3,31])
			line([11,6,11,17,25,17,25,6])
			circle(18,17,6.8)
		"target":
			circle(18,18,13)
			circle(18,18,6)
			line([18,1,18,9])
			line([18,27,18,35])
			line([1,18,9,18])
			line([27,18,35,18])
		"growth":
			line([3,18,14,9,20,15,33,3,24,3])
			line([33,3,33,12])
			line([7,23,7,32,30,32,30,15])
			line([15,32,15,20])
			line([23,32,23,22])
		"kit":
			line([10,3,14,3,15,8,18,10,21,8,22,3,26,3,28,12,32,15,31,32,5,32,4,15,8,12,10,3])
			line([14,16,22,16,17,26])
		"cup":
			line([8,4,28,4,26,17,23,22,18,24,13,22,10,17,8,4])
			line([8,8,3,8,4,14,10,18])
			line([28,8,33,8,32,14,26,18])
			line([18,24,18,32])
			line([10,32,26,32])
		"arrow": line([13,9,22,18,13,27])
		"shot":
			circle(25,9,6)
			line([3,17,28,17,24,32,9,32,5,17])
			line([9,18,23,31])
			line([23,18,10,31])
		"dash":
			line([4,27,15,18,10,8,20,8,25,18,14,27,4,27])
			line([26,8,32,18,22,27])
		"pass":
			circle(21,19,10)
			line([2,9,12,9])
			line([1,17,8,17])
			line([3,25,9,25])
			line([19,10,24,16,24,21,20,28])
		"guard":
			line([18,3,32,9,30,20,25,27,18,32,11,27,6,20,4,9,18,3])
			line([11,14,18,20,25,14])
		"skill": line([21,3,7,21,16,21,13,33,30,13,20,13,23,3,21,3])
		"fake":
			circle(18,23,8)
			line([8,12,18,3,28,12])
