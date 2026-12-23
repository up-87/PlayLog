<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { sfx } from '../audio'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { bestScore, notForGame } from '../controls'
import { usePixelScreen } from '../pixels'
import { useGamePaused, type GameProps, type GameResult } from '../registry'
import { buy, change, market, newAccount, newsAt, rating, RULES, sell, TICKS, TICKS_PER_SECOND, worth, type Account, type Rating } from './logic'

const props = defineProps<GameProps>()
const paused = useGamePaused()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()

const rules = RULES[props.level]
const chart = market(props.seed, props.level)
const WIDTH = 160
const HEIGHT = 90
/** Where now is on the chart; the future to its right stays dark. */
const NOW_X = 124
const canvas = ref<HTMLCanvasElement | null>(null)
const state = ref<'ready' | 'playing' | 'over'>('ready')
const tick = ref(0)
const account = ref<Account>(newAccount())
/** Whether the player holds on: all in while they do. */
const holding = ref(false)
/** Which ticks the account was in the market, to colour the line. */
const inMarket = new Uint8Array(TICKS + 1)
const trades: { tick: number; bought: boolean }[] = []
const best = bestScore(`playlog.stonks.best.${props.level}`)
const bestShown = ref(best.get())
const finalRating = ref<Rating>()
let frame = 0
let last = 0
let due = 0
/** The chart's scale, eased towards the prices in view so it does not jump. */
let low = 90
let high = 110

const price = computed(() => chart.prices[tick.value]!)
const value = computed(() => worth(account.value, price.value))
const made = computed(() => change(value.value))
const invested = computed(() => account.value.shares > 0)
const news = computed(() => newsAt(chart, tick.value))
const secondsLeft = computed(() => Math.ceil((TICKS - tick.value) / TICKS_PER_SECOND))

function press() {
  if (state.value === 'over') return
  holding.value = true
  start()
}

function release() {
  holding.value = false
}

function start() {
  if (state.value !== 'ready') return
  state.value = 'playing'
  last = performance.now()
  frame = requestAnimationFrame(loop)
}

function loop(now: number) {
  if (paused.value) {
    last = now
    frame = requestAnimationFrame(loop)
    return
  }
  due += Math.min(now - last, 100)
  last = now
  const every = 1000 / TICKS_PER_SECOND
  while (due >= every && tick.value < TICKS) {
    due -= every
    step()
  }
  screen.draw()
  if (tick.value >= TICKS) return finish()
  frame = requestAnimationFrame(loop)
}

/** One tick on: a trade where the player's hold changed, then the price moves. */
function step() {
  const at = chart.prices[tick.value]!
  if (holding.value && !invested.value) {
    account.value = buy(account.value, at, rules)
    sfx('rocket')
    trades.push({ tick: tick.value, bought: true })
  } else if (!holding.value && invested.value) {
    account.value = sell(account.value, at, rules)
    sfx('coin')
    trades.push({ tick: tick.value, bought: false })
  }
  inMarket[tick.value] = invested.value ? 1 : 0
  tick.value++
}

