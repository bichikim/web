# 전체 엔진 검토와 수정 기록

검토일: 2026-11-17. 대상은 Tilekit의 실행 중인 Rust·Luau 엔진 전체와 웹/WASI 경계, 현재 예제, 빌드·벤치마크 연동이다. Bevy·mlua·Luau 자체 소스의 독립 감사와 과거 후보 알고리즘 재평가는 제외했다. 기존 미추적 `apps/tilekit` 작업은 유지했다. PR은 생성하거나 수정하지 않았다.

후속 WASI 분리 변경은 [별도 검토 기록](wasi.md)에서 두 회차로 검토했다. P2 한 건을 추가로 발견·수정했으며 기존 다섯 건의 검토 기록과 구분한다.

## 결과와 위험

P0/P1은 발견하지 않았다. P2는 다섯 건을 발견해 수정했다. 수명 정리가 늦어지는 문제, 제거한 범위의 콜백 실행, 세션 교체와 실패 진단, 잘못된 등록 시점, 진단 빌드 연동이 주요 위험이었다. 최초부터 문제가 없었던 것으로 보고하지 않는다. 최종 상태: **no remaining P0/P1/P2 findings**. 검증 범위와 공백은 아래에 구분했다.

다음 다섯 회차에 걸쳐 동작·보안 경계·수명·비용 증가 경로, 리팩터링, 이름·구조를 다시 확인했다.

| 회차 | 발견 및 확인                                                                                                                      |
| ---- | --------------------------------------------------------------------------------------------------------------------------------- |
| 1    | 배치 소유 하위 mount의 잔존과 종료된 owner의 훅 실행을 Native 테스트 세 개로 재현. 웹에서도 각각 잔존 블록과 스크립트 중단을 재현 |
| 2    | 중복 시작을 호출하면 Wasm 패닉이 발생하고 세션 보관 참조를 교체하는 경로를 E2E로 재현                                             |
| 3    | 이벤트·배치 훅 안에서 on_mount 등록을 수락하고 실행하지 않는 경로를 Native 두 개와 E2E로 재현                                     |
| 4    | 변경한 입력 계측 위치 때문에 기존 진단 빌드의 소스 매칭 계약이 깨진 것을 실제 빌드 검사로 재현                                    |
| 5    | 수정된 호출·정리·오류 경계, 프레임 스케줄, 자원 한도, 웹 요청과 종료, 명명·모듈 경계를 새로 검토하고 전체 검사 실행               |

## P2 수정 내역

### F1. 배치 정리에서 제거한 하위 mount가 다음 입력까지 남음

- 원인: 배치 훅의 소유 범위는 Rust layout commit 뒤 정리된다. 이때 하위 mount의 토큰을 retire해도 재수렴을 요청하지 않아 이전 출력의 외형과 인스턴스가 남았다.
- 영향: placed=false 이후 소유한 하위 블록과 점유가 같은 프레임에 없어지지 않았다.
- 수정: 선언 owner의 cleanup은 재수렴을 요청한다. 새 외부 입력을 기다리지 않고 현재 flush에서 하위 mount 제거·점유·렌더 명령을 정리한다.
- Native 재현: [review.rs](../../src/script/components/tests/review.rs)의 `placement_cleanup_removes_nested_mounts_without_waiting_for_another_input`. 수정 전 despawn 목록이 `[block-2]`, 기대값은 `[block-2, block-3]`로 실패했다. 수정 후 통과했다.
- 웹 재현: [lifecycle.e2e.ts](../../browser/lifecycle.e2e.ts)의 placement fixture. 수정 전 `블록 3 / 배치 2/3`에 머물렀고, 수정 후 `블록 2 / 배치 1/2`와 구독 정리를 확인했다.

### F2. unmount 이후 대기한 mount·spawn 훅을 계속 실행

- 원인: 수렴에서 만든 postorder 목록을 실행할 때 owner 활성 상태를 다시 확인하지 않았다. 앞선 훅이 root를 unmount해도 다음 훅과 부모 spawn을 실행했다.
- 영향: 이미 정리한 상태를 사용하는 콜백이 실행돼 스크립트가 중단됐다.
- 수정: 클릭 연결·spawn 준비·각 mount 훅 실행 직전에 활성 상태를 확인한다. 토큰 제거는 같은 flush에서 수렴시킨다.
- Native 재현: [review.rs](../../src/script/components/tests/review.rs)의 `unmount_during_a_mount_hook_cancels_remaining_hooks_in_that_subtree`, `unmount_during_child_spawn_cancels_pending_parent_spawn_hooks`. 수정 전 취소되어야 할 콜백의 nil 호출로 둘 다 실패했고, 수정 후 둘 다 통과했다.
- 웹 재현: [lifecycle.e2e.ts](../../browser/lifecycle.e2e.ts)의 mount·spawn fixtures. 수정 전 `flush 0`과 runtime error, 수정 후 `flush 1`, 블록·구독 1개, 계속 실행 가능한 버튼을 확인했다.

