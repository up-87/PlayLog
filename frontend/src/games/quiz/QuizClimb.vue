<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { useAuth } from '../../composables/useAuth'
import QuizCard from './QuizCard.vue'
import { json, type Climb, type ClimbBest, type ClimbReveal } from './quiz'

/**
 * The climb: Quiz Fight alone. Before each question one of two categories is picked; each right
 * answer leads to a harder question, the first wrong one ends the run.
 */
const props = defineProps<{ languages: string[] }>()
const { t, locale } = useI18n()
const { apiFetch } = useAuth()

const language = ref(props.languages.includes(locale.value) ? locale.value : props.languages[0] ?? locale.value)
const run = ref<Climb>()
const reveal = ref<ClimbReveal>()
const best = ref<ClimbBest>()
const busy = ref(false)
const error = ref('')

/** Shown while the run goes on, or once it ended until another starts. */
const showing = computed(() => reveal.value?.run ?? run.value)
const newBest = computed(() => !!showing.value?.over && showing.value.score > showing.value.best)
/** How steep it is now: the higher, the fewer get it right. */
const height = computed(() => Math.min(14, showing.value?.score ?? 0))

async function request<T>(action: () => Promise<T>): Promise<T | undefined> {
  busy.value = true
  error.value = ''
  try {
    return await action()
  } catch (cause) {
    error.value = (cause as Error).message || t('requestFailed')
    return undefined
  } finally {
    busy.value = false
  }
}

async function loadBest() {
  best.value = await request(() => apiFetch<ClimbBest>(`/api/quiz/climb/best?language=${language.value}&limit=10`))
}

async function start() {
  const started = await request(() => apiFetch<Climb>('/api/quiz/climb', { method: 'POST', ...json({ language: language.value }) }))
  if (started) {
    run.value = started
    reveal.value = undefined
  }
}

async function choose(categoryId: string) {
  if (!run.value) return
  const id = run.value.id
  const shown = await request(() => apiFetch<Climb>(`/api/quiz/climb/${id}/category`, { method: 'POST', ...json({ categoryId }) }))
  if (shown) {
    run.value = shown
    reveal.value = undefined
  }
}

async function answer(choice: number | null) {
  const current = run.value
  if (!current?.question) return
  const result = await request(() => apiFetch<ClimbReveal>(`/api/quiz/climb/${current.id}/answer`, { method: 'POST', ...json({ step: current.question!.slot, choice }) }))
  if (result) {
    reveal.value = result
    if (result.run.over) void loadBest()
  }
}

/** After a right answer: on to the next two categories. */
function proceed() {
  if (!reveal.value || reveal.value.run.over) return
  run.value = reveal.value.run
  reveal.value = undefined
}

function leave() {
  run.value = undefined
  reveal.value = undefined
}

onMounted(async () => {
  const current = await request(() => apiFetch<Climb | undefined>('/api/quiz/climb/current'))
  if (current?.id) {
    run.value = current
    language.value = current.language
  }
  void loadBest()
})
watch(language, () => { if (!run.value) void loadBest() })
</script>

