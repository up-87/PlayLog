<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { vTooltip } from '@/directives/tooltip'
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import FrontBoard from './FrontBoard.vue'
import { BOT, CAPTURE, H, PROPERTY, W, YOU, type Game, type MapDeal, type Terrain } from './logic'
import { blankMap, encodeMap, decodeMap, keepMap, mapText, problems } from './maps'
import { GROUND, paint, ROAD, sideColor, sideDark, TERRAIN_SPRITES, WATER, SIDE, NEUTRAL } from './look'

/*
 * Grid Front's map editor: pick a terrain (and for a building whose it is), then tap or drag over the
 * map. With the mirror on, the other half follows, turned round and with the sides swapped, so the
 * map stays fair. Each side keeps one headquarters: a new one turns the old into a city. The map is
 * kept on this device under its name, played against the bot, or copied as text to share.
 */
const props = defineProps<{ name: string; deal: MapDeal; id?: string }>()
const emit = defineEmits<{ back: []; play: [text: string]; kept: [] }>()
const { t } = useI18n()

const name = ref(props.name)
const deal = shallowRef<MapDeal>({ terrain: [...props.deal.terrain], owner: [...props.deal.owner] })
const version = ref(0)
const id = ref(props.id)
const mirror = ref(true)
const tool = ref<Terrain>('forest')
const side = ref<number | null>(YOU)
const history: string[] = []
const canUndo = ref(false)
const note = ref('')
let noteTimer: number | undefined
onBeforeUnmount(() => window.clearTimeout(noteTimer))

const TOOLS: readonly Terrain[] = ['plain', 'road', 'bridge', 'forest', 'mountain', 'river', 'sea', 'city', 'factory', 'airfield', 'hq']
const property = computed(() => PROPERTY.has(tool.value))

/** The map as the board draws it: a game without units. */
const shown = computed<Game>(() => {
  void version.value
  return {
    v: 1, seed: '', level: 'easy', draws: 0, terrain: deal.value.terrain, owner: deal.value.owner, capture: Array(W * H).fill(CAPTURE),
    units: [], nextUnit: 1, players: [], turn: YOU, day: 1, phase: { kind: 'play' }, log: [], nextEntry: 1,
  }
})
const none = { move: [], strike: [], threat: [] }

/** Before a stroke: what to go back to. */
function remember() {
  history.push(encodeMap(deal.value))
  if (history.length > 60) history.shift()
  canUndo.value = true
}
function undo() {
  const last = history.pop()
  if (last) deal.value = decodeMap(last)!
  canUndo.value = history.length > 0
  version.value++
}

function set(tile: number, kind: Terrain, holder: number | null) {
  const map = deal.value
  if (kind === 'hq') {
    if (holder === null) holder = YOU
    // One headquarters a side: the old one becomes a city.
    map.terrain.forEach((other, each) => {
      if (other === 'hq' && map.owner[each] === holder && each !== tile) map.terrain[each] = 'city'
    })
  }
  map.terrain[tile] = kind
  map.owner[tile] = PROPERTY.has(kind) ? holder : null
}

function lay(tile: number) {
  const holder = property.value ? side.value : null
  set(tile, tool.value, holder)
  const twin = W * H - 1 - tile
  if (mirror.value && twin !== tile) set(twin, tool.value, holder === null ? null : 1 - holder)
  version.value++
}

// Tapping and dragging over the map.
let painting = false
let lastTile = -1
/** The last tile of a stroke, whose click follows it and lays nothing more. */
let strokeEnd = -1
const cellAt = (event: PointerEvent) => {
  const cell = document.elementFromPoint?.(event.clientX, event.clientY)?.getAttribute('data-cell')
  return cell === null || cell === undefined ? undefined : Number(cell)
}
function down(event: PointerEvent) {
  const tile = cellAt(event)
  if (tile === undefined) return
  painting = true
  remember()
  lastTile = tile
  lay(tile)
}
function moveOver(event: PointerEvent) {
  if (!painting) return
  const tile = cellAt(event)
  if (tile === undefined || tile === lastTile) return
  // A quick drag skips tiles: lay the ones on the way too.
  const [ax, ay, bx, by] = [lastTile % W, Math.floor(lastTile / W), tile % W, Math.floor(tile / W)]
  const steps = Math.max(Math.abs(bx - ax), Math.abs(by - ay))
  for (let step = 1; step <= steps; step++) lay(Math.round(ay + ((by - ay) * step) / steps) * W + Math.round(ax + ((bx - ax) * step) / steps))
  lastTile = tile
}
function up() {
  if (painting) strokeEnd = lastTile
  painting = false
  lastTile = -1
}
/** A tap without a pointer down (keyboard, tests): lays the one tile. */
function tap(tile: number) {
  if (tile === strokeEnd || painting) {
    strokeEnd = -1
    return
  }
  remember()
  lay(tile)
}

