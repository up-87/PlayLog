<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { CARDS, stats, type Card } from './cards'

/** One card face: cost, name, icon and what it does, the numbers as they stand (with strength and weakness) when [damage] is given. */
const props = defineProps<{ card: Card; playable?: boolean; picked?: boolean; damage?: (base: number) => number }>()
const { t } = useI18n()
const s = computed(() => stats(props.card))
const def = computed(() => CARDS[props.card.id])
const lines = computed(() => {
  const each = s.value
  const out: string[] = []
  if (each.selfDamage) out.push(t('games.delve.fx.selfDamage', { n: each.selfDamage }))
  if (each.damage !== undefined) {
    const n = props.damage ? props.damage(each.damage) : each.damage
    out.push(t(`games.delve.fx.${each.all ? 'damageAll' : 'damage'}${each.hits && each.hits > 1 ? 'Hits' : ''}`, { n, hits: each.hits ?? 1 }))
  }
  if (each.execute) out.push(t('games.delve.fx.execute', { n: each.execute }))
  if (each.block) out.push(t('games.delve.fx.block', { n: each.block }))
  if (each.doubleBlock) out.push(t('games.delve.fx.doubleBlock'))
  if (each.heal) out.push(t('games.delve.fx.heal', { n: each.heal }))
  for (const status of ['weak', 'vulnerable', 'poison'] as const) if (each[status]) out.push(t(each.all ? `games.delve.fx.${status}All` : `games.delve.fx.${status}`, { n: each[status] }))
  if (each.poisonTimes) out.push(t('games.delve.fx.poisonTimes', { n: each.poisonTimes }))
  if (each.strength) out.push(t('games.delve.fx.strength', { n: each.strength }))
  if (each.thorns) out.push(t('games.delve.fx.thorns', { n: each.thorns }))
  if (each.plating) out.push(t('games.delve.fx.plating', { n: each.plating }))
  if (each.energy) out.push(t('games.delve.fx.energy', { n: each.energy }))
  if (each.draw) out.push(t(each.draw > 1 ? 'games.delve.fx.drawMany' : 'games.delve.fx.draw', { n: each.draw }))
  if (each.exhaust && def.value.type !== 'power') out.push(t('games.delve.fx.exhaust'))
  return out
})
const TYPE_COLOR = { attack: '#e5484d', skill: '#2f9bff', power: '#f6ae2d' } as const
</script>

<template>
  <div class="delve-card relative grid h-full w-full grid-rows-[auto_auto_1fr] border-2 bg-[#f7f1e1] p-1 text-left text-[#14120c]" :class="{ playable, picked }" :style="{ borderColor: TYPE_COLOR[def.type] }" :data-card="card.id" :data-up="card.up || undefined">
    <span class="absolute -top-2 -left-2 grid size-6 place-items-center rounded-full border-2 border-[#14120c] bg-[#ffd23f] font-mono text-xs font-black">{{ s.cost }}</span>
    <strong class="truncate pl-4 text-[11px] leading-tight">{{ t(`games.delve.cards.${card.id}`) }}{{ card.up ? '+' : '' }}</strong>
    <span class="text-center text-xl leading-tight">{{ def.icon }}</span>
    <span class="text-[10px] leading-tight">{{ lines.join(' ') }}</span>
  </div>
</template>

<style scoped>
.delve-card { box-shadow: 3px 3px 0 var(--hard-shadow); transition: transform 120ms; }
.delve-card:not(.playable) { filter: saturate(0.4) brightness(0.85); }
.delve-card.picked { transform: translateY(-10px); outline: 3px solid #ffd23f; }
@media (prefers-reduced-motion: reduce) { .delve-card { transition: none; } }
</style>
