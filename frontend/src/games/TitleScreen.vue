<script setup lang="ts">
import GameIcon from './GameIcon.vue'
import GameLogo from './GameLogo.vue'
import UiIcon from '../components/common/UiIcon.vue'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { musicOn, sfxOn, toggleMusic, toggleSfx } from './audio'
import { normalizeSeed } from './random'
import { currentChoice, gameSwitch, keepChoice, LEVELS, setGameSwitch, type GameInfo, type Level } from './registry'

/**
 * What a game opens on, before anything is dealt: its name and what it is about, the level (the
 * bots' strength at the card table) with what each changes, the language of a game with words,
 * and the way in: play, or a code, the stages, the high scores, how to play; at the card table its
 * rules and bots, or a table with others. With a game on hold behind it: back into that game, or a
 * new one; anything else that leaves the title ends the game on hold.
 */
const props = defineProps<{
  info: GameInfo
  level: Level
  language?: string
  /** The board's code (a shared link's too), which Play deals. */
  challenge?: string
  /** How long the game on hold has been played (e.g. 1:23); none while no game waits. */
  onHold?: string
  /** Whether another game of this one is kept on this device, which a game begun here replaces. */
  replacesSave?: boolean
  /** A run kept of the game this one goes on as once won (e.g. endless play): its name, and how long it has been played. */
  goOn?: { name: string; time: string }
  /** How the game is played by keys or touch, told here rather than beside the game. */
  controls?: string
  /** Whether the controls are open from the start, as they are over a game on hold. */
  showControls?: boolean
  /** Whether the game makes sounds, and whether it plays music: each gets its switch here. */
  effects?: boolean
  music?: boolean
}>()
const emit = defineEmits<{
  level: [level: Level]
  language: [code: string]
  play: []
  resume: []
  newGame: []
  share: []
  code: [seed: string]
  open: [what: 'help' | 'scores' | 'stages']
  rules: []
  goOn: []
  together: []
  /** Another choice of the code's options: the code that carries it. */
  choose: [seed: string]
}>()
const { t } = useI18n()

const codeOpen = ref(false)
/** The game's controls, opened under its buttons. */
const controlsOpen = ref(!!props.showControls)
const codeInput = ref('')
const codeError = ref(false)
function playCode() {
  const entered = normalizeSeed(codeInput.value)
  codeError.value = !entered
  if (entered) emit('code', entered)
}

/** A language as it calls itself, e.g. Deutsch. */
function languageName(code: string) {
  try {
    const name = new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? code
    return name.charAt(0).toLocaleUpperCase(code) + name.slice(1)
  } catch {
    return code
  }
}

/**
 * A table game whose rules, as last set on this device, have no bots (Bingo's calculator): the bots'
 * strength means nothing then. Read from the table's kept settings, without loading the table.
 */
const withoutBots = (() => {
  if (!props.info.table) return false
  try {
    const kept = JSON.parse(localStorage.getItem('playlog.cards.settings') ?? 'null') as { options?: Record<string, Record<string, unknown>> } | null
    return kept?.options?.[props.info.id]?.mode === 'calculator'
  } catch {
    return false
  }
})()

/** The game's own switches, as kept on this device; a game on hold keeps what it was begun with. */
const switches = ref<Record<string, boolean>>(Object.fromEntries((props.info.switches ?? []).map(name => [name, gameSwitch(props.info.id, name)])))
function flip(name: string) {
  switches.value = { ...switches.value, [name]: !switches.value[name] }
  setGameSwitch(props.info.id, name, switches.value[name]!)
}

/** What the code chose (none for a code that carries no choice), and choosing another, which deals a new code. */
const chosen = props.info.choices && props.challenge ? props.info.choices.read(props.challenge) : undefined
function choose(name: string, value: string) {
  const choice = { ...currentChoice(props.info, props.challenge), [name]: value }
  keepChoice(props.info, choice)
  emit('choose', props.info.choices!.deal(choice))
}

const LEVEL_SIGNS: Record<Level, string> = { easy: '▰▱▱', medium: '▰▰▱', hard: '▰▰▰' }
</script>

