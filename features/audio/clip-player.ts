import { isClipUrl } from "@/lib/tracks"

// Only same-origin, reviewed clips enter Web Audio. Keep the current and next buffers.
export class ClipPlayer {
  private context?: AudioContext
  private source?: AudioBufferSourceNode
  private generation = 0
  private buffers = new Map<string, Promise<AudioBuffer>>()
  private requests = new Map<string, AbortController>()

  private load(url: string) {
    if (!isClipUrl(url)) throw new Error("Invalid clip path")
    const cached = this.buffers.get(url)
    if (cached) return cached
    const context = (this.context ??= new AudioContext())
    if (this.buffers.size >= 2) {
      const oldest = this.buffers.keys().next().value!
      this.buffers.delete(oldest)
      this.requests.get(oldest)?.abort()
    }
    const controller = new AbortController()
    this.requests.set(url, controller)
    const timeout = setTimeout(() => controller.abort(), 10000)
    const buffer = fetch(url, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Clip unavailable")
        const decoded = await context.decodeAudioData(await response.arrayBuffer())
        if (decoded.duration < 14.9) throw new Error("Incomplete clip")
        return decoded
      })
      .catch((error) => {
        if (this.requests.get(url) === controller) this.buffers.delete(url)
        throw error
      })
      .finally(() => {
        clearTimeout(timeout)
        if (this.requests.get(url) === controller) this.requests.delete(url)
      })
    this.buffers.set(url, buffer)
    return buffer
  }
  prefetch(url: string) {
    if (this.context) void this.load(url).catch(() => {})
  }
  async play(url: string, positionMs: number, durationMs: number) {
    this.stop()
    const generation = this.generation
    const context = (this.context ??= new AudioContext())
    const [buffer] = await Promise.all([this.load(url), context.resume()])
    if (generation !== this.generation) return false
    const node = context.createBufferSource()
    node.buffer = buffer
    node.connect(context.destination)
    this.source = node
    node.start(0, positionMs / 1000, (durationMs - positionMs) / 1000)
    return true
  }
  stop() {
    this.generation++
    this.source?.stop()
    this.source?.disconnect()
    this.source = undefined
  }
  dispose() {
    this.stop()
    for (const request of this.requests.values()) request.abort()
    this.requests.clear()
    this.buffers.clear()
    void this.context?.close()
    this.context = undefined
  }
}
