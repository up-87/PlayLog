<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuth } from '../../composables/useAuth'
import type { Page } from '../stages'
import { json, type BankQuestion, type CategoryInfo, type QuestionStatus } from './quiz'

/**
 * Questions: everyone writes one with its right answer and three wrong ones; a player's waits for
 * the team, the team's is asked at once. The team sees them all with how often they were answered
 * right, the hardest first, takes or retires them and corrects them.
 */
const props = defineProps<{ languages: string[] }>()
const { t, locale } = useI18n()
const { apiFetch, isStaff } = useAuth()

const language = ref(props.languages.includes(locale.value) ? locale.value : props.languages[0] ?? locale.value)
const categories = ref<CategoryInfo[]>([])
const categoryId = ref('')
const question = ref('')
const correct = ref('')
const wrong = ref(['', '', ''])
const editing = ref<BankQuestion>()
const saved = ref('')
const error = ref('')

const ready = computed(() => categoryId.value && question.value.trim().length >= 5 && correct.value.trim() && wrong.value.every(answer => answer.trim()))

async function loadCategories() {
  try {
    categories.value = (await apiFetch<CategoryInfo[]>(`/api/quiz/categories?language=${language.value}`)).filter(category => category.active)
    if (!categories.value.some(category => category.id === categoryId.value)) categoryId.value = categories.value[0]?.id ?? ''
  } catch (cause) {
    error.value = (cause as Error).message || t('requestFailed')
  }
}

function clear() {
  question.value = ''
  correct.value = ''
  wrong.value = ['', '', '']
  editing.value = undefined
}

async function save() {
  if (!ready.value) return
  error.value = ''
  saved.value = ''
  const body = { categoryId: categoryId.value, question: question.value, correct: correct.value, wrong: wrong.value }
  try {
    if (editing.value) {
      replace(await apiFetch<BankQuestion>(`/api/admin/quiz/questions/${editing.value.id}`, { method: 'PUT', ...json(body) }))
      saved.value = t('games.quiz.questions.corrected')
    } else {
      const added = await apiFetch<BankQuestion>('/api/quiz/questions', { method: 'POST', ...json(body) })
      saved.value = t(added.status === 'ACTIVE' ? 'games.quiz.questions.added' : 'games.quiz.questions.suggested')
      if (isStaff.value) void loadReview()
    }
    clear()
  } catch (cause) {
    error.value = (cause as Error).message || t('requestFailed')
  }
}

// The team's view of the questions.
const filter = ref<QuestionStatus | ''>('PENDING')
const search = ref('')
const review = ref<BankQuestion[]>([])
const page = ref(1)
const pages = ref(0)

async function loadReview(more = false) {
  const next = more ? page.value + 1 : 1
  const query = new URLSearchParams({ language: language.value, page: String(next), size: '30' })
  if (filter.value) query.set('status', filter.value)
  if (search.value.trim()) query.set('query', search.value.trim())
  try {
    const result = await apiFetch<Page<BankQuestion>>(`/api/admin/quiz/questions?${query}`)
    review.value = more ? [...review.value, ...result.items] : result.items
    page.value = next
    pages.value = result.totalPages
  } catch (cause) {
    error.value = (cause as Error).message || t('requestFailed')
  }
}

const replace = (changed: BankQuestion) => { review.value = review.value.map(item => (item.id === changed.id ? changed : item)) }

async function setStatus(item: BankQuestion, status: QuestionStatus) {
  try {
    const changed = await apiFetch<BankQuestion>(`/api/admin/quiz/questions/${item.id}/status`, { method: 'PUT', ...json({ status }) })
    if (filter.value && filter.value !== status) review.value = review.value.filter(other => other.id !== item.id)
    else replace(changed)
  } catch (cause) {
    error.value = (cause as Error).message || t('requestFailed')
  }
}

