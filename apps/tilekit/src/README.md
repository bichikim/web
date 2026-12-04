# 실행 모듈 구조

게임 제작자가 사용하는 Luau API와 프레임 반영 시점은 유지한다. Rust는 검증·자원·월드 반영을 담당하고, 신뢰된 Luau 모듈은 소유 범위와 반응성·선언 트리를 처리한다.

| 진입점                                                     | 책임과 하위 모듈                                                                                                                                             |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [lib.rs](lib.rs)                                           | 앱 시작·종료와 Bevy 스케줄 연결                                                                                                                              |
| [script.rs](script.rs)                                     | 공유 호스트 상태, 구독·입력 경로와 프레임 진입                                                                                                               |
| [script/vm.rs](script/vm.rs)                               | 제한된 VM 생성, 내부 모듈 로딩과 게임 진입 함수 준비                                                                                                         |
| [script/lifecycle.rs](script/lifecycle.rs)                 | 종료 Future, 자원 정리, Drop                                                                                                                                 |
| [script/commands.rs](script/commands.rs)                   | 월드 명령 타입·병합·초기 배치 결과                                                                                                                           |
| [script/diagnostics.rs](script/diagnostics.rs)             | 런타임 카운터의 표시용 스냅샷                                                                                                                                |
| [script/models.rs](script/models.rs)                       | 모델 핸들·타입·생성과 외형 변환 검증                                                                                                                         |
| [script/nodes.rs](script/nodes.rs)                         | 조명·카메라·메시·사운드의 선언 핸들, 속성 검증, 씬별 배치                                                                                                    |
| [script/components.rs](script/components.rs)               | Rust–Luau 호스트 함수 연결. 데이터 복사·배열 검증은 [values.rs](script/components/values.rs), 최종 배치 검증·반영은 [layout.rs](script/components/layout.rs) |
| [script/components.luau](script/components.luau)           | 소유 범위, signal·memo·effect, batch·untrack, 프레임 수렴                                                                                                    |
| [script/components/tree.luau](script/components/tree.luau) | component·block·for_each·when 선언, 트리 대조, 배치 수명                                                                                                     |
| [scene.rs](scene.rs)                                       | 장면 초기화, 실제 입력과 프레임 결과 전달. 월드 변경은 [layout.rs](scene/layout.rs), 개발 입력·표시는 [diagnostics.rs](scene/diagnostics.rs)                 |

반응성 코어와 트리는 Rust가 공개 샌드박스를 설치하기 전에 만든다. 트리는 소유 범위·바인딩 연산과 수렴 요청 함수만 받으며, signal getter의 의존 추적은 코어의 기존 lexical 상태를 사용한다. [프로젝트 모듈 로더](script/modules.rs)는 호스트가 전달한 게임 소스의 상대 경로와 VM별 캐시를 관리한다.

테스트는 실행 코드의 inline 모듈에서 분리했다. [script/tests.rs](script/tests.rs)는 공통 fixture를 제공하고 전파·구독·이벤트 조회·종료·오류·예제 시나리오를 나눈다. [scene/tests.rs](scene/tests.rs)는 프레임·렌더링·배치·컴포넌트 통합 검사를 묶는다. [모델 소속 검증](script/models/tests.rs)과 [컴포넌트 회귀 검사](script/components/tests.rs)는 각 모듈에 연결한다.

현재 엔진 벤치마크는 [build.rs](../benchmarks/build.rs)에서 `src/script` 아래의 하위 모듈을 함께 복사한다. [결과 준비 스크립트](../benchmarks/prepare.py)는 해당 Rust·Luau 소스의 해시를 기록한다. 계측 변환과 버전별 계약은 [별도 모듈](../benchmarks/build/instrumentation/README.md)에서 관리한다.

모델 교체는 [scene/models.rs](scene/models.rs), 조명·카메라와 기본 뷰 선택은 [scene/nodes.rs](scene/nodes.rs), 실제 속성 미리보기는 [scene/properties.rs](scene/properties.rs)에서 처리한다.
