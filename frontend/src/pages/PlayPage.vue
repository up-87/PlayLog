<script setup lang="ts">
import GameIcon from '@/games/GameIcon.vue'
import GameLogo from '../games/GameLogo.vue'
import { vTooltip } from '@/directives/tooltip'
import { computed, defineAsyncComponent, onBeforeUnmount, provide, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { Button } from '@/components/ui/button'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import HighScoresPanel from '../games/HighScoresPanel.vue'
import StagesPanel from '../games/StagesPanel.vue'
import TitleScreen from '../games/TitleScreen.vue'
import { skipNextTitle, takeTitleSkip } from '../games/title'
import { openTable, tableDoor } from '../games/table-door'
import { json } from '../games/stages'
import { useAuth } from '../composables/useAuth'
import { clearSave, loadSave, savedHere, writeSave } from '../games/saves'
import { freshSeed, gameById, isLevel, sequelOf, notePlayed, GAME_PAUSED, GO_ON, LEVELS, PLAY_CODE, RESULT_ACTION, SAVE_GAME, SAVE_STAGE, SHOW_TITLE, type GameResult, type Level, type ResultAction } from '../games/registry'
import { newId, newSeed, normalizeSeed } from '../games/random'
import { usePlayLog } from '../composables/usePlayLog'
import { useNotice } from '../composables/useNotice'
import { formatDuration } from '../lib/playTime'
import { exitFullscreen } from '../composables/useFullscreen'
import FullscreenButton from '../components/common/FullscreenButton.vue'
import { musicOn, sfx, startMusic, stopMusic } from '../games/audio'
import { controlsKey, musicOf } from '../games/game-audio'
import { useTouchScreen } from '../games/controls'

const props = defineProps<{ game: string }>()
const { t, te, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const playLog = usePlayLog()
const notice = useNotice()

const info = gameById(props.game)
/** The game kept on this device, if this one keeps itself: the game's page without a code opens it again. */
const kept = info?.saves ? loadSave(info.id) : undefined
const reopen = !!kept && !route.query.seed
const seed = normalizeSeed(String(route.query.seed ?? (reopen ? kept.seed : '')))
const level: Level = isLevel(route.query.level) ? route.query.level : reopen ? kept.level : lastLevel()
/** The language of a game with words: the address's, else the one last chosen for it, else the reader's where the game has it. */
const language = info?.languages ? chosenLanguage(info.languages) : undefined
/** A game reached only from another (Poker Rogue's endless play) opens only its kept run: any other address deals the game it goes on from. */
const elsewhere = !!info?.of && !savedHere(kept, seed, level, language)
if (elsewhere) void router.replace({ path: `/play/${info.of}`, query: { level, seed, lang: language } })
const ready = !!info && !!seed && route.query.level === level && route.query.lang === language && !elsewhere
const GameComponent = shallowRef(info && ready ? defineAsyncComponent(info.load) : undefined)
/** Whether the player asked for this game from the last one: then it starts at once, a kept one too. */
const skipped = !elsewhere && takeTitleSkip()
/** The title screen comes first, unless the player asked for this game from the last one. */
const titleShown = ref(!skipped)
/** The kept game, when it was dealt at this address: it waits behind the title, to go on with. */
const restoring = ready && savedHere(kept, seed, level, language)
/** What the game gets back at its start; none after a new try. */
let restoredState: unknown = restoring ? kept.state : undefined
/** What the game saved last; kept on this device until the game ends or is given up. */
let lastState: unknown = restoredState
/** The board's code, which a shared link brings along: Play deals that one. */
const challenge = info?.seeded ? seed : undefined
/** The high-score table this code counts for, in a game whose code carries a choice (Fowl Play's place and time), and what that choice is. */
const board = info?.choices && seed ? info.choices.board(seed) : undefined
const boardLabel = (() => {
  const chosen = info?.choices && seed ? info.choices.read(seed) : undefined
  return chosen && info?.choices ? info.choices.options.map(option => `${option.icons[chosen[option.name]!]} ${t(`games.${info.id}.choice.${option.name}.${chosen[option.name]}`)}`).join(' · ') : undefined
})()

function chosenLanguage(languages: readonly string[]): string {
  const asked = String(route.query.lang ?? (reopen ? kept?.language ?? '' : ''))
  if (languages.includes(asked)) return asked
  let stored: string | null = null
  try { stored = localStorage.getItem(`playlog.lang.${props.game}`) } catch { /* Then the reader's. */ }
  if (stored && languages.includes(stored)) return stored
  return languages.includes(locale.value) ? locale.value : languages[0]!
}

/** The level last chosen for this game on this device, else medium. */
function lastLevel(): Level {
  try {
    const stored = localStorage.getItem(`playlog.level.${props.game}`)
    return isLevel(stored) ? stored : 'medium'
  } catch {
    return 'medium'
  }
}

// Every game is dealt by an address with its seed and level, so it can be shared as it is.
// An invite link's #offer=… stays, for the card table to read.
// A card game's rules code from a shared link (?rules=…): the table takes it when it opens, and the
// address loses it, so a reload does not set those rules again over ones chosen since.
const linkRules = info?.table && typeof route.query.rules === 'string' ? route.query.rules : ''
if (linkRules) tableDoor.rules = linkRules
const { rules: _linkRules, ...addressQuery } = route.query
if (info && !elsewhere && (!ready || linkRules)) void router.replace({ query: { ...addressQuery, level, seed: seed ?? freshSeed(info), lang: language }, hash: route.hash })

/** Opens [game]'s address with [changes]: another level, seed or language; at once, or [title] first. */
function open(changes: { level?: Level; seed?: string; lang?: string }, title = false) {
  if (!title) skipNextTitle()
  try {
    if (changes.level) localStorage.setItem(`playlog.level.${props.game}`, changes.level)
    if (changes.lang) localStorage.setItem(`playlog.lang.${props.game}`, changes.lang)
  } catch {
    // Then the next game starts as at first.
  }
  void router.push({ query: { level: changes.level ?? level, seed: changes.seed ?? seed, lang: changes.lang ?? language } })
}


// ---- The clock: only time actually played counts, not a tab in the background or a break. ----
const IDLE_AFTER = 60_000
let startedAt = restoring ? new Date(kept.startedAt) : new Date()
const playedMs = ref(restoring ? kept.playedMs : 0)
/** Counts the tries of this board: a new try deals it afresh, as a game of its own. */
const attempt = ref(0)
const result = ref<GameResult>()
const logged = ref<boolean>()
let lastInput = 0
let lastTick = Date.now()
let timer: number | undefined

const playing = () => !titleShown.value && !result.value && document.visibilityState === 'visible' && Date.now() - lastInput < IDLE_AFTER
const seconds = computed(() => Math.floor(playedMs.value / 1000))

function tick() {
  const now = Date.now()
  if (playing()) playedMs.value += Math.min(now - lastTick, 2000)
  lastTick = now
}

function onInput() {
  // The time since the last input counts again only if it was not a break.
  lastInput = Date.now()
}

/**
 * What opens over the game: its help (its goal, how it is played, what each level changes), the
 * stages others built, or the high scores. One at a time.
 */
const overlay = ref<'help' | 'stages' | 'scores'>()
const helpOpen = computed({ get: () => overlay.value === 'help', set: (open: boolean) => { overlay.value = open ? 'help' : undefined } })
function toggle(which: 'help' | 'stages' | 'scores') {
  overlay.value = overlay.value === which ? undefined : which
}
const { apiFetch, isAuthenticated } = useAuth()
provide(SAVE_STAGE, {
  signedIn: isAuthenticated,
  save: async (code: string, title: string) =>
    (await apiFetch<{ created: boolean }>(`/api/games/${props.game}/stages`, { method: 'POST', ...json({ code, title }) })).created,
})
function playStage(code: string) {
  overlay.value = undefined
  open({ seed: code })
}

/** The same board once more, from the start; logged as a game of its own. */
function tryAgain() {
  restoredState = undefined
  lastState = undefined
  result.value = undefined
  resultHidden.value = false
  resultAction.value = undefined
  logged.value = undefined
  playedMs.value = 0
  startedAt = new Date()
  started.value = false
  attempt.value++
}

function finished(outcome: GameResult) {
  tick()
  forget()
  result.value = outcome
  log(outcome)
  if (info) sfx(outcome.outcome === 'WON' ? 'win' : outcome.outcome === 'LOST' ? 'lose' : 'over')
}

function log(outcome: { outcome: GameResult['outcome'] | 'ABANDONED'; score?: number; variant?: string }) {
  if (!info || !seed || logged.value !== undefined) return
  logged.value = playLog.record({
    id: newId(),
    game: info.id,
    level,
    seed,
    language,
    startedAt: startedAt.toISOString(),
    endedAt: new Date().toISOString(),
    seconds: seconds.value,
    outcome: outcome.outcome,
    score: outcome.score,
    variant: outcome.variant,
  })
}

/** A game left before its end is logged as given up, if it was played for a while at all; a game of games logs its own. */
function leave() {
  if (keeps()) {
    persist()
    return
  }
  if (info?.table || result.value || seconds.value < 10) return
  tick()
  log({ outcome: 'ABANDONED' })
}

// ---- Leaving a game begun: another level, language, game or page asks first; closing the tab too. ----
/** Whether the player made a move in this game: a tap in it, or a key it takes. */
const started = ref(false)
const unfinished = () => !info?.table && started.value && !result.value
/** The address waiting for the player's answer, while the question is open. */
const pendingLeave = ref<string>()
let leaving = false
/** Whether the navigation waiting for a yes was a new game from this one, which skips the title. */
let pendingSkip = false

/** A tap in the game begins it; one on the title (a level, a language) does not. */
function noteStart() {
  if (!titleShown.value) started.value = true
}

function onGameKey(event: KeyboardEvent) {
  if (titleShown.value) return
  const target = event.target as Element | null
  // A field a game types into itself (data-game-input) is the game's, not the page's.
  if (target?.closest?.('input:not([data-game-input]), textarea, select, details, [role="dialog"]') || event.metaKey || event.ctrlKey || event.altKey) return
  if (['Tab', 'Escape', 'Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return
  started.value = true
}

const removeGuard = router.beforeEach((to) => {
  if (leaving || !unfinished() || to.fullPath === route.fullPath) return true
  // A kept game waits for the player's return; only another game of this one (a new board, level or language) replaces it.
  if (keeps() && to.path !== route.path) {
    persist()
    return true
  }
  pendingLeave.value = to.fullPath
  // Held up: whether it skips the title is decided when the player says yes.
  pendingSkip = takeTitleSkip()
  return false
})

/** What else the result offers, as the game says; taking it puts the result away. */
const resultAction = ref<ResultAction>()
const resultHidden = ref(false)
provide(RESULT_ACTION, (action?: ResultAction) => { resultAction.value = action })
function runResultAction() {
  resultHidden.value = true
  resultAction.value?.run()
}

// ---- Keeping a game on this device, to go on with later ----
/** Whether the game in play is kept: it keeps itself, and saved since it began. */
const keeps = () => !!info?.saves && lastState !== undefined && !result.value
function persist() {
  if (!info || !seed || !keeps()) return
  tick()
  writeSave(info.id, { seed, level, language, state: lastState, playedMs: playedMs.value, startedAt: startedAt.toISOString(), savedAt: new Date().toISOString() })
}
/** The kept game is over or given up. */
function forget() {
  if (!info?.saves || lastState === undefined) return
  lastState = undefined
  clearSave(info.id)
}
provide(SAVE_GAME, {
  get restored() { return restoredState },
  save: (state: unknown) => {
    lastState = state
    persist()
  },
})
/** A game won goes on as another, at once: what it is given is kept for that game, which opens it. */
provide(GO_ON, (game: string, state: unknown) => {
  if (!seed) return
  const now = new Date().toISOString()
  writeSave(game, { seed, level, language, state, playedMs: 0, startedAt: now, savedAt: now })
  skipNextTitle()
  leaving = true
  void router.push({ path: `/play/${game}`, query: { level, seed, lang: language } })
})
/** The game this one goes on as once won, and its run kept on this device: the title offers to go on with it. */
const sequel = info ? sequelOf(info.id) : undefined
const sequelSave = sequel ? loadSave(sequel.id) : undefined
function goOnSequel() {
  if (!sequel || !sequelSave) return
  skipNextTitle()
  void router.push({ path: `/play/${sequel.id}`, query: { level: sequelSave.level, seed: sequelSave.seed, lang: sequelSave.language } })
}
/** Another game kept, which this one replaces once it saves. */
const replacesSave = !!kept && !restoring
function onHidden() {
  if (document.visibilityState === 'hidden' && keeps()) persist()
}

provide(PLAY_CODE, (code: string) => {
  leaving = true
  open({ seed: code })
})

// ---- The title screen ----
const botLevel = ref<Level>(level)
if (info?.table) void import('../games/cards/session').then(cards => { botLevel.value = cards.soloBotLevel() })
/** The level shown on the title: the bots' strength at the card table, else the address's level. */
const titleLevel = computed(() => (info?.table ? botLevel.value : level))
function chooseLevel(option: Level) {
  if (info?.table) {
    botLevel.value = option
    void import('../games/cards/session').then(cards => cards.setSoloBotLevel(option))
  } else if (option !== level) open({ level: option }, true)
}
function play(settings = false) {
  overlay.value = undefined
  if (settings) tableDoor.settings = true
  titleShown.value = false
  startedAt = new Date()
  playedMs.value = 0
}
/**
 * A game begun waits behind the title, its clock and all that moves in it standing still, until
 * the player goes back into it; whatever else leaves the title ends it (asked first).
 */
const onHold = ref(restoring && !skipped)
if (restoring) started.value = true
provide(GAME_PAUSED, titleShown)
/** Back to the title: a game begun is put on hold; one finished or not begun is set aside. */
function toTitle() {
  overlay.value = undefined
  if (!info?.table && unfinished()) {
    persist()
    onHold.value = true
    titleShown.value = true
    return
  }
  showTitle()
}
function resume() {
  overlay.value = undefined
  onHold.value = false
  titleShown.value = false
}
/** While the game waits, its keys stay with the title (a dialog's still reach it); Escape goes back into it. */
function holdKeys(event: KeyboardEvent) {
  if (!onHold.value || !titleShown.value || pendingLeave.value) return
  event.stopPropagation()
  if (event.type !== 'keydown' || event.key !== 'Escape' || event.repeat || fieldOrDialog(event)) return
  if (overlay.value) overlay.value = undefined
  else resume()
}
/** A key meant for a field or an open dialog, not for the page. */
function fieldOrDialog(event: KeyboardEvent) {
  const target = event.target as Element | null
  return !!target?.closest?.('input:not([data-game-input]), textarea, select') || !!document.querySelector('[role="dialog"]')
}
/**
 * Escape in a game: back to its title, the game on hold there. A game that takes Escape itself, to
 * let go of what is chosen, says so by preventing its default; it is asked first. The game may
 * have come later than this page and listen after it, so its answer is read once the key is done.
 */
function escapeToTitle(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.repeat || titleShown.value || pendingLeave.value || fieldOrDialog(event)) return
  window.setTimeout(() => {
    if (!event.defaultPrevented && !titleShown.value && !pendingLeave.value && !document.querySelector('[role="dialog"]')) toTitle()
  })
}
function showTitle() {
  overlay.value = undefined
  if (started.value || result.value) freshTitle()
  else titleShown.value = true
}
/**
 * The title once more, before a game afresh: a seeded game gets a new board, at an address of its
 * own. A game without a seed (the card table's) keeps its address, which would not load the page
 * again: it is set back here instead, or its page would stay under the closed table.
 */
function freshTitle() {
  const next = info?.seeded ? freshSeed(info, seed) : seed ?? newSeed()
  if (next === seed) {
    tryAgain()
    titleShown.value = true
    return
  }
  leaving = true
  open({ seed: next }, true)
}
provide(SHOW_TITLE, showTitle)

function confirmLeave() {
  const target = pendingLeave.value
  pendingLeave.value = undefined
  if (!target) return
  if (pendingSkip) skipNextTitle()
  // Given up: logged as such as the page goes.
  forget()
  leaving = true
  void router.push(target)
}

function onBeforeUnload(event: BeforeUnloadEvent) {
  if (keeps()) {
    persist()
    return
  }
  if (!unfinished()) return
  event.preventDefault()
  event.returnValue = ''
}

onMounted(() => {
  // The game is a panel over the page, which does not scroll behind it.
  document.documentElement.classList.add('play-open')
  if (info) notePlayed(info.id)
  timer = window.setInterval(tick, 1000)
  window.addEventListener('keydown', onGameKey, true)
  // The games listen on the window: stopped on its way there.
  document.addEventListener('keydown', holdKeys)
  document.addEventListener('keyup', holdKeys)
  window.addEventListener('keydown', escapeToTitle)
  window.addEventListener('beforeunload', onBeforeUnload)
  window.addEventListener('keydown', onInput, true)
  window.addEventListener('pointerdown', onInput, true)
  window.addEventListener('pagehide', leave)
  document.addEventListener('visibilitychange', onHidden)
  document.addEventListener('visibilitychange', onVisibility)
})
onBeforeUnmount(() => {
  document.documentElement.classList.remove('play-open')
  void exitFullscreen()
  removeGuard()
  window.removeEventListener('keydown', onGameKey, true)
  document.removeEventListener('keydown', holdKeys)
  document.removeEventListener('keyup', holdKeys)
  window.removeEventListener('keydown', escapeToTitle)
  window.removeEventListener('beforeunload', onBeforeUnload)
  window.clearInterval(timer)
  window.removeEventListener('keydown', onInput, true)
  window.removeEventListener('pointerdown', onInput, true)
  window.removeEventListener('pagehide', leave)
  document.removeEventListener('visibilitychange', onHidden)
  document.removeEventListener('visibilitychange', onVisibility)
  window.clearTimeout(hintTimer)
  stopMusic()
  leave()
})

// ---- Its controls: told on the title, and for a few seconds as a game begins, over it. ----
const controls = info ? controlsKey(info, level, te) : undefined
const touch = useTouchScreen()
/** The controls, told over a game begun from its title (the first time on this page) for a few seconds. */
const hintShown = ref(false)
let hintTimer: number | undefined
let hintedOnce = false
function showHint() {
  if (!controls || (controls.keyboardOnly && touch.value)) return
  hintShown.value = true
  window.clearTimeout(hintTimer)
  hintTimer = window.setTimeout(() => { hintShown.value = false }, 6000)
}
watch(titleShown, shown => {
  if (shown) hintShown.value = false
  else if (!result.value && !hintedOnce) {
    hintedOnce = true
    showHint()
  }
})

// ---- Music, while the game is played: not on its title, after its end or in a tab out of sight. ----
const tune = info ? musicOf(info) : undefined
const visible = ref(typeof document === 'undefined' || document.visibilityState === 'visible')
const onVisibility = () => { visible.value = document.visibilityState === 'visible' }
watch(() => !!tune && musicOn.value && !titleShown.value && !result.value && visible.value, on => {
  if (on) startMusic(tune!)
  else stopMusic()
}, { immediate: true })

// ---- Sharing ----
const shareUrl = computed(() => `${window.location.origin}/play/${props.game}?level=${level}&seed=${seed}${language ? `&lang=${language}` : ''}`)

async function share() {
  const title = t(`games.${props.game}.name`)
  const text = result.value?.score !== undefined && result.value.outcome !== 'LOST'
    ? t('games.shareTextScore', { game: title, score: result.value.score })
    : t('games.shareText', { game: title })
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url: shareUrl.value })
      return
    } catch {
      // Closed without sharing, or not allowed here: the link is copied instead.
    }
  }
  try {
    await navigator.clipboard.writeText(shareUrl.value)
    notice.notify(t('games.linkCopied'))
  } catch {
    notice.notify(shareUrl.value)
  }
}

