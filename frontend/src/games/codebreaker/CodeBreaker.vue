<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import LockIcon from '@/components/ui/icons/LockIcon.vue'
import type { GameProps, GameResult } from '../registry'
import { RULES, dealCode, judge } from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()

/**
 * The colours to choose from, vivid and as far apart as hues go: the six of the easier levels first, then the
 * two the hard level adds. Each also has its number, for whoever tells colours apart badly.
 */
const PALETTE = ['#ef2d3b', '#ff8a00', '#ffd400', '#1fbf4a', '#2f6bff', '#9b3cf0', '#00c8d7', '#ff4fb3']

const rules = RULES[props.level]
const code = dealCode(props.seed, props.level)
const colors = PALETTE.slice(0, rules.colors)

type Row = { guess: number[]; exact: number; near: number }
const rows = ref<Row[]>([])
/** The row being set: a colour or nothing in each field; [cursor] is the field a colour goes to, none once the row is full. */
const current = ref<(number | undefined)[]>(Array(rules.pegs).fill(undefined))
const cursor = ref<number | null>(0)
/** While a confirmed row moves up into the list. */
const committing = ref(false)
const helpOpen = ref(false)
const over = ref<GameResult>()
const triesLeft = computed(() => rules.tries - rows.value.length)
const complete = computed(() => current.value.every((color) => color !== undefined))
const won = computed(() => over.value?.outcome === 'WON')
/** The feedback in two rows: four as a square, five as three over two. */
const feedbackColumns = Math.ceil(rules.pegs / 2)

/** Puts [color] into the chosen field and goes on to the next empty one. Without repeats, a colour used elsewhere moves here. */
function choose(color: number) {
  const at = cursor.value
  if (over.value || committing.value || at === null) return
  const next = [...current.value]
  const elsewhere = next.findIndex((used, place) => used === color && place !== at)
  if (!rules.repeats && elsewhere >= 0) next[elsewhere] = next[at]
  next[at] = color
  current.value = next
  cursor.value = null
  for (let step = 1; step <= rules.pegs; step++) {
    const place = (at + step) % rules.pegs
    if (next[place] === undefined) {
      cursor.value = place
      return
    }
  }
}

/** Chooses a field to change; the chosen one again empties it. */
function select(place: number) {
  if (over.value || committing.value) return
  if (cursor.value === place && current.value[place] !== undefined) clear()
  else cursor.value = place
}

/** Empties the chosen field, or, when it is empty, the one before it; with none chosen, the last. */
function clear() {
  if (over.value || committing.value) return
  const next = [...current.value]
  let at = cursor.value ?? rules.pegs - 1
  if (next[at] === undefined && at > 0) at--
  next[at] = undefined
  current.value = next
  cursor.value = at
}

function move(step: number) {
  cursor.value = cursor.value === null ? (step < 0 ? rules.pegs - 1 : 0) : (cursor.value + step + rules.pegs) % rules.pegs
}

/** Confirms the row: it moves up into the list, judged, and a new one starts. */
function confirm() {
  if (over.value || committing.value || !complete.value) return
  committing.value = true
  const guess = current.value as number[]
  window.setTimeout(() => {
    const verdict = judge(guess, code)
    rows.value = [...rows.value, { guess, ...verdict }]
    current.value = Array(rules.pegs).fill(undefined)
    cursor.value = 0
    committing.value = false
    if (verdict.exact === rules.pegs) finish({ outcome: 'WON', score: rows.value.length })
    else if (!triesLeft.value) finish({ outcome: 'LOST' })
  }, COMMIT_MS)
}

function finish(result: GameResult) {
  over.value = result
  emit('finished', result)
}

function onKey(event: KeyboardEvent) {
  if (event.target instanceof HTMLInputElement) return
  const number = Number(event.key)
  if (number >= 1 && number <= colors.length) choose(number - 1)
  else if (event.key === 'Backspace' || event.key === 'Delete') clear()
  else if (event.key === 'ArrowLeft') move(-1)
  else if (event.key === 'ArrowRight') move(1)
  else if (event.key === 'Enter') confirm()
  else return
  event.preventDefault()
}

onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

const COMMIT_MS = 260
const peg = 'cb-peg cb-size grid shrink-0 place-items-center border-2 border-black/50 text-xs font-black text-white'
const empty = 'cb-size grid shrink-0 place-items-center border-2 border-dashed border-foreground/30'
const pegStyle = (color: number) => ({ '--peg': colors[color] })
</script>

