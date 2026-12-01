# WASI 분리 변경 검토와 수정

검토일: 2026-11-17. 범위는 제안 3에서 바뀐 WASI 처리기·브라우저 연결부·웹 복사·벤치마크 준비와 해시 기록, 연결된 테스트와 호출 경로다. 앱 전체가 미추적 상태이므로 Git diff 전체를 새 변경으로 보지 않고 직전 작업의 파일을 기준으로 검토했다. 기존 작업을 유지했고 PR을 생성하거나 수정하지 않았다.

## 결과와 위험

행동·보안 경계·수명·성능, 리팩터링, 이름·구조 관점의 전체 검토를 두 번 수행했다. P0/P1은 발견하지 않았다. P2는 측정 결과에서 사용한 WASI 파일을 식별하지 못하는 한 건을 발견해 수정했다. 최종 상태는 **no remaining P0/P1/P2 findings**다. 발견 1건·수정 1건·잔여 0건이며, 처음부터 문제가 없었던 것으로 보고하지 않는다.

| 회차 | 확인                                                                                                                                                        |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | 원본과 배포된 WASI 파일만 바꿔도 기존 메타데이터가 같아지는 문제를 CLI 통합 테스트로 재현. 신규 네 검사 실패, 기존 WASI 16개 통과                           |
| 2    | 수정 후 같은 네 검사 통과. 시계·메모리·출력 오류와 호출 후 복구, 입력 크기·주소 경계, 실제 배포본과 메타데이터, 웹 연결·종료를 새로 확인. 추가 P0–P2 미발견 |

## P2 수정 1 — 측정 메타데이터에서 WASI 원본과 배포 사본 식별 누락

위험: 시계·메모리 연결 구현이 다른 측정 결과를 기존 메타데이터로 구별할 수 없었다. 일반 웹 실행기와 비교 실행기는 `source.json`을 결과의 source 메타데이터로 보관한다. 후보 실행기는 `candidates.json`을 사용한다.

원인과 수정:

- [prepare.py](../../benchmarks/prepare.py)는 WASI 두 파일을 복사하지만 해시 목록에는 포함하지 않았다. 원본 두 파일을 engine_sha256에 추가하고 실제 복사 결과를 runtime_sha256에 기록한다. 기존 메타데이터 필드는 유지했다.
- [prepare-candidates.py](../../benchmarks/prepare-candidates.py)는 현재 저장소의 원본은 기록했지만 후보별 배포 사본은 기록하지 않았다. 실제 배포 폴더의 두 파일도 기록한다. 과거 후보의 WASI 사본을 현재 원본과 같다고 가정하거나 덮어쓰지 않는다.

회귀 검사와 관측:

- [prepare.spec.ts](../../benchmarks/__tests__/prepare.spec.ts): 두 원본과 supported·stress의 실제 사본 해시, WASI 구현만 바뀐 경우의 메타데이터 변화. 수정 전 해시가 undefined였고 구현을 바꿔도 source.json이 같아 두 검사 실패. 수정 후 두 검사 통과.
- [prepare-candidates.spec.ts](../../benchmarks/__tests__/prepare-candidates.spec.ts): 현재 원본과 다른 후보 사본의 해시, 사본만 바뀐 경우의 메타데이터 변화. 수정 전 사본 해시가 undefined였고 candidates.json이 같아 두 검사 실패. 수정 후 두 검사 통과.
- 각 검사는 임시 파일 트리에서 실제 Python CLI를 실행한다. 수정 전에도 CLI는 성공했고 비교 단언이 실패했다. 러너·설치·권한 실패를 제품 결함으로 분류하지 않았다. 회귀 테스트는 저장소에 남겼다.

WASI 처리기나 게임 알고리즘은 이번 수정에서 바꾸지 않았다. 메타데이터 생성 시 파일을 읽는 작업만 늘며, 이 작업은 본측정 밖에 있다. 기존 결과 파일의 메타데이터를 소급해 바꾸지는 않았다.

