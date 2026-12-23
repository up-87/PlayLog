<script setup lang="ts">
import GameIcon from '../../GameIcon.vue'
import { vTooltip } from '@/directives/tooltip'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import ChatPanel from './ChatPanel.vue'
import HostInvite from './HostInvite.vue'
import RulesPanel from './RulesPanel.vue'
import ScoreboardDrawer from './ScoreboardDrawer.vue'
import { CARD_GAME_IDS, type CardGameId } from '../engine/types'
import { CARD_GAMES } from '../games'
import type { Snapshot } from '../protocol'
import { close, host, notify, rejoin, session } from '../session'

/** The lobby, made first and kept between games: who is in it, the chat, the game chosen and its rules, the scores, and the way out. */
const props = defineProps<{ snapshot: Snapshot }>()
const { t } = useI18n()
const isHost = computed(() => props.snapshot.you === props.snapshot.host)
const hostName = computed(() => props.snapshot.members.find(member => member.id === props.snapshot.host)?.name ?? '')
const game = computed(() => (props.snapshot.settings.game ? CARD_GAMES[props.snapshot.settings.game] : undefined))
const count = computed(() => props.snapshot.members.length)
const humans = computed(() => props.snapshot.members.filter(member => !member.bot).length)
/** The games the people at the table fit; bots take the seats a game needs besides them. */
const fitting = computed(() => CARD_GAME_IDS.filter(id => humans.value <= CARD_GAMES[id].players[1]))
const unfit = computed(() => CARD_GAME_IDS.filter(id => humans.value > CARD_GAMES[id].players[1]))
const unfitShown = ref(false)
/** How many seats of [id] bots take at the least. */
const botSeats = (id: CardGameId) => Math.max(0, CARD_GAMES[id].players[0] - humans.value)
const fits = computed(() => !!game.value && humans.value <= game.value.players[1])
const inviteOpen = ref(!props.snapshot.solo && isHost.value)
const confirmLeave = ref(false)
const last = computed(() => props.snapshot.last)

function start() {
  const problem = host()?.start()
  if (problem) notify(problem)
}

function rename(id: string, event: Event) {
  host()?.rename(id, (event.target as HTMLInputElement).value)
}

const outcomeOf = (id: string) => (last.value?.end.winners.includes(id) ? 'won' : 'lost')
</script>

