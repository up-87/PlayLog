<script setup lang="ts">
import GameIcon from '../../../GameIcon.vue'
import { vTooltip } from '@/directives/tooltip'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { cryptoRng } from '../../engine/card-engine'
import { COLUMNS, fitsColumn, LINES, newCard, type BingoCard } from '../../games/bingo-cards'
import { MAX_OWN_CARDS, MAX_OWN_ROWS } from '../../games/bingo'
import { act, notify } from '../../session'
import { canSwitchMode, switchMode } from './mode'

/**
 * The calculator's cards, typed in: as many cards as wanted, each with its rows of 3 lines and 9
 * columns, every number in its column (1–9, 10–19 … 80–90). The cards are kept on this phone for
 * the next time; a die fills a card at random, for trying it out.
 */
const props = defineProps<{ cards: BingoCard[] }>()
const { t } = useI18n()
const STORE = 'playlog.bingo.ownCards'

type Grid = string[][]
const emptyRow = (): Grid => Array.from({ length: LINES }, () => Array<string>(COLUMNS).fill(''))
const toGrid = (rows: number[][][]): Grid[] => rows.map(row => row.map(line => line.map(n => (n ? String(n) : ''))))

function initial(): Grid[][] {
  if (props.cards.length) return props.cards.map(card => toGrid(card.tickets))
  try {
    const kept = JSON.parse(localStorage.getItem(STORE) ?? 'null') as number[][][][] | null
    if (Array.isArray(kept) && kept.length) return kept.map(toGrid)
  } catch { /* Then a fresh card. */ }
  return [Array.from({ length: 6 }, emptyRow)]
}
const cards = ref<Grid[][]>(initial())

const valid = (value: string, column: number) => value === '' || fitsColumn(Number(value), column)
const countOf = (row: Grid) => row.flat().filter(value => value !== '').length
const problems = computed(() => cards.value.some(card => card.some(row => row.some(line => line.some((value, c) => !valid(value, c))))))

/** Typing moves on by itself once a number is whole: two digits, or one in the first column. */
const root = ref<HTMLElement>()
function typed(event: Event, card: number, row: number, line: number, column: number) {
  const input = event.target as HTMLInputElement
  const value = input.value.replace(/\D/g, '').slice(0, 2)
  input.value = value
  cards.value[card]![row]![line]![column] = value
  const whole = value.length === 2 || (column === 0 && value.length === 1 && value !== '0')
  if (!whole) return
  const all = [...(root.value?.querySelectorAll<HTMLInputElement>('[data-own-cell]') ?? [])]
  all[all.indexOf(input) + 1]?.focus()
}

function addCard() {
  if (cards.value.length < MAX_OWN_CARDS) cards.value.push(Array.from({ length: 6 }, emptyRow))
}
function rows(card: number, by: number) {
  const list = cards.value[card]!
  if (by > 0 && list.length < MAX_OWN_ROWS) list.push(emptyRow())
  if (by < 0 && list.length > 1) list.pop()
}
function random(card: number) {
  const fresh = newCard(0, 'big', cryptoRng).tickets
  cards.value[card] = cards.value[card]!.map((_, index) => toGrid([fresh[index % fresh.length]!])[0]!)
}
function clear(card: number) {
  cards.value[card] = cards.value[card]!.map(emptyRow)
}
function remove(card: number) {
  cards.value.splice(card, 1)
  if (!cards.value.length) addCard()
}

function start() {
  if (problems.value) return notify('bingo.errors.badCards')
  // Empty rows and cards are left out.
  const numbers = cards.value
    .map(card => card.filter(row => countOf(row) > 0).map(row => row.map(line => line.map(value => (value ? Number(value) : 0)))))
    .filter(card => card.length > 0)
  if (!numbers.length) return notify('bingo.errors.noCards')
  try { localStorage.setItem(STORE, JSON.stringify(numbers)) } catch { /* Then they are typed again next time. */ }
  act({ type: 'cards', cards: numbers })
  act({ type: 'start' })
}
</script>

