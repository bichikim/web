export const MAX_HOST_CONNECTIONS = 160

const MAX_RETAINED_RESOURCES = 128
const MAX_CALLER_RESOURCES = 24

type Resource = 'connection' | 'download'

export class HostResourceBudget {
  private readonly callers = new Map<string, number>()
  private retained = 0

  reserve(caller: string, resource: Resource): (() => void) | null {
    const cost = resource === 'download' ? 2 : 1
    const used = this.callers.get(caller) ?? 0
    if (used + cost > MAX_CALLER_RESOURCES || this.retained + cost > MAX_RETAINED_RESOURCES) {
      return null
    }
    this.retained += cost
    this.callers.set(caller, used + cost)
    let reserved = true

    return () => {
      if (reserved) {
        reserved = false
        this.retained -= cost
        const remaining = (this.callers.get(caller) ?? cost) - cost
        if (remaining === 0) {
          this.callers.delete(caller)
        } else {
          this.callers.set(caller, remaining)
        }
      }
    }
  }
}
