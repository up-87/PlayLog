<script setup lang="ts">
import { vTooltip } from '@/directives/tooltip'
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { reducedMotion } from '../controls'
import { useGameSave, type GameProps } from '../registry'
import { chime, sfx, soundOn, toggleSound } from '../retro/sound'
import {
  DOLLS, dropDoll, dropLoose, FRIDGE_FOOD, HATS, HEIGHT, isLit, later, newHouse, nextSeason, ROOM_BOX, ROOMS, STICKERS, takeFromFridge, tapDoll, tapLoose,
  tapThing, THINGS, thingById, toggleNight, type Doll, type Fx, type House, type Loose, type RoomId, type Sticker, type Thing,
} from './house'

/*
 * The dollhouse, drawn with plain boxes and signs: rooms with their wallpaper, things to tap, dolls
 * and things lying about to drag anywhere. No end, no hurry; what is found goes into the sticker
 * book. On easy the things with something still to find twinkle now and then. Kept on the device
 * after every change.
 */
const props = defineProps<GameProps>()
const { t } = useI18n()
const keeper = useGameSave<House>()
const restored = keeper.restored
const house = ref<House>(restored && restored.v === 1 ? restored : newHouse())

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
const WALLPAPER: Record<RoomId, string> = {
  attic: 'repeating-linear-gradient(90deg,#d9b98c 0 6px,#cfae80 6px 7px)',
  bedroom: 'radial-gradient(circle at 50% 50%,#ffc7da 0 2px,transparent 2.5px) 0 0/14px 14px,#ffe4ee',
  kids: 'repeating-linear-gradient(45deg,#cdeaff 0 8px,#e4f4ff 8px 16px)',
  bath: 'linear-gradient(#ffffff 1px,transparent 1px) 0 0/10px 10px,linear-gradient(90deg,#ffffff 1px,transparent 1px) 0 0/10px 10px,#bde9e4',
  living: 'repeating-linear-gradient(90deg,#fff1c7 0 10px,#ffe9a8 10px 20px)',
  kitchen: 'conic-gradient(#fff 25%,#ffd9b0 0 50%,#fff 0 75%,#ffd9b0 0) 0 0/12px 12px',
  cellar: 'repeating-linear-gradient(0deg,#8a8a96 0 9px,#7a7a86 9px 10px)',
  garden: 'transparent',
}
const FLOORING: Record<RoomId, string> = { attic: '#9a6a3a', bedroom: '#b07a4a', kids: '#7ab0d8', bath: '#e8e8f0', living: '#a8683a', kitchen: '#d8c8a8', cellar: '#5a5a62', garden: 'transparent' }

// ---- what is shown ----

const zoomed = ref(false)
const fitWidth = ref(600)
const stageWidth = computed(() => (zoomed.value ? Math.max(720, fitWidth.value * 1.9) : fitWidth.value))
const stage = ref<HTMLElement | null>(null)
const scroller = ref<HTMLElement | null>(null)
const book = ref(false)
const bubbles = ref<{ id: number; x: number; y: number; sign: string }[]>([])
const flights = ref<{ id: number; sign: string; from: [number, number]; to: [number, number]; ms: number }[]>([])
const wiggling = ref<Record<string, boolean>>({})
const newSticker = ref<Sticker>()
const twinkle = ref<string>()
let fxId = 0
const timers = new Set<number>()
const after = (ms: number, run: () => void) => {
  const id = window.setTimeout(() => {
    timers.delete(id)
    run()
  }, ms)
  timers.add(id)
}

const pct = (x: number) => `${x}%`
const top = (y: number) => `${(y / HEIGHT) * 100}%`
const roomStyle = (room: RoomId) => {
  const box = ROOM_BOX[room]
  return { left: pct(box.x), top: top(box.y), width: pct(box.w), height: top(box.h), background: WALLPAPER[room] }
}
const dark = (room: RoomId) => !isLit(house.value, room)
const thingStyle = (thing: Thing) => ({ left: pct(thing.x), top: top(thing.y), fontSize: `${thing.size}cqw` })
const looks = computed(() => Object.fromEntries(THINGS.map(thing => [thing.id, thing.look(house.value)])))
const stickers = computed(() => STICKERS.map(sticker => ({ sticker, found: house.value.found.includes(sticker) })))

