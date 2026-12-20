<script setup lang="ts">
import { inject, onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuth } from '@/composables/useAuth'
import { tableDoor } from '../table-door'
import { SHOW_TITLE } from '../registry'
import { CARD_GAMES } from './games'
import type { CardGameId } from './engine/types'
import { session, soloName, startSolo, takeLinkRules } from './session'

/**
 * A card game's page, once its title screen is left: the game is dealt solo against bots, over the
 * whole page (TableLayer). Playing with others goes through the lobby; a table already shared with
 * other phones is shown as it is. Closing the table leads back to the title screen.
 */
defineOptions({ inheritAttrs: false })
const props = defineProps<{ game: string }>()
const { t } = useI18n()
const showTitle = inject(SHOW_TITLE, undefined)
const { currentUser, isAuthenticated } = useAuth()

function deal() {
  if (!(props.game in CARD_GAMES)) return
  const game = props.game as CardGameId
  if (session.role === 'host' || session.role === 'client') {
    tableDoor.open = true
    return
  }
  // A solo game of this kind still on is taken up again.
  if (session.role === 'solo' && session.snapshot?.settings.game === game) {
    takeLinkRules(game)
    tableDoor.open = true
    return
  }
  // Asked for the settings first (the title's ⚙): nothing is dealt until they are closed.
  startSolo(soloName(isAuthenticated.value ? currentUser.value : t('games.cards.namePlaceholder')), game, !tableDoor.settings)
}

onMounted(deal)
watch(() => tableDoor.open, open => { if (!open) showTitle?.() })
</script>

<template>
  <div class="mx-auto grid w-full max-w-2xl place-items-center py-10" data-card-hub>
    <button type="button" class="border-2 border-foreground bg-primary px-4 py-3 font-black text-primary-foreground shadow-[4px_4px_0_var(--hard-shadow)]" @click="deal">▶ {{ t('games.cards.dealAgain') }}</button>
  </div>
</template>
