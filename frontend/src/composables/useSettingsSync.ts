import { useAuth } from './useAuth'
import type { SyncedSetting } from '../lib/settingsSync'

/**
 * Keeps the game settings of a signed-in player on the server too (lib/settingsSync.ts): all of
 * them on signing in, then what changed here every little while and when the page is left. One
 * round at a time; one asked for meanwhile follows it. Without a connection nothing is lost: what
 * changed waits, marked, for the next round.
 */
const EVERY_MS = 20_000
let account: string | undefined
let timer: ReturnType<typeof setInterval> | undefined
let running: Promise<void> | undefined
let again = false
let listening = false
let send: ((entries: SyncedSetting[]) => Promise<{ entries: SyncedSetting[] }>) | undefined
let fetchAll: (() => Promise<{ entries: SyncedSetting[] }>) | undefined

function run(first = false): Promise<void> {
  if (!account || !send || !fetchAll) return Promise.resolve()
  if (running) {
    again = true
    return running
  }
  const [user, put, get] = [account, send, fetchAll]
  // Loaded with the first round, not with the page: a visitor never needs it.
  running = import('../lib/settingsSync')
    .then(({ syncSettings }) => syncSettings(user, put, get, first))
    .then(changed => {
      // A game open now may want to know; most read their settings when they start.
      if (changed.length) window.dispatchEvent(new CustomEvent('playlog:settings', { detail: changed }))
    })
    .catch(() => { /* Offline, or the server away: the changes wait for the next round. */ })
    .finally(() => {
      running = undefined
      if (again) {
        again = false
        void run()
      }
    })
  return running
}

export function useSettingsSync() {
  const { apiFetch } = useAuth()
  send ??= entries => apiFetch<{ entries: SyncedSetting[] }>('/api/games/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ entries }),
  })
  fetchAll ??= () => apiFetch<{ entries: SyncedSetting[] }>('/api/games/settings')
  if (!listening && typeof window !== 'undefined') {
    listening = true
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void run() })
    window.addEventListener('pagehide', () => { void run() })
    window.addEventListener('online', () => { void run() })
  }

  /** The session is settled: [user] is signed in, or nobody is. */
  function signedIn(user: string | undefined) {
    if (user === account) return
    account = user
    if (timer) clearInterval(timer)
    timer = undefined
    if (!user) return
    void run(true)
    timer = setInterval(() => { void run() }, EVERY_MS)
  }

  return { signedIn, sync: () => run() }
}
