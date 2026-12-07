# To The X

멸망하는 고향에서 모함을 준비하고 지속 가능한 생존 기반을 만드는 실시간 싱글플레이 프로토타입이다.

## 실행

프런트엔드는 SolidJS 2와 Vite에서 실행한다. 여정 API는 Node.js 서버가 처리한다.

저장소 루트에서 의존성을 설치한 뒤 프런트엔드를 실행한다.

```sh
pnpm install
pnpm --filter @apps/to-the-x exec vite --host 127.0.0.1 --port 4310 --strictPort
```

[로컬 플레이](http://127.0.0.1:4310). 탐사 이벤트와 이야기 실험의 LLM 생성을 사용하려면 [이벤트 API 실행 안내](src/server/README.md)에 따라 별도 서버와 제공자를 설정한다. API 키는 서버의 `.env`에서만 읽는다.

## 조작

- 고향의 우주정거장에서 모함 건조를 시작하고 완공되면 인원·물자를 싣는다. 여러 모함을 건조하고 독립적으로 운영할 수 있다.
- 지도에서 항성·행성·위성·소행성대·함선을 선택한다. 휠·핀치로 확대·축소하며 성도와 항성계를 오간다. 모함을 두 번 누르면 상세 화면으로 이동한다.
- 명령 입력에서 대상과 행동을 입력하거나 자동완성 목록을 선택한다. Enter로 블록을 확정하고 명령 시작으로 실행한다. 숫자는 입력 메뉴에서 직접 지정한다.
- 진행 중인 명령에서 작업을 일시 중지·재개·포기한다. 필요한 에너지와 남은 시간을 함께 표시한다.
- 오른쪽 정보창은 개요·자원·설비를 한 스크롤에 표시한다. 분류 버튼은 해당 구역으로 이동하며 빈 구역은 숨긴다. 관측은 환경을, 현지 탐사는 자원량을 공개한다.
- 설비 이름을 누르면 백과사전에서 실제 생산량과 인원 배치를 확인한다. 백과사전의 목록·본문은 각각 스크롤하며 경계를 드래그하거나 방향키·Home·End로 목록 너비를 조절한다.
- 진행 상태를 서버에 자동 저장한다. 설정에서 JSON을 내보낼 수 있다. 개발 모드에서는 수동 저장·복원과 JSON 가져오기도 지원한다.

## 구현과 규칙

성도의 방문 가능한 별과 이름은 절차 생성하며, 항성계의 구체적인 내용은 도착·분석할 때 생성한다. 형성 계산과 근거는 [생성 문서](src/game/generation/README.md)를 참고한다. 이미 저장한 천체는 해당 저장의 데이터를 유지한다.

게임 계산은 UI와 분리된 [코어 엔진](src/game/engine.ts)이 담당한다. [게임 달력](src/game/journey-time.ts)의 하루 길이는 새 여정이나 기록과 설정에서 현실 1분 또는 10분으로 고를 수 있다. 생산·소비는 게임 달력의 월 경계에서 정산하며, 생존 예측도 같은 규칙을 쓴다. 생존 인구가 모두 사라지면 패배하며 자동 승리 없이 계속 플레이한다. 수치와 분류는 백과사전과 규칙 코드가 기준이다.

지휘관·외교·계약·종족별 환경·우주 정거장·영원 모드·Colyseus 멀티플레이는 후속 범위다. 희귀 재료는 현재 사용하지 않는다. [계획서](docs/plan.md)와 [기술 문서](docs/technology.md)는 확정된 방향과 단계별 계획을 함께 담고 있어 현재 구현과 구분해 읽는다.

## 백과사전 편집

설명 원문은 [백과사전 Markdown](src/content/encyclopedia/README.md)에 둔다. 이미 설명한 개념은 중복하지 않고 해당 문서로 연결한다. 시설 수치는 규칙 코드에서 표시하며 원문에 복제하지 않는다.

## 검증

저장소 루트에서 실행한다. 브라우저 시험은 위 개발 서버가 필요하며 독립 브라우저 저장소를 사용한다. `TO_THE_X_URL`로 주소를 바꿀 수 있다.

```sh
NODE_OPTIONS=--no-experimental-webstorage pnpm exec vitest run --project=unit-to-the-x
pnpm exec tsc --noEmit -p apps/to-the-x/tsconfig.json
node apps/to-the-x/e2e/play.e2e.mjs
node apps/to-the-x/e2e/layout.e2e.mjs
node apps/to-the-x/e2e/facilities.e2e.mjs
node apps/to-the-x/e2e/encyclopedia.e2e.mjs
node apps/to-the-x/e2e/resize.e2e.mjs
node apps/to-the-x/e2e/markdown.e2e.mjs
node apps/to-the-x/e2e/migration.e2e.mjs
pnpm exec oxlint apps/to-the-x
pnpm format
pnpm --filter @apps/to-the-x exec vite build
pnpm --filter @apps/to-the-x exec vite build --ssr src/server/main.ts
```

플레이 시험은 절차 생성 시드 731에서 명령으로 모함을 건조하고, 항성계 안 이동 중 모함의 좌표와 도착 상태를 검증한다. 새로고침 후 서버 상태 복원과 모바일 화면도 확인한다. 외부 생성 요청은 차단한다.

Markdown 시험은 원문을 잠시 바꾸고 화면 반영 후 복원한다. 원문을 편집하는 다른 작업과 동시에 실행하지 않는다. 최신 결과와 검증 한계는 [검토 기록](docs/review.md)에 둔다.
