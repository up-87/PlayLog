import { newSeed } from '../random'

/**
 * Fowl Play's place and time of day, chosen on its title screen and carried by the first two
 * characters of its code, so a shared code brings them along and each pair keeps high scores of its
 * own. A code from before, or one typed that begins otherwise, has them dealt from the seed instead.
 */
export const PLACE_CODES = { country: 'F', seaside: 'S', city: 'C' } as const
export const TIME_CODES = { morning: 'M', noon: 'D', evening: 'E', night: 'N' } as const
export type Place = keyof typeof PLACE_CODES
export type Daytime = keyof typeof TIME_CODES
export const PLACES = Object.keys(PLACE_CODES) as Place[]
export const DAYTIMES = Object.keys(TIME_CODES) as Daytime[]

const byCode = <T extends string>(codes: Record<T, string>, code: string | undefined) => (Object.keys(codes) as T[]).find(key => codes[key] === code)

/** The place and time [seed] carries, if it begins with them. */
export function chosenBy(seed: string): { place: Place; time: Daytime } | undefined {
  const place = byCode(PLACE_CODES, seed[0])
  const time = byCode(TIME_CODES, seed[1])
  return seed.length >= 6 && place && time ? { place, time } : undefined
}

/** A new code for [place] at [time]. */
export function codeFor(place: Place, time: Daytime): string {
  return PLACE_CODES[place] + TIME_CODES[time] + newSeed().slice(0, 4)
}
