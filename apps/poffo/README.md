# Poffo

Puppet의 Solid 컴포넌트를 직접 사용하는 서비스 앱이다. Poffo 자체는 Shadow DOM을 사용하지 않는다. Editor·Studio·Viewer는 하나의 문서와 undo/redo를 공유한다. 라우트·헤더·파일 입출력·복구 저장·추적 설정은 앱이, 편집 패널·변환·문서 포맷·플레이어는 `@winter-love/puppet`이 제공한다. [구현 계약과 이전 계획](docs/migration-plan.md)을 따른다.

## 개발

저장소 루트에서 `pnpm --filter @winter-love/poffo dev`로 실행한다. 개발 서버는 기존 캐릭터 예제를 제공하고, 프로덕션 편집기는 빈 문서 또는 복구 문서로 시작한다. 웹의 `/`는 소개 페이지이며 데스크톱 앱은 편집기를 바로 연다. `/editor`, `/studio`, `/viewer`, `/converter`를 직접 열 수 있다.

macOS 데스크톱 앱은 `pnpm --filter @winter-love/poffo dev:desktop`으로 실행하고, 설치 파일은 `pnpm --filter @winter-love/poffo build:desktop:mac`으로 만든다. Windows NSIS 설치 파일은 Windows에서 `pnpm --filter @winter-love/poffo build:desktop:windows`로 만든다. 두 macOS 아키텍처와 Windows x64 빌드는 수동 실행 가능한 [데스크톱 빌드 워크플로](../../.github/workflows/poffo-desktop-build.yml)에서 각각 내려받을 수 있다.

`pnpm exec turbo run build --filter=@winter-love/poffo...`는 공개 패키지 산출물을 먼저 만들고 앱을 빌드한다. 출력은 `dist`다. 타입·lint 검사는 [앱 스크립트](package.json), 프로덕션 브라우저 검사는 [Playwright 구성](playwright.config.ts)을 따른다.

Node 백엔드에 GUI·CLI를 함께 연결하려면 `node apps/poffo/bin/poffo.mjs dev` 또는 빌드 후 `start`를 사용한다. CLI·MCP·제작 레시피와 스킬은 [CLI 사용법](src/cli/README.md), 구현 상태와 남은 배포 작업은 [CLI 지원 계획](docs/cli-plan.md)에 정리했다.

## 색 테마