<template>
  <section class="grid gap-5" data-quiz-climb>
    <p v-if="error" class="m-0 text-sm text-destructive" role="alert">{{ error }}</p>

    <!-- Before a run: what it is, and the best so far. -->
    <template v-if="!run">
      <div class="grid gap-3 border-2 border-foreground bg-card p-4 shadow-[4px_4px_0_var(--hard-shadow)]">
        <h2 class="m-0 text-xl font-black">🧗 {{ t('games.quiz.climb.title') }}</h2>
        <p class="m-0 text-sm text-muted-foreground">{{ t('games.quiz.climb.intro') }}</p>
        <label v-if="languages.length > 1" class="flex items-center gap-2 text-sm font-bold">{{ t('games.quiz.language') }}
          <select v-model="language" class="h-9 border border-input bg-background px-2" data-climb-language>
            <option v-for="code in languages" :key="code" :value="code">{{ code.toUpperCase() }}</option>
          </select>
        </label>
        <Button type="button" size="lg" class="justify-self-start" :disabled="busy || !languages.length" data-climb-start @click="start">{{ t('games.quiz.climb.start') }}</Button>
      </div>
    </template>

    <template v-else-if="showing">
      <!-- How high the run got: a bar per right answer. -->
      <div class="flex items-end justify-between gap-3">
        <div class="flex h-14 items-end gap-0.5" aria-hidden="true">
          <span v-for="index in 15" :key="index" class="w-2.5" :class="index <= height ? 'bg-primary border border-foreground' : 'bg-muted'" :style="{ height: `${(index / 15) * 100}%` }" />
        </div>
        <div class="text-right">
          <div class="text-4xl font-black tabular-nums" data-climb-score>{{ showing.score }}</div>
          <div class="text-xs text-muted-foreground">{{ t('games.quiz.climb.best', { best: Math.max(showing.best, showing.over ? showing.score : 0) }) }}</div>
        </div>
      </div>

      <QuizCard
        v-if="run.question"
        :question="run.question"
        :revealed="reveal"
        :busy="busy"
        :label="t('games.quiz.climb.step', { number: run.question.slot + 1 })"
        @answer="answer"
      >
        <div v-if="reveal && !reveal.run.over" class="flex flex-wrap items-center gap-3" data-reveal>
          <strong class="text-green-700 dark:text-green-400">{{ t('games.quiz.right') }}</strong>
          <span class="text-sm text-muted-foreground">{{ t('games.quiz.climb.harder') }}</span>
          <Button type="button" class="ml-auto" data-next @click="proceed">{{ t('games.quiz.climb.onwards') }}</Button>
        </div>
      </QuizCard>

      <div v-else-if="!showing.over" class="grid gap-3" data-climb-choose>
        <h2 class="m-0 text-xl font-black">{{ t('games.quiz.climb.choose') }}</h2>
        <div class="grid gap-3 sm:grid-cols-2">
          <button
            v-for="category in run.offered"
            :key="category.id"
            type="button"
            class="flex items-center gap-3 border-2 border-foreground/80 bg-card p-4 text-left text-lg font-black shadow-[4px_4px_0_var(--hard-shadow)] transition hover:-translate-y-0.5 hover:border-primary disabled:opacity-50"
            :disabled="busy"
            :data-category="category.id"
            @click="choose(category.id)"
          ><span class="text-3xl" aria-hidden="true">{{ category.icon }}</span>{{ category.name }}</button>
        </div>
      </div>

      <div v-if="showing.over" class="flex flex-wrap items-center gap-3 border-2 border-foreground p-4" :class="newBest ? 'bg-primary text-primary-foreground' : 'bg-card'" data-climb-over>
        <strong class="text-xl font-black">
          {{ showing.exhausted ? t('games.quiz.climb.exhausted') : reveal?.choice == null && reveal ? t('games.quiz.timeUp') : t('games.quiz.climb.fell') }}
        </strong>
        <span>{{ t('games.quiz.climb.result', { score: showing.score }, showing.score) }}</span>
        <strong v-if="newBest">{{ t('games.quiz.climb.newBest') }}</strong>
        <span class="ml-auto flex gap-2">
          <Button type="button" :disabled="busy" data-climb-again @click="start">{{ t('games.quiz.climb.again') }}</Button>
          <Button type="button" variant="outline" @click="leave">{{ t('games.quiz.climb.leave') }}</Button>
        </span>
      </div>
    </template>

    <section v-if="best && (!run || showing?.over)" class="grid gap-2" data-climb-best>
      <h3 class="m-0 text-lg font-black">{{ t('games.quiz.climb.bestTitle') }} <span class="text-sm text-muted-foreground">{{ best.language.toUpperCase() }}</span></h3>
      <p v-if="!best.top.length" class="m-0 text-sm text-muted-foreground">{{ t('games.quiz.climb.noBest') }}</p>
      <ol class="m-0 grid list-none gap-1 p-0">
        <li
          v-for="entry in best.top"
          :key="entry.username"
          class="grid grid-cols-[3rem_1fr_auto] items-center gap-2 border px-3 py-2"
          :class="entry.mine ? 'border-foreground bg-primary/20 font-bold' : 'border-border bg-card'"
        >
          <span class="font-black tabular-nums">{{ entry.rank }}.</span>
          <span class="truncate">{{ entry.username }}</span>
          <span class="tabular-nums">{{ entry.score }}</span>
        </li>
      </ol>
      <p v-if="best.mine && !best.top.some(entry => entry.mine)" class="m-0 text-sm font-bold">{{ t('games.quiz.climb.yourPlace', { rank: best.mine.rank, score: best.mine.score }) }}</p>
    </section>
  </section>
</template>