### F3. 중복 시작이 세션을 교체한 뒤 Wasm 패닉 발생

- 원인: 기존 세션 여부를 확인하기 전에 새 ScriptHandle을 저장하고 Bevy 이벤트 루프를 다시 만들었다.
- 영향: JS 호출자에게 처리 가능한 오류 대신 `RuntimeError: unreachable`을 반환하며 기존 세션의 제어·종료 참조를 훼손할 수 있었다.
- 수정: 웹 페이지에서 이미 시작한 엔진은 스크립트 생성과 세션 교체 전에 거부한다. 종료 후의 재시작도 페이지 새로고침을 안내한다. 엔진 다중 인스턴스 기능을 추가하지 않았다.
- 재현: [session.e2e.ts](../../browser/session.e2e.ts). 수정 전 `이미 시작` 기대값에 `RuntimeError: unreachable`로 실패했다. 수정 후 중복 호출 거부, 기존 게임의 다음 입력, 정상 종료, 종료 후 재시작 거부까지 통과했다.

### F4. 초기 구성이 끝난 뒤 등록한 on_mount를 조용히 버림

- 원인: current_scope 존재 여부만 검사해 이벤트·배치 훅의 owner도 허용했다. 이미 실행한 mount 단계에는 나중에 등록한 콜백을 처리할 경로가 없었다.
- 영향: 지원하지 않는 등록을 성공처럼 수락하고 해당 콜백을 실행하지 않았다.
- 수정: component 본문과 목록 항목 render의 초기 구성 단계만 등록을 허용한다. 이벤트·훅 실행과 구성을 구분하며, 성공·오류 모두 이전 구성 상태를 복원한다.
- Native 재현: [review.rs](../../src/script/components/tests/review.rs)의 `on_mount_rejects_registration_*` 두 개. 수정 전 둘 다 Ok로 잘못 수락해 실패했고 수정 후 통과했다. 목록 render의 정상 등록도 별도 회귀 테스트로 유지했다.
- 웹 재현: [lifecycle.e2e.ts](../../browser/lifecycle.e2e.ts)의 registration fixture. 수정 전 빈 오류 표시로 실패했고, 수정 후 on_mount 단계 오류를 표시했다.

### F5. 새 입력 계측과 기존 벤치마크 진단 빌드의 연동 손상

- 원인: 새 프레임 계측의 label 저장문이 path 계산과 dispatch 사이에 들어가 기존 문자열 삽입 위치와 일치하지 않았다.
- 영향: `--features diagnostic` 빌드가 path 계측 개수 0/기대 1 계약 검사에서 실패했다. 새 dev 기능을 구현하면서 생긴 연동 회귀다.
- 수정: 현재 입력 구조의 삽입 위치를 추가하고 과거 후보 구조의 두 위치도 유지했다. 정확히 한 번 계측해야 한다는 기존 assertion은 제거하지 않았다.
- 재현 및 회귀 검사: [instrumentation.test.mjs](../../benchmarks/instrumentation.test.mjs)가 실제 cargo check를 실행한다. 수정 전 어댑터로 Node 회귀 검사 1개가 실패했고, 삽입 위치 복구 후 1개가 통과했다. [build.rs](../../benchmarks/build.rs)의 path 계측 assertion과 `cargo check --manifest-path apps/tilekit/benchmarks/Cargo.toml --target-dir apps/tilekit/target --features diagnostic --locked --offline --quiet`. 수정 전 assertion 0/1로 exit 101, 수정 후 exit 0이다. 구조적 결합은 제안 2에 남겼다.

## 검사 명령과 관찰

실행 위치는 저장소 루트다. Rust 명령은 설치된 stable 1.96.0의 바이너리를 직접 사용했다. 도구체인 래퍼의 자동 정리 권한 문제와 미설치 Wasm target은 제품 결함으로 분류하지 않았다.

