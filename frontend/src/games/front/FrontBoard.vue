<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { CAPTURE, H, neighbours, PROPERTY, shown, W, xOf, yOf, type Game, type Terrain, type Unit } from './logic'
import { GROUND, paint, ROAD, ROAD_EDGE, sideColor, sideDark, TERRAIN_SPRITES, UNIT_SPRITES, WATER, WATER_LIGHT } from './look'

/** A pop-up over a tile: damage, a capture's progress, a unit built. */
export type Pop = { id: number; at: number; text: string; tone: 'hit' | 'boom' | 'flag' | 'good' }

/** The map: terrain, properties in their holders' colours, the units, where the chosen unit may go and strike, and the pop-ups. */
const props = defineProps<{
  game: Game
  /** The units as shown, which may lag behind the game while a move is played out. */
  units: Unit[]
  /** Counts the game's changes: the game is changed in place, so this tells the map to look again. */
  version: number
  selected?: number
  /** Tiles to tint: where the unit may move, what it may strike, what an enemy threatens. */
  marks: { move: number[]; strike: number[]; threat: number[] }
  picked?: number
  pops: Pop[]
}>()
const emit = defineEmits<{ tile: [tile: number] }>()
const { t } = useI18n()

const tiles = [...Array(W * H).keys()]
const isRoad = (kind: Terrain | undefined) => kind === 'road' || kind === 'bridge'
const isWater = (kind: Terrain | undefined) => kind === 'river' || kind === 'bridge' || kind === 'sea'

/** A road's or river's strip: a middle piece and an arm towards each neighbour it joins. */
function strips(tile: number, joins: (other: Terrain) => boolean, width: number) {
  const x = xOf(tile)
  const y = yOf(tile)
  const lo = (1 - width) / 2
  const out = [{ x: x + lo, y: y + lo, w: width, h: width }]
  for (const next of neighbours(tile)) {
    if (!joins(props.game.terrain[next]!)) continue
    const dx = xOf(next) - x
    const dy = yOf(next) - y
    if (dx === 1) out.push({ x: x + lo + width, y: y + lo, w: 1 - lo - width, h: width })
    if (dx === -1) out.push({ x, y: y + lo, w: lo, h: width })
    if (dy === 1) out.push({ x: x + lo, y: y + lo + width, w: width, h: 1 - lo - width })
    if (dy === -1) out.push({ x: x + lo, y, w: width, h: lo })
  }
  return out
}

const ground = computed(() => (void props.version, tiles.map(tile => {
  const kind = props.game.terrain[tile]!
  return {
    tile,
    kind,
    x: xOf(tile),
    y: yOf(tile),
    water: isWater(kind) && kind !== 'sea' ? strips(tile, other => isWater(other), 0.5) : [],
    road: isRoad(kind) ? strips(tile, other => isRoad(other) || PROPERTY.has(other), 0.36) : [],
    sprite: TERRAIN_SPRITES[kind] ? paint(TERRAIN_SPRITES[kind]!, sideColor(props.game.owner[tile]), sideDark(props.game.owner[tile])) : undefined,
    tuft: kind === 'plain' && (tile * 7 + 3) % 5 === 0,
  }
})))

const capturing = computed(() => (void props.version, props.units.filter(unit => props.game.capture[unit.at] !== CAPTURE && PROPERTY.has(props.game.terrain[unit.at]!))))
const unitPaint = (unit: Unit) => paint(UNIT_SPRITES[unit.kind], sideColor(unit.owner), sideDark(unit.owner))
</script>

