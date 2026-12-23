import type { SoundName } from '../retro/sound'
import type { FoeId, Ground, HeroId, ItemId, WispId } from './data'
import type { Dir, LookId, MapId } from './world'

/**
 * Wellsong's story, scene by scene. A scene is a list of steps the field carries out in turn: lines
 * said (keys under `wells.story.`), people walking, battles, flags, people joining.
 */
export type Cmd =
  | { say: readonly string[]; who?: LookId }
  | { move: string; path: readonly (readonly [Dir, number])[] }
  | { face: string; dir: Dir }
  | { wait: number }
  | { spawn: string; look: LookId; x: number; y: number; dir?: Dir }
  | { remove: string }
  | { flag: string }
  | { join: HeroId }
  | { wisp: WispId }
  | { battle: readonly FoeId[]; ground?: Ground; ally?: 'saffra' }
  | { shake: number }
  | { flash: number }
  | { sound: SoundName }
  | { fx: 'burst' | 'sparkle' | 'smoke' | 'heal' | 'wispJoin' | 'glint'; at: string; color?: string }
  | { bubble: string; at: string }
  | { warp: readonly [MapId, number, number, Dir] }
  | { place: readonly [number, number, Dir] }
  | { heal: true }
  | { notice: string }
  | { rest: readonly [number, number] }
  | { push: Dir }
  | { if: string; then: readonly Cmd[]; else?: readonly Cmd[] }
  | { gold: number }
  | { item: ItemId; count: number }
  | { end: true }

const STONE = '#e0a040'
const FLAME = '#ff5a3c'
const GALE = '#b48cff'
const TIDE = '#4cc8ff'

