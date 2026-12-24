<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { sfx } from '../audio'
import { vTooltip } from '@/directives/tooltip'
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { bestScore, notForGame } from '../controls'
import { useGamePaused, type GameProps, type GameResult } from '../registry'
import {
  arrive, CHAIN_EVERY, key, LANES, multiplier, newSiege, offers, patch, patchWord, purge, release, RULES, walk, waveBonus, waveOf, wordsUpTo,
  type Patch, type Siege, type Spawn,
} from './logic'
import { SPAM_WORDS } from './words'

const props = defineProps<GameProps>()
const paused = useGamePaused()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()

const language = SPAM_WORDS[props.language] ? props.language : 'en'
const rules = RULES[props.level]
const spare = wordsUpTo(language, 6)
const best = bestScore(`playlog.spam.best.${props.level}.${language}`)
const bestShown = ref(best.get())

const phase = ref<'ready' | 'wave' | 'choice' | 'over'>('ready')
const siege = ref<Siege>(newSiege(rules))
/** Milliseconds into the wave, on hold while the game is. */
let clock = 0
let spawns: Spawn[] = []
let spawned = 0
let ids = 0
let frame = 0
let last = 0
const offered = ref<Patch[]>([])
/** What is typed of a patch's name, and which patch it is. */
const patchTyped = ref<{ patch: Patch; typed: number }>()
const banner = ref<{ text: string; id: number }>()
const shreds = ref<{ id: number; x: number; lane: number; points: number }[]>([])
const hurt = ref(0)
const missed = ref(0)
const focused = ref(false)
const typer = ref<HTMLInputElement | null>(null)

const chain = computed(() => siege.value.spam.find(each => each.chain))
const mult = computed(() => multiplier(siege.value.combo))

function start() {
  if (phase.value !== 'ready') return
  nextWave()
  last = performance.now()
  frame = requestAnimationFrame(loop)
}

function nextWave() {
  const wave = siege.value.wave + 1
  spawns = waveOf(wave, siege.value, rules, props.seed, props.level, language)
  spawned = 0
  clock = 0
  siege.value = { ...siege.value, wave, spam: [], target: undefined }
  phase.value = 'wave'
  say(wave % CHAIN_EVERY === 0 ? t('games.spam.chainWave', { wave }) : t('games.spam.wave', { wave }))
}

function say(text: string) {
  const id = ids++
  banner.value = { text, id }
  window.setTimeout(() => {
    if (banner.value?.id === id) banner.value = undefined
  }, 1500)
}

function loop(now: number) {
  const spent = Math.min(now - last, 100)
  last = now
  if (!paused.value && phase.value === 'wave') {
    clock += spent
    let next = siege.value
    while (spawned < spawns.length && spawns[spawned]!.at <= clock) next = arrive(next, spawns[spawned++]!, ids++, spare)
    const walked = walk(next, spent / 1000)
    siege.value = walked.siege
    if (walked.breaches) {
      hurt.value++
      window.setTimeout(() => { hurt.value-- }, 400)
    }
    if (siege.value.integrity <= 0) return finish()
    if (spawned >= spawns.length && !siege.value.spam.length) held()
  }
  if (phase.value !== 'over') frame = requestAnimationFrame(loop)
}

/** A wave held: its bonus, then two patches to choose from. */
function held() {
  const bonus = waveBonus(siege.value.wave)
  siege.value = { ...siege.value, score: siege.value.score + bonus }
  offered.value = offers(siege.value, rules, props.seed, props.level)
  patchTyped.value = undefined
  phase.value = 'choice'
  say(t('games.spam.held', { wave: siege.value.wave, bonus }))
}

function finish() {
  phase.value = 'over'
  const { score, wave } = siege.value
  if (best.offer(score)) bestShown.value = score
  window.setTimeout(() => emit('finished', { outcome: 'DONE', score, text: t('games.spam.result', { score, wave }) }), 1600)
}

