<script setup lang="ts">
import GameIcon from '../../../GameIcon.vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import SeatStrip from '../SeatStrip.vue'
import { SKETCH_COLORS, type GuessLine, type Stroke } from '../../games/sketch'
import { wordIn } from '../../games/sketch-words'
import type { MatchView } from '../../protocol'
import { act } from '../../session'

/** Draw & Guess: the drawing (made here by the drawer), the word or its hint, and the guesses. */
type View = {
  phase: 'choose' | 'draw' | 'reveal' | 'over'; drawer: number; turn: number; turns: number; choices: number[]; word: number
  hints: { en: string; de: string } | null; strokes: Stroke[]; botPicture: { emoji: string; step: number } | null
  guessed: Record<number, number>; guesses: GuessLine[]; scores: number[]; endsAt: number; startedAt: number
}
const props = defineProps<{ match: MatchView }>()
const { t, locale } = useI18n()
const view = computed(() => props.match.view as View)
const you = computed(() => props.match.you)
const drawing = computed(() => view.value.phase === 'draw' && view.value.drawer === you.value)
const language = computed(() => (locale.value === 'de' ? 'de' : 'en'))
const hint = computed(() => (view.value.hints ? (language.value === 'de' ? view.value.hints.de : view.value.hints.en) : ''))

// ---- The clock ----
const now = ref(Date.now())
let clock: number | undefined
onMounted(() => { clock = window.setInterval(() => { now.value = Date.now() }, 250) })
onBeforeUnmount(() => window.clearInterval(clock))
const secondsLeft = computed(() => Math.max(0, Math.ceil((view.value.endsAt - now.value) / 1000)))

// ---- The canvas: 1000 × 750 units, drawn as large as it fits ----
const canvas = ref<HTMLCanvasElement>()
const color = ref(SKETCH_COLORS[0]!)
const size = ref(8)
/** The line being drawn here, not yet sent, and the last point sent of it. */
let local: number[] = []
let sending: number | undefined
let started = false

function paint() {
  const element = canvas.value
  const context = element?.getContext('2d')
  if (!element || !context) return
  const scale = element.width / 1000
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, element.width, element.height)
  const picture = view.value.botPicture
  if (picture) return paintPicture(context, element, picture)
  const strokes = [...view.value.strokes]
  if (local.length >= 2) strokes.push({ color: color.value, size: size.value, points: local })
  context.lineCap = 'round'
  context.lineJoin = 'round'
  for (const stroke of strokes) {
    context.strokeStyle = stroke.color
    context.fillStyle = stroke.color
    context.lineWidth = stroke.size * scale
    const p = stroke.points
    if (p.length === 2) {
      context.beginPath()
      context.arc(p[0]! * scale, p[1]! * scale, (stroke.size * scale) / 2, 0, Math.PI * 2)
      context.fill()
      continue
    }
    context.beginPath()
    context.moveTo(p[0]! * scale, p[1]! * scale)
    for (let i = 2; i < p.length; i += 2) context.lineTo(p[i]! * scale, p[i + 1]! * scale)
    context.stroke()
  }
}

/** A bot's drawing: its picture, coarse pixels at first, finer with every tick. */
const STEPS = [4, 5, 6, 8, 10, 12, 16, 20, 24, 32, 48]
function paintPicture(context: CanvasRenderingContext2D, element: HTMLCanvasElement, picture: { emoji: string; step: number }) {
  const resolution = STEPS[Math.min(picture.step, STEPS.length - 1)]!
  const small = document.createElement('canvas')
  small.width = resolution
  small.height = resolution
  const pen = small.getContext('2d')
  if (!pen) return
  pen.textAlign = 'center'
  pen.textBaseline = 'middle'
  pen.font = `${resolution * 0.85}px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif`
  pen.fillText(picture.emoji, resolution / 2, resolution / 2 + resolution * 0.05)
  context.imageSmoothingEnabled = false
  const side = Math.min(element.width, element.height) * 0.9
  context.drawImage(small, (element.width - side) / 2, (element.height - side) / 2, side, side)
}

