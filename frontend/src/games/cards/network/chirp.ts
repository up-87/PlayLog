/**
 * Pairing by sound: a code played as short chirps through one phone's speaker and heard by the
 * other's microphone, with ggwave (bundled, no network). A chirp carries at most 140 bytes, so a
 * code goes in numbered pieces; the listener puts them together in any order.
 */

type GgWave = {
  getDefaultParameters(): { sampleRateInp: number; sampleRateOut: number }
  init(parameters: unknown): number
  free(instance: number): void
  encode(instance: number, text: string, protocol: unknown, volume: number): Int8Array
  decode(instance: number, data: Int8Array): Int8Array
  disableLog(): void
  ProtocolId: Record<string, unknown>
}

const PIECE = 100
let loading: Promise<GgWave> | undefined

function ggwave(): Promise<GgWave> {
  loading ??= import('ggwave').then(async module => {
    const factory = (module.default ?? module) as unknown as () => Promise<GgWave>
    const instance = await factory()
    instance.disableLog()
    return instance
  })
  return loading
}

/** The same bytes seen as another kind of array. */
function convert<T extends ArrayBufferView>(source: ArrayBufferView, Kind: new (buffer: ArrayBuffer) => T): T {
  const buffer = new ArrayBuffer(source.byteLength)
  new Uint8Array(buffer).set(new Uint8Array(source.buffer, source.byteOffset, source.byteLength))
  return new Kind(buffer)
}

export function pieces(code: string): string[] {
  const count = Math.ceil(code.length / PIECE)
  return Array.from({ length: count }, (_, index) => `${index.toString(36)}${count.toString(36)}:${code.slice(index * PIECE, (index + 1) * PIECE)}`)
}

/** Puts pieces together; the whole code once every piece is there. */
export class PieceCollector {
  private parts: string[] = []
  private total = 0
  add(piece: string): { have: number; total: number; code?: string } {
    const match = /^([0-9a-z])([0-9a-z]):(.*)$/.exec(piece)
    if (match) {
      const total = parseInt(match[2]!, 36)
      if (total !== this.total) {
        this.total = total
        this.parts = []
      }
      this.parts[parseInt(match[1]!, 36)] = match[3]!
    }
    const have = this.parts.filter(Boolean).length
    return { have, total: this.total, code: this.total && have === this.total ? this.parts.join('') : undefined }
  }
}

/** Plays [code] as chirps; [progress] hears which piece sounds. */
export async function playChirps(code: string, progress: (piece: number, total: number) => void = () => {}): Promise<void> {
  const gg = await ggwave()
  const context = new AudioContext()
  try {
    const parameters = gg.getDefaultParameters()
    parameters.sampleRateOut = context.sampleRate
    const instance = gg.init(parameters)
    const all = pieces(code)
    for (const [index, piece] of all.entries()) {
      progress(index + 1, all.length)
      const wave = convert(gg.encode(instance, piece, gg.ProtocolId.GGWAVE_PROTOCOL_AUDIBLE_FAST, 25), Float32Array)
      const buffer = context.createBuffer(1, wave.length, context.sampleRate)
      buffer.getChannelData(0).set(wave)
      const source = context.createBufferSource()
      source.buffer = buffer
      source.connect(context.destination)
      await new Promise<void>(resolve => {
        source.onended = () => resolve()
        source.start()
      })
      await new Promise(resolve => setTimeout(resolve, 350))
    }
    gg.free(instance)
  } finally {
    await context.close()
  }
}

/** Listens for chirps until a whole code was heard or [stop] is called. */
export class ChirpListener {
  private context: AudioContext | undefined
  private stream: MediaStream | undefined
  private node: ScriptProcessorNode | undefined

  async start(heard: (code: string) => void, progress: (have: number, total: number) => void = () => {}) {
    const gg = await ggwave()
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, autoGainControl: false, noiseSuppression: false } })
    this.context = new AudioContext()
    const parameters = gg.getDefaultParameters()
    parameters.sampleRateInp = this.context.sampleRate
    parameters.sampleRateOut = this.context.sampleRate
    const instance = gg.init(parameters)
    const collector = new PieceCollector()
    const input = this.context.createMediaStreamSource(this.stream)
    // A script processor is old, but works the same in every browser without a separate worklet file.
    this.node = this.context.createScriptProcessor(1024, 1, 1)
    this.node.onaudioprocess = event => {
      const samples = new Float32Array(event.inputBuffer.getChannelData(0))
      const result = gg.decode(instance, convert(samples, Int8Array))
      if (!result || result.length === 0) return
      const text = new TextDecoder().decode(new Uint8Array(result))
      const state = collector.add(text)
      progress(state.have, state.total)
      if (state.code) {
        this.stop()
        heard(state.code)
      }
    }
    input.connect(this.node)
    this.node.connect(this.context.destination)
  }

  stop() {
    this.node?.disconnect()
    this.stream?.getTracks().forEach(track => track.stop())
    void this.context?.close().catch(() => undefined)
    this.node = undefined
    this.stream = undefined
    this.context = undefined
  }
}
