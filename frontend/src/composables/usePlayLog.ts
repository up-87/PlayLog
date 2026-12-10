import { ref } from 'vue'
import { useAuth } from './useAuth'
import { HttpError } from '../lib/httpResponse'
import { deviceAccount, dropSessions, queuedSessions, queueSession, setDeviceAccount, type PlaySession } from '../lib/playQueue'

/** The account games are logged for on this device: signed in, or the last one while offline. */
const account = ref<string | undefined>(deviceAccount())
/** How many of its games wait to be sent. */
const pending = ref(account.value ? queuedSessions(account.value).length : 0)
/** Grows with every batch the server took, so pages showing the log load it anew. */
const version = ref(0)
let sending: Promise<void> | undefined
let send: ((sessions: PlaySession[]) => Promise<unknown>) | undefined
let signedInNow = false
let listening = false

const BATCH = 100

/**
 * Logs the games played: each goes into the device's queue first and to the server as soon as it
 * can, where MediaLog learns of it. Without a connection the queue waits, for the account that was
 * signed in last, and goes over once the connection or the sign-in is back.
 */
export function usePlayLog() {
  const { apiFetch } = useAuth()
  send ??= sessions => apiFetch('/api/games/sessions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(sessions),
  })
  if (!listening && typeof window !== 'undefined') {
    listening = true
    window.addEventListener('online', () => { void flush() })
  }

  /** The session is settled: [user] is signed in, or nobody is (signed out, or the server cannot be reached). */
  function signedIn(user: string | undefined) {
    signedInNow = !!user
    if (!user) return
    account.value = user
    setDeviceAccount(user)
    pending.value = queuedSessions(user).length
    void flush()
  }

  /** Signing out on purpose: games played from now on are nobody's until someone signs in. */
  function forget() {
    signedInNow = false
    account.value = undefined
    pending.value = 0
    setDeviceAccount(undefined)
  }

  /** Logs [session]; false when there is no account to log it for. */
  function record(session: PlaySession): boolean {
    if (!account.value) return false
    queueSession(account.value, session)
    pending.value = queuedSessions(account.value).length
    void flush()
    return true
  }

  return { account, pending, version, signedIn, forget, record, flush }
}

/** Sends the account's waiting games, in batches, one sending at a time. */
function flush(): Promise<void> {
  if (!signedInNow || !account.value || !send) return Promise.resolve()
  sending ??= (async () => {
    try {
      for (let waiting = queuedSessions(account.value!); waiting.length; waiting = queuedSessions(account.value!)) {
        const batch = waiting.slice(0, BATCH)
        try {
          await send!(batch)
        } catch (reason) {
          // Without a connection they wait; a batch the server refuses would wait forever, so it goes.
          if (!(reason instanceof HttpError) || reason.status !== 400) return
        }
        dropSessions(batch.map(session => session.id))
        version.value++
      }
    } finally {
      pending.value = account.value ? queuedSessions(account.value).length : 0
      sending = undefined
    }
  })()
  return sending
}
