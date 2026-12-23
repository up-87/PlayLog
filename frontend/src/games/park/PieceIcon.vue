<script setup lang="ts">
/**
 * A pictogram for a piece of coaster track, drawn in lines: turns seen from above at their three
 * sizes, slopes from the side, banks as the track's cross-section, and the specials as their shape.
 */
defineProps<{ kind: string }>()

const TURN: Record<string, { r: number; side: 1 | -1 }> = {
  leftS: { r: 6, side: -1 }, rightS: { r: 6, side: 1 },
  leftM: { r: 10, side: -1 }, rightM: { r: 10, side: 1 },
  leftL: { r: 14, side: -1 }, rightL: { r: 14, side: 1 },
  leftX: { r: 17, side: -1 }, rightX: { r: 17, side: 1 },
}
/** A quarter turn of radius r rising from the bottom edge, to the left or right. */
function turnPath(r: number, side: 1 | -1) {
  const x0 = 12 - (side * r) / 2
  const y0 = 21
  return `M${x0} ${y0} A${r} ${r} 0 0 ${side > 0 ? 1 : 0} ${x0 + side * r} ${y0 - r}`
}
</script>

<template>
  <svg viewBox="0 0 24 24" class="block size-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" :data-piece-icon="kind">
    <template v-if="TURN[kind]">
      <path :d="turnPath(TURN[kind]!.r, TURN[kind]!.side)" />
      <circle :cx="12 - (TURN[kind]!.side * TURN[kind]!.r) / 2" cy="21" r="1.4" fill="currentColor" stroke="none" />
    </template>
    <template v-else-if="kind === 'straight'">
      <path d="M12 21V4M8 8l4-4 4 4" />
    </template>
    <template v-else-if="kind === 'up'">
      <path d="M3 19h5c5 0 6-12 13-12" /><path d="M3 22h18" stroke-width="1" opacity=".5" />
    </template>
    <template v-else-if="kind === 'down'">
      <path d="M3 7c7 0 8 12 13 12h5" /><path d="M3 22h18" stroke-width="1" opacity=".5" />
    </template>
    <template v-else-if="kind === 'bankLeft' || kind === 'bankRight'">
      <g :transform="`rotate(${kind === 'bankLeft' ? -28 : 28} 12 13)`">
        <path d="M5 13h14" /><circle cx="6" cy="13" r="2" fill="currentColor" /><circle cx="18" cy="13" r="2" fill="currentColor" />
        <path d="M12 13v6" stroke-width="1.5" />
      </g>
      <path :d="kind === 'bankLeft' ? 'M4 4a9 9 0 0 1 8-1' : 'M20 4a9 9 0 0 0-8-1'" stroke-width="1.5" />
    </template>
    <template v-else-if="kind === 'unbank'">
      <path d="M5 13h14" /><circle cx="6" cy="13" r="2" fill="currentColor" /><circle cx="18" cy="13" r="2" fill="currentColor" />
      <path d="M12 13v6" stroke-width="1.5" /><path d="M9 6h6" stroke-width="1.5" />
    </template>
    <template v-else-if="kind === 'loop'">
      <path d="M2 20h7c6 0 9-3 9-8a6 6 0 0 0-12 0c0 5 3 8 9 8h7" />
    </template>
    <template v-else-if="kind === 'corkLeft' || kind === 'corkRight'">
      <g :transform="kind === 'corkLeft' ? 'matrix(-1 0 0 1 24 0)' : undefined">
        <path d="M2 18c4 0 5-12 9-12s3 12 7 12 3-8 4-8" /><path d="M7 15c2 2 4 2 6-1" stroke-width="1.2" opacity=".6" />
      </g>
    </template>
    <template v-else-if="kind === 'launch'">
      <path d="M3 6l6 6-6 6M11 6l6 6-6 6" /><path d="M19 5v14" />
    </template>
    <template v-else-if="kind === 'brakes'">
      <path d="M12 3v18" /><rect x="5" y="7" width="3" height="10" rx="1" /><rect x="16" y="7" width="3" height="10" rx="1" />
    </template>
    <template v-else-if="kind === 'chain'">
      <rect x="2" y="9" width="11" height="6" rx="3" /><rect x="11" y="9" width="11" height="6" rx="3" />
    </template>
    <template v-else-if="kind === 'undo'">
      <path d="M9 6H20v12H9l-6-6z" /><path d="M12 9l5 6M17 9l-5 6" stroke-width="1.6" />
    </template>
    <template v-else-if="kind === 'complete'">
      <path d="M7 5h10a5 5 0 0 1 0 10H8" /><path d="M7 5a5 5 0 0 0 0 10" stroke-dasharray="2 2.4" /><path d="M14 18l2.5 2.5L21 16" />
    </template>
  </svg>
</template>
