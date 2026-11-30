# 계측 변환과 버전 계약

[build.rs](../../build.rs)는 환경·파일 입출력과 사본 준비를 담당한다. 이 디렉터리는 문자열을 받아 변환 결과 또는 계약 오류를 반환한다. 엔진 원본이나 보관한 후보는 수정하지 않는다.

- [controls.rs](controls.rs): VM 메모리·GC 진단 접근자와 stress 한도. 진단용 GC 추적 접근자는 기존처럼 `diagnostic` 기능으로 제한한다.
- [script.rs](script.rs), [events.rs](events.rs): 순서가 있는 계측 치환 목록. 타이머 이름·위치·범위·생성 문장은 기존과 같다.
- [versions.rs](versions.rs): 지원하는 24개 버전과 9가지 소스 형태의 계약을 연결한다. 자동으로 비슷한 버전을 추측하지 않는다.
- [fixtures](../../fixtures/instrumentation): 형태별 anchor 기대 개수, 최소 입력과 기대 출력. `keep:1`은 한 위치를 확인하되 치환하지 않는다는 뜻이다. 최초 scoped 버전의 metatable 설정은 event-table 계측 범위 밖이므로 그대로 둔다.

[mod.rs](mod.rs)는 모든 치환의 기대 개수를 검사한다. 0개인 위치가 새로 생기거나, 필요한 위치가 없어지거나, 중복되면 버전·hook·기대값·관측값을 오류로 반환한다. 기존 path·dispatch·scope와 runner 또는 callback의 최종 개수 검사도 유지한다. 새로운 소스 형태를 지원할 때는 계약과 fixture를 함께 추가한다.

저장소 루트에서 실행한다.

```sh
node --test apps/tilekit/benchmarks/instrumentation.test.mjs
```

이 검사는 순수 Rust 변환 테스트와 실제 진단 빌드를 순서대로 실행한다. 순수 테스트는 24개 소스 전체를 검사하며 삽입 순서·누락·중복·비활성 hook·이중 적용·제어 접근자를 확인한다. 실제 빌드는 9가지 형태의 대표 버전을 확인한다. Cargo 출력 디렉터리를 공유하므로 빌드 검사는 병렬 실행하지 않는다.

[구조 변경 전후 검증](../../../docs/performance/instrumentation/README.md)에 생성 소스·실행 파일의 동일성과 실제 측정 출력 검사를 기록했다. 타이머와 GC 관측의 포함·제외 범위, 본측정과 진단의 구분은 [기존 측정 기준](../../README.md)을 따른다.
