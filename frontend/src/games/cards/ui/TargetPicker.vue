<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { Seat } from '../engine/types'

/** Asks for a choice over the board: another player (with what the game shows of them) or a colour. */
defineProps<{ title: string; seats?: Seat[]; choices?: number[]; detail?: (seat: number) => string; colors?: readonly string[] }>()
const emit = defineEmits<{ pick: [value: number | string]; cancel: [] }>()
const { t } = useI18n()
const SWATCH: Record<string, string> = { red: 'bg-[#e2262f]', yellow: 'bg-[#ffc21a]', green: 'bg-[#1f9d55]', blue: 'bg-[#1e63d6]' }
</script>

<template>
  <div class="fixed inset-0 z-40 grid place-items-center bg-black/50 p-4" role="dialog" aria-modal="true" :aria-label="title" @click.self="emit('cancel')">
    <div class="grid w-full max-w-xs gap-2 border-2 border-foreground bg-card p-4 shadow-[6px_6px_0_var(--hard-shadow)]" data-picker>
      <strong class="text-base">{{ title }}</strong>
      <div v-if="colors" class="grid grid-cols-2 gap-2">
        <button v-for="color in colors" :key="color" type="button" class="h-16 border-2 border-foreground text-base font-black text-white [text-shadow:0_1px_2px_#000]" :class="SWATCH[color]" :data-pick-color="color" @click="emit('pick', color)">{{ t(`games.cards.colors.${color}`) }}</button>
      </div>
      <template v-else>
        <button v-for="seat in choices" :key="seat" type="button" class="flex items-center justify-between border-2 border-foreground/70 bg-background px-3 py-2 text-left font-bold hover:border-primary" :data-pick-seat="seat" @click="emit('pick', seat)">
          <span>{{ seats?.[seat]?.name }}</span>
          <span v-if="detail" class="text-sm text-muted-foreground">{{ detail(seat) }}</span>
        </button>
      </template>
      <button type="button" class="text-sm text-muted-foreground underline" @click="emit('cancel')">{{ t('games.cards.cancel') }}</button>
    </div>
  </div>
</template>
