import '@fontsource-variable/anybody/wdth.css'
import '@fontsource-variable/instrument-sans/wdth.css'
import '@fontsource/caveat-brush/latin-400.css'
import '@fontsource/caveat-brush/latin-ext-400.css'
import './ui/style.css'
import { App } from './core/App.js'
import { TOTAL } from './data/timeline.js'

import { Loader, UI } from './ui/UI.js'
import { COPY } from './ui/copy.js'

// dev: ?cold behaves like a first visit, with nothing in the shader cache
if (import.meta.env.DEV && location.search.includes('cold')) {
  const o = WebGL2RenderingContext.prototype.shaderSource, k = Math.random()
  WebGL2RenderingContext.prototype.shaderSource = function (sh, src) { return o.call(this, sh, src.replace(/void main\(\)\s*\{/, `float cold_(float x){return x*${k};} void main(){ if(cold_(gl_VertexCold)>9.) return;`).replace('gl_VertexCold', '1.')) }
}
history.scrollRestoration = 'manual'
scrollTo(0, 0)
const loader = new Loader()
document.getElementById('track').style.height = `${(TOTAL + 1) * 100}vh`
let app
try {
  app = new App(document.getElementById('gl'))
} catch (e) {
  loader.fail(COPY[document.documentElement.lang]?.noGL ?? COPY.en.noGL)
  throw e
}
await Promise.all(['800 40px "Anybody Variable"', '500 17px "Instrument Sans Variable"', '40px "Caveat Brush"'].map((f) => document.fonts.load(f, 'AğışÇ')))
app.ui = new UI(app)
await app.load((k) => loader.set(k))
loader.done()
app.start()
if (import.meta.env.DEV) {
  window.__h = app
  // dev: write a frame to disk through the vite middleware
  window.__shot = async (name, s, n = 40, q = 0.92) => {
    if (s != null) app.jump(s, n)
    app.frame(0)
    const b = await new Promise((r) => app.canvas.toBlob(r, 'image/jpeg', q))
    await fetch(`/__shot?name=${name}`, { method: 'POST', body: b })
    return `${name} ${app.renderer.info.render.calls} calls ${(app.renderer.info.render.triangles / 1e3) | 0}k tris`
  }
}
if (import.meta.env.DEV) import('./dev.js').then((m) => Object.assign(window, { __doodle: () => m.doodle(app), __card: () => m.card(app), __finale: () => m.finale(app), __ride: (p) => m.ride(app, p), __room: (...a) => m.room(app, ...a), __silt: (...a) => m.silt(app, ...a), __cost: (...a) => m.cost(app, ...a) }))
if (import.meta.env.DEV) window.__go = (s) => { app.lenis.scrollTo(s * app.unit, { immediate: true, force: true }); app.s = app.target = s; return s }
