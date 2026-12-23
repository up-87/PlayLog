<script setup lang="ts">
import UiIcon from '../components/common/UiIcon.vue'
import { vTooltip } from '@/directives/tooltip'
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuth } from '../composables/useAuth'
import { json, STAGE_LISTS, type Page, type Stage, type StageList } from './stages'

/**
 * The stages others built for [game]: the team's picks, the best rated, the newest, and one's own.
 * Each plays at a tap, takes a thumb up or down, and can be reported; its author or the team can
 * take it away, and the team picks the curated ones.
 */
const props = defineProps<{ game: string }>()
const emit = defineEmits<{ play: [code: string] }>()
const { t } = useI18n()
const { apiFetch, isStaff } = useAuth()

const list = ref<StageList>('CURATED')
const stages = ref<Stage[]>([])
const page = ref(1)
const pages = ref(0)
const loading = ref(false)
const error = ref('')
const reporting = ref<string>()
const note = ref('')
const reported = ref<string>()

async function load(chosen: StageList = list.value, more = false) {
  list.value = chosen
  loading.value = true
  error.value = ''
  try {
    const next = more ? page.value + 1 : 1
    const result = await apiFetch<Page<Stage>>(`/api/games/${props.game}/stages?list=${chosen}&page=${next}&size=20`)
    stages.value = more ? [...stages.value, ...result.items] : result.items
    page.value = next
    pages.value = result.totalPages
  } catch (cause) {
    error.value = (cause as Error).message || t('games.stages.failed')
  } finally {
    loading.value = false
  }
}

async function run(action: () => Promise<void>) {
  error.value = ''
  try {
    await action()
  } catch (cause) {
    error.value = (cause as Error).message || t('games.stages.failed')
  }
}

const replace = (stage: Stage) => { stages.value = stages.value.map((other) => other.id === stage.id ? stage : other) }

function vote(stage: Stage, vote: 'UP' | 'DOWN') {
  return run(async () => replace(await apiFetch<Stage>(`/api/games/stages/${stage.id}/vote`, { method: 'PUT', ...json({ vote: stage.vote === vote ? null : vote }) })))
}

function curate(stage: Stage) {
  return run(async () => {
    const changed = await apiFetch<Stage>(`/api/admin/stages/${stage.id}/curated`, { method: 'PUT', ...json({ curated: !stage.curated }) })
    if (list.value === 'CURATED' && !changed.curated) stages.value = stages.value.filter((other) => other.id !== stage.id)
    else replace(changed)
  })
}

function remove(stage: Stage) {
  if (!window.confirm(t('games.stages.removeConfirm', { title: stage.title }))) return
  return run(async () => {
    await apiFetch(`/api/games/stages/${stage.id}`, { method: 'DELETE' })
    stages.value = stages.value.filter((other) => other.id !== stage.id)
  })
}

function report(stage: Stage) {
  const text = note.value.trim()
  if (!text) return
  return run(async () => {
    await apiFetch(`/api/games/stages/${stage.id}/reports`, { method: 'POST', ...json({ note: text }) })
    reporting.value = undefined
    note.value = ''
    reported.value = stage.id
  })
}

onMounted(() => { void load() })
</script>