function fit() {
  const element = canvas.value
  if (!element) return
  const ratio = window.devicePixelRatio || 1
  const width = element.clientWidth
  element.width = Math.round(width * ratio)
  element.height = Math.round(width * 0.75 * ratio)
  paint()
}
let observer: ResizeObserver | undefined
onMounted(() => {
  observer = new ResizeObserver(fit)
  if (canvas.value) observer.observe(canvas.value)
  void nextTick(fit)
})
onBeforeUnmount(() => {
  observer?.disconnect()
  window.clearTimeout(sending)
})
watch(() => [view.value.strokes, view.value.botPicture?.step, view.value.phase], () => paint(), { deep: true })

function point(event: PointerEvent): [number, number] {
  const box = canvas.value!.getBoundingClientRect()
  return [Math.round(((event.clientX - box.left) / box.width) * 1000), Math.round(((event.clientY - box.top) / box.height) * 750)]
}
/** Sends what is drawn so far of the line; the rest follows as it continues. */
function flush() {
  sending = undefined
  if (local.length < 2) return
  act({ type: 'stroke', points: local, color: color.value, size: size.value, continues: started })
  started = true
  // The line goes on from its last point.
  local = local.slice(-2)
}
function down(event: PointerEvent) {
  if (!drawing.value) return
  ;(event.target as HTMLElement).setPointerCapture?.(event.pointerId)
  local = point(event)
  started = false
  paint()
}
function move(event: PointerEvent) {
  if (!drawing.value || !local.length) return
  local.push(...point(event))
  paint()
  sending ??= window.setTimeout(flush, 90)
}
function up() {
  if (!local.length) return
  window.clearTimeout(sending)
  flush()
  local = []
  started = false
}

// ---- Guessing ----
const guess = ref('')
function send() {
  const text = guess.value.trim()
  if (text) act({ type: 'guess', text })
  guess.value = ''
}
const canGuess = computed(() => view.value.phase === 'draw' && you.value >= 0 && you.value !== view.value.drawer && view.value.guessed[you.value] === undefined)
const lineText = (line: GuessLine) => (line.correct ? t('games.cards.sketch.gotIt') : line.word !== undefined ? wordIn(line.word, language.value) : line.text)
const SIZES = [3, 8, 18, 40]
const status = computed(() => {
  const v = view.value
  const drawer = props.match.seats[v.drawer]?.name
  if (v.phase === 'choose') return v.drawer === you.value ? t('games.cards.sketch.chooseWord') : t('games.cards.sketch.choosing', { name: drawer })
  if (v.phase === 'draw') return drawing.value ? t('games.cards.sketch.drawThis', { word: wordIn(v.word, language.value) }) : v.word >= 0 ? t('games.cards.sketch.youGotIt', { word: wordIn(v.word, language.value) }) : t('games.cards.sketch.guessWhat', { name: drawer })
  if (v.phase === 'reveal') return t('games.cards.sketch.itWas', { word: wordIn(v.word, language.value) })
  return ''
})
</script>

