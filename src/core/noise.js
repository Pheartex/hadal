// Small seeded gradient noise for geometry built at load time.
const P = new Uint8Array(512)
{
  let s = 1337
  const p = [...Array(256).keys()]
  for (let i = 255; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1); [p[i], p[j]] = [p[j], p[i]] }
  for (let i = 0; i < 512; i++) P[i] = p[i & 255]
}
const f = (t) => t * t * t * (t * (t * 6 - 15) + 10)
const l = (a, b, t) => a + (b - a) * t
const g = (h, x, y, z) => { h &= 15; const u = h < 8 ? x : y, v = h < 4 ? y : h === 12 || h === 14 ? x : z; return (h & 1 ? -u : u) + (h & 2 ? -v : v) }
export function noise3(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z)
  x -= X; y -= Y; z -= Z
  const a = X & 255, b = Y & 255, c = Z & 255, u = f(x), v = f(y), w = f(z)
  const A = P[a] + b, AA = P[A] + c, AB = P[A + 1] + c, B = P[a + 1] + b, BA = P[B] + c, BB = P[B + 1] + c
  return l(l(l(g(P[AA], x, y, z), g(P[BA], x - 1, y, z), u), l(g(P[AB], x, y - 1, z), g(P[BB], x - 1, y - 1, z), u), v),
    l(l(g(P[AA + 1], x, y, z - 1), g(P[BA + 1], x - 1, y, z - 1), u), l(g(P[AB + 1], x, y - 1, z - 1), g(P[BB + 1], x - 1, y - 1, z - 1), u), v), w)
}
export function fbm(x, y, z, o = 5, gain = 0.5) { let s = 0, a = 1, t = 0; for (let i = 0; i < o; i++) { s += a * noise3(x, y, z); t += a; a *= gain; x *= 2.03; y *= 2.01; z *= 2.02 } return s / t }
export function ridged(x, y, z, o = 5, gain = 0.5) { let s = 0, a = 1, t = 0, w = 1; for (let i = 0; i < o; i++) { let n = 1 - Math.abs(noise3(x, y, z)) * 1.6; n = Math.max(0, n); n *= n; s += a * n * w; w = Math.min(1, n * 1.8); t += a; a *= gain; x *= 2.07; y *= 2.03; z *= 2.05 } return s / t }