## 검증 명령과 결과

저장소 루트에서 실행했다. Rust 도구 체인의 래퍼 대신 설치된 stable 바이너리를 PATH의 앞에 뒀다. Wallaby MCP가 없고 CLI는 MODULE_NOT_FOUND로 실행되지 않아 Vitest로 검사했다.

```sh
pnpm exec vitest run --config vitest.config.mts apps/tilekit/web/__tests__ apps/tilekit/benchmarks/__tests__
pnpm exec playwright test --config apps/tilekit/playwright.config.ts
pnpm exec tsc --ignoreConfig --allowJs --checkJs --noEmit --strict --skipLibCheck --types node --target ES2022 --module NodeNext --moduleResolution NodeNext apps/tilekit/web/create-wasi.js apps/tilekit/web/wasi.js apps/tilekit/web/__tests__/create-wasi.spec.ts apps/tilekit/benchmarks/__tests__/prepare.spec.ts apps/tilekit/benchmarks/__tests__/prepare-candidates.spec.ts
pnpm exec tsc -p apps/tilekit/browser/tsconfig.json
export PATH="/Users/bichi/.rustup/toolchains/stable-aarch64-apple-darwin/bin:$PATH"
cargo test --manifest-path apps/tilekit/Cargo.toml --lib --locked --offline --quiet
cargo test --manifest-path apps/tilekit/benchmarks/Cargo.toml --target-dir apps/tilekit/target --lib --features stress --locked --offline --quiet
env WASI_SDK_PATH=/private/tmp/wasi-sdk-34.0-arm64-macos WASM_BINDGEN=/private/tmp/wasm-bindgen-0.2.129-aarch64-apple-darwin/wasm-bindgen make -C apps/tilekit web
python3 apps/tilekit/benchmarks/prepare.py
python3 apps/tilekit/benchmarks/prepare-candidates.py
pnpm exec oxlint apps/tilekit --fix
pnpm format apps/tilekit
pnpm exec oxfmt --check apps/tilekit
node --check apps/tilekit/web/create-wasi.js
node --check apps/tilekit/web/wasi.js
node --check apps/tilekit/scripts/write-web-preview.mjs
```

Vitest는 **23개**, Chromium E2E는 **10개**, Native는 **179개**, stress는 **171개** 통과했다. 두 TypeScript 검사·Wasm release 웹 빌드·lint·format·JS 구문 검사도 통과했다. WASI용 별도 package.json 검사 스크립트는 없어 위 직접 명령을 사용했다. Python에는 정적 타입 검사 설정이 없어 해당 없음이며, AST 구문 검사와 실제 CLI 통합 검사를 실행했다. 이를 Python 정적 타입 검사와 같은 것으로 표현하지 않는다.

[처리기 검사](../../web/__tests__/create-wasi.spec.ts)는 기존 16개에 세 검사를 추가했다. 벡터 1·16·1,024·8,192개에서 정확한 출력 횟수와 결과를 확인했고, 64 KiB 메모리에서 8,193번째 헤더 접근의 RangeError·부분 출력·written 유지·다음 호출 복구를 확인했다. 시계와 메모리 getter 자체가 예외를 던진 뒤 정상 호출로 복구되는지도 확인했다. 호출 횟수 검사를 실제 콘솔 처리량·프레임 지연 측정으로 해석하지 않는다.

실제 준비 스크립트를 실행한 뒤 supported 배포본 두 파일의 SHA-256이 source.json의 원본·사본 항목 및 candidates.json의 배포 사본 항목과 일치하는지 별도로 확인했다. 같은 배포본의 Wasm을 Node에서 실행해 full·stop_leaf·stop_root 모드마다 콜백 2개와 표본 5개 검증을 통과했다. 이 스모크 검사는 벤치마크 전체 전후 성능 비교가 아니다.

