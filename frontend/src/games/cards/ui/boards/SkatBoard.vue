<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import PlayingCard from '../PlayingCard.vue'
import SeatStrip from '../SeatStrip.vue'
import { SUIT_SIGNS, type Card } from '../../engine/card-engine'
import { baseValue, BIDS, sortForGame, validDeclaration, type Declaration, type GameType, type HandResult, type SkatState } from '../../games/skat'
import type { MatchView } from '../../protocol'
import { act } from '../../session'

/** Skat: bid, take up the skat or play hand, name the game, then the tricks. */
type View = {
  phase: SkatState['phase']; hands: Card[][]; counts: number[]; skatCount: number; put: Card[]; dealer: number; forehand: number
  bidding: SkatState['bidding']; declarer: number; bid: number; declaration?: Declaration; trick: { seat: number; card: Card }[]; trickWinner: number
  current: number; legal: number[]; tricksWon: number[]; scores: number[]; deal: number; deals: number; result?: HandResult
}
const props = defineProps<{ match: MatchView }>()
const { t } = useI18n()
const view = computed(() => props.match.view as View)
const you = computed(() => props.match.you)
const named = computed(() => (view.value.phase === 'play' || view.value.phase === 'trickDone' || view.value.phase === 'handOver' || view.value.phase === 'over' ? view.value.declaration : undefined))
const hand = computed(() => sortForGame(you.value >= 0 ? view.value.hands[you.value] ?? [] : [], named.value?.game ?? choice.value.game))
const iDeclare = computed(() => view.value.declarer === you.value && you.value >= 0)
const b = computed(() => view.value.bidding)
const myBidTurn = computed(() => view.value.phase === 'bid' && (b.value.turn === 'asker' ? b.value.asker : b.value.listener) === you.value)
const myTurn = computed(() => view.value.phase === 'play' && view.value.current === you.value)

/** The bid to make: the next one up to begin with, raised by + . */
const bidAt = ref(0)
watch(() => [b.value.value, myBidTurn.value], () => { bidAt.value = BIDS.findIndex((value) => value > b.value.value) })
const bidValue = computed(() => BIDS[Math.max(0, bidAt.value)]!)

const selected = ref<number[]>([])
watch(() => view.value.phase, () => { selected.value = [] })
const choice = ref<Declaration>({ game: 'grand', hand: false })
watch(() => view.value.phase, (phase) => { if (phase === 'declare') choice.value = { game: choice.value.game, hand: view.value.declaration?.hand === true } })
const announcing = computed(() => choice.value.hand && choice.value.game !== 'null')
function toggle(key: 'schneider' | 'schwarz' | 'ouvert') {
  const next = { ...choice.value, [key]: !choice.value[key] }
  // Each announcement needs the one before it; taking one back takes those after it too.
  if (key === 'schwarz' && next.schwarz) next.schneider = true
  if (key === 'ouvert' && next.ouvert && next.game !== 'null') next.schneider = next.schwarz = true
  if (key === 'schneider' && !next.schneider) next.schwarz = next.ouvert = false
  if (key === 'schwarz' && !next.schwarz) next.ouvert = false
  choice.value = next
}
function chooseGame(game: GameType) {
  choice.value = game === 'null' ? { game, hand: choice.value.hand, ouvert: choice.value.ouvert } : { ...choice.value, game, ouvert: choice.value.ouvert && choice.value.hand }
}
/** What the game named is worth with the cards known (in a hand game the skat may add a matador), against the bid. */
const preview = computed(() => baseValue([...(view.value.hands[you.value] ?? []), ...(choice.value.hand ? [] : view.value.put)], choice.value))

function tap(card: Card) {
  if (view.value.phase === 'discard' && iDeclare.value) {
    if (selected.value.includes(card.id)) selected.value = selected.value.filter((id) => id !== card.id)
    else if (selected.value.length < 2) selected.value = [...selected.value, card.id]
  } else if (myTurn.value && view.value.legal.includes(card.id)) act({ type: 'play', card: card.id })
}
const GAMES: GameType[] = ['D', 'H', 'S', 'C', 'grand', 'null']
const gameSign = (game: GameType) => (game === 'grand' ? '♛' : game === 'null' ? '∅' : SUIT_SIGNS[game])
const gameName = (declaration: Declaration) => {
  const extras = [declaration.hand ? t('games.cards.skat.hand') : '', declaration.schneider ? t('games.cards.skat.schneider') : '', declaration.schwarz ? t('games.cards.skat.schwarz') : '', declaration.ouvert ? t('games.cards.skat.ouvert') : ''].filter(Boolean)
  return [t(`games.cards.skat.games.${declaration.game}`), ...extras].join(' ')
}
const role = (seat: number) => (seat === view.value.declarer && view.value.phase !== 'bid' ? t('games.cards.skat.declarer') : seat === view.value.forehand ? t('games.cards.skat.forehand') : '')
const status = computed(() => {
  const v = view.value
  if (v.phase === 'bid') {
    const name = (seat: number) => props.match.seats[seat]?.name ?? ''
    if (b.value.turn === 'last') return t('games.cards.skat.askLast', { name: name(b.value.listener) })
    return b.value.turn === 'asker' ? t('games.cards.skat.bidding', { asker: name(b.value.asker), listener: name(b.value.listener) }) + (b.value.value ? ` (${b.value.value})` : '') : t('games.cards.skat.answering', { listener: name(b.value.listener), value: b.value.value })
  }
  if (v.phase === 'skat' || v.phase === 'discard' || v.phase === 'declare') return iDeclare.value ? t(`games.cards.skat.your.${v.phase}`) : t('games.cards.skat.declarerThinks', { name: props.match.seats[v.declarer]?.name })
  if (myTurn.value) return t('games.cards.yourTurn')
  if (v.phase === 'play') return t('games.cards.turnOf', { name: props.match.seats[v.current]?.name })
  return ''
})
</script>

