/** QR codes, made and read on the phone itself with bundled libraries. */

/** A QR code of [text] as an image address, black on white with a quiet border. */
export async function qrImage(text: string): Promise<string> {
  const { toDataURL } = await import('qrcode')
  return toDataURL(text, { errorCorrectionLevel: 'L', margin: 2, scale: 8, color: { dark: '#000000', light: '#ffffff' } })
}

/** Reads QR codes from the rear camera into [video] until [found] takes one, or [stop] is called. */
export class QrScanner {
  private stream: MediaStream | undefined
  private frame = 0
  private stopped = false

  async start(video: HTMLVideoElement, found: (text: string) => boolean) {
    const jsQR = (await import('jsqr')).default
    this.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
    video.srcObject = this.stream
    video.setAttribute('playsinline', 'true')
    await video.play()
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    const scan = () => {
      if (this.stopped) return
      if (video.readyState >= 2 && video.videoWidth) {
        // A smaller picture reads as well and much faster.
        const scale = Math.min(1, 640 / video.videoWidth)
        canvas.width = Math.round(video.videoWidth * scale)
        canvas.height = Math.round(video.videoHeight * scale)
        context.drawImage(video, 0, 0, canvas.width, canvas.height)
        const image = context.getImageData(0, 0, canvas.width, canvas.height)
        const code = jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' })
        if (code?.data && found(code.data)) return this.stop()
      }
      this.frame = requestAnimationFrame(scan)
    }
    this.frame = requestAnimationFrame(scan)
  }

  stop() {
    this.stopped = true
    cancelAnimationFrame(this.frame)
    this.stream?.getTracks().forEach(track => track.stop())
    this.stream = undefined
  }
}
