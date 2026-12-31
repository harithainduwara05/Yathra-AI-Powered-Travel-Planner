// The night road around the walker, drawn on the canvas `back` every frame: sky, hills, trees, lamps, wet road,
// splashes and the thought. figure.js adds the person, and glass.js their shadow, reflection and the rainy glass.
import { pose, project, SCREEN_SPEED, STRIDE_SECONDS, umbrellaPoint } from './walker'

const TAU = Math.PI * 2
export const BOX = { left: 0.5, right: 0.56, up: 1.34, down: 0.08 } // room around the feet, in figure heights
const LAMP_HEIGHT = 1.95
const LAMP_GAP = 2.7

function random(seed) {
  let s = seed
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function canvas(w, h) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w))
  c.height = Math.max(1, Math.round(h))
  return c
}

const mod = (a, n) => ((a % n) + n) % n
const ease = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t) }

function glow(ctx, x, y, r, rgb, alpha) {
  if (alpha <= 0.003) return
  const g = ctx.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, `rgba(${rgb},${alpha})`)
  g.addColorStop(0.25, `rgba(${rgb},${alpha * 0.42})`)
  g.addColorStop(0.6, `rgba(${rgb},${alpha * 0.1})`)
  g.addColorStop(1, `rgba(${rgb},0)`)
  ctx.fillStyle = g
  ctx.fillRect(x - r, y - r, r * 2, r * 2)
}

export class World {
  /** thought: [big, small] text the walker has in mind. failing: the street lamps lose power now and then. */
  constructor({ thought, failing }) {
    this.thought = thought
    this.failing = failing
    this.back = canvas(1, 1)
    this.rand = random(7)
    this.splashes = []
    this.bolt = null
    this.nextBolt = 4
    this.boltAt = -10
    this.time = 0
    this.state = { flash: 0, lamps: [], scroll: 0 }
  }

  resize(w, h) {
    this.w = this.back.width = Math.round(w)
    this.h = this.back.height = Math.round(h)
    const wide = w > h * 1.05
    this.size = wide ? Math.min(h * 0.5, w * 0.34) : Math.min(h * 0.33, w * 0.62) // the person's height
    this.personX = wide ? w * 0.6 : w * 0.42
    this.curb = wide ? h * 0.735 : h * 0.5 // far edge of the road
    this.feet = this.curb + this.size * 0.13
    this.paintStatic()
  }

