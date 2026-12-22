<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTouchScreen } from '../controls'
import { usePixelScreen } from '../pixels'
import { useGamePaused, type GameProps, type GameResult } from '../registry'
import { useFixedLoop } from '../retro/loop'
import { usePad } from '../retro/pad'
import { sfx, soundOn, toggleSound, type SoundName } from '../retro/sound'
import TouchPad from '../retro/TouchPad.vue'
import { bakeTrack, CAR_COLORS, paint, SCREEN_H, SCREEN_W, type Extras } from './draw'
import { formatTime, ghostAt, ghostOf, LAPS, newRace, offerGhost, placeOf, PLAYER, scoreOf, standings, step, type Ghost } from './logic'

/**
 * Lap Rush: three laps round a track dealt from the seed, the yellow car against bots. Steer, drift
 * for a boost, take item boxes; the best lap on each track is kept as a ghost to race against.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const paused = useGamePaused()
const touch = useTouchScreen()
const pad = usePad()

const race = shallowRef(newRace(props.seed, props.level))
let trackImage: HTMLCanvasElement | undefined
const ghost = ghostOf(props.seed)
const bestLap = ref(ghost?.time)
const newBest = ref(false)
/** The lap being driven, written down for a ghost. */
let recording: number[] = []
let recordAt = 0
let lapsSeen = 0
const extras: Extras = { sparks: [], time: 0 }
const phase = ref(race.value.phase)
const results = ref<{ id: number; time?: number }[]>()
let doneAt = 0
let ended = false

const SOUND: Record<string, SoundName> = { go: 'item', lap: 'coin', finish: 'save', box: 'key', nitro: 'dash', pad: 'dash', drift1: 'dash', drift2: 'rocket', oil: 'push', zap: 'shot', spin: 'hurt' }

function tick() {
  const r = race.value
  const steer = pad.axis().x
  step(r, { steer, brake: pad.held('down'), drift: pad.held('b') || pad.held('d'), use: pad.pressed('a') || pad.pressed('c') })
  pad.endStep()
  extras.time += 1 / 60
  const me = r.cars[PLAYER]!
  for (const event of r.events) {
    const sound = SOUND[event.kind]
    // Only what happens near the player is heard.
    if (sound && (event.car === PLAYER || Math.hypot(event.x - me.x, event.y - me.y) < 160)) sfx(sound)
    if (event.kind === 'spin') for (let i = 0; i < 8; i++) extras.sparks.push({ x: event.x, y: event.y, life: 0.5, color: '#ffffff' })
  }
  r.events.length = 0
  // Drift sparks behind the wheels, bluer then orange as the boost builds; flames on a boost.
  for (const car of r.cars) {
    if (car.drifting && Math.floor(extras.time * 30) % 2 === 0) extras.sparks.push({ x: car.x - Math.cos(car.heading) * 6, y: car.y - Math.sin(car.heading) * 6, life: 0.25, color: car.drift > 1.4 ? '#ff8a3a' : car.drift > 0.7 ? '#6ad8ff' : '#ffffff' })
    if (car.boost > 0) extras.sparks.push({ x: car.x - Math.cos(car.heading) * 7, y: car.y - Math.sin(car.heading) * 7, life: 0.15, color: '#ffd23f' })
  }
  for (const spark of extras.sparks) spark.life -= 1 / 60
  extras.sparks = extras.sparks.filter(spark => spark.life > 0).slice(-200)

  if (r.phase === 'race' || r.phase === 'done') record(r)
  extras.ghost = ghost && me.lap >= 1 && me.finished === undefined ? ghostAt(ghost, r.clock - r.lapStart) : undefined

  if (r.phase === 'done' && !doneAt) {
    doneAt = r.clock
    results.value = standings(r).map(car => ({ id: car.id, time: car.finished }))
  }
  if (doneAt) results.value = standings(r).map(car => ({ id: car.id, time: car.finished }))
  if (doneAt && r.clock - doneAt > 4 && !ended) finish()
}

