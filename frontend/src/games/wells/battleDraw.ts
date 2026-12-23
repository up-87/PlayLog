import { foeSprite, heroBack, shade } from './art'
import { impactTime, type Battle, type Deed, type Unit } from './battle'
import { ELEMENT_COLOR, FOES, type FoeId, type Ground } from './data'
import { VIEW_H, VIEW_W } from './logic'
import type { LookId } from './world'

/**
 * A battle drawn: a backdrop that turns a little as the camera sways, the foes on their ground, the
 * party seen from behind, and each deed with its light, its sparks and its numbers.
 */

type Ctx = CanvasRenderingContext2D

const box = (c: Ctx, color: string, x: number, y: number, w: number, h: number) => {
  c.fillStyle = color
  c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
}
function hash(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

/** What the screen marks for the player: the foe or hero an order aims at, or all of a side. */
export type Aim = { side: 'hero' | 'foe'; index: number; all?: boolean } | undefined

type Scene = { sky: [string, string]; far: string; mid: string; ground: [string, string]; detail: string; props: 'hills' | 'trees' | 'pillars' | 'rocks' | 'crystals' | 'spires' | 'void' | 'dunes' | 'waves' }
const SCENES: Record<Ground, Scene> = {
  cellar: { sky: ['#14121c', '#2a2634'], far: '#24202e', mid: '#34303e', ground: ['#4a4652', '#2e2a36'], detail: '#5a5664', props: 'pillars' },
  plains: { sky: ['#5ab0f0', '#c8ecff'], far: '#7aa8d8', mid: '#5aa848', ground: ['#78c050', '#4a8a34'], detail: '#9ad870', props: 'hills' },
  forest: { sky: ['#2a5a3a', '#7ab87a'], far: '#1e4a2a', mid: '#2a6a34', ground: ['#4a8a38', '#2a5a22'], detail: '#6aac4a', props: 'trees' },
  coast: { sky: ['#4aa8e8', '#d8f4ff'], far: '#2a7ac0', mid: '#3a9ad0', ground: ['#ecd898', '#c8b070'], detail: '#fff0c0', props: 'waves' },
  grotto: { sky: ['#06182a', '#1a4a6a'], far: '#0e2a44', mid: '#164064', ground: ['#3a6a88', '#1e3e58'], detail: '#6ae8ff', props: 'crystals' },
  volcano: { sky: ['#2a0a06', '#8a2a10'], far: '#3a140c', mid: '#4a1e14', ground: ['#5a3a30', '#3a2018'], detail: '#ff6a2a', props: 'rocks' },
  waste: { sky: ['#e8a868', '#ffe8b8'], far: '#c8946a', mid: '#d8a878', ground: ['#e8c890', '#c09a60'], detail: '#fff0c8', props: 'dunes' },
  crown: { sky: ['#100828', '#3a2068'], far: '#1e1240', mid: '#2a1a52', ground: ['#4a3a70', '#2a1e48'], detail: '#d8b040', props: 'spires' },
  void: { sky: ['#000000', '#200a30'], far: '#0a0414', mid: '#140820', ground: ['#1a0e2a', '#06020c'], detail: '#ff4aa8', props: 'void' },
}

const HORIZON = 78
const FOE_FLOOR = 124

/** Where each foe stands (its feet), spread over the ground. */
export function foeSpot(b: Battle, index: number, sway: number) {
  const n = b.foes.length
  const gap = Math.min(78, 220 / Math.max(1, n))
  const x = 140 - ((n - 1) * gap) / 2 + index * gap + sway * 0.8
  return { x, y: FOE_FLOOR + (index % 2) * 4 }
}

export function heroSpot(b: Battle, index: number, sway: number) {
  const n = b.heroes.length
  // The party from behind, waist up, right of the command menu.
  return { x: 232 - ((n - 1) * 40) / 2 + index * 40 + sway * 0.8, y: 200 }
}

export function drawBattle(c: Ctx, b: Battle, aim: Aim, flashLevel: number) {
  const t = b.time
  const deed = b.deed
  const sway = Math.sin(t * 0.35) * 14 + (deed?.fx === 'summon' ? Math.sin(b.deedTime * 1.2) * 20 : 0)
  let shake = 0
  if (deed && b.deedTime > impactTime(deed) - 0.05 && b.deedTime < impactTime(deed) + 0.35) {
    const strong = deed.fx === 'summon' || deed.fx === 'quakeAll' || deed.fx === 'spire' || deed.fx === 'roots' || deed.fx === 'sun' || deed.fx === 'void' || deed.fx === 'wave'
    shake = Math.sin(t * 70) * (strong ? 4 : 1.5)
  }
  c.save()
  c.translate(Math.round(shake), 0)
  drawBackdrop(c, b.ground, t, sway)

  // The intro: foes slide in from the dark.
  const intro = b.phase === 'intro' ? b.intro / 1.1 : 0

  // Foes.
  b.foes.forEach((foe, i) => {
    const data = FOES[foe.id as FoeId]
    const spot = foeSpot(b, i, sway)
    const fallen = foe.hp <= 0 && foe.shownHp <= 0
    if (fallen && foe.hit > 0.8) return
    const sprite = foeSprite(data.look, data.colors, Math.floor(t * 2 + i) % 2)
    let x = spot.x - sprite.width / 2 - intro * 140
    let y = spot.y - sprite.height
    if (deed?.actor.side === 'foe' && deed.actor.index === i) {
      const k = Math.min(1, b.deedTime / (deed.length * 0.35))
      const lunge = Math.sin(Math.min(1, k) * Math.PI)
      y += lunge * 10
      x += lunge * 6
    }
    if (foe.hit < 0.35 && foe.hp >= 0) x += Math.sin(foe.hit * 60) * 3
    c.fillStyle = '#00000055'
    c.beginPath()
    c.ellipse(spot.x - intro * 140, spot.y, sprite.width * 0.38, 4, 0, 0, Math.PI * 2)
    c.fill()
    if (fallen) {
      // A fallen foe flashes and sinks away in bands.
      const k = foe.hit / 0.8
      c.globalAlpha = 1 - k
      c.drawImage(sprite, 0, 0, sprite.width, sprite.height * (1 - k), Math.round(x), Math.round(y + sprite.height * k), sprite.width, sprite.height * (1 - k))
      c.globalAlpha = 1
      return
    }
    c.drawImage(sprite, Math.round(x), Math.round(y))
    if (foe.hit < 0.12) {
      c.globalCompositeOperation = 'lighter'
      c.globalAlpha = 0.7
      c.drawImage(sprite, Math.round(x), Math.round(y))
      c.globalAlpha = 1
      c.globalCompositeOperation = 'source-over'
    }
    if (foe.status.poison) box(c, '#8ae84a', spot.x - 2, y - 6 + Math.sin(t * 4) * 2, 4, 4)
    if (foe.status.stun) for (let k = 0; k < 3; k++) box(c, '#ffe85a', spot.x + Math.cos(t * 4 + k * 2) * 10, y - 4 + Math.sin(t * 4 + k * 2) * 3, 2, 2)
    if (aim && aim.side === 'foe' && (aim.all || aim.index === i)) drawCursor(c, spot.x, y - 6, t)
  })

  // Saffra beside the party in the last fights.
  if (b.ally === 'saffra') {
    const sprite = heroBack('saffra', 0)
    c.globalAlpha = 0.9
    c.drawImage(sprite, Math.round(18 + sway * 1.4), Math.round(VIEW_H - sprite.height + 18))
    c.globalAlpha = 1
  }

  // Heroes from behind.
  b.heroes.forEach((hero, i) => {
    const spot = heroSpot(b, i, sway)
    const asking = b.phase === 'orders' && b.asking === i
    const frame = asking ? Math.floor(t * 4) % 4 : 0
    const sprite = heroBack(hero.id as LookId, frame)
    let x = spot.x - sprite.width / 2
    let y = spot.y - sprite.height + intro * 60
    if (asking) y -= 8
    if (deed?.actor.side === 'hero' && deed.actor.index === i && (deed.fx === 'slash' || deed.fx === 'bite')) {
      const k = Math.min(1, b.deedTime / (deed.length * 0.5))
      const lunge = Math.sin(k * Math.PI)
      y -= lunge * 26
      x -= lunge * 20
    } else if (deed?.actor.side === 'hero' && deed.actor.index === i) y -= 10
    if (hero.hit < 0.35) x += Math.sin(hero.hit * 60) * 3
    if (hero.hp <= 0) {
      c.globalAlpha = 0.35
      c.drawImage(sprite, Math.round(x), Math.round(y + 14))
      c.globalAlpha = 1
    } else {
      if (deed?.actor.side === 'hero' && deed.actor.index === i && deed.fx !== 'slash') {
        // Casting: a glow round the hero in their art's colour.
        const color = ELEMENT_COLOR[deed.element ?? 'stone']
        c.globalCompositeOperation = 'lighter'
        const grad = c.createRadialGradient(spot.x, y + 24, 0, spot.x, y + 24, 30)
        grad.addColorStop(0, `${color}88`)
        grad.addColorStop(1, `${color}00`)
        c.fillStyle = grad
        c.fillRect(spot.x - 30, y - 6, 60, 60)
        c.globalCompositeOperation = 'source-over'
      }
      c.drawImage(sprite, Math.round(x), Math.round(y))
      if (hero.hit < 0.12) {
        c.globalCompositeOperation = 'lighter'
        c.globalAlpha = 0.6
        c.drawImage(sprite, Math.round(x), Math.round(y))
        c.globalAlpha = 1
        c.globalCompositeOperation = 'source-over'
      }
    }
    if (aim && aim.side === 'hero' && (aim.all || aim.index === i)) drawCursor(c, spot.x, y + 4, t)
  })

  if (deed) drawDeed(c, b, deed, sway)
  c.restore()

  if (flashLevel > 0) {
    c.globalAlpha = Math.min(1, flashLevel)
    box(c, '#ffffff', 0, 0, VIEW_W, VIEW_H)
    c.globalAlpha = 1
  }
  if (b.phase === 'intro') {
    // Bars close in, then open as the fight begins.
    const k = Math.max(0, (b.intro - 0.6) / 0.5)
    box(c, '#000', 0, 0, VIEW_W, VIEW_H / 2 * k)
    box(c, '#000', 0, VIEW_H - VIEW_H / 2 * k, VIEW_W, VIEW_H / 2 * k)
  }
}

function drawCursor(c: Ctx, x: number, y: number, t: number) {
  const bob = Math.round(Math.sin(t * 8) * 2)
  const cx = Math.round(x)
  const cy = Math.round(y) - 8 + bob
  box(c, '#1c1424', cx - 5, cy - 1, 11, 3)
  for (let i = 0; i < 5; i++) box(c, '#1c1424', cx - 4 + i, cy + 1 + i, 9 - i * 2, 1)
  box(c, '#ffe85a', cx - 4, cy, 9, 1)
  for (let i = 0; i < 4; i++) box(c, '#ffe85a', cx - 3 + i, cy + 1 + i, 7 - i * 2, 1)
}

// ── Backdrops ──────────────────────────────────────────────────────────────

function drawBackdrop(c: Ctx, ground: Ground, t: number, sway: number) {
  const s = SCENES[ground]
  const sky = c.createLinearGradient(0, 0, 0, HORIZON)
  sky.addColorStop(0, s.sky[0])
  sky.addColorStop(1, s.sky[1])
  c.fillStyle = sky
  c.fillRect(0, 0, VIEW_W, HORIZON + 2)

  if (ground === 'plains' || ground === 'coast' || ground === 'waste') {
    // Clouds.
    for (let i = 0; i < 5; i++) {
      const x = ((i * 90 + t * 4 + sway * 0.2) % (VIEW_W + 100)) - 50
      const y = 12 + (i % 3) * 14
      c.fillStyle = ground === 'waste' ? '#fff4e0aa' : '#ffffffcc'
      c.beginPath()
      c.ellipse(x, y, 26, 6, 0, 0, Math.PI * 2)
      c.ellipse(x + 12, y - 4, 14, 6, 0, 0, Math.PI * 2)
      c.fill()
    }
  }
  if (ground === 'void' || ground === 'crown' || ground === 'grotto' || ground === 'cellar') {
    for (let i = 0; i < 30; i++) {
      c.globalAlpha = 0.4 + Math.sin(t * 2 + i) * 0.3
      box(c, ground === 'void' ? '#ff8ad8' : ground === 'crown' ? '#e8d8ff' : ground === 'grotto' ? '#6ae8ff' : '#6a6680', (hash(i) * VIEW_W + sway * 0.1) % VIEW_W, hash(i + 7) * HORIZON, 1, 1)
    }
    c.globalAlpha = 1
  }
  if (ground === 'waste') {
    c.fillStyle = '#fff4c0'
    c.beginPath()
    c.arc(250 + sway * 0.1, 26, 12, 0, Math.PI * 2)
    c.fill()
  }

  // Far layer: a skyline of the place.
  c.fillStyle = s.far
  c.beginPath()
  c.moveTo(0, HORIZON)
  for (let x = 0; x <= VIEW_W; x += 8) {
    const wx = x - sway * 0.4
    const hgt = ground === 'cellar' || ground === 'grotto' || ground === 'volcano' || ground === 'crown' ? 40 + Math.sin(wx * 0.05) * 18 + hash(Math.floor(wx / 8)) * 10 : 16 + Math.sin(wx * 0.03) * 10 + Math.sin(wx * 0.11) * 4
    c.lineTo(x, HORIZON - hgt)
  }
  c.lineTo(VIEW_W, HORIZON)
  c.fill()

  // Ceiling for places under the ground.
  if (ground === 'cellar' || ground === 'grotto' || ground === 'volcano') {
    c.fillStyle = shade(s.far, -0.3)
    c.beginPath()
    c.moveTo(0, 0)
    for (let x = 0; x <= VIEW_W; x += 10) c.lineTo(x, 10 + Math.sin((x - sway * 0.5) * 0.07) * 6 + hash(Math.floor((x - sway * 0.5) / 10)) * 8)
    c.lineTo(VIEW_W, 0)
    c.fill()
    // Stalactites.
    for (let i = 0; i < 9; i++) {
      const x = ((i * 41 - sway * 0.5) % VIEW_W + VIEW_W) % VIEW_W
      c.beginPath()
      c.moveTo(x - 4, 12)
      c.lineTo(x + 4, 12)
      c.lineTo(x, 26 + hash(i) * 14)
      c.fill()
    }
  }

  // Mid layer props.
  const midShift = sway * 0.8
  c.fillStyle = s.mid
  switch (s.props) {
    case 'hills':
      c.beginPath()
      c.moveTo(0, HORIZON + 2)
      for (let x = 0; x <= VIEW_W; x += 6) c.lineTo(x, HORIZON - 6 + Math.sin((x - midShift) * 0.04) * 5)
      c.lineTo(VIEW_W, HORIZON + 2)
      c.fill()
      break
    case 'trees':
      for (let i = 0; i < 12; i++) {
        const x = ((i * 34 - midShift) % (VIEW_W + 40) + VIEW_W + 40) % (VIEW_W + 40) - 20
        const h = 30 + hash(i) * 20
        box(c, '#2a1a10', x - 2, HORIZON - h * 0.3, 4, h * 0.3 + 4)
        c.fillStyle = i % 2 ? s.mid : shade(s.mid, -0.15)
        c.beginPath()
        c.ellipse(x, HORIZON - h * 0.55, 13, h * 0.4, 0, 0, Math.PI * 2)
        c.fill()
      }
      break
    case 'pillars':
      for (let i = 0; i < 6; i++) {
        const x = ((i * 62 - midShift) % (VIEW_W + 40) + VIEW_W + 40) % (VIEW_W + 40) - 20
        box(c, s.mid, x - 7, 14, 14, HORIZON - 12)
        box(c, shade(s.mid, 0.15), x - 7, 14, 4, HORIZON - 12)
        box(c, shade(s.mid, 0.2), x - 10, 14, 20, 4)
      }
      break
    case 'crystals':
      for (let i = 0; i < 8; i++) {
        const x = ((i * 46 - midShift) % (VIEW_W + 40) + VIEW_W + 40) % (VIEW_W + 40) - 20
        const h = 14 + hash(i) * 18
        c.fillStyle = i % 2 ? '#2a8ab8' : '#3ab8e8'
        c.beginPath()
        c.moveTo(x - 6, HORIZON)
        c.lineTo(x, HORIZON - h)
        c.lineTo(x + 6, HORIZON)
        c.fill()
        c.globalAlpha = 0.5 + Math.sin(t * 2 + i) * 0.3
        box(c, '#c8f8ff', x - 1, HORIZON - h + 4, 1, h * 0.5)
        c.globalAlpha = 1
      }
      break
    case 'rocks':
      for (let i = 0; i < 7; i++) {
        const x = ((i * 52 - midShift) % (VIEW_W + 40) + VIEW_W + 40) % (VIEW_W + 40) - 20
        c.fillStyle = s.mid
        c.beginPath()
        c.moveTo(x - 14, HORIZON)
        c.lineTo(x - 4, HORIZON - 22 - hash(i) * 14)
        c.lineTo(x + 10, HORIZON)
        c.fill()
        box(c, '#ff6a2a', x - 4, HORIZON - 4, 6, 1)
      }
      // A river of lava behind.
      box(c, '#ff5a1a', 0, HORIZON - 3, VIEW_W, 3)
      box(c, '#ffd23a', 0, HORIZON - 3, VIEW_W, 1)
      break
    case 'spires':
      for (let i = 0; i < 6; i++) {
        const x = ((i * 60 - midShift) % (VIEW_W + 40) + VIEW_W + 40) % (VIEW_W + 40) - 20
        box(c, s.mid, x - 5, HORIZON - 50, 10, 52)
        box(c, s.detail, x - 6, HORIZON - 52, 12, 3)
        c.globalAlpha = 0.6 + Math.sin(t * 2 + i) * 0.3
        box(c, ['#e0a040', '#ff5a3c', '#b48cff', '#4cc8ff'][i % 4]!, x - 1, HORIZON - 44, 2, 4)
        c.globalAlpha = 1
      }
      break
    case 'dunes':
      c.beginPath()
      c.moveTo(0, HORIZON + 2)
      for (let x = 0; x <= VIEW_W; x += 6) c.lineTo(x, HORIZON - 8 + Math.sin((x - midShift) * 0.025) * 7)
      c.lineTo(VIEW_W, HORIZON + 2)
      c.fill()
      break
    case 'waves':
      box(c, s.mid, 0, HORIZON - 10, VIEW_W, 12)
      for (let i = 0; i < 16; i++) box(c, '#ffffffaa', ((i * 23 + t * 10 - midShift) % VIEW_W + VIEW_W) % VIEW_W, HORIZON - 8 + (i % 3) * 3, 6, 1)
      break
    case 'void':
      for (let i = 0; i < 5; i++) {
        const r = ((t * 20 + i * 40) % 200)
        c.strokeStyle = `rgba(255,74,168,${0.4 * (1 - r / 200)})`
        c.beginPath()
        c.ellipse(VIEW_W / 2 + sway, HORIZON, r * 1.6, r * 0.4, 0, 0, Math.PI * 2)
        c.stroke()
      }
      break
  }

  // The ground, banded for depth, with a lit arena.
  const groundGrad = c.createLinearGradient(0, HORIZON, 0, VIEW_H)
  groundGrad.addColorStop(0, s.ground[1])
  groundGrad.addColorStop(0.4, s.ground[0])
  groundGrad.addColorStop(1, shade(s.ground[1], -0.2))
  c.fillStyle = groundGrad
  c.fillRect(0, HORIZON, VIEW_W, VIEW_H - HORIZON)
  for (let i = 0; i < 14; i++) {
    const depth = i / 14
    const y = HORIZON + depth * depth * (VIEW_H - HORIZON)
    c.fillStyle = `rgba(0,0,0,${0.05 + depth * 0.03})`
    c.fillRect(0, Math.round(y), VIEW_W, 1)
  }
  // Tufts or stones scattered, moving with the camera by depth.
  for (let i = 0; i < 40; i++) {
    const depth = hash(i * 3)
    const y = HORIZON + 4 + depth * depth * (VIEW_H - HORIZON)
    const x = ((hash(i * 5) * (VIEW_W + 80) - sway * (0.6 + depth * 1.2)) % (VIEW_W + 80) + VIEW_W + 80) % (VIEW_W + 80) - 40
    const size = 1 + Math.round(depth * 3)
    box(c, s.detail, x, y, size + 1, Math.max(1, size - 1))
  }
  c.fillStyle = 'rgba(255,255,255,0.06)'
  c.beginPath()
  c.ellipse(140 + sway * 0.8, FOE_FLOOR, 130, 18, 0, 0, Math.PI * 2)
  c.fill()
}

// ── Deeds ──────────────────────────────────────────────────────────────────

function unitPoint(b: Battle, side: 'hero' | 'foe', index: number, sway: number) {
  if (side === 'foe') {
    const spot = foeSpot(b, index, sway)
    const foe = FOES[b.foes[index]!.id as FoeId]
    const height = foeSprite(foe.look, foe.colors, 0).height
    return { x: spot.x, y: spot.y - height / 2, top: spot.y - height, foot: spot.y }
  }
  const spot = heroSpot(b, index, sway)
  return { x: spot.x, y: spot.y - 40, top: spot.y - 56, foot: spot.y - 6 }
}

function drawDeed(c: Ctx, b: Battle, deed: Deed, sway: number) {
  const time = b.deedTime
  const impact = impactTime(deed)
  const from = unitPoint(b, deed.actor.side, deed.actor.index, sway)
  const color = deed.element ? ELEMENT_COLOR[deed.element] : '#ffffff'
  const targets = deed.outcomes.map(o => ({ o, p: unitPoint(b, o.side, o.index, sway) }))

  if (deed.fx === 'summon') drawSummon(c, b, deed, sway)
  else {
    c.save()
    c.globalCompositeOperation = 'lighter'
    for (const [n, { p }] of targets.entries()) drawFx(c, deed.fx, from, p, time, impact, deed.length, color, n)
    c.restore()
  }

  // Numbers rise from each target once the blow lands.
  if (time > impact) {
    const k = Math.min(1, (time - impact) / 0.9)
    for (const { o, p } of targets) {
      const y = p.top - 2 - Math.sin(Math.min(1, k * 2) * Math.PI / 2) * 10
      if (o.miss) drawText(c, 'MISS', p.x, y, '#c8c8d8')
      else if (o.damage) drawText(c, String(o.damage), p.x, y, o.crit ? '#ffe85a' : '#ffffff', o.crit ? 3 : 2)
      else if (o.revived) drawText(c, 'UP', p.x, y, '#ffe85a')
      else if (o.heal) drawText(c, String(o.heal), p.x, y, '#7aff9a')
      else if (o.ap) drawText(c, String(o.ap), p.x, y, '#7ad8ff')
      else if (o.buff) drawText(c, o.buff.by > 0 ? `${o.buff.stat}+` : `${o.buff.stat}-`, p.x, y, o.buff.by > 0 ? '#7aff9a' : '#ff8a8a')
      if (o.status) drawText(c, o.status === 'poison' ? 'POISON' : 'STUN', p.x, y + 12, o.status === 'poison' ? '#9ae84a' : '#ffe85a', 1)
      if (o.cured) drawText(c, 'CURED', p.x, y + 12, '#7aff9a', 1)
    }
  }
}

function drawFx(c: Ctx, fx: Deed['fx'], from: { x: number; y: number }, to: { x: number; y: number; top: number; foot: number }, time: number, impact: number, length: number, color: string, n: number) {
  const k = time / length
  const before = Math.min(1, time / impact)
  const after = Math.max(0, (time - impact) / Math.max(0.01, length - impact))
  switch (fx) {
    case 'slash':
    case 'bite': {
      if (time < impact - 0.05) return
      const a = Math.min(1, (time - impact + 0.05) / 0.25)
      c.globalAlpha = 1 - after
      c.strokeStyle = fx === 'bite' ? '#ff6a6a' : '#ffffff'
      c.lineWidth = 2
      c.beginPath()
      if (fx === 'slash') {
        c.moveTo(to.x - 16, to.y - 16)
        c.lineTo(to.x - 16 + 32 * a, to.y - 16 + 32 * a)
        c.moveTo(to.x + 14, to.y - 14)
        c.lineTo(to.x + 14 - 28 * Math.max(0, a - 0.3) / 0.7, to.y - 14 + 28 * Math.max(0, a - 0.3) / 0.7)
      } else {
        for (let i = 0; i < 4; i++) {
          c.moveTo(to.x - 12 + i * 8, to.y - 14 + a * 8)
          c.lineTo(to.x - 8 + i * 8, to.y - 6 + a * 8)
          c.moveTo(to.x - 12 + i * 8, to.y + 14 - a * 8)
          c.lineTo(to.x - 8 + i * 8, to.y + 6 - a * 8)
        }
      }
      c.stroke()
      spark(c, to.x, to.y, after, '#fff4a0', 8, n)
      break
    }
    case 'fire':
    case 'fireAll': {
      if (time < impact) {
        // A ball of fire flies, trailing sparks.
        const x = from.x + (to.x - from.x) * before
        const y = from.y + (to.y - from.y) * before - Math.sin(before * Math.PI) * 30
        orb(c, x, y, 7, '#ff8a2a')
        for (let i = 1; i < 6; i++) {
          const bk = Math.max(0, before - i * 0.04)
          orb(c, from.x + (to.x - from.x) * bk, from.y + (to.y - from.y) * bk - Math.sin(bk * Math.PI) * 30, 5 - i * 0.7, '#ff5a1a')
        }
      } else {
        flames(c, to.x, to.foot, after, fx === 'fireAll' ? 1.3 : 1, n)
      }
      break
    }
    case 'sun': {
      const sx = to.x
      const sy = -30 + before * (to.y + 30)
      if (time < impact) orb(c, 160, sy, 26, '#ffd23a'), orb(c, 160, sy, 16, '#ffffff')
      else flames(c, to.x, to.foot, after, 1.8, n), orb(c, sx, to.y, 40 * (1 - after), '#ffb03a')
      break
    }
    case 'rocks':
    case 'quakeAll': {
      for (let i = 0; i < 7; i++) {
        const delay = (i / 7) * 0.4
        const r = Math.max(0, Math.min(1, (k - delay) * 2.2))
        if (r <= 0) continue
        const x = to.x - 18 + hash(i + n * 7) * 36
        const up = Math.sin(r * Math.PI) * (20 + hash(i * 3) * 16)
        rock(c, x, to.foot - up, 3 + hash(i) * 4)
      }
      if (time > impact) dust(c, to.x, to.foot, after)
      break
    }
    case 'spire': {
      const r = Math.max(0, Math.min(1, (time - impact * 0.6) / (impact * 0.4)))
      const h = r * 60 * (1 - after * 0.6)
      c.globalCompositeOperation = 'source-over'
      c.fillStyle = '#a8906a'
      c.beginPath()
      c.moveTo(to.x - 12, to.foot)
      c.lineTo(to.x, to.foot - h)
      c.lineTo(to.x + 12, to.foot)
      c.fill()
      c.fillStyle = '#d8c090'
      c.beginPath()
      c.moveTo(to.x - 12, to.foot)
      c.lineTo(to.x, to.foot - h)
      c.lineTo(to.x - 3, to.foot)
      c.fill()
      c.globalCompositeOperation = 'lighter'
      if (time > impact) dust(c, to.x, to.foot, after)
      break
    }
    case 'roots': {
      c.globalCompositeOperation = 'source-over'
      for (let i = 0; i < 6; i++) {
        const r = Math.max(0, Math.min(1, (k - i * 0.05) * 2))
        const x = to.x - 20 + i * 8
        c.strokeStyle = i % 2 ? '#6a4a2a' : '#4a8a3a'
        c.lineWidth = 3
        c.beginPath()
        c.moveTo(x, to.foot)
        c.quadraticCurveTo(x + Math.sin(i) * 14, to.foot - 30 * r, x + Math.cos(i) * 10, to.foot - 54 * r)
        c.stroke()
      }
      c.globalCompositeOperation = 'lighter'
      if (time > impact) spark(c, to.x, to.y, after, '#e0a040', 14, n)
      break
    }
    case 'bolt':
    case 'boltAll': {
      if (time < impact * 0.7) {
        c.globalAlpha = 0.3
        orb(c, to.x, to.top - 30, 10 * before, color)
        c.globalAlpha = 1
        return
      }
      if (after > 0.6) return
      c.strokeStyle = '#e8d8ff'
      c.lineWidth = 2
      for (let s = 0; s < 2; s++) {
        c.beginPath()
        let x = to.x + (s ? 6 : -4)
        c.moveTo(x, 0)
        for (let y = 0; y < to.foot; y += 10) {
          x += (hash(y + s * 31 + Math.floor(time * 30)) - 0.5) * 16
          c.lineTo(x, y)
        }
        c.lineTo(to.x, to.y)
        c.stroke()
      }
      orb(c, to.x, to.y, 14 * (1 - after), '#ffffff')
      break
    }
    case 'wind': {
      c.strokeStyle = '#d8c8ff'
      c.lineWidth = 1
      for (let i = 0; i < 4; i++) {
        c.globalAlpha = (1 - after) * 0.9
        c.beginPath()
        const r = 6 + i * 6
        const a0 = time * 14 + i
        c.arc(to.x, to.y - i * 4, r, a0, a0 + Math.PI * 1.3)
        c.stroke()
      }
      spark(c, to.x, to.y, k, '#ffffff', 10, n)
      break
    }
    case 'ice':
    case 'iceAll': {
      for (let i = 0; i < 6; i++) {
        const r = Math.max(0, Math.min(1, (k - i * 0.06) * 2))
        const x = to.x - 16 + hash(i + n * 5) * 32
        const y = -10 + r * (to.y + 10 + hash(i) * 10)
        shard(c, x, y, r < 1)
      }
      if (time > impact) {
        c.globalAlpha = 1 - after
        c.fillStyle = '#bff4ff'
        c.beginPath()
        c.moveTo(to.x - 14, to.foot)
        c.lineTo(to.x - 6, to.y - 10)
        c.lineTo(to.x, to.foot - 6)
        c.lineTo(to.x + 6, to.y - 14)
        c.lineTo(to.x + 14, to.foot)
        c.fill()
      }
      break
    }
    case 'wave': {
      const x = -60 + k * 440
      c.globalCompositeOperation = 'source-over'
      c.globalAlpha = 0.8
      c.fillStyle = '#2a8ad8'
      c.beginPath()
      c.moveTo(x - 80, VIEW_H)
      c.quadraticCurveTo(x - 20, 40, x + 30, 70)
      c.quadraticCurveTo(x, 100, x + 10, VIEW_H)
      c.fill()
      c.fillStyle = '#ffffff'
      for (let i = 0; i < 8; i++) box(c, '#ffffff', x + 20 - i * 6, 66 + i * 4 + Math.sin(time * 10 + i) * 2, 4, 2)
      c.globalAlpha = 1
      c.globalCompositeOperation = 'lighter'
      break
    }
    case 'heal':
    case 'healAll':
    case 'revive': {
      const col = fx === 'revive' ? '#ffe85a' : '#7affb0'
      if (fx === 'revive') {
        c.globalAlpha = Math.sin(Math.min(1, k) * Math.PI) * 0.6
        box(c, col, to.x - 8, 0, 16, to.foot)
        c.globalAlpha = 1
      }
      for (let i = 0; i < 12; i++) {
        const r = (k * 1.4 + hash(i + n) ) % 1
        c.globalAlpha = Math.sin(r * Math.PI)
        box(c, i % 3 ? col : '#ffffff', to.x - 14 + hash(i * 3 + n) * 28, to.foot - r * 50, 2, 2)
      }
      c.globalAlpha = 1
      break
    }
    case 'buff':
    case 'debuff': {
      for (let i = 0; i < 3; i++) {
        const r = (k + i / 3) % 1
        const y = fx === 'buff' ? to.foot - r * 44 : to.top + r * 44
        c.globalAlpha = Math.sin(r * Math.PI)
        arrow(c, to.x - 10 + i * 10, y, fx === 'buff' ? '#7aff9a' : '#ff6a6a', fx === 'buff')
      }
      c.globalAlpha = 1
      break
    }
    case 'spit': {
      if (time < impact) {
        const x = from.x + (to.x - from.x) * before
        const y = from.y + (to.y - from.y) * before - Math.sin(before * Math.PI) * 24
        orb(c, x, y, 5, '#8ae84a')
      } else spark(c, to.x, to.y, after, '#8ae84a', 12, n)
      break
    }
    case 'dark':
    case 'void': {
      const col = fx === 'void' ? '#ff4aa8' : '#9a5aff'
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + time * 3
        const r = (1 - before) * 40 + 6
        orb(c, to.x + Math.cos(a) * r, to.y + Math.sin(a) * r * 0.6, 4, col)
      }
      if (time > impact) {
        c.globalCompositeOperation = 'source-over'
        c.globalAlpha = (1 - after) * 0.8
        c.fillStyle = '#0a0414'
        c.beginPath()
        c.arc(to.x, to.y, 8 + after * (fx === 'void' ? 40 : 20), 0, Math.PI * 2)
        c.fill()
        c.strokeStyle = col
        c.lineWidth = 2
        c.stroke()
        c.globalAlpha = 1
        c.globalCompositeOperation = 'lighter'
      }
      break
    }
  }
  c.globalAlpha = 1
}

