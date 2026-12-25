extends RefCounted
# Bake the primitives of each rigid part into one vertex-coloured mesh.
# Joints stay separate nodes, so animation is unaffected. Only opaque
# materials made by arena.mat() may be passed through here.
var materials={}

func shared(unshaded):
	if not materials.has(unshaded):
		var m=StandardMaterial3D.new()
		m.vertex_color_use_as_albedo=true
		m.vertex_color_is_srgb=true
		m.roughness=0.89
		if unshaded: m.shading_mode=BaseMaterial3D.SHADING_MODE_UNSHADED
		materials[unshaded]=m
	return materials[unshaded]

func flatten(node):
	var sets={}
	for child in node.get_children():
		if child is MeshInstance3D and child.get_child_count()==0 and child.visible:
			var look=child.material_override
			if not look is StandardMaterial3D or look.transparency!=BaseMaterial3D.TRANSPARENCY_DISABLED: continue
			var key=[look.shading_mode==BaseMaterial3D.SHADING_MODE_UNSHADED,child.cast_shadow]
			if not sets.has(key): sets[key]=[]
			sets[key].append(child)
		elif child is Node3D: flatten(child)
	for key in sets: merge(node,sets[key],key)

func merge(node,parts,key):
	if parts.size()<2: return
	var points=PackedVector3Array()
	var normals=PackedVector3Array()
	var colors=PackedColorArray()
	var indices=PackedInt32Array()
	for part in parts:
		# Ovals are squashed spheres. Normals need the inverse transpose.
		var bend=part.transform.basis.inverse().transposed()
		var tint=part.material_override.albedo_color
		for s in part.mesh.get_surface_count():
			var data=part.mesh.surface_get_arrays(s)
			var start=points.size()
			points.append_array(part.transform*data[Mesh.ARRAY_VERTEX])
			for n in data[Mesh.ARRAY_NORMAL]: normals.append((bend*n).normalized())
			var fill=PackedColorArray()
			fill.resize(data[Mesh.ARRAY_VERTEX].size())
			fill.fill(tint)
			colors.append_array(fill)
			if data[Mesh.ARRAY_INDEX]:
				for n in data[Mesh.ARRAY_INDEX]: indices.append(start+n)
			else:
				for n in fill.size(): indices.append(start+n)
	var arrays=[]
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX]=points
	arrays[Mesh.ARRAY_NORMAL]=normals
	arrays[Mesh.ARRAY_COLOR]=colors
	arrays[Mesh.ARRAY_INDEX]=indices
	var mesh=ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES,arrays)
	var out=MeshInstance3D.new()
	out.mesh=mesh
	out.material_override=shared(key[0])
	out.cast_shadow=key[1]
	for part in parts:
		node.remove_child(part)
		part.free()
	node.add_child(out)
