<script setup lang="ts">
import { vTooltip } from '@/directives/tooltip'
import { useI18n } from 'vue-i18n'
import { fullscreen, toggleFullscreen } from '@/composables/useFullscreen'

/** Enters and leaves full screen: four corners pointing out, or in. */
const { t } = useI18n()
</script>

<template>
  <button
    type="button"
    class="grid size-9 shrink-0 place-items-center border-2 border-foreground/70 hover:border-primary hover:text-primary"
    :aria-label="t(fullscreen ? 'games.fullscreenExit' : 'games.fullscreen')"
    v-tooltip="t(fullscreen ? 'games.fullscreenExit' : 'games.fullscreen')"
    :aria-pressed="fullscreen"
    data-fullscreen
    @click="toggleFullscreen"
  >
    <svg viewBox="0 0 16 16" class="size-4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square" aria-hidden="true">
      <path v-if="!fullscreen" d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" />
      <path v-else d="M6 2v4H2M14 6h-4V2M10 14v-4h4M2 10h4v4" />
    </svg>
  </button>
</template>
