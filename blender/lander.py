"""HADAL-2, a free-fall deep-sea lander. Built like the real ones: buoyancy is glass spheres in
ribbed plastic hats, everything else is titanium, and three steel weights bring it down."""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(__file__))
from kit import *
reset(); k = Kit(); rnd = random.Random(4)
LET = {
 'H': (26, [(0,0),(8.5,0),(8.5,12.5),(17.5,12.5),(17.5,0),(26,0),(26,32),(17.5,32),(17.5,19.5),(8.5,19.5),(8.5,32),(0,32)], []),
 'A': (28, [(7,0),(21,0),(28,7),(28,32),(19.5,32),(19.5,24),(8.5,24),(8.5,32),(0,32),(0,7)], [[(10.5,7),(17.5,7),(19.5,9),(19.5,17),(8.5,17),(8.5,9)]]),
 'D': (26, [(0,0),(18,0),(26,8),(26,24),(18,32),(0,32)], [[(8.5,7),(14.5,7),(17.5,10),(17.5,22),(14.5,25),(8.5,25)]]),
 'L': (22, [(0,0),(8.5,0),(8.5,25),(22,25),(22,32),(0,32)], []),
}
def word(mat, M, w, depth=.004):
    tot = 162; sc = w / tot; x = -tot / 2
    for ch in 'HADAL':
        W, o, hs = LET[ch]; f = lambda p: [((a + x) * sc, (16 - b) * sc) for a, b in p]
        k.prism(mat, f(o), [f(h) for h in hs], depth, M); x += W + 8

# ── frame: four posts leaning in, three hoops, X-braces
B, T, yb, yt = 1.02, .74, -1.62, 1.42
post = lambda sx, sz, y: (sx * (B + (T - B) * (y - yb) / (yt - yb)), y, sz * (B + (T - B) * (y - yb) / (yt - yb)))
S4 = [(1, 1), (-1, 1), (-1, -1), (1, -1)]
for sx, sz in S4:
    k.tube('frame', [post(sx, sz, yb), post(sx, sz, yt)], .046, 16, seed=rnd.random())
    for y in (-1.18, -.36, .18, 1.36):       # clamps
        p = V(post(sx, sz, y)); d = V(post(sx, sz, y + .1)) - p
        k.cyl('ti', p - d * .45, p + d * .45, .062, 18, .006)
        k.bolts('ti', p + V(sx, 0, sz).normalized() * .060, V(sx, 0, sz), .022, 2, .009, .012)
def hoop(y, r=.036, ins=0):
    c = [V(post(sx, sz, y)) * 1 for sx, sz in S4]; pts = []
    for i in range(4):
        a, b, d = c[i - 1], c[i], c[(i + 1) % 4]; q = .16
        p1, p2 = b.lerp(a, q), b.lerp(d, q)
        for j in range(7):
            t = j / 6; pts.append(p1 * (1 - t) ** 2 + b * 2 * t * (1 - t) + p2 * t * t)
    k.tube('frame', pts, r, 14, closed=True, seed=rnd.random())
for y in (-1.18, -.36, .18, 1.36): hoop(y)
for i in range(4):
    a, b = S4[i], S4[(i + 1) % 4]
    k.tube('frame', [post(*a, -1.18), post(*b, -.36)], .020, 10); k.tube('frame', [post(*b, -1.18), post(*a, -.36)], .020, 10)
for z in (-.42, 0, .42): k.tube('frame', [(-.93, -.36, z), (.93, -.36, z)], .026, 10)
for x in (-.45, .45): k.tube('frame', [(x, .18, -.86), (x, .18, .86)], .026, 10)

# ── feet and ballast
for sx, sz in S4:
    p = V(post(sx, sz, yb)); k.lathe('frame', [(.05, .10), (.055, .04), (.17, .0), (.175, -.02), (.17, -.045), (.02, -.05)][::-1], Matrix.Translation(p), 28)
    k.bolts('ti', p + V(0, .0, 0), (0, 1, 0), .12, 6, .011, .03)
