import type { CoasterType } from './coaster'

/**
 * Coasters designed ready to build, at least one for each kind: a station placed, the whole track
 * laid at once for its price. Laid out as real ones are: a lift that turns at its top, drops into
 * climbing banked turns that shed the speed, hills for airtime, and a brake run before the last turn;
 * most run to 500 m or more, as a real coaster of the kind would. Each is written in the words of [readTrack] and heads off from its
 * station to the right of the way it faces; its name is in games.json under park.layouts.<id>.
 * A test builds each on open land, and checks it closes, runs and rates as its kind should.
 */
export type Layout = { id: string; type: CoasterType; track: string }

export const LAYOUTS: readonly Layout[] = [
  { id: 'meadowHopper', type: 'family', track: '6s ^ u 3s d br r2 bn d 3s u u d d u u s d br r2 bn d s u u d d u u d d u u s d br r2 bn d s u u d d u 4s b br r2 bn' },
  { id: 'squirrelRun', type: 'family', track: '2s ^ u 3s d br r2 bn d 3s u u d d u u s d br r2 bn d s u u d d u u s d br r2 bn d s u 8s b br r2 bn' },
  { id: 'goldRush', type: 'mine', track: 'u 3s d s d s u br r2 bn d s u u d d u br r2 bn s u d d u 7s br r2 bn u s d d s u s br r2 bn' },
  { id: 'silverVein', type: 'mine', track: '7s ^ u 4s d bl l3 bn d 4s u u d d u u 2s d bl l2 bn d 2s u bl l2 bn br r2 bn u d d u u 2s d bl l3 bn d 2s u 3s b bl l3 bn' },
  { id: 'canyonExpress', type: 'mine', track: 'u 2s d s d 2s u bl l2 bn u d d u bl l2 bn ^ u s d s d s u 5s bl l2 bn u d d u bl l2 bn' },
  { id: 'badlandsRun', type: 'mine', track: '6s ^ u 4s d 2s d u bl l3 bn d 3s u u d d u u 3s d bl l3 bn d 3s u u d d u bl l2 bn br r2 bn u 2s d bl l3 bn d 2s u 5s b bl l2 bn' },
  { id: 'cheeseChase', type: 'mouse', track: '^ u 6s d s r1 r1 s l1 l1 s r1 r1 s l1 l1 s r1 d 3s u b r1 8s d 2s u b r1 8s b r2' },
  { id: 'zigzagAttic', type: 'mouse', track: '^ u 6s d s r1 r1 s l1 l1 s r1 r1 s l1 l1 s r1 d 2s u b r1 d 3s u u d d u 3s b r1 7s b r2' },
  { id: 'timberTwister', type: 'wooden', track: 'u u s d d br r3 bn d d s u u br r3 bn u d d u 4s br r3 bn 9s br r3 bn' },
  { id: 'grizzlyRidge', type: 'wooden', track: '12s ^ u u s d d br r3 bn d d s u u 5s u d d u u br r3 bn d u d d d u u u d d u u br r3 bn d u d d d u u u d d u 2b br r3 bn' },
  { id: 'lumberMill', type: 'wooden', track: 'u u s d d br r2 r2 bn d d s u u b b b br r2 r2 bn' },
  { id: 'oldThunder', type: 'wooden', track: '7s ^ u u s d d br r4 bn d d s u u u d d u u br r4 bn d d d u s u u u d d br r4 bn d d u u u d d u s 2b br r4 bn' },
  { id: 'corkscrewJunction', type: 'looping', track: '6s ^ u u 2s d d br r4 bn d d 2s u u o u d d u u br r4 bn d d d u s u cr cl u br r4 bn d d d u s u 9s 2b br r4 bn' },
  { id: 'steelLoop', type: 'looping', track: '3s ^ u u 2s d d br r4 bn d d 2s u u o u u d d br r4 bn d d u u cr cl u br r4 bn d d d u s u 7s 2b br r4 bn' },
  { id: 'danglingDragon', type: 'inverted', track: '6s ^ u u 2s d d bl l4 bn d d 2s u u o u d d u u bl l4 bn d d d u s u cl cr u bl l4 bn d d d u s u 9s 2b bl l4 bn' },
  { id: 'freeFallFlyer', type: 'inverted', track: '6s ^ u u 2s d d bl l4 bn d d 2s u u o u d d u u bl l4 bn d d d u s u cl cr u bl l4 bn d d d u s u o 7s 2b bl l4 bn' },
  { id: 'rocketRidge', type: 'launched', track: '3s 3x u u 2s d d br r4 bn d d 2s u u o u d d u u br r4 bn d d d u s u cr cl u br r4 bn d d d u s u 9s 2b br r4 bn' },
  { id: 'lightningLaunch', type: 'launched', track: '3x u u s d d d d s u u br r4 bn o u d d u u br r4 bn d d d u s u cr cl u d d u s br r3 bn u d d u 3s 3b br r4 bn' },
  { id: 'skylineGiant', type: 'hyper', track: '3s ^ u u 4s d d br r4 bn d d 4s u u u s br r4 bn 2s d d d u u u 2s br r4 bn s d d d u u 2s b b br r4 bn' },
  { id: 'skyShuttle', type: 'hyper', track: '6s ^ u u 3s d d br r4 bn d d 3s u u 5s u br r4 bn d u d d d u u u br r4 bn d u d d d u u 2b br r4 bn' },
]

export const layoutsOf = (type: CoasterType) => LAYOUTS.filter(layout => layout.type === type)
