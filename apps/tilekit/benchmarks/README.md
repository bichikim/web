# 클릭 전달 벤치마크

[실측 결과와 원시 데이터](../docs/performance/README.md)를 재현하는 전용 실행기다. Bevy 장면을 띄우지 않고 엔진의 `GameScript`를 직접 호출한다. 별도의 전달 알고리즘을 구현하지 않는다.

[build.rs](build.rs)는 [script.rs](../src/script.rs)와 [events.rs](../src/script/events.rs)를 빌드 디렉터리로 복사한다. 기본 빌드는 원본 그대로 사용한다. `stress` 기능은 복사본의 명령·블록 인스턴스·모델·활성 구독 제한을 16에서 1,024로 변경한다. 정의당 점유 셀 제한은 그대로다. **실제 엔진의 제한은 바꾸지 않는다.** 메모리·인터럽트 예산은 두 빌드에서 같다. 의존성과 release 최적화 설정도 엔진에 맞춘다.

현재 엔진은 일반 정의 객체와 `create_block`·격자 배치 API를 사용한다. 실행기는 현재 엔진에 한해 공통 테스트 fixture로 정의·모델을 만들고 `create_block`으로 인스턴스를 만든 뒤 `scene.spawn`으로 겹치지 않는 셀에 배치한다. 미배치 인스턴스도 포함하는 세션 생성 한도를 유지한다. 고정한 과거 후보의 소스와 API는 변경하지 않으며, 해당 엔진의 예제 계약 테스트에는 `fixtures/block.luau`를 사용한다. 따라서 기존 보고서의 준비 시간·초기 GC·메모리 수치를 현재 실행기로 재현한다고 가정하지 않는다. 다음 비교는 같은 생성 절차를 맞추고, 새 `blocks.rs`와 fixture도 소스 해시에 포함해야 한다. 이번 API 변경에서는 성능 전후 비교를 실행하지 않았다.

현재 WASI 모듈의 원본 해시는 source.json의 engine_sha256, 일반 빌드에 실제 복사한 파일의 해시는 runtime_sha256에 기록한다. 후보 메타데이터는 배포 폴더의 WASI 사본도 경로별로 기록한다. [WASI 검토 기록](../docs/review/wasi.md)의 식별 누락 회귀 검사를 따른다.

## 다음 측정부터 적용할 공통 기준

2026-11-14부터 새 전후 비교에는 아래 기준을 적용한다. [두 번째 클릭의 GC 분석](../docs/performance/second-click/README.md)에서 확인한 비용 이동을 놓치지 않기 위한 기준이다. 기존 보고서는 당시 측정 범위의 기록으로 유지한다.

### GC를 포함한 본측정과 원인 분석

- **본측정은 GC를 켜고 각 후보 엔진의 실제 정책으로 실행한다.** 초기화 수집도 해당 엔진의 정책이면 포함한다. GC 설정·수집 시점·VM 메모리 한도와 전후 변경 사항을 기록한다. 측정 편의를 위한 추가 수집이나 GC 중단은 본측정에 넣지 않는다.
- GC 영향은 별도 `diagnostic` 빌드에서 단계별 실행 횟수·시간과 구간별 VM 메모리를 확인한다. GC 중단·강제 수집은 같은 유한 입력을 사용하는 원인 분리용 대조군으로만 사용한다. 본측정·진단·대조군의 원시값과 빌드 해시를 구분해 보관한다.
- 진단 타이머와 기록 작업은 본측정 바이너리에 포함하지 않는다. 중첩된 단계별 시간을 합산하거나 진단 시간을 일반 성능값과 직접 비교하지 않는다. 메모리 관측 간격과 범위를 명시하고 `Lua.used_memory()`를 프로세스 RSS나 모든 순간의 최대 사용량으로 해석하지 않는다.

### 측정 구간과 비용 이동

| 구간      | 함께 확인할 내용                                                                                                                |
| --------- | ------------------------------------------------------------------------------------------------------------------------------- |
| 준비      | VM 생성·컴파일·진입 함수·등록·초기 GC를 포함한 준비 시간과 준비 직후 VM 메모리                                                  |
| 초기 호출 | 새 VM의 첫 N회 각각과 같은 VM의 첫 N회 합계. 기본 N은 5이며 전후에 같은 값을 사용                                               |
| 반복 실행 | 같은 조건으로 예열한 뒤 고정 구독·재등록·전파 중단을 비교. 장기 반복의 GC 진행과 메모리 추이도 확인                             |
| 전체 비용 | 같은 표본의 준비 + 첫 N회 합계. 작업을 종료·후처리·프레임으로 옮겼다면 해당 구간과 이를 포함한 고정 작업량의 총비용도 별도 기록 |

