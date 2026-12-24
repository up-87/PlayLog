<script setup lang="ts">
import { computed, onBeforeUnmount, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import SeatStrip from '../SeatStrip.vue'
import { BRIDGE, BURROWS, hoppers, landing, PATH, SLIDE, SLIDE_TO, TOP, type BunnyState } from '../../games/bunny'
import type { MatchView } from '../../protocol'
import { act } from '../../session'
import { FOOT, H, LINE, PEAK, scaleAt, stonesAlong, W } from './bunnyHill'
import { PIECE_COLORS, useWalk } from './race'

/**
 * Bunny Hill: a round grassy hill seen from above at a slant, stepping stones circling up it to
 * the clover on top, burrows among them, a slope that slides a bunny back down, a drawbridge over a
 * gully (the two take turns: every mole raises the bridge and shuts the slope, or the other way), the
 * meadow in front.
 * The card row keeps its size whatever it shows, so nothing shifts when a card is turned up.
 */
const props = defineProps<{ match: MatchView }>()
const { t } = useI18n()
const view = computed(() => props.match.view as BunnyState & { left: number })
const you = computed(() => props.match.you)
const myTurn = computed(() => view.value.phase === 'play' && view.value.current === you.value)

// One stone's room left out after the bridge's stone, for the gully.
const placed = stonesAlong(PATH + 1).filter((_, index) => index !== BRIDGE)
/** Where stone [n] lies; the top is the clover. */
const stone = (n: number): { x: number; y: number } => (n >= TOP ? { x: PEAK.x, y: PEAK.y } : placed[n - 1]!)
const stones = placed.map((at, index) => ({ n: index + 1, ...at, s: scaleAt(at.y), burrow: (BURROWS as readonly number[]).includes(index + 1) }))

/** The path in pieces, each as wide as it looks at its height. */
const trail = (() => {
  const pieces: { d: string; s: number }[] = []
  for (let i = 0; i < LINE.length - 1; i += 6) {
    const part = LINE.slice(i, i + 7)
    pieces.push({ d: part.map((p, k) => `${k ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '), s: scaleAt(part[0]!.y) })
  }
  return pieces
})()

/** The slope, from its stone down to the one at its foot, bowing outwards. */
const slopeFrom = stone(SLIDE)
const slopeTo = stone(SLIDE_TO)
const slopeMid = { x: (slopeFrom.x + slopeTo.x) / 2, y: (slopeFrom.y + slopeTo.y) / 2 + 3 }
const slope = `M${slopeFrom.x.toFixed(1)},${slopeFrom.y.toFixed(1)} Q${slopeMid.x.toFixed(1)},${slopeMid.y.toFixed(1)} ${slopeTo.x.toFixed(1)},${slopeTo.y.toFixed(1)}`
const slopeAt = (v: number) => ({
  x: (1 - v) ** 2 * slopeFrom.x + 2 * (1 - v) * v * slopeMid.x + v ** 2 * slopeTo.x,
  y: (1 - v) ** 2 * slopeFrom.y + 2 * (1 - v) * v * slopeMid.y + v ** 2 * slopeTo.y,
})
/** The chevrons along the slope, pointing down it. */
const chevrons = [0.3, 0.5, 0.7].map((u) => {
  const p = slopeAt(u)
  const q = slopeAt(u + 0.02)
  return { ...p, angle: (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI }
})

/** The drawbridge: halfway between its two stones, turned along the path, as big as it looks there. */
const bridge = (() => {
  const a = stone(BRIDGE)
  const b = stone(BRIDGE + 1)
  const x = (a.x + b.x) / 2
  const y = (a.y + b.y) / 2
  const len = Math.hypot(b.x - a.x, b.y - a.y)
  const gap = len * 0.5
  return { x, y, s: scaleAt(y), gap, angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI, near: { x: x - ((b.x - a.x) / len) * gap * 0.5, y: y - ((b.y - a.y) / len) * gap * 0.5 } }
})()
/** Whether the drawbridge is up and the slope shut, as every other mole leaves them. */
const shut = computed(() => !!view.value.switched)
/** Where the barrier stands across the top of a shut slope, turned across it. */
const barrier = (() => {
  const p = slopeAt(0.1)
  const q = slopeAt(0.12)
  return { ...p, angle: (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI + 90 }
})()

/** Whether ([x], [y]) is on the hill, [margin] in from its foot. */
const onHill = (x: number, y: number, margin = 0.94) => ((x - FOOT.cx) / FOOT.rx) ** 2 + ((y - FOOT.cy) / FOOT.ry) ** 2 < margin ** 2
/** Tufts and flowers on the hill, always in the same places, kept off the path; smaller higher up. */
const decor = (() => {
  let seed = 11
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const out: { x: number; y: number; s: number; kind: 'tuft' | 'flower'; hue: string }[] = []
  const hues = ['#fff', '#ffd84d', '#ff9ec2', '#c9b5ff']
  for (let tries = 0; tries < 900 && out.length < 70; tries++) {
    const y = FOOT.cy - FOOT.ry + rnd() * FOOT.ry * 2
    const x = FOOT.cx + (rnd() * 2 - 1) * FOOT.rx
    if (!onHill(x, y)) continue
    const s = scaleAt(y)
    if (LINE.some((p) => Math.abs(p.y - y) < 5 * s && Math.abs(p.x - x) < 5 * s)) continue
    if ([0.1, 0.25, 0.4, 0.55, 0.7, 0.85].some((u) => Math.hypot(slopeAt(u).x - x, slopeAt(u).y - y) < 4.5)) continue
    if (Math.hypot(x - PEAK.x, y - PEAK.y) < 8) continue
    out.push({ x, y, s, kind: rnd() < 0.6 ? 'tuft' : 'flower', hue: hues[Math.floor(rnd() * hues.length)]! })
  }
  return out
})()

/** Where bunny [bunny] of [seat] waits in the meadow, along the foot of the hill. */
function meadow(seat: number, bunny: number) {
  const count = props.match.seats.length
  const x = 12 + ((seat + 0.5) / count) * (W - 24) + (bunny - 1.5) * 6
  return { x, y: H - 6 + (bunny % 2) * 1.5 }
}

const walk = useWalk<number>(
  // The hop itself, not seq: turning up the next card bumps seq too, and would show the hop again.
  () => JSON.stringify(view.value.last ?? null),
  () => {
    const last = view.value.last
    if (last?.bunny === undefined || last.from === undefined || last.to === undefined) return undefined
    const start = Math.max(last.from, 0)
    const top = last.slid ?? last.to
    const path = [last.from, ...Array.from({ length: Math.max(top - start, 0) }, (_, n) => start + n + 1)]
    if (last.slid) path.push(last.to)
    return { key: `${last.seat}:${last.bunny}`, path }
  },
  200,
)

const choices = computed(() => (myTurn.value && view.value.choosing ? new Set(hoppers(view.value, you.value)) : new Set<number>()))
const bunnies = computed(() => view.value.bunnies.flatMap((places, seat) => places.map((place, bunny) => {
  const shown = walk.value?.key === `${seat}:${bunny}` ? walk.value.at : place
  if (shown === -2) return []
  const at = shown <= -1 ? meadow(seat, bunny) : stone(shown)
  return [{ seat, bunny, place: shown, ...at, s: shown <= -1 ? 1.3 : 1.3 * scaleAt(at.y), live: seat === you.value && choices.value.has(bunny) }]
})).flat())
/** Where a bunny chosen would end: a ring on the stone (past the slope, if it slides). */
const landings = computed(() => (myTurn.value && view.value.choosing && typeof view.value.card === 'number'
  ? [...choices.value].map((bunny) => ({ bunny, ...landing(view.value, view.value.bunnies[you.value]![bunny]!, view.value.card as number) })).filter((each) => each.to >= 1)
  : []))

function hop(bunny: number) {
  if (choices.value.has(bunny)) act({ type: 'hop', bunny })
}
// One bunny to hop only: it goes by itself after a moment.
let auto: number | undefined
watch(() => [view.value.cardId, view.value.choosing, myTurn.value] as const, () => {
  window.clearTimeout(auto)
  const only = [...choices.value]
  if (only.length !== 1) return
  auto = window.setTimeout(() => hop(only[0]!), 900)
}, { immediate: true })
onBeforeUnmount(() => window.clearTimeout(auto))

const left = (seat: number) => view.value.bunnies[seat]!.filter((place) => place !== -2).length
const cardText = computed(() => {
  const card = view.value.card
  if (card === undefined) return ''
  return card === 'mole' ? t('games.bunny.mole') : t('games.bunny.hops', { count: card })
})
const status = computed(() => {
  if (view.value.phase !== 'play') return ''
  if (!myTurn.value) return t('games.cards.turnOf', { name: props.match.seats[view.value.current]?.name })
  return view.value.choosing ? t('games.bunny.pick') : t('games.bunny.draw')
})
const canDraw = computed(() => myTurn.value && !view.value.choosing)
</script>

<template>
  <div class="flex flex-col gap-2" data-bunny>
    <div class="board-side">
      <SeatStrip :seats="match.seats" :you="you" :current="view.phase === 'play' ? view.current : undefined" :out="match.seats.map((_, seat) => !left(seat))" :autopilot="match.autopilot">
        <template #detail="{ seat }">
          <span class="flex items-center gap-0.5 font-bold" :aria-label="t('games.bunny.left', { count: left(seat) })">
            <span v-for="(bunny, index) in view.bunnies[seat]" :key="index" class="size-2.5 rounded-full border border-black/60" :style="{ background: bunny === -2 ? 'transparent' : PIECE_COLORS[seat] }" />
          </span>
        </template>
      </SeatStrip>
      <!-- Fixed sizes all through: the deck, the card's slot and the text beside them never move. -->
      <div class="mx-auto grid h-16 grid-cols-[3rem_3rem_11rem] items-center gap-3">
        <button type="button" class="deck relative h-16 w-12 border-2 border-foreground/80" :class="{ ready: canDraw }" :disabled="!canDraw" :aria-label="t('games.bunny.drawButton')" data-bunny-deck @click="act({ type: 'draw' })">
          <span class="absolute inset-0 grid place-items-center text-xl">🐾</span>
          <span class="absolute right-0.5 bottom-0 text-[0.6rem] font-black text-white tabular-nums">{{ view.left }}</span>
        </button>
        <div class="slot relative h-16 w-12">
          <Transition name="flip">
            <div v-if="view.card !== undefined" :key="view.cardId" class="card absolute inset-0 grid place-items-center border-2 border-foreground/80 bg-[#fffaf0] text-center leading-none text-[#1d140a]" :class="{ mole: view.card === 'mole' }" data-bunny-card>
              <svg v-if="view.card === 'mole'" viewBox="-4.5 -4 9 8" class="size-9" aria-hidden="true"><ellipse cx="0" cy="1" rx="3" ry="2.4" fill="#5a3b26" stroke="#2a1a0e" stroke-width="0.35" /><circle cx="0" cy="-0.6" r="1.9" fill="#6b4a32" stroke="#2a1a0e" stroke-width="0.35" /><ellipse cx="0" cy="0.4" rx="0.75" ry="0.55" fill="#f19bb0" /><circle cx="-0.75" cy="-1" r="0.25" fill="#111" /><circle cx="0.75" cy="-1" r="0.25" fill="#111" /><path d="M -2.6 1.6 l -1 0.6 M -2.6 1.9 l -0.6 0.9 M 2.6 1.6 l 1 0.6 M 2.6 1.9 l 0.6 0.9" stroke="#f19bb0" stroke-width="0.4" /></svg>
              <span v-else class="flex flex-col items-center gap-0.5 text-lg font-black"><span>{{ view.card }}</span><span class="text-[0.6rem]">{{ '🐾'.repeat(view.card) }}</span></span>
            </div>
          </Transition>
        </div>
        <div class="grid h-16 grid-rows-[2rem_1rem_1rem] content-center gap-0.5 overflow-hidden">
          <Button type="button" class="h-8 font-black" :class="{ invisible: !canDraw }" :tabindex="canDraw ? 0 : -1" data-draw @click="act({ type: 'draw' })">🃏 {{ t('games.bunny.drawButton') }}</Button>
          <p class="m-0 truncate text-sm leading-4 font-black" role="status">{{ status }}</p>
          <p class="m-0 truncate text-xs leading-4 text-muted-foreground">{{ cardText }}</p>
        </div>
      </div>
    </div>
    <div class="board-side">
      <svg :viewBox="`0 0 ${W} ${H}`" class="hill mx-auto w-full max-w-[min(40rem,calc((100svh-15rem)*1.29))] select-none" role="img" :aria-label="t('games.bunny.board')">
        <defs>
          <linearGradient id="bunny-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#5db8ea" />
            <stop offset="70%" stop-color="#bfe7fb" />
            <stop offset="100%" stop-color="#e4f6ff" />
          </linearGradient>
          <radialGradient id="bunny-hill" cx="42%" cy="30%" r="70%">
            <stop offset="0%" stop-color="#b4e47a" />
            <stop offset="55%" stop-color="#7fc34c" />
            <stop offset="100%" stop-color="#4a9030" />
          </radialGradient>
          <linearGradient id="bunny-shade" x1="0.2" y1="0" x2="0.9" y2="1">
            <stop offset="0%" stop-color="#ffffff" stop-opacity="0.16" />
            <stop offset="50%" stop-color="#ffffff" stop-opacity="0" />
            <stop offset="100%" stop-color="#173d0e" stop-opacity="0.3" />
          </linearGradient>
          <linearGradient id="bunny-ground" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#8fcf62" />
            <stop offset="100%" stop-color="#5aa83a" />
          </linearGradient>
          <radialGradient id="bunny-stone" cx="40%" cy="30%" r="75%">
            <stop offset="0%" stop-color="#ffffff" />
            <stop offset="55%" stop-color="#dcd6c8" />
            <stop offset="100%" stop-color="#9d9584" />
          </radialGradient>
        </defs>
        <!-- Sky with the sun and clouds, the land far off on the skyline, the meadow all round. -->
        <rect x="0" y="0" :width="W" :height="H" fill="url(#bunny-sky)" />
        <g transform="translate(142 10)">
          <circle r="7.5" fill="#ffe27a" opacity="0.3" />
          <circle r="4.6" fill="#ffd23f" stroke="#f0a800" stroke-width="0.5" />
        </g>
        <g fill="#fff" opacity="0.95">
          <g transform="translate(22 10)"><ellipse rx="8" ry="2.8" /><circle cx="-2.6" cy="-2" r="3" /><circle cx="2.4" cy="-2.6" r="3.6" /></g>
          <g transform="translate(100 7) scale(0.6)"><ellipse rx="8" ry="2.8" /><circle cx="-2.6" cy="-2" r="3" /><circle cx="2.4" cy="-2.6" r="3.6" /></g>
        </g>
        <path :d="`M0,24 C14,16 26,15 40,21 C52,14 66,14 78,20 C92,13 108,13 120,20 C134,14 148,15 ${W},21 V30 H0 Z`" fill="#8fc7a8" />
        <rect x="0" y="26" :width="W" :height="H - 26" fill="url(#bunny-ground)" />
        <!-- Trees round the foot of the hill, smaller farther off. -->
        <g v-for="(tree, index) in [{ x: 9, y: 37, s: 0.6 }, { x: 151, y: 35, s: 0.55 }, { x: 4, y: 100, s: 1.1 }, { x: 156, y: 98, s: 1 }, { x: 146, y: 108, s: 0.8 }]" :key="`t${index}`" :transform="`translate(${tree.x} ${tree.y}) scale(${tree.s})`">
          <ellipse cx="2" cy="5" rx="4" ry="1.4" fill="#000" opacity="0.2" />
          <rect x="-0.8" y="0" width="1.6" height="5" fill="#6b4423" />
          <circle cy="-2" r="4.4" fill="#3e8a32" />
          <circle cx="-1.6" cy="-3.2" r="2.6" fill="#57a843" />
        </g>
        <!-- The hill: its shadow on the meadow, then the hill lit from the upper left. -->
        <ellipse :cx="FOOT.cx + 5" :cy="FOOT.cy + 4" :rx="FOOT.rx" :ry="FOOT.ry" fill="#2c5f1c" opacity="0.3" />
        <ellipse :cx="FOOT.cx" :cy="FOOT.cy" :rx="FOOT.rx" :ry="FOOT.ry" fill="url(#bunny-hill)" stroke="#2f6b1f" stroke-width="0.6" />
        <!-- The summit's crown, a little lighter. -->
        <ellipse :cx="PEAK.x" :cy="PEAK.y + 1" :rx="FOOT.rx * 0.16" :ry="FOOT.ry * 0.16" fill="#b4e47a" opacity="0.7" />
        <ellipse :cx="FOOT.cx" :cy="FOOT.cy" :rx="FOOT.rx" :ry="FOOT.ry" fill="url(#bunny-shade)" />
        <!-- Tufts and flowers. -->
        <g v-for="(each, index) in decor" :key="`d${index}`" :transform="`translate(${each.x.toFixed(1)} ${each.y.toFixed(1)}) scale(${each.s.toFixed(2)})`">
          <path v-if="each.kind === 'tuft'" d="M-1.5,0.7 L-0.8,-1.2 L0,0.5 L0.6,-1.6 L1.5,0.7" fill="none" stroke="#3f8a2a" stroke-width="0.55" stroke-linejoin="round" />
          <g v-else>
            <circle v-for="petal in 5" :key="petal" :cx="Math.cos(petal * 1.2566) * 0.85" :cy="Math.sin(petal * 1.2566) * 0.85" r="0.65" :fill="each.hue" />
            <circle r="0.5" fill="#f5a800" />
          </g>
        </g>
        <!-- The path: a dirt track cut into the hillside, its bank below in shade, narrower farther off. -->
        <path v-for="(piece, index) in trail" :key="`pl${index}`" :d="piece.d" :transform="`translate(0 ${(2.2 * piece.s).toFixed(2)})`" fill="none" stroke="#2f6b1f" stroke-opacity="0.45" :stroke-width="9.5 * piece.s" stroke-linecap="round" stroke-linejoin="round" />
        <path v-for="(piece, index) in trail" :key="`pe${index}`" :d="piece.d" fill="none" stroke="#94713f" :stroke-width="8.4 * piece.s" stroke-linecap="round" stroke-linejoin="round" />
        <path v-for="(piece, index) in trail" :key="`pi${index}`" :d="piece.d" fill="none" stroke="#e6cc93" :stroke-width="6.6 * piece.s" stroke-linecap="round" stroke-linejoin="round" />
        <!-- The gully across the path, and the drawbridge over it: planks when down, a raised flap on chains when up. -->
        <g :transform="`translate(${bridge.x.toFixed(2)} ${bridge.y.toFixed(2)}) rotate(${bridge.angle.toFixed(1)})`">
          <rect :x="-bridge.gap / 2" :y="-9 * bridge.s" :width="bridge.gap" :height="18 * bridge.s" rx="1.4" fill="#3d2a16" />
          <rect :x="-bridge.gap / 2 + 0.6" :y="-8.4 * bridge.s" :width="bridge.gap - 1.2" :height="16.8 * bridge.s" rx="1" fill="#4f8fc4" />
          <g v-if="!shut" data-bunny-bridge="down">
            <rect :x="-bridge.gap / 2 - 1.2" :y="-3.6 * bridge.s" :width="bridge.gap + 2.4" :height="7.2 * bridge.s" fill="#a8743c" stroke="#5b3f22" stroke-width="0.5" />
            <line v-for="plank in 3" :key="plank" :x1="-bridge.gap / 2 - 1.2 + ((bridge.gap + 2.4) * plank) / 4" :x2="-bridge.gap / 2 - 1.2 + ((bridge.gap + 2.4) * plank) / 4" :y1="-3.6 * bridge.s" :y2="3.6 * bridge.s" stroke="#7a4f22" stroke-width="0.4" />
          </g>
        </g>
        <!-- The slope down, with chevrons; faded behind a barrier while shut. -->
        <g :opacity="shut ? 0.45 : 1">
          <path :d="slope" fill="none" stroke="#7a4f22" stroke-width="5" stroke-linecap="round" />
          <path :d="slope" fill="none" stroke="#c98a3e" stroke-width="3.6" stroke-linecap="round" />
        </g>
        <g v-if="shut" :transform="`translate(${barrier.x.toFixed(2)} ${barrier.y.toFixed(2)}) rotate(${barrier.angle.toFixed(1)})`" data-bunny-barrier>
          <line x1="-3.6" x2="3.6" y1="0" y2="0" stroke="#fff" stroke-width="1.3" stroke-linecap="round" />
          <line x1="-3.6" x2="3.6" y1="0" y2="0" stroke="#d8342c" stroke-width="1.3" stroke-dasharray="1.2 1.2" />
        </g>
        <path v-for="(each, index) in chevrons" v-show="!shut" :key="`c${index}`" d="M-0.9,-1.2 L0.6,0 L-0.9,1.2" fill="none" stroke="#fff6dc" stroke-width="0.6" stroke-linecap="round" stroke-linejoin="round" :transform="`translate(${each.x.toFixed(1)} ${each.y.toFixed(1)}) rotate(${each.angle.toFixed(0)})`" />
        <!-- The stones and burrows. -->
        <g v-for="each in stones" :key="each.n" :transform="`translate(${each.x.toFixed(2)} ${each.y.toFixed(2)}) scale(${each.s.toFixed(3)})`">
          <template v-if="view.open.includes(each.n)">
            <ellipse cy="0.4" rx="4.6" ry="2.9" fill="#6b4423" />
            <ellipse cy="0.6" rx="3.5" ry="2.1" fill="#120a04" class="burrow-open" />
          </template>
          <template v-else-if="each.burrow">
            <ellipse cy="0.8" rx="4" ry="2.5" fill="#5b3f22" />
            <ellipse rx="3.8" ry="2.4" fill="#8f6a44" />
            <ellipse cy="-0.3" rx="2.6" ry="1.4" fill="#a9845a" />
            <path d="M-2.2,-0.6 Q0,-1.6 2.2,-0.6" fill="none" stroke="#6fb944" stroke-width="0.6" stroke-linecap="round" />
          </template>
          <template v-else>
            <ellipse cy="0.8" rx="3.9" ry="2.4" fill="#00000038" />
            <ellipse rx="3.8" ry="2.4" fill="url(#bunny-stone)" stroke="#857e6e" stroke-width="0.4" />
          </template>
          <!-- The slope's stone: a sign, an arrow down while open, a cross while shut. -->
          <g v-if="each.n === SLIDE" transform="translate(5 -3.6)" :aria-label="t(shut ? 'games.bunny.slopeShut' : 'games.bunny.slope')" role="img">
            <line x1="0" y1="0" x2="0" y2="4" stroke="#5b3f22" stroke-width="0.6" />
            <rect x="-2.2" y="-3" width="4.4" height="3.4" rx="0.4" :fill="shut ? '#c9c4b8' : '#ffd23f'" stroke="#5b3f22" stroke-width="0.4" />
            <path v-if="shut" d="M-1,-2.3 L1,-0.3 M1,-2.3 L-1,-0.3" fill="none" stroke="#d8342c" stroke-width="0.6" stroke-linecap="round" />
            <path v-else d="M-1.2,-2 L0,-0.5 L1.2,-2" fill="none" stroke="#5b3f22" stroke-width="0.6" stroke-linecap="round" stroke-linejoin="round" />
          </g>
        </g>
        <!-- The drawbridge's posts, and its flap when raised, in front of the stones. -->
        <g :transform="`translate(${bridge.near.x.toFixed(2)} ${bridge.near.y.toFixed(2)}) scale(${bridge.s.toFixed(3)})`">
          <rect x="-4.6" y="-4" width="1.4" height="5" fill="#5b3f22" />
          <rect x="3.2" y="-4" width="1.4" height="5" fill="#5b3f22" />
          <g v-if="shut" class="flap" data-bunny-bridge="up">
            <rect x="-3.6" y="-10" width="7.2" height="10" fill="#a8743c" stroke="#5b3f22" stroke-width="0.5" />
            <line v-for="plank in 3" :key="plank" x1="-3.6" x2="3.6" :y1="-10 + plank * 2.5" :y2="-10 + plank * 2.5" stroke="#7a4f22" stroke-width="0.4" />
            <path d="M-3.9,-4 L-3.4,-9.6 M3.9,-4 L3.4,-9.6" stroke="#333" stroke-width="0.45" stroke-dasharray="0.6 0.4" />
          </g>
        </g>
        <!-- The mole, at the burrow it opened last. -->
        <g v-if="view.open.length" :key="`mole${view.open.at(-1)}`" :transform="`translate(${stone(view.open.at(-1)!).x + 4.5 * scaleAt(stone(view.open.at(-1)!).y)} ${stone(view.open.at(-1)!).y - 2.5}) scale(${scaleAt(stone(view.open.at(-1)!).y)})`"><g class="mole-pop"><ellipse cx="0" cy="1" rx="3" ry="2.4" fill="#5a3b26" stroke="#2a1a0e" stroke-width="0.35" /><circle cx="0" cy="-0.6" r="1.9" fill="#6b4a32" stroke="#2a1a0e" stroke-width="0.35" /><ellipse cx="0" cy="0.4" rx="0.75" ry="0.55" fill="#f19bb0" /><circle cx="-0.75" cy="-1" r="0.25" fill="#111" /><circle cx="0.75" cy="-1" r="0.25" fill="#111" /><path d="M -2.6 1.6 l -1 0.6 M -2.6 1.9 l -0.6 0.9 M 2.6 1.6 l 1 0.6 M 2.6 1.9 l 0.6 0.9" stroke="#f19bb0" stroke-width="0.4" /></g></g>
        <!-- The clover on the summit. -->
        <g :transform="`translate(${PEAK.x} ${PEAK.y - 1})`">
          <ellipse cy="2.4" rx="6" ry="1.6" fill="#2c5f1c" opacity="0.35" />
          <path d="M0,0.5 Q0.4,2.4 1.2,3.2" fill="none" stroke="#1a6b22" stroke-width="0.6" stroke-linecap="round" />
          <circle v-for="leaf in 4" :key="leaf" :cx="Math.cos((leaf * Math.PI) / 2 + Math.PI / 4) * 2" :cy="Math.sin((leaf * Math.PI) / 2 + Math.PI / 4) * 1.7 - 1" r="2.1" fill="#2fbf3a" stroke="#1a6b22" stroke-width="0.4" />
          <circle cy="-1" r="0.7" fill="#f5c400" />
        </g>
        <!-- Tufts in the meadow in front, where the bunnies wait. -->
        <g v-for="index in 14" :key="`m${index}`" :transform="`translate(${index * 11 - 3} ${H - 3 - (index % 3) * 3})`">
          <path d="M-1.5,0.7 L-0.8,-1.2 L0,0.5 L0.6,-1.6 L1.5,0.7" fill="none" stroke="#3a7d24" stroke-width="0.55" stroke-linejoin="round" />
        </g>
        <circle v-for="each in landings" :key="`l${each.bunny}`" v-bind="{ cx: stone(each.to).x, cy: stone(each.to).y }" :r="4.4 * scaleAt(stone(each.to).y)" fill="none" stroke="#111" stroke-width="0.7" stroke-dasharray="1.4 1" class="target" />
        <!-- The bunnies. -->
        <g
          v-for="each in bunnies"
          :key="`${each.seat}:${each.bunny}`"
          class="bunny"
          :class="{ live: each.live }"
          :style="{ transform: `translate(${each.x}px, ${each.y - 2 * each.s}px) scale(${each.s})`, '--fur': PIECE_COLORS[each.seat] }"
          :data-bunny-piece="`${each.seat}:${each.bunny}`"
          :role="each.live ? 'button' : undefined"
          :aria-label="each.live ? t('games.bunny.hopBunny', { n: each.bunny + 1 }) : undefined"
          @click="each.seat === you && hop(each.bunny)"
        >
          <ellipse cx="0" cy="2.3" rx="2.6" ry="0.9" fill="rgb(0 0 0 / 0.3)" />
          <ellipse cx="-0.9" cy="-3.6" rx="0.6" ry="1.8" fill="var(--fur)" stroke="#222" stroke-width="0.3" transform="rotate(-12 -0.9 -3.6)" />
          <ellipse cx="0.9" cy="-3.6" rx="0.6" ry="1.8" fill="var(--fur)" stroke="#222" stroke-width="0.3" transform="rotate(12 0.9 -3.6)" />
          <ellipse cx="-0.9" cy="-3.5" rx="0.25" ry="1.1" fill="#ffd0dc" transform="rotate(-12 -0.9 -3.5)" />
          <ellipse cx="0.9" cy="-3.5" rx="0.25" ry="1.1" fill="#ffd0dc" transform="rotate(12 0.9 -3.5)" />
          <ellipse cx="0" cy="0.6" rx="2.3" ry="1.9" fill="var(--fur)" stroke="#222" stroke-width="0.35" />
          <ellipse cx="0" cy="1" rx="1.2" ry="1.1" fill="#fff" opacity="0.85" />
          <circle cx="2.1" cy="1.2" r="0.6" fill="#fff" stroke="#222" stroke-width="0.2" />
          <circle cx="0" cy="-1.5" r="1.45" fill="var(--fur)" stroke="#222" stroke-width="0.35" />
          <circle cx="-0.5" cy="-1.7" r="0.24" fill="#111" />
          <circle cx="0.5" cy="-1.7" r="0.24" fill="#111" />
          <circle cx="0" cy="-1.1" r="0.22" fill="#ff7a9a" />
        </g>
      </svg>
    </div>
  </div>
</template>

<style scoped>
.hill { box-shadow: 4px 4px 0 var(--hard-shadow); }
.deck { background: repeating-linear-gradient(45deg, #2f6b1f, #2f6b1f 4px, #3f8a2a 4px, #3f8a2a 8px); box-shadow: 3px 3px 0 var(--hard-shadow); }
.deck.ready { cursor: pointer; outline: 2px solid #ffd23f; outline-offset: 2px; }
.slot { perspective: 300px; }
.card { box-shadow: 3px 3px 0 var(--hard-shadow); backface-visibility: hidden; }
.card.mole { background: #6b4423; color: white; }
.bunny { transition: transform 190ms ease-out; }
.bunny.live { cursor: pointer; animation: bunny-bob 0.6s ease-in-out infinite alternate; }
.burrow-open { animation: burrow 400ms ease-out; transform-box: fill-box; transform-origin: center; }
.mole-pop { animation: mole 600ms cubic-bezier(0.2, 0.8, 0.3, 1.4); }
.flap { animation: flap 450ms ease-out; transform-box: fill-box; transform-origin: bottom; }
.target { animation: spin 2s linear infinite; transform-box: fill-box; transform-origin: center; }
/* The new card turns over on top of the old one, which goes as it lands: the slot never empties. */
.flip-enter-active { transition: transform 0.22s ease-out; z-index: 1; }
.flip-leave-active { transition: opacity 0.22s step-end; }
.flip-enter-from { transform: rotateY(-90deg); }
.flip-leave-to { opacity: 0; }
@keyframes bunny-bob { to { filter: drop-shadow(0 0 1.5px #000); translate: 0 -1px; } }
@keyframes burrow { from { transform: scale(0.1); } }
@keyframes mole { from { opacity: 0; transform: translateY(4px); } }
@keyframes flap { from { transform: scaleY(0.15); } }
@keyframes spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .bunny, .flip-enter-active, .flip-leave-active { transition: none; } .bunny.live, .burrow-open, .mole-pop, .target, .flap { animation: none; } }
</style>
