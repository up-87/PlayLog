<script setup lang="ts">
import GameIcon from '../../GameIcon.vue'
import { vTooltip } from '@/directives/tooltip'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { BOT_SPEEDS } from '../engine/ai-bots'
import type { Snapshot } from '../protocol'
import { botRange, host, renamePerson, seatSoloPeople } from '../session'
import RulesPanel from './RulesPanel.vue'
import { CARD_GAMES } from '../games'
import { checkedOptions, irrelevantOf } from '../engine/types'
import { PILE_GAMES, useColorRing, usePileStack, usePlayableHints } from './pileStack'
import { seatNotes, showSeatNotes } from './tableLog'

/**
 * Solo, the bots' settings from the top bar: how many (changing it deals anew), how strong, how
 * fast, and their names. Strength, pace and names apply to the game on.
 */
const props = defineProps<{ snapshot: Snapshot }>()
const emit = defineEmits<{ count: [count: number]; deal: []; close: [] }>()
const { t } = useI18n()
const people = computed(() => props.snapshot.members.filter(member => member.local))
const range = computed(() => (props.snapshot.settings.game ? botRange(props.snapshot.settings.game, 1 + people.value.length) : [0, 0]))
/** A game with nothing hidden: several people may play it on this phone, passing it on. */
const open = computed(() => !!props.snapshot.settings.game && !!CARD_GAMES[props.snapshot.settings.game].open)
const mostPeople = computed(() => (props.snapshot.settings.game ? CARD_GAMES[props.snapshot.settings.game].players[1] - 1 : 0))
const personName = (index: number) => t('games.cards.people.name', { n: index + 2 })
const setPeople = (count: number) => seatSoloPeople(count, personName)
const bots = computed(() => props.snapshot.members.filter(member => member.bot))
/** A game whose bots play inside it without names (Bingo's hall): their number is among its rules. */
const crowd = computed(() => !!props.snapshot.settings.game && !!CARD_GAMES[props.snapshot.settings.game].crowd)
/** Rules under which no bot plays (Bingo's calculator): their settings are left out. */
const noBots = computed(() => {
  const game = props.snapshot.settings.game
  return !!game && !!irrelevantOf(CARD_GAMES[game], checkedOptions(CARD_GAMES[game].options, props.snapshot.settings.options[game])).bots
})
/** How this device shows the pile, for games with one: the last plays stacked, or only the top. */
/** Color Match only: whether the top card is ringed in the colour in play. */
const colorRing = computed(() => (props.snapshot.settings.game === 'colormatch' ? useColorRing() : undefined))
/** Color Match only: whether the cards that may be played are lifted and the rest dimmed. */
const hints = computed(() => (props.snapshot.settings.game === 'colormatch' ? usePlayableHints() : undefined))
const pile = computed(() => (props.snapshot.settings.game && PILE_GAMES.includes(props.snapshot.settings.game) ? usePileStack(props.snapshot.settings.game) : undefined))
const rename = (id: string, event: Event) => host()?.rename(id, (event.target as HTMLInputElement).value)
</script>