<template>
  <svg :viewBox="`0 0 ${W} ${H}`" class="front-map h-full w-full select-none" shape-rendering="crispEdges" role="img" :aria-label="t('games.front.board')" data-front-board>
    <!-- The ground: grass, sea, rivers and roads. -->
    <g v-for="cell in ground" :key="`g${cell.tile}`" :data-terrain="cell.kind">
      <rect :x="cell.x" :y="cell.y" width="1" height="1" :fill="GROUND[cell.kind]" />
      <template v-if="cell.kind === 'sea'">
        <rect :x="cell.x + 0.2" :y="cell.y + 0.3" width="0.3" height="0.08" :fill="WATER_LIGHT" opacity="0.6" />
        <rect :x="cell.x + 0.5" :y="cell.y + 0.7" width="0.3" height="0.08" :fill="WATER_LIGHT" opacity="0.6" />
      </template>
      <rect v-for="(piece, index) in cell.water" :key="`w${index}`" :x="piece.x" :y="piece.y" :width="piece.w" :height="piece.h" :fill="WATER" />
      <template v-if="cell.road.length">
        <rect v-for="(piece, index) in cell.road" :key="`r${index}`" :x="piece.x - 0.04" :y="piece.y - 0.04" :width="piece.w + 0.08" :height="piece.h + 0.08" :fill="ROAD_EDGE" />
        <rect v-for="(piece, index) in cell.road" :key="`s${index}`" :x="piece.x" :y="piece.y" :width="piece.w" :height="piece.h" :fill="cell.kind === 'bridge' ? '#b98b52' : ROAD" />
      </template>
      <rect v-if="cell.tuft" :x="cell.x + 0.2" :y="cell.y + 0.6" width="0.1" height="0.1" fill="#5fa83f" />
      <g v-if="cell.sprite" :transform="`translate(${cell.x} ${cell.y}) scale(0.1)`">
        <path v-for="layer in cell.sprite" :key="layer.fill" :d="layer.d" :fill="layer.fill" />
      </g>
    </g>
    <!-- Faint lines between the tiles. -->
    <g stroke="#000" stroke-opacity="0.08" stroke-width="0.02" pointer-events="none">
      <line v-for="x in W - 1" :key="`vx${x}`" :x1="x" :y1="0" :x2="x" :y2="H" />
      <line v-for="y in H - 1" :key="`hy${y}`" :x1="0" :y1="y" :x2="W" :y2="y" />
    </g>

    <!-- Where the chosen unit may go and strike, what an enemy threatens. -->
    <g pointer-events="none">
      <rect v-for="tile in marks.threat" :key="`t${tile}`" :x="xOf(tile)" :y="yOf(tile)" width="1" height="1" fill="#f97316" opacity="0.35" data-threat />
      <rect v-for="tile in marks.move" :key="`m${tile}`" :x="xOf(tile) + 0.03" :y="yOf(tile) + 0.03" width="0.94" height="0.94" fill="#60a5fa" opacity="0.6" class="front-pulse" data-move />
      <rect v-for="tile in marks.strike" :key="`s${tile}`" :x="xOf(tile) + 0.03" :y="yOf(tile) + 0.03" width="0.94" height="0.94" fill="#ef4444" opacity="0.55" class="front-pulse" data-strike />
      <rect v-if="picked !== undefined" :x="xOf(picked) + 0.04" :y="yOf(picked) + 0.04" width="0.92" height="0.92" fill="none" stroke="#facc15" stroke-width="0.08" data-picked />
    </g>

    <!-- The units. -->
    <g
      v-for="unit in units"
      :key="`u${unit.id}`"
      class="front-unit"
      :class="{ 'front-done': unit.done && unit.owner === game.turn && game.phase.kind === 'play' }"
      :style="{ transform: `translate(${xOf(unit.at)}px, ${yOf(unit.at)}px)` }"
      pointer-events="none"
      :data-unit="unit.kind"
      :data-owner="unit.owner"
      :data-at="unit.at"
    >
      <rect v-if="unit.id === selected" x="0.02" y="0.02" width="0.96" height="0.96" fill="none" stroke="#facc15" stroke-width="0.07" />
      <g :transform="unit.owner === 1 ? 'translate(0.95 0.05) scale(-0.09 0.09)' : 'translate(0.05 0.05) scale(0.09)'">
        <path v-for="layer in unitPaint(unit)" :key="layer.fill" :d="layer.d" :fill="layer.fill" />
      </g>
      <g v-if="shown(unit.hp) < 10">
        <rect x="0.6" y="0.6" width="0.38" height="0.38" fill="#111827" />
        <text x="0.79" y="0.85" font-size="0.32" font-weight="900" text-anchor="middle" fill="#fff" shape-rendering="auto" data-hp>{{ shown(unit.hp) }}</text>
      </g>
    </g>
    <!-- Captures under way. -->
    <g v-for="unit in capturing" :key="`c${unit.id}`" :transform="`translate(${xOf(unit.at)} ${yOf(unit.at)})`" pointer-events="none" data-capture>
      <rect x="0.02" y="0.02" width="0.42" height="0.3" fill="#111827" />
      <text x="0.23" y="0.25" font-size="0.24" font-weight="900" text-anchor="middle" fill="#facc15" shape-rendering="auto">{{ game.capture[unit.at] }}</text>
    </g>

    <!-- Pop-ups. -->
    <g v-for="pop in pops" :key="`p${pop.id}`" :transform="`translate(${xOf(pop.at) + 0.5} ${yOf(pop.at)})`" pointer-events="none" data-pop>
      <text
        class="front-pop"
        y="0.1"
        font-size="0.42"
        font-weight="900"
        text-anchor="middle"
        :fill="pop.tone === 'hit' ? '#fef2f2' : pop.tone === 'flag' ? '#fde047' : pop.tone === 'good' ? '#dcfce7' : '#fff'"
        stroke="#111827"
        stroke-width="0.08"
        paint-order="stroke"
        shape-rendering="auto"
      >{{ pop.text }}</text>
    </g>

    <!-- Taps. -->
    <rect
      v-for="tile in tiles"
      :key="`h${tile}`"
      :x="xOf(tile)"
      :y="yOf(tile)"
      width="1"
      height="1"
      fill="transparent"
      class="cursor-pointer"
      :data-cell="tile"
      @click="emit('tile', tile)"
    />
  </svg>
</template>

<style scoped>
.front-unit { transition: transform 0.09s linear; }
.front-done { filter: grayscale(0.75) brightness(0.8); }
.front-pulse { animation: front-pulse 1.2s ease-in-out infinite; }
.front-pop { animation: front-pop 1.1s ease-out forwards; }
@keyframes front-pulse { 50% { opacity: 0.4; } }
@keyframes front-pop {
  from { opacity: 0; transform: translateY(0.35px); }
  15% { opacity: 1; transform: translateY(0); }
  80% { opacity: 1; }
  to { opacity: 0; transform: translateY(-0.25px); }
}
@media (prefers-reduced-motion: reduce) {
  .front-unit { transition: none; }
  .front-pulse, .front-pop { animation: none; }
}
</style>
