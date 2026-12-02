import {createMemo, createSignal, onCleanup} from 'solid-js'

type RequestPriority = 'foreground' | 'background'

export const useLatestRequest = (onError: (error: unknown) => void) => {
  const [priority, setPriority] = createSignal<RequestPriority | null>(null)
  const pending = createMemo(() => priority() !== null)
  let sequence = 0
  let disposed = false
  const cancel = (): void => {
    sequence += 1
    setPriority(null)
  }
  const runWithPriority =
    (requestPriority: RequestPriority) =>
    async <Value>(
      request: (current: () => boolean) => Promise<Value>,
      onDiscard?: (value: Value) => Promise<void>,
    ): Promise<Value | null> => {
      if (disposed || (requestPriority === 'background' && pending())) {
        return null
      }
      sequence += 1
      const ticket = sequence
      setPriority(requestPriority)
      try {
        const value = await request(() => !disposed && ticket === sequence)
        if (ticket !== sequence) {
          await onDiscard?.(value)
          return null
        }
        return value
      } catch (error) {
        if (ticket === sequence) {
          onError(error)
        }
        return null
      } finally {
        if (ticket === sequence) {
          setPriority(null)
        }
      }
    }
  onCleanup(() => {
    disposed = true
    cancel()
  })
  return {
    cancel,
    foregroundPending: () => priority() === 'foreground',
    pending,
    run: runWithPriority('foreground'),
    runInBackground: runWithPriority('background'),
  }
}
