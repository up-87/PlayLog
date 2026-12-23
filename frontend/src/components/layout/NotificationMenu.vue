<script setup lang="ts">
import GameIcon from '@/games/GameIcon.vue'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import TrashIcon from '../ui/icons/TrashIcon.vue'
import { useAuth } from '../../composables/useAuth'
import { vTooltip } from '../../directives/tooltip'
import { formatDate } from '../../lib/dateFormat'
import { HttpError } from '../../lib/httpResponse'

type Notification = {
  id: string
  type: 'TERMS_WITHDRAWN' | 'QUIZ_TURN' | 'QUIZ_RESULT' | 'MATCH_TURN' | 'MATCH_RESULT'
  /** What it is about: the date of a withdrawn version of the terms; for a duel `<id> <opponent>`, or `<id> <outcome> <opponent>` once it ended; for a game by correspondence the game's id after the outcome. */
  subject?: string
  read: boolean
  createdAt: string
}

const { t, locale } = useI18n()
const { apiFetch } = useAuth()
const menu = ref<HTMLDetailsElement | null>(null)
const notifications = ref<Notification[]>([])
const error = ref('')
const unreadCount = computed(() => notifications.value.filter(item => !item.read).length)
const dismissing = ref(false)
let refreshTimer: number | undefined

async function load() {
  try {
    notifications.value = await apiFetch<Notification[]>('/api/notifications')
    error.value = ''
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : t('requestFailed')
  }
}

async function opened(event: Event) {
  if (!(event.target as HTMLDetailsElement).open) return
  await load()
  if (unreadCount.value) {
    try {
      await apiFetch('/api/notifications/read', { method: 'POST' })
      notifications.value = notifications.value.map(item => ({ ...item, read: true }))
    } catch {
      // They stay unread, e.g. while the terms wait to be accepted, and are marked the next time.
    }
  }
}

async function dismissAll() {
  dismissing.value = true
  error.value = ''
  try {
    await apiFetch('/api/notifications', { method: 'DELETE' })
    notifications.value = []
  } catch (cause) {
    // Turned away until the terms are accepted, the dialog for them says so; they stay until then.
    if (cause instanceof HttpError && (cause.data as { code?: string } | undefined)?.code === 'TERMS_NOT_ACCEPTED') return
    error.value = cause instanceof Error ? cause.message : t('requestFailed')
  } finally {
    dismissing.value = false
  }
}

/** A duel's notification, taken apart: the duel, how it ended where it did, and the opponent. */
function duelOf(notification: Notification) {
  const [id = '', ...rest] = (notification.subject ?? '').split(' ')
  const outcome = notification.type === 'QUIZ_RESULT' ? rest.shift() ?? '' : ''
  return { id, outcome, name: rest.join(' ') }
}

/** A game by correspondence's notification: its id, and what to say of it. */
function matchOf(notification: Notification) {
  const [id = '', ...rest] = (notification.subject ?? '').split(' ')
  const outcome = notification.type === 'MATCH_RESULT' ? rest.shift() : ''
  rest.shift()
  const name = rest.join(' ')
  return { id, text: outcome ? t(`matchResultNotification.${outcome}`, { name }) : t('matchTurnNotification', { name }) }
}

function closeOnOutsideClick(event: PointerEvent) {
  if (menu.value?.open && !menu.value.contains(event.target as Node)) menu.value.removeAttribute('open')
}

onMounted(() => {
  load()
  refreshTimer = window.setInterval(load, 60_000)
  document.addEventListener('pointerdown', closeOnOutsideClick)
})
onBeforeUnmount(() => {
  window.clearInterval(refreshTimer)
  document.removeEventListener('pointerdown', closeOnOutsideClick)
})
</script>

<template>
  <details ref="menu" class="group relative" @toggle="opened">
    <summary
      class="relative grid size-10.5 cursor-pointer list-none place-items-center rounded-none border border-border bg-card/85 text-foreground shadow-sm transition hover:border-primary group-open:border-primary [&::-webkit-details-marker]:hidden"
      :aria-label="t('notifications')"
      v-tooltip="t('notifications')"
    >
      <svg class="size-5 fill-none stroke-current stroke-2" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Z"/><path d="M10 21h4"/></svg>
      <span v-if="unreadCount" class="absolute -top-1 -right-1 grid min-h-5 min-w-5 place-items-center rounded-none bg-primary px-1 text-[10px] font-black text-primary-foreground" data-notification-count>{{ unreadCount > 9 ? '9+' : unreadCount }}</span>
    </summary>
    <!-- On phones the bell is not at the edge, so the panel spans the screen below the header; the bar at the bottom stays clear. -->
    <div class="fixed inset-x-4 top-17 z-30 max-h-[calc(100dvh-10rem)] overflow-y-auto rounded-xl border border-border bg-card/98 p-3 shadow-xl backdrop-blur-xl sm:absolute sm:inset-x-auto sm:top-13 sm:right-0 sm:max-h-[calc(100dvh-5rem-var(--mobile-navigation-height))] sm:w-[22rem]">
      <div class="flex items-center justify-between gap-2">
        <h2 class="m-0 px-1 text-base font-black">{{ t('notifications') }}</h2>
        <Button
          v-if="notifications.length"
          type="button"
          variant="ghost"
          size="icon"
          class="size-8 text-muted-foreground hover:text-destructive [&_svg]:size-4.5"
          :disabled="dismissing"
          :aria-label="t('dismissNotifications')"
          v-tooltip="t('dismissNotifications')"
          data-dismiss-notifications
          @click="dismissAll"
        ><TrashIcon /></Button>
      </div>
      <p v-if="error" class="mt-2 rounded-lg bg-red-50 p-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300" role="alert">{{ error }}</p>
      <p v-if="notifications.length === 0" class="mb-1 px-1 text-sm text-muted-foreground">{{ t('noNotifications') }}</p>
      <article v-for="notification in notifications" :key="notification.id" class="mt-2 rounded-xl bg-muted p-3">
        <a v-if="notification.type === 'TERMS_WITHDRAWN'" href="/nutzungsbedingungen" class="block text-sm hover:underline" data-terms-withdrawn @click="menu?.removeAttribute('open')">{{ t('termsWithdrawnNotification', { date: formatDate(notification.subject ?? '', 'DAY', locale) }) }}</a>
        <a v-else-if="notification.type === 'QUIZ_TURN'" :href="`/quiz/${duelOf(notification).id}`" class="block text-sm font-bold hover:underline" data-quiz-turn @click="menu?.removeAttribute('open')"><GameIcon name="swords" /> {{ t('quizTurnNotification', { name: duelOf(notification).name }) }}</a>
        <a v-else-if="notification.type.startsWith('MATCH')" :href="`/match/${matchOf(notification).id}`" class="block text-sm hover:underline" :class="{ 'font-bold': notification.type === 'MATCH_TURN' }" data-match @click="menu?.removeAttribute('open')">{{ matchOf(notification).text }}</a>
        <a v-else-if="notification.type === 'QUIZ_RESULT'" :href="`/quiz/${duelOf(notification).id}`" class="block text-sm hover:underline" data-quiz-result @click="menu?.removeAttribute('open')"><GameIcon name="swords" /> {{ t(`quizResultNotification.${duelOf(notification).outcome}`, { name: duelOf(notification).name }) }}</a>
      </article>
    </div>
  </details>
</template>