```sh
export PATH="/Users/bichi/.rustup/toolchains/stable-aarch64-apple-darwin/bin:$PATH"
cargo test --manifest-path apps/tilekit/Cargo.toml --lib --locked --offline --quiet
cargo test --manifest-path apps/tilekit/benchmarks/Cargo.toml --target-dir apps/tilekit/target --lib --features stress --locked --offline --quiet
cargo check --manifest-path apps/tilekit/Cargo.toml --all-targets --locked --offline
cargo check --manifest-path apps/tilekit/benchmarks/Cargo.toml --target-dir apps/tilekit/target --features diagnostic --locked --offline --quiet
cargo clippy --manifest-path apps/tilekit/Cargo.toml --all-targets --locked --offline -- -D warnings
cargo fmt --manifest-path apps/tilekit/Cargo.toml --check
cargo fmt --manifest-path apps/tilekit/benchmarks/Cargo.toml --check
env WASI_SDK_PATH=/private/tmp/wasi-sdk-34.0-arm64-macos WASM_BINDGEN=/private/tmp/wasm-bindgen-0.2.129-aarch64-apple-darwin/wasm-bindgen make -C apps/tilekit web
node --test apps/tilekit/benchmarks/instrumentation.test.mjs
pnpm exec playwright test --config apps/tilekit/playwright.config.ts
pnpm exec tsc -p apps/tilekit/browser/tsconfig.json
pnpm exec oxlint apps/tilekit
pnpm format apps/tilekit
pnpm exec oxfmt --check apps/tilekit
node --check apps/tilekit/web/main.js
node --check apps/tilekit/web/wasi.js
node --check apps/tilekit/scripts/write-web-preview.mjs
```

최종 결과는 Native **179 passed**, stress **171 passed**, Chromium E2E **9 passed**, Node 진단 통합 **1 passed**다. Rust typecheck·Clippy·두 cargo fmt 검사·Wasm release 빌드·TypeScript tsc·oxlint·oxfmt·세 JS 구문 검사는 모두 exit 0이다. stress는 복사본 한도를 확대한 검사이며 실제 엔진 지원 규모를 뜻하지 않는다. 전체 엔진에 별도의 JS/Luau typecheck package script는 없다. Rust는 cargo check·Wasm 빌드, 새 TypeScript 브라우저 코드·설정은 tsc로 검사한다. 기존 독립 JS는 구문 검사와 실제 Chromium E2E를 구분해 보고한다. Luau API 분석기용 타입 선언은 미구현이므로 정적 분석 검사는 해당 없음이며 VM 컴파일·실행 검사로 대체했다고 표현하지 않는다.

새 dev 예제는 실제 Bevy observer로 같은 프레임의 클릭 두 개를 전달한다. E2E는 버튼 두 회, 20회 반복, 겹친 요청 병합, 다음 프레임 전 종료, 소스 모달과 정상 종료를 검사한다. Native 테스트는 예제 자체의 최종 녹색과 memo·effect 각 한 번 증가를 확인한다. 계측은 preview에서만 활성화하고 순서 보관량은 16개로 제한했다.

GC 진단은 정리 후 한 번의 수집만으로 잔존량이 일정해진다고 가정하지 않았다. 128회 토글을 세 회차 실행해 활성 인스턴스·구독·memo·effect·retiring을 매번 검사하고, 각 회차 같은 두 번의 수집 후 사용량을 기록한다. 관측값은 비단조였다. 최종 단독 실행의 세 표본은 1,025,700 → 943,900 → 1,043,484 bytes였고, 앞선 실행에서도 약 0.94–1.15 MB 범위에서 오르내렸다. 근거 없는 첫 회차 대비 128 KiB·연속 회차 16 KiB 차이 가정은 제품 결함으로 확정하지 않았다. 최종 테스트는 실제 엔진의 8 MiB 예산과 살아 있는 자원 수 계약을 검사한다. 별도 1,024회 when 토글은 수동 GC 없이 통과했다. 이 자료로 무기한 누수 부재나 GC 성능 개선을 주장하지 않는다.

## 검증 공백과 범위 밖

1. Luau API 정적 분석과 기존 JS의 strict 의미 검사는 파이프라인이 없으므로 해당 없음이다. 실행 시 검증·Rust/TypeScript typecheck와 같은 검사라고 보지 않는다.
2. 자동 브라우저 검증은 Chromium, Native는 headless Bevy 통합이다. 실제 OS 창·모바일 기기·다른 GPU/browser 조합은 이번 검사에 포함하지 않았다.
3. 이번 반복 테스트 범위를 넘는 장기 메모리 추이와 고밀도 장면의 프레임 지연 예산, 전후 총비용·GC 성능 비교는 측정하지 않았다. 과거 벤치마크 수치를 현재 변경의 성능 개선 근거로 재사용하지 않는다.

