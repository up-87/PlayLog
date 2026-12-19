/**
 * The words of Draw & Guess, each in every language PlayLog brings, with a picture for when a bot
 * draws it: things easy enough to draw in a minute. A guess counts in any of the languages.
 */
export type SketchWord = { en: string; de: string; emoji: string; alt?: string[] }

export const SKETCH_WORDS: readonly SketchWord[] = [
  { en: 'cat', de: 'Katze', emoji: '🐱' }, { en: 'dog', de: 'Hund', emoji: '🐶' }, { en: 'fish', de: 'Fisch', emoji: '🐟' },
  { en: 'bird', de: 'Vogel', emoji: '🐦' }, { en: 'snail', de: 'Schnecke', emoji: '🐌' }, { en: 'spider', de: 'Spinne', emoji: '🕷️' },
  { en: 'snake', de: 'Schlange', emoji: '🐍' }, { en: 'elephant', de: 'Elefant', emoji: '🐘' }, { en: 'giraffe', de: 'Giraffe', emoji: '🦒' },
  { en: 'penguin', de: 'Pinguin', emoji: '🐧' }, { en: 'butterfly', de: 'Schmetterling', emoji: '🦋' }, { en: 'octopus', de: 'Krake', emoji: '🐙', alt: ['oktopus', 'tintenfisch'] },
  { en: 'house', de: 'Haus', emoji: '🏠' }, { en: 'tree', de: 'Baum', emoji: '🌳' }, { en: 'flower', de: 'Blume', emoji: '🌸' },
  { en: 'sun', de: 'Sonne', emoji: '☀️' }, { en: 'moon', de: 'Mond', emoji: '🌙' }, { en: 'star', de: 'Stern', emoji: '⭐' },
  { en: 'cloud', de: 'Wolke', emoji: '☁️' }, { en: 'rainbow', de: 'Regenbogen', emoji: '🌈' }, { en: 'lightning', de: 'Blitz', emoji: '⚡' },
  { en: 'mountain', de: 'Berg', emoji: '⛰️' }, { en: 'volcano', de: 'Vulkan', emoji: '🌋' }, { en: 'island', de: 'Insel', emoji: '🏝️' },
  { en: 'car', de: 'Auto', emoji: '🚗' }, { en: 'bicycle', de: 'Fahrrad', emoji: '🚲', alt: ['bike', 'rad'] }, { en: 'train', de: 'Zug', emoji: '🚂' },
  { en: 'airplane', de: 'Flugzeug', emoji: '✈️', alt: ['plane'] }, { en: 'rocket', de: 'Rakete', emoji: '🚀' }, { en: 'ship', de: 'Schiff', emoji: '🚢', alt: ['boat', 'boot'] },
  { en: 'apple', de: 'Apfel', emoji: '🍎' }, { en: 'banana', de: 'Banane', emoji: '🍌' }, { en: 'pizza', de: 'Pizza', emoji: '🍕' },
  { en: 'cake', de: 'Kuchen', emoji: '🎂', alt: ['torte'] }, { en: 'ice cream', de: 'Eis', emoji: '🍦', alt: ['eiscreme'] }, { en: 'carrot', de: 'Karotte', emoji: '🥕', alt: ['möhre'] },
  { en: 'egg', de: 'Ei', emoji: '🥚' }, { en: 'cheese', de: 'Käse', emoji: '🧀' }, { en: 'cherry', de: 'Kirsche', emoji: '🍒' },
  { en: 'key', de: 'Schlüssel', emoji: '🔑' }, { en: 'clock', de: 'Uhr', emoji: '⏰' }, { en: 'glasses', de: 'Brille', emoji: '👓' },
  { en: 'umbrella', de: 'Regenschirm', emoji: '☂️', alt: ['schirm'] }, { en: 'book', de: 'Buch', emoji: '📖' }, { en: 'scissors', de: 'Schere', emoji: '✂️' },
  { en: 'light bulb', de: 'Glühbirne', emoji: '💡', alt: ['lightbulb', 'bulb', 'birne'] }, { en: 'phone', de: 'Telefon', emoji: '📱', alt: ['handy', 'smartphone'] }, { en: 'computer', de: 'Computer', emoji: '💻', alt: ['laptop'] },
  { en: 'guitar', de: 'Gitarre', emoji: '🎸' }, { en: 'drum', de: 'Trommel', emoji: '🥁' }, { en: 'ball', de: 'Ball', emoji: '⚽' },
  { en: 'kite', de: 'Drachen', emoji: '🪁' }, { en: 'balloon', de: 'Luftballon', emoji: '🎈', alt: ['ballon'] }, { en: 'gift', de: 'Geschenk', emoji: '🎁', alt: ['present'] },
  { en: 'crown', de: 'Krone', emoji: '👑' }, { en: 'heart', de: 'Herz', emoji: '❤️' }, { en: 'ghost', de: 'Gespenst', emoji: '👻', alt: ['geist'] },
  { en: 'robot', de: 'Roboter', emoji: '🤖' }, { en: 'alien', de: 'Außerirdischer', emoji: '👽', alt: ['alien', 'ufo'] }, { en: 'dragon', de: 'Drache', emoji: '🐉' },
  { en: 'hat', de: 'Hut', emoji: '🎩' }, { en: 'shoe', de: 'Schuh', emoji: '👟' }, { en: 'sock', de: 'Socke', emoji: '🧦' },
  { en: 'tent', de: 'Zelt', emoji: '⛺' }, { en: 'castle', de: 'Burg', emoji: '🏰', alt: ['schloss'] }, { en: 'bridge', de: 'Brücke', emoji: '🌉' },
  { en: 'snowman', de: 'Schneemann', emoji: '⛄' }, { en: 'fire', de: 'Feuer', emoji: '🔥' }, { en: 'anchor', de: 'Anker', emoji: '⚓' },
  { en: 'magnet', de: 'Magnet', emoji: '🧲' }, { en: 'candle', de: 'Kerze', emoji: '🕯️' }, { en: 'bell', de: 'Glocke', emoji: '🔔' },
]

/** [text] as compared: lower case, umlauts spelled out, only letters. */
export function normalize(text: string): string {
  return text.toLowerCase().trim().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').normalize('NFD').replace(/[^a-z]/g, '')
}

/** Whether [guess] names word [index], in any language. */
export function guessMatches(index: number, guess: string): boolean {
  const word = SKETCH_WORDS[index]
  if (!word) return false
  const wanted = normalize(guess)
  return !!wanted && [word.en, word.de, ...(word.alt ?? [])].some((each) => normalize(each) === wanted)
}

/** The word in [language], English where it has none. */
export const wordIn = (index: number, language: string) => {
  const word = SKETCH_WORDS[index]
  return word ? (language === 'de' ? word.de : word.en) : ''
}