  /** The parts that only move sideways are painted once, as strips that repeat. */
  paintStatic() {
    const { w, h, curb, size: S } = this
    const r = random(21)
    // Heavy, uneven cloud. Worked out per pixel on a small canvas: layering browser gradients leaves a visible grid.
    this.sky = canvas(w / 8, curb / 8)
    const { width: sw, height: sh } = this.sky
    const sky = this.sky.getContext('2d')
    const pixels = sky.createImageData(sw, sh)
    const clouds = Array.from({ length: 60 }, () => {
      const light = r() < 0.5
      return { x: r() * sw, y: r() * sh * 0.8, r: (0.08 + r() * 0.2) * Math.max(sw, sh), a: light ? 0.1 + r() * 0.16 : 0.12 + r() * 0.2, rgb: light ? [58, 80, 93] : [3, 6, 10] }
    })
    for (let y = 0; y < sh; y++) {
      const v = y / sh
      for (let x = 0; x < sw; x++) {
        const rgb = [5 + 25 * v, 8 + 36 * v, 13 + 39 * v]
        for (const c of clouds) {
          const d = ((x - c.x) ** 2 + ((y - c.y) * 1.7) ** 2) / (c.r * c.r)
          if (d > 4) continue
          const a = c.a * Math.exp(-d * 1.6)
          for (let k = 0; k < 3; k++) rgb[k] += (c.rgb[k] - rgb[k]) * a
        }
        pixels.data.set([...rgb.map((n) => n + r()), 255], (y * sw + x) * 4)
      }
    }
    sky.putImageData(pixels, 0, 0)

    // blur: out of focus like in a photo, by painting small and enlarging
    const strip = (height, paint, blur = 1) => {
      const layer = canvas(Math.max(w * 1.4, S * 5), height)
      paint(layer.getContext('2d'), layer.width, layer.height)
      if (blur === 1) return layer
      let small = layer
      for (let k = 2; k <= blur; k *= 2) {
        const next = canvas(layer.width / k, layer.height / k)
        const x = next.getContext('2d')
        x.imageSmoothingQuality = 'high'
        for (const dx of [-small.width, 0, small.width]) x.drawImage(small, 0, 0, small.width, small.height, (dx * next.width) / small.width, 0, next.width, next.height)
        small = next
      }
      while (small.width < layer.width) { // back up in small steps, or the enlarged pixels show as squares
        const next = canvas(Math.min(layer.width, small.width * 2), Math.min(layer.height, small.height * 2))
        const x = next.getContext('2d')
        x.imageSmoothingQuality = 'high'
        x.drawImage(small, 0, 0, next.width, next.height)
        small = next
      }
      return small
    }
    // Distant tea hills: whole waves only, so the strip joins up with itself
    const hills = (color, waves, base, seed) => (x, W, H) => {
      const o = random(seed)
      const parts = waves.map(([n, a]) => [n, a, o() * TAU])
      x.beginPath()
      x.moveTo(0, H)
      for (let i = 0; i <= W; i += 3) x.lineTo(i, H * base - parts.reduce((s, [n, a, p]) => s + a * H * Math.sin((i / W) * TAU * n + p), 0))
      x.lineTo(W, H)
      x.closePath()
      const f = x.createLinearGradient(0, 0, 0, H)
      f.addColorStop(0, color)
      f.addColorStop(1, '#1b2830')
      x.fillStyle = f
      x.fill()
    }
    this.hillsFar = strip(S * 0.95, hills('#111c24', [[1, 0.14], [2, 0.1], [5, 0.035], [11, 0.012]], 0.45, 3), 4)
    this.hillsNear = strip(S * 0.6, (x, W, H) => {
      hills('#0b141a', [[2, 0.13], [3, 0.1], [7, 0.04], [23, 0.012]], 0.5, 9)(x, W, H)
      const o = random(4)
      for (let i = 0; i < 16; i++) glow(x, o() * W, H * (0.62 + o() * 0.25), S * (0.012 + o() * 0.022), o() > 0.3 ? '255,190,110' : '190,215,235', 0.35 + o() * 0.4) // houses far away
    }, 4)
    this.trees = strip(S * 1.75, (x, W, H) => this.paintTrees(x, W, H), 4)
    this.wall = strip(S * 0.3, (x, W, H) => {
      const o = random(12)
      const f = x.createLinearGradient(0, H * 0.45, 0, H)
      f.addColorStop(0, '#1a2226')
      f.addColorStop(1, '#0a0f12')
      x.fillStyle = f
      x.fillRect(0, H * 0.48, W, H * 0.52)
      x.fillStyle = '#252f34'
      x.fillRect(0, H * 0.45, W, H * 0.06)
      for (let i = 0; i < 260; i++) { // damp stains and moss
        x.fillStyle = `rgba(${o() > 0.5 ? '4,7,8' : '44,60,52'},${o() * 0.22})`
        x.fillRect(o() * W, H * (0.5 + o() * 0.4), S * (0.004 + o() * 0.03), H * (0.04 + o() * 0.3))
      }
      x.strokeStyle = '#070d0c'
      for (let i = 0; i < W / (S * 0.006); i++) { // wet grass at the foot of the wall
        const a = o() * W
        x.lineWidth = 0.6 + o()
        x.beginPath()
        x.moveTo(a, H)
        x.quadraticCurveTo(a, H * 0.9, a + (o() - 0.7) * S * 0.04, H * (0.92 - o() * 0.2))
        x.stroke()
      }
    })

    // The beam under a lamp, with soft sides
    this.beam = canvas(96, 128)
    const b = this.beam.getContext('2d')
    const light = b.createImageData(96, 128)
    for (let y = 0; y < 128; y++) {
      const v = y / 127
      const half = 0.05 + v * 0.42
      for (let x = 0; x < 96; x++) {
        const d = (x / 95 - 0.5) / half
        light.data.set([255, 186, 108, 255 * 0.5 * Math.exp(-d * d * 2.4) * (1 - v) ** 1.3 * (0.35 + 0.65 * Math.exp(-v * 2.2)) + r() * 1.5], (y * 96 + x) * 4)
      }
    }
    b.putImageData(light, 0, 0)

    this.road = canvas(w, h - curb)
    const c = this.road.getContext('2d')
    const a = c.createLinearGradient(0, 0, 0, h - curb)
    a.addColorStop(0, '#141c21')
    a.addColorStop(0.3, '#0f161a')
    a.addColorStop(1, '#070b0e')
    c.fillStyle = a
    c.fillRect(0, 0, w, h - curb)
  }

