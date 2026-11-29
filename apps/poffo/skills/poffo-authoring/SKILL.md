---
name: poffo-authoring
description: Create or revise layered 2.5D Poffo/Puppet characters using the running Poffo CLI or MCP session, with preserved artwork, atomic edits, reproducible recipes, and actual render verification. Use for model authoring and repairs; standalone image generation requires its own tools.
---

# Poffo 캐릭터 제작

사용자가 지정한 외형과 동작을 편집 가능한 Poffo 모델로 완성한다. 새 모델, 기존 모델 수정, 부분 수리 중 요청된 범위를 유지한다.

이 스킬의 원본과 참고 자산은 프로젝트 안에서 관리하고 Poffo 배포물에 동봉한다. 에이전트에서 사용하기 위한 연결도 프로젝트 범위로 두며 전역 스킬·설정을 자동 생성하거나 수정하지 않는다.

- 승인된 원본과 변경 가능한 영역, 목표 동작, 최종 실행 환경을 확인한다. 기존 모델은 파츠·좌표·변형 계층·키폼·물리를 먼저 읽고 정상인 구조를 보존한다.
- 부위별 제작 스킬을 개발·검증하는 요청에서는 원본의 그림·메시·리깅을 먼저 추출해 스킬에 동봉한다. 지침과 참고 자료를 갖춘 뒤 리깅 없는 대상 파츠로 제작 시험을 하고, 원본 비교에서 드러난 실패를 지침에 반영한다. 자료 추출·스킬 작성·제작 시험·실제 렌더 검증의 진행 상태를 구분한다.
- 원본 기반 제작·검증에는 [입력 출처 확인](references/rigging/source-provenance.md)을 먼저 적용한다. 실제 바인딩·물리로 확인한 원본 입력과 대상 입력의 대응을 확정한 뒤 제작한다. 원본에 없는 독립 조작을 임의로 추가하거나 원본 재현으로 평가하지 않는다.
- [명령 연결](references/commands.md)을 읽고 대상 workspace·sessionId·revision과 실행 중인 명령 스키마를 확인한다. GUI와 CLI/MCP는 같은 세션을 사용한다. 브라우저 단독 세션에 로컬 경로 접근이 있다고 가정하지 않는다.
- 파츠 분리나 그림 교체에는 [파츠 준비](references/parts.md)를, 메시·변형·키폼·물리 수정에는 [리깅](references/rigging.md)을 읽는다. 부위별 실제 예시와 리깅 없는 파츠는 이 스킬의 `assets/` 안에 있으며 각 부위 지침에서 연결한다. 필요한 단계만 수행한다.
- 표면이 겹치는 부위는 제작 전에 [가림 관계와 통과 조건](references/rigging/occlusion.md)을 정한다. 고정할 앞뒤 관계와 의도한 전환을 기록하고, 복합 중간 포즈·실제 합성·연속 재생의 증거를 갖춘 뒤 제작 검증을 통과시킨다.
- 편집은 현재 문서에 대한 작은 패치로 구성하고 정확히 preview한 후보만 apply한다. 충돌이 나면 최신 문서를 읽어 의도를 재구성한다. 다른 클라이언트의 진행 중인 편집을 강제로 해제하지 않는다.
- 반복할 편집과 포즈 캡처는 선언형 recipe에 기록한다. 결과 해시가 맞는 체크포인트만 재개한다. 이미지 생성은 승인된 도구로 수행하고 실제 산출물을 제작 입력으로 보관한다.
- 완료 전 [검증과 인계](references/verification.md)를 수행한다. 구조 검사, 실제 렌더, 연속 동작, 사용자 수용을 구별한다. 미지원 기능이나 미검증 범위는 완료로 보고하지 않는다.