function type(letter: string) {
  if (phase.value === 'ready') return start()
  if (phase.value === 'choice') return typePatch(letter.toUpperCase())
  if (phase.value !== 'wave') return
  const now = siege.value
  const target = now.spam.find(each => each.id === now.target)
  // A space counts only where the word locked onto wants one: elsewhere it breaks nothing.
  if (letter === ' ' && target?.word[target.typed] !== ' ') return
  const keyed = key(now, letter)
  siege.value = keyed.siege
  sfx(keyed.result === 'miss' ? 'wrong' : keyed.result === 'shred' ? 'kill' : 'tick')
  if (keyed.result === 'miss') {
    missed.value++
    window.setTimeout(() => { missed.value-- }, 200)
  }
  if (keyed.result === 'shred' && keyed.spam) {
    const shred = { id: keyed.spam.id, x: keyed.spam.x, lane: keyed.spam.lane, points: keyed.points ?? 0 }
    shreds.value = [...shreds.value, shred]
    window.setTimeout(() => { shreds.value = shreds.value.filter(each => each !== shred) }, 700)
  }
}

function typePatch(letter: string) {
  const now = patchTyped.value
  if (now && patchWord(now.patch, language)[now.typed] === letter) patchTyped.value = { ...now, typed: now.typed + 1 }
  else {
    // A slip starts over, the letter slipped on taken as the first of a name.
    const chosen = offered.value.find(each => patchWord(each, language)[0] === letter)
    patchTyped.value = chosen ? { patch: chosen, typed: 1 } : undefined
    if (now && !chosen) {
      missed.value++
      window.setTimeout(() => { missed.value-- }, 200)
    }
  }
  const done = patchTyped.value
  if (done && done.typed >= patchWord(done.patch, language).length) install(done.patch)
}

/** A patch taken, typed through or tapped: on into the next wave with it. */
function install(chosen: Patch) {
  if (phase.value !== 'choice') return
  siege.value = patch(siege.value, chosen, rules)
  sfx('power')
  patchTyped.value = undefined
  nextWave()
  focus()
}

function wipe() {
  if (phase.value !== 'wave' || siege.value.purges <= 0) return
  siege.value = purge(siege.value)
  sfx('boom')
  say(t('games.spam.purged'))
}

function letGo() {
  if (phase.value === 'wave') siege.value = release(siege.value)
  else patchTyped.value = undefined
}

/** The hidden field phones type into: each letter is taken and the field emptied. */
function onInput() {
  const field = typer.value
  if (!field) return
  for (const letter of field.value) if (/^[a-zA-Z ]$/.test(letter)) type(letter)
  field.value = ''
}

function onKey(event: KeyboardEvent) {
  // Escape lets go of a word begun; with none begun it is the page's, back to the title.
  if (event.key === 'Backspace' || (event.key === 'Escape' && (phase.value === 'wave' ? siege.value.target !== undefined : patchTyped.value))) {
    event.preventDefault()
    letGo()
  } else if (event.key === 'Enter') {
    event.preventDefault()
    if (phase.value === 'ready') start()
    else wipe()
  } else if (event.target !== typer.value && !notForGame(event) && /^[a-zA-Z ]$/.test(event.key)) {
    // Typed with the hidden field out of focus: taken all the same, and the field focused for what follows.
    event.preventDefault()
    type(event.key)
    focus()
  }
}

function focus() {
  typer.value?.focus({ preventScroll: true })
}

onMounted(() => {
  window.addEventListener('keydown', onKey)
  nextTick(focus)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener('keydown', onKey)
})

const top = (lane: number) => `${10 + lane * (78 / LANES)}%`
const left = (x: number) => `${12 + x * 0.84}%`
const PATCH_ICON: Record<Patch, string> = { repair: '🔧', coffee: '☕', filter: '🧹', purge: '💣' }
</script>

