# 게임 API

독립 Node HTTP 서버다. [HTTP 경계](create-server.ts), [템플릿 없는 이야기 생성](event-brief/generate-story.ts), [제공자 어댑터](event-story/request-provider.ts)를 분리한다.

## 실행

저장소 루트에서 실행한다. API 키는 `apps/to-the-x/.env`에 두고 브라우저에 전달하지 않는다.

```sh
pnpm --filter @apps/to-the-x exec vite build --ssr src/server/main.ts
node --env-file-if-exists=apps/to-the-x/.env apps/to-the-x/dist/server/main.js
```

프런트엔드는 `pnpm --filter @apps/to-the-x exec vite`로 별도 실행한다. `http://127.0.0.1:4310/#/experiments/event-composition`에서 사용하며 `/api` 요청은 4311로 프록시한다. 서버 코드 변경 후 다시 빌드·실행해야 한다.

## 여정

`/api/game/journey`는 여정 토큰을 발급하고 서버에서 게임 상태를 저장한다. 클라이언트는 명령과 마지막으로 본 리비전만 전송한다. 작업과 달력은 연결된 전경 탭이 있을 때 서버에서 진행한다. 마지막 탭이 닫히거나 백그라운드로 들어가면 진행을 멈춘다. 일시정지 상태와 남은 시간, 하루 길이는 서버에 저장한다. [하루 길이를 변경할 때](journey-timeline.ts) 달력의 현재 위치와 항해 진행률을 유지한다.

개발 서버는 이 API를 직접 처리한다. ‘개발용 속도’는 여정별로 저장하며 기본값은 꺼짐이다. 켜면 실행 조건을 충족한 작업을 [개발용 완료 시간](../game/journey-time.ts)에 맞춰 처리한다. 운영에서는 정적 프런트엔드와 같은 출처에서 이 API로 연결한다. 데이터 경로는 `TO_THE_X_SESSION_DIR`로 지정할 수 있고 기본값은 `~/.to-the-x/game`이다. 여정 저장소는 단일 서버 프로세스를 전제로 한다.

`TO_THE_X_MAX_JOURNEYS`로 데이터 경로당 여정 수를 제한한다. 기본값은 512개다. 운영 서버에서 하나의 IPv4 주소 또는 IPv6 /64 대역은 동시에 최대 8개를 보유하고 15분 동안 최대 4번 시작을 시도할 수 있다. 여정 생성에 실패한 시도도 포함한다. 전체 한도가 낮으면 한 요청자에게 전체의 절반까지만 허용한다. 한도에 도달하면 새 여정은 HTTP 429를 받는다.

운영 서버는 새 여정을 받을 때 최대 1분에 한 번 만료된 저장을 정리한다. 한 번도 열지 않은 여정은 15분, 열린 여정은 마지막 접속 또는 저장 이후 90일이 지나면 만료된다. 개발용 저장은 기간 만료에서 제외된다. 저장 한도는 파일당 2 MB다. 이 한도를 넘기는 명령은 거절하며, 시간 진행 중 한도를 넘기면 직전 저장에서 일시정지한다. 일시정지 상태의 대기 명령은 최대 16개다. 이전 저장에서는 앞에서부터 최대 16개를 복원한다.

## 제공자

[설정](event-story/provider-config.ts)이 Ollama·OpenRouter·OpenAI의 환경 변수를 읽고 공개 모델 목록만 클라이언트에 전달한다. OpenAI는 `TO_THE_X_OPENAI_API_KEY` 또는 `OPENAI_API_KEY`를 사용한다. 등록 모델과 기본값은 설정 코드를 따른다. Pomofi 제공자 구현을 참고했으며 인증·과금·DB 큐를 공유하지 않는다.

