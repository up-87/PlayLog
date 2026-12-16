<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { normalizeSeed } from './random'
import { LEVELS, type GameInfo, type Level } from './registry'

/**
 * What a game opens on, before anything is dealt: its name and what it is about, the level (the
 * bots' strength at the card table) with what each changes, the language of a game with words,
 * and the way in: play, or a code, the stages, the high scores, how to play; at the card table its
 * rules and bots, or a table with others.
 */
const props = defineProps<{
  info: GameInfo
  level: Level
  language?: string
  /** The board's code (a shared link's too), which Play deals. */
  challenge?: string
}>()
const emit = defineEmits<{
  level: [level: Level]
  language: [code: string]
  play: []
  code: [seed: string]
  open: [what: 'help' | 'scores' | 'stages']
  rules: []
  together: []
}>()
const { t } = useI18n()

const codeOpen = ref(false)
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

const LEVEL_SIGNS: Record<Level, string> = { easy: '▰▱▱', medium: '▰▰▱', hard: '▰▰▰' }
</script>

<template>
  <div class="title mx-auto grid w-full max-w-lg content-start gap-4 py-3 short:max-w-3xl short:grid-cols-2 short:gap-x-6 short:py-1" data-title-screen>
    <div class="grid content-start justify-items-center gap-2 text-center short:row-span-2 short:self-center">
      <span class="title-icon grid size-24 place-items-center border-2 border-foreground bg-primary text-6xl shadow-[6px_6px_0_var(--hard-shadow)] sm:size-28 short:size-20 short:text-5xl" aria-hidden="true">{{ info.icon }}</span>
      <h2 class="m-0 mt-2 text-3xl font-black tracking-tight sm:text-4xl short:text-2xl">{{ t(`games.${info.id}.name`) }}</h2>
      <p class="m-0 max-w-sm text-sm text-muted-foreground">{{ t(`games.${info.id}.description`) }}</p>
      <p v-if="challenge" class="m-0 border-2 border-dashed border-foreground/40 px-2 py-0.5 text-xs font-bold text-muted-foreground" data-challenge>
        {{ t('games.code') }} <span class="font-mono">{{ challenge }}</span>
      </p>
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

      <button type="button" class="play h-14 border-2 border-foreground bg-primary text-xl font-black text-primary-foreground shadow-[5px_5px_0_var(--hard-shadow)] transition-transform hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-[2px_2px_0_var(--hard-shadow)]" data-title-play @click="emit('play')">
        ▶ {{ t('games.title.play') }}
      </button>

      <div class="grid grid-cols-2 gap-2 text-sm font-bold sm:grid-cols-3">
        <button type="button" class="h-10 border-2 border-foreground/70 bg-card px-2 hover:border-primary" data-title-help @click="emit('open', 'help')">? {{ t('games.howToPlay') }}</button>
        <template v-if="info.table">
          <button type="button" class="h-10 border-2 border-foreground/70 bg-card px-2 hover:border-primary" data-title-rules @click="emit('rules')">⚙ {{ t('games.title.rules') }}</button>
          <button type="button" class="h-10 border-2 border-foreground/70 bg-card px-2 hover:border-primary" data-title-together @click="emit('together')">👥 {{ t('games.title.together') }}</button>
        </template>
        <button v-if="info.highScores" type="button" class="h-10 border-2 border-foreground/70 bg-card px-2 hover:border-primary" data-title-scores @click="emit('open', 'scores')">🏆 {{ t('games.highScores.title') }}</button>
        <button v-if="info.editor" type="button" class="h-10 border-2 border-foreground/70 bg-card px-2 hover:border-primary" data-title-stages @click="emit('open', 'stages')">🗂️ {{ t('games.stages.title') }}</button>
        <button v-if="info.seeded" type="button" class="h-10 border-2 bg-card px-2 hover:border-primary" :class="codeOpen ? 'border-primary' : 'border-foreground/70'" :aria-expanded="codeOpen" data-title-code @click="codeOpen = !codeOpen"># {{ t('games.enterCode') }}</button>
      </div>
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
