<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { HttpError } from '@up-87/loglib'
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useAuth } from '../../composables/useAuth'
import { routeActions } from '../cards/session'
import { gameById } from '../registry'
import { newSeed } from '../random'
import { boardView, firstWaiting, isMatchGame, MATCH_GAMES, outcomeOf, replay, tryMove, type Detail, type MatchGameId, type MatchList, type Summary } from './match'

/**
 * Games of two by correspondence: the reader's games running and ended, a new one by a link to send
 * or against someone by name, and one of them on the table's own board. Each moves when they like;
 * the bell tells the other of their turn.
 */
const props = defineProps<{ matchId?: string; game?: string; visitor?: boolean }>()
const { t } = useI18n()
const { apiFetch } = useAuth()
const router = useRouter()

const BOARDS: Record<MatchGameId, Component> = {
  four: defineAsyncComponent(() => import('../cards/ui/boards/FourBoard.vue')),
  chess: defineAsyncComponent(() => import('../cards/ui/boards/ChessBoard.vue')),
  fleet: defineAsyncComponent(() => import('../cards/ui/boards/FleetBoard.vue')),
  ttt: defineAsyncComponent(() => import('../cards/ui/boards/TttBoard.vue')),
  checkers: defineAsyncComponent(() => import('../cards/ui/boards/CheckersTable.vue')),
  reversi: defineAsyncComponent(() => import('../cards/ui/boards/ReversiTable.vue')),
  mill: defineAsyncComponent(() => import('../cards/ui/boards/MillTable.vue')),
  backgammon: defineAsyncComponent(() => import('../cards/ui/boards/BackgammonTable.vue')),
}

const json = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const nameOf = (game: string) => t(`games.${game}.name`)
const iconOf = (game: string) => gameById(game)?.icon ?? '🎲'

const error = ref('')
const notice = ref('')
const busy = ref(false)

// ---- The list, and starting a game ----

const list = ref<MatchList>()
const chosen = ref<MatchGameId>(isMatchGame(props.game) ? props.game : 'chess')
const opponent = ref('')
const running = computed(() => list.value?.matches.filter(match => match.status === 'OPEN' || match.status === 'ACTIVE') ?? [])
const ended = computed(() => list.value?.matches.filter(match => match.status === 'FINISHED' || match.status === 'DECLINED') ?? [])

async function loadList() {
  try {
    list.value = await apiFetch<MatchList>('/api/matches')
    error.value = ''
  } catch (cause) {
    error.value = (cause as Error).message || t('requestFailed')
  }
}

/** A new game of the chosen kind: against [name], or with a link for whoever opens it first. */
async function start(name?: string) {
  busy.value = true
  error.value = ''
  try {
    const seed = newSeed()
    const created = await apiFetch<Detail>('/api/matches', json({ game: chosen.value, seed, waiting: firstWaiting(chosen.value, seed), opponent: name || null }))
    if (created) await router.push(`/match/${created.summary.id}`)
  } catch (cause) {
    error.value = (cause as Error).message || t('requestFailed')
  } finally {
    busy.value = false
  }
}

function statusOf(match: Summary): string {
  const outcome = outcomeOf(match)
  if (outcome) return t(`games.match.outcome.${outcome}`)
  if (match.yourTurn) return t('games.match.yourTurn')
  if (match.status === 'OPEN') return t('games.match.waitingForLink')
  return t('games.match.theirTurn')
}

// ---- One game ----

const detail = ref<Detail>()
const replayed = computed(() => detail.value && replay(detail.value.summary.game, detail.value.seed, detail.value.names, detail.value.moves, t('games.match.openSeat')))
const match = computed(() => detail.value && replayed.value && boardView(detail.value.summary.game, replayed.value, detail.value.summary.you, Date.parse(detail.value.createdAt)))
const summary = computed(() => detail.value?.summary)
const link = computed(() => (props.matchId ? `${window.location.origin}/match/${props.matchId}` : ''))
const confirmingResign = ref(false)
const copied = ref(false)
let poll = 0

