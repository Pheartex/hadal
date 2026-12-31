"""Four animals of the deep, lofted from measured profiles. uv.x runs nose to tail (the swimming
wave in the shader travels along it), uv.y runs round the body. Colour: r AO, g seed, b tissue
(0 body, .5 fin membrane, 1 eye), a unused."""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(__file__))
from kit import *
reset()
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(max(0, min(1, (x - a) / (b - a))))
g = lambda x, c, w: math.exp(-((x - c) / w) ** 2)
def lerpk(K, t):
    for (a, *va), (b, *vb) in zip(K, K[1:]):
        if t <= b: q = (t - a) / (b - a); q = q * q * (3 - 2 * q); return [x + (y - x) * q for x, y in zip(va, vb)]
    return list(K[-1][1:])
class M:
    def __init__(s): s.v, s.f, s.c, s.u = [], [], [], []
    def grid(s, fn, n, m, wrap, b=0.0, seed=.5):
        o = len(s.v)
        for i in range(n):
            for j in range(m):
                p, uv = fn(i / (n - 1), j / (m if wrap else m - 1)); s.v.append(p); s.u.append(uv); s.c.append((1, seed, b, 1))
        for i in range(n - 1):
            for j in range(m if wrap else m - 1): k = (j + 1) % m; s.f.append((o + i * m + j, o + i * m + k, o + (i + 1) * m + k, o + (i + 1) * m + j))
    def ball(s, c, r, u, b=1.0, n=10, sq=(1, 1, 1)):
        s.grid(lambda a, q: ((c[0] + math.sin(a * math.pi) * math.cos(q * 6.2832) * r * sq[0], c[1] + math.cos(a * math.pi) * r * sq[1], c[2] + math.sin(a * math.pi) * math.sin(q * 6.2832) * r * sq[2]), (u, .5)), n, 16, True, b)
    def done(s, name): return make(name, s.v, s.f, s.c, 0, s.u)

# ── snailfish: a tadpole of jelly and cartilage. nose at +z .5, tail at -z
K = [(0, .012, .012, .000), (.025, .052, .040, .000), (.07, .086, .068, .004), (.16, .108, .098, .008), (.25, .104, .104, .004), (.36, .078, .086, .002), (.55, .045, .056, .004), (.78, .022, .030, .006), (1, .003, .006, .008)]
fish = M()
def body(t, q):
    w, h, y = lerpk(K, t); a = q * 6.2832; c, s = math.cos(a), math.sin(a); x = w * math.copysign(abs(c) ** .92, c); yy = h * s
    if s < 0: yy *= 1 + .16 * g(t, .22, .10)                       # soft belly
    m = g(t, .035, .022) * g(s, -.28, .20); x *= 1 - .16 * m; yy += .004 * m        # mouth crease
    x += .010 * g(t, .055, .02) * g(s, -.45, .2) * math.copysign(1, c)              # lip
    yy += .010 * g(t, .085, .03) * g(abs(c), .7, .25) * (s > 0)                      # brow
    return (x, y + yy, .5 - t), (t, q)
fish.grid(body, 84, 40, True)
for sx in (-1, 1): fish.ball((sx * .067, .034, .5 - .082), .0125, .082, 1.0)
def dorsal(sg, t0, hh):
    def f(i, j):
        t = t0 + (1.0 - t0) * i; w, h, y = lerpk(K, t); e = hh * sm(0, .22, i) * (1 - .25 * i) * (1 - .55 * sm(.93, 1, i)); e *= 1 + .06 * math.sin(i * 150)
        return (.0, y + sg * (h * .92 + e * j), .5 - t - .03 * j * (1 + i)), (t, j)
    fish.grid(f, 90, 7, False, .5)
