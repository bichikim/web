import {createSignal, createUniqueId, Show} from 'solid-js'
import {agentGuideLink, getRoomLinks, makeReplayAccess, mcpLink} from '../network/client'
import {type RoomTicket} from '../network/protocol'
import {button, field, smallLabel} from './styles'

type AgentShare =
  | {readonly mode: 'invite'; readonly seat: RoomTicket}
  | {readonly mode: 'handoff'; readonly seat: RoomTicket}
  | {readonly mode: 'replay'; readonly seat: RoomTicket; readonly id: number}

interface SAgentShareProps {
  readonly share: AgentShare
}

const helpText = {
  handoff: '문구를 에이전트 채팅에 붙여 넣으세요. 에이전트가 MCP로 내 자리를 이어서 플레이합니다.',
  invite: '문구를 에이전트 채팅에 붙여 넣으면 MCP로 상대 자리에 참가합니다.',
  replay: '문구를 에이전트 채팅에 붙여 넣으면 선택한 경기를 분석할 수 있습니다.',
}

const copyLabel = {
  handoff: '내 자리 MCP 연결 문구 복사',
  invite: '에이전트 초대 문구 복사',
  replay: 'MCP 분석 문구 복사',
}

async function agentPrompt(share: AgentShare): Promise<string> {
  if (share.mode === 'replay') {
    const {id, seat} = share
    const {replayToken} = await makeReplayAccess(seat, id)
    return [
      'Castline 대결 기록을 MCP로 분석해 주세요.',
      `Streamable HTTP MCP 서버 주소\n${mcpLink()}`,
      `get_replay 인수\n${JSON.stringify({id, replayToken, roomCode: seat.code})}`,
      'nextOffset이 있으면 같은 인수에 offset을 추가해 나머지 단계를 읽으세요.',
      '승부를 가른 시점을 전투 기록에서 찾고, 당시 공개 단서와 마나를 근거로 분석해 주세요.',
    ].join('\n\n')
  }
  const roomCode = share.seat.code
  const links = await getRoomLinks(share.seat)
  const path = share.mode === 'handoff' ? links.playerPath : links.invitationPath
  if (!path) {
    throw new Error('상대가 이미 참가했습니다.')
  }
  const playerUrl = new URL(path, location.origin)
  const playerKey = new URLSearchParams(playerUrl.hash.slice(1)).get('player')
  const input = JSON.stringify({playerKey, roomCode})
  return [
    'Castline 마법 결투를 MCP로 플레이해 주세요.',
    `Streamable HTTP MCP 서버 주소\n${mcpLink()}`,
    `get_rules로 규칙을 읽고 join_room을 호출하세요.\n${input}`,
    ...(share.mode === 'handoff'
      ? ['이 자리의 조작을 요청받았습니다. 같은 access로 take_control을 호출하세요.']
      : [
          'canControl이 거짓이면 같은 자리에 복귀한 상태입니다. 조작을 옮기라는 요청을 받으면 take_control을 호출하세요.',
        ]),
    `브라우저에서 같은 자리로 돌아오는 개인 링크\n${playerUrl.href}`,
    `브라우저에서 공개 상태를 보려면 관전 링크를 여세요.\n${new URL(links.watchPath, location.origin).href}`,
    `상세 규칙과 전체 판정 데이터\n${agentGuideLink(roomCode)}`,
    'join_room의 access를 방 도구에 전달하세요. get_state와 get_history로 상태를 확인하세요.',
    'submit_order에 현재 revision과 TypeScript source를 제출하세요.',
    '상대가 고르는 동안 wait_for_turn의 afterCursor에 마지막 cursor를 전달하세요.',
    '같은 cursor가 오면 계속 기다리고, phase가 ended이면 멈추세요.',
  ].join('\n\n')
}

export function SAgentShare(props: SAgentShareProps) {
  const helpId = createUniqueId()
  const textId = createUniqueId()
  const [busy, setBusy] = createSignal(false)
  const [copied, setCopied] = createSignal(false)
  const [manual, setManual] = createSignal<string | null>(null)
  const [error, setError] = createSignal<string | null>(null)

  async function handleCopy(): Promise<void> {
    setBusy(true)
    setCopied(false)
    setManual(null)
    setError(null)
    try {
      const prompt = await agentPrompt(props.share)
      try {
        await navigator.clipboard.writeText(prompt)
        setCopied(true)
      } catch {
        setManual(prompt)
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '전달할 문구를 만들 수 없습니다.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div class="space-y-2">
      <button
        type="button"
        class={button}
        aria-describedby={helpId}
        disabled={busy()}
        onClick={handleCopy}
      >
        {copyLabel[props.share.mode]}
      </button>
      <Show when={copied()}>
        <span role="status" class="ml-2 text-xs text-[#a8e9d3]">
          복사됨
        </span>
      </Show>
      <p id={helpId} class="m-0 text-xs leading-relaxed text-[#b5c4c7]">
        {helpText[props.share.mode]}
      </p>
      <Show when={manual()}>
        {(prompt) => (
          <div>
            <label class={smallLabel} for={textId}>
              아래 문구를 선택해 복사하세요.
            </label>
            <textarea
              id={textId}
              class={`${field} mt-1 box-border block w-full`}
              readonly
              rows={5}
              value={prompt()}
            />
          </div>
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
