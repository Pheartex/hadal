"""A whale fall: 26 m of blue whale, belly up in the silt. The ribs stand like a nave, the two
jaw bones lean together at the far end like the arch at Whitby. Head towards -z."""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(__file__))
from kit import *
reset(); rnd = random.Random(11)
VS, FS, CS = [], [], []
def put(vs, fs, seed): 
    o = len(VS); VS.extend(vs); CS.extend([(1, seed, 0, 1)] * len(vs)); FS.extend([tuple(i + o for i in f) for f in fs])
def nz(p, s, o=0): return noise.noise(Vector((p[0] * s + o, p[1] * s - o, p[2] * s + o * 2)))

def bone(path, size, seg=16, seed=None, rough=.10, twist=0.0):
    """loft an ellipse along a path; size(t) -> (a, b) half axes across / along the travel plane"""
    seed = rnd.random() if seed is None else seed; n = len(path); vs, fs = [], []
    P = [V(p) for p in path]; t0 = (P[1] - P[0]).normalized(); u = V(0, 0, 1); u = (u - t0 * u.dot(t0)).normalized()
    for i, p in enumerate(P):
        t = (P[min(n - 1, i + 1)] - P[max(0, i - 1)]).normalized(); u = (u - t * u.dot(t)).normalized(); w = t.cross(u)
        a, b = size(i / (n - 1)); tw = twist * i / (n - 1); uu = u * math.cos(tw) + w * math.sin(tw); ww = w * math.cos(tw) - u * math.sin(tw)
        for k in range(seg):
            q = 2 * math.pi * k / seg; c, s = math.cos(q), math.sin(q); d = uu * c * a + ww * s * b; pt = p + d
            f = 1 + rough * (nz(pt, 1.1, seed * 50) * 1.2 + .6 * nz(pt, 3.4, seed * 90)); vs.append(p + d * f)
    for i in range(n - 1):
        for k in range(seg): l = (k + 1) % seg; fs.append((i * seg + k, i * seg + l, (i + 1) * seg + l, (i + 1) * seg + k))
    fs.append(tuple(reversed(range(seg)))); fs.append(tuple((n - 1) * seg + k for k in range(seg))); put(vs, fs, seed)

# ── ribs
NR = 13
for i in range(NR):
    z = 13.4 - i * 2.15; e = math.sin(math.pi * (i + 1.2) / (NR + 1.6)); H = 3.0 + 4.6 * e ** .8; Wd = 1.7 + 2.15 * e
    for sx in (-1, 1):
        lean = rnd.uniform(-.55, .35); tip = rnd.uniform(-.25, .5); cut = 1.0
        if (i, sx) in ((3, 1), (9, -1)): cut = .52
        if (i, sx) == (6, 1): cut = .80
        pts = []; N = 34
        for j in range(N + 1):
            t = j / N * cut; a = -.42 + t * 2.62
            x = Wd * (math.sin(a + .42) ** .82 if math.sin(a + .42) > 0 else 0) * (1 - .30 * max(0, t - .55) / .45) + .42; y = .30 + H * (1 - math.cos(t * math.pi * .93)) / 2 - .35 * math.sin(t * math.pi) * (1 - t)
            pts.append((sx * x, y, z + lean * t * t * 2 + tip * t * .8))
        def size(t, c=cut):
            T = t * c; r = .175 * (1 - .55 * T) * (1 + .9 * math.exp(-((T) / .05) ** 2)); 
            if c == 1.0: r *= max(.12, min(1, (1 - T) / .06) ** .5)
            return (r * 1.75, r * .82)
        bone(pts, size, 16, twist=.5 * sx)
# two that let go
bone([(4.6 + math.sin(t * 1.9) * 2.2, .12 + .28 * math.sin(t * 3.1), 6 - t * 4.6) for t in [j / 26 for j in range(27)]], lambda t: (.26 * (1 - .5 * t), .13), 14)
bone([(-5.4 - math.sin(t * 2.1) * 1.7, .02 + .30 * math.sin(t * 3.0), -2 - t * 4.2) for t in [j / 26 for j in range(27)]], lambda t: (.25 * (1 - .5 * t), .13), 14)

# ── spine: spools with broad side blades, half sunk
z = 15.4
def vertebra(z, r, side, tilt, y):
    sd = rnd.random(); L = r * 1.45; R = Matrix.Translation(V(rnd.uniform(-.08, .08), y, z)) @ Matrix.Rotation(tilt, 4, 'Z') @ Matrix.Rotation(rnd.uniform(-.10, .10), 4, 'Y'); vs, fs = [], []; seg = 28
    prof = [(0, -.5), (.72, -.5), (.98, -.485), (1.05, -.42), (.95, -.28), (.83, 0), (.95, .28), (1.05, .42), (.98, .485), (.72, .5), (0, .5)]
    for q, h in prof:
        for k in range(seg):
            a = 2 * math.pi * k / seg; p = V(math.cos(a) * q * r, math.sin(a) * q * r * .92, h * L); p *= 1 + .06 * nz(p, 3, sd * 40); vs.append(R @ p)
    n = len(prof)
    for i in range(n - 1):
        for k in range(seg): l = (k + 1) % seg; fs.append((i * seg + k, i * seg + l, (i + 1) * seg + l, (i + 1) * seg + k))
    put(vs, fs, sd)
    if side > .1:
        for sx in (-1, 1):
            p = [R @ V(sx * (r * .7 + side * t), .05 + .10 * math.sin(t * 2.6) - .12 * t, (.15 - .3 * t) * r) for t in [j / 9 for j in range(10)]]
            bone(p, lambda t: (r * (.44 + .30 * math.sin(t * 2.7)) * (1 if t < .9 else .7), r * .15 * (1 - .4 * t)), 12, sd, .14)
        p = [R @ V(0, r * .8 + side * .45 * t, -.1 * t) for t in [j / 5 for j in range(6)]]; bone(p, lambda t: (r * .30 * (1 - .3 * t), r * .12), 10, sd)
