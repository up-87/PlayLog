<script setup lang="ts">
import { reactive } from 'vue'
import type { Pad, PadButton } from './pad'

/**
 * The pad under the thumbs on a touch screen: a cross on the left that reads the thumb's angle
 * (eight ways), and the game's buttons on the right, each held while touched.
 */
const props = defineProps<{ pad: Pad; buttons: readonly { button: PadButton; label: string; title: string }[] }>()

const cross = reactive({ pointer: -1, x: 0, y: 0 })
const DIRECTIONS: PadButton[] = ['left', 'right', 'up', 'down']

function steer(event: PointerEvent) {
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const dx = event.clientX - (box.left + box.width / 2)
  const dy = event.clientY - (box.top + box.height / 2)
  const far = Math.hypot(dx, dy)
  const on = new Set<PadButton>()
  if (far > box.width * 0.12) {
    // Eight slices of 45°: a diagonal holds two directions.
    const angle = Math.atan2(dy, dx)
    const slice = Math.round(angle / (Math.PI / 4))
    if ([-1, 0, 1].includes(slice)) on.add('right')
    if ([3, 4, -4, -3].includes(slice)) on.add('left')
    if ([1, 2, 3].includes(slice)) on.add('down')
    if ([-1, -2, -3].includes(slice)) on.add('up')
  }
  for (const direction of DIRECTIONS) props.pad.set('touch:cross', direction, on.has(direction))
  cross.x = far ? (dx / far) * Math.min(far, box.width * 0.3) : 0
  cross.y = far ? (dy / far) * Math.min(far, box.width * 0.3) : 0
}

function crossDown(event: PointerEvent) {
  if (cross.pointer >= 0) return
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
  cross.pointer = event.pointerId
  steer(event)
}
function crossMove(event: PointerEvent) {
  if (event.pointerId === cross.pointer) steer(event)
}
function crossUp(event: PointerEvent) {
  if (event.pointerId !== cross.pointer) return
  cross.pointer = -1
  cross.x = cross.y = 0
  for (const direction of DIRECTIONS) props.pad.set('touch:cross', direction, false)
}

const pressed = reactive<Record<string, boolean>>({})
function press(button: PadButton, on: boolean) {
  pressed[button] = on
  props.pad.set(`touch:${button}`, button, on)
}
</script>

<template>
  <div class="flex items-end justify-between gap-4 px-1 pt-2 select-none" data-touch-pad>
    <div
      class="relative size-32 shrink-0 touch-none rounded-full border-2 border-foreground/40 bg-foreground/5"
      data-touch-cross
      @pointerdown.prevent="crossDown"
      @pointermove="crossMove"
      @pointerup="crossUp"
      @pointercancel="crossUp"
    >
      <span class="pointer-events-none absolute inset-x-0 top-1 text-center text-xs text-foreground/40">▲</span>
      <span class="pointer-events-none absolute inset-x-0 bottom-1 text-center text-xs text-foreground/40">▼</span>
      <span class="pointer-events-none absolute inset-y-0 left-1.5 grid place-items-center text-xs text-foreground/40">◀</span>
      <span class="pointer-events-none absolute inset-y-0 right-1.5 grid place-items-center text-xs text-foreground/40">▶</span>
      <span class="pointer-events-none absolute top-1/2 left-1/2 size-12 rounded-full border-2 border-foreground bg-primary/80" :style="{ transform: `translate(calc(-50% + ${cross.x}px), calc(-50% + ${cross.y}px))` }" />
    </div>
    <div class="flex flex-wrap-reverse justify-end gap-2">
      <button
        v-for="each in buttons"
        :key="each.button"
        type="button"
        class="size-14 touch-none border-2 border-foreground bg-card text-lg font-black shadow-[3px_3px_0_var(--hard-shadow)]"
        :class="pressed[each.button] ? 'translate-y-0.5 bg-primary! shadow-none' : ''"
        :aria-label="each.title"
        :data-touch-button="each.button"
        @pointerdown.prevent="press(each.button, true)"
        @pointerup="press(each.button, false)"
        @pointercancel="press(each.button, false)"
        @pointerleave="press(each.button, false)"
        @contextmenu.prevent
      >{{ each.label }}</button>
    </div>
  </div>
</template>
