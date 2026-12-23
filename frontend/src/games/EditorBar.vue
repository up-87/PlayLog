<script setup lang="ts">
import GameIcon from './GameIcon.vue'
import { inject, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { PLAY_CODE, SAVE_STAGE } from './registry'

/**
 * Below a game's editor: what the board laid amounts to ([verdict]), its code to copy and share,
 * and the buttons to play it, clear it, or go back to the game.
 */
const props = defineProps<{ code: string; verdict: string; playable: boolean }>()
const emit = defineEmits<{ clear: []; back: [] }>()
const { t } = useI18n()
const playCode = inject(PLAY_CODE, undefined)
const copied = ref(false)
watch(() => props.code, () => { copied.value = false; saved.value = '' })

/** Saving the board as a stage for everyone, under a title, while someone is signed in. */
const stages = inject(SAVE_STAGE, undefined)
const naming = ref(false)
const title = ref('')
const saved = ref('')
const saveError = ref('')
async function save() {
  if (!stages || !title.value.trim()) return
  saveError.value = ''
  try {
    const created = await stages.save(props.code, title.value.trim())
    saved.value = created ? t('games.stages.saved') : t('games.stages.known')
    naming.value = false
    title.value = ''
  } catch (cause) {
    saveError.value = (cause as Error).message || t('games.stages.failed')
  }
}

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
      <button v-if="stages?.signedIn.value" type="button" class="h-9 border-2 border-foreground/70 px-3 text-sm font-bold disabled:opacity-40" :disabled="!playable" :aria-expanded="naming" data-save-stage @click="naming = !naming"><GameIcon name="save" /> {{ t('games.stages.save') }}</button>
      <button type="button" class="h-9 border-2 border-foreground/70 px-3 text-sm font-bold" @click="emit('clear')">{{ t('games.editor.clear') }}</button>
      <button type="button" class="ml-auto h-9 border-2 border-foreground/70 px-3 text-sm font-bold" @click="emit('back')">{{ t('games.editor.back') }}</button>
    </div>
    <form v-if="naming && playable" class="flex flex-wrap items-end gap-2" data-stage-title-form @submit.prevent="save">
      <label class="grid flex-1 gap-1 text-xs font-bold">{{ t('games.stages.titleLabel') }}
        <input v-model="title" class="h-9 border-2 border-input bg-background px-2 text-sm font-normal" maxlength="60" required data-stage-title />
      </label>
      <button type="submit" class="h-9 border-2 border-foreground/80 bg-primary px-3 text-sm font-bold text-primary-foreground" :disabled="!title.trim()">{{ t('games.stages.saveNow') }}</button>
    </form>
    <p v-if="saved" class="m-0 text-sm font-bold" role="status" data-stage-saved>{{ saved }}</p>
    <p v-if="saveError" class="m-0 text-sm text-destructive" role="alert">{{ saveError }}</p>
  </div>
</template>
