/**
 * Whether the next game's page skips its title screen: a new game asked for from the game itself
 * (another deal, a code, a stage) starts at once; arriving from elsewhere shows the title.
 */
let skip = false
export function skipNextTitle() { skip = true }
export function takeTitleSkip(): boolean {
  const was = skip
  skip = false
  return was
}
