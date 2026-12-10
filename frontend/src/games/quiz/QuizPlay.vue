<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { useAuth } from '../../composables/useAuth'
import { json, type Duel, type Question, type Reveal } from './quiz'

/**
 * The questions of a leg, one by one: four answers against the clock, then the right one, and the
 * opponent's where they answered already. The clock is the server's: coming back to a question
 * shows the time it has left.
 */
const props = defineProps<{ duelId: string; opponent?: string | null }>()
const emit = defineEmits<{ done: [duel: Duel] }>()
const { t } = useI18n()
const { apiFetch } = useAuth()

const question = ref<Question>()
const reveal = ref<Reveal>()
const remaining = ref(0)
const sending = ref(false)
const error = ref('')
let deadline = 0
let frame = 0

const fraction = computed(() => (question.value ? Math.max(0, remaining.value) / (question.value.seconds * 1000) : 0))
const seconds = computed(() => Math.ceil(Math.max(0, remaining.value) / 1000))

async function next() {
  error.value = ''
  reveal.value = undefined
  try {
    question.value = await apiFetch<Question>(`/api/quiz/duels/${props.duelId}/question`, { method: 'POST' })
    deadline = performance.now() + question.value.remainingMillis
    tick()
  } catch (cause) {
    error.value = (cause as Error).message || t('requestFailed')
  }
}

function tick() {
  cancelAnimationFrame(frame)
  remaining.value = deadline - performance.now()
  if (remaining.value <= 0) {
    void answer(null)
    return
  }
  frame = requestAnimationFrame(tick)
}

async function answer(choice: number | null) {
  const current = question.value
  if (!current || reveal.value || sending.value) return
  cancelAnimationFrame(frame)
  sending.value = true
  try {
    reveal.value = await apiFetch<Reveal>(`/api/quiz/duels/${props.duelId}/answer`, { method: 'POST', ...json({ leg: current.leg, slot: current.slot, choice }) })
  } catch (cause) {
    error.value = (cause as Error).message || t('requestFailed')
  } finally {
    sending.value = false
  }
}

function proceed() {
  const duel = reveal.value?.duel
  if (duel?.action === 'PLAY') void next()
  else if (duel) emit('done', duel)
}

/** How an answer looks once revealed: right in the app's colour, a wrong choice struck through. */
function answerClass(index: number) {
  const shown = reveal.value
  if (!shown) return 'border-foreground/80 bg-card hover:-translate-y-0.5 hover:border-primary'
  if (index === shown.correct) return 'border-foreground bg-green-600 text-white'
  if (index === shown.choice) return 'border-foreground bg-destructive text-white line-through'
  return 'border-foreground/30 bg-card opacity-60'
}

function onKey(event: KeyboardEvent) {
  if (event.target instanceof HTMLInputElement) return
  const number = Number(event.key)
  if (!reveal.value && number >= 1 && number <= 4) void answer(number - 1)
  else if (reveal.value && (event.key === 'Enter' || event.key === ' ')) proceed()
  else return
  event.preventDefault()
}

onMounted(() => {
  void next()
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <section class="grid gap-4" data-quiz-play>
    <p v-if="error" class="m-0 text-sm text-destructive" role="alert">{{ error }}</p>
    <template v-if="question">
      <div class="flex items-center justify-between gap-2 text-sm font-bold text-muted-foreground">
        <span>{{ t('games.quiz.legQuestion', { leg: question.leg, number: question.slot + 1 }) }} · {{ question.category }}</span>
        <span class="tabular-nums" :class="{ 'text-destructive': !reveal && seconds <= 5 }" data-seconds>{{ reveal ? '' : `${seconds} s` }}</span>
      </div>
      <!-- The time left, running down. -->
      <div class="h-2 border border-foreground/60 bg-muted" aria-hidden="true">
        <div class="h-full bg-primary" :class="{ 'bg-destructive': !reveal && seconds <= 5 }" :style="{ width: `${(reveal ? 0 : fraction) * 100}%` }" />
      </div>
      <h2 class="m-0 min-h-16 text-xl font-black sm:text-2xl" data-question>{{ question.question }}</h2>
      <div class="grid gap-3 sm:grid-cols-2" role="group" :aria-label="t('games.quiz.answers')">
        <button
          v-for="(text, index) in question.answers"
          :key="index"
          type="button"
          class="relative min-h-16 border-2 p-3 text-left font-bold shadow-[3px_3px_0_var(--hard-shadow)] transition disabled:cursor-default"
          :class="answerClass(index)"
          :disabled="!!reveal || sending"
          :data-answer="index"
          @click="answer(index)"
        >
          {{ text }}
          <!-- Where the opponent answered the same question, their choice is marked. -->
          <span
            v-if="reveal?.opponent && reveal.opponent.choice === index"
            class="absolute -top-2.5 right-2 border border-foreground bg-foreground px-1.5 text-[11px] font-black text-background"
            data-opponent-choice
          >{{ opponent ?? t('games.quiz.opponent') }}</span>
        </button>
      </div>
      <div v-if="reveal" class="flex flex-wrap items-center gap-3" data-reveal>
        <strong :class="reveal.right ? 'text-green-700 dark:text-green-400' : 'text-destructive'">
          {{ reveal.right ? t('games.quiz.right') : reveal.choice == null ? t('games.quiz.timeUp') : t('games.quiz.wrong') }}
        </strong>
        <span v-if="reveal.opponent" class="text-sm text-muted-foreground">
          {{ reveal.opponent.right ? t('games.quiz.opponentRight', { name: opponent }) : reveal.opponent.choice == null ? t('games.quiz.opponentTimeUp', { name: opponent }) : t('games.quiz.opponentWrong', { name: opponent }) }}
        </span>
        <Button type="button" class="ml-auto" data-next @click="proceed">{{ reveal.duel.action === 'PLAY' ? t('games.quiz.nextQuestion') : t('games.quiz.toOverview') }}</Button>
      </div>
    </template>
  </section>
</template>
