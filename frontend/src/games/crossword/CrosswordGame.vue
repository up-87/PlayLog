<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { notForGame } from '../controls'
import { Random } from '../random'
import { useGameSave, type GameProps, type GameResult } from '../registry'
import { cellsOf, CLUE_FILES, generate, parseClues, wordAt, type Direction, type Puzzle, type Word } from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const language = CLUE_FILES[props.language] ? props.language : 'en'
const saved = useGameSave<{ letters: string[][]; checks: number }>()

const puzzle = ref<Puzzle>()
const letters = ref<string[][]>([])
const at = ref({ row: 0, col: 0 })
const direction = ref<Direction>('across')
/** Letters found wrong by a check, shown red until changed. */
const wrong = ref(new Set<string>())
const checks = ref(0)
const done = ref(false)

onMounted(async () => {
  const text = (await CLUE_FILES[language]!()).default
  const dealt = generate(parseClues(text), props.level, new Random(props.seed, `crossword|${language}|${props.level}`))
  const restored = saved.restored
  letters.value = restored?.letters?.length === dealt.rows ? restored.letters : dealt.grid.map(row => row.map(() => ''))
  checks.value = restored?.checks ?? 0
  puzzle.value = dealt
  const first = dealt.words[0]
  if (first) {
    at.value = { row: first.row, col: first.col }
    direction.value = first.direction
  }
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

const key = (row: number, col: number) => `${row},${col}`
const open = (row: number, col: number) => !!puzzle.value?.grid[row]?.[col]
const current = computed<Word | undefined>(() => {
  if (!puzzle.value) return undefined
  return wordAt(puzzle.value, at.value.row, at.value.col, direction.value) ?? wordAt(puzzle.value, at.value.row, at.value.col, direction.value === 'across' ? 'down' : 'across')
})
const currentCells = computed(() => new Set((current.value ? cellsOf(current.value) : []).map(cell => key(cell.row, cell.col))))
const numbers = computed(() => {
  const map = new Map<string, number>()
  for (const word of puzzle.value?.words ?? []) map.set(key(word.row, word.col), word.number)
  return map
})
/** On easy, a wrong letter shows red at once. */
const shownWrong = (row: number, col: number) => {
  const letter = letters.value[row]?.[col]
  if (!letter) return false
  if (props.level === 'easy') return letter !== puzzle.value!.grid[row]![col]
  return wrong.value.has(key(row, col))
}

function select(row: number, col: number) {
  if (!open(row, col) || done.value) return
  if (at.value.row === row && at.value.col === col) {
    const other = direction.value === 'across' ? 'down' : 'across'
    if (wordAt(puzzle.value!, row, col, other)) direction.value = other
  } else {
    at.value = { row, col }
    if (!wordAt(puzzle.value!, row, col, direction.value)) direction.value = direction.value === 'across' ? 'down' : 'across'
  }
}

function chooseWord(word: Word) {
  direction.value = word.direction
  const cells = cellsOf(word)
  at.value = cells.find(cell => !letters.value[cell.row]![cell.col]) ?? cells[0]!
}

function moveInWord(step: 1 | -1) {
  if (!current.value) return
  const cells = cellsOf(current.value)
  const index = cells.findIndex(cell => cell.row === at.value.row && cell.col === at.value.col)
  const next = cells[index + step]
  if (next) at.value = next
}

/** To the next (or previous) word, as the clue list orders them. */
function nextWord(step: 1 | -1) {
  const words = puzzle.value!.words
  const index = words.findIndex(word => word === current.value)
  chooseWord(words[(index + step + words.length) % words.length]!)
}

function type(letter: string) {
  if (done.value || !puzzle.value) return
  const { row, col } = at.value
  letters.value[row]![col] = letter
  wrong.value.delete(key(row, col))
  const cells = current.value ? cellsOf(current.value) : []
  const index = cells.findIndex(cell => cell.row === row && cell.col === col)
  // On to the next empty cell of the word, else the next cell.
  const after = cells.slice(index + 1).find(cell => !letters.value[cell.row]![cell.col]) ?? cells[index + 1]
  if (after) at.value = after
  else if (cells.every(cell => letters.value[cell.row]![cell.col])) nextWord(1)
  afterChange()
}

function erase() {
  if (done.value) return
  const { row, col } = at.value
  if (letters.value[row]![col]) letters.value[row]![col] = ''
  else {
    moveInWord(-1)
    letters.value[at.value.row]![at.value.col] = ''
  }
  wrong.value.delete(key(at.value.row, at.value.col))
  afterChange()
}

const filled = computed(() => puzzle.value?.grid.every((row, r) => row.every((cell, c) => !cell || letters.value[r]?.[c])) ?? false)
const correct = computed(() => puzzle.value?.grid.every((row, r) => row.every((cell, c) => !cell || letters.value[r]?.[c] === cell)) ?? false)
const notQuite = computed(() => filled.value && !correct.value && props.level === 'hard')

function afterChange() {
  letters.value = [...letters.value]
  saved.save({ letters: letters.value, checks: checks.value })
  if (correct.value) {
    done.value = true
    window.setTimeout(() => emit('finished', { outcome: 'WON', text: checks.value ? t('games.crossword.solvedWithHelp', { count: checks.value }) : t('games.crossword.solved') }), 1400)
  }
}

/** Marks the wrong letters of the whole grid (medium). */
function check() {
  checks.value++
  const marked = new Set<string>()
  puzzle.value!.grid.forEach((row, r) => row.forEach((cell, c) => {
    const letter = letters.value[r]![c]
    if (cell && letter && letter !== cell) marked.add(key(r, c))
  }))
  wrong.value = marked
  saved.save({ letters: letters.value, checks: checks.value })
}

/** Fills in the selected cell's letter (easy and medium). */
function reveal() {
  checks.value++
  const { row, col } = at.value
  type(puzzle.value!.grid[row]![col]!)
}

function onKey(event: KeyboardEvent) {
  if (notForGame(event) || !puzzle.value) return
  const letter = event.key.length === 1 ? event.key.toUpperCase() : ''
  if (/^[A-Z]$/.test(letter)) type(letter)
  else if (event.key === 'Backspace' || event.key === 'Delete') erase()
  else if (event.key === 'Tab' || event.key === 'Enter') nextWord(event.shiftKey ? -1 : 1)
  else if (event.key.startsWith('Arrow')) {
    const [dr, dc] = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[event.key as 'ArrowUp']
    const along: Direction = dr ? 'down' : 'across'
    if (direction.value !== along && wordAt(puzzle.value, at.value.row, at.value.col, along)) direction.value = along
    else {
      let { row, col } = at.value
      do {
        row += dr!
        col += dc!
      } while (row >= 0 && col >= 0 && row < puzzle.value.rows && col < puzzle.value.cols && !open(row, col))
      if (open(row, col)) select(row, col)
    }
  } else if (event.key === ' ') {
    select(at.value.row, at.value.col)
  } else return
  event.preventDefault()
}

const KEYBOARD = language === 'de' ? ['QWERTZUIOP', 'ASDFGHJKL', 'YXCVBNM'] : ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM']
const across = computed(() => puzzle.value?.words.filter(word => word.direction === 'across') ?? [])
const down = computed(() => puzzle.value?.words.filter(word => word.direction === 'down') ?? [])
watch(() => props.seed, () => (done.value = false))
</script>

<template>
  <div v-if="puzzle" class="mx-auto grid w-full max-w-4xl gap-3 md:grid-cols-[minmax(0,1fr)_16rem]" data-crossword>
    <div class="grid content-start justify-items-center gap-2">
      <div class="grid w-full gap-px border-2 border-foreground/80 bg-foreground/80 shadow-[4px_4px_0_var(--hard-shadow)] select-none" :style="{ gridTemplateColumns: `repeat(${puzzle.cols}, minmax(0, 1fr))`, maxWidth: `min(100%, calc((100cqh - 16rem) * ${puzzle.cols / puzzle.rows}))` }" role="grid" :aria-label="t('games.crossword.grid')" data-grid>
        <template v-for="(row, r) in puzzle.grid" :key="r">
          <button
            v-for="(cell, c) in row"
            :key="c"
            type="button"
            :disabled="!cell"
            class="relative aspect-square min-w-0 overflow-hidden p-0 font-mono leading-none font-black uppercase"
            :class="[
              !cell ? 'bg-[#14120c]' : done ? 'bg-[#bff0c6]' : at.row === r && at.col === c ? 'bg-primary' : currentCells.has(key(r, c)) ? 'bg-[#fff0a8]' : 'bg-[#fffdf4]',
              cell ? (shownWrong(r, c) ? 'text-[#d62828]' : 'text-[#14120c]') : '',
            ]"
            :style="{ fontSize: `min(4.5vw, ${18 - puzzle.cols * 0.4}px + 0.6rem)` }"
            :data-cell="cell ? `${r},${c}` : undefined"
            @click="select(r, c)"
          >
            <span v-if="numbers.get(key(r, c))" class="absolute top-0 left-0.5 text-[0.5rem] leading-none font-bold opacity-80">{{ numbers.get(key(r, c)) }}</span>
            {{ letters[r]?.[c] }}
          </button>
        </template>
      </div>
      <div class="flex w-full items-center gap-2 border-2 border-foreground/80 bg-card p-2" data-clue-bar>
        <button type="button" class="px-1 font-black" :aria-label="t('games.crossword.previous')" @click="nextWord(-1)">‹</button>
        <p class="m-0 flex-1 text-sm" data-current-clue><strong>{{ current?.number }} {{ current ? t(`games.crossword.${current.direction}`) : '' }}</strong> · {{ current?.clue }} <span class="text-muted-foreground">({{ current?.answer.length }})</span></p>
        <button type="button" class="px-1 font-black" :aria-label="t('games.crossword.next')" @click="nextWord(1)">›</button>
      </div>
      <p v-if="notQuite" class="m-0 text-sm font-bold text-destructive" data-not-quite>{{ t('games.crossword.notQuite') }}</p>
      <div v-if="!done" class="grid w-full gap-1" role="group" :aria-label="t('games.crossword.keyboard')">
        <div v-for="(row, index) in KEYBOARD" :key="row" class="flex justify-center gap-1">
          <button v-for="letter in row" :key="letter" type="button" class="h-10 min-w-0 flex-1 border-2 border-foreground/60 bg-card font-black md:h-9" :data-key="letter" @click="type(letter)">{{ letter }}</button>
          <button v-if="index === 2" type="button" class="h-10 flex-[1.5] border-2 border-foreground/60 bg-card font-black md:h-9" :aria-label="t('games.crossword.erase')" @click="erase">⌫</button>
        </div>
        <div class="flex justify-center gap-2 pt-1">
          <button v-if="level === 'medium'" type="button" class="border-2 border-foreground/80 bg-card px-3 py-1 text-sm font-black shadow-[3px_3px_0_var(--hard-shadow)]" data-check @click="check">✓ {{ t('games.crossword.check') }}</button>
          <button v-if="level !== 'hard'" type="button" class="border-2 border-foreground/80 bg-card px-3 py-1 text-sm font-black shadow-[3px_3px_0_var(--hard-shadow)]" data-reveal @click="reveal">💡 {{ t('games.crossword.reveal') }}</button>
        </div>
      </div>
    </div>
    <div class="hidden max-h-[calc(100cqh-6rem)] content-start gap-3 overflow-auto text-sm md:grid" data-clue-list>
      <div v-for="list in ([['across', across], ['down', down]] as const)" :key="list[0]" class="grid gap-1">
        <strong>{{ t(`games.crossword.${list[0]}`) }}</strong>
        <button
          v-for="word in list[1]"
          :key="`${word.number}${word.direction}`"
          type="button"
          class="text-left leading-snug"
          :class="[current === word ? 'bg-primary/35 font-bold' : '', cellsOf(word).every(cell => letters[cell.row]?.[cell.col]) ? 'text-muted-foreground line-through' : '']"
          @click="chooseWord(word)"
        >
          <strong>{{ word.number }}</strong> {{ word.clue }}
        </button>
      </div>
    </div>
  </div>
</template>