## 검증 공백과 범위 밖

1. 실제 OS 메모리 부족·Rust 할당자 OOM과 다른 브라우저·운영체제는 검증하지 않았다. Node와 Chromium에서 실제 WebAssembly.Memory 최대 크기 초과 및 이후 복구를 검사했다.
2. 대량 실제 콘솔 출력의 프레임 지연, 장기 GC·메모리 추이와 새 모듈 로딩의 지연 예산은 측정하지 않았다. 입력 크기별 횟수·주소 경계 검사로 정량 성능 보장을 주장하지 않는다.
3. 이번에 추가·수정한 해시는 WASI 원본과 배포 사본을 식별한다. 엔진 전체 빌드 입력과 과거 벤치마크 모든 자산의 해시 목록 완전성은 이번 검토 범위 밖이다. 제안 1·2의 전체 재검토, 완전한 WASI Preview 1 구현, Bevy·mlua 독립 감사와 기존 제안 4의 소스 이름 전달도 포함하지 않았다.

확인된 P2를 공백으로 돌리거나 구조 제안으로 낮추지는 않았다. 위 범위 밖의 결과를 검증 완료로 표현하지 않는다.

## 검토 당시 P3/P4와 후속 상태

다음 번호는 이번 WASI 검토의 제안 번호다. 최초 보고 때는 미구현이었고, 후속 사용자 요청으로 1번을 완료했다.

1. **P3 — WASI 배포 파일 목록 단일화: 후속 작업 완료.** [웹 복사 목록](../../scripts/write-web-preview.mjs), [일반 벤치마크 복사·해시 목록](../../benchmarks/prepare.py), [후보 해시 패턴](../../benchmarks/prepare-candidates.py)에 같은 두 파일 이름이 반복된다. 현재 회귀 검사는 통과하지만 파일 추가·이름 변경 때 세 경로를 함께 수정해야 한다. 단일 자산 목록을 복사와 해시 수집에서 사용하도록 정리하면 이번처럼 한 경로를 빠뜨리는 유지보수 비용을 줄일 수 있다. 런타임 API나 계측 위치 변경은 제안하지 않는다.

P4: **none**. 기존 PR을 업데이트하지 않았고 새 PR도 생성하지 않았다.

## P3 후속 작업 — WASI 자산 목록

[공통 목록](../../web/wasi-assets.json)을 웹 복사·일반 벤치마크 복사와 원본 해시·후보 원본 해시가 읽는다. 후보 배포 폴더는 JS 모듈 전체를 해시해, 현재 목록과 이름이 다른 보관 모듈도 식별한다. 런타임 ABI나 파일 내용·계측 위치는 바꾸지 않았다.

웹 출력·일반 벤치마크·후보 메타데이터에서 목록에만 세 번째 모듈을 추가하는 회귀 검사를 먼저 실행했다. 변경 전 세 검사 모두 실패했고, 목록 단일화 후 모두 통과했다. 후보의 과거 모듈 이름도 같은 검사에서 확인한다. [웹 출력 검사](../../scripts/__tests__/write-web-preview.spec.ts), [일반 검사](../../benchmarks/__tests__/prepare.spec.ts), [후보 검사](../../benchmarks/__tests__/prepare-candidates.spec.ts)를 유지했다.

후속 검증은 Vitest 26개와 Chromium E2E 10개, 변경한 JS·새 테스트의 strict TypeScript 검사, 브라우저 TypeScript 검사, oxlint·oxfmt·JS/Python 구문 검사다. 웹 출력과 실제 벤치마크 준비를 실행한 뒤 목록에 있는 파일과 출력 바이트·기록된 해시의 일치도 확인했다. 과거 P2 수정과 두 회차 검토의 기록은 위에 유지한다. 이번 후속 작업을 별도의 전체 검토 회차로 계산하지 않았다. 남은 P3/P4 제안은 none이며 PR도 생성·수정하지 않았다.