<template>
  <div class="mx-auto grid max-w-md gap-2.5" :style="{ '--tries': rules.tries, '--pegs': rules.pegs }" data-codebreaker>
    <div class="flex items-start gap-3">
      <p class="m-0 flex-1 text-sm text-muted-foreground">{{ t('games.codebreaker.rules', { pegs: rules.pegs, colors: rules.colors, tries: rules.tries }) }}<template v-if="!rules.repeats"> {{ t('games.codebreaker.noRepeats') }}</template></p>
      <button
        type="button"
        class="grid size-8 shrink-0 cursor-pointer place-items-center border-2 text-sm font-black transition hover:border-primary hover:text-primary"
        :class="helpOpen ? 'border-primary text-primary' : 'border-foreground/40 text-muted-foreground'"
        :aria-label="t('games.codebreaker.help')"
        :aria-expanded="helpOpen"
        aria-controls="codebreaker-help"
        data-help
        @click="helpOpen = !helpOpen"
      >?</button>
    </div>
    <div v-if="helpOpen" id="codebreaker-help" class="grid gap-2 border-2 border-primary/60 bg-card p-4 text-sm" data-help-text>
      <strong>{{ t('games.codebreaker.helpTitle') }}</strong>
      <p class="m-0">{{ t('games.codebreaker.helpGoal', { pegs: rules.pegs, colors: rules.colors, tries: rules.tries }) }}</p>
      <p class="m-0">{{ t('games.codebreaker.helpSet') }}</p>
      <p class="m-0 flex items-center gap-2"><span class="size-3 shrink-0 bg-foreground" />{{ t('games.codebreaker.helpExact') }}</p>
      <p class="m-0 flex items-center gap-2"><span class="size-3 shrink-0 border-2 border-foreground bg-card" />{{ t('games.codebreaker.helpNear') }}</p>
      <p class="m-0">{{ t('games.codebreaker.helpOrder') }}</p>
      <p class="m-0 text-muted-foreground">{{ rules.repeats ? t('games.codebreaker.helpRepeats') : t('games.codebreaker.noRepeats') }} {{ t('games.codebreaker.helpKeys', { last: colors.length }) }}</p>
    </div>

    <TransitionGroup tag="ol" name="cb-row" class="m-0 grid list-none gap-1 p-0" data-rows>
      <li
        v-for="(row, index) in rows"
        :key="index"
        class="flex items-center gap-2 border-2 py-0.5 pr-2 pl-1"
        :class="won && index === rows.length - 1 ? 'cb-solved border-primary' : 'border-transparent'"
        :data-solved="won && index === rows.length - 1 ? '' : undefined"
        data-row
      >
        <span class="w-6 shrink-0 text-right text-xs text-muted-foreground">{{ index + 1 }}</span>
        <span v-for="(color, place) in row.guess" :key="place" :class="peg" :style="pegStyle(color)">{{ color + 1 }}</span>
        <!-- Filled: right colour in the right place; ring: right colour elsewhere; faint: neither. -->
        <span
          class="ml-1 grid shrink-0 gap-1"
          :style="{ gridTemplateColumns: `repeat(${feedbackColumns}, 0.75rem)` }"
          :aria-label="t('games.codebreaker.feedback', { exact: row.exact, near: row.near })"
          data-feedback
        >
          <span v-for="n in row.exact" :key="`e${n}`" class="size-3 bg-foreground" data-exact />
          <span v-for="n in row.near" :key="`n${n}`" class="size-3 border-2 border-foreground bg-card" data-near />
          <span v-for="n in rules.pegs - row.exact - row.near" :key="`m${n}`" class="size-3 bg-foreground/10" />
        </span>
      </li>
    </TransitionGroup>

    <Transition name="cb-current" mode="out-in">
      <div v-if="!over" :key="rows.length" class="flex items-center gap-2 border-2 border-foreground/40 bg-card py-0.5 pr-1 pl-1 shadow-[3px_3px_0_var(--hard-shadow)]" :class="{ 'cb-committing': committing }" data-current>
        <span class="w-6 shrink-0 text-right text-xs text-muted-foreground">{{ rows.length + 1 }}</span>
        <button
          v-for="(color, place) in current"
          :key="place"
          type="button"
          class="cursor-pointer transition-transform"
          :class="[color === undefined ? empty : peg, place === cursor ? 'cb-cursor' : '']"
          :style="color === undefined ? {} : pegStyle(color)"
          :aria-label="t('games.codebreaker.field', { number: place + 1 })"
          :aria-pressed="place === cursor"
          :data-slot="place"
          @click="select(place)"
        >{{ color === undefined ? '' : color + 1 }}</button>
        <button
          type="button"
          class="cb-confirm cb-size ml-auto grid shrink-0 cursor-pointer place-items-center border-2 border-foreground/80 bg-primary text-primary-foreground transition disabled:cursor-default disabled:border-foreground/20 disabled:bg-muted disabled:text-muted-foreground"
          :disabled="!complete || committing"
          :aria-label="t('games.codebreaker.check')"
          data-confirm
          @click="confirm"
        >
          <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </button>
      </div>
    </Transition>

    <template v-if="!over">
      <div class="flex flex-wrap gap-2" role="group" :aria-label="t('games.codebreaker.colors')">
        <button
          v-for="(_, index) in colors"
          :key="index"
          type="button"
          :class="[peg, 'cursor-pointer transition hover:-translate-y-0.5', !rules.repeats && current.includes(index) ? 'opacity-40' : '']"
          :style="pegStyle(index)"
          :aria-label="t('games.codebreaker.color', { number: index + 1 })"
          :data-color="index"
          @click="choose(index)"
        >{{ index + 1 }}</button>
      </div>
      <div class="flex items-center gap-2">
        <Button type="button" variant="outline" :disabled="current.every((color) => color === undefined)" data-clear @click="clear">{{ t('games.codebreaker.clear') }}</Button>
        <span class="ml-auto text-sm text-muted-foreground">{{ t('games.codebreaker.triesLeft', { count: triesLeft }) }}</span>
      </div>
    </template>
    <!-- Lost: the code under the guesses, each colour below its field. -->
    <div v-else-if="!won" class="grid gap-1" data-solution>
      <span class="pl-9 text-xs font-bold tracking-wide text-muted-foreground uppercase">{{ t('games.codebreaker.solution') }}</span>
      <div class="flex items-center gap-2 border-2 border-dashed border-foreground/40 py-1 pr-2 pl-1">
        <span class="grid w-6 shrink-0 justify-items-end text-muted-foreground [&_svg]:size-4"><LockIcon /></span>
        <span v-for="(color, place) in code" :key="place" :class="peg" :style="pegStyle(color)" data-code-peg>{{ color + 1 }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* Flat, full colour with a hard shadow, as the app's cards; the number readable on light and dark. */
.cb-peg {
  background: var(--peg);
  box-shadow: 2px 2px 0 var(--hard-shadow);
  text-shadow: 0 1px 0 rgb(0 0 0 / 0.6);
}
/* As large as the panel lets every row, the palette and the buttons be at once: from 1.5 to 2.5rem. */
.cb-size {
  width: clamp(1.5rem, min(calc((100cqh - 10rem) / (var(--tries) + 2) - 0.6rem), calc((100cqw - 6.5rem) / (var(--pegs) + 1.2))), 2.5rem);
  height: clamp(1.5rem, min(calc((100cqh - 10rem) / (var(--tries) + 2) - 0.6rem), calc((100cqw - 6.5rem) / (var(--pegs) + 1.2))), 2.5rem);
}
.cb-cursor { outline: 3px solid var(--primary); outline-offset: 2px; }
.cb-solved { box-shadow: 4px 4px 0 var(--primary); }

/* Confirming: the arrow darts right, the row lifts and fades into the list. */
.cb-committing { transition: transform 0.26s ease-in, opacity 0.26s ease-in; transform: translateY(-0.6rem); opacity: 0.35; }
.cb-committing .cb-confirm { animation: cb-dart 0.26s ease-in; }
@keyframes cb-dart { 50% { transform: translateX(0.5rem); } 100% { transform: translateX(0.9rem); opacity: 0; } }
.cb-row-enter-active { transition: transform 0.3s cubic-bezier(0.2, 0.8, 0.3, 1.2), opacity 0.3s ease-out; }
.cb-row-enter-from { transform: translateY(2.5rem); opacity: 0.4; }
.cb-current-enter-active { transition: transform 0.25s ease-out, opacity 0.25s ease-out; }
.cb-current-enter-from { transform: translateY(1rem); opacity: 0; }
.cb-current-leave-active { transition: opacity 0.05s; }
.cb-current-leave-to { opacity: 0; }
@media (prefers-reduced-motion: reduce) {
  .cb-committing, .cb-committing .cb-confirm, .cb-row-enter-active, .cb-current-enter-active { transition: none; animation: none; transform: none; }
}
</style>