dorsal(1, .30, .052); dorsal(-1, .36, .046)
def tail(i, j): t = 1 + .10 * i; return (.0, .008 + (j - .5) * .055 * (1 - .4 * i), .5 - t), (min(1, .97 + .03 * i), j)
fish.grid(tail, 8, 9, False, .5)
for sx in (-1, 1):
    def pect(i, j, sx=sx):
        a = -2.15 + 2.45 * j; L = .175 * (1 - .55 * g(j, .30, .10) + .25 * g(j, .12, .10)); L *= 1 + .05 * math.cos(j * 26 * 6.2832); r = .012 + L * i
        dx = .096 + r * .62 * (.75 + .25 * math.cos(a)) ; dy = -.028 + math.sin(a) * r * .80 + .02; dz = .5 - .205 - r * (.55 + .35 * math.cos(a)) 
        return (sx * dx, dy - .02 * i * i, dz), (.205 + .10 * i, j)
    fish.grid(pect, 12, 79, False, .5)
fo = fish.done('snailfish')

# ── dumbo octopus
def cr(K, t):
    """smooth curve through the profile points"""
    n = len(K); i = max(1, next((j for j in range(1, n) if t <= K[j][0]), n - 1)); p0, p1, p2, p3 = K[max(0, i - 2)], K[i - 1], K[i], K[min(n - 1, i + 1)]; h = p2[0] - p1[0]; q = (t - p1[0]) / h; out = []
    for k in range(1, len(K[0])):
        m1 = (p2[k] - p0[k]) / (p2[0] - p0[0]); m2 = (p3[k] - p1[k]) / (p3[0] - p1[0]); q2, q3 = q * q, q ** 3
        out.append((2 * q3 - 3 * q2 + 1) * p1[k] + (q3 - 2 * q2 + q) * h * m1 + (-2 * q3 + 3 * q2) * p2[k] + (q3 - q2) * h * m2)
    return out
oct_ = M(); PR = [(.12, .128, .325), (.20, .170, .262), (.28, .182, .180), (.36, .166, .100), (.44, .158, .035), (.56, .205, -.030), (.72, .300, -.085), (.88, .392, -.135), (1, .446, -.185)]
def prof(i):
    if i < .12: a = i / .12 * math.pi / 2; return .128 * math.sin(a) ** .9, .325 + .062 * math.cos(a)
    return cr(PR, i)
def skirt(inner):
    def f(i, q):
        r, y = prof(i); a = q * 6.2832; arm = .5 + .5 * math.cos(a * 8); k = sm(.44, 1, i)
        r *= 1 + k * (.24 * arm ** 2 - .15 * (1 - arm) ** 1.5); y += k * (-.030 * (1 - arm) + .055 * k * arm); rib = arm ** 7; th = (.004 + .026 * rib) * sm(.40, .62, i)
        off = -th if inner else th * .7; return (math.cos(a) * (r + off * .5), y + off, math.sin(a) * (r + off * .5)), (i, q)
    return f
oct_.grid(skirt(False), 90, 160, True)
o = len(oct_.v); oct_.grid(lambda i, q: skirt(True)(.42 + .58 * i, q), 40, 160, True, .25)
a0 = 89 * 160; b0 = o + 39 * 160
for j in range(160): k_ = (j + 1) % 160; oct_.f.append((a0 + j, a0 + k_, b0 + k_, b0 + j))
for sx in (-1, 1): oct_.ball((sx * .128, .080, .098), .036, .3, 1.0, 14)
for sx in (-1, 1):
    def ear(i, q, sx=sx):
        a = q * 6.2832; L = .30 * i; w = .030 * (1 - i) + .115 * math.sin(min(1, i ** .8) * math.pi) ** .62; th = .020 * (1 - i) + .003
        return (sx * (.135 + L * .90), .225 + L * .52 + math.cos(a) * w * .92, -.015 - .10 * i * i + math.sin(a) * th - math.cos(a) * w * .35), (i, q)
    oct_.grid(ear, 26, 26, True, .75)
oo = oct_.done('dumbo')

# ── giant amphipod: a shrimp-like scavenger made of overlapping plates. nose +z
am = M(); N = 13; C = []
for i in range(N + 1):
    t = i / N; a = -.35 + 2.15 * t; C.append(V(0, .30 * math.sin(a) * .9 - .02, .42 * math.cos(a * .82) - .06))
