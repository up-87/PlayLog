<script setup lang="ts">
import type { GameProps, GameResult } from '../registry'
import RunnerGame from './RunnerGame.vue'

/** Runner 2: the runner on a road with gaps to jump and ledges to run along. */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
</script>

<template>
  <RunnerGame v-bind="props" terrain @finished="emit('finished', $event)" />
</template>
