// The dive, measured in viewport heights of scroll ("units"). World y is metres below the swell,
// compressed: the scenery between two stops is only as long as it is interesting.
export const AT = { surface: 0, walls: 2.7, twilight: 5.2, midnight: 7.0, fall: 9.8, worlds: 13.0, trench: 17.4, bottom: 20.6, end: 22.2 }
export const TOTAL = AT.end

export const STOPS = [
  { id: 'surface', at: 0, m: 0 },
  { id: 'walls', at: 3.7, m: 60 },
  { id: 'twilight', at: 6.0, m: 700 },
  { id: 'midnight', at: 8.4, m: 1000 },
  { id: 'fall', at: 11.0, m: 4200 },
  { id: 'worlds', at: 13.75, m: 5000 },
  { id: 'trench', at: 18.6, m: 7500 },
  { id: 'bottom', at: AT.end, m: 10935 },
]

const DEPTH = [
  [0, 0], [2.25, 0], [2.7, 5], [3.3, 30], [5.2, 200], [7.0, 1000], [9.8, 3900], [10.4, 4200], [12.4, 4200],
  [13.0, 4600], [16.55, 6000], [17.4, 6500], [19.35, 8336], [20.6, 10700], [21.1, 10935], [22.2, 10935],
]
/** scroll units → the real depth shown to the visitor */
export function depthAt(s) {
  if (s <= DEPTH[0][0]) return 0
  for (let i = 1; i < DEPTH.length; i++) {
    const [b, vb] = DEPTH[i]
    if (s <= b) {
      const [a, va] = DEPTH[i - 1]
      return va + (vb - va) * ((s - a) / (b - a))
    }
  }
  return 10935
}
/** absolute pressure in atmospheres (sea water, slightly compressible) */
export const pressureAt = (m) => 1 + (m * 1.0175 * (1 + m * 2.35e-6)) / 10.33

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const lerp = (a, b, t) => a + (b - a) * t
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
/** rises over [a,b], falls over [c,d] */
export const bump = (x, a, b, c, d) => smooth(a, b, x) * (1 - smooth(c, d, x))
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt))
