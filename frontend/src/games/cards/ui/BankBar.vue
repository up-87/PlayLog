<script setup lang="ts">
import GameIcon from '../../GameIcon.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { act } from '../session'

/** A gambling player's tokens, and the overlays when they run out: buy back in or leave, or out of the game. */
type BankView = { stacks: number[]; rebuys: number[]; busted: boolean[]; out: boolean[]; canRebuy: boolean; start: number; policy: string | number }
const props = defineProps<{ bank: BankView; you: number; canLeave?: boolean }>()
const { t } = useI18n()
const stack = computed(() => (props.you >= 0 ? props.bank.stacks[props.you] ?? 0 : 0))
const busted = computed(() => props.you >= 0 && props.bank.busted[props.you])
const out = computed(() => props.you >= 0 && props.bank.out[props.you])
const rebuysLeft = computed(() => (props.bank.policy === 'unlimited' ? '∞' : typeof props.bank.policy === 'number' ? String(props.bank.policy - (props.bank.rebuys[props.you] ?? 0)) : '0'))
</script>

<template>
  <div v-if="you >= 0" class="grid gap-2" data-bank>
    <div class="flex flex-wrap items-center gap-2 text-sm">
      <span class="border-2 border-foreground bg-primary px-2 py-0.5 font-black text-primary-foreground" data-my-stack><GameIcon name="coin" /> {{ stack.toLocaleString() }}</span>
      <span v-if="bank.rebuys[you]" class="text-muted-foreground">{{ t('games.cards.rebuysCount', { count: bank.rebuys[you] }) }}</span>
      <Button v-if="canLeave && !out" type="button" size="sm" variant="outline" class="ml-auto" data-leave-table @click="act({ type: 'leave' })">{{ t('games.cards.tokens.cashOut') }}</Button>
    </div>
    <div v-if="busted" class="grid gap-2 border-2 border-destructive bg-card p-3 shadow-[4px_4px_0_var(--hard-shadow)]" role="alertdialog" data-busted>
      <strong class="text-lg"><GameIcon name="coin" /> {{ t('games.cards.tokens.busted') }}</strong>
      <p class="m-0 text-sm">{{ t('games.cards.tokens.rebuyLeft', { count: rebuysLeft }) }}</p>
      <div class="flex gap-2">
        <Button type="button" class="flex-1 font-black" data-rebuy @click="act({ type: 'rebuy' })">{{ t('games.cards.tokens.rebuy', { amount: bank.start.toLocaleString() }) }}</Button>
        <Button type="button" variant="outline" class="flex-1" @click="act({ type: 'leave' })">{{ t('games.cards.tokens.giveUp') }}</Button>
      </div>
    </div>
    <div v-else-if="out" class="border-2 border-foreground/60 bg-muted p-3 text-center font-black" data-eliminated>
      {{ stack > 0 ? t('games.cards.tokens.cashedOut', { amount: stack.toLocaleString() }) : t('games.cards.tokens.eliminated') }}
    </div>
  </div>
</template>