<template>
  <div class="flex flex-col gap-2" data-sketch>
    <div class="board-side">
      <div class="flex justify-between text-xs font-bold text-muted-foreground">
        <span>{{ t('games.cards.sketch.turnNo', { turn: Math.min(view.turn + 1, view.turns), turns: view.turns }) }}</span>
        <span v-if="view.phase === 'draw' || view.phase === 'choose'" class="font-mono" :class="secondsLeft <= 10 ? 'text-destructive' : ''" data-seconds><GameIcon name="timer" /> {{ secondsLeft }}s</span>
      </div>
      <SeatStrip :seats="match.seats" :you="you" :current="view.phase === 'draw' || view.phase === 'choose' ? view.drawer : undefined" :autopilot="match.autopilot">
        <template #detail="{ seat }">
          <span class="font-bold">{{ t('games.cards.points', { count: view.scores[seat] }) }}</span>
          <span class="text-[0.65rem]">{{ seat === view.drawer ? `✏️ ${t('games.cards.sketch.draws')}` : '' }}<template v-if="seat !== view.drawer && view.guessed[seat] !== undefined"><GameIcon name="check" /> +{{ view.guessed[seat] }}</template></span>
        </template>
      </SeatStrip>
      <p class="m-0 text-center text-sm font-black" role="status">{{ status }}</p>
      <p v-if="hint && view.word < 0" class="m-0 text-center font-mono text-xl font-black tracking-[0.3em]" data-hint>{{ hint }}</p>
    </div>
    <div class="board-side">
      <section v-if="view.phase === 'choose' && view.drawer === you" class="grid grid-cols-3 gap-2" data-word-choices>
        <Button v-for="word in view.choices" :key="word" type="button" class="font-black" :data-word="word" @click="act({ type: 'choose', word })">{{ wordIn(word, language) }}</Button>
      </section>
      <canvas
        ref="canvas"
        class="sketch-pad w-full touch-none border-2 border-foreground/80 bg-white"
        :class="{ live: drawing }"
        :aria-label="t('games.cards.sketch.pad')"
        data-pad
        @pointerdown="down"
        @pointermove="move"
        @pointerup="up"
        @pointercancel="up"
        @pointerleave="up"
      />
      <section v-if="drawing" class="flex flex-wrap items-center justify-center gap-1" data-tools>
        <button v-for="each in SKETCH_COLORS" :key="each" type="button" class="size-7 border-2" :class="color === each ? 'border-foreground ring-2 ring-primary' : 'border-foreground/40'" :style="{ background: each }" :aria-label="each" :aria-pressed="color === each" :data-color="each" @click="color = each" />
        <span class="mx-1" />
        <button v-for="each in SIZES" :key="each" type="button" class="grid size-8 place-items-center border-2" :class="size === each ? 'border-foreground bg-primary' : 'border-foreground/40 bg-card'" :aria-pressed="size === each" :data-size="each" @click="size = each">
          <span class="rounded-full bg-foreground" :style="{ width: `${Math.max(3, each / 2)}px`, height: `${Math.max(3, each / 2)}px` }" />
        </button>
        <Button type="button" variant="outline" size="sm" data-undo-stroke @click="act({ type: 'undo' })">↶</Button>
        <Button type="button" variant="outline" size="sm" data-clear @click="act({ type: 'clear' })"><GameIcon name="trash" /></Button>
      </section>
      <form v-if="canGuess" class="flex gap-2" data-guess @submit.prevent="send">
        <input v-model="guess" type="text" class="h-10 min-w-0 flex-1 border-2 border-foreground/70 bg-card px-2" maxlength="40" :placeholder="t('games.cards.sketch.guessHere')" autocomplete="off" enterkeyhint="send" data-guess-input />
        <Button type="submit" class="font-black" :disabled="!guess.trim()">{{ t('games.cards.sketch.send') }}</Button>
      </form>
      <ol class="m-0 flex max-h-28 list-none flex-col-reverse gap-0.5 overflow-y-auto p-0 text-sm" data-guesses>
        <li v-for="(line, index) in [...view.guesses].reverse()" :key="index" :class="line.correct ? 'font-black text-[#17803f]' : ''">
          <span class="font-bold">{{ match.seats[line.seat]?.name }}:</span> {{ lineText(line) }}
        </li>
      </ol>
    </div>
  </div>
</template>

<style scoped>
.sketch-pad { display: block; aspect-ratio: 4 / 3; max-width: max(16rem, calc((100cqh - 17rem) * 4 / 3)); margin-inline: auto; box-shadow: 4px 4px 0 var(--hard-shadow); image-rendering: pixelated; }
.sketch-pad.live { cursor: crosshair; }
</style>
