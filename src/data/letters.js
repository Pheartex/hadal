// The wordmark, drawn once. The same outlines are the logo in the page, the concrete blocks in
// the sea and the foam map around them. Units: metres; x right, y down the page (z in the world).
export const CAP = 32
export const LETTERS = [
  { ch: 'H', w: 26, outline: [[0, 0], [8.5, 0], [8.5, 12.5], [17.5, 12.5], [17.5, 0], [26, 0], [26, 32], [17.5, 32], [17.5, 19.5], [8.5, 19.5], [8.5, 32], [0, 32]], holes: [] },
  { ch: 'A', w: 28, outline: [[7, 0], [21, 0], [28, 7], [28, 32], [19.5, 32], [19.5, 24], [8.5, 24], [8.5, 32], [0, 32], [0, 7]], holes: [[[10.5, 7], [17.5, 7], [19.5, 9], [19.5, 17], [8.5, 17], [8.5, 9]]] },
  { ch: 'D', w: 26, outline: [[0, 0], [18, 0], [26, 8], [26, 24], [18, 32], [0, 32]], holes: [[[8.5, 7], [14.5, 7], [17.5, 10], [17.5, 22], [14.5, 25], [8.5, 25]]] },
  { ch: 'A', w: 28, outline: [[7, 0], [21, 0], [28, 7], [28, 32], [19.5, 32], [19.5, 24], [8.5, 24], [8.5, 32], [0, 32], [0, 7]], holes: [[[10.5, 7], [17.5, 7], [19.5, 9], [19.5, 17], [8.5, 17], [8.5, 9]]] },
  { ch: 'L', w: 22, outline: [[0, 0], [8.5, 0], [8.5, 25], [22, 25], [22, 32], [0, 32]], holes: [] },
]
export const GAP = 8
export const WIDTH = LETTERS.reduce((a, l) => a + l.w, 0) + GAP * (LETTERS.length - 1)
let x = -WIDTH / 2
for (const l of LETTERS) { l.x = x; x += l.w + GAP }
/** The slot between D and the second A, where the machine goes down. */
export const SLOT_X = LETTERS[2].x + LETTERS[2].w + GAP / 2

/** Signed distance (metres, negative inside the concrete) at world x,z. */
export function letterSDF(px, pz) {
  let best = 1e9, inside = false
  for (const l of LETTERS) {
    const lx = px - l.x, ly = pz + CAP / 2
    if (lx < -60 || lx > l.w + 60) continue
    let c = false
    for (const poly of [l.outline, ...l.holes]) {
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [x1, y1] = poly[i], [x2, y2] = poly[j]
        const dx = x2 - x1, dy = y2 - y1
        const t = Math.min(1, Math.max(0, ((lx - x1) * dx + (ly - y1) * dy) / (dx * dx + dy * dy)))
        best = Math.min(best, Math.hypot(lx - x1 - dx * t, ly - y1 - dy * t))
        if (y1 > ly !== y2 > ly && lx < ((x2 - x1) * (ly - y1)) / (y2 - y1) + x1) c = !c
      }
    }
    if (c) inside = true
  }
  return inside ? -best : best
}

/** SVG path data of the whole word, 0..WIDTH × 0..32 */
export function wordmarkPath() {
  return LETTERS.map((l) => [l.outline, ...l.holes].map((p) => `M${p.map(([a, b]) => `${(a + l.x + WIDTH / 2).toFixed(2)} ${b}`).join('L')}Z`).join('')).join('')
}