while z > -14.5:
    r = .56; vertebra(z, r, .95 + .25 * math.sin(z * .2), rnd.uniform(-.18, .18), .18 + rnd.uniform(-.06, .08)); z -= r * 1.45 + .20
z = 16.8
for i in range(17):
    r = .54 * (1 - i / 20); vertebra(z + rnd.uniform(-.05, .05), r, max(0, .9 * (1 - i / 10)), rnd.uniform(-.35, .35), .10 * (1 - i / 17) - .02 + rnd.uniform(0, .07)); z += r * 1.45 + .22 + rnd.uniform(0, .10)

# ── jaw arch
for sx in (-1, 1):
    pts = []
    for j in range(47):
        t = j / 46; y = -.5 + 8.6 * math.sin(t * math.pi * .53) ** 1.0; x = 3.7 * math.cos(t * math.pi * .5) ** .72 + .10 - .15 * t
        pts.append((sx * x, y, -23.4 - 1.5 * t + .8 * math.sin(t * 3.14)))
    bone(pts, lambda t: (.30 + .22 * math.exp(-((t - .10) / .07) ** 2) - .06 * t, .44 * (1 - .52 * t) + .25 * math.exp(-((t - .12) / .06) ** 2)), 22, None, .07, .35 * sx)

# ── cranium, rolled onto its side by the current
def skull():
    n, seg = 60, 40; vs, fs = [], []
    M = Matrix.Translation(V(-6.6, .55, -17.2)) @ Matrix.Rotation(.55, 4, 'Y') @ Matrix.Rotation(-.20, 4, 'X') @ Matrix.Rotation(.24, 4, 'Z')
    for i in range(n):
        t = i / (n - 1); L = -4.6 + 8.2 * t
        w = .16 + 1.05 * t ** .8 + 1.25 * math.exp(-((t - .80) / .085) ** 2) + .55 * math.exp(-((t - .93) / .06) ** 2); h = .16 + .42 * t + .62 * math.exp(-((t - .90) / .10) ** 2); 
        if t > .955: k_ = 1 - ((t - .955) / .045) ** 2 * .75; w *= k_; h *= k_
        cy = .55 * math.sin(t * 2.4)
        for k in range(seg):
            a = 2 * math.pi * k / seg; c, s = math.cos(a), math.sin(a); x = w * math.copysign(abs(c) ** .8, c); y = h * math.copysign(abs(s) ** .9, s)
            if s > 0: y -= .30 * h * math.exp(-(x / (w * .22 + .05)) ** 2) * (1 if t < .78 else .3)
            if .72 < t < .84: y -= .55 * h * math.exp(-((abs(x) - w * .72) / (.24 * w)) ** 2) * (1 if s > 0 else .4)
            p = V(x, cy + y, L); p += V(nz(p, .9, 3), nz(p, .9, 9), nz(p, .9, 15)) * .16 + V(nz(p, 3, 3), nz(p, 3, 9), 0) * .06; vs.append(M @ p)
    for i in range(n - 1):
        for k in range(seg): l = (k + 1) % seg; fs.append((i * seg + k, i * seg + l, (i + 1) * seg + l, (i + 1) * seg + k))
    fs.append(tuple(reversed(range(seg)))); fs.append(tuple((n - 1) * seg + k for k in range(seg))); put(vs, fs, .37)
skull()
# shoulder blade and flipper bones
vs, fs = [], []; n, m = 14, 18
for i in range(n):
    for j in range(m):
        t, a = i / (n - 1), -.95 + 1.9 * j / (m - 1); r = .25 + 1.75 * t * (1 - .12 * a * a); vs.append(V(5.6 + math.sin(a) * r, .20 + .30 * t + .12 * math.sin(a * 2) + .05 * nz((i, j, 0), .4), -9.8 - math.cos(a) * r))
o = len(vs); vs += [v - V(0, .07, 0) for v in vs]
for i in range(n - 1):
    for j in range(m - 1): a = i * m + j; fs += [(a, a + 1, a + m + 1, a + m), (o + a, o + a + m, o + a + m + 1, o + a + 1)]
for i in range(n - 1):
    for j, s in ((0, 1), (m - 1, 0)): a = i * m + j; fs.append((a, a + m, o + a + m, o + a) if s else (a, o + a, o + a + m, a + m))
for j in range(m - 1): a = (n - 1) * m + j; fs.append((a, a + 1, o + a + 1, o + a))
put(vs, fs, .7)
ob = make('bones', VS, FS, CS, 60)
bake_ao([ob], 1.8, 26, floor=0.0)
export(sys.argv[sys.argv.index('--') + 1], [ob])
