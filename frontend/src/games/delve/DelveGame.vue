<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { sfx } from '../audio'
import { computed, onBeforeUnmount, ref, shallowRef, triggerRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useGameSave, type GameProps, type GameResult } from '../registry'
import { CARDS, FOES, RELICS, type CardId, type Intent, type RelicId } from './cards'
import DelveCard from './DelveCard.vue'
import { buyCard, buyRelic, canPlay, damageOf, endTurn, enter, FLOORS, leave, meetStranger, newRun, openChest, playCard, removeCard, rest, scoreOf, takeReward, type Blow, type Foe, type Run } from './logic'

/*
 * Delve Deck's page: the run's figures on top, then the screen it is on: the map of floors, a
 * fight, a reward, a campfire, a shop, a chest or a stranger. Kept on the device after each step.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const keeper = useGameSave<Run>()
const restored = keeper.restored
const run = shallowRef<Run>(restored && restored.v === 1 ? restored : newRun(props.seed, props.level))

const picked = ref<number>()
/** What the foes just did, shown as numbers over who took it. */
const blows = ref<Blow[]>([])
const hitFoes = ref<Record<number, number>>({})
const showDeck = ref(false)
const relicShown = ref<RelicId>()
const removing = ref(false)
const upgrading = ref(false)
const strangerDone = ref<string>()
let timer: number | undefined
let finished = false
onBeforeUnmount(() => window.clearTimeout(timer))

function commit() {
  triggerRef(run)
  keeper.save(run.value)
  const screen = run.value.screen
  if (screen.kind === 'over' && !finished) {
    finished = true
    sfx(screen.won ? 'win' : 'lose')
    timer = window.setTimeout(() => emit('finished', { outcome: screen.won ? 'WON' : 'LOST', score: scoreOf(run.value) }), 1800)
  }
}

const fight = computed(() => (run.value.screen.kind === 'fight' ? run.value.screen.fight : undefined))

// ---- the map ----

function go(index: number) {
  enter(run.value, index)
  picked.value = undefined
  strangerDone.value = undefined
  removing.value = false
  upgrading.value = false
  sfx(run.value.screen.kind === 'fight' ? 'alarm' : 'open')
  commit()
}
const ROOM_ICON = { fight: '⚔️', elite: '💀', rest: '🔥', shop: '🪙', chest: '🎁', stranger: '❓', boss: '👑' } as const

// ---- fighting ----

function tapCard(index: number) {
  const current = fight.value
  if (!current || !canPlay(current, index)) {
    sfx('wrong')
    return
  }
  const card = current.hand[index]!
  const alive = current.foes.filter(foe => foe.hp > 0)
  if (CARDS[card.id].targeted && alive.length > 1) {
    picked.value = picked.value === index ? undefined : index
    sfx('click')
    return
  }
  play(index, current.foes.indexOf(alive[0]!))
}
function tapFoe(index: number) {
  if (picked.value === undefined || !fight.value || fight.value.foes[index]!.hp <= 0) return
  play(picked.value, index)
}
function play(index: number, target: number) {
  const before = fight.value!.foes.map(foe => foe.hp)
  const card = fight.value!.hand[index]!
  playCard(run.value, index, target)
  picked.value = undefined
  const after = run.value.screen.kind === 'fight' ? run.value.screen.fight.foes : []
  const hits: Record<number, number> = {}
  after.forEach((foe, i) => {
    if (foe.hp < before[i]!) hits[i] = before[i]! - foe.hp
  })
  hitFoes.value = hits
  sfx(CARDS[card.id].type === 'attack' ? (Object.keys(hits).length ? 'hit' : 'swing') : CARDS[card.id].type === 'power' ? 'power' : 'click')
  commit()
}
function finishTurn() {
  picked.value = undefined
  hitFoes.value = {}
  const hp = run.value.hp
  blows.value = endTurn(run.value)
  if (run.value.hp < hp) sfx('hurt')
  else sfx('push')
  commit()
  window.clearTimeout(timer)
  timer = window.setTimeout(() => (blows.value = []), 1400)
}
const damageFor = (base: number) => (fight.value ? damageOf(fight.value, base) : base)
function intentParts(intent: Intent) {
  const parts: string[] = []
  if (intent.damage !== undefined) parts.push(`⚔️${intent.damage}${intent.hits && intent.hits > 1 ? `×${intent.hits}` : ''}`)
  if (intent.block) parts.push(`🛡️${intent.block}`)
  if (intent.strength) parts.push('💪')
  if (intent.weak || intent.vulnerable || intent.poison) parts.push('☠️')
  return parts.join(' ')
}
/** What a foe will deal you this turn, with its strength and your weaknesses. */
function incoming(foe: Foe) {
  if (foe.intent.damage === undefined || !fight.value) return undefined
  let amount = foe.intent.damage + foe.strength
  if (foe.weak > 0) amount = Math.floor(amount * 0.75)
  if (fight.value.me.vulnerable > 0) amount = Math.floor(amount * 1.5)
  return amount
}
function statuses(each: { block: number; strength: number; weak: number; vulnerable: number; poison: number; thorns?: number; plating?: number }) {
  return [
    each.strength ? `💪${each.strength}` : '',
    each.weak ? `😵${each.weak}` : '',
    each.vulnerable ? `💔${each.vulnerable}` : '',
    each.poison ? `☠️${each.poison}` : '',
    each.thorns ? `🌵${each.thorns}` : '',
    each.plating ? `🦾${each.plating}` : '',
  ].filter(Boolean)
}
const blowAt = (index: number) => blows.value.find(blow => blow.foe === index)
const tookDamage = computed(() => blows.value.reduce((sum, blow) => sum + (blow.damage ?? 0), 0))

