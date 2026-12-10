import { ref } from 'vue'

/**
 * Full screen for a game or the card table: the browser's own full screen where it has one for a
 * page (Android, desktops, iPads), and always the game alone over the app, without its bars, so an
 * iPhone gains room too. Leaving the browser's full screen (Esc, the back gesture) leaves both.
 */
export const fullscreen = ref(false)

type Prefixed = { webkitRequestFullscreen?: () => Promise<void> | void; webkitExitFullscreen?: () => Promise<void> | void; webkitFullscreenElement?: Element | null }

const element = () => document.fullscreenElement ?? (document as unknown as Prefixed).webkitFullscreenElement ?? null

function show(on: boolean) {
  fullscreen.value = on
  document.documentElement.classList.toggle('game-full', on)
}

let listening = false
function listen() {
  if (listening) return
  listening = true
  const changed = () => { if (!element() && fullscreen.value) show(false) }
  document.addEventListener('fullscreenchange', changed)
  document.addEventListener('webkitfullscreenchange', changed)
}

export async function enterFullscreen() {
  listen()
  show(true)
  const root = document.documentElement as HTMLElement & Prefixed
  try {
    if (root.requestFullscreen) await root.requestFullscreen({ navigationUI: 'hide' })
    else await root.webkitRequestFullscreen?.()
  } catch {
    // Not allowed here (e.g. an iPhone): the game alone over the app is still more room.
  }
}

export async function exitFullscreen() {
  show(false)
  if (!element()) return
  try {
    const page = document as Document & Prefixed
    if (page.exitFullscreen) await page.exitFullscreen()
    else await page.webkitExitFullscreen?.()
  } catch {
    // Already left.
  }
}

export function toggleFullscreen() {
  return fullscreen.value ? exitFullscreen() : enterFullscreen()
}