<template>
  <section class="grid max-h-[calc(100dvh-4rem)] gap-3 overflow-y-auto overscroll-contain border-2 border-foreground bg-card p-3 shadow-[4px_4px_0_var(--hard-shadow)]" :aria-label="t('games.cards.botsTitle')" data-bot-settings @keydown.esc="emit('close')">
    <div class="flex items-center gap-2">
      <strong class="mr-auto text-base"><GameIcon :name="noBots ? 'gear' : 'bot'" /> {{ noBots ? '' : t('games.cards.botsTitle') }}</strong>
      <button type="button" class="grid size-8 place-items-center border-2 border-foreground/70 font-black hover:border-primary" v-tooltip="t('games.close')" :aria-label="t('games.close')" data-bot-settings-close @click="emit('close')">✓</button>
    </div>

    <div v-if="open" class="grid gap-1" data-option="people">
      <span class="text-sm font-bold">{{ t('games.cards.people.title') }}</span>
      <div class="flex items-center gap-2">
        <div class="flex h-9 items-center border-2 border-foreground/70" role="group" :aria-label="t('games.cards.people.title')">
          <button type="button" class="h-full px-3 font-black disabled:opacity-30" :disabled="!people.length" :aria-label="t('games.cards.people.fewer')" data-people-down @click="setPeople(people.length - 1)">−</button>
          <span class="min-w-6 text-center font-black tabular-nums" data-people>{{ people.length + 1 }}</span>
          <button type="button" class="h-full px-3 font-black disabled:opacity-30" :disabled="people.length >= mostPeople" :aria-label="t('games.cards.people.more')" data-people-up @click="setPeople(people.length + 1)">+</button>
        </div>
        <span class="text-xs text-muted-foreground">{{ t('games.cards.people.hint') }}</span>
      </div>
      <div v-if="people.length" class="grid grid-cols-2 gap-1 sm:grid-cols-3">
        <input v-for="(person, index) in people" :key="person.id" :value="person.name" maxlength="24" class="h-8 min-w-0 border border-input bg-background px-2 text-sm font-bold" :aria-label="t('games.cards.people.rename')" :data-person-name="person.id" @change="renamePerson(index, ($event.target as HTMLInputElement).value)" />
      </div>
    </div>

    <div v-if="range[0] < range[1] && !crowd" class="grid gap-1" data-option="botCount">
      <span class="text-sm font-bold">{{ t('games.cards.botCount') }}</span>
      <div class="flex items-center gap-2">
        <div class="flex h-9 items-center border-2 border-foreground/70" role="group" :aria-label="t('games.cards.botCount')">
          <button type="button" class="h-full px-3 font-black disabled:opacity-30" :disabled="bots.length <= range[0]" v-tooltip="t('games.cards.fewerBots')" :aria-label="t('games.cards.fewerBots')" data-bots-down @click="emit('count', bots.length - 1)">−</button>
          <span class="min-w-6 text-center font-black tabular-nums" data-bots>{{ bots.length }}</span>
          <button type="button" class="h-full px-3 font-black disabled:opacity-30" :disabled="bots.length >= range[1]" v-tooltip="t('games.cards.moreBots')" :aria-label="t('games.cards.moreBots')" data-bots-up @click="emit('count', bots.length + 1)">+</button>
        </div>
        <span class="text-xs text-muted-foreground">{{ t('games.cards.botCountHint', { min: range[0], max: range[1] }) }}</span>
      </div>
    </div>

    <div v-if="!noBots" class="grid gap-1" data-option="botLevel">
      <span class="text-sm font-bold">{{ t('games.cards.botLevel') }}</span>
      <div class="flex border border-border" role="group">
        <button v-for="value in (['easy', 'medium', 'hard'] as const)" :key="value" type="button" class="h-9 flex-1 px-2 text-sm font-bold" :class="value === snapshot.settings.botLevel ? 'bg-primary text-primary-foreground' : 'bg-card hover:bg-muted'" :aria-pressed="value === snapshot.settings.botLevel" :data-value="value" @click="host()?.configure({ botLevel: value })">{{ t(`games.levels.${value}`) }}</button>
      </div>
    </div>

    <div v-if="!noBots" class="grid gap-1" data-option="botSpeed">
      <span class="text-sm font-bold">{{ t('games.cards.botSpeed') }}</span>
      <div class="flex border border-border" role="group">
        <button v-for="value in BOT_SPEEDS" :key="value" type="button" class="h-9 flex-1 px-2 text-sm font-bold" :class="value === snapshot.settings.botSpeed ? 'bg-primary text-primary-foreground' : 'bg-card hover:bg-muted'" :aria-pressed="value === snapshot.settings.botSpeed" :data-value="value" @click="host()?.configure({ botSpeed: value })">{{ t(`games.cards.speeds.${value}`) }}</button>
      </div>
    </div>

    <div v-if="bots.length && !noBots" class="grid gap-1" data-option="botNames">
      <span class="text-sm font-bold">{{ t('games.cards.botNames') }}</span>
      <div class="grid grid-cols-2 gap-1 sm:grid-cols-3">
        <input v-for="bot in bots" :key="bot.id" :value="bot.name" maxlength="24" class="h-8 min-w-0 border border-input bg-background px-2 text-sm font-bold" :aria-label="t('games.cards.renameBot')" :data-bot-name="bot.id" @change="rename(bot.id, $event)" />
      </div>
    </div>
    <div class="grid gap-1" data-option="seatNotes">
      <span class="text-sm font-bold">{{ t('games.cards.seatNotesHint') }}</span>
      <div class="flex border border-border" role="group">
        <button v-for="value in [true, false]" :key="String(value)" type="button" class="h-9 flex-1 px-2 text-sm font-bold" :class="value === seatNotes.on ? 'bg-primary text-primary-foreground' : 'bg-card hover:bg-muted'" :aria-pressed="value === seatNotes.on" :data-value="value ? 'on' : 'off'" @click="showSeatNotes(value)">{{ t(value ? 'games.cards.seatNotesOn' : 'games.cards.seatNotesOff') }}</button>
      </div>
    </div>
    <div v-if="pile" class="grid gap-1" data-option="pileStack">
      <span class="text-sm font-bold">{{ t('games.cards.stackHint') }}</span>
      <div class="flex border border-border" role="group">
        <button v-for="value in [true, false]" :key="String(value)" type="button" class="h-9 flex-1 px-2 text-sm font-bold" :class="value === pile.stacked ? 'bg-primary text-primary-foreground' : 'bg-card hover:bg-muted'" :aria-pressed="value === pile.stacked" :data-value="value ? 'stacked' : 'top'" @click="pile.set(value)">{{ t(value ? 'games.cards.stackOn' : 'games.cards.stackOff') }}</button>
      </div>
    </div>
    <div v-if="colorRing" class="grid gap-1" data-option="colorRing">
      <span class="text-sm font-bold">{{ t('games.cards.colorRingHint') }}</span>
      <div class="flex border border-border" role="group">
        <button v-for="value in [true, false]" :key="String(value)" type="button" class="h-9 flex-1 px-2 text-sm font-bold" :class="value === colorRing.on ? 'bg-primary text-primary-foreground' : 'bg-card hover:bg-muted'" :aria-pressed="value === colorRing.on" :data-value="value ? 'on' : 'off'" @click="colorRing.set(value)">{{ t(value ? 'games.cards.colorRingOn' : 'games.cards.colorRingOff') }}</button>
      </div>
    </div>
    <div v-if="hints" class="grid gap-1" data-option="colorHints">
      <span class="text-sm font-bold">{{ t('games.cards.colorHintsHint') }}</span>
      <div class="flex border border-border" role="group">
        <button v-for="value in [true, false]" :key="String(value)" type="button" class="h-9 flex-1 px-2 text-sm font-bold" :class="value === hints.on ? 'bg-primary text-primary-foreground' : 'bg-card hover:bg-muted'" :aria-pressed="value === hints.on" :data-value="value ? 'on' : 'off'" @click="hints.set(value)">{{ t(value ? 'games.cards.colorHintsOn' : 'games.cards.colorHintsOff') }}</button>
      </div>
    </div>
    <!-- The game's rules, solo as in a lobby: they hold from the next deal. -->
    <div class="grid gap-2 border-t-2 border-foreground/15 pt-3" data-solo-rules>
      <div class="flex items-center gap-2">
        <span class="mr-auto text-xs text-muted-foreground">{{ t('games.cards.rulesNextDeal') }}</span>
        <button type="button" class="h-8 shrink-0 border-2 border-foreground/70 px-2 text-sm font-black hover:border-primary" data-deal-with-rules @click="emit('deal')">↻ {{ t('games.cards.dealAgain') }}</button>
      </div>
      <RulesPanel :settings="snapshot.settings" :editable="true" :bots="false" />
    </div>
  </section>
</template>
