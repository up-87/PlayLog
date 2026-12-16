<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import BingoBall from './BingoBall.vue'
import { BALL_COLORS, BALL_HEX } from '../../games/bingo-cards'

/** Every ball drawn, on a board of 90 in rows of 15, one colour a row; the last ball large in the middle. */
const props = defineProps<{ drawn: number[]; limit: number }>()
const { t } = useI18n()
const out = computed(() => new Set(props.drawn))
const last = computed(() => props.drawn[props.drawn.length - 1])
const row = (block: number) => Array.from({ length: 15 }, (_, i) => block * 15 + i + 1)
</script>

<template>
  <div class="grid h-full min-h-0 content-center gap-1 overflow-hidden" data-bingo-balls>
    <template v-for="block in [0, 1, 2, 3, 4, 5]" :key="block">
      <div v-if="block === 3" class="grid place-items-center py-1 short:py-0">
        <BingoBall v-if="last" :key="last" :n="last" size="min(26vw, 22svh, 8rem)" plop />
        <span v-else class="py-6 text-sm text-muted-foreground">{{ t('games.bingo.noBallYet') }}</span>
        <span class="mt-1 text-xs font-bold text-muted-foreground tabular-nums" data-drawn-count>
          {{ t('games.bingo.drawnCount', { count: drawn.length }) }}<template v-if="limit > 0"> · 💰 {{ t('games.bingo.jackpotUntil', { limit }) }}</template>
        </span>
      </div>
      <div class="grid grid-cols-[repeat(15,minmax(0,1fr))] gap-px" :data-block="BALL_COLORS[block]">
        <span
          v-for="n in row(block)"
          :key="n"
          class="grid aspect-square place-items-center rounded-full text-[clamp(0.55rem,2.6vw,0.95rem)] font-black tabular-nums short:text-[clamp(0.55rem,2.6svh,0.9rem)]"
          :class="out.has(n) ? 'text-white shadow-[1px_1px_0_var(--hard-shadow)]' : 'text-muted-foreground/60'"
          :style="out.has(n) ? { background: BALL_HEX[BALL_COLORS[block]!] } : { boxShadow: `inset 0 0 0 1px ${BALL_HEX[BALL_COLORS[block]!]}55` }"
          :data-drawn="out.has(n) || undefined"
        >{{ n }}</span>
      </div>
    </template>
  </div>
</template>
