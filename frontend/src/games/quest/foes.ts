import { addFoe, clearLine, damageFoe, DIRS, dirOf, DT, isBoss, moveFoe, shoot, TILE, tileAt, toward, VEC, type Attack, type Foe, type Game, type Outcome } from './engine'

/**
 * The ways the foes move and fight, shared by both worlds (each gives its foes a look of its own).
 * Most warn before they strike: a crouch, a flash, a wind-up the hero can read and step away from.
 * Some guard themselves: a shield held in front, a shell, a coat of muck, a body that is not quite there.
 */
export type Way = {
  init?(g: Game, foe: Foe): void
  step(g: Game, foe: Foe, hero: { x: number; y: number }): void
  /** A blow lands: the way may decide what it does before the foe's guard is asked. */
  hit?(g: Game, foe: Foe, by: Attack, dx: number, dy: number): Outcome | undefined
  touchable?(foe: Foe): boolean
  intangible?(foe: Foe): boolean
  hurt?(g: Game, foe: Foe): void
  clinked?(g: Game, foe: Foe): void
  blasted?(g: Game, foe: Foe): void
}

const speed = (foe: Foe, base: number) => base * (foe.def.speed ?? 1)
const randomWay = (g: Game) => {
  const a = g.random() * Math.PI * 2
  return { x: Math.cos(a), y: Math.sin(a) }
}
const middleOf = (g: Game) => {
  const r = g.rooms[g.room]!
  return { x: ((r.c0 + r.c1 + 1) / 2) * TILE, y: ((r.r0 + r.r1 + 1) / 2) * TILE }
}
const aligned = (foe: Foe, hero: { x: number; y: number }, reach: number) =>
  (Math.abs(hero.x - foe.x) < 8 && Math.abs(hero.y - foe.y) < reach) || (Math.abs(hero.y - foe.y) < 8 && Math.abs(hero.x - foe.x) < reach)
const set = (foe: Foe, mode: string) => {
  foe.mode = mode
  foe.t = 0
}

/** A free floor tile [from]–[to] pixels from the hero, for a foe that appears out of nowhere. */
function placeNear(g: Game, foe: Foe, hero: { x: number; y: number }, from: number, to: number) {
  const r = g.rooms[g.room]!
  for (let tries = 0; tries < 30; tries++) {
    const a = g.random() * Math.PI * 2
    const d = from + g.random() * (to - from)
    const x = hero.x + Math.cos(a) * d
    const y = hero.y + Math.sin(a) * d
    const col = Math.floor(x / TILE)
    const row = Math.floor(y / TILE)
    if (col <= r.c0 || col >= r.c1 || row <= r.r0 || row >= r.r1) continue
    if (!'.,a_p;'.includes(tileAt(g, col, row))) continue
    foe.x = col * TILE + 8
    foe.y = row * TILE + 8
    return
  }
}

