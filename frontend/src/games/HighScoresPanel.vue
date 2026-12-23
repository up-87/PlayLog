<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuth } from '../composables/useAuth'
import { gameSwitch, type Level } from './registry'
import type { HighScoreTable } from './stages'

/**
 * The best scores of [game] at [level] of everyone who shows theirs, and the reader's own place; for a
 * game with [variants], one tab each (the first the plain game), opened on the one whose switch is on.
 */
const props = defineProps<{ game: string; level: Level; board?: string; boardLabel?: string; variants?: readonly string[] }>()
const { t, n } = useI18n()
const { apiFetch } = useAuth()
const table = ref<HighScoreTable>()
const error = ref('')

const variant = ref(props.variants?.slice(1).find(name => gameSwitch(props.game, name)) ?? props.variants?.[0])

watch(variant, async (shown) => {
  table.value = undefined
  error.value = ''
  const query = new URLSearchParams({ level: props.level, limit: '10' })
  if (props.board) query.set('board', props.board)
  // The first variant is the plain game, kept without a name.
  if (shown && shown !== props.variants?.[0]) query.set('variant', shown)
  try {
    const got = await apiFetch<HighScoreTable>(`/api/games/${props.game}/high-scores?${query}`)
    if (variant.value === shown) table.value = got
  } catch (cause) {
    if (variant.value === shown) error.value = (cause as Error).message || t('games.stages.failed')
  }
}, { immediate: true })
</script>

<template>
  <div class="grid gap-2" data-high-scores-table>
    <div v-if="variants && variants.length > 1" class="flex gap-1" role="tablist" data-high-scores-variants>
      <button
        v-for="name in variants"
        :key="name"
        type="button"
        role="tab"
        class="border-2 px-3 py-1 text-sm font-bold"
        :class="variant === name ? 'border-foreground bg-primary text-primary-foreground shadow-[2px_2px_0_var(--hard-shadow)]' : 'border-foreground/30 bg-card hover:border-foreground'"
        :aria-selected="variant === name"
        :data-variant="name"
        @click="variant = name"
      >{{ t(`games.${game}.variants.${name}`) }}</button>
    </div>
    <p class="m-0 text-sm text-muted-foreground">{{ t('games.highScores.intro', { level: t(`games.levels.${level}`) }) }}</p>
    <p v-if="boardLabel" class="m-0 text-sm font-bold" data-high-scores-board>{{ boardLabel }}</p>
    <p v-if="error" class="m-0 text-sm text-destructive" role="alert">{{ error }}</p>
    <p v-else-if="table && !table.top.length" class="m-0 text-sm" data-high-scores-empty>{{ t('games.highScores.empty') }}</p>
    <ol v-if="table?.top.length" class="m-0 grid list-none gap-1 p-0 font-mono text-sm">
      <li v-for="entry in table.top" :key="entry.rank + entry.username" class="flex gap-2 border-2 px-2 py-1" :class="entry.mine ? 'border-primary bg-primary/15 font-bold' : 'border-foreground/20'" :data-rank="entry.rank">
        <span v-if="entry.rank <= 3" class="grid size-5 place-items-center self-center rounded-full border-2 border-foreground/70 text-[0.7rem] font-black text-[#1b1a17]" :class="['bg-[#ffd84d]', 'bg-[#ced4da]', 'bg-[#e0a370]'][entry.rank - 1]" data-medal>{{ entry.rank }}</span>
        <span v-else class="w-5 text-right tabular-nums">{{ entry.rank }}.</span>
        <span class="mr-auto truncate">{{ entry.username }}</span>
        <span class="tabular-nums">{{ n(entry.score) }}</span>
      </li>
    </ol>
    <p v-if="table?.mine && !table.top.some((entry) => entry.mine)" class="m-0 border-2 border-dashed border-primary px-2 py-1 font-mono text-sm" data-my-rank>
      {{ t('games.highScores.yourPlace', { rank: table.mine.rank, score: n(table.mine.score) }) }}
    </p>
    <p v-else-if="table && !table.mine" class="m-0 text-xs text-muted-foreground">{{ t('games.highScores.noneYet') }}</p>
    <p class="m-0 text-xs text-muted-foreground">{{ t('games.highScores.hideHint') }} <a href="/settings" class="underline">{{ t('settings') }}</a></p>
  </div>
</template>
