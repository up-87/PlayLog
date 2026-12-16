<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { SEAT_NOTES, SEAT_STRIPS, type SeatNote } from './tableLog'
import type { Seat } from '../engine/types'

/**
 * The players around the table, the one to move highlighted: name, bot or autopilot, and what the
 * game shows of them in the [detail] slot (cards held, tokens, points); with [others], only the
 * other players, where the board shows the player's own seat itself.
 */
const props = defineProps<{ seats: Seat[]; you: number; current?: number | number[]; out?: (boolean | undefined)[]; autopilot?: number[]; dealer?: number; others?: boolean }>()
const { t } = useI18n()
// The seat that just moved says what it did in a bubble, instead of a line of text over the table.
const notes = inject(SEAT_NOTES, ref<Record<number, SeatNote>>({}))
const strips = inject(SEAT_STRIPS, ref(0))
onMounted(() => { strips.value++ })
onBeforeUnmount(() => { strips.value-- })
const isCurrent = (current: number | number[] | undefined, seat: number) => (Array.isArray(current) ? current.includes(seat) : current === seat)
/**
 * Each seat's last move, as long as it is not that seat's turn again (then it is acting, and its
 * bubble is empty): the latest move in full, every older one fainter.
 */
const FADE = [1, 0.55, 0.35, 0.22]
const shown = computed(() => {
  const order = Object.entries(notes.value)
    .filter(([seat]) => !isCurrent(props.current, Number(seat)))
    .sort(([, a], [, b]) => b.seq - a.seq)
  return Object.fromEntries(order.map(([seat, note], rank) => [Number(seat), { ...note, opacity: FADE[Math.min(rank, FADE.length - 1)]! }])) as Record<number, SeatNote & { opacity: number }>
})
</script>

<template>
  <ol class="m-0 flex list-none flex-wrap justify-center gap-1.5 p-0" data-seats>
    <template v-for="(seat, index) in seats" :key="seat.id">
    <li
      v-if="!others || index !== you"
      class="seat relative flex w-[7rem] flex-col items-center border-2 px-2 py-1 text-center text-xs"
      :class="[isCurrent(current, index) ? 'turn border-foreground bg-primary text-primary-foreground' : 'border-foreground/25 bg-card', out?.[index] ? 'opacity-45' : '', index === you ? 'ring-2 ring-foreground/60' : '', shown[index] ? (shown[index].opacity === 1 ? 'z-30' : 'z-20') : '']"
      :data-seat="index"
      :aria-current="isCurrent(current, index) ? 'true' : undefined"
    >
      <span class="flex max-w-full items-center gap-1 truncate text-sm font-black">
        <span v-if="dealer === index" class="grid size-4 place-items-center rounded-full bg-foreground text-[0.6rem] text-background" :title="t('games.cards.dealer')">D</span>
        <span class="truncate" :title="seat.name">{{ seat.name }}</span>
        <span v-if="seat.bot" :title="t('games.cards.bot')">🤖</span>
        <span v-else-if="autopilot?.includes(index)" :title="t('games.cards.autopilot')">📡</span>
      </span>
      <span v-if="index === you" class="text-[0.65rem] font-bold uppercase opacity-70">{{ t('games.cards.you') }}</span>
      <slot name="detail" :seat="index" />
      <!-- The seat with a bubble lies over what follows (the next row of seats, the table), so the bubble is never hidden behind it. -->
      <Transition name="bubble">
        <span v-if="shown[index]" :key="shown[index].seq" :style="{ opacity: shown[index].opacity }" class="bubble pointer-events-none absolute top-full left-1/2 z-10 mt-1 max-w-[11rem] -translate-x-1/2 truncate border-2 border-foreground bg-card px-1.5 py-0.5 text-[0.7rem] font-black text-foreground shadow-[2px_2px_0_var(--hard-shadow)]" aria-hidden="true" :data-latest="shown[index].opacity === 1 || undefined" data-seat-note>{{ shown[index].text }}</span>
      </Transition>
    </li>
    </template>
  </ol>
</template>

<style scoped>
.seat { transition: background-color 0.2s, transform 0.2s; }
.turn { transform: translateY(-2px); box-shadow: 3px 3px 0 var(--hard-shadow); }
/* A little tail up to the seat. */
.bubble::before { content: ''; position: absolute; top: -0.4rem; left: calc(50% - 0.3rem); border: 0.3rem solid transparent; border-bottom-color: var(--foreground); border-top: 0; }
/* Older, it fades by steps. */
.bubble { transition: opacity 0.4s; }
.bubble-enter-active { transition: transform 0.18s cubic-bezier(0.2, 0.8, 0.3, 1.3), opacity 0.18s; }
.bubble-leave-active { transition: opacity 0.3s; }
.bubble-enter-from { opacity: 0; transform: translateY(-0.3rem) scale(0.85); }
.bubble-leave-to { opacity: 0; }
@media (prefers-reduced-motion: reduce) { .bubble-enter-active, .bubble-leave-active { transition: none; } }
</style>
<style scoped>
/* Cards a player holds overlap, so a hand of five stays inside its seat. */
.seat :deep(.playing-card.small + .playing-card.small) { margin-left: calc(var(--w) * -0.35); }
</style>
