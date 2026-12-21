import type { LevelSpec } from './logic'

/**
 * The saga's levels, in three episodes of eight, each bringing something new: a score, then jelly,
 * shapes, crates, cherries, orders of a colour, ice; each episode ends with a harder one. Layouts
 * as in [tilesOf]: . a cell, # a gap, j / J jelly, c / C a crate, i ice, I ice on jelly, n a cherry.
 * Colours: 0 red, 1 orange, 2 yellow, 3 green, 4 blue, 5 purple. Tuned by the test's player.
 */
const plain = ['........', '........', '........', '........', '........', '........', '........', '........']

export const EPISODES = 3
export const PER_EPISODE = 8

export const LEVELS: readonly LevelSpec[] = [
  // ---- Sugar Meadow ----
  { moves: 20, colors: 5, target: 5000, goals: [{ kind: 'score' }], layout: plain },
  { moves: 18, colors: 5, target: 4000, goals: [{ kind: 'score' }], layout: ['#......#', '........', '........', '........', '........', '........', '........', '#......#'] },
  { moves: 14, colors: 5, target: 4000, goals: [{ kind: 'jelly' }], layout: ['........', '........', '..jjjj..', '..jjjj..', '..jjjj..', '..jjjj..', '........', '........'] },
  { moves: 14, colors: 5, target: 4500, goals: [{ kind: 'collect', color: 0, count: 24 }, { kind: 'collect', color: 4, count: 24 }], layout: ['........', '........', '........', 'cc....cc', 'cc....cc', '........', '........', '........'] },
  { moves: 15, colors: 5, target: 5000, goals: [{ kind: 'drop', count: 2 }], layout: ['..n..n..', '........', '........', '........', '........', '........', '........', '........'] },
  { moves: 19, colors: 5, target: 4000, goals: [{ kind: 'jelly' }], layout: ['........', 'jj....jj', 'jj....jj', '...cc...', '...cc...', 'jj....jj', 'jj....jj', '........'] },
  { moves: 22, colors: 5, target: 3800, goals: [{ kind: 'jelly' }], layout: ['........', '........', '.IIIIII.', '........', '........', '.IIIIII.', '........', '........'] },
  { moves: 28, colors: 5, target: 3500, goals: [{ kind: 'jelly' }], layout: ['jjjjjjjj', '#jjjjjj#', '##jjjj##', '###jj###', '###jj###', '##jjjj##', '#jjjjjj#', 'jjjjjjjj'] },
  // ---- Toffee Caves ----
  { moves: 15, colors: 5, target: 5000, goals: [{ kind: 'jelly' }], layout: ['........', '..jjjj..', '.jJJJJj.', '.jJ..Jj.', '.jJ..Jj.', '.jJJJJj.', '..jjjj..', '........'] },
  { moves: 24, colors: 6, target: 1900, goals: [{ kind: 'score' }], layout: ['c......c', '........', '..c..c..', '........', '........', '..c..c..', '........', 'c......c'] },
  { moves: 24, colors: 5, target: 5000, goals: [{ kind: 'drop', count: 3 }], layout: ['...nn...', '........', 'c......c', 'cc....cc', '........', '........', '........', '........'] },
  { moves: 22, colors: 6, target: 2500, goals: [{ kind: 'collect', color: 2, count: 18 }, { kind: 'collect', color: 3, count: 18 }, { kind: 'collect', color: 5, count: 18 }], layout: plain },
  { moves: 25, colors: 5, target: 4500, goals: [{ kind: 'jelly' }], layout: ['........', '........', '........', 'IIIIIIII', 'IIIIIIII', '........', '........', '........'] },
  { moves: 26, colors: 5, target: 3000, goals: [{ kind: 'jelly' }], layout: ['###jj###', '##jjjj##', '#jjjjjj#', 'jjjjjjjj', 'jjjjjjjj', '#jjjjjj#', '##jjjj##', '###jj###'] },
  { moves: 16, colors: 5, target: 5000, goals: [{ kind: 'drop', count: 2 }], layout: ['...nn...', '........', '........', 'cc.cc.cc', '........', '........', 'C......C', '........'] },
  { moves: 23, colors: 5, target: 6500, goals: [{ kind: 'jelly' }], layout: ['CCjjjjCC', 'CjjjjjjC', 'jjJJJJjj', 'jjJ..Jjj', 'jjJ..Jjj', 'jjJJJJjj', 'CjjjjjjC', 'CCjjjjCC'] },
  // ---- Frosting Peaks ----
  { moves: 20, colors: 6, target: 1900, goals: [{ kind: 'score' }], layout: ['#..##..#', '........', '........', '........', '........', '........', '........', '#..##..#'] },
  { moves: 26, colors: 5, target: 4000, goals: [{ kind: 'jelly' }], layout: ['........', '.IIIIII.', '.I....I.', '.I.cc.I.', '.I.cc.I.', '.I....I.', '.IIIIII.', '........'] },
  { moves: 27, colors: 6, target: 2500, goals: [{ kind: 'collect', color: 0, count: 28 }, { kind: 'collect', color: 1, count: 28 }], layout: ['........', '........', 'ii....ii', '........', '........', 'ii....ii', '........', '........'] },
  { moves: 24, colors: 5, target: 5000, goals: [{ kind: 'drop', count: 3 }], layout: ['#..nn..#', '#......#', '........', '...cc...', '........', '........', '#......#', '#......#'] },
  { moves: 19, colors: 5, target: 6000, goals: [{ kind: 'jelly' }], layout: ['jcjjjjcj', 'jjjjjjjj', 'jjcjjcjj', 'jjjjjjjj', 'jjjjjjjj', 'jjcjjcjj', 'jjjjjjjj', 'jcjjjjcj'] },
  { moves: 26, colors: 5, target: 4000, goals: [{ kind: 'jelly' }], layout: ['jj####jj', 'jj####jj', 'jj####jj', 'jj....jj', 'jjjjjjjj', 'jjjjjjjj', 'jjjjjjjj', 'jjjjjjjj'] },
  { moves: 26, colors: 5, target: 7000, goals: [{ kind: 'score' }], layout: ['........', 'iiiiiiii', '........', 'iiiiiiii', '........', 'iiiiiiii', '........', '........'] },
  { moves: 25, colors: 5, target: 6500, goals: [{ kind: 'jelly' }, { kind: 'drop', count: 2 }], layout: ['...nn...', 'jjjjjjjj', 'jJJccJJj', 'jJjjjjJj', 'jJjjjjJj', 'jJJccJJj', 'jjjjjjjj', '........'] },
]