// ---- rooms ----

function take(card?: CardId) {
  takeReward(run.value, card)
  sfx(card ? 'item' : 'click')
  commit()
}
function campfire(choice: 'heal' | number) {
  rest(run.value, choice)
  upgrading.value = false
  sfx(choice === 'heal' ? 'heart' : 'power')
  commit()
}
function buy(index: number) {
  const gold = run.value.gold
  buyCard(run.value, index)
  sfx(run.value.gold < gold ? 'coin' : 'wrong')
  commit()
}
function buyTheRelic() {
  const gold = run.value.gold
  buyRelic(run.value)
  sfx(run.value.gold < gold ? 'item' : 'wrong')
  commit()
}
function removeAt(index: number) {
  removeCard(run.value, index)
  removing.value = false
  sfx('fire')
  commit()
}
function open() {
  openChest(run.value)
  sfx('item')
  leaveRoom()
}
function stranger(takeIt: boolean) {
  strangerDone.value = meetStranger(run.value, takeIt)
  sfx(takeIt ? 'coin' : 'click')
  commit()
}
function leaveRoom() {
  leave(run.value)
  commit()
}
const floorsShown = computed(() => run.value.map.map((rooms, i) => ({ floor: i + 1, rooms })).reverse())
const deckSorted = computed(() => run.value.deck.map((card, index) => ({ card, index })).sort((a, b) => a.card.id.localeCompare(b.card.id)))
</script>

