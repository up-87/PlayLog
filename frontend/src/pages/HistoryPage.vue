<script setup lang="ts">
import GameLogo from '../games/GameLogo.vue'
import { vTooltip } from '@/directives/tooltip'
import { onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuth } from '../composables/useAuth'
import { usePlayLog } from '../composables/usePlayLog'
import { gameById, type Outcome } from '../games/registry'
import { formatDuration, formatTotal } from '../lib/playTime'
import { formatDate } from '../lib/dateFormat'
import LoadingWave from '../components/ui/LoadingWave.vue'

/** A game's totals, as GET /api/games/stats gives them. */
type GameStats = { game: string; played: number; won: number; seconds: number; bestScore?: number }
type Session = { id: string; game: string; level: string; seed: string; language?: string; endedAt: string; seconds: number; outcome: Outcome; score?: number }

const { t, locale } = useI18n()
const { apiFetch } = useAuth()
const { pending, version } = usePlayLog()
const stats = ref<GameStats[]>()
const sessions = ref<Session[]>([])
const error = ref('')

async function load() {
  try {
    const [loadedStats, loadedSessions] = await Promise.all([
      apiFetch<GameStats[]>('/api/games/stats'),
      apiFetch<Session[]>('/api/games/sessions?limit=50'),
    ])
    stats.value = loadedStats
    sessions.value = loadedSessions
    error.value = ''
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : t('requestFailed')
    stats.value ??= []
  }
}

onMounted(load)
// Games sent from the device's queue meanwhile show at once.
watch(version, () => { void load() })

const name = (game: string) => (gameById(game) ? t(`games.${game}.name`) : game)
/** A game again: by its seed, or at the table for its games, which are dealt anew each time. */
const replay = (session: { game: string; level: string; seed: string; language?: string | null }) => (gameById(session.game)?.table
  ? `/play/${session.game}`
  : `/play/${session.game}?level=${session.level}&seed=${session.seed}${session.language ? `&lang=${session.language}` : ''}`)
</script>

<template>
  <main class="mx-auto max-w-5xl px-4 py-10 sm:px-6" data-history-page>
    <h1 class="mt-0 mb-2 text-3xl font-black">{{ t('games.historyTitle') }}</h1>
    <p class="mt-0 mb-8 text-muted-foreground">{{ t('games.historyIntro') }}</p>
    <p v-if="pending" class="mb-6 border border-warning-border bg-warning p-3 text-sm text-warning-foreground" data-pending>{{ t('games.pending', { count: pending }, pending) }}</p>
    <p v-if="error" class="mb-6 text-sm text-destructive" role="alert">{{ error }}</p>
    <LoadingWave v-if="!stats" :label="t('loading')" />
    <template v-else>
      <p v-if="!stats.length" class="text-muted-foreground" data-empty>{{ t('games.nothingPlayed') }} <a href="/" class="font-bold text-primary underline">{{ t('games.chooseGame') }}</a></p>
      <ul v-else class="m-0 mb-10 grid list-none gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3" data-stats>
        <li v-for="row in stats" :key="row.game" class="border border-border bg-card p-4" :data-stats-game="row.game">
          <p class="m-0 mb-2 flex items-center gap-2 text-lg font-black"><GameLogo :game="row.game" class="size-8 border-2 border-foreground/80" />{{ name(row.game) }}</p>
          <dl class="m-0 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
            <dt class="text-muted-foreground">{{ t('games.timePlayed') }}</dt><dd class="m-0 font-bold">{{ formatTotal(row.seconds) }}</dd>
            <dt class="text-muted-foreground">{{ t('games.gamesPlayed') }}</dt><dd class="m-0 font-bold">{{ row.played }}</dd>
            <template v-if="row.bestScore !== undefined && row.bestScore !== null"><dt class="text-muted-foreground">{{ t('games.bestScore') }}</dt><dd class="m-0 font-bold">{{ row.bestScore }}</dd></template>
            <template v-else><dt class="text-muted-foreground">{{ t('games.gamesWon') }}</dt><dd class="m-0 font-bold">{{ row.won }}</dd></template>
          </dl>
        </li>
      </ul>
      <template v-if="sessions.length">
        <h2 class="text-xl font-black">{{ t('games.recent') }}</h2>
        <ul class="m-0 grid list-none gap-1 p-0" data-sessions>
          <li v-for="session in sessions" :key="session.id" class="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border py-2 text-sm">
            <span class="flex w-40 items-center gap-2 font-bold"><GameLogo :game="session.game" class="size-5 border border-foreground/60" />{{ name(session.game) }}</span>
            <span class="text-muted-foreground">{{ formatDate(session.endedAt.slice(0, 10), 'DAY', locale) }}</span>
            <span>{{ t(`games.levels.${session.level}`) }}</span>
            <span>{{ t(`games.outcomes.${session.outcome}`) }}<template v-if="session.score !== undefined && session.score !== null"> · {{ session.score }}</template></span>
            <span class="font-mono tabular-nums">{{ formatDuration(session.seconds) }}</span>
            <a class="ml-auto font-mono text-xs text-primary underline" :href="replay(session)" v-tooltip="t('games.replay')">{{ session.seed }}</a>
          </li>
        </ul>
      </template>
    </template>
  </main>
</template>