<template>
  <div class="mx-auto grid w-full max-w-2xl gap-2 select-none" data-spam>
    <div class="flex items-center gap-3">
      <span class="font-mono text-xs text-muted-foreground" data-wave>{{ t('games.spam.waveShort', { wave: Math.max(1, siege.wave) }) }}</span>
      <span class="text-sm tracking-tight" v-tooltip="t('games.spam.integrity', { count: siege.integrity })" :aria-label="t('games.spam.integrity', { count: siege.integrity })" data-integrity>
        <span v-for="n in rules.integrity" :key="n">{{ n <= siege.integrity ? '🟩' : '⬛' }}</span>
      </span>
      <span v-if="phase === 'wave' && (siege.coffee || siege.filter)" class="text-sm" data-active-patches>
        <span v-if="siege.coffee" v-tooltip="t('games.spam.patches.coffee')">☕</span><span v-if="siege.filter" v-tooltip="t('games.spam.patches.filter')">🧹</span>
      </span>
      <span class="mr-auto font-mono text-xs font-bold" :class="mult > 1 ? 'text-primary' : 'text-muted-foreground'" data-combo>×{{ mult }}</span>
      <span class="font-mono text-xs text-muted-foreground" data-best>{{ t('games.spam.best', { score: bestShown }) }}</span>
      <span class="font-mono text-lg font-black tabular-nums" data-score>{{ String(siege.score).padStart(5, '0') }}</span>
    </div>

    <!-- The siege: the server on the left, spam walking in from the right. -->
    <div
      class="relative aspect-[16/10] w-full overflow-hidden border-2 border-foreground bg-[#0d1117] shadow-[4px_4px_0_var(--hard-shadow)] transition-colors"
      :class="{ 'sp-hurt': hurt > 0, 'sp-miss': missed > 0 }"
      data-field
      @pointerdown="focus"
    >
      <div class="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(255,255,255,0.04)_1px,transparent_1px)] bg-[length:8%_100%]" />
      <div class="absolute inset-y-0 left-0 grid w-[11%] place-items-center border-r-2 border-dashed border-primary/40 bg-primary/10" data-server>
        <span class="text-[clamp(1.6rem,6cqw,3rem)]" :class="{ 'sp-shake': hurt > 0 }">🖥️</span>
      </div>
      <div
        v-for="spam in siege.spam"
        :key="spam.id"
        class="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
        :style="{ left: left(spam.x), top: top(spam.lane) }"
        :data-spam-word="spam.word"
      >
        <span v-if="!spam.chain" class="border px-1 font-mono text-[clamp(0.65rem,2.4cqw,1rem)] font-bold whitespace-nowrap" :class="spam.id === siege.target ? 'border-primary bg-black ring-2 ring-primary' : 'border-white/30 bg-black/80'">
          <span class="text-primary">{{ spam.word.slice(0, spam.typed) }}</span><span class="text-white">{{ spam.word.slice(spam.typed) }}</span>
        </span>
        <span class="sp-walk text-[clamp(1.4rem,5cqw,2.4rem)] leading-none" :class="{ 'scale-150': spam.chain }">{{ spam.look }}</span>
      </div>
      <span v-for="shred in shreds" :key="shred.id" class="sp-shred pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 font-mono text-sm font-black text-primary" :style="{ left: left(shred.x), top: top(shred.lane) }" data-shred><GameIcon name="burst" /> +{{ shred.points }}</span>

      <!-- A chain letter's sentence, too long to carry: along the bottom. -->
      <div v-if="chain" class="absolute inset-x-[12%] bottom-1 border-2 border-primary bg-black/90 px-2 py-0.5 text-center font-mono text-[clamp(0.7rem,2.6cqw,1.1rem)] font-bold" data-chain>
        <GameIcon name="scroll" /> <span class="text-primary">{{ chain.word.slice(0, chain.typed) }}</span><span class="text-white">{{ chain.word.slice(chain.typed).replace(/ /g, '␣') }}</span>
      </div>

      <div v-if="banner" :key="banner.id" class="sp-pop pointer-events-none absolute top-2 left-1/2 z-10 -translate-x-1/2 border-2 border-foreground bg-primary px-3 py-0.5 font-black whitespace-nowrap text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)]" data-banner>{{ banner.text }}</div>

      <button v-if="phase === 'ready'" type="button" class="absolute inset-0 grid place-items-center bg-black/50 font-mono font-bold text-white" data-start @click="start">
        <span class="border-2 border-white/60 bg-black/70 px-3 py-2 text-center">📧 {{ t('games.spam.start') }}</span>
      </button>

      <!-- Between waves: two patches, chosen by typing one's name. -->
      <div v-if="phase === 'choice'" class="absolute inset-0 grid content-center justify-items-center gap-3 bg-black/70 p-3" data-choice>
        <p class="m-0 font-mono text-sm font-bold text-white">{{ t('games.spam.choose') }}</p>
        <div class="grid w-full max-w-md grid-cols-2 gap-3">
          <button v-for="option in offered" :key="option" type="button" class="grid cursor-pointer justify-items-center gap-1 border-2 bg-card p-2 text-center hover:border-primary" :class="patchTyped?.patch === option ? 'border-primary' : 'border-foreground'" :data-patch="option" @click="install(option)">
            <span class="text-3xl">{{ PATCH_ICON[option] }}</span>
            <span class="font-mono text-lg font-black"><span class="text-primary">{{ patchWord(option, language).slice(0, patchTyped?.patch === option ? patchTyped.typed : 0) }}</span>{{ patchWord(option, language).slice(patchTyped?.patch === option ? patchTyped.typed : 0) }}</span>
            <span class="text-xs text-muted-foreground">{{ t(`games.spam.patches.${option}`) }}</span>
          </button>
        </div>
      </div>

      <div v-if="phase === 'over'" class="sp-pop absolute inset-0 grid place-items-center bg-destructive/40" data-down>
        <span class="border-2 border-foreground bg-card px-3 py-1 text-xl font-black shadow-[4px_4px_0_var(--hard-shadow)]"><GameIcon name="skull" /> {{ t('games.spam.down') }}</span>
      </div>

      <p v-if="phase !== 'ready' && phase !== 'over' && !focused" class="pointer-events-none absolute right-1 bottom-1 m-0 bg-black/70 px-1 font-mono text-[0.65rem] text-white/80">⌨ {{ t('games.spam.tapToType') }}</p>
    </div>

    <div class="flex items-center gap-2">
      <span class="mr-auto" />
      <button v-if="siege.purges > 0" type="button" class="border-2 border-foreground bg-primary px-2 py-1 text-sm font-black text-primary-foreground" :disabled="phase !== 'wave'" data-purge @click="wipe"><GameIcon name="bomb" /> {{ t('games.spam.purge', { count: siege.purges }) }}</button>
    </div>
    <!-- Where phones type: out of sight, but focused so their keyboard shows. -->
    <input
      ref="typer"
      class="pointer-events-none fixed top-0 left-0 size-px opacity-0"
      autocomplete="off"
      autocapitalize="characters"
      autocorrect="off"
      spellcheck="false"
      enterkeyhint="done"
      :aria-label="t('games.spam.typeHere')"
      data-typer
      data-game-input
      @input="onInput"
      @focus="focused = true"
      @blur="focused = false"
    />
  </div>
</template>

<style scoped>
[data-spam] { container-type: inline-size; }
.sp-walk { animation: sp-walk 0.5s steps(2) infinite; }
.sp-shred { animation: sp-shred 0.7s ease-out forwards; }
.sp-pop { animation: sp-pop 0.25s ease-out; }
.sp-hurt { background-color: rgb(127 29 29); }
.sp-miss { box-shadow: inset 0 0 0 3px rgb(239 68 68 / 0.7), 4px 4px 0 var(--hard-shadow); }
.sp-shake { animation: sp-shake 0.3s ease-in-out; }
@keyframes sp-walk { 50% { transform: translateY(-2px) rotate(-6deg); } }
@keyframes sp-shred { to { transform: translateY(-24px); opacity: 0; } }
@keyframes sp-pop { from { transform: scale(0.6); opacity: 0; } }
@keyframes sp-shake { 25% { transform: translateX(-3px); } 75% { transform: translateX(3px); } }
@media (prefers-reduced-motion: reduce) {
  .sp-walk, .sp-shred, .sp-pop, .sp-shake { animation: none; }
}
</style>
