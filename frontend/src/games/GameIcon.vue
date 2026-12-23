<script setup lang="ts">
import sprite from './icons.svg?url'

/**
 * One of the status icons the games share (coin, heart, timer, trophy, …), drawn from the icon
 * sprite at the size of the text round it. The names are the symbols in icons.svg.
 */
defineProps<{ name: string }>()
</script>

<template>
  <svg class="game-icon inline-block size-[1.15em] shrink-0 align-[-0.2em]" viewBox="0 0 24 24" aria-hidden="true" focusable="false" :data-icon="name"><use :href="`${sprite}#${name}`" /></svg>
</template>
