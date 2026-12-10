import type { Message } from '../protocol'
import { newId } from '../../random'
import { decodeSignal, encodeSignal, expandSdp, minifySdp, type Signal } from './sdp'

/**
 * The phones' connections: a star, the host in the middle with an ordered data channel to each
 * player. Pairing needs one code each way: the host's offer and the player's answer, carried by a
 * QR code, a link, the clipboard, a few chirps of sound or a room code (see sdp.ts). Afterwards
 * they stay connected across games, kept alive by a ping every five seconds.
 */

const RTC_CONFIG: RTCConfiguration = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }
/** How long to gather addresses: offline, the STUN server never answers, and the host and LAN addresses come at once. */
const ICE_WAIT = 1500
const PING_EVERY = 5000
/** Silence for this long, and the other phone counts as lost. */
const LOST_AFTER = 16000

export type LinkStatus = 'connecting' | 'open' | 'lost' | 'closed'

/** Resolves once [pc] has gathered its addresses, or after [ICE_WAIT]. */
function gathered(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve()
  return new Promise(resolve => {
    const done = () => {
      clearTimeout(timer)
      pc.removeEventListener('icegatheringstatechange', check)
      resolve()
    }
    const check = () => { if (pc.iceGatheringState === 'complete') done() }
    const timer = setTimeout(done, ICE_WAIT)
    pc.addEventListener('icegatheringstatechange', check)
  })
}

/** One data channel to another phone, with the heartbeat that keeps it and tells when it is gone. */
export class PeerLink {
  status: LinkStatus = 'connecting'
  onMessage: (message: Message) => void = () => {}
  onStatus: (status: LinkStatus) => void = () => {}
  private lastHeard = Date.now()
  private beat: ReturnType<typeof setInterval> | undefined
  readonly pc: RTCPeerConnection
  private channel: RTCDataChannel | undefined

  constructor(pc: RTCPeerConnection) {
    this.pc = pc
    pc.addEventListener('connectionstatechange', () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.setStatus('closed')
      else if (pc.connectionState === 'disconnected') this.setStatus('lost')
    })
  }

  attach(channel: RTCDataChannel) {
    this.channel = channel
    channel.addEventListener('open', () => this.opened())
    channel.addEventListener('close', () => this.setStatus('closed'))
    channel.addEventListener('message', event => {
      this.lastHeard = Date.now()
      if (this.status === 'lost') this.setStatus('open')
      let message: Message
      try {
        message = JSON.parse(String(event.data)) as Message
      } catch {
        return
      }
      if (message.type === 'PING') return this.send({ type: 'PONG' })
      if (message.type === 'PONG') return
      this.onMessage(message)
    })
    if (channel.readyState === 'open') this.opened()
  }

  private opened() {
    this.lastHeard = Date.now()
    this.setStatus('open')
    clearInterval(this.beat)
    this.beat = setInterval(() => {
      this.send({ type: 'PING' })
      if (Date.now() - this.lastHeard > LOST_AFTER && this.status === 'open') this.setStatus('lost')
    }, PING_EVERY)
  }

  private setStatus(status: LinkStatus) {
    if (this.status === status || this.status === 'closed') return
    this.status = status
    if (status === 'closed') clearInterval(this.beat)
    this.onStatus(status)
  }

  send(message: Message) {
    if (this.channel?.readyState !== 'open') return false
    try {
      this.channel.send(JSON.stringify(message))
      return true
    } catch {
      return false
    }
  }

  close() {
    clearInterval(this.beat)
    try { this.channel?.close() } catch { /* Already gone. */ }
    try { this.pc.close() } catch { /* Already gone. */ }
    this.setStatus('closed')
  }
}

/** An invite of the host: the offer code for one player, waiting for that player's answer. */
type Invite = { id: string; code: string; link: PeerLink }

/** The host's side: one open invite at a time; once a player is in, the next invite is made. */
export class HostHub {
  invite: Invite | null = null
  /** A player's link opened; the player still has to say who it is. */
  onLink: (link: PeerLink) => void = () => {}

  /** Makes a new invite, replacing an unanswered one, and returns its offer code. */
  async newInvite(): Promise<string> {
    this.invite?.link.close()
    this.invite = null
    const pc = new RTCPeerConnection(RTC_CONFIG)
    const link = new PeerLink(pc)
    link.attach(pc.createDataChannel('cards', { ordered: true }))
    await pc.setLocalDescription(await pc.createOffer())
    await gathered(pc)
    const id = newId().slice(0, 4)
    const code = encodeSignal({ kind: 'offer', invite: id, ...minifySdp(pc.localDescription!.sdp) })
    this.invite = { id, code, link }
    return code
  }

  /** Takes a player's answer to the open invite; the key of the reason when it does not fit. */
  async acceptAnswer(input: string): Promise<string | undefined> {
    const signal = decodeSignal(input)
    if (!signal || signal.kind !== 'answer') return 'cards.pair.errors.notAnAnswer'
    const invite = this.invite
    if (!invite || signal.invite !== invite.id) return 'cards.pair.errors.oldInvite'
    try {
      await invite.link.pc.setRemoteDescription({ type: 'answer', sdp: expandSdp(signal, 'answer') })
    } catch {
      return 'cards.pair.errors.broken'
    }
    this.invite = null
    const link = invite.link
    if (link.status === 'open') this.onLink(link)
    else {
      const previous = link.onStatus
      link.onStatus = status => {
        previous(status)
        if (status === 'open') this.onLink(link)
      }
    }
    return undefined
  }

  close() {
    this.invite?.link.close()
    this.invite = null
  }
}

/** A player's side: it reads the host's offer, answers it, and waits for the channel to open. */
export class ClientHub {
  link: PeerLink | null = null

  /** The answer code to [input], an offer code or invite link; a text key when it is none. */
  async answer(input: string): Promise<{ code: string; link: PeerLink } | { error: string }> {
    const signal: Signal | undefined = decodeSignal(input)
    if (!signal || signal.kind !== 'offer') return { error: 'cards.pair.errors.notAnOffer' }
    this.link?.close()
    const pc = new RTCPeerConnection(RTC_CONFIG)
    const link = new PeerLink(pc)
    pc.addEventListener('datachannel', event => link.attach(event.channel))
    try {
      await pc.setRemoteDescription({ type: 'offer', sdp: expandSdp(signal, 'offer') })
      await pc.setLocalDescription(await pc.createAnswer())
    } catch {
      link.close()
      return { error: 'cards.pair.errors.broken' }
    }
    await gathered(pc)
    this.link = link
    return { code: encodeSignal({ kind: 'answer', invite: signal.invite, ...minifySdp(pc.localDescription!.sdp) }), link }
  }

  close() {
    this.link?.close()
    this.link = null
  }
}
