"""Small modelling kit for the headless builds. Everything is written in the site's own axes
(x right, y up, z towards the viewer) and turned to Blender's on the way in; the glTF exporter
turns it back. Vertex colour carries: r ambient occlusion, g part seed, b free, a free."""
import bpy, bmesh, math, random
import numpy as np
from mathutils import Vector, Matrix, noise

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def V(*a): return Vector(a if len(a) == 3 else a[0])

class Bucket:
    def __init__(s, name): s.name, s.v, s.f, s.c, s.seed = name, [], [], [], 0.5
    def add(s, verts, faces, seed=None, b=0.0):
        o = len(s.v); sd = s.seed if seed is None else seed
        s.v += [tuple(p) for p in verts]; s.c += [(1, sd, b, 1)] * len(verts)
        s.f += [tuple(i + o for i in f) for f in faces]

class Kit:
    def __init__(s): s.b = {}
    def m(s, name): return s.b.setdefault(name, Bucket(name))

    def tube(s, mat, pts, r, seg=12, caps=True, seed=None, closed=False, rs=None):
        pts = [V(p) for p in pts]; n = len(pts); vs, fs = [], []
        t0 = (pts[1] - pts[0]).normalized(); u = t0.orthogonal().normalized()
        for i, p in enumerate(pts):
            if closed: t = (pts[(i + 1) % n] - pts[i - 1]).normalized()
            else: t = (pts[min(n - 1, i + 1)] - pts[max(0, i - 1)]).normalized()
            u = (u - t * u.dot(t)).normalized(); w = t.cross(u)
            rr = rs[i] if rs else r
            for k in range(seg):
                a = 2 * math.pi * k / seg
                vs.append(p + (u * math.cos(a) + w * math.sin(a)) * rr)
        for i in range(n if closed else n - 1):
            j = (i + 1) % n
            for k in range(seg):
                l = (k + 1) % seg; fs.append((i * seg + k, i * seg + l, j * seg + l, j * seg + k))
        if caps and not closed:
            fs.append(tuple(reversed(range(seg)))); fs.append(tuple((n - 1) * seg + k for k in range(seg)))
        s.m(mat).add(vs, fs, seed)

    def bend(s, mat, pts, r, bend=0.12, seg=12, n=6, seed=None):
        """pipe through corners, each rounded with radius `bend`"""
        P = [V(p) for p in pts]; out = [P[0]]
        for i in range(1, len(P) - 1):
            a, b, c = P[i - 1], P[i], P[i + 1]
            d1, d2 = (a - b), (c - b); k = min(bend, d1.length * .45, d2.length * .45)
            p1, p2 = b + d1.normalized() * k, b + d2.normalized() * k
            for j in range(n + 1):
                t = j / n; out.append(p1 * (1 - t) ** 2 + b * 2 * t * (1 - t) + p2 * t * t)
        out.append(P[-1]); s.tube(mat, out, r, seg, seed=seed)

    def cable(s, mat, a, b, sag=0.15, r=0.012, n=14, wob=0.03, seed=None):
        a, b = V(a), V(b); rnd = random.Random(hash((round(a.x, 3), round(b.y, 3))) & 0xffff)
        o = V(rnd.uniform(-wob, wob), 0, rnd.uniform(-wob, wob)); pts = []
        for i in range(n + 1):
            t = i / n; p = a.lerp(b, t); k = 4 * t * (1 - t); pts.append(p + V(0, -sag * k, 0) + o * math.sin(t * 6.28) * 1.0 + o * k)
        s.tube(mat, pts, r, 8, seed=seed)

    def lathe(s, mat, prof, M=None, seg=32, seed=None, mod=None, b=0.0):
        """profile [(radius, y)], spun round y, placed by matrix M"""
        M = M or Matrix.Identity(4); vs, fs = [], []; n = len(prof)
        for i, (r, y) in enumerate(prof):
            for k in range(seg):
                a = 2 * math.pi * k / seg; rr = r * (mod(a, i / (n - 1)) if mod else 1)
                vs.append(M @ V(math.cos(a) * rr, y, -math.sin(a) * rr))
        for i in range(n - 1):
            for k in range(seg):
                l = (k + 1) % seg; fs.append((i * seg + k, i * seg + l, (i + 1) * seg + l, (i + 1) * seg + k))
        if prof[0][0] > 1e-5: fs.append(tuple(reversed(range(seg))))
        if prof[-1][0] > 1e-5: fs.append(tuple((n - 1) * seg + k for k in range(seg)))
        s.m(mat).add(vs, fs, seed, b)

    def cyl(s, mat, a, b, r, seg=24, bev=0.008, seed=None, bb=0.0):
        a, b = V(a), V(b); h = (b - a).length
        s.lathe(mat, [(r - bev, 0), (r, bev), (r, h - bev), (r - bev, h)], aim(a, b - a), seg, seed, None, bb)

    def box(s, mat, c, size, bev=0.012, R=None, seed=None, bb=0.0):
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts: v.co = V(v.co.x * size[0], v.co.y * size[1], v.co.z * size[2])
        if bev: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bev, segments=2, profile=.6, affect='EDGES')
        M = Matrix.Translation(V(c)) @ (R.to_4x4() if R else Matrix.Identity(4))
        bm.verts.index_update()
        s.m(mat).add([M @ v.co for v in bm.verts], [tuple(v.index for v in f.verts) for f in bm.faces], seed, bb); bm.free()

    def bolts(s, mat, c, axis, R, n, r=0.009, h=0.01, a0=0.0):
        M = aim(V(c), V(axis))
        for i in range(n):
            a = a0 + 2 * math.pi * i / n; p = M @ V(math.cos(a) * R, 0, math.sin(a) * R)
            s.lathe(mat, [(r, 0), (r, h * .8), (r * .8, h)], aim(p, V(axis)), 6)

    def prism(s, mat, outline, holes, depth, M, seed=None):
        """flat extruded polygon (for lettering); outline in x,y"""
        bm = bmesh.new()
        def ring(p): 
            v = [bm.verts.new((x, y, 0)) for x, y in p]; return [bm.edges.new((v[i], v[(i + 1) % len(v)])) for i in range(len(v))]
        es = ring(outline)
        for h in holes: es += ring(h)
        r = bmesh.ops.triangle_fill(bm, use_beauty=True, use_dissolve=False, edges=es)
        fc = [g for g in r['geom'] if isinstance(g, bmesh.types.BMFace)]
        e = bmesh.ops.extrude_face_region(bm, geom=fc)
        for g in e['geom']:
            if isinstance(g, bmesh.types.BMVert): g.co.z += depth
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.verts.index_update()
        s.m(mat).add([M @ v.co for v in bm.verts], [tuple(v.index for v in f.verts) for f in bm.faces], seed); bm.free()

    def objects(s, sharp=35):
        obs = []
        for k, b in s.b.items(): obs.append(make(k, b.v, b.f, b.c, sharp))
        return obs

