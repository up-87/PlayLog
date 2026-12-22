/**
 * Firewall Defense's stages, chosen on its title screen and carried by the first letter of its
 * code, so a shared code brings its stage along and each stage keeps high scores of its own. Each
 * has wires of its own, as corners joined by straight runs, all ending at the server; "random" has
 * one dealt from the seed, as codes from before do.
 */
export type StageId = 'home' | 'office' | 'datacenter' | 'backbone' | 'cloud' | 'random'

/** Each stage's wires, and its packets' toughness, to even out how hard its wires make it. */
export const STAGES: Record<StageId, { code: string; icon: string; wires?: readonly (readonly [number, number])[][]; toughness: number }> = {
  home: { code: 'H', icon: '🏠', wires: [[[0, 1], [10, 1], [10, 4], [3, 4], [3, 7], [13, 7]]], toughness: 1 },
  office: { code: 'W', icon: '🏢', wires: [[[0, 1], [4, 1], [4, 4], [13, 4]], [[0, 7], [4, 7], [4, 4], [13, 4]]], toughness: 0.7 },
  datacenter: { code: 'D', icon: '🗄️', wires: [[[0, 4], [4, 4], [4, 1], [9, 1], [9, 4], [13, 4]], [[0, 4], [4, 4], [4, 7], [9, 7], [9, 4], [13, 4]]], toughness: 0.62 },
  backbone: { code: 'B', icon: '🌀', wires: [[[0, 0], [13, 0], [13, 8], [0, 8], [0, 2], [11, 2], [11, 6], [2, 6], [2, 4], [8, 4]]], toughness: 1.1 },
  cloud: { code: 'C', icon: '☁️', wires: [[[0, 2], [8, 2], [8, 6], [13, 6]], [[4, 0], [4, 6], [8, 6], [13, 6]]], toughness: 0.72 },
  random: { code: 'R', icon: '🎲', toughness: 1 },
}
export const STAGE_IDS = Object.keys(STAGES) as StageId[]

/** The stage [seed] begins with, if it does. */
export const chosenStage = (seed: string): StageId | undefined => (seed.length >= 6 ? STAGE_IDS.find(id => STAGES[id].code === seed[0]) : undefined)
/** The stage [seed] plays: a code from before has a wire dealt. */
export const stageOf = (seed: string): StageId => chosenStage(seed) ?? 'random'
/** A new code for [stage], from [random] characters. */
export const stageCode = (stage: StageId, random: string) => STAGES[stage].code + random.slice(0, 5)