for i in range(N):
    t = i / N; p, q = C[i], C[i + 1]; d = (q - p).normalized(); up = V(1, 0, 0).cross(d).normalized() * -1
    h = .105 * math.sin(.35 + 2.45 * t) + .012; w = h * .66; L = (q - p).length * 1.30
    def seg(u, v, p=p, d=d, up=up, h=h, w=w, L=L, t=t):
        a = v * 6.2832; k = (.93 + .10 * u) * (1 if u < .9 else .97); s = math.sin(a); r = V(math.cos(a) * w * k, 0, 0) + up * (s * h * k * (1 if s > 0 else 1.25)); c = p + d * (L * u)
        return tuple(c + r), (t, v)
    am.grid(seg, 6, 22, True, 0, t)
am.ball(tuple(C[0] + V(0, .0, .012)), .062, .0, 0, 10, (.72, 1, .8))
for sx in (-1, 1):
    am.ball(tuple(C[0] + V(sx * .037, .018, .030)), .013, .02, 1.0, 8, (.6, 1.5, .8))
    def leg(base, pts, r):
        P = [V(b) for b in pts]
        def f(u, v):
            x = u * (len(P) - 1); i = min(len(P) - 2, int(x)); c = P[i].lerp(P[i + 1], x - i); a = v * 6.2832; rr = r * (1 - .75 * u); return (c.x + math.cos(a) * rr, c.y + math.sin(a) * rr * .6, c.z + math.sin(a) * rr), (.3 + .5 * u, v)
        am.grid(f, 14, 6, True, .5)
    for i in range(2, 9):
        p = C[i]; k = (i - 2) / 6; b = V(sx * .05, p.y - .07, p.z); sw = .16 * (k - .35)
        leg(0, [b, b + V(sx * .045, -.075, -sw * .6), b + V(sx * .055, -.165 - .03 * k, -sw * 1.6), b + V(sx * .035, -.235 - .02 * k, -sw * 2.6 + .02)], .0095)
    for r_, l_ in ((.006, .42), (.005, .26)):
        b = C[0] + V(sx * .018, .035, .04); leg(0, [b, b + V(sx * .02, .05, l_ * .25), b + V(sx * .05, .06, l_ * .6), b + V(sx * .09, .02, l_)], r_)
    for i in range(10, 13): p = C[i]; leg(0, [p, p + V(sx * .02, -.03, -.05), p + V(sx * .025, -.02, -.12)], .007)
ao = am.done('amphipod')

# ── a small silver fish for the shoal (nose +z)
KF = [(0, .004, .006, 0), (.05, .030, .040, 0), (.16, .052, .082, 0), (.34, .058, .108, -.004), (.60, .036, .070, 0), (.84, .012, .024, .003), (.93, .007, .018, .003)]
sf = M()
def fb(t, q): w, h, y = lerpk(KF, t * .93); a = q * 6.2832; c, s = math.cos(a), math.sin(a); return (w * c, y + h * s, .5 - t * .93), (t, q)
sf.grid(fb, 14, 10, True)
sf.grid(lambda i, j: ((.0, .003 + (j - .5) * (.03 + .22 * i), .5 - .91 - .13 * i * (1 - .55 * (1 - abs(j - .5) * 2))), (.9 + .1 * i, j)), 4, 7, False, .5)
sf.grid(lambda i, j: ((.0, .095 + .055 * j * (1 - i * .7), .16 - .22 * i - .06 * j), (.35 + .2 * i, j)), 6, 2, False, .5)
sf.grid(lambda i, j: ((.0, -.080 - .045 * j * (1 - i * .7), -.02 - .20 * i - .05 * j), (.55 + .2 * i, j)), 6, 2, False, .5)
for sx in (-1, 1): sf.ball((sx * .030, .018, .5 - .075), .016, .08, 1.0, 5)
so = sf.done('fish')
for o in (fo, oo, ao): bake_ao([o], .12, 18)
export(sys.argv[sys.argv.index('--') + 1], [fo, oo, ao, so])