웹에서는 에디터의 메인 메뉴 → **색 테마**, 데스크톱에서는 **보기 → 색 테마**에서 UI 색상을 변경한다. 변경 중에는 즉시 미리보기하고,
오류색·경고색과 알림 배경도 함께 미리보기한다. 적용한 설정은 이 브라우저에 저장한다. 취소·닫기·Esc는 변경을 되돌린다.
테마는 모델 문서나 문서의 실행 취소 기록에 포함되지 않는다.
색상 변수 계약은 [Puppet 디자인 문서](../../packages/puppet/DESIGN.md#visual-language)를 따른다.

## 문서와 복구

공유 문서와 이력은 [공통 모델 백엔드](src/backend/create-model-backend.ts#L11)가 소유한다. 브라우저 단독 모드는 로컬 바인딩을, Node 연결 모드는 원격 바인딩을 사용한다. 화면 이동은 복사·재로드·저장 완료를 요구하지 않는다. 임시 키폼 변경은 Editor 내부에 보관하며 선택 키폼에 저장할 때만 공유 문서에 반영한다.

브라우저 단독 모드는 기존 Editor IndexedDB 이름과 탭별 sessionStorage 키를 유지한다. Viewer의 별도 문서 DB는 읽지 않는다. 이전 URL의 `session` 쿼리는 제거하며 문서 선택에 사용하지 않는다. Studio 설정은 기존 모델 signature·파라미터 호환 검사를 유지한다.

브라우저의 복구 저장은 완료된 변경을 순서대로 처리한다. 실패해도 화면 이동·메모리상 문서는 유지되며 다음 변경에서 다시 저장한다. 탭 종료 전에 비동기 쓰기가 완료된다는 보장은 없으므로 파일 백업은 JSON 내보내기를 사용한다. 다른 origin의 브라우저 저장소는 자동 이전하지 않는다.

## 배포

GitHub Actions만 배포 경로로 사용한다. PR 검증은 자동 실행하지만 배포는 자동 실행하지 않는다. Pomo와 같은 브랜치·환경 분리를 따른다.

[Deploy Poffo](../../.github/workflows/poffo-deploy.yml)의 수동 실행에서 브랜치와 `environment`를 고른다.

| 배포      | 소스 브랜치 | `environment` | Vercel 환경 |
| --------- | ----------- | ------------- | ----------- |
| 개발 확인 | `dev`       | `dev`         | Preview     |
| 운영 공개 | `main`      | `production`  | Production  |

운영에 공개할 변경은 먼저 `main`에 반영한다. 각 배포는 표에 적힌 브랜치와 환경을 함께 선택해야 시작한다. 개발 배포는 Vercel이 반환하는 Preview URL을 사용하며, 개발 전용 커스텀 도메인은 이번 변경에서 추가하지 않는다.

PR 검증 작업은 배포 자격 증명과 OIDC 발급 권한 없이 실행한다. 수동 배포는 GitHub 환경의 브랜치 제한과 소유자 승인을 거친 뒤, Vercel의 `poffo-preview-ci` 또는 `poffo-production-ci` 정책에서 Poffo 프로젝트에 한정된 단기 토큰을 발급받는다. 각 정책은 이벤트, 워크플로, 브랜치, GitHub 환경을 함께 확인한다. 프리뷰 정책의 환경 변수 읽기 권한은 비운영 범위이며, Vercel의 배포 쓰기 권한은 프로젝트 범위다. 개발 배포는 Vercel Preview에 구성한 Neon 데이터베이스와 Auth URL을 사용한다.

두 배포 모두 코드·타입·단위·통합 테스트와 빌드를 검사하고, 해당 Vercel 환경의 설정으로 만든 산출물에 브라우저 검사를 수행한다. 운영 배포는 `--prod --skip-domain`으로 배포한 뒤 원격 경로·자산 응답을 확인하고 승격한다. 개발 배포는 `--environment=preview`를 사용한다. 배포 URL과 커밋 SHA는 Actions 요약에 기록한다.

- Vercel 프로젝트: `poffo`. 프로젝트·팀 식별자는 워크플로에서 명시한다.
- 배포 인증: [Vercel CLI OIDC](https://vercel.com/docs/cli/oidc) 정책 두 개를 [배포 워크플로](../../.github/workflows/poffo-deploy.yml)의 수동 작업에 지정한다.
- Root Directory: `apps/poffo`, 루트 밖 공용 소스 접근 허용, Node 24.x.
- 빌드·출력·라우트·Git 자동 배포 비활성화: [vercel.json](vercel.json).
- CLI는 [Vercel의 모노레포 지침](https://vercel.com/docs/monorepos)에 따라 저장소 루트에서 실행한다. [build](https://vercel.com/docs/cli/build) 후 [prebuilt 배포](https://vercel.com/docs/cli/deploy)를 사용한다.

운영 배포를 승격한 뒤 `https://poffo.io/`와 `https://poffo.io/api/health`의 HTTPS 응답을 확인한다.

## Companion API

Vercel 프로젝트의 [API 함수](src/server/companion/vercel.ts)가 `/api/v1`의 이메일 인증, 대화, 로그아웃을 처리한다. Android 앱은 기본으로 `https://poffo.io/api`를 사용한다. 검증용 APK는 빌드 시 `POFFO_COMPANION_API_ORIGIN`에 테스트 주소를 지정한다.

`/admin`은 이메일 인증을 마쳤고 Poffo의 Neon Auth에서 `admin` 역할을 받은 계정이 사용할 수 있다. Neon 콘솔의 **Auth → Users**에서 역할을 관리한다. 배포 전에 같은 DB에 [모델 설정](neon/migrations/002-companion-model-settings.sql), [모델 우선순위](neon/migrations/003-companion-model-priority.sql), [사용자 한도](neon/migrations/004-companion-daily-limits.sql) 마이그레이션을 순서대로 적용한다.

대화는 저장한 모델을 우선순위대로 시도한다. 서버에 키가 설정된 제공자만 선택할 수 있으며, **서버 기본값으로 되돌리기**는 환경 변수로 지정한 모델 한 개를 사용한다. 사용자 한도에는 전체 기본값과 계정별 일일 한도 또는 무제한을 저장할 수 있다. 첫 요청부터 24시간을 기준으로 사용자 메시지 한 건을 한 번만 집계하며, 제공자별 한도는 실제 호출에 별도로 적용한다.

Vercel의 대상 환경에 아래 값을 설정한 뒤 배포한다. `neon deploy`에서 생성한 환경 변수를 Vercel 환경에도 설정한다.
DB에 [요청 제한 마이그레이션](neon/migrations/001-companion-rate-limits.sql)을 적용하고 Neon Auth의 Trusted Domains에 앱이 호출할 HTTPS 출처를 등록한다.

배포 전에 [Neon 마이그레이션 디렉터리](neon/migrations)의 미적용 SQL을 번호 순서대로 적용한다. [세션 검증 용량 분리](neon/migrations/022-companion-session-admission.sql)와 [대화 보관함 상한](neon/migrations/023-companion-conversation-archive-limits.sql)도 포함한다. 대화 보관함은 계정당 대화 키 128개, 대화 10,000턴, 본문 32 MiB까지 저장한다. 기존 대화는 보존하며 대화방 초기화로 해당 방의 턴과 본문 용량을 반환한다.

[음성 보관함 상한](neon/migrations/024-companion-voice-archive-limits.sql)은 계정당 기존 음성과 화자별 음성 합계 1,024개, 128 MiB를 적용한다. 생성 전에 저장 공간을 예약하고 저장할 때 실제 음성 크기로 바꾼다. 상한에 도달해도 저장된 음성은 계속 재생할 수 있다.

[인증 코드 발송 대기열](neon/migrations/026-companion-otp-dispatch.sql)은 Neon Auth의 이메일 인증 여부로 신규 발송과 재로그인을 집계한다. 시간당 일반 발송 120건과 예약 발송 30건을 공유한다. 기존 이메일을 새 기기에서 사용하면 재로그인으로 집계하며, 예약분은 이전 인증에서 발급한 증명이 이메일과 일치할 때 사용할 수 있다. 메일함당 발송은 시간당 5건, 성공한 발송 뒤 재전송 대기는 60초, 이메일별 코드 확인은 10분에 5회로 제한한다. 코드 발급과 확인은 Neon Auth가 담당한다.

대기열은 일반 90건과 예약 자격 30건까지 접수하며 대기표는 2시간 후 만료된다. 발송 가능한 요청을 접수 순서대로 처리한다. 발송 제공자가 한도를 명시적으로 반환하면 기존 대기표를 한 번만 다시 처리할 수 있다. 결과가 확정되거나 발송 예약이 만료되면 수신 주소를 지운다. 관리자는 `GET /api/v1/admin/otp-delivery`에서 현재 제한 시간대의 발송 집계와 대기 건수를 확인할 수 있다.

Production의 [Vercel 예약 작업](vercel.json)은 1분마다 `/api/v1/internal/otp-delivery`를 호출한다. 1분 간격은 Vercel Pro 또는 Enterprise가 필요하다. 대기열을 사용하려면 `CRON_SECRET`과 배포 환경을 확인할 수 있는 Vercel 시스템 환경 변수가 필요하다. 별도 발송 워커를 연결해 프리뷰에서 대기열을 검증할 때는 `COMPANION_OTP_EXTERNAL_WORKER=true`를 설정한다.

장기 기억을 사용하려면 같은 DB에 [장기 기억 마이그레이션](neon/migrations/005-companion-memory.sql)을 적용한다. 포포는 [대화 압축](../poffo-companion/src/features/conversation/cloud.ts) 요청에서 계정별 기억을 추출하고, 같은 내용이 있으면 저장을 건너뛴다. [정기 정리](vercel.json)는 수정된 기억을 검토하고 아직 벡터가 없는 기억의 임베딩을 다시 시도한다.

[대화 압축 설정 마이그레이션](neon/migrations/006-companion-compaction-settings.sql)을 적용하면 **관리자 → 대화 모델 → 대화 압축**에서 기준을 바꿀 수 있다. 기본은 입력 토큰이 모델 한도의 65%에 도달할 때다. 테스트할 때는 **완료된 대화 횟수**를 선택해 최소 3회로 설정할 수 있다. 변경한 기준은 앱에 다음 클라우드 답변부터 전달되며, 최근 두 번의 대화는 원문으로 유지된다.

[장기기억 삭제 마이그레이션](neon/migrations/007-companion-memory-deletions.sql)을 배포 전에 같은 DB에 적용한다. 사용자는 **계정 → 장기기억**에서 자기 기억을 삭제할 수 있다. 삭제하면 내용, 근거, 검색 벡터를 지우고, 이전 대화 압축에서 같은 기억을 다시 저장하지 않도록 해시와 삭제 시각을 남긴다.

[장기기억 상한 마이그레이션](neon/migrations/008-companion-memory-capacity.sql)을 배포 전에 적용한다. 계정별 활성 기억을 100개까지 저장한다. 한도에 도달하면 한 번의 대화 압축에서 중복과 종료를 각각 판단한 뒤, 중복은 병합하고 사용자가 더 이상 필요 없다고 확인한 항목은 보관 처리한다. 정리할 근거가 없으면 기존 기억을 유지하고 새 항목을 건너뛴다.

이전 한도를 PO로 옮기려면 배포 전에 마이그레이션을 한 번 적용한다. 기존 한도 1회는 3 PO로 환산하고, 이후 채팅 요청은 확인된 API 사용량을 $1당 10,000 PO로 정산한다. [PO 마이그레이션](neon/migrations/011-companion-po.sql)

별도 설정이 없는 계정의 기본 일일 한도는 5,000 PO다. 관리자 화면의 저장 범위를 넓히려면 배포 전에 다음 마이그레이션을 적용한다. [PO 한도 범위 마이그레이션](neon/migrations/012-companion-po-limit-range.sql)

[PO 정산 마이그레이션](neon/migrations/013-companion-po-precision.sql)을 배포 전에 적용한다. 요청 한 건의 비용을 합산한 뒤 0.01 PO 미만의 나머지를 버려 한도에서 차감하고, 원래 비용은 별도로 합산한다.

[인증 코드 발송 마이그레이션](neon/migrations/014-companion-code-deliveries.sql)을 배포 전에 적용한다. 발송 중인 요청과 성공한 발송을 구분해 이메일 재요청을 처리한다.
[인증 코드 발송 자격 마이그레이션](neon/migrations/025-companion-otp-admission.sql)을 적용하면 인증을 마친 브라우저와 Android 앱에 같은 이메일의 발송 자격을 30일간 부여한다. 시간당 전체 발송은 150건이며, 처음 120건을 모두 사용한 뒤에는 발송 자격을 가진 기기만 남은 용량을 쓸 수 있다. 로그아웃 시 세션은 제거되며 해당 기기의 발송 자격은 만료일까지 유지된다. 로그인에는 새 이메일 인증 코드가 필요하다.

[목소리 목록 마이그레이션](neon/migrations/016-companion-voice-catalog.sql) 이후 [한국어 목소리 등록 마이그레이션](neon/migrations/019-companion-starter-voices.sql)을 적용하면 **설정 → 음성 → 목소리**에 Fish Audio의 하윤·혜진·도현이 표시된다. 기존 `COMPANION_FISH_REFERENCE` 음성은 **루미**로 표시되며, 관리자가 기본 목소리를 지정하기 전까지 사용한다. 이 네 목소리의 미리듣기는 앱에 포함된 샘플을 재생한다. 관리자는 **관리자 → 음성 모델**에서 목소리를 추가하거나 선택 가능 여부를 바꿀 수 있다.

| 환경 변수                                                | 용도                                                |
| -------------------------------------------------------- | --------------------------------------------------- |
| `NEON_AUTH_BASE_URL`                                     | Companion 전용 Neon Auth URL                        |
| `DATABASE_URL`                                           | Neon Postgres 연결 주소                             |
| `CRON_SECRET`                                            | 장기 기억 정리와 인증 코드 대기열 작업 인증값       |
| `COMPANION_OPENAI_KEY`                                   | OpenAI 답변 및 장기 기억 임베딩 API 키              |
| `COMPANION_OPENAI_MODEL`                                 | OpenAI 모델 지정. 기본값은 `gpt-6-luna`             |
| `COMPANION_MODEL_PROVIDER`                               | `openai`가 기본값이며 `openrouter`로 전환할 수 있다 |
| `COMPANION_OPENROUTER_KEY`, `COMPANION_OPENROUTER_MODEL` | OpenRouter를 선택할 때 사용하는 키와 모델 ID        |

`GET /api/health`는 배포된 함수에 접근할 수 있는지 확인한다. 이메일 인증, 선택한 모델의 답변, 로그아웃은 Android 앱에서 확인한다.

## 외부 호스트

Solid 직접 사용은 필수 `ModelBinding`을 전달한다. DOM 호스트는 [Custom Element 연결·호환성](docs/editor-element.md)을 따른다. 헤더가 필요한 호스트는 상태·명령으로 직접 구성한다.