function finish() {
  state.value = 'over'
  if (invested.value) {
    account.value = sell(account.value, price.value, rules)
    trades.push({ tick: tick.value, bought: false })
  }
  const score = Math.round(value.value)
  finalRating.value = rating(score)
  if (best.offer(score)) bestShown.value = score
  screen.draw()
  window.setTimeout(() => emit('finished', { outcome: 'DONE', score, text: t('games.stonks.result', { score, made: signed(change(score)), rating: t(`games.stonks.rating.${finalRating.value}`) }) }), 1800)
}

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`)

/** A trade's mark: an arrow under the line for a buy, over it for a sale. */
function mark(context: CanvasRenderingContext2D, px: number, py: number, bought: boolean) {
  context.fillStyle = bought ? '#3ddc84' : '#ffd23f'
  const side = bought ? 1 : -1
  context.fillRect(px - 2, py + 4 * side, 5, 1)
  context.fillRect(px - 1, py + 3 * side, 3, 1)
  context.fillRect(px, py + 2 * side, 1, 1)
}

function background(context: CanvasRenderingContext2D) {
  context.fillStyle = '#0d1117'
  context.fillRect(0, 0, WIDTH, HEIGHT)
  context.fillStyle = 'rgba(255, 255, 255, 0.05)'
  for (let y = 10; y < HEIGHT; y += 16) context.fillRect(0, y, WIDTH, 1)
}

/** The whole minute once it is over: every price, when the account was in, each trade, and where each headline hit. */
function paintWhole(context: CanvasRenderingContext2D) {
  background(context)
  const lowest = Math.min(...chart.prices)
  const highest = Math.max(...chart.prices, lowest + 1)
  const y = (p: number) => Math.round(HEIGHT - 9 - ((p - lowest) / (highest - lowest)) * (HEIGHT - 20))
  const x = (n: number) => Math.round(3 + (n / TICKS) * (WIDTH - 6))
  // Where the minute started, faint, to see what holding throughout would have made.
  context.fillStyle = 'rgba(255, 255, 255, 0.25)'
  for (let n = 0; n < WIDTH; n += 3) context.fillRect(n, y(chart.prices[0]!), 1, 1)
  for (let n = 1; n <= TICKS; n++) {
    const a = y(chart.prices[n - 1]!)
    const b = y(chart.prices[n]!)
    context.fillStyle = inMarket[n - 1] ? (b <= a ? '#3ddc84' : '#ff5c5c') : '#6b7280'
    context.fillRect(x(n), Math.min(a, b), 1, Math.abs(a - b) + 1)
  }
  for (const trade of trades) mark(context, x(trade.tick), y(chart.prices[Math.min(trade.tick, TICKS)]!), trade.bought)
  // The headlines, as notches along the bottom: green pushed up, red down, grey was fake.
  for (const item of chart.news) {
    context.fillStyle = item.kind === 'up' ? '#3ddc84' : item.kind === 'down' ? '#ff5c5c' : '#6b7280'
    context.fillRect(x(item.hits), HEIGHT - 3, 2, 3)
  }
}

function paint(context: CanvasRenderingContext2D) {
  if (state.value === 'over') return paintWhole(context)
  background(context)
  const from = Math.max(0, tick.value - NOW_X)
  const shown = chart.prices.slice(from, tick.value + 1)
  const wantLow = Math.min(...shown) * 0.97
  const wantHigh = Math.max(...shown) * 1.03
  low += (wantLow - low) * 0.15
  high += (Math.max(wantHigh, low + 5) - high) * 0.15
  const y = (p: number) => Math.round(HEIGHT - 6 - ((p - low) / (high - low)) * (HEIGHT - 14))
  const x = (n: number) => NOW_X - (tick.value - n)
  // The price so far: green while the account was in, grey while out.
  for (let n = from + 1; n <= tick.value; n++) {
    const a = y(chart.prices[n - 1]!)
    const b = y(chart.prices[n]!)
    context.fillStyle = inMarket[n - 1] ? (b <= a ? '#3ddc84' : '#ff5c5c') : '#6b7280'
    context.fillRect(x(n), Math.min(a, b), 1, Math.abs(a - b) + 1)
  }
  // Each trade: a mark below the line for a buy, above for a sale.
  for (const trade of trades) if (trade.tick >= from) mark(context, x(trade.tick), y(chart.prices[trade.tick]!), trade.bought)
  // Now: a dotted line, the future dark.
  context.fillStyle = 'rgba(0, 0, 0, 0.35)'
  context.fillRect(NOW_X + 1, 0, WIDTH - NOW_X - 1, HEIGHT)
  context.fillStyle = 'rgba(255, 210, 63, 0.6)'
  for (let n = 0; n < HEIGHT; n += 3) context.fillRect(NOW_X + 1, n, 1, 1)
  const head = y(price.value)
  context.fillStyle = invested.value ? '#3ddc84' : '#ffffff'
  context.fillRect(NOW_X - 1, head - 1, 3, 3)
}

const screen = usePixelScreen(canvas, WIDTH, HEIGHT, 206, paint)

function onKey(event: KeyboardEvent) {
  if (notForGame(event) || event.key !== ' ') return
  event.preventDefault()
  if (event.type === 'keydown') {
    if (!event.repeat) press()
  } else release()
}
onMounted(() => {
  window.addEventListener('keydown', onKey)
  window.addEventListener('keyup', onKey)
  window.addEventListener('blur', release)
  screen.draw()
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('keyup', onKey)
  window.removeEventListener('blur', release)
})

const RATING_ICON: Record<Rating, string> = { paper: '🧻', retail: '🛒', stonks: '📈', moon: '🚀' }
</script>

<template>
  <div class="grid justify-items-center gap-2 select-none" data-stonks>
    <div class="flex w-full items-baseline gap-3">
      <span class="font-mono text-xs text-muted-foreground" data-time><GameIcon name="timer" /> {{ secondsLeft }}s</span>
      <span class="mr-auto font-mono text-xs text-muted-foreground" data-best>{{ t('games.stonks.best', { score: bestShown }) }}</span>
      <!-- Once the minute is over, its rating, up here so the whole chart stays in sight. -->
      <span v-if="finalRating" class="st-pop flex items-center gap-1 border-2 border-foreground bg-card px-1.5 text-sm font-bold shadow-[2px_2px_0_var(--hard-shadow)]" data-rating :data-value="finalRating">{{ RATING_ICON[finalRating] }} {{ t(`games.stonks.rating.${finalRating}`) }}</span>
      <span class="font-mono text-xs font-bold tabular-nums" :class="made >= 0 ? 'text-[var(--chart-green)]' : 'text-destructive'" data-change>{{ signed(made) }}%</span>
      <span class="font-mono text-lg font-black tabular-nums" data-worth><GameIcon name="coin" /> {{ Math.round(value) }}</span>
    </div>
    <div class="relative grid w-full place-items-center">
      <canvas
        ref="canvas"
        class="block touch-none border-2 border-foreground/80 shadow-[4px_4px_0_var(--hard-shadow)]"
        :aria-label="t('games.stonks.name')"
        @pointerdown.prevent="press"
        @pointerup="release"
        @pointerleave="release"
        @pointercancel="release"
      />
      <!-- The headline of the moment, as a breaking-news strip over the chart. -->
      <div v-if="news && state === 'playing'" :key="news.at" class="st-news pointer-events-none absolute top-2 left-1/2 max-w-[92%] -translate-x-1/2 border-2 border-foreground bg-card px-2 py-1 text-center text-sm font-bold shadow-[3px_3px_0_var(--hard-shadow)]" data-news :data-kind="news.kind">
        <span class="mr-1 bg-destructive px-1 font-mono text-[0.65rem] text-white">{{ t('games.stonks.breaking') }}</span>{{ t(`games.stonks.news.${news.kind}.${news.headline}`) }}
      </div>
      <p v-if="state === 'ready'" class="pointer-events-none absolute bottom-[18%] m-0 bg-card/90 px-2 font-mono text-sm font-bold" data-ready>{{ t('games.stonks.start') }}</p>
    </div>
    <button
      type="button"
      class="w-full max-w-md touch-none border-2 border-foreground py-3 text-lg font-black shadow-[4px_4px_0_var(--hard-shadow)] transition-colors"
      :class="holding ? 'translate-x-[2px] translate-y-[2px] bg-[var(--chart-green)] text-white shadow-[2px_2px_0_var(--hard-shadow)]' : 'bg-primary text-primary-foreground'"
      :disabled="state === 'over'"
      data-hold
      @pointerdown.prevent="press"
      @pointerup="release"
      @pointerleave="release"
      @pointercancel="release"
      @contextmenu.prevent
    >{{ holding ? t('games.stonks.holding') : t('games.stonks.hold') }}</button>
  </div>
</template>

<style scoped>
.st-news { animation: st-slide 0.25s ease-out; }
.st-pop { animation: st-pop 0.3s ease-out; }
@keyframes st-slide { from { transform: translateY(-8px); opacity: 0; } }
@keyframes st-pop { from { transform: scale(0.6); opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  .st-news, .st-pop { animation: none; }
}
</style>
