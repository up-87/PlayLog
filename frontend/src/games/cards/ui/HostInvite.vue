<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import CodeRead from './CodeRead.vue'
import CodeShare from './CodeShare.vue'
import SetupGuide from './SetupGuide.vue'
import { acceptAnswer, openRoomCode, refreshInvite, session } from '../session'

/** The host's invite: the code for the next player, the player's answer to take back, and a room code while online. */
const { t } = useI18n()
const step = ref<'show' | 'read'>('show')

async function read(code: string) {
  if (await acceptAnswer(code)) step.value = 'show'
}
</script>

<template>
  <section class="grid gap-3 border-2 border-foreground/80 bg-card p-3 shadow-[4px_4px_0_var(--hard-shadow)]" data-host-invite>
    <div class="flex items-center gap-2">
      <strong class="mr-auto text-base">📡 {{ t('games.cards.pair.invitePlayers') }}</strong>
      <Button type="button" size="sm" variant="outline" :disabled="session.inviteBusy" data-new-invite @click="refreshInvite">{{ t('games.cards.pair.newInvite') }}</Button>
    </div>
    <div class="flex border border-border">
      <button type="button" class="h-9 flex-1 text-sm font-bold" :class="step === 'show' ? 'bg-foreground text-background' : 'bg-card'" data-invite-step="show" @click="step = 'show'">1 · {{ t('games.cards.pair.showInvite') }}</button>
      <button type="button" class="h-9 flex-1 text-sm font-bold" :class="step === 'read' ? 'bg-foreground text-background' : 'bg-card'" data-invite-step="read" @click="step = 'read'">2 · {{ t('games.cards.pair.readAnswer') }}</button>
    </div>
    <template v-if="step === 'show'">
      <p v-if="session.inviteBusy || !session.invite" class="m-0 animate-pulse text-sm">⏳ {{ t('games.cards.pair.preparing') }}</p>
      <CodeShare v-else :code="session.invite" kind="offer" />
      <Button type="button" variant="outline" size="sm" @click="step = 'read'">{{ t('games.cards.pair.thenReadAnswer') }} →</Button>
    </template>
    <CodeRead v-else expect="answer" @read="read" />
    <div v-if="session.relay" class="grid gap-1 border-t border-border pt-3" data-room>
      <template v-if="session.room">
        <span class="text-sm font-bold">{{ t('games.cards.pair.roomOpen') }}</span>
        <span class="font-mono text-4xl font-black tracking-[0.3em]" data-room-code>{{ session.room.code }}</span>
      </template>
      <Button v-else type="button" variant="outline" size="sm" :disabled="!session.invite" @click="openRoomCode">🌐 {{ t('games.cards.pair.useRoom') }}</Button>
    </div>
    <SetupGuide />
  </section>
</template>