async function loadMatch(quiet = false) {
  if (!props.matchId) return
  try {
    detail.value = await apiFetch<Detail>(`/api/matches/${props.matchId}`)
    if (!quiet) error.value = ''
  } catch (cause) {
    if (!quiet || cause instanceof HttpError && cause.status === 404) error.value = (cause as Error).message || t('requestFailed')
  }
}

async function join() {
  busy.value = true
  try {
    detail.value = await apiFetch<Detail>(`/api/matches/${props.matchId}/join`, json({}))
    error.value = ''
  } catch (cause) {
    error.value = (cause as Error).message || t('requestFailed')
  } finally {
    busy.value = false
  }
}

/** A board's move: checked by the game's rules here, shown at once, then kept on the server; a move that came too late shows the game anew. */
async function move(action: unknown) {
  const current = detail.value
  if (!current || busy.value) return
  const seat = current.summary.you
  const tried = tryMove(current.summary.game, current.seed, current.names, current.moves, seat, action)
  if ('problem' in tried) {
    notice.value = t(`games.${tried.problem}`)
    return
  }
  notice.value = ''
  detail.value = { ...current, moves: [...current.moves, tried.move], summary: { ...current.summary, yourTurn: tried.waiting.includes(seat), waiting: tried.waiting } }
  busy.value = true
  try {
    detail.value = await apiFetch<Detail>(`/api/matches/${current.summary.id}/moves`, json({ ply: current.moves.length, action, waiting: tried.waiting, over: tried.over, winner: tried.winner }))
    error.value = ''
  } catch (cause) {
    error.value = (cause as Error).message || t('requestFailed')
    await loadMatch(true)
  } finally {
    busy.value = false
  }
}

async function resign() {
  confirmingResign.value = false
  busy.value = true
  try {
    const after = await apiFetch<Detail | undefined>(`/api/matches/${props.matchId}/resign`, json({}))
    if (after) detail.value = after
    else await router.push('/match')
  } catch (cause) {
    error.value = (cause as Error).message || t('requestFailed')
  } finally {
    busy.value = false
  }
}

async function share() {
  const text = t('games.match.shareText', { game: nameOf(summary.value?.game ?? 'chess') })
  try {
    if (navigator.share) await navigator.share({ title: nameOf(summary.value?.game ?? 'chess'), text, url: link.value })
    else {
      await navigator.clipboard.writeText(link.value)
      copied.value = true
      window.setTimeout(() => (copied.value = false), 2000)
    }
  } catch {
    // Cancelled.
  }
}

/** While it is the other's move, the game looks for theirs now and then, and when the page is looked at again. */
function startPolling() {
  stopPolling()
  poll = window.setInterval(() => {
    const current = summary.value
    if (document.visibilityState !== 'visible' || busy.value || !current) return
    if (current.status === 'FINISHED' || current.status === 'DECLINED') return
    if (!current.yourTurn || current.status === 'OPEN') void loadMatch(true)
  }, 6000)
}
function stopPolling() {
  if (poll) window.clearInterval(poll)
  poll = 0
}
const onVisible = () => {
  if (document.visibilityState === 'visible') void (props.matchId ? loadMatch(true) : loadList())
}

function open() {
  detail.value = undefined
  confirmingResign.value = false
  notice.value = ''
  if (props.visitor) return
  if (props.matchId) {
    routeActions(move)
    void loadMatch()
    startPolling()
  } else {
    routeActions(undefined)
    stopPolling()
    void loadList()
  }
}
watch(() => props.matchId, open)
onMounted(() => {
  open()
  document.addEventListener('visibilitychange', onVisible)
})
onBeforeUnmount(() => {
  routeActions(undefined)
  stopPolling()
  document.removeEventListener('visibilitychange', onVisible)
})
</script>