<template>
  <div class="mx-auto grid w-full max-w-4xl content-start gap-2 p-2" data-delve>
    <!-- The run's figures. -->
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1 border-2 border-foreground/80 bg-card px-2 py-1 font-mono text-xs font-black shadow-[3px_3px_0_var(--hard-shadow)]">
      <span data-hp><GameIcon name="heart" /> {{ Math.max(0, run.hp) }}/{{ run.maxHp }}</span>
      <span data-gold><GameIcon name="coin" /> {{ run.gold }}</span>
      <span>🏚️ {{ t('games.delve.floor', { floor: run.floor, floors: FLOORS }) }}</span>
      <button type="button" class="underline" data-show-deck @click="showDeck = !showDeck">🃏 {{ run.deck.length }}</button>
      <span class="flex gap-1">
        <button v-for="relic in run.relics" :key="relic" type="button" class="text-base" v-tooltip="t(`games.delve.relics.${relic}.name`)" :data-relic="relic" @click="relicShown = relicShown === relic ? undefined : relic">{{ RELICS[relic].icon }}</button>
      </span>
    </div>
    <p v-if="relicShown" class="m-0 border-2 border-foreground/50 bg-card px-2 py-1 text-xs">{{ RELICS[relicShown].icon }} <strong>{{ t(`games.delve.relics.${relicShown}.name`) }}</strong>: {{ t(`games.delve.relics.${relicShown}.text`) }}</p>
    <div v-if="showDeck" class="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2 border-2 border-dashed border-foreground/40 p-2" data-deck>
      <div v-for="{ card, index } in deckSorted" :key="index" class="h-28"><DelveCard :card="card" playable /></div>
    </div>

    <!-- The map: the floors from the deepest down at the top to the next one, the way chosen marked. -->
    <div v-if="run.screen.kind === 'map'" class="grid gap-1" data-map>
      <strong class="text-sm">{{ t('games.delve.choose') }}</strong>
      <div v-for="{ floor, rooms } in floorsShown" :key="floor" class="flex items-center gap-2" :data-floor="floor">
        <span class="w-6 text-right font-mono text-xs text-muted-foreground">{{ floor }}</span>
        <div class="flex flex-1 justify-center gap-3">
          <button
            v-for="(room, index) in rooms"
            :key="index"
            type="button"
            class="room grid size-11 place-items-center border-2 text-xl"
            :class="{
              next: floor === run.floor + 1,
              taken: run.path[floor - 1] === index,
              past: floor <= run.floor && run.path[floor - 1] !== index,
            }"
            :disabled="floor !== run.floor + 1"
            :data-room="room"
            v-tooltip="t(`games.delve.rooms.${room}`)"
            @click="go(index)"
          >
            {{ ROOM_ICON[room] }}
          </button>
        </div>
      </div>
    </div>

    <!-- A fight. -->
    <template v-else-if="fight">
      <div class="flex flex-wrap items-end justify-center gap-3" data-foes>
        <button
          v-for="(foe, index) in fight.foes"
          :key="index"
          type="button"
          class="foe relative grid w-28 justify-items-center gap-1 border-2 bg-card p-2"
          :class="{ dead: foe.hp <= 0, targetable: picked !== undefined && foe.hp > 0, hit: hitFoes[index] }"
          :disabled="foe.hp <= 0"
          :data-foe="index"
          :data-foe-hp="foe.hp"
          @click="tapFoe(index)"
        >
          <span v-if="foe.hp > 0" class="intent border-2 border-foreground bg-background px-1.5 font-mono text-xs font-black" data-intent>{{ intentParts(foe.intent) }}</span>
          <span class="text-4xl" :class="{ boss: 'boss' in FOES[foe.id] }">{{ FOES[foe.id].icon }}</span>
          <strong class="text-xs">{{ t(`games.delve.foes.${foe.id}`) }}</strong>
          <div class="relative h-2.5 w-full border border-foreground/70 bg-background">
            <div class="h-full bg-[#e5484d]" :style="{ width: `${Math.max(0, (foe.hp / foe.max) * 100)}%` }" />
          </div>
          <span class="font-mono text-[10px] font-bold">{{ Math.max(0, foe.hp) }}/{{ foe.max }}<template v-if="foe.block"> · <GameIcon name="shield" />{{ foe.block }}</template></span>
          <span class="flex flex-wrap justify-center gap-1 text-[10px]">
            <span v-for="each in statuses(foe)" :key="each">{{ each }}</span>
          </span>
          <span v-if="hitFoes[index]" class="pop absolute top-6 font-mono text-lg font-black text-[#e5484d]">−{{ hitFoes[index] }}</span>
          <span v-if="blowAt(index)?.block" class="pop absolute top-6 left-1 font-mono text-sm font-black text-[#2f9bff]">+<GameIcon name="shield" />{{ blowAt(index)!.block }}</span>
          <span v-if="incoming(foe) !== undefined && foe.hp > 0" class="sr-only">{{ incoming(foe) }}</span>
        </button>
      </div>

      <div class="relative flex flex-wrap items-center justify-between gap-2 border-2 border-foreground/80 bg-card px-2 py-1 shadow-[3px_3px_0_var(--hard-shadow)]" data-me>
        <span class="flex items-center gap-1" data-energy>
          <span v-for="n in Math.max(3, fight.energy)" :key="n" class="size-4 rounded-full border-2 border-foreground" :class="n <= fight.energy ? 'bg-[#ffd23f]' : 'bg-background'" />
        </span>
        <span class="font-mono text-xs font-black"><GameIcon name="shield" /> {{ fight.me.block }}</span>
        <span class="flex gap-1 text-xs"><span v-for="each in statuses(fight.me)" :key="each">{{ each }}</span></span>
        <span class="font-mono text-[10px] text-muted-foreground">{{ t('games.delve.piles', { draw: fight.draw.length, discard: fight.discard.length }) }}</span>
        <span v-if="tookDamage" class="pop absolute -top-4 left-1/2 font-mono text-lg font-black text-[#e5484d]" data-took>−{{ tookDamage }}</span>
      </div>
      <p v-if="picked !== undefined" class="m-0 text-center text-xs font-bold text-primary">{{ t('games.delve.pickFoe') }}</p>

      <div class="flex flex-wrap justify-center gap-2 pt-2" data-hand>
        <button v-for="(card, index) in fight.hand" :key="`${index}-${card.id}`" type="button" class="h-32 w-24" :data-hand-card="index" @click="tapCard(index)">
          <DelveCard :card="card" :playable="canPlay(fight, index)" :picked="picked === index" :damage="damageFor" />
        </button>
      </div>
      <div class="flex justify-center">
        <button type="button" class="border-2 border-foreground bg-primary px-5 py-2 font-black text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)]" data-end-turn @click="finishTurn">{{ t('games.delve.endTurn') }}</button>
      </div>
    </template>

    <!-- After a fight. -->
    <div v-else-if="run.screen.kind === 'reward'" class="grid justify-items-center gap-3" data-reward>
      <strong>{{ t('games.delve.won') }} <GameIcon name="coin" /> +{{ run.screen.reward.gold }}<template v-if="run.screen.reward.relic"> · {{ RELICS[run.screen.reward.relic].icon }} {{ t(`games.delve.relics.${run.screen.reward.relic}.name`) }}</template></strong>
      <p v-if="run.screen.reward.relic" class="m-0 text-xs text-muted-foreground">{{ t(`games.delve.relics.${run.screen.reward.relic}.text`) }}</p>
      <span class="text-sm">{{ t('games.delve.pickCard') }}</span>
      <div class="flex flex-wrap justify-center gap-3">
        <button v-for="id in run.screen.reward.cards" :key="id" type="button" class="h-36 w-28" :data-reward-card="id" @click="take(id)"><DelveCard :card="{ id, up: false }" playable /></button>
      </div>
      <button type="button" class="border-2 border-foreground/60 bg-card px-4 py-1.5 font-bold" data-skip @click="take()">{{ t('games.delve.skip') }}</button>
    </div>

    <div v-else-if="run.screen.kind === 'rest'" class="grid justify-items-center gap-3" data-rest>
      <span class="text-5xl"><GameIcon name="fire" /></span>
      <template v-if="!run.screen.done">
        <div v-if="!upgrading" class="flex gap-2">
          <button type="button" class="border-2 border-foreground bg-primary px-4 py-2 font-black text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)]" data-heal @click="campfire('heal')"><GameIcon name="heart" /> {{ t('games.delve.heal', { hp: Math.round(run.maxHp * 0.3) }) }}</button>
          <button type="button" class="border-2 border-foreground bg-card px-4 py-2 font-black shadow-[3px_3px_0_var(--hard-shadow)]" data-upgrade @click="upgrading = true">⬆️ {{ t('games.delve.upgrade') }}</button>
        </div>
        <div v-else class="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2 self-stretch">
          <button v-for="{ card, index } in deckSorted.filter(each => !each.card.up)" :key="index" type="button" class="h-32" :data-upgrade-card="index" @click="campfire(index)"><DelveCard :card="{ ...card, up: true }" playable /></button>
        </div>
      </template>
      <button v-else type="button" class="border-2 border-foreground bg-primary px-4 py-1.5 font-black text-primary-foreground" data-leave @click="leaveRoom">{{ t('games.delve.onwards') }}</button>
    </div>

    <div v-else-if="run.screen.kind === 'shop'" class="grid gap-3" data-shop>
      <div class="flex flex-wrap justify-center gap-3">
        <button v-for="(offer, index) in run.screen.shop.cards" :key="offer.id" type="button" class="grid h-40 w-28 gap-1" :disabled="offer.sold" :data-buy="index" @click="buy(index)">
          <span class="h-32" :class="{ 'opacity-30': offer.sold }"><DelveCard :card="{ id: offer.id, up: false }" :playable="!offer.sold && run.gold >= offer.price" /></span>
          <span class="font-mono text-xs font-black"><GameIcon name="coin" /> {{ offer.price }}</span>
        </button>
      </div>
      <div class="flex flex-wrap justify-center gap-2">
        <button v-if="run.screen.shop.relic" type="button" class="border-2 border-foreground/60 bg-card px-3 py-1.5 text-sm font-bold disabled:opacity-40" :disabled="run.screen.shop.relic.sold || run.gold < run.screen.shop.relic.price" data-buy-relic @click="buyTheRelic">
          {{ RELICS[run.screen.shop.relic.id].icon }} {{ t(`games.delve.relics.${run.screen.shop.relic.id}.name`) }} · <GameIcon name="coin" /> {{ run.screen.shop.relic.price }}
        </button>
        <button type="button" class="border-2 border-foreground/60 bg-card px-3 py-1.5 text-sm font-bold disabled:opacity-40" :disabled="run.screen.shop.removed || run.gold < run.screen.shop.removePrice" data-remove @click="removing = !removing"><GameIcon name="fire" /> {{ t('games.delve.remove') }} · <GameIcon name="coin" /> {{ run.screen.shop.removePrice }}</button>
        <button type="button" class="border-2 border-foreground bg-primary px-4 py-1.5 font-black text-primary-foreground" data-leave @click="leaveRoom">{{ t('games.delve.onwards') }}</button>
      </div>
      <p v-if="run.screen.shop.relic" class="m-0 text-center text-xs text-muted-foreground">{{ t(`games.delve.relics.${run.screen.shop.relic.id}.text`) }}</p>
      <div v-if="removing" class="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2">
        <button v-for="{ card, index } in deckSorted" :key="index" type="button" class="h-28" :data-remove-card="index" @click="removeAt(index)"><DelveCard :card="card" playable /></button>
      </div>
    </div>

    <div v-else-if="run.screen.kind === 'chest'" class="grid justify-items-center gap-3" data-chest>
      <span class="text-5xl"><GameIcon name="gift" /></span>
      <strong v-if="run.screen.relic">{{ RELICS[run.screen.relic].icon }} {{ t(`games.delve.relics.${run.screen.relic}.name`) }}</strong>
      <span v-if="run.screen.relic" class="text-xs text-muted-foreground">{{ t(`games.delve.relics.${run.screen.relic}.text`) }}</span>
      <strong v-else><GameIcon name="coin" /> {{ run.screen.gold }}</strong>
      <button type="button" class="border-2 border-foreground bg-primary px-4 py-1.5 font-black text-primary-foreground" data-open @click="open">{{ t('games.delve.take') }}</button>
    </div>

    <div v-else-if="run.screen.kind === 'stranger'" class="grid justify-items-center gap-3 text-center" data-stranger>
      <span class="text-5xl">🧝</span>
      <p class="m-0 max-w-md text-sm">{{ t(`games.delve.strangers.${run.screen.stranger.kind}`) }}</p>
      <div v-if="!run.screen.done" class="flex gap-2">
        <button type="button" class="border-2 border-foreground bg-primary px-4 py-1.5 font-black text-primary-foreground" data-accept @click="stranger(true)">{{ t('games.delve.accept') }}</button>
        <button type="button" class="border-2 border-foreground/60 bg-card px-4 py-1.5 font-bold" data-decline @click="stranger(false)">{{ t('games.delve.decline') }}</button>
      </div>
      <template v-else>
        <strong>{{ t(`games.delve.outcomes.${run.screen.done}`) }}</strong>
        <button type="button" class="border-2 border-foreground bg-primary px-4 py-1.5 font-black text-primary-foreground" data-leave @click="leaveRoom">{{ t('games.delve.onwards') }}</button>
      </template>
    </div>

    <div v-else-if="run.screen.kind === 'over'" class="grid justify-items-center gap-2 py-6" data-over>
      <GameIcon :name="run.screen.won ? 'trophy' : 'skull'" class="text-5xl" />
      <strong class="text-lg">{{ run.screen.won ? t('games.delve.victory') : t('games.delve.fallen', { floor: run.floor }) }}</strong>
    </div>
  </div>