function orb(c: Ctx, x: number, y: number, r: number, color: string) {
  if (r <= 0) return
  const grad = c.createRadialGradient(x, y, 0, x, y, r * 2)
  grad.addColorStop(0, '#ffffff')
  grad.addColorStop(0.3, color)
  grad.addColorStop(1, `${color}00`)
  c.fillStyle = grad
  c.beginPath()
  c.arc(x, y, r * 2, 0, Math.PI * 2)
  c.fill()
}

function spark(c: Ctx, x: number, y: number, k: number, color: string, count: number, seed: number) {
  for (let i = 0; i < count; i++) {
    const a = hash(i + seed * 13) * Math.PI * 2
    const r = k * (10 + hash(i * 7) * 20)
    c.globalAlpha = 1 - k
    box(c, color, x + Math.cos(a) * r, y + Math.sin(a) * r, 2, 2)
  }
  c.globalAlpha = 1
}

function flames(c: Ctx, x: number, foot: number, k: number, size: number, seed: number) {
  for (let i = 0; i < 14; i++) {
    const r = (k * 1.5 + hash(i + seed)) % 1
    const fx = x - 14 * size + hash(i * 3 + seed) * 28 * size
    const fy = foot - r * 40 * size
    c.globalAlpha = (1 - k) * Math.sin(r * Math.PI)
    orb(c, fx, fy, (4 + hash(i) * 3) * size * (1 - r * 0.5), i % 3 ? '#ff5a1a' : '#ffd23a')
  }
  c.globalAlpha = 1
}

