<script setup lang="ts">
import { vTooltip } from '@/directives/tooltip'
import { computed } from 'vue'
import type { Club } from '../model'

/**
 * The stadium's scoreboard, as good as the club has built it: an old board with numbers hung by
 * hand and a clock (0), a split-flap board (1), an LED board with a running line (2), a video wall
 * in colour (3). [message] is the latest thing worth telling, shown as each board can.
 */
const props = defineProps<{
  level: number
  home: Club
  away: Club
  score: [number, number]
  clock: string
  minute: number
  message?: string
  /** Changes with every goal, to set off the goal effect. */
  goalKey?: number
  goalSide?: 0 | 1
  scorers: { name: string; minute: number; side: 0 | 1 }[]
  possession: [number, number]
}>()

/** The board's clock: the time of day on the old board, the match minute elsewhere. */
const clockHands = computed(() => {
  // Kick-off at half past three; the break takes a quarter of an hour.
  const minutes = 15 * 60 + 30 + props.minute + (props.minute > 45 ? 15 : 0)
  return { hour: ((minutes / 60) % 12) * 30, minute: (minutes % 60) * 6 }
})
const pad = (text: string, length: number) => text.toUpperCase().slice(0, length).padEnd(length, ' ')
const flapRow = computed(() => pad(props.message ?? '', 18).split(''))
const possessionShare = computed(() => {
  const total = props.possession[0] + props.possession[1]
  return total ? Math.round((props.possession[0] / total) * 100) : 50
})
</script>

<template>
  <div class="scoreboard select-none" :data-board-level="level">
    <!-- 0: The old board, painted wood, numbers hung by hand, a clock. -->
    <div v-if="level === 0" class="classic relative flex items-center justify-center gap-3 px-3 py-2">
      <div class="flex flex-1 items-center justify-end gap-2">
        <span class="classic-name">{{ home.short }}</span>
        <span :key="`h${score[0]}`" class="classic-tile">{{ score[0] }}</span>
      </div>
      <svg viewBox="0 0 40 40" class="h-12 w-12 shrink-0" aria-hidden="true">
        <circle cx="20" cy="20" r="18" fill="#f5f0dc" stroke="#1f1d16" stroke-width="2.5" />
        <line v-for="n in 12" :key="n" x1="20" y1="4" x2="20" y2="7" stroke="#1f1d16" stroke-width="1.5" :transform="`rotate(${n * 30} 20 20)`" />
        <line x1="20" y1="20" x2="20" y2="11" stroke="#1f1d16" stroke-width="2.5" stroke-linecap="round" :transform="`rotate(${clockHands.hour} 20 20)`" />
        <line x1="20" y1="20" x2="20" y2="6" stroke="#b91c1c" stroke-width="1.5" stroke-linecap="round" :transform="`rotate(${clockHands.minute} 20 20)`" class="clock-hand" />
        <circle cx="20" cy="20" r="1.8" fill="#1f1d16" />
      </svg>
      <div class="flex flex-1 items-center gap-2">
        <span :key="`a${score[1]}`" class="classic-tile">{{ score[1] }}</span>
        <span class="classic-name">{{ away.short }}</span>
      </div>
    </div>

    <!-- 1: Split flaps. -->
    <div v-else-if="level === 1" class="flaps grid gap-1 p-2">
      <div class="flex items-center justify-center gap-1">
        <span v-for="(char, index) in pad(home.short, 3).split('')" :key="`hn${index}`" class="flap">{{ char }}</span>
        <span class="w-2" />
        <span :key="`hs${score[0]}`" class="flap flap-big flip">{{ score[0] }}</span>
        <span class="flap-colon">:</span>
        <span :key="`as${score[1]}`" class="flap flap-big flip">{{ score[1] }}</span>
        <span class="w-2" />
        <span v-for="(char, index) in pad(away.short, 3).split('')" :key="`an${index}`" class="flap">{{ char }}</span>
        <span class="w-3" />
        <span v-for="(char, index) in clock.padStart(5, ' ').split('')" :key="`c${index}${char}`" class="flap flap-small flip">{{ char }}</span>
      </div>
      <div class="flex justify-center gap-px">
        <span v-for="(char, index) in flapRow" :key="`m${index}${char}`" class="flap flap-small flip" :style="{ animationDelay: `${index * 25}ms` }">{{ char }}</span>
      </div>
    </div>

    <!-- 2: LED dots, a running line. -->
    <div v-else-if="level === 2" class="led grid gap-1 px-3 py-2">
      <div class="flex items-center justify-between font-mono">
        <span class="led-text text-2xl">{{ home.short }}</span>
        <span :key="`${score[0]}-${score[1]}`" class="led-text led-big text-4xl" :class="goalKey ? 'led-blink' : ''">{{ score[0] }}-{{ score[1] }}</span>
        <span class="led-text text-2xl">{{ away.short }}</span>
      </div>
      <div class="flex items-center gap-2">
        <span class="led-text text-lg">{{ clock }}'</span>
        <div class="relative h-6 flex-1 overflow-hidden">
          <span v-if="message" :key="message" class="led-text led-run absolute whitespace-nowrap text-lg">{{ message.toUpperCase() }}</span>
        </div>
      </div>
    </div>

    <!-- 3: The video wall. -->
    <div v-else class="video relative overflow-hidden p-2">
      <div class="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <div class="flex items-center gap-2">
          <span class="grid h-10 w-10 place-items-center border-2 border-white text-xs font-black" :style="{ background: home.colors[0], color: home.colors[1] }">{{ home.short }}</span>
          <span class="truncate text-sm font-black text-white">{{ home.name }}</span>
        </div>
        <div class="text-center">
          <div :key="`${score[0]}-${score[1]}`" class="video-score font-mono text-4xl font-black text-white">{{ score[0] }}<span class="opacity-60">:</span>{{ score[1] }}</div>
          <div class="mx-auto mt-0.5 w-fit bg-white px-2 font-mono text-xs font-black text-slate-900">{{ clock }}'</div>
        </div>
        <div class="flex items-center justify-end gap-2">
          <span class="truncate text-right text-sm font-black text-white">{{ away.name }}</span>
          <span class="grid h-10 w-10 place-items-center border-2 border-white text-xs font-black" :style="{ background: away.colors[0], color: away.colors[1] }">{{ away.short }}</span>
        </div>
      </div>
      <div class="mt-1 grid grid-cols-2 gap-2 text-[0.65rem] text-white/80">
        <div class="truncate">{{ scorers.filter((s) => s.side === 0).map((s) => `⚽ ${s.name} ${s.minute}'`).join('  ') }}</div>
        <div class="truncate text-right">{{ scorers.filter((s) => s.side === 1).map((s) => `${s.name} ${s.minute}' ⚽`).join('  ') }}</div>
      </div>
      <div class="mt-1 flex h-1.5 overflow-hidden" v-tooltip="`${possessionShare}%`">
        <div :style="{ width: `${possessionShare}%`, background: home.colors[0] }" class="transition-[width] duration-700" />
        <div class="flex-1" :style="{ background: away.colors[0] }" />
      </div>
      <div v-if="message" :key="message" class="video-message mt-1 truncate text-center text-xs font-bold text-sky-200">{{ message }}</div>
      <div v-if="goalKey" :key="goalKey" class="video-goal pointer-events-none absolute inset-0 grid place-items-center text-5xl font-black italic text-white" :style="{ background: goalSide === 1 ? away.colors[0] : home.colors[0] }">GOAL!</div>
    </div>
  </div>