for i, (x, z) in enumerate([(0, .74), (-.70, -.36), (.70, -.36)]):
    k.cyl('ti', (x, -1.17, z), (x, -1.02, z), .05, 16); k.tube('ti', [(x, -1.17, z), (x, -1.30, z)], .013, 8)
    for j in range(4): k.lathe('ballast', [(.05, 0), (.205, 0), (.215, .008), (.215, .05), (.205, .058), (.05, .058)], Matrix.Translation(V(x + rnd.uniform(-.008, .008), -1.36 - j * .062, z)), 30, rnd.random())
    k.tube('ballast', [(x, -1.62, z), (x, -1.28, z)], .02, 10)

# ── glass spheres in ribbed hats: two rings of six
def hat(c, d, sd):
    M = aim(c, d)
    prof = [(math.cos(a) * .262, .030 + math.sin(a) * .245) for a in [i / 14 * math.pi / 2 for i in range(15)]]
    rib = lambda a, t: 1 + (.045 * max(0, math.cos(a * 9)) ** 5) * (1 if t < .93 else 0) * min(1, (1 - t) * 6)
    for flip in (0, 1):
        F = M @ (Matrix.Rotation(math.pi, 4, 'X') if flip else Matrix.Identity(4))
        k.lathe('hat', [(.262, .004), (.312, .004), (.318, .010), (.318, .026), (.312, .032), (.270, .032)] + prof[1:], F, 72, sd, rib_wrap(rib))
        k.lathe('hat', [(.0001, .292), (.034, .290), (.036, .280), (.036, .262)][::-1], F, 18, sd)
        for i in range(9):
            a = 2 * math.pi * (i + .5) / 9; p = F @ V(math.cos(a) * .294, .032, math.sin(a) * .294)
            k.lathe('ti', [(.012, 0), (.012, .008), (.009, .011)], aim(p, F.to_3x3() @ V(0, 1, 0)), 6)
    k.tube('black', [M @ V(math.cos(a) * .300, 0, math.sin(a) * .300) for a in [i / 40 * 2 * math.pi for i in range(40)]], .009, 6, closed=True)
def rib_wrap(f): return lambda a, t: f(a, max(0, (t - .27) / .73)) if t > .27 else 1
for tier, y in enumerate((.50, 1.06)):
    for i in range(6):
        a = math.radians(60 * i + (30 if tier else 0)); r = .585 if tier == 0 else .545
        hat((math.sin(a) * r, y, math.cos(a) * r), (math.sin(a), (.10 if tier else -.05), math.cos(a)), .1 + .8 * rnd.random())
k.tube('frame', [(0, .18, 0), (0, 1.72, 0)], .05, 16)
for y in (.78, 1.34): k.tube('frame', [(math.sin(a) * .70, y, math.cos(a) * .70) for a in [i / 48 * 2 * math.pi for i in range(48)]], .018, 8, closed=True)

# ── crown: bail, shackle, strobe, antenna, flag
k.bend('frame', [(-.70, 1.36, 0), (-.40, 1.72, 0), (.40, 1.72, 0), (.70, 1.36, 0)], .034, .16, 14)
k.bend('frame', [(0, 1.36, -.70), (0, 1.72, -.40), (0, 1.72, .40), (0, 1.36, .70)], .034, .16, 14)
k.tube('ti', [(math.sin(a) * .085, 1.84 + math.cos(a) * .10, 0) for a in [i / 28 * 2 * math.pi for i in range(28)]], .021, 12, closed=True)
k.cyl('black', (.36, 1.56, .30), (.36, 1.78, .30), .034, 18); k.lathe('lens', [(.034, 0), (.034, .07), (.026, .095), (.0001, .105)], Matrix.Translation(V(.36, 1.78, .30)), 18)
k.tube('ti', [(.36, 1.32, .30), (.36, 1.58, .30)], .012, 8)
k.tube('black', [(-.40, 1.36, -.34), (-.40, 2.30, -.34)], .010, 8); k.cyl('ti', (-.40, 1.34, -.34), (-.40, 1.52, -.34), .022, 14)
fl = [(0, 0), (.40, -.02), (.40, .24), (0, .26)]
n = 12; vs, fs = [], []
for i in range(n + 1):
    for j in range(5):
        t = i / n; vs.append((-.39 + t * .44, 2.02 + j / 4 * .25 - .02 * t, -.34 + math.sin(t * 5.5) * .045 * t))
