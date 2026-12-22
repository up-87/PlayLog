<script setup lang="ts">
import { vTooltip } from '@/directives/tooltip'
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useGameSave, type GameProps } from '../registry'
import { chime, sfx, soundOn, toggleSound } from '../retro/sound'
import { H, U, W } from './art'
import {
  DOLLS, dropDoll, dropLoose, later, newHouse, nextSeason, STICKERS, takeFromFridge, tapDoll, tapLoose, tapThing, THINGS, thingById, toggleNight,
  type Fx, type House, type Sticker,
} from './house'
import { hit, newScene, paint, type Grab } from './scene'

/*
 * The dollhouse in pixels on one canvas: things to tap, dolls and things lying about to drag
 * anywhere, the house itself dragged sideways when it is shown larger than its room. No end, no
 * hurry; what is found goes into the sticker book. On easy the things with something still to find
 * twinkle now and then. Kept on the device after every change.
 */
const props = defineProps<GameProps>()
const { t } = useI18n()
const keeper = useGameSave<House>()
const restored = keeper.restored
const house = ref<House>(restored && restored.v === 1 ? restored : newHouse())
const scene = newScene()

const STICKER_SIGN: Record<Sticker, string> = {
  lights: '💡', sleep: '💤', flush: '🚽', bubblebath: '🫧', duck: '🦆', brush: '🪥', dressup: '🎩', fashion: '👑', mirror: '🪞', alarm: '⏰', lullaby: '🌙',
  toys: '🧸', artist: '🎨', key: '🔑', treasure: '💎', ghost: '👻', star: '🌠', tree: '🎄', spider: '🕷️', channels: '📺', party: '🪩', cozy: '😻', tune: '🎹',
  fish: '🐠', bloom: '🌻', parcel: '🎁', snack: '😋', catFish: '🐟', mouse: '🐭', baker: '🎂', toast: '🍞', tea: '🫖', bat: '🦇', train: '🚂', honey: '🍯',
  laundry: '🧦', apple: '🍎', snowman: '⛄', bird: '🐦', bone: '🦴', letter: '💌', fireflies: '✨', seasons: '🍂', curious: '🔍', pet: '🐾',
}
/** Which things still hide which stickers: what twinkles on easy. */
const HIDES: Record<string, Sticker[]> = {
  trunk: ['ghost', 'treasure'], telescope: ['star'], boxes: ['tree'], web: ['spider'], bed: ['sleep'], clock: ['alarm'], mirror: ['mirror'], wardrobe: ['dressup', 'fashion'],
  crib: ['lullaby'], toybox: ['toys'], easel: ['artist'], tub: ['bubblebath', 'duck'], toilet: ['flush'], brush: ['brush'], cabinet: ['duck'], door: ['parcel'],
  sofa: ['key'], radio: ['party'], tv: ['channels'], fishbowl: ['fish'], plant: ['bloom'], piano: ['tune'], fireplace: ['cozy'], fridge: ['snack', 'catFish'],
  oven: ['baker'], toaster: ['toast', 'bird'], kettle: ['tea'], hole: ['mouse'], bulb: ['lights', 'bat'], eyes: ['bat'], train: ['train'], shelf: ['honey'],
  washer: ['laundry'], sun: ['lights', 'seasons'], tree: ['apple'], feeder: ['bird'], flowers: ['snowman'], mailbox: ['letter'], pond: ['fireflies'], dig: ['bone'],
}

const zoomed = ref(false)
const fitScale = ref(2)
const scale = computed(() => (zoomed.value ? Math.max(2.5, fitScale.value * 1.8) : fitScale.value))
const canvas = ref<HTMLCanvasElement | null>(null)
const scroller = ref<HTMLElement | null>(null)
const book = ref(false)
const newSticker = ref<Sticker>()
const version = ref(0)
const found = computed(() => {
  void version.value
  return house.value.found.length
})
const stickers = computed(() => {
  void version.value
  return STICKERS.map(sticker => ({ sticker, found: house.value.found.includes(sticker) }))
})

const timers = new Set<number>()
const after = (ms: number, run: () => void) => {
  const id = window.setTimeout(() => {
    timers.delete(id)
    run()
  }, ms)
  timers.add(id)
}

// ---- effects ----

