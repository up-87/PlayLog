<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { sfx } from '../audio'
import { computed, onBeforeUnmount, ref, shallowRef, triggerRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useGameSave, type GameProps, type GameResult } from '../registry'
import { act, buy, buyCost, canFound, CITY_NAMES, cityAt, COLORS, costOf, endTurn, growAt, newGame, odds, reach, rest, scoreOf, setBuild, settle, territory, TURNS, unitAt, UNITS, visible, WALLS_COST, yields, YIELD, type Build, type Game, type Terrain } from './logic'

/*
 * Small Realms' page: the hex map on the left (fog where you have not been), and on the right the
 * realms' standing, then whatever is picked: a unit with its orders, or a city with what it builds.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const keeper = useGameSave<Game>()
const restored = keeper.restored
const game = shallowRef<Game>(restored && restored.v === 1 ? restored : newGame(props.seed, props.level))
const unitId = ref<number>()
const cityId = ref<number>()
const tile = ref<number>()
const flashing = ref(false)
let timer: number | undefined
let finished = false
onBeforeUnmount(() => window.clearTimeout(timer))

const R = 5
const WD = Math.sqrt(3) * R
const center = (i: number) => {
  const r = Math.floor(i / game.value.w)
  const c = i % game.value.w
  return { x: c * WD + (r & 1) * (WD / 2) + WD / 2, y: r * R * 1.5 + R }
}
const corners = (i: number) => {
  const { x, y } = center(i)
  return [0, 1, 2, 3, 4, 5].map(k => {
    const a = (Math.PI / 3) * k - Math.PI / 6
    return `${(x + R * Math.cos(a)).toFixed(2)},${(y + R * Math.sin(a)).toFixed(2)}`
  }).join(' ')
}
const viewBox = computed(() => `0 0 ${(game.value.w * WD + WD / 2).toFixed(1)} ${((game.value.h - 1) * R * 1.5 + 2 * R).toFixed(1)}`)
const TERRAIN_COLOR: Record<Terrain, string> = { plains: '#9fc95a', forest: '#4f8a3a', hills: '#b59a5c', water: '#3a78c2', mountain: '#8b8f99' }

function commit() {
  triggerRef(game)
  keeper.save(game.value)
  if (game.value.over && !finished) {
    finished = true
    sfx(game.value.won ? 'win' : 'lose')
    timer = window.setTimeout(() => emit('finished', { outcome: game.value.won ? 'WON' : 'LOST', score: scoreOf(game.value, 0) }), 1800)
  }
}

const seenNow = computed(() => {
  void game.value.turn
  void game.value.units.length
  return visible(game.value)
})
const unit = computed(() => game.value.units.find(u => u.id === unitId.value && u.owner === 0))
const city = computed(() => game.value.cities.find(c => c.id === cityId.value))
const options = computed(() => (unit.value ? reach(game.value, unit.value) : undefined))
const cityYields = computed(() => (city.value ? yields(game.value, city.value) : undefined))
/** The tiles each realm holds, for tinting. */
const owned = computed(() => {
  const out = new Map<number, number>()
  for (const each of game.value.cities) for (const i of territory(game.value, each)) if (!out.has(i)) out.set(i, each.owner)
  return out
})