for i in range(n):
    for j in range(4): a = i * 5 + j; fs.append((a, a + 5, a + 6, a + 1))
k.m('flag').add(vs, fs)

# ── instrument deck: titanium housings with bolted ends and pig-tails
def housing(a, b, r, sd=.5):
    a, b = V(a), V(b); d = (b - a).normalized(); L = (b - a).length
    k.lathe('ti', [(r * .5, 0), (r * 1.12, 0), (r * 1.14, .006), (r * 1.14, .040), (r * 1.12, .046), (r, .048), (r, L - .048), (r * 1.12, L - .046), (r * 1.14, L - .040), (r * 1.14, L - .006), (r * 1.12, L), (r * .5, L)], aim(a, d), 40, sd)
    for p, s in ((a, -1), (b, 1)):
        k.bolts('ti', p, d * s, r * .95, 10, .010, .012); M = aim(p, d * s)
        for j in range(3):
            q = M @ V(math.cos(j * 2.1 + .5) * r * .42, 0, math.sin(j * 2.1 + .5) * r * .42)
            k.cyl('black', q, q + d * s * .075, .020, 12, .004); k.cyl('ti', q, q + d * s * .022, .028, 6, .002)
    for t in (.2, .8):
        p = a.lerp(b, t); k.tube('black', [p + (aim(V(0,0,0), d) @ V(math.cos(q) * (r + .007), 0, math.sin(q) * (r + .007))) for q in [i / 32 * 6.2832 for i in range(32)]], .011, 6, closed=True)
housing((-.62, -.20, .42), (.62, -.20, .42), .125); housing((-.62, -.20, 0), (.62, -.20, 0), .125); housing((-.62, -.20, -.42), (.62, -.20, -.42), .125)
housing((-.34, -.86, -.30), (.42, -.86, -.30), .165); k.tube('frame', [(-.98, -1.0, -.30), (.98, -1.0, -.30)], .024, 10)
for sx in (-1, 1):
    for z, y in ((.42, -.2), (0, -.2), (-.42, -.2)):
        k.cable('cable', (sx * .70, y, z), (sx * .52, .28, z * .8), -.02, .013); k.cable('cable', (sx * .69, y - .03, z), (sx * .60, -.80, -.30 + z * .1), .10, .012)
# water sampling bottles at the back
for i in range(5):
    x = -.52 + i * .26; z = -.98
    k.cyl('pvc', (x, -.98, z), (x, -.42, z), .078, 26, .006, rnd.random())
    for y, s in ((-.98, -1), (-.42, 1)):
        k.lathe('black', [(.085, 0), (.088, .02), (.06, .055), (.02, .065)], aim((x, y, z), (0, s, 0)), 22)
    k.cable('cable', (x, -.35, z - .02), (x, -1.05, z - .06), .0, .006, wob=.02)
k.tube('frame', [(-.78, -.55, -.90), (.78, -.55, -.90)], .02, 10); k.tube('frame', [(-.78, -.86, -.90), (.78, -.86, -.90)], .02, 10)

# ── name boards
for sz in (1, -1):
    M = Matrix.Translation(V(0, -.09 + .27, sz * .885)) @ (Matrix.Identity(4) if sz > 0 else Matrix.Rotation(math.pi, 4, 'Y'))
    if sz > 0:
        k.box('board', (0, .20, .885), (1.16, .235, .018), .006); word('ink', M @ Matrix.Translation(V(0, .02, .0092)), .98)
        for x in (-.52, .52): k.bolts('ti', (x, .28, .894), (0, 0, 1), .0001, 1, .012, .008); k.bolts('ti', (x, .12, .894), (0, 0, 1), .0001, 1, .012, .008)

