<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { FOCUSES, type Focus, type Intensity } from '../model'
import { ownSquad } from '../season'
import { fitColor, useManager } from './context'

/** The week's training: how hard, and on what. Hard training makes players better and more tired, and hurts more. */
const { t } = useI18n()
const { career, act } = useManager()

// A copy: the career is changed in place, and the same object would not count as a change.
const training = computed(() => ({ ...career.value.training }))
const squad = computed(() => ownSquad(career.value))
const fitness = computed(() => Math.round(squad.value.reduce((sum, player) => sum + player.fit, 0) / Math.max(1, squad.value.length)))
const injured = computed(() => squad.value.filter((player) => player.inj > 0).length)
const tired = computed(() => squad.value.filter((player) => player.fit < 70 && player.inj === 0).length)
const FOCUS_ICONS: Record<Focus, string> = { balanced: '⚖️', fitness: '🫀', defence: '🛡️', attack: '🎯', passing: '🔁', tactics: '🧠' }

function setIntensity(intensity: Intensity) {
  act((c) => { c.training.intensity = intensity })
}
function setFocus(focus: Focus) {
  act((c) => { c.training.focus = focus })
}
</script>

<template>
  <section class="grid gap-3 pb-2" data-training>
    <h2 class="m-0 text-lg font-black">{{ t('games.manager.screens.training') }}</h2>
    <div class="grid grid-cols-3 gap-2 text-center">
      <div class="border-2 border-foreground bg-card p-1.5 shadow-[2px_2px_0_var(--hard-shadow)]"><div class="text-xs font-bold uppercase">{{ t('games.manager.avgFitness') }}</div><div class="font-mono text-2xl font-black" :style="{ color: fitColor(fitness) }">{{ fitness }}</div></div>
      <div class="border-2 border-foreground bg-card p-1.5 shadow-[2px_2px_0_var(--hard-shadow)]"><div class="text-xs font-bold uppercase">{{ t('games.manager.tired') }}</div><div class="font-mono text-2xl font-black">{{ tired }}</div></div>
      <div class="border-2 border-foreground bg-card p-1.5 shadow-[2px_2px_0_var(--hard-shadow)]"><div class="text-xs font-bold uppercase">{{ t('games.manager.injured') }}</div><div class="font-mono text-2xl font-black">🚑 {{ injured }}</div></div>
    </div>

    <div>
      <h3 class="m-0 mb-1 text-sm font-black uppercase">{{ t('games.manager.intensityTitle') }}</h3>
      <div class="grid grid-cols-3 gap-1.5">
        <button v-for="level in ([0, 1, 2] as const)" :key="level" type="button" class="border-2 p-2 text-left" :class="training.intensity === level ? 'border-foreground bg-primary/30 shadow-[3px_3px_0_var(--hard-shadow)]' : 'border-foreground/30 bg-card'" :data-intensity="level" @click="setIntensity(level)">
          <div class="text-lg">{{ ['🧘', '🏃', '🔥'][level] }}</div>
          <div class="text-sm font-black">{{ t(`games.manager.intensity.${level}.name`) }}</div>
          <div class="text-xs">{{ t(`games.manager.intensity.${level}.text`) }}</div>
        </button>
      </div>
    </div>

    <div>
      <h3 class="m-0 mb-1 text-sm font-black uppercase">{{ t('games.manager.focusTitle') }}</h3>
      <div class="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        <button v-for="focus in FOCUSES" :key="focus" type="button" class="border-2 p-2 text-left" :class="training.focus === focus ? 'border-foreground bg-primary/30 shadow-[3px_3px_0_var(--hard-shadow)]' : 'border-foreground/30 bg-card'" :data-focus="focus" @click="setFocus(focus)">
          <div class="text-sm font-black">{{ FOCUS_ICONS[focus] }} {{ t(`games.manager.focus.${focus}.name`) }}</div>
          <div class="text-xs">{{ t(`games.manager.focus.${focus}.text`) }}</div>
        </button>
      </div>
    </div>
    <p class="m-0 text-xs text-muted-foreground">{{ t('games.manager.trainingHint') }}</p>
  </section>
</template>
