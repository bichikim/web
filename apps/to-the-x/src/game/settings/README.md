# 게임 수치 설정

- [defaults.json](defaults.json): 기본 프리셋. 현재 밸런스를 그대로 옮김.
- [custom.json](custom.json): 변경할 항목만 작성하는 파일. 비어 있으면 기본값을 사용함.
- [schema.ts](schema.ts): 형식·ID·수치 범위·필드 간 조건 검증.
- [resolve-settings.ts](resolve-settings.ts): 기본값과 사용자 JSON을 합치는 순수 함수.
- [current.ts](current.ts): 앱 시작 시 검증한 프리셋을 엔진과 백과사전에 제공함.

## 조정 위치

| 항목                                        | JSON 경로                                                                      |
| ------------------------------------------- | ------------------------------------------------------------------------------ |
| 고향의 초기 시설 수·레벨·인원 충족률        | `initial.home.facilities`                                                      |
| 고향의 초기 재고·원천 자원·승무원           | `initial.home`                                                                 |
| 초기 인구                                   | `balance.initialPopulation`                                                    |
| 시나리오별 식량·소실 시점·완공 선체·장갑    | `causes`                                                                       |
| 모함 기본 장착·초기 함선·구간·가동 우선순위 | `initial.mothership`                                                           |
| 모함 건조 재료·작업량·턴당 에너지           | `mothershipBuild`                                                              |
| 함선 초기값·건조비·작업량                   | `initial.craft`, `actionCosts.craft`, `operations.craftWork`                   |
| 시설 목록·인원·비용·효과·레벨별 생산 배율   | `facilities`                                                                   |
| 모듈 목록·공간·인원·비용·가동 전력          | `modules`                                                                      |
| 자원 변환의 투입·산출량                     | `conversions`                                                                  |
| 개선·모듈 집중 배치의 비용 증가 곡선        | `development`                                                                  |
| 연구 작업량                                 | `research`                                                                     |
| 명령 재료·에너지                            | `actionCosts`, `commands`, `balance`                                           |
| 정착 초기 설비·재고와 적합도 기준           | `initial.settlement`, `settlement`                                             |
| 자원 풍부도·생성 배율·환경별 접근성         | `generation.resources`, `generation.resourceModel`, `generation.accessibility` |
| 출발 행성 조건·생존 후보·탐사 사건 확률     | `generation.start`, `generation.exploration`                                   |

## 부분 덮어쓰기

`custom.json`의 예시:

```json
{
  "schemaVersion": 1,
  "initial": {
    "home": {"warehouse": {"metal": 300}},
    "mothership": {"modules": {"observatory": 1}}
  },
  "facilities": {
    "farm": {"levels": [1, 2, 4]}
  },
  "conversions": {
    "cultivate": {"outputs": {"food": 6}}
  }
}
```

객체는 항목별로 합치고 배열은 전체를 교체함. 생략한 항목은 기본값을 유지함. `0`은 실제 값이며, `null`은 항목 삭제를 의미하지 않음. 초기 시설을 없애려면 해당 시설의 `count`를 0으로 설정함.

시설 `levels`는 1레벨부터 적용하는 작업 용량 배열임. 위 설정은 식량 기본 산출 6에 용량 1·2·4를 적용하여, 인원과 투입 자원이 충분하면 각각 6·12·24를 생산함. 실제 생산과 화면의 기준 생산량은 같은 계산을 사용함. 재료·전력·소모품 증가 곡선은 `development`에서 따로 조정함.

모함 발전기의 에너지원 투입량과 발전량은 `conversions.react`에서 조정함. 고향의 시작 식량은 시나리오별 `causes.*.initialFood`를 사용함.

## 적용 경계

파일을 수정한 뒤 앱을 다시 로드하면 새 프리셋을 사용함. 이번 변경에는 파일 선택·편집 화면이나 진행 중 프리셋 교체 기능이 포함되지 않음. 현재 앱 한 인스턴스는 하나의 변경 불가 프리셋을 사용하며, 설정을 바꾸는 전역 setter는 없음.

초기값·자원 생성값 변경은 새 여정과 이후 생성되는 천체에 반영함. 기존 저장의 인구·재고·이미 생성된 매장량을 설정값으로 덮어쓰지 않음. 생산·비용 조정은 불러온 뒤의 계산부터 적용함. 설명 문구도 JSON에 있으므로 문장에 포함된 고정 숫자를 바꿀 때는 해당 설명도 함께 조정함.

향후 파일 가져오기는 `resolveSettings(unknown)`의 성공 결과와 오류 경로를 재사용함. ID와 계산 규칙 자체를 추가하려면 도메인 코드도 변경해야 함. 숫자·비용·생산량·초기 구성 변경에는 TypeScript 수정이 필요 없음. 수학 공식·물리 상수·저장 형식 제한·화면 좌표는 밸런스 프리셋으로 옮기지 않음.

기존 저장 파일에는 프리셋을 포함하지 않으며, 불러온 뒤에는 현재 설정으로 계산함. 향후 게임별 프리셋 선택을 도입할 때는 새 게임과 함께 설정 스냅샷을 저장하고, 불러오기 시 그 스냅샷을 재검증하는 계약을 적용해야 함. 서로 다른 프리셋의 동시 실행은 별도 엔진 인스턴스 주입이 필요한 후속 범위임.
