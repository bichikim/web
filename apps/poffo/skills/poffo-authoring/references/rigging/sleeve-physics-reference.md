# 화이트캣 소매·끈 물리 자료

[원본 파츠·메시·관절 위치](arms-reference.md)와 함께 읽는다. 코트 소매와 리본 끈 32메시를 대상으로 출력별 실제 변위를 측정했다. dev의 털 프릴과 원본의 코트·리본은 같은 파츠 구성이 아니므로 모양을 그대로 복사할 답안으로 취급하지 않는다.

- [manifest](../../assets/sleeve-physics/manifest.json): 원본 `.poffo`와 crop 자료의 해시, 대상과 조상 계층, 실제 영향이 확인된 체인과 범위.
- [structure](../../assets/sleeve-physics/structure.json): 원본 입력·추·출력·정규화·반전·배율과 23개 출력의 범위·대상 파츠·끝값 변위. 원본 값을 수정하지 않았다.
- [geometry](../../assets/sleeve-physics/geometry.json): 32메시의 UV·삼각형·중립 월드 정점과 출력별 양 끝 키폼의 실제 정점. 메시의 로컬 정점과 평가된 월드 정점을 구분한다.
- [dynamics](../../assets/sleeve-physics/dynamics.json): 머리 X·Z, 몸 X, 한쪽 어깨의 램프·반전·복귀 입력을 각각 60Hz로 진행한 원본 물리 출력. 공개 런타임과 같은 효과·물리 순서로 평가한 수치 자료이며 실제 GPU 재생 증거와 구분한다.
- [reference.poffo](../../assets/sleeve-physics/reference.poffo): 기존 crop 그림·계층·키폼·마스크·표시 순서와 실제로 코트에 영향을 주는 원본 9개 물리 체인을 보존했다. 원본 모션·자동 호흡은 비교를 위해 제외했다.
- [실제 원본 재생](../../assets/sleeve-physics/reference-playback.webm)과 [GPU 기록](../../assets/sleeve-physics/render-verification.json): 팔 출력을 고정하지 않은 원본 물리의 머리 입력·반전·복귀를 16초 동안 관찰했다. 기록용 입력 프레임 154개와 원본 렌더 완료 213회를 구분한다. [실제 입력·출력](../../assets/sleeve-physics/reference-playback.json)은 같은 재생에서 관측한 값이다.
- [수치 평가 어댑터](../../assets/sleeve-physics/simulate.mjs): 공개 런타임의 효과·물리 순서를 고정 시간 간격으로 진행하는 일반 도구다. 특정 대상의 리깅 해법을 포함하지 않으며 실제 GPU와 앱 재생은 별도로 검사한다.

원본에서 코트에 영향을 주는 출력은 위치형 범위 -1..1과 각도형 -30..30이 섞여 있다. 전체 팔 관절 이동이 포함된 출력과 소매·리본의 국소 변형을 구분한다. 특히 PhysicsSetting7/8은 팔·손 파라미터도 출력하므로 수동 팔 입력과 충돌할 수 있다.

이 원본 물리의 입력에는 머리 XYZ·호흡·보조 입력이 포함되어 있다. 몸 X와 팔 관절만 움직인 수치 시험에서는 추가 물리 출력의 진폭이 0이었다. 대상에서 팔·몸 회전 뒤 옷이 흔들리게 하려면 원본 체인의 성격을 참고하여 대상 입력에 맞는 구동을 따로 설계해야 한다. 원본의 같은 입력 반응과 대상의 응용 반응을 구별해 비교한다.

머리 X·Z 수치 시험은 중립 1초, 1초 상승, 1초 복귀 후 7초 수렴을 기록했다. 원본 출력의 단위와 정규화가 서로 달라 숫자 크기만으로 변형 진폭을 비교하지 않는다. 물리의 시간 응답과 실제 메시 변위를 함께 읽는다.

공식 설명: [입력·팔 장식 구동·응답과 출력 조정](https://docs.live2d.com/en/cubism-editor-manual/physical-operation-setting/), [물리 그룹과 계산 FPS](https://docs.live2d.com/en/cubism-editor-manual/physics-operation/). 물리 FPS가 바뀌면 결과도 바뀔 수 있으므로 원본·대상의 실제 설정과 시간 간격을 기록한다.