<template>
  <div class="mx-auto grid w-full max-w-xl gap-3 py-2" data-lobby>
    <div class="flex flex-wrap items-center gap-2">
      <span class="border-2 border-foreground/70 bg-card px-2 py-1 text-sm font-black" data-role>
        <GameIcon :name="snapshot.solo ? 'bot' : isHost ? 'signal' : 'link'" /> {{ snapshot.solo ? t('games.cards.soloBadge') : isHost ? t('games.cards.hostBadge') : t('games.cards.joinedBadge', { name: hostName }) }}
      </span>
      <span v-if="session.role === 'client' && session.join === 'lost'" class="flex items-center gap-2 text-sm font-bold text-destructive" data-lost>
        <GameIcon name="warning" /> {{ t('games.cards.pair.join.lost') }}
        <Button type="button" size="sm" data-rejoin-start @click="rejoin"><GameIcon name="signal" /> {{ t('games.cards.pause.reconnectMe') }}</Button>
      </span>
      <Button type="button" variant="outline" size="sm" class="ml-auto" data-disconnect @click="confirmLeave = true"><GameIcon name="door" /> {{ t(snapshot.solo ? 'games.cards.leaveSolo' : 'games.cards.disconnect') }}</Button>
    </div>

    <section v-if="last" class="grid gap-2 border-2 border-primary bg-card p-3 shadow-[4px_4px_0_var(--hard-shadow)]" data-summary>
      <strong class="text-base"><GameIcon name="finish" /> {{ t('games.cards.summary', { game: t(`games.${last.game}.name`) }) }}</strong>
      <ol class="m-0 grid gap-1 pl-5 text-sm">
        <li v-for="id in last.end.ranking" :key="id" :class="outcomeOf(id) === 'won' ? 'font-black' : ''">
          {{ last.seats.find(seat => seat.id === id)?.name }}
          <span v-if="last.end.tokens" class="text-muted-foreground"> · <GameIcon name="coin" /> {{ last.end.tokens[id]?.toLocaleString() }}</span>
          <span v-else-if="last.end.points" class="text-muted-foreground"> · {{ t('games.cards.points', { count: last.end.points[id] ?? 0 }) }}</span>
          <span> · {{ t(`games.cards.${outcomeOf(id)}`) }}</span>
        </li>
      </ol>
    </section>

    <section class="grid gap-2 border-2 border-foreground/30 bg-card p-3" data-roster>
      <div class="flex items-center gap-2">
        <strong class="mr-auto text-base"><GameIcon name="people" /> {{ t('games.cards.atTable', { count }) }}</strong>
        <Button v-if="isHost" type="button" size="sm" variant="outline" :disabled="count >= 8" data-add-bot @click="host()?.addBot()">+ <GameIcon name="bot" /> {{ t('games.cards.addBot') }}</Button>
      </div>
      <ul class="m-0 grid list-none gap-1 p-0">
        <li v-for="member in snapshot.members" :key="member.id" class="flex items-center gap-2 border border-border px-2 py-1" :data-member="member.bot ? 'bot' : 'person'">
          <GameIcon :name="member.bot ? 'bot' : member.connected ? 'person' : 'signal'" />
          <input v-if="isHost && member.bot" :value="member.name" maxlength="24" class="h-7 min-w-0 flex-1 border border-input bg-background px-1 text-sm font-bold" :aria-label="t('games.cards.renameBot')" @change="rename(member.id, $event)" />
          <span v-else class="min-w-0 flex-1 truncate text-sm font-bold">{{ member.name }}</span>
          <span v-if="member.id === snapshot.host" class="text-xs text-muted-foreground">{{ t('games.cards.hostLabel') }}</span>
          <span v-if="member.id === snapshot.you" class="text-xs text-muted-foreground">{{ t('games.cards.you') }}</span>
          <span v-if="!member.bot && !member.connected" class="text-xs text-destructive">{{ t('games.cards.offline') }}</span>
          <button v-if="isHost && member.bot" type="button" class="px-1 text-lg leading-none font-black text-muted-foreground hover:text-destructive" v-tooltip="t('games.cards.removeBot', { name: member.name })" :aria-label="t('games.cards.removeBot', { name: member.name })" @click="host()?.removeBot(member.id)">×</button>
        </li>
      </ul>
      <p v-if="!snapshot.solo && humans < 2 && isHost" class="m-0 text-xs text-muted-foreground">{{ t('games.cards.inviteHint') }}</p>
    </section>

    <HostInvite v-if="isHost && !snapshot.solo && inviteOpen" />
    <Button v-if="isHost && !snapshot.solo" type="button" variant="outline" size="sm" @click="inviteOpen = !inviteOpen"><GameIcon v-if="!inviteOpen" name="signal" /> {{ inviteOpen ? t('games.cards.pair.hideInvite') : t('games.cards.pair.invitePlayers') }}</Button>

    <ChatPanel v-if="!snapshot.solo" :chat="snapshot.chat" :you="snapshot.you" />

    <section class="grid gap-2" data-game-picker>
      <strong class="text-base"><GameIcon name="dice" /> {{ t('games.cards.chooseGame') }}</strong>
      <p v-if="!game && !isHost" class="m-0 text-sm text-muted-foreground">{{ t('games.cards.hostChooses', { name: hostName }) }}</p>
      <div class="grid grid-cols-3 gap-1.5">
        <button
          v-for="id in fitting"
          :key="id"
          type="button"
          class="grid min-h-16 place-items-center gap-0.5 border-2 p-1 text-center text-xs font-black disabled:cursor-default"
          :class="id === snapshot.settings.game ? 'border-foreground bg-primary text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)]' : 'border-foreground/25 bg-card hover:enabled:border-primary'"
          :disabled="!isHost"
          :aria-pressed="id === snapshot.settings.game"
          :data-pick="id"
          @click="host()?.configure({ game: id })"
        >
          <span class="text-xl">{{ CARD_GAMES[id].icon }}</span>
          <span>{{ t(`games.${id}.name`) }}</span>
          <span class="font-normal opacity-70">{{ t('games.cards.playersRange', { min: CARD_GAMES[id].players[0], max: CARD_GAMES[id].players[1] }) }}</span>
          <span v-if="botSeats(id)" class="border border-current px-1 font-bold" v-tooltip="t('games.cards.botSeats', { count: botSeats(id) })" :data-bot-seats="botSeats(id)"><GameIcon name="bot" /> +{{ botSeats(id) }}</span>
        </button>
      </div>
      <template v-if="unfit.length">
        <button type="button" class="justify-self-start text-sm font-bold underline" :aria-expanded="unfitShown" data-unfit-toggle @click="unfitShown = !unfitShown">
          {{ t('games.cards.unfitGames', { count: unfit.length }) }}
        </button>
        <ul v-if="unfitShown" class="m-0 grid list-none grid-cols-3 gap-1.5 p-0" data-unfit>
          <li v-for="id in unfit" :key="id" class="grid min-h-16 place-items-center gap-0.5 border-2 border-dashed border-foreground/25 p-1 text-center text-xs font-black opacity-60" :data-unfit-game="id">
            <span class="text-xl">{{ CARD_GAMES[id].icon }}</span>
            <span>{{ t(`games.${id}.name`) }}</span>
            <span class="font-normal">{{ t('games.cards.playersMax', { max: CARD_GAMES[id].players[1] }) }}</span>
          </li>
        </ul>
      </template>
    </section>

    <ScoreboardDrawer :scores="snapshot.scores" :balances="snapshot.balances" :can-reset="isHost" />

    <RulesPanel v-if="game" :settings="snapshot.settings" :editable="isHost" />

    <div class="sticky bottom-0 z-10 grid gap-1 border-2 border-foreground/80 bg-background p-2 shadow-[4px_4px_0_var(--hard-shadow)]">
      <template v-if="isHost">
        <p v-if="!game" class="m-0 text-sm font-bold" data-choose-first>👆 {{ t('games.cards.errors.chooseGame') }}</p>
        <p v-else-if="!fits" class="m-0 text-sm font-bold text-destructive">{{ t('games.cards.needFewer', { max: game.players[1], count: humans }) }}</p>
        <p v-else-if="botSeats(game.id)" class="m-0 text-sm text-muted-foreground" data-bot-note><GameIcon name="bot" /> {{ t('games.cards.botSeats', { count: botSeats(game.id) }) }}</p>
        <div class="flex gap-2">
          <Button type="button" class="flex-1 text-base font-black" :disabled="!fits" data-start-game @click="start">▶ {{ game ? t('games.cards.start', { game: t(`games.${game.id}.name`) }) : t('games.cards.chooseGame') }}</Button>
        </div>
      </template>
      <p v-else class="m-0 text-center text-sm font-bold" role="status"><GameIcon name="hourglass" /> {{ t('games.cards.waitingForHost', { name: hostName }) }}</p>
    </div>

    <ConfirmDialog
      v-if="confirmLeave"
      :title="t(snapshot.solo ? 'games.cards.leaveSoloTitle' : 'games.cards.disconnectTitle')"
      :description="t(snapshot.solo ? 'games.cards.leaveSoloText' : isHost ? 'games.cards.disconnectHostText' : 'games.cards.disconnectText')"
      :confirm-label="t(snapshot.solo ? 'games.cards.leaveSolo' : 'games.cards.disconnect')"
      :cancel-label="t('games.cards.stay')"
      @confirm="confirmLeave = false; close()"
      @cancel="confirmLeave = false"
    />
  </div>
</template>
