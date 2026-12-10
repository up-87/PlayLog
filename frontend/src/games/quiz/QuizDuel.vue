<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { Button } from '@/components/ui/button'
import LoadingWave from '../../components/ui/LoadingWave.vue'
import { useAuth } from '../../composables/useAuth'
import QuizPlay from './QuizPlay.vue'
import { json, type Duel, type GivenAnswer } from './quiz'

/**
 * One duel: what to do now (choose a category, answer, wait), the score, and both legs as far as
 * the reader may see them: the categories offered and the one chosen, by whom, and each question
 * with both answers. At its end, a rematch.
 */
const props = defineProps<{ duelId: string; username: string }>()
const emit = defineEmits<{ changed: [] }>()
const { t, locale } = useI18n()
const { apiFetch } = useAuth()
const router = useRouter()

const duel = ref<Duel>()
const playing = ref(false)
const busy = ref(false)
const error = ref('')

const running = computed(() => !!duel.value && !['FINISHED', 'DECLINED'].includes(duel.value.action))
const opponentName = computed(() => duel.value?.opponent ?? t('games.quiz.stranger'))
/** Which leg is played now, for the button. */
const nextLeg = computed(() => {
  const legs = duel.value?.legs ?? []
  const open = legs.find(leg => leg.rows.length < 5 && leg.rows.length > 0) ?? legs.find(leg => leg.rows.length === 0)
  return open?.leg ?? legs.length + 1
})

async function load() {
  error.value = ''
  try {
    duel.value = await apiFetch<Duel>(`/api/quiz/duels/${props.duelId}`)
  } catch (cause) {
    error.value = (cause as Error).message || t('requestFailed')
  }
}

async function act(action: () => Promise<Duel>) {
  busy.value = true
  error.value = ''
  try {
    duel.value = await action()
    emit('changed')
  } catch (cause) {
    error.value = (cause as Error).message || t('requestFailed')
  } finally {
    busy.value = false
  }
}

const choose = (categoryId: string) =>
  act(() => apiFetch<Duel>(`/api/quiz/duels/${props.duelId}/category`, { method: 'POST', ...json({ categoryId }) })).then(() => {
    if (duel.value?.action === 'PLAY') playing.value = true
  })

function giveUp() {
  if (!window.confirm(t(duel.value?.opponent ? 'games.quiz.giveUpConfirm' : 'games.quiz.cancelConfirm'))) return
  void act(() => apiFetch<Duel>(`/api/quiz/duels/${props.duelId}/give-up`, { method: 'POST' }))
}

async function rematch() {
  if (!duel.value?.opponent) return
  busy.value = true
  error.value = ''
  try {
    const started = await apiFetch<Duel>('/api/quiz/duels', { method: 'POST', ...json({ opponent: duel.value.opponent, language: duel.value.language }) })
    emit('changed')
    await router.push(`/quiz/${started.id}`)
  } catch (cause) {
    error.value = (cause as Error).message || t('requestFailed')
  } finally {
    busy.value = false
  }
}

function played(updated: Duel) {
  duel.value = updated
  playing.value = false
  emit('changed')
}

/** A moment, as date and time in the reader's language. */
const when = (moment: string) => new Date(moment).toLocaleString(locale.value, { dateStyle: 'medium', timeStyle: 'short' })
const mark = (answer?: GivenAnswer | null) => (answer ? (answer.right ? '✓' : '✗') : '·')
const answerText = (answer?: GivenAnswer | null) => (answer ? answer.text ?? t('games.quiz.noAnswer') : t('games.quiz.notYet'))
const answerClass = (answer?: GivenAnswer | null) =>
  !answer ? 'text-muted-foreground' : answer.right ? 'text-green-700 dark:text-green-400' : 'text-destructive'

onMounted(load)
watch(() => props.duelId, () => {
  playing.value = false
  void load()
})
</script>