총비용은 같은 VM·같은 배치의 원시 시간을 더한 뒤 집계한다. 각 구간 중앙값을 더해 총비용으로 사용하지 않는다. 타이밍 밖으로 옮긴 GC·할당·정리 작업도 대상 구간과 비용을 공개한다. 다음 호출에서 새 GC 주기가 시작되는지, 앞 구간의 작업이 남아 실행되는지도 진단으로 구분한다.

### 실행과 결과 판정

- 전후의 입력·작업량·콜백 계약·예열 조건을 맞추고 실행 순서를 교대해 최소 세 회차 비교한다. Native와 Wasm, 빌드·포맷과 측정은 순서대로 실행한다. 소스·바이너리 해시, 실행 환경, 시계 해상도, 표본 수와 타이밍 포함·제외 범위를 남긴다.
- 개별 호출 표본과 클릭당 배치 평균을 구분한다. 합친 중앙값뿐 아니라 같은 회차의 전후 비율·변동 범위, 예상 콜백 수 검증과 악화된 조건도 보고한다.
- **특정 호출의 지연 감소, 비용 이동, 전체 작업량의 비용 감소를 별도로 판정한다.** 준비나 후처리가 늘었다면 그 대가를 명시한다. 계측하지 못한 GC 영향·구간·총비용은 미확인으로 표시하고, 그 범위의 개선 판정은 보류한다.

## 네이티브

앱과 같은 Rust 도구 체인을 사용한다. 의존성은 미리 받아 두어야 한다. 이 디렉터리에서 실행한다.

```sh
cargo fetch --locked
make native
./dist/native-supported 3 > ../docs/performance/native-supported.jsonl
./dist/native-stress 3 > ../docs/performance/native-stress.jsonl
```

두 실행을 순서대로 완료한다. 빌드나 다른 벤치마크와 동시에 실행하지 않는다. 인자는 시나리오 전체 반복 횟수다. 각 시나리오는 세 조건을 21배치씩 측정하며, 결과는 JSONL로 출력한다.

## 브라우저 Wasm

앱의 WASI SDK와 wasm-bindgen CLI 설정을 그대로 사용한다.

```sh
export WASI_SDK_PATH=/path/to/wasi-sdk-34.0
export WASM_BINDGEN=/path/to/wasm-bindgen
make web
python3 -m http.server 3412 --bind 127.0.0.1 --directory dist
```

브라우저에서 <http://127.0.0.1:3412/>를 열면 자동으로 시작한다. 전용 Worker에서 시나리오를 순서대로 실행하며 전체를 두 번 반복한다. Worker 메시지 전달은 타이밍 구간에 포함하지 않는다. 페이지에서 `측정 완료`를 확인한 뒤 다음 객체를 `../docs/performance/wasm.json`으로 저장한다.

```js
;({
  state: globalThis.benchmarkState,
  metadata: globalThis.benchmarkMetadata,
  results: globalThis.benchmarkResults,
})
```

```sh
python3 summarize.py
```

`summary.csv`는 배치 평균들의 중앙값·p10·p90, 부모의 마지막 콜백 그룹에서 중단한 조건과 전체 전파 조건의 같은 회차 차이를 담는다. 개별 클릭의 지연 시간 분포를 뜻하지 않는다. 상세한 측정 범위와 해석은 결과 문서에 정리한다.

## 최적화 전후 비교

최신 [구독 배열 알고리즘 비교](../docs/performance/algorithms/README.md)는 [고정한 직전 버전](reference/README.md)을 기준으로 한다. `BASELINE_FEATURE=reference`를 지정하고 별도 출력 폴더를 사용한다. 과거 측정의 기준은 [전달 루프 비교](../docs/performance/dispatch/README.md)의 `previous`, 최초 비교의 `baseline`으로 구분한다.

```sh
make native-comparison BASELINE_FEATURE=reference
python3 compare.py 3 ../docs/performance/algorithms
make comparison-web BASELINE_FEATURE=reference
python3 -m http.server 3412 --bind 127.0.0.1 --directory dist
```

네이티브 실행을 모두 완료한 뒤 <http://127.0.0.1:3412/comparison.html>을 연다. 페이지는 반복 클릭 25조건과 매 클릭 구독을 교체하는 3조건을 전후 교차 실행한다. Wasm은 두 번 반복한다. 완료 후 다음 객체를 `../docs/performance/algorithms/wasm.json`으로 저장한다.

```js
;({
  state: globalThis.benchmarkState,
  metadata: globalThis.benchmarkMetadata,
  results: globalThis.benchmarkResults,
  rebinding: globalThis.benchmarkRebinding,
})
```

```sh
python3 compare-summary.py ../docs/performance/algorithms
```

네이티브는 세 번 반복하며 첫 클릭·두 번째 클릭도 별도로 측정한다. VM 생성·등록은 그 타이밍에서 제외한다. 반복 클릭과 구독 교체는 각 조건에서 21배치를 측정한다. 콜드 측정은 매번 새 VM에 블록·구독을 준비하고 첫 클릭과 두 번째 클릭을 각각 한 번 측정한다. 따라서 콜드 CSV는 개별 클릭 표본이고 다른 CSV는 배치 평균 표본이다.

