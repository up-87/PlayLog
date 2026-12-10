<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuth } from '../../composables/useAuth'

/** Whether the account's best scores show by its name in the games' high scores. */
const { t } = useI18n()
const { apiFetch } = useAuth()
const shown = ref<boolean>()
const error = ref('')

onMounted(async () => {
  try {
    shown.value = (await apiFetch<{ scoresPublic: boolean }>('/api/games/score-sharing')).scoresPublic
  } catch {
    // Then the switch waits; nothing else on the page depends on it.
  }
})

async function toggle() {
  if (shown.value === undefined) return
  error.value = ''
  try {
    shown.value = (await apiFetch<{ scoresPublic: boolean }>('/api/games/score-sharing', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scoresPublic: !shown.value }),
    })).scoresPublic
  } catch (cause) {
    error.value = (cause as Error).message
  }
}
</script>

<template>
  <div class="grid gap-3" data-score-sharing>
    <p class="m-0 text-sm text-muted-foreground">{{ t('scoreSharingHint') }}</p>
    <label class="flex cursor-pointer items-center gap-3 text-sm font-bold">
      <button
        type="button"
        role="switch"
        class="relative h-6 w-11 shrink-0 border-2 border-foreground/70 transition disabled:opacity-40"
        :class="shown ? 'bg-primary' : 'bg-muted'"
        :aria-checked="!!shown"
        :disabled="shown === undefined"
        data-scores-public
        @click="toggle"
      ><span class="absolute top-0.5 size-4 bg-foreground transition-all" :class="shown ? 'left-[1.4rem]' : 'left-0.5'" /></button>
      {{ t('scoreSharingLabel') }}
    </label>
    <p v-if="error" class="m-0 text-sm text-destructive" role="alert">{{ error }}</p>
  </div>
</template>
