# 복셀 모델 제작

도형을 [자판기 레시피](../assets/voxel/vending.json)처럼 JSON으로 작성한다. `apps/tilekit`에서 Python 3으로 GLB를 만든다. AI나 제작 스크립트도 같은 형식으로 도형을 출력할 수 있다.

```sh
python3 scripts/bake-voxel.py assets/voxel/vending.json assets/models/vending.glb --resolution 64
```

`size`는 모델을 담는 크기다. 도형의 `center`는 모델 바닥 중앙 기준이고, `size`는 각 축의 전체 길이다. `box`는 선택적으로 모서리 `radius`를 받고, `ellipsoid`는 축 길이로 모양을 정한다. 도형은 배열 순서대로 합쳐지며 `material: null`은 그 영역을 파낸다. 재질은 `#RRGGBB` 색과 선택적인 `emissive` 색을 받는다.

레시피의 `resolution`은 월드 단위당 복셀 수다. 생략하면 64복셀이고, 명령줄의 `--resolution`으로 덮어쓸 수 있다. 제작 도구가 내부 면을 없애고 같은 재질의 평평한 면을 합친 뒤 삼각형 수와 파일 크기를 출력한다. 생성한 GLB는 `engine.load_model`로 읽고, 블록의 충돌 영역은 `occupied_cells`에서 지정한다.

같은 발광색을 쓰는 표면은 GLB의 한 프리미티브에 묶고, 색의 차이는 정점 색상으로 저장한다. 발광색이 다른 표면에는 각각의 재질을 사용한다.

`make web`은 32·64·96 해상도의 자판기를 dev에 생성한다. GLB가 없거나 레시피 또는 굽기 스크립트보다 오래된 경우에만 해당 GLB를 다시 만든다. [조명·복셀 dev](http://127.0.0.1:3411/?example=voxel)에서 왼쪽부터 밀도를 비교하고 낮·밤 조명을 전환한다. [Luau 예제](../assets/voxel.luau)

버드나루는 땅과 물을 청크 단위로 생성한다. 건물과 나무는 16복셀/칸, 인물과 안내판은 24복셀/칸으로 굽는다. `assets/voxel/town/`의 개별 레시피를 저장하면 dev가 대응하는 모델을 갱신한다. [버드나루 Luau](../assets/town.luau)

`engine.create_terrain_model`에서 물 표면에 `shore_color`를 지정하면 옆 칸의 육지와 맞닿은 경계를 따라 옅은 띠가 생긴다. 정적인 풀이나 돌은 `decorations`에 청크 로컬 좌표의 `min`, `max`, `color`를 가진 상자로 넘기면 지형과 같은 메시에 들어간다. 두 옵션은 외형에만 적용된다. [지형 메시 생성 코드](../src/script/terrain.rs)

물과 땅이 섞인 청크는 `occupied_regions`로 마른 땅이 차지하는 칸을 지정할 수 있다. 영역마다 블록 기준 `offset`과 `size`를 지정하며, 전체 영역은 서로 겹치지 않는 256칸 이하여야 한다. [점유 영역 해석 코드](../src/script/blocks.rs)
