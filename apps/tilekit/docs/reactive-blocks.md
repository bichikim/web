# 컴포넌트 트리와 반응성 설계

기본 컴포넌트 `Group`·`Block`·`Camera`·`PointLight`와 그룹의 격자 변환 규칙은 [렌더링 props](render-props.md#기본-컴포넌트)를 따른다.

2026-11-17에 블록 모델·모델 변환, point_light·camera 선언과 반응성 props를 추가했다. [현재 동작과 검증](render-props.md)을 따른다. 아래 초기 범위 기록과 구분한다.

작성일: 2026-11-15
수정일: 2026-11-17

이 문서는 목표 설계와 구현 단계를 함께 기록한다. 2026-11-16에 component·block_component·for_each·when·placed·on_spawn·block·mount·signal·memo·effect·untrack·batch, cell/color 바인딩과 선언 배열 순서 보존을 최소 구현했다. block_component는 기본값과 호출 속성을 병합한 뒤 기존 component·block 경로를 따른다. effect는 실행 프레임 끝에서 실행하고, 재실행마다 이전 범위를 정리한다. 현재 실행 가능한 API와 미구현 항목은 [앱 README](../README.md#선언형-컴포넌트)를 따른다. 아래 목표 API가 모두 구현됐다는 뜻은 아니다.

## 목표와 경계

제작자는 `engine.component(fn)`으로 컴포넌트를 정의하고, 호출 결과인 선언 노드로 블록·자식 트리를 구성한다. **루트를 한 번 mount하면 엔진이 트리를 실행하면서 필요한 블록 생성·배치·구독을 처리한다.** 이후 상태가 바뀌면 그 값을 읽은 계산과 속성 바인딩만 갱신한다.

- 게임 언어는 Luau, 엔진은 Rust + Bevy를 유지한다. JSX나 새로운 컴파일 문법을 먼저 도입하지 않는다.
- 일반 제작 코드에서는 `create_block`과 `scene.spawn`을 직접 호출하지 않는다. 기존 함수는 저수준·명령형 사용을 위해 유지한다.
- `engine.block(model, options, children)`은 선언 노드를 반환한다. 실제 블록 인스턴스의 생성·배치는 mount 처리기가 담당한다.
- 컴포넌트 본문은 props만 받는 일반 Luau 함수이며 engine.component로 한 번 감싼다. 반환된 컴포넌트를 호출하면 본문을 실행하지 않고 props를 담은 선언만 반환한다. 엔진이 미리 만든 block 인자를 주거나 create_block의 factory overload를 추가하지 않는다.
- 모델·컴포넌트는 타입이 구분된 참조로 전달한다. 문자열 종류 이름이나 define_block 등록 계층을 되살리지 않는다.
- 큐·flush·반응성 스케줄러·개별 destroy는 일반 제작 흐름에 노출하지 않는다.

## 권장 작성 형태

컴포넌트의 이벤트 콜백 props는 `on_이벤트` 형식을 사용한다. 기본 이벤트를 전달할 때는 `on_click = props.on_click`처럼 같은 이름과 이벤트 인자를 유지한다. 컴포넌트 고유 이벤트의 이름은 `on_grass_step`처럼 발생한 일을 나타낸다. [자판기 예제](../assets/vending.luau) · [풀밭 예제](../assets/maps.luau)

다음 기본 component·block·mount 예제는 최소 구현 범위다. model과 child_model은 진입 함수에서 만든 모델 에셋 참조라고 가정한다.

```luau
local ChildBox = engine.component(function(props)
    return engine.block(child_model, {
        cell = props.cell or {x = 0, y = 1, z = 0},
        occupied_cells = {{x = 0, y = 0, z = 0}},
    })
end)

local VendingMachine = engine.component(function(props)
    local stock, set_stock = engine.create_signal(3)

    return engine.block(model, {
        cell = props.cell or {x = 0, y = 0, z = 0},
        occupied_cells = {{x = 0, y = 0, z = 0}},
        color = function()
            return if stock() > 0
                then {r = 0.3, g = 0.85, b = 0.55}
                else {r = 0.5, g = 0.5, b = 0.5}
        end,
        on_click = function(event)
            if stock() > 0 then set_stock(stock() - 1) end
        end,
    }, ChildBox({cell = {x = 0, y = 1, z = 0}}))
end)

-- 호출은 선언만 만들고 본문은 아직 실행하지 않는다.
local root = VendingMachine({cell = {x = 0, y = 0, z = 0}})

-- 여기서부터 본문·자식 실행과 실제 생성·배치가 시작된다.
local unmount = engine.mount(root)
```

props를 전달할 때마다 지연 함수를 작성하지 않는다. `ChildBox(props)` 호출 자체가 선언을 반환하므로 자식 인스턴스나 signal은 아직 만들어지지 않는다. 자식이 여러 개면 선언 노드 목록을 전달한다.

```luau
return engine.block(model, {
    occupied_cells = {{x = 0, y = 0, z = 0}},
}, {
    ChildBox({cell = {x = 1, y = 0, z = 0}}),
    ChildBox({cell = {x = 2, y = 0, z = 0}}),
})
```

인자가 없는 ChildBox()는 빈 props를 담은 선언을 만든다. 필수 props가 있는 컴포넌트는 타입 선언에서 호출 인자를 요구한다. 부모 props나 배치 옵션을 자식에게 자동 상속하지 않는다. 컴포넌트 본문은 한 번 감싸지만 사용 지점에서는 추가 함수나 별도 component 호출 래퍼가 필요하지 않다.

자식 순서 변경을 위해 선언 배열 signal도 지원한다. 배열은 인덱스 대신 선언 참조의 정체성으로 대조한다. 같은 부모 아래의 순서 변경은 컴포넌트 본문·상태·구독·엔티티를 유지한다. 새 선언 추가는 해당 자식만 마운트하고 제거는 해당 범위만 정리한다. 중첩 배열은 순서대로 펼치되 중복·빈 칸과 다른 부모로의 기존 선언 이동은 거부한다. `ChildBox(props)`를 다시 호출해 만든 새 선언은 같은 props라도 새 정체성이다. 데이터 배열은 engine.for_each의 키별 범위로 연결한다. render에 item·index getter를 전달하고 같은 키의 데이터 갱신은 기존 범위의 getter만 바꾼다.

## mount와 선언 노드의 계약

| 제안 API·값                               | 책임                                                                                                       |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `engine.component(body)`                  | 본문과 타입을 보관하는 호출 가능한 컴포넌트 참조 반환. 본문은 실행하지 않음                                |
| `Component(props?)`                       | 해당 컴포넌트 참조와 props를 담은 불변 선언 노드 반환. 본문·signal·훅·블록 생성은 실행하지 않음            |
| `engine.block(model, options, children?)` | 검증할 블록 노드 작성. 아직 엔티티 생성·배치 명령을 내지 않음                                              |
| `children`                                | 생략, 선언 노드 하나·중첩 선언 배열 또는 선언 배열 signal·memo의 getter. 임의 함수나 함수 목록은 받지 않음 |
| 컴포넌트 본문 반환값                      | 블록·컴포넌트·조건부 선언 노드 또는 그 목록. BlockHandle이나 임의 테이블을 노드로 간주하지 않음            |
| `engine.mount(rootNode, {scene?}?)`       | 앱 owner 아래 루트 범위를 만들고 선언 노드를 따라 본문 실행·트리 실체화. 기본 씬 사용                      |
| mount 반환값                              | 루트 전체를 해제하는 idempotent unmount 함수. 앱 owner 종료에도 자동 호출                                  |

루트도 `engine.mount(Root(props))`처럼 선언을 전달한다. mount가 컴포넌트 참조를 암묵적으로 호출하거나 props를 별도 전달하는 overload는 초기에는 제공하지 않는다. 포장하지 않은 일반 함수 자체를 노드로 전달하면 engine.component로 정의하도록 진단한다. JSX나 소스 변환 없이, 컴포넌트 참조의 호출이 선언을 만드는 방식으로 구현한다.

정의 시점, 선언 호출 시점, mount 시점을 구분한다. engine.component를 호출할 때는 본문을 실행하지 않는다. Component(props)를 호출할 때는 정적 입력을 복사·검증하고 읽기 전용 props를 보관한다. 실제 본문은 mount 처리기가 해당 컴포넌트 owner를 만든 뒤 한 번 실행한다. [컴포넌트 props 계약](../README.md#컴포넌트-props)은 동적 속성과 자식에게 전달할 때의 동작을 정의한다.

같은 컴포넌트의 호출 두 번은 서로 다른 선언과 상태 범위를 만든다. 같은 선언 노드를 여러 위치에 동시에 붙일 수는 없다. when의 재생성이나 해제된 루트의 새 mount는 새 owner·인스턴스를 만들며 이전 상태를 되살리지 않는다. 반환하지 않거나 mount하지 않은 선언은 블록·계산·구독을 만들지 않으며, 선언 데이터 자체는 일반 메모리 수명으로 회수한다.

mount는 생성과 배치의 일회성 결합 헬퍼가 아니라 트리의 실행·반응성 연결·수명 전체를 관리하는 진입점이다. 저수준 create_and_spawn은 계속 제공하지 않는다. 앱 진입 함수에서 `return engine.mount(Root())`로 반환해 기존 종료 콜백 경로와 연결할 수 있다. 반환하지 않아도 앱 owner가 종료 정리를 보장하도록 설계한다.

options는 타입이 있는 레코드다. 정적 필드(model_offset, model_scale, model_rotation, occupied_cells), 반응형 속성(cell, color, placed), 콜백(on_click, on_spawn)을 구분해 검증한다. cell의 타입은 `Cell | Accessor<Cell>`이며 `Cell`은 정수 좌표 `{x, y, z}`, `Accessor<T>`는 현재 T 값을 반환하는 읽기 함수다. 런타임 바인딩 함수를 기존 BlockDefinition 데이터에 저장하거나 직렬화하지 않는다. 일반 객체 정의를 받는 기존 create_block의 검증·복사 계약도 유지한다.

첫 단계부터 cell은 정적 좌표 또는 반응성 참조를 받는다. occupied_cells의 상대 셀 목록과 모델 변환은 초기에는 정적이다. cell 변경은 기존 상대 점유 모양을 평행 이동하며, 모양·크기 자체를 변경하지 않는다. 부모 블록 안의 cell은 기존처럼 부모 기준 상대 셀이고, 루트 목록의 cell은 씬 좌표다. 컴포넌트 계층 자체는 점유나 클릭 부모를 추가하지 않는다. 가장 가까운 실제 블록 노드가 배치 부모다. 전체 트리의 좌표·점유를 검증한 뒤 화면 명령을 반영한다.

## 반응성과 갱신

| 제안 API·옵션                     | 계약                                                                                                                     |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `engine.create_signal(initial)`   | get, set 반환. get을 계산 안에서 호출할 때 의존성 등록                                                                   |
| `engine.create_memo(compute)`     | 순수 파생값의 캐시된 getter. 엔진 변경·상태 쓰기 금지                                                                    |
| `engine.create_effect(run)`       | 수동으로 필요한 부수 효과 연결. owner에서 자동 정리하며 조기 dispose도 반환                                              |
| `cell = Cell 또는 Accessor<Cell>` | 반응성 참조 변경 시 같은 블록의 위치·점유를 함께 검증·갱신. 컴포넌트 본문 재실행 없음                                    |
| `color = value 또는 accessor`     | 바인딩이 읽은 상태가 바뀌면 색상만 변경. 같은 색이면 Rust 명령 생략                                                      |
| `placed = boolean 또는 accessor`  | false일 때 같은 인스턴스의 배치만 해제. true가 되면 상태를 유지해 재배치                                                 |
| `on_click = callback`             | mount 때 Rust 공통 이벤트 등록 로직에 직접 연결하고 노드 수명에 맞춰 해제. Luau의 공개 block.subscribe를 재호출하지 않음 |
| `engine.batch(fn)`                | 여러 상태 변경 묶음. 엔진 이벤트는 기본 자동 batch                                                                       |
| `engine.untrack(fn)`              | 의존성을 등록하지 않고 값 읽기                                                                                           |

컴포넌트 본문은 mount 처리기가 만든 각 소유 범위에서 한 번 실행한다. 선언을 만드는 호출 횟수와 본문 실행 횟수를 구분한다. setter마다 루트를 다시 실행하거나 모든 블록·메시를 재생성하지 않는다. getter는 같은 동작에서 마지막으로 쓴 값을 읽고, dirty memo를 읽으면 최신 의존성을 먼저 계산한다. 실행 중 클릭 콜백은 발생 순서를 지키며 signal 변경을 즉시 누적한다. effect와 속성 바인딩은 프레임의 SpawnScene에서 한 번 flush해 안정화하고, Bevy 모델 인스턴스 생성과 Transform 전파 전에 월드에 반영한다. 이벤트 안의 mount도 이 flush까지 본문 실행을 미룬다. memo 자동 갱신은 최종 상태를 따르지만 명시적인 getter 읽기는 최신값을 즉시 계산한다. 입력의 hit·지연 좌표 쿼리는 콜백 시점에 처리·만료하며, 다음 프레임까지 보관하지 않는다. 선언형 트리·점유는 flush 전까지 유지하므로 같은 프레임의 뒤쪽 입력은 그 기존 배치를 대상으로 한다. 무관한 effect의 실행 순서에 게임 규칙을 의존시키지 않는다.

초기 signal 값은 숫자·문자열·불리언·nil과 제한된 불변 데이터 레코드로 좁힌다. 레코드는 쓰기 경계에서 복사·검증·동결하고, 기본 동등성은 참조 기준으로 한다. 기본 깊은 비교는 넣지 않는다. setter는 값 또는 이전 값에서 다음 값을 계산하는 함수를 받되 함수 자체를 signal 값으로 저장하지 않는다. 일반 변수나 레코드 필드의 직접 변경은 반응하지 않는다.

`engine.prop(getter)`로 선언한 속성은 `props.cell`처럼 읽을 때 현재 값을 제공하며, 바인딩·memo·effect에서 읽으면 의존성을 추적한다. 자식에게 props를 그대로 전달하거나 `engine.merge_props`를 사용하면 속성 연결을 유지한다. 기존 scene.is_active는 현재 씬 정보를 읽는 getter다. 의존 추적은 동기 계산 안에서만 유효하고, 이벤트·수명 훅에서는 owner만 복원하며 기본적으로 추적하지 않는다. 사용자 effect 안에서 직접 블록을 생성·이동하거나 signal을 쓰는 동작은 초기에는 금지한다. 셀 이동은 엔진이 관리하는 cell 바인딩, 상태 변경은 이벤트, 동적 콘텐츠 생성은 when으로 표현한다.

### 반응형 cell 전달과 위치·점유 갱신

```luau
local ChildBox = engine.component(function(props)
    return engine.block(child_model, {
        cell = props.cell, -- Accessor<Cell>을 호출하지 않고 전달한다.
        occupied_cells = {{x = 0, y = 0, z = 0}},
    })
end)

local Root = engine.component(function()
    local cell, set_cell = engine.create_signal({x = 1, y = 0, z = 0})

    return engine.block(model, {
        occupied_cells = {{x = 0, y = 0, z = 0}},
        on_click = function()
            set_cell(function(previous)
                return {x = if previous.x == 1 then 2 else 1, y = 0, z = 0}
            end)
        end,
    }, ChildBox({cell = cell}))
end)

engine.mount(Root())
```

Root와 ChildBox 본문은 각각 한 번 실행한다. 이후 클릭은 cell 바인딩만 dirty로 만들고, 같은 자식 인스턴스·Bevy 엔티티의 논리 위치와 점유 셀을 갱신한다. 노드·메시·상태·구독은 재생성하지 않고 mount·cleanup·spawn 훅도 다시 실행하지 않는다. 외형과 개발용 점유·오프셋 표시는 기존 부모 변환 관계에 따라 이동하며, 이동은 despawn/spawn으로 구현하지 않는다.

1. 동작 종료 시 dirty cell accessor를 평가해 최종 좌표를 얻는다. 한 batch에서 여러 번 쓴 경우 최종값을 사용하고, 기존 좌표와 같으면 이동 명령을 만들지 않는다. 반환값의 정수·유한성·범위는 매번 검증한다.
2. 이동 블록과 영향을 받는 하위 배치 트리의 후보 월드 좌표·점유를 계산한다. 부모와 자식의 cell이 함께 변경됐다면 두 최종값으로 계산하고, 자식의 상대 좌표는 그 바인딩이 변하지 않는 한 유지한다.
3. 모든 이동·배치·해제의 최종 후보를 같은 동작 안에서 검증한다. 영향을 받는 블록들의 기존 점유를 후보 검사에서 제외하고 최종 점유를 서로 비교한다. 자기 점유와의 부분 겹침을 충돌로 오인하지 않고, 두 블록의 자리 교환도 같은 batch의 최종 배치가 유효하면 허용한다.
4. 전체 후보가 유효할 때만 Rust의 배치 좌표·점유 인덱스와 Bevy 위치 갱신 명령을 함께 반영한다. 일부 블록의 위치만 바꾸거나, 먼저 기존 점유를 해제해 검증 실패 시 빈 영역을 남기지 않는다. 외형만 움직이고 점유를 이전 위치에 남기는 상태도 허용하지 않는다.
5. 점유 충돌·범위 오류·accessor 오류가 나면 현재 동작의 화면 명령을 폐기하고 기존 위치·점유를 유지한다. 기존 실패 계약처럼 스크립트를 중단하며, 이미 바뀐 signal·클로저를 롤백했다고 간주하지 않는다.

placed=false인 트리는 현재 점유를 만들지 않고 검증된 최신 상대 좌표만 보관한다. 다시 배치할 때 그 좌표와 하위 트리 전체의 점유를 검증한다. 비활성 씬이라도 배치된 트리는 해당 씬의 점유를 계속 검사한다. 이동만으로 씬·부모 관계를 바꾸지는 않는다. 각 필드 바인딩과 하위 좌표 계산·검증 비용도 기존 동작 예산에 포함한다.

## 수명과 자동 정리

| 범위·훅                                        | 동작                                                                                   |
| ---------------------------------------------- | -------------------------------------------------------------------------------------- |
| 앱 owner                                       | 루트 mount와 공통 상태를 소유. 앱 종료 때 정리                                         |
| 컴포넌트 owner                                 | 컴포넌트 본문 실행 범위. signal·memo·effect·하위 노드 소유                             |
| 노드 owner                                     | 실제 인스턴스·바인딩·on_click 구독 소유                                                |
| 배치 owner                                     | 현재 배치와 on_spawn에서 만든 자원 소유                                                |
| `engine.on_mount(setup)`                       | 컴포넌트 하위 트리의 초기 검증·바인딩 후 한 번 실행. DOM·GPU 표시 완료 알림이 아님     |
| `engine.on_cleanup(cleanup)`                   | 현재 owner 종료 때 실행. effect 안이면 재실행 전에도 이전 등록 정리                    |
| 노드 옵션 `on_spawn = function(block) ... end` | 해당 블록을 배치할 때마다 실행. 안에서 등록하거나 반환한 정리 함수는 배치 해제 때 실행 |

컴포넌트 함수에는 block을 전달하지 않는다. 실제 핸들이 필요한 이벤트에서는 event.target을 사용하고, 배치 자원이 필요하면 해당 노드의 on_spawn에서만 핸들을 받는다. 한 컴포넌트가 여러 노드를 반환할 수 있으므로 전역 engine.on_spawn 훅으로 대상을 추측하지 않는다.

최종 배치 검증·반영 후 자식부터 부모 순서로 배치 훅을 실행하고, 하위 컴포넌트부터 상위 순서로 on_mount를 실행한다. 이는 논리적 배치 완료 시점이며 GPU 표시 완료를 뜻하지 않는다. 같은 owner의 종료 정리는 등록 역순이며 하위 owner를 먼저 정리한다. 늦은 배치 정리에서 제거한 하위 mount도 같은 flush에서 다시 수렴시킨다. owner 종료 이후에는 대기 중인 spawn·mount 훅을 실행하지 않으며, on_mount 등록은 초기 구성 단계에서만 허용한다. 종료 표시 → 작업 큐 취소·구독 해제 → 하위 배치 해제 → Rust·Luau 보관 참조 해제 순서로 처리한다. 정리 오류가 있어도 나머지 정리는 끝낸다.

**컴포넌트의 소유 트리와 Bevy의 배치 부모 트리는 다른 관계**다. placed=false는 해당 블록·하위 배치를 해제하지만 컴포넌트와 노드 owner를 유지한다. 재배치 때 상태·기존 on_click 구독을 보존하고 배치 훅만 다시 실행한다. 부모가 미배치면 하위 노드도 배치하지 않는다.

scene.activate는 표시·입력 대상만 바꾸므로 컴포넌트를 재실행하거나 owner를 정리하지 않는다. 비활성·미배치 인스턴스의 반응성 계산은 유지한다. 활성 씬에서만 실행할 프레임 작업과 씬 언로드는 후속 범위다.

## 조건부 컴포넌트와 destroy 없는 수명

```luau
local VendingMachine = engine.component(function(props)
    local show_child, set_show_child = engine.create_signal(true)

    return engine.block(model, {
        occupied_cells = {{x = 0, y = 0, z = 0}},
        on_click = function() set_show_child(not show_child()) end,
    }, engine.when(show_child, ChildBox({cell = {x = 0, y = 1, z = 0}})))
end)
```

when도 선언 노드이며 두 번째 인자로 자식 선언 또는 선언 목록을 받는다. 조건이 거짓일 때 ChildBox 호출은 선언만 만들고 본문·signal·인스턴스는 만들지 않는다. 조건이 참이면 자식 owner를 만들고 해당 선언의 본문을 실행하며, 거짓이면 그 범위의 노드·인스턴스·계산·구독을 자동 정리한다. 계속 참인 상태에서 관련 없는 상태가 바뀌었다고 본문을 다시 실행하지 않는다. 다시 참이 되면 같은 자식 선언에서 새 owner·인스턴스와 초기 상태를 만든다.

상태를 보존하는 placed=false와 조건부 범위를 종료하는 when=false를 구분한다. 블록을 하나씩 destroy하는 대신 트리에서 제거된 범위를 엔진이 정리한다. GC는 남은 Luau 값의 메모리 회수만 맡고 정리 훅이나 화면 변화의 시점을 결정하지 않는다. 단순 참조 소멸 기반 자동 회수는 별도 대안으로 남긴다.

현재 저수준 실행기는 인스턴스·핸들을 세션 종료까지 강하게 보관한다. 실제 자동 정리를 구현할 때는 노드·콜백·핸들 보관 목록을 함께 끊어야 한다. 약한 참조 테이블 하나로 바꾸는 것만으로 완료되지 않는다. 종료된 owner의 핸들·getter·setter는 사용을 거부하고, 다른 owner와의 의존 간선도 정리한다. 공유 상태는 더 긴 수명의 owner에 둔다.

일반 이벤트에서는 등록한 owner를 복원한다. 콜백이 반환됐다는 이유로 동적으로 만든 콘텐츠가 즉시 사라지지 않는다. 반대로 루트 unmount·조건부 제거로 owner가 끝났다면 외부 참조가 있어도 인스턴스를 되살리지 않는다. 앱 owner에서 명령형으로 만든 블록의 세션 수명은 유지한다.

## 저수준 API와 함께 사용할 때

트리가 관리하는 블록의 생성·배치 소유권은 mount 처리기에 있다. 초기 버전에서는 해당 핸들에 직접 scene.spawn/despawn을 요청하는 혼용을 거부하고 placed나 when을 사용하도록 진단한다. 같은 속성에 선언적 바인딩과 직접 setter를 동시에 연결하지 않는다. color나 cell에 바인딩이 있으면 그 상태를 변경한다. 명령형 블록의 기존 set_color·spawn/despawn 계약은 유지하며, 현재 존재하지 않는 명령형 이동 API를 이번 설계에서 구현한 것으로 간주하지 않는다.

기존 create_block·scene.spawn·scene.despawn으로 만든 블록은 기존 계약대로 동작한다. 두 경로는 같은 Rust 점유·값·소속 검증과 Bevy 명령 적용 로직을 공유한다. 정적 BlockDefinition과 선언 노드, 실제 BlockHandle은 서로 다른 타입이다. 저장·에디터 경계의 ID는 계속 허용하지만 실행 코드에서 문자열로 컴포넌트를 찾지 않는다.

## 실행 순서와 오류 계약

```text
Root(props)
  → 컴포넌트 참조와 props를 담은 선언만 반환

engine.mount(rootDeclaration)
  → 루트 컴포넌트 owner를 만들고 본문 실행
  → 반환한 선언 노드 검증
  → 자식 컴포넌트 선언마다 owner를 만들고 본문을 재귀 실행
  → 트리의 인스턴스·점유·배치 검증
  → 초기 바인딩 → 배치 훅 → mount 훅
  → 같은 동작에서 파생된 반응성 작업 안정화
  → 성공한 명령 묶음만 Bevy에 반영

같은 프레임의 이벤트 1..N
  → 기존 클릭 경로대로 각 콜백을 발생 순서대로 실행
  → signal 변경과 dirty 계산 등록

SpawnScene (대기 변경이 있는 프레임에 한 번)
  → memo·바인딩·effect·조건부 트리 변경 안정화
  → dirty cell과 하위 트리의 최종 위치·점유 후보 계산
  → 배치 전이·수명 정리와 후보 전체 검증
  → 성공한 명령 묶음만 Bevy에 반영
  → 모델 인스턴스 생성과 Transform 전파 후 렌더링
```

트리 순회 깊이·노드 수·동작당 생성량·평가 횟수를 제한한다. 초기 진입은 자체 예산을 사용한다. 실행 중에는 같은 프레임의 모든 클릭·훅·최종 flush가 실행·명령 예산을 공유하며 클릭마다 예산을 새로 주지 않는다. 자식 본문·잘못된 노드·점유 충돌·반응성 순환·훅 오류가 있으면 해당 동작의 화면 명령을 폐기하고 스크립트를 중단한다. 생성 중 예약 자원과 owner도 정리한다. 로컬 상태와 이미 실행한 정리 함수의 부수 효과를 롤백한다고 약속하지 않는다.

기존 클릭의 원래 대상·전파 경로·stop_propagation 계약을 유지한다. 구독 해제는 즉시 적용하고 새 구독은 다음 클릭부터 실행한다. 효과·훅에서 만든 구독도 현재 클릭에 소급 실행하지 않는다. 확정한 배치 수명 전이와 cleanup을 명령 최적화로 생략하지 않는다. 최종값으로 돌아온 같은 프레임의 미반영 when·placed 변경은 실제 배치 전이를 만들지 않는다.

앱 진입 함수의 비동기 종료 콜백은 유지한다. 입력과 새 일반 작업을 막고 종료 콜백을 기다린 뒤 전체 owner를 정리한다. 새 수명 훅·effect·cleanup은 첫 단계에서 동기 함수만 지원한다. 비동기 저장은 기존 앱 종료 경로에서 처리하고 GC에서 시작하지 않는다.

## 구현 후보와 검증 계획

현재 최소 구현은 신뢰된 Luau 내부 모듈이 트리·의존 그래프·계산을 처리하고 Rust가 owner 식별·자원·엔진 명령을 검증하는 방식이다. signal 읽기마다 Rust로 왕복하는 비용을 피할 여지가 있지만 아직 측정하지 않았다. Rust 그래프 후보 및 기존 Luau 코어 재사용 후보와의 동일 입력 성능 비교는 아직 수행하지 않았다. 임의 require나 Roblox API를 노출하지 않는다. Rust가 가변 borrow를 유지한 채 Luau를 호출하지 않도록 호출과 결과 반영을 분리한다.

의존 그래프는 동적으로 읽은 간선만 유지하고 분기 변경 때 이전 연결을 제거한다. dirty 큐를 중복 등록하지 않고, memo 의존 순서를 보장해 오래된 중간값이 바인딩에 노출되지 않게 한다. 변화가 없으면 노드 전체를 프레임마다 순회하지 않는다. 색상만 변하면 색상 명령만 내며 메시를 재생성하지 않는다. cell만 변하면 해당 배치 트리의 위치·점유 후보만 계산하고 기존 엔티티를 갱신한다.

owner 정리 후 새 인스턴스를 만들 수 있도록 현재 개수 기반 ID를 단조 증가 또는 세대가 있는 식별로 바꾼다. 살아 있는 자원 수와 동작당 생성량을 각각 제한한다. 오래된 핸들·중복 dispose·생성 실패·외부 참조가 남은 종료 owner도 검증한다. 타입 선언은 block 옵션의 정적 값·accessor·callback, 컴포넌트 호출의 props와 자식 선언 목록, cell의 Cell/Accessor<Cell> 입력을 구분한다.

| 단계                 | 범위                                                                                       | 통과 기준                                                                                                                                    |
| -------------------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 0. API·후보 실험     | component 정의·선언 호출과 block/options/children·mount의 타입, Luau/Rust 후보·재사용 코어 | 선언 호출 시 본문 미실행 검증, 예제 컴파일, 허용 내장·라이선스·Native/Wasm 실행 가능성 및 원시 비용 기록                                     |
| 1. 소유 범위         | 앱·컴포넌트·노드·배치·계산 owner와 자동 정리                                               | 오류·조기 해제·종료에서 구독·보관 참조 정리. 오래된 핸들 무효화                                                                              |
| 2. 반응성            | signal·memo·effect·자동 batch·untrack                                                      | 동적 분기·diamond·중첩 batch·순환·같은 값 쓰기·재진입 테스트                                                                                 |
| 3. 트리 mount        | component·block 선언, 단일·다중 자식 노드, 재귀 실체화, Rust 이벤트 등록·color·cell 바인딩 | 루트 호출 한 번으로 전체 배치. 같은 ChildBox 두 개의 상태 독립. 본문은 범위당 한 번, 버린 선언은 인스턴스·계산 할당 없음                     |
| 3a. 반응형 격자 이동 | cell accessor와 후보 점유의 원자적 갱신, 부모·자식 전파                                    | 본문 실행 횟수·핸들·엔티티·구독 수 유지. 같은 좌표·부분 겹침·자리 교환·외부 충돌·범위 오류·미배치 후 재배치 검증                             |
| 4. 수명·조건부       | on_mount·on_cleanup·노드 on_spawn, placed와 when                                           | placed 토글은 상태 유지, when 재생성은 초기 상태. 구독 중복·점유 누적 없음                                                                   |
| 5. dev 검증          | 루트 컴포넌트로 기존 예제를 구성                                                           | 명시적 create_block/spawn 없이 초기·자식 배치. 색상 반응·cell 변경·점유 이동·충돌 시 기존 배치 유지·상태 보존·조건부 제거를 실제 웹에서 확인 |

동적 목록은 키별 범위를 최소 구현했다. 단순 순서 변경은 기존 인스턴스와 상태를 유지하며, 같은 키의 새 데이터는 item getter에 반영한다. JSX, 범용 props proxy, occupied_cells 모양의 반응형 변경, 소유권 이전과 씬 언로드는 초기 범위에 포함하지 않는다. cell 반응성에 따른 기존 점유 모양의 이동은 초기 범위에 포함한다.

메모리·성능 비교는 기존 명령형 코드와 같은 표시 결과·상태 전이·입력 횟수로 수행한다. 선언 생성 횟수와 컴포넌트 본문 실행 횟수, 계산·간선·owner·구독 수, Rust 호출·명령 수, Luau 메모리와 Bevy 메시·재질을 따로 기록한다. 준비 + 첫 N회 + 반복 + 트리 해제의 전체 비용과 [GC·비용 이동 기준](../benchmarks/README.md#측정-구간과-비용-이동)을 적용한다. 반응성이라는 이유만으로 더 빠르다고 가정하지 않는다. 이동 측정은 정지·단일 이동·같은 batch의 반복 쓰기·여러 칸의 자기 점유 겹침·깊은 하위 트리·여러 블록 동시 이동·거부된 이동을 나누고, 좌표 계산과 점유 인덱스 검증 비용도 함께 기록한다.

## 참고한 모델과 현재 상태

[Solid createEffect](https://docs.solidjs.com/reference/basic-reactivity/create-effect)의 의존 추적, [onCleanup](https://docs.solidjs.com/reference/lifecycle/on-cleanup)과 [createRoot](https://docs.solidjs.com/reference/reactive-utilities/create-root)의 소유 범위 정리를 참고한다. DOM 마운트 시점과 Tilekit의 논리적 배치 시점은 같지 않다. [runWithOwner](https://docs.solidjs.com/reference/reactive-utilities/run-with-owner)처럼 owner 복원과 의존 추적도 구분한다.

Luau 쪽의 [Fusion scope](https://elttob.uk/Fusion/0.3/tutorials/fundamentals/scopes/)와 [Vide](https://github.com/centau/vide)는 비교 후보이며 아직 의존성으로 채택하지 않았다. 샌드박스 호환·라이선스·성능은 후보 실험에서 확인한다.

최소 구현에서는 루트·자식 본문 1회 실행, cell 이동의 원자적 점유 검사, 선언 배열의 순서 변경·추가·제거, Rust 직접 이벤트 등록과 컴포넌트 범위 정리를 제공한다. 일반 memo/effect·when·placed·on_spawn도 최소 구현했으며 분석기용 타입 선언은 아직 구현하지 않았다. dev 소스의 Luau 타입 표기 컴파일·실행과 정적 분석기 검증을 구분한다. 현재 방식이 다른 구현 후보보다 빠르다는 성능 판정도 하지 않았다.
