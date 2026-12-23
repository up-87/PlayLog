<script setup lang="ts">
import GameIcon from '../../GameIcon.vue'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { available, banIn, FORMATION_NAMES, type Player, overall, playerById, ratingAt, slotsOf, squadOf, type Formation, type Mentality } from '../model'
import { nextComp, pickTeam } from '../season'
import { COMP_ICONS, fitColor, ovrColor, POS_COLORS, useManager } from './context'
import { slotPlaces } from './pitch'

/** The line-up: formation, mentality, who plays where; a tap on a place, then on a player, puts him there. */
const { t } = useI18n()
const { career, act, showPlayer } = useManager()

// A copy: the career is changed in place, and the same object would not count as a change.
const tactics = computed(() => ({ ...career.value.tactics }))
const slots = computed(() => slotsOf(tactics.value.formation))
const places = computed(() => slotPlaces(tactics.value.formation))
const squad = computed(() => squadOf(career.value, career.value.clubId))
const picked = ref<number>()
/** Bans count for the competition of the next match. */
const comp = computed(() => nextComp(career.value))
const free = (player: Player) => available(player, comp.value)
const others = computed(() => squad.value.filter((player) => !tactics.value.eleven.includes(player.id)).sort((a, b) => Number(free(b)) - Number(free(a)) || overall(b) - overall(a)))

function setFormation(formation: Formation) {
  if (formation === tactics.value.formation) return
  act((c) => {
    c.tactics.formation = formation
    // A new shape has to be learnt.
    c.tactics.familiarity = Math.max(30, c.tactics.familiarity - 25)
    pickTeam(c, c.tactics.auto)
    if (!c.tactics.auto) c.tactics.eleven = c.tactics.eleven.slice(0, 11)
  })
}
function setMentality(mentality: Mentality) {
  act((c) => { c.tactics.mentality = mentality })
}
function best() {
  act((c) => {
    c.tactics.auto = true
    pickTeam(c, true)
  })
}
function tapSlot(index: number) {
  if (picked.value === undefined) {
    picked.value = index
    return
  }
  if (picked.value !== index) act((c) => {
    const eleven = [...c.tactics.eleven]
    ;[eleven[picked.value!], eleven[index]] = [eleven[index]!, eleven[picked.value!]!]
    c.tactics.eleven = eleven
    c.tactics.auto = false
  })
  picked.value = undefined
}
function tapPlayer(id: number) {
  const player = playerById(career.value, id)
  if (picked.value === undefined || !player || !free(player)) {
    showPlayer(id)
    return
  }
  const slot = picked.value
  act((c) => {
    c.tactics.eleven = c.tactics.eleven.map((placed, index) => (index === slot ? id : placed))
    c.tactics.bench = c.tactics.bench.filter((benched) => benched !== id)
    c.tactics.auto = false
    pickTeam(c)
  })
  picked.value = undefined
}
const at = (index: number) => playerById(career.value, tactics.value.eleven[index] ?? 0)
</script>

