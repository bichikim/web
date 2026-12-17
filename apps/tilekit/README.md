# Tilekit

모델·조명·카메라의 반응성 props는 [실행 가능한 API와 dev 예제](docs/render-props.md)를 따른다. 컴포넌트 본문을 다시 실행하지 않고 속성을 갱신한다.

도형 레시피를 기존 모델 API에서 읽을 수 있는 GLB로 만드는 방법은 [복셀 모델 제작](docs/voxel-models.md)을 참고한다.

Rust + Bevy + Luau + mlua의 최소 웹 프로토타입이다. 정의 객체로 3D 블록을 격자에 배치하고, 블록별 클릭으로 색상을 바꾸거나 새 블록을 생성한다.

내부 실행 코드와 테스트의 책임별 위치는 [실행 모듈 구조](src/README.md)에 정리했다.

## 실행 흐름

```text
웹페이지가 선택한 assets/*.luau 진입 파일과 게임 모듈을 Wasm 엔진에 전달
→ Luau 파일이 반환한 진입 함수를 Rust가 한 번 실행
→ create_box_model로 외형 생성 → BlockDefinition 타입의 일반 객체 작성
→ create_block(definition)으로 인스턴스 생성 → block에 로직 연결
→ scene.spawn(block, options)으로 대상 씬과 격자 좌표 지정
→ Rust가 명령을 검증하고 Bevy 월드에 해당 인스턴스의 엔티티·외형 추가

블록 클릭
→ Bevy의 메시 클릭 이벤트
→ Rust가 해당 블록에 등록된 Luau 핸들러 호출
→ Luau 콜백이 block.set_color(색상), engine.create_block과 scene.spawn 호출
→ Rust가 프레임의 최종 대상·색상·점유 셀을 검증하고 성공한 명령을 함께 반영
```

게임 Luau 소스는 Wasm에 포함하지 않는다. 엔진 내부 전달 루틴은 Rust와 함께 빌드하는 Luau 파일이다. 게임 규칙은 `assets/block.luau`, Rust 연결은 `src/script.rs`, 정의·배치 검증은 `src/script/blocks.rs`, 장면과 입력은 `src/scene.rs`, 웹 진입점은 `web/`에 있다.