export const ARCHETYPES: Record<string, Way> = {
  /** Hops about, now and then toward the hero. */
  hopper: {
    step(g, foe, hero) {
      if (foe.mode === 'idle' && foe.t > 0.6 + foe.seed * 0.7) {
        const way = g.random() < 0.55 ? toward(foe, hero) : randomWay(g)
        foe.vx = way.x * speed(foe, 42)
        foe.vy = way.y * speed(foe, 42)
        set(foe, 'move')
      } else if (foe.mode === 'move') {
        moveFoe(g, foe, foe.vx * DT, foe.vy * DT)
        foe.air = Math.sin(Math.min(1, foe.t / 0.45) * Math.PI) * 4
        if (foe.t > 0.45) { foe.air = 0; set(foe, 'idle'); foe.seed = g.random() }
      }
    },
  },
  /** Flutters at random; close by, it hangs still a moment (a flash), then dives. */
  flutter: {
    step(g, foe, hero) {
      const near = toward(foe, hero)
      foe.air = 6 + Math.sin(foe.t * 9) * 2
      if (foe.mode === 'aim') {
        if (foe.t > 0.4) { foe.vx = near.x * speed(foe, 150); foe.vy = near.y * speed(foe, 150); set(foe, 'dive') }
        return
      }
      if (foe.mode === 'dive') {
        foe.air = 2
        if (!moveFoe(g, foe, foe.vx * DT, foe.vy * DT) || foe.t > 0.45) { set(foe, 'idle'); foe.n = 1.2 }
        return
      }
      foe.n -= DT
      if (foe.t > 0.5) {
        foe.t = 0
        const way = g.random() < 0.4 ? near : randomWay(g)
        foe.vx = way.x * speed(foe, 48)
        foe.vy = way.y * speed(foe, 48)
      }
      if (!moveFoe(g, foe, foe.vx * DT, foe.vy * DT)) { foe.vx *= -1; foe.vy *= -1 }
      if (near.d < 60 && foe.n <= 0) set(foe, 'aim')
    },
  },
  /** Scuttles about; in line with the hero it digs in (a shake), then charges until it hits something, and is dazed if it does. Its shell takes blows from the front. */
  charger: {
    step(g, foe, hero) {
      const v = VEC[foe.dir]
      if (foe.mode === 'stun') { if (foe.t > 1.1) set(foe, 'walk'); return }
      if (foe.mode === 'wind') { if (foe.t > 0.4) set(foe, 'charge'); return }
      if (foe.mode === 'charge') {
        if (!moveFoe(g, foe, v.x * speed(foe, 120) * DT, v.y * speed(foe, 120) * DT)) { set(foe, 'stun'); g.sounds.push('push') }
        else if (foe.t > 1.2) set(foe, 'walk')
        return
      }
      if (aligned(foe, hero, 112) && foe.t > 0.6) {
        foe.dir = dirOf(hero.x - foe.x, hero.y - foe.y)
        set(foe, 'wind')
        return
      }
      if (!moveFoe(g, foe, v.x * speed(foe, 30) * DT, v.y * speed(foe, 30) * DT) || foe.t > 1.6 + foe.seed) {
        foe.dir = DIRS[Math.floor(g.random() * 4)]!
        foe.t = 0
        foe.seed = g.random()
      }
    },
  },
  /** Walks a little, stops, turns to the hero, swells (the warning) and spits a stone. */
  spitter: {
    step(g, foe, hero) {
      if (foe.mode !== 'aim') {
        const v = VEC[foe.dir]
        if (!moveFoe(g, foe, v.x * speed(foe, 30) * DT, v.y * speed(foe, 30) * DT)) foe.dir = DIRS[Math.floor(g.random() * 4)]!
        if (foe.t > 1.2 + foe.seed) { set(foe, 'aim'); foe.dir = dirOf(hero.x - foe.x, hero.y - foe.y) }
      } else if (foe.t > 0.5) {
        const v = VEC[foe.dir]
        shoot(g, foe, Math.atan2(v.y, v.x), 110, 'rock')
        g.sounds.push('shot')
        set(foe, 'walk')
        foe.seed = g.random()
        foe.dir = DIRS[Math.floor(g.random() * 4)]!
      }
    },
  },
  /** A guard behind a shield: it turns to face the hero slowly, so it can be got round; close in front it winds up and lunges. */
  knight: {
    step(g, foe, hero) {
      const near = toward(foe, hero)
      const want = dirOf(near.x, near.y)
      if (foe.mode === 'wind') { if (foe.t > 0.45) { set(foe, 'lunge'); g.sounds.push('dash') } return }
      if (foe.mode === 'lunge') {
        const v = VEC[foe.dir]
        if (!moveFoe(g, foe, v.x * speed(foe, 160) * DT, v.y * speed(foe, 160) * DT) || foe.t > 0.25) set(foe, 'recover')
        return
      }
      if (foe.mode === 'recover') { if (foe.t > 0.6) set(foe, 'walk'); return }
      // Turning takes it a moment.
      foe.n += DT
      if (want !== foe.dir && foe.n > 0.7) { foe.dir = want; foe.n = 0 }
      const v = VEC[foe.dir]
      const facing = v.x * near.x + v.y * near.y > 0.7
      if (facing && near.d < 40 && foe.t > 0.8) { set(foe, 'wind'); return }
      if (near.d > 22) moveFoe(g, foe, near.x * speed(foe, 26) * DT, near.y * speed(foe, 26) * DT)
      // A captain throws its axe from afar.
      if (foe.def.boss === undefined && foe.max >= 5 && foe.t > 2.6 && near.d > 56) {
        shoot(g, foe, Math.atan2(near.y, near.x), 130, 'axe', 2.2)
        foe.t = 0
      }
    },
  },
  /** Bones that walk: they jump back from a swing and throw a spinning bone now and then. */
  skeleton: {
    step(g, foe, hero) {
      const near = toward(foe, hero)
      foe.n -= DT
      if (g.swing > 0 && near.d < 44 && foe.mode !== 'dodge' && foe.n <= 0) {
        set(foe, 'dodge')
        foe.vx = -near.x * 140
        foe.vy = -near.y * 140
        foe.n = 1.1
      }
      if (foe.mode === 'dodge') {
        moveFoe(g, foe, foe.vx * DT, foe.vy * DT)
        foe.air = Math.sin(Math.min(1, foe.t / 0.22) * Math.PI) * 6
        if (foe.t > 0.22) { foe.air = 0; set(foe, 'walk') }
        return
      }
      if (foe.mode === 'throw') {
        if (foe.t > 0.35) { shoot(g, foe, Math.atan2(near.y, near.x), 120, 'bone', 1.6); set(foe, 'walk'); g.sounds.push('whip') }
        return
      }
      if (foe.t > 0.6 + foe.seed * 0.5) {
        foe.t = 0
        foe.seed = g.random()
        foe.gx += 1
        if (foe.gx % 4 === 3 && near.d < 120) { set(foe, 'throw'); return }
        const way = g.random() < 0.6 ? near : randomWay(g)
        foe.dir = dirOf(way.x, way.y)
      }
      const v = VEC[foe.dir]
      if (!moveFoe(g, foe, v.x * speed(foe, 50) * DT, v.y * speed(foe, 50) * DT)) foe.dir = DIRS[Math.floor(g.random() * 4)]!
    },
  },
  /** Keeps its distance, steps into line with the hero, draws (a pause) and shoots. */
  archer: {
    step(g, foe, hero) {
      const near = toward(foe, hero)
      if (foe.mode === 'draw') {
        if (foe.t > 0.55) {
          const v = VEC[foe.dir]
          shoot(g, foe, Math.atan2(v.y, v.x), 170, 'arrow', 2)
          g.sounds.push('shot')
          set(foe, 'walk')
        }
        return
      }
      foe.dir = dirOf(near.x, near.y)
      let mx = 0
      let my = 0
      if (near.d < 52) { mx = -near.x; my = -near.y }
      else if (near.d > 120) { mx = near.x; my = near.y }
      else if (Math.abs(hero.x - foe.x) < Math.abs(hero.y - foe.y)) mx = Math.sign(hero.x - foe.x)
      else my = Math.sign(hero.y - foe.y)
      moveFoe(g, foe, mx * speed(foe, 40) * DT, my * speed(foe, 40) * DT)
      if (aligned(foe, hero, 160) && foe.t > 1.3 && clearLine(g, foe, hero)) set(foe, 'draw')
    },
  },
  /** Drifts through walls toward the hero, fades away, comes back somewhere else. Only fire (or light) harms it. */
  ghost: {
    init(_g, foe) { foe.mode = 'seek' },
    step(g, foe, hero) {
      if (foe.mode === 'seek') {
        const way = toward(foe, hero)
        const wobble = Math.sin(foe.t * 3 + foe.seed * 6)
        moveFoe(g, foe, (way.x * speed(foe, 22) - way.y * wobble * 14) * DT, (way.y * speed(foe, 22) + way.x * wobble * 14) * DT)
        if (foe.t > 3 + foe.seed) set(foe, 'fade')
      } else if (foe.mode === 'fade') { if (foe.t > 0.6) set(foe, 'hidden') }
      else if (foe.mode === 'hidden') { if (foe.t > 1) { placeNear(g, foe, hero, 40, 70); set(foe, 'appear') } }
      else if (foe.t > 0.5) set(foe, 'seek')
    },
    intangible: foe => foe.mode === 'hidden',
    touchable: foe => foe.mode === 'seek',
  },
  /** A beetle in a hard shell: blows bounce off and make it rush; a bomb, the hook or the boomerang turns it over, and then it is soft. */
  shell: {
    step(g, foe, hero) {
      if (foe.mode === 'flipped') { if (foe.t > 3.2) set(foe, 'walk'); return }
      if (foe.mode === 'rush') {
        const way = toward(foe, hero)
        moveFoe(g, foe, way.x * speed(foe, 70) * DT, way.y * speed(foe, 70) * DT)
        if (foe.t > 0.8) set(foe, 'walk')
        return
      }
      const v = VEC[foe.dir]
      if (!moveFoe(g, foe, v.x * speed(foe, 22) * DT, v.y * speed(foe, 22) * DT) || foe.t > 2 + foe.seed) {
        foe.dir = g.random() < 0.5 ? dirOf(hero.x - foe.x, hero.y - foe.y) : DIRS[Math.floor(g.random() * 4)]!
        foe.t = 0
      }
    },
    clinked(_g, foe) { set(foe, 'rush') },
    touchable: foe => foe.mode !== 'flipped',
  },
  /** A stone eye in the wall or a statue: nothing harms it; it opens when the hero is in line and shoots a spark. */
  turret: {
    step(g, foe, hero) {
      if (foe.mode === 'open') {
        if (foe.t > 0.35) {
          const way = toward(foe, hero)
          shoot(g, foe, Math.atan2(way.y, way.x), 140, 'spark')
          g.sounds.push('shot')
          set(foe, 'idle')
        }
        return
      }
      if (foe.t > 1.7 && aligned(foe, hero, 200) && clearLine(g, foe, hero)) set(foe, 'open')
    },
    hit: () => 'clink',
    touchable: () => false,
  },
  /** A trap of blades in a corner: when the hero is in line it shoots across, then creeps home. Nothing stops it. */
  blade: {
    step(g, foe, hero) {
      if (foe.mode === 'go') {
        if (!moveFoe(g, foe, foe.vx * DT, foe.vy * DT)) { set(foe, 'home'); g.sounds.push('hit') }
        return
      }
      if (foe.mode === 'home') {
        const way = toward(foe, foe.home)
        if (way.d < 2) { foe.x = foe.home.x; foe.y = foe.home.y; set(foe, 'idle'); return }
        moveFoe(g, foe, way.x * 50 * DT, way.y * 50 * DT)
        return
      }
      if (foe.t > 0.3 && aligned(foe, hero, 220) && clearLine(g, foe, hero)) {
        const d = dirOf(hero.x - foe.x, hero.y - foe.y)
        foe.vx = VEC[d].x * 210
        foe.vy = VEC[d].y * 210
        set(foe, 'go')
      }
    },
    hit: () => 'clink',
  },
  /** A caster: hidden, it shows up near the hero, casts sparks, and goes again. Only open to blows while it shows. */
  wisp: {
    init(_g, foe) { foe.mode = 'hidden' },
    step(g, foe, hero) {
      if (foe.mode === 'hidden') { if (foe.t > 1.1 + foe.seed) { placeNear(g, foe, hero, 44, 72); set(foe, 'show') } }
      else if (foe.mode === 'show') { if (foe.t > 0.5) set(foe, 'cast') }
      else if (foe.mode === 'cast') {
        if (foe.t > 0.35) {
          const way = toward(foe, hero)
          const a = Math.atan2(way.y, way.x)
          for (const spread of [-0.35, 0, 0.35]) shoot(g, foe, a + spread, 95, 'spark')
          g.sounds.push('fire')
          set(foe, 'linger')
        }
      } else if (foe.mode === 'linger' && foe.t > 0.9) { set(foe, 'hidden'); foe.seed = g.random() }
    },
    intangible: foe => foe.mode === 'hidden',
    touchable: foe => foe.mode !== 'hidden',
  },
  /** Digs along under the ground toward the hero (only a mound shows), comes up, snaps, and goes under again. */
  burrower: {
    init(_g, foe) { foe.mode = 'under' },
    step(g, foe, hero) {
      const way = toward(foe, hero)
      if (foe.mode === 'under') {
        moveFoe(g, foe, way.x * speed(foe, 34) * DT, way.y * speed(foe, 34) * DT)
        if (foe.t > 1.4 + foe.seed || way.d < 14) set(foe, 'rise')
      } else if (foe.mode === 'rise') { if (foe.t > 0.4) set(foe, 'up') }
      else if (foe.mode === 'up') { if (foe.t > 1.5) set(foe, 'sink') }
      else if (foe.t > 0.4) { set(foe, 'under'); foe.seed = g.random() }
    },
    intangible: foe => foe.mode === 'under' || foe.mode === 'sink',
    touchable: foe => foe.mode === 'up',
  },

  // ── Masters ───────────────────────────────────────────────────────────────

  /**
   * A great slime coated in muck: blows slide off until fire sets it burning. It hops toward the
   * hero three times, then leaps high and comes down where the hero was, sending a ring out along
   * the floor. Wounded, it throws off little slimes as it lands.
   */
  mire: {
    step(g, foe, hero) {
      const angry = foe.hp <= foe.max / 2
      if (foe.mode === 'idle' && foe.t > (angry ? 0.4 : 0.7)) {
        if (foe.n >= 3) {
          foe.n = 0
          foe.gx = hero.x
          foe.gy = hero.y
          set(foe, 'leap')
          g.sounds.push('jump')
          return
        }
        const way = toward(foe, hero)
        const length = Math.min(way.d, angry ? 80 : 60)
        foe.vx = (way.x * length) / 0.6
        foe.vy = (way.y * length) / 0.6
        foe.n++
        set(foe, 'hop')
      } else if (foe.mode === 'hop') {
        moveFoe(g, foe, foe.vx * DT, foe.vy * DT)
        foe.air = Math.sin(Math.min(1, foe.t / 0.6) * Math.PI) * 16
        if (foe.t >= 0.6) { foe.air = 0; set(foe, 'idle'); g.shake = 0.1; g.sounds.push('push') }
      } else if (foe.mode === 'leap') {
        // Up out of sight, its shadow sliding to where it will land.
        const k = Math.min(1, foe.t / 1.1)
        foe.air = Math.sin(k * Math.PI) * 90
        const way = toward(foe, { x: foe.gx, y: foe.gy })
        moveFoe(g, foe, way.x * Math.min(way.d, 120 * DT), way.y * Math.min(way.d, 120 * DT))
        if (k >= 1) {
          foe.air = 0
          set(foe, 'land')
          g.shake = 0.4
          g.sounds.push('boom')
          g.shots.push({ x: foe.x, y: foe.y, vx: 0, vy: 0, kind: 'wave', life: 1.1, mine: false, t: 0, r: foe.def.half })
          if (angry && g.foes.filter(f => f.hp > 0 && !isBoss(f)).length < 3) for (const side of [-1, 1]) addFoe(g, foe.def.split ?? 'slime', foe.x + side * 22, foe.y + 6)
        }
      } else if (foe.mode === 'land' && foe.t > 0.9) set(foe, 'idle')
    },
    hit(g, foe, by) {
      if (foe.air > 8) return 'miss'
      if (by === 'fire') {
        foe.burn = 3.5
        g.sounds.push('fire')
        g.effects.push({ x: foe.x, y: foe.y - 8, kind: 'burn', t: 0 })
        return 'stun'
      }
      if (by === 'bomb') return 'damage'
      return foe.burn > 0 ? 'damage' : 'clink'
    },
    touchable: foe => foe.air < 10,
  },
  /**
   * A stone guardian: blows clink off. It closes in slowly, then charges; hitting a wall dazes
   * it, and so does the boomerang. Wounded, it slams the floor and throws sparks four ways.
   */
  sentinel: {
    step(g, foe, hero) {
      if (foe.mode === 'stun') {
        if (foe.t > 1.8) {
          set(foe, 'idle')
          if (foe.hp <= foe.max / 2) for (let i = 0; i < 4; i++) shoot(g, foe, (i * Math.PI) / 2 + Math.PI / 4, 90, 'spark')
        }
        return
      }
      if (foe.mode === 'wind') { if (foe.t > 0.5) set(foe, 'charge'); return }
      if (foe.mode === 'charge') {
        const v = VEC[foe.dir]
        const fast = foe.hp <= foe.max / 2 ? 160 : 125
        if (!moveFoe(g, foe, v.x * fast * DT, v.y * fast * DT)) {
          set(foe, 'stun')
          g.shake = 0.3
          g.sounds.push('boom')
        }
        return
      }
      const way = toward(foe, hero)
      moveFoe(g, foe, way.x * 22 * DT, way.y * 22 * DT)
      foe.dir = dirOf(way.x, way.y)
      if (foe.t > (foe.hp <= foe.max / 2 ? 1.5 : 2.3)) set(foe, 'wind')
    },
    hit(g, foe, by) {
      if (foe.mode === 'stun') return by === 'boomerang' ? 'miss' : 'damage'
      if (by === 'boomerang') {
        set(foe, 'stun')
        g.sounds.push('hit')
        return 'stun'
      }
      return 'clink'
    },
    touchable: foe => foe.mode !== 'stun',
  },
  /**
   * A worm of gravel under the floor: a trail of dust shows where it goes. It surfaces, spits
   * stones three ways and dives again. Its hide turns the sword, but a bomb going off by its head
   * leaves it dazed and soft for a while.
   */
  wyrm: {
    init(_g, foe) { foe.mode = 'under' },
    step(g, foe, hero) {
      const way = toward(foe, hero)
      const angry = foe.hp <= foe.max / 2
      if (foe.mode === 'under') {
        moveFoe(g, foe, way.x * (angry ? 60 : 45) * DT, way.y * (angry ? 60 : 45) * DT)
        if (foe.t > 2 && way.d < 60) set(foe, 'rise')
        if (foe.t > 3.5) set(foe, 'rise')
      } else if (foe.mode === 'rise') { if (foe.t > 0.5) set(foe, 'up') }
      else if (foe.mode === 'up') {
        if (Math.floor(foe.t / 0.8) !== Math.floor((foe.t - DT) / 0.8) && foe.t < 2) {
          const a = Math.atan2(way.y, way.x)
          for (const spread of angry ? [-0.5, -0.25, 0, 0.25, 0.5] : [-0.35, 0, 0.35]) shoot(g, foe, a + spread, 100, 'rock')
          g.sounds.push('shot')
        }
        if (foe.t > 2.4) set(foe, 'sink')
      } else if (foe.mode === 'dazed') { if (foe.t > 3.5) set(foe, 'sink') }
      else if (foe.mode === 'sink' && foe.t > 0.5) set(foe, 'under')
    },
    hit(_g, foe, by) {
      if (foe.mode === 'under' || foe.mode === 'sink') return 'miss'
      if (foe.mode === 'dazed') return by === 'bomb' ? 'miss' : 'damage'
      return 'clink'
    },
    blasted(g, foe) {
      if (foe.mode === 'up' || foe.mode === 'rise') {
        set(foe, 'dazed')
        g.sounds.push('hit')
      }
    },
    intangible: foe => foe.mode === 'under',
    touchable: foe => foe.mode === 'up' || foe.mode === 'rise',
  },
  /**
   * A great hawk, high out of reach: it circles, swoops at the hero and, wounded, throws fans of
   * feathers. The hook (or something thrown back at it) pulls it down; on the ground it can be cut.
   */
  hawk: {
    init(_g, foe) { foe.air = 24 },
    step(g, foe, hero) {
      const middle = middleOf(g)
      if (foe.mode === 'down') {
        foe.air = 0
        if (foe.t > 2.6) set(foe, 'idle')
        return
      }
      foe.air = Math.min(24, foe.air + 40 * DT)
      if (foe.mode === 'swoop') {
        moveFoe(g, foe, foe.vx * DT, foe.vy * DT)
        foe.air = Math.max(4, 24 - Math.sin(Math.min(1, foe.t / 1.1) * Math.PI) * 22)
        if (foe.t > 1.1) set(foe, 'idle')
        return
      }
      const angle = foe.t * 1.4 + foe.seed * 6
      const goal = { x: middle.x + Math.cos(angle) * 70, y: middle.y + Math.sin(angle) * 36 }
      const way = toward(foe, goal)
      moveFoe(g, foe, way.x * Math.min(way.d * 3, 90) * DT, way.y * Math.min(way.d * 3, 90) * DT)
      if (foe.hp <= foe.max / 2 && Math.floor(foe.t * 60) % 100 === 50) {
        const aim = toward(foe, hero)
        for (const spread of [-0.3, 0, 0.3]) shoot(g, foe, Math.atan2(aim.y, aim.x) + spread, 90, 'feather')
        g.sounds.push('shot')
      }
      if (foe.t > 2.6) {
        const at = toward(foe, hero)
        foe.vx = at.x * Math.min(150, at.d / 1.1 + 20)
        foe.vy = at.y * Math.min(150, at.d / 1.1 + 20)
        set(foe, 'swoop')
      }
    },
    hit(g, foe, by) {
      if (foe.mode === 'down') return by === 'hook' || by === 'boomerang' ? 'miss' : 'damage'
      if (by === 'hook' || by === 'reflect' || by === 'beam') {
        set(foe, 'down')
        foe.air = 0
        g.shake = 0.2
        g.sounds.push('hit')
        return 'stun'
      }
      return 'miss'
    },
    touchable: foe => foe.mode !== 'down' && foe.air < 8,
  },
  /**
   * The last master: it floats from place to place and casts dark fire, which the sword can bat
   * back; struck by its own fire it falls dazed, and only then can it be cut. A third of the way
   * down it calls up ghosts; two thirds down it casts three at once and sometimes bats them back.
   */
  king: {
    step(g, foe, hero) {
      const third = foe.max / 3
      if (foe.mode === 'stun') {
        foe.air = Math.max(0, foe.air - 40 * DT)
        if (foe.t > 2.4) set(foe, 'idle')
        return
      }
      foe.air = 6 + Math.sin(foe.t * 3) * 3
      if (foe.hp <= third * 2 && foe.n < 1) {
        foe.n = 1
        for (const side of [-1, 1]) addFoe(g, foe.def.split ?? 'ghost', foe.x + side * 40, foe.y + 20)
      }
      if (foe.hp <= third && foe.n < 2) {
        foe.n = 2
        for (const side of [-1, 1]) addFoe(g, foe.def.split ?? 'ghost', foe.x + side * 40, foe.y + 20)
      }
      if (foe.mode === 'idle' && foe.t > 0.8) {
        const middle = middleOf(g)
        const spots = [{ x: -70, y: -40 }, { x: 70, y: -40 }, { x: -80, y: 10 }, { x: 80, y: 10 }, { x: 0, y: -50 }]
        const pick = spots[Math.floor(g.random() * spots.length)]!
        foe.gx = middle.x + pick.x
        foe.gy = middle.y + pick.y
        set(foe, 'glide')
      } else if (foe.mode === 'glide') {
        const way = toward(foe, { x: foe.gx, y: foe.gy })
        moveFoe(g, foe, way.x * Math.min(way.d * 4, 110) * DT, way.y * Math.min(way.d * 4, 110) * DT)
        if (way.d < 2 || foe.t > 1.4) set(foe, 'cast')
      } else if (foe.mode === 'cast' && foe.t > 0.7) {
        const aim = toward(foe, hero)
        const a = Math.atan2(aim.y, aim.x)
        const fast = foe.hp <= third ? 100 : 82
        shoot(g, foe, a, fast, 'orb', 5)
        if (foe.hp <= third) for (const spread of [-0.5, 0.5]) g.shots.push({ x: foe.x, y: foe.y - foe.air, vx: Math.cos(a + spread) * 70, vy: Math.sin(a + spread) * 70, kind: 'spark', life: 3, mine: false, t: 0 })
        g.sounds.push('fire')
        set(foe, 'wait')
      } else if (foe.mode === 'wait' && foe.t > (foe.hp <= third ? 1.8 : 2.5) && !g.shots.some(shot => shot.kind === 'orb')) set(foe, 'idle')
      // Its own fire, sent back, strikes it.
      for (const shot of g.shots) {
        if (shot.kind !== 'orb' || !shot.mine || Math.hypot(foe.x - shot.x, foe.y - foe.air - shot.y) > 12) continue
        if (foe.hp <= third * 2 && foe.mode !== 'stun' && g.random() < 0.4) {
          const aim = toward(shot, hero)
          const fast = Math.hypot(shot.vx, shot.vy) + 15
          shot.vx = aim.x * fast
          shot.vy = aim.y * fast
          shot.mine = false
          g.sounds.push('hit')
        } else {
          set(foe, 'stun')
          shot.life = 0
          g.shake = 0.25
          g.sounds.push('boom')
        }
      }
    },
    hit(_g, foe, by) {
      if (foe.mode === 'stun') return by === 'sword' || by === 'beam' || by === 'fire' ? 'damage' : 'miss'
      return by === 'sword' ? 'clink' : 'miss'
    },
    touchable: foe => foe.mode !== 'stun',
  },
}

export { damageFoe }
