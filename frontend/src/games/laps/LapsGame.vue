<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { computed, nextTick, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTouchScreen } from '../controls'
import { usePixelScreen } from '../pixels'
import { useGamePaused, type GameProps, type GameResult } from '../registry'
import { useFixedLoop } from '../retro/loop'
import { usePad } from '../retro/pad'
import { sfx, type SoundName } from '../retro/sound'
import TouchPad from '../retro/TouchPad.vue'
import { bakeTrack, carArt, follow, paint, SCREEN_H, screenWidth, shake, skid, trackPath, type Extras } from './draw'
import {
  addResult, award, CARS, CUP_IDS, cupOpen, cupOver, cupPlace, cupRace, cupScore, cupStandings, cupTrack, formatTime, ghostAt, ghostOf, LAPS, loadGarage, newCup, newRace,
  offerGhost, PLAYER, RACES, saveGarage, standings, step, trackOf, type CupId, type CupRun, type Ghost, type Race, type RaceSetup,
} from './logic'

/**
 * Lap Rush: cups of four races, three laps each, in a car of the player's choosing against the
 * others. Steer, drift for a boost, take item boxes; the best lap on each track is kept as a ghost.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const paused = useGamePaused()
const touch = useTouchScreen()
const pad = usePad()

type Mode = 'menu' | 'race' | 'results' | 'podium'
const mode = ref<Mode>('menu')
const garage = loadGarage()
const saved = garage.run && garage.run.level === props.level && !cupOver(garage.run) ? garage.run : undefined
const cup = ref<CupId>(saved?.cup ?? CUP_IDS.filter(id => id !== 'code' && cupOpen(garage, id)).at(-1) ?? 'meadow')
const car = ref(garage.car)
const run = ref<CupRun>()
/** The menu's row the keys move in: cups, cars, start. */
const row = ref(0)

const race = shallowRef<Race>(demoRace())
let trackImage: HTMLCanvasElement | undefined
let ghost: Ghost | undefined
const bestLap = ref<number>()
const newBest = ref(false)
/** The lap being driven, written down for a ghost. */
let recording: number[] = []
let recordAt = 0
let lapsSeen = 0
let extras: Extras = { sparks: [], time: 0, shake: 0, shakeBy: 0 }
const phase = ref(race.value.phase)
const results = ref<{ id: number; time?: number; earned?: number }[]>()
let doneAt = 0
let wait = 0
let ended = false

const SOUND: Record<string, SoundName> = { go: 'item', lap: 'coin', finish: 'save', box: 'key', nitro: 'dash', pad: 'dash', drift1: 'dash', drift2: 'rocket', oil: 'push', zap: 'shot', spin: 'hurt', bump: 'hit' }

/** The menu's backdrop: the chosen car on the chosen cup's first track, everyone driven by the computer. */
function demoRace(): Race {
  const where = cupTrack({ cup: cup.value, seed: props.seed }, 0)
  const models = [car.value, ...CARS.map((_, i) => i).filter(i => i !== car.value)].slice(0, 4)
  const r = newRace({ ...where, level: 'hard', models, demo: true })
  r.time = 3
  return r
}

function begin(r: Race) {
  race.value = r
  trackImage = undefined
  extras = { sparks: [], time: 0, shake: 0, shakeBy: 0 }
  ghost = r.setup.demo ? undefined : ghostOf(r.setup.track)
  bestLap.value = ghost?.time
  newBest.value = false
  recording = []
  recordAt = 0
  lapsSeen = 0
  doneAt = 0
  results.value = undefined
  phase.value = r.phase
}

watch([cup, car], () => {
  if (mode.value === 'menu') begin(demoRace())
})

