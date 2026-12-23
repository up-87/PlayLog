<script setup lang="ts">
import GameIcon from '../../GameIcon.vue'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import CodeRead from './CodeRead.vue'
import CodeShare from './CodeShare.vue'
import SetupGuide from './SetupGuide.vue'
import { acceptAnswer, openRoomCode, refreshInvite, session } from '../session'

/**
 * The host's invite. Online, a room code: players type its four letters or scan its QR code, and
 * nothing has to go back. Without the server, the code for the next player and the player's
 * answer to take back, folded away while a room is open.
 */
const { t } = useI18n()
const step = ref<'show' | 'read'>('show')

async function read(code: string) {
  if (await acceptAnswer(code)) step.value = 'show'
}
</script>

<template>
  <section class="grid gap-3 border-2 border-foreground/80 bg-card p-3 shadow-[4px_4px_0_var(--hard-shadow)]" data-host-invite>
    <div class="flex items-center gap-2">
      <strong class="mr-auto text-base"><GameIcon name="signal" /> {{ t('games.cards.pair.invitePlayers') }}</strong>
      <Button type="button" size="sm" variant="outline" :disabled="session.inviteBusy" data-new-invite @click="refreshInvite">{{ t('games.cards.pair.newInvite') }}</Button>
    </div>
    <div v-if="session.room" class="grid gap-2" data-room>
      <span class="text-sm font-bold">{{ t('games.cards.pair.roomOpen') }}</span>
      <span class="text-center font-mono text-5xl font-black tracking-[0.3em]" data-room-code>{{ session.room.code }}</span>
      <CodeShare :code="session.room.code" kind="room" />
    </div>
    <details class="group grid gap-3" :class="session.room ? 'border-t border-border pt-3' : ''" :open="!session.room" data-offline-invite>
      <summary v-if="session.room" class="cursor-pointer text-sm font-bold">{{ t('games.cards.pair.offlineWay') }}</summary>
      <div class="grid gap-3" :class="session.room ? 'pt-3' : ''">
        <div class="flex border border-border">
          <button type="button" class="h-9 flex-1 text-sm font-bold" :class="step === 'show' ? 'bg-foreground text-background' : 'bg-card'" data-invite-step="show" @click="step = 'show'">1 · {{ t('games.cards.pair.showInvite') }}</button>
          <button type="button" class="h-9 flex-1 text-sm font-bold" :class="step === 'read' ? 'bg-foreground text-background' : 'bg-card'" data-invite-step="read" @click="step = 'read'">2 · {{ t('games.cards.pair.readAnswer') }}</button>
        </div>
        <template v-if="step === 'show'">
          <p v-if="session.inviteBusy || !session.invite" class="m-0 animate-pulse text-sm"><GameIcon name="hourglass" /> {{ t('games.cards.pair.preparing') }}</p>
          <CodeShare v-else :code="session.invite" kind="offer" />
          <Button type="button" variant="outline" size="sm" @click="step = 'read'">{{ t('games.cards.pair.thenReadAnswer') }} →</Button>
        </template>
        <CodeRead v-else expect="answer" @read="read" />
      </div>
    </details>
    <Button v-if="session.relay && !session.room" type="button" variant="outline" size="sm" :disabled="!session.invite" @click="openRoomCode"><GameIcon name="globe" /> {{ t('games.cards.pair.useRoom') }}</Button>
    <SetupGuide />
  </section>
</template>
