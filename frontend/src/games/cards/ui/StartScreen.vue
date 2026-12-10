<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/composables/useAuth'
import CodeRead from './CodeRead.vue'
import CodeShare from './CodeShare.vue'
import SetupGuide from './SetupGuide.vue'
import { answerOffer, joinRoom, session, startHost, startSolo, storedName } from '../session'
import { ROOM_CODE, relayAvailable } from '../network/relay'

/**
 * Before the table: the player's name (the account's name when signed in, changeable), then solo
 * play against bots, hosting a table, or joining one, by an invite link, a code or a room code.
 */
const props = defineProps<{ game?: string }>()
const { t } = useI18n()
const { currentUser, isAuthenticated } = useAuth()

const NAME_ACCOUNT = 'playlog.cards.nameAccount'
function defaultName(): string {
  const stored = storedName()
  const account = isAuthenticated.value ? currentUser.value : ''
  let storedFor = ''
  try { storedFor = localStorage.getItem(NAME_ACCOUNT) ?? '' } catch { /* Then the account's name. */ }
  // Signed in, the account's name, unless the player changed it while signed in to that account.
  if (account && (!stored || storedFor !== account)) return account
  return stored
}

const name = ref(defaultName())
const placeholder = computed(() => t('games.cards.namePlaceholder'))
const joining = ref(!!session.invitedWith || session.rejoining)
// An invite link opened meanwhile, or a lost connection to mend, goes straight to joining.
watch(() => !!session.invitedWith || session.rejoining, invited => { if (invited) joining.value = true })
const room = ref('')
const relay = ref(false)
const busy = ref(false)
void relayAvailable().then(online => { relay.value = online })

function chosenName() {
  const chosen = name.value.trim() || placeholder.value
  try { localStorage.setItem(NAME_ACCOUNT, isAuthenticated.value ? currentUser.value : '') } catch { /* Fine without. */ }
  return chosen
}

async function answer(offer: string) {
  busy.value = true
  await answerOffer(chosenName(), offer)
  session.invitedWith = ''
  busy.value = false
}

async function enterRoom() {
  if (!ROOM_CODE.test(room.value.trim().toUpperCase())) return
  busy.value = true
  await joinRoom(chosenName(), room.value)
  busy.value = false
}
</script>

<template>
  <div class="mx-auto grid w-full max-w-md gap-4 py-3" data-card-start>
    <label class="grid gap-1">
      <span class="text-sm font-black">{{ t('games.cards.yourName') }}</span>
      <input v-model="name" class="h-11 border-2 border-foreground/70 bg-background px-3 text-lg font-bold" maxlength="24" autocomplete="nickname" :placeholder="placeholder" data-player-name />
      <span class="text-xs text-muted-foreground">{{ t('games.cards.nameHint') }}</span>
    </label>

    <template v-if="session.role === 'client' && session.answer">
      <section class="grid gap-3 border-2 border-foreground/80 bg-card p-3 shadow-[4px_4px_0_var(--hard-shadow)]" data-answer>
        <strong class="text-base">{{ t('games.cards.pair.answerStep') }}</strong>
        <CodeShare :code="session.answer" kind="answer" />
        <p class="m-0 animate-pulse text-sm font-bold" role="status">⏳ {{ t(`games.cards.pair.join.${session.join}`) }}</p>
      </section>
      <SetupGuide />
    </template>

    <template v-else-if="!joining">
      <button type="button" class="mode" data-start="solo" @click="startSolo(chosenName(), props.game)">
        <span class="text-lg font-black">🤖 {{ t('games.cards.solo') }}</span>
        <span class="text-sm text-muted-foreground">{{ t('games.cards.soloHint') }}</span>
      </button>
      <button type="button" class="mode" data-start="host" @click="startHost(chosenName(), props.game)">
        <span class="text-lg font-black">📡 {{ t('games.cards.host') }}</span>
        <span class="text-sm text-muted-foreground">{{ t('games.cards.hostHint') }}</span>
      </button>
      <button type="button" class="mode" data-start="join" @click="joining = true">
        <span class="text-lg font-black">🔗 {{ t('games.cards.join') }}</span>
        <span class="text-sm text-muted-foreground">{{ t('games.cards.joinHint') }}</span>
      </button>
      <SetupGuide />
    </template>

    <template v-else>
      <p v-if="session.rejoining" class="m-0 border-2 border-destructive bg-card p-3 text-sm font-bold" data-rejoin>📡 {{ t('games.cards.pause.rejoinHint') }}</p>
      <section v-if="session.invitedWith" class="grid gap-3 border-2 border-primary bg-card p-3 shadow-[4px_4px_0_var(--hard-shadow)]" data-invited>
        <strong class="text-base">🎉 {{ t('games.cards.pair.invited') }}</strong>
        <Button type="button" :disabled="busy" data-accept-invite @click="answer(session.invitedWith)">{{ t('games.cards.pair.joinTable') }}</Button>
      </section>
      <section v-else class="grid gap-3 border-2 border-foreground/80 bg-card p-3 shadow-[4px_4px_0_var(--hard-shadow)]">
        <strong class="text-base">{{ t('games.cards.pair.readOffer') }}</strong>
        <CodeRead expect="offer" @read="answer" />
        <form v-if="relay" class="grid gap-1 border-t border-border pt-3" @submit.prevent="enterRoom">
          <label for="room-code" class="text-sm font-bold">{{ t('games.cards.pair.roomCode') }}</label>
          <div class="flex gap-2">
            <input id="room-code" v-model="room" class="h-10 w-28 border-2 border-foreground/70 bg-background px-2 text-center font-mono text-xl font-black uppercase tracking-widest" maxlength="4" autocomplete="off" spellcheck="false" data-room-input />
            <Button type="submit" :disabled="busy || room.trim().length !== 4">{{ t('games.cards.pair.joinRoom') }}</Button>
          </div>
        </form>
      </section>
      <Button type="button" variant="outline" @click="joining = false; session.invitedWith = ''; session.rejoining = false">{{ t('games.cards.back') }}</Button>
      <SetupGuide />
    </template>
  </div>
</template>

<style scoped>
.mode {
  display: grid;
  gap: 0.25rem;
  padding: 1rem;
  text-align: left;
  border: 2px solid color-mix(in srgb, var(--foreground) 80%, transparent);
  background: var(--card);
  box-shadow: 4px 4px 0 var(--hard-shadow);
}
.mode:hover { border-color: var(--primary); }
</style>
