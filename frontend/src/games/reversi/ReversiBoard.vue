<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { PLAYER_COLORS } from '../duel/duel'
import { legalMoves, SIZE } from './logic'

/**
 * The Reversi board, on its own page and at the table alike: discs that flip over in 3D, one after
 * another outward from the disc placed; where the player to move may place, a faint dot.
 */
const props = defineProps<{ board: readonly number[]; turn?: number; canPlay: boolean; last?: number }>()
const emit = defineEmits<{ play: [cell: number] }>()
const { t } = useI18n()
const hints = computed(() => (props.canPlay && props.turn ? new Set(legalMoves(props.board, props.turn)) : new Set<number>()))
/** A disc farther from the one placed turns a little later. */
function delay(cell: number) {
  if (props.last === undefined) return '0ms'
  const distance = Math.max(Math.abs((cell % SIZE) - (props.last % SIZE)), Math.abs(Math.floor(cell / SIZE) - Math.floor(props.last / SIZE)))
  return `${distance * 70}ms`
}
</script>

<template>
  <div class="reversi-board grid aspect-square w-full grid-cols-8 gap-[2px] border-2 border-foreground/80 p-[2px] select-none" role="grid" :aria-label="t('games.reversi.board')">
    <button
      v-for="(value, cell) in board"
      :key="cell"
      type="button"
      class="reversi-cell relative min-h-0 min-w-0"
      :disabled="!hints.has(cell)"
      :aria-label="value ? t('games.reversi.disc', { player: value }) : t('games.reversi.cell', { cell: cell + 1 })"
      :data-cell="cell"
      :data-disc="value || undefined"
      @click="emit('play', cell)"
    >
      <span v-if="value" class="disc absolute inset-[10%]" :class="{ placed: cell === last }" :style="{ transform: `rotateY(${value === 1 ? 0 : 180}deg)`, transitionDelay: delay(cell) }">
        <span class="face" :style="{ background: PLAYER_COLORS[0] }" />
        <span class="face back" :style="{ background: PLAYER_COLORS[1] }" />
      </span>
      <span v-else-if="hints.has(cell)" class="hint absolute inset-[38%]" :style="{ background: PLAYER_COLORS[turn! - 1] }" aria-hidden="true" />
    </button>
  </div>
</template>

<style scoped>
.reversi-board { background: #0b3d22; box-shadow: 4px 4px 0 var(--hard-shadow); }
.reversi-cell { background: #17803f; perspective: 400px; }
.reversi-cell:not(:disabled):hover { background: #1f9a4d; }
.disc { transform-style: preserve-3d; transition: transform 380ms cubic-bezier(0.4, 0, 0.3, 1.3); }
.face { position: absolute; inset: 0; border: 2px solid rgb(0 0 0 / 0.65); border-radius: 50%; backface-visibility: hidden; -webkit-backface-visibility: hidden; box-shadow: inset -3px -3px 0 rgb(0 0 0 / 0.25), inset 3px 3px 0 rgb(255 255 255 / 0.35); }
.face.back { transform: rotateY(180deg); }
.placed { animation: reversi-drop 220ms cubic-bezier(0.2, 0.8, 0.3, 1.3); }
.hint { border-radius: 50%; opacity: 0.45; }
@keyframes reversi-drop { from { scale: 1.5; opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .disc { transition: none; } .placed { animation: none; } }
</style>
