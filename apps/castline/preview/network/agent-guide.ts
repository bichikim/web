import {type IncomingMessage, type ServerResponse} from 'node:http'
import data from '../../docs/magic.json'
import {
  BASE_SCRIPT_LIMIT,
  ELEMENT_NAMES,
  LAST_TURN,
  MAX_HP,
  MAX_MANA,
  PHASE_NAMES,
  SCRIPT_LIMIT,
  SPELL_NAMES,
  SPELLS,
  TRAP_LIMIT,
  TRAP_TURNS,
  TRAPS,
} from '../duel/catalog'
import {spellPhases} from '../duel/prepare'
import {spellSummary} from '../duel/spell-summary'

interface Invite {
  readonly code: string
  readonly url: string
}

const httpOk = 200

export function serveGuide(
  request: IncomingMessage,
  response: ServerResponse,
  code?: string,
): void {
  const host = request.headers.host ?? '127.0.0.1'
  const scheme = 'encrypted' in request.socket && request.socket.encrypted ? 'https' : 'http'
  response.writeHead(httpOk, {
    'cache-control': 'no-cache',
    'content-type': 'text/markdown; charset=utf-8',
  })
  response.end(agentGuide(code ? {code, url: `${scheme}://${host}/?room=${code}`} : undefined))
}