function tick() {
  const r = race.value
  if (mode.value === 'menu') menuKeys()
  const steer = pad.axis().x
  const racing = mode.value === 'race'
  step(r, { steer: racing ? steer : 0, brake: racing && pad.held('down'), drift: racing && (pad.held('b') || pad.held('d')), use: racing && (pad.pressed('a') || pad.pressed('c')) })
  if ((mode.value === 'results' || mode.value === 'podium') && (wait -= 1 / 60) < 0 && (pad.pressed('a') || pad.pressed('start'))) next()
  pad.endStep()
  extras.time += 1 / 60
  const me = r.cars[PLAYER]!
  for (const event of r.events) {
    const sound = SOUND[event.kind]
    // Only what happens near the player is heard, and nothing of the menu's backdrop.
    if (sound && !r.setup.demo && (event.car === PLAYER || Math.hypot(event.x - me.x, event.y - me.y) < 160)) sfx(sound)
    if (event.kind === 'spin') {
      for (let i = 0; i < 8; i++) extras.sparks.push({ x: event.x, y: event.y, life: 0.5, color: '#ffffff' })
      if (event.car === PLAYER && !r.setup.demo) shake(extras, 0.45, 3)
    }
    if (event.kind === 'bump' && !r.setup.demo) shake(extras, 0.15, 1)
  }
  r.events.length = 0
  // Drift sparks behind the wheels, bluer then orange as the boost builds; flames on a boost; smoke and marks in a spin.
  for (const each of r.cars) {
    const backX = each.x - Math.cos(each.heading) * 6
    const backY = each.y - Math.sin(each.heading) * 6
    if (each.drifting && Math.floor(extras.time * 30) % 2 === 0) extras.sparks.push({ x: backX, y: backY, life: 0.25, color: each.drift > 1.4 ? '#ff8a3a' : each.drift > 0.7 ? '#6ad8ff' : '#ffffff' })
    if (each.boost > 0) extras.sparks.push({ x: each.x - Math.cos(each.heading) * 7, y: each.y - Math.sin(each.heading) * 7, life: 0.15, color: '#ffd23f' })
    if (each.spin > 0 && Math.floor(extras.time * 60) % 3 === 0) extras.sparks.push({ x: backX, y: backY, life: 0.45, color: extras.time % 0.1 < 0.05 ? '#e8e8e8' : '#b8b8c0', size: 3 })
    if (trackImage && (each.spin > 0 || each.drifting) && !each.offRoad) skid(trackImage, each, r.setup.theme)
  }
  for (const spark of extras.sparks) spark.life -= 1 / 60
  extras.sparks = extras.sparks.filter(spark => spark.life > 0).slice(-240)
  follow(extras, r)
  if (r.setup.demo) return

  if (r.phase === 'race' || r.phase === 'done') record(r)
  extras.ghost = ghost && me.lap >= 1 && me.finished === undefined ? ghostAt(ghost, r.clock - r.lapStart) : undefined

  if (r.phase === 'done' && !doneAt) {
    doneAt = r.clock
    results.value = standings(r).map(each => ({ id: each.id, time: each.finished }))
  }
  if (doneAt && mode.value === 'race') results.value = standings(r).map(each => ({ id: each.id, time: each.finished }))
  if (doneAt && r.clock - doneAt > 2.5 && mode.value === 'race') score(r)
}

