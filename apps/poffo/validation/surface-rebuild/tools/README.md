# 비교 페이지 검증 도구

저장소 루트에서 `node apps/poffo/validation/surface-rebuild/tools/run.mjs <action> --output <결과 디렉터리>`로 실행한다. 새 package script나 전역 설정 변경은 없다.

`measure`, `capture`, `playback`, `gpu`에는 현재 소유한 Ego `--space <번호>`를 지정한다. `--page` 기본값은 `p1`이다. 작업 공간을 먼저 선택·이어받고 비교 페이지의 실제 모델 로딩을 완료해야 한다. 실행기가 다른 작업 공간을 생성하거나 사용자 탭을 닫지 않는다. 마지막에는 Ego 사용 지침에 따라 비교 탭을 남기고 작업 공간을 반환한다.

공통 입력은 [configuration.mjs](./configuration.mjs)에 있다. `--baseline`은 이전 PNG와 `frames.json`이 있는 디렉터리, `--reference`는 이전 FPS의 `final.json`, `--cases`는 캡처 포즈 목록, `--recording`은 녹화 모드·설정이다. 기본 입력은 기존 검토 증거와 같은 디렉터리의 자료를 사용한다. 모델과 기준 자료 경로에 겹치는 결과 위치를 거부하며, 결과 파일은 새 파일만 생성한다. 재실행은 새 결과 디렉터리를 사용한다.

| action     | 결과                     | 조건                                                                                                                                                   |
| ---------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `measure`  | `final.json`             | 소매·실제 물리를 켠 뒤 12초. 각 Player 완료 횟수와 비교 캔버스에 복사한 서로 다른 프레임을 구분한다. 전면 창에서 다른 GPU 검증과 겹치지 않게 측정한다. |
| `capture`  | `gui/` PNG·`frames.json` | 물리 해제, UV 안내선 표시. 각 포즈 완료 뒤 캡처한다.                                                                                                   |
| `compare`  | `parity.json`            | 같은 실행의 `gui/`와 `--baseline`을 비교한다. 브라우저 연결 불필요.                                                                                    |
| `playback` | `gui/` WebM·샘플 JSON    | 설정된 움직임과 입력 정지 후 복귀를 실제 Worker로 기록한다. 캡처를 기다리므로 최대 FPS 측정과 다르다.                                                  |
| `gpu`      | `gui/` 얼굴 보존 검사    | 같은 프레임의 이전 dev와 새 dev를 비교한다.                                                                                                            |
| `verify`   | `verification.json`      | FPS·픽셀·물리 기록과 native 파일 해시를 종합 검사한다. 브라우저 연결 불필요.                                                                           |

각 작업은 `run-<action>.json`에 실제 입력을 보존한다. 실패·부하가 겹친 측정도 지우지 말고 완료된 검증과 구분한다. 기존 위치의 `.mjs` 실행 파일은 이 실행기로 위임한다. `archive/`와 이전 리뷰의 `before/`는 당시 구현을 보관한 자료다.

## 로컬 실모델 검증

기본 비교 E2E는 테스트 fixture를 사용한다. 전체 캐릭터 검증은 `POFFO_COMPARE_REAL_MODELS=1`을 설정하고 비교 페이지가 읽는 로컬 모델과 제어·probe 설정, `identity.json`을 준비해 실행한다. 본문의 실행기가 읽는 과거 성능 기준과 증거 파일도 로컬 자료다. 과거 판정을 재현할 때는 해당 `run-verify.json`의 `reference`와 `cases`를 사용한다.

검증기의 [파일 입출력](verify.mjs), [입력 확인](parse-evidence.mjs), [증거 판정](evaluate-evidence.mjs)은 [공유 타입](types.ts)을 사용한다.