<template>
  <section class="grid gap-2 pb-2" data-tactics>
    <div class="flex flex-wrap gap-1">
      <button v-for="formation in FORMATION_NAMES" :key="formation" type="button" class="border-2 px-2 py-0.5 font-mono text-sm font-black" :class="tactics.formation === formation ? 'border-foreground bg-primary text-primary-foreground shadow-[2px_2px_0_var(--hard-shadow)]' : 'border-foreground/40 bg-card'" :data-formation="formation" @click="setFormation(formation)">{{ formation }}</button>
    </div>
    <div class="grid grid-cols-3 gap-1">
      <button v-for="m in ([0, 1, 2] as const)" :key="m" type="button" class="border-2 px-1 py-1 text-xs font-bold" :class="tactics.mentality === m ? 'border-foreground bg-foreground text-background' : 'border-foreground/40 bg-card'" :data-mentality="m" @click="setMentality(m)">{{ ['🛡️', '⚖️', '⚔️'][m] }} {{ t(`games.manager.mentality.${m}`) }}</button>
    </div>
    <div class="flex items-center gap-2 text-xs">
      <span class="font-bold">{{ t('games.manager.familiarity') }}</span>
      <span class="h-2.5 flex-1 border border-foreground/60 bg-muted"><span class="block h-full bg-primary" :style="{ width: `${tactics.familiarity}%` }" /></span>
      <button type="button" class="border-2 border-foreground px-2 py-0.5 font-bold" :class="tactics.auto ? 'bg-primary text-primary-foreground' : 'bg-card'" data-best-eleven @click="best"><GameIcon name="bot" /> {{ t('games.manager.bestEleven') }}</button>
    </div>

    <!-- The pitch, our goal at the bottom. -->
    <div class="pitch relative aspect-[4/3] w-full border-2 border-foreground" :aria-label="t('games.manager.lineup')">
      <div class="absolute inset-x-[30%] bottom-0 h-[14%] border-2 border-b-0 border-white/60" />
      <div class="absolute inset-x-[30%] top-0 h-[14%] border-2 border-t-0 border-white/60" />
      <div class="absolute inset-x-0 top-1/2 border-t-2 border-white/60" />
      <button
        v-for="(pos, index) in slots"
        :key="index"
        type="button"
        class="absolute flex w-[18%] -translate-x-1/2 -translate-y-1/2 flex-col items-center"
        :style="{ left: `${places[index]!.x}%`, top: `${places[index]!.y}%` }"
        :data-slot="index"
        @click="tapSlot(index)"
      >
        <span class="grid h-8 w-8 place-items-center border-2 font-mono text-xs font-black text-white shadow-[2px_2px_0_rgba(0,0,0,0.5)]" :class="picked === index ? 'border-primary ring-2 ring-primary' : 'border-white'" :style="{ background: POS_COLORS[pos] }">
          {{ at(index) ? Math.round(ratingAt(at(index)!, pos)) : '?' }}
        </span>
        <span class="mt-0.5 max-w-full truncate bg-black/60 px-1 text-[0.6rem] font-bold text-white">{{ at(index)?.name ?? t('games.manager.empty') }}</span>
        <span v-if="at(index)" class="h-1 w-8 bg-black/40"><span class="block h-full" :style="{ width: `${at(index)!.fit}%`, background: fitColor(at(index)!.fit) }" /></span>
      </button>
    </div>
    <p class="m-0 text-xs text-muted-foreground">{{ picked === undefined ? t('games.manager.tacticsHint') : t('games.manager.tacticsPicked') }}</p>

    <div class="grid gap-1">
      <button v-for="player in others" :key="player.id" type="button" class="flex items-center gap-1.5 border-2 px-1.5 py-1 text-left text-sm" :class="[free(player) ? 'border-foreground/30 bg-card' : 'border-foreground/10 bg-muted opacity-60', picked !== undefined && free(player) ? 'hover:border-primary' : '']" :data-reserve="player.id" @click="tapPlayer(player.id)">
        <span class="w-7 border border-foreground/70 text-center text-[0.65rem] font-black text-white" :style="{ background: POS_COLORS[player.pos] }">{{ t(`games.manager.pos.${player.pos}`) }}</span>
        <span class="min-w-0 flex-1 truncate font-bold">{{ tactics.bench.includes(player.id) ? '🪑 ' : '' }}{{ player.name }}</span>
        <span v-if="player.inj">🚑{{ player.inj }}</span><span v-if="banIn(player, comp)">🟥{{ COMP_ICONS[comp] }}{{ banIn(player, comp) }}</span>
        <span class="h-2 w-8 border border-foreground/50 bg-muted"><span class="block h-full" :style="{ width: `${player.fit}%`, background: fitColor(player.fit) }" /></span>
        <span class="w-7 text-right font-mono font-black" :style="{ color: ovrColor(picked !== undefined ? Math.round(ratingAt(player, slots[picked]!)) : overall(player)) }">{{ picked !== undefined ? Math.round(ratingAt(player, slots[picked]!)) : overall(player) }}</span>
      </button>
    </div>
  </section>
</template>

<style scoped>
.pitch { background: repeating-linear-gradient(0deg, #2f8f3a 0 12.5%, #2a8235 12.5% 25%); box-shadow: 4px 4px 0 var(--hard-shadow); }
</style>
