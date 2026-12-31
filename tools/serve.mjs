// Serves dist/ on this computer only and opens the browser. No dependencies.
import { createServer } from 'node:http'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'

const root = join(fileURLToPath(new URL('..', import.meta.url)), 'dist')
if (!existsSync(join(root, 'index.html'))) { console.error('dist/ yok. Once: npm install && npm run build'); process.exit(1) }
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.json': 'application/json' }

const server = createServer((req, res) => {
  let p
  try { p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)) } catch { res.writeHead(400).end(); return }
  let f = join(root, p)
  if (f !== root && !f.startsWith(root + sep)) { res.writeHead(403).end(); return }
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html')
  if (!existsSync(f)) { res.writeHead(404).end('404'); return }
  res.writeHead(200, { 'content-type': MIME[extname(f)] ?? 'application/octet-stream', 'content-length': statSync(f).size, 'cache-control': 'no-cache' })
  if (req.method === 'HEAD') res.end(); else createReadStream(f).pipe(res)
})
let port = Number(process.env.PORT) || 5317
server.on('error', (e) => { if (e.code === 'EADDRINUSE' && port < 5340) server.listen(++port, '127.0.0.1'); else throw e })
server.on('listening', () => {
  const url = `http://localhost:${port}/`
  console.log(`\n  HADAL  ${url}\n\n  Kapatmak icin bu pencereyi kapat.\n`)
  if (process.argv.includes('--no-open') || process.env.HADAL_NO_OPEN) return
  const [c, a] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]]
  spawn(c, a, { stdio: 'ignore', detached: true }).unref()
})
server.listen(port, '127.0.0.1')