def aim(p, d):
    """matrix that puts +y along d at p"""
    d = V(d).normalized(); return Matrix.Translation(V(p)) @ V(0, 1, 0).rotation_difference(d).to_matrix().to_4x4()

def make(name, v, f, c=None, sharp=35, uv=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([(p[0], -p[2], p[1]) for p in v], [], f); me.validate(clean_customdata=False)
    if c is not None:
        a = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.asarray(c, dtype=np.float32).ravel())
    if uv is not None:
        l = me.uv_layers.new(name='UVMap'); vi = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', vi)
        u = np.asarray(uv, np.float32)[vi].copy(); u[:, 1] = 1 - u[:, 1]; l.data.foreach_set('uv', u.ravel())
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.to_mesh(me); bm.free()
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
    if sharp: me.set_sharp_from_angle(angle=math.radians(sharp))
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); return o

def bake_ao(obs, dist=0.9, rays=40, floor=None, power=1.0):
    """per-vertex ambient occlusion by casting rays against everything (written into colour.r)"""
    from mathutils.bvhtree import BVHTree
    V_, F_ = [], []
    for o in obs:
        k = len(V_); V_ += [o.matrix_world @ v.co for v in o.data.vertices]; F_ += [tuple(i + k for i in p.vertices) for p in o.data.polygons]
    if floor is not None:
        k = len(V_); V_ += [Vector((x, y, floor)) for x, y in ((-90, -90), (90, -90), (90, 90), (-90, 90))]; F_.append((k, k + 1, k + 2, k + 3))
    t = BVHTree.FromPolygons(V_, F_)
    g = (1 + 5 ** .5) / 2; dirs = []
    for i in range(rays):
        z = 1 - (i + .5) / rays; r = math.sqrt(1 - z * z); a = 2 * math.pi * i / g; dirs.append((r * math.cos(a), r * math.sin(a), z))
    for o in obs:
        me = o.data; col = me.color_attributes['Color'].data; buf = np.empty(len(me.vertices) * 4, np.float32); col.foreach_get('color', buf); buf = buf.reshape(-1, 4)
        for i, v in enumerate(me.vertices):
            n = v.normal; q = Vector((0, 0, 1)).rotation_difference(n); p = v.co + n * .004; s = w = 0
            for d in dirs:
                wd = d[2] + .15; w += wd; h = t.ray_cast(p, q @ Vector(d), dist)
                s += wd * (1 if h[3] is None else min(1, h[3] / dist) ** .7)
            buf[i, 0] = (s / w) ** power
        col.foreach_set('color', buf.ravel())

def export(path, obs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_normals=True, export_texcoords=True,
        export_materials='NONE', export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_animations=False, export_morph=False, export_skins=False)
    print('EXPORTED', path, sum(len(o.data.vertices) for o in obs), 'verts')
