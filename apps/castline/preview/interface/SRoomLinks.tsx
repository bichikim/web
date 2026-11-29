import {createSignal, For, Show} from 'solid-js'
import {getRoomLinks} from '../network/client'
import {type RoomLinks, type RoomTicket} from '../network/protocol'
import {button, field} from './styles'

interface SRoomLinksProps {
  readonly seat: RoomTicket
  readonly invite?: boolean
}

const links = [
  {key: 'invitationPath', label: '상대 참전 링크 복사'},
  {key: 'watchPath', label: '관전 링크 복사'},
  {key: 'playerPath', label: '내 자리 복구 링크 복사'},
] as const

export function SRoomLinks(props: SRoomLinksProps) {
  const [busy, setBusy] = createSignal(false)
  const [copied, setCopied] = createSignal(false)
  const [manual, setManual] = createSignal<string | null>(null)
  const [error, setError] = createSignal<string | null>(null)

  async function copy(key: keyof RoomLinks): Promise<void> {
    setBusy(true)
    setCopied(false)
    setManual(null)
    setError(null)
    try {
      const path = (await getRoomLinks(props.seat))[key]
      if (!path) {
        setError('상대가 이미 참가했습니다. 관전 링크를 복사할 수 있습니다.')
        return
      }
      const address = new URL(path, location.origin).href
      try {
        await navigator.clipboard.writeText(address)
        setCopied(true)
      } catch {
        setManual(address)
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '방 링크를 불러오지 못했습니다.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div class="space-y-2" aria-label="대결방 링크">
      <div class="flex flex-wrap gap-2">
        <For each={props.invite ? links : links.slice(1)}>
          {({key, label}) => (
            <button type="button" class={button} disabled={busy()} onClick={() => copy(key)}>
              {label}
            </button>
          )}
        </For>
      </div>
      <Show when={copied()}>
        <p class="m-0 text-xs text-[#a8e9d3]" role="status">
          복사됨
        </p>
      </Show>
      <Show when={manual()}>
        {(address) => (
          <input
            type="url"
            aria-label="복사할 방 링크"
            value={address()}
            readonly
            class={`${field} box-border w-full`}
            onFocus={(event) => event.currentTarget.select()}
          />
        )}
      </Show>
      <Show when={error()}>
        <p class="m-0 text-xs text-[#ffd3ba]" role="alert">
          {error()}
        </p>
      </Show>
    </div>
  )
}