const issues = computed(() => (void version.value, problems(deal.value)))
const counts = computed(() => {
  void version.value
  const of = (p: number) => deal.value.owner.filter(holder => holder === p).length
  return { you: of(YOU), bot: of(BOT), neutral: deal.value.terrain.filter((kind, tile) => PROPERTY.has(kind) && deal.value.owner[tile] === null).length }
})
const title = computed(() => name.value.trim() || t('games.front.maps.untitled'))

function say(text: string) {
  note.value = text
  window.clearTimeout(noteTimer)
  noteTimer = window.setTimeout(() => { note.value = '' }, 1800)
}
function keep() {
  id.value = keepMap(title.value, deal.value, id.value)
  say(t('games.front.maps.kept'))
  emit('kept')
}
async function copy() {
  try {
    await navigator.clipboard.writeText(mapText(title.value, deal.value))
    say(t('games.front.maps.copied'))
  } catch {
    say(t('games.front.maps.copyFailed'))
  }
}
function play() {
  if (issues.value.length) return
  id.value = keepMap(title.value, deal.value, id.value)
  emit('play', mapText(title.value, deal.value))
}
function clear() {
  remember()
  deal.value = blankMap()
  version.value++
}

/** A small picture of a terrain for its button. */
function swatch(kind: Terrain, holder: number | null) {
  const sprite = TERRAIN_SPRITES[kind]
  return {
    ground: GROUND[kind],
    strip: kind === 'road' ? ROAD : kind === 'river' ? WATER : kind === 'bridge' ? '#4b3a22' : undefined,
    paint: sprite ? paint(sprite, sideColor(holder), sideDark(holder)) : [],
  }
}
const SIDES = [YOU, BOT, null] as const
const sideTip = (p: number | null) => (p === null ? t('games.front.maps.neutral') : t(`games.front.sides.${p}`))
</script>