<template>
  <div ref="root" class="mx-auto grid w-full max-w-5xl content-start gap-3 overflow-y-auto py-1" data-bingo-setup>
    <p class="m-0 border-l-4 border-primary pl-2 text-sm">🧮 {{ t('games.bingo.calc.setupHint') }}</p>
    <div class="grid gap-3 lg:grid-cols-2">
      <section v-for="(card, c) in cards" :key="c" class="grid content-start gap-2 border-2 border-foreground bg-card p-2 shadow-[3px_3px_0_var(--hard-shadow)]" :data-own-card="c">
        <div class="flex flex-wrap items-center gap-1">
          <strong class="mr-auto text-sm"><GameIcon name="ticket" /> {{ t('games.bingo.calc.card', { n: c + 1 }) }}</strong>
          <div class="flex h-8 items-center border-2 border-foreground/70" role="group" :aria-label="t('games.bingo.calc.rows')">
            <button type="button" class="h-full px-2 font-black disabled:opacity-30" :disabled="card.length <= 1" v-tooltip="t('games.bingo.calc.fewerRows')" :aria-label="t('games.bingo.calc.fewerRows')" @click="rows(c, -1)">−</button>
            <span class="min-w-14 text-center text-xs font-black tabular-nums">{{ t('games.bingo.shop.rows', { count: card.length }) }}</span>
            <button type="button" class="h-full px-2 font-black disabled:opacity-30" :disabled="card.length >= MAX_OWN_ROWS" v-tooltip="t('games.bingo.calc.moreRows')" :aria-label="t('games.bingo.calc.moreRows')" data-own-more-rows @click="rows(c, 1)">+</button>
          </div>
          <button type="button" class="grid size-8 place-items-center border-2 border-foreground/70 hover:border-primary" v-tooltip="t('games.bingo.calc.random')" :aria-label="t('games.bingo.calc.random')" data-own-random @click="random(c)"><GameIcon name="dice" /></button>
          <button type="button" class="grid size-8 place-items-center border-2 border-foreground/70 hover:border-primary" v-tooltip="t('games.bingo.calc.clear')" :aria-label="t('games.bingo.calc.clear')" @click="clear(c)">⌫</button>
          <button type="button" class="grid size-8 place-items-center border-2 border-foreground/70 hover:border-destructive" v-tooltip="t('games.bingo.calc.remove')" :aria-label="t('games.bingo.calc.remove')" @click="remove(c)"><GameIcon name="trash" /></button>
        </div>
        <div v-for="(row, r) in card" :key="r" class="grid gap-0.5">
          <span class="text-xs font-bold text-muted-foreground">{{ t('games.bingo.calc.row', { n: r + 1, count: countOf(row) }) }}</span>
          <div class="grid grid-cols-9 border-2 border-foreground">
            <template v-for="(line, l) in row" :key="l">
              <input
                v-for="(value, col) in line"
                :key="col"
                :value="value"
                inputmode="numeric"
                maxlength="2"
                autocomplete="off"
                class="h-9 w-full min-w-0 border-foreground/25 bg-background p-0 text-center font-mono text-base font-bold tabular-nums outline-none focus:bg-primary/25"
                :class="[col < COLUMNS - 1 ? 'border-r' : '', l < LINES - 1 ? 'border-b' : '', valid(value, col) ? '' : 'bg-destructive/30 text-destructive']"
                :placeholder="col === 0 ? '1–9' : col === 8 ? '80+' : `${col}·`"
                :aria-label="t('games.bingo.calc.cell', { row: r + 1, line: l + 1, column: col + 1 })"
                :aria-invalid="!valid(value, col)"
                data-own-cell
                @input="typed($event, c, r, l, col)"
              />
            </template>
          </div>
        </div>
      </section>
    </div>
    <p v-if="problems" class="m-0 text-sm font-bold text-destructive" role="alert"><GameIcon name="warning" /> {{ t('games.bingo.calc.wrongColumn') }}</p>
    <div class="flex flex-wrap gap-2">
      <Button v-if="canSwitchMode()" type="button" variant="outline" data-to-hall @click="switchMode('hall')">🎱 {{ t('games.bingo.calc.toHall') }}</Button>
      <Button type="button" variant="outline" :disabled="cards.length >= MAX_OWN_CARDS" data-own-add @click="addCard">+ <GameIcon name="ticket" /> {{ t('games.bingo.calc.addCard') }}</Button>
      <Button type="button" class="ml-auto h-11 px-6 text-base font-black" :disabled="problems" data-own-start @click="start">▶ {{ t('games.bingo.calc.start') }}</Button>
    </div>
  </div>
</template>

<style scoped>
input::placeholder { color: color-mix(in srgb, currentColor 22%, transparent); font-size: 0.6rem; font-weight: 600; }
</style>
