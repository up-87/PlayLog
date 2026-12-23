<script setup lang="ts">
import GameIcon from '../../../GameIcon.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import BankBar from '../BankBar.vue'
import { hallChance } from '../../games/bingo-cards'
import { MAX_CARDS, type BingoView, type Pack } from '../../games/bingo'
import { act } from '../../session'
import { canSwitchMode, switchMode } from './mode'

/** Before the first ball: the packages to buy, the cards bought, what a bingo wins and the odds of the jackpot. */
const props = defineProps<{ view: BingoView; you: number; secondsLeft?: number }>()
const { t } = useI18n()
const PACKS: { pack: Pack; cards: number; rows: number }[] = [
  { pack: 'small', cards: 1, rows: 3 },
  { pack: 'big', cards: 1, rows: 6 },
  { pack: 'deal', cards: 3, rows: 18 },
]
const stack = computed(() => props.view.bank.stacks[props.you] ?? 0)
const count = computed(() => props.view.cards.length)
const out = computed(() => props.view.bank.out[props.you] === true || props.view.bank.busted[props.you] === true)
const canBuy = (pack: Pack, cards: number) => !props.view.ready && !out.value && count.value + cards <= MAX_CARDS && stack.value >= props.view.prices[pack]
const myRows = computed(() => props.view.cards.reduce((sum, card) => sum + card.tickets.length, 0))
const percent = (chance: number) => (chance >= 0.001 ? `${(chance * 100).toFixed(chance >= 0.1 ? 0 : 1)}%` : '<0.1%')
</script>

<template>
  <div class="mx-auto grid w-full max-w-lg content-start gap-3 overflow-y-auto py-1" data-bingo-shop>
    <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-2 border-foreground bg-card p-2 text-sm shadow-[3px_3px_0_var(--hard-shadow)]" data-prizes>
      <span><GameIcon name="trophy" /> {{ t('games.bingo.shop.prize', { amount: view.prizes.prize.toLocaleString() }) }}</span>
      <span v-if="view.limit > 0" class="font-black"><GameIcon name="coin" /> {{ t('games.bingo.shop.jackpot', { amount: view.prizes.jackpot.toLocaleString(), limit: view.limit }) }}</span>
      <span class="text-muted-foreground"><GameIcon name="people" /> {{ t('games.bingo.shop.players', { count: view.players }) }}</span>
    </div>

    <BankBar v-if="you >= 0" :bank="view.bank" :you="you" />

    <div class="grid grid-cols-3 gap-2" role="group" :aria-label="t('games.bingo.shop.title')">
      <button
        v-for="item in PACKS"
        :key="item.pack"
        type="button"
        class="relative grid content-start justify-items-center gap-1 border-2 border-foreground bg-card p-2 text-center shadow-[3px_3px_0_var(--hard-shadow)] enabled:hover:bg-muted enabled:active:translate-x-0.5 enabled:active:translate-y-0.5 enabled:active:shadow-none disabled:opacity-40"
        :disabled="!canBuy(item.pack, item.cards)"
        :data-buy="item.pack"
        @click="act({ type: 'buy', pack: item.pack })"
      >
        <span v-if="item.pack === 'deal'" class="absolute -top-2 -right-2 rotate-6 border-2 border-foreground bg-primary px-1 text-[0.65rem] font-black text-primary-foreground">{{ t('games.bingo.shop.dealBadge') }}</span>
        <!-- The cards as little sheets: a row is a stripe. -->
        <span class="flex h-12 items-end gap-0.5" aria-hidden="true">
          <span v-for="c in item.cards" :key="c" class="grid w-6 gap-px border border-foreground bg-background p-px" :class="item.pack === 'small' ? 'h-6' : 'h-11'">
            <span v-for="r in item.pack === 'small' ? 3 : 6" :key="r" class="bg-foreground/25" />
          </span>
        </span>
        <strong class="text-sm leading-tight">{{ t(`games.bingo.shop.${item.pack}`) }}</strong>
        <span class="text-xs text-muted-foreground">{{ t('games.bingo.shop.rows', { count: item.rows }) }}</span>
        <span class="font-black tabular-nums"><GameIcon name="coin" /> {{ view.prices[item.pack] }}</span>
      </button>
    </div>

    <div class="flex flex-wrap items-center gap-2 text-sm">
      <span class="font-bold" data-my-cards><GameIcon name="ticket" /> {{ t('games.bingo.shop.yourCards', { count, max: MAX_CARDS }) }}</span>
      <span v-if="count" class="text-muted-foreground">({{ t('games.bingo.shop.rows', { count: myRows }) }})</span>
      <Button v-if="view.packs.length && !view.ready" type="button" size="sm" variant="outline" class="ml-auto" data-undo-buy @click="act({ type: 'undo' })">↶ {{ t('games.bingo.shop.undo') }}</Button>
    </div>

    <p v-if="view.odds" class="m-0 border-l-4 border-primary pl-2 text-xs text-muted-foreground" data-shop-odds>
      <template v-if="view.limit > 0">{{ t('games.bingo.odds.hallJackpot', { limit: view.limit, chance: percent(hallChance(view.tickets, view.limit)) }) }}<br /></template>
      <template v-if="myRows && view.limit > 0">{{ t('games.bingo.odds.yourJackpot', { chance: percent(hallChance(myRows, view.limit)) }) }}<br /></template>
      {{ t('games.bingo.odds.rowsInHall', { count: view.tickets }) }}
    </p>

    <Button v-if="!view.ready" type="button" class="h-12 text-lg font-black" data-bingo-ready @click="act({ type: 'ready' })">
      {{ count ? t('games.bingo.shop.ready') : t('games.bingo.shop.watch') }}
    </Button>
    <button v-if="canSwitchMode() && !view.packs.length" type="button" class="justify-self-center text-sm font-bold underline decoration-dotted hover:text-primary" data-to-calculator @click="switchMode('calculator')">🧮 {{ t('games.bingo.calc.toCalculator') }}</button>
    <p v-if="view.ready" class="m-0 text-center text-sm font-bold" role="status" data-bingo-waiting><GameIcon name="hourglass" /> {{ t('games.bingo.shop.waiting') }}</p>
    <p v-if="secondsLeft !== undefined" class="m-0 text-center text-xs text-muted-foreground tabular-nums">{{ t('games.bingo.shop.closesIn', { seconds: secondsLeft }) }}</p>
  </div>
</template>