<template>
  <div class="mx-auto flex h-full w-full max-w-xl flex-col gap-1.5" data-front-editor>
    <!-- Name, mirror, undo. -->
    <div class="flex items-center gap-1.5">
      <input v-model="name" class="h-9 min-w-0 flex-1 border-2 border-input bg-background px-2 text-sm font-bold" maxlength="40" :placeholder="t('games.front.maps.untitled')" :aria-label="t('games.front.maps.name')" data-map-name />
      <button type="button" class="h-9 border-2 px-2 text-sm font-black" :class="mirror ? 'border-foreground bg-primary text-primary-foreground' : 'border-foreground/50'" :aria-pressed="mirror" v-tooltip="t('games.front.maps.mirrorTip')" data-mirror @click="mirror = !mirror">🪞 {{ t('games.front.maps.mirror') }}</button>
      <button type="button" class="grid size-9 place-items-center border-2 border-foreground/70 disabled:opacity-35" :disabled="!canUndo" v-tooltip="t('games.front.maps.undo')" :aria-label="t('games.front.maps.undo')" data-undo @click="undo">↶</button>
      <button type="button" class="grid size-9 place-items-center border-2 border-foreground/70 text-lg" v-tooltip="t('games.front.maps.back')" :aria-label="t('games.front.maps.back')" data-editor-back @click="emit('back')">✕</button>
    </div>

    <!-- What to lay. -->
    <div class="grid grid-cols-11 gap-0.5" role="radiogroup" :aria-label="t('games.front.maps.terrain')">
      <button
        v-for="kind in TOOLS"
        :key="kind"
        type="button"
        role="radio"
        :aria-checked="tool === kind"
        class="aspect-square border-2 p-0"
        :class="tool === kind ? 'border-foreground ring-2 ring-primary' : 'border-foreground/30'"
        v-tooltip="t(`games.front.terrain.${kind}`)"
        :aria-label="t(`games.front.terrain.${kind}`)"
        :data-tool="kind"
        @click="tool = kind"
      >
        <svg viewBox="0 0 10 10" class="block size-full" shape-rendering="crispEdges" aria-hidden="true">
          <rect width="10" height="10" :fill="swatch(kind, PROPERTY.has(kind) ? (kind === 'hq' && side === null ? YOU : side) : null).ground" />
          <rect v-if="swatch(kind, null).strip" x="0" y="3.5" width="10" height="3" :fill="swatch(kind, null).strip" />
          <rect v-if="kind === 'sea'" x="2" y="3" width="3" height="1" fill="#7dd3fc" />
          <path v-for="layer in swatch(kind, PROPERTY.has(kind) ? (kind === 'hq' && side === null ? YOU : side) : null).paint" :key="layer.fill" :d="layer.d" :fill="layer.fill" />
        </svg>
      </button>
    </div>
    <div class="flex h-8 items-center gap-1.5 text-xs">
      <template v-if="property">
        <span class="font-bold">{{ t('games.front.maps.holder') }}</span>
        <button
          v-for="p in SIDES"
          :key="String(p)"
          type="button"
          class="flex h-7 items-center gap-1 border-2 px-1.5 font-bold disabled:opacity-35"
          :class="side === p ? 'border-foreground' : 'border-foreground/30'"
          :disabled="tool === 'hq' && p === null"
          :aria-pressed="side === p"
          :data-holder="p ?? 'none'"
          @click="side = p"
        >
          <span class="size-3 border border-black/60" :style="{ background: p === null ? NEUTRAL : SIDE[p] }" />{{ sideTip(p) }}
        </button>
      </template>
      <span v-else class="text-muted-foreground">{{ t(`games.front.terrain.${tool}`) }}</span>
      <span class="ml-auto font-mono whitespace-nowrap" v-tooltip="t('games.front.maps.countsTip')" data-counts>
        <span :style="{ color: SIDE[0] }">■</span>{{ counts.you }} <span :style="{ color: SIDE[1] }">■</span>{{ counts.bot }} <span class="text-muted-foreground">□{{ counts.neutral }}</span>
      </span>
    </div>

    <!-- The map. -->
    <div class="relative min-h-0 flex-1">
      <div
        class="relative mx-auto aspect-[10/14] h-full max-w-full touch-none border-2 border-foreground shadow-[3px_3px_0_var(--hard-shadow)]"
        @pointerdown="down"
        @pointermove="moveOver"
        @pointerup="up"
        @pointercancel="up"
        @pointerleave="up"
      >
        <FrontBoard :game="shown" :units="[]" :version="version" :marks="none" :pops="[]" @tile="tap" />
        <span v-if="note" class="pointer-events-none absolute top-1 left-1/2 -translate-x-1/2 border-2 border-foreground bg-white px-2 py-0.5 text-sm font-black whitespace-nowrap text-black" role="status" data-note>{{ note }}</span>
      </div>
    </div>

    <!-- What is missing, and what to do with the map. -->
    <p class="m-0 min-h-5 text-xs font-bold" :class="issues.length ? 'text-destructive' : ''" data-verdict>
      {{ issues.length ? issues.map(issue => t(`games.front.maps.problem.${issue}`)).join(' ') : t('games.front.maps.ready') }}
    </p>
    <div class="flex flex-wrap gap-1.5">
      <button type="button" class="h-10 border-2 border-foreground bg-primary px-3 text-sm font-black text-primary-foreground disabled:opacity-40" :disabled="issues.length > 0" data-play-map @click="play">▶ {{ t('games.front.maps.play') }}</button>
      <button type="button" class="h-10 border-2 border-foreground/70 px-3 text-sm font-bold" data-keep-map @click="keep"><GameIcon name="save" /> {{ t('games.front.maps.keep') }}</button>
      <button type="button" class="h-10 border-2 border-foreground/70 px-3 text-sm font-bold" data-copy-map @click="copy"><GameIcon name="clipboard" /> {{ t('games.front.maps.copy') }}</button>
      <button type="button" class="h-10 border-2 border-foreground/70 px-3 text-sm font-bold" data-clear-map @click="clear">{{ t('games.front.maps.clear') }}</button>
    </div>
  </div>
</template>
