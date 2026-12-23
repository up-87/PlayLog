<script setup lang="ts">
import GameLogo from '../games/GameLogo.vue'
import { vTooltip } from '@/directives/tooltip'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import LoadingWave from '../components/ui/LoadingWave.vue'
import FullscreenButton from '../components/common/FullscreenButton.vue'
import { exitFullscreen, fullscreen } from '../composables/useFullscreen'
import { useAuth } from '../composables/useAuth'
import DuelList from '../games/quiz/DuelList.vue'
import QuizDuel from '../games/quiz/QuizDuel.vue'
import QuizClimb from '../games/quiz/QuizClimb.vue'
import QuizQuestions from '../games/quiz/QuizQuestions.vue'
import type { Page } from '../games/stages'
import { json, type Duel, type Profile, type Ranking } from '../games/quiz/quiz'

/**
 * Quiz Fight: duels of two legs, five timed questions each, against someone named or a stranger
 * of about the same rating, or alone on the climb. The duels running and ended, the ranking, and the questions.
 */
/** [visitor]: not signed in, so only the climb, which needs no account. */
const props = defineProps<{ duelId?: string; visitor?: boolean }>()
const { t, locale } = useI18n()
const { apiFetch, currentUser } = useAuth()
const router = useRouter()

const TABS = ['duels', 'climb', 'history', 'ranking', 'questions'] as const
type Tab = (typeof TABS)[number]
const tab = ref<Tab>(props.visitor ? 'climb' : 'duels')

const profile = ref<Profile>()
const duels = ref<Duel[]>([])
const error = ref('')
const starting = ref(false)
const opponent = ref('')
const language = ref(locale.value)

const running = computed(() => duels.value.filter(duel => !['FINISHED', 'DECLINED'].includes(duel.action)))
const ended = computed(() => duels.value.filter(duel => ['FINISHED', 'DECLINED'].includes(duel.action)))

async function load() {
  try {
    const [loadedProfile, loadedDuels] = await Promise.all([apiFetch<Profile>('/api/quiz/me'), apiFetch<Duel[]>('/api/quiz/duels')])
    profile.value = loadedProfile
    duels.value = loadedDuels
    if (!loadedProfile.languages.includes(language.value)) language.value = loadedProfile.languages[0] ?? language.value
    error.value = ''
  } catch (cause) {
    error.value = (cause as Error).message || t('requestFailed')
  }
}

/** A duel against [name], or against a stranger without one. */
async function start(name?: string) {
  starting.value = true
  error.value = ''
  try {
    const duel = await apiFetch<Duel>('/api/quiz/duels', { method: 'POST', ...json({ opponent: name || null, language: language.value }) })
    opponent.value = ''
    await router.push(`/quiz/${duel.id}`)
  } catch (cause) {
    error.value = (cause as Error).message || t('requestFailed')
  } finally {
    starting.value = false
  }
}

async function toggleMail() {
  if (!profile.value) return
  try {
    const settings = await apiFetch<{ mail: boolean }>('/api/quiz/settings', { method: 'PUT', ...json({ mail: !profile.value.mail }) })
    profile.value = { ...profile.value, mail: settings.mail }
  } catch (cause) {
    error.value = (cause as Error).message || t('requestFailed')
  }
}

// Every duel that ended, page by page.
const history = ref<Duel[]>([])
const historyPage = ref(0)
const historyPages = ref(0)
async function loadHistory(more = false) {
  const next = more ? historyPage.value + 1 : 1
  try {
    const result = await apiFetch<Page<Duel>>(`/api/quiz/history?page=${next}&size=20`)
    history.value = more ? [...history.value, ...result.items] : result.items
    historyPage.value = next
    historyPages.value = result.totalPages
  } catch (cause) {
    error.value = (cause as Error).message || t('requestFailed')
  }
}

const ranking = ref<Ranking>()
async function loadRanking() {
  try {
    ranking.value = await apiFetch<Ranking>('/api/quiz/ranking?limit=50')
  } catch (cause) {
    error.value = (cause as Error).message || t('requestFailed')
  }
}

watch(tab, chosen => {
  if (chosen === 'history') void loadHistory()
  if (chosen === 'ranking') void loadRanking()
})

// While the list is open, whose turn it is is looked up now and then.
let refresh: number | undefined
onMounted(() => {
  // The page under the panel stays put, as under a game.
  document.documentElement.classList.add('play-open')
  if (props.visitor) return
  void load()
  refresh = window.setInterval(() => { if (!props.duelId && tab.value === 'duels') void load() }, 30_000)
})
onBeforeUnmount(() => {
  window.clearInterval(refresh)
  document.documentElement.classList.remove('play-open')
  void exitFullscreen()
})
watch(() => props.duelId, id => { if (!id) void load() })
</script>

