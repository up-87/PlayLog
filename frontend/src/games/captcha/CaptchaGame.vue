<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { sfx } from '../audio'
import { vTooltip } from '@/directives/tooltip'
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { bestScore } from '../controls'
import { Random } from '../random'
import { useGamePaused, type GameProps, type GameResult } from '../registry'
import {
  CHECKS, gapAt, gridPassed, holdAnswer, patienceAnswer, pointsFor, robots, rotatePassed, RULES, run, sliderPassed, STRIKES, typePassed, type Check,
} from './logic'

const props = defineProps<GameProps>()
const paused = useGamePaused()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()

const rules = RULES[props.level]
const checks = run(props.seed, props.level)
const bots = robots(props.seed)
const shuffler = new Random(props.seed, `captcha|${props.level}|moves`)
const best = bestScore(`playlog.captcha.best.${props.level}`)
const bestShown = ref(best.get())

const phase = ref<'ready' | 'check' | 'verdict' | 'over'>('ready')
const index = ref(0)
const strikes = ref(0)
const score = ref(0)
/** Milliseconds into the check shown, on hold while the game is. */
const clock = ref(0)
const verdict = ref<{ ok: boolean; text: string }>()
const check = computed<Check>(() => checks[index.value]!)
const left = computed(() => Math.max(0, rules.seconds - clock.value / 1000))
let frame = 0
let last = 0

// What the player did in the check shown; set afresh for each.
const spot = ref({ x: 50, y: 50 })
const dodgesLeft = ref(0)
const picked = ref<number[]>([])
const input = ref('')
const shaking = ref(false)
const slider = ref(0)
const turns = ref(0)
const holdFrom = ref<number>()
const order = shallowRef<number[]>([])
const scrolledDown = ref(false)
/** Why a hold did not pass, to try again. */
const verdictHint = ref('')
const soldSoul = ref(false)
/** When each robot beside the player passed the check, in milliseconds into it. */
const botTimes = ref<number[]>([])

function begin() {
  if (phase.value !== 'ready') return
  phase.value = 'check'
  reset()
  last = performance.now()
  frame = requestAnimationFrame(loop)
}

function reset() {
  clock.value = 0
  const now = check.value
  spot.value = { x: 50, y: 50 }
  dodgesLeft.value = now.kind === 'checkbox' ? now.dodges : 0
  verdictHint.value = ''
  picked.value = []
  input.value = ''
  slider.value = 0
  turns.value = 0
  holdFrom.value = undefined
  order.value = now.kind === 'disguise' ? Array.from({ length: now.size }, (_, i) => i) : []
  scrolledDown.value = false
  soldSoul.value = now.kind === 'terms' && now.trap
  botTimes.value = bots.map((_, i) => 150 + i * 220 + shuffler.int(150))
}

let moved = 0
function loop(now: number) {
  const spent = Math.min(now - last, 100)
  last = now
  if (!paused.value && phase.value === 'check') {
    clock.value += spent
    const shown = check.value
    if (shown.kind === 'disguise' && shown.moves && clock.value - moved > 900) {
      moved = clock.value
      order.value = shuffler.shuffle(order.value)
    }
    if (left.value <= 0) strike(t('games.captcha.verdict.timeout'))
  }
  if (phase.value !== 'over') frame = requestAnimationFrame(loop)
}
onBeforeUnmount(() => cancelAnimationFrame(frame))

function pass() {
  if (phase.value !== 'check') return
  score.value += pointsFor(left.value)
  sfx('match')
  verdict.value = { ok: true, text: t('games.captcha.verdict.ok') }
  phase.value = 'verdict'
  window.setTimeout(next, 900)
}

function strike(text: string) {
  if (phase.value !== 'check') return
  strikes.value++
  sfx('alarm')
  verdict.value = { ok: false, text }
  phase.value = 'verdict'
  window.setTimeout(next, 1500)
}

function next() {
  if (strikes.value >= STRIKES) return finish('LOST')
  if (index.value + 1 >= CHECKS) return finish('WON')
  index.value++
  verdict.value = undefined
  moved = 0
  reset()
  phase.value = 'check'
}

function finish(outcome: 'WON' | 'LOST') {
  phase.value = 'over'
  if (best.offer(score.value)) bestShown.value = score.value
  const text = t(outcome === 'WON' ? 'games.captcha.verified' : 'games.captcha.flagged', { score: score.value })
  window.setTimeout(() => emit('finished', { outcome, score: score.value, text }), 1200)
}