`diagnostic` 기능은 복사본에 단계별 타이머를 삽입한다. [계측 변환과 버전 계약](build/instrumentation/README.md)은 빌드 입출력과 분리되어 있으며, 각 위치의 기대 개수와 순서를 검증한다. [2026-11-17 구조 변경 검증](../docs/performance/instrumentation/README.md)에서 기존 생성 코드와 측정 계약의 동일성을 확인했다. 원인 분석용이며 성능 비교 빌드에는 포함하지 않는다. 기준·현재 코드를 각각 빌드한 뒤 실행 파일을 별도로 보관하고, 두 빌드를 모두 완료한 후 순서대로 실행한다.

```sh
cargo build --locked --offline --release --features baseline,diagnostic --target-dir ../target
cp ../target/release/dispatch-benchmark dist/profile-before
cargo build --locked --offline --release --features diagnostic --target-dir ../target
cp ../target/release/dispatch-benchmark dist/profile-after
./dist/profile-before profile
./dist/profile-after profile
```

단계별 타이머는 중첩되며 합산할 수 없다. 예를 들어 `scope`에는 이벤트 생성·콜백 호출·스코프 정리가 포함된다. 타이머와 기록 비용도 들어가므로 진단 값과 타이머 없는 성능 결과를 직접 비교하지 않는다.

## 이벤트 설계 후보 비교

배열·스냅샷·연결 목록·전체 평탄화·구독 있는 조상 경로와 수신 대상 캐시의 실험은 [후보 실행 안내](candidates/README.md)와 [실험 결과](../docs/performance/events/README.md)에 정리한다. 이 비교는 이벤트만 대상으로 하며 실제 엔진의 제한을 유지한다.

## 첫 클릭과 재등록 후속 비교

[결과와 측정 정의](../docs/performance/publication/README.md)를 따른다. 도구 환경 변수를 설정한 뒤 이 디렉터리에서 실행한다.

```sh
make event-candidates EVENT_CANDIDATES='indexed publication'
python3 compare-publication.py
python3 web-server.py
```

Native 측정이 끝난 뒤 <http://127.0.0.1:3412/publication.html>을 연다. 완료된 `benchmarkState`, `benchmarkMetadata`, `benchmarkResults`, `benchmarkCold`를 각각 `state`, `metadata`, `results`, `cold` 키로 `../docs/performance/publication/wasm.json`에 저장한다. `python3 summarize-publication.py`로 콜백 수와 표본 수를 검증하고 비교 CSV를 생성한다.

첫 클릭은 `cold-batches 깊이 노드당구독수` 요청으로 재현할 수 있다. 각 배치는 새 VM 32개를 준비하고 첫·두 번째 클릭을 각각 묶어 측정한다. `diagnostic` 빌드의 `profile-changes` 명령은 같은 첫 클릭과 예열한 매 클릭 재등록을 단계별로 계측한다. 진단 타이머를 넣은 바이너리는 성능 비교에 사용하지 않는다.

## 두 번째 클릭의 GC 비용 비교

[원인 분석과 결과](../docs/performance/second-click/README.md)를 따른다. `make event-candidates EVENT_CANDIDATES='publication prepared'` 후 `python3 compare-second.py`를 실행한다. Native 완료 후 `python3 web-server.py`로 서버를 띄워 `/second-click.html`에서 같은 후보를 비교하고 `python3 summarize-second.py`로 검증한다.

`sequence 16 1 normal`은 새 VM들의 첫 5회와 준비 시간을 분리한다. `retention stable`·`retention rebind`는 2만 회를 실행하며 VM 메모리를 관측한다. `diagnostic` 기능은 고정한 Luau의 GC 시작·종료 interrupt를 추적하되 원래 mlua 콜백에 전달해 실행 예산을 유지한다. 진단 바이너리를 일반 성능 비교에 사용하지 않는다.

현재 엔진 계약에는 자동 기본 씬과 `scene.spawn`이 포함된다. 실행기는 `scenes.rs`도 복사하며 현재 fixture는 기본 씬에 배치한다. 보관한 알고리즘 후보의 소스는 그대로 유지한다. 씬 분리 변경에 대한 성능 전후 비교는 수행하지 않았다. 다음 측정에도 위 GC 영향·비용 이동 확인 기준을 적용한다.

2026-11-16 최소 컴포넌트 런타임 이후 현재 엔진은 `components.rs`·`components.luau`와 관련 계약 테스트도 복사한다. 일반 이벤트 실행기에도 런타임 초기화 비용이 포함된다. 보관한 후보 소스는 변경하지 않았으며 과거 준비·GC·메모리 수치와 동일하다고 가정하지 않는다. 이번에는 계약 테스트만 실행하고 성능 전후 비교는 수행하지 않았다. 다음 비교의 해시에는 새 모듈을 포함한다.