</template>

<style scoped>
.room { border-color: rgb(127 127 127 / 0.35); background: var(--card); opacity: 0.55; }
.room.next { opacity: 1; border-color: var(--foreground); box-shadow: 3px 3px 0 var(--hard-shadow); cursor: pointer; animation: room-pulse 1s ease-in-out infinite alternate; }
.room.taken { opacity: 1; border-color: #ffd23f; background: color-mix(in srgb, #ffd23f 25%, var(--card)); }
.room.past { opacity: 0.25; }
.foe { border-color: rgb(127 127 127 / 0.5); box-shadow: 3px 3px 0 var(--hard-shadow); }
.foe.dead { opacity: 0.25; filter: grayscale(1); }
.foe.targetable { border-color: #ffd23f; cursor: crosshair; animation: room-pulse 700ms ease-in-out infinite alternate; }
.foe.hit { animation: foe-shake 260ms; }
.intent { position: absolute; top: -0.9rem; box-shadow: 2px 2px 0 var(--hard-shadow); white-space: nowrap; }
.boss { font-size: 3.5rem; }
.pop { animation: pop-up 1s ease-out forwards; pointer-events: none; }
@keyframes room-pulse { to { transform: translateY(-2px); } }
@keyframes foe-shake { 25% { transform: translateX(-4px); } 75% { transform: translateX(4px); } }
@keyframes pop-up { from { opacity: 1; transform: translateY(0); } to { opacity: 0; transform: translateY(-18px); } }
@media (prefers-reduced-motion: reduce) { .room.next, .foe.targetable, .foe.hit, .pop { animation: none; } }
</style>
