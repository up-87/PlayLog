<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { sfx } from '../audio'
import { useTouchScreen } from '../controls'
import { usePixelScreen } from '../pixels'
import { Random } from '../random'
import { useGamePaused, useGameSave, type GameProps, type GameResult } from '../registry'
import { useFixedLoop } from '../retro/loop'
import { usePad } from '../retro/pad'
import TouchPad from '../retro/TouchPad.vue'
import { machine, MACHINE_KINDS, type Machine } from '../reels/machine'
import SlotMachine from '../reels/SlotMachine.vue'
import BlackjackPanel from './BlackjackPanel.vue'
import PokerPanel from './PokerPanel.vue'
import { CASINOS, ITEM_IDS, ITEM_PRICE, LOOK_IDS, LOOK_PRICE, MINUTES, MOTEL_RENT, WATCHED, BACKED_OFF, ESCORT, type CasinoId, type ItemId, type LookId } from './data'
import { lookPicture, paintWorld } from './draw'
import {
  addHeat, arrest, backOff, bigSlotWin, buyChips, buyItem, buyLook, cashOut, caughtMeans, checkBroke, chipsTotal, clock, compFor, endNight, escortOut, flyHome,
  goalOf, handHeat, heatOf, isBanned, isBarred, newRun, nightsOf, passTime, pitReaction, stiffed, verifyPasses, wear, type CageAnswer, type Run,
} from './logic'
import {
  casinoPlan, doorFront, guardsCome, hide, lose, newWorld, promptAt, seenGoingIn, startChase, stepWorld, stripPlan, T, type Place, type Prompt, type TableSpot, type World,
} from './world'

