// Dev server that works from any working directory.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
process.chdir(root)
const s = await createServer({ root })
await s.listen()
s.printUrls()