</template>

<style scoped>
.scoreboard { border: 2px solid var(--foreground); box-shadow: 4px 4px 0 var(--hard-shadow); }
.classic { background: repeating-linear-gradient(90deg, #1f5e34 0 22px, #1b5530 22px 24px); }
.classic-name { font-family: Georgia, serif; font-weight: 900; font-size: 1.6rem; color: #f5f0dc; letter-spacing: 0.1em; }
.classic-tile { display: grid; place-items: center; width: 2.4rem; height: 2.8rem; background: #f5f0dc; color: #1f1d16; font-family: Georgia, serif; font-weight: 900; font-size: 2rem; border: 2px solid #1f1d16; box-shadow: 2px 2px 0 rgba(0,0,0,0.5); animation: tile-hang 600ms ease-out; transform-origin: top center; }
@keyframes tile-hang { 0% { transform: rotate(-12deg) translateY(-10px); opacity: 0; } 60% { transform: rotate(5deg); opacity: 1; } 100% { transform: rotate(0); } }
.clock-hand { transition: transform 300ms; }

.flaps { background: #111; }
.flap { position: relative; display: grid; place-items: center; width: 1.25rem; height: 1.7rem; background: #262626; color: #facc15; font-family: ui-monospace, monospace; font-weight: 800; font-size: 1.05rem; border-radius: 2px; }
.flap::after { content: ''; position: absolute; inset: 50% 0 auto; height: 1px; background: #000; }
.flap-big { width: 2rem; height: 2.4rem; font-size: 1.7rem; color: #fff; }
.flap-small { width: 0.95rem; height: 1.3rem; font-size: 0.8rem; }
.flap-colon { color: #fff; font-weight: 900; font-size: 1.5rem; }
.flip { animation: flap-flip 260ms ease-in both; transform-origin: center; }
@keyframes flap-flip { 0% { transform: rotateX(90deg); } 100% { transform: rotateX(0); } }

.led { background: #0a0a0a; }
.led-text { color: #ffb020; font-family: ui-monospace, monospace; font-weight: 900; letter-spacing: 0.08em; text-shadow: 0 0 6px rgba(255, 176, 32, 0.8);
  -webkit-mask-image: radial-gradient(circle, #000 55%, transparent 60%); -webkit-mask-size: 3px 3px; mask-image: radial-gradient(circle, #000 55%, transparent 60%); mask-size: 3px 3px; }
.led-big { letter-spacing: 0.15em; }
.led-blink { animation: led-blink 300ms steps(2) 5; }
@keyframes led-blink { 50% { opacity: 0.1; } }
.led-run { left: 0; padding-left: 100%; animation: led-run 8s linear infinite; }
@keyframes led-run { from { transform: translateX(0); } to { transform: translateX(-100%); } }

.video { background: radial-gradient(circle at 50% 0, #1e3a8a, #0f172a 70%); }
.video-score { animation: video-pop 500ms ease-out; }
@keyframes video-pop { 0% { transform: scale(1.6); } 100% { transform: scale(1); } }
.video-goal { animation: video-goal 1.6s ease-out forwards; text-shadow: 3px 3px 0 #000; }
@keyframes video-goal { 0% { opacity: 0; transform: scale(0.5); } 15% { opacity: 0.95; transform: scale(1.1); } 30%, 70% { opacity: 0.95; transform: scale(1); } 100% { opacity: 0; } }
.video-message { animation: video-msg 400ms ease-out; }
@keyframes video-msg { from { transform: translateY(6px); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .classic-tile, .flip, .led-blink, .led-run, .video-score, .video-goal, .video-message { animation: none; } .video-goal { display: none; } }
</style>