/*
 * Vegas Heat: a week on the strip with a little money and a big goal. Walk the strip at night,
 * go into the casinos, play their blackjack (each by its own house rules), their poker room and
 * their bandits; win, and the pit warms to you in the wrong way: watched, shuffled up on, backed
 * off, walked out. Costumes from the shop on the strip make a new person of you, the plants and
 * the restrooms hide you, and the cage, which alone turns a casino's chips into cash, has its own
 * ideas about paying a winner. Only cash counts at the end.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const paused = useGamePaused()
const keeper = useGameSave<Run>()
const touch = useTouchScreen()
const pad = usePad()

const restored = keeper.restored?.v === 1 && keeper.restored.level === props.level && !keeper.restored.over ? keeper.restored : undefined
const run = shallowRef<Run>(restored ?? newRun(props.seed, props.level))
const version = ref(0)
const rng = new Random(props.seed, `vegas:${props.level}:${run.value.night}:${run.value.minute}`)
const roll = () => rng.next()
function bump() {
  version.value++
}
function keep() {
  keeper.save(run.value)
}

const shoes = () => run.value.items.includes('shoes')
let world: World = newWorld(stripPlan(), roll, doorFront(run.value.door), shoes())
const place = ref<'strip' | CasinoId>('strip')

type Panel =
  | { kind: 'intro' }
  | { kind: 'blackjack'; table: TableSpot }
  | { kind: 'poker'; table: TableSpot }
  | { kind: 'slots'; slot: number }
  | { kind: 'cashier' }
  | { kind: 'restroom' }
  | { kind: 'shop' }
  | { kind: 'motel' }
  | { kind: 'escort' }
  | { kind: 'caught'; means: 'escort' | 'arrest' }
  | { kind: 'jackpot'; win: number }
  | { kind: 'morning'; jail: boolean }
const panel = ref<Panel | undefined>(run.value.seenIntro ? undefined : { kind: 'intro' })
const casino = computed(() => (place.value === 'strip' ? undefined : place.value))

// ---- What is shown around the screen ----

const hud = computed(() => {
  void version.value
  const r = run.value
  const here = casino.value
  return {
    night: r.night, nights: nightsOf(r), clock: clock(r.minute), cash: r.cash, goal: goalOf(r),
    chipsHere: here ? r.chips[here] : chipsTotal(r), heat: here ? heatOf(r, here) : 0,
    banned: here ? isBanned(r, here) : false, wearing: r.wearing,
  }
})
const heatColor = (heat: number) => (heat >= ESCORT ? '#ff3a3a' : heat >= BACKED_OFF ? '#ff8a3a' : heat >= WATCHED ? '#ffd23f' : '#4fd86a')
const banner = ref<{ text: string; id: number }>()
let bannerTimer = 0
function say(text: string) {
  banner.value = { text, id: Date.now() }
  window.clearTimeout(bannerTimer)
  bannerTimer = window.setTimeout(() => (banner.value = undefined), 2600)
}
onBeforeUnmount(() => window.clearTimeout(bannerTimer))

// ---- The screen ----

const H = 12 * T
let viewW = 320
const canvas = ref<HTMLCanvasElement | null>(null)
const frameWidth = ref('0px')
let camX = 0
let camY = 0
function camera() {
  const plan = world.plan
  const fullW = plan.w * T
  const fullH = plan.h * T
  camX = fullW <= viewW ? (fullW - viewW) / 2 : Math.max(0, Math.min(fullW - viewW, world.player.x - viewW / 2))
  camY = fullH <= H ? (fullH - H) / 2 : Math.max(0, Math.min(fullH - H, world.player.y - H / 2))
  camX = Math.round(camX)
  camY = Math.round(camY)
}
const screen = usePixelScreen(canvas, room => (viewW = Math.max(256, Math.min(400, room))), H, () => (touch.value ? 250 : 70), context => {
  camera()
  paintWorld(context, world, camX, camY, viewW, H, run.value.wearing)
})
watch(touch, () => nextTick(screen.fit))

// Bubbles over the people and the prompt of what could be done, as the page's own text.
const bubbles = ref<{ key: string; left: number; top: number; id: number }[]>([])
const prompt = ref<Prompt>()
let frames = 0
function draw() {
  screen.draw()
  const width = canvas.value?.style.width
  if (width && width !== frameWidth.value) frameWidth.value = width
  if (++frames % 6 === 0) {
    bubbles.value = world.shouts.map((shout, id) => ({ key: shout.key, left: ((shout.at.x - camX) / viewW) * 100, top: ((shout.at.y - 40 - camY) / H) * 100, id }))
    const now = panel.value ? undefined : promptAt(world)
    if (JSON.stringify(now) !== JSON.stringify(prompt.value)) prompt.value = now
  }
}

// ---- Moving about ----

let seconds = 0
function tick() {
  if (panel.value || run.value.over) {
    pad.endStep()
    return
  }
  const axis = pad.axis()
  const here = casino.value
  const events = stepWorld(world, 1 / 60, { x: axis.x, y: axis.y, run: pad.held('b') }, here ? isBanned(run.value, here) : false, shoes())
  for (const shout of world.shouts) shout.life -= 1 / 60
  world.shouts = world.shouts.filter(shout => shout.life > 0)
  if (pad.pressed('a')) interact()
  pad.endStep()
  for (const event of events) {
    if (event === 'spotted') {
      sfx('alarm')
      if (here && !isBanned(run.value, here)) run.value.banned[here].push(run.value.wearing)
    } else if (event === 'lost') sfx('door')
    else if (event === 'calm') sfx('save')
    else if (event === 'caught') return caught()
    else if (event === 'exit') return leaveCasino(world.alert.mode !== 'calm')
  }
  // The night goes on as one walks.
  seconds += 1 / 60
  if (seconds >= 1) {
    seconds -= 1
    if (passTime(run.value, MINUTES.walkSecond)) return morning(false)
    bump()
  }
}
useFixedLoop(tick, draw, paused)

function interact() {
  const what = promptAt(world)
  if (!what) return
  const here = casino.value
  if (what.kind === 'door') return enter(what.place)
  if (what.kind === 'hide') {
    if (hide(world)) sfx('push')
    return
  }
  if (!here) return
  if (what.kind === 'restroom') {
    if (seenGoingIn(world)) return caught()
    sfx('door')
    panel.value = { kind: 'restroom' }
    return
  }
  // A thrown-out look sitting down, or at the cage: the staff know it.
  if (isBanned(run.value, here) && what.kind !== 'cashier') {
    startChase(world)
    world.shouts.push({ at: world.player, key: 'busted', life: 1.4 })
    sfx('alarm')
    return
  }
  if (world.alert.mode !== 'calm') return say(t('games.vegas.notNow'))
  if (what.kind === 'blackjack') {
    if (isBarred(run.value, here)) {
      say(t('games.vegas.barred'))
      sfx('wrong')
      return
    }
    panel.value = { kind: 'blackjack', table: what.table }
  } else if (what.kind === 'poker') panel.value = { kind: 'poker', table: what.table }
  else if (what.kind === 'slots') panel.value = { kind: 'slots', slot: what.slot }
  else if (what.kind === 'cashier') {
    cage.value = undefined
    panel.value = { kind: 'cashier' }
  }
  sfx('click')
}

function enter(to: Place) {
  sfx('door')
  run.value.door = to
  if (to === 'shop') panel.value = { kind: 'shop' }
  else if (to === 'motel') panel.value = { kind: 'motel' }
  else {
    world = newWorld(casinoPlan(to), roll, undefined, shoes())
    place.value = to
    if (isBanned(run.value, to)) say(t('games.vegas.bannedHere'))
  }
  keep()
  bump()
}

function leaveCasino(escaped: boolean) {
  const from = casino.value
  if (escaped) {
    run.value.stats.escapes++
    say(t('games.vegas.escaped'))
    sfx('item')
  } else sfx('door')
  world = newWorld(stripPlan(), roll, doorFront(from ?? run.value.door), shoes())
  place.value = 'strip'
  panel.value = undefined
  keep()
  bump()
}

function caught() {
  const here = casino.value
  if (!here) return
  sfx('hurt' as never)
  panel.value = { kind: 'caught', means: caughtMeans(run.value, here) }
}

function takeCaught() {
  const here = casino.value!
  const now = panel.value
  if (now?.kind !== 'caught') return
  if (now.means === 'arrest') {
    arrest(run.value, here)
    morning(true)
  } else {
    escortOut(run.value, here)
    leaveCasino(false)
    say(t('games.vegas.walkedOut'))
  }
}

function morning(jail: boolean) {
  world = newWorld(stripPlan(), roll, doorFront('motel'), shoes())
  place.value = 'strip'
  panel.value = { kind: 'morning', jail }
  checkBroke(run.value)
  keep()
  bump()
}

function closePanel() {
  panel.value = undefined
  keep()
  bump()
  if (run.value.over) finish()
}

let finished = false
function finish() {
  if (finished || !run.value.over) return
  finished = true
  const r = run.value
  window.setTimeout(() => emit('finished', {
    outcome: r.over!,
    score: r.cash,
    text: r.over === 'WON' ? t('games.vegas.won', { cash: r.cash.toLocaleString(), night: Math.min(r.night, nightsOf(r)) }) : t('games.vegas.lost', { cash: r.cash.toLocaleString(), goal: goalOf(r).toLocaleString() }),
  }), 400)
}

// ---- At the tables ----

function onHand(info: { bet: number; trueCount: number; net: number; stack: number; blackjack: boolean }) {
  const r = run.value
  const here = casino.value!
  r.chips[here] = info.stack
  r.stats.hands++
  r.stats.biggest = Math.max(r.stats.biggest, info.net)
  const watched = !!world.watch || heatOf(r, here) >= WATCHED
  addHeat(r, here, handHeat(CASINOS[here], { bet: info.bet, trueCount: info.trueCount, net: info.net, watched }))
  const reaction = pitReaction(r, here)
  if (passTime(r, MINUTES.hand)) {
    morning(false)
    return 'none'
  }
  keep()
  bump()
  if (reaction === 'watch' && panel.value?.kind === 'blackjack') world.watch = panel.value.table
  if (reaction === 'backoff') {
    backOff(r, here)
    world.watch = undefined
  }
  if (reaction === 'escort') {
    guardsCome(world)
    panel.value = { kind: 'escort' }
    sfx('alarm')
  }
  return reaction
}

function buyHere(amount: number) {
  const here = casino.value
  if (!here || !buyChips(run.value, here, amount)) return false
  bump()
  return true
}

function sit(amount: number) {
  const here = casino.value!
  if (amount > run.value.chips[here]) {
    if (!buyChips(run.value, here, amount - run.value.chips[here])) return false
  }
  run.value.chips[here] -= amount
  bump()
  return true
}
function stand(amount: number) {
  const here = casino.value
  if (!here) return
  run.value.chips[here] += amount
  keep()
  bump()
}
function pokerHand() {
  run.value.stats.pokerHands++
  if (passTime(run.value, MINUTES.pokerHand)) return morning(false)
  bump()
}

function goQuietly() {
  const here = casino.value!
  escortOut(run.value, here)
  leaveCasino(false)
  say(t('games.vegas.walkedOut'))
}
function runFor() {
  const here = casino.value!
  if (!isBanned(run.value, here)) run.value.banned[here].push(run.value.wearing)
  startChase(world)
  panel.value = undefined
  world.shouts.push({ at: world.player, key: 'run', life: 1.2 })
  sfx('dash')
  bump()
}

// ---- The bandits ----

const machines = new Map<string, Machine>()
function slotMachine(slot: number): Machine {
  const here = casino.value!
  const kind = MACHINE_KINDS[slot % 3]!
  const key = `${here}:${kind}`
  let m = machines.get(key)
  if (!m) machines.set(key, (m = machine(kind, CASINOS[here].slots.rtp)))
  return m
}
const coin = computed(() => (casino.value ? CASINOS[casino.value].slots.coin : 1))
const slotCredits = computed(() => {
  void version.value
  return casino.value ? Math.floor(run.value.chips[casino.value] / coin.value) : 0
})
function slotSpend(coins: number) {
  const here = casino.value!
  run.value.chips[here] -= coins * coin.value
  run.value.stats.spins++
  // A player at the bandits is the house's favourite kind: they cool off there.
  addHeat(run.value, here, -0.3)
  if (passTime(run.value, MINUTES.spin)) return morning(false)
  bump()
}
function slotResult(result: { win: number }) {
  const here = casino.value
  if (!here || !result.win) return
  const amount = result.win * coin.value
  if (bigSlotWin(amount, coin.value) && stiffed(here, rng.next())) {
    panel.value = { kind: 'jackpot', win: amount }
    sfx('wrong')
    return
  }
  run.value.chips[here] += amount
  keep()
  bump()
}
function acceptComp() {
  const now = panel.value
  if (now?.kind !== 'jackpot') return
  run.value.chips[casino.value!] += compFor(now.win)
  closePanel()
}
function insist() {
  const now = panel.value
  const here = casino.value!
  if (now?.kind !== 'jackpot') return
  addHeat(run.value, here, 30)
  if (rng.next() < 0.5) {
    run.value.chips[here] += now.win
    say(t('games.vegas.jackpotPaid', { amount: now.win.toLocaleString() }))
    sfx('win')
    closePanel()
  } else {
    guardsCome(world)
    panel.value = { kind: 'escort' }
    sfx('alarm')
  }
}
const slotBuy = ref(100)

// ---- The cage ----

const cage = ref<CageAnswer & { verifying?: boolean }>()
const cashAmount = ref(0)
watch(panel, now => {
  if (now?.kind === 'cashier' && casino.value) cashAmount.value = run.value.chips[casino.value]
})
function cashIn() {
  const here = casino.value!
  const answer = cashOut(run.value, here, cashAmount.value)
  answerCage(answer)
}
function answerCage(answer: CageAnswer) {
  cage.value = answer
  if (answer.kind === 'security') {
    panel.value = undefined
    startChase(world)
    world.shouts.push({ at: world.staff.find(who => who.kind === 'cashier') ?? world.player, key: 'security', life: 1.6 })
    sfx('alarm')
  } else if (answer.kind === 'paid' || answer.kind === 'limit') {
    if (answer.paid) sfx('coin')
    cashAmount.value = run.value.chips[casino.value!]
  }
  keep()
  bump()
}
let verifyTimer = 0
onBeforeUnmount(() => window.clearTimeout(verifyTimer))
function waitForVerify() {
  const here = casino.value!
  cage.value = { kind: 'verify', verifying: true }
  verifyTimer = window.setTimeout(() => {
    passTime(run.value, 15)
    if (verifyPasses(run.value, here, rng.next())) answerCage(cashOut(run.value, here, cashAmount.value, true))
    else answerCage({ kind: 'security' })
  }, 1800)
}
const cageBuy = ref(100)

// ---- The restrooms, the shop, the motel ----

function changeInto(look: LookId) {
  if (!wear(run.value, look)) return
  sfx('item')
  // In another look, the staff look past the player.
  if (world.alert.mode !== 'calm') lose(world)
  world.alert.meter = 0
  keep()
  bump()
}
function hideAWhile() {
  lose(world)
  if (passTime(run.value, MINUTES.hide)) return morning(false)
  sfx('save')
  closePanel()
}
function buy(look: LookId) {
  if (buyLook(run.value, look)) {
    sfx('coin')
    keep()
    bump()
  } else sfx('wrong')
}
function buyThing(item: ItemId) {
  if (buyItem(run.value, item)) {
    sfx('coin')
    keep()
    bump()
  } else sfx('wrong')
}
function sleep() {
  endNight(run.value, true)
  morning(false)
}
function goHome() {
  if (flyHome(run.value)) {
    keep()
    finish()
  }
}
function startRun() {
  run.value.seenIntro = true
  closePanel()
}

// Drawings of the looks for the shop and the restrooms.
function paintLook(element: Element | null, look: LookId) {
  if (!(element instanceof HTMLCanvasElement)) return
  const context = element.getContext('2d')
  if (!context) return
  context.clearRect(0, 0, element.width, element.height)
  context.drawImage(lookPicture(look), 0, 0)
}

const touchButtons = computed(() => [
  { button: 'b' as const, label: '🏃', title: t('games.vegas.touch.run') },
  { button: 'a' as const, label: 'A', title: t('games.vegas.touch.act') },
])
const promptText = computed(() => {
  const what = prompt.value
  if (!what) return ''
  if (what.kind === 'door') return t(`games.vegas.places.${what.place}`)
  return t(`games.vegas.prompts.${what.kind}`)
})
const money = (n: number) => `$${Math.floor(n).toLocaleString()}`
const casinoName = (id: CasinoId) => t(`games.vegas.places.${id}`)
</script>

<template>
  <div class="grid justify-items-center gap-1" data-vegas>
    <!-- The night, the money, the look and how hot it runs here. -->
    <div class="flex w-full max-w-[1000px] flex-wrap items-center gap-x-3 gap-y-1 border-2 border-foreground bg-card px-2 py-1 text-sm font-bold shadow-[3px_3px_0_var(--hard-shadow)]" data-vegas-hud>
      <span data-night>🌙 {{ t('games.vegas.night', { night: hud.night, nights: hud.nights }) }} · {{ hud.clock }}</span>
      <span class="font-mono" data-cash><GameIcon name="coin" /> {{ money(hud.cash) }} <span class="text-xs text-muted-foreground">/ {{ money(hud.goal) }}</span></span>
      <span class="font-mono" data-chips><GameIcon name="coin" /> {{ money(hud.chipsHere) }}</span>
      <span v-if="casino" class="flex items-center gap-1" data-heat>
        <GameIcon name="fire" />
        <span class="relative h-2.5 w-20 border-2 border-foreground bg-muted" role="meter" :aria-valuenow="hud.heat" aria-valuemin="0" aria-valuemax="100" :aria-label="t('games.vegas.heat')">
          <span class="absolute inset-y-0 left-0" :style="{ width: `${hud.heat}%`, background: heatColor(hud.heat) }" />
        </span>
        <span v-if="hud.banned" class="text-xs text-destructive" data-banned>{{ t('games.vegas.banned') }}</span>
      </span>
      <span class="ml-auto text-xs">{{ casino ? casinoName(casino) : t('games.vegas.strip') }}</span>
    </div>

    <div class="relative w-full">
      <canvas ref="canvas" class="mx-auto block border-2 border-foreground bg-black [image-rendering:pixelated] shadow-[4px_4px_0_var(--hard-shadow)]" :aria-label="t('games.vegas.name')" data-vegas-screen />
      <div class="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 overflow-hidden" :style="{ width: frameWidth }">
        <span v-for="bubble in bubbles" :key="bubble.id" class="absolute -translate-x-1/2 -translate-y-full border-2 border-foreground bg-card px-1.5 py-0.5 text-xs font-black whitespace-nowrap" :style="{ left: `${bubble.left}%`, top: `${bubble.top}%` }" data-shout>{{ t(`games.vegas.shouts.${bubble.key}`) }}</span>
        <Transition name="fade">
          <p v-if="banner" :key="banner.id" class="absolute inset-x-4 top-2 m-0 border-2 border-foreground bg-card px-2 py-1 text-center text-sm font-bold" data-banner>{{ banner.text }}</p>
        </Transition>
        <button v-if="prompt && promptText" type="button" class="pointer-events-auto absolute bottom-2 left-1/2 -translate-x-1/2 border-2 border-foreground bg-primary px-2 py-0.5 text-xs font-black text-primary-foreground shadow-[2px_2px_0_var(--hard-shadow)]" data-prompt @click="interact">
          A · {{ promptText }}
        </button>
      </div>

      <!-- What is open: a table, the cage, a shop, a word from the staff. -->
      <div v-if="panel" class="absolute inset-0 z-10 overflow-y-auto bg-black/55 p-2" data-vegas-panel>
        <section class="mx-auto grid max-w-2xl gap-2 border-2 border-foreground bg-background p-3 shadow-[4px_4px_0_var(--hard-shadow)]" :data-panel="panel.kind">
          <template v-if="panel.kind === 'intro'">
            <h2 class="m-0 text-xl font-black">🎰 {{ t('games.vegas.name') }}</h2>
            <p class="m-0">{{ t('games.vegas.intro', { cash: money(run.cash), goal: money(hud.goal), nights: hud.nights }) }}</p>
            <ul class="m-0 grid gap-1 pl-5 text-sm">
              <li>{{ t('games.vegas.introTips.cash') }}</li>
              <li>{{ t('games.vegas.introTips.heat') }}</li>
              <li>{{ t('games.vegas.introTips.looks') }}</li>
              <li>{{ t('games.vegas.introTips.hide') }}</li>
            </ul>
            <Button type="button" class="justify-self-start font-black" data-start @click="startRun">{{ t('games.vegas.begin') }}</Button>
          </template>

          <template v-else-if="panel.kind === 'blackjack' && casino">
            <h2 class="m-0 text-lg font-black">🃏 {{ t('games.vegas.blackjackAt', { casino: casinoName(casino) }) }}</h2>
            <BlackjackPanel
              :casino="casino" :bots="panel.table.bots" :chips="run.chips[casino]" :cash="hud.cash" :seed="seed" :counting="run.items.includes('manual')"
              :watched="world.watch === panel.table" :buy="buyHere" :hand="onHand" @leave="closePanel"
            />
          </template>

          <template v-else-if="panel.kind === 'poker' && casino">
            <h2 class="m-0 text-lg font-black">♠️ {{ t('games.vegas.pokerAt', { casino: casinoName(casino) }) }}</h2>
            <PokerPanel :casino="casino" :chips="hud.chipsHere + hud.cash" :seed="seed" :sit="sit" :stand="stand" :played="pokerHand" @leave="closePanel" />
          </template>

          <template v-else-if="panel.kind === 'slots' && casino">
            <SlotMachine
              :machine="slotMachine(panel.slot)" :credits="slotCredits" :coin-label="money(coin)" :title="t(`games.reels.machines.${MACHINE_KINDS[panel.slot % 3]}`)"
              :color="CASINOS[casino].colors.neon" :random="roll" keys @spend="slotSpend" @result="slotResult"
            />
            <form class="flex flex-wrap items-center gap-2" @submit.prevent="buyHere(slotBuy)">
              <input v-model.number="slotBuy" type="number" min="1" :max="hud.cash" class="w-24 border-2 border-foreground bg-background px-1 py-1 font-mono" :aria-label="t('games.vegas.buyChips')" />
              <Button type="submit" size="sm" variant="outline" :disabled="hud.cash <= 0"><GameIcon name="coin" /> {{ t('games.vegas.buyChips') }}</Button>
              <Button type="button" size="sm" variant="outline" class="ml-auto" data-leave-table @click="closePanel">🚶 {{ t('games.vegas.leaveTable') }}</Button>
            </form>
          </template>

          <template v-else-if="panel.kind === 'cashier' && casino">
            <h2 class="m-0 text-lg font-black"><GameIcon name="bank" /> {{ t('games.vegas.cage', { casino: casinoName(casino) }) }}</h2>
            <p class="m-0 text-sm">{{ t('games.vegas.cageLimit', { limit: money(CASINOS[casino].cashLimit), left: money(Math.max(0, CASINOS[casino].cashLimit - run.cashed[casino])) }) }}</p>
            <form class="flex flex-wrap items-center gap-2" @submit.prevent="cashIn">
              <input v-model.number="cashAmount" type="number" min="1" :max="run.chips[casino]" class="w-28 border-2 border-foreground bg-background px-1 py-1 font-mono" :aria-label="t('games.vegas.cashOut')" />
              <Button type="submit" :disabled="!run.chips[casino] || cage?.kind === 'verify'" data-cash-out><GameIcon name="coin" /> {{ t('games.vegas.cashOut') }}</Button>
            </form>
            <div v-if="cage" class="border-2 border-foreground bg-card p-2 text-sm font-bold" data-cage-answer>
              <template v-if="cage.kind === 'paid'"><GameIcon name="check" /> {{ t('games.vegas.cagePaid', { amount: money(cage.paid) }) }}<template v-if="cage.withId"> {{ t(run.items.includes('fakeId') ? 'games.vegas.cageFakeId' : 'games.vegas.cageId') }}</template></template>
              <template v-else-if="cage.kind === 'limit'"><GameIcon name="warning" /> {{ t('games.vegas.cageLimitHit', { amount: money(cage.paid) }) }}</template>
              <template v-else-if="cage.kind === 'verify'">
                <p class="m-0">🕵️ {{ t('games.vegas.cageVerify') }}</p>
                <div v-if="!cage.verifying" class="mt-2 flex gap-2">
                  <Button type="button" size="sm" data-verify-wait @click="waitForVerify">{{ t('games.vegas.wait') }}</Button>
                  <Button type="button" size="sm" variant="outline" @click="cage = undefined">{{ t('games.vegas.never') }}</Button>
                </div>
                <p v-else class="m-0 mt-1 animate-pulse"><GameIcon name="hourglass" /></p>
              </template>
            </div>
            <form class="flex flex-wrap items-center gap-2 border-t border-border pt-2" @submit.prevent="buyHere(cageBuy)">
              <input v-model.number="cageBuy" type="number" min="1" :max="hud.cash" class="w-24 border-2 border-foreground bg-background px-1 py-1 font-mono" :aria-label="t('games.vegas.buyChips')" />
              <Button type="submit" size="sm" variant="outline" :disabled="hud.cash <= 0"><GameIcon name="coin" /> {{ t('games.vegas.buyChips') }}</Button>
              <Button type="button" size="sm" variant="outline" class="ml-auto" :disabled="cage?.kind === 'verify' && cage.verifying" @click="closePanel">🚶 {{ t('games.vegas.leaveTable') }}</Button>
            </form>
          </template>

          <template v-else-if="panel.kind === 'restroom'">
            <h2 class="m-0 text-lg font-black">🚻 {{ t('games.vegas.restroom') }}</h2>
            <div class="flex flex-wrap gap-2">
              <button
                v-for="look in run.looks" :key="look" type="button" class="grid justify-items-center border-2 px-2 py-1 text-xs font-bold"
                :class="run.wearing === look ? 'border-primary bg-primary/20' : 'border-foreground'" :data-wear="look" @click="changeInto(look)"
              >
                <canvas :ref="element => paintLook(element as Element | null, look)" width="24" height="30" class="h-[60px] w-12 [image-rendering:pixelated]" />
                {{ t(`games.vegas.looks.${look}`) }}
              </button>
            </div>
            <div class="flex flex-wrap gap-2">
              <Button type="button" variant="outline" data-hide-while @click="hideAWhile">🫣 {{ t('games.vegas.hideWhile') }}</Button>
              <Button type="button" class="ml-auto" @click="closePanel">🚶 {{ t('games.vegas.goOut') }}</Button>
            </div>
          </template>

          <template v-else-if="panel.kind === 'shop'">
            <h2 class="m-0 text-lg font-black">🎭 {{ t('games.vegas.places.shop') }}</h2>
            <p class="m-0 text-sm text-muted-foreground">{{ t('games.vegas.shopHint') }}</p>
            <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div v-for="look in LOOK_IDS" :key="look" class="grid justify-items-center gap-1 border-2 p-1 text-xs font-bold" :class="run.wearing === look ? 'border-primary bg-primary/20' : 'border-foreground'" :data-look="look">
                <canvas :ref="element => paintLook(element as Element | null, look)" width="24" height="30" class="h-[60px] w-12 [image-rendering:pixelated]" />
                <span>{{ t(`games.vegas.looks.${look}`) }}</span>
                <Button v-if="run.looks.includes(look)" type="button" size="sm" variant="outline" :disabled="run.wearing === look" @click="changeInto(look)">{{ t('games.vegas.wear') }}</Button>
                <Button v-else type="button" size="sm" :disabled="run.cash < LOOK_PRICE[look]" :data-buy-look="look" @click="buy(look)">{{ money(LOOK_PRICE[look]) }}</Button>
              </div>
            </div>
            <div class="grid gap-1">
              <div v-for="item in ITEM_IDS" :key="item" class="flex items-center gap-2 border-2 border-foreground p-1.5 text-sm" :data-item="item">
                <span class="flex-1"><b>{{ t(`games.vegas.items.${item}.name`) }}</b> — {{ t(`games.vegas.items.${item}.text`) }}</span>
                <span v-if="run.items.includes(item)" class="font-bold">✓</span>
                <Button v-else type="button" size="sm" :disabled="run.cash < ITEM_PRICE[item]" :data-buy-item="item" @click="buyThing(item)">{{ money(ITEM_PRICE[item]) }}</Button>
              </div>
            </div>
            <Button type="button" class="justify-self-end" @click="closePanel">🚶 {{ t('games.vegas.goOut') }}</Button>
          </template>

          <template v-else-if="panel.kind === 'motel'">
            <h2 class="m-0 text-lg font-black">🛏️ {{ t('games.vegas.places.motel') }}</h2>
            <p class="m-0 text-sm">{{ t('games.vegas.motelText', { rent: money(MOTEL_RENT) }) }}</p>
            <div class="flex flex-wrap gap-2">
              <button v-for="look in run.looks" :key="look" type="button" class="grid justify-items-center border-2 px-2 py-1 text-xs font-bold" :class="run.wearing === look ? 'border-primary bg-primary/20' : 'border-foreground'" @click="changeInto(look)">
                <canvas :ref="element => paintLook(element as Element | null, look)" width="24" height="30" class="h-[60px] w-12 [image-rendering:pixelated]" />
                {{ t(`games.vegas.looks.${look}`) }}
              </button>
            </div>
            <div class="flex flex-wrap gap-2">
              <Button type="button" data-sleep @click="sleep"><GameIcon name="sleep" /> {{ t('games.vegas.sleep') }}</Button>
              <Button v-if="run.cash >= hud.goal" type="button" class="font-black" data-fly-home @click="goHome">✈️ {{ t('games.vegas.flyHome') }}</Button>
              <Button type="button" variant="outline" class="ml-auto" @click="closePanel">🚶 {{ t('games.vegas.goOut') }}</Button>
            </div>
          </template>

          <template v-else-if="panel.kind === 'escort'">
            <h2 class="m-0 text-lg font-black">👮 {{ t('games.vegas.escortTitle') }}</h2>
            <p class="m-0">{{ t('games.vegas.escortText') }}</p>
            <div class="flex flex-wrap gap-2">
              <Button type="button" variant="outline" data-quietly @click="goQuietly">🙇 {{ t('games.vegas.quietly') }}</Button>
              <Button type="button" class="font-black" data-run @click="runFor">🏃 {{ t('games.vegas.runFor') }}</Button>
            </div>
          </template>

          <template v-else-if="panel.kind === 'caught'">
            <h2 class="m-0 text-lg font-black">{{ panel.means === 'arrest' ? '🚓' : '👮' }} {{ t(panel.means === 'arrest' ? 'games.vegas.arrestTitle' : 'games.vegas.caughtTitle') }}</h2>
            <p class="m-0">{{ t(panel.means === 'arrest' ? 'games.vegas.arrestText' : 'games.vegas.caughtText') }}</p>
            <Button type="button" class="justify-self-start" data-caught-ok @click="takeCaught">{{ t('games.vegas.onward') }}</Button>
          </template>

          <template v-else-if="panel.kind === 'jackpot'">
            <h2 class="m-0 text-lg font-black">🎰 {{ t('games.vegas.jackpotTitle', { amount: money(panel.win) }) }}</h2>
            <p class="m-0">{{ t('games.vegas.jackpotText', { comp: money(compFor(panel.win)) }) }}</p>
            <div class="flex flex-wrap gap-2">
              <Button type="button" variant="outline" data-comp @click="acceptComp"><GameIcon name="gift" /> {{ t('games.vegas.takeComp') }}</Button>
              <Button type="button" class="font-black" data-insist @click="insist">😤 {{ t('games.vegas.insist') }}</Button>
            </div>
          </template>

          <template v-else-if="panel.kind === 'morning'">
            <h2 class="m-0 text-lg font-black">🌅 {{ panel.jail ? t('games.vegas.jailMorning') : t('games.vegas.morning') }}</h2>
            <p v-if="run.over" class="m-0 font-bold">{{ run.over === 'WON' ? t('games.vegas.overWon') : t('games.vegas.overLost') }}</p>
            <p v-else class="m-0">{{ t('games.vegas.morningText', { night: run.night, nights: hud.nights, cash: money(run.cash), goal: money(hud.goal) }) }}</p>
            <Button type="button" class="justify-self-start" data-morning-ok @click="closePanel">{{ t('games.vegas.onward') }}</Button>
          </template>
        </section>
      </div>
    </div>
    <TouchPad v-if="touch && !panel" class="w-full max-w-[640px]" :pad="pad" :buttons="touchButtons" />
  </div>
</template>

<style scoped>
.fade-enter-active, .fade-leave-active { transition: opacity 0.3s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
</style>
