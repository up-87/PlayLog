<script setup lang="ts">
import GameIcon from '../../../GameIcon.vue'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import DieView from '../DieView.vue'
import SeatStrip from '../SeatStrip.vue'
import {
  canBuild, canMortgage, canSell, FINE, GROUP_COLORS, groupOf, HOUSE_COST, redeemCost, rentOf, SQUARES, streetRent, supplyLeft,
  type EstateState, type Trade,
} from '../../games/estate'
import type { MatchView } from '../../protocol'
import { act } from '../../session'
import { money, PIECE_COLORS } from './race'

/**
 * Landlord: the ring of forty squares round the middle, where the dice, the card drawn and what
 * the turn asks for are; a square tapped shows its deed, with building and mortgaging for its owner.
 */
const props = defineProps<{ match: MatchView }>()
const { t, locale } = useI18n()
const view = computed(() => props.match.view as EstateState & { worth: number[] })
const you = computed(() => props.match.you)
const seated = computed(() => you.value >= 0 && !view.value.out[you.value])
const myTurn = computed(() => view.value.phase === 'play' && view.value.current === you.value)
const cash = (amount: number) => money(amount, locale.value)

/** The grid cell of square [n]: Start at the bottom right, on clockwise along the bottom, up the left, along the top, down the right. */
function cellOf(n: number): { row: number; col: number; side: 'bottom' | 'left' | 'top' | 'right' } {
  if (n <= 10) return { row: 11, col: 11 - n, side: 'bottom' }
  if (n <= 20) return { row: 11 - (n - 10), col: 1, side: 'left' }
  if (n <= 30) return { row: 1, col: 1 + (n - 20), side: 'top' }
  return { row: 1 + (n - 30), col: 11, side: 'right' }
}
const ICONS: Record<string, string> = { start: '🏁', tax: '💸', station: '🚉', works: '⚡', fortune: '❓', mailbox: '✉️', lockup: '🚔', parking: '⛲', cop: '👮' }
const iconOf = (n: number) => (n === 28 ? '💧' : ICONS[SQUARES[n]!.kind] ?? '')
const nameOf = (n: number) => t(`games.estate.squares.${n}`)

// ---- The tokens, walked square by square ----
const lastAt = ref<number[]>([...view.value.at])
const stepping = ref<Record<number, number>>({})
let timers: number[] = []
watch(() => view.value.at.join(), () => {
  timers.forEach((timer) => window.clearTimeout(timer))
  timers = []
  const before = lastAt.value
  lastAt.value = [...view.value.at]
  view.value.at.forEach((to, seat) => {
    const from = before[seat]
    if (from === undefined || from === to) return
    const steps = (to - from + 40) % 40
    // Forward only, and not across the board to the lockup.
    if (steps === 0 || steps > 12 || view.value.locked[seat]! >= 0) return
    for (let n = 1; n < steps; n++) timers.push(window.setTimeout(() => { stepping.value = { ...stepping.value, [seat]: (from + n) % 40 } }, n * 110))
    timers.push(window.setTimeout(() => {
      const { [seat]: _done, ...rest } = stepping.value
      stepping.value = rest
    }, steps * 110))
    stepping.value = { ...stepping.value, [seat]: from }
  })
})
const tokens = computed(() => {
  const places = view.value.at.map((at, seat) => (view.value.out[seat] ? -1 : stepping.value[seat] ?? at))
  return places.flatMap((at, seat) => {
    if (at < 0) return []
    const sharing = places.map((other, index) => ({ other, index })).filter((each) => each.other === at)
    return [{ seat, at, rank: sharing.findIndex((each) => each.index === seat), count: sharing.length }]
  })
})

// ---- The deed of a square tapped ----
const chosen = ref<number>()
const deed = computed(() => {
  const n = chosen.value
  if (n === undefined) return undefined
  const info = SQUARES[n]!
  return { n, info, owner: view.value.owner[n]!, houses: view.value.houses[n]!, mortgaged: view.value.mortgaged[n]! }
})
const mine = (n: number) => view.value.owner[n] === you.value
const canManage = computed(() => myTurn.value && view.value.step !== 'buy' && !view.value.trade && !view.value.auction)