<template>
  <div class="title mx-auto grid w-full max-w-lg content-start gap-4 py-3 short:max-w-3xl short:grid-cols-2 short:gap-x-6 short:py-1 lg:min-h-full lg:max-w-4xl lg:grid-cols-2 lg:content-center lg:gap-x-10 lg:py-6" data-title-screen>
    <div class="grid content-start justify-items-center gap-2 text-center short:row-span-2 short:self-center lg:row-span-2 lg:self-center">
      <GameLogo :game="info.id" class="title-icon size-24 border-2 border-foreground shadow-[6px_6px_0_var(--hard-shadow)] sm:size-28 short:size-20" />
      <h2 class="m-0 mt-2 text-3xl font-black tracking-tight sm:text-4xl short:text-2xl">{{ t(`games.${info.id}.name`) }}</h2>
      <p class="m-0 max-w-sm text-sm text-muted-foreground">{{ t(`games.${info.id}.description`) }}</p>
      <!-- The board's code, to pass on: sharing sends the link that deals it. -->
      <div v-if="challenge" class="flex items-stretch gap-1.5">
        <p class="m-0 grid place-items-center border-2 border-dashed border-foreground/40 px-2 py-0.5 text-xs font-bold text-muted-foreground" data-challenge>
          <span>{{ t('games.code') }} <span class="font-mono text-foreground">{{ challenge }}</span></span>
        </p>
        <button type="button" class="border-2 border-foreground/70 bg-card px-2 text-xs font-bold hover:border-primary" data-title-share @click="emit('share')">↗ {{ t('games.share') }}</button>
      </div>
    </div>

    <div class="grid content-start gap-3">
      <fieldset v-if="!withoutBots" class="m-0 grid gap-1.5 border-0 p-0" data-title-levels>
        <legend class="mb-1.5 text-xs font-black tracking-wide text-muted-foreground uppercase">{{ info.table ? t('games.title.botStrength') : t('games.level') }}</legend>
        <div class="grid grid-cols-3 gap-2">
          <button
            v-for="option in LEVELS"
            :key="option"
            type="button"
            class="grid justify-items-center gap-0.5 border-2 px-1 py-2 font-black"
            :class="option === level ? 'border-foreground bg-primary text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)]' : 'border-foreground/30 bg-card hover:border-foreground'"
            :aria-pressed="option === level"
            :data-level="option"
            @click="emit('level', option)"
          >
            <span class="font-mono text-xs tracking-tighter" aria-hidden="true">{{ LEVEL_SIGNS[option] }}</span>
            <span class="text-sm">{{ t(`games.levels.${option}`) }}</span>
          </button>
        </div>
        <p class="m-0 min-h-10 text-xs text-muted-foreground" data-level-hint>{{ t(`games.${info.id}.guide.${level}`) }}</p>
      </fieldset>

      <fieldset v-for="option in info.choices?.options ?? []" :key="option.name" class="m-0 grid gap-1.5 border-0 p-0" :data-title-choice="option.name">
        <legend class="mb-1.5 text-xs font-black tracking-wide text-muted-foreground uppercase">{{ t(`games.${info.id}.choice.${option.name}.label`) }}</legend>
        <div class="grid gap-2" :style="{ gridTemplateColumns: `repeat(${option.values.length > 6 ? Math.ceil(option.values.length / 2) : option.values.length}, minmax(0, 1fr))` }">
          <button
            v-for="value in option.values"
            :key="value"
            type="button"
            class="grid justify-items-center gap-0.5 border-2 px-1 py-1.5 font-black"
            :class="chosen?.[option.name] === value ? 'border-foreground bg-primary text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)]' : 'border-foreground/30 bg-card hover:border-foreground'"
            :aria-pressed="chosen?.[option.name] === value"
            :data-choice="value"
            @click="chosen?.[option.name] !== value && choose(option.name, value)"
          >
            <span class="text-lg leading-none" aria-hidden="true">{{ option.icons[value] }}</span>
            <span class="text-xs">{{ t(`games.${info.id}.choice.${option.name}.${value}`) }}</span>
          </button>
        </div>
      </fieldset>

      <div v-for="name in info.switches ?? []" :key="name" class="flex items-center justify-between gap-3 border-2 px-3 py-2" :class="switches[name] ? 'border-foreground bg-card shadow-[3px_3px_0_var(--hard-shadow)]' : 'border-foreground/30 bg-card'" :data-title-switch="name">
        <span class="grid gap-0.5">
          <span class="text-sm font-black">{{ t(`games.${info.id}.switches.${name}.name`) }}</span>
          <span class="text-xs text-muted-foreground">{{ t(`games.${info.id}.switches.${name}.hint`) }}</span>
        </span>
        <button
          type="button"
          role="switch"
          class="relative h-6 w-11 shrink-0 border-2 border-foreground/70 transition"
          :class="switches[name] ? 'bg-primary' : 'bg-muted'"
          :aria-checked="switches[name]"
          :aria-label="t(`games.${info.id}.switches.${name}.name`)"
          @click="flip(name)"
        ><span class="absolute top-0.5 size-4 bg-foreground transition-all" :class="switches[name] ? 'left-[1.4rem]' : 'left-0.5'" /></button>
      </div>

      <div v-if="info.languages" class="flex items-center gap-2" role="group" :aria-label="t('games.wordLanguage')">
        <span class="text-xs font-black tracking-wide text-muted-foreground uppercase">{{ t('games.wordLanguage') }}</span>
        <button
          v-for="option in info.languages"
          :key="option"
          type="button"
          class="h-8 border-2 px-2.5 text-sm font-bold"
          :class="option === language ? 'border-foreground bg-primary text-primary-foreground' : 'border-foreground/30 bg-card hover:border-foreground'"
          :aria-pressed="option === language"
          :data-language="option"
          @click="option !== language && emit('language', option)"
        >{{ languageName(option) }}</button>
      </div>

      <!-- A game on hold: back into it first, a new one beside. -->
      <template v-if="onHold">
        <p class="m-0 text-center text-xs font-bold text-muted-foreground" data-on-hold><GameIcon name="pause" /> {{ t('games.title.onHold', { time: onHold }) }}</p>
        <div class="grid grid-cols-[2fr_1fr] gap-2">
          <button type="button" class="play h-14 border-2 border-foreground bg-primary text-xl font-black text-primary-foreground shadow-[5px_5px_0_var(--hard-shadow)] transition-transform hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-[2px_2px_0_var(--hard-shadow)]" data-title-resume @click="emit('resume')">
            ▶ {{ t('games.title.resume') }}
            <kbd class="ml-1 align-middle font-mono text-xs font-bold opacity-70 [@media(pointer:coarse)]:hidden" data-resume-key>Esc</kbd>
          </button>
          <button type="button" class="h-14 border-2 border-foreground/70 bg-card px-2 font-black hover:border-primary" data-title-new-game @click="emit('newGame')">{{ t('games.newGame') }}</button>
        </div>
      </template>
      <button v-else type="button" class="play h-14 border-2 border-foreground bg-primary text-xl font-black text-primary-foreground shadow-[5px_5px_0_var(--hard-shadow)] transition-transform hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-[2px_2px_0_var(--hard-shadow)]" data-title-play @click="emit('play')">
        ▶ {{ t('games.title.play') }}
      </button>
      <button v-if="goOn" type="button" class="h-11 border-2 border-foreground/70 bg-card px-2 font-black hover:border-primary" data-title-go-on @click="emit('goOn')">
        ▶ {{ t('games.title.goOn', goOn) }}
      </button>
      <p v-if="replacesSave && !onHold" class="m-0 text-center text-xs text-muted-foreground" data-replaces-save><UiIcon name="save" /> {{ t('games.title.replacesSave') }}</p>

      <div v-if="effects || music" class="grid gap-2 text-sm font-bold" :class="effects && music ? 'grid-cols-2' : ''" data-title-sound>
        <button v-if="effects" type="button" class="flex h-10 items-center justify-center gap-1.5 border-2 bg-card px-2" :class="sfxOn ? 'border-foreground shadow-[3px_3px_0_var(--hard-shadow)]' : 'border-foreground/30 text-muted-foreground'" :aria-pressed="sfxOn" data-title-effects @click="toggleSfx">
          <UiIcon :name="sfxOn ? 'soundOn' : 'soundOff'" /> {{ t('games.title.effects') }}
        </button>
        <button v-if="music" type="button" class="flex h-10 items-center justify-center gap-1.5 border-2 bg-card px-2" :class="musicOn ? 'border-foreground shadow-[3px_3px_0_var(--hard-shadow)]' : 'border-foreground/30 text-muted-foreground'" :aria-pressed="musicOn" data-title-music @click="toggleMusic">
          <UiIcon name="music" :class="musicOn ? '' : 'opacity-50'" /> {{ t('games.title.music') }}
        </button>
      </div>

      <div class="grid grid-cols-2 gap-2 text-sm font-bold sm:grid-cols-3">
        <button type="button" class="h-10 border-2 border-foreground/70 bg-card px-2 hover:border-primary" data-title-help @click="emit('open', 'help')">? {{ t('games.howToPlay') }}</button>
        <template v-if="info.table">
          <button type="button" class="h-10 border-2 border-foreground/70 bg-card px-2 hover:border-primary" data-title-rules @click="emit('rules')"><UiIcon name="gear" /> {{ t('games.title.rules') }}</button>
          <button type="button" class="h-10 border-2 border-foreground/70 bg-card px-2 hover:border-primary" data-title-together @click="emit('together')"><UiIcon name="people" /> {{ t('games.title.together') }}</button>
        </template>
        <button v-if="info.highScores" type="button" class="h-10 border-2 border-foreground/70 bg-card px-2 hover:border-primary" data-title-scores @click="emit('open', 'scores')"><UiIcon name="trophy" /> {{ t('games.highScores.title') }}</button>
        <button v-if="info.editor" type="button" class="h-10 border-2 border-foreground/70 bg-card px-2 hover:border-primary" data-title-stages @click="emit('open', 'stages')"><UiIcon name="stack" /> {{ t('games.stages.title') }}</button>
        <button v-if="controls" type="button" class="h-10 border-2 bg-card px-2 hover:border-primary" :class="controlsOpen ? 'border-primary' : 'border-foreground/70'" :aria-expanded="controlsOpen" data-title-controls-open @click="controlsOpen = !controlsOpen"><UiIcon name="pad" /> {{ t('games.title.controls') }}</button>
        <button v-if="info.seeded" type="button" class="h-10 border-2 bg-card px-2 hover:border-primary" :class="codeOpen ? 'border-primary' : 'border-foreground/70'" :aria-expanded="codeOpen" data-title-code @click="codeOpen = !codeOpen"># {{ t('games.enterCode') }}</button>
      </div>
      <p v-if="controls && controlsOpen" class="m-0 border-2 border-dashed border-foreground/40 px-2.5 py-1.5 text-xs" data-title-controls>{{ controls }}</p>
      <form v-if="codeOpen" class="flex gap-2" @submit.prevent="playCode">
        <input v-model="codeInput" class="h-10 min-w-0 flex-1 border-2 border-foreground/70 bg-background px-2 font-mono uppercase" autocomplete="off" spellcheck="false" maxlength="16" :aria-label="t('games.enterCode')" data-title-code-input />
        <button type="submit" class="h-10 border-2 border-foreground bg-primary px-3 font-black text-primary-foreground">{{ t('games.playCode') }}</button>
      </form>
      <p v-if="codeError" class="m-0 text-xs text-destructive">{{ t('games.invalidCode') }}</p>
    </div>
  </div>
</template>

<style scoped>
.title-icon { animation: title-in 0.45s cubic-bezier(0.2, 0.8, 0.3, 1.3); }
@keyframes title-in { from { transform: translateY(-0.75rem) rotate(-6deg) scale(0.85); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .title-icon { animation: none; } }
</style>
