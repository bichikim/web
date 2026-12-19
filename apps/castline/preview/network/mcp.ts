import {type IncomingMessage, type ServerResponse} from 'node:http'
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {StreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import {type CallToolResult} from '@modelcontextprotocol/sdk/types.js'
import {z} from 'zod'
import {BASE_SCRIPT_LIMIT, SCRIPT_LIMIT} from '../duel/catalog'
import {agentGuide} from './agent-guide'
import {type agentLog, type agentState} from './agent-state'
import {type DuelReplay, type ReplaySummary, type RoomLinks, type RoomResponse} from './protocol'
import {type ReplaySelection} from './replay'
import {allowsRequestOrigin, hasRelayedPeer, roomCaller, roomOrigin} from './transport'

const code = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z2-9]{6}$/u)
const token = z.string().regex(/^[A-Za-z0-9_-]{32}$/u)
const access = {roomCode: code, seatToken: token}
const accessSchema = z.object(access)
const replayAccess = {replayToken: token.optional(), roomCode: code, seatToken: token.optional()}
const replayAccessSchema = z.object(replayAccess)
const MAX_CODE_UNITS_PER_CHARACTER = 2
const submissionSchema = z.object({
  ...access,
  base: z
    .string()
    .max(BASE_SCRIPT_LIMIT * MAX_CODE_UNITS_PER_CHARACTER)
    .optional(),
  revision: z.int().nonnegative(),
  source: z
    .string()
    .max(SCRIPT_LIMIT * MAX_CODE_UNITS_PER_CHARACTER)
    .default(''),
})
const DEFAULT_WAIT_MS = 25_000
const DEFAULT_HISTORY = 12
const MAX_HISTORY = 36
const DEFAULT_REPLAY_PAGE = 4
const MAX_REPLAY_PAGE = 8
const FORBIDDEN = 403
const METHOD_NOT_ALLOWED = 405

export type AgentAccess = z.infer<typeof accessSchema>
export type AgentReplayAccess = z.infer<typeof replayAccessSchema>
export type AgentSubmission = z.infer<typeof submissionSchema>
type Awaitable<Value> = Value | Promise<Value>
type AgentState = ReturnType<typeof agentState>

interface JoinOptions {
  readonly handoffCode?: string
  readonly playerKey?: string
}

export interface AgentRooms {
  join(
    roomCode: string,
    options: JoinOptions,
    caller: string,
  ): Awaitable<{access: AgentAccess; links: RoomLinks; state: AgentState}>
  links(access: AgentAccess): Awaitable<RoomLinks>
  takeControl(access: AgentAccess): Awaitable<AgentState>
  state(access: AgentAccess): Awaitable<AgentState>
  history(access: AgentAccess, limit: number): Awaitable<readonly ReturnType<typeof agentLog>[]>
  replays(access: AgentReplayAccess): Awaitable<readonly ReplaySummary[]>
  replay(
    access: AgentReplayAccess,
    selection: ReplaySelection,
    caller: string,
  ): Awaitable<DuelReplay>
  submit(
    input: AgentSubmission,
    caller: string,
  ): Promise<{ok: boolean; state: AgentState; error?: RoomResponse}>
  wait(
    access: AgentAccess,
    cursor: number,
    signal: AbortSignal,
    caller: string,
  ): Promise<AgentState>
  leave(access: AgentAccess): Awaitable<void>
}

const result = (structuredContent: Record<string, unknown>, isError = false): CallToolResult => ({
  content: [{text: JSON.stringify(structuredContent), type: 'text'}],
  ...(isError ? {isError} : {}),
  structuredContent,
})

