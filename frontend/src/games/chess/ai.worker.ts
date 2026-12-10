import { computerMove } from './ai'

/** Thinks for the computer off the page's thread, so the board stays smooth meanwhile. */
self.onmessage = (event: MessageEvent) => {
  const { position, level, seed } = event.data
  self.postMessage(computerMove(position, level, seed))
}