// ---- The trade being put together on this phone ----
const trading = ref(false)
const draft = ref<Omit<Trade, 'from'>>({ to: -1, give: [], take: [], giveCash: 0, takeCash: 0 })
const partners = computed(() => props.match.seats.map((_, seat) => seat).filter((seat) => seat !== you.value && !view.value.out[seat]))
function openTrade() {
  draft.value = { to: partners.value[0] ?? -1, give: [], take: [], giveCash: 0, takeCash: 0 }
  trading.value = true
}
const tradable = (seat: number) => view.value.owner.flatMap((owner, n) => (owner === seat && (SQUARES[n]!.group === undefined || groupOf(SQUARES[n]!.group!).every((each) => !view.value.houses[each])) ? [n] : []))
function toggle(list: 'give' | 'take', n: number) {
  const items = draft.value[list]
  draft.value = { ...draft.value, [list]: items.includes(n) ? items.filter((each) => each !== n) : [...items, n] }
}
function nudge(key: 'giveCash' | 'takeCash', by: number) {
  const most = key === 'giveCash' ? view.value.cash[you.value]! : view.value.cash[draft.value.to] ?? 0
  draft.value = { ...draft.value, [key]: Math.max(0, Math.min(most, draft.value[key] + by)) }
}
function sendTrade() {
  act({ type: 'offer', trade: draft.value })
  trading.value = false
}
watch(() => draft.value.to, () => { draft.value = { ...draft.value, take: [], takeCash: 0 } })

const square = computed(() => (myTurn.value ? view.value.at[you.value]! : -1))
const status = computed(() => {
  if (view.value.phase !== 'play') return ''
  if (view.value.auction && view.value.auction.turn !== you.value) return t('games.estate.bidding', { name: props.match.seats[view.value.auction.turn]?.name })
  if (view.value.auction) return ''
  if (view.value.trade) return t('games.estate.tradeWaiting', { name: props.match.seats[view.value.trade.to]?.name })
  if (!myTurn.value) return t('games.cards.turnOf', { name: props.match.seats[view.value.current]?.name })
  if (view.value.locked[you.value]! >= 0 && view.value.step === 'roll') return t('games.estate.locked', { n: view.value.locked[you.value]! + 1 })
  if (view.value.step === 'buy') return t('games.estate.forSale', { name: nameOf(square.value), price: cash(SQUARES[square.value]!.price!) })
  if (view.value.step === 'roll') return view.value.doubles ? t('games.estate.doubles') : t('games.ludo.roll')
  return t('games.estate.endHint')
})
const rentRows = (n: number) => {
  const info = SQUARES[n]!
  if (info.kind === 'street') return [0, 1, 2, 3, 4, 5].map((houses) => ({ label: t(`games.estate.rentRows.${houses}`), amount: cash(streetRent(info.price!, houses)) }))
  if (info.kind === 'station') return [1, 2, 3, 4].map((count) => ({ label: t('games.estate.stations', { count }), amount: cash(25 * 2 ** (count - 1)) }))
  if (info.kind === 'works') return [{ label: t('games.estate.oneWorks'), amount: '4 × 🎲' }, { label: t('games.estate.bothWorks'), amount: '10 × 🎲' }]
  return []
}
const offered = computed(() => view.value.trade)
const auction = computed(() => view.value.auction)
/** The raises offered in an auction: small ones for cheap squares, and what this player can afford. */
const raises = computed(() => {
  const open = auction.value
  if (!open || open.turn !== you.value) return []
  const price = SQUARES[open.square]!.price!
  const steps = price >= 200 ? [10, 50, 100] : [10, 20, 50]
  return steps.map((step) => open.bid + step).filter((amount) => amount <= view.value.cash[you.value]!)
})
const bank = computed(() => supplyLeft(view.value))
const lastCard = computed(() => (view.value.card && view.value.card.id ? view.value.card : undefined))
</script>

