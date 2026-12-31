// Packs dist/ into HADAL.html: one file that opens with a double-click, without a server or a network.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url)), dist = join(root, 'dist'), A = join(dist, 'assets')
const b64 = (f) => readFileSync(f).toString('base64')
let html = readFileSync(join(dist, 'index.html'), 'utf8')
const files = readdirSync(A)
const css = files.filter((f) => f.endsWith('.css')).map((f) => readFileSync(join(A, f), 'utf8')).join('\n')
  .replace(/url\((?:\.\/|\.\.\/assets\/)?([^)"']+?\.woff2)\)/g, (_, f) => `url(data:font/woff2;base64,${b64(join(A, f))})`)
  .replace(/,\s*url\([^)]+?\.woff\)\s*format\(["']?woff["']?\)/g, '')
const js = files.filter((f) => f.endsWith('.js'))
if (js.length !== 1) throw new Error(`expected one script, found ${js.length}`)
const models = Object.fromEntries(readdirSync(join(dist, 'models')).filter((f) => f.endsWith('.glb')).map((f) => [f.slice(0, -4), b64(join(dist, 'models', f))]))
const safe = (s) => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--')
html = html.replace(/<link rel="stylesheet"[^>]*>/g, '').replace(/<script type="module"[^>]*><\/script>/g, '').replace(/href="[^"]*favicon\.svg"/, () => `href="data:image/svg+xml;base64,${b64(join(dist, 'favicon.svg'))}"`)
html = html.replace('</head>', () => `<style>${css}</style></head>`)
html = html.replace('</body>', () => `<script>globalThis.__HADAL_MODELS=${JSON.stringify(models)}</script><script type="module">${safe(readFileSync(join(A, js[0]), 'utf8'))}</script></body>`)
if (/(src|href)="\.?\/?assets\//.test(html)) throw new Error('an asset was left outside the file')
writeFileSync(join(root, 'HADAL.html'), html)
console.log(`HADAL.html ${(html.length / 1048576).toFixed(1)} MB`)
