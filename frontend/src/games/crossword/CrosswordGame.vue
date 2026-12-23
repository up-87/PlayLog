<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { sfx } from '../audio'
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
const saved = useGameSave<{ letters: string[][]; checks: number; answers?: string; locked?: string[] }>()

const puzzle = ref<Puzzle>()
const letters = ref<string[][]>([])
const at = ref({ row: 0, col: 0 })
const direction = ref<Direction>('across')
/** Letters found wrong by a check, shown red until changed. */
const wrong = ref(new Set<string>())
const checks = ref(0)
const done = ref(false)
/** Letters given by a hint or found right by a check: typing and erasing pass over them. */
const locked = ref(new Set<string>())
const signature = (dealt: Puzzle) => dealt.words.map(word => word.answer).join(',')

onMounted(async () => {
  const text = (await CLUE_FILES[language]!()).default
  const dealt = generate(parseClues(text), props.level, new Random(props.seed, `crossword|${language}|${props.level}`))
  // A grid saved for another puzzle (the clues changed since) is not restored.
  const restored = saved.restored?.answers === signature(dealt) ? saved.restored : undefined
  letters.value = restored?.letters ?? dealt.grid.map(row => row.map(() => ''))
  checks.value = restored?.checks ?? 0
  locked.value = new Set(restored?.locked ?? [])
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
  at.value = cells.find(cell => !letters.value[cell.row]![cell.col]) ?? cells.find(cell => !isLocked(cell)) ?? cells[0]!
}

const letterAt = (cell: { row: number; col: number }) => letters.value[cell.row]?.[cell.col] ?? ''
const full = (word: Word) => cellsOf(word).every(cell => letterAt(cell))
/** A letter known right: a hint's, a check's, or any right one on easy, where right and wrong show anyway. */
const isLocked = (cell: { row: number; col: number }) => {
  const letter = letterAt(cell)
  if (!letter) return false
  return locked.value.has(key(cell.row, cell.col)) || (props.level === 'easy' && letter === puzzle.value!.grid[cell.row]![cell.col])
}

/** To the next (or previous) word, as the clue list orders them, passing over those already full; any word if all are. */
function nextWord(step: 1 | -1) {
  const words = puzzle.value!.words
  const index = words.findIndex(word => word === current.value)
  for (let n = 1; n <= words.length; n++) {
    const word = words[(index + step * n + words.length * n) % words.length]!
    if (!full(word)) return chooseWord(word)
  }
  if (!full(current.value ?? words[0]!)) return
  chooseWord(words[(index + step + words.length) % words.length]!)
}

function type(letter: string) {
  if (done.value || !puzzle.value || !current.value) return
  const word = current.value
  const cells = cellsOf(word)
  const wasFull = full(word)
  const start = cells.findIndex(cell => cell.row === at.value.row && cell.col === at.value.col)
  // A letter known right is passed over: to the next that is not, else the word's first empty cell.
  const here = cells.slice(start).find(cell => !isLocked(cell)) ?? cells.find(cell => !letterAt(cell))
  if (!here) return nextWord(1)
  const index = cells.indexOf(here)
  letters.value[here.row]![here.col] = letter
  sfx('tick')
  wrong.value.delete(key(here.row, here.col))
  if (wasFull) {
    // Correcting a full word: on cell by cell, leaving the word only at its end.
    const after = cells.slice(index + 1).find(cell => !isLocked(cell))
    at.value = after ?? here
  } else if (full(word)) {
    afterChange()
    if (!done.value) nextWord(1)
    return
  } else {
    // On to the next empty cell of the word, round to its start if need be.
    at.value = cells.slice(index + 1).find(cell => !letterAt(cell)) ?? cells.find(cell => !letterAt(cell)) ?? here
  }
  afterChange()
}

/** Backspace: clears this cell, or if it is empty steps back (into the word before at its start) and clears that one. */
function erase(stay = false) {
  if (done.value || !current.value) return
  const here = { ...at.value }
  if (letterAt(here) && !isLocked(here)) {
    letters.value[here.row]![here.col] = ''
    wrong.value.delete(key(here.row, here.col))
    return afterChange()
  }
  if (stay) return
  const cells = cellsOf(current.value)
  const index = cells.findIndex(cell => cell.row === here.row && cell.col === here.col)
  let back = cells.slice(0, index).reverse().find(cell => !isLocked(cell))
  if (!back) {
    // Into the word before, at its last cell that can be changed.
    const words = puzzle.value!.words
    const previous = words[(words.indexOf(current.value) - 1 + words.length) % words.length]!
    direction.value = previous.direction
    back = [...cellsOf(previous)].reverse().find(cell => !isLocked(cell) && !(cell.row === here.row && cell.col === here.col)) ?? cellsOf(previous).at(-1)!
  }
  at.value = back
  if (!isLocked(back) && letterAt(back)) {
    letters.value[back.row]![back.col] = ''
    wrong.value.delete(key(back.row, back.col))
  }
  afterChange()
}

const filled = computed(() => puzzle.value?.grid.every((row, r) => row.every((cell, c) => !cell || letters.value[r]?.[c])) ?? false)
const correct = computed(() => puzzle.value?.grid.every((row, r) => row.every((cell, c) => !cell || letters.value[r]?.[c] === cell)) ?? false)
const notQuite = computed(() => filled.value && !correct.value && props.level === 'hard')

const save = () => saved.save({ letters: letters.value, checks: checks.value, answers: signature(puzzle.value!), locked: [...locked.value] })

function afterChange() {
  letters.value = [...letters.value]
  save()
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
  sfx(marked.size ? 'wrong' : 'match')
  // What the check found right stays.
  puzzle.value!.grid.forEach((row, r) => row.forEach((cell, c) => {
    if (cell && letters.value[r]![c] === cell) locked.value.add(key(r, c))
  }))
  save()
}

/** Fills in the selected cell's letter (easy and medium). */
function reveal() {
  checks.value++
  // The cell under the cursor, or if it is already right the word's first one not.
  const cells = current.value ? cellsOf(current.value) : [at.value]
  const target = [at.value, ...cells].find(cell => letterAt(cell) !== puzzle.value!.grid[cell.row]![cell.col]) ?? at.value
  at.value = target
  const letter = puzzle.value!.grid[target.row]![target.col]!
  locked.value.delete(key(target.row, target.col))
  type(letter)
  locked.value.add(key(target.row, target.col))
  save()
}

function onKey(event: KeyboardEvent) {
  if (notForGame(event) || !puzzle.value) return
  const letter = event.key.length === 1 ? event.key.toUpperCase() : ''
  if (/^[A-Z]$/.test(letter)) type(letter)
  else if (event.key === 'Backspace') erase()
  else if (event.key === 'Delete') erase(true)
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
          <button v-if="index === 2" type="button" class="h-10 flex-[1.5] border-2 border-foreground/60 bg-card font-black md:h-9" :aria-label="t('games.crossword.erase')" @click="erase()">⌫</button>
        </div>
        <div class="flex justify-center gap-2 pt-1">
          <button v-if="level === 'medium'" type="button" class="border-2 border-foreground/80 bg-card px-3 py-1 text-sm font-black shadow-[3px_3px_0_var(--hard-shadow)]" data-check @click="check">✓ {{ t('games.crossword.check') }}</button>
          <button v-if="level !== 'hard'" type="button" class="border-2 border-foreground/80 bg-card px-3 py-1 text-sm font-black shadow-[3px_3px_0_var(--hard-shadow)]" data-reveal @click="reveal"><GameIcon name="bulb" /> {{ t('games.crossword.reveal') }}</button>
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