운영에서는 `TO_THE_X_ORIGIN`에 공개 프런트엔드의 정확한 출처를 설정하고, 역방향 프록시가 원래 `Host`를 API에 전달하게 구성한다. 서버의 `TO_THE_X_TRUST_PROXY=true`를 설정하고, 프록시가 들어온 `X-Real-IP` 값을 폐기한 뒤 검증된 접속 주소 하나로 덮어쓰게 한다. 루프백의 API 포트는 외부에 직접 열지 않는다.

OpenAI·OpenRouter 생성을 사용하려면 서버의 `TO_THE_X_PAID_JOURNEYS`에 승인한 여정 토큰을 쉼표로 구분해 등록하고, `TO_THE_X_PAID_STORY_DAILY_LIMIT`에 양의 정수 한도를 설정한다. 여정 토큰은 여정을 시작한 브라우저의 해당 출처 저장소에 있는 `to-the-x:journey` 값이다. 토큰을 운영 환경 파일에만 보관하고 공개하지 않는다. 탐사와 실험실은 전체 UTC 일일 한도를 공유한다. 전체 한도를 승인된 여정 수로 나누고 소수점 이하는 버린 값을 여정별 한도로 쓴다. 전체 한도는 승인 여정 수 이상이어야 한다. 검증을 마친 요청은 제공자 호출 직전에 차감되며 서버를 다시 시작해도 사용량이 유지된다. 같은 데이터 경로에 이야기 생성 서버를 하나만 실행한다.

Ollama도 승인된 여정 토큰에서만 생성한다. 서버의 `TO_THE_X_OLLAMA_JOURNEYS`에 토큰을 등록하고, 여정별 UTC 일일 한도를 `TO_THE_X_OLLAMA_STORY_DAILY_LIMIT`로 조정할 수 있다. 기본 한도는 10회이며 사용량은 서버 재시작 후에도 유지된다.

## 생성 계약

`POST /api/experiments/event-composition/story`는 `draft`(템플릿 없는 설정), `selection`, 선택적인 `player`를 받는다. [조합 계산](../experiments/event-composition/brief/compose-brief.ts)이 장소·맥락·고정 효과를 만들고 [지침](event-brief/create-messages.ts)과 [동적 출력 규격](event-brief/create-schema.ts)을 한 요청에 전달한다. 도입·선택·모든 활성 결말을 함께 생성하며, 모델은 실제 효과를 변경할 수 없다.

`POST /api/game/exploration/story`는 게임 엔진이 만든 대기 중인 탐사 사건을 받는다. [게임 연결](exploration-story.ts)이 실제 재고·현재 상태·고정 효과를 같은 생성기에 전달하며, 등록된 OpenAI `gpt-6-luna`를 사용한다. 행성별 발생 확률과 결과 추첨값은 LLM 입력에서 제외한다. 선택 예약·턴 종료·저장 처리는 [게임 규칙](../game/exploration.md)이 담당한다.

선택지 수에는 마지막 무시를 포함한다. 선택 ID·순서·개수, 선택별 활성 결과의 정확한 커버리지, 한국어와 동일 선택문을 검증한다. [공통 효과 엔진](../game/events/README.md)이 준비한 모든 분기의 잔량·용량·한도를 검산한다. 결과에는 모델이 만든 문장을 그대로 보존하고 확정 효과를 붙인다. JSON 파싱·스키마 검사만 하며 문장 자동 교정·검토 모델·품질 재시도는 없다. 서사적 인과관계는 코드 검증 결과와 구분해 원문 읽기로 평가한다.

클라이언트 취소·연결 종료·서버 제한 시간은 제공자 요청에 전달한다. 동시 작업은 하나로 제한한다. 실패 응답은 기존 오류 코드만 반환하며 키와 제공자 원문 진단은 브라우저에 노출하지 않는다.

## 이전 실험

`event-story/generate-story.ts`의 템플릿 기반 다단계 생성은 과거 평가와 테스트의 호환성을 위해 남겨 둔 구현이며 현재 HTTP 경계에서 사용하지 않는다.
