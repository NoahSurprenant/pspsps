import bpy, bmesh, json, math, sys
from mathutils import Vector

_boxes = [0]
_made = []
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _boxes[0] = 0
    _made.clear()

_mats = {}
def mat(hexcol):
    if hexcol not in _mats:
        m = bpy.data.materials.new(hexcol)
        r, g, b = (int(hexcol[i:i+2], 16) / 255 for i in (1, 3, 5))
        m.diffuse_color = (r, g, b, 1)
        _mats[hexcol] = m
    return _mats[hexcol]

def box(w, d, h, x, y, z, col, name="box"):
    """A box of width w (x), depth d (y; the front is -y), height h (z), its bottom-middle at (x, y, z)."""
    # Each box grows a hair more than the one before, so faces that would share a plane sit a few millimetres apart
    # and never flicker (z-fighting); the client zFight test checks the result.
    grow = 0.0025 * (1 + _boxes[0] % 23)
    _boxes[0] += 1
    # The steps come round every 23 boxes: where that would put a face in the plane of an earlier box's face of another
    # colour, overlapping it, this box grows (or shrinks) by the fewest millimetres that clear every such face.
    if _shares_a_plane(w, d, h, x, y, z, col, grow):
        tries = [grow + k * sign * 0.001 for k in range(1, 40) for sign in (1, -1) if grow + k * sign * 0.001 >= 0]
        cleared = next((g for g in tries if not _shares_a_plane(w, d, h, x, y, z, col, g)), None)
        if cleared is None:
            raise ValueError(f"{sys.argv[0]}: box {_boxes[0]} ({w} x {d} x {h} at {x}, {y}, {z}, {col}) shows a face within 7 mm of an "
                             "earlier box's at every size up to 4 cm larger or smaller: move it in the script")
        grow = cleared
    _made.append((col, _bounds(w, d, h, x, y, z, grow)))
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z + h / 2))
    o = bpy.context.active_object
    o.scale = (w + 2 * grow, d + 2 * grow, h + 2 * grow)
    bpy.ops.object.transform_apply(scale=True)
    o.data.materials.append(mat(col))
    return o

def _bounds(w, d, h, x, y, z, grow):
    return ((x - w / 2 - grow, x + w / 2 + grow), (y - d / 2 - grow, y + d / 2 + grow), (z - grow, z + h + grow))

def _shares_a_plane(w, d, h, x, y, z, col, grow):
    """Whether a box so grown would show a face in the plane of an earlier box's (another colour, facing the same way, overlapping)."""
    mine = _bounds(w, d, h, x, y, z, grow)
    for other_col, other in _made:
        if other_col == col:
            continue
        for axis in range(3):
            rest = [i for i in range(3) if i != axis]
            spans = [min(mine[i][1], other[i][1]) - max(mine[i][0], other[i][0]) for i in rest]
            if min(spans) <= 0 or spans[0] * spans[1] < 0.0005:
                continue
            # the bottom face (low end of z) stands on something and is never seen
            sides = (1,) if axis == 2 else (0, 1)
            # (7 mm: the client tests call faces within 5 mm one plane, and the export rounds each face to the millimetre)
            if any(abs(mine[axis][s] - other[axis][s]) < 0.007 for s in sides):
                return True
    return False

def prism(w, d, h, x, y, z, col):
    """A gable roof: ridge along x, w long, d wide at the bottom, h high."""
    bm = bmesh.new()
    pts = [(-w/2, -d/2, 0), (w/2, -d/2, 0), (w/2, d/2, 0), (-w/2, d/2, 0), (-w/2, 0, h), (w/2, 0, h)]
    v = [bm.verts.new(p) for p in pts]
    for f in ([0,1,2,3], [0,4,5,1], [3,2,5,4], [0,3,4], [1,5,2]):
        bm.faces.new([v[i] for i in f])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("prism"); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new("prism", me); bpy.context.collection.objects.link(o)
    o.location = (x, y, z); o.data.materials.append(mat(col))
    return o