  paintTrees(x, W, H) {
    const { size: S } = this
    const o = random(33)
    const at = (px, paint) => { for (const k of [-W, 0, W]) { x.save(); x.translate(px + k, 0); paint(); x.restore() } }
    for (let i = 0; i < Math.round(W / (S * 0.42)); i++) {
      const px = o() * W
      if (o() > 0.45) { // leafy tree: many small clumps
        const tall = S * (0.55 + o() * 0.75)
        const wide = tall * (0.42 + o() * 0.2)
        const clumps = Array.from({ length: 420 }, () => { const a = o() * TAU; const d = Math.sqrt(o()) * (0.72 + 0.28 * Math.sin(a * 3 + i) + o() * 0.12); return [Math.cos(a) * d * wide, -tall * 0.66 + Math.sin(a) * d * tall * 0.38, S * (0.008 + o() * 0.022)] })
        at(px, () => {
          x.fillStyle = '#070d10'
          x.fillRect(-S * 0.014, H - tall * 0.6, S * 0.028, tall * 0.6)
          for (const [cx, cy, cr] of clumps) { x.beginPath(); x.ellipse(cx, H + cy, cr * 1.3, cr, 0, 0, TAU); x.fill() }
        })
      } else { // coconut palm
        const tall = S * (1.05 + o() * 0.5)
        const bend = (o() - 0.5) * S * 0.35
        const fronds = Array.from({ length: 13 }, (_, k) => [(k / 13) * TAU + o() * 0.4, S * (0.26 + o() * 0.12)])
        at(px, () => {
          x.strokeStyle = '#070d10'
          x.lineCap = 'round'
          x.lineWidth = S * 0.022
          x.beginPath()
          x.moveTo(0, H)
          x.quadraticCurveTo(bend * 0.2, H - tall * 0.6, bend, H - tall)
          x.stroke()
          for (const [ang, len] of fronds) {
            const ex = bend + Math.cos(ang) * len - S * 0.05
            const ey = H - tall + Math.sin(ang) * len * 0.45 + len * 0.42
            const mx = bend + Math.cos(ang) * len * 0.5
            const my = H - tall + Math.sin(ang) * len * 0.5 - len * 0.2
            x.lineWidth = S * 0.005
            x.beginPath()
            x.moveTo(bend, H - tall)
            x.quadraticCurveTo(mx, my, ex, ey)
            for (let q = 0.12; q < 1; q += 0.055) { // leaflets hang from the rib
              const u = 1 - q
              const lx = u * u * bend + 2 * u * q * mx + q * q * ex
              const ly = u * u * (H - tall) + 2 * u * q * my + q * q * ey
              x.moveTo(lx, ly)
              x.lineTo(lx + Math.cos(ang) * len * 0.1 - S * 0.012, ly + len * 0.24 * (1 - q * 0.55))
            }
            x.stroke()
          }
        })
      }
    }
    const f = x.createLinearGradient(0, H * 0.3, 0, H) // mist between the trees and the road
    f.addColorStop(0, 'rgba(38,54,62,0)')
    f.addColorStop(1, 'rgba(38,54,62,.5)')
    x.globalCompositeOperation = 'source-atop'
    x.fillStyle = f
    x.fillRect(0, 0, W, H)
  }

  tile(ctx, layer, offset, y) {
    for (let x = -mod(offset, layer.width); x < this.w; x += layer.width) ctx.drawImage(layer, Math.round(x), Math.round(y))
  }

  lampPower(k, t) {
    if (!this.failing) return 1
    const n = Math.sin(t * 2.1 + k * 4) + Math.sin(t * 5.3 + k) * 0.6
    return n > 1.05 ? 0.12 + 0.35 * (Math.sin(t * 47) > 0.2) : 1
  }

