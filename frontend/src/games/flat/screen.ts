import { onBeforeUnmount, onMounted, type Ref } from 'vue'

/** A rectangle of the world, in its own units. */
export type Box = { x: number; y: number; w: number; h: number }

/**
 * A sharp canvas for a flat, drawn game (not pixel art): it fills [holder]'s width and the height the
 * game's panel leaves, less [reserve] CSS pixels for the bars around it, at the screen's own pixel
 * density. [paint] gets the context in CSS pixels and the canvas's size; [view] maps the world to it.
 */
export function useFlatScreen(holder: Ref<HTMLElement | null>, canvas: Ref<HTMLCanvasElement | null>, reserve: () => number, paint: (context: CanvasRenderingContext2D, width: number, height: number) => void) {
  let width = 0
  let height = 0
  let observer: ResizeObserver | undefined

  function fit() {
    const element = canvas.value
    const box = holder.value
    if (!element || !box) return
    const area = box.closest<HTMLElement>('[data-game-area]')
    const room = Math.max(240, (area?.clientHeight || window.innerHeight * 0.75) - reserve() - 14)
    width = Math.max(200, box.clientWidth)
    height = Math.round(room)
    const ratio = window.devicePixelRatio || 1
    element.style.width = `${width}px`
    element.style.height = `${height}px`
    element.width = Math.round(width * ratio)
    element.height = Math.round(height * ratio)
    draw()
  }

  function draw() {
    const context = canvas.value?.getContext('2d')
    if (!context || !width) return
    const ratio = window.devicePixelRatio || 1
    context.setTransform(ratio, 0, 0, ratio, 0, 0)
    paint(context, width, height)
  }

  /** Where in the canvas, in CSS pixels, a pointer is. */
  function local(clientX: number, clientY: number) {
    const box = canvas.value!.getBoundingClientRect()
    return { x: clientX - box.left, y: clientY - box.top }
  }

  onMounted(() => {
    observer = new ResizeObserver(fit)
    if (holder.value) {
      observer.observe(holder.value)
      const area = holder.value.closest('[data-game-area]')
      if (area) observer.observe(area)
    }
    fit()
  })
  onBeforeUnmount(() => observer?.disconnect())
  return { draw, fit, local, size: () => ({ width, height }) }
}

/** How [world] is shown in a canvas of [width] × [height]: as large as fits, centred, with [pad] pixels around. */
export function fitView(world: Box, width: number, height: number, pad = 16) {
  const scale = Math.min((width - pad * 2) / world.w, (height - pad * 2) / world.h)
  const ox = (width - world.w * scale) / 2 - world.x * scale
  const oy = (height - world.h * scale) / 2 - world.y * scale
  return {
    scale,
    toScreen: (x: number, y: number) => ({ x: x * scale + ox, y: y * scale + oy }),
    toWorld: (x: number, y: number) => ({ x: (x - ox) / scale, y: (y - oy) / scale }),
    apply: (context: CanvasRenderingContext2D) => context.transform(scale, 0, 0, scale, ox, oy),
  }
}
export type View = ReturnType<typeof fitView>

/** [from] moved towards [to] by [rate] of the way (per call), for a camera that eases. */
export function easeBox(from: Box, to: Box, rate: number): Box {
  return { x: from.x + (to.x - from.x) * rate, y: from.y + (to.y - from.y) * rate, w: from.w + (to.w - from.w) * rate, h: from.h + (to.h - from.h) * rate }
}

/** Runs [step] with the seconds passed, once a frame, while on the page; at most 0.1 s at once. */
export function useFrames(step: (seconds: number) => void) {
  let frame = 0
  let last = 0
  function tick(now: number) {
    frame = requestAnimationFrame(tick)
    const seconds = Math.min(0.1, Math.max(0, (now - last) / 1000))
    last = now
    try {
      step(seconds)
    } catch (error) {
      console.error(error)
    }
  }
  onMounted(() => {
    last = performance.now()
    frame = requestAnimationFrame(tick)
  })
  onBeforeUnmount(() => cancelAnimationFrame(frame))
}
