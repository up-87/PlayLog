/**
 * The Grid, Kernel Quest's open land: 96 × 52 tiles walked over freely, drawn by hand (with a
 * script once, then kept as it is). Its parts and what opens the way between them:
 * the Boot Plaza with Sudo's booth and the Archivist's study, the Bazaar, the Junk Fields and the
 * Cache in the south-west (open from the start); the Archive in the north-west behind the red pegs
 * of the north-west gate, whose crystal stands in the data pool (the ping); the Firewall in the
 * north-east behind corrupted chips (fork bombs); and Kernel Isle in its ring of data, reached by
 * the ports (the pointer).
 *
 * The Grid's own tiles: m server roof  h server wall  n door  z stall.
 */
const ROWS = [
  '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
  '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
  '~~TTTTTTTTTT..TTTTTTTTT.TT..TTT.##www......................www##TTTTTTTTT.TTT.TTTT.TTTT...TTTT~~',
  '~~..............................##www......................www##..............................~~',
  '~~..................T...........##www.....mmmmmmmmmmmm.....www##..vvv........................T~~',
  '~~T..;..mmmmmmmmmm..............##www..F..mmmmmmmmmmmm..F..www##..vvv.........mmmmmmmm.......T~~',
  '~~T.....mmmmmmmmmm..,.TT........##www.....mmmmmmmmmmmm.....www##..vvv.........mmmmmmmm.......T~~',
  '~~T.....mmmmmmmmmm..............##www..;..mmmmmmmmmmmm.....www##..............mmmmmmmm........~~',
  '~~......hhhhhhhhhh..............##www.....hhhhhhhhhhhh.....www##..............hhhhhhhh.......T~~',
  '~~T.....hhhhEhhhhh..............##www,....hhhhhLLhhhhh.....www##..............hhhEhhhh........~~',
  '~~T.....................b.......##www......................www##.............................T~~',
  '~~..............................##wwwb.F..,.............F..www##..............................~~',
  '~~..................TTT.........##www......................www##....^^^......................T~~',
  '~~T..TT.............TTT.........##www...........o......,...www##..............................~~',
  '~~T.......................TT....##www......................www##..............................~~',
  '~~........b.....................##wwwwwwwwwwwwwwwwwwwwwwwwwwww##...................vvvvvvvvvvT~~',
  '~~T........................;....##wwwwwwwwwwwwwwwwwwwwwwwwwwww##......TTT..........vvvvvvvvvv.~~',
  '~~...........;......TT..........##.............p..............##......TTT..........vvvv..ovvvT~~',
  '~~T...b.....................b..;##.............p.o............##......TTT^.......o.vvvv.C.vvvT~~',
  '~~..............................##.............p..............##...................vvvv..bvvv.~~',
  '~~T...................,.T.......##.............p..............##......,............vvvvvvvvvv.~~',
  '~~############PPP#################...T.........p.........,....##...................vvvvvvvvvvT~~',
  '~~############...#################.T...........p..............##...................,.....,...T~~',
  '~~T............p...............................p..............##....................,........T~~',
  '~~.............p...............................p.T............##############RR################~~',
  '~~T..,.........p...............................p.....,........##############RR################~~',
  '~~T............p............TTT.......T........p.......T........................p.............~~',
  '~~...wwwwwwwwwww............TTT................p................................p............T~~',
  '~~T..wwww___wwww............TTT................p......................TTTT......p........,...T~~',
  '~~T..wwww_C_wwwwb..............................p.....................;TTTT......p............T~~',
  '~~T..wwww_J_wwww.....T.........................S......................TTTT......p............T~~',
  '~~T..wwwwwwwwwwwwwwwww==wwwwww........mmmmmmmm.p..mmmmmmmm......................p.............~~',
  '~~T..wwwwwwwwwwwwwwwww==wwwwww........mmmmmmmm.p..mmmmmmmm......................p............T~~',
  '~~T..wwwwwwwwwww......................hhhhhhhh.p..hhhhhhhh......z.z.z.z.........p.............~~',
  '~~T..wwwwwwwwwww......................hhhnhhhh.p..hhhnhhhh...........,..........p.............~~',
  '~~T............p.........................p.....p.....p..........................p.......,....T~~',
  '~~T............p.........................p.....p.....p............S.............p............T~~',
  '~~T.....pppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppp.............T~~',
  '~~T.....p...................................S.................................................~~',
  '~~T.#########..................................b....................,........................T~~',
  '~~..#########.......TTTT.............................................b.......................T~~',
  '~~T.####E####.......TTTT.....................................................................T~~',
  '~~T.................TTTT..................................TTTTT.......................#####...~~',
  '~~T...................#####...............................TTTTT.......................##E##..T~~',
  '~~T...T...............##E##..,............................TTTTT.........................R....T~~',
  '~~......................r....................................................................T~~',
  '~~T...........................TTTTTT............................TTTTT.................;.......~~',
  '~~............................TTTTTT............................TTTTT........................T~~',
  '~~T..........................................................................................T~~',
  '~~TTTTTT.T.TTTT.TTTTTTTTT.TT.TTTTTT.T..TTTT.T.T..T.TTTTTTTTT..TTTTTTT.TTT.TTTT.TT.TT..T...TTTT~~',
  '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
  '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
]

export const OVER_COLS = 96
export const OVER_ROWS = 52

export const SPOTS = {
  start: { col: 47, row: 38 },
  cacheDoor: { col: 8, row: 41 },
  archiveDoor: { col: 12, row: 9 },
  firewallDoor: { col: 81, row: 9 },
  kernelDoor: { col: 47, row: 9 },
  sudoDoor: { col: 41, row: 34 },
  studyDoor: { col: 53, row: 34 },
  junkCave: { col: 24, row: 44 },
  lostCave: { col: 88, row: 43 },
  orb: { col: 10, row: 30 },
  poolChest: { col: 10, row: 29 },
  pegs: { col: 15, row: 21 },
  chips: { col: 76, row: 24 },
  shorePort: { col: 49, row: 18 },
  islePort: { col: 48, row: 13 },
  ledgeChest: { col: 88, row: 18 },
  ledgePort: { col: 81, row: 18 },
  islandPort: { col: 89, row: 17 },
} as const

/** The Grid's rows, foes put in by the area's legend. */
export function buildGrid(): string[] {
  const rows = ROWS.map(line => [...line])
  for (const [col, row, digit] of FOES) rows[row]![col] = digit
  return rows.map(row => row.join(''))
}

/** Foes on the Grid: column, row, digit (1 bug  2 spam  3 worm  4 watcher  5 virus  6 crawler). */
const FOES: [number, number, string][] = [
  [20, 36, '1'], [30, 40, '1'], [60, 40, '1'], [70, 44, '2'], [40, 44, '2'], [12, 46, '1'], [52, 26, '2'],
  [26, 24, '3'], [40, 22, '3'], [55, 20, '1'],
  [8, 12, '4'], [20, 8, '3'], [26, 16, '5'], [10, 18, '2'], [24, 4, '1'],
  [70, 8, '5'], [86, 6, '4'], [74, 14, '3'], [90, 22, '5'], [68, 20, '2'],
  [40, 6, '6'], [55, 12, '6'],
]

export const badRows = () => ROWS.map((line, i) => [i, line.length] as const).filter(([, n]) => n !== OVER_COLS)