<template>
  <div class="flex flex-col gap-2" data-skat>
    <div class="board-side">
      <div class="flex flex-wrap justify-between gap-x-3 text-xs font-bold text-muted-foreground">
        <span>{{ t('games.cards.skat.dealNo', { deal: Math.min(view.deal, view.deals), deals: view.deals }) }}</span>
        <span v-if="named" class="text-foreground" data-game-named>{{ gameSign(named.game) }} {{ gameName(named) }} · {{ t('games.cards.skat.bidOf', { value: view.bid }) }}</span>
      </div>
      <SeatStrip :seats="match.seats" :you="you" :current="view.phase === 'bid' ? (b.turn === 'asker' ? b.asker : b.listener) : view.phase === 'play' ? view.current : ['skat', 'discard', 'declare'].includes(view.phase) ? view.declarer : undefined" :dealer="view.dealer" :autopilot="match.autopilot">
        <template #detail="{ seat }">
          <span class="font-bold">{{ t('games.cards.points', { count: view.scores[seat] }) }}</span>
          <span class="text-[0.65rem]">{{ role(seat) }}<template v-if="view.phase === 'play' || view.phase === 'trickDone'"> · {{ t('games.cards.skat.tricks', { count: view.tricksWon[seat] }) }}</template></span>
        </template>
      </SeatStrip>
      <!-- The felt: the skat while bidding, the trick while playing, the reckoning after the hand. -->
      <button type="button" class="felt grid min-h-32 flex-1 items-center gap-1 border-2 border-foreground/40 p-3 text-xs font-bold text-white" :class="view.phase === 'handOver' || view.phase === 'over' ? 'grid-cols-1' : 'grid-cols-3'" :disabled="view.phase !== 'trickDone' && view.phase !== 'handOver'" data-trick @click="act({ type: 'continue' })">
        <template v-if="view.result && (view.phase === 'handOver' || view.phase === 'over')">
          <span class="grid justify-items-center gap-1 text-sm" data-hand-result>
            <span class="text-base font-black" :class="view.result.won ? 'text-primary' : 'text-[#ff9e9e]'">{{ t(view.result.won ? 'games.cards.skat.won' : 'games.cards.skat.lost', { name: match.seats[view.result.declarer]?.name, game: gameName(view.result.declaration) }) }}</span>
            <span v-if="view.result.declaration.game !== 'null'">{{ t('games.cards.skat.cardPoints', { points: view.result.points }) }}<template v-if="view.result.schneider"> · {{ t('games.cards.skat.schneider') }}</template><template v-if="view.result.schwarz"> · {{ t('games.cards.skat.schwarz') }}</template></span>
            <span v-if="view.result.declaration.game !== 'null'">{{ t(view.result.matadors > 0 ? 'games.cards.skat.with' : 'games.cards.skat.without', { count: Math.abs(view.result.matadors) }) }}</span>
            <span v-if="view.result.overbid" class="text-[#ff9e9e]">{{ t('games.cards.skat.overbid', { bid: view.result.bid }) }}</span>
            <span class="text-lg font-black">{{ view.result.score > 0 ? '+' : '' }}{{ view.result.score }}</span>
            <span class="flex items-center gap-1">{{ t('games.cards.skat.skatWas') }} <PlayingCard v-for="card in view.result.skat" :key="card.id" :card="card" small /></span>
          </span>
        </template>
        <template v-else-if="view.phase === 'bid' || view.phase === 'skat'">
          <span />
          <span class="grid justify-items-center gap-1">
            <span class="flex gap-1"><PlayingCard v-for="n in view.skatCount" :key="n" :card="{ id: -1, suit: null, rank: null, faceUp: false }" small /></span>
            <span>{{ t('games.cards.skat.skat') }}</span>
          </span>
          <span />
        </template>
        <template v-else>
          <span v-for="(seat, index) in match.seats" :key="seat.id" class="grid justify-items-center gap-1" :class="view.trickWinner === index ? 'scale-105' : ''">
            <PlayingCard v-if="view.trick.find((play) => play.seat === index)" :card="view.trick.find((play) => play.seat === index)!.card" :selected="view.trickWinner === index" />
            <span class="truncate">{{ seat.name }}</span>
          </span>
        </template>
      </button>
    </div>
    <div class="board-side">
      <p class="m-0 text-center text-sm font-black" role="status">{{ status }}</p>

      <section v-if="myBidTurn" class="flex flex-wrap justify-center gap-2" data-bid-controls>
        <template v-if="b.turn === 'asker'">
          <Button type="button" class="font-black" data-bid @click="act({ type: 'bid', value: bidValue })">{{ t('games.cards.skat.bid', { value: bidValue }) }}</Button>
          <Button type="button" variant="outline" class="font-black" :disabled="bidAt >= BIDS.length - 1" :aria-label="t('games.cards.skat.higher')" data-bid-up @click="bidAt++">+</Button>
        </template>
        <Button v-else-if="b.turn === 'listener'" type="button" class="font-black" data-hold @click="act({ type: 'hold' })">{{ t('games.cards.skat.hold', { value: b.value }) }}</Button>
        <Button v-else type="button" class="font-black" data-hold @click="act({ type: 'hold' })">{{ t('games.cards.skat.play18') }}</Button>
        <Button type="button" variant="outline" class="font-black" data-pass @click="act({ type: 'pass' })">{{ t('games.cards.pass') }}</Button>
      </section>

      <section v-if="view.phase === 'skat' && iDeclare" class="grid grid-cols-2 gap-2" data-skat-choice>
        <Button type="button" class="font-black" data-pickup @click="act({ type: 'pickup' })">{{ t('games.cards.skat.pickup') }}</Button>
        <Button type="button" variant="outline" class="font-black" data-play-hand @click="act({ type: 'hand' })">{{ t('games.cards.skat.playHand') }}</Button>
      </section>

      <Button v-if="view.phase === 'discard' && iDeclare" type="button" class="font-black" :disabled="selected.length !== 2" data-discard @click="act({ type: 'discard', cards: selected }); selected = []">{{ t('games.cards.skat.putAway', { count: 2 - selected.length }) }}</Button>

      <section v-if="view.phase === 'declare' && iDeclare" class="grid gap-2" data-declare>
        <div class="grid grid-cols-6 gap-1">
          <button v-for="game in GAMES" :key="game" type="button" class="grid h-12 place-items-center border-2 text-xl font-black" :class="[choice.game === game ? 'border-foreground bg-primary text-primary-foreground shadow-[2px_2px_0_var(--hard-shadow)]' : 'border-foreground/40 bg-card', game === 'H' || game === 'D' ? 'text-[#d7263d]' : '']" :aria-pressed="choice.game === game" :aria-label="t(`games.cards.skat.games.${game}`)" :data-game="game" @click="chooseGame(game)">{{ gameSign(game) }}</button>
        </div>
        <div class="flex flex-wrap justify-center gap-1 text-xs">
          <button v-for="key in (['schneider', 'schwarz', 'ouvert'] as const)" v-show="announcing || (key === 'ouvert' && choice.game === 'null')" :key="key" type="button" class="h-8 border-2 px-2 font-bold" :class="choice[key] ? 'border-foreground bg-primary text-primary-foreground' : 'border-foreground/40'" :aria-pressed="!!choice[key]" :data-announce="key" @click="toggle(key)">{{ t(`games.cards.skat.${key}`) }}</button>
        </div>
        <p class="m-0 text-center text-xs" :class="preview < view.bid ? 'font-black text-destructive' : 'text-muted-foreground'">{{ t('games.cards.skat.worth', { name: gameName(choice), value: preview, bid: view.bid }) }}</p>
        <Button type="button" class="font-black" :disabled="!validDeclaration(choice)" data-declare-game @click="act({ type: 'declare', declaration: choice })">{{ t('games.cards.skat.play') }}</Button>
      </section>

      <Button v-if="view.phase === 'handOver'" type="button" size="sm" class="justify-self-center font-black" data-next @click="act({ type: 'continue' })">{{ t('games.cards.nextHand') }}</Button>

      <section class="fan pt-3" :style="{ '--fan-n': hand.length }" data-my-hand>
        <button v-for="card in hand" :key="card.id" type="button" class="p-0" :disabled="!(view.phase === 'discard' && iDeclare) && !(myTurn && view.legal.includes(card.id))" @click="tap(card)">
          <PlayingCard :card="card" :selected="selected.includes(card.id)" :playable="myTurn && view.legal.includes(card.id)" :dim="myTurn && !view.legal.includes(card.id)" />
        </button>
      </section>
    </div>
  </div>
</template>

<style scoped>
.felt { background: #1f6f43; }
</style>
