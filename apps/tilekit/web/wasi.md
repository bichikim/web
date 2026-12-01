# WASI 호스트 경계

[wasi.js](wasi.js)는 기존 WASI Preview 1 export와 `connectMemory`를 유지하는 브라우저 연결부다. 시계·콘솔·연결된 메모리를 [create-wasi.js](create-wasi.js)에 전달한다. 처리기는 전역 시계·콘솔이나 공유 메모리 변수를 직접 읽지 않는다. 호스트별로 서로 다른 시계와 메모리를 전달해 구성할 수 있다.

메모리는 호스트가 소유한다. 각 메모리 연산은 getter에서 현재 메모리를 받아 새 DataView를 만든다. 이전 호출의 buffer를 보관하지 않으므로 확장 후 분리된 buffer를 재사용하지 않는다. [WebAssembly 메모리 확장 규칙](https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/JavaScript_interface/Memory/grow#detachment_upon_growing)을 따른다. 이 연결부는 메모리 확장을 요청하지 않는다.

[WASI Preview 1의 clock·timestamp·descriptor 계약](https://github.com/WebAssembly/WASI/blob/a2b96e81c0586125cc4dc79a5be0b78d9a059925/legacy/preview1/docs.md)을 기준으로, 기존에 제공하던 부분만 유지한다. realtime·monotonic의 밀리초를 기존 Number 곱셈·내림·BigInt 변환 순서로 나노초에 기록하며 precision은 기존처럼 사용하지 않는다. 콘솔 호출은 벡터 순서를 따르며, 한 쓰기 호출 안의 여러 벡터에 걸친 UTF-8 문자를 이어서 디코딩한다. 빈 환경과 종료 오류도 유지한다.

| 조건                         | 기존과 동일한 처리                                            |
| ---------------------------- | ------------------------------------------------------------- |
| 지원하지 않는 clock          | 28 반환. 시계·메모리를 읽지 않음                              |
| 허용하지 않는 descriptor     | 8 반환. 메모리·출력을 사용하지 않음                           |
| 메모리 미연결                | 메모리가 필요한 호출에서 기존 메시지로 예외                   |
| 주소 범위 초과               | DataView·Uint8Array의 기존 RangeError. 새 errno로 바꾸지 않음 |
| 뒤쪽 벡터나 출력 함수의 실패 | 이미 출력한 내용은 유지. written은 완료 시에만 기록           |
| 최대 크기를 넘는 grow        | WebAssembly.Memory의 RangeError. 기존 메모리로 다음 호출 가능 |

[처리기 테스트](__tests__/create-wasi.spec.ts)는 전역 교체 없이 고정 시계와 실제 WebAssembly.Memory를 전달한다. 호출 결과·바이트·오류·인스턴스 격리, 확장 성공·실패 후 사용을 검증한다. [Chromium 검사](../browser/wasi.e2e.ts)는 배포 파일의 factory를 불러 같은 확장 경로를 실행하고, 실행 중인 게임의 다음 클릭도 확인한다. 최대 크기 초과를 검사한 것이며 실제 OS 메모리 부족이나 Rust 할당자 OOM을 재현한 것은 아니다.

저장소 루트에서 실행한다.

```sh
pnpm exec vitest run --config vitest.config.mts apps/tilekit/web/__tests__/create-wasi.spec.ts
pnpm exec tsc --ignoreConfig --allowJs --checkJs --noEmit --strict --skipLibCheck --target ES2022 --module NodeNext --moduleResolution NodeNext apps/tilekit/web/create-wasi.js apps/tilekit/web/wasi.js
pnpm exec playwright test --config apps/tilekit/playwright.config.ts
```

빌드·벤치마크 준비에서 사용할 WASI 파일은 [wasi-assets.json](wasi-assets.json) 한 곳에 선언한다. 웹 복사와 일반 벤치마크는 이 목록을 사용하고 목록 자체도 원본 해시에 기록한다. 후보 메타데이터는 이 원본 목록과 배포 폴더의 JS 파일 전체를 해시하므로, 과거에 다른 이름으로 배포한 모듈도 남긴다.

브라우저 검사는 웹 빌드 후 실행한다. [웹 빌드](../scripts/write-web-preview.mjs)와 [벤치마크 준비](../benchmarks/prepare.py)는 두 모듈을 함께 복사한다. [제안 3 검증 기록](../docs/review/README.md)에 전후 결과를 남겼다.
