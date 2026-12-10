<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { waitsForMe, type Duel } from './quiz'

/** Duels as a list, each a link to its page: the opponent, what happens now or how it ended, and the score. */
defineProps<{ duels: Duel[] }>()
const { t, locale } = useI18n()

const when = (moment: string) => new Date(moment).toLocaleDateString(locale.value, { dateStyle: 'medium' })

function state(duel: Duel) {
  if (duel.action === 'FINISHED') return t(`games.quiz.outcomes.${duel.outcome}`)
  if (duel.action === 'DECLINED') return t('games.quiz.declined')
  return t(`games.quiz.actions.${duel.action}`)
}
</script>

<template>
  <ul class="m-0 grid list-none gap-2 p-0" data-duels>
    <li v-for="duel in duels" :key="duel.id">
      <a
        :href="`/quiz/${duel.id}`"
        class="grid grid-cols-[1fr_auto] items-center gap-x-3 border-2 p-3 transition hover:-translate-y-0.5 hover:border-primary"
        :class="waitsForMe(duel) ? 'border-foreground bg-primary/15 shadow-[3px_3px_0_var(--hard-shadow)]' : 'border-foreground/40 bg-card'"
        :data-duel="duel.id"
      >
        <span class="min-w-0">
          <strong class="block truncate">{{ duel.opponent ?? t('games.quiz.stranger') }}</strong>
          <span class="text-sm" :class="waitsForMe(duel) ? 'font-bold' : 'text-muted-foreground'">
            {{ state(duel) }}
            <template v-if="duel.ratingChange != null && duel.action === 'FINISHED'"> · {{ duel.ratingChange > 0 ? `+${duel.ratingChange}` : duel.ratingChange }}</template>
            · {{ when(duel.movedAt) }} · {{ duel.language.toUpperCase() }}
          </span>
        </span>
        <span class="text-2xl font-black tabular-nums">{{ duel.myScore }} : {{ duel.opponentScore }}</span>
      </a>
    </li>
  </ul>
</template>
