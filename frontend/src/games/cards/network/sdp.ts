import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from 'lz-string'

/**
 * The signalling codes phones swap to pair. A data channel needs little of a session description:
 * the ICE user and password, the DTLS fingerprint, the DTLS role and the addresses to try. Only
 * those are kept, the IPv4 host and server-reflexive candidates (or the browser's .local names
 * when it shows no address), and squeezed with lz-string into a URL-safe code of a few hundred
 * characters that fits a QR code, a link, a chat message or a few seconds of sound.
 */

export type Candidate = [address: string, port: number, type: 'host' | 'srflx']
export type MiniSdp = { ufrag: string; pwd: string; fingerprint: string; setup: string; candidates: Candidate[] }
/** A code: an offer from the host or a player's answer to it, for one invite of the host. */
export type Signal = MiniSdp & { kind: 'offer' | 'answer'; invite: string }

const VERSION = 'c1'
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/
const MDNS = /^[0-9a-f-]+\.local$/i

export function minifySdp(sdp: string): MiniSdp {
  const lines = sdp.split(/\r?\n/)
  const value = (prefix: string) => lines.find(line => line.startsWith(prefix))?.slice(prefix.length).trim() ?? ''
  const all: Candidate[] = []
  for (const line of lines) {
    const match = /^a=candidate:\S+ 1 udp \d+ (\S+) (\d+) typ (host|srflx)/i.exec(line)
    if (!match) continue
    const [, address, port, type] = match
    if (IPV4.test(address!) || MDNS.test(address!)) all.push([address!, Number(port), type as Candidate[2]])
  }
  // Real addresses where there are any; the .local names only when the browser hides them all.
  const ipv4 = all.filter(([address]) => IPV4.test(address))
  const candidates = (ipv4.length ? ipv4 : all).filter((candidate, index, list) => list.findIndex(other => other[0] === candidate[0] && other[1] === candidate[1]) === index).slice(0, 6)
  return {
    ufrag: value('a=ice-ufrag:'),
    pwd: value('a=ice-pwd:'),
    fingerprint: value('a=fingerprint:sha-256 '),
    setup: value('a=setup:') || 'actpass',
    candidates,
  }
}

/** The fingerprint's hex pairs as base64url, a third shorter. */
function packFingerprint(fingerprint: string): string {
  const bytes = fingerprint.split(':').map(pair => parseInt(pair, 16))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function unpackFingerprint(packed: string): string {
  const text = atob(packed.replace(/-/g, '+').replace(/_/g, '/'))
  return [...text].map(char => char.charCodeAt(0).toString(16).padStart(2, '0').toUpperCase()).join(':')
}

const SETUPS = ['actpass', 'active', 'passive']

export function encodeSignal(signal: Signal): string {
  const candidates = signal.candidates.map(([address, port, type]) => `${address},${port},${type[0]}`).join(';')
  const plain = [VERSION, signal.kind[0], signal.invite, signal.ufrag, signal.pwd, packFingerprint(signal.fingerprint), SETUPS.indexOf(signal.setup), candidates].join('|')
  return compressToEncodedURIComponent(plain)
}

/** A code as it was pasted, scanned or heard: the bare code or a whole invite link; undefined when it is none. */
export function decodeSignal(input: string): Signal | undefined {
  const trimmed = input.trim()
  const code = /#(?:offer|answer)=([^&\s]+)/.exec(trimmed)?.[1] ?? trimmed
  let plain: string | null = null
  try {
    plain = decompressFromEncodedURIComponent(code)
  } catch {
    return undefined
  }
  const parts = plain?.split('|')
  if (!parts || parts[0] !== VERSION || parts.length !== 8) return undefined
  const [, kind, invite, ufrag, pwd, fingerprint, setup, candidates] = parts as [string, string, string, string, string, string, string, string]
  if ((kind !== 'o' && kind !== 'a') || !ufrag || !pwd || !fingerprint) return undefined
  try {
    return {
      kind: kind === 'o' ? 'offer' : 'answer',
      invite,
      ufrag,
      pwd,
      fingerprint: unpackFingerprint(fingerprint),
      setup: SETUPS[Number(setup)] ?? 'actpass',
      candidates: candidates ? candidates.split(';').map(entry => {
        const [address, port, type] = entry.split(',')
        return [address!, Number(port), type === 's' ? 'srflx' : 'host'] as Candidate
      }) : [],
    }
  } catch {
    return undefined
  }
}

/** A whole session description again, as the browser takes it. */
export function expandSdp(signal: MiniSdp, type: 'offer' | 'answer'): string {
  const setup = type === 'offer' ? 'actpass' : signal.setup === 'actpass' ? 'active' : signal.setup
  const candidates = signal.candidates.map(([address, port, kind], index) => {
    const priority = kind === 'host' ? 2122260223 - index : 1686052607 - index
    const related = kind === 'srflx' ? ' raddr 0.0.0.0 rport 0' : ''
    return `a=candidate:${index + 1} 1 udp ${priority} ${address} ${port} typ ${kind}${related}`
  })
  return [
    'v=0',
    `o=- ${Date.now()} 2 IN IP4 127.0.0.1`,
    's=-',
    't=0 0',
    'a=group:BUNDLE 0',
    'a=msid-semantic: WMS',
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
    'c=IN IP4 0.0.0.0',
    ...candidates,
    `a=ice-ufrag:${signal.ufrag}`,
    `a=ice-pwd:${signal.pwd}`,
    `a=fingerprint:sha-256 ${signal.fingerprint}`,
    `a=setup:${setup}`,
    'a=mid:0',
    'a=sctp-port:5000',
    'a=max-message-size:262144',
    '',
  ].join('\r\n')
}

/** The invite link for a code (or for a room code), opening the card table where it is read. */
export function signalLink(kind: 'offer' | 'answer' | 'room', code: string): string {
  // Any page of the app opens the table for it; the start page is kept for offline use.
  return `${window.location.origin}/#${kind}=${code}`
}