// ---- effects ----

function play(fx: Fx[]) {
  for (const effect of fx) {
    switch (effect.kind) {
      case 'say': {
        const id = ++fxId
        bubbles.value.push({ id, x: effect.x, y: effect.y, sign: effect.sign })
        after(1700, () => (bubbles.value = bubbles.value.filter(b => b.id !== id)))
        break
      }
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
        wiggling.value = { ...wiggling.value, [effect.thing]: true }
        after(600, () => (wiggling.value = { ...wiggling.value, [effect.thing]: false }))
        break
      case 'fly': {
        const id = ++fxId
        flights.value.push({ id, sign: effect.sign, from: effect.from, to: effect.to, ms: effect.ms })
        after(effect.ms + 50, () => (flights.value = flights.value.filter(f => f.id !== id)))
        break
      }
      case 'later':
        after(effect.ms, () => happen(effect.action))
        break
    }
  }
  keeper.save(house.value)
}

const LULLABY = [392, 330, 392, 330, 349, 294, 262]
const JINGLE = [523, 659, 784, 659, 698, 587, 523, 784]
const TUNE = [262, 262, 392, 392, 440, 440, 392]
function melody(notes: number[], gap: number, signAt?: [number, number]) {
  notes.forEach((note, i) =>
    after(i * gap, () => {
      chime(note, gap * 1.2)
      if (signAt && i % 2 === 0) play([{ kind: 'say', x: signAt[0] + (i % 3) - 1, y: signAt[1], sign: '🎵' }])
    }),
  )
}

function happen(action: string) {
  if (action === 'lullaby') melody(LULLABY, 420, [34.5, 47])
  else if (action === 'music') melody(JINGLE, 260, [12, 58])
  else if (action === 'tune') melody(TUNE, 380, [35.5, 69])
  else {
    const fx: Fx[] = []
    later(house.value, action, fx)
    play(fx)
  }
}

// ---- hands: tapping, and dragging dolls and loose things ----

function onThing(thing: Thing) {
  const fx: Fx[] = []
  tapThing(house.value, thing, fx)
  play(fx)
}
function fromFridge(index: number) {
  const fx: Fx[] = []
  takeFromFridge(house.value, index, fx)
  play(fx)
}
function onNight() {
  const fx: Fx[] = []
  toggleNight(house.value, fx)
  play(fx)
}
function onSeason() {
  const fx: Fx[] = []
  nextSeason(house.value, fx)
  play(fx)
}

type Held = { kind: 'doll'; doll: Doll } | { kind: 'loose'; item: Loose }
let drag: { pointer: number; held: Held; startX: number; startY: number; dx: number; dy: number; moved: boolean } | undefined
const dragging = ref<Held>()

function toHouse(event: PointerEvent): [number, number] {
  const box = stage.value!.getBoundingClientRect()
  return [((event.clientX - box.left) / box.width) * 100, ((event.clientY - box.top) / box.height) * HEIGHT]
}

