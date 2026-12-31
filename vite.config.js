import fs from 'node:fs'
import path from 'node:path'
import { defineConfig } from 'vite'

// dev only: lets the page save its own frames, for checking the art at full size
const shots = {
  name: 'shots', apply: 'serve',
  configureServer(s) {
    s.middlewares.use('/__shot', (req, res) => {
      const n = new URL(req.url, 'http://x').searchParams.get('name')?.replace(/[^\w-]/g, '') || 'shot'
      const dir = process.env.SHOTS || path.resolve('.shots')
      fs.mkdirSync(dir, { recursive: true })
      const chunks = []
      req.on('data', (c) => chunks.push(c)).on('end', () => { fs.writeFileSync(path.join(dir, `${n}.jpg`), Buffer.concat(chunks)); res.end('ok') })
    })
  },
}
export default defineConfig({
  base: './',
  plugins: [shots],
  server: { port: 5210, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500, assetsInlineLimit: 0 },
})
