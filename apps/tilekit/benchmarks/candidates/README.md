# 이벤트 알고리즘 실험 후보

2026-11-14의 엔진 소스를 기준으로 이벤트 자료구조와 전달 경로만 바꾼 독립 사본이다. 공통 이벤트 조회·수명, 읽기 전용 값, 오류 처리와 종료 계약은 유지한다. 재현용 사본이며 앱에서 동적으로 알고리즘을 선택하는 기능은 제공하지 않는다.

| 후보     | 구독 목록                                        | 전달 경로                                                                 |
| -------- | ------------------------------------------------ | ------------------------------------------------------------------------- |
| array    | 삭제 표식·지연 추가·절반 이상 해제 시 압축       | 최근 대상의 전체 조상 헤더 배열                                           |
| snapshot | 변경된 노드의 읽기 전용 배열 재구성              | array와 동일                                                              |
| linked   | 이중 연결 목록, 즉시 연결 해제, 다음 클릭에 추가 | array와 동일                                                              |
| flat     | 살아 있는 구독을 노드·슬롯 쌍의 배열로 구성      | 구독 변경 시 최근 계획 재구성                                             |
| routed   | array와 동일                                     | 구독 있는 조상 헤더만 저장하고 노드의 구독 유무가 바뀔 때 경로 무효화     |
| indexed  | array와 동일                                     | 구독 있는 조상 경로 + 수신 대상 유무 캐시. 구독 변경 때만 메타데이터 갱신 |

기본 다섯 후보는 같은 앱 테스트 30개로 구독 순서, 즉시 해제, 다음 클릭부터 추가, 부모 전파·중단, 오류 원자성, 지연 조회·수명과 종료를 검증했다. 최종 비교의 array·routed·indexed는 다른 분기에서 구독을 추가·해제할 때 캐시가 갱신되는 테스트를 더해 각각 31개를 검증했다. 벤치마크의 빌드 과정은 앱의 종료 시스템을 테스트용으로 복사하고 예제 스크립트 경로를 보정한다. 성능 비교 빌드에는 테스트가 포함되지 않는다.

자료구조는 [Boost.Signals2의 호출 스냅샷](https://www.boost.org/doc/libs/master/doc/html/signals2/thread-safety.html), [Qt의 연결 목록과 호출 시작 시 ID 상한](https://codebrowser.dev/qt6/qtbase/src/corelib/kernel/qobject.cpp.html), [Node의 호출 중 배열 복사](https://github.com/nodejs/node/blob/main/lib/events.js), [Luau의 배열 순회 최적화](https://luau.org/performance/)를 검토해 구성했다. 각 라이브러리의 동시성·해제 의미를 그대로 가져오지 않고 Tilekit의 계약에 맞춘다.

`TILEKIT_EVENT_CANDIDATE`가 빌드할 사본을 선택한다. 실제 엔진의 블록·구독 한도는 각각 16개다. `stress` 기능만 복사본의 두 제한을 1,024개로 바꾸며 VM 메모리와 실행 예산은 유지한다.

```sh
TILEKIT_EVENT_CANDIDATE=routed cargo test --lib --locked --offline --target-dir ../target
make event-candidates
python3 compare-candidates.py
```

Wasm 도구 설정과 서버 실행은 [벤치마크 안내](../README.md)를 따른다. Native 측정이 끝난 뒤 `/candidates.html`을 열고 완료된 `benchmarkState`, `benchmarkMetadata`, `benchmarkResults`를 저장한다. [실험 결과](../../docs/performance/events/README.md)에 선택 근거와 한계를 기록한다.

최종 비교는 `make event-candidates EVENT_CANDIDATES='array routed indexed'` 후 `python3 compare-focus.py`를 실행한다. Native를 완료한 뒤 `/candidates.html?focus=1`을 열어 `focus-wasm.json`으로 저장한다. 대상이 없는 입력은 다른 분기에만 구독이 있는 월드에서 검사하며 실제 생성 블록 수가 제한을 넘지 않게 한다. `python3 summarize-candidates.py`는 전체 후보와 최종 비교를 각각 집계한다.

전체 후보 1차 비교 때의 실행기와 컨트롤러는 [측정 당시 사본](../../docs/performance/events/measurement/full/)에 보관한다. 현재 실행기에는 수신 대상이 없는 입력의 추가 실험이 포함되므로, 과거 바이너리 해시까지 재현하려면 해당 사본과 당시 메타데이터를 사용한다.

후속 [첫 클릭·재등록 실험](../../docs/performance/publication/README.md)은 `indexed`를 기준으로 한다. `buffers`는 저장소 재사용·대기 슬롯 직접 공개를 먼저 적용한 사본, `eager`는 Lua 배열과 시작 단계 바인딩까지 캐시한 중간 실험의 보관 사본, `publication`은 최종 적용 사본이다. `eager`는 당시 `publication`이라는 이름으로 측정됐으며 중간 원시값의 해시로 대응 관계를 확인한다. 최종 전후 후보는 동일한 34개 테스트를 실행한다.

[두 번째 클릭 GC 실험](../../docs/performance/second-click/README.md)의 기준은 `publication`, 적용안은 초기화 성공 후 1회 수집하는 `prepared`다. `lean`은 대기 목록의 Lua 참조 중복 제거, `capacity`는 클릭 제어 테이블 용량 확보, `compact`는 두 변경의 조합, `bound`는 시작 단계 바인딩 캐시를 시험한 사본이다. `gc2`·`gc4`·`gc8`은 증분 처리 단위 2·4·8KiB, `granular`는 4KiB 확대 비교 사본이다. `probe`는 사용하지 않는 문자열 키 조회만 초기 구독 공개에 복원한 인과 대조군이다. `ready`·`settled`는 초기화 후 1회·2회 수집의 예비 사본이다. 예비 후보는 채택하지 않았으며, 실제 적용 사본 `prepared`는 앱과 같은 34개 테스트를 통과했다.
