<script setup lang="ts">
import GameIcon from '../../GameIcon.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { BOT_SPEEDS } from '../engine/ai-bots'
import { REBUY_POLICIES, START_TOKENS } from '../engine/token-manager'
import { checkedOptions, irrelevantOf, type Options } from '../engine/types'
import { CARD_GAMES } from '../games'
import type { LobbySettings } from '../protocol'
import { host } from '../session'
import RuleSets from './RuleSets.vue'

/** The chosen game's rules and settings, the token settings of a gambling game, and the bots' level and pace; only the host changes them. */
/** [bots]: false where the bots have their own settings (solo, from the top bar). */
const props = withDefaults(defineProps<{ settings: LobbySettings; editable: boolean; bots?: boolean }>(), { bots: true })
const { t, te } = useI18n()
const game = computed(() => CARD_GAMES[props.settings.game!])
const options = computed(() => checkedOptions(game.value.options, props.settings.options[game.value.id]))
/** What the chosen rules make meaningless is left out. */
const irrelevant = computed(() => irrelevantOf(game.value, options.value))
const specs = computed(() => game.value.options.filter(spec => !irrelevant.value.options?.includes(spec.key)))

function label(key: string, value: string | number | boolean) {
  const specific = `games.cards.options.${game.value.id}.${key}Values.${String(value)}`
  if (te(specific)) return t(specific)
  if (typeof value === 'boolean') return t(value ? 'games.cards.on' : 'games.cards.off')
  return String(value)
}

function setOption(key: string, value: string | number | boolean) {
  host()?.configure({ options: { [game.value.id]: { ...options.value, [key]: value } } })
}
/** A whole set of rules at once: from a code or one kept on the device. */
function setOptions(next: Options) {
  host()?.configure({ options: { [game.value.id]: checkedOptions(game.value.options, next) } })
}

const tokens = computed(() => props.settings.tokens)
const customStart = (event: Event) => {
  const value = Number((event.target as HTMLInputElement).value)
  if (value >= 10) host()?.configure({ tokens: { ...tokens.value, start: Math.round(value) } })
}
</script>