function play(fx: Fx[]) {
  for (const effect of fx) {
    switch (effect.kind) {
      case 'say':
        scene.bubbles = scene.bubbles.filter(b => Math.hypot(b.x - effect.x, b.y - effect.y) > 3)
        scene.bubbles.push({ x: effect.x, y: effect.y, sign: effect.sign, life: 1.7 })
        break
      case 'sound':
        sfx(effect.name)
        break
      case 'note':
        chime(effect.frequency)
        break
      case 'sticker':
        newSticker.value = effect.sticker
        after(2600, () => {
          if (newSticker.value === effect.sticker) newSticker.value = undefined
        })
        break
      case 'wiggle':
        scene.wiggle[effect.thing] = scene.t + 0.5
        break
      case 'fly':
        scene.flights.push({ sign: effect.sign, from: effect.from, to: effect.to, ms: effect.ms / 1000, age: 0 })
        break
      case 'later':
        after(effect.ms, () => happen(effect.action))
        break
    }
  }
  version.value++
  keeper.save(house.value)
}

const LULLABY = [392, 330, 392, 330, 349, 294, 262]
const JINGLE = [523, 659, 784, 659, 698, 587, 523, 784]
const TUNE = [262, 262, 392, 392, 440, 440, 392]
function melody(notes: number[], gap: number, at: [number, number]) {
  notes.forEach((note, i) =>
    after(i * gap, () => {
      chime(note, gap * 1.2)
      if (i % 2 === 0) play([{ kind: 'say', x: at[0] + (i % 3) - 1, y: at[1], sign: '🎵' }])
    }),
  )
}
function happen(action: string) {
  if (action === 'lullaby') melody(LULLABY, 420, [34.5, 45])
  else if (action === 'music') melody(JINGLE, 260, [12, 57])
  else if (action === 'tune') melody(TUNE, 380, [35.5, 69])
  else {
    const fx: Fx[] = []
    later(house.value, action, fx)
    play(fx)
  }
}

function act(run: (fx: Fx[]) => void) {
  const fx: Fx[] = []
  run(fx)
  play(fx)
}
const onThing = (id: string) => act(fx => tapThing(house.value, thingById(id)!, fx))
const onNight = () => act(fx => toggleNight(house.value, fx))
const onSeason = () => act(fx => nextSeason(house.value, fx))

// ---- hands ----

/** A pointer down: grabbing a doll or a thing lying about, tapping, or dragging the house along. */
let press: { pointer: number; grab?: Grab; tap?: () => void; sx: number; sy: number; dx: number; dy: number; moved: boolean; scrollX: number; scrollY: number } | undefined

function toPicture(event: PointerEvent): [number, number] {
  const box = canvas.value!.getBoundingClientRect()
  return [((event.clientX - box.left) / box.width) * W, ((event.clientY - box.top) / box.height) * H]
}
function held(grab: Grab) {
  return grab.kind === 'doll' ? house.value.dolls.find(d => d.who === grab.who) : house.value.loose.find(i => i.id === grab.id)
}

function onDown(event: PointerEvent) {
  try {
    canvas.value?.setPointerCapture(event.pointerId)
  } catch {
    // Then it drags while it stays over the house.
  }
  const [x, y] = toPicture(event)
  const what = hit(house.value, scene, x, y)
  const base = { pointer: event.pointerId, sx: event.clientX, sy: event.clientY, moved: false, dx: 0, dy: 0, scrollX: scroller.value?.scrollLeft ?? 0, scrollY: scroller.value?.scrollTop ?? 0 }
  if (what?.kind === 'doll' || what?.kind === 'loose') {
    const at = held(what)!
    press = { ...base, grab: what, dx: at.x - x / U, dy: at.y - y / U }
  } else if (what?.kind === 'food') {
    const index = what.index
    press = { ...base, tap: () => act(fx => takeFromFridge(house.value, index, fx)) }
  } else if (what?.kind === 'thing') {
    const id = what.id
    press = { ...base, tap: () => onThing(id) }
  } else press = base
}

function onMove(event: PointerEvent) {
  if (!press || press.pointer !== event.pointerId) return
  if (!press.moved && Math.hypot(event.clientX - press.sx, event.clientY - press.sy) < 5) return
  press.moved = true
  if (press.grab) {
    scene.held = press.grab
    const [x, y] = toPicture(event)
    const at = held(press.grab)
    if (!at) return
    if ('seat' in at) at.seat = undefined
    at.x = Math.max(1, Math.min(99, x / U + press.dx))
    at.y = Math.max(4, Math.min(H / U, y / U + press.dy))
  } else if (scroller.value) {
    scroller.value.scrollLeft = press.scrollX - (event.clientX - press.sx)
    scroller.value.scrollTop = press.scrollY - (event.clientY - press.sy)
  }
}