def wedge(w, d, h, x, y, z, col):
    """A sloping awning: w wide, d deep, high at the wall (+y) and low at the front (-y)."""
    bm = bmesh.new()
    pts = [(-w/2, -d, 0), (w/2, -d, 0), (w/2, 0, 0), (-w/2, 0, 0), (-w/2, 0, h), (w/2, 0, h)]
    v = [bm.verts.new(p) for p in pts]
    for f in ([0,1,2,3], [0,3,4], [1,5,2], [0,4,5,1], [3,2,5,4]):
        bm.faces.new([v[i] for i in f])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("wedge"); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new("wedge", me); bpy.context.collection.objects.link(o)
    o.location = (x, y, z); o.data.materials.append(mat(col))
    return o

def text(s, size, x, y, z, col, extrude=0.04, font=None, spacing=1, bold=0):
    bpy.ops.object.text_add(location=(0, 0, 0))
    o = bpy.context.active_object
    o.data.body = s; o.data.size = size; o.data.extrude = extrude
    o.data.space_character = spacing
    o.data.offset = bold
    o.data.align_x = "CENTER"; o.data.align_y = "CENTER"
    o.data.materials.append(mat(col))
    o.rotation_euler = (math.pi / 2, 0, 0)
    o.location = (x, y, z)
    bpy.ops.object.convert(target="MESH")
    return bpy.context.active_object

def export(path):
    dg = bpy.context.evaluated_depsgraph_get()
    pos, idx, cols, seen = [], [], [], {}
    for o in bpy.context.scene.objects:
        if o.type != "MESH":
            continue
        eo = o.evaluated_get(dg); me = eo.to_mesh(); me.calc_loop_triangles()
        mw = eo.matrix_world
        for t in me.loop_triangles:
            col = me.materials[t.material_index].diffuse_color if t.material_index < len(me.materials) and me.materials[t.material_index] else (1, 1, 1, 1)
            hexcol = "#%02x%02x%02x" % tuple(round(c * 255) for c in col[:3])
            for li in t.loops:
                v = mw @ me.vertices[me.loops[li].vertex_index].co
                key = (round(v.x, 3), round(v.z, 3), round(-v.y, 3), hexcol)
                if key not in seen:
                    seen[key] = len(pos) // 3
                    pos.extend(key[:3])
                    cols.append(hexcol)
                idx.append(seen[key])
        eo.to_mesh_clear()
    json.dump({"positions": pos, "indices": idx, "colours": cols}, open(path, "w"), separators=(",", ":"))
    print("exported", path, len(idx) // 3, "triangles")

def cyl(r, d, x, y, z, col, verts=24):
    """A disc or drum with its axis along y (a round window, a speaker cone, an arch): radius r, thick d, centre (x, y, z)."""
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=d, location=(x, y, z), rotation=(math.pi / 2, 0, 0))
    o = bpy.context.active_object
    o.data.materials.append(mat(col))
    return o

def star(r, d, x, y, z, col):
    """A five-pointed star standing in the x/z plane, outer radius r, thick d, centre (x, y, z)."""
    bm = bmesh.new()
    pts = []
    for k in range(10):
        a = math.pi / 2 + k * math.pi / 5
        rr = r if k % 2 == 0 else r * 0.42
        pts.append((rr * math.cos(a), rr * math.sin(a)))
    front = [bm.verts.new((px, -d / 2, pz)) for px, pz in pts]
    back = [bm.verts.new((px, d / 2, pz)) for px, pz in pts]
    bm.faces.new(front[::-1]); bm.faces.new(back)
    for k in range(10):
        bm.faces.new([front[k], front[(k + 1) % 10], back[(k + 1) % 10], back[k]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("star"); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new("star", me); bpy.context.collection.objects.link(o)
    o.location = (x, y, z); o.data.materials.append(mat(col))
    return o