function grab(event: PointerEvent, held: Held) {
  try {
    ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
  } catch {
    // A pointer that cannot be held still drags while it stays over the house.
  }
  const [x, y] = toHouse(event)
  const at = held.kind === 'doll' ? held.doll : held.item
  drag = { pointer: event.pointerId, held, startX: x, startY: y, dx: at.x - x, dy: at.y - y, moved: false }
}
function move(event: PointerEvent) {
  if (!drag || drag.pointer !== event.pointerId) return
  const [x, y] = toHouse(event)
  if (!drag.moved && Math.hypot(x - drag.startX, y - drag.startY) < 1.2) return
  if (!drag.moved) {
    drag.moved = true
    dragging.value = drag.held
    if (drag.held.kind === 'doll') drag.held.doll.seat = undefined
  }
  const at = drag.held.kind === 'doll' ? drag.held.doll : drag.held.item
  at.x = Math.max(0, Math.min(100, x + drag.dx))
  at.y = Math.max(4, Math.min(HEIGHT, y + drag.dy))
}
function drop(event: PointerEvent) {
  if (!drag || drag.pointer !== event.pointerId) return
  const was = drag
  drag = undefined
  dragging.value = undefined
  const fx: Fx[] = []
  const at = was.held.kind === 'doll' ? was.held.doll : was.held.item
  if (!was.moved) {
    if (was.held.kind === 'doll') tapDoll(house.value, was.held.doll, fx)
    else tapLoose(house.value, was.held.item, fx)
  } else if (was.held.kind === 'doll') dropDoll(house.value, was.held.doll, at.x, at.y - 3, fx)
  else dropLoose(house.value, was.held.item, at.x, at.y - 1.5, fx)
  play(fx)
}

const dollStyle = (doll: Doll) => {
  const seat = doll.seat ? thingById(doll.seat)?.seat : undefined
  return { left: pct(doll.x), top: top(doll.y), fontSize: `${doll.who === 4 || doll.who >= 6 ? 4.2 : 5.4}cqw`, '--lie': seat?.lie ? '-90deg' : '0deg' }
}
const dollName = (doll: Doll) => t(`games.dollhouse.dolls.${doll.who}`)

// ---- fitting the house to the room it has ----

let observer: ResizeObserver | undefined
function fit() {
  const area = scroller.value?.closest<HTMLElement>('[data-game-area]')
  const width = scroller.value?.clientWidth ?? 600
  const height = (area?.clientHeight ?? window.innerHeight * 0.8) - 64
  fitWidth.value = Math.max(280, Math.min(width, (height * 100) / HEIGHT))
}
function zoom() {
  zoomed.value = !zoomed.value
  void nextTick(() => {
    const el = scroller.value
    if (el && zoomed.value) el.scrollTo({ left: (el.scrollWidth - el.clientWidth) / 2, top: 0 })
  })
}

// On easy, a thing with something still to find twinkles now and then.
let twinkleTimer = 0
function nextTwinkle() {
  if (props.level === 'easy') {
    const hiding = Object.keys(HIDES).filter(id => HIDES[id]!.some(s => !house.value.found.includes(s)) && !looks.value[id]?.hidden)
    twinkle.value = hiding[Math.floor(Math.random() * hiding.length)]
  }
  twinkleTimer = window.setTimeout(nextTwinkle, 2600)
}

onMounted(() => {
  fit()
  observer = new ResizeObserver(fit)
  if (scroller.value) observer.observe(scroller.value)
  const area = scroller.value?.closest('[data-game-area]')
  if (area) observer.observe(area)
  if (fitWidth.value < 460) zoomed.value = true
  nextTwinkle()
})
onBeforeUnmount(() => {
  observer?.disconnect()
  window.clearTimeout(twinkleTimer)
  timers.forEach(id => window.clearTimeout(id))
  keeper.save(house.value)
})
const motion = !reducedMotion()
</script>

