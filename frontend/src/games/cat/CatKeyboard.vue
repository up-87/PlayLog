<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { sfx } from '../audio'
import { vTooltip } from '@/directives/tooltip'
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { bestScore, notForGame } from '../controls'
import { Random } from '../random'
import { useGamePaused, type GameProps, type GameResult } from '../registry'
import { BACK, isCatWord, keyboard, LASER_BONUS, lasers, leapMs, RULES, scoreOf, slip, SPACE, type Key } from './logic'
import { MORE_WORDS } from './words'

const props = defineProps<GameProps>()
const paused = useGamePaused()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()

const language = MORE_WORDS[props.language] ? props.language : 'en'
const rules = RULES[props.level]
const keys = keyboard(language)
const keyOf = new Map(keys.map(key => [key.label, key]))
const paws = new Random(props.seed, `cat|${props.level}|paws`)
const dots = lasers(keys, rules.seconds, new Random(props.seed, `cat|${props.level}|lasers`))

const state = ref<'ready' | 'playing' | 'over'>('ready')
/** The game's clock in milliseconds: it runs only while the game is played and not on hold. */
const clock = ref(0)
const endsAt = ref(rules.seconds * 1000)
const cat = ref<Key>(keyOf.get('G')!)
/** The leap under way: where to, how long it takes, and when on the clock the cat lands. */
const leap = ref<{ to: Key; ms: number; lands: number }>()
const queue: Key[] = []
const typed = ref('')
const sent = ref<{ word: string; points: number; id: number }[]>([])
const score = ref(0)
/** Keys pressed a moment ago, to light them up: by label, with which press it was and whether a back paw slipped onto it. */
const pressed = ref(new Map<string, { at: number; slipped: boolean }>())
const caught = new Set<number>()
const bubble = ref<{ text: string; good: boolean; id: number }>()
const best = bestScore(`playlog.cat.best.${props.level}.${language}`)
const bestShown = ref(best.get())
const page = ref<HTMLElement | null>(null)
let frame = 0
let last = 0
let ids = 0

const laser = computed(() => dots.findIndex((dot, index) => !caught.has(index) && clock.value >= dot.from && clock.value < dot.until))
const laserKey = computed(() => (laser.value >= 0 ? dots[laser.value]!.key : undefined))
const left = computed(() => Math.max(0, endsAt.value - clock.value))
const near = computed(() => state.value === 'playing' && left.value < 8000)
const walked = computed(() => Math.min(1, clock.value / endsAt.value))

function jump(key: Key | undefined) {
  if (!key || state.value === 'over') return
  start()
  if (leap.value) {
    if (queue.length < 6) queue.push(key)
    return
  }
  take(key)
}

function take(key: Key) {
  const ms = leapMs(cat.value, key, rules)
  sfx('jump')
  leap.value = { to: key, ms, lands: clock.value + ms }
}

function start() {
  if (state.value !== 'ready') return
  state.value = 'playing'
  last = performance.now()
  frame = requestAnimationFrame(loop)
}

function loop(now: number) {
  const spent = Math.min(now - last, 100)
  last = now
  if (!paused.value) {
    clock.value += spent
    if (leap.value && clock.value >= leap.value.lands) {
      land(leap.value.to)
      leap.value = undefined
      const next = queue.shift()
      if (next) take(next)
    }
    if (clock.value >= endsAt.value) return finish()
  }
  frame = requestAnimationFrame(loop)
}

function press(label: string, slipped = false) {
  const id = ids++
  pressed.value = new Map(pressed.value).set(label, { at: id, slipped })
  window.setTimeout(() => {
    if (pressed.value.get(label)?.at !== id) return
    const after = new Map(pressed.value)
    after.delete(label)
    pressed.value = after
  }, 260)
}

function land(key: Key) {
  cat.value = key
  press(key.label)
  if (key.label === SPACE) send()
  else if (key.label === BACK) typed.value = typed.value.slice(0, -1)
  else {
    if (typed.value.length < 16) typed.value += key.label
    const paw = slip(keys, key, rules, paws)
    if (paw) {
      press(paw.label, true)
      if (typed.value.length < 16) typed.value += paw.label
    }
  }
  if (laserKey.value === key.label) {
    caught.add(laser.value)
    endsAt.value += LASER_BONUS * 1000
    sfx('key')
    say(t('games.cat.laser', { seconds: LASER_BONUS }), true)
  }
}