function onUp(event: PointerEvent) {
  if (!press || press.pointer !== event.pointerId) return
  const was = press
  press = undefined
  scene.held = undefined
  if (event.type === 'pointercancel') return
  const grab = was.grab
  if (!was.moved) {
    if (grab?.kind === 'doll') act(fx => tapDoll(house.value, house.value.dolls.find(d => d.who === grab.who)!, fx))
    else if (grab?.kind === 'loose') act(fx => tapLoose(house.value, house.value.loose.find(i => i.id === grab.id)!, fx))
    else was.tap?.()
    return
  }
  if (grab?.kind === 'doll') {
    const doll = house.value.dolls.find(d => d.who === grab.who)!
    act(fx => dropDoll(house.value, doll, doll.x, doll.y - 3, fx))
  } else if (grab?.kind === 'loose') {
    const item = house.value.loose.find(i => i.id === grab.id)
    if (item) act(fx => dropLoose(house.value, item, item.x, item.y - 1.5, fx))
  }
}

// ---- drawing ----

const buffer = document.createElement('canvas')
buffer.width = W
buffer.height = H
let frame = 0
let last = 0
let twinkleAt = 0

function draw() {
  const element = canvas.value
  const context = buffer.getContext('2d')
  const screen = element?.getContext('2d')
  if (!element || !context || !screen) return
  const looks = Object.fromEntries(THINGS.map(thing => [thing.id, thing.look(house.value)]))
  paint(context, house.value, scene, looks)
  screen.imageSmoothingEnabled = false
  screen.drawImage(buffer, 0, 0, element.width, element.height)
}

function tick(now: number) {
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000))
  last = now
  scene.t += dt
  for (const b of scene.bubbles) b.life -= dt
  scene.bubbles = scene.bubbles.filter(b => b.life > 0)
  for (const f of scene.flights) f.age += dt
  scene.flights = scene.flights.filter(f => f.age < f.ms)
  if (props.level === 'easy' && scene.t > twinkleAt) {
    twinkleAt = scene.t + 2.6
    const hiding = Object.keys(HIDES).filter(id => HIDES[id]!.some(s => !house.value.found.includes(s)) && !thingById(id)?.look(house.value).hidden)
    scene.twinkle = hiding[Math.floor(Math.random() * hiding.length)]
  }
  draw()
  frame = requestAnimationFrame(tick)
}

/** Sizes the canvas: as large as the room allows (in half steps when large), or larger to explore. */
function fit() {
  const area = scroller.value?.closest<HTMLElement>('[data-game-area]')
  const width = scroller.value?.clientWidth ?? W
  const height = (area?.clientHeight ?? window.innerHeight * 0.8) - 70
  let s = Math.min(width / W, height / H)
  if (s >= 2) s = Math.floor(s * 2) / 2
  fitScale.value = Math.max(0.8, s)
  size()
}
function size() {
  const element = canvas.value
  if (!element) return
  const ratio = window.devicePixelRatio || 1
  element.style.width = `${Math.floor(W * scale.value)}px`
  element.style.height = `${Math.floor(H * scale.value)}px`
  element.width = Math.round(W * scale.value * ratio)
  element.height = Math.round(H * scale.value * ratio)
  draw()
}
function zoom() {
  zoomed.value = !zoomed.value
  size()
  void nextTick(() => {
    const el = scroller.value
    if (el && zoomed.value) el.scrollTo({ left: (el.scrollWidth - el.clientWidth) / 2, top: 0 })
  })
}

let observer: ResizeObserver | undefined
onMounted(() => {
  fit()
  if (fitScale.value < 1.6) {
    zoomed.value = true
    size()
  }
  observer = new ResizeObserver(fit)
  if (scroller.value) observer.observe(scroller.value)
  const area = scroller.value?.closest('[data-game-area]')
  if (area) observer.observe(area)
  last = performance.now()
  frame = requestAnimationFrame(tick)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  observer?.disconnect()
  timers.forEach(id => window.clearTimeout(id))
  keeper.save(house.value)
})
</script>

