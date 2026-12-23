<script setup lang="ts">
import GameIcon from '../../GameIcon.vue'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { ScoreTracker, winRate, type Scoreboard } from '../engine/score-tracker'
import { CARD_GAME_IDS } from '../engine/types'
import { host } from '../session'

/** The session's wins and losses, overall and by game, folded into a badge until opened. */
const props = defineProps<{ scores: Scoreboard; balances: Record<string, number>; canReset: boolean }>()
const { t } = useI18n()
const open = ref(false)
const filter = ref<'all' | (typeof CARD_GAME_IDS)[number]>('all')
const ranked = computed(() => ScoreTracker.ranked(props.scores))
const played = computed(() => CARD_GAME_IDS.filter(id => ranked.value.some(([, score]) => score.byGame[id])))
const tally = (score: Scoreboard[string]) => (filter.value === 'all' ? score : score.byGame[filter.value] ?? { wins: 0, losses: 0, played: 0 })
const leader = computed(() => ranked.value[0]?.[1])
</script>

<template>
  <div data-scoreboard>
    <button type="button" class="flex w-full items-center gap-2 border-2 border-foreground/70 bg-card px-3 py-2 text-left font-black hover:border-primary" :aria-expanded="open" @click="open = !open">
      <GameIcon name="trophy" /> {{ t('games.cards.scoreboard') }}
      <span v-if="leader" class="ml-auto truncate text-sm font-bold text-muted-foreground">{{ t('games.cards.leader', { name: leader.name, wins: leader.wins }) }}</span>
      <span class="ml-auto">{{ open ? '▲' : '▼' }}</span>
    </button>
    <div v-if="open" class="grid gap-2 border-2 border-t-0 border-foreground/70 bg-card p-3">
      <p v-if="!ranked.length" class="m-0 text-sm text-muted-foreground">{{ t('games.cards.noScores') }}</p>
      <template v-else>
        <div class="flex flex-wrap gap-1">
          <button type="button" class="border px-2 py-0.5 text-xs font-bold" :class="filter === 'all' ? 'bg-primary text-primary-foreground' : 'bg-card'" @click="filter = 'all'">{{ t('games.cards.allGames') }}</button>
          <button v-for="id in played" :key="id" type="button" class="border px-2 py-0.5 text-xs font-bold" :class="filter === id ? 'bg-primary text-primary-foreground' : 'bg-card'" @click="filter = id">{{ t(`games.${id}.name`) }}</button>
        </div>
        <table class="w-full text-sm tabular-nums">
          <thead>
            <tr class="text-left text-xs uppercase text-muted-foreground">
              <th class="py-1">{{ t('games.cards.player') }}</th>
              <th class="text-right">{{ t('games.cards.wins') }}</th>
              <th class="text-right">{{ t('games.cards.losses') }}</th>
              <th class="text-right">{{ t('games.cards.played') }}</th>
              <th class="text-right">%</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="[id, score] in ranked" :key="id" class="border-t border-border" :data-score="id">
              <td class="py-1 font-bold">
                <GameIcon :name="score.bot ? 'bot' : 'person'" /> {{ score.name }}
                <span v-if="balances[id] !== undefined" class="ml-1 text-xs text-muted-foreground"><GameIcon name="coin" /> {{ balances[id]!.toLocaleString() }}</span>
                <span v-if="score.rebuys" class="ml-1 text-xs text-muted-foreground">{{ t('games.cards.rebuysCount', { count: score.rebuys }) }}</span>
              </td>
              <td class="text-right">{{ tally(score).wins }}</td>
              <td class="text-right">{{ tally(score).losses }}</td>
              <td class="text-right">{{ tally(score).played }}</td>
              <td class="text-right">{{ winRate(tally(score)) }}</td>
            </tr>
          </tbody>
        </table>
      </template>
      <div v-if="canReset" class="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" data-reset-scores @click="host()?.resetScores()">{{ t('games.cards.resetScores') }}</Button>
        <Button v-if="Object.keys(balances).length" type="button" size="sm" variant="outline" data-reset-tokens @click="host()?.resetTokens()">{{ t('games.cards.resetTokens') }}</Button>
      </div>
    </div>
  </div>
</template>