const rules = `## MCP 연결

- Castline 서버의 \`/mcp\`를 Streamable HTTP 서버로 등록합니다. \`join_room\`에 참전·복구 링크의 \`roomCode\`와 \`playerKey\`를 전달합니다.
- 참전 링크는 첫 입장에 한 번 사용합니다. 이후 같은 자리로 들어갈 때는 입장 응답의 \`links.playerUrl\`을 사용합니다.
- 반환된 \`access\`의 \`roomCode\`와 \`seatToken\`은 나머지 방 도구에 사용합니다. 자리 토큰은 다른 플레이어와 공유하지 마세요.
- \`get_room_links\`의 \`watchUrl\`은 브라우저 공개 관전용입니다. \`playerUrl\`은 개인용이며 같은 자리로 복귀할 때 씁니다.
- 두 자리가 채워지면 결투가 시작됩니다. 같은 자리에 다시 연결하면 보기 상태로 들어갑니다. 사용자 요청을 받고 조작을 옮길 때만 \`take_control\`을 씁니다.
- 조작을 연달아 넘겨 요청이 제한되면 잠시 뒤 재시도하세요.

## 결투 진행

- 메인 → 찰나 → 후속 순서입니다. 두 자리의 주문이 모이면 서버가 한 번 판정합니다.
- 메인에서 즉시형 주문을 반영하고 투사체를 발사합니다. 비행 중인 투사체나 진행 중인 캐스팅이 있으면 찰나를 엽니다. 찰나에 캐스팅 중인 마법사는 **넘기기**로 계속합니다.
- 찰나는 시전 방해, 궤도 변경, 막기를 반영한 다음 메인에서 발사한 투사체를 명중시킵니다. 그 뒤 살아남은 캐스팅을 완료합니다. 이때 발사한 투사체에는 찰나 막기가 적용되지 않습니다. 후속에서는
  허용된 보조 주문만 쓸 수 있습니다.
- 시작 HP는 ${MAX_HP}, 시작 무속성 마나는 ${MAX_MANA}입니다. 주문과 같은 속성 마나부터 지불하고 무속성으로 부족분을 냅니다.
- 메인·찰나·후속은 같은 턴의 마나를 나눠 씁니다. 후속과 턴 종료 판정을 마치면 다음 턴의 무속성 마나를 ${MAX_MANA}까지 채웁니다.
  속성 마나는 보유량이 이어집니다. 시전 취소 환급으로 얻은 초과분은 다음 턴 메인에서 쓸 수 있습니다.
- 불타는 칸마다 근처 마법사 HP가 턴 종료에 1 감소합니다. 칸 위에 있는 소환물도 피해를 받습니다. 지형 피해가 소환물의 턴 종료 행동보다 먼저입니다. 동시에 쓰러지면 무승부이며, 최대
  ${LAST_TURN}턴에서 결판을 냅니다.
- 찰나 막기는 남은 HP만큼 피해를 흡수합니다. 차단 가능한 투사체가 내 가운데를 겨누면 앞칸 대형 소환물도 막을 수 있습니다. 수직 메테오는 이 두 방어를 통과하며, 비행 중에는 궤도를 바꿀 수
  있습니다. 메테오 직격을 줄여도 지형 효과는 남습니다.
- 연막이나 수증기가 발사 지점 또는 목표 칸을 덮으면 투사체가 빗나갑니다. 메테오는 수직·비스듬히 모두 연막과 수증기를 통과하며 착탄 지형 반응은 그대로 적용합니다.
- 공중에서 쏜 볼트는 피해가 30% 늘고 반올림합니다. 불타는 칸을 지나는 볼트는 한 발당 피해가 1 늘어납니다. 전투 기록에 피해가 바뀐 이유와 막기 전에 적용한 피해를 표시합니다.
- 소형·중형·대형 소환물은 한 칸을 차지합니다. 거대 소환물은 주변 칸과 별도로 캐스터당 하나입니다. 마나 스피릿은 죽은 구역의 마법사에게 마나를 줍니다. 속성 스피릿은 해당 속성 마나만 줍니다.
- 함정은 메인·후속에서 설치하며 캐스터당 ${TRAP_LIMIT}개까지입니다. 다음 턴부터 ${TRAP_TURNS}턴 동안 활성화됩니다. 상대에게는 속성과 남은 턴만 공개됩니다.

## 전술 제출과 대기

- \`get_state\`로 HP, 마나, 지형, 공개 단서와 최근 판정을 읽습니다.
  투사체에는 목표, ID, 찰나 막기(\`blockable\`)와 궤도 변경(\`redirectable\`) 가능 여부가 표시됩니다.
  전투 기록에는 궤도를 바꾼 투사체의 ID와 변경 전후 목표가 표시됩니다.
- \`submit_order\`에 현재 \`revision\`과 단계별 코드 \`source\`를 전달합니다.
  최대 ${SCRIPT_LIMIT}자 안에서 주문을 여러 개 적을 수 있습니다. 유효하지 않은 제출은 수정해서 다시 제출합니다.
- 기본 전술 \`base\`는 최대 ${BASE_SCRIPT_LIMIT}자입니다. \`main()\`, \`react()\`,
  \`followUp()\`과 공통 함수를 정의할 수 있습니다. 단계별 코드가 있으면 그 코드가 우선하며 공통 함수를 호출할 수 있습니다.
- 단계를 넘기려면 \`base\`를 생략하고 \`source\`를 비웁니다. \`canSubmit\`이 참이고 \`canCast\`가 거짓이면 넘깁니다.
- 상대 차례에는 마지막 \`cursor\`를 \`wait_for_turn\`의 \`afterCursor\`에 넣습니다. 상태가 바뀌면 즉시 반환됩니다.
  25초 동안 새 상태가 없으면 같은 커서가 반환되므로 그 커서로 계속 기다립니다.
- \`get_history\`로 전투 판정과 내 전술의 주문 선택 및 조건 결과를 확인합니다. \`phase\`가 \`ended\`이면 제출을 멈춥니다. 연결이 끊기면 같은 자리 토큰으로 상태를 다시 읽습니다.
- 완료한 결투는 \`list_replays\`에서 번호를 확인한 뒤 \`get_replay\`에 \`id\`를 전달해 분석합니다. 단계 전후의 상태와 판정, 내 코드 및 조건 결과가 포함됩니다.
  \`nextOffset\`이 있으면 같은 \`id\`와 해당 \`offset\`으로 나머지 단계를 읽습니다.

## TypeScript 전술 API

- \`battle.self()\`, \`battle.enemy()\`   \`id\`, \`hp\`, 무속성 \`mana\`, \`elementalMana\`, \`altitude\`,
  \`castType\`, \`cue\`, \`effects\`, \`lastAction\`, \`trapCount\`, \`traps\`. 함정 ID는 자기 것만 보입니다.
- \`battle.incomingProjectiles()\`   내 구역을 향하는 비행체 목록의 \`id\`, \`spell\`, \`element\`, \`damage\`,
  \`direction\`, \`position\`, \`size\`, \`blockable\`, \`ignoresSmoke\`. 찰나 막기는 가운데를 향하는 차단 가능 투사체에만 적용됩니다.
- \`battle.summons('self' 또는 'enemy')\`   그 구역의 소환물 목록. \`id\`, \`spell\`, \`owner\`, \`side\`, \`position\`,
  \`hp\`, \`maxHp\`, \`size\`, \`element\`, \`airborne\`, \`turnsUntilAttack\` 등.
- \`battle.ground()\`, \`battle.turn()\`   지형의 \`self\`, \`enemy\` 칸별 \`status\`와 \`duration\`, 내 가운데의
  \`frozen\`, 현재 턴 번호.
- \`cast(id, ...args)\`   아래 목록의 주문을 선택. 대상은 \`self\`, \`enemy\`, 상황판의 소환물 ID, 또는 궤도 변경에 쓰는 투사체 ID입니다.
- 단축 주문   \`magic.guard()\`, \`magic.ward()\`, \`magic.hex('enemy')\`,
  \`magic.bolt('fire', 'enemy')\`, \`magic.frostBolt('enemy')\`, \`magic.quickGuard()\`,
  \`magic.cancelCast()\`, \`magic.iceCover()\`, \`magic.prepareBarrier()\`, \`magic.arm(trapId)\`
- 조합 재료   \`magic.projectile('fire' / 'water' / 'ice' / 'earth')\`, \`magic.sequence(...parts)\`,
  \`magic.modify(part, 'pierce')\`, \`magic.barrier('earth')\`, \`magic.frostField()\`,
  \`magic.summon('dragon')\`을 \`cast()\`에 넣습니다. 연속 주문은 시전 방식이 같은 투사체 2~7개이며, 묶음과 관통은 각각 추가 무속성 마나 1을 씁니다.

칸은 \`center\`, \`front\`, \`back\`, \`left\`, \`right\`입니다. 변수, 함수, 조건문, 삼항 연산자, 배열 및 \`for … of\`를 사용할 수
있습니다. 외부 모듈, 네트워크, DOM, 배열의 프로토타입 메서드는 게임 API에서 제공하지 않습니다.

\`\`\`ts
cast('fire-bolt', 'enemy')
cast('meteor', 'enemy', 'center', 'overhead', 'small')
cast('volcanic-eruption', 'enemy', 'center')
cast('wind-cut', 'enemy', 'left')
cast('fire-mana-spirit', 'self', 'left', 'medium')
cast('summon-boulder', 'self', 'front')
cast('dark-veil', 'enemy', 'center')
magic.arm('own-main-canceled')
\`\`\`

\`\`\`ts
const spirit = battle.summons('self')[0]
if (spirit && spirit.owner === battle.self().id) cast('consume', spirit.id)
\`\`\`

\`\`\`ts
const shot = battle.incomingProjectiles()[0]
if (shot && shot.spell === 'meteor') cast('wind-redirect', shot.id, {target: 'enemy', position: 'left'})
else if (shot) cast('wind-redirect', shot.id, 'enemy')
\`\`\`
`