<template>
  <!-- As a game's page: a panel over the app, the whole screen on a phone, with its own full screen. -->
  <div class="fixed inset-0 z-30 flex bg-background/70 backdrop-blur-sm sm:p-4 short:p-0!" :class="fullscreen ? 'p-0!' : ''" data-play-page data-quiz-page>
    <section
      class="relative mx-auto flex h-full w-full max-w-3xl flex-col overflow-hidden bg-background sm:max-h-[60rem] sm:self-center sm:border-2 sm:border-foreground/80 sm:shadow-[6px_6px_0_var(--hard-shadow)] short:max-h-none! short:max-w-none! short:border-0! short:shadow-none!"
      :class="fullscreen ? 'max-h-none! max-w-none! border-0! shadow-none!' : ''"
      :aria-label="t('games.quiz.name')"
    >
      <header class="flex items-center gap-3 border-b-2 border-foreground/15 px-3 py-2 short:py-1">
        <!-- Back as on a game's page: from a duel to the duels, from there to the games. -->
        <a
          :href="duelId && !visitor ? '/quiz' : '/'"
          class="grid size-9 shrink-0 place-items-center border-2 border-foreground/70 text-lg font-black hover:border-primary hover:text-primary"
          :aria-label="duelId && !visitor ? t('games.quiz.allDuels') : t('games.backToGames')"
          v-tooltip="duelId && !visitor ? t('games.quiz.allDuels') : t('games.backToGames')"
          data-back
        >←</a>
        <h1 class="m-0 mr-auto flex min-w-0 items-center gap-2 text-lg font-black sm:text-xl"><GameLogo game="quiz" class="size-7 border-2 border-foreground/80" /><span class="truncate">{{ t('games.quiz.name') }}</span></h1>
        <FullscreenButton />
      </header>
      <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
  <main class="mx-auto grid max-w-3xl gap-4 px-3 py-3 sm:gap-6 sm:px-6 sm:py-6">
    <p v-if="profile" class="m-0 text-sm text-muted-foreground" data-profile>
      {{ t('games.quiz.rating', { rating: profile.rating }) }}
      <template v-if="profile.rank"> · {{ t('games.quiz.rank', { rank: profile.rank }) }}</template>
      · {{ t('games.quiz.duelsPlayed', { count: profile.duels }, profile.duels) }}
    </p>
    <p v-if="error" class="m-0 text-sm text-destructive" role="alert">{{ error }}</p>

    <template v-if="visitor">
      <p class="m-0 border-2 border-foreground bg-primary p-3 text-sm font-bold text-primary-foreground" data-visitor-quiz>{{ t('games.quiz.visitorHint') }}</p>
      <QuizClimb />
    </template>

    <QuizDuel v-else-if="duelId" :duel-id="duelId" :username="currentUser" @changed="load" />

    <template v-else>
      <div class="flex flex-wrap border-2 border-foreground/80" role="tablist">
        <button
          v-for="name in TABS"
          :key="name"
          type="button"
          role="tab"
          class="h-10 flex-1 px-3 text-sm font-bold"
          :class="tab === name ? 'bg-primary text-primary-foreground' : 'bg-card hover:bg-muted'"
          :aria-selected="tab === name"
          :data-tab="name"
          @click="tab = name"
        >{{ t(`games.quiz.tabs.${name}`) }}</button>
      </div>

      <div v-if="!profile && !error && tab !== 'climb'" class="grid place-items-center py-10"><LoadingWave :label="t('loading')" /></div>

      <template v-else-if="profile && tab === 'duels'">
        <section class="grid gap-3 border-2 border-foreground bg-card p-4 shadow-[4px_4px_0_var(--hard-shadow)]" data-new-duel>
          <h2 class="m-0 text-xl font-black">{{ t('games.quiz.newDuel') }}</h2>
          <p class="m-0 text-sm text-muted-foreground">{{ t('games.quiz.intro') }}</p>
          <p v-if="!profile.languages.length" class="m-0 text-sm font-bold">{{ t('games.quiz.noQuestions') }}</p>
          <template v-else>
            <label v-if="profile.languages.length > 1" class="flex items-center gap-2 text-sm font-bold">{{ t('games.quiz.language') }}
              <select v-model="language" class="h-9 border border-input bg-background px-2" data-duel-language>
                <option v-for="code in profile.languages" :key="code" :value="code">{{ code.toUpperCase() }}</option>
              </select>
            </label>
            <Button type="button" size="lg" :disabled="starting" data-start-stranger @click="start()">{{ t('games.quiz.againstStranger') }}</Button>
            <form class="flex flex-wrap gap-2" @submit.prevent="start(opponent.trim())">
              <Input v-model="opponent" class="min-w-0 flex-1" :placeholder="t('games.quiz.opponentName')" autocomplete="off" data-opponent />
              <Button type="submit" variant="outline" :disabled="starting || !opponent.trim()" data-start-named>{{ t('games.quiz.challenge') }}</Button>
            </form>
            <div v-if="profile.opponents.length" class="flex flex-wrap items-center gap-2 text-sm">
              <span class="text-muted-foreground">{{ t('games.quiz.recentOpponents') }}</span>
              <button
                v-for="name in profile.opponents"
                :key="name"
                type="button"
                class="border border-foreground/60 bg-background px-2 py-0.5 font-bold hover:border-primary"
                :disabled="starting"
                :data-recent="name"
                @click="start(name)"
              >{{ name }}</button>
            </div>
          </template>
        </section>

        <section class="grid gap-2">
          <h2 class="m-0 text-lg font-black">{{ t('games.quiz.running') }}</h2>
          <p v-if="!running.length" class="m-0 text-sm text-muted-foreground">{{ t('games.quiz.noneRunning') }}</p>
          <DuelList :duels="running" />
        </section>
        <section v-if="ended.length" class="grid gap-2">
          <h2 class="m-0 text-lg font-black">{{ t('games.quiz.lastEnded') }}</h2>
          <DuelList :duels="ended" />
          <button type="button" class="justify-self-start text-sm font-bold underline" @click="tab = 'history'">{{ t('games.quiz.allHistory') }}</button>
        </section>

        <label class="flex cursor-pointer items-center gap-3 text-sm font-bold">
          <button
            type="button"
            role="switch"
            class="relative h-6 w-11 shrink-0 border-2 border-foreground/70 transition"
            :class="profile.mail ? 'bg-primary' : 'bg-muted'"
            :aria-checked="profile.mail"
            data-quiz-mail
            @click="toggleMail"
          ><span class="absolute top-0.5 size-4 bg-foreground transition-all" :class="profile.mail ? 'left-[1.4rem]' : 'left-0.5'" /></button>
          {{ t('games.quiz.mailSetting') }}
        </label>
      </template>

      <section v-else-if="tab === 'history'" class="grid gap-3" data-quiz-history>
        <p class="m-0 text-sm text-muted-foreground">{{ t('games.quiz.historyHint') }}</p>
        <p v-if="historyPage && !history.length" class="m-0 text-sm text-muted-foreground">{{ t('games.quiz.noHistory') }}</p>
        <DuelList :duels="history" />
        <Button v-if="historyPage < historyPages" type="button" variant="outline" class="justify-self-start" @click="loadHistory(true)">{{ t('games.quiz.more') }}</Button>
      </section>

      <section v-else-if="tab === 'ranking'" class="grid gap-3" data-quiz-ranking>
        <p class="m-0 text-sm text-muted-foreground">{{ t('games.quiz.rankingHint') }}</p>
        <ol v-if="ranking" class="m-0 grid list-none gap-1 p-0">
          <li
            v-for="entry in ranking.top"
            :key="entry.username"
            class="grid grid-cols-[3rem_1fr_auto] items-center gap-2 border px-3 py-2"
            :class="entry.mine ? 'border-foreground bg-primary/20 font-bold' : 'border-border bg-card'"
          >
            <span class="font-black tabular-nums">{{ entry.rank }}.</span>
            <span class="truncate">{{ entry.username }}</span>
            <span class="tabular-nums">{{ entry.rating }} <span class="text-xs text-muted-foreground">({{ entry.duels }})</span></span>
          </li>
        </ol>
        <p v-if="ranking && ranking.mine && !ranking.top.some(entry => entry.mine)" class="m-0 text-sm font-bold">
          {{ t('games.quiz.yourPlace', { rank: ranking.mine.rank, rating: ranking.mine.rating }) }}
        </p>
        <p v-if="ranking && !ranking.top.length" class="m-0 text-sm text-muted-foreground">{{ t('games.quiz.noRanking') }}</p>
      </section>

      <QuizClimb v-else-if="tab === 'climb'" />

      <QuizQuestions v-else-if="profile && tab === 'questions'" :languages="profile.languages" />
    </template>
  </main>
      </div>
    </section>
  </div>
</template>