function record(r: Race) {
  const me = r.cars[PLAYER]!
  if (me.lap !== lapsSeen) {
    // A line crossed: the lap written down, if it was a whole one, is a ghost when it was the best.
    if (lapsSeen >= 1 && r.laps.length) {
      const time = r.laps.at(-1)!
      if (recording.length > 30 && offerGhost(r.setup.track, { time, path: recording } satisfies Ghost)) {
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

// ---- The cup ----

function startCup(fresh: boolean) {
  const kept = !fresh && saved && saved.cup === cup.value ? saved : undefined
  run.value = kept ?? newCup(cup.value, props.level, car.value, props.seed)
  if (!kept) car.value = run.value.models[PLAYER]!
  garage.car = run.value.models[PLAYER]!
  garage.run = run.value
  saveGarage(garage)
  startRace()
}

function startRace() {
  begin(newRace(cupRace(run.value!)))
  mode.value = 'race'
  nextTick(screen.fit)
}

/** The race is over: points into the cup, the standings shown. */
function score(r: Race) {
  const cupRun = run.value!
  const earned = addResult(cupRun, r)
  results.value = cupRun.results.at(-1)!.map(id => ({ id, time: r.cars[id]!.finished, earned: earned[id] }))
  if (cupOver(cupRun)) {
    award(garage, cupRun)
    garage.run = undefined
  } else garage.run = cupRun
  saveGarage(garage)
  mode.value = 'results'
  wait = 0.6
}

function next() {
  const cupRun = run.value!
  if (mode.value === 'results' && !cupOver(cupRun)) return startRace()
  if (mode.value === 'results') {
    mode.value = 'podium'
    wait = 0.6
    if (cupPlace(cupRun) <= 3) sfx('win')
    return
  }
  if (ended) return
  ended = true
  const place = cupPlace(cupRun)
  emit('finished', {
    outcome: place === 1 ? 'WON' : 'LOST',
    score: cupScore(cupRun),
    text: t('games.laps.result', { cup: t(`games.laps.cups.${cupRun.cup}`), place, of: cupRun.models.length, points: cupRun.points[PLAYER] }),
    variant: cupRun.cup === CUP_IDS[0] ? undefined : cupRun.cup,
  })
}

// ---- The menu, by keys or by touch ----

const openCups = computed(() => CUP_IDS.filter(id => cupOpen(garage, id)))
function menuKeys() {
  const dx = (pad.pressed('right') ? 1 : 0) - (pad.pressed('left') ? 1 : 0)
  const dy = (pad.pressed('down') ? 1 : 0) - (pad.pressed('up') ? 1 : 0)
  if (dy) row.value = Math.max(0, Math.min(2, row.value + dy))
  if (dx && row.value === 0) {
    const list = openCups.value
    cup.value = list[(list.indexOf(cup.value) + dx + list.length) % list.length]!
  }
  if (dx && row.value === 1) car.value = (car.value + dx + CARS.length) % CARS.length
  if (pad.pressed('start') || pad.pressed('a')) startCup(!(saved && saved.cup === cup.value))
}

const CUP_ICONS: Record<CupId, string> = { meadow: '🌼', dune: '🌵', frost: '❄️', lava: '🌋', code: '🎲' }
const MEDALS = ['', '🥇', '🥈', '🥉']
const trophy = (id: CupId, level: string) => MEDALS[garage.trophies[id]?.[level as 'easy'] ?? 0] || '·'
const trackName = (id: CupId, setup: Pick<RaceSetup, 'track'>, index: number) => (id === 'code' ? t('games.laps.codeTrack', { n: index + 1 }) : t(`games.laps.tracks.${setup.track}`))
const cupTracks = computed(() => Array.from({ length: RACES }, (_, i) => {
  const where = cupTrack({ cup: cup.value, seed: props.seed }, i)
  return { name: trackName(cup.value, where, i), path: trackPath(trackOf(where), 44, 33), theme: where.theme }
}))
const pictures = CARS.map((_, model) => {
  try {
    return carArt(model).image.toDataURL()
  } catch {
    return ''
  }
})
const carName = (model: number) => t(`games.laps.cars.${CARS[model]!.id}.name`)
const name = (id: number) => (id === PLAYER ? t('games.laps.you') : carName((run.value?.models ?? race.value.setup.models)[id]!))
const modelOf = (id: number) => race.value.cars[id]?.model ?? 0
const BAR_KEYS = ['speed', 'accel', 'handling', 'weight'] as const
const lockedHint = (id: CupId) => t('games.laps.locked', { cup: t(`games.laps.cups.${CUP_IDS[CUP_IDS.indexOf(id) - 1]}`) })

const raceTitle = computed(() => {
  const r = run.value
  if (!r || mode.value === 'menu') return ''
  const index = Math.max(0, Math.min(RACES - 1, mode.value === 'race' ? r.race : r.race - 1))
  return `${t(`games.laps.cups.${r.cup}`)} · ${t('games.laps.raceOf', { n: index + 1, of: RACES })} · ${trackName(r.cup, cupTrack(r, index), index)}`
})
const table = computed(() => {
  const r = run.value
  if (!r || (mode.value !== 'results' && mode.value !== 'podium')) return []
  return cupStandings(r).map(id => ({ id, points: r.points[id]!, model: r.models[id]! }))
})

const canvas = ref<HTMLCanvasElement | null>(null)
const screen = usePixelScreen(canvas, screenWidth, SCREEN_H, () => (mode.value === 'menu' ? 420 : touch.value ? 222 : 62), context => {
  if (!trackImage) trackImage = bakeTrack(race.value.track, race.value.setup.theme)
  paint(context, race.value, trackImage, extras, !race.value.setup.demo)
})

function draw() {
  screen.draw()
  if (race.value.phase !== phase.value) phase.value = race.value.phase
}

useFixedLoop(tick, draw, paused)
onMounted(() => nextTick(screen.fit))
watch([touch, mode], () => nextTick(screen.fit))

const touchButtons = computed(() => [
  { button: 'down' as const, label: '■', title: t('games.laps.brake') },
  { button: 'b' as const, label: '↯', title: t('games.laps.drift') },
  { button: 'a' as const, label: '★', title: t('games.laps.item') },
])
</script>

<template>
  <div class="grid justify-items-center gap-1" data-laps>
    <div class="flex w-full max-w-[640px] flex-wrap items-baseline gap-x-3 font-mono text-xs font-bold">
      <span v-if="raceTitle" data-laps-title><GameIcon name="finish" /> {{ raceTitle }}</span>
      <span v-else><GameIcon name="finish" /> {{ t('games.laps.laps', { n: LAPS }) }}</span>
      <span v-if="bestLap && mode !== 'menu'" class="text-muted-foreground" data-laps-best>👻 {{ t('games.laps.bestLap', { time: formatTime(bestLap) }) }}</span>
      <span v-if="newBest && mode !== 'menu'" class="text-[#e0a800]" data-laps-new-best>★ {{ t('games.laps.newBest') }}</span>
    </div>
    <div class="relative w-full">
      <canvas ref="canvas" class="mx-auto block touch-none border-2 border-foreground bg-black [image-rendering:pixelated] shadow-[4px_4px_0_var(--hard-shadow)]" :aria-label="t('games.laps.name')" data-laps-screen @contextmenu.prevent />
      <!-- Where the race is over: the places, with the points they earned. -->
      <div v-if="results && (mode === 'race' || mode === 'results') && phase === 'done'" class="absolute inset-0 grid place-items-center" :class="mode === 'race' ? 'pointer-events-none' : ''" data-laps-results>
        <div class="grid gap-1 border-2 border-foreground bg-card/95 px-4 py-2 font-mono text-sm shadow-[4px_4px_0_var(--hard-shadow)]">
          <ol class="m-0 grid gap-0.5 p-0">
            <li v-for="(each, index) in results" :key="each.id" class="flex items-center gap-2" :class="each.id === 0 ? 'font-black' : ''">
              <span class="w-4 text-right">{{ index + 1 }}</span>
              <img v-if="pictures[modelOf(each.id)]" :src="pictures[modelOf(each.id)]" alt="" class="h-3.5 [image-rendering:pixelated]" />
              <span class="flex-1">{{ name(each.id) }}</span>
              <span class="tabular-nums">{{ each.time !== undefined ? formatTime(each.time) : '…' }}</span>
              <span v-if="each.earned !== undefined" class="w-8 text-right tabular-nums text-[#e0a800]">+{{ each.earned }}</span>
              <span v-if="each.earned !== undefined && run" class="w-8 text-right font-black tabular-nums" v-tooltip="t('games.laps.cupPoints')">{{ run.points[each.id] }}</span>
            </li>
          </ol>
          <button v-if="mode === 'results'" type="button" class="mt-1 border-2 border-foreground bg-primary px-3 py-1 font-bold text-primary-foreground" data-laps-next @click="next">
            {{ run && run.race < RACES ? t('games.laps.next') : t('games.laps.final') }} ▶
          </button>
        </div>
      </div>
      <!-- The cup's standings at the end: a trophy for the top three. -->
      <div v-if="mode === 'podium' && run" class="absolute inset-0 grid place-items-center" data-laps-podium>
        <div class="grid justify-items-center gap-1 border-2 border-foreground bg-card/95 px-4 py-2 font-mono text-sm shadow-[4px_4px_0_var(--hard-shadow)]">
          <div class="text-3xl" aria-hidden="true"><GameIcon :name="cupPlace(run) === 1 ? 'trophy' : cupPlace(run) <= 3 ? 'medal' : 'finish'" /></div>
          <div class="font-black">{{ t('games.laps.cupPlace', { place: cupPlace(run), cup: t(`games.laps.cups.${run.cup}`) }) }}</div>
          <ol class="m-0 grid w-full gap-0.5 p-0">
            <li v-for="(each, index) in table" :key="each.id" class="flex items-center gap-2" :class="each.id === 0 ? 'font-black' : ''">
              <span class="w-4 text-right">{{ index + 1 }}</span>
              <img v-if="pictures[each.model]" :src="pictures[each.model]" alt="" class="h-3.5 [image-rendering:pixelated]" />
              <span class="flex-1">{{ name(each.id) }}</span>
              <span class="tabular-nums">{{ t('games.laps.points', { n: each.points }) }}</span>
            </li>
          </ol>
          <button type="button" class="mt-1 border-2 border-foreground bg-primary px-3 py-1 font-bold text-primary-foreground" data-laps-done @click="next">{{ t('games.laps.done') }}</button>
        </div>
      </div>
    </div>

    <!-- The menu: a cup, a car, and off. -->
    <div v-if="mode === 'menu'" class="grid w-full max-w-[640px] gap-2 font-mono text-xs" data-laps-menu>
      <section class="grid gap-1" :class="row === 0 ? 'outline-2 outline-offset-2 outline-dashed outline-foreground/40' : ''">
        <h3 class="m-0 text-xs font-black uppercase">{{ t('games.laps.chooseCup') }}</h3>
        <div class="grid grid-cols-5 gap-1">
          <button
            v-for="id in CUP_IDS" :key="id" type="button" :disabled="!cupOpen(garage, id)" v-tooltip="cupOpen(garage, id) ? '' : lockedHint(id)"
            class="grid justify-items-center gap-0.5 border-2 border-foreground px-1 py-1 disabled:opacity-40"
            :class="cup === id ? 'bg-primary text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)]' : 'bg-card'"
            :data-laps-cup="id" @click="(cup = id), (row = 0)"
          >
            <span class="text-lg leading-none" aria-hidden="true">{{ cupOpen(garage, id) ? CUP_ICONS[id] : '🔒' }}</span>
            <span class="text-center text-[11px] font-bold leading-tight">{{ t(`games.laps.cups.${id}`) }}</span>
            <span class="text-[10px] tracking-tight" v-tooltip="t('games.laps.trophies')">{{ trophy(id, 'easy') }}{{ trophy(id, 'medium') }}{{ trophy(id, 'hard') }}</span>
          </button>
        </div>
        <div class="grid grid-cols-2 gap-1 sm:grid-cols-4">
          <div v-for="(each, index) in cupTracks" :key="index" class="flex items-center gap-1">
            <svg viewBox="0 0 44 33" class="h-6 w-8 shrink-0" aria-hidden="true"><path :d="each.path" fill="none" stroke="currentColor" stroke-width="2.5" /></svg>
            <span class="leading-tight">{{ index + 1 }}. {{ each.name }}</span>
          </div>
        </div>
      </section>
      <section class="grid gap-1" :class="row === 1 ? 'outline-2 outline-offset-2 outline-dashed outline-foreground/40' : ''">
        <h3 class="m-0 text-xs font-black uppercase">{{ t('games.laps.chooseCar') }}</h3>
        <div class="grid grid-cols-6 gap-1">
          <button
            v-for="(model, index) in CARS" :key="model.id" type="button"
            class="grid justify-items-center gap-1 border-2 border-foreground px-1 py-1.5"
            :class="car === index ? 'bg-muted font-black outline-3 outline-offset-1 outline-primary shadow-[3px_3px_0_var(--hard-shadow)]' : 'bg-card'"
            :data-laps-car="model.id" @click="(car = index), (row = 1)"
          >
            <img v-if="pictures[index]" :src="pictures[index]" alt="" class="h-6 [image-rendering:pixelated]" />
            <span class="h-6 w-full" v-else :style="{ background: model.color }" />
            <span class="text-[11px] font-bold">{{ carName(index) }}</span>
          </button>
        </div>
        <div class="grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-0.5 sm:grid-cols-[auto_1fr_auto_1fr]" data-laps-stats>
          <template v-for="key in BAR_KEYS" :key="key">
            <span>{{ t(`games.laps.stats.${key}`) }}</span>
            <span class="flex gap-0.5">
              <span v-for="n in 5" :key="n" class="inline-block h-2.5 w-4 border border-foreground" :style="{ background: n <= CARS[car]!.bars[key] ? CARS[car]!.color : 'transparent' }" />
            </span>
          </template>
        </div>
        <p class="m-0 text-muted-foreground">{{ t(`games.laps.cars.${CARS[car]!.id}.hint`) }}</p>
      </section>
      <div class="flex flex-wrap gap-2" :class="row === 2 ? 'outline-2 outline-offset-2 outline-dashed outline-foreground/40' : ''">
        <button v-if="saved && saved.cup === cup" type="button" class="border-2 border-foreground bg-primary px-3 py-1.5 font-bold text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)]" data-laps-continue @click="startCup(false)">
          ▶ {{ t('games.laps.continue', { n: saved.race + 1, of: RACES }) }}
        </button>
        <button type="button" class="border-2 border-foreground px-3 py-1.5 font-bold" :class="saved && saved.cup === cup ? 'bg-card' : 'bg-primary text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)]'" data-laps-start @click="startCup(true)">
          ▶ {{ t('games.laps.start', { cup: t(`games.laps.cups.${cup}`) }) }}
        </button>
        <span class="self-center text-muted-foreground">{{ t('games.laps.menuKeys') }}</span>
      </div>
    </div>
    <TouchPad v-if="touch && mode === 'race'" class="w-full max-w-[640px]" :pad="pad" :buttons="touchButtons" />
  </div>
</template>