<template>
  <div class="flex flex-col gap-2" data-estate>
    <div class="board-side">
      <SeatStrip :seats="match.seats" :you="you" :current="view.phase !== 'play' ? undefined : view.auction ? view.auction.turn : view.current" :out="view.out" :autopilot="match.autopilot">
        <template #detail="{ seat }">
          <span class="flex items-center gap-1 font-bold tabular-nums"><span class="size-3 rounded-full border-2 border-black/60" :style="{ background: PIECE_COLORS[seat] }" />{{ cash(view.cash[seat]!) }}</span>
        </template>
      </SeatStrip>
    </div>
    <div class="board-side">
      <div class="estate-board mx-auto grid aspect-square w-full max-w-[min(40rem,calc(100svh-11rem))]" data-estate-board>
        <!-- The ring of squares. -->
        <button
          v-for="(info, n) in SQUARES"
          :key="n"
          type="button"
          class="square relative flex min-w-0 flex-col items-center overflow-hidden border border-black/50 bg-[#f6f1de] p-0 text-[#1d140a]"
          :class="[cellOf(n).side, { corner: n % 10 === 0, owned: view.owner[n]! >= 0, mortgaged: view.mortgaged[n], picked: chosen === n }]"
          :style="{ gridRow: cellOf(n).row, gridColumn: cellOf(n).col, '--owner': view.owner[n]! >= 0 ? PIECE_COLORS[view.owner[n]!] : 'transparent' }"
          :aria-label="nameOf(n)"
          :data-square="n"
          @click="chosen = chosen === n ? undefined : n"
        >
          <span v-if="info.kind === 'street'" class="band w-full shrink-0" :style="{ background: GROUP_COLORS[info.group!] }">
            <span v-if="view.houses[n]" class="flex h-full items-center justify-center gap-px">
              <span v-if="view.houses[n] === 5" class="tower" />
              <span v-for="house in view.houses[n] === 5 ? 0 : view.houses[n]" v-else :key="house" class="house" />
            </span>
          </span>
          <span v-else class="icon leading-none">{{ iconOf(n) }}</span>
          <span class="label line-clamp-2 w-full px-px text-center leading-[1.05] font-bold">{{ nameOf(n) }}</span>
          <span v-if="info.price" class="price mt-auto leading-none tabular-nums">{{ cash(info.price) }}</span>
        </button>
        <!-- The tokens. -->
        <span
          v-for="token in tokens"
          :key="`t${token.seat}`"
          class="token pointer-events-none z-10 self-center justify-self-center rounded-full border-2 border-black/70"
          :style="{ gridRow: cellOf(token.at).row, gridColumn: cellOf(token.at).col, background: PIECE_COLORS[token.seat], translate: `${(token.rank - (token.count - 1) / 2) * 30}% ${token.count > 2 ? (token.rank % 2 ? 25 : -25) : 0}%` }"
          :data-token="token.seat"
        />
        <!-- The middle: dice, the card, the turn's buttons, or a deed. -->
        <div class="middle relative col-[2/11] row-[2/11] flex text-[#1d140a] flex-col items-center justify-center gap-2 overflow-y-auto p-2 text-center">
          <template v-if="deed">
            <div class="deed grid w-full max-w-60 border-2 border-[#1d140a] bg-[#fffaf0] text-sm" data-deed>
              <div class="p-1.5 font-black" :style="{ background: deed.info.group !== undefined ? GROUP_COLORS[deed.info.group] : 'var(--muted)', color: deed.info.group === 5 || deed.info.group === 1 ? '#111' : deed.info.group !== undefined ? '#fff' : undefined }">{{ iconOf(deed.n) }} {{ nameOf(deed.n) }}</div>
              <table v-if="rentRows(deed.n).length" class="mx-2 my-1 text-xs">
                <tbody>
                  <tr v-for="(row, index) in rentRows(deed.n)" :key="index" :class="{ 'font-black': deed.info.kind === 'street' && index === deed.houses }"><td class="text-left">{{ row.label }}</td><td class="text-right tabular-nums">{{ row.amount }}</td></tr>
                </tbody>
              </table>
              <p v-else class="m-2 text-xs">{{ t(`games.estate.about.${deed.info.kind}`, { fine: FINE }) }}</p>
              <p v-if="deed.info.kind === 'street'" class="m-0 px-2 text-xs opacity-60">{{ t('games.estate.houseCost', { amount: cash(HOUSE_COST[deed.info.group!]!) }) }}</p>
              <p v-if="deed.info.price" class="m-0 px-2 pb-1 text-xs font-bold">
                {{ deed.owner >= 0 ? t('games.estate.ownedBy', { name: match.seats[deed.owner]?.name }) : t('games.estate.price', { amount: cash(deed.info.price) }) }}
                <template v-if="deed.mortgaged"> · {{ t('games.estate.mortgagedTag') }}</template>
                <template v-if="deed.owner >= 0 && deed.owner !== you && !deed.mortgaged"> · {{ t('games.estate.rentNow', { amount: cash(rentOf(view, deed.n, 7)) }) }}</template>
              </p>
              <div v-if="mine(deed.n) && canManage" class="flex flex-wrap justify-center gap-1 border-t border-border p-1.5">
                <Button v-if="canBuild(view, you, deed.n)" type="button" size="sm" data-build @click="act({ type: 'build', square: deed.n })">🏠 +{{ cash(HOUSE_COST[deed.info.group!]!) }}</Button>
                <Button v-if="canSell(view, you, deed.n)" type="button" size="sm" variant="outline" data-sell @click="act({ type: 'sell', square: deed.n })">🏚️ {{ t('games.estate.sell') }}</Button>
                <Button v-if="canMortgage(view, you, deed.n)" type="button" size="sm" variant="outline" data-mortgage @click="act({ type: 'mortgage', square: deed.n })">{{ t('games.estate.mortgage', { amount: cash(deed.info.price! / 2) }) }}</Button>
                <Button v-if="deed.mortgaged && view.cash[you]! >= redeemCost(deed.n)" type="button" size="sm" variant="outline" data-redeem @click="act({ type: 'redeem', square: deed.n })">{{ t('games.estate.redeem', { amount: cash(redeemCost(deed.n)) }) }}</Button>
              </div>
            </div>
            <Button type="button" size="sm" variant="outline" @click="chosen = undefined">{{ t('games.close') }}</Button>
          </template>
          <template v-else>
            <div class="flex items-center gap-2">
              <DieView v-for="(die, index) in view.dice" :key="index" :value="view.rollId ? die : null" :roll="view.rollId" size="clamp(1.8rem, 7vw, 2.6rem)" />
            </div>
            <div v-if="lastCard" :key="lastCard.id" class="drawn max-w-56 border-2 border-foreground px-2 py-1 text-xs font-bold" :class="lastCard.deck" data-drawn>
              <span class="block text-[0.6rem] font-black tracking-wide uppercase">{{ t(`games.estate.decks.${lastCard.deck}`) }} · {{ match.seats[lastCard.seat]?.name }}</span>
              {{ t(`games.estate.cards.${lastCard.deck}.${lastCard.index}`) }}
            </div>
            <p class="m-0 text-sm font-black" role="status">{{ status }}</p>
            <!-- An auction: the square, the top bid, and for whoever's turn it is the raises. -->
            <div v-if="auction" :key="auction.id" class="auction grid w-full max-w-56 border-2 border-[#1d140a] bg-[#fffaf0] text-xs" data-auction>
              <span class="block px-2 py-0.5 text-[0.6rem] font-black tracking-wide text-white uppercase" :style="{ background: SQUARES[auction.square]!.group !== undefined ? GROUP_COLORS[SQUARES[auction.square]!.group!] : '#1d140a' }">🔨 {{ t('games.estate.auction') }}</span>
              <strong class="px-2 pt-1 text-sm">{{ nameOf(auction.square) }}</strong>
              <span class="px-2 opacity-70">{{ t('games.estate.price', { amount: cash(SQUARES[auction.square]!.price!) }) }}</span>
              <span class="px-2 py-1 font-black" data-top-bid>{{ auction.leader >= 0 ? t('games.estate.topBid', { amount: cash(auction.bid), name: match.seats[auction.leader]?.name }) : t('games.estate.noBid') }}</span>
              <div v-if="auction.turn === you" class="flex flex-wrap justify-center gap-1 px-1 pb-1.5">
                <Button v-for="amount in raises" :key="amount" type="button" size="sm" class="font-black" :data-bid="amount" @click="act({ type: 'bid', amount })">{{ t('games.estate.bid', { amount: cash(amount) }) }}</Button>
                <Button type="button" size="sm" variant="outline" data-drop-out @click="act({ type: 'pass' })">{{ t('games.estate.dropOut') }}</Button>
              </div>
            </div>
            <p v-if="bank" class="m-0 text-[0.65rem] font-bold opacity-70" data-bank><GameIcon name="bank" /> {{ t('games.estate.supply', bank) }}</p>
            <p v-if="view.options.jackpot && view.pot" class="m-0 text-xs font-bold">⛲ {{ t('games.estate.pot', { amount: cash(view.pot) }) }}</p>
            <div v-if="myTurn && !view.trade && !auction" class="flex flex-wrap justify-center gap-1.5">
              <template v-if="view.step === 'buy'">
                <Button type="button" class="font-black" :disabled="view.cash[you]! < SQUARES[square]!.price!" data-buy @click="act({ type: 'buy' })">🔑 {{ t('games.estate.buy', { amount: cash(SQUARES[square]!.price!) }) }}</Button>
                <Button type="button" variant="outline" data-decline @click="act({ type: 'decline' })">{{ t('games.estate.decline') }}</Button>
              </template>
              <template v-else-if="view.step === 'roll'">
                <Button type="button" class="font-black" data-roll @click="act({ type: 'roll' })"><GameIcon name="dice" /> {{ t('games.ludo.rollButton') }}</Button>
                <template v-if="view.locked[you]! >= 0">
                  <Button type="button" variant="outline" :disabled="view.cash[you]! < FINE" data-pay @click="act({ type: 'pay' })">{{ t('games.estate.payFine', { amount: FINE }) }}</Button>
                  <Button v-if="view.freeCards[you]" type="button" variant="outline" data-use-card @click="act({ type: 'useCard' })"><GameIcon name="ticket" /> {{ t('games.estate.useCard') }}</Button>
                </template>
              </template>
              <Button v-else type="button" class="font-black" data-end-turn @click="act({ type: 'end' })">✓ {{ t('games.estate.endTurn') }}</Button>
              <Button v-if="view.step !== 'buy' && partners.length" type="button" variant="outline" data-trade @click="openTrade">🤝 {{ t('games.estate.trade') }}</Button>
            </div>
            <Button v-if="offered && offered.from === you" type="button" size="sm" variant="outline" data-withdraw @click="act({ type: 'withdraw' })">{{ t('games.estate.withdraw') }}</Button>
            <p v-if="seated && !view.trade" class="m-0 text-[0.65rem] opacity-60">{{ t('games.estate.tapHint') }}</p>
          </template>
        </div>
      </div>
    </div>

    <!-- A trade offered to this player. -->
    <div v-if="offered && offered.to === you" class="fixed inset-0 z-40 grid place-items-center bg-black/50 p-4" data-trade-offer>
      <section class="grid w-full max-w-sm gap-2 border-2 border-foreground bg-card p-3 shadow-[4px_4px_0_var(--hard-shadow)]" role="alertdialog" aria-modal="true">
        <strong class="font-black">🤝 {{ t('games.estate.offerFrom', { name: match.seats[offered.from]?.name }) }}</strong>
        <div class="grid grid-cols-2 gap-2 text-sm">
          <div><span class="text-xs font-black uppercase">{{ t('games.estate.youGet') }}</span>
            <p v-for="n in offered.give" :key="n" class="m-0 flex items-center gap-1"><span class="size-2.5 shrink-0" :style="{ background: SQUARES[n]!.group !== undefined ? GROUP_COLORS[SQUARES[n]!.group!] : '#999' }" />{{ nameOf(n) }}</p>
            <p v-if="offered.giveCash" class="m-0 font-bold">+{{ cash(offered.giveCash) }}</p>
          </div>
          <div><span class="text-xs font-black uppercase">{{ t('games.estate.youGive') }}</span>
            <p v-for="n in offered.take" :key="n" class="m-0 flex items-center gap-1"><span class="size-2.5 shrink-0" :style="{ background: SQUARES[n]!.group !== undefined ? GROUP_COLORS[SQUARES[n]!.group!] : '#999' }" />{{ nameOf(n) }}</p>
            <p v-if="offered.takeCash" class="m-0 font-bold">−{{ cash(offered.takeCash) }}</p>
          </div>
        </div>
        <div class="flex justify-end gap-2">
          <Button type="button" variant="outline" data-refuse @click="act({ type: 'refuse' })">{{ t('games.estate.refuse') }}</Button>
          <Button type="button" class="font-black" data-accept @click="act({ type: 'accept' })">✓ {{ t('games.estate.accept') }}</Button>
        </div>
      </section>
    </div>

    <!-- A trade put together. -->
    <div v-if="trading" class="fixed inset-0 z-40 grid place-items-center overflow-y-auto bg-black/50 p-4" data-trade-dialog>
      <section class="grid w-full max-w-md gap-2 border-2 border-foreground bg-card p-3 shadow-[4px_4px_0_var(--hard-shadow)]" role="dialog" aria-modal="true" :aria-label="t('games.estate.trade')">
        <strong class="font-black">🤝 {{ t('games.estate.trade') }}</strong>
        <div class="flex flex-wrap gap-1">
          <Button v-for="seat in partners" :key="seat" type="button" size="sm" :variant="draft.to === seat ? 'default' : 'outline'" :data-partner="seat" @click="draft = { ...draft, to: seat }">{{ match.seats[seat]?.name }}</Button>
        </div>
        <div class="grid grid-cols-2 gap-2 text-xs">
          <div v-for="side in (['give', 'take'] as const)" :key="side" class="grid content-start gap-1">
            <span class="font-black uppercase">{{ side === 'give' ? t('games.estate.youGive') : t('games.estate.youGet') }}</span>
            <button v-for="n in tradable(side === 'give' ? you : draft.to)" :key="n" type="button" class="flex items-center gap-1 border px-1 py-0.5 text-left" :class="draft[side].includes(n) ? 'border-foreground bg-primary text-primary-foreground' : 'border-border'" :data-trade-square="n" @click="toggle(side, n)">
              <span class="size-2.5 shrink-0" :style="{ background: SQUARES[n]!.group !== undefined ? GROUP_COLORS[SQUARES[n]!.group!] : '#999' }" />{{ nameOf(n) }}
            </button>
            <span class="mt-1 flex items-center gap-1 font-bold">
              <Button type="button" size="sm" variant="outline" @click="nudge(side === 'give' ? 'giveCash' : 'takeCash', -50)">−</Button>
              <span class="min-w-10 text-center tabular-nums">{{ cash(side === 'give' ? draft.giveCash : draft.takeCash) }}</span>
              <Button type="button" size="sm" variant="outline" @click="nudge(side === 'give' ? 'giveCash' : 'takeCash', 50)">+</Button>
            </span>
          </div>
        </div>
        <div class="flex justify-end gap-2">
          <Button type="button" variant="outline" @click="trading = false">{{ t('games.cards.cancel') }}</Button>
          <Button type="button" class="font-black" :disabled="draft.to < 0 || (!draft.give.length && !draft.take.length)" data-send-trade @click="sendTrade">{{ t('games.estate.offer') }}</Button>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.estate-board { grid-template-columns: 1.35fr repeat(9, 1fr) 1.35fr; grid-template-rows: 1.35fr repeat(9, 1fr) 1.35fr; background: #cfe6c8; border: 2px solid #1d140a; box-shadow: 4px 4px 0 var(--hard-shadow); container-type: inline-size; }
.square { font-size: clamp(0.3rem, 1.25cqi, 0.62rem); box-shadow: inset 0 calc(-1.1cqi) 0 var(--owner); }
.square.mortgaged { background: repeating-linear-gradient(45deg, #f6f1de, #f6f1de 3px, #d8d0b4 3px, #d8d0b4 6px); opacity: 0.8; }
.square.picked { outline: 3px solid var(--primary); outline-offset: -2px; z-index: 5; }
.square .band { height: 22%; border-bottom: 1px solid #0006; }
.square .icon { font-size: clamp(0.6rem, 2.6cqi, 1.2rem); margin-top: 6%; }
.square.corner .icon { font-size: clamp(0.8rem, 3.6cqi, 1.6rem); }
.square .price { font-size: 0.85em; opacity: 0.8; padding-bottom: 6%; }
.house { width: 0.9cqi; height: 0.9cqi; min-width: 3px; min-height: 3px; background: #1fa34a; border: 1px solid #0b3d1a; }
.tower { width: 2.2cqi; height: 1.2cqi; min-width: 7px; min-height: 4px; background: #c0161d; border: 1px solid #4a0508; }
.token { width: 3.2cqi; height: 3.2cqi; min-width: 9px; min-height: 9px; box-shadow: 1px 1px 0 #0008; transition: translate 0.2s; }
.middle { font-size: 0.85rem; }
.drawn { background: #fff4c2; box-shadow: 3px 3px 0 var(--hard-shadow); animation: drawn 0.35s cubic-bezier(0.2, 0.8, 0.3, 1.3); }
.drawn.mailbox { background: #d7ecff; }
@keyframes drawn { from { transform: scale(0.6) rotate(-6deg); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .drawn { animation: none; } }
</style>
