<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { bestScore, useTouchScreen } from '../controls'
import { camera, type Frame, Renderer, Scene } from '../poly/render'
import { gameSwitch, useGamePaused, type GameProps, type GameResult } from '../registry'
import { useFixedLoop } from '../retro/loop'
import { usePad } from '../retro/pad'
import { sfx, type SoundName } from '../retro/sound'
import TouchPad from '../retro/TouchPad.vue'
import { buildFrame, cameraOf, LOOKS } from './draw'
import { newRun, RULES, step } from './logic'

/**
 * Comet Wing: a 3D shooter on rails. The ship flies on by itself; steer it about, fire, bomb,
 * roll and boost through three stages and their bosses.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const paused = useGamePaused()
const touch = useTouchScreen()
const pad = usePad()
const best = bestScore(`playlog.wing.best.${props.level}`)
const inverted = gameSwitch('wing', 'invert')

const run = shallowRef(newRun(props.seed, props.level))
const hud = reactive({ shield: 100, energy: 1, bombs: 3, lives: 3, score: 0, laser: 1, stage: 1, boss: -1, hurt: 0 })
const bestShown = ref(best.get())
const shout = ref<{ text: string; sub?: string; until: number } | null>(null)
const failed = ref(false)
let time = 0
let ended = false
let hitSound = 0

const SOUND: Record<string, SoundName> = { boom: 'kill', bigBoom: 'boom', nova: 'boom', bombOut: 'rocket', roll: 'whip', deflect: 'bounce', ring: 'coin', hurt: 'hurt', lost: 'fall', boss: 'alarm', clear: 'clear', clink: 'tick', behind: 'alarm' }

function announce(text: string, sub?: string, seconds = 2.8) {
  shout.value = { text, sub, until: time + seconds }
}
announce(t('games.wing.stage', { n: 1 }), t('games.wing.stages.1'))

function tick() {
  const r = run.value
  const stageBefore = r.stageNo
  const axis = pad.axis()
  step(r, { x: axis.x, y: inverted ? axis.y : -axis.y, fire: pad.held('a'), bomb: pad.pressed('b'), roll: pad.pressed('c'), boost: pad.held('d') })
  pad.endStep()
  time += 1 / 60
  if (shout.value && time > shout.value.until) shout.value = null
  for (const event of r.events) {
    if (event.kind === 'hit' || event.kind === 'bolt') {
      if (event.kind === 'hit' && time > hitSound) {
        sfx('hit')
        hitSound = time + 0.08
      }
      continue
    }
    const sound = SOUND[event.kind]
    if (sound) sfx(sound)
    if (event.kind === 'hurt') hud.hurt = time + 0.25
    if (event.kind === 'boss') announce(t('games.wing.warning'), t(`games.wing.bosses.${r.stageNo}`))
    if (event.kind === 'clear') announce(t('games.wing.clear'), t('games.wing.bonus', { shield: Math.round(r.ship.shield) }))
    if (event.kind === 'behind') announce(t('games.wing.behind'), undefined, 1.6)
  }
  if (r.stageNo !== stageBefore) announce(t('games.wing.stage', { n: r.stageNo }), t(`games.wing.stages.${r.stageNo}`))
  const boss = r.foes.find(foe => foe.boss)
  Object.assign(hud, { shield: r.ship.shield, energy: r.ship.energy, bombs: r.ship.bombs, lives: r.lives, score: r.score, laser: r.ship.laser, stage: r.stageNo, boss: boss ? boss.hp / boss.max : -1 })
  if ((r.phase === 'over' || r.phase === 'won') && !ended) {
    ended = true
    sfx(r.phase === 'won' ? 'win' : 'over')
    if (best.offer(r.score)) bestShown.value = r.score
    window.setTimeout(() => emit('finished', { outcome: r.phase === 'won' ? 'WON' : 'LOST', score: r.score, text: t('games.wing.result', { score: r.score, stage: r.stageNo, kills: r.kills }) }), 1600)
  }
}

const stage = ref<HTMLDivElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
let renderer: Renderer | undefined
const frame: Frame = { solid: new Scene(1024), see: new Scene(512) }

function render() {
  if (!renderer || !canvas.value) return
  const r = run.value
  buildFrame(r, frame, time)
  const view = cameraOf(r)
  const matrix = camera(view.eye, view.at, canvas.value.width / canvas.value.height, 1.05, view.up, 0.5, 600)
  renderer.draw(matrix, view.eye, frame, LOOKS[r.stage.look])
}
useFixedLoop(tick, render, paused)

function fit() {
  const holder = stage.value
  const element = canvas.value
  if (!holder || !element) return
  const area = holder.closest<HTMLElement>('[data-game-area]')
  const reserve = touch.value ? 190 : 40
  const room = Math.max(220, (area?.clientHeight || window.innerHeight * 0.75) - reserve)
  const width = holder.parentElement!.clientWidth
  const height = Math.min(room, Math.max(220, width * 0.62))
  holder.style.height = `${height}px`
  // Big chunky pixels, about the same size on every screen.
  const pixel = Math.max(1.5, Math.min(3, width / 400))
  element.width = Math.round(width / pixel)
  element.height = Math.round(height / pixel)
  render()
}

let observer: ResizeObserver | undefined
onMounted(() => {
  try {
    renderer = new Renderer(canvas.value!)
  } catch {
    failed.value = true
  }
  observer = new ResizeObserver(fit)
  observer.observe(stage.value!.parentElement!)
  const area = stage.value!.closest('[data-game-area]')
  if (area) observer.observe(area)
  fit()
})
onBeforeUnmount(() => {
  observer?.disconnect()
  renderer?.dispose()
})

const lifeMarks = computed(() => Array.from({ length: RULES[props.level].lives }, (_, k) => k < hud.lives))
const touchButtons = computed(() => [
  { button: 'd' as const, label: '»', title: t('games.wing.boost') },
  { button: 'c' as const, label: '↻', title: t('games.wing.roll') },
  { button: 'b' as const, label: '✸', title: t('games.wing.bomb') },
  { button: 'a' as const, label: '✦', title: t('games.wing.fire') },
])
</script>

<template>
  <div class="grid w-full justify-items-center gap-1" data-wing>
    <div class="w-full">
      <div ref="stage" class="relative mx-auto w-full touch-none overflow-hidden border-2 border-foreground bg-black shadow-[4px_4px_0_var(--hard-shadow)] select-none" data-wing-stage @contextmenu.prevent>
        <canvas ref="canvas" class="absolute inset-0 block h-full w-full [image-rendering:pixelated]" :aria-label="t('games.wing.name')" data-wing-screen />
        <p v-if="failed" class="absolute inset-0 m-0 grid place-items-center p-6 text-center text-sm text-white" data-wing-no-webgl>{{ t('games.wing.noWebgl') }}</p>
        <div v-if="hud.hurt > 0" class="pointer-events-none absolute inset-0 bg-[#ff3a3a]/25 transition-opacity duration-200" :style="{ opacity: hud.hurt > time ? 1 : 0 }" />
        <!-- Top: shield and boost on the left, score, lives and bombs on the right. -->
        <div class="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-2 font-mono text-xs text-white [text-shadow:1px_1px_0_#000]">
          <div class="grid gap-1">
            <div class="h-3 w-28 border-2 border-black bg-black/60" :aria-label="t('games.wing.shield')" data-wing-shield>
              <div class="h-full" :class="hud.shield > 35 ? 'bg-[#5aff7a]' : 'bg-[#ff4a4a]'" :style="{ width: `${hud.shield}%` }" />
            </div>
            <div class="h-1.5 w-28 border border-black bg-black/60" :aria-label="t('games.wing.boost')">
              <div class="h-full bg-[#6ac8ff]" :style="{ width: `${hud.energy * 100}%` }" />
            </div>
            <span class="leading-none">{{ '◆'.repeat(hud.laser) }}</span>
          </div>
          <div class="grid justify-items-end gap-0.5">
            <span class="text-sm font-black" data-wing-score>{{ String(hud.score).padStart(7, '0') }}</span>
            <span class="flex gap-0.5 leading-none" :aria-label="t('games.wing.lives', { count: hud.lives })">
              <span v-for="(left, k) in lifeMarks" :key="k" :class="left ? 'text-[#ff8a2a]' : 'text-white/25'">▲</span>
            </span>
            <span class="leading-none text-[#5aff7a]" :aria-label="t('games.wing.bombs', { count: hud.bombs })">{{ '✸'.repeat(hud.bombs) }}</span>
          </div>
        </div>
        <div v-if="hud.boss >= 0" class="pointer-events-none absolute inset-x-0 bottom-2 mx-auto h-2.5 w-1/2 border-2 border-black bg-black/60" data-wing-boss>
          <div class="h-full bg-[#ff3a5a]" :style="{ width: `${hud.boss * 100}%` }" />
        </div>
        <div v-if="shout" class="pointer-events-none absolute inset-x-0 top-1/3 grid justify-items-center gap-1 text-center font-mono text-white [text-shadow:2px_2px_0_#000]" data-wing-banner>
          <span class="text-2xl font-black tracking-widest uppercase">{{ shout.text }}</span>
          <span v-if="shout.sub" class="text-sm font-bold tracking-wider text-[#ffd23a] uppercase">{{ shout.sub }}</span>
        </div>
      </div>
    </div>
    <TouchPad v-if="touch" class="w-full max-w-[640px]" :pad="pad" :buttons="touchButtons" />
    <div class="flex w-full max-w-[640px] items-center justify-between gap-2 text-xs text-muted-foreground">
      <span class="ml-auto font-mono" data-wing-best>{{ t('games.wing.best', { score: bestShown }) }}</span>
    </div>
  </div>
</template>
