<script setup lang="ts">
import { vTooltip } from '@/directives/tooltip'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { overall, type Player } from '../model'
import { NATION_FLAGS } from '../names'
import { bansOf, COMP_ICONS, fitColor, formIcon, ovrColor, POS_COLORS, promise, useManager } from './context'

/** One player in a list: position, nation, name, age, overall, promise, fitness, mood and what keeps him out. */
const props = defineProps<{ player: Player; extra?: string }>()
const emit = defineEmits<{ open: [] }>()
const { t } = useI18n()
const { career } = useManager()
const ovr = computed(() => overall(props.player))
const stars = computed(() => promise(career.value, props.player))
const inEleven = computed(() => career.value.tactics.eleven.includes(props.player.id))
const listed = computed(() => career.value.listed.includes(props.player.id))
</script>

<template>
  <button type="button" class="flex w-full items-center gap-1.5 border-2 border-foreground/30 bg-card px-1.5 py-1 text-left text-sm hover:border-foreground" :data-player="player.id" @click="emit('open')">
    <span class="w-7 shrink-0 border border-foreground/70 text-center text-[0.65rem] font-black text-white" :style="{ background: POS_COLORS[player.pos] }">{{ t(`games.manager.pos.${player.pos}`) }}</span>
    <span class="shrink-0 text-base leading-none" v-tooltip="t(`games.manager.nations.${player.nat}`)">{{ NATION_FLAGS[player.nat] }}</span>
    <span class="min-w-0 flex-1 truncate font-bold">
      <span v-if="inEleven && player.club === career.clubId" class="mr-0.5 text-primary" v-tooltip="t('games.manager.inEleven')">●</span>{{ player.name }}
      <span class="font-normal text-muted-foreground">{{ player.age }}</span>
    </span>
    <span v-if="extra" class="shrink-0 text-xs font-bold">{{ extra }}</span>
    <span v-if="player.inj" class="shrink-0 text-xs" v-tooltip="t('games.manager.injuredFor', { weeks: player.inj }, player.inj)">🚑{{ player.inj }}</span>
    <span v-for="entry in bansOf(player)" :key="entry.comp" class="shrink-0 text-xs" v-tooltip="t(`games.manager.bannedIn.${entry.comp}`, { count: entry.count }, entry.count)" :data-ban="entry.comp">🟥{{ COMP_ICONS[entry.comp] }}{{ entry.count }}</span>
    <span v-if="player.snub" class="shrink-0 text-xs" v-tooltip="t('games.manager.snubbed', { count: player.snub })">😤</span>
    <span v-if="listed" class="shrink-0 text-xs" v-tooltip="t('games.manager.listed')">🏷️</span>
    <span v-if="player.club === career.clubId && player.con <= 1" class="shrink-0 border border-amber-600 bg-amber-400/30 px-1 text-[0.6rem] font-black uppercase" v-tooltip="t('games.manager.contractEnds')" data-contract-ends>📝 {{ t('games.manager.contractEndsShort') }}</span>
    <span class="shrink-0 text-xs leading-none">{{ formIcon(player.form) }}</span>
    <span class="h-2 w-8 shrink-0 border border-foreground/50 bg-muted" v-tooltip="`${Math.round(player.fit)}%`"><span class="block h-full" :style="{ width: `${player.fit}%`, background: fitColor(player.fit) }" /></span>
    <span v-if="stars" class="w-9 shrink-0 text-right text-[0.6rem] leading-none text-amber-500">{{ '★'.repeat(stars) }}</span>
    <span class="w-7 shrink-0 text-right font-mono font-black tabular-nums" :style="{ color: ovrColor(ovr) }">{{ ovr }}</span>
  </button>
</template>