function tap(i: number) {
  if (game.value.over) return
  const current = unit.value
  if (current && options.value && (options.value.moves.has(i) || options.value.attacks.has(i))) {
    const attacking = options.value.attacks.has(i)
    const before = game.value.cities.filter(c => c.owner === 0).length
    if (act(game.value, current.id, i)) {
      if (attacking) sfx(game.value.cities.filter(c => c.owner === 0).length > before ? 'win' : 'hit')
      else sfx('push')
      if (!game.value.units.includes(current) || current.moves <= 0) unitId.value = undefined
      commit()
      return
    }
  }
  const mine = unitAt(game.value, i)
  const town = cityAt(game.value, i)
  tile.value = i
  if (mine && mine.owner === 0 && unitId.value !== mine.id) {
    unitId.value = mine.id
    cityId.value = undefined
  } else if (town && (town.owner === 0 || game.value.seen[i])) {
    cityId.value = town.id
    unitId.value = undefined
  } else {
    unitId.value = undefined
    cityId.value = undefined
  }
  sfx('click')
}
function nextUnit() {
  const ready = game.value.units.filter(u => u.owner === 0 && u.moves > 0)
  if (!ready.length) {
    sfx('wrong')
    return
  }
  const at = ready.findIndex(u => u.id === unitId.value)
  const next = ready[(at + 1) % ready.length]!
  unitId.value = next.id
  cityId.value = undefined
  tile.value = next.at
  sfx('click')
}
function found() {
  if (unit.value && settle(game.value, unit.value.id)) {
    sfx('place')
    cityId.value = game.value.cities[game.value.cities.length - 1]!.id
    unitId.value = undefined
    commit()
  }
}
function skip() {
  if (!unit.value) return
  rest(game.value, unit.value.id)
  unitId.value = undefined
  commit()
}
function choose(build: Build) {
  if (!city.value) return
  setBuild(game.value, city.value.id, build)
  sfx('click')
  commit()
}
function rush() {
  if (!city.value) return
  const gold = game.value.players[0]!.gold
  buy(game.value, city.value.id)
  sfx(game.value.players[0]!.gold < gold ? 'coin' : 'wrong')
  commit()
}
function finish() {
  unitId.value = undefined
  endTurn(game.value)
  flashing.value = true
  sfx(game.value.flashes.some(f => f.kind === 'lost' && f.owner !== 0) ? 'alarm' : 'tick')
  commit()
  window.clearTimeout(timer)
  if (!game.value.over) timer = window.setTimeout(() => (flashing.value = false), 1400)
}

const ready = computed(() => game.value.units.filter(u => u.owner === 0 && u.moves > 0).length)
const BUILDS: Build[] = ['warrior', 'knight', 'catapult', 'settler', 'walls']
const BUILD_ICON = (build: Build) => (build === 'walls' ? '🧱' : UNITS[build].icon)
const FLASH_ICON = { hit: '💥', capture: '🚩', found: '✨', lost: '🔥', grow: '⬆️' } as const
const standings = computed(() => game.value.players.map((player, i) => ({ i, alive: player.alive, cities: game.value.cities.filter(c => c.owner === i).length, score: scoreOf(game.value, i) })))
const topScore = computed(() => Math.max(1, ...standings.value.map(s => s.score)))
</script>

