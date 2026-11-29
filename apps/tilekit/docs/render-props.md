# 반응형 모델·조명·카메라

2026-11-17 최소 구현. [dev 예제](http://127.0.0.1:3411/?example=properties)의 `props 변경` 버튼 또는 블록 클릭으로 세 설정을 순환한다. 컴포넌트 실행은 4회로 유지되며 실제 Bevy 속성의 현재값을 표시한다. 예제 전체는 [properties.luau](../assets/properties.luau)에 있다.

## 기본 컴포넌트

`engine.Group(props)`, `engine.Block(props)`, `engine.Camera(props)`, `engine.PointLight(props)`는 모두 선언을 반환한다. `engine.mount`가 선언을 배치하고 소유 범위를 관리한다. `engine.component(fn)`으로 기본 컴포넌트를 조합할 수 있다. 기존 소문자 선언 API와 `block_component`도 사용할 수 있다.

```lua
return engine.Group({
    position = props.position,
    children = {
        engine.Block({
            model = props.model,
            model_rotation = props.rotation,
            occupied_cells = {{x = 0, y = 0, z = 0}},
        }),
        engine.PointLight({intensity = props.brightness}),
        engine.Camera({position = {x = 4, y = 3, z = 6}}),
    },
})
```

`Block`은 기존 블록 옵션과 함께 `model`·`children`을 props로 받는다. `Group`의 `position`, `rotation`, `scale`, `placed`와 각 컴포넌트의 반응형 속성에 signal·memo 참조를 넘길 수 있다. `Group.children`은 선언 하나, 선언 배열, 또는 이를 반환하는 signal·memo를 받는다. 그룹을 중첩하면 부모 원점 기준으로 변환을 합성한다. 회전은 도 단위이며 X, Y, Z축 순으로 적용한다.

블록을 포함한 그룹은 정수 위치, 회전 0도, 배율 1을 사용한다. 중첩된 그룹에서도 같은 조건을 검사하고, 조건을 어기면 에러를 반환한다. 그룹을 이동하면 각 블록의 점유 모양을 유지한 채 배치 위치를 옮긴다. 점유 충돌이 생기면 해당 배치 변경을 거부한다. 블록의 `model_rotation`은 모델 외형에 적용된다. 블록을 포함하지 않는 그룹에는 자유로운 위치·회전·배율을 적용할 수 있다. 배율은 조명의 위치와 카메라의 위치·주시 대상에 적용한다. 조명 범위와 FOV는 각각의 props로 바꾼다.

`placed=false`는 그룹 전체를 배치 해제하고 자식의 선언 수명과 상태를 유지한다. `when`이나 동적 자식 목록에서 그룹을 제거하면 자식도 함께 정리한다. 위치·회전·배율 변경은 컴포넌트 재실행을 일으키지 않는다. [그룹 dev 예제](http://127.0.0.1:3411/?example=group)에서 블록과 조명의 그룹 이동, 파란 블록의 모델 회전, 카메라 그룹의 배율 변경을 확인할 수 있다. [예제 소스](../assets/group.luau)

## 블록 외형

`engine.block(model, options, children?)`과 `engine.block_component(model, defaults?)`의 model 인자는 모델 객체 또는 모델 객체를 반환하는 accessor를 받는다. options의 model_offset·model_rotation·model_scale도 정적 객체 또는 accessor를 받는다. 생략값·범위·회전 순서는 [기존 블록 규약](../README.md#저수준-블록-api)을 유지한다.

```lua
local Box = engine.component(function(props)
    return engine.block(props.model, {
        occupied_cells = {{x = 0, y = 0, z = 0}},
        model_offset = props.offset,
        model_rotation = props.rotation,
        model_scale = props.scale,
    })
end)
```

accessor 자체를 전달한다. `props.model()`처럼 컴포넌트 본문에서 미리 읽으면 그 시점의 스냅샷이다. 일반 props 테이블을 나중에 수정하는 방식은 반응성이 아니다.

갱신은 기존 블록·외형 엔티티·재질·이벤트 구독을 유지하며 메시 참조와 모델 변환만 바꾼다. 점유 셀과 논리적 기준점은 외형 변경으로 움직이지 않는다. 모델 교체 시 color를 지정하지 않았다면 새 모델의 기본 색을 적용하며, 명시한 color 바인딩은 우선한다. 블록별 재질은 공유하지 않고 모델 메시만 캐시한다. dev의 오프셋 안내 메시도 기존 자산에 갱신한다.

## 조명과 카메라 선언

`engine.point_light(options)`와 `engine.camera(options)`는 선언 노드를 반환한다. 컴포넌트에서 반환하거나, 선언 배열·when·for_each 안에 넣고 기존 engine.mount로 배치한다. 각 속성은 정적 값 또는 accessor다. 모델은 별도 선언 노드로 만들지 않고 블록이 소유한다.

| 선언        | 속성      | 기본값과 범위                                               |
| ----------- | --------- | ----------------------------------------------------------- |
| point_light | position  | `{x=2,y=4,z=2}`, 축별 ±1,000,000                            |
| point_light | color     | `{r=1,g=1,b=1}`, 각 채널 0–1                                |
| point_light | intensity | 1,000,000 lumen, 0–100,000,000                              |
| point_light | range     | 20, 0.01–10,000                                             |
| point_light | shadows   | false                                                       |
| camera      | position  | `{x=4,y=3,z=6}`, 축별 ±1,000,000                            |
| camera      | target    | `{x=0.5,y=0.5,z=0.5}`, 축별 ±1,000,000                      |
| camera      | fov       | 수직 FOV 45도, 1–170도                                      |
| camera      | active    | true. 씬별 배치된 활성 카메라는 최대 하나                   |
| 공통        | placed    | true. false는 인스턴스·컴포넌트 상태를 유지하고 배치만 해제 |

모든 숫자는 유한해야 한다. 카메라와 스포트라이트의 위치와 주시 대상은 최소 0.001만큼 떨어져 있어야 한다. 세로 방향으로 바라볼 때는 Z축을 up으로 사용한다. 카메라는 원근 투영을 사용한다.

`engine.SpotLight`는 `PointLight`의 속성에 `target`, `inner_angle`, `outer_angle`을 더한다. 각도는 도 단위의 반각이다. 기본 바깥 각도는 35도, 안쪽 각도는 바깥 각도의 절반이다. 기본 광량은 500,000 lumen, 범위는 12다.

`engine.SceneEnvironment`는 `ambient_color`, `ambient_brightness`(기본값 80), `sun_intensity`(기본값 8,000 lux), `sun_shadows`(기본값 false), `fog = {color, density}`를 받는다. 씬 루트에 하나를 배치할 수 있다. 안개를 생략하거나 밀도를 0으로 설정하면 꺼진다. 안개 색은 활성 카메라의 배경에도 적용한다. [낮·밤 예제](../assets/voxel.luau)

`SceneEnvironment({sun_time = 12, sun_shadows = true, sun_shadow_distance = 40})`은 하루의 0~24시를 조명에 적용하고 카메라에서 40칸까지 그림자를 계산한다. 밤에는 태양 그림자를 계산하지 않는다. [버드나루의 해 시간 조절](http://127.0.0.1:3411/?example=town)에서 슬라이더로 현재 시간의 조명을 미리 볼 수 있다.

`Mesh({model, render_range = {min?, max?}})`는 활성 카메라에서 소유 블록의 기준점까지의 거리가 `min` 이상, `max` 미만일 때 보인다. 같은 블록의 메시들은 같은 기준점을 사용하므로 캐릭터의 팔·다리·몸통을 한꺼번에 전환할 수 있다. `min`을 생략하면 0이며, `max`를 생략하면 1,000,000이다. `render_range`를 생략한 메시는 기존대로 표시된다. 거리 제한은 렌더링과 메시 클릭에 적용되며 격자 점유와 `on_interact`는 계속 동작한다. [버드나루 예제](../assets/town.luau)

`Mesh.motion`은 외형 전용 움직임이다. `offset`은 칸 단위 변위, `rotation`은 도 단위 회전이다. `period`는 초 단위 주기(기본 2초), `phase`는 0~1 사이의 시작 위상이다. 기본 `mode = "sway"`는 원점을 중심으로 흔들리고, `"repeat"`는 기준 자세에서 지정한 변위와 회전까지 반복한다.

GLB 클립과 `Mesh.motion`의 포즈는 기본으로 카메라 거리 19칸 미만에서 매 프레임, 19~30칸에서 초당 최대 30회, 30칸부터 초당 최대 12회 갱신된다. `animation.lod = false` 또는 `motion.lod = false`로 매 프레임 갱신할 수 있다. GLB 재생 시간과 시작·종료 콜백은 별도로 처리한다. [시냇물과 나무·풀숲 모션](../assets/town.luau)

조명·카메라는 격자를 점유하지 않는다. 블록의 자식으로 선언하면 위치와 카메라 target은 그 블록의 논리적 원점을 기준으로 한다. 부모 블록이 미배치되면 자식도 미배치된다. 부모 블록의 모델 변환은 논리적 원점이나 자식에게 적용하지 않는다.

placed=false는 컴포넌트를 다시 만들지 않는다. when이 꺼지거나 선언이 제거되면 owner·바인딩·엔진 노드를 정리한다. 다시 켜면 새 수명이 시작된다. 조명·카메라의 on_spawn 옵션은 제공하지 않으며, 컴포넌트의 on_mount·on_cleanup을 사용할 수 있다.

해당 씬에 배치된 활성 카메라가 없으면 기본 카메라를 사용한다. 기본 방향광·환경광과 점광원·스포트라이트는 함께 적용된다. 씬 전환 때는 활성 씬의 카메라·조명·환경 설정으로 전환하고, 환경 설정이 없으면 기본값을 사용한다.

## 반영과 검증

기존 프레임 수렴 단계에서 props를 계산하고 모델·블록 배치·조명·카메라를 함께 검증한 뒤 명령을 만든다. 잘못된 모델 변환이나 중복 활성 카메라·잘못된 FOV가 있으면 그 후보의 일부만 월드에 반영하지 않는다. 컴포넌트 본문을 재실행하지 않고 기존 Bevy 엔티티에 적용한다.

[Luau/Rust 검사](../src/script/components/tests/rendering.rs)는 모델 교체와 점유·구독 유지, 오류 시 부분 반영 방지, when·placed의 수명, 잘못된 값·중복 카메라를 확인한다. [Bevy 통합 검사](../src/scene/tests/properties.rs)는 반복 변경 중 엔티티·재질 유지와 유한한 메시 자산 수, 실제 모델 변환·광량·카메라 위치·FOV, 씬 활성화와 기본 카메라·조명 복구를 확인한다. [Chromium E2E](../browser/properties.e2e.ts)는 화면과 실제 속성 표시 변경, 컴포넌트 실행 4회·블록 1개·구독 1개 유지, 소스 모달과 종료를 확인한다.

이번 결과: Native 186개, stress 복사본 176개, Chromium E2E 11개, 계측 통합 Node 검사 11개 통과. Wasm release 빌드·Rust Clippy·브라우저 TypeScript·oxlint·oxfmt·cargo fmt를 통과했다. stress는 실제 엔진 지원 한도를 확대했다는 뜻이 아니다. 블록과 씬 노드의 합은 기본 16개로 검증하며, 씬 노드 자체도 16개로 제한한다.

새 프레임워크·호스트 함수의 초기화 비용이 벤치마크에도 포함된다. 기존 벤치마크 계측 위치는 유지하지만 이번 작업에서 성능 수치를 새로 비교하지 않았으며, 과거 준비·GC·메모리 수치를 현재 빌드의 값으로 재사용하지 않는다. Luau 분석기용 타입 선언은 아직 제공하지 않는다.
