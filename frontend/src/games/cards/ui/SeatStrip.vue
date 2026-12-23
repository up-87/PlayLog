<script setup lang="ts">
import GameIcon from '../../GameIcon.vue'
import { vTooltip } from '@/directives/tooltip'
import { computed, inject, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { SEAT_NOTES, SEAT_STRIPS, seatNotes, type SeatNote } from './tableLog'
import type { Seat } from '../engine/types'

/**
 * The players around the table, the one to move highlighted: name, bot or autopilot, and what the
 * game shows of them in the [detail] slot (cards held, tokens, points); with [others], only the
 * other players, where the board shows the player's own seat itself.
 */
const props = defineProps<{ seats: Seat[]; you: number; current?: number | number[]; out?: (boolean | undefined)[]; autopilot?: number[]; dealer?: number; others?: boolean }>()
const { t } = useI18n()
// The seat that just moved says what it did in a line under its cards, instead of a line of text over the table.
const notes = inject(SEAT_NOTES, ref<Record<number, SeatNote>>({}))
const strips = inject(SEAT_STRIPS, ref(0))
onMounted(() => { strips.value++ })
onBeforeUnmount(() => { strips.value-- })
const isCurrent = (current: number | number[] | undefined, seat: number) => (Array.isArray(current) ? current.includes(seat) : current === seat)
/**
 * Each seat's last move, as long as it is not that seat's turn again (then it is acting, and its
 * line is empty): the latest move in full, every older one fainter.
 */
const FADE = [1, 0.55, 0.35, 0.22]
const shown = computed(() => {
  if (!seatNotes.on) return {} as Record<number, SeatNote & { opacity: number }>
  const order = Object.entries(notes.value)
    .filter(([seat]) => !isCurrent(props.current, Number(seat)))
    .sort(([, a], [, b]) => b.seq - a.seq)
  return Object.fromEntries(order.map(([seat, note], rank) => [Number(seat), { ...note, opacity: FADE[Math.min(rank, FADE.length - 1)]! }])) as Record<number, SeatNote & { opacity: number }>
})
/** Many seats (four or more shown): narrower, their cards smaller, so they take two rows at most on a phone. */
const compact = computed(() => props.seats.length - (props.others && props.you >= 0 ? 1 : 0) >= 4)
</script>

<template>
  <ol class="m-0 flex list-none flex-wrap justify-center gap-1.5 p-0" data-seats>
    <template v-for="(seat, index) in seats" :key="seat.id">
    <li
      v-if="!others || index !== you"
      class="seat relative flex flex-col items-center border-2 py-1 text-center text-xs"
      :class="[compact ? 'compact w-[4.6rem] px-1' : 'w-[7rem] px-2', isCurrent(current, index) ? 'turn border-foreground bg-primary text-primary-foreground' : 'border-foreground/25 bg-card', out?.[index] ? 'opacity-45' : '', index === you ? 'ring-2 ring-foreground/60' : '']"
      :data-seat="index"
      :aria-current="isCurrent(current, index) ? 'true' : undefined"
    >
      <span class="flex max-w-full items-center gap-1 truncate font-black" :class="compact ? 'text-xs' : 'text-sm'">
        <span v-if="dealer === index" class="grid size-4 place-items-center rounded-full bg-foreground text-[0.6rem] text-background" v-tooltip="t('games.cards.dealer')">D</span>
        <span class="truncate" v-tooltip="seat.name">{{ seat.name }}</span>
        <span v-if="seat.bot && !compact" v-tooltip="t('games.cards.bot')"><GameIcon name="bot" /></span>
        <span v-else-if="autopilot?.includes(index)" v-tooltip="t('games.cards.autopilot')"><GameIcon name="signal" /></span>
      </span>
      <span v-if="index === you" class="text-[0.65rem] font-bold uppercase opacity-70">{{ t('games.cards.you') }}</span>
      <slot name="detail" :seat="index" />
      <!-- The last move: a line of its own under the cards, always the same height, so it hides nothing and the seat never jumps. -->
      <span v-if="seatNotes.on" class="note-line relative w-full overflow-hidden" :class="compact ? 'h-[0.9rem] text-[0.58rem] leading-[0.9rem] tracking-tight' : 'h-4 text-[0.7rem] leading-4'" aria-hidden="true">
        <Transition name="note">
          <span v-if="shown[index]" :key="shown[index].seq" :style="{ opacity: shown[index].opacity }" class="note absolute inset-0 truncate leading-[inherit] font-black" :data-latest="shown[index].opacity === 1 || undefined" data-seat-note>{{ shown[index].text }}</span>
        </Transition>
      </span>
    </li>
    </template>
  </ol>
</template>

<style scoped>
.seat { transition: background-color 0.2s, transform 0.2s; }
.turn { transform: translateY(-2px); box-shadow: 3px 3px 0 var(--hard-shadow); }
/* Narrow seats: the cards held as a smaller fan; a sticker on them (a call) keeps to its sign, so it stays inside its seat. */
.compact :deep(.backs) { zoom: 0.62; }
.compact :deep(.sticker-label) { display: none; }
/* Older, it fades by steps; a new one drops in. */
.note { transition: opacity 0.4s; }
.note-enter-active { transition: transform 0.2s cubic-bezier(0.2, 0.8, 0.3, 1.3), opacity 0.2s; }
.note-leave-active { transition: opacity 0.2s; }
.note-enter-from { opacity: 0; transform: translateY(-0.4rem); }
.note-leave-to { opacity: 0; }
@media (prefers-reduced-motion: reduce) { .note, .note-enter-active, .note-leave-active { transition: none; } }
</style>
<style scoped>
/* Cards a player holds overlap, so a hand of five stays inside its seat. */
.seat :deep(.playing-card.small + .playing-card.small) { margin-left: calc(var(--w) * -0.35); }
</style>
