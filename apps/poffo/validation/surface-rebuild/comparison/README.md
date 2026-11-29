# 비교 페이지 경계

- `create-controller.ts`: 최신 포즈·물리 요청의 취소와 완료, 프레임 합성 요청 병합. DOM과 SDK를 직접 호출하지 않는다.
- `types.ts`: 모델·표시 포트와 `rendered` / `superseded` 결과 계약.
- `create-playback.ts`: 프레임 시각으로 입력을 생성한다. 캡처 완료를 기다리지 않으며 중지한 이전 콜백은 적용하지 않는다.
- `dom.ts` / `create-compositor.ts`: 컨트롤과 기존 3열 캔버스·CPU 안내선.
- `sdk.ts`: 공개 Player SDK, 파일 파싱·준비·두 물리 모드 캐시·실제 프레임 알림. 페이지가 입력과 Player 수명을 소유한다.
- `configuration.ts`: 기존 투영·해상도·진폭·주기.

`../viewer.ts`가 연결한다. 기존 `globalThis.rebuild` 진단 API와 결과 의미를 유지한다. 앱 TypeScript 검사에 이 디렉터리와 진입점을 포함한다. 제어 계약은 `__tests__/`, 실제 WebGL·Worker·UI·준비 실패는 `../../../browser/comparison/`의 저장소 E2E가 검사한다. E2E 완료 게이트는 SDK 어댑터의 공개 SDK import만 교체하고 제어 계층은 그대로 사용한다.

실행 경로 기본값은 자동 렌더러 선택·Rust Worker·표시 기하 계산이다. `?renderer=pixi-webgl&worker=javascript`로 이전 비교 조건을 재현한다. `renderer`와 `worker` 쿼리는 세 모델 모두에 적용하며 지원하지 않는 값은 거절한다. 실제 선택된 렌더러와 Worker는 공개 Player 정보로 확인하고 성능 기록에 함께 남긴다. `runtime-options.ts`가 이 선택을 담당한다.
