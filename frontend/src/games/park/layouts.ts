import type { CoasterType } from './coaster'

/**
 * Coasters designed ready to build, at least one for each kind: a station placed, the whole track
 * laid at once for its price. Each is written in the words of [readTrack] and heads off from its
 * station to the right of the way it faces; its name is in games.json under park.layouts.<id>.
 * A test builds each on open land, and checks it closes, runs and rates as its kind should.
 */
export type Layout = { id: string; type: CoasterType; track: string }

export const LAYOUTS: readonly Layout[] = [
  { id: 'meadowHopper', type: 'family', track: 'u 3s d s d 3s u br r2 r2 bn s u s d d s u s u d d u 2s br r2 r2 bn' },
  { id: 'squirrelRun', type: 'family', track: 'u 3s d 2s br r1 r1 bn d 3s u u d d u b br r1 r1 bn' },
  { id: 'goldRush', type: 'mine', track: 'u 3s d s d s u br r2 bn d s u u d d u br r2 bn s u d d u 7s br r2 bn u s d d s u s br r2 bn' },
  { id: 'canyonExpress', type: 'mine', track: 'u 2s d s d 2s u bl l2 bn u d d u bl l2 bn ^ u s d s d s u 5s bl l2 bn u d d u bl l2 bn' },
  { id: 'cheeseChase', type: 'mouse', track: 'u 6s d s r1 r1 d u b l1 l1 d u b r1 r1 s d d u u 3b 4s r2 r2' },
  { id: 'zigzagAttic', type: 'mouse', track: 'u 5s d r1 r1 l1 l1 d d u u 2b r1 r1 d u 12s 2b r2 r2' },
  { id: 'timberTwister', type: 'wooden', track: 'u u s d d br r3 bn d d s u u br r3 bn u d d u 4s br r3 bn 9s br r3 bn' },
  { id: 'lumberMill', type: 'wooden', track: 'u u s d d br r2 r2 bn d d s u u b b b br r2 r2 bn' },
  { id: 'oldThunder', type: 'wooden', track: 'u u s d d bl l3 bn d d s u u u d d u bl l3 bn 12s bl l3 bn u d d u 9s bl l3 bn' },
  { id: 'corkscrewJunction', type: 'looping', track: 'u u 2s d d br r3 bn d d 2s u u o br r3 bn cr 7s cl br r3 bn u d d u 4s br r3 bn' },
  { id: 'steelLoop', type: 'looping', track: 'u u 2s d d d d 2s u u o br r3 r3 bn cr cl u d d u 11s br r3 r3 bn' },
  { id: 'danglingDragon', type: 'inverted', track: 'u u 2s d d bl l3 bn d d 2s u u o bl l3 bn cl s cr 6s bl l3 bn u d d u 4s bl l3 bn' },
  { id: 'freeFallFlyer', type: 'inverted', track: 'u u 2s d d d d 2s u u bl l3 l3 bn o cl cr u d d u 7s bl l3 l3 bn' },
  { id: 'rocketRidge', type: 'launched', track: 'x x x u u 2s d d br r3 bn d d 2s u u o br r3 bn cr 10s cl br r3 bn u d d u 4s br r3 bn' },
  { id: 'lightningLaunch', type: 'launched', track: '3x u u 2s d d d d 2s u u o br r3 r3 bn cr cl u d d u 14s br r3 r3 bn' },
  { id: 'skylineGiant', type: 'hyper', track: 'u u s d d br r3 bn d d s u u br r3 bn 16s br r3 bn u d d u s br r3 bn' },
  { id: 'skyShuttle', type: 'hyper', track: 'u u 2s d d br r3 r3 bn d d 2s u u s b b br r3 r3 bn' },
]

export const layoutsOf = (type: CoasterType) => LAYOUTS.filter(layout => layout.type === type)