export const SCENES: Record<string, readonly Cmd[]> = {
  // ── Prologue: the night of the storm ──
  wake: [
    { wait: 0.6 },
    { shake: 0.8 },
    { flash: 0.6 },
    { wait: 0.5 },
    { bubble: '!', at: 'hero' },
    { wait: 0.6 },
    { say: ['wake1', 'wake2'] },
    { say: ['wake3'], who: 'nell' },
    { flag: 'woke' },
  ],
  nellNight: [{ say: ['nellNight1', 'nellNight2'], who: 'nell' }],
  notYet: [{ say: ['notYet'], who: 'rowan' }, { push: 'left' }],
  brannJoins: [
    { say: ['brann1', 'brann2'], who: 'brann' },
    { bubble: '...', at: 'brannNight' },
    { wait: 0.6 },
    { say: ['brann3'], who: 'brann' },
    { fx: 'burst', at: 'brannNight', color: FLAME },
    { sound: 'fire' },
    { wait: 0.6 },
    { say: ['brann4', 'brann5'], who: 'brann' },
    { remove: 'brannNight' },
    { join: 'brann' },
    { say: ['brannKindle'] },
  ],
  sealScene: [
    { spawn: 'saffra', look: 'saffra', x: 10, y: 1, dir: 'down' },
    { spawn: 'corvin', look: 'corvin', x: 13, y: 2, dir: 'down' },
    { spawn: 'tamsin', look: 'tamsin', x: 8, y: 3, dir: 'right' },
    { spawn: 'grunt1', look: 'grunt', x: 8, y: 1, dir: 'down' },
    { spawn: 'grunt2', look: 'grunt', x: 14, y: 3, dir: 'left' },
    { wait: 0.3 },
    { bubble: '!', at: 'hero' },
    { wait: 0.5 },
    { say: ['seal1'], who: 'saffra' },
    { say: ['seal2'], who: 'tamsin' },
    { fx: 'burst', at: 'saffra', color: STONE },
    { sound: 'item' },
    { say: ['seal3', 'seal4'], who: 'saffra' },
    { say: ['seal5'], who: 'brann' },
    { say: ['seal6'], who: 'corvin' },
    { move: 'corvin', path: [['left', 1]] },
    { shake: 1.2 },
    { flash: 1 },
    { wait: 0.8 },
    { fx: 'sparkle', at: 'hero', color: STONE },
    { sound: 'secret' },
    { say: ['seal7', 'seal8'] },
    { flag: 'shift' },
    { notice: 'learnedShift' },
    { say: ['seal9', 'seal10'], who: 'saffra' },
    { say: ['seal11'], who: 'corvin' },
    { flag: 'sealSeen' },
    { shake: 1 },
    { wait: 0.6 },
    { fx: 'burst', at: 'saffra', color: FLAME },
    { fx: 'burst', at: 'corvin', color: FLAME },
    { flash: 0.8 },
    { remove: 'saffra' },
    { remove: 'corvin' },
    { wait: 0.4 },
    { say: ['seal12'], who: 'grunt' },
    { battle: ['grunt', 'grunt'] },
    { remove: 'grunt1' },
    { remove: 'grunt2' },
    { move: 'tamsin', path: [['right', 1]] },
    { say: ['seal13', 'seal14', 'seal15', 'seal16', 'seal17'], who: 'tamsin' },
    { say: ['seal18'], who: 'brann' },
    { say: ['seal19'], who: 'tamsin' },
  ],
  sanctumExit: [
    { flag: 'sanctumDone' },
    { warp: ['hollin', 12, 13, 'up'] },
    { wait: 0.8 },
    { say: ['dawn1', 'dawn2', 'dawn3', 'dawn4'], who: 'tamsin' },
    { gold: 100 },
    { item: 'herb', count: 3 },
    { notice: 'dawnGift' },
    { say: ['dawn5'], who: 'tamsin' },
    { say: ['dawn6'], who: 'brann' },
    { rest: [11, 12] },
  ],
  tamsinDawn: [{ say: ['tamsinAgain1', 'tamsinAgain2'], who: 'tamsin' }],

  // ── The Whisperwood ──
  thornmaw: [
    { say: ['thorn1'], who: 'kestrel' },
    { say: ['thorn2'], who: 'brann' },
    { say: ['thorn3'], who: 'kestrel' },
    { battle: ['thornmaw'] },
    { remove: 'thornmaw' },
    { fx: 'smoke', at: 'kestrelTrapped', color: '#4a8a3a' },
    { wait: 0.4 },
    { move: 'kestrelTrapped', path: [['down', 2]] },
    { say: ['thorn4', 'thorn5', 'thorn6', 'thorn7'], who: 'kestrel' },
    { say: ['thorn8'], who: 'brann' },
    { say: ['thorn9', 'thorn10'], who: 'kestrel' },
    { remove: 'kestrelTrapped' },
    { join: 'kestrel' },
    { say: ['kestrelArts'] },
    { say: ['thorn11'], who: 'kestrel' },
    { say: ['thorn12'], who: 'brann' },
  ],

  // ── Skyreach and the Gale Tower ──
  skyArrive: [
    { flag: 'skyArrive' },
    { wait: 0.3 },
    { say: ['skyA1'], who: 'kestrel' },
    { say: ['skyA2'], who: 'brann' },
    { say: ['skyA3'], who: 'kestrel' },
  ],
  oriel: [
    {
      if: 'skyreachDone',
      then: [{ say: ['orielAfter1', 'orielAfter2', 'orielAfter3'], who: 'oriel' }, { say: ['orielAfter4'], who: 'kestrel' }, { flag: 'orielThanked' }],
      else: [{
        if: 'orielMet',
        then: [{ say: ['orielWait'], who: 'oriel' }],
        else: [
          { bubble: '!', at: 'oriel' },
          { say: ['oriel1'], who: 'kestrel' },
          { say: ['oriel2', 'oriel3', 'oriel4'], who: 'oriel' },
          { say: ['oriel5'], who: 'rowan' },
          { say: ['oriel6', 'oriel7'], who: 'oriel' },
          { say: ['oriel8'], who: 'kestrel' },
          { say: ['oriel9'], who: 'oriel' },
          { flag: 'orielMet' },
        ],
      }],
    },
  ],
  towerEnter: [
    { flag: 'towerEnter' },
    { shake: 0.3 },
    { say: ['tower1'], who: 'kestrel' },
    { say: ['tower2'], who: 'brann' },
  ],
  rocFight: [
    { shake: 0.8 },
    { flash: 0.4 },
    { say: ['roc1'], who: 'kestrel' },
    { sound: 'boss' },
    { battle: ['tempestRoc'], ground: 'peak' },
    { flash: 1 },
    { shake: 0.5 },
    { say: ['roc2'] },
    { say: ['roc3'], who: 'kestrel' },
    { fx: 'heal', at: 'hero', color: '#c8b8ff' },
    { wait: 0.6 },
    { say: ['roc4'] },
    { flag: 'skyreachDone' },
    { notice: 'galeCalmed' },
    { say: ['roc5'], who: 'rowan' },
    { say: ['roc6'], who: 'kestrel' },
  ],

  // ── Saltmere ──
  miraMeets: [
    { say: ['mira1', 'mira2', 'mira3'], who: 'mira' },
    { say: ['mira4'], who: 'kestrel' },
    { say: ['mira5'], who: 'oren' },
    { say: ['mira6', 'mira7'], who: 'mira' },
    { remove: 'mira' },
    { join: 'mira' },
    { say: ['miraArts'] },
  ],
  oren: [
    {
      if: 'truth',
      then: [{ say: ['orenAfter'], who: 'oren' }],
      else: [{ say: ['orenBefore1', 'orenBefore2'], who: 'oren' }],
    },
  ],
  grottoEcho: [{ say: ['echo1'], who: 'mira' }, { say: ['echo2'], who: 'kestrel' }, { flag: 'grottoEcho' }],
  corvinFight: [
    { face: 'corvinBoss', dir: 'down' },
    { say: ['corvin1'], who: 'corvin' },
    { say: ['corvin2'], who: 'mira' },
    { say: ['corvin3', 'corvin4'], who: 'corvin' },
    { battle: ['corvin'] },
    { say: ['corvin5', 'corvin6'], who: 'corvin' },
    { fx: 'burst', at: 'corvinBoss', color: STONE },
    { flash: 0.6 },
    { remove: 'corvinBoss' },
    { flag: 'grottoDone' },
    { say: ['corvin7'], who: 'mira' },
    { warp: ['temple', 7, 4, 'up'] },
    { wait: 0.7 },
    { say: ['truth1', 'truth2', 'truth3'], who: 'oren' },
    { say: ['truth4'], who: 'brann' },
    { say: ['truth5'], who: 'oren' },
    { say: ['truth6'], who: 'kestrel' },
    { say: ['truth7'], who: 'oren' },
    { say: ['truth8', 'truth9'], who: 'mira' },
    { flag: 'truth' },
    { heal: true },
  ],

  // ── Cindral ──
  wardenFight: [
    { say: ['warden1'] },
    { shake: 0.6 },
    { battle: ['cinderWarden'] },
    { remove: 'warden' },
    { flag: 'warden' },
  ],
  saffraFight: [
    { say: ['saffra1'], who: 'saffra' },
    { say: ['saffra2'], who: 'mira' },
    { say: ['saffra3', 'saffra4'], who: 'saffra' },
    { battle: ['saffra'] },
    { say: ['saffra5'], who: 'saffra' },
    { flash: 1 },
    { sound: 'boss' },
    { spawn: 'ilvane', look: 'ilvane', x: 17, y: 1, dir: 'down' },
    { wait: 0.6 },
    { say: ['ilvane1'], who: 'ilvane' },
    { say: ['saffra6'], who: 'saffra' },
    { say: ['ilvane2'], who: 'ilvane' },
    { fx: 'burst', at: 'saffraBoss', color: '#c8a8ff' },
    { fx: 'burst', at: 'hero', color: '#c8a8ff' },
    { shake: 0.6 },
    { say: ['ilvane3'], who: 'mira' },
    { move: 'corvinCindral', path: [['right', 1]] },
    { say: ['ilvane4'], who: 'corvin' },
    { flash: 1.2 },
    { shake: 1 },
    { remove: 'corvinCindral' },
    { spawn: 'corvinDown', look: 'corvin', x: 17, y: 3, dir: 'up' },
    { say: ['ilvane5', 'ilvane6'], who: 'ilvane' },
    { fx: 'burst', at: 'ilvane', color: '#c8a8ff' },
    { flash: 0.8 },
    { remove: 'ilvane' },
    { wait: 0.5 },
    { say: ['saffra7', 'saffra8', 'saffra9', 'saffra10'], who: 'saffra' },
    { flag: 'emberGate' },
    { notice: 'gateToken' },
    { say: ['saffra11'], who: 'kestrel' },
    { flag: 'cindralDone' },
    { remove: 'corvinDown' },
    { remove: 'saffraBoss' },
  ],

  // ── Dunmere and the Glass Spire ──
  saffraHome: [
    { face: 'saffraHome', dir: 'left' },
    { bubble: '!', at: 'saffraHome' },
    { wait: 0.4 },
    { say: ['home1', 'home2', 'home3'], who: 'saffra' },
    { say: ['home4'], who: 'mira' },
    { say: ['home5', 'home6'], who: 'saffra' },
    { say: ['home7'], who: 'kestrel' },
    { say: ['home8'], who: 'brann' },
    { say: ['home9'], who: 'saffra' },
    { flag: 'dunmereMet' },
  ],
  saffraWait: [{ say: ['saffraWait1'], who: 'saffra' }],
  spireEnter: [
    { flag: 'spireEnter' },
    { wait: 0.3 },
    { say: ['spire1'], who: 'kestrel' },
    { say: ['spire2'], who: 'mira' },
    { say: ['spire3'], who: 'rowan' },
  ],
  journal: [
    { say: ['journal1', 'journal2', 'journal3', 'journal4'] },
    { say: ['journal5'], who: 'kestrel' },
    { say: ['journal6'], who: 'brann' },
    { flag: 'journalRead' },
  ],
  prismFight: [
    { face: 'prism', dir: 'down' },
    { flash: 0.5 },
    { say: ['prism1', 'prism2'], who: 'ilvane' },
    { say: ['prism3'], who: 'mira' },
    { shake: 0.6 },
    { battle: ['prismWarden'], ground: 'spire' },
    { fx: 'burst', at: 'prism', color: '#9af4ff' },
    { sound: 'boss' },
    { flash: 1 },
    { remove: 'prism' },
    { shake: 0.8 },
    { say: ['prism4'] },
    { flag: 'wardDown' },
    { notice: 'wardFallen' },
    { spawn: 'saffraSpire', look: 'saffra', x: 11, y: 13, dir: 'up' },
    { move: 'saffraSpire', path: [['up', 2]] },
    { say: ['prism5', 'prism6'], who: 'saffra' },
    { say: ['prism7'], who: 'kestrel' },
    { say: ['prism8'], who: 'saffra' },
    { fx: 'heal', at: 'hero', color: '#ff8a3a' },
    { heal: true },
    { move: 'saffraSpire', path: [['down', 3]] },
    { remove: 'saffraSpire' },
  ],
  wardSeen: [
    {
      if: 'wardSeenOnce',
      then: [{ say: ['ward3'], who: 'kestrel' }],
      else: [{ say: ['ward1'], who: 'kestrel' }, { if: 'dunmereMet', then: [{ say: ['ward2b'], who: 'brann' }], else: [{ say: ['ward2'], who: 'brann' }] }, { flag: 'wardSeenOnce' }],
    },
    { push: 'down' },
  ],

  // ── The Crown ──
  saffraCrown: [
    { say: ['crown1', 'crown2', 'crown3'], who: 'saffra' },
    { say: ['crown4'], who: 'brann' },
    { say: ['crown5'], who: 'saffra' },
    { remove: 'saffraCrown' },
    { flag: 'saffraJoined' },
    { notice: 'saffraAlly' },
  ],
  ilvaneFight: [
    { say: ['final1', 'final2'], who: 'ilvane' },
    { say: ['final3'], who: 'kestrel' },
    { say: ['final4'], who: 'ilvane' },
    { say: ['final5'], who: 'saffra' },
    { battle: ['ilvane'], ally: 'saffra' },
    { say: ['final6'], who: 'ilvane' },
    { shake: 1.6 },
    { flash: 1.4 },
    { sound: 'boss' },
    { say: ['final7'], who: 'ilvane' },
    { fx: 'heal', at: 'hero', color: '#ff8a3a' },
    { heal: true },
    { battle: ['hollowWell'], ground: 'void', ally: 'saffra' },
    { remove: 'ilvaneBoss' },
    { flag: 'crownDone' },
    { say: ['end1'] },
    { say: ['end2'], who: 'saffra' },
    { say: ['end3'], who: 'mira' },
    { fx: 'sparkle', at: 'hero', color: STONE },
    { sound: 'heart' },
    { wait: 0.4 },
    { fx: 'burst', at: 'hero', color: FLAME },
    { sound: 'fire' },
    { wait: 0.4 },
    { fx: 'sparkle', at: 'hero', color: GALE },
    { sound: 'dash' },
    { wait: 0.4 },
    { fx: 'sparkle', at: 'hero', color: TIDE },
    { sound: 'item' },
    { flash: 1.5 },
    { wait: 1 },
    { say: ['end4', 'end5', 'end6', 'end7', 'end8', 'end9'] },
    { end: true },
  ],
}
