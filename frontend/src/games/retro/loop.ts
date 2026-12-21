import { onBeforeUnmount, onMounted, type Ref } from 'vue'

/** The step of the retro games: 60 a second, the same on every screen. */
export const STEP = 1 / 60

/**
 * Runs [step] 60 times a second of play and [draw] once a frame, while the game is on the page.
 * Nothing moves while [paused]; a long pause (a tab in the background) does not leap ahead.
 */
export function useFixedLoop(step: () => void, draw: () => void, paused: Readonly<Ref<boolean>>) {
  let frame = 0
  let last = 0
  let owed = 0
  function tick(now: number) {
    frame = requestAnimationFrame(tick)
    const seconds = Math.min(0.1, Math.max(0, (now - last) / 1000))
    last = now
    if (!paused.value) {
      owed += seconds
      let steps = 0
      while (owed >= STEP && steps < 6) {
        try {
          step()
        } catch (error) {
          console.error(error)
        }
        owed -= STEP
        steps++
      }
      if (steps === 6) owed = 0
    }
    try {
      draw()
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
