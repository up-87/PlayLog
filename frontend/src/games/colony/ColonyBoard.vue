<script setup lang="ts">
import { vTooltip } from '@/directives/tooltip'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { cableLength, pips, type Game } from './logic'
import { PORT_ICON, RES_COLOR, RES_ICON, SEAT_COLORS, WASTE_COLOR, WASTE_ICON } from './look'

/** The map: tiles with their numbers, the ports, everyone's cables and buildings, and where a click may place something. */
const props = defineProps<{
  game: Game
  targets: { vertices: number[]; edges: number[]; tiles: number[] }
  /** Tiles that just yielded, lit up a moment. */
  flash: number[]
  /** Counts the game's changes: the game is changed in place, so this tells the map to look again. */
  version: number
}>()
const emit = defineEmits<{ vertex: [v: number]; edge: [e: number]; tile: [t: number] }>()
const { t } = useI18n()

const points = (corners: number[]) => corners.map(v => `${props.game.vertices[v]!.x.toFixed(3)},${props.game.vertices[v]!.y.toFixed(3)}`).join(' ')
const ends = (e: number) => {
  const edge = props.game.edges[e]!
  const a = props.game.vertices[edge.a]!
  const b = props.game.vertices[edge.b]!
  return { x1: a.x, y1: a.y, x2: b.x, y2: b.y }
}

const ports = computed(() =>
  props.game.edges.flatMap((edge, e) => {
    if (!edge.port) return []
    const a = props.game.vertices[edge.a]!
    const b = props.game.vertices[edge.b]!
    const mx = (a.x + b.x) / 2
    const my = (a.y + b.y) / 2
    const length = Math.hypot(mx, my)
    return [{ e, port: edge.port, a, b, x: mx + (mx / length) * 0.55, y: my + (my / length) * 0.55 }]
  }),
)
const cables = computed(() => (void props.version, props.game.cable.flatMap((owner, e) => (owner === null ? [] : [{ e, owner, ...ends(e) }]))))
const buildings = computed(() => (void props.version, props.game.owner.flatMap((owner, v) => (owner === null ? [] : [{ v, owner, centre: props.game.centre[v]!, x: props.game.vertices[v]!.x, y: props.game.vertices[v]!.y }]))))
const vertexTargets = computed(() => new Set(props.targets.vertices))

// ---- what hovering (or a long press) tells ----

const seat = (p: number) => t(`games.colony.seats.${p}`)
const tileSign = (index: number) => {
  const tile = props.game.tiles[index]!
  return `${tile.res ? RES_ICON[tile.res] : WASTE_ICON}${tile.num ?? ''}${index === props.game.hacker ? '🦹' : ''}`
}
/** A tile: its resource and number, how often that comes up, who it yields to, and whether the hacker blocks it. */
function tileTip(index: number): string {
  const tile = props.game.tiles[index]!
  if (!tile.res || tile.num === null) return [t('games.colony.tips.waste'), index === props.game.hacker ? t('games.colony.tips.blocked') : ''].filter(Boolean).join('\n')
  const gets = new Map<number, number>()
  for (const v of tile.corners) {
    const owner = props.game.owner[v]
    if (owner !== null && owner !== undefined) gets.set(owner, (gets.get(owner) ?? 0) + (props.game.centre[v] ? 2 : 1))
  }
  const list = [...gets].sort(([a], [b]) => a - b).map(([p, n]) => `${seat(p)} +${n}`).join(', ')
  return [
    t('games.colony.tips.tile', { res: `${RES_ICON[tile.res]} ${t(`games.colony.res.${tile.res}`)}`, num: tile.num, chance: pips(tile.num) }),
    list ? t('games.colony.tips.yields', { list }) : t('games.colony.tips.nobody'),
    index === props.game.hacker ? t('games.colony.tips.blocked') : '',
  ].filter(Boolean).join('\n')
}
function portLine(port: NonNullable<Game['edges'][number]['port']>): string {
  return port === 'any' ? t('games.colony.tips.portAny') : t('games.colony.tips.portRes', { res: `${RES_ICON[port]} ${t(`games.colony.res.${port}`)}` })
}
/** A port: its rate and who holds it. */
function portTip(e: number): string {
  const edge = props.game.edges[e]!
  const holders = [...new Set([edge.a, edge.b].map(v => props.game.owner[v]).filter((owner): owner is number => owner !== null && owner !== undefined))]
  return [portLine(edge.port!), holders.length ? t('games.colony.tips.portHeld', { list: holders.map(seat).join(', ') }) : t('games.colony.tips.portFree')].join('\n')
}
/** The yielding tiles at a corner and how often one of them comes up together. */
function cornerLines(v: number, each: number): string[] {
  const vertex = props.game.vertices[v]!
  const land = vertex.tiles.filter(index => props.game.tiles[index]!.num !== null)
  const chance = land.reduce((sum, index) => sum + pips(props.game.tiles[index]!.num), 0)
  const lines = land.length
    ? [each ? t('games.colony.tips.gets', { n: each, tiles: land.map(tileSign).join(' ') }) : t('games.colony.tips.corner', { tiles: land.map(tileSign).join(' ') }), t('games.colony.tips.chance', { chance })]
    : [t('games.colony.tips.getsNothing')]
  if (vertex.port) lines.push(t('games.colony.tips.port', { ratio: vertex.port === 'any' ? '3:1' : '2:1', icon: PORT_ICON[vertex.port] }))
  return lines
}
/** A node or data centre, or a free corner one may go on. */
function vertexTip(v: number): string {
  const owner = props.game.owner[v]
  if (owner === null || owner === undefined) return cornerLines(v, 0).join('\n')
  const centre = props.game.centre[v]!
  return [t('games.colony.tips.piece', { build: t(`games.colony.build.${centre ? 'centre' : 'node'}`), player: seat(owner) }), ...cornerLines(v, centre ? 2 : 1)].join('\n')
}
function cableTip(owner: number): string {
  return [t('games.colony.tips.piece', { build: t('games.colony.build.cable'), player: seat(owner) }), t('games.colony.tips.cableLength', { n: cableLength(props.game, owner) })].join('\n')
}
</script>

