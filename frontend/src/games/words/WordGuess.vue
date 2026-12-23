<script setup lang="ts">
import { sfx } from '../audio'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { GameProps, GameResult } from '../registry'
import { dealWord, letterStates, RULES, score, strictViolation, type LetterState } from './logic'
import { WORDS } from './wordLists'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()

/** The language of the word, as the address names it; the same seed deals another word in another. */
const language = WORDS[props.language] ? props.language : 'en'
const LENGTH = 5
const rules = RULES[props.level]
const answer = dealWord(props.seed, props.level, language)
const rows = ref<{ guess: string; states: LetterState[] }[]>([])
const current = ref('')
const message = ref('')
const over = ref<GameResult>()
const keys = computed(() => letterStates(rows.value))
const KEYBOARD = language === 'de' ? ['QWERTZUIOP', 'ASDFGHJKL', 'YXCVBNM'] : ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM']

/** Shakes the row typed, when it cannot be sent as it is. */
const shaking = ref(false)
function shake() {
  sfx('wrong')
  shaking.value = false
  requestAnimationFrame(() => { shaking.value = true })
  window.setTimeout(() => { shaking.value = false }, 400)
}

function type(letter: string) {
  if (over.value || current.value.length >= LENGTH) return
  current.value += letter
  sfx('tick')
  message.value = ''
}

function erase() {
  if (!over.value) current.value = current.value.slice(0, -1)
}

function submit() {
  if (over.value) return
  if (current.value.length < LENGTH) {
    message.value = t('games.words.tooShort')
    shake()
    return
  }
  if (rules.strict) {
    const broken = strictViolation(current.value, rows.value)
    if (broken?.kind === 'place') {
      message.value = t('games.words.keepPlace', { letter: broken.letter, position: broken.position })
      shake()
      return
    }
    if (broken?.kind === 'missing') {
      message.value = t('games.words.keepLetter', { letter: broken.letter })
      shake()
      return
    }
  }
  rows.value = [...rows.value, { guess: current.value, states: score(current.value, answer) }]
  const won = current.value === answer
  if (!won) sfx('flip')
  current.value = ''
  if (won) finish({ outcome: 'WON', score: rows.value.length })
  else if (rows.value.length >= rules.tries) finish({ outcome: 'LOST' })
}

function finish(result: GameResult) {
  over.value = result
  emit('finished', result)
}

function onKey(event: KeyboardEvent) {
  if (event.target instanceof HTMLInputElement || event.metaKey || event.ctrlKey || event.altKey) return
  if (/^[a-zA-Z]$/.test(event.key)) type(event.key.toUpperCase())
  else if (event.key === 'Backspace') erase()
  else if (event.key === 'Enter') submit()
  else return
  event.preventDefault()
}

onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

const COLORS: Record<LetterState, string> = {
  correct: 'bg-[var(--chart-green)] text-white border-transparent',
  present: 'bg-[var(--chart-yellow)] text-white border-transparent',
  absent: 'bg-muted-foreground/60 text-white border-transparent',
}
/** The rows still empty below the one being typed. */
const emptyRows = computed(() => Math.max(0, rules.tries - rows.value.length - (over.value ? 0 : 1)))
const tile = 'wg-tile grid place-items-center border-2 font-black'
</script>

<template>
  <div class="mx-auto grid max-w-md justify-items-center gap-3" :style="{ '--tries': rules.tries }" data-words>
    <p class="m-0 justify-self-start text-sm text-muted-foreground">{{ t('games.words.rules', { tries: rules.tries }) }}<template v-if="rules.strict"> {{ t('games.words.strict') }}</template></p>
    <div class="grid gap-1.5" data-board>
      <div v-for="(row, index) in rows" :key="index" class="flex gap-1.5" data-row>
        <span v-for="(letter, i) in row.guess" :key="i" :class="[tile, COLORS[row.states[i]!]]" :aria-label="`${letter}: ${t(`games.words.${row.states[i]}`)}`">{{ letter }}</span>
      </div>
      <!-- The row being typed: framed, its letters set off, and the field the next letter goes to marked. -->
      <div v-if="!over" class="-m-1 flex gap-1.5 rounded-md p-1 ring-2 ring-primary/70" :class="{ 'wg-shake': shaking }" data-current>
        <span
          v-for="i in LENGTH"
          :key="i"
          :class="[tile, current[i - 1] ? 'wg-typed border-foreground bg-card' : i - 1 === current.length ? 'wg-next border-primary' : 'border-primary/30']"
          :data-next="i - 1 === current.length ? '' : undefined"
        >{{ current[i - 1] ?? '' }}</span>
      </div>
      <div v-for="n in emptyRows" :key="`empty${n}`" class="flex gap-1.5">
        <span v-for="i in LENGTH" :key="i" :class="[tile, 'border-border']" />
      </div>
    </div>
    <p v-if="message" class="m-0 text-sm font-bold text-destructive" role="alert">{{ message }}</p>
    <p v-if="over?.outcome === 'LOST'" class="m-0 text-lg" data-answer>{{ t('games.words.answer') }} <strong>{{ answer }}</strong></p>
    <div v-if="!over" class="grid w-full gap-1.5" role="group" :aria-label="t('games.words.keyboard')">
      <div v-for="(line, index) in KEYBOARD" :key="line" class="flex justify-center gap-1">
        <button
          v-for="letter in line"
          :key="letter"
          type="button"
          :class="['wg-key min-w-0 flex-1 border text-sm font-bold', keys.get(letter) ? COLORS[keys.get(letter)!] : 'border-border bg-card']"
          :data-key="letter"
          @click="type(letter)"
        >{{ letter }}</button>
        <!-- Where a keyboard has them: Enter at the end of the middle row, erasing at the end of the last. -->
        <button v-if="index === 1" type="button" class="wg-key min-w-0 flex-[1.8] border-2 border-foreground bg-primary px-1 text-xs font-black text-primary-foreground" data-enter @click="submit">⏎ {{ t('games.words.enter') }}</button>
        <button v-if="index === 2" type="button" class="wg-key min-w-0 flex-[1.8] border border-border bg-card px-1 text-sm font-bold" :aria-label="t('games.words.erase')" data-erase @click="erase">⌫</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* Tiles and keys as large as the panel lets the board and the keyboard be at once. */
.wg-tile {
  --size: clamp(2rem, min(calc((100cqw - 1.5rem) / 5), calc((100cqh - 14rem) / var(--tries) - 0.375rem)), 3.5rem);
  width: var(--size);
  height: var(--size);
  font-size: calc(var(--size) * 0.5);
}
.wg-key { height: clamp(2.5rem, 6.5cqh, 3rem); }
/* A letter typed pops in; the field it goes next to blinks; a row that cannot be sent shakes. */
.wg-typed { animation: wg-pop 0.12s ease-out; }
.wg-next { animation: wg-blink 1.1s ease-in-out infinite; }
.wg-shake { animation: wg-shake 0.35s ease-in-out; }
@keyframes wg-pop { from { transform: scale(1.12); } }
@keyframes wg-blink { 50% { border-color: color-mix(in srgb, var(--primary) 35%, transparent); } }
@keyframes wg-shake { 20%, 60% { transform: translateX(-5px); } 40%, 80% { transform: translateX(5px); } }
@media (prefers-reduced-motion: reduce) {
  .wg-typed, .wg-next, .wg-shake { animation: none; }
}
</style>