function send() {
  const word = typed.value
  if (!word) return
  typed.value = ''
  const points = scoreOf(word, language)
  score.value += points
  sfx(points ? 'coin' : 'wrong')
  sent.value = [...sent.value, { word, points, id: ids++ }].slice(-40)
  say(points ? (isCatWord(word, language) ? t('games.cat.catWord', { points }) : `+${points}`) : t('games.cat.gibberish'), points > 0)
  nextTick(() => page.value?.scrollTo({ top: page.value.scrollHeight }))
}

function say(text: string, good: boolean) {
  const id = ids++
  bubble.value = { text, good, id }
  window.setTimeout(() => {
    if (bubble.value?.id === id) bubble.value = undefined
  }, 1100)
}

function finish() {
  state.value = 'over'
  leap.value = undefined
  queue.length = 0
  if (best.offer(score.value)) bestShown.value = score.value
  window.setTimeout(() => emit('finished', { outcome: 'DONE', score: score.value }), 1800)
}

function onKey(event: KeyboardEvent) {
  if (notForGame(event)) return
  const label = event.key === ' ' ? SPACE : event.key === 'Backspace' ? BACK : /^[a-zA-Z]$/.test(event.key) ? event.key.toUpperCase() : undefined
  if (!label) return
  event.preventDefault()
  jump(keyOf.get(label))
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener('keydown', onKey)
})

/** Where a key is on the keyboard, in per cent of its size: ten keys across, four rows down. */
const box = (key: Key) => ({ left: `${key.x * 10}%`, top: `${key.y * 25}%`, width: `${key.width * 10}%`, height: '25%' })
const catSpot = computed(() => {
  const key = leap.value?.to ?? cat.value
  return { left: `${(key.x + key.width / 2) * 10}%`, top: `${(key.y + 0.5) * 25}%`, transitionDuration: `${leap.value?.ms ?? 0}ms` }
})
</script>

