<script setup lang="ts">
import StartScreen from './ui/StartScreen.vue'

/**
 * A card game's page: the player's name, then solo play against bots, hosting a table or joining
 * one. The table then opens over the whole page (TableLayer), and the game can be changed there.
 */
defineOptions({ inheritAttrs: false })
defineProps<{ game: string }>()
</script>

<template>
  <div class="mx-auto w-full max-w-2xl" data-card-hub>
    <StartScreen :game="game" />
  </div>
</template>
