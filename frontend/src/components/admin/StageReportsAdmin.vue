<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuth } from '../../composables/useAuth'
import { formatDate } from '../../lib/dateFormat'
import { json, type Page, type Stage } from '../../games/stages'

type Report = { id: string; stage: Stage; reporter?: string; note: string; status: 'OPEN' | 'RESOLVED' | 'DISMISSED'; handledBy?: string; handledAt?: string; createdAt: string }

/**
 * Reports of the stages built in the games' editors: open ones first. A report is dismissed, or
 * resolved, with the stage taken away where it should not be there.
 */
const { t, locale } = useI18n()
const { apiFetch } = useAuth()
const reports = ref<Report[]>([])
const status = ref<'OPEN' | ''>('OPEN')
const error = ref('')

async function load() {
  error.value = ''
  try {
    reports.value = (await apiFetch<Page<Report>>(`/api/admin/stage-reports?size=100${status.value ? `&status=${status.value}` : ''}`)).items
  } catch (cause) {
    error.value = (cause as Error).message
  }
}

async function handle(report: Report, outcome: 'RESOLVED' | 'DISMISSED', remove = false) {
  error.value = ''
  try {
    await apiFetch(`/api/admin/stage-reports/${report.id}`, { method: 'POST', ...json({ status: outcome, remove }) })
    await load()
  } catch (cause) {
    error.value = (cause as Error).message
  }
}

onMounted(load)
</script>

<template>
  <section class="grid gap-4" data-stage-reports>
    <div class="flex flex-wrap items-center gap-3">
      <p class="m-0 mr-auto text-sm text-muted-foreground">{{ t('stageReports.intro') }}</p>
      <select v-model="status" class="h-10 border-2 bg-background px-3 text-sm" @change="load">
        <option value="OPEN">{{ t('stageReports.open') }}</option>
        <option value="">{{ t('stageReports.all') }}</option>
      </select>
    </div>
    <p v-if="error" class="m-0 text-sm text-destructive" role="alert">{{ error }}</p>
    <p v-if="!reports.length && !error" class="m-0 text-sm" data-no-reports>{{ t('stageReports.none') }}</p>
    <article v-for="report in reports" :key="report.id" class="grid gap-2 border-2 border-foreground/70 bg-card p-3 shadow-[4px_4px_0_var(--hard-shadow)]" :data-stage-report="report.id">
      <div class="flex flex-wrap items-baseline gap-2">
        <strong>{{ t(`games.${report.stage.game}.name`) }} · {{ report.stage.title }}</strong>
        <code class="font-mono text-xs">{{ report.stage.code }}</code>
        <a :href="`/play/${report.stage.game}?seed=${report.stage.code}`" class="text-sm font-bold underline" target="_blank" rel="noopener">{{ t('stageReports.try') }}</a>
        <span class="ml-auto text-xs text-muted-foreground">{{ formatDate(report.createdAt.slice(0, 10), 'DAY', locale) }}</span>
      </div>
      <p class="m-0 text-sm">{{ t('stageReports.by', { author: report.stage.author ?? '—', reporter: report.reporter ?? '—' }) }}</p>
      <blockquote class="m-0 border-l-4 border-primary pl-3 text-sm">{{ report.note }}</blockquote>
      <div v-if="report.status === 'OPEN'" class="flex flex-wrap gap-2">
        <button type="button" class="h-8 border-2 border-destructive bg-destructive px-3 text-sm font-bold text-white" data-resolve-remove @click="handle(report, 'RESOLVED', true)">{{ t('stageReports.remove') }}</button>
        <button type="button" class="h-8 border-2 border-foreground/70 px-3 text-sm font-bold" data-resolve @click="handle(report, 'RESOLVED')">{{ t('stageReports.resolve') }}</button>
        <button type="button" class="h-8 border-2 border-foreground/70 px-3 text-sm font-bold" data-dismiss @click="handle(report, 'DISMISSED')">{{ t('stageReports.dismiss') }}</button>
      </div>
      <p v-else class="m-0 text-xs text-muted-foreground">{{ t(`stageReports.status.${report.status}`) }} · {{ report.handledBy ?? '—' }}</p>
    </article>
  </section>
</template>
