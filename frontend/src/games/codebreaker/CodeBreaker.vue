<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import type { GameProps, GameResult } from '../registry'
import { RULES, dealCode, judge } from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()

/** The colours to choose from, in a fixed order told apart also by their number. */
const PALETTE = ['--chart-blue', '--chart-orange', '--chart-aqua', '--chart-yellow', '--chart-magenta', '--chart-green', '--chart-violet', '--chart-red']

const rules = RULES[props.level]
const code = dealCode(props.seed, props.level)
const colors = PALETTE.slice(0, rules.colors)
const rows = ref<{ guess: number[]; exact: number; near: number }[]>([])
const current = ref<number[]>([])
const over = ref<GameResult>()
const triesLeft = computed(() => rules.tries - rows.value.length)

function choose(color: number) {
  if (over.value || current.value.length >= rules.pegs) return
  if (!rules.repeats && current.value.includes(color)) return
  current.value = [...current.value, color]
}

function removeLast() {
  if (!over.value) current.value = current.value.slice(0, -1)
}

function check() {
  if (over.value || current.value.length !== rules.pegs) return
  const verdict = judge(current.value, code)
  rows.value = [...rows.value, { guess: current.value, ...verdict }]
  current.value = []
  if (verdict.exact === rules.pegs) finish({ outcome: 'WON', score: rows.value.length })
  else if (!triesLeft.value) finish({ outcome: 'LOST' })
}

function finish(result: GameResult) {
  over.value = result
  emit('finished', result)
}

function onKey(event: KeyboardEvent) {
  if (event.target instanceof HTMLInputElement) return
  const number = Number(event.key)
  if (number >= 1 && number <= colors.length) choose(number - 1)
  else if (event.key === 'Backspace') removeLast()
  else if (event.key === 'Enter') check()
  else return
  event.preventDefault()
}

onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

const peg = 'grid size-9 place-items-center border-2 border-foreground/70 text-xs font-black text-white sm:size-10'
</script>

<template>
  <div class="mx-auto grid max-w-md gap-4" data-codebreaker>
    <p class="m-0 text-sm text-muted-foreground">{{ t('games.codebreaker.rules', { pegs: rules.pegs, colors: rules.colors, tries: rules.tries }) }}<template v-if="!rules.repeats"> {{ t('games.codebreaker.noRepeats') }}</template></p>
    <ol class="m-0 grid list-none gap-2 p-0" data-rows>
      <li v-for="(row, index) in rows" :key="index" class="flex items-center gap-2" data-row>
        <span class="w-6 text-right text-xs text-muted-foreground">{{ index + 1 }}</span>
        <span v-for="(color, place) in row.guess" :key="place" :class="peg" :style="{ background: `var(${colors[color]})` }">{{ color + 1 }}</span>
        <!-- Black: right colour in the right place; white: right colour elsewhere. -->
        <span class="ml-2 grid grid-cols-3 gap-1" :aria-label="t('games.codebreaker.feedback', { exact: row.exact, near: row.near })" data-feedback>
          <span v-for="n in row.exact" :key="`e${n}`" class="size-3 rounded-full bg-foreground" />
          <span v-for="n in row.near" :key="`n${n}`" class="size-3 rounded-full border-2 border-foreground bg-card" />
        </span>
      </li>
    </ol>
    <div v-if="!over" class="flex items-center gap-2" data-current>
      <span class="w-6 text-right text-xs text-muted-foreground">{{ rows.length + 1 }}</span>
      <span v-for="place in rules.pegs" :key="place" :class="peg" :style="current[place - 1] !== undefined ? { background: `var(${colors[current[place - 1]!]})` } : {}">{{ current[place - 1] !== undefined ? current[place - 1]! + 1 : '' }}</span>
    </div>
    <div v-if="!over" class="flex flex-wrap gap-2" role="group" :aria-label="t('games.codebreaker.colors')">
      <button
        v-for="(color, index) in colors"
        :key="color"
        type="button"
        :class="[peg, 'cursor-pointer disabled:opacity-30']"
        :style="{ background: `var(${color})` }"
        :disabled="!rules.repeats && current.includes(index)"
        :aria-label="t('games.codebreaker.color', { number: index + 1 })"
        :data-color="index"
        @click="choose(index)"
      >{{ index + 1 }}</button>
    </div>
    <div v-if="!over" class="flex gap-2">
      <Button type="button" :disabled="current.length !== rules.pegs" data-check @click="check">{{ t('games.codebreaker.check') }}</Button>
      <Button type="button" variant="outline" :disabled="!current.length" @click="removeLast">{{ t('games.undo') }}</Button>
      <span class="ml-auto self-center text-sm text-muted-foreground">{{ t('games.codebreaker.triesLeft', { count: triesLeft }) }}</span>
    </div>
    <div v-else class="flex items-center gap-2" data-solution>
      <span class="text-sm font-bold">{{ t('games.codebreaker.solution') }}</span>
      <span v-for="(color, place) in code" :key="place" :class="peg" :style="{ background: `var(${colors[color]})` }">{{ color + 1 }}</span>
    </div>
  </div>
</template>
