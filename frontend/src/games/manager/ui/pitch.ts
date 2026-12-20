import { FORMATIONS, type Formation } from '../model'

/** Where a formation's places stand on a pitch drawn upright, our goal at the bottom: x and y in percent. */
export function slotPlaces(formation: Formation): { x: number; y: number }[] {
  const [df, mf, fw] = FORMATIONS[formation]
  const line = (count: number, y: number) => Array.from({ length: count }, (_, index) => ({ x: ((index + 1) / (count + 1)) * 100, y }))
  return [{ x: 50, y: 90 }, ...line(df, 70), ...line(mf, 46), ...line(fw, 20)]
}
