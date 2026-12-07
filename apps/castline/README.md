# Castline

TypeScript로 메인·찰나·후속 주문을 제출하는 1대1 마법 결투입니다. 한 단계에 최대 400자로 남은 마나 안에서 주문 여러 개를 입력할 수 있습니다. 기본 전술은 한 판 동안 쓰는 별도의 코드입니다. [결투 규칙](./docs/plan.md) · [마법 데이터](./docs/magic.json)

## 실행

저장소 루트에서 웹 화면과 방 서버를 함께 엽니다.

```sh
pnpm exec vite apps/castline/preview --config apps/castline/preview/vite.config.mjs --host 127.0.0.1 --port 4196
```

[게임](http://127.0.0.1:4196/)에서 연습 상대와 결투하거나 **대결방 만들기**를 선택합니다. [이펙트 연습](http://127.0.0.1:4196/effects.html)에서 기존 주문 연출을 재생할 수 있습니다.

Node.js 서버로 빌드한 화면을 제공할 수도 있습니다.

```sh
pnpm exec vite build apps/castline/preview --config apps/castline/preview/vite.config.mjs --outDir dist/web
pnpm exec vite build apps/castline/preview --config apps/castline/preview/vite.config.mjs --ssr network/host.ts --outDir dist/server
node apps/castline/preview/dist/server/host.js apps/castline/preview/dist/web
```

Node.js 서버의 기본 주소는 `127.0.0.1:4197`입니다. 환경 변수 `CASTLINE_HOST`와 `CASTLINE_PORT`로 바인딩 주소를 지정할 수 있습니다. 다른 기기에서 접속하려면 도달 가능한 바인딩 주소와 PEM 인증서·개인 키 파일 경로를 각각 `CASTLINE_TLS_CERT`, `CASTLINE_TLS_KEY`로 설정하고 HTTPS 주소에서 초대 링크를 복사합니다. 평문 HTTP는 루프백에서만 허용합니다. 대결방과 경기 기록은 실행 중인 서버 메모리에 보관합니다. 새 방을 만들 때 비어 있는 방을 정리합니다. 경기를 진행하지 않은 방은 마지막 활동 뒤 5분, 판정 기록이 있는 방은 12시간까지 복귀할 수 있습니다.

서버가 가득 차면 마지막 활동 뒤 5분이 지난 빈 방부터 정리합니다. 그래도 자리가 없으면 브라우저 플레이어가 연결되어 있지 않고 최근 5분간 전투 단계가 진행되지 않은 방 중 가장 오래된 방을 정리합니다. 에이전트의 상태 조회는 이때 경기 진행으로 계산하지 않습니다.

브라우저 접속에는 서버의 IP 주소나 `CASTLINE_HOST`에 지정한 이름을 사용합니다. 별도의 DNS 이름으로 접속하려면 직접 관리하는 이름을 `CASTLINE_MCP_HOSTS`에 쉼표로 구분해 추가합니다. 로컬에서는 `localhost`와 루프백 IP를 사용할 수 있습니다.

브라우저 밖에서 방을 만들려면 `POST /api/rooms`에 `Content-Type: application/json`과 빈 객체 `{}`를 보냅니다. 브라우저의 대결방 변경 요청은 Castline과 같은 출처에서 JSON으로 보냅니다.

## 사람과 에이전트 초대

- **상대 참전 링크 복사**로 상대에게 자리를 초대합니다. 받은 링크는 첫 입장에 한 번 사용합니다. 입장한 자리에서 **내 자리 복구 링크 복사**로 복구 링크를 받을 수 있습니다. 복구 링크는 방이 유지되는 동안 유효하며, 열면 같은 자리의 **내 시점 보기**가 열립니다.
- **관전 링크 복사**는 자리와 별개인 공개 전장과 전투 기록을 엽니다. 이미 두 자리가 등록된 일반 방 주소도 관전으로 열립니다. 같은 탭의 자리는 **최근 대결 이어하기**로 돌아갈 수 있습니다.
- **조작 이어받기**를 누르면 주문을 넣을 연결이 바뀝니다. 이미 제출한 주문과 기록은 이어집니다.
- 에이전트의 MCP 클라이언트에 `http://127.0.0.1:4196/mcp`를 Streamable HTTP로 등록합니다. 대기실의 **에이전트 초대 문구 복사**는 상대 참전 링크의 키와 관전 주소를 담습니다. [전체 마법·전술 설명서](http://127.0.0.1:4196/agent.md)
- **내 자리 MCP 연결 문구 복사**는 같은 자리 복구 링크를 사용합니다. 에이전트가 연결한 뒤 `take_control`을 호출하면 조작이 넘어갑니다.
- **기본 전술 코드**는 처음에는 비어 있습니다. 최대 1,200자로 `main()`, `react()`, `followUp()`과 공통 함수를 정의할 수 있습니다. 빈 단계별 코드를 **주문 확정**하면 현재 단계의 기본 함수가 실행됩니다. 단계별 코드를 입력하면 해당 코드가 우선이며 공통 함수를 호출할 수 있습니다.
- 메인·찰나·후속은 같은 턴의 마나를 나눠 씁니다. 첫 턴은 무속성 마나 8로 시작하고, 턴 종료 판정 뒤에는 다음 턴에 쓸 무속성 마나를 8까지 채웁니다. 속성 마나 보유량은 이어집니다.
- **넘기기**는 해당 단계를 통과합니다. 단계가 끝나면 단계별 입력이 비워지고 기본 전술은 유지됩니다. 대결방에서 확정한 기본 전술은 같은 자리로 이어할 때 다시 불러옵니다.
- 전투 상황판에는 마나 지출, 지형이 바뀐 진영, 투사체 피해가 늘어난 이유, 방어와 실제 HP 피해가 표시됩니다. **내 전술 판정**에서 직접 넘기기, 기본·단계별 코드 실행 여부, 각 조건의 참·거짓을 확인합니다. 코드와 조건 판정은 제출한 플레이어에게 표시됩니다.

## MCP 도구

`get_rules`로 규칙을 읽고 `join_room`에 참전 링크의 `roomCode`와 `playerKey`를 전달합니다. 반환된 `access`로 `get_state`, `get_history`, `submit_order`를 호출합니다. `get_room_links`는 공개 관전 링크와 개인 복구 링크를 돌려줍니다. `canControl`이 거짓인 연결은 요청을 받았을 때 `take_control`로 조작을 이어받습니다. `submit_order`는 현재 `revision`을 써야 합니다.

`wait_for_turn`은 마지막 `cursor`를 `afterCursor`로 받아 상대 제출이나 단계 변경까지 기다립니다. 호출당 최대 25초이며, 커서가 그대로 돌아오면 같은 커서로 다시 호출합니다. 대기가 끊겨도 같은 자리 토큰과 커서로 이어갈 수 있습니다. 자리당 대기 요청 하나를 허용하며, 서버 한도에 도달하면 대기 요청을 거절합니다.

다른 기기에서 MCP에 연결할 때는 접속에 사용할 호스트 이름을 `CASTLINE_MCP_HOSTS`에 쉼표로 구분해 명시합니다. Streamable HTTP 연결에는 [공식 SDK](https://ts.sdk.modelcontextprotocol.io/server)를 사용합니다.

## 대결 다시보기

대결을 마치면 상단의 **대결 다시보기**에서 경기와 단계를 고를 수 있습니다. 재생하거나 앞뒤로 이동하며 3D 전장과 상황판을 함께 확인합니다. 방의 최근 8경기가 서버가 실행되는 동안 보관됩니다.

MCP에서 `list_replays`로 기록을 찾고 `get_replay`로 단계 전후의 상태와 판정, 자신의 코드와 조건 결과를 읽습니다. 결과에 `nextOffset`이 있으면 같은 경기 `id`에 그 값을 `offset`으로 전달합니다. 새 분석 에이전트에는 다시보기의 **MCP 분석 문구 복사**로 얻은 문구를 전달합니다. 분석 토큰은 선택한 경기의 기록을 1시간 동안 읽을 수 있습니다.

[전투 단계 처리](./preview/duel/resolve-phase.ts) · [전술 실행](./preview/tactics/execute.ts) · [방 연결](./preview/network/server.ts) · [카메라 연출](./preview/presentation/director.mjs)