<template>
  <div class="mx-auto grid w-full gap-2" data-dollhouse>
    <div class="flex flex-wrap items-center gap-2 text-sm font-bold">
      <button type="button" class="border-2 border-foreground/70 bg-card px-2 py-0.5 hover:border-primary" :aria-pressed="house.night" v-tooltip="t('games.dollhouse.dayNight')" :aria-label="t('games.dollhouse.dayNight')" data-night @click="onNight">{{ house.night ? '🌙' : '☀️' }}</button>
      <button type="button" class="border-2 border-foreground/70 bg-card px-2 py-0.5 hover:border-primary" v-tooltip="t('games.dollhouse.season')" :aria-label="t('games.dollhouse.season')" data-season @click="onSeason">{{ { spring: '🌷', summer: '🌞', autumn: '🍂', winter: '❄️' }[house.season] }} {{ t(`games.dollhouse.seasons.${house.season}`) }}</button>
      <button type="button" class="border-2 border-foreground/70 bg-card px-2 py-0.5 hover:border-primary" :aria-pressed="zoomed" v-tooltip="t('games.dollhouse.zoom')" :aria-label="t('games.dollhouse.zoom')" data-zoom @click="zoom">{{ zoomed ? '🔎' : '🔍' }}</button>
      <button type="button" class="ml-auto border-2 border-foreground bg-primary px-2 py-0.5 text-primary-foreground shadow-[2px_2px_0_var(--hard-shadow)]" :aria-expanded="book" data-book @click="book = !book">📒 {{ house.found.length }}/{{ STICKERS.length }}</button>
      <button type="button" class="border-2 border-foreground/40 bg-card px-1.5 py-0.5 hover:border-foreground" :aria-pressed="soundOn" :aria-label="t('games.dollhouse.sound')" data-dollhouse-sound @click="toggleSound">{{ soundOn ? '🔊' : '🔇' }}</button>
    </div>

    <div ref="scroller" class="relative w-full overflow-auto overscroll-contain" data-house-scroll>
      <div
        ref="stage"
        class="dh-stage relative mx-auto select-none"
        :class="[house.night ? 'dh-night' : '', `dh-${house.season}`]"
        :style="{ width: `${stageWidth}px`, aspectRatio: `100 / ${HEIGHT}` }"
        data-house
        @pointermove="move"
        @pointerup="drop"
        @pointercancel="drop"
      >
        <!-- Sky, ground and the house's shell. -->
        <div class="dh-sky absolute inset-x-0 top-0" :style="{ height: top(77) }" />
        <div class="dh-ground absolute inset-x-0" :style="{ top: top(76), height: top(HEIGHT - 76) }" />
        <div class="absolute" :style="{ left: '3%', top: top(30), width: '74%', height: top(71) }" style="background: #b9774a; border: 2px solid #5a3a22" />
        <div class="dh-roof absolute" :style="{ left: '2%', top: top(1), width: '76%', height: top(30) }" />
        <div v-if="looks.fireplace?.inner === '🔥'" class="dh-smoke absolute" :style="{ left: '61%', top: top(0) }">💨</div>
        <div class="absolute" :style="{ left: '58%', top: top(3), width: '4%', height: top(9) }" style="background: #8a4a32; border: 2px solid #4a2a1a" />

        <!-- Rooms. -->
        <div v-for="room in ROOMS.filter(r => r !== 'garden')" :key="room" class="absolute overflow-hidden" :style="roomStyle(room)" :aria-label="t(`games.dollhouse.rooms.${room}`)" :data-room="room">
          <div class="absolute inset-x-0 bottom-0" :style="{ height: '9%', background: FLOORING[room] }" />
          <div class="pointer-events-none absolute inset-0 transition-colors duration-500" :class="dark(room) ? (room === 'cellar' ? 'bg-[#0b0b1a]/85' : 'bg-[#141a3a]/60') : 'bg-transparent'" />
        </div>

        <!-- Things. -->
        <template v-for="thing in THINGS" :key="thing.id">
          <button
            v-if="!looks[thing.id]!.hidden"
            type="button"
            class="dh-thing absolute -translate-x-1/2 -translate-y-full leading-none"
            :class="[wiggling[thing.id] && motion ? 'dh-wiggle' : '', looks[thing.id]!.anim && motion ? `dh-${looks[thing.id]!.anim}` : '', looks[thing.id]!.dim ? 'opacity-50 grayscale' : '', twinkle === thing.id ? 'dh-twinkle' : '', dark(thing.room) && thing.id !== 'bulb' && thing.id !== 'eyes' && !thing.id.startsWith('lamp') ? 'brightness-50' : '']"
            :style="thingStyle(thing)"
            :aria-label="t(`games.dollhouse.things.${thing.id}`)"
            :data-thing="thing.id"
            @click="onThing(thing)"
          >
            <template v-if="looks[thing.id]!.box === 'fridge'">
              <span class="dh-box block" style="width: 4.6cqw; height: 11cqw; background: #f4f6fb">
                <span v-if="looks[thing.id]!.inner" class="grid h-full grid-cols-2 content-start gap-[0.3cqw] p-[0.3cqw]" style="background: #dff2ff">
                  <span v-for="(food, i) in FRIDGE_FOOD" :key="food" role="button" tabindex="0" class="cursor-grab text-[2cqw] hover:scale-125" :aria-label="food" :data-fridge-food="i" @click.stop="fromFridge(i)" @keydown.enter.stop="fromFridge(i)">{{ food }}</span>
                </span>
                <span v-else class="absolute top-[30%] right-[0.5cqw] h-[2cqw] w-[0.4cqw] bg-[#888]" />
              </span>
            </template>
            <span v-else-if="looks[thing.id]!.box === 'oven'" class="dh-box grid place-items-center" style="width: 6cqw; height: 5.6cqw; background: #e8e2d8">
              <span class="grid h-[3cqw] w-[4.6cqw] place-items-center text-[2cqw]" style="background: #2b2233">{{ looks[thing.id]!.inner ?? '' }}</span>
            </span>
            <span v-else-if="looks[thing.id]!.box === 'counter'" class="dh-box block" style="width: 9cqw; height: 5cqw; background: #c89a6a" />
            <span v-else-if="looks[thing.id]!.box === 'hole'" class="block" style="width: 2.2cqw; height: 2cqw; background: #2b1a10; border-radius: 1.1cqw 1.1cqw 0 0">
              <span v-if="looks[thing.id]!.inner" class="text-[1.6cqw]">{{ looks[thing.id]!.inner }}</span>
            </span>
            <span v-else-if="looks[thing.id]!.box === 'feeder'" class="dh-box grid place-items-center" style="width: 3.4cqw; height: 3cqw; background: #c0603a">
              <span class="text-[1.8cqw]">{{ looks[thing.id]!.inner ?? '·' }}</span>
            </span>
            <span v-else-if="looks[thing.id]!.box === 'washer'" class="dh-box grid place-items-center" style="width: 5cqw; height: 5.4cqw; background: #f4f6fb">
              <span class="grid size-[3.2cqw] place-items-center rounded-full text-[1.8cqw]" :class="looks[thing.id]!.anim ? 'dh-spin' : ''" style="background: #9fd3ff; border: 0.3cqw solid #666">🫧</span>
            </span>
            <span v-else-if="looks[thing.id]!.box === 'fireplace'" class="dh-box grid place-items-end justify-center" style="width: 6cqw; height: 6cqw; background: #a04a3a">
              <span class="grid h-[3.4cqw] w-[4cqw] place-items-center text-[2.4cqw]" style="background: #2b1a10">{{ looks[thing.id]!.inner }}</span>
            </span>
            <span v-else-if="looks[thing.id]!.box === 'window'" class="grid size-[5cqw] place-items-center rounded-full text-[2.4cqw]" :style="{ background: house.night ? '#1b1f4a' : '#9fd8ff', border: '0.5cqw solid #6a4a2a' }">{{ looks[thing.id]!.inner }}</span>
            <template v-else>
              <span class="relative inline-block">
                {{ looks[thing.id]!.sign }}
                <span v-if="looks[thing.id]!.badge" class="absolute top-[18%] left-1/2 -translate-x-1/2 text-[0.42em]">{{ looks[thing.id]!.badge }}</span>
              </span>
            </template>
          </button>
        </template>

        <!-- Things lying about. -->
        <span
          v-for="item in house.loose"
          :key="`l${item.id}`"
          class="dh-drag absolute -translate-x-1/2 -translate-y-full cursor-grab leading-none"
          :class="dragging?.kind === 'loose' && dragging.item === item ? 'z-20 scale-125 cursor-grabbing' : 'z-10'"
          :style="{ left: pct(item.x), top: top(item.y), fontSize: '3.2cqw' }"
          role="button"
          :aria-label="item.sign"
          :data-loose="item.sign"
          @pointerdown.prevent.stop="grab($event, { kind: 'loose', item })"
        >{{ item.sign }}</span>

        <!-- Dolls. -->
        <span
          v-for="doll in house.dolls"
          :key="`d${doll.who}`"
          class="dh-doll dh-drag absolute -translate-x-1/2 -translate-y-full cursor-grab leading-none"
          :class="dragging?.kind === 'doll' && dragging.doll === doll ? 'z-30 scale-110 cursor-grabbing' : 'z-20'"
          :style="dollStyle(doll)"
          role="button"
          :aria-label="dollName(doll)"
          v-tooltip="dollName(doll)"
          :data-doll="doll.who"
          @pointerdown.prevent.stop="grab($event, { kind: 'doll', doll })"
        >
          <span class="relative inline-block" style="transform: rotate(var(--lie))">
            <span v-if="doll.hat !== undefined" class="absolute -top-[0.45em] left-1/2 -translate-x-1/2 text-[0.6em]">{{ HATS[doll.hat] }}</span>
            {{ DOLLS[doll.who] }}
          </span>
        </span>

        <!-- Speech, and things flying. -->
        <span
          v-for="bubble in bubbles"
          :key="`b${bubble.id}`"
          class="dh-bubble pointer-events-none absolute z-40 -translate-x-1/2 -translate-y-full border-2 border-[#2b2233] bg-white px-[0.6cqw] leading-tight whitespace-nowrap shadow-[2px_2px_0_#2b2233]"
          :style="{ left: pct(bubble.x), top: top(bubble.y), fontSize: '2.4cqw' }"
        >{{ bubble.sign }}</span>
        <span
          v-for="flight in flights"
          :key="`f${flight.id}`"
          class="dh-fly pointer-events-none absolute z-40 -translate-x-1/2 -translate-y-1/2 leading-none"
          :style="{ left: pct(flight.from[0]), top: top(flight.from[1]), fontSize: '3.4cqw', '--to-x': `${((flight.to[0] - flight.from[0]) / 100) * stageWidth}px`, '--to-y': `${((flight.to[1] - flight.from[1]) / HEIGHT) * stageWidth * (HEIGHT / 100)}px`, animationDuration: `${flight.ms}ms` }"
        >{{ flight.sign }}</span>
      </div>
    </div>

    <!-- A sticker just found, small at the bottom. -->
    <div v-if="newSticker" class="pointer-events-none fixed inset-x-0 bottom-6 z-50 grid justify-items-center" data-new-sticker>
      <span class="dh-pop flex items-center gap-2 border-2 border-foreground bg-[#ffe14a] px-3 py-1 font-black text-black shadow-[3px_3px_0_#000]">
        <span class="text-2xl">{{ STICKER_SIGN[newSticker] }}</span> {{ t(`games.dollhouse.stickers.${newSticker}`) }}
      </span>
    </div>

    <!-- The sticker book. -->
    <div v-if="book" class="fixed inset-x-3 top-16 bottom-6 z-50 mx-auto grid max-w-xl content-start gap-2 overflow-y-auto border-2 border-foreground bg-card p-3 shadow-[5px_5px_0_var(--hard-shadow)]" data-sticker-book>
      <div class="flex items-center gap-2">
        <strong class="mr-auto text-base">📒 {{ t('games.dollhouse.book') }} · {{ house.found.length }}/{{ STICKERS.length }}</strong>
        <button type="button" class="px-1 text-lg leading-none font-black" :aria-label="t('games.close')" @click="book = false">×</button>
      </div>
      <p v-if="house.found.length === STICKERS.length" class="m-0 font-bold">🏆 {{ t('games.dollhouse.allFound') }}</p>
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

