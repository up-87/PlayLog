<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { GameProps, GameResult } from '../registry'
import { dealWord, letterStates, RULES, score, strictViolation, type LetterState } from './logic'
import { WORDS } from './wordLists'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t, locale } = useI18n()

/** The word is dealt in the reader's language where there is a list for it; a shared seed deals the same word in the same language. */
const language = WORDS[locale.value] ? locale.value : 'en'
const LENGTH = 5
const rules = RULES[props.level]
const answer = dealWord(props.seed, props.level, language)
const rows = ref<{ guess: string; states: LetterState[] }[]>([])
const current = ref('')
const message = ref('')
const over = ref<GameResult>()
const keys = computed(() => letterStates(rows.value))
const KEYBOARD = language === 'de' ? ['QWERTZUIOP', 'ASDFGHJKL', 'YXCVBNM'] : ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM']

function type(letter: string) {
  if (over.value || current.value.length >= LENGTH) return
  current.value += letter
  message.value = ''
}

function erase() {
  if (!over.value) current.value = current.value.slice(0, -1)
}

function submit() {
  if (over.value) return
  if (current.value.length < LENGTH) {
    message.value = t('games.words.tooShort')
    return
  }
  if (rules.strict) {
    const broken = strictViolation(current.value, rows.value)
    if (broken?.kind === 'place') {
      message.value = t('games.words.keepPlace', { letter: broken.letter, position: broken.position })
      return
    }
    if (broken?.kind === 'missing') {
      message.value = t('games.words.keepLetter', { letter: broken.letter })
      return
    }
  }
  rows.value = [...rows.value, { guess: current.value, states: score(current.value, answer) }]
  const won = current.value === answer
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
const tile = 'grid size-12 place-items-center border-2 text-2xl font-black sm:size-14'
</script>

<template>
  <div class="mx-auto grid max-w-md justify-items-center gap-4" data-words>
    <p class="m-0 justify-self-start text-sm text-muted-foreground">{{ t('games.words.rules', { tries: rules.tries }) }}<template v-if="rules.strict"> {{ t('games.words.strict') }}</template></p>
    <div class="grid gap-1.5" data-board>
      <div v-for="(row, index) in rows" :key="index" class="flex gap-1.5" data-row>
        <span v-for="(letter, i) in row.guess" :key="i" :class="[tile, COLORS[row.states[i]!]]" :aria-label="`${letter}: ${t(`games.words.${row.states[i]}`)}`">{{ letter }}</span>
      </div>
      <div v-if="!over" class="flex gap-1.5" data-current>
        <span v-for="i in LENGTH" :key="i" :class="[tile, current[i - 1] ? 'border-foreground/70' : 'border-border']">{{ current[i - 1] ?? '' }}</span>
      </div>
      <div v-for="n in emptyRows" :key="`empty${n}`" class="flex gap-1.5">
        <span v-for="i in LENGTH" :key="i" :class="[tile, 'border-border']" />
      </div>
    </div>
    <p v-if="message" class="m-0 text-sm font-bold text-destructive" role="alert">{{ message }}</p>
    <p v-if="over?.outcome === 'LOST'" class="m-0 text-lg" data-answer>{{ t('games.words.answer') }} <strong>{{ answer }}</strong></p>
    <div v-if="!over" class="grid w-full gap-1.5" role="group" :aria-label="t('games.words.keyboard')">
      <div v-for="(line, index) in KEYBOARD" :key="line" class="flex justify-center gap-1">
        <button v-if="index === 2" type="button" class="h-12 border border-border bg-card px-2 text-xs font-bold" @click="submit">{{ t('games.words.enter') }}</button>
        <button
          v-for="letter in line"
          :key="letter"
          type="button"
          :class="['h-12 min-w-0 flex-1 border text-sm font-bold', keys.get(letter) ? COLORS[keys.get(letter)!] : 'border-border bg-card']"
          :data-key="letter"
          @click="type(letter)"
        >{{ letter }}</button>
        <button v-if="index === 2" type="button" class="h-12 border border-border bg-card px-2 text-sm font-bold" :aria-label="t('games.words.erase')" @click="erase">⌫</button>
      </div>
    </div>
  </div>
</template>