  lightning(t) {
    if (t > this.nextBolt) {
      const r = this.rand
      const { w, curb } = this
      const x0 = w * (0.12 + r() * 0.8)
      let line = [[x0, -5], [x0 + (r() - 0.5) * w * 0.22, curb * (0.72 + r() * 0.16)]]
      const split = (pts, rough) => pts.flatMap((p, i) => {
        const q = pts[i + 1]
        if (!q) return [p]
        const len = Math.hypot(q[0] - p[0], q[1] - p[1])
        return [p, [(p[0] + q[0]) / 2 + (r() - 0.5) * len * rough, (p[1] + q[1]) / 2 + (r() - 0.5) * len * rough * 0.4]]
      })
      for (let i = 0; i < 7; i++) line = split(line, 0.42)
      const branches = Array.from({ length: 5 }, () => {
        const s = line[Math.floor(line.length * (0.15 + r() * 0.6))]
        const len = curb * (0.1 + r() * 0.2)
        let b = [s, [s[0] + (r() - 0.5) * len * 1.7, s[1] + len]]
        for (let i = 0; i < 5; i++) b = split(b, 0.45)
        return b
      })
      this.bolt = { line, branches, x: x0 }
      this.boltAt = t
      this.nextBolt = t + 5 + r() * 6
    }
    // Two pulses and a slow fade: under three flashes a second, so it is safe for photosensitive people
    const age = t - this.boltAt
    if (age < 0 || age > 1.6) return 0
    return Math.max(Math.exp(-age * 9), age > 0.42 ? 0.65 * Math.exp(-(age - 0.42) * 4.5) : 0)
  }

  drawBolt(ctx, flash) {
    if (!this.bolt || flash < 0.12) return
    const draw = (pts, width, color) => {
      ctx.strokeStyle = color
      ctx.lineWidth = width
      ctx.beginPath()
      for (const p of pts) ctx.lineTo(p[0], p[1])
      ctx.stroke()
    }
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.lineJoin = 'round'
    const u = this.size / 420
    for (const b of this.bolt.branches) { draw(b, 5 * u, `rgba(120,160,230,${flash * 0.16})`); draw(b, 1.1 * u, `rgba(215,230,255,${flash * 0.7})`) }
    draw(this.bolt.line, 16 * u, `rgba(110,150,230,${flash * 0.16})`)
    draw(this.bolt.line, 6 * u, `rgba(160,190,250,${flash * 0.35})`)
    draw(this.bolt.line, 2.2 * u, `rgba(255,255,255,${flash})`)
    ctx.restore()
  }

  drawLamp(ctx, x, power) {
    const { curb, size: S } = this
    const top = curb - LAMP_HEIGHT * S
    const hx = x + S * 0.24
    ctx.strokeStyle = '#080c0f'
    ctx.lineCap = 'round'
    ctx.lineWidth = S * 0.022
    ctx.beginPath()
    ctx.moveTo(x, curb)
    ctx.lineTo(x, top + S * 0.1)
    ctx.quadraticCurveTo(x, top - S * 0.02, hx, top)
    ctx.stroke()
    ctx.fillStyle = '#0b1013'
    ctx.beginPath()
    ctx.ellipse(hx + S * 0.03, top + S * 0.002, S * 0.07, S * 0.02, 0.05, 0, TAU)
    ctx.fill()
    if (power <= 0.02) return
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = power // rain and mist lit under the lamp
    ctx.drawImage(this.beam, hx + S * 0.03 - S * 1.1, top, S * 2.2, curb - top)
    ctx.globalAlpha = 1
    glow(ctx, hx + S * 0.03, top + S * 0.015, S * 1.05, '255,176,92', 0.5 * power)
    glow(ctx, hx + S * 0.03, top + S * 0.015, S * 0.12, '255,240,214', power)
    ctx.restore()
  }