요청한 두 클릭 예제와 확인된 P2 경로는 저장소 Native/E2E 회귀 테스트로 검증한다. 위 확장 범위를 포함한 전체 플랫폼·정량 성능 인증을 완료했다고 표현하지 않는다.

## 검토 당시 P3/P4 제안과 후속 상태

다음 번호는 최초 검토 번호를 유지한다. 후속 요청으로 1–3번을 승인받아 완료했고, 4번은 미구현이다.

1. **P3 — 큰 실행 모듈과 테스트 분리: 후속 작업 완료.** [script.rs](../../src/script.rs), [scene.rs](../../src/scene.rs), [components.luau](../../src/script/components.luau), [components.rs](../../src/script/components.rs)가 최초 검토 당시 600줄을 넘었다. critical-review의 변경 코드 600줄 규칙에 해당했다. VM·구독·수명·렌더 적용·DOM 진단과 일부 대형 테스트가 함께 있어 소유권 변경의 영향 범위를 확인하는 비용이 크다. 최초 검토에서 테스트 이동과 책임별 분리를 제안했다. 후속 요청으로 VM·수명·명령·진단·배치와 반응성 코어·트리를 분리했다. 현재 구조와 검증은 아래 후속 기록을 따른다.
2. **P3 — 벤치마크 계측 어댑터의 버전별 계약 분리: 후속 작업 완료.** [build.rs](../../benchmarks/build.rs)는 소스 문자열에 의존해 계측을 주입한다. F5에서 실제 유지보수 비용을 확인했다. 현재 assertion을 유지하면서 후보 버전별 fixture와 순수 변환 테스트로 분리하는 안을 제안한다. 측정 위치·GC 범위와 핫패스 비용을 바꾸는 리팩터링은 사전 합의가 필요하다.
3. **P3 — WASI 시계·메모리 경계의 테스트 가능성: 후속 작업 완료.** [wasi.js](../../web/wasi.js)는 모듈 메모리와 전역 시계를 직접 사용한다. 단일 인스턴스 경계는 F3에서 보호했으나, clock/잘못된 descriptor/메모리 확장 실패 경로를 독립적으로 검사하려면 전역 교체가 필요하다. critical-review의 숨은 전역·시간 의존성 규칙에 따라 ABI export는 유지하고 내부 의존성을 명시적으로 주입하는 구조를 제안한다.
4. **P4 — Luau 진단의 소스 이름.** [vm.rs](../../src/script/vm.rs)의 청크 이름은 `assets/block.luau`로 고정되어 lifecycle·frames 실행의 오류에도 같은 이름이 나온다. 실행 소스의 이름을 텍스트와 별도로 전달해 진단 위치를 맞추는 것을 제안한다.

**최종 상태: no remaining P0/P1/P2 findings.** P0/P1 미발견, P2 발견 5건·수정 5건·잔여 0건. 검토 회차는 5회다. 후속 작업으로 P3 제안 1–3번은 완료했고 제안 4번은 미구현이다. 기존 PR을 수정하지 않았고 새 PR도 만들지 않았다.

## 제안 1 후속 작업 — 2026-11-17

사용자 승인 범위는 큰 실행 모듈·테스트의 분리다. VM·종료 수명·월드 명령·진단을 별도 Rust 파일로 옮기고, 장면의 월드 반영·개발 표시와 컴포넌트 데이터·배치 검증을 분리했다. Luau는 소유 범위·반응성 코어와 선언·트리 처리기로 나눴다. [현재 모듈 구조](../../src/README.md)를 따른다. 벤치마크 계측 재설계, WASI 의존성 변경, 게임 소스 이름 전달은 구현하지 않았다.

| 실행 파일              | 이전 줄 수 | 분리 후 줄 수 |
| ---------------------- | ---------: | ------------: |
| script.rs              |       2104 |           535 |
| scene.rs               |       1111 |           211 |
| script/components.rs   |        605 |           335 |
| script/components.luau |        836 |           449 |

