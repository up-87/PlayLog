<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { notForGame, reducedMotion } from '../controls'
import { sfx } from '../audio'
import { lineOf, offersHold, payout, PAYS, CHERRY_ONE, CHERRY_TWO, SEVEN_BONUS, spin, symbolAt, type Machine, type Symbol } from './machine'
import { drawSymbol, SYMBOL_SIZE } from './symbols'

/**
 * One one-armed bandit: a lit cabinet, three reels behind glass with the line across the middle,
 * the coins to bet, a lever to pull (dragged down, clicked, or Space), and now and then reels to
 * hold for the next spin. It takes the coins and tells what the line paid; the money itself is the
 * page's: [credits] is what the player has to bet with.
 */
const props = defineProps<{
  machine: Machine
  credits: number
  /** What a coin is worth, as shown ("1", "$5"). */
  coinLabel: string
  title: string
  /** The cabinet's colour. */
  color?: string
  random: () => number
  /** Whether Space and the number keys play this machine. */
  keys?: boolean
  /** The top prize shown on the marquee, for a machine that keeps one growing. */
  jackpot?: number
  disabled?: boolean
}>()
const emit = defineEmits<{ spend: [coins: number]; result: [result: { win: number; line: Symbol[]; coins: number; top: boolean }] }>()
const { t } = useI18n()

const coins = ref(1)
watch(() => props.machine, () => (coins.value = Math.min(coins.value, props.machine.maxCoins)))
const spinning = ref(false)
const stops = ref<number[]>(props.machine.strips.map(reel => Math.floor(props.random() * reel.length)))
const held = ref<boolean[]>([false, false, false])
const holdOffered = ref(false)
const lastWin = ref(0)
const showPays = ref(false)
const canSpin = computed(() => !spinning.value && !props.disabled && props.credits >= coins.value)

// ---- the reels ----
const REEL_W = 20
const ROW_H = 18
const GAP = 4
const W = 4 + 3 * REEL_W + 2 * GAP + 4
const H = 3 * ROW_H + 4
const canvas = ref<HTMLCanvasElement | null>(null)
/** Each reel's place on its strip, a stop number with a fraction while it turns. */
const pos = [...stops.value]
let anim: { from: number[]; to: number[]; start: number; ends: number[] } | undefined
let frame = 0
let lastTick = -1

function draw() {
  const context = canvas.value?.getContext('2d')
  if (!context) return
  context.imageSmoothingEnabled = false
  context.fillStyle = '#1a1420'
  context.fillRect(0, 0, W, H)
  for (let reel = 0; reel < 3; reel++) {
    const left = 4 + reel * (REEL_W + GAP)
    context.fillStyle = held.value[reel] ? '#fff3c4' : '#f6f2e8'
    context.fillRect(left, 2, REEL_W, H - 4)
    const p = pos[reel]!
    const whole = Math.floor(p)
    const frac = p - whole
    context.save()
    context.beginPath()
    context.rect(left, 2, REEL_W, H - 4)
    context.clip()
    for (let row = -2; row <= 2; row++) {
      // The stop on the line is drawn in the middle row; the strip runs downwards as it turns.
      const symbol = symbolAt(props.machine, reel, whole, -row)
      const y = 2 + ROW_H + row * ROW_H + Math.round(frac * ROW_H) + (ROW_H - SYMBOL_SIZE) / 2
      drawSymbol(context, symbol, left + (REEL_W - SYMBOL_SIZE) / 2, y)
    }
    context.restore()
    // Round glass: darker at the top and bottom.
    for (let i = 0; i < 6; i++) {
      context.fillStyle = `rgba(20,10,30,${0.32 - i * 0.05})`
      context.fillRect(left, 2 + i, REEL_W, 1)
      context.fillRect(left, H - 3 - i, REEL_W, 1)
    }
  }
  context.fillStyle = lastWin.value > 0 && !spinning.value ? '#ffd23f' : '#d7263d'
  context.fillRect(1, 2 + ROW_H + ROW_H / 2, W - 2, 1)
}

function tick(now: number) {
  frame = requestAnimationFrame(tick)
  if (anim) {
    const a = anim
    let done = true
    for (let reel = 0; reel < 3; reel++) {
      const t = Math.min(1, (now - a.start) / a.ends[reel]!)
      if (t < 1) done = false
      // Fast, then a little past the stop and back: the bandit's thunk.
      const c = 1.4
      const eased = t >= 1 ? 1 : 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2)
      pos[reel] = a.from[reel]! + (a.to[reel]! - a.from[reel]!) * eased
      const tickAt = Math.floor(pos[reel]!)
      if (reel === 0 && tickAt !== lastTick && t < 0.9) {
        lastTick = tickAt
        if (tickAt % 2 === 0) sfx('tick')
      }
    }
    if (done) finish()
  }
  draw()
}

