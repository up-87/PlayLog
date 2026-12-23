<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { levelOf, TOYS, type Toy, type ToyId } from './logic'

/** One toy: its face, attack and hit points, and how far it is to the next level. */
const props = defineProps<{ toy?: Toy; id?: ToyId; picked?: boolean; hit?: number; buffed?: boolean; flip?: boolean }>()
const id = () => (props.toy?.id ?? props.id)!
const def = () => TOYS[id()]
const pips = () => {
  const copies = props.toy?.copies ?? 1
  const level = props.toy ? levelOf(props.toy) : 1
  return level === 3 ? { level, filled: 0, of: 0 } : level === 2 ? { level, filled: copies - 3, of: 3 } : { level, filled: copies - 1, of: 2 }
}
</script>

<template>
  <div class="toy relative grid w-full justify-items-center border-2 bg-card px-1 pt-1 pb-0.5" :class="{ picked, buffed }" :data-toy="id()">
    <span class="absolute top-0.5 left-1 font-mono text-[9px] font-black text-muted-foreground">{{ '★'.repeat(def().tier) }}</span>
    <span v-if="toy && pips().level > 1" class="absolute top-0 right-0.5 font-mono text-[10px] font-black text-primary">L{{ pips().level }}</span>
    <span class="text-3xl leading-tight" :class="{ 'scale-x-[-1]': flip }">{{ def().icon }}</span>
    <span v-if="toy && pips().of" class="flex gap-0.5">
      <span v-for="n in pips().of" :key="n" class="size-1.5 border border-foreground/60" :class="n <= pips().filled ? 'bg-primary' : ''" />
    </span>
    <span class="flex w-full justify-between font-mono text-xs font-black">
      <span class="text-[#f2a65a]"><GameIcon name="swords" />{{ toy?.attack ?? def().attack }}</span>
      <span class="text-[#ff5d5d]">♥{{ Math.max(0, toy?.hp ?? def().hp) }}</span>
    </span>
    <span v-if="hit" class="pop absolute top-3 font-mono text-lg font-black text-[#ff5d5d]">−{{ hit }}</span>
  </div>
</template>

<style scoped>
.toy { border-color: rgb(127 127 127 / 0.5); box-shadow: 2px 2px 0 var(--hard-shadow); }
.toy.picked { border-color: #ffd23f; transform: translateY(-4px); }
.toy.buffed { animation: glow 600ms; }
.pop { animation: pop-up 700ms ease-out forwards; pointer-events: none; }
@keyframes pop-up { from { opacity: 1; } to { opacity: 0; transform: translateY(-14px); } }
@keyframes glow { 50% { box-shadow: 0 0 0 3px #3ccf6e; } }
@media (prefers-reduced-motion: reduce) { .pop, .toy.buffed { animation: none; } }
</style>