<template>
  <div class="mx-auto grid w-full gap-2" data-dollhouse>
    <div class="flex flex-wrap items-center gap-2 text-sm font-bold">
      <button type="button" class="border-2 border-foreground/70 bg-card px-2 py-0.5 hover:border-primary" :aria-pressed="house.night" v-tooltip="t('games.dollhouse.dayNight')" :aria-label="t('games.dollhouse.dayNight')" data-night @click="onNight">{{ house.night ? '🌙' : '☀️' }}</button>
      <button type="button" class="border-2 border-foreground/70 bg-card px-2 py-0.5 hover:border-primary" v-tooltip="t('games.dollhouse.season')" :aria-label="t('games.dollhouse.season')" data-season @click="onSeason">{{ { spring: '🌷', summer: '🌞', autumn: '🍂', winter: '❄️' }[house.season] }} {{ t(`games.dollhouse.seasons.${house.season}`) }}</button>
      <button type="button" class="border-2 border-foreground/70 bg-card px-2 py-0.5 hover:border-primary" :aria-pressed="zoomed" v-tooltip="t('games.dollhouse.zoom')" :aria-label="t('games.dollhouse.zoom')" data-zoom @click="zoom">{{ zoomed ? '🔎' : '🔍' }}</button>
      <button type="button" class="ml-auto border-2 border-foreground bg-primary px-2 py-0.5 text-primary-foreground shadow-[2px_2px_0_var(--hard-shadow)]" :aria-expanded="book" data-book @click="book = !book">📒 {{ found }}/{{ STICKERS.length }}</button>
      <button type="button" class="border-2 border-foreground/40 bg-card px-1.5 py-0.5 hover:border-foreground" :aria-pressed="soundOn" :aria-label="t('games.dollhouse.sound')" data-dollhouse-sound @click="toggleSound">{{ soundOn ? '🔊' : '🔇' }}</button>
    </div>

    <div ref="scroller" class="w-full overflow-auto overscroll-contain" data-house-scroll>
      <canvas
        ref="canvas"
        class="mx-auto block touch-none border-2 border-foreground/80 select-none shadow-[4px_4px_0_var(--hard-shadow)]"
        :aria-label="t('games.dollhouse.name')"
        data-house
        @pointerdown.prevent="onDown"
        @pointermove="onMove"
        @pointerup="onUp"
        @pointercancel="onUp"
        @contextmenu.prevent
      />
    </div>
    <!-- The things and the family as buttons too, for keys and screen readers. -->
    <div class="sr-only">
      <button v-for="thing in THINGS.filter(th => th.tap)" :key="thing.id" type="button" :data-thing="thing.id" @click="onThing(thing.id)">{{ t(`games.dollhouse.things.${thing.id}`) }}</button>
      <span v-for="doll in house.dolls" :key="doll.who" :data-doll="doll.who">{{ DOLLS[doll.who] }} {{ t(`games.dollhouse.dolls.${doll.who}`) }}</span>
    </div>

    <!-- A sticker just found, small at the bottom. -->
    <div v-if="newSticker" class="pointer-events-none fixed inset-x-0 bottom-6 z-50 grid justify-items-center" data-new-sticker>
      <span class="flex items-center gap-2 border-2 border-foreground bg-[#ffe14a] px-3 py-1 font-black text-black shadow-[3px_3px_0_#000]">
        <span class="text-2xl">{{ STICKER_SIGN[newSticker] }}</span> {{ t(`games.dollhouse.stickers.${newSticker}`) }}
      </span>
    </div>

    <!-- The sticker book. -->
    <div v-if="book" class="fixed inset-x-3 top-16 bottom-6 z-50 mx-auto grid max-w-xl content-start gap-2 overflow-y-auto border-2 border-foreground bg-card p-3 shadow-[5px_5px_0_var(--hard-shadow)]" data-sticker-book>
      <div class="flex items-center gap-2">
        <strong class="mr-auto text-base">📒 {{ t('games.dollhouse.book') }} · {{ found }}/{{ STICKERS.length }}</strong>
        <button type="button" class="px-1 text-lg leading-none font-black" :aria-label="t('games.close')" @click="book = false">×</button>
      </div>
      <p v-if="found === STICKERS.length" class="m-0 font-bold">🏆 {{ t('games.dollhouse.allFound') }}</p>
      <ul class="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-1.5 p-0">
        <li v-for="entry in stickers" :key="entry.sticker" class="grid grid-cols-[auto_1fr] items-center gap-2 border-2 p-1.5 text-xs" :class="entry.found ? 'border-foreground/70 bg-[#fff7c2] text-black' : 'border-dashed border-foreground/30 text-muted-foreground'" :data-sticker="entry.sticker" :data-found="entry.found">
          <span class="text-2xl" :class="entry.found ? '' : 'opacity-25 grayscale'">{{ entry.found ? STICKER_SIGN[entry.sticker] : '❔' }}</span>
          <span>
            <b v-if="entry.found">{{ t(`games.dollhouse.stickers.${entry.sticker}`) }}</b>
            <span v-else>{{ props.level === 'hard' ? '???' : t(`games.dollhouse.hints.${entry.sticker}`) }}</span>
          </span>
        </li>
      </ul>
    </div>
    <p class="m-0 text-center text-xs text-muted-foreground">{{ t('games.dollhouse.hint') }}</p>
  </div>
</template>