<template>
  <svg viewBox="-5.3 -4.9 10.6 9.8" class="h-full w-full select-none" role="img" :aria-label="t('games.colony.board')" data-colony-board>
    <defs>
      <radialGradient id="colony-sea" cx="50%" cy="50%" r="60%">
        <stop offset="0%" stop-color="#1e3a5f" />
        <stop offset="100%" stop-color="#0b1a2e" />
      </radialGradient>
    </defs>
    <rect x="-5.3" y="-4.9" width="10.6" height="9.8" rx="0.4" fill="url(#colony-sea)" />

    <!-- Ports: a dock on the coast, joined to its two corners. -->
    <g v-for="port in ports" :key="`p${port.e}`" v-tooltip="portTip(port.e)" :data-port="port.port">
      <line :x1="port.a.x" :y1="port.a.y" :x2="port.x" :y2="port.y" stroke="#e2e8f0" stroke-width="0.06" stroke-dasharray="0.08 0.06" />
      <line :x1="port.b.x" :y1="port.b.y" :x2="port.x" :y2="port.y" stroke="#e2e8f0" stroke-width="0.06" stroke-dasharray="0.08 0.06" />
      <circle :cx="port.x" :cy="port.y" r="0.36" fill="#f8fafc" stroke="#0f172a" stroke-width="0.04" />
      <text :x="port.x" :y="port.y - 0.04" font-size="0.26" text-anchor="middle" dominant-baseline="middle">{{ PORT_ICON[port.port] }}</text>
      <text :x="port.x" :y="port.y + 0.22" font-size="0.15" font-weight="900" text-anchor="middle" fill="#0f172a">{{ port.port === 'any' ? '3:1' : '2:1' }}</text>
    </g>

    <!-- Tiles. -->
    <g
      v-for="(tile, index) in game.tiles"
      :key="`t${index}`"
      :data-tile="index"
      :data-res="tile.res ?? 'waste'"
      v-tooltip="tileTip(index)"
      :class="{ 'cursor-pointer': targets.tiles.includes(index) }"
      @click="targets.tiles.includes(index) && emit('tile', index)"
    >
      <polygon :points="points(tile.corners)" :fill="tile.res ? RES_COLOR[tile.res] : WASTE_COLOR" stroke="#0f172a" stroke-width="0.05" />
      <polygon v-if="flash.includes(index)" :points="points(tile.corners)" fill="#ffffff" class="colony-flash" pointer-events="none" />
      <text :x="tile.x" :y="tile.y - 0.42" font-size="0.46" text-anchor="middle" dominant-baseline="middle">{{ tile.res ? RES_ICON[tile.res] : WASTE_ICON }}</text>
      <g v-if="tile.num !== null">
        <circle :cx="tile.x" :cy="tile.y + 0.25" r="0.3" fill="#fef3c7" stroke="#0f172a" stroke-width="0.035" />
        <text :x="tile.x" :y="tile.y + 0.22" font-size="0.27" font-weight="900" text-anchor="middle" dominant-baseline="middle" :fill="tile.num === 6 || tile.num === 8 ? '#b91c1c' : '#0f172a'">{{ tile.num }}</text>
        <circle
          v-for="dot in pips(tile.num)"
          :key="dot"
          :cx="tile.x + (dot - (pips(tile.num) + 1) / 2) * 0.07"
          :cy="tile.y + 0.42"
          r="0.024"
          :fill="tile.num === 6 || tile.num === 8 ? '#b91c1c' : '#0f172a'"
        />
      </g>
      <polygon v-if="targets.tiles.includes(index)" :points="points(tile.corners)" fill="#facc15" class="colony-pulse" stroke="#facc15" stroke-width="0.1" data-target-tile />
    </g>

    <!-- The hacker. -->
    <g class="colony-hop pointer-events-none" :key="`h${game.hacker}`" data-hacker>
      <circle :cx="game.tiles[game.hacker]!.x" :cy="game.tiles[game.hacker]!.y + 0.15" r="0.42" fill="#0f172a" opacity="0.75" />
      <text :x="game.tiles[game.hacker]!.x" :y="game.tiles[game.hacker]!.y + 0.17" font-size="0.55" text-anchor="middle" dominant-baseline="middle">🦹</text>
    </g>

    <!-- Cables. -->
    <g v-for="cable in cables" :key="`c${cable.e}`" v-tooltip="cableTip(cable.owner)" :data-cable="cable.owner">
      <line v-bind="{ x1: cable.x1, y1: cable.y1, x2: cable.x2, y2: cable.y2 }" stroke="#0f172a" stroke-width="0.22" stroke-linecap="round" />
      <line v-bind="{ x1: cable.x1, y1: cable.y1, x2: cable.x2, y2: cable.y2 }" :stroke="SEAT_COLORS[cable.owner]" stroke-width="0.13" stroke-linecap="round" />
    </g>

    <!-- Places a cable may go. -->
    <line
      v-for="e in targets.edges"
      :key="`te${e}`"
      v-bind="ends(e)"
      stroke="#facc15"
      stroke-width="0.26"
      stroke-linecap="round"
      class="colony-pulse cursor-pointer"
      data-target-edge
      @click="emit('edge', e)"
    />

    <!-- Nodes and data centres. -->
    <g v-for="building in buildings" :key="`b${building.v}`" :transform="`translate(${building.x} ${building.y})`" :data-building="building.centre ? 'centre' : 'node'" :data-owner="building.owner" v-tooltip="vertexTip(building.v)" :class="{ 'cursor-pointer': vertexTargets.has(building.v) }" @click="vertexTargets.has(building.v) && emit('vertex', building.v)">
      <template v-if="building.centre">
        <rect x="-0.27" y="-0.3" width="0.54" height="0.56" rx="0.05" :fill="SEAT_COLORS[building.owner]" stroke="#0f172a" stroke-width="0.05" />
        <line x1="-0.16" y1="-0.15" x2="0.16" y2="-0.15" stroke="#f8fafc" stroke-width="0.05" />
        <line x1="-0.16" y1="-0.02" x2="0.16" y2="-0.02" stroke="#f8fafc" stroke-width="0.05" />
        <line x1="-0.16" y1="0.11" x2="0.16" y2="0.11" stroke="#f8fafc" stroke-width="0.05" />
      </template>
      <template v-else>
        <rect x="-0.17" y="-0.17" width="0.34" height="0.34" rx="0.06" :fill="SEAT_COLORS[building.owner]" stroke="#0f172a" stroke-width="0.05" />
        <circle cx="0" cy="0" r="0.05" fill="#f8fafc" />
      </template>
    </g>

    <!-- Corners a node may go on (or a node to raise to a data centre). -->
    <circle
      v-for="v in targets.vertices"
      :key="`tv${v}`"
      :cx="game.vertices[v]!.x"
      :cy="game.vertices[v]!.y"
      :r="game.owner[v] === null ? 0.2 : 0.3"
      fill="#facc15"
      fill-opacity="0.55"
      stroke="#facc15"
      stroke-width="0.06"
      class="colony-pulse cursor-pointer"
      v-tooltip="vertexTip(v)"
      data-target-vertex
      @click="emit('vertex', v)"
    />
  </svg>
</template>

<style scoped>
.colony-pulse { animation: colony-pulse 1s ease-in-out infinite; }
.colony-flash { animation: colony-flash 1.1s ease-out forwards; }
.colony-hop { animation: colony-hop 0.35s ease-out; transform-box: fill-box; transform-origin: center; }
polygon.colony-pulse { fill-opacity: 0.25; }
@keyframes colony-pulse { 50% { opacity: 0.45; } }
@keyframes colony-flash { from { opacity: 0.7; } to { opacity: 0; } }
@keyframes colony-hop { from { transform: translateY(-0.4px) scale(1.3); opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  .colony-pulse, .colony-flash, .colony-hop { animation: none; }
}
</style>