function edit(item: BankQuestion) {
  editing.value = item
  categoryId.value = item.categoryId
  question.value = item.question
  correct.value = item.correct
  wrong.value = [...item.wrong]
  saved.value = ''
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

const rate = (item: BankQuestion) => (item.asked ? `${Math.round((item.answeredRight / item.asked) * 100)} %` : '–')

onMounted(() => {
  void loadCategories()
  if (isStaff.value) void loadReview()
})
watch(language, () => {
  void loadCategories()
  if (isStaff.value) void loadReview()
})
watch(filter, () => void loadReview())
</script>

<template>
  <section class="grid gap-8" data-quiz-questions>
    <form class="grid gap-3 border-2 border-foreground/80 bg-card p-4 shadow-[4px_4px_0_var(--hard-shadow)]" @submit.prevent="save">
      <h2 class="m-0 text-xl font-black">{{ editing ? t('games.quiz.questions.editTitle') : t('games.quiz.questions.addTitle') }}</h2>
      <p class="m-0 text-sm text-muted-foreground">{{ isStaff ? t('games.quiz.questions.addHintTeam') : t('games.quiz.questions.addHint') }}</p>
      <div class="grid gap-3 sm:grid-cols-[auto_1fr]">
        <label class="grid gap-1 text-sm font-bold">{{ t('games.quiz.language') }}
          <select v-model="language" class="h-10 border border-input bg-background px-2" :disabled="!!editing" data-question-language>
            <option v-for="code in languages" :key="code" :value="code">{{ code.toUpperCase() }}</option>
          </select>
        </label>
        <label class="grid gap-1 text-sm font-bold">{{ t('games.quiz.questions.category') }}
          <select v-model="categoryId" class="h-10 border border-input bg-background px-2" data-question-category>
            <option v-for="category in categories" :key="category.id" :value="category.id">{{ category.icon }} {{ category.name }}</option>
          </select>
        </label>
      </div>
      <label class="grid gap-1 text-sm font-bold">{{ t('games.quiz.questions.question') }}
        <Input v-model="question" maxlength="300" data-question-text />
      </label>
      <label class="grid gap-1 text-sm font-bold">{{ t('games.quiz.questions.correct') }}
        <Input v-model="correct" maxlength="120" class="border-green-600" data-question-correct />
      </label>
      <div class="grid gap-2 sm:grid-cols-3">
        <label v-for="index in 3" :key="index" class="grid gap-1 text-sm font-bold">{{ t('games.quiz.questions.wrong', { number: index }) }}
          <Input v-model="wrong[index - 1]" maxlength="120" :data-question-wrong="index" />
        </label>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <Button type="submit" :disabled="!ready" data-question-save>{{ editing ? t('games.quiz.questions.saveCorrection') : isStaff ? t('games.quiz.questions.add') : t('games.quiz.questions.suggest') }}</Button>
        <Button v-if="editing" type="button" variant="outline" @click="clear">{{ t('games.quiz.questions.cancelEdit') }}</Button>
        <span v-if="saved" class="text-sm font-bold" role="status">{{ saved }}</span>
      </div>
      <p v-if="error" class="m-0 text-sm text-destructive" role="alert">{{ error }}</p>
    </form>

    <section v-if="isStaff" class="grid gap-3" data-quiz-review>
      <h2 class="m-0 text-xl font-black">{{ t('games.quiz.questions.reviewTitle') }}</h2>
      <p class="m-0 text-sm text-muted-foreground">{{ t('games.quiz.questions.reviewHint') }}</p>
      <div class="flex flex-wrap gap-2">
        <div class="flex border border-border" role="group">
          <button
            v-for="status in ['PENDING', 'ACTIVE', 'RETIRED', ''] as const"
            :key="status"
            type="button"
            class="h-9 px-2.5 text-sm font-bold"
            :class="filter === status ? 'bg-primary text-primary-foreground' : 'bg-card hover:bg-muted'"
            :aria-pressed="filter === status"
            @click="filter = status"
          >{{ t(`games.quiz.questions.status.${status || 'ALL'}`) }}</button>
        </div>
        <form class="flex gap-2" @submit.prevent="loadReview()">
          <Input v-model="search" class="h-9 w-48" :placeholder="t('games.quiz.questions.search')" />
          <Button type="submit" variant="outline" class="h-9">{{ t('games.quiz.questions.find') }}</Button>
        </form>
      </div>
      <p v-if="!review.length" class="m-0 text-sm text-muted-foreground">{{ t('games.quiz.questions.none') }}</p>
      <ul class="m-0 grid list-none gap-2 p-0">
        <li v-for="item in review" :key="item.id" class="grid gap-1 border border-border bg-card p-3 text-sm" :data-review="item.status">
          <span class="text-xs text-muted-foreground">
            {{ item.category }} · {{ t(`games.quiz.questions.status.${item.status}`) }}
            <template v-if="item.author"> · {{ item.author }}</template>
            · {{ t('games.quiz.questions.stats', { asked: item.asked, rate: rate(item) }) }}
          </span>
          <strong>{{ item.question }}</strong>
          <span><span class="text-green-700 dark:text-green-400">✓ {{ item.correct }}</span> · <span class="text-muted-foreground">{{ item.wrong.join(' · ') }}</span></span>
          <span class="flex flex-wrap gap-2 pt-1">
            <Button v-if="item.status !== 'ACTIVE'" type="button" size="sm" @click="setStatus(item, 'ACTIVE')">{{ item.status === 'PENDING' ? t('games.quiz.questions.accept') : t('games.quiz.questions.restore') }}</Button>
            <Button v-if="item.status !== 'RETIRED'" type="button" size="sm" variant="outline" @click="setStatus(item, 'RETIRED')">{{ item.status === 'PENDING' ? t('games.quiz.questions.reject') : t('games.quiz.questions.retire') }}</Button>
            <Button type="button" size="sm" variant="ghost" @click="edit(item)">{{ t('games.quiz.questions.edit') }}</Button>
          </span>
        </li>
      </ul>
      <Button v-if="page < pages" type="button" variant="outline" class="justify-self-start" @click="loadReview(true)">{{ t('games.quiz.more') }}</Button>
    </section>
  </section>
</template>