function shake() {
  shaking.value = false
  requestAnimationFrame(() => { shaking.value = true })
  window.setTimeout(() => { shaking.value = false }, 400)
}

// Each kind of check.
function dodge() {
  if (dodgesLeft.value <= 0) return false
  dodgesLeft.value--
  spot.value = { x: 30 + shuffler.int(40), y: 20 + shuffler.int(60) }
  return true
}
function tick(event: Event) {
  if (dodge()) event.preventDefault()
  else pass()
}

function toggle(cell: number) {
  picked.value = picked.value.includes(cell) ? picked.value.filter(i => i !== cell) : [...picked.value, cell]
}
function verifyGrid() {
  const shown = check.value
  if (shown.kind !== 'grid') return
  if (gridPassed(shown, picked.value)) pass()
  else strike(t('games.captcha.verdict.wrong'))
}

function verifyType() {
  const shown = check.value
  if (shown.kind !== 'type') return
  if (typePassed(shown, input.value)) pass()
  else {
    input.value = ''
    shake()
  }
}

const gap = computed(() => (check.value.kind === 'slider' ? gapAt(check.value, clock.value / 1000) : 0))
/** Where [share] per cent of the slider's track is, the piece kept whole inside it. */
const along = (share: number) => `calc(1.75rem + (100% - 3.5rem) * ${share / 100})`
function letGo() {
  const shown = check.value
  if (shown.kind !== 'slider' || slider.value === 0) return
  if (sliderPassed(shown, slider.value, clock.value / 1000)) pass()
  else shake()
}

function verifyRotate() {
  const shown = check.value
  if (shown.kind !== 'rotate') return
  if (rotatePassed(shown, turns.value)) pass()
  else shake()
}

function answerCount(answer: number) {
  const shown = check.value
  if (shown.kind !== 'count') return
  if (answer === shown.answer) pass()
  else strike(t('games.captcha.verdict.miscount', { count: shown.answer }))
}

function answerSum(answer: number) {
  const shown = check.value
  if (shown.kind !== 'patience') return
  const result = patienceAnswer(shown, answer, clock.value / 1000)
  if (result === 'ok') pass()
  else strike(t(`games.captcha.verdict.${result === 'wrong' ? 'wrong_sum' : result}`))
}

function holdDown() {
  if (check.value.kind === 'hold' && phase.value === 'check') holdFrom.value = clock.value
}
function holdUp() {
  const shown = check.value
  if (shown.kind !== 'hold' || holdFrom.value === undefined) return
  const held = (clock.value - holdFrom.value) / 1000
  holdFrom.value = undefined
  const result = holdAnswer(shown, held)
  if (result === 'ok') pass()
  else {
    verdictHint.value = t(`games.captcha.verdict.${result}`, { seconds: held.toFixed(1) })
    shake()
  }
}
const held = computed(() => (holdFrom.value === undefined ? 0 : (clock.value - holdFrom.value) / 1000))

function pickRobot(robot: number) {
  const shown = check.value
  if (shown.kind !== 'disguise') return
  if (robot === shown.spy) pass()
  else strike(t('games.captcha.verdict.offended'))
}

function onScroll(event: Event) {
  const box = event.target as HTMLElement
  if (box.scrollTop + box.clientHeight >= box.scrollHeight - 4) scrolledDown.value = true
}
function accept() {
  if (check.value.kind !== 'terms' || !scrolledDown.value) return
  if (soldSoul.value) strike(t('games.captcha.verdict.soul'))
  else pass()
}

const prompt = computed(() => {
  const shown = check.value
  switch (shown.kind) {
    case 'checkbox': return t('games.captcha.prompt.checkbox')
    case 'grid': return t(`games.captcha.topics.${shown.topic}`)
    case 'count': return t('games.captcha.prompt.count', { target: shown.target })
    case 'patience': return t('games.captcha.prompt.patience', { a: shown.a, b: shown.b })
    case 'hold': return t('games.captcha.prompt.hold', { seconds: shown.seconds })
    default: return t(`games.captcha.prompt.${shown.kind}`)
  }
})
</script>