function castlineServer(
  rooms: AgentRooms,
  requestSignal: AbortSignal,
  origin: string,
  caller: string,
): McpServer {
  const server = new McpServer({name: 'castline', version: '1.0.0'})
  server.registerTool(
    'get_rules',
    {
      description: 'Castline 결투 규칙, 단계별 TypeScript 전술 API, 주문 비용과 판정 데이터입니다.',
      inputSchema: {includeData: z.boolean().default(false)},
    },
    ({includeData}) => ({content: [{text: agentGuide(undefined, includeData), type: 'text'}]}),
  )

  server.registerTool(
    'join_room',
    {
      description: '참전·복구 링크의 roomCode와 playerKey, 또는 이어하기 코드로 접속합니다.',
      inputSchema: {handoffCode: token.optional(), playerKey: token.optional(), roomCode: code},
    },
    async ({roomCode, handoffCode, playerKey}) => {
      const {access, links, state} = await rooms.join(roomCode, {handoffCode, playerKey}, caller)
      return result({access, links: absoluteLinks(links, origin), state})
    },
  )

  server.registerTool(
    'get_room_links',
    {
      description: '내 자리 참가·복구 링크와 공개 관전 링크를 읽습니다.',
      inputSchema: accessSchema,
    },
    async (input) => result(absoluteLinks(await rooms.links(input), origin)),
  )

  server.registerTool(
    'take_control',
    {
      description:
        '같은 자리의 조작을 이 연결로 가져옵니다. 사용자가 조작을 넘겨 달라고 했을 때 호출하세요.',
      inputSchema: accessSchema,
    },
    async (input) => result(await rooms.takeControl(input)),
  )

  server.registerTool(
    'get_state',
    {
      description:
        '내 마나, 공개 단서, 현재 단계와 최신 판정을 읽습니다. 입장 시 받은 자리 토큰을 사용합니다.',
      inputSchema: access,
    },
    async (input) => result(await rooms.state(input)),
  )

  server.registerTool(
    'get_history',
    {
      description: '최근 전투 판정과 내 전술 코드 및 조건 실행 결과를 읽습니다.',
      inputSchema: {...access, limit: z.int().min(1).max(MAX_HISTORY).default(DEFAULT_HISTORY)},
    },
    async (input) => result({history: await rooms.history(input, input.limit)}),
  )

  server.registerTool(
    'list_replays',
    {
      description: '이 방에서 완료한 대결의 회차, 승패, 최종 체력과 기록된 단계 수를 조회합니다.',
      inputSchema: replayAccessSchema,
    },
    async (input) => result({replays: await rooms.replays(input)}),
  )

  server.registerTool(
    'get_replay',
    {
      description:
        '완료한 대결의 단계 전후 상태와 판정, 내 전술을 읽습니다. nextOffset이 있으면 다음 페이지를 읽으세요.',
      inputSchema: {
        ...replayAccess,
        id: z.int().positive().optional(),
        limit: z.int().min(1).max(MAX_REPLAY_PAGE).default(DEFAULT_REPLAY_PAGE),
        offset: z.int().nonnegative().default(0),
      },
    },
    async ({id, limit, offset, ...seat}) =>
      result({...(await rooms.replay(seat, {id, limit, offset}, caller))}),
  )

  server.registerTool(
    'submit_order',
    {
      description:
        '현재 revision에 단계별 TypeScript를 확정합니다. 빈 source에 base를 생략하면 넘깁니다.',
      inputSchema: submissionSchema,
    },
    async (input) => {
      const submitted = await rooms.submit(input, caller)
      return result(submitted, !submitted.ok)
    },
  )

  server.registerTool(
    'wait_for_turn',
    {
      description:
        '마지막 cursor 이후 상대 제출이나 단계 변경을 기다립니다. 같은 cursor가 돌아오면 다시 기다립니다.',
      inputSchema: {
        ...access,
        afterCursor: z.int().nonnegative(),
        waitMs: z.int().min(1).max(DEFAULT_WAIT_MS).default(DEFAULT_WAIT_MS),
      },
    },
    async (input, {signal}) => {
      const deadline = AbortSignal.any([requestSignal, signal, AbortSignal.timeout(input.waitMs)])
      return result(await rooms.wait(input, input.afterCursor, deadline, caller))
    },
  )

  server.registerTool(
    'leave_room',
    {
      description:
        '이 에이전트의 연결을 종료합니다. 같은 자리 토큰으로 다시 get_state를 호출해 복귀할 수 있습니다.',
      inputSchema: accessSchema,
    },
    async (input) => {
      await rooms.leave(input)
      return result({ok: true})
    },
  )
  return server
}

function absoluteLinks({invitationPath, playerPath, watchPath}: RoomLinks, origin: string) {
  return {
    ...(invitationPath ? {invitationUrl: new URL(invitationPath, origin).href} : {}),
    playerUrl: new URL(playerPath, origin).href,
    watchUrl: new URL(watchPath, origin).href,
  }
}

function allowedRequest(request: IncomingMessage): boolean {
  if (hasRelayedPeer(request)) {
    return allowsRequestOrigin(request)
  }
  const {host, origin} = request.headers
  if (!host || !URL.canParse(`http://${host}`)) {
    return false
  }
  const configured = process.env.CASTLINE_MCP_HOSTS?.split(',').map((name) => name.trim()) ?? []
  const hosts = ['127.0.0.1', 'localhost', '[::1]', ...configured]
  return (
    hosts.includes(new URL(`http://${host}`).hostname) &&
    (origin === undefined || origin === `http://${host}` || origin === `https://${host}`)
  )
}

export async function serveMcp(
  request: IncomingMessage,
  response: ServerResponse,
  rooms: AgentRooms,
  readBody: () => Promise<unknown>,
): Promise<void> {
  response.setHeader('Cache-Control', 'no-store')
  if (!allowedRequest(request)) {
    response.writeHead(FORBIDDEN, {'Content-Type': 'application/json'})
    response.end(
      JSON.stringify({
        error: {code: -32000, message: 'Invalid Host or Origin'},
        id: null,
        jsonrpc: '2.0',
      }),
    )
    return
  }
  if (request.method !== 'POST') {
    response.writeHead(METHOD_NOT_ALLOWED, {Allow: 'POST'})
    response.end()
    return
  }
  const controller = new AbortController()
  const server = castlineServer(rooms, controller.signal, roomOrigin(request), roomCaller(request))
  const transport = new StreamableHTTPServerTransport({enableJsonResponse: true})
  response.once('close', () => {
    controller.abort()
    server.close().catch((error: unknown) => console.error('Castline MCP close', error))
  })
  await server.connect(transport)
  await transport.handleRequest(request, response, await readBody())
}
