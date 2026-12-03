# 실험

`#/experiments`는 실험 목록, `#/experiments/<실험 ID>`는 개별 실험이다. 현재 [이벤트 조합](event-composition/README.md)은 `#/experiments/event-composition`으로 연다. 입장 화면 또는 백과사전 상단의 실험 링크에서도 접근할 수 있다.

[절차적 이야기 구조](story-structure/README.md)는 `#/experiments/story-structure`에서 사건 JSON과 LLM 입력을 비교한다. LLM 호출은 하지 않는다.

[UI 디자인 시스템](design-system/SDesignSystem.tsx)은 `#/experiments/design-system`에서 공통 드롭다운·버튼·입력의 상태와 색상을 확인한다. 예시는 게임과 같은 [선택 컴포넌트](../components/SSelect.tsx)와 UnoCSS 토큰을 사용하며 게임 저장에는 영향을 주지 않는다.

드롭다운은 모함 선택을 포함해 같은 컴포넌트를 쓴다. 펼친 목록은 브라우저 최상위 popover에 놓아 패널과 스크롤 영역에 잘리지 않는다. 방향키·Home·End·문자 입력으로 탐색하고 Enter·Space로 확정한다. Escape·Tab·바깥 클릭은 선택을 바꾸지 않고 닫는다.

새 실험은 [목록](catalog.ts)에 ID와 경로를 추가하고 [화면 선택](SExperiments.tsx)에 해당 실험을 연결한다. 알 수 없는 실험 경로는 목록을 표시한다. 실험을 오가도 진행 중인 게임과 작성 중인 명령은 유지한다.