function pull() {
  if (!canSpin.value) return
  const keep = held.value.map((on, reel) => (on && holdOffered.value ? stops.value[reel] : undefined))
  holdOffered.value = false
  emit('spend', coins.value)
  sfx('push')
  const next = spin(props.machine, props.random, keep)
  const quick = reducedMotion()
  const from = pos.map(p => Math.round(p))
  const to = next.map((stop, reel) => {
    if (keep[reel] !== undefined) return from[reel]!
    const len = props.machine.strips[reel]!.length
    // Whole turns, then on to the stop.
    const base = Math.ceil(from[reel]! / len) * len
    return base + len * (quick ? 0 : 2 + reel) + stop
  })
  stops.value = next
  spinning.value = true
  lastWin.value = 0
  anim = { from, to, start: performance.now(), ends: [0, 1, 2].map(reel => (keep[reel] !== undefined ? 1 : quick ? 120 : 900 + reel * 380)) }
}

function finish() {
  anim = undefined
  for (let reel = 0; reel < 3; reel++) pos[reel] = stops.value[reel]!
  spinning.value = false
  sfx('place')
  const line = lineOf(props.machine, stops.value)
  const win = payout(line, coins.value, props.machine.maxCoins)
  const top = line.every(symbol => symbol === 'seven') && coins.value >= props.machine.maxCoins
  lastWin.value = win
  const wasHeld = held.value.some(Boolean)
  held.value = [false, false, false]
  holdOffered.value = !wasHeld && offersHold(props.machine, stops.value, props.random)
  if (win > 0) sfx(win >= coins.value * 40 ? 'win' : 'coin')
  emit('result', { win, line, coins: coins.value, top })
}

function toggleHold(reel: number) {
  if (!holdOffered.value || spinning.value) return
  held.value = held.value.map((on, i) => (i === reel ? !on : on))
  sfx('click')
}

// ---- the lever ----
const lever = ref(0)
let leverPress: { pointer: number; y: number } | undefined
function leverDown(event: PointerEvent) {
  if (!canSpin.value) return
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
  leverPress = { pointer: event.pointerId, y: event.clientY }
}
function leverMove(event: PointerEvent) {
  if (leverPress?.pointer !== event.pointerId) return
  lever.value = Math.max(0, Math.min(1, (event.clientY - leverPress.y) / 60))
}
function leverUp(event: PointerEvent) {
  if (leverPress?.pointer !== event.pointerId) return
  leverPress = undefined
  // Pulled far enough, or only clicked: either spins.
  if (event.type !== 'pointercancel') pull()
  lever.value = 1
  window.setTimeout(() => (lever.value = 0), 180)
}

function onKey(event: KeyboardEvent) {
  if (!props.keys || notForGame(event)) return
  if (event.key === ' ' || event.key === 'Enter') {
    event.preventDefault()
    if (event.repeat) return
    lever.value = 1
    window.setTimeout(() => (lever.value = 0), 180)
    pull()
  } else if (['1', '2', '3'].includes(event.key) && !spinning.value) {
    coins.value = Math.min(Number(event.key), props.machine.maxCoins)
  } else if (['q', 'w', 'e'].includes(event.key.toLowerCase())) {
    toggleHold(['q', 'w', 'e'].indexOf(event.key.toLowerCase()))
  }
}

onMounted(() => {
  frame = requestAnimationFrame(tick)
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener('keydown', onKey)
})

const PAY_ROWS = (['seven', 'bar', 'bell', 'plum', 'cherry', 'lemon'] as const).map(symbol => ({ symbol, pays: PAYS[symbol] }))
const payCanvas = ref<HTMLCanvasElement[]>([])
watch(showPays, open => {
  if (!open) return
  requestAnimationFrame(() => {
    payCanvas.value.forEach((element, i) => {
      const context = element.getContext('2d')
      if (!context) return
      context.clearRect(0, 0, element.width, element.height)
      const symbol = i < PAY_ROWS.length ? PAY_ROWS[i]!.symbol : 'cherry'
      for (let n = 0; n < (i < PAY_ROWS.length ? 3 : i === PAY_ROWS.length ? 2 : 1); n++) drawSymbol(context, symbol, n * 15, 0)
    })
  })
})
defineExpose({ pull })
</script>

