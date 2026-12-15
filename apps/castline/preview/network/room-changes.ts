export class RoomChanges {
  private readonly events = new EventTarget()
  constructor(private version = 0) {}

  get cursor(): number {
    return this.version
  }

  publish(): void {
    this.version += 1
    this.events.dispatchEvent(new Event('change'))
  }

  async waitAfter(cursor: number, signal: AbortSignal): Promise<number> {
    if (cursor === this.version && !signal.aborted) {
      await new Promise<void>((resolve) => {
        const wake = () => {
          this.events.removeEventListener('change', wake)
          signal.removeEventListener('abort', wake)
          resolve()
        }
        this.events.addEventListener('change', wake, {once: true})
        signal.addEventListener('abort', wake, {once: true})
      })
    }
    return this.version
  }
}
