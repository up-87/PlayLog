<script setup lang="ts">
import { inject, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { PLAY_CODE } from './registry'

/**
 * Below a game's editor: what the board laid amounts to ([verdict]), its code to copy and share,
 * and the buttons to play it, clear it, or go back to the game.
 */
const props = defineProps<{ code: string; verdict: string; playable: boolean }>()
const emit = defineEmits<{ clear: []; back: [] }>()
const { t } = useI18n()
const playCode = inject(PLAY_CODE, undefined)
const copied = ref(false)
watch(() => props.code, () => { copied.value = false })

async function copy() {
  try {
    await navigator.clipboard.writeText(props.code)
    copied.value = true
  } catch {
    copied.value = false
  }
}
</script>

<template>
  <div class="grid gap-2" data-editor-bar>
    <p class="m-0 font-mono text-sm font-bold" :class="playable ? '' : 'text-destructive'" data-verdict>{{ verdict }}</p>
    <div class="flex flex-wrap items-center gap-2">
      <span class="text-sm text-muted-foreground">{{ t('games.code') }}</span>
      <code class="border-2 border-foreground/40 bg-card px-2 py-1 font-mono text-sm font-bold" data-board-code>{{ playable ? code : '—' }}</code>
      <button type="button" class="h-8 border-2 border-foreground/70 px-2 text-sm font-bold disabled:opacity-40" :disabled="!playable" @click="copy">{{ copied ? t('games.editor.copied') : t('games.editor.copy') }}</button>
    </div>
    <div class="flex flex-wrap gap-2">
      <button type="button" class="h-9 border-2 border-foreground/80 bg-primary px-3 text-sm font-bold text-primary-foreground disabled:opacity-40" :disabled="!playable" data-play-board @click="playCode?.(code)">▶ {{ t('games.editor.play') }}</button>
      <button type="button" class="h-9 border-2 border-foreground/70 px-3 text-sm font-bold" @click="emit('clear')">{{ t('games.editor.clear') }}</button>
      <button type="button" class="ml-auto h-9 border-2 border-foreground/70 px-3 text-sm font-bold" @click="emit('back')">{{ t('games.editor.back') }}</button>
    </div>
  </div>
</template>