function record(r: typeof race.value) {
  const me = r.cars[PLAYER]!
  if (me.lap !== lapsSeen) {
    // A line crossed: the lap written down, if it was a whole one, is a ghost when it was the best.
    if (lapsSeen >= 1 && r.laps.length) {
      const time = r.laps.at(-1)!
      if (recording.length > 30 && offerGhost(props.seed, { time, path: recording } satisfies Ghost)) {
        bestLap.value = time
        newBest.value = true
      }
    }
    lapsSeen = me.lap
    recording = []
    recordAt = r.lapStart
  }
  if (me.finished !== undefined || me.lap < 1) return
  while (r.clock - recordAt >= recording.length / 3 / 10) recording.push(Math.round(me.x), Math.round(me.y), Math.round(me.heading * 100) / 100)
}

function finish() {
  ended = true
  const r = race.value
  const place = placeOf(r, PLAYER)
  const time = r.cars[PLAYER]!.finished ?? r.clock
  emit('finished', { outcome: place === 1 ? 'WON' : 'LOST', score: scoreOf(r), text: t('games.laps.result', { place, of: r.cars.length, time: formatTime(time) }) })
}

const canvas = ref<HTMLCanvasElement | null>(null)
const screen = usePixelScreen(canvas, SCREEN_W, SCREEN_H, () => (touch.value ? 250 : 90), context => {
  if (!trackImage) trackImage = bakeTrack(race.value.track)
  paint(context, race.value, trackImage, extras)
})

function draw() {
  screen.draw()
  if (race.value.phase !== phase.value) phase.value = race.value.phase
}

useFixedLoop(tick, draw, paused)
onMounted(() => nextTick(screen.fit))
watch(touch, () => nextTick(screen.fit))

const touchButtons = computed(() => [
  { button: 'down' as const, label: '■', title: t('games.laps.brake') },
  { button: 'b' as const, label: '↯', title: t('games.laps.drift') },
  { button: 'a' as const, label: '★', title: t('games.laps.item') },
])
const name = (id: number) => (id === PLAYER ? t('games.laps.you') : t(`games.laps.bots.${id}`))
</script>

<template>
  <div class="grid justify-items-center gap-1" data-laps>
    <div class="flex w-full max-w-[640px] items-baseline gap-3 font-mono text-xs font-bold">
      <span>🏁 {{ t('games.laps.laps', { n: LAPS }) }}</span>
      <span v-if="bestLap" class="text-muted-foreground" data-laps-best>👻 {{ t('games.laps.bestLap', { time: formatTime(bestLap) }) }}</span>
      <span v-if="newBest" class="text-[#e0a800]" data-laps-new-best>★ {{ t('games.laps.newBest') }}</span>
    </div>
    <div class="relative w-full">
      <canvas ref="canvas" class="mx-auto block touch-none border-2 border-foreground bg-black [image-rendering:pixelated] shadow-[4px_4px_0_var(--hard-shadow)]" :aria-label="t('games.laps.name')" data-laps-screen @contextmenu.prevent />
      <div v-if="results && phase === 'done'" class="pointer-events-none absolute inset-0 grid place-items-center" data-laps-results>
        <ol class="m-0 grid gap-0.5 border-2 border-foreground bg-card/95 px-4 py-2 font-mono text-sm shadow-[4px_4px_0_var(--hard-shadow)]">
          <li v-for="(each, index) in results" :key="each.id" class="flex items-center gap-2" :class="each.id === 0 ? 'font-black' : ''">
            <span class="w-4 text-right">{{ index + 1 }}</span>
            <span class="inline-block size-3 border border-black" :style="{ background: CAR_COLORS[each.id] }" />
            <span class="flex-1">{{ name(each.id) }}</span>
            <span class="tabular-nums">{{ each.time !== undefined ? formatTime(each.time) : '…' }}</span>
          </li>
        </ol>
      </div>
    </div>
    <div class="flex w-full max-w-[640px] items-center justify-between gap-2 text-xs text-muted-foreground">
      <span v-if="!touch" data-laps-keys>{{ t('games.laps.keys') }}</span>
      <span v-else />
      <button type="button" class="border-2 border-foreground/40 bg-card px-2 py-0.5 font-bold hover:border-foreground" :aria-pressed="soundOn" @click="toggleSound">{{ soundOn ? '🔊' : '🔇' }}</button>
    </div>
    <TouchPad v-if="touch" class="w-full max-w-[640px]" :pad="pad" :buttons="touchButtons" />
  </div>
</template>