function rock(c: Ctx, x: number, y: number, r: number) {
  c.globalCompositeOperation = 'source-over'
  box(c, '#1c1424', x - r - 1, y - r - 1, r * 2 + 2, r * 2 + 2)
  box(c, '#a8906a', x - r, y - r, r * 2, r * 2)
  box(c, '#d8c090', x - r, y - r, r, r * 0.8)
  c.globalCompositeOperation = 'lighter'
}

function dust(c: Ctx, x: number, foot: number, k: number) {
  c.globalCompositeOperation = 'source-over'
  for (let i = 0; i < 8; i++) {
    c.globalAlpha = (1 - k) * 0.6
    box(c, '#c8b898', x - 20 + i * 5 + Math.sin(i) * 3, foot - k * 16 - (i % 3) * 3, 5, 4)
  }
  c.globalAlpha = 1
  c.globalCompositeOperation = 'lighter'
}

function shard(c: Ctx, x: number, y: number, falling: boolean) {
  c.fillStyle = '#bff4ff'
  c.beginPath()
  c.moveTo(x, y + 8)
  c.lineTo(x - 3, y - 4)
  c.lineTo(x + 3, y - 4)
  c.fill()
  if (falling) box(c, '#ffffff', x - 1, y - 10, 1, 6)
}