<template>
  <div class="mx-auto grid w-full max-w-md gap-3 select-none" data-captcha>
    <div class="flex items-center gap-3">
      <span class="font-mono text-xs text-muted-foreground" data-progress>{{ t('games.captcha.progress', { n: Math.min(index + 1, CHECKS), total: CHECKS }) }}</span>
      <span class="mr-auto text-sm tracking-widest" v-tooltip="t('games.captcha.strikes', { count: strikes })" :aria-label="t('games.captcha.strikes', { count: strikes })" data-strikes>
        <GameIcon v-for="n in STRIKES" :key="n" :name="n <= strikes ? 'cross' : 'check'" />
      </span>
      <span class="font-mono text-xs text-muted-foreground" data-best>{{ t('games.captcha.best', { score: bestShown }) }}</span>
      <span class="font-mono text-lg font-black tabular-nums" data-score>{{ String(score).padStart(4, '0') }}</span>
    </div>

    <!-- The robots beside the player: they pass every check at once. -->
    <!-- Four seats of one size in one row: a robot's time fills a line kept for it, so nothing moves. -->
    <div class="grid grid-cols-4 gap-1.5" data-robots>
      <span v-for="(bot, i) in bots" :key="bot" class="grid min-w-0 justify-items-center border border-foreground/50 bg-card px-1 py-0.5 font-mono text-[0.7rem] leading-tight" data-robot>
        <span class="max-w-full truncate"><GameIcon name="bot" /> {{ bot }}</span>
        <span :class="{ invisible: phase === 'ready' || clock < botTimes[i]! }" data-robot-time><span class="font-bold text-[var(--chart-green)]">✓</span> {{ (botTimes[i]! / 100000).toFixed(3) }}s</span>
      </span>
      <span class="grid min-w-0 justify-items-center border-2 border-foreground bg-primary px-1 py-0.5 font-mono text-[0.7rem] leading-tight font-bold text-primary-foreground" data-you>
        <span class="max-w-full truncate">🧑 {{ t('games.captcha.you') }}</span>
        <span><template v-if="verdict">{{ verdict.ok ? '✓' : '✗' }}</template><GameIcon v-else name="hourglass" /></span>
      </span>
    </div>

    <!-- The check, in a box as such checks come. -->
    <div class="relative border-2 border-foreground bg-card shadow-[4px_4px_0_var(--hard-shadow)]" :class="{ 'cp-shake': shaking }" data-box>
      <button v-if="phase === 'ready'" type="button" class="grid h-48 w-full place-items-center p-4 text-center font-mono font-bold" data-begin @click="begin">
        <span><span class="block text-4xl"><GameIcon name="shield" /></span>{{ t('games.captcha.start') }}</span>
      </button>
      <template v-else>
        <div class="border-b-2 border-foreground bg-foreground px-3 py-2 text-sm font-bold text-background" data-prompt>{{ prompt }}</div>
        <div class="relative grid min-h-48 place-items-center p-3" :data-check="check.kind">
          <!-- The checkbox, which may run away. -->
          <div v-if="check.kind === 'checkbox'" class="relative h-48 w-full">
            <label
              class="absolute flex -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center gap-2 border-2 border-foreground bg-background px-3 py-2 transition-[left,top] duration-150"
              :style="{ left: `${spot.x}%`, top: `${spot.y}%` }"
              @pointerenter="(event) => event.pointerType === 'mouse' && dodge()"
            >
              <input type="checkbox" class="size-6 accent-[var(--primary)]" data-tick :checked="verdict?.ok" @click="tick" />
              <span class="font-bold">{{ t('games.captcha.notRobot') }}</span>
            </label>
          </div>

          <div v-else-if="check.kind === 'grid'" class="grid w-full gap-1" :style="{ gridTemplateColumns: `repeat(${rules.grid}, minmax(0, 1fr))` }">
            <button
              v-for="(cell, i) in check.cells"
              :key="i"
              type="button"
              class="relative grid aspect-square place-items-center border-2 text-[clamp(1.5rem,8cqw,2.5rem)]"
              :class="picked.includes(i) ? 'scale-90 border-primary bg-primary/20' : 'border-foreground/30 bg-background'"
              :data-cell="i"
              :aria-pressed="picked.includes(i)"
              @click="toggle(i)"
            >{{ cell }}<span v-if="picked.includes(i)" class="absolute top-0.5 left-0.5 grid size-4 place-items-center bg-primary text-[0.6rem] text-primary-foreground">✓</span></button>
          </div>

          <form v-else-if="check.kind === 'type'" class="grid w-full justify-items-center gap-3" @submit.prevent="verifyType">
            <div class="cp-noise relative flex gap-0.5 px-4 py-3 font-serif text-4xl text-foreground/80 italic" data-word>
              <span v-for="(letter, i) in check.word" :key="i" class="inline-block" :style="{ transform: `rotate(${check.tilts[i]}deg) translateY(${(check.tilts[i]! % 7)}px)`, fontSize: `${2 + (Math.abs(check.tilts[i]!) % 3) * 0.3}rem` }">{{ letter }}</span>
            </div>
            <input v-model="input" class="w-full border-2 border-foreground bg-background px-2 py-1 font-mono text-lg" autocomplete="off" autocapitalize="off" spellcheck="false" :aria-label="t('games.captcha.prompt.type')" data-type-input />
          </form>

          <div v-else-if="check.kind === 'slider'" class="grid w-full gap-3">
            <div class="relative h-20 overflow-hidden border-2 border-foreground/40 bg-gradient-to-r from-sky-200 via-emerald-200 to-amber-200">
              <div class="absolute top-1/2 size-12 -translate-x-1/2 -translate-y-1/2 border-2 border-dashed border-black/60 bg-black/20" :style="{ left: along(gap) }" data-gap />
              <div class="absolute top-1/2 grid size-12 -translate-x-1/2 -translate-y-1/2 place-items-center border-2 border-foreground bg-primary text-xl shadow-[2px_2px_0_var(--hard-shadow)]" :style="{ left: along(slider) }" data-piece>🧩</div>
            </div>
            <input v-model.number="slider" type="range" min="0" max="100" step="0.5" class="w-full accent-[var(--primary)]" :aria-label="t('games.captcha.prompt.slider')" data-slider @change="letGo" />
          </div>

          <div v-else-if="check.kind === 'rotate'" class="grid justify-items-center gap-3">
            <span class="grid size-28 place-items-center rounded-full border-2 border-foreground/40 text-6xl transition-transform duration-200" :style="{ transform: `rotate(${(check.turns + turns) * 45}deg)` }" data-picture>{{ check.picture }}</span>
            <div class="flex gap-2">
              <button type="button" class="border-2 border-foreground bg-background px-3 py-1 text-xl" v-tooltip="t('games.captcha.left')" :aria-label="t('games.captcha.left')" data-turn="left" @click="turns--">↺</button>
              <button type="button" class="border-2 border-foreground bg-background px-3 py-1 text-xl" v-tooltip="t('games.captcha.right')" :aria-label="t('games.captcha.right')" data-turn="right" @click="turns++">↻</button>
            </div>
          </div>

          <div v-else-if="check.kind === 'count'" class="grid w-full gap-3">
            <div class="relative h-40 w-full overflow-hidden border-2 border-foreground/30 bg-background" data-field>
              <span v-for="(item, i) in check.field" :key="i" class="absolute text-2xl" :style="{ left: `${item.x}%`, top: `${item.y}%`, transform: `rotate(${item.tilt}deg)` }">{{ item.picture }}</span>
            </div>
            <div class="grid grid-cols-4 gap-2">
              <button v-for="option in check.options" :key="option" type="button" class="border-2 border-foreground bg-background py-1 font-mono text-lg font-bold" :data-answer="option" @click="answerCount(option)">{{ option }}</button>
            </div>
          </div>

          <div v-else-if="check.kind === 'patience'" class="grid w-full justify-items-center gap-3">
            <p class="m-0 text-center text-xs text-muted-foreground">{{ t('games.captcha.patienceHint') }}</p>
            <div class="grid w-full grid-cols-4 gap-2">
              <button v-for="option in check.options" :key="option" type="button" class="border-2 border-foreground bg-background py-2 font-mono text-xl font-bold" :data-answer="option" @click="answerSum(option)">{{ option }}</button>
            </div>
          </div>

          <div v-else-if="check.kind === 'hold'" class="grid w-full justify-items-center gap-2">
            <button
              type="button"
              class="size-28 touch-none rounded-full border-4 border-foreground text-lg font-black shadow-[4px_4px_0_var(--hard-shadow)]"
              :class="holdFrom !== undefined ? 'translate-x-[2px] translate-y-[2px] bg-[var(--chart-green)] text-white shadow-none' : 'bg-primary text-primary-foreground'"
              data-hold
              @pointerdown.prevent="holdDown"
              @pointerup="holdUp"
              @pointerleave="holdUp"
              @contextmenu.prevent
            >{{ t('games.captcha.holdButton') }}</button>
            <!-- Only on easy does the player see the time held; elsewhere they count in their head. -->
            <span v-if="level === 'easy'" class="font-mono text-sm" data-held>{{ held.toFixed(1) }}s</span>
            <span v-if="verdictHint" class="text-xs font-bold text-destructive" data-hold-hint>{{ verdictHint }}</span>
          </div>

          <div v-else-if="check.kind === 'disguise'" class="grid w-full gap-1" :style="{ gridTemplateColumns: `repeat(${Math.sqrt(check.size) % 1 ? 4 : Math.sqrt(check.size)}, minmax(0, 1fr))` }">
            <button v-for="robot in order" :key="robot" type="button" class="relative grid aspect-square place-items-center border-2 border-foreground/30 bg-background text-[clamp(1.5rem,7cqw,2.2rem)]" :data-robot-pick="robot === check.spy ? 'spy' : 'robot'" @click="pickRobot(robot)">
              <template v-if="robot === check.spy && !check.props[robot]">🥸</template>
              <template v-else><GameIcon name="bot" /><span v-if="check.props[robot]" class="absolute top-0.5 right-0.5 text-[0.6em]">{{ robot === check.spy ? '🥸' : check.props[robot] }}</span></template>
            </button>
          </div>

          <div v-else-if="check.kind === 'terms'" class="grid w-full gap-2">
            <div class="h-36 overflow-y-auto border-2 border-foreground/30 bg-background p-2 text-xs leading-relaxed" data-terms @scroll="onScroll">
              <p v-for="(line, i) in check.lines" :key="line" class="m-0 mb-2">§{{ i + 1 }}. {{ t(`games.captcha.terms.${line}`) }}</p>
              <p class="m-0 font-bold">{{ t('games.captcha.termsEnd') }}</p>
            </div>
            <label v-if="check.trap" class="flex items-center gap-2 text-xs"><input v-model="soldSoul" type="checkbox" class="accent-[var(--primary)]" data-trap />{{ t('games.captcha.trap') }}</label>
          </div>

          <!-- What came of the check: a stamp over the box. -->
          <div v-if="verdict" class="cp-stamp absolute inset-0 grid place-items-center bg-background/70 p-4" data-verdict :data-ok="verdict.ok">
            <span class="max-w-[90%] -rotate-6 border-4 px-3 py-1 text-center text-lg font-black uppercase" :class="verdict.ok ? 'border-[var(--chart-green)] text-[var(--chart-green)]' : 'border-destructive text-destructive'">{{ verdict.text }}</span>
          </div>
        </div>
        <div class="flex items-center gap-2 border-t-2 border-foreground px-3 py-2">
          <div class="h-2 flex-1 border border-foreground/50 bg-background" data-clock>
            <div class="h-full" :class="left < 5 ? 'bg-destructive' : 'bg-primary'" :style="{ width: `${(left / rules.seconds) * 100}%` }" />
          </div>
          <span class="w-8 text-right font-mono text-xs tabular-nums">{{ Math.ceil(left) }}s</span>
          <button v-if="check.kind === 'grid'" type="button" class="border-2 border-foreground bg-primary px-3 py-1 text-sm font-black text-primary-foreground" data-verify @click="verifyGrid">{{ t('games.captcha.verify') }}</button>
          <button v-else-if="check.kind === 'type'" type="button" class="border-2 border-foreground bg-primary px-3 py-1 text-sm font-black text-primary-foreground" data-verify @click="verifyType">{{ t('games.captcha.verify') }}</button>
          <button v-else-if="check.kind === 'rotate'" type="button" class="border-2 border-foreground bg-primary px-3 py-1 text-sm font-black text-primary-foreground" data-verify @click="verifyRotate">{{ t('games.captcha.verify') }}</button>
          <button v-else-if="check.kind === 'terms'" type="button" class="border-2 border-foreground bg-primary px-3 py-1 text-sm font-black text-primary-foreground disabled:opacity-40" :disabled="!scrolledDown" data-verify @click="accept">{{ t('games.captcha.accept') }}</button>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
[data-captcha] { container-type: inline-size; }
.cp-noise::after {
  content: '';
  position: absolute;
  inset: 40% 0 auto;
  height: 2px;
  background: currentColor;
  transform: rotate(-4deg);
  opacity: 0.6;
}
.cp-shake { animation: cp-shake 0.35s ease-in-out; }
.cp-stamp { animation: cp-stamp 0.2s ease-out; }
@keyframes cp-shake { 20%, 60% { transform: translateX(-5px); } 40%, 80% { transform: translateX(5px); } }
@keyframes cp-stamp { from { opacity: 0; scale: 1.4; } }
@media (prefers-reduced-motion: reduce) {
  .cp-shake, .cp-stamp { animation: none; }
}
</style>