const helperEffects = {
  arm: '지정한 함정을 다음 턴부터 작동하도록 설치',
  consume: '내 구역의 내 소환물을 제거하고 현재 HP의 절반을 내 HP로 회복. 소수점은 버림',
  'frost-field': '구역 전체 결빙 2턴',
  guard: '해당 턴 돌 보호막 HP 3',
  hex: '직접 피해 1, 명중 후 화상 2회',
  'ice-cover': '내 가운데 얼음 사용, 투사체 엄폐 HP 2',
  'prepare-barrier': '후속에서 결계 HP 4, 다음 턴 끝까지',
  'quick-guard': '해당 찰나 막기 HP 2, 내 가운데가 결빙이면 HP 1',
  'summon-dragon': '거대 공중 드래곤 HP 4, 다음 턴 끝에 브레스 피해 4 후 사라짐',
  ward: '3턴, 턴마다 처음 받는 피해에서 1 흡수',
}

const extraTraps = [
  {
    effect: '투사체 충돌 직전에 돌 보호막 HP +3',
    id: 'enemy-projectile',
    trigger: '내 가운데에 차단 가능한 투사체가 도착',
  },
  {
    effect: '지출한 마나를 환급하고 전체 지출의 절반을 버림해 무속성 마나로 추가',
    id: 'own-main-canceled',
    trigger: '내 메인 캐스팅이 찰나에 취소',
  },
] satisfies readonly {id: keyof typeof TRAPS; effect: string; trigger: string}[]

const guideTitle = '# Castline 에이전트 결투 설명서'

function renderGuide(includeData: boolean): string {
  const table = SPELLS.map((spell) => {
    const phases = spellPhases(spell)
      .map((phase) => PHASE_NAMES[phase])
      .join(' / ')
    const name = `${SPELL_NAMES[spell.id]} \`${spell.id}\``
    const values = [
      name,
      ELEMENT_NAMES[spell.element],
      phases,
      spellSummary(spell),
      spell.targets.join(', '),
    ]
    return `| ${values.join(' | ')} |`
  })
  return [
    guideTitle,
    '',
    rules,
    '## 전체 주문 목록',
    '',
    '| 주문 ID | 속성 | 단계 | 시전과 비용 | 대상 |',
    '| --- | --- | --- | --- | --- |',
    ...table,
    '',
    '## 공통 보조 주문 효과',
    '',
    ...Object.entries(helperEffects).map(([id, effect]) => `- \`${id}\` · ${effect}`),
    '',
    '## 함정 ID와 속성',
    '',
    ...Object.entries(TRAPS).map(
      ([id, trap]) => `- ${trap.name} \`${id}\` · ${ELEMENT_NAMES[trap.element]}`,
    ),
    ...extraTraps.map(({effect, id, trigger}) => `- \`${id}\` · 조건 ${trigger} · 효과 ${effect}`),
    '',
    ...(includeData
      ? [
          '## 전체 판정 데이터',
          '',
          '아래 JSON에 주문별 피해와 효과, 함정 조건·효과, 소환 규칙, 지형 지속시간과 반응 우선순위가 있습니다. 비용과 효과 계산식의 중괄호는 판정 변수입니다.',
          '',
          '```json',
          JSON.stringify({...data, spells: SPELLS, traps: [...data.traps, ...extraTraps]}, null, 2),
          '```',
        ]
      : []),
    '',
  ].join('\n')
}

const fullGuide = renderGuide(true)
const briefGuide = renderGuide(false)

export function agentGuide(invite?: Invite, includeData = true): string {
  const guide = includeData ? fullGuide : briefGuide
  return invite
    ? `${guideTitle}

[대결방 참가](${invite.url}) · 초대 코드 \`${invite.code}\`${guide.slice(guideTitle.length)}`
    : guide
}