<template>
  <div class="mx-auto grid w-full max-w-xl gap-2 select-none" data-cat>
    <div class="flex items-baseline gap-3">
      <span class="mr-auto font-mono text-xs text-muted-foreground" data-best>{{ t('games.cat.best', { score: bestShown }) }}</span>
      <span class="font-mono text-lg font-black tabular-nums" data-score>{{ String(score).padStart(4, '0') }}</span>
    </div>
    <!-- The owner's way back: footsteps walk to the door; when they reach it, the game is over. -->
    <div class="relative h-7 border-2 border-foreground bg-card" :class="{ 'ck-shake': near }" data-owner v-tooltip="t('games.cat.owner', { seconds: Math.ceil(left / 1000) })" :aria-label="t('games.cat.owner', { seconds: Math.ceil(left / 1000) })">
      <div class="absolute inset-y-0 left-0" :class="near ? 'bg-destructive/30' : 'bg-primary/30'" :style="{ width: `${walked * 100}%` }" />
      <span class="absolute top-1/2 -translate-y-1/2 text-base leading-none" :style="{ left: `calc(${walked * 100}% - ${walked * 1.5}rem)` }"><GameIcon name="steps" /></span>
      <span class="absolute top-1/2 right-1 -translate-y-1/2 text-base leading-none"><GameIcon name="door" /></span>
    </div>
    <!-- The owner's document, with what the cat sent and is typing. -->
    <div class="relative">
      <div ref="page" class="h-28 overflow-y-auto border-2 border-foreground bg-white p-2 font-mono text-sm leading-relaxed text-neutral-800 shadow-[4px_4px_0_var(--hard-shadow)]" data-document>
        <span class="text-neutral-500">{{ t('games.cat.document') }}</span>
        <template v-for="item in sent" :key="item.id">
          {{ ' ' }}<span :class="item.points ? 'bg-yellow-200 px-0.5 font-black' : 'text-neutral-400 line-through decoration-neutral-300'" :data-sent="item.points ? 'word' : 'gibberish'">{{ item.word.toLowerCase() }}</span>
        </template>
        {{ ' ' }}<span class="font-bold" data-typed>{{ typed.toLowerCase() }}</span><span class="ck-caret">▏</span>
      </div>
      <span v-if="bubble" :key="bubble.id" class="ck-bubble pointer-events-none absolute -top-3 right-2 border-2 border-foreground px-2 font-mono text-sm font-black shadow-[2px_2px_0_var(--hard-shadow)]" :class="bubble.good ? 'bg-primary text-primary-foreground' : 'bg-card'" data-bubble>{{ bubble.text }}</span>
      <div v-if="state === 'over'" class="ck-pop absolute inset-0 grid place-items-center bg-foreground/40" data-caught>
        <span class="border-2 border-foreground bg-card px-3 py-1 text-xl font-black shadow-[4px_4px_0_var(--hard-shadow)]"><GameIcon name="person" /> {{ t('games.cat.caught') }}</span>
      </div>
    </div>
    <!-- The keyboard, the cat on it. -->
    <div class="relative mt-1 aspect-[10/4] w-full touch-none border-2 border-foreground bg-neutral-800 p-1 shadow-[4px_4px_0_var(--hard-shadow)]" data-keyboard>
      <div class="relative h-full w-full">
        <button
          v-for="key in keys"
          :key="key.label"
          type="button"
          class="absolute p-[2px]"
          :style="box(key)"
          :data-key="key.label === SPACE ? 'space' : key.label"
          :aria-label="key.label === SPACE ? t('games.cat.space') : key.label === BACK ? t('games.cat.erase') : key.label"
          @pointerdown.prevent="jump(key)"
        >
          <span
            class="grid h-full w-full place-items-center border border-black/60 font-mono text-[clamp(0.6rem,2.6cqw,1rem)] font-bold transition-colors"
            :class="pressed.has(key.label) ? (pressed.get(key.label)!.slipped ? 'bg-orange-300 text-black' : 'bg-primary text-primary-foreground') : 'bg-neutral-100 text-neutral-700'"
          >{{ key.label === SPACE ? '' : key.label }}<span v-if="laserKey === key.label" class="ck-laser absolute size-2.5 rounded-full bg-red-500" data-laser /></span>
        </button>
        <span class="ck-cat pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-[70%] text-[clamp(1.6rem,7cqw,2.6rem)] leading-none" :class="{ 'ck-hop': leap }" :style="catSpot" data-cat-sprite>🐈</span>
      </div>
      <p v-if="state === 'ready'" class="pointer-events-none absolute inset-x-0 -top-1 m-0 text-center"><span class="bg-card/90 px-2 font-mono text-sm font-bold" data-ready>{{ t('games.cat.start') }}</span></p>
    </div>
  </div>
</template>

<style scoped>
[data-cat] { container-type: inline-size; }
.ck-cat { transition-property: left, top; transition-timing-function: ease-out; }
.ck-hop { animation: ck-hop 0.2s ease-out; }
.ck-caret { animation: ck-blink 1s steps(1) infinite; }
.ck-laser { animation: ck-blink 0.4s steps(1) infinite; box-shadow: 0 0 6px 2px rgb(239 68 68 / 0.8); }
.ck-bubble, .ck-pop { animation: ck-pop 0.25s ease-out; }
.ck-shake { animation: ck-shake 0.5s ease-in-out infinite; }
@keyframes ck-hop { 50% { scale: 1.35; } }
@keyframes ck-blink { 50% { opacity: 0; } }
@keyframes ck-pop { from { transform: scale(0.6); opacity: 0; } }
@keyframes ck-shake { 25% { transform: translateX(-2px); } 75% { transform: translateX(2px); } }
@media (prefers-reduced-motion: reduce) {
  .ck-cat { transition: none; }
  .ck-hop, .ck-caret, .ck-laser, .ck-bubble, .ck-pop, .ck-shake { animation: none; }
}
</style>
