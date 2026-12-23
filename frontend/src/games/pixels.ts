import { onBeforeUnmount, onMounted, watch, type Ref } from 'vue'

/** Draws [rows] of pixels with its top left at [left], [top]; a letter is a colour, a dot is nothing. */
export function sprite(context: CanvasRenderingContext2D, rows: readonly string[], left: number, top: number, colors: Record<string, string>) {
  left = Math.round(left)
  top = Math.round(top)
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const color = colors[row[x]!]
      if (!color) continue
      context.fillStyle = color
      context.fillRect(left + x, top + y, 1, 1)
    }
  })
}

/** A colour of the app's theme, as CSS has it now. */
export function themeColor(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888'
}

/**
 * A screen of [width] × [height] pixels for a pixel game: [paint] draws on a canvas that size, shown
 * enlarged without smoothing, as large as the game's panel lets it be with [reserve] CSS pixels left
 * for what is around it (or as much as [reserve] says now, for room that comes and goes; call fit then).
 */
export function usePixelScreen(canvas: Ref<HTMLCanvasElement | null>, wide: number | ((room: number) => number), height: number, reserve: number | (() => number), paint: (context: CanvasRenderingContext2D) => void) {
  // A screen whose width follows the window: [wide] gives the width for the room there is, in the screen's pixels.
  let width = typeof wide === 'function' ? wide(height) : wide
  const buffer = document.createElement('canvas')
  buffer.width = width
  buffer.height = height
  let observer: ResizeObserver | undefined

  function fit() {
    const element = canvas.value
    if (!element?.parentElement) return
    const area = element.closest<HTMLElement>('[data-game-area]')
    const given = typeof reserve === 'function' ? reserve() : reserve
    const room = Math.max(120, (area?.clientHeight || window.innerHeight * 0.7) - Math.min(given, area ? measuredReserve(element, area) : given))
    const across = element.parentElement.clientWidth
    if (typeof wide === 'function') {
      // As high as the room lets it be, then as many pixels across as fit at that scale.
      let tall = room / height
      if (tall >= 2) tall = Math.floor(tall * 2) / 2
      const w = wide(Math.floor(across / tall))
      if (w !== width) {
        width = w
        buffer.width = w
      }
    }
    let scale = Math.min(across / width, room / height)
    if (scale >= 2) scale = Math.floor(scale * 2) / 2
    const ratio = window.devicePixelRatio || 1
    element.style.width = `${Math.floor(width * scale)}px`
    element.style.height = `${Math.floor(height * scale)}px`
    element.width = Math.round(width * scale * ratio)
    element.height = Math.round(height * scale * ratio)
    draw()
  }

  /**
   * The room what is around the canvas takes, as laid out now: the game's height without the
   * canvas, the panel's padding, and a little for the hard shadow. Larger than it really is for a
   * game that fills the panel's height (then the reserve the game gave is used), never smaller.
   */
  function measuredReserve(element: HTMLCanvasElement, area: HTMLElement) {
    const game = [...area.children].find(child => child.contains(element))
    if (!game) return Infinity
    const style = getComputedStyle(area)
    const measured = game.getBoundingClientRect().height - element.getBoundingClientRect().height + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom) + 8
    return Number.isFinite(measured) && game.getBoundingClientRect().height > 0 ? measured : Infinity
  }

  function draw() {
    const element = canvas.value
    const context = buffer.getContext('2d')
    const screen = element?.getContext('2d')
    if (!context || !screen) return
    paint(context)
    screen.imageSmoothingEnabled = false
    screen.clearRect(0, 0, element!.width, element!.height)
    screen.drawImage(buffer, 0, 0, element!.width, element!.height)
  }

  /** Where on the screen, in its pixels, a pointer is. */
  function toScreen(clientX: number, clientY: number) {
    const box = canvas.value!.getBoundingClientRect()
    return { x: ((clientX - box.left) / box.width) * width, y: ((clientY - box.top) / box.height) * height }
  }

  function attach(element: HTMLCanvasElement) {
    observer?.disconnect()
    observer = new ResizeObserver(fit)
    observer.observe(element.parentElement!)
    const area = element.closest('[data-game-area]')
    if (area) {
      observer.observe(area)
      // The game around the canvas too: what comes and goes in it (a touch pad, a bar) changes the room left.
      const game = [...area.children].find(child => child.contains(element))
      if (game && game !== element.parentElement) observer.observe(game)
    }
    fit()
  }
  // The canvas may come later, or come and go (a game showing a map or a menu first): the screen follows it.
  onMounted(() => {
    if (canvas.value) attach(canvas.value)
  })
  watch(canvas, element => (element ? attach(element) : observer?.disconnect()), { flush: 'post' })
  onBeforeUnmount(() => observer?.disconnect())

  return { draw, toScreen, fit }
}