function arrow(c: Ctx, x: number, y: number, color: string, up: boolean) {
  c.fillStyle = color
  c.beginPath()
  if (up) {
    c.moveTo(x, y - 5)
    c.lineTo(x - 4, y)
    c.lineTo(x + 4, y)
  } else {
    c.moveTo(x, y + 5)
    c.lineTo(x - 4, y)
    c.lineTo(x + 4, y)
  }
  c.fill()
  box(c, color, x - 1, up ? y : y - 5, 2, 5)
}

// ── Summons ────────────────────────────────────────────────────────────────

function drawSummon(c: Ctx, b: Battle, deed: Deed, sway: number) {
  const t = b.deedTime
  const length = deed.length
  const impact = impactTime(deed)
  // The sky darkens, and the summon's colour floods in.
  const dim = Math.min(1, t / 0.5) * (1 - Math.max(0, (t - (length - 0.5)) / 0.5))
  c.globalAlpha = dim * 0.55
  box(c, '#000', 0, 0, VIEW_W, VIEW_H)
  c.globalAlpha = 1
  const color = deed.element ? ELEMENT_COLOR[deed.element] : '#ffffff'
  const cx = 140 + sway
  // A circle of runes first.
  if (t < impact) {
    c.save()
    c.globalCompositeOperation = 'lighter'
    c.strokeStyle = color
    c.lineWidth = 1
    c.globalAlpha = Math.min(1, t * 2)
    c.beginPath()
    c.ellipse(cx, FOE_FLOOR, 90 * Math.min(1, t), 16 * Math.min(1, t), 0, 0, Math.PI * 2)
    c.stroke()
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + t * 1.5
      box(c, color, cx + Math.cos(a) * 90 * Math.min(1, t), FOE_FLOOR + Math.sin(a) * 16 * Math.min(1, t), 3, 3)
    }
    c.restore()
  }
  const k = Math.max(0, Math.min(1, (t - 0.6) / (impact - 0.6)))
  switch (deed.summon) {
    case 'monolith': {
      // A great carved stone falls from the sky.
      const y = -120 + k * (FOE_FLOOR + 20)
      box(c, '#1c1424', cx - 32, y - 2, 64, 124)
      box(c, '#8a7a64', cx - 30, y, 60, 120)
      box(c, '#b8a888', cx - 30, y, 16, 120)
      box(c, '#5a4a3a', cx + 18, y, 12, 120)
      box(c, '#e0a040', cx - 6, y + 30, 12, 40)
      box(c, '#e0a040', cx - 16, y + 44, 32, 10)
      if (t > impact) dust(c, cx, FOE_FLOOR + 4, Math.min(1, (t - impact) / 1.2))
      break
    }
    case 'pyrehawk': {
      // A bird of flame sweeps across.
      const x = -80 + k * 400
      const y = 20 + Math.sin(k * Math.PI) * 70
      c.save()
      c.globalCompositeOperation = 'lighter'
      for (let i = 0; i < 20; i++) orb(c, x - i * 8, y + Math.sin(i * 0.6 + t * 8) * 4, 10 - i * 0.4, i % 2 ? '#ff5a1a' : '#ffd23a')
      for (const side of [-1, 1]) {
        c.fillStyle = '#ff8a2a'
        c.beginPath()
        c.moveTo(x, y)
        c.lineTo(x - 30, y + side * (30 + Math.sin(t * 12) * 10))
        c.lineTo(x - 50, y + side * 10)
        c.fill()
      }
      orb(c, x + 6, y, 12, '#ffffff')
      c.restore()
      if (t > impact) flames(c, cx, FOE_FLOOR, Math.min(1, (t - impact) / 1.2), 3, 1)
      break
    }
    case 'stormstag': {
      // A stag of light leaps and lightning follows its antlers down.
      const x = 300 - k * 160
      const y = 40 + Math.abs(Math.sin(k * Math.PI * 2)) * -20
      c.save()
      c.globalCompositeOperation = 'lighter'
      c.fillStyle = '#c8b0ff'
      c.beginPath()
      c.ellipse(x, y + 20, 26, 12, 0, 0, Math.PI * 2)
      c.fill()
      box(c, '#c8b0ff', x - 30, y + 10, 10, 10)
      for (const lx of [-16, -4, 10, 20]) box(c, '#a890ff', x + lx, y + 28, 3, 18)
      c.strokeStyle = '#ffffff'
      c.lineWidth = 2
      c.beginPath()
      c.moveTo(x - 26, y + 10)
      c.lineTo(x - 34, y - 10)
      c.lineTo(x - 40, y - 4)
      c.moveTo(x - 34, y - 10)
      c.lineTo(x - 30, y - 22)
      c.moveTo(x - 24, y + 8)
      c.lineTo(x - 18, y - 12)
      c.lineTo(x - 10, y - 8)
      c.stroke()
      if (t > impact - 0.1 && t < impact + 0.8) {
        for (const o of deed.outcomes) {
          const p = unitPoint(b, o.side, o.index, sway)
          c.beginPath()
          let lx = p.x
          c.moveTo(lx, 0)
          for (let ly = 0; ly < p.foot; ly += 12) {
            lx += (hash(ly + Math.floor(t * 40)) - 0.5) * 20
            c.lineTo(lx, ly)
          }
          c.stroke()
        }
      }
      c.restore()
      break
    }
    case 'deepmaw': {
      // The sea rises, and a vast jaw closes on the foes.
      const rise = k
      c.globalAlpha = 0.85
      box(c, '#1a5aa8', 0, VIEW_H - rise * 110, VIEW_W, 110)
      for (let i = 0; i < 20; i++) box(c, '#8ad8ff', ((i * 17 + t * 40) % VIEW_W), VIEW_H - rise * 110 + Math.sin(i + t * 6) * 3, 8, 2)
      c.globalAlpha = 1
      if (t > impact - 0.3) {
        const close = Math.min(1, (t - impact + 0.3) / 0.3)
        for (const side of [-1, 1]) {
          c.fillStyle = '#2a4a6a'
          c.beginPath()
          const jy = FOE_FLOOR - 40 + side * (60 - close * 50)
          c.moveTo(cx - 110, jy)
          c.quadraticCurveTo(cx, jy + side * 30, cx + 110, jy)
          c.lineTo(cx + 110, jy + side * -40)
          c.lineTo(cx - 110, jy + side * -40)
          c.fill()
          for (let i = 0; i < 10; i++) {
            c.fillStyle = '#f4f0e0'
            c.beginPath()
            const tx = cx - 100 + i * 22
            c.moveTo(tx - 6, jy)
            c.lineTo(tx, jy + side * 14)
            c.lineTo(tx + 6, jy)
            c.fill()
          }
        }
      }
      break
    }
    case 'chorus': {
      // Four lights, one of each Well, spiral in and burst.
      c.save()
      c.globalCompositeOperation = 'lighter'
      const colors = ['#e0a040', '#ff5a3c', '#b48cff', '#4cc8ff']
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + t * 3
        const r = (1 - k) * 120 + 4
        for (let j = 0; j < 8; j++) orb(c, cx + Math.cos(a - j * 0.12) * (r + j * 3), 70 + Math.sin(a - j * 0.12) * (r + j * 3) * 0.5, 8 - j * 0.8, colors[i]!)
      }
      if (t > impact) {
        const e = Math.min(1, (t - impact) / 1.1)
        orb(c, cx, 80, 90 * e, '#ffffff')
      }
      c.restore()
      break
    }
  }
}