새 tree.luau는 417줄이다. 테스트를 제외한 src 실행 파일은 모두 600줄 이하이며, 대형 inline 테스트는 별도 테스트 파일로 옮겼다. Native 테스트 이름 목록을 모듈 경로를 제외하고 대조해 179개가 빠짐없이 유지되는 것을 확인했다. Luau 선언형·반응성 모듈의 공개 함수 이름 13개도 전후 동일하다. 이 비교는 실행 테스트를 대신하지 않는다.

후속 검증: Native 179개, stress 171개, Chromium E2E 9개, Node 진단 통합 1개가 통과했다. Rust cargo check·Clippy, Wasm release 빌드, 브라우저 TypeScript 검사, oxlint·oxfmt·cargo fmt도 통과했다. 검사 명령은 위 기록과 같다. 프레임 입력 순서·최종 memo/effect 갱신·수명 취소·중복 시작 차단을 기존 회귀 검사로 유지했다. PR은 생성하거나 수정하지 않았다.

## 제안 2 후속 작업 — 2026-11-17

사용자 승인 범위는 벤치마크 계측 구조 정리와 기존 측정 유지 검증이다. [순수 변환 모듈](../../benchmarks/build/instrumentation/README.md)로 타이머 치환·메모리/GC 제어 접근자를 분리하고, 24개 버전에 적용하는 9가지 소스 형태의 계약과 입력·기대 출력 fixture를 만들었다. 모든 anchor 개수를 검사하며 기존 최종 계측 개수 검사도 유지한다. 측정 위치·GC 범위·핫패스 실행 코드는 바꾸지 않았다.

전후 생성 코드와 실제 실행 결과는 [계측 구조 변경 검증](../performance/instrumentation/README.md)을 따른다. 최초 검토 기록의 제안 2는 완료 상태이며 제안 3·4의 범위는 포함하지 않았다.

## 제안 3 후속 작업 — 2026-11-17

사용자 승인 범위는 WASI의 시계·메모리 의존성 분리와 기존 동작·실패 경로 검증이다. [호스트 경계](../../web/wasi.md)에서 기존 ABI를 제공하는 연결부와 의존성을 전달받는 처리기를 분리했다. 시계·메모리 getter뿐 아니라 콘솔 출력도 전달하므로 주소·출력 오류와 부분 출력 계약을 전역 교체 없이 검사할 수 있다. 웹·벤치마크 배포에도 두 파일을 함께 복사한다.

변경 전 파일을 별도 보관하고, 같은 ABI 호출을 변경 전후 각각의 Node 프로세스에서 실행했다. [전후 비교 관측 27개](wasi.json)가 동일했다. 비교 프로세스의 Date.now는 같은 값으로 고정했고, 실행마다 다른 monotonic 값은 양수임을 검사한 뒤 해당 8바이트만 지워 메모리를 비교했다. 나머지 반환값·예외 이름과 메시지·출력 순서·메모리 바이트와 export 목록은 그대로 대조했다. 처리기 자체의 테스트에는 전역 시계·메모리 교체가 없다.

Vitest 16개가 통과했다. 처리기 한 파일에 한정한 V8 coverage는 statements 42/42, branches 14/14, functions 10/10, lines 41/41이다. 이는 전체 WASI 구현이나 OS 실패 경로의 커버리지를 뜻하지 않는다. 기존 주소 범위 예외를 새 errno로 바꾸지 않았으며, 초기 실시간 변환에서 발생하는 Number 정밀도와 변환 순서도 유지했다.

변경 전 Chromium E2E 9개가 통과했고, 변경 후 기존 9개와 메모리 확장 성공·실패의 새 검사 1개가 통과했다. 엔진 Native 179개, Wasm release 웹 빌드, 두 WASI 모듈의 strict checkJs, 브라우저 TypeScript 검사, oxlint·oxfmt도 통과했다. 벤치마크 준비 후 실제 Wasm을 Node에서 실행해 세 전파 모드의 콜백 검증과 모드당 표본 5개를 확인했다. 이는 벤치마크 전체 재측정이나 성능 개선 판정은 아니다.

Wallaby MCP는 제공되지 않았고 설치된 CLI는 MODULE_NOT_FOUND로 실행되지 않아 Vitest를 사용했다. 최대 크기 초과에 따른 실제 WebAssembly.Memory.grow 실패를 Node·Chromium에서 검사했으며, OS 메모리 부족이나 Rust 할당자의 OOM을 재현하지 않았다. 제안 4의 소스 이름 전달은 포함하지 않았고 PR도 생성·수정하지 않았다.
