/** A section of the main navigation, by the name of its route. */
export type Section = 'home' | 'history' | 'admin'

export type MainSection = { name: Section; path: string; label: string }

/**
 * The sections of the main navigation, in the header and in the bar at the bottom of phones: the
 * games to choose from and what was played. The administrator, who plays nothing here, has the
 * games and the administration.
 */
export function mainSections(t: (key: string) => string, managing?: boolean): MainSection[] {
  if (managing) {
    return [
      { name: 'home', path: '/', label: t('homeSection') },
      { name: 'admin', path: '/admin', label: t('administration') },
    ]
  }
  return [
    { name: 'home', path: '/', label: t('homeSection') },
    { name: 'history', path: '/history', label: t('historySection') },
  ]
}

/** The section a route belongs to: a game to the games. */
export function sectionOf(routeName: string): string {
  return routeName === 'play' ? 'home' : routeName
}
