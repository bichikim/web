# 비교용 기준 코드

최적화 전 `src/script.rs`, `src/script/events.rs`의 보관 사본이다. 최초 성능 측정의 [환경 기록](../../docs/performance/environment.json)에 있는 SHA-256과 일치한다. 실제 앱은 이 사본을 사용하지 않는다.

벤치마크의 `baseline` 기능만 이 파일들을 읽는다. 기본 빌드는 현재 엔진 소스를 읽으며, 두 빌드는 같은 의존성·release 설정·측정 함수를 사용한다. 기준 코드는 현재 구현을 따라 수정하지 않는다.