<template>
  <section class="grid gap-3 border-2 border-foreground/30 bg-card p-3" data-rules>
    <strong class="text-base"><GameIcon name="gear" /> {{ t('games.cards.rulesTitle', { game: t(`games.${game.id}.name`) }) }}</strong>
    <p class="m-0 text-sm text-muted-foreground">{{ t(`games.${game.id}.description`) }}</p>
    <div v-for="spec in specs" :key="spec.key" class="grid gap-1" :data-option="spec.key">
      <span class="text-sm font-bold">{{ t(`games.cards.options.${game.id}.${spec.key}`) }}</span>
      <div class="flex flex-wrap border border-border" role="group">
        <button
          v-for="value in spec.values"
          :key="String(value)"
          type="button"
          class="min-h-8 min-w-10 flex-[1_0_auto] px-2 py-1 text-sm leading-tight font-bold disabled:cursor-default"
          :class="value === options[spec.key] ? 'bg-primary text-primary-foreground' : 'bg-card hover:enabled:bg-muted'"
          :aria-pressed="value === options[spec.key]"
          :disabled="!editable"
          :data-value="String(value)"
          @click="setOption(spec.key, value)"
        >{{ label(spec.key, value) }}</button>
      </div>
    </div>

    <RuleSets v-if="game.options.length" :game="game.id" :options="options" :editable="editable" @apply="setOptions" />
    <template v-if="game.gambling && !irrelevant.tokens">
      <strong class="mt-1 text-base"><GameIcon name="coin" /> {{ t('games.cards.tokens.title') }}</strong>
      <div class="grid gap-1" data-option="start">
        <span class="text-sm font-bold">{{ t('games.cards.tokens.start') }}</span>
        <div class="flex flex-wrap items-center gap-1">
          <div class="flex flex-1 flex-wrap border border-border" role="group">
            <button
              v-for="value in START_TOKENS"
              :key="value"
              type="button"
              class="min-h-8 flex-[1_0_auto] px-2 py-1 text-sm leading-tight font-bold"
              :class="value === tokens.start ? 'bg-primary text-primary-foreground' : 'bg-card hover:enabled:bg-muted'"
              :disabled="!editable"
              @click="host()?.configure({ tokens: { ...tokens, start: value } })"
            >{{ value.toLocaleString() }}</button>
          </div>
          <input type="number" min="10" step="10" class="h-8 w-24 border border-input bg-background px-2 text-sm" :value="tokens.start" :disabled="!editable" :aria-label="t('games.cards.tokens.custom')" @change="customStart" />
        </div>
      </div>
      <div class="grid gap-1" data-option="carryOver">
        <span class="text-sm font-bold">{{ t('games.cards.tokens.bankroll') }}</span>
        <div class="flex flex-wrap border border-border" role="group">
          <button v-for="value in [false, true]" :key="String(value)" type="button" class="min-h-8 flex-[1_0_auto] px-2 py-1 text-sm leading-tight font-bold" :class="value === tokens.carryOver ? 'bg-primary text-primary-foreground' : 'bg-card hover:enabled:bg-muted'" :disabled="!editable" @click="host()?.configure({ tokens: { ...tokens, carryOver: value } })">
            {{ t(value ? 'games.cards.tokens.carryOver' : 'games.cards.tokens.reset') }}
          </button>
        </div>
      </div>
      <div class="grid gap-1" data-option="rebuys">
        <span class="text-sm font-bold">{{ t('games.cards.tokens.rebuys') }}</span>
        <div class="flex flex-wrap border border-border" role="group">
          <button v-for="value in REBUY_POLICIES" :key="String(value)" type="button" class="min-h-8 flex-[1_0_auto] px-2 py-1 text-sm leading-tight font-bold" :class="value === tokens.rebuys ? 'bg-primary text-primary-foreground' : 'bg-card hover:enabled:bg-muted'" :disabled="!editable" @click="host()?.configure({ tokens: { ...tokens, rebuys: value } })">
            {{ typeof value === 'number' ? t('games.cards.tokens.rebuyCount', { count: value }, value) : t(`games.cards.tokens.${value}`) }}
          </button>
        </div>
      </div>
    </template>

    <template v-if="bots && !irrelevant.bots">
    <strong class="mt-1 text-base"><GameIcon name="bot" /> {{ t('games.cards.botsTitle') }}</strong>
    <div class="grid gap-1" data-option="botLevel">
      <span class="text-sm font-bold">{{ t('games.cards.botLevel') }}</span>
      <div class="flex border border-border" role="group">
        <button v-for="value in (['easy', 'medium', 'hard'] as const)" :key="value" type="button" class="min-h-8 flex-[1_0_auto] px-2 py-1 text-sm leading-tight font-bold" :class="value === settings.botLevel ? 'bg-primary text-primary-foreground' : 'bg-card hover:enabled:bg-muted'" :disabled="!editable" @click="host()?.configure({ botLevel: value })">{{ t(`games.levels.${value}`) }}</button>
      </div>
    </div>
    <div class="grid gap-1" data-option="botSpeed">
      <span class="text-sm font-bold">{{ t('games.cards.botSpeed') }}</span>
      <div class="flex border border-border" role="group">
        <button v-for="value in BOT_SPEEDS" :key="value" type="button" class="min-h-8 flex-[1_0_auto] px-2 py-1 text-sm leading-tight font-bold" :class="value === settings.botSpeed ? 'bg-primary text-primary-foreground' : 'bg-card hover:enabled:bg-muted'" :disabled="!editable" @click="host()?.configure({ botSpeed: value })">{{ t(`games.cards.speeds.${value}`) }}</button>
      </div>
    </div>
    </template>
  </section>
</template>