// ── Numbers ────────────────────────────────────────────────────────────────

const GLYPHS: Record<string, string> = {
  '0': '111101101101111', '1': '010110010010111', '2': '111001111100111', '3': '111001111001111', '4': '101101111001001',
  '5': '111100111001111', '6': '111100111101111', '7': '111001010010010', '8': '111101111101111', '9': '111101111001111',
  M: '101111111101101', I: '111010010010111', S: '011100010001110', U: '101101101101111', P: '110101110100100', O: '010101101101010',
  N: '110101101101101', T: '111010010010010', C: '011100100100011', R: '110101110101101', E: '111100110100111', D: '110101101101110',
  A: '010101111101101', G: '011100101101011', F: '111100110100100', '+': '000010111010000', '-': '000000111000000',
}

/** Writes [text] large in a pixel font with a dark edge, centred on [x]. */
export function drawText(c: Ctx, text: string, x: number, y: number, color: string, scale = 2) {
  const chars = text.toUpperCase().split('')
  const width = chars.length * 4 * scale - scale
  let left = Math.round(x - width / 2)
  const top = Math.round(y)
  for (const char of chars) {
    const glyph = GLYPHS[char]
    if (glyph) {
      for (let i = 0; i < 15; i++) {
        if (glyph[i] !== '1') continue
        const gx = left + (i % 3) * scale
        const gy = top + Math.floor(i / 3) * scale
        box(c, '#1c1424', gx - 1, gy - 1, scale + 2, scale + 2)
      }
      for (let i = 0; i < 15; i++) if (glyph[i] === '1') box(c, color, left + (i % 3) * scale, top + Math.floor(i / 3) * scale, scale, scale)
    }
    left += 4 * scale
  }
}

/** For the screen's tests: the units, in drawing order. */
export const unitsOf = (b: Battle): Unit[] => [...b.foes, ...b.heroes]
