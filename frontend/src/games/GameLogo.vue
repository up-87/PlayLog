<script setup lang="ts">
/**
 * A game's logo, from the one sprite of them all (logos.svg): a file of its own that is cached once
 * and kept offline with the rest of the build, so the menu's script carries only its address.
 * [game] is a game's id, or 'lobby' or 'quiz' for the menu's two tiles of their own.
 */
import sprite from './logos.svg?url'

defineProps<{ game: string }>()
</script>

<template>
  <svg class="game-logo block shrink-0" viewBox="0 0 64 64" aria-hidden="true" focusable="false" :data-logo="game"><use :href="`${sprite}#${game}`" /></svg>
</template>