  drawThought(ctx, p, t, amount) {
    if (amount < 0.02) return
    const S = this.size
    const head = project(p.head)
    const hx = this.personX + head.x * S
    const hy = this.feet + head.y * S
    const narrow = this.w < this.h * 1.05
    const cx = narrow ? Math.min(this.w - S * 0.5, this.personX + S * 0.42) : Math.min(this.w - S * 0.42, hx + S * 0.88)
    const cy = narrow ? hy - S * 0.66 : hy - S * 0.26 + Math.sin(t * 0.9) * S * 0.008
    const r = S * (narrow ? 0.4 : 0.42)
    ctx.save()
    ctx.globalAlpha = amount
    const puff = (x, y, q, a) => glow(ctx, x, y, q, '172,196,206', a)
    // Breath in cold air: small wisps from the head growing into a cloud
    const sx = hx + S * (narrow ? 0.38 : 0.34)
    const sy = hy + S * (narrow ? -0.3 : 0.0)
    for (const [f, q] of [[0.05, 0.035], [0.35, 0.055], [0.7, 0.085]]) puff(sx + (cx - r - sx) * f * (narrow ? 0.1 : 1), sy + (cy - sy) * f + Math.sin(t * 1.4 + f * 9) * S * 0.006, S * q, 0.6)
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU
      puff(cx + Math.cos(a + t * 0.05) * r * 0.62, cy + Math.sin(a + t * 0.05) * r * 0.26, r * (0.52 + 0.08 * Math.sin(t * 0.7 + i * 2)), 0.2)
    }
    puff(cx, cy, r * 1.05, 0.3)
    const [big, small] = this.thought
    ctx.textAlign = 'center'
    ctx.fillStyle = '#f4f8f8'
    ctx.shadowColor = 'rgba(3,8,12,.9)'
    ctx.shadowBlur = S * 0.035
    ctx.font = `800 ${S * 0.185}px "Plus Jakarta Sans", system-ui, sans-serif`
    ctx.fillText(big, cx, cy + S * 0.035)
    ctx.font = `600 ${S * 0.068}px "Plus Jakarta Sans", system-ui, sans-serif`
    ctx.fillText(small, cx, cy + S * 0.13)
    ctx.restore()
  }

  /** Small splashes: rain on the road and umbrella, water kicked up by the shoes, drips from the rim. */
  updateSplashes(dt, p, drift) {
    const { size: S, rand: r } = this
    const add = (x, y, vx, vy, floor, life = 0.5) => this.splashes.push({ x, y, vx, vy, floor, life, age: 0 })
    const chance = (perSecond) => r() < perSecond * dt
    for (let i = 0; i < 5; i++) {
      if (chance(22)) {
        const depth = r()
        const y = this.curb + (this.h - this.curb) * (0.04 + depth * 0.9)
        const x = r() * this.w
        for (let k = 0; k < 3; k++) add(x, y, (r() - 0.5) * S * 0.35, -S * (0.2 + r() * 0.35), y)
      }
      if (chance(26)) {
        const u = umbrellaPoint(p, r() * 0.95, r() * TAU, true)
        for (let k = 0; k < 2; k++) add(this.personX + u.x * S, this.feet + u.y * S, (r() - 0.5) * S * 0.5, -S * (0.15 + r() * 0.35), 1e5, 0.28)
      }
    }
    if (chance(16)) {
      const u = umbrellaPoint(p, 1, (Math.floor(r() * 8) / 8) * TAU, false) // from the rib tips
      add(this.personX + u.x * S, this.feet + u.y * S, 0, 0, this.feet + S * 0.04, 1.2)
    }
    const step = Math.floor(p.phase * 2 + 0.02) // each heel strike
    if (step !== this.step) {
      const heel = project(p.joints[p.joints[4][1] < p.joints[9][1] ? 4 : 9])
      if (this.step !== undefined) for (let k = 0; k < 12; k++) add(this.personX + (heel.x + r() * 0.06) * S, this.feet, (r() - 0.45) * S * 0.9, -S * r() * 0.5, this.feet + S * 0.01)
      this.step = step
    }
    for (const s of this.splashes) {
      s.age += dt
      s.vy += S * 3.2 * dt
      s.px = s.x
      s.py = s.y
      s.x += s.vx * dt - (s.floor < 1e5 ? drift : 0)
      s.y += s.vy * dt
    }
    this.splashes = this.splashes.filter((s) => s.age < s.life && s.y <= s.floor + 1)
  }

  drawSplashes(ctx, light) {
    ctx.strokeStyle = `rgba(205,220,226,${0.34 + light * 0.4})`
    ctx.lineWidth = Math.max(0.8, this.size * 0.0032)
    ctx.lineCap = 'round'
    ctx.beginPath()
    for (const s of this.splashes) { ctx.moveTo(s.px, s.py); ctx.lineTo(s.x, s.y + 0.6) }
    ctx.stroke()
  }

  frame(dt) {
    this.time += dt
    const t = this.time
    const { w, h, curb, size: S } = this
    const ctx = this.back.getContext('2d')
    const scroll = t * SCREEN_SPEED * S
    const flash = this.lightning(t)
    const gust = Math.sin(t * 0.7) * 0.6 + Math.sin(t * 1.9 + 1) * 0.4

    // The thought comes, the head shakes "no" at it, and it fades before coming back
    const c = mod(t - 0.6, 9)
    const thought = ease(c / 0.9) * (1 - ease((c - 7.6) / 1))
    const shaking = ease((c - 0.9) / 0.4) * (1 - ease((c - 3.3) / 0.6)) + 0.7 * ease((c - 5) / 0.4) * (1 - ease((c - 6.4) / 0.6))
    const p = pose(t, Math.sin(t * TAU * 1.05) * shaking, gust)

    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(this.sky, 0, 0, w, curb)
    if (flash > 0.01) {
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      ctx.fillStyle = `rgba(92,116,150,${flash * 0.34})`
      ctx.fillRect(0, 0, w, curb)
      if (this.bolt) glow(ctx, this.bolt.x, curb * 0.12, Math.max(w, h) * 0.5, '150,180,230', flash * 0.5)
      ctx.restore()
    }
    this.drawBolt(ctx, flash)
    this.tile(ctx, this.hillsFar, scroll * 0.06, curb - this.hillsFar.height - S * 0.12)
    this.tile(ctx, this.hillsNear, scroll * 0.14, curb - this.hillsNear.height - S * 0.04)
    this.tile(ctx, this.trees, scroll * 0.55, curb - this.trees.height - S * 0.06)
    this.tile(ctx, this.wall, scroll * 0.94, curb - this.wall.height)

    const gap = LAMP_GAP * S
    const lamps = []
    for (let k = Math.floor((scroll - gap) / gap); k * gap - scroll < w + gap; k++) {
      const x = k * gap - scroll + this.personX + gap * 0.35
      const power = this.lampPower(k, t)
      this.drawLamp(ctx, x, power)
      const head = x + S * 0.27
      const d = (head - this.personX) / S
      lamps.push({ x: head, power, near: power * Math.exp(-d * d * 0.42) })
    }

    // Road, with the world mirrored in the water on it
    ctx.drawImage(this.road, 0, curb)
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, curb, w, h - curb)
    ctx.clip()
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = 0.42
    const deep = Math.min(curb, (h - curb) * 2.6)
    ctx.setTransform(1, 0, 0, -1 / 1.5, 0, curb + curb / 1.5)
    ctx.drawImage(this.back, 0, curb - deep, w, deep, 0, curb - deep, w, deep)
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalAlpha = 1
    for (const l of lamps) { // light lying on the wet asphalt
      ctx.save()
      ctx.translate(l.x, curb + S * 0.05)
      ctx.scale(1, 0.3)
      glow(ctx, 0, 0, S * 1.35, '255,172,92', 0.34 * l.power)
      ctx.restore()
      const g = ctx.createLinearGradient(0, curb, 0, h)
      g.addColorStop(0, `rgba(255,190,115,${0.34 * l.power})`)
      g.addColorStop(1, 'rgba(255,170,90,0)')
      ctx.fillStyle = g
      ctx.fillRect(l.x - S * 0.035, curb, S * 0.07, h - curb)
    }
    if (flash > 0.02) { ctx.fillStyle = `rgba(110,135,170,${flash * 0.2})`; ctx.fillRect(0, curb, w, h - curb) }
    ctx.restore()

    const by = [...lamps].sort((a, b) => b.near - a.near).slice(0, 2)
    this.updateSplashes(dt, p, SCREEN_SPEED * S * dt)
    this.drawSplashes(ctx, flash)
    this.drawThought(ctx, p, t, thought)

    // For figure.js and glass.js. Lamp positions are in figure heights from the person's feet.
    this.state = {
      flash, scroll: scroll / h, pose: p,
      lamps: by.map((l) => ({ x: (l.x - this.personX) / S, y: LAMP_HEIGHT, power: l.power, near: l.near })),
      bolt: this.bolt ? (this.bolt.x - this.personX) / S : 0,
    }
  }
}

export const STILL_TIME = STRIDE_SECONDS * 2.03 // a clear moment for the still picture: mid-stride, thought visible
