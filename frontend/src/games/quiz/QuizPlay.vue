<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { useAuth } from '../../composables/useAuth'
import QuizCard from './QuizCard.vue'
import { json, type Duel, type Question, type Reveal } from './quiz'

/**
 * The questions of a duel's round, one by one: then the right answer, and the opponent's where
 * they answered already. Coming back to a question shows the time it has left.
 */
const props = defineProps<{ duelId: string; opponent?: string | null }>()
const emit = defineEmits<{ done: [duel: Duel] }>()
const { t } = useI18n()
const { apiFetch } = useAuth()

const question = ref<Question>()
const reveal = ref<Reveal>()
const sending = ref(false)
const error = ref('')

const revealed = computed(() => reveal.value && { choice: reveal.value.choice, correct: reveal.value.correct, opponentChoice: reveal.value.opponent?.choice })

async function next() {
  error.value = ''
  reveal.value = undefined
  try {
    question.value = await apiFetch<Question>(`/api/quiz/duels/${props.duelId}/question`, { method: 'POST' })
  } catch (cause) {
    error.value = (cause as Error).message || t('requestFailed')
  }
}

async function answer(choice: number | null) {
  const current = question.value
  if (!current) return
  sending.value = true
  error.value = ''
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

function onKey(event: KeyboardEvent) {
  if (!reveal.value || (event.key !== 'Enter' && event.key !== ' ')) return
  event.preventDefault()
  proceed()
}

onMounted(() => {
  void next()
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <section class="grid gap-4" data-quiz-play>
    <p v-if="error" class="m-0 text-sm text-destructive" role="alert">{{ error }}</p>
    <QuizCard
      v-if="question"
      :question="question"
      :revealed="revealed"
      :opponent="opponent"
      :busy="sending"
      :label="t('games.quiz.legQuestion', { leg: question.leg, number: question.slot + 1 })"
      @answer="answer"
    >
      <div v-if="reveal" class="flex flex-wrap items-center gap-3" data-reveal>
        <strong :class="reveal.right ? 'text-green-700 dark:text-green-400' : 'text-destructive'">
          {{ reveal.right ? t('games.quiz.right') : reveal.choice == null ? t('games.quiz.timeUp') : t('games.quiz.wrong') }}
        </strong>
        <span v-if="reveal.opponent" class="text-sm text-muted-foreground">
          {{ reveal.opponent.right ? t('games.quiz.opponentRight', { name: opponent }) : reveal.opponent.choice == null ? t('games.quiz.opponentTimeUp', { name: opponent }) : t('games.quiz.opponentWrong', { name: opponent }) }}
        </span>
        <Button type="button" class="ml-auto" data-next @click="proceed">{{ reveal.duel.action === 'PLAY' ? t('games.quiz.nextQuestion') : t('games.quiz.toOverview') }}</Button>
      </div>
    </QuizCard>
  </section>
</template>