<template>
  <div class="mx-auto grid w-full max-w-6xl gap-2 p-2 lg:grid-cols-[1fr_17rem]" data-realms>
    <div class="relative border-2 border-foreground/80 bg-[#10151f] shadow-[3px_3px_0_var(--hard-shadow)]">
      <svg :viewBox="viewBox" class="block w-full select-none" data-map>
        <g v-for="(terrain, i) in game.tiles" :key="i" :data-tile="i" class="cursor-pointer" @click="tap(i)">
          <polygon :points="corners(i)" :fill="game.seen[i] ? TERRAIN_COLOR[terrain] : '#1b2130'" stroke="#0b0f17" stroke-width="0.3" />
          <template v-if="game.seen[i]">
            <polygon v-if="owned.has(i)" :points="corners(i)" :fill="COLORS[owned.get(i)!]" fill-opacity="0.22" :stroke="COLORS[owned.get(i)!]" stroke-opacity="0.5" stroke-width="0.35" />
            <g v-if="terrain === 'forest'" fill="#2d5e22">
              <polygon :points="`${center(i).x - 2.2},${center(i).y + 1.5} ${center(i).x - 1},${center(i).y - 1.8} ${center(i).x + 0.2},${center(i).y + 1.5}`" />
              <polygon :points="`${center(i).x - 0.2},${center(i).y + 2.2} ${center(i).x + 1.1},${center(i).y - 1.2} ${center(i).x + 2.4},${center(i).y + 2.2}`" />
            </g>
            <path v-else-if="terrain === 'hills'" :d="`M ${center(i).x - 3} ${center(i).y + 1.6} q 1.5 -3 3 0 q 1.5 -2.4 3 0`" fill="none" stroke="#7d6638" stroke-width="0.55" />
            <g v-else-if="terrain === 'mountain'">
              <polygon :points="`${center(i).x - 3},${center(i).y + 2.2} ${center(i).x},${center(i).y - 2.8} ${center(i).x + 3},${center(i).y + 2.2}`" fill="#5d616b" />
              <polygon :points="`${center(i).x - 0.9},${center(i).y - 1.3} ${center(i).x},${center(i).y - 2.8} ${center(i).x + 0.9},${center(i).y - 1.3}`" fill="#f0f0f0" />
            </g>
            <path v-else-if="terrain === 'water'" :d="`M ${center(i).x - 2} ${center(i).y} q 1 -0.8 2 0 t 2 0`" fill="none" stroke="#9cc6f0" stroke-width="0.35" />
            <!-- What you remember but do not see now is dimmed. -->
            <polygon v-if="!seenNow.has(i)" :points="corners(i)" fill="#000" fill-opacity="0.32" />
          </template>
        </g>
        <!-- Where the picked unit can go and strike. -->
        <template v-if="options">
          <polygon v-for="[i] in options.moves" :key="`m${i}`" :points="corners(i)" fill="#fff" fill-opacity="0.25" stroke="#fff" stroke-width="0.4" pointer-events="none" />
          <g v-for="i in options.attacks" :key="`a${i}`" pointer-events="none">
            <polygon :points="corners(i)" fill="#ff3b3b" fill-opacity="0.3" stroke="#ff3b3b" stroke-width="0.5" />
            <text :x="center(i).x" :y="center(i).y - 2.6" text-anchor="middle" font-size="2.2" font-weight="900" fill="#fff" stroke="#000" stroke-width="0.3" paint-order="stroke">{{ Math.round(odds(game, unit!, i) * 100) }}%</text>
          </g>
        </template>
        <!-- Cities. -->
        <g v-for="each in game.cities.filter(c => game.seen[c.at])" :key="each.id" pointer-events="none" :data-city="each.id">
          <rect :x="center(each.at).x - 3" :y="center(each.at).y - 2.6" width="6" height="4.6" :fill="COLORS[each.owner]" stroke="#000" stroke-width="0.4" />
          <polygon :points="`${center(each.at).x - 3},${center(each.at).y - 2.6} ${center(each.at).x},${center(each.at).y - 4.4} ${center(each.at).x + 3},${center(each.at).y - 2.6}`" fill="#6b3f17" stroke="#000" stroke-width="0.3" />
          <rect v-if="each.walls" :x="center(each.at).x - 3.6" :y="center(each.at).y + 1.4" width="7.2" height="1" fill="#777" stroke="#000" stroke-width="0.2" />
          <text :x="center(each.at).x" :y="center(each.at).y + 1" text-anchor="middle" font-size="3" font-weight="900" fill="#fff" stroke="#000" stroke-width="0.25" paint-order="stroke">{{ each.size }}</text>
          <text v-if="each.capital" :x="center(each.at).x + 2.6" :y="center(each.at).y - 3" font-size="2.2">👑</text>
          <text :x="center(each.at).x" :y="center(each.at).y + 4.4" text-anchor="middle" font-size="1.9" font-weight="700" fill="#fff" stroke="#000" stroke-width="0.25" paint-order="stroke">{{ CITY_NAMES[each.name] }}</text>
          <rect v-if="each.hp < 20" :x="center(each.at).x - 3" :y="center(each.at).y - 5.4" :width="6 * (each.hp / 20)" height="0.6" fill="#ff5d5d" />
        </g>
        <!-- Units: yours, and others where you see them. -->
        <g v-for="each in game.units.filter(u => u.owner === 0 || seenNow.has(u.at))" :key="each.id" pointer-events="none" :data-unit="each.id" :data-owner="each.owner">
          <circle :cx="center(each.at).x + (cityAt(game, each.at) ? 2.6 : 0)" :cy="center(each.at).y + (cityAt(game, each.at) ? 1.6 : 0)" r="2.3" :fill="COLORS[each.owner]" :stroke="each.id === unitId ? '#fff' : '#000'" :stroke-width="each.id === unitId ? 0.6 : 0.35" :opacity="each.owner === 0 && each.moves <= 0 ? 0.6 : 1" />
          <text :x="center(each.at).x + (cityAt(game, each.at) ? 2.6 : 0)" :y="center(each.at).y + (cityAt(game, each.at) ? 1.6 : 0) + 1" text-anchor="middle" font-size="2.6">{{ UNITS[each.kind].icon }}</text>
          <rect v-if="each.hp < 10" :x="center(each.at).x - 2 + (cityAt(game, each.at) ? 2.6 : 0)" :y="center(each.at).y + 2.6 + (cityAt(game, each.at) ? 1.6 : 0)" :width="4 * (each.hp / 10)" height="0.6" fill="#3ccf6e" />
        </g>
        <polygon v-if="tile !== undefined" :points="corners(tile)" fill="none" stroke="#ffd23f" stroke-width="0.6" pointer-events="none" />
        <!-- What just happened. -->
        <g v-if="flashing">
          <text v-for="(flash, k) in game.flashes.filter(f => game.seen[f.at])" :key="k" :x="center(flash.at).x" :y="center(flash.at).y - 3" text-anchor="middle" font-size="4" class="flash" pointer-events="none">{{ FLASH_ICON[flash.kind] }}</text>
        </g>
      </svg>
    </div>

    <div class="grid content-start gap-2 text-xs">
      <div class="grid gap-1 border-2 border-foreground/80 bg-card p-2 shadow-[3px_3px_0_var(--hard-shadow)]">
        <div class="flex justify-between font-mono font-black">
          <span data-turn><GameIcon name="hourglass" /> {{ t('games.realms.turn', { turn: game.turn, turns: TURNS }) }}</span>
          <span data-gold><GameIcon name="coin" /> {{ game.players[0]!.gold }}</span>
        </div>
        <div v-for="each in standings" :key="each.i" class="flex items-center gap-1.5" :class="{ 'opacity-35 line-through': !each.alive }" :data-realm="each.i">
          <span class="size-3 shrink-0 border border-foreground" :style="{ background: COLORS[each.i] }" />
          <span class="w-14 shrink-0 truncate font-bold">{{ each.i === 0 ? t('games.realms.you') : t('games.realms.rival', { n: each.i }) }}</span>
          <div class="h-2 flex-1 border border-foreground/50 bg-background"><div class="h-full" :style="{ width: `${(each.score / topScore) * 100}%`, background: COLORS[each.i] }" /></div>
          <span class="shrink-0 text-right font-mono whitespace-nowrap">🏰{{ each.cities }} · {{ each.score }}</span>
        </div>
      </div>

      <div class="flex gap-1.5">
        <button type="button" class="action flex-1" :disabled="!ready" data-next-unit @click="nextUnit"><GameIcon name="steps" /> {{ t('games.realms.nextUnit', { n: ready }) }}</button>
        <button type="button" class="action flex-1 bg-primary! text-primary-foreground!" :disabled="game.over" data-end-turn @click="finish">⏭ {{ t('games.realms.endTurn') }}</button>
      </div>

      <!-- A unit. -->
      <div v-if="unit" class="grid gap-1.5 border-2 border-foreground/70 bg-card p-2" data-unit-panel>
        <strong class="text-sm">{{ UNITS[unit.kind].icon }} {{ t(`games.realms.units.${unit.kind}`) }}</strong>
        <span><GameIcon name="heart" /> {{ unit.hp }}/10 · <GameIcon name="steps" /> {{ unit.moves }}/{{ UNITS[unit.kind].moves }} · <GameIcon name="swords" /> {{ UNITS[unit.kind].strength }}</span>
        <span class="text-muted-foreground">{{ t(`games.realms.unitHelp.${unit.kind}`) }}</span>
        <div class="flex flex-wrap gap-1.5">
          <button v-if="unit.kind === 'settler'" type="button" class="action" :disabled="!canFound(game, unit)" data-found @click="found">✨ {{ t('games.realms.found') }}</button>
          <button type="button" class="action" data-rest @click="skip"><GameIcon name="sleep" /> {{ t('games.realms.rest') }}</button>
        </div>
        <span v-if="unit.kind === 'settler' && !canFound(game, unit)" class="text-muted-foreground">{{ t('games.realms.tooClose') }}</span>
      </div>

      <!-- A city. -->
      <div v-else-if="city" class="grid gap-1.5 border-2 bg-card p-2" :style="{ borderColor: COLORS[city.owner] }" data-city-panel>
        <strong class="text-sm"><GameIcon v-if="city.capital" name="crown" /> {{ CITY_NAMES[city.name] }} · {{ t('games.realms.size', { size: city.size }) }}</strong>
        <template v-if="city.owner === 0 && cityYields">
          <span class="font-mono">🌾 {{ cityYields.food - city.size * 2 >= 0 ? '+' : '' }}{{ cityYields.food - city.size * 2 }} · <GameIcon name="gear" /> {{ cityYields.prod }} · <GameIcon name="coin" /> {{ cityYields.gold }}<template v-if="city.walls"> · 🧱</template></span>
          <div class="flex items-center gap-1"><span>🌾</span><div class="h-2 flex-1 border border-foreground/50 bg-background"><div class="h-full bg-[#9fc95a]" :style="{ width: `${Math.min(100, (city.food / growAt(city)) * 100)}%` }" /></div></div>
          <div class="flex items-center gap-1"><span>{{ BUILD_ICON(city.build) }}</span><div class="h-2 flex-1 border border-foreground/50 bg-background"><div class="h-full bg-[#ffd23f]" :style="{ width: `${Math.min(100, (city.prod / costOf(city.build)) * 100)}%` }" /></div><span class="font-mono">{{ city.prod }}/{{ costOf(city.build) }}</span></div>
          <div class="grid grid-cols-5 gap-1">
            <button v-for="build in BUILDS" :key="build" type="button" class="grid justify-items-center border-2 py-1 disabled:opacity-30" :class="city.build === build ? 'border-foreground bg-primary text-primary-foreground' : 'border-foreground/30 bg-background'" :disabled="build === 'walls' && city.walls" v-tooltip="t(`games.realms.units.${build}`)" :data-build="build" @click="choose(build)">
              <span class="text-base">{{ BUILD_ICON(build) }}</span>
              <span class="font-mono text-[10px]">{{ build === 'walls' ? WALLS_COST : UNITS[build].cost }}</span>
            </button>
          </div>
          <span class="text-muted-foreground">{{ t(`games.realms.unitHelp.${city.build}`) }}</span>
          <button type="button" class="action" :disabled="game.players[0]!.gold < buyCost(city) || buyCost(city) === 0" data-buy @click="rush"><GameIcon name="coin" /> {{ t('games.realms.buy', { gold: buyCost(city) }) }}</button>
        </template>
        <span v-else>{{ city.owner === 0 ? '' : t('games.realms.theirs', { n: city.owner }) }}</span>
      </div>

      <div v-else-if="tile !== undefined && game.seen[tile]" class="border-2 border-foreground/40 bg-card p-2" data-tile-panel>
        <strong>{{ t(`games.realms.terrain.${game.tiles[tile]}`) }}</strong>
        <span class="ml-2 font-mono">🌾{{ YIELD[game.tiles[tile]!].food }} <GameIcon name="gear" />{{ YIELD[game.tiles[tile]!].prod }} <GameIcon name="coin" />{{ YIELD[game.tiles[tile]!].gold }}</span>
      </div>
      <p v-else class="m-0 text-muted-foreground">{{ t('games.realms.hint') }}</p>

      <div v-if="game.over" class="border-2 border-foreground bg-background p-2 text-center text-sm font-black" data-over><GameIcon :name="game.won ? 'trophy' : 'flag'" /> {{ game.won ? t('games.realms.won') : t('games.realms.lost') }}</div>
    </div>
  </div>
</template>

<style scoped>
.action { display: flex; justify-content: center; gap: 0.35rem; align-items: center; border: 2px solid var(--foreground); background: var(--card); padding: 0.35rem 0.5rem; font-weight: 800; box-shadow: 2px 2px 0 var(--hard-shadow); }
.action:disabled { opacity: 0.35; }
.flash { animation: flash 1.3s ease-out forwards; }
@keyframes flash { from { opacity: 1; transform: translateY(0); } to { opacity: 0; transform: translateY(-3px); } }
@media (prefers-reduced-motion: reduce) { .flash { animation: none; } }
</style>
