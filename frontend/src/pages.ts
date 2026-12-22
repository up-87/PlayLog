import { loadTexts } from './i18n'

/** A page of the games, once their texts are there too. */
function withGameTexts<T>(page: Promise<T>): Promise<T> {
  return Promise.all([page, loadTexts('games')]).then(([loaded]) => loaded)
}

/**
 * The pages of the app, each loaded when it is first shown rather than with the app. A page keeps
 * its own file, so a visitor reads the privacy policy without loading the administration.
 */
export const pages = {
  dashboard: () => withGameTexts(import('./pages/DashboardPage.vue')),
  profile: () => import('./pages/ProfilePage.vue'),
  publicHome: () => import('./pages/PublicHome.vue'),
  help: () => import('./pages/HelpPage.vue'),
  accountSettings: () => import('./pages/AccountSettingsPage.vue'),
  confirmEmail: () => import('./pages/ConfirmEmailPage.vue'),
  setup: () => import('./pages/SetupPage.vue'),
  admin: () => Promise.all([import('./pages/AdminPage.vue'), loadTexts('translationAdmin')]).then(([page]) => page),
  legal: () => import('./pages/LegalPage.vue'),
  // A game, and what an account played, with texts of their own.
  play: () => withGameTexts(import('./pages/PlayPage.vue')),
  history: () => withGameTexts(import('./pages/HistoryPage.vue')),
  quiz: () => withGameTexts(import('./pages/QuizPage.vue')),
  match: () => withGameTexts(import('./games/match/MatchPage.vue')),
  terms: () => import('./pages/TermsPage.vue'),
  // Shown only when the terms ask for it, with texts of its own.
  termsAcceptance: () => Promise.all([import('./components/account/TermsAcceptance.vue'), loadTexts('termsAcceptance')]).then(([dialog]) => dialog),
}

/**
 * The page a route shows, by the route's name. The router waits for it before it settles on the
 * route, so a link to a section of the page, or the back button, finds the page in place to scroll
 * to. The home route is not listed: its page depends on the sign-in and it names no section.
 */
export const routePages: Record<string, () => Promise<unknown>> = {
  help: pages.help,
  legal: pages.legal,
  terms: pages.terms,
  'confirm-email': pages.confirmEmail,
  admin: pages.admin,
  settings: pages.accountSettings,
  profile: pages.profile,
  play: pages.play,
  history: pages.history,
  quiz: pages.quiz,
  'quiz-duel': pages.quiz,
}