[버드나루](http://127.0.0.1:3411/) 첫 화면에서 **새 게임**, **이어하기**, **예제**를 선택할 수 있다. 게임을 시작하면 플레이 화면이 창을 채운다. 현재 실행하는 소스는 버드나루의 **설정 → Luau 코드**나 예제 화면의 **Luau 코드**에서 읽기 전용으로 볼 수 있다.

### Luau 모듈

웹 예제의 진입 파일이 `assets/town.luau`이면 모듈은 `assets/town/`에 둔다. 진입 파일에서 `require("./town/map")`을, 같은 디렉터리의 모듈에서는 `require("./shared")`를 쓴다. 예제가 함께 쓰는 모듈은 `assets/common/`에 두고 진입 파일에서 `require("./common/모듈이름")`으로 읽는다. 경로는 호출하는 파일 기준이며 `.luau` 확장자는 생략할 수 있다. 모듈은 값을 반환하고, 같은 VM에서 다시 읽으면 그 값이 재사용된다.

파일당 64 KiB, 프로젝트당 모듈 64개까지 호스트에 전달할 수 있다. `require`는 현재 프로젝트에 포함된 소스만 읽고 순환 의존성은 오류로 표시한다. 웹과 네이티브에서 `start_project`에 진입 파일과 모듈 목록을 전달할 수 있다. [모듈 로더](src/script/modules.rs)

dev는 모듈 파일의 추가·수정·삭제를 감지한다. 변경된 프로젝트를 준비한 뒤 페이지를 유지한 채 새 VM으로 교체하고 게임의 진입 함수를 다시 실행한다. 로드에 실패하면 현재 게임을 계속 실행하고 오류를 표시한다.

dev 페이지의 `start_preview(source, showGeometry?)`에서 격자·점유 셀·기준점과 모델 오프셋을 볼 수 있다. `showGeometry`의 기본값은 `true`다. 버드나루에서는 표시를 끈 채 시작하고, 점유 셀과 오프셋 메시를 처음 켤 때 생성한다. 노란 선은 점유 셀, 청록 십자는 블록 기준점과 모델 원점, 두 점을 잇는 선은 오프셋이다. 이 표시는 클릭 대상에서 제외된다. 일반 `start(source)`에는 개발 표시를 추가하지 않는다.

## 같은 프레임 입력 확인

개발 페이지의 **프레임 배치** 예제(`?example=frames`)에서 **같은 프레임에 두 번 클릭**을 누른다. [실행 소스](assets/frames.luau)는 클릭마다 signal을 누적하고 하나의 memo를 색상과 effect에서 함께 읽는다. 버튼은 JS에서 게임 로직을 실행하지 않고, Rust 미리보기 요청을 통해 실제 Bevy 클릭 observer에 입력 라벨 1·2를 같은 PreUpdate에 전달한다.

`순서 1 → 2 · 입력 2 · 누적 입력 2 · flush 1 · memo +1 · effect +1`을 확인할 수 있다. 다시 누르면 누적 입력은 4, flush는 2로 바뀌고 memo·effect 증가량은 각각 +1이다. 초기 memo·effect 실행은 기존 누적 카운터에 포함되며 +값은 해당 프레임의 증가량이다. 별도 프레임 계측은 start_preview에서만 켜며 일반 start의 실행에는 기록·문자열 생성을 추가하지 않는다. 입력 순서 기록은 프레임 앞 16개로 제한한다.

겹친 미리보기 요청은 다음 프레임의 한 쌍으로 합치고, 버튼은 반영 결과가 DOM에 도착할 때까지 비활성화한다. 종료 요청은 아직 전달하지 않은 한 쌍을 취소한다. 이 버튼은 개발 도구이며 Luau 게임 API를 추가하지 않는다.

## 검증

Rust 검사는 `cargo test --manifest-path apps/tilekit/Cargo.toml --lib --locked --offline`, 브라우저 회귀 검사는 웹 빌드 후 `pnpm exec playwright test --config apps/tilekit/playwright.config.ts`로 실행한다. E2E는 3412 포트의 자체 서버를 사용하고 기존 서버를 재사용하지 않는다. TypeScript 검사 명령은 `pnpm exec tsc -p apps/tilekit/browser/tsconfig.json`이다. [전체 엔진 검토 기록](docs/review/README.md)에 수정 전후 결과와 검증 범위를 남겼다.

## 블록과 이벤트 API

현재는 `engine.component`·`engine.block_component`·`engine.for_each`·`engine.block`·`engine.mount`·`engine.create_signal`로 선언형 트리를 실행할 수 있다. 컴포넌트 호출은 선언만 반환하고, mount 때 본문을 인스턴스당 한 번 실행한다. cell·color와 자식 배열을 signal에 연결할 수 있다. 전체 설계와 남은 단계는 [컴포넌트 트리 설계](docs/reactive-blocks.md)를 따른다.

### 선언형 컴포넌트

```luau
local Box = engine.block_component(model, {
    occupied_cells = {{x = 0, y = 0, z = 0}},
    model_offset = {x = 0.5, y = 0.5, z = 0.5},
})
local cell, set_cell = engine.create_signal({x = 0, y = 0, z = 0})
local unmount = engine.mount(Box({
    cell = cell,
    on_click = function() set_cell({x = 1, y = 0, z = 0}) end,
}))
```

model은 진입 함수에서 생성한 모델 참조다. cell 참조를 그대로 전달하면 위치·점유 바인딩을 만들며 `cell()`을 읽어 전달하면 정적인 스냅샷이 된다. setter의 값·updater 결과는 복사·동결한다.

### 컴포넌트 props

컴포넌트는 읽기 전용 `props`를 받는다. `Child({cell = engine.prop(cell), on_click = handle_click})`에서 `props.cell`은 현재 좌표를 읽으며, `props.on_click`은 호출할 함수다. `engine.prop(getter)`는 처음 읽을 때 계산하고 getter가 읽은 의존성이 바뀌면 다시 계산한다. 정적 데이터와 getter 결과의 테이블은 복사·동결한다.

`Child(props)`로 그대로 전달하거나 `Child(engine.merge_props(props, {color = fixed_color}))`로 펼쳐 전달하면 getter 연결이 유지된다. 같은 키는 오른쪽 값이 우선하고, getter 결과가 `nil`이면 앞선 값을 사용한다. `local cell = props.cell`처럼 본문에서 읽은 값을 보관하면 그 시점의 값이 남는다. 새 값을 계속 사용하려면 엔진 옵션으로 props를 그대로 넘기거나 `engine.prop(function() return props.cell end)`과 같이 읽는 동작을 전달한다. 기존 accessor를 일반 함수 값으로 받은 경우에는 호출해서 읽는다.

`engine.block_component(model, defaults?)`는 블록 기본값을 묶은 컴포넌트 팩토리다. 기본값은 팩토리 생성 시, 호출 속성은 `Box(props)` 호출 시 복사한다. 호출 속성이 기본값을 덮어쓰며 중첩 객체·배열은 필드 전체를 교체한다. `nil` 필드는 생략으로 취급하므로 기본값을 유지한다. `children`은 옵션에서 분리해 자식 트리로 전달하며 선언·배열·배열 signal을 받는다. 기본 `on_click`을 덮어쓰면 호출 핸들러만 등록한다. 병합 결과는 mount 때 기존 블록 검증을 거친다. 자체 상태나 생명주기가 필요한 컴포넌트는 `engine.component` 안에서 이 팩토리를 조합할 수 있다.

dev 목록 예제의 `Control`은 `engine.component`로 정의하고 `engine.Block`으로 블록을 선언한다. 초기 실행 횟수는 Root, Control, ChildBox 두 개를 합쳐 4회다. [dev 목록 예제](assets/block.luau#L18)

자식은 선언 하나, 중첩된 연속 배열 또는 **선언 배열을 반환하는 signal·memo의 getter**를 받는다. 같은 선언 참조를 `{A, B}`에서 `{B, A}`로 바꾸면 기존 상태·핸들·구독·Bevy 엔티티를 유지하고 실제 자식 순서만 바꾼다. 선언의 정체성을 배열 인덱스로 대체하지 않는다. 같은 선언을 중복 배치하거나 배열에 빈 칸을 두면 오류다. 새 `Box(props)` 호출은 새 선언이므로 교체 시 새 상태를 만든다. 순서 변경만으로 격자 위치를 바꾸지는 않는다. 위치는 각 cell 값이 결정한다.

`engine.for_each(items, key, render)`는 데이터 배열에서 키별 선언 범위를 만드는 목록 노드다. 호출할 때는 선언만 만들고 mount 때 항목을 실행한다. items는 배열 또는 순수 accessor이며, key는 각 항목의 스냅샷을 받는 순수 함수다. render는 키가 새로 생길 때 한 번 호출하며 읽기 전용 `item()`·1부터 시작하는 `index()` getter를 받는다.

```luau
local children = engine.for_each(items,
    function(item) return item.id end,
    function(item, index)
        return ItemBox({item = item, index = index})
    end)
```

같은 키의 데이터 변경은 getter 값만 교체하고 render·컴포넌트 본문·on_mount·on_click 등록을 반복하지 않는다. 속성은 `cell = function() return props.item().cell end`처럼 getter를 바인딩해야 갱신된다. 본문에서 한 번 읽은 값은 초기 스냅샷이다. 순서 변경은 기존 범위와 상태를 유지하며 index와 실제 자식 순서를 바꾼다. 위치를 순서에 맞추려면 cell 바인딩에서 index를 읽는다. 전체 배열을 복사하면 그대로인 항목도 새 스냅샷 참조를 받을 수 있으며, 값 단위의 갱신 억제는 memo로 표현한다.

키는 비어 있지 않은 최대 128바이트 문자열 또는 ±9,007,199,254,740,991 이내의 정수다. 키의 타입도 정체성에 포함하고, 같은 목록 안의 중복 키·빈 배열 칸을 거부한다. 서로 다른 목록에서는 같은 키를 사용할 수 있다. 모든 키를 먼저 검증한 뒤 키 맵으로 대조하고, 제거는 생성 역순으로 정리한다. 제거가 반영된 키를 나중에 다시 추가하면 새 범위·인스턴스·초기 상태를 만든다. 제거된 item·index getter는 사용을 거부한다. 키는 데이터의 정체성이며 엔진 객체를 문자열로 조회하는 API가 아니다.

`on_click`은 mount 때 Rust 공통 등록 로직으로 직접 등록한다. 클릭은 발생 순서대로 즉시 실행하며 signal getter는 앞선 클릭의 쓰기를 읽는다. 변경이 있는 프레임은 SpawnScene에서 한 번 flush하고, dirty 바인딩·memo·effect를 최종 상태로 안정화한 뒤 Bevy 모델 인스턴스 생성과 Transform 전파 전에 월드에 반영한다. 입력이 없는 프레임에는 반응성 그래프를 순회하지 않는다. 이동은 전체 최종 후보 점유를 검증한 뒤 같은 엔티티의 Transform을 변경한다. 자리 교환·자기 점유와의 부분 겹침도 최종 배치 기준으로 검사한다.

#### 블록 충돌

`occupied_size = {x = 16, y = 1, z = 16}`로 기준 칸부터 시작하는 직육면체를 지정할 수 있다. 각 값은 양의 정수이며 곱은 256 이하다. `occupied_cells`와 `occupied_size` 중 하나를 사용한다. [버드나루의 지형 청크](assets/town.luau)에서 바닥 모델과 점유 영역을 함께 선언한다.

`Block({collidable = value, ...})`의 `value`는 boolean 또는 accessor이고 기본값은 `true`다. `false`인 블록은 배치와 점유 칸 조회, 클릭과 상호작용을 유지하면서 이동을 막거나 발판으로 작동하지 않는다. 예를 들어 `local closed, set_closed = engine.create_signal(true)`로 문 상태를 만든 뒤 `collidable = closed`를 전달하면 `set_closed(false)`로 문을 열 수 있다.

이미 배치된 블록의 충돌을 다시 켜면, 겹친 블록을 가장 가까운 수평 빈 자리로 민다. 한 번에 최대 16칸까지 탐색하며 다른 충돌 블록을 가로지르거나 발판이 있던 블록을 발판 밖으로 밀지 않는다. 밀어낼 자리가 없으면 전환을 거부하고 위치를 유지한다. 선언형 `on_blocked`에서 `set_closed(false)`로 열린 상태를 유지할 수 있다. 저수준 블록은 `block.set_collidable(value)`로 변경하고 실패 시 `false`를 받는다. `block.collidable`은 현재 반영된 값이다.

밀린 블록에는 `on_push(event)`가 전달된다. `event.target`은 밀린 블록이고 `event.delta`는 변위다. `GridBody`와 `PhysicsBlock`은 연결된 제어기의 위치를 함께 갱신한다. 일반 `Block`은 밀린 위치를 유지하다가 `cell`의 값이 바뀌면 새 좌표를 사용한다.

`engine.Block`의 `on_blocked(event)`는 배치된 블록의 이동 후보가 다른 블록의 점유와 겹치면 동기적으로 호출된다. 이벤트는 이동한 블록에서 부모 블록으로 올라간다. `event.target`은 이동한 블록, `event.current_target`은 콜백을 받은 블록, `event.blocker`는 겹친 블록이다. `from_cell`과 `to_cell`은 이동 기준점의 이전·후보 월드 셀이고, `hit_cell`은 실제로 겹친 월드 셀이다. 이벤트와 셀은 읽기 전용이며 `event.stop_propagation()`은 현재 콜백에서 상위 전달을 멈춘다.

`event.phase`는 `"before_commit"`이다. signal에는 새 값이 들어 있지만 점유와 화면은 직전 배치를 유지한다. 부모는 이벤트에서 자신이 소유한 signal을 동기적으로 되돌리거나 다른 위치를 지정할 수 있다. 엔진은 바뀐 바인딩을 다시 계산하고 점유 검사를 반복한다. 배치가 유효해진 뒤 effect를 실행하고 최종 결과만 Bevy에 반영한다. 두 블록이 같은 칸으로 이동하면 두 이동 블록에 각각 이벤트를 전달한다.

후보 배치를 검사하는 동안 `when`과 자식 목록에서 빠진 범위를 보관한다. 복구 후 같은 선언이나 목록 키가 돌아오면 상태와 구독을 유지한다. 유효한 배치가 결정되면 그 배치에서 빠진 범위를 한 번 정리한 뒤 새 범위의 mount·spawn 훅을 실행한다. 후보를 만들기 위해 본문을 실행한 범위가 최종 배치에서 빠지면 본문에서 등록한 자원만 정리한다. 충돌과 무관한 추가·제거도 같은 프레임에 반영된다.

처리할 핸들러가 없거나 콜백 뒤에도 같은 충돌이 남으면 오류를 보고하고 스크립트를 중단한다. 복구는 기존 64회 갱신 한도와 Luau 실행 예산을 공유하며, 첫 충돌부터 50ms의 경과 시간 한도를 적용한다. 실패한 프레임에서는 마지막으로 표시한 배치를 유지한다. 초기 배치 충돌은 스크립트 오류로 처리한다.

[격자 충돌 예제](assets/collision.luau)에서 주황 블록을 눌러 색을 바꾼 뒤 한 칸 이동을 두 번 누르면, 벽에 막힌 틱에 목록의 한 항목이 교체된다. 목록 키와 함께 유지 블록의 클릭 수, 해당 블록과 전체 목록의 mount·cleanup 횟수가 표시된다. dev 진입 함수는 종료 함수 다음에 선택적으로 상태 문자열을 읽는 함수를 반환할 수 있다. 화면은 성공한 틱의 상태를 표시한다.

`engine.on_mount`는 컴포넌트 또는 목록 항목 render의 초기 본문 실행 중에 등록한다. 이벤트·배치 훅에서 뒤늦게 등록하면 실행되지 않는 콜백을 보관하지 않고 오류를 반환한다. `engine.on_cleanup`은 현재 소유 범위에 등록한다. 자식 제거·루트 unmount에서 구독·signal·바인딩·인스턴스를 정리하고 ID는 재사용하지 않는다. unmount는 여러 번 호출해도 된다. 앱 종료도 남은 범위를 정리한다. 선언형 블록을 직접 spawn/despawn하거나 바인딩된 색상을 set_color로 변경하는 혼용은 거부한다. 저수준 블록을 선언형 부모에 붙이는 혼용도 거부한다.

`engine.create_effect(run)`은 등록 시 실행을 예약하고, 초기 진입 또는 실행 프레임 끝에서 속성·트리·mount·배치 훅을 안정화한 뒤 처음 실행한다. 실행 중 읽은 signal이 바뀌면 해당 effect만 다시 실행한다. 실행마다 의존성을 새로 추적하며 같은 프레임의 여러 클릭에서 발생한 변경도 한 번으로 모은다. 반환한 dispose는 여러 번 호출해도 된다. effect 안의 `engine.on_cleanup`은 재실행 직전과 최종 제거 때 실행하고, 컴포넌트 본문에서 등록한 cleanup은 컴포넌트 제거 때 실행한다. 중첩 effect는 이전 실행 범위와 함께 정리하며, 같은 동작에서 제거한 자식의 대기 effect는 실행하지 않는다. cleanup 오류가 있어도 나머지 정리는 수행한다. effect 반환값을 cleanup으로 해석하지 않는다. 현재 effect와 그 cleanup은 동기로 실행하며, signal 쓰기·블록 생성·이동 등 엔진 변경을 허용하지 않는다.

`engine.untrack(fn)`은 의존성 추적만 끄고 소유 범위와 변경 제한은 유지한다. 안에서 등록한 cleanup도 현재 범위에 속한다. 정상 반환·오류 모두에서 이전 추적 상태를 복원한다. `engine.batch(fn)`은 중첩할 수 있고 엔진의 기존 동작 단위에 합류하므로 내부에서 effect를 즉시 실행하지 않는다. getter는 변경한 값을 즉시 읽으며 바인딩·effect는 프레임 끝에 반영한다. 두 함수 모두 nil을 포함한 여러 반환값을 보존한다.

`engine.create_memo(compute)`는 순수 파생값의 읽기 전용 getter를 반환한다. 생성 때 한 번 계산하고, 입력 변경 후에는 getter나 구독자가 필요할 때 갱신한다. 같은 입력 상태에서 여러 번 읽으면 캐시를 공유한다. 의존성별 결과 버전을 확인하므로 하위 memo·바인딩·effect는 실제 입력 결과가 바뀔 때만 실행한다. 같은 결과면 effect cleanup도 실행하지 않는다. batch 안에서 직접 읽어도 최신 값을 반환하며, 연결된 memo의 중간값이 effect에 노출되지 않는다. 계산은 동기이며 상태 쓰기·엔진 변경·수명 훅 등록을 금지한다. 소유 범위가 끝나면 의존성·캐시·계산 함수를 해제하고 getter의 후속 사용을 거부한다.

실행 중 memo의 자동 재계산은 프레임 최종 상태를 따른다. 핸들러가 memo getter를 직접 읽으면 그 시점의 최신값을 즉시 계산하며, effect는 실행하지 않는다. 초기 memo 생성도 즉시 계산한다. 같은 프레임의 when·placed 변경이 원래 값으로 돌아오면 중간 제거·재생성과 배치 훅 반복을 생략한다. 프레임 중 클릭의 hit·좌표 쿼리는 실제 입력을 받은 시점의 장면을 사용하고 콜백이 끝나면 만료한다. 선언형 트리·점유 변경은 최종 flush까지 미반영 상태이므로 해당 프레임의 뒤쪽 클릭도 기존 배치의 대상을 사용할 수 있다.

memo 결과는 signal과 같은 값 검증·복사·동결을 거친다. 같음은 계산 함수가 반환한 값의 Luau 동등성으로 판단한다. 숫자·문자열 등은 값으로, 테이블은 참조로 비교하며 깊은 비교는 하지 않는다. 같은 테이블 참조를 다시 반환하면 기존 스냅샷을 유지하고, 필드가 같아도 새 테이블을 반환하면 변경으로 취급한다. 일반 객체의 필드 수정은 반응성 변경이 아니므로 변경할 데이터는 signal과 새 레코드로 표현한다.

`engine.when(condition, children)`은 boolean 또는 순수 accessor로 하위 선언·배열을 조건부로 실행한다. false일 때 하위 컴포넌트 본문·signal·인스턴스를 만들지 않는다. true가 되면 해당 범위를 새로 만들고, false가 되면 cleanup·구독 해제·인스턴스 제거를 수행한다. 다시 true가 되면 같은 선언에서 새 ID와 초기 상태로 시작한다. 조건이 계속 true인 갱신과 한 batch에서 false→true로 끝나는 변경은 기존 범위를 유지한다. 자식에는 `Child(props)`처럼 선언을 전달하며 조건부 실행을 위한 함수를 추가로 감싸지 않는다. 목록도 when 아래에 둘 수 있다.

블록 옵션 `placed`는 boolean 또는 accessor이며 기본값은 true다. false가 되면 해당 블록과 자손의 화면 배치·점유·클릭 입력을 해제하고 인스턴스와 컴포넌트 범위의 signal·memo·effect·선언형 on_click 구독을 유지한다. 컴포넌트와 그 effect의 cleanup이나 on_mount를 반복하지 않으며, on_spawn 배치 범위만 정리한다. 미배치 상태에서도 셀·부모 좌표·색상 바인딩을 갱신하며, 복귀 시 최종 트리의 점유 전체를 검증한다. 충돌 시 기존 배치·점유를 유지하고 스크립트를 중단한다. 재배치는 같은 블록 ID와 상태를 사용하며 Bevy 외형 엔티티를 재구성한다. 부모가 미배치면 자식도 미배치지만 자식 자신의 placed 값은 보존한다. 미배치 인스턴스도 생성 한도에 포함한다. [수명 비교 예제](assets/lifecycle.luau)에서 두 방식을 함께 확인할 수 있다.

블록 옵션 `on_spawn = function(block) ... end`는 초기 배치와 재배치마다 별도 배치 범위에서 실행한다. Rust가 최종 셀·점유를 검증해 논리적 배치를 반영한 뒤, 자식부터 부모 순서로 실행하며 초기 on_mount보다 앞선다. GPU 표시 완료 알림은 아니다. 훅 안에서 읽은 signal을 추적하지 않으며, 셀 이동·색상 변경·자식 순서 변경만으로 다시 실행하지 않는다. 초기 placed=false면 실행하지 않고, 부모 배치가 해제되면 자손의 배치 범위도 정리한다. 같은 동작에서 placed를 false→true로 바꿔 최종값이 같으면 재실행하지 않는다.

훅 안의 `engine.on_cleanup(fn)`과 반환한 정리 함수는 배치 해제·when 제거·unmount·앱 종료 때 한 번 실행한다. 배치 범위의 signal·memo·effect도 함께 정리한다. 컴포넌트 본문의 자원과 선언형 on_click 구독은 placed=false에서도 유지한다. 직접 `block.subscribe`한 구독은 `engine.on_cleanup(dispose)`로 배치 범위에 연결한다. [수명 비교 예제](assets/lifecycle.luau)는 클릭을 on_click으로 선언하고, 별도의 on_spawn 활성·실행·cleanup 카운터로 배치 수명을 보여준다. placed 토글은 on_spawn 범위만 정리·재생성하며 클릭 구독 수·클릭 상태·컴포넌트 effect는 유지한다. on_spawn cleanup 카운터는 정리한 배치 범위 수이며 개별 정리 함수 수가 아니다. 훅과 정리는 동기 실행하고, 정리 오류가 나도 다른 정리를 계속한다. 배치 검증 실패 시 훅을 실행하지 않으며 훅 자체의 오류는 스크립트를 중단하고 이미 등록한 해당 범위의 자원을 정리한다.

Luau 분석기용 API 타입 파일은 아직 포함하지 않는다. 자동 정리는 선언형 on_click·signal·memo·바인딩·effect·목록 항목·when 범위이며, 직접 호출한 저수준 subscribe는 기존 dispose 계약을 따른다. 실행·명령 예산은 같은 프레임의 모든 클릭과 최종 flush가 공유하며, 오류·종료 요청은 미반영 프레임 작업을 폐기한다. 기본 예산 외에 signal·활성 memo·바인딩·활성 effect·활성 목록·활성 목록 항목은 각각 128개, 살아 있는 선언 토큰은 256개, 배열·컴포넌트 깊이와 memo 갱신의 의존성 깊이는 각각 32, 안정화는 flush당 64회로 제한한다. 후보를 구성하는 동안 기존 범위와 새 범위를 최대 두 배까지 함께 보관하고 확정된 범위에 원래 한도를 적용한다. 항목의 두 내부 getter는 항목 수 한도로 관리하며 사용자 signal 수에 합산하지 않는다. memo의 의존성 순환도 진단한다.

### 플레이어 입력과 상호작용

`engine.on_input(function(event) ... end)`은 장치 변화가 있는 프레임에 호출된다. 키보드의 `key` 이벤트는 물리 키 `code`와 `pressed`를 전달한다. 패드의 `connected`·`disconnected`·`button`·`axis` 이벤트는 연결 단위 `id`를 전달한다. 버튼에는 `index`, `pressed`, `pressed_changed`, `value`가 있고 축에는 `index`, `value`가 있다. 번호는 0부터 시작하며 축 범위는 −1~1이다. 표준 패드의 왼쪽 스틱 Y는 위로 기울이면 음수다. `reset`은 창 포커스나 활성 Screen이 바뀔 때 반복 입력과 게임의 입력 추적 상태를 정리할 수 있게 한다.

`engine.input.key(code)`, `engine.input.button(id, index)`, `engine.input.axis(id, index)`로 최신 상태를 조회한다. `engine.input.gamepads()`는 `{id, mapping}` 목록을 반환한다. 웹에서 표준 매핑 없는 장치는 `mapping = "raw"`이며 브라우저의 축·버튼 번호를 전달한다. 네이티브는 Bevy/Gilrs가 인식한 장치와 컨트롤을 사용한다. 각 게임이 버튼과 축에 어떤 의미를 부여할지 결정한다. [장치 이벤트와 조회](src/input/devices.rs#L20)

게임은 `engine.input.queue_action(name)`으로 행동을 한 번, `engine.input.hold_action(name)`으로 지정한 행동을 큐가 빈 필드 프레임마다 전달할 수 있다. `hold_action(nil)`은 반복을 해제한다. `engine.on_action`이 행동을 받고, 활성 Screen은 `up`, `down`, `interact`, `cancel`로 선택과 닫기를 처리한다. 행동 큐는 프레임당 하나씩 처리하며 최대 16개를 대기시킨다. [버드나루와 예제에서 쓰는 조작 매핑](assets/common/controls.luau)

`scene.block_at(cell)`은 씬의 월드 격자 칸을 점유하는 블록 핸들을 반환한다. 겹친 블록이 있으면 충돌이 켜진 블록을 우선하고, 모두 꺼져 있으면 ID 순서로 첫 블록을 반환한다. 빈 칸의 결과는 `nil`이다. 반응성 배치가 아직 검증 중이면 직전에 반영된 점유를 읽는다.

`scene.blocks_in_box(min_cell, max_cell)`은 양 끝 월드 격자 칸을 포함해 범위와 점유가 겹치는 블록을 ID 순서로 반환한다. 블록 하나당 `{block, cell, position}` 한 건이 있고, `cell`은 배치 기준점이 속한 칸, `position`은 실제 월드 좌표다. 칸 사이에 있는 물리 블록도 점유 영역이 겹치면 포함한다. 결과는 현재 배치의 읽기 전용 스냅샷이며, 대상 선택은 게임의 Luau 코드에서 한다.

[마을 탐험 예제](assets/explore.luau)는 같은 층의 주변 3×3칸을 조회해 안내인을 고른다. 가까이에서 Enter 또는 상호작용 버튼으로 말을 걸고, Escape 또는 취소 버튼으로 닫는다. 이동은 목적지 점유와 지지면을 확인한 뒤 위치 시그널을 바꾸며, 모델과 카메라가 한 걸음 동안 보간된다.

`Block({on_interact = function(event) ... end, ...})`으로 물체의 동작을 선언하고 `engine.interact(target, data?)`로 Luau가 선택한 블록에 전달한다. 이벤트에는 블록 `target`, 배치된 `scene`, 월드 기준점 `cell`, 선택적으로 복사·동결된 `data`가 있다. 배치된 대상의 콜백을 실행하면 `true`를 반환한다. 대상이 `nil`이거나 배치 또는 핸들러가 없으면 `false`다. 대상의 방향·거리·씬 활성 여부는 게임이 결정한다.

[자판기 예제](assets/vending.luau)는 키보드에선 정면 칸을 조회하고, 클릭에선 누른 블록을 선택한다. `mover.interact()`는 정면 칸을 조회하는 기존 헬퍼로 제공한다.

### Screen

`engine.Screen({open?, title, text?, choices?, on_select?, on_cancel?, cancel_label?})`으로 대화·메뉴·전투에 공통 화면을 선언한다. 제목, 본문, 열림 여부, 선택지 배열과 닫기 버튼 이름은 값이나 반응성 참조를 받는다. `open`을 생략하면 마운트 시 열린다. `on_select(index)`는 선택지의 1부터 시작하는 번호를 받는다. `on_cancel`을 주면 Escape와 닫기 버튼으로 같은 콜백을 호출한다. 게임이 콜백에서 `open` 상태를 바꾸거나 화면을 언마운트해 닫는다.

가장 최근에 열린 화면이 위·아래 선택, 확인, 취소를 처리한다. 열람 중에는 필드의 `on_action`과 블록 클릭을 막고, 화면이 바뀔 때 대기 입력과 눌린 방향키를 비운다. 아래 화면으로 돌아가면 그 화면의 선택 위치가 유지된다. 3D 씬은 `scene.activate()`로 따로 바꿀 수 있다. [풀밭 전투](assets/maps.luau)와 [자판기 메뉴](assets/vending.luau)가 같은 화면을 쓰며, 웹 dev는 키보드 포커스와 터치를 지원하는 모달로 표시한다.

`Screen.on_open(event)`과 `on_close(event)`는 확정된 `open` 변경을 전달한다. 이벤트에는 `screen_id`가 있다. 처음부터 열려 마운트되면 `on_open`을 호출한다. 화면 제거에 따른 자원 정리는 컴포넌트의 `on_cleanup`에서 처리한다.

`engine.Dialogue({open?, speaker, pages, on_close})`는 `Screen` 위에서 한 번에 한 본문을 보여준다. `pages`에는 문자열 배열이나 배열을 읽는 반응성 참조를 넣는다. 마지막 문장을 확인하면 `on_close({completed = true})`, 중간에 닫으면 `on_close({completed = false})`를 받는다. 콜백에서 `open`을 닫으면 다시 열 때 첫 문장부터 시작한다.

[버드나루](http://127.0.0.1:3411/)에서는 마을과 들길을 걷고, 건물과 두 출구가 있는 동굴을 탐험할 수 있다. 문턱을 밟거나 정면에서 상호작용하면 건물에 들어간다. 갈대상회에서 등불을 구하고 바람 연구소에서 의뢰를 받을 수 있다. Esc나 수첩 버튼으로 가방과 진행 상태를 확인할 수 있다. 수첩의 **저장**을 누르면 현재 장소와 소지품, 진행 상태를 기록한다. 첫 화면에서 **이어하기**를 선택하면 그 기록을 불러온다. **새 게임**은 마을의 기본 위치에서 시작하며 이전 기록은 다음 저장까지 보관한다. [탐험 Luau](assets/town.luau)

버드나루 야외는 고정 시드와 세계 좌표를 바탕으로 청크마다 지형과 식생을 만든다. 개울을 가로지르는 길에는 양쪽 물가를 잇는 다리를 만들고, 건물 입구는 같은 구역의 길에 연결한다. 지형 메시와 이동에 필요한 점유 칸은 같은 물길·해안·고도 데이터를 읽는다. [버드나루 야외 생성 코드](assets/town.luau)

씬에서 선언형 블록과 렌더 노드의 합은 최대 256개이고 모델은 세션당 128개까지 만들 수 있다. 시작 단계에는 별도의 실행 예산을 적용한다. 수동 배치 명령과 활성 클릭 구독은 각각 기존 16개 한도를 사용한다.

### 조합형 UI

`Screen({children = {...}})`은 `engine.UI.Text`, `Button`, `Meter`, `Row`, `Column`, `List` 선언을 받는다. 행은 작은 화면에서 줄을 바꾸고, 목록은 항목별로 표시한다. `text`, `label`, `value`, `max`, `visible`, `disabled`와 `children`에는 값이나 값을 읽는 함수를 넣는다. `Button`은 `on_click`으로 동작을 연결한다. 키보드·패드는 활성 버튼을 순서대로 선택하고, 마우스·터치도 같은 동작을 실행한다. 동일한 선언의 값만 바뀌면 해당 DOM 요소를 재사용한다. [전투 체력바](assets/maps.luau) · [수첩 아이템 목록](assets/town/shop.luau)

### 반응형 HUD

`engine.HUD({anchor?, visible?, items})`를 컴포넌트 트리에 마운트하면 웹 게임 화면에 상태를 표시한다. `anchor`는 `top_left`(기본값), `top_right`, `bottom_left`, `bottom_right` 중 선택한다. `visible = false`는 표시를 숨긴다.

각 항목에 `label`을 지정하고 `text`로 값을, `icon`으로 문자 아이콘을, `value`와 `max`로 게이지를 표시할 수 있다. 각 필드와 `anchor`, `visible`, `items`는 값 또는 반응성 참조를 받는다. Lua 컴포넌트의 소유 범위가 해제되면 HUD도 함께 사라진다. [버드나루의 소지금·등불 HUD](assets/town.luau)

### 씬, 격자 이동과 영역

버드나루 **설정 → 그림자 표시**에서 그림자 맵 렌더링을 제어한다. 체크를 해제하면 저사양 환경에서 그림자 렌더링 비용을 줄일 수 있다. 이 설정은 현재 플레이 세션에 적용한다.

`engine.SceneEvents({on_enter?, on_exit?})`를 감시할 씬에 마운트한다. 씬 활성화가 확정되면 기존 씬의 `on_exit` 뒤에 다음 씬의 `on_enter`가 호출된다. 활성 씬에 새로 마운트해도 `on_enter`가 호출된다. 이벤트에는 `scene`, `from_scene`, `to_scene`이 있으며 초기 진입의 `from_scene`은 `nil`이다. 같은 프레임에 원래 씬으로 돌아온 전환은 합쳐진다.

`engine.create_grid_mover({scene, cell, step_seconds?, heading?, can_enter?, ...})`는 한 칸씩 이동하는 제어기를 만든다. `mover.move(action)`은 씬의 `can_stand(cell)`로 목적지와 지지면을 검사한다. `can_enter(scene, cell)`을 추가하면 씬 검사에 게임별 조건을 더할 수 있다. 모델과 카메라는 `mover.pose()`로 같은 보간 위치를 읽고, `mover.cell()`은 격자 배치에 사용한다. `mover.moving()`은 보간 중인지 반환한다. `GridBody`와 `FollowCamera`는 해당 씬에 마운트한다.

격자 좌표는 축마다 ±1,000,000까지 지원한다. 정면이 이 범위를 벗어나면 `mover.facing_cell()`은 `nil`을 반환하고, 이동은 `space` 사유로 막힌다. 이때 `on_move_blocked`의 `to_cell`과 `blocker`는 `nil`이다.

이동 제어기에 `on_move_start`, `on_move_end`, `on_move_blocked`, `on_transfer`를 지정할 수 있다. 시작은 배치가 검증된 뒤, 완료는 보간이 끝날 때 호출된다. 실패의 `reason`은 공간 제약 `space`, 게임 규칙 `rule`, 같은 프레임의 점유 충돌 `layout` 중 하나이며 대상이 있으면 `blocker`를 받는다. `mover.transfer(scene, cell)`은 검증된 목적지로 즉시 옮기고 `on_transfer`를 전달한다. 이벤트는 `mover`, `from_scene`, `to_scene`, `from_cell`, `to_cell`, `cause`를 제공하며 일반 이동에는 `direction`도 있다.

`mover = engine.prop(active_mover)`를 전달하면 몸체와 카메라는 기존 인스턴스에서 새 mover를 읽는다. 몸체의 새 점유 칸은 기존 충돌 검사를 거친다. 교체가 막히면 `on_blocked`에서 선택 상태를 복구할 수 있으며 새 mover가 진행 중인 걸음은 교체 실패로 취소되지 않는다. [mover 교체 예제](assets/mover.luau)

`Camera`와 `FollowCamera`의 `fov`는 세로 시야각이다. `max_horizontal_fov`를 도 단위로 지정하면 가로로 넓은 창에서 세로 시야각을 줄여 가로 시야를 제한한다. 버드나루는 창이 넓어져도 카메라가 현재 준비된 지형 안을 바라보도록 이 값을 사용한다. [버드나루 카메라](assets/town.luau)

`CellZone({cells, on_enter?, on_exit?, on_arrive?})`는 같은 씬에 마운트한 셀 목록을 사용한다. 이동이나 전환이 완료되면 이탈·진입·도착 순서로 전달한다. 영역 안에서 다른 칸으로 이동하면 도착만 호출한다. `cause`는 보간 이동이면 `move`, 즉시 전환이면 `transfer`다. 초기 배치와 취소된 이동은 영역 이벤트를 발생시키지 않는다. 영역 콜백에서 다시 이동하면 이전 도착의 남은 영역 콜백을 중단한다. `step`, `walking`, `on_step`, `StepZone`은 기존 Luau 예제와의 호환용이다.

[풀밭 조우 예제](assets/maps.luau)는 `on_arrive`에서 `move`인 도착을 골라 조우를 판정한다. 조우하면 전투 씬을 열고, 전투를 마치면 들판의 같은 칸으로 복귀한다. 문은 `on_enter`에서 목적지로 전환한다. 플레이어 외형은 Polyfork의 Ox GLB를 사용한다. [모델 출처](assets/models/polyfork/README.md)

`engine.ChunkGrid({cell, size?, margin?, origin?, build})`는 `cell`을 기준으로 필요한 수평 청크를 마운트한다. `cell`에는 격자 좌표나 반응성 참조를 전달한다. `build(chunk)`가 받는 `column`, `row`는 음수도 가능한 청크 인덱스이고, `x`, `z`, `size`는 배치할 격자의 시작점과 한 변의 길이다. 기본 크기는 16칸이다. `margin` 안의 청크는 같은 프레임에 배치하며, 한 번에 최대 3×3개가 활성화된다. `margin`은 플레이어 이동에 필요한 지지면과 카메라가 보여 주는 범위를 덮도록 설정한다.

`margin` 바깥 최대 두 칸의 청크는 최근 프레임의 스크립트 실행량과 현재 프레임의 사용량에 따라 나눠 배치한다. 이동 방향의 청크를 먼저 처리하며, 위치가 바뀌면 대기 중인 작업도 새 위치에서 다시 고른다. 정지 상태에서도 대기 작업은 진행된다. 청크가 유지되는 동안 컴포넌트 상태가 이어진다. 정리된 청크를 다시 방문할 때 유지할 게임 상태는 청크 좌표를 키로 게임에서 저장한다. [버드나루 청크 예제](assets/town.luau)

`engine.create_terrain_model({origin, size, depth?, sample})`은 해안·언덕 같은 격자 지형을 모델 하나로 생성한다. `size`는 가로 칸 수(1~16)이며, `depth`는 세로 칸 수로 생략하면 `size`와 같다. `sample(x, z)`는 월드 격자 좌표를 받아 `origin.y`부터의 높이(0~64)와 `{color, side_color?, edge_color?}` 표면을 반환한다. 빈 칸은 `nil`을 반환한다. 한 번 생성하는 동안 같은 표면 객체는 첫 사용 시점의 색을 사용한다.

길 칸은 `sample`의 세 번째 반환값으로 `{color, width?}`를 준다. 폭의 기본값은 `0.8`칸이다. 높이와 폭이 같은 길끼리 상하좌우에서 연결해 끝부분, 직선, 모서리, 갈림길을 만들고, 지형과 길을 같은 메시에서 그린다. 청크 경계의 길은 바깥 이웃 샘플까지 읽어 연결한다. [버드나루 길 정의](assets/town.luau)

청크와 맞닿은 바깥 한 칸도 조회한다. 이웃이 낮으면 높이 차이만큼 옆면을 만든다. `edge_color`를 지정하면 빈 칸, 낮은 칸, 같은 높이에서 윗면 색이 다른 칸 쪽에 가장자리를 그린다. 같은 높이와 색으로 이어지는 윗면은 줄 단위로 합친다. 반환 모델은 `Block`이나 `Mesh`에 연결하며, 격자 점유와 이동 규칙은 블록에서 정한다. [해안·언덕 예제](assets/terrain.luau)

### 격자 물리

`engine.create_grid_physics({cell, gravity?, friction?})`로 제어기를 만들고 `PhysicsBlock({body, occupied_cells, ...})`에 연결한다. `PhysicsBlock`은 `Block`의 외형과 이벤트 props를 받는다. 충돌 영역은 연결한 블록의 실제 점유 셀이다. `gravity`와 `friction`의 기본값은 각각 `9.8`과 `0`이며 단위는 칸/초²이다.

`body.start()`는 낙하를 시작한다. `body.start({x = 4.5})`나 `body.start({z = -4.5})`는 수평 시작 속도도 지정한다. 중력이 있는 물체는 수직으로 떨어진 뒤 수평으로 움직인다. 바닥에 닿아 있을 때만 마찰이 작용한다. 속도가 0이 된 실수 좌표에 멈추고, 이동 구간에 장애물이 있으면 점유 모양이 처음 닿는 위치에서 멈춘다. 이동은 현재 배치된 장애물 기준으로 검사하며 같은 프레임의 변경은 확정 전에 겹침을 다시 검사한다.

`body.pose()`는 실제 배치 좌표와 속도, `body.cell()`은 그 기준점이 들어 있는 격자 칸을 반환한다. 외형과 충돌 영역은 같은 배치 좌표를 따른다. `scene.block_at`은 격자에 정렬된 블록을 조회하며, 발판과 충돌 검사는 실수 좌표에 있는 블록도 반영한다. `body.phase()`는 `ready`, `falling`, `sliding`, `blocked`, `rest` 중 하나를 반환한다. `body.offset(value)`는 외형의 로컬 오프셋 accessor를 만든다. `body.reset()`은 움직임이 멈췄고 초기 위치가 비어 있을 때 초기 위치로 되돌린다. [바위 예제](assets/boulder.luau)

`PhysicsBlock`의 `on_move(event)`는 물리 이동이 확정됐을 때 `target`, `previous_pose`, `pose`를 받는다. `on_stop(event)`은 움직이던 블록이 멈췄을 때 한 번 호출되며 `target`, `pose`, `reason`을 받는다. 이유는 자연 정지 `rest`와 진행이 막힌 `blocked`가 있다. 각 pose는 `body.pose()`와 같은 배치 기준의 읽기 전용 `{x, y, z, speed}`이며, 콜백에서 signal에 저장할 수 있다.

콜백은 논리 배치가 확정된 뒤 실행한다. 마지막 이동과 정지가 같은 프레임에 일어나면 `on_move`를 먼저 호출한다. 배치가 취소된 위치, 초기 배치, `reset`은 물리 이동 이벤트로 전달하지 않는다. 배치 해제는 남은 콜백을 정리한다.

### 사운드

`engine.load_sound(path)`로 `assets/sounds/` 아래의 오디오 클립 참조를 만든다. `engine.Sound({clip, position, playing, loop, volume, spatial, placed})`를 블록의 `children`에 넣으면 블록 기준 좌표에서 재생하고 활성 카메라까지의 거리에 따라 감쇠한다. 씬 루트의 사운드는 기본적으로 거리 감쇠 없이 재생한다.

`playing`·`volume`·`position`에는 signal이나 accessor를 연결할 수 있다. 이동·볼륨 변경은 재생 중인 클립에 반영된다. `playing = false` 또는 부모 배치 해제는 재생을 멈추고, 재생을 다시 시작하면 클립 처음부터 재생한다. 한 번만 재생하는 효과음은 `engine.play_sound(clip, {at = event.current_target, volume = 0.6})`로 요청한다. `at`을 생략하면 거리 감쇠 없이 재생한다.

오디오 출력은 브라우저의 Web Audio에 연결한다. 브라우저 호스트는 사용자 입력에서 `set_game_audio_enabled(true)`를 호출한다. 소리를 켜기 전에 요청한 일회성 효과음은 건너뛴다. [사운드 예제](assets/sound.luau)는 블록 이동·배치 해제·재배치와 재생 상태 변경을 보여준다.

브라우저는 디코딩한 클립을 최대 32개, 총 16 MiB까지 재사용한다. 다운로드 중인 클립을 기다리는 소리가 모두 제거되면 요청을 취소한다.

### 블록 메시와 애니메이션

`engine.Block`의 `children`에 `engine.Mesh`를 여러 개 넣을 수 있다. 블록 자체의 `model`은 생략할 수 있다. 메시별 `model`, `offset`, `rotation`(도), `scale`, `color`, `placed`는 값이나 반응성 참조를 받는다. 메시는 블록의 위치를 따르고, 클릭은 부모 블록의 `on_click`으로 전달된다. `event.raycast_all()`은 블록마다 가장 가까운 메시와의 교차를 반환한다. 외형 변화는 격자 점유에 영향을 주지 않는다.

같은 블록 안에서 동일한 `Group`에 속한 메시들은 Bevy 변환 계층을 공유한다. 그룹의 마지막 메시가 배치 해제되면 해당 변환 계층도 정리된다.

`engine.create_tween(initial, {easing?})`은 숫자 getter, `animate_to(target, seconds)`, `cancel()`을 반환한다. 기본 `smooth`는 시작과 끝에서 속도를 낮추고, 격자 이동에 쓰는 `linear`는 일정한 속도로 보간한다. 메시 속성이 getter를 읽으면 Bevy 프레임마다 값을 반영한다. 새 목표를 주면 현재 값에서 이어지고, 취소하면 현재 값에서 멈춘다. 수명을 소유한 컴포넌트가 사라지면 재생도 정리된다. [메시 애니메이션 Luau 예제](assets/mesh.luau)

`animate_to(target, seconds, on_complete)`의 선택적 콜백은 최종값에 도달하면 한 번 실행된다. 새 목표로 대체하거나 취소하면 기존 완료 콜백도 해제한다.

GLB 모델의 `model.clip(name)`으로 클립 핸들을 만들고 `Block`·`GridBody`·`Mesh`의 `animation`에 `{clip, speed?, fade?, loop?}`를 전달한다. `animation`은 값이나 반응성 참조를 받을 수 있다. 기본값은 배속 `1`, 전환 시간 `0.06`초, 반복 `true`다. 클립을 바꾸면 Bevy가 두 포즈를 보간하고, 같은 클립의 배속을 바꾸면 재생 위치를 이어간다. `nil`로 바꾸면 재생을 멈춘다. [보행 상태 연결 예제](assets/maps.luau)

`on_animation_start(event)`는 Bevy에서 클립 재생이 시작됐을 때, `on_animation_end(event)`는 반복 없는 클립이 자연 완료됐을 때 한 번 호출된다. 이벤트의 `clip`은 클립 이름, `target`은 소유 블록이다. Mesh 이벤트에는 `mesh_id`도 있다. 재생을 교체하거나 취소한 클립에는 완료 이벤트를 보내지 않는다.

`Mesh.motion`의 `mode = "once"`는 현재 외형에서 지정한 `offset`과 `rotation`까지 `period`초 동안 보간하고 마지막 자세를 유지한다. 같은 설정으로 렌더링을 갱신해도 재시작하지 않는다. 버드나루에서는 캐릭터가 밟은 칸의 잎을 숙이고 떠날 때 기본 자세로 되돌린다. [풀밭 동작 예제](assets/town.luau)

`mode = "pulse"`는 시작 자세에서 목표 자세에 닿았다가 돌아오는 동작을 반복한다. `rotation_space = "parent"`를 지정하면 메시의 초기 회전과 무관하게 부모 좌표축을 기준으로 회전한다. 기본값 `"local"`은 메시의 자체 축을 따른다. 버드나루의 나무는 같은 바람 방향으로 기울고 위치에 따라 살짝 다른 시점에 흔들린다. [나무 동작 예제](assets/town.luau)

### 저수준 블록 API

실행 가능한 예제는 [block.luau](assets/block.luau)에 있다. 파일은 Rust의 `main`에 해당하는 진입 함수 하나를 반환한다. Rust가 이를 한 번 실행한다. 인스턴스를 만든 다음 대상 씬에 배치한다. 진입 함수가 다시 반환한 함수는 종료 콜백으로 보관한다. 종료 콜백은 생략하거나 `nil`을 반환해도 된다.

- `engine.create_box_model(options)`은 `size`와 `color`로 직육면체 외형 에셋 참조를 만든다.
- `engine.load_model(path)`은 `assets/models/` 아래 `.glb`의 첫 번째 장면을 외형 에셋으로 참조한다. Bevy가 외형, 원본 재질, 애니메이션을 읽으며 Tilekit이 카메라·조명·격자 점유를 관리한다.
- `BlockDefinition`은 `model`·`occupied_cells`와 선택적인 외형 변환을 담은 일반 Luau 객체다. 별도 등록 함수와 문자열 ID 없이 값을 작성한다.
- `engine.create_block(definition)`은 미배치 `block` 인스턴스를 반환한다. 월드 배치·점유 예약·렌더링 명령을 만들지 않는다.
- `engine.default_scene`은 엔진이 자동 생성한 기본 씬이다. 시작 시 활성 상태다.
- `engine.create_scene()`은 비활성 씬 인스턴스를 반환한다.
- `scene.activate()`는 해당 씬을 표시·입력 대상으로 만든다. `scene.is_active`로 활성 여부를 읽는다.
- `scene.spawn(block, options)`은 기존 인스턴스를 해당 씬의 `cell`에 배치한다. 새 인스턴스를 만들지 않으며 반환값은 `nil`이다. 선택적으로 `parent` 블록을 지정한다.
- `scene.despawn(block)`은 블록과 하위 블록의 배치를 해제하고 점유·표시·다음 클릭 참여를 제거한다. 인스턴스·색상·구독·하위 상대 위치는 유지하며, `scene.spawn`으로 같은 트리를 다시 배치할 수 있다. 이미 미배치면 아무 일도 하지 않고, 다른 씬에 배치된 블록이나 다른 엔진의 참조는 거부한다.
- `block.subscribe("click", callback)`은 구독 해제 함수 `dispose`를 반환한다. `dispose()`는 해당 구독만 해제하며 여러 번 호출해도 된다.
- `block.set_color({r = ..., g = ..., b = ...})`는 그 블록의 색상 변경을 요청한다. 진입 함수와 이벤트 콜백에서 호출할 수 있다.
- `block.id`는 읽기 전용이다. 블록 핸들은 Bevy 엔티티나 월드에 직접 접근하는 객체가 아니다.

위치·크기는 `{x = ..., y = ..., z = ...}`, 색상은 `{r = ..., g = ..., b = ...}` 형태의 이름 있는 레코드로 전달한다.

`define_block`과 이전 `instantiate_*` 이름은 제공하지 않는다. 생성은 `engine.create_block`, 배치는 `scene.spawn`으로 요청한다. 두 작업을 묶는 헬퍼가 필요하면 게임 스크립트에서 작성한다. `block.spawn`, `engine.spawn_block`, `create_and_spawn`은 제공하지 않는다. 씬 함수도 점 표기법으로 호출하며, 함수를 변수에 보관해도 원래 씬에 연결된다.

한 번에 한 씬만 표시하고 클릭을 받는다. 비활성 씬의 블록·구독·Luau 상태는 유지하므로 다시 활성화하면 이어서 사용할 수 있다. 점유 셀은 씬별로 검사하며 서로 다른 씬에는 같은 좌표를 사용할 수 있다. 부모는 반드시 같은 씬에 먼저 스폰한 블록이어야 한다. 씬별 카메라·광원·환경 설정은 [조명과 카메라 선언](docs/render-props.md#조명과-카메라-선언)을 따른다. 기본 카메라는 씬 전환 시 첫 블록으로 맞춘다.

대상 씬에 배치한 뒤 `engine.prepare_scene({scene, on_ready, on_error?})`를 호출한다. Bevy가 해당 씬에 배치된 모델과 의존 에셋을 읽고 인스턴스를 만든 뒤 `on_ready(event)`가 실행된다. 이 콜백에서 `event.scene.activate()`를 호출하면 준비된 씬으로 전환한다. 실패하면 `on_error(event)`에 오류와 씬을 전달한다. 반환 함수로 요청을 취소할 수 있고 요청을 소유한 컴포넌트가 정리될 때도 취소된다.

`engine.unload_scene(scene)`은 비활성 씬의 선언형 마운트와 구독을 정리하고 씬을 해제한다. 기본 씬은 세션이 소유한다. 저수준 API로 직접 배치한 블록은 먼저 `scene.despawn`으로 해제한다. 전투 예제는 전투장에서 돌아올 때 이 API로 전투 씬을 해제한다. [씬 전환 예제](assets/maps.luau)

생성·배치·씬 API는 진입 함수와 클릭 콜백에서 사용할 수 있다. 미배치 인스턴스에도 `set_color`와 `subscribe`를 사용할 수 있으며, 준비한 색상과 구독은 같은 인스턴스를 스폰할 때 유지된다. 미배치 인스턴스는 클릭 대상이 아니다. 같은 인스턴스를 두 번 스폰하거나, 아직 스폰을 요청하지 않은 인스턴스를 부모로 지정하면 오류다. 빈 초기 월드도 허용한다.

`scene.spawn`이 실패해도 먼저 생성한 인스턴스는 미배치 상태로 남고 점유 셀은 추가되지 않는다. 씬 생성·활성화·배치·배치 해제·색상 명령은 전체 콜백 성공 후 Bevy에 반영하며, 콜백 오류 시 명령을 폐기하고 스크립트를 중단한다. 인스턴스의 지역 상태 자체는 롤백하지 않는다. 세션 동안 미배치 인스턴스도 보관하며 종료 때 함께 정리한다. 배치 해제와 재배치를 지원하며 `block.destroy()`는 제공하지 않는다. 현재 인스턴스는 세션 종료까지 보관하므로 참조를 버린 것만으로 자동 회수되지는 않는다. 후속 수명 설계는 [소유 범위에 따른 자동 정리](docs/reactive-blocks.md#조건부-컴포넌트와-destroy-없는-수명)를 우선 제안하며, 참조 소멸·GC 기반 자동 회수는 대안으로 남긴다.

배치 요청은 내부 명령 큐로 모으고 콜백이 성공한 뒤 Bevy에 반영한다. 사용자가 큐나 flush를 조작하지 않는다. 같은 콜백에서 해제한 셀을 재사용하거나 다른 씬에 다시 배치할 수 있다. 중간에 만든 뒤 해제한 외형은 최종 렌더링에 추가하지 않는다. 부모 트리의 재배치는 모든 하위 점유·좌표를 검증한 뒤 반영하며 트리당 명령 하나를 사용한다. 해제한 트리 루트는 이전 부모에서 분리되며 하위 관계는 유지된다. 자식을 별도로 재배치하면 해당 자식 트리는 이전 부모와 분리된다. 진행 중인 클릭의 전달 경로는 유지하고 이후 클릭부터 해제 상태를 사용한다. 렌더링 조회는 해당 클릭이 시작한 화면을 기준으로 한다.

모델과 블록 인스턴스는 종류가 구분된 엔진 발급 userdata다. 정의는 수정 가능한 일반 객체이며 `create_block`이 매번 검증해 별도의 Rust 스냅샷으로 복사한다. 따라서 같은 정의 객체를 재사용해도 각 인스턴스의 점유 셀·초기 변환·색상·구독은 독립적이다. 이미 생성한 인스턴스는 이후 원본 객체를 수정해도 변하지 않는다. 모델 에셋 자체는 공유한다. 모델 참조의 종류와 소속은 계속 검증하며 문자열 ID나 비슷한 필드의 일반 객체로 대신할 수 없다.

Tilekit 폴더를 VS Code 워크스페이스로 열고 Luau LSP를 사용하면 [엔진 타입 선언](types/engine.d.luau)을 읽어 블록·이벤트·화면·씬 API를 자동완성한다. `make check-luau`로 블록·전투·수첩 예제를 정적 검사한다. `LUAU_FILES='assets/example.luau'`로 검사 대상을 지정하고, 필요하면 `LUAU_LSP=/path/to/luau-lsp`로 실행 파일 경로를 넘긴다. [Luau LSP](https://github.com/JohnnyMorganz/luau-lsp)

`cell`은 기준 칸의 정수 좌표다. 한 칸의 크기는 월드 1이며, `(0, 0, 0)` 칸은 각 축의 `[0, 1)` 범위다. `occupied_cells`는 기준 칸에 더할 상대 셀 목록이다. Rust는 실제 목록의 겹침만 검사하므로 비정형 영역의 빈 칸은 사용할 수 있다. `model_offset`은 블록 기준점에서 모델 원점까지의 월드 단위 오프셋이다. 외형은 점유 셀 밖으로 돌출되거나 이웃 외형과 겹칠 수 있다. 현재 클릭 대상은 보이는 메시 전체이며, 물리 충돌은 아직 구현하지 않았다.

명령형 create_block의 외형 변환은 `BlockDefinition` 객체에 초기값으로 지정한다. 선언형 engine.block은 model·model_offset·model_rotation·model_scale에 반응성 accessor도 받을 수 있다. 옵션 전체와 각 축을 생략할 수 있으며, 명시적으로 잘못된 값은 기본값으로 덮지 않고 거부한다.

| 옵션             | 생략한 축의 기본값 | 단위와 범위                                             |
| ---------------- | ------------------ | ------------------------------------------------------- |
| `model_offset`   | `0`                | 월드 단위, 축별 ±100                                    |
| `model_scale`    | `1`                | 원본 모델 크기에 곱할 배율, 축별 0.01~100               |
| `model_rotation` | `0`                | 도, 축별 ±360,000. X → Y → Z 순서로 모델 원점 주위 회전 |

모델 원본의 크기는 `create_box_model`의 `size`로 정한다. 외형에는 배율 → 회전 → 오프셋 순서로 적용하며, 오프셋 자체를 배율이나 회전으로 바꾸지 않는다. 클릭 판정은 변환된 모델 메시를 사용하고 `event.local_position`은 블록의 격자 기준점에 대한 좌표를 반환한다. 점유 셀의 방향은 블록 정의에서 고정한다. [dev 예제](assets/block.luau) · [그룹 변환 규칙](docs/render-props.md)

`parent`에 먼저 스폰을 요청한 블록 핸들을 전달하면 자식 블록이 된다. 자식의 `cell`은 부모의 논리적 기준점에 대한 상대 좌표이며 부모 외형의 오프셋과 독립적이다. 점유는 합산한 월드 셀로 검사한다. 부모 관계는 스폰 시에만 지정한다. 같은 블록을 가리키는 핸들은 `==`로 비교할 수 있다.

클릭 이벤트의 필드는 읽기 전용이며 이벤트 종류나 누적 클릭 횟수는 넣지 않는다. 색상 순서 같은 게임 상태는 Luau 지역 변수로 관리한다.

| 항목                       | 계약                                                                                                          |
| -------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `event.target`             | 최초 클릭한 블록. 부모로 전파되어도 유지                                                                      |
| `event.current_target`     | 현재 콜백이 등록된 블록                                                                                       |
| `event.button`             | `primary`, `secondary`, `middle`                                                                              |
| `event.screen_position`    | 캔버스 왼쪽 위를 원점으로 하는 논리 픽셀 좌표 `{x, y}`                                                        |
| `event.hit`                | 지연 getter. 기존 피킹 결과의 월드 `position`, `normal`, `distance`. 정보가 없으면 `nil`                      |
| `event.local_position`     | 지연 getter. 교차점을 `current_target` 기준 `{x, y, z}`로 변환. 교차점이 없으면 `nil`                         |
| `event.raycast_all()`      | 호출 시에만 클릭 레이로 추가 탐색. 뒤에 가려진 블록도 포함하며 거리순 결과에 블록 `target`과 교차 정보를 제공 |
| `event.stop_propagation()` | 부모 전달 중단. 현재 블록의 나머지 구독은 계속 실행                                                           |

`hit`은 피킹 결과를 재사용하고 Lua 테이블만 최초 접근 시 생성한다. `local_position`은 현재 대상마다 최초 접근 시 계산한다. 추가 레이 탐색은 클릭당 한 번만 실행한다. 반환한 벡터·교차 정보·배열도 읽기 전용이며 반복 조회하면 캐시한 값을 반환한다. 레이 탐색은 현재 표시 중인 블록 메시를 대상으로 최대 16개 결과를 반환한다.

조회 getter와 전파·탐색 함수는 해당 콜백 실행 중에만 사용할 수 있다. 이벤트를 저장해 나중에 조회하면 오류가 발생한다. 이미 받아 둔 좌표·교차 정보는 월드 참조가 없는 값이므로 보관할 수 있다.

전파는 자식 → 부모 → 상위 부모 순서이며, 각 블록에서는 구독 순서로 실행한다. 자식에 구독이 없어도 부모가 받을 수 있다. 해제된 구독은 실행 직전에 건너뛰고, 전파 도중 추가한 구독은 다음 클릭부터 실행한다. 모든 콜백이 성공해야 명령을 반영하며 부모 콜백의 오류도 이번 클릭 전체의 명령을 폐기한다.

[데이터 목록 예제](assets/block.luau)는 Root·Control과 ChildBox 두 개로 시작한다. 낮은 블록은 자식 선언 배열 전체의 순서를 뒤집고, 오른쪽 블록은 cell signal로 이동한다. 왼쪽 뒤 블록은 데이터 배열에서 키 30 항목을 추가하거나 제거한다. 키 20의 오른쪽 블록은 클릭할 때 같은 키의 cell 데이터를 교체해 이동한다. engine.for_each가 키 20·10의 ChildBox를 유지하며 배열의 순서와 데이터를 연결한다. 낮은 블록은 클릭마다 색상이 바뀌고, 높은 블록은 클릭 수를 2로 나눈 정수 몫을 memo로 계산해 색상·effect에서 함께 읽는다. 높은 블록은 두 번 클릭할 때마다 색상과 effect가 갱신되며 자식 클릭은 부모로의 전파를 중단한다. 남아 있는 선언은 이동·색상 상태를 유지하고, 제거한 자식은 구독·signal·바인딩·effect까지 정리한다. 다시 추가하면 새 선언과 ID로 파란색부터 시작한다. 화면의 블록·구독 수는 3↔4로 바뀌고, 컴포넌트 누적 실행 횟수는 새 자식을 추가할 때만 증가한다. 목록 진단은 활성 목록·항목 수와 데이터 키의 순서를 보여준다. effect 진단은 활성 수·누적 실행·effect cleanup 호출 수를 보여주며 컴포넌트 cleanup 호출은 합산하지 않는다. memo 진단은 활성 수·계산 호출·getter 읽기 호출 수를 보여준다. 첫 번째 높은 블록 클릭은 memo 계산만 늘리고, 두 번째 클릭은 계산 한 번의 결과를 색상과 effect가 공유한다. Root effect는 자식 배열을 untrack으로 읽으므로 배열 변경 자체로 재실행하지 않는다. 격자·점유 표시와 실행 소스 모달도 함께 확인할 수 있다.

기본 dev 화면은 [수명 비교 예제](assets/lifecycle.luau)다. 뒤쪽 낮은 블록은 왼쪽 대상의 when을, 앞쪽 낮은 블록은 오른쪽 대상의 placed를 토글한다. 높은 대상을 클릭해 색상을 바꾼 뒤 각각 껐다 켜면 왼쪽은 초기 파란색으로, 오른쪽은 이전 색상으로 돌아온다. 진단의 블록 수는 소유 인스턴스 수이며 배치 수와 구분한다. when 재생성만 컴포넌트 누적 실행 횟수를 늘리고, placed 왕복은 구독·memo·effect 수를 유지한다. 상단 링크에서 기존 데이터 목록 예제로 전환할 수 있고 코드 모달에는 선택한 실행 소스를 표시한다.

연결 구현은 [스크립트](src/script.rs), 씬 소유권은 [씬 API](src/script/scenes.rs), 정의·배치는 [블록 API](src/script/blocks.rs), 반응성·트리 실행은 [Luau 코어](src/script/components.luau)와 [Rust 경계](src/script/components.rs), 지연 getter와 조회 수명은 [이벤트](src/script/events.rs), 실제 피킹·좌표 변환은 [장면](src/scene.rs)에 있다.

VM과 등록된 콜백은 게임 실행 동안 유지하므로 지역 변수와 클로저를 사용할 수 있다. 명령은 콜백들이 모두 성공한 뒤 Rust가 검증해 반영한다. 오류가 발생하면 해당 이벤트의 명령을 폐기하고 스크립트 실행을 중단한다. 클로저 상태 자체를 되돌리거나 저장 파일로 직렬화하는 기능은 아직 없다.

## 게임 데이터 저장

`engine.save.read()`는 성공하면 Luau 테이블을 반환한다. 기록이 없으면 `nil, nil`, 읽기에 실패하면 `nil, 오류 메시지`를 반환한다. 게임은 진입 함수에서 읽은 값으로 signal이나 인스턴스를 초기화할 수 있다.

`engine.save.write(data)`는 실행 중 게임의 입력이나 effect에서 호출할 수 있다. 성공하면 `true, nil`, 실패하면 `false, 오류 메시지`를 반환한다. 검증과 기록에 성공하면 프로젝트의 기본 저장 기록 하나를 교체한다. 무엇을 언제 기록하고 어떻게 복원할지는 Luau에서 정한다.

저장 값은 문자열 키를 가진 일반 테이블, 빈 칸 없는 배열, UTF-8 문자열, 유한한 숫자, 불리언으로 구성한다. 저장 한도는 JSON 기준 256 KiB, 중첩 32단계, 값 16,384개다. 읽을 때마다 별개의 Luau 테이블을 만든다.

`start_project`에 전달한 진입 파일 이름이 저장 공간을 구분한다. `start(source)`는 기본 이름 `block.luau`를 사용한다. 웹에서는 현재 오리진의 `localStorage`에, 네이티브에서는 사용자 데이터 디렉터리의 `tilekit/saves/`에 기록한다. [저장 API](src/script/save.rs) · [저장 예제](assets/save.luau)

웹 호스트는 실행 전에 `has_project_save(entry)`로 기록 유무를 확인할 수 있다. `start_preview_project` 마지막에 문자열을 넘기면 Luau 진입 함수가 첫 인자로 받는다. 진입 함수가 첫 반환값으로 오류 메시지를 주면 초기 배치를 중단하고 호스트에 메시지를 전달한다. 버드나루는 이 시작 인자로 새 게임과 이어하기를 구분한다. [웹 시작 API](src/lib.rs) · [버드나루 진입 함수](assets/town.luau)

버드나루에서 **설정 → 첫 화면으로**를 누르면 저장 이후 변경이 있을 때 확인창을 연다. Luau 진입 함수의 네 번째 반환값에 저장 상태를 확인하는 함수를 연결한다. 웹 호스트의 `preview_has_unsaved_changes()`가 이 함수를 읽기 전용으로 호출하며, 게임은 저장에 성공했을 때 비교 기준을 갱신한다. [저장 상태 조회](src/script/diagnostics.rs) · [버드나루 저장](assets/town.luau)

## 종료와 비동기 실행

웹의 `종료` 버튼과 네이티브 창 닫기 요청은 먼저 종료 콜백을 실행하고 완료를 기다린다. 이후 남은 구독을 정리하고 창과 Bevy 실행을 종료한다. 웹의 `stop()`은 완료를 기다리는 Promise를 반환한다. 동시에 여러 번 요청해도 하나의 종료 작업을 공유하며 성공 또는 오류 결과도 같다. 오류나 실행 예산 초과 시에도 구독을 정리한 뒤 종료하고 오류를 알린다.

진입 함수와 클릭 콜백은 현재 동기로 실행한다. 종료 콜백은 mlua의 `call_async`로 실행하며, Rust 비동기 API가 완료될 때까지 Luau 코루틴을 중단했다가 재개한다. 실행 중인 VM과 캡처한 변수는 기다리는 동안 유지한다. 종료가 시작되면 클릭과 새 블록 생성·구독·색상 변경을 막는다.

기본 예제의 종료 콜백은 구독을 해제한다. `engine.next_frame()`은 다음 Bevy 프레임으로 넘어갈 때 재개되는 Rust Future다. 이 API를 사용한 중단·재개 검증은 테스트의 종료 콜백에서 수행한다. 게임 저장은 실행 중 [저장 API](#게임-데이터-저장)를 호출해 완료한다. [mlua 비동기 함수](https://docs.rs/mlua/latest/mlua/struct.Lua.html#method.create_async_function)

페이지 이탈의 `pagehide`에서는 같은 종료 작업을 시작하고 완료 대기를 보장하지 않는다. 브라우저 강제 종료와 일부 모바일 종료에서는 이벤트 자체가 발생하지 않을 수 있다. 뒤로 가기 캐시로 복원되면 페이지를 새로고침해 게임을 다시 시작한다. [브라우저 종료 이벤트의 제약](https://developer.mozilla.org/en-US/docs/Web/API/Window/pagehide_event#usage_notes)

정상 종료는 종료 요청 경로를 사용한다. `AppExit`는 정리가 끝난 뒤 보내는 최종 신호다. VM을 직접 폐기하는 비정상 종료에서는 실행 중인 비동기 정리의 완료를 기다릴 수 없다.

## 빌드와 실행

필요한 도구:

- Rust 1.96 이상과 `wasm32-unknown-unknown` 타깃
- WASI SDK 34
- wasm-bindgen CLI 0.2.129
- GNU Make와 Python 3
- 웹 UI 빌드용 Node.js 24 이상·pnpm 11과 설치된 모노레포 의존성

앱 디렉터리에서 실행한다.

```sh
rustup target add wasm32-unknown-unknown
export WASI_SDK_PATH=/path/to/wasi-sdk-34.0
export WASM_BINDGEN=/path/to/wasm-bindgen
make web
make serve
```

브라우저에서 <http://127.0.0.1:3410/>을 열면 버드나루를 플레이할 수 있다. 배포 파일은 `dist/`에 생성한다.

기본 포트를 다른 앱이 사용 중이면 `make serve PORT=3411`처럼 별도 포트를 지정한다.

`make dev PORT=3411`은 초기 빌드 후 파일 변경을 브라우저에 전달한다. 배포용 `make serve`는 정적 파일을 제공한다.

- 복셀 레시피를 저장하면 영향을 받는 GLB만 다시 굽는다. GLB, 모델이 참조하는 PNG·JPEG·WebP, 사운드를 바꾸면 실행 중인 씬과 Luau 상태를 유지하면서 해당 에셋을 갱신한다.
- 현재 예제의 Luau를 저장하면 새 스크립트의 초기 배치와 모델을 확인한다. 성공하면 같은 페이지에서 진입 함수를 다시 실행한다. 진입 함수는 게임에 따라 기본값이나 저장 기록을 사용한다.
- Rust나 엔진 내부 Luau를 바꾸면 Wasm 빌드가 성공한 뒤 페이지를 다시 시작한다. 복셀 굽기, Luau 검사, Wasm 빌드, 에셋 로드가 실패하면 현재 세션을 유지하고 실패한 변경의 오류를 표시한다.

[자판기 dev](http://127.0.0.1:3411/?example=vending)에서 물을 받은 뒤 [복셀 레시피](assets/voxel/vending.json)의 색을 바꿔 실시간 외형 갱신을 확인할 수 있다.

`make web-ui`는 Vite로 SolidJS 2 기반 대화창·설정 UI를 번들링한다. UnoCSS `presetMini`는 HTML과 JSX에서 사용하는 스타일을 배포 HTML에 넣는다. `scripts/write-web-preview.mjs`는 브라우저에서 WASM을 초기화하는 WASI 모듈도 같은 배포 폴더에 복사한다.

### Vercel 배포

같은 Vercel 팀에 Tilekit 전용 프로젝트를 만들고 GitHub 저장소의 Actions 변수 `TILEKIT_VERCEL_PROJECT_ID`에 프로젝트 ID를 넣는다. Preview와 Production은 각각 프로젝트 전용 OIDC 정책을 사용한다. GitHub Actions가 빌드하므로 Vercel 프로젝트의 Root Directory는 비워 둔다.

`codex/tilekit-*` 브랜치에 Tilekit 변경을 푸시하면 빌드 결과를 Actions 아티팩트로 저장한다. 배포는 **Deploy Tilekit to Vercel**을 수동 실행한다. `dev`는 미리보기를 배포하고, `main`은 도메인 자동 할당을 건너뛴 프로덕션 배포를 만든다. 실행 요약의 `vercel.app` 주소에서 버드나루를 열 수 있다. [배포 워크플로](../../.github/workflows/tilekit-deploy.yml)

## 의존성과 웹 연결

Bevy는 현재 설치된 Rust와 호환되는 0.19.0을 사용하며 정확한 하위 의존성은 `Cargo.lock`에 고정한다. mlua는 일반 브라우저 Wasm 지원이 포함된 공식 저장소 커밋 `a0ad4535fc72ba89967a931c5be57b162b5f0f3f`에 고정한다. 배포된 mlua 0.12.2의 README는 Emscripten 경로만 안내하므로 이번 연결에는 해당 커밋을 사용했다.

WASI SDK 설정과 공통 할당자는 [고정한 mlua의 Wasm 안내](https://github.com/mlua-rs/mlua/blob/a0ad4535fc72ba89967a931c5be57b162b5f0f3f/docs/wasm32.md)를 따른다. Luau의 C++ 정적 초기화는 실행 시작 시 한 번 수행한다. [WASI 호스트 경계](web/wasi.md)는 브라우저의 시간과 콘솔 출력, 빈 환경 목록을 연결하며 파일 디스크립터 접근은 거부한다. 시계·메모리·출력 의존성은 처리기에 명시적으로 전달한다. 이 구성은 WebGL2와 Wasm 예외 처리를 지원하는 브라우저가 필요하다.

## 검증과 범위

```sh
make test
cargo fmt --check
```

Rust 테스트는 진입 함수의 단일 실행, 블록에 연결된 클로저와 지역 상태 유지, 대상별 색상 변경, 구독 순서, 중복 해제, 실행 중 구독 변경, 오류 시 명령 폐기와 실행 중단, 잘못된 등록과 무한 루프 중단을 확인한다. 종료 테스트는 캡처한 상태를 사용한 단일 실행, 종료 콜백의 반환 타입, 예산 초과 후 구독 정리, 비동기 작업을 기다리는 동안의 종료 보류, 반복 요청의 결과 공유, 대기 후 오류 전달, Bevy 창의 지연 종료를 확인한다. 추가 테스트는 부모 전파·중단, 구독 변경 시점, 전파 전체의 오류 처리, 조회 캐시·지연 실행·만료와 읽기 전용 값을 확인한다. 브라우저에서의 렌더링과 실제 클릭은 별도로 확인해야 한다.

2026-11-13에 Chromium 156에서 블록 표시, 클릭에 따른 파랑·주황·초록 전환, 빈 영역 클릭 무시를 확인했다. 별도 Luau 파일만 수정해 새로고침했을 때 초기 색상이 바뀌고 Wasm 파일의 SHA-256은 유지되는 것도 확인했다. 블록 객체 API로 변경한 뒤에는 두 블록 장면에서 구독 없는 블록의 클릭 무시, 캡처한 다른 블록의 색상 변경, 지역 카운터 유지, 콜백 안에서 두 번 해제한 뒤의 추가 클릭 무시를 확인했다. 다른 브라우저와 모바일은 아직 검증하지 않았다.

2026-11-14에 동기 종료 콜백을 추가한 뒤 Rust 테스트 13개, Clippy, 웹 oxlint와 포맷 검사를 통과했다. Chromium에서 중복 `stop()` 호출 후 클릭 콜백이 실행되지 않는 것과 실제 페이지 이동의 `pagehide`에서 Luau 종료 콜백이 호출되는 것을 확인했다.

같은 날 비동기 종료로 확장한 뒤 Rust 테스트 15개와 Wasm 빌드, Clippy, 웹 oxlint, 포맷 검사를 통과했다. Chromium에서 종료 버튼의 완료 표시, 완료 후 반복 요청의 성공 결과 공유, 프레임 대기 후 오류 표시와 동일한 오류 결과 공유, 실제 페이지 이동 시 종료 콜백 호출을 확인했다. 네이티브 창 닫기는 Bevy의 `WindowCloseRequested`를 보내는 시스템 테스트로 종료 보류와 완료 후 창 제거를 검증했으며 실제 OS 창으로 실행하지는 않았다.

클릭 입력과 부모 전파 확장 후 Rust 테스트 23개, Wasm 빌드, Clippy, 웹 oxlint와 포맷 검사를 통과했다. Chromium의 실제 부모·자식 장면에서 자식 클릭에 따른 부모 색상 변경, 원래 대상·현재 대상과 핸들 동등성, 화면 좌표·월드 교차점·법선, 대상별 로컬 좌표, getter 캐시와 가려진 뒤쪽 블록의 레이 탐색을 확인했다. 전파를 끊었을 때 자식의 다른 구독은 실행되고 부모 색상은 유지되는 것도 확인했다. 브라우저 검증용 장면은 기본 예제로 복원했다.

2026-11-14에 정의·격자 배치 API를 연결한 뒤 Rust 테스트 48개, Clippy와 Wasm 빌드를 통과했다. Chromium에서 두 칸 높이 블록의 첫 클릭으로 이웃 블록이 생성되고, 각 인스턴스가 독립적으로 파랑·주황·초록 순서를 진행하는 것을 확인했다. 코드 모달 내용과 실제로 읽은 Luau 소스의 일치, 열기 시 포커스와 Esc 닫기도 확인했다. 모델·정의 참조의 종류·소속 검증, 입력 복사, 점유 셀 겹침·빈 부분, 부모 기준 배치, 실행 중 생성과 오류 시 명령 폐기는 Rust 테스트로 확인했다. 에디터 배치·저장·로딩은 이번 범위에 포함하지 않았다.

2026-11-15에 선택적인 외형 변환과 개발용 공간 표시를 추가한 뒤 Rust 테스트 53개, Wasm 빌드, Clippy·oxlint·포맷 검사를 통과했다. 테스트는 오프셋·배율·회전의 생략 및 부분 축 기본값, 잘못된 값 거부, 부모·외형 변환과 점유 영역의 분리, 개발 표시의 클릭 제외와 생성 후 토글 상태 상속을 확인한다. Chromium에서 격자·점유 셀·오프셋·모델의 개별 토글과 키보드 조작, 점유 영역을 넘어선 외형의 클릭, 동적 생성·독립 색상 변경과 코드 모달의 소스 일치를 확인했다. 네이티브 OS 창과 다른 브라우저는 이번 변경에서 직접 실행하지 않았다.

2026-11-15에 인스턴스 생성과 스폰을 분리한 뒤 Rust 테스트 61개, Wasm 빌드, Clippy·oxlint·포맷 검사를 통과했다. 테스트는 미배치 생성·선행 색상 설정과 구독·나중 스폰·같은 인스턴스 유지·중복 스폰 거부·스폰된 부모 요구·소속 검사·미배치 한도와 종료 정리를 확인한다. 생성·스폰을 합친 함수의 잘못된 배치가 추가 인스턴스를 남기지 않는 것도 확인했다. Chromium에서 분리 호출로 초기 블록을 표시하고, 첫 클릭의 합친 호출로 이웃을 생성하며 코드 모달이 세 API를 포함한 실행 소스와 일치하는 것을 확인했다. 벤치마크 실행기의 `stress` 계약 테스트 58개와 짧은 실행 확인도 통과했으며, 성능 전후 비교는 수행하지 않았다.

2026-11-15에 배치 API를 인스턴스의 `block.spawn`으로 옮긴 뒤 Rust 테스트 62개, Wasm 빌드, Clippy·oxlint·포맷 검사를 통과했다. 캡처한 스폰 함수의 수신 인스턴스 유지와 기존 중복 스폰·소속 검증을 확인했다. Chromium에서 메서드 스폰 후 클릭에 따른 색상 변경·이웃 생성과 코드 모달의 실행 소스 일치를 확인했다. 이 검증은 기존 3410 서버를 유지하고 별도 3411 포트에서 수행했다.

2026-11-15에 정의 생성 함수를 제거하고 일반 정의 객체를 직접 받는 `create_block`·`create_and_spawn`으로 변경했다. Rust 테스트 66개, Wasm 빌드, Clippy·oxlint·포맷 검사를 통과했다. 테스트는 타입 표기가 있는 객체의 컴파일·실행, 중첩 값의 스냅샷, 원본 수정 후 기존 인스턴스 유지, 잘못된 필드·메타테이블·모델 참조와 이전 API의 거부를 확인한다. Chromium에서는 같은 일반 객체를 재사용한 클릭·이웃 생성과 실제 실행 소스를 표시하는 모달을 확인했다. 당시 검증에는 정적 분석기 연동과 Scene/Screen 실행용 API가 포함되지 않았다. Scene/Screen의 구성은 [개발 계획](docs/plan.md#scene과-screen-구성-제안)에 제안으로 기록했다.

2026-11-15에 기본 Scene과 `scene.spawn`·`scene.create_and_spawn`·`scene.activate`를 구현했다. Rust 테스트 75개와 벤치마크 실행기의 `stress` 계약 테스트 71개, Wasm 빌드, Clippy·oxlint·포맷 검사를 통과했다. 씬별 점유 분리, 부모 소속 검증, 비활성 씬 입력 차단, 전환 후 구독·색상 상태 유지와 명령 일괄 반영을 확인했다. Chromium의 3411 dev 화면에서 보라색 블록으로 왕복 전환하고, 숨겨진 이웃 위치를 클릭해도 복귀 후 이웃 색상이 유지되는 것을 확인했다. 코드 모달과 실행 소스의 일치, 모델 표시 토글도 확인했다. 씬 삭제·언로드와 비동기 씬 종료 처리는 포함하지 않는다. 이번 변경의 성능 전후 비교는 수행하지 않았다.

스크립트 크기, VM 메모리, 이벤트별 실행 예산, 입력 값, 명령 수와 활성 구독 수를 제한한다. 현재 세션에서 기본 씬을 포함해 씬을 최대 16개, 모델·블록 인스턴스를 각각 최대 16개 생성하고, 최대 16개 활성 구독과 클릭당 16개 명령을 허용한다. 미배치 인스턴스와 비활성 씬의 인스턴스도 세션 전체의 생성 한도에 포함한다. 정의 하나의 점유 셀은 최대 16개다. 격자 좌표는 축별 ±1,000,000 이내의 정수, 모델 크기는 축별 0 초과 100 이하, 외형 오프셋은 축별 ±100 이내다. 초기화 후 첫 입력 전에 수행하는 GC는 유지한다. 선언형 cell 이동과 격자 점유 검증을 제공한다. 에디터 배치 데이터 로더·외부 모델 가져오기·연속 물리 충돌·명령형 이동 API·범용 깊은 복사는 후속 범위다. 현재의 참조·입력 검증만으로 샌드박스 전체의 보안 검증을 마쳤다고 판단하지 않는다.

클릭 전파의 깊이·구독 수·중단 여부에 따른 최초 실측은 [성능 측정 결과](docs/performance/README.md), 첫 이벤트 생성 최적화는 [최적화 결과](docs/performance/optimization/README.md), 후속 전달 루프와 계획 캐시는 [전달 성능 비교](docs/performance/dispatch/README.md), 구독 변경 비용은 [구독 배열 알고리즘 비교](docs/performance/algorithms/README.md), 이벤트 설계의 후보 비교와 최종 선택은 [이벤트 알고리즘 선택](docs/performance/events/README.md)에 정리한다.

첫 클릭과 재등록의 추가 개선·전후 실측은 [구독 공개와 재등록 비용](docs/performance/publication/README.md)에 정리한다.

두 번째 클릭에 넘어온 초기 GC 작업의 원인과 개선은 [초기 클릭 GC 분석](docs/performance/second-click/README.md)에 정리한다.

전체 개발 방향은 [개발 계획](docs/plan.md), 실행 경계는 [샌드박스 설계안](docs/sandbox.md)에 정리한다.