<template>
  <div class="grid gap-3" data-stages>
    <div class="flex flex-wrap border-2 border-foreground/70" role="tablist" :aria-label="t('games.stages.title')">
      <button
        v-for="option in STAGE_LISTS"
        :key="option"
        type="button"
        role="tab"
        class="h-8 flex-1 px-2 text-sm font-bold"
        :class="option === list ? 'bg-primary text-primary-foreground' : 'bg-card hover:bg-muted'"
        :aria-selected="option === list"
        :data-stage-list="option"
        @click="load(option)"
      >{{ t(`games.stages.lists.${option}`) }}</button>
    </div>
    <p v-if="error" class="m-0 text-sm text-destructive" role="alert">{{ error }}</p>
    <p v-if="!loading && !stages.length && !error" class="m-0 text-sm text-muted-foreground" data-stages-empty>{{ t(`games.stages.empty.${list}`) }}</p>
    <ul class="m-0 grid list-none gap-2 p-0">
      <li v-for="stage in stages" :key="stage.id" class="grid gap-2 border-2 border-foreground/60 bg-background p-2" :data-stage="stage.code">
        <div class="flex items-start gap-2">
          <div class="mr-auto min-w-0">
            <strong class="block truncate">{{ stage.curated ? '★ ' : '' }}{{ stage.title }}</strong>
            <span class="text-xs text-muted-foreground">{{ stage.author ?? t('games.stages.formerAccount') }} · <code class="font-mono">{{ stage.code }}</code></span>
          </div>
          <button type="button" class="h-8 shrink-0 border-2 border-foreground/80 bg-primary px-3 text-sm font-bold text-primary-foreground" data-play-stage @click="emit('play', stage.code)">▶ {{ t('games.editor.play') }}</button>
        </div>
        <div class="flex flex-wrap items-center gap-1 text-sm">
          <button
            type="button"
            class="h-7 border-2 px-2 font-bold disabled:opacity-50"
            :class="stage.vote === 'UP' ? 'border-primary bg-primary text-primary-foreground' : 'border-foreground/40'"
            :disabled="stage.mine"
            :aria-pressed="stage.vote === 'UP'"
            v-tooltip="t('games.stages.up', { count: stage.up })" :aria-label="t('games.stages.up', { count: stage.up })"
            data-vote="UP"
            @click="vote(stage, 'UP')"
          ><UiIcon name="thumbUp" /> {{ stage.up }}</button>
          <button
            type="button"
            class="h-7 border-2 px-2 font-bold disabled:opacity-50"
            :class="stage.vote === 'DOWN' ? 'border-destructive bg-destructive text-white' : 'border-foreground/40'"
            :disabled="stage.mine"
            :aria-pressed="stage.vote === 'DOWN'"
            v-tooltip="t('games.stages.down', { count: stage.down })" :aria-label="t('games.stages.down', { count: stage.down })"
            data-vote="DOWN"
            @click="vote(stage, 'DOWN')"
          ><UiIcon name="thumbDown" /> {{ stage.down }}</button>
          <span class="mr-auto" />
          <button v-if="isStaff" type="button" class="h-7 border-2 border-foreground/40 px-2 text-xs font-bold" :aria-pressed="stage.curated" data-curate @click="curate(stage)">{{ stage.curated ? t('games.stages.uncurate') : t('games.stages.curate') }}</button>
          <button v-if="!stage.mine && reported !== stage.id" type="button" class="h-7 border-2 border-foreground/40 px-2 text-xs font-bold" data-report @click="reporting = reporting === stage.id ? undefined : stage.id">⚑ {{ t('games.stages.report') }}</button>
          <span v-if="reported === stage.id" class="text-xs text-muted-foreground" data-reported>{{ t('games.stages.reported') }}</span>
          <button v-if="stage.mine || isStaff" type="button" class="h-7 border-2 border-destructive/60 px-2 text-xs font-bold text-destructive" data-remove-stage @click="remove(stage)">{{ t('games.stages.remove') }}</button>
        </div>
        <form v-if="reporting === stage.id" class="grid gap-2" data-report-form @submit.prevent="report(stage)">
          <label class="grid gap-1 text-xs font-bold">{{ t('games.stages.reportNote') }}
            <textarea v-model="note" class="min-h-16 border-2 border-input bg-card p-2 text-sm font-normal" maxlength="500" required />
          </label>
          <div class="flex gap-2">
            <button type="submit" class="h-8 border-2 border-foreground/80 bg-primary px-3 text-sm font-bold text-primary-foreground" :disabled="!note.trim()">{{ t('games.stages.sendReport') }}</button>
            <button type="button" class="h-8 border-2 border-foreground/50 px-3 text-sm font-bold" @click="reporting = undefined">{{ t('games.stages.cancel') }}</button>
          </div>
        </form>
      </li>
    </ul>
    <button v-if="page < pages" type="button" class="h-8 border-2 border-foreground/60 text-sm font-bold" :disabled="loading" @click="load(list, true)">{{ t('games.stages.more') }}</button>
  </div>
</template>