<template>
  <div class="cabinet grid justify-items-center gap-2 border-2 border-foreground p-2 shadow-[4px_4px_0_var(--hard-shadow)] select-none" :style="{ '--cab': color ?? '#b3122e' }" data-slot-machine>
    <div class="marquee w-full border-2 border-foreground px-2 py-1 text-center font-black text-[#ffd23f]" :class="{ lit: lastWin > 0 }">
      <span class="lights" aria-hidden="true" />
      <span class="relative block truncate text-sm tracking-widest uppercase">{{ title }}</span>
      <span class="relative block font-mono text-lg leading-tight" data-slot-win>
        <template v-if="lastWin > 0">{{ t('games.reels.win', { amount: lastWin }) }}</template>
        <template v-else-if="jackpot">{{ t('games.reels.jackpot', { amount: jackpot.toLocaleString() }) }}</template>
        <template v-else>{{ t('games.reels.topPrize', { amount: PAYS.seven * SEVEN_BONUS * machine.maxCoins }) }}</template>
      </span>
    </div>

    <div class="flex items-center gap-2">
      <canvas ref="canvas" :width="W" :height="H" class="reels border-2 border-foreground" :style="{ width: `${W * 3.2}px`, maxWidth: '62vw', aspectRatio: `${W} / ${H}` }" data-reels :data-stops="stops.join(',')" />
      <!-- The lever: pulled down, or clicked. -->
      <div class="relative h-28 w-8 touch-none" role="button" :aria-label="t('games.reels.pull')" :aria-disabled="!canSpin" tabindex="-1" data-lever @pointerdown="leverDown" @pointermove="leverMove" @pointerup="leverUp" @pointercancel="leverUp">
        <span class="absolute top-1 bottom-6 left-1/2 w-1.5 -translate-x-1/2 bg-[#c0c0c0]" :style="{ transform: `translateX(-50%) scaleY(${1 - lever * 0.55})`, transformOrigin: 'bottom' }" />
        <span class="absolute left-1/2 size-6 -translate-x-1/2 rounded-full border-2 border-foreground bg-[#d7263d]" :class="{ 'opacity-50': !canSpin }" :style="{ top: `${lever * 52}px` }" />
        <span class="absolute bottom-0 left-0 h-7 w-8 border-2 border-foreground bg-[#555]" />
      </div>
    </div>

    <div v-if="holdOffered" class="flex gap-2" data-holds>
      <Button v-for="reel in [0, 1, 2]" :key="reel" type="button" size="sm" :variant="held[reel] ? 'default' : 'outline'" class="w-16 font-black" :data-hold="reel" @click="toggleHold(reel)">
        {{ held[reel] ? t('games.reels.held') : t('games.reels.hold') }}
      </Button>
    </div>

    <div class="flex w-full flex-wrap items-center justify-center gap-1.5">
      <span class="text-xs font-bold">{{ t('games.reels.coins', { value: coinLabel }) }}</span>
      <Button v-for="n in machine.maxCoins" :key="n" type="button" size="sm" :variant="coins === n ? 'default' : 'outline'" class="w-9 font-black" :disabled="spinning" :data-coins="n" @click="coins = n">{{ n }}</Button>
      <Button type="button" class="ml-1 h-10 px-5 text-base font-black" :disabled="!canSpin" data-spin @click="pull">🎰 {{ t('games.reels.spin') }}</Button>
      <Button type="button" size="sm" variant="outline" :aria-expanded="showPays" data-pays @click="showPays = !showPays">{{ t('games.reels.pays') }}</Button>
    </div>

    <div v-if="showPays" class="grid w-full grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1 border-2 border-foreground bg-card p-2 text-sm" data-paytable>
      <template v-for="(row, i) in PAY_ROWS" :key="row.symbol">
        <canvas :ref="element => { if (element) payCanvas[i] = element as HTMLCanvasElement }" width="44" height="14" class="h-[21px] w-[66px]" style="image-rendering: pixelated" />
        <span class="font-mono font-bold">× {{ row.pays }}<template v-if="row.symbol === 'seven'"> · {{ t('games.reels.allCoins', { times: row.pays * SEVEN_BONUS }) }}</template></span>
      </template>
      <canvas :ref="element => { if (element) payCanvas[PAY_ROWS.length] = element as HTMLCanvasElement }" width="44" height="14" class="h-[21px] w-[66px]" style="image-rendering: pixelated" />
      <span class="font-mono font-bold">× {{ CHERRY_TWO }}</span>
      <canvas :ref="element => { if (element) payCanvas[PAY_ROWS.length + 1] = element as HTMLCanvasElement }" width="44" height="14" class="h-[21px] w-[66px]" style="image-rendering: pixelated" />
      <span class="font-mono font-bold">× {{ CHERRY_ONE }}</span>
      <p class="col-span-2 m-0 text-xs text-muted-foreground">{{ t('games.reels.payHint') }}</p>
    </div>
  </div>
</template>

<style scoped>
.cabinet { background: linear-gradient(180deg, color-mix(in srgb, var(--cab) 80%, white) 0%, var(--cab) 40%, color-mix(in srgb, var(--cab) 70%, black) 100%); }
.reels { image-rendering: pixelated; }
.marquee { position: relative; background: #1a1420; overflow: hidden; }
.lights { position: absolute; inset: 0; background-image: radial-gradient(circle, #ffd23f 0 1.5px, transparent 2px); background-size: 10px 10px; opacity: 0.25; }
.marquee.lit .lights { animation: blink 0.4s steps(2) infinite; opacity: 0.7; }
@keyframes blink { 50% { background-position: 5px 5px; } }
@media (prefers-reduced-motion: reduce) { .marquee.lit .lights { animation: none; } }
</style>