const resultText = computed(() => {
  if (!result.value) return ''
  if (result.value.text) return result.value.text
  const name = props.game
  if (result.value.outcome === 'WON') return result.value.score !== undefined ? t(`games.${name}.wonIn`, { count: result.value.score }, result.value.score) : t('games.won')
  if (result.value.outcome === 'LOST') return t('games.lost')
  return t('games.scored', { score: result.value.score ?? 0 })
})
</script>

<template>
  <main v-if="!info" class="mx-auto max-w-3xl px-4 py-6 sm:px-6" data-play-page>
    <h1 class="text-2xl font-black">{{ t('games.unknown') }}</h1>
    <a href="/" class="font-bold text-primary underline">{{ t('games.backToGames') }}</a>
  </main>
  <!-- The game as a panel over the page: on a phone the whole screen, larger screens see the page dimmed around it. -->
  <!-- Held sideways or in full screen, the game takes the whole screen. -->
  <div v-else class="fixed inset-0 z-30 flex bg-background" data-play-page>
    <section class="relative flex h-full w-full flex-col overflow-hidden bg-background" :aria-label="t(`games.${info.id}.name`)">
      <header class="flex items-center gap-2 border-b-2 border-foreground/15 px-2 py-1 sm:gap-3 sm:px-3">
        <a v-if="titleShown" href="/" class="grid size-8 shrink-0 place-items-center border-2 border-foreground/70 text-lg font-black hover:border-primary hover:text-primary" :aria-label="t('games.backToGames')" v-tooltip="t('games.backToGames')" data-back>←</a>
        <!-- In a game, back is to its title screen. -->
        <button v-else type="button" class="grid size-8 shrink-0 place-items-center border-2 border-foreground/70 text-lg font-black hover:border-primary hover:text-primary" :aria-label="t('games.title.back')" v-tooltip="t('games.title.back')" data-back data-to-title @click="toTitle">←</button>
        <h1 class="m-0 mr-auto flex min-w-0 items-center gap-2 text-base font-black sm:text-lg"><GameLogo :game="info.id" class="size-7 border-2 border-foreground/80" /><span class="truncate">{{ t(`games.${info.id}.name`) }}</span></h1>
        <span v-if="!titleShown" class="font-mono text-sm tabular-nums text-muted-foreground" :aria-label="t('games.playTime')" data-clock><GameIcon name="timer" /> {{ formatDuration(seconds) }}</span>
        <!-- The stages, the high scores and how to play are big buttons on the title screen: the bar repeats none of them. -->
        <FullscreenButton />
      </header>
      <div v-if="helpOpen" id="game-help" class="absolute inset-x-3 top-14 z-30 grid max-h-[75%] gap-2 overflow-y-auto border-2 border-primary bg-card p-4 text-sm shadow-[4px_4px_0_var(--hard-shadow)]" data-help-text>
        <div class="flex items-start gap-2">
          <strong class="mr-auto text-base">{{ t('games.howToPlay') }}</strong>
          <button type="button" class="-mt-1 -mr-1 px-1 text-lg leading-none font-black text-muted-foreground hover:text-foreground" :aria-label="t('games.close')" @click="helpOpen = false">×</button>
        </div>
        <p class="m-0 font-bold">{{ t(`games.${info.id}.guide.goal`) }}</p>
        <p v-for="line in t(`games.${info.id}.guide.how`).split('\n')" :key="line" class="m-0">{{ line }}</p>
        <strong class="mt-1">{{ t('games.levelsTitle') }}</strong>
        <dl class="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          <template v-for="option in LEVELS" :key="option">
            <dt class="font-bold" :class="option === level ? 'text-primary' : ''">{{ t(`games.levels.${option}`) }}</dt>
            <dd class="m-0" :data-help-level="option">{{ t(`games.${info.id}.guide.${option}`) }}</dd>
          </template>
        </dl>
      </div>
      <div v-if="overlay === 'stages' || overlay === 'scores'" class="absolute inset-x-3 top-14 z-30 grid max-h-[80%] gap-3 overflow-y-auto border-2 border-primary bg-card p-4 text-sm shadow-[4px_4px_0_var(--hard-shadow)]" :data-overlay="overlay">
        <div class="flex items-start gap-2">
          <strong class="mr-auto text-base">{{ overlay === 'stages' ? t('games.stages.title') : t('games.highScores.title') }}</strong>
          <button type="button" class="-mt-1 -mr-1 px-1 text-lg leading-none font-black text-muted-foreground hover:text-foreground" :aria-label="t('games.close')" @click="overlay = undefined">×</button>
        </div>
        <p v-if="!isAuthenticated" class="m-0" data-sign-in-needed>{{ t('games.stages.signIn') }} <a href="/" class="font-bold underline">{{ t('games.signInToLog') }}</a></p>
        <StagesPanel v-else-if="overlay === 'stages'" :game="info.id" @play="playStage" />
        <HighScoresPanel v-else :key="`${level}-${board}`" :game="info.id" :level="level" :board="board" :board-label="boardLabel" :variants="info.scoreVariants" />
        <!-- The game it goes on as once won keeps high scores of its own, shown here, as it has no menu entry. -->
        <template v-if="overlay === 'scores' && isAuthenticated && sequel">
          <strong class="mt-2 flex items-center gap-2 text-base" data-sequel-scores><GameLogo :game="sequel.id" class="size-6 border-2 border-foreground/80" />{{ t(`games.${sequel.id}.name`) }}</strong>
          <HighScoresPanel :key="`${sequel.id}-${level}`" :game="sequel.id" :level="level" />
        </template>
      </div>
      <!-- The game takes the room left, and sizes itself to it (container units); only what does not fit scrolls, here alone. -->
      <div class="game-area relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-1.5 pt-1 pb-1.5 sm:px-3 sm:pb-2" data-game-area @pointerdown="noteStart">
        <TitleScreen
          v-if="titleShown"
          :info="info"
          :level="titleLevel"
          :language="language"
          :challenge="challenge"
          :on-hold="onHold ? formatDuration(seconds) : undefined"
          :replaces-save="replacesSave && !onHold"
          :controls="controls ? t(controls.key) : undefined"
          :show-controls="onHold"
          effects
          :music="!!tune"
          :go-on="sequel && sequelSave ? { name: t(`games.${sequel.id}.name`), time: formatDuration(Math.floor(sequelSave.playedMs / 1000)) } : undefined"
          @level="chooseLevel"
          @language="lang => open({ lang }, true)"
          @play="play()"
          @resume="resume"
          @new-game="open({ seed: freshSeed(info, seed) })"
          @choose="code => open({ seed: code }, true)"
          @share="share"
          @code="code => open({ seed: code })"
          @open="what => toggle(what)"
          @rules="play(true)"
          @together="openTable()"
          @go-on="goOnSequel"
        />
        <!-- A game on hold stays as it was, out of sight. -->
        <component :is="GameComponent" v-if="GameComponent && (!titleShown || onHold)" v-show="!titleShown" :key="attempt" :seed="seed!" :level="level" :language="language ?? locale" @finished="finished" />
        <Transition name="result">
          <section v-if="result && !resultHidden && !titleShown" class="sticky bottom-0 z-20 mt-3 grid gap-3 border-2 border-foreground/80 bg-card p-4 shadow-[4px_4px_0_var(--hard-shadow)]" role="status" data-result>
            <p class="m-0 text-xl font-black">{{ resultText }}</p>
        <p class="m-0 text-sm text-muted-foreground">
          {{ t('games.playedFor', { time: formatDuration(seconds) }) }}
          <!-- The board's code, to play it again or pass it on. -->
          <template v-if="info.seeded && seed"> · {{ t('games.code') }} <span class="font-mono font-bold text-foreground" data-result-code>{{ seed }}</span></template>
          <template v-if="logged"> · {{ t('games.logged') }}</template>
          <template v-else> · <a href="/" class="underline">{{ t('games.signInToLog') }}</a></template>
        </p>
        <div class="flex flex-wrap gap-2">
          <Button type="button" data-play-again @click="open({ seed: freshSeed(info, seed) })">{{ t('games.newGame') }}</Button>
          <Button v-if="info.seeded && !info.of" type="button" variant="outline" data-try-again @click="tryAgain">↻ {{ t('games.tryAgain') }}</Button>
          <Button v-if="info.seeded" type="button" variant="outline" @click="share">{{ t('games.challenge') }}</Button>
          <Button v-if="resultAction" type="button" variant="outline" data-result-action @click="runResultAction">{{ resultAction.label }}</Button>
        </div>
          </section>
        </Transition>
      </div>
      <Transition name="hint">
        <p v-if="hintShown && controls" class="pointer-events-none absolute inset-x-0 bottom-3 z-20 mx-auto m-0 w-fit max-w-[min(36rem,calc(100%-1.5rem))] border-2 border-foreground/80 bg-card/95 px-3 py-1.5 text-center text-xs font-bold shadow-[3px_3px_0_var(--hard-shadow)]" role="status" data-controls-hint>🎮 {{ t(controls.key) }}</p>
      </Transition>
    </section>
    <ConfirmDialog
      v-if="pendingLeave"
      :title="t('games.leaveTitle')"
      :description="t('games.leaveDescription')"
      :confirm-label="t('games.leaveConfirm')"
      :cancel-label="t('games.keepPlaying')"
      @confirm="confirmLeave"
      @cancel="pendingLeave = undefined"
    />
  </div>
</template>

<style scoped>
.game-area { container-type: size; }
.result-enter-active { transition: transform 0.3s cubic-bezier(0.2, 0.8, 0.3, 1.1), opacity 0.3s; }
.result-enter-from { transform: translateY(100%); opacity: 0; }
.hint-enter-active, .hint-leave-active { transition: opacity 0.4s, transform 0.4s; }
.hint-enter-from, .hint-leave-to { opacity: 0; transform: translateY(0.5rem); }
@media (prefers-reduced-motion: reduce) {
  .result-enter-active, .hint-enter-active, .hint-leave-active { transition: none; }
}
</style>