<template>
  <main class="mx-auto grid w-full max-w-3xl gap-4 px-3 py-4" data-match-page>
    <div class="flex items-center gap-3">
      <RouterLink v-if="matchId" to="/match" class="border-2 border-foreground/60 px-2 py-0.5 text-sm font-bold hover:border-primary" data-match-back>← {{ t('games.match.all') }}</RouterLink>
      <h1 class="m-0 text-2xl font-black"><GameIcon name="globe" /> {{ t('games.match.title') }}</h1>
    </div>

    <p v-if="visitor" class="m-0 border-2 border-foreground/80 bg-card p-4 shadow-[4px_4px_0_var(--hard-shadow)]" data-match-visitor>{{ t('games.match.signIn') }}</p>
    <p v-if="error" class="m-0 border-2 border-destructive bg-destructive/10 p-2 text-sm font-bold text-destructive" role="alert" data-match-error>{{ error }}</p>

    <!-- One game -->
    <template v-if="matchId && !visitor">
      <div v-if="summary && match" class="grid gap-3">
        <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <strong class="text-lg">{{ iconOf(summary.game) }} {{ nameOf(summary.game) }}</strong>
          <span class="text-sm text-muted-foreground" data-match-opponent>{{ summary.opponent ? t('games.match.against', { name: summary.opponent }) : t('games.match.noOpponent') }}</span>
          <span class="ml-auto text-sm font-bold" data-match-status>{{ statusOf(summary) }}</span>
        </div>

        <!-- Someone opened the link: they may take the seat. -->
        <div v-if="summary.you < 0" class="grid gap-3 border-2 border-foreground/80 bg-card p-4 shadow-[4px_4px_0_var(--hard-shadow)]" data-match-invite>
          <p class="m-0">{{ t('games.match.invitedBy', { name: detail?.names[0] ?? '?', game: nameOf(summary.game) }) }}</p>
          <button type="button" class="justify-self-start border-2 border-foreground bg-primary px-4 py-2 font-black text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)]" :disabled="busy" data-match-join @click="join">{{ t('games.match.join') }}</button>
        </div>

        <!-- The host's link, until someone takes it. -->
        <div v-if="summary.status === 'OPEN' && summary.you === 0" class="grid gap-2 border-2 border-dashed border-foreground/50 p-3" data-match-link>
          <span class="text-sm">{{ t('games.match.sendLink') }}</span>
          <div class="flex flex-wrap items-center gap-2">
            <code class="min-w-0 flex-1 truncate bg-muted px-2 py-1 text-xs" data-match-url>{{ link }}</code>
            <button type="button" class="border-2 border-foreground/70 px-3 py-1 text-sm font-bold hover:border-primary" data-match-share @click="share">{{ copied ? t('games.match.copied') : t('games.match.share') }}</button>
          </div>
        </div>

        <component :is="BOARDS[summary.game]" :match="match" :class="{ 'pointer-events-none opacity-80': summary.you < 0 }" />
        <p v-if="notice" class="m-0 text-center text-sm font-bold text-destructive" data-match-notice>{{ notice }}</p>

        <div v-if="summary.you >= 0 && (summary.status === 'OPEN' || summary.status === 'ACTIVE')" class="flex justify-end gap-2">
          <template v-if="confirmingResign">
            <span class="self-center text-sm">{{ t('games.match.resignSure') }}</span>
            <button type="button" class="border-2 border-destructive px-3 py-1 text-sm font-bold text-destructive" data-match-resign-yes @click="resign">{{ t('games.match.resignYes') }}</button>
            <button type="button" class="border-2 border-foreground/50 px-3 py-1 text-sm font-bold" @click="confirmingResign = false">{{ t('games.match.resignNo') }}</button>
          </template>
          <button v-else type="button" class="border-2 border-foreground/50 px-3 py-1 text-sm font-bold hover:border-destructive hover:text-destructive" :disabled="busy" data-match-resign @click="confirmingResign = true">
            {{ summary.status === 'OPEN' && !summary.opponent ? t('games.match.discard') : summary.invited && summary.you === 1 && !detail?.moves.some(each => each.seat === 1) ? t('games.match.decline') : t('games.match.resign') }}
          </button>
        </div>
      </div>
      <p v-else-if="!error" class="m-0 text-sm text-muted-foreground">{{ t('games.match.loading') }}</p>
    </template>

    <!-- The list, and a new game -->
    <template v-if="!matchId && !visitor">
      <section class="grid gap-3 border-2 border-foreground/80 bg-card p-4 shadow-[4px_4px_0_var(--hard-shadow)]" data-match-new>
        <strong>{{ t('games.match.newGame') }}</strong>
        <div class="grid grid-cols-4 gap-2 sm:grid-cols-8">
          <button
            v-for="game in MATCH_GAMES"
            :key="game"
            type="button"
            class="grid justify-items-center gap-0.5 border-2 p-1 text-xs font-bold"
            :class="chosen === game ? 'border-primary bg-primary text-primary-foreground' : 'border-foreground/40 hover:border-foreground'"
            :aria-pressed="chosen === game"
            :data-match-game="game"
            @click="chosen = game"
          ><span class="text-xl">{{ iconOf(game) }}</span>{{ nameOf(game) }}</button>
        </div>
        <div class="grid gap-2 sm:grid-cols-2">
          <div class="grid gap-1">
            <span class="text-sm text-muted-foreground">{{ t('games.match.byLinkHint') }}</span>
            <button type="button" class="border-2 border-foreground bg-primary px-3 py-2 font-black text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)]" :disabled="busy" data-match-by-link @click="start()"><GameIcon name="link" /> {{ t('games.match.byLink') }}</button>
          </div>
          <form class="grid gap-1" @submit.prevent="opponent.trim() && start(opponent.trim())">
            <span class="text-sm text-muted-foreground">{{ t('games.match.byNameHint') }}</span>
            <div class="flex gap-2">
              <input v-model="opponent" list="match-opponents" class="min-w-0 flex-1 border-2 border-foreground/60 bg-background px-2 py-1" :placeholder="t('games.match.namePlaceholder')" autocomplete="off" data-match-opponent-input />
              <datalist id="match-opponents"><option v-for="name in list?.opponents ?? []" :key="name" :value="name" /></datalist>
              <button type="submit" class="border-2 border-foreground/80 px-3 py-1 font-bold hover:border-primary" :disabled="busy || !opponent.trim()" data-match-by-name>{{ t('games.match.byName') }}</button>
            </div>
          </form>
        </div>
      </section>

      <section class="grid gap-2" data-match-running>
        <strong>{{ t('games.match.running') }}</strong>
        <p v-if="list && !running.length" class="m-0 text-sm text-muted-foreground">{{ t('games.match.noneRunning') }}</p>
        <RouterLink
          v-for="each in running"
          :key="each.id"
          :to="`/match/${each.id}`"
          class="flex items-center gap-3 border-2 p-2 hover:border-primary"
          :class="each.yourTurn ? 'border-primary bg-primary/10' : 'border-foreground/40'"
          :data-match-row="each.id"
        >
          <span class="text-2xl">{{ iconOf(each.game) }}</span>
          <span class="grid min-w-0 flex-1">
            <strong class="truncate">{{ nameOf(each.game) }}</strong>
            <span class="truncate text-xs text-muted-foreground">{{ each.opponent ? t('games.match.against', { name: each.opponent }) : t('games.match.noOpponent') }}</span>
          </span>
          <span class="text-sm font-bold" :class="{ 'text-primary': each.yourTurn }">{{ statusOf(each) }}</span>
        </RouterLink>
      </section>

      <section v-if="ended.length" class="grid gap-2" data-match-ended>
        <strong>{{ t('games.match.ended') }}</strong>
        <RouterLink v-for="each in ended" :key="each.id" :to="`/match/${each.id}`" class="flex items-center gap-3 border-2 border-foreground/25 p-2 text-sm hover:border-foreground/60" :data-match-row="each.id">
          <span class="text-xl">{{ iconOf(each.game) }}</span>
          <span class="min-w-0 flex-1 truncate">{{ nameOf(each.game) }} · {{ each.opponent ?? '–' }}</span>
          <span class="font-bold">{{ statusOf(each) }}</span>
        </RouterLink>
      </section>
    </template>
  </main>
</template>
