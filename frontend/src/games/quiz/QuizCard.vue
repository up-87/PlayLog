<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Question } from './quiz'

/**
 * A question against the clock: four answers, keys 1–4 where there is a keyboard. Once [revealed],
 * the right answer shows, a wrong choice is struck through, and where an opponent answered, their
 * choice is marked. The time left is the server's; running out answers with nothing.
 */
const props = defineProps<{
  question: Question
  /** What came of the answer, once it is known. */
  revealed?: { choice?: number | null; correct: number; opponentChoice?: number | null } | null
  opponent?: string | null
  /** What the heading names besides the category, e.g. the round and question. */
  label: string
  busy?: boolean
}>()
const emit = defineEmits<{ answer: [choice: number | null] }>()
const { t } = useI18n()

const remaining = ref(props.question.remainingMillis)
let deadline = 0
let frame = 0
let sent = false
/** The answer tapped, shown at once while the server is asked. */
const picked = ref<number | null>(null)
/** Below the answers, what follows them: brought into view once they are revealed. */
const after = ref<HTMLElement | null>(null)

const fraction = computed(() => Math.max(0, remaining.value) / (props.question.seconds * 1000))
const seconds = computed(() => Math.ceil(Math.max(0, remaining.value) / 1000))
const hurry = computed(() => !props.revealed && seconds.value <= 5)

function start() {
  sent = false
  picked.value = null
  deadline = performance.now() + props.question.remainingMillis
  tick()
}

function tick() {
  cancelAnimationFrame(frame)
  if (props.revealed) return
  remaining.value = deadline - performance.now()
  if (remaining.value <= 0) choose(null)
  else frame = requestAnimationFrame(tick)
}

function choose(choice: number | null) {
  if (sent || props.revealed || props.busy) return
  sent = true
  picked.value = choice
  cancelAnimationFrame(frame)
  emit('answer', choice)
}

function answerClass(index: number) {
  const shown = props.revealed
  if (!shown && picked.value === index) return 'border-foreground bg-primary text-primary-foreground'
  if (!shown && picked.value !== null) return 'border-foreground/40 bg-card opacity-70'
  if (!shown) return 'border-foreground/80 bg-card hover:-translate-y-0.5 hover:border-primary'
  if (index === shown.correct) return 'qz-pop border-foreground bg-green-600 text-white'
  if (index === shown.choice) return 'qz-shake border-foreground bg-destructive text-white line-through'
  return 'border-foreground/30 bg-card opacity-60'
}

function onKey(event: KeyboardEvent) {
  if (event.target instanceof HTMLInputElement || props.revealed) return
  const number = Number(event.key)
  if (number < 1 || number > 4) return
  event.preventDefault()
  choose(number - 1)
}

watch(() => props.question, start)
// A failed answer lets the player try again.
watch(() => props.busy, (busy, was) => { if (was && !busy && !props.revealed) { sent = false; picked.value = null; tick() } })
watch(() => props.revealed, async shown => {
  if (!shown) return
  cancelAnimationFrame(frame)
  // On a small screen the button to go on may be below the fold.
  await nextTick()
  after.value?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
})
onMounted(() => {
  start()
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <div class="grid gap-3 sm:gap-4" data-quiz-card>
    <div class="flex items-center justify-between gap-2 text-sm font-bold text-muted-foreground">
      <span>{{ label }} · {{ question.category }}</span>
      <span class="tabular-nums" :class="{ 'text-destructive': hurry }" data-seconds>{{ revealed ? '' : `${seconds} s` }}</span>
    </div>
    <!-- The time left, running down. -->
    <div class="h-2 border border-foreground/60 bg-muted" aria-hidden="true">
      <div class="h-full" :class="hurry ? 'bg-destructive' : 'bg-primary'" :style="{ width: `${(revealed ? 0 : fraction) * 100}%` }" />
    </div>
    <h2 class="m-0 text-lg leading-snug font-black sm:min-h-16 sm:text-2xl" data-question>{{ question.question }}</h2>
    <div class="grid grid-cols-2 gap-2 sm:gap-3" role="group" :aria-label="t('games.quiz.answers')">
      <button
        v-for="(text, index) in question.answers"
        :key="index"
        type="button"
        class="relative min-h-14 border-2 p-2 text-left text-sm leading-tight font-bold break-words shadow-[3px_3px_0_var(--hard-shadow)] transition disabled:cursor-default sm:min-h-16 sm:p-3 sm:text-base"
        :class="answerClass(index)"
        :disabled="!!revealed || busy"
        :data-answer="index"
        @click="choose(index)"
      >
        {{ text }}
        <span
          v-if="revealed && revealed.opponentChoice === index"
          class="absolute -top-2.5 right-2 border border-foreground bg-foreground px-1.5 text-[11px] font-black text-background"
          data-opponent-choice
        >{{ opponent ?? t('games.quiz.opponent') }}</span>
      </button>
    </div>
    <div ref="after" class="scroll-mb-[calc(var(--mobile-navigation-height,0px)+1rem)]"><slot /></div>
  </div>
</template>

<style scoped>
/* The reveal, briefly: the right answer swells a little, a wrong choice shakes. */
.qz-pop { animation: qz-pop 0.28s ease-out; }
.qz-shake { animation: qz-shake 0.3s ease-in-out; }
@keyframes qz-pop { 50% { transform: scale(1.04); } }
@keyframes qz-shake { 25% { transform: translateX(-3px); } 75% { transform: translateX(3px); } }
@media (prefers-reduced-motion: reduce) {
  .qz-pop, .qz-shake { animation: none; }
}
</style>