# ── lamp bar: four LED heads on brackets
k.bend('frame', [(-.70, .84, .62), (-.78, 1.02, 1.18), (.78, 1.02, 1.18), (.70, .84, .62)], .028, .14, 12)
def lamp(x, y, z, yaw, pitch):
    d = V(math.sin(yaw) * math.cos(pitch), math.sin(pitch), math.cos(yaw) * math.cos(pitch)); c = V(x, y, z); M = aim(c, d)
    fins = [(.05, -.13)] + sum([[(.082, -.12 + i * .024), (.082, -.108 + i * .024), (.066, -.106 + i * .024), (.066, -.098 + i * .024)] for i in range(4)], []) + [(.09, .0), (.094, .008), (.094, .055), (.088, .062), (.076, .062), (.072, .040)]
    k.lathe('black', fins, M, 32); k.lathe('lens', [(.0001, .046), (.04, .046), (.0725, .041)][::-1], M, 32, b=1.0)
    k.bolts('ti', M @ V(0, .062, 0), d, .083, 8, .006, .006)
    k.tube('ti', [M @ V(-.098, .02, 0), M @ V(-.108, -.05, 0), M @ V(0, -.15, 0), M @ V(.108, -.05, 0), M @ V(.098, .02, 0)], .010, 8)
    k.cable('cable', M @ V(0, -.13, 0), (x * .8, .86, .60), .10, .010)
for x, yw in ((-.60, -.16), (-.21, -.05), (.21, .05), (.60, .16)): lamp(x, 1.02 + .10, 1.24, yw, -.10)

# ── camera in a dome port
k.cyl('ti', (0, .62, .86), (0, .62, 1.12), .105, 36); k.lathe('ti', [(.118, 0), (.120, .008), (.120, .035), (.100, .042)], aim((0, .62, 1.10), (0, 0, 1)), 36); k.bolts('ti', (0, .62, 1.138), (0, 0, 1), .109, 12, .006, .008)
k.lathe('lens', [(math.cos(a) * .096, math.sin(a) * .088) for a in [i / 10 * math.pi / 2 for i in range(11)]], aim((0, .62, 1.138), (0, 0, 1)), 32); k.lathe('black', [(.09, 0), (.05, .01), (.045, .055), (.0001, .056)], aim((0, .62, 1.12), (0, 0, 1)), 24)
k.tube('frame', [(0, .62, .5), (0, .62, .88)], .03, 12); k.cable('cable', (0, .55, .88), (.05, -.12, .52), .06, .014)

# ── bait boom with a scale bar: what the snailfish come for
k.bend('frame', [(0, -1.18, .96), (0, -1.10, 1.45), (0, -1.36, 2.35)], .026, .3, 12)
for i in range(8): k.box('white' if i % 2 else 'black', (-.35 + i * .10, -1.375, 2.38), (.10, .036, .036), .003)
k.cable('cable', (-.05, -1.38, 2.30), (.05, -1.38, 2.30), .20, .008); 
vs = []; 
k.lathe('bait', [(.0001, 0), (.05, .012), (.082, .05), (.088, .10), (.06, .15), (.02, .18)], Matrix.Translation(V(0, -1.62, 2.30)), 24, .3, lambda a, t: 1 + .16 * math.sin(a * 5 + t * 7) * math.sin(t * 3.1))

# ── cup cage, front right: see scenes/Cup.js for what sits in it
cx, cy, cz = .66, -.62, 1.02
for y in (0, .13, .26): k.tube('wire', [(cx + math.sin(a) * .135, cy + y, cz + math.cos(a) * .135) for a in [i / 32 * 6.2832 for i in range(32)]], .0045, 6, closed=True)
for i in range(10):
    a = i / 10 * 6.2832; k.tube('wire', [(cx + math.sin(a) * .135, cy + .26 if i in (4, 5, 6) else cy + .06, cz + math.cos(a) * .135), (cx + math.sin(a) * .135, cy, cz + math.cos(a) * .135), (cx, cy - .005, cz)], .004, 6)
k.tube('ti', [(cx - .05, cy + .13, cz - .13), (cx - .02, cy + .13, cz - .32)], .014, 8); k.tube('ti', [(cx - .05, cy, cz - .13), (cx - .02, cy, cz - .32)], .014, 8)

obs = k.objects()
bake_ao(obs, .7, 30)
export(sys.argv[sys.argv.index('--') + 1], obs)
