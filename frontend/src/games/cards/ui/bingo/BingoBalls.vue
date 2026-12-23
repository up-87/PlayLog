<script setup lang="ts">
import GameIcon from '../../../GameIcon.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import BingoBall from './BingoBall.vue'
import { BALL_COLORS, BALL_HEX } from '../../games/bingo-cards'

/**
 * Every ball drawn, on a board of 90 in rows of 15, one colour a row; the last ball large in the
 * middle. In the calculator each ball is a button: a tap draws it, a second tap takes it back.
 */
const props = defineProps<{ drawn: number[]; limit: number; pickable?: boolean }>()
const emit = defineEmits<{ pick: [n: number] }>()
const { t } = useI18n()
const out = computed(() => new Set(props.drawn))
const last = computed(() => props.drawn[props.drawn.length - 1])
const row = (block: number) => Array.from({ length: 15 }, (_, i) => block * 15 + i + 1)
</script>

<template>
  <div class="mx-auto grid h-full min-h-0 w-full max-w-4xl content-center gap-1 overflow-y-auto" data-bingo-balls>
    <template v-for="block in [0, 1, 2, 3, 4, 5]" :key="block">
      <div v-if="block === 3" class="grid place-items-center gap-1 py-1 short:py-0">
        <BingoBall v-if="last" :key="last" :n="last" size="min(24vw, 18svh, 8rem)" plop />
        <span v-else class="py-4 text-sm text-muted-foreground">{{ t(pickable ? 'games.bingo.calc.tapBalls' : 'games.bingo.noBallYet') }}</span>
        <span class="text-xs font-bold text-muted-foreground tabular-nums" data-drawn-count>
          {{ t('games.bingo.drawnCount', { count: drawn.length }) }}<template v-if="limit > 0"> · <GameIcon name="coin" /> {{ t('games.bingo.jackpotUntil', { limit }) }}</template>
        </span>
        <slot />
      </div>
      <div class="grid grid-cols-[repeat(15,minmax(0,1fr))] gap-px sm:gap-1" :data-block="BALL_COLORS[block]">
        <component
          :is="pickable ? 'button' : 'span'"
          v-for="n in row(block)"
          :key="n"
          :type="pickable ? 'button' : undefined"
          class="grid aspect-square w-full max-w-[7svh] place-items-center justify-self-center rounded-full text-[clamp(0.55rem,2.6vw,1rem)] font-black tabular-nums short:text-[clamp(0.55rem,2.6svh,0.9rem)]"
          :class="[out.has(n) ? 'text-white shadow-[1px_1px_0_var(--hard-shadow)]' : 'text-muted-foreground/60', pickable ? 'cursor-pointer hover:ring-2 hover:ring-foreground' : '']"
          :style="out.has(n) ? { background: BALL_HEX[BALL_COLORS[block]!] } : { boxShadow: `inset 0 0 0 1px ${BALL_HEX[BALL_COLORS[block]!]}55` }"
          :aria-pressed="pickable ? out.has(n) : undefined"
          :data-drawn="out.has(n) || undefined"
          :data-pick="pickable ? n : undefined"
          @click="pickable && emit('pick', n)"
        >{{ n }}</component>
      </div>
    </template>
  </div>
</template>