<style scoped>
.dh-stage {
  container-type: inline-size;
  touch-action: pan-x pan-y;
}
.dh-sky {
  background: linear-gradient(#8fd3ff, #d9f2ff);
  transition: background 0.6s;
}
.dh-night .dh-sky {
  background: linear-gradient(#0d1035, #3a2f6a);
}
.dh-winter .dh-sky {
  background: linear-gradient(#b8c8d8, #eef4fa);
}
.dh-night.dh-winter .dh-sky {
  background: linear-gradient(#0d1035, #2a3050);
}
.dh-ground {
  background: linear-gradient(#5cbf4a 0 3%, #7b5634 3%);
}
.dh-autumn .dh-ground {
  background: linear-gradient(#c8a040 0 3%, #7b5634 3%);
}
.dh-winter .dh-ground {
  background: linear-gradient(#ffffff 0 3%, #7b5634 3%);
}
.dh-roof {
  background: #c8463a;
  clip-path: polygon(50% 0, 100% 100%, 0 100%);
  border-bottom: 0.6cqw solid #7a2a22;
}
.dh-winter .dh-roof {
  background: linear-gradient(#ffffff 0 35%, #c8463a 35%);
}
.dh-box {
  position: relative;
  border: 0.35cqw solid #2b2233;
}
.dh-thing {
  transform-origin: 50% 100%;
  transition: transform 0.15s, filter 0.4s;
}
.dh-thing:hover,
.dh-thing:focus-visible {
  transform: scale(1.12);
  outline: none;
}
.dh-drag {
  touch-action: none;
  transition: scale 0.12s;
}
.dh-doll > span {
  transition: transform 0.25s;
}
.dh-wiggle {
  animation: dh-wiggle 0.5s;
}
@keyframes dh-wiggle {
  0%, 100% { transform: rotate(0); }
  25% { transform: rotate(-8deg); }
  75% { transform: rotate(8deg); }
}
.dh-rock {
  animation: dh-wiggle 1.2s infinite;
}
.dh-shake {
  animation: dh-shake 0.3s infinite;
}
@keyframes dh-shake {
  0%, 100% { transform: none; }
  50% { transform: translate(1px, -1px); }
}
.dh-spin {
  animation: dh-spin 0.8s linear infinite;
}
@keyframes dh-spin {
  to { transform: rotate(360deg); }
}
.dh-float {
  animation: dh-float 4s ease-in-out infinite;
}
@keyframes dh-float {
  0%, 100% { transform: none; }
  50% { transform: translateY(-0.8cqw); }
}
.dh-glow {
  filter: drop-shadow(0 0 1cqw #ffe14a);
}
.dh-twinkle::after {
  content: '✨';
  position: absolute;
  top: -0.3em;
  right: -0.4em;
  font-size: 0.45em;
  animation: dh-pop 1.2s ease-out;
}
.dh-bubble {
  animation: dh-pop 0.25s ease-out;
}
.dh-pop {
  animation: dh-pop 0.3s ease-out;
}
@keyframes dh-pop {
  from { transform: scale(0.4); opacity: 0; }
  to { transform: none; opacity: 1; }
}
.dh-fly {
  animation-name: dh-fly;
  animation-timing-function: ease-in-out;
  animation-fill-mode: forwards;
}
@keyframes dh-fly {
  to { transform: translate(var(--to-x), var(--to-y)); }
}
.dh-smoke {
  font-size: 3cqw;
  animation: dh-float 2s ease-in-out infinite;
  opacity: 0.7;
}
@media (prefers-reduced-motion: reduce) {
  .dh-fly { animation-duration: 1ms !important; }
}
</style>