<template>
  <article class="grid gap-4 sm:gap-6" data-quiz-duel>
    <p v-if="error" class="m-0 text-sm text-destructive" role="alert">{{ error }}</p>
    <div v-if="!duel && !error" class="grid place-items-center py-10"><LoadingWave :label="t('loading')" /></div>
    <template v-if="duel">
      <!-- The score: the reader on the left, the opponent on the right. -->
      <header class="grid grid-cols-[1fr_auto_1fr] items-center gap-3 border-2 border-foreground bg-card p-3 shadow-[4px_4px_0_var(--hard-shadow)] sm:p-4">
        <div class="min-w-0">
          <strong class="block truncate text-lg font-black">{{ username }}</strong>
          <span class="text-sm text-muted-foreground">{{ t('games.quiz.rating', { rating: duel.myRating }) }}</span>
        </div>
        <div class="text-center text-3xl font-black tabular-nums sm:text-4xl" data-score>{{ duel.myScore }} : {{ duel.opponentScore }}</div>
        <div class="min-w-0 text-right">
          <strong class="block truncate text-lg font-black">{{ opponentName }}</strong>
          <span v-if="duel.opponentRating != null" class="text-sm text-muted-foreground">{{ t('games.quiz.rating', { rating: duel.opponentRating }) }}</span>
        </div>
      </header>

      <QuizPlay v-if="playing" :duel-id="duel.id" :opponent="duel.opponent" @done="played" />
      <section v-else class="grid gap-3" :data-action="duel.action">
        <template v-if="duel.action === 'CHOOSE'">
          <h2 class="m-0 text-xl font-black">{{ t('games.quiz.chooseCategory', { leg: nextLeg }) }}</h2>
          <div class="grid gap-3 sm:grid-cols-2">
            <button
              v-for="category in duel.offered"
              :key="category.id"
              type="button"
              class="flex items-center gap-3 border-2 border-foreground/80 bg-card p-4 text-left text-lg font-black shadow-[4px_4px_0_var(--hard-shadow)] transition hover:-translate-y-0.5 hover:border-primary disabled:opacity-50"
              :disabled="busy"
              :data-category="category.id"
              @click="choose(category.id)"
            ><span class="text-3xl" aria-hidden="true">{{ category.icon }}</span>{{ category.name }}</button>
          </div>
        </template>
        <div v-else-if="duel.action === 'PLAY'" class="flex flex-wrap items-center gap-3">
          <Button type="button" size="lg" data-play @click="playing = true">{{ t('games.quiz.playLeg', { leg: nextLeg }) }}</Button>
          <span class="text-sm text-muted-foreground">{{ t('games.quiz.timeHint') }}</span>
        </div>
        <p v-else-if="duel.action === 'WAIT'" class="m-0 font-bold" data-waiting>{{ t('games.quiz.waitingFor', { name: opponentName }) }}</p>
        <p v-else-if="duel.action === 'MATCHING'" class="m-0 font-bold" data-matching>{{ t('games.quiz.matching') }}</p>
        <div v-else class="flex flex-wrap items-center gap-3 border-2 border-foreground p-4" :class="duel.outcome === 'WON' ? 'bg-primary text-primary-foreground' : 'bg-card'" data-result>
          <strong class="text-2xl font-black">
            {{ duel.action === 'DECLINED' ? t('games.quiz.declined') : t(`games.quiz.outcomes.${duel.outcome}`) }}
          </strong>
          <span v-if="duel.forfeited" class="text-sm">{{ t('games.quiz.forfeited') }}</span>
          <span v-if="duel.ratingChange != null && duel.action === 'FINISHED'" class="font-bold tabular-nums" data-rating-change>
            {{ t('games.quiz.ratingChange', { change: duel.ratingChange > 0 ? `+${duel.ratingChange}` : duel.ratingChange }) }}
          </span>
          <Button v-if="duel.opponent" type="button" class="ml-auto" variant="outline" :disabled="busy" data-rematch @click="rematch">{{ t('games.quiz.rematch') }}</Button>
        </div>
        <p v-if="running && duel.deadline" class="m-0 text-xs text-muted-foreground">{{ t('games.quiz.deadline', { date: when(duel.deadline) }) }}</p>
      </section>

      <!-- Both legs in the order played: the categories offered, the one chosen and by whom, then each question. -->
      <section v-for="leg in duel.legs" :key="leg.leg" class="grid gap-3" :data-leg="leg.leg">
        <h3 class="m-0 text-lg font-black">
          {{ t('games.quiz.legTitle', { leg: leg.leg }) }}
          <span v-if="leg.category" class="font-bold text-muted-foreground"> · {{ leg.category.icon }} {{ leg.category.name }}</span>
        </h3>
        <div class="flex flex-wrap items-center gap-2 text-sm" data-offered>
          <span class="text-muted-foreground">{{ t('games.quiz.chosenBy', { name: leg.chooser === username ? t('games.quiz.you') : leg.chooser ?? '?' }) }}</span>
          <span
            v-for="category in leg.offered"
            :key="category.id"
            class="border px-2 py-0.5"
            :class="category.id === leg.category?.id ? 'border-foreground bg-primary font-bold text-primary-foreground' : 'border-border text-muted-foreground line-through decoration-foreground/30'"
            :data-chosen="category.id === leg.category?.id ? '' : undefined"
          >{{ category.icon }} {{ category.name }}</span>
        </div>
        <ol v-if="leg.rows.length" class="m-0 grid list-none gap-2 p-0">
          <li v-for="(row, index) in leg.rows" :key="index" class="grid gap-1 border border-border bg-card p-3 text-sm" data-row>
            <span class="font-bold">{{ index + 1 }}. {{ row.question }}</span>
            <span class="text-muted-foreground">{{ t('games.quiz.correctAnswer') }}: <strong class="text-foreground">{{ row.correct }}</strong></span>
            <span class="grid grid-cols-2 gap-2">
              <span :class="answerClass(row.mine)">{{ mark(row.mine) }} {{ t('games.quiz.you') }}: {{ answerText(row.mine) }}</span>
              <span :class="answerClass(row.theirs)">{{ mark(row.theirs) }} {{ opponentName }}: {{ answerText(row.theirs) }}</span>
            </span>
          </li>
        </ol>
      </section>

      <div v-if="running && !playing" class="flex justify-end">
        <Button type="button" variant="ghost" class="text-muted-foreground hover:text-destructive" :disabled="busy" data-give-up @click="giveUp">
          {{ duel.opponent ? t('games.quiz.giveUp') : t('games.quiz.cancel') }}
        </Button>
      </div>
    </template>
  </article>
</template>
