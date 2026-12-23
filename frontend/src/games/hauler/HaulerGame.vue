<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { sfx } from '../audio'
import { computed, onBeforeUnmount, ref, shallowRef, triggerRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { Random } from '../random'
import { useGameSave, type GameProps, type GameResult } from '../registry'
import { BASE, buy, canFly, DAYS, fly, fuelPrice, PLANET_NAMES, GOALS, GOOD_ICON, GOODS, newGame, price, refuel, retire, sell, sellPrice, trip, upgrade, upgradeCost, used, wait, WORLDS, worth, type Game, type Good, type Upgrade } from './logic'

/*
 * Star Hauler's page: the figures on top, the star map (tap a planet to see its prices and fly
 * there), and the market of the planet you are at, with the shipyard where there is one.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const keeper = useGameSave<Game>()
const restored = keeper.restored
const game = shallowRef<Game>(restored && restored.v === 1 ? restored : newGame(props.seed, props.level))
const target = ref<number>()
const flying = ref(false)
let timer: number | undefined
let finished = false
onBeforeUnmount(() => window.clearTimeout(timer))

const goal = GOALS[props.level]
const here = computed(() => game.value.planets[game.value.at]!)
const net = computed(() => worth(game.value))
const stars = (() => {
  const random = new Random('stars', 'hauler')
  return Array.from({ length: 70 }, () => ({ x: random.next() * 100, y: random.next() * 70, r: 0.12 + random.next() * 0.25 }))
})()

function commit() {
  triggerRef(game)
  keeper.save(game.value)
  if (game.value.over && !finished) {
    finished = true
    const won = worth(game.value) >= goal
    sfx(won ? 'win' : 'lose')
    timer = window.setTimeout(() => emit('finished', { outcome: won ? 'WON' : 'LOST', score: worth(game.value) }), 1500)
  }
}

function tapPlanet(index: number) {
  if (flying.value) return
  target.value = index === game.value.at || target.value === index ? undefined : index
  sfx('click')
}
function go() {
  const to = target.value
  if (to === undefined || !canFly(game.value, to)) {
    sfx('wrong')
    return
  }
  fly(game.value, to)
  target.value = undefined
  flying.value = true
  sfx('rocket')
  commit()
  window.clearTimeout(timer)
  if (!game.value.over)
    timer = window.setTimeout(() => {
      flying.value = false
      const news = game.value.news
      if (news?.kind === 'pirates') sfx('boom')
      else if (news?.kind === 'shields') sfx('power')
    }, 900)
}
function trade(good: Good, kind: 'buy' | 'sell', all: boolean) {
  const count = all ? 999 : 1
  const done = kind === 'buy' ? buy(game.value, good, count) : sell(game.value, good, count)
  sfx(done ? 'coin' : 'wrong')
  commit()
}
function fillUp() {
  const fuel = game.value.ship.fuel
  refuel(game.value)
  sfx(game.value.ship.fuel > fuel ? 'pop' : 'wrong')
  commit()
}
function improve(kind: Upgrade) {
  const credits = game.value.credits
  upgrade(game.value, kind)
  sfx(game.value.credits < credits ? 'power' : 'wrong')
  commit()
}
function sitOut() {
  wait(game.value)
  sfx('tick')
  commit()
}
function stop() {
  retire(game.value)
  commit()
}

/** How a price stands against the usual: below is green, above red, as a −2…2 step. */
function mood(good: Good, value: number) {
  const ratio = value / BASE[good]
  return ratio < 0.7 ? -2 : ratio < 0.9 ? -1 : ratio > 1.4 ? 2 : ratio > 1.1 ? 1 : 0
}
const MOOD_COLOR = { '-2': '#3ccf6e', '-1': '#9be0a9', '0': 'currentColor', '1': '#f2a65a', '2': '#ff5d5d' } as const
const tripTo = computed(() => (target.value === undefined ? undefined : trip(game.value, target.value)))
const eventsAt = (planet: number) => game.value.events.filter(event => event.planet === planet)
const money = (value: number) => Math.round(value).toLocaleString(props.language)
const UPGRADE_ICON = { hold: '📦', engine: '🚀', shields: '🛡️' } as const
const shipAt = computed(() => here.value)
</script>

<template>
  <div class="mx-auto grid w-full max-w-5xl gap-2 p-2 lg:grid-cols-[1fr_22rem]" data-hauler>
    <div class="grid content-start gap-2">
      <div class="grid gap-1 border-2 border-foreground/80 bg-card px-2 py-1.5 font-mono text-xs font-black shadow-[3px_3px_0_var(--hard-shadow)]">
        <div class="flex flex-wrap gap-x-4 gap-y-1">
          <span data-day><GameIcon name="calendar" /> {{ t('games.hauler.day', { day: game.day, days: DAYS }) }}</span>
          <span data-credits><GameIcon name="coin" /> {{ money(game.credits) }}</span>
          <span><GameIcon name="box" /> {{ used(game) }}/{{ game.ship.hold }}</span>
          <span data-fuel><GameIcon name="fuel" /> {{ game.ship.fuel }}/{{ game.ship.tank }}</span>
        </div>
        <div class="flex items-center gap-2">
          <span class="shrink-0">{{ t('games.hauler.worth', { worth: money(net), goal: money(goal) }) }}</span>
          <div class="h-2.5 flex-1 border border-foreground/70 bg-background">
            <div class="h-full" :class="net >= goal ? 'bg-[#3ccf6e]' : 'bg-[#ffd23f]'" :style="{ width: `${Math.min(100, (net / goal) * 100)}%` }" />
          </div>
        </div>
        <div class="h-1.5 border border-foreground/40 bg-background"><div class="h-full bg-foreground/50" :style="{ width: `${(game.day / DAYS) * 100}%` }" /></div>
      </div>

      <!-- The star map. -->
      <div class="relative border-2 border-foreground/80 shadow-[3px_3px_0_var(--hard-shadow)]">
        <svg viewBox="0 0 100 70" class="block w-full bg-[#090b1a]" data-map>
          <circle v-for="(star, i) in stars" :key="i" :cx="star.x" :cy="star.y" :r="star.r" fill="#c9d4ff" :opacity="0.35 + star.r" />
          <line v-if="target !== undefined" :x1="here.x" :y1="here.y" :x2="game.planets[target]!.x" :y2="game.planets[target]!.y" :stroke="canFly(game, target) ? '#ffd23f' : '#ff5d5d'" stroke-width="0.4" stroke-dasharray="1.2 0.8" />
          <g v-for="(planet, index) in game.planets" :key="index" class="planet" :data-planet="index" @click="tapPlanet(index)">
            <circle :cx="planet.x" :cy="planet.y" r="6" fill="transparent" />
            <circle v-if="index === game.at" :cx="planet.x" :cy="planet.y" r="4.6" fill="none" stroke="#ffd23f" stroke-width="0.5" />
            <circle v-if="index === target" :cx="planet.x" :cy="planet.y" r="4.6" fill="none" stroke="#fff" stroke-width="0.4" stroke-dasharray="1 0.6" class="spin" />
            <circle :cx="planet.x" :cy="planet.y" r="3.2" :fill="WORLDS[planet.world].color" stroke="#000" stroke-width="0.4" />
            <text :x="planet.x" :y="planet.y + 1.1" text-anchor="middle" font-size="3.2">{{ WORLDS[planet.world].icon }}</text>
            <text :x="planet.x" :y="planet.y + 7.4" text-anchor="middle" font-size="2.4" fill="#e6e9ff" font-weight="700">{{ PLANET_NAMES[planet.name] }}{{ planet.shipyard ? ' 🔧' : '' }}</text>
            <g v-for="(event, k) in eventsAt(index)" :key="k">
              <rect :x="planet.x + 2.6 + k * 4.4" :y="planet.y - 5.8" width="4.2" height="3.6" :fill="event.times > 1 ? '#ff5d5d' : '#3ccf6e'" stroke="#000" stroke-width="0.25" />
              <text :x="planet.x + 4.7 + k * 4.4" :y="planet.y - 3.2" text-anchor="middle" font-size="2.4">{{ GOOD_ICON[event.good] }}</text>
            </g>
          </g>
          <g class="ship" :style="{ transform: `translate(${shipAt.x - 4}px, ${shipAt.y - 4}px)` }">
            <text x="0" y="0" font-size="3.6">🚀</text>
          </g>
        </svg>
        <!-- What happened on the way. -->
        <div v-if="game.news && !flying" class="news absolute top-1 left-1 border-2 border-foreground bg-background px-2 py-1 text-xs font-bold shadow-[2px_2px_0_var(--hard-shadow)]" data-news>
          <template v-if="game.news.kind === 'pirates'">🏴‍☠️ {{ game.news.lost >= 0 ? t('games.hauler.pirates', { n: game.news.lost }) : t('games.hauler.piratesCash', { n: money(-game.news.lost) }) }}</template>
          <template v-else-if="game.news.kind === 'shields'"><GameIcon name="shield" /> {{ t('games.hauler.shieldsHeld') }}</template>
          <template v-else>{{ game.news.event.times > 1 ? '📈' : '📉' }} {{ PLANET_NAMES[game.planets[game.news.event.planet]!.name] }}: {{ GOOD_ICON[game.news.event.good] }} {{ t(game.news.event.times > 1 ? 'games.hauler.shortage' : 'games.hauler.glut', { good: t(`games.hauler.goods.${game.news.event.good}`) }) }}</template>
        </div>
        <div v-if="target !== undefined && tripTo" class="absolute right-1 bottom-1 flex items-center gap-2 border-2 border-foreground bg-background px-2 py-1 text-xs font-bold shadow-[2px_2px_0_var(--hard-shadow)]">
          <span>{{ WORLDS[game.planets[target]!.world].icon }} {{ PLANET_NAMES[game.planets[target]!.name] }} · <GameIcon name="calendar" />{{ tripTo.days }} · <GameIcon name="fuel" />{{ tripTo.fuel }}</span>
          <button type="button" class="border-2 border-foreground bg-primary px-3 py-0.5 font-black text-primary-foreground disabled:opacity-40" :disabled="!canFly(game, target)" data-fly @click="go">{{ t('games.hauler.fly') }}</button>
        </div>
      </div>
      <p class="m-0 text-xs text-muted-foreground">{{ t('games.hauler.hint') }}</p>
    </div>

    <!-- The market here. -->
    <div class="grid content-start gap-2">
      <div class="border-2 border-foreground/80 bg-card shadow-[3px_3px_0_var(--hard-shadow)]" data-market>
        <div class="flex items-center justify-between border-b-2 border-foreground/30 px-2 py-1">
          <strong class="text-sm">{{ WORLDS[here.world].icon }} {{ PLANET_NAMES[here.name] }}</strong>
          <span class="text-xs text-muted-foreground">{{ t(`games.hauler.worlds.${here.world}`) }}</span>
        </div>
        <div class="grid grid-cols-[auto_1fr_auto_auto] items-center gap-x-1.5 gap-y-1 p-1.5 text-xs">
          <span class="col-span-2 text-[10px] text-muted-foreground">{{ t('games.hauler.good') }}</span>
          <span class="text-right text-[10px] text-muted-foreground">{{ t('games.hauler.price') }}</span>
          <span class="text-right text-[10px] text-muted-foreground">{{ target !== undefined ? t('games.hauler.there') : '' }}</span>
          <template v-for="good in GOODS" :key="good">
            <span class="text-lg">{{ GOOD_ICON[good] }}</span>
            <span class="grid leading-tight">
              <strong>{{ t(`games.hauler.goods.${good}`) }}</strong>
              <span class="text-[10px] text-muted-foreground"><template v-if="game.cargo[good]"><GameIcon name="box" />{{ game.cargo[good] }} · ⌀{{ money(game.paid[good]) }}</template></span>
            </span>
            <span class="text-right font-mono font-black" :style="{ color: MOOD_COLOR[mood(good, price(game, game.at, good))] }" :data-price="good">{{ price(game, game.at, good) }}</span>
            <span class="text-right font-mono font-bold">
              <template v-if="target !== undefined">
                <span :style="{ color: sellPrice(game, target, good) > price(game, game.at, good) ? '#3ccf6e' : '#ff5d5d' }">{{ sellPrice(game, target, good) }}</span>
              </template>
            </span>
            <div class="col-span-4 -mt-0.5 mb-1 grid grid-cols-4 gap-1">
              <button type="button" class="trade" :data-buy="good" @click="trade(good, 'buy', false)">+1</button>
              <button type="button" class="trade" :data-buy-all="good" @click="trade(good, 'buy', true)">{{ t('games.hauler.max') }}</button>
              <button type="button" class="trade" :disabled="!game.cargo[good]" :data-sell="good" @click="trade(good, 'sell', false)">−1</button>
              <button type="button" class="trade" :disabled="!game.cargo[good]" :data-sell-all="good" @click="trade(good, 'sell', true)">{{ t('games.hauler.all') }} {{ sellPrice(game, game.at, good) }}</button>
            </div>
          </template>
        </div>
      </div>
      <div class="flex flex-wrap gap-1.5">
        <button type="button" class="action" :disabled="game.ship.fuel >= game.ship.tank" data-refuel @click="fillUp"><GameIcon name="fuel" /> {{ t('games.hauler.refuel', { price: fuelPrice(game) }) }}</button>
        <button type="button" class="action" data-wait @click="sitOut"><GameIcon name="hourglass" /> {{ t('games.hauler.wait') }}</button>
        <button v-if="net >= goal" type="button" class="action bg-[#3ccf6e]! text-[#0b1a10]!" data-retire @click="stop"><GameIcon name="trophy" /> {{ t('games.hauler.retire') }}</button>
      </div>
      <div v-if="here.shipyard" class="grid gap-1 border-2 border-dashed border-foreground/50 p-1.5" data-shipyard>
        <strong class="text-xs"><GameIcon name="wrench" /> {{ t('games.hauler.shipyard') }}</strong>
        <button v-for="kind in (['hold', 'engine', 'shields'] as const)" :key="kind" type="button" class="action justify-between" :disabled="upgradeCost(game, kind) === undefined || game.credits < (upgradeCost(game, kind) ?? Infinity)" :data-upgrade="kind" @click="improve(kind)">
          <span>{{ UPGRADE_ICON[kind] }} {{ t(`games.hauler.upgrades.${kind}`) }}</span>
          <span class="font-mono"><template v-if="upgradeCost(game, kind) === undefined">✓</template><template v-else><GameIcon name="coin" /> {{ money(upgradeCost(game, kind)!) }}</template></span>
        </button>
      </div>
      <div v-if="game.over" class="border-2 border-foreground bg-background p-2 text-center font-black" data-over>
        <GameIcon :name="net >= goal ? 'trophy' : 'frown'" /> {{ net >= goal ? t('games.hauler.won', { worth: money(net) }) : t('games.hauler.lost', { worth: money(net) }) }}
      </div>
    </div>
  </div>
</template>

<style scoped>
.planet { cursor: pointer; }
.spin { transform-box: fill-box; transform-origin: center; animation: spin 4s linear infinite; }
.ship { transition: transform 900ms ease-in-out; pointer-events: none; }
.trade { border: 2px solid rgb(127 127 127 / 0.45); background: var(--background); padding: 0.15rem 0; font-weight: 800; font-size: 11px; }
.trade:disabled, .action:disabled { opacity: 0.35; }
.action { display: flex; gap: 0.4rem; align-items: center; border: 2px solid var(--foreground); background: var(--card); padding: 0.3rem 0.6rem; font-size: 0.75rem; font-weight: 800; box-shadow: 2px 2px 0 var(--hard-shadow); }
.news { animation: news-in 300ms ease-out; }
@keyframes spin { to { transform: rotate(360deg); } }
@keyframes news-in { from { transform: translateY(-6px); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .spin, .news { animation: none; } .ship { transition: none; } }
</style>
