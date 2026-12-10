<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { Seat } from '../engine/types'

/**
 * The players around the table, the one to move highlighted: name, bot or autopilot, and what the
 * game shows of them in the [detail] slot (cards held, tokens, points); with [others], only the
 * other players, where the board shows the player's own seat itself.
 */
defineProps<{ seats: Seat[]; you: number; current?: number | number[]; out?: (boolean | undefined)[]; autopilot?: number[]; dealer?: number; others?: boolean }>()
const { t } = useI18n()
const isCurrent = (current: number | number[] | undefined, seat: number) => (Array.isArray(current) ? current.includes(seat) : current === seat)
</script>

<template>
  <ol class="m-0 flex list-none flex-wrap justify-center gap-1.5 p-0" data-seats>
    <template v-for="(seat, index) in seats" :key="seat.id">
    <li
      v-if="!others || index !== you"
      class="seat flex min-w-[5.5rem] max-w-[10rem] flex-col items-center border-2 px-2 py-1 text-center text-xs"
      :class="[isCurrent(current, index) ? 'turn border-foreground bg-primary text-primary-foreground' : 'border-foreground/25 bg-card', out?.[index] ? 'opacity-45' : '', index === you ? 'ring-2 ring-foreground/60' : '']"
      :data-seat="index"
      :aria-current="isCurrent(current, index) ? 'true' : undefined"
    >
      <span class="flex max-w-full items-center gap-1 truncate text-sm font-black">
        <span v-if="dealer === index" class="grid size-4 place-items-center rounded-full bg-foreground text-[0.6rem] text-background" :title="t('games.cards.dealer')">D</span>
        <span class="truncate">{{ seat.name }}</span>
        <span v-if="seat.bot" :title="t('games.cards.bot')">🤖</span>
        <span v-else-if="autopilot?.includes(index)" :title="t('games.cards.autopilot')">📡</span>
      </span>
      <span v-if="index === you" class="text-[0.65rem] font-bold uppercase opacity-70">{{ t('games.cards.you') }}</span>
      <slot name="detail" :seat="index" />
    </li>
    </template>
  </ol>
</template>

<style scoped>
.seat { transition: background-color 0.2s, transform 0.2s; }
.turn { transform: translateY(-2px); box-shadow: 3px 3px 0 var(--hard-shadow); }
</style>
<style scoped>
/* Cards a player holds overlap, so a hand of five stays inside its seat. */
.seat :deep(.playing-card.small + .playing-card.small) { margin-left: calc(var(--w) * -0.35); }
</style>
