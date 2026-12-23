/**
 * Thrill Acres' scenarios, chosen on its title screen and carried by the first letter of its code,
 * so a shared code brings its scenario along. Kept apart from the scenarios themselves, which are
 * big, because the games' registry (on the home page) needs only these.
 */
export const SCENARIO_CODES = { free: 'F', lakeshore: 'S', pier: 'P', gardens: 'G', boardwalk: 'B', frontier: 'W', kingdom: 'K' } as const
export type ScenarioId = keyof typeof SCENARIO_CODES
export const SCENARIO_IDS = Object.keys(SCENARIO_CODES) as ScenarioId[]
export const SCENARIO_ICONS: Record<ScenarioId, string> = { free: '🌳', lakeshore: '🏖️', pier: '🎡', gardens: '🏮', boardwalk: '🌊', frontier: '🤠', kingdom: '🏰' }

/** The scenario [seed] begins with, if it does. */
export const chosenScenario = (seed: string): ScenarioId | undefined => (seed.length >= 6 ? SCENARIO_IDS.find(id => SCENARIO_CODES[id] === seed[0]) : undefined)
/** A new code for [scenario], from [random] characters. */
export const scenarioCode = (scenario: ScenarioId, random: string) => SCENARIO_CODES[scenario] + random.slice(0, 5)
