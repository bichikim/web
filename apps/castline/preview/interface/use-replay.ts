import {type Accessor, createSignal, onCleanup} from 'solid-js'
import {type Duel} from '../duel/types'
import {getReplay, listReplays} from '../network/client'
import {type DuelReplay, type ReplaySummary, type RoomTicket} from '../network/protocol'
import {type DuelStage} from '../presentation/types'

interface UseReplayOptions {
  readonly liveDuel: Accessor<Duel>
  readonly seat: Accessor<RoomTicket | null>
  readonly stage: Accessor<Pick<DuelStage, 'play' | 'reset'> | null>
}

export function useReplay(options: UseReplayOptions) {
  const [archive, setArchive] = createSignal<readonly ReplaySummary[]>([])
  const [recording, setRecording] = createSignal<DuelReplay | null>(null)
  const [position, setPosition] = createSignal(0)
  const [playing, setPlaying] = createSignal(false)
  const [loading, setLoading] = createSignal(false)
  const [error, setError] = createSignal<string | null>(null)
  let requestVersion = 0
  let animationVersion = 0
  const frames = () => recording()?.frames ?? []
  const current = () => (position() === 0 ? null : frames()[position() - 1])
  const duel = () => current()?.after ?? frames()[0]?.before ?? options.liveDuel()

  function seek(index: number, timeline = frames()): void {
    animationVersion += 1
    const target = Math.min(Math.max(index, 0), timeline.length)
    setPlaying(false)
    setPosition(target)
    options.stage()?.reset(timeline[target - 1]?.after ?? timeline[0]?.before ?? options.liveDuel())
  }

  async function open(id?: number): Promise<void> {
    const ticket = options.seat()
    if (ticket === null) {
      return
    }
    if (playing()) {
      seek(position())
    }
    requestVersion += 1
    const version = requestVersion
    setLoading(true)
    setError(null)
    try {
      const list = id === undefined ? (await listReplays(ticket)).replays : archive()
      const match = id ?? list[0]?.id
      if (version === requestVersion && match !== undefined) {
        const next = await getReplay(ticket, match)
        if (version === requestVersion) {
          setArchive(list)
          setRecording(next)
          seek(0, next.frames)
        }
      }
    } catch (reason) {
      if (version === requestVersion) {
        setError(reason instanceof Error ? reason.message : '다시보기를 불러오지 못했습니다.')
      }
    } finally {
      if (version === requestVersion) {
        setLoading(false)
      }
    }
  }

  async function play(continuous: boolean): Promise<void> {
    const timeline = frames()
    if (playing() || loading() || timeline.length === 0) {
      return
    }
    const currentPosition = position()
    const start = continuous && currentPosition === timeline.length ? 0 : currentPosition
    if (start !== currentPosition) {
      seek(0)
    }
    animationVersion += 1
    const version = animationVersion
    const end = continuous ? timeline.length : start + 1

    async function playNext(index: number): Promise<void> {
      const frame = timeline[index]
      if (version !== animationVersion || index >= end || !frame) {
        return
      }
      await options.stage()?.play(frame)
      if (version === animationVersion) {
        setPosition(index + 1)
        await playNext(index + 1)
      }
    }

    setPlaying(true)
    try {
      await playNext(start)
    } catch {
      if (version === animationVersion) {
        seek(position())
        setError('3D 재생을 완료하지 못했습니다. 단계 선택으로 판정을 확인하세요.')
      }
    } finally {
      if (version === animationVersion) {
        setPlaying(false)
      }
    }
  }

  function close(): void {
    requestVersion += 1
    setLoading(false)
    setError(null)
    setRecording(null)
    seek(0, [])
  }

  onCleanup(() => {
    requestVersion += 1
    animationVersion += 1
  })

  return {
    active: () => recording() !== null,
    archive,
    close,
    current,
    duel,
    error,
    frames,
    history: () => frames().slice(0, position()),
    loading,
    open,
    pause: () => seek(position()),
    play,
    playing,
    position,
    recording,
    seek,
  }
}
