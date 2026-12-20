# Castline Vercel 배포

[Deploy Castline](castline-vercel-deploy.yml)은 PR에서 임시 Postgres로 대결방을 검증합니다.
수동 실행에서는 `dev`가 Preview, `main`이 Production을 배포합니다. Production은 새 배포 주소에서 결투 검증이 통과한 뒤 도메인을 연결합니다.

## 프로젝트 설정

- Vercel에 저장소 루트를 기준으로 Castline 프로젝트를 만들고, Git 자동 배포를 끕니다. GitHub Actions 변수 `CASTLINE_VERCEL_PROJECT_ID`에 프로젝트 ID를 등록합니다.
- Vercel은 새 프로젝트의 첫 배포를 Production으로 분류하므로 첫 실행은 `main`의 Production에서 시작합니다. 프로젝트에서 **Auto-assign Custom Production Domains**를 끄면 이후에도 검증을 통과한 배포만 Production 도메인에 연결할 수 있습니다. [Vercel 도메인 동작](https://vercel.com/docs/domains/working-with-domains/deploying-and-redirecting)
- 기존 저장소 시크릿 `VERCEL_TOKEN`에 해당 Vercel 프로젝트의 배포 권한이 필요합니다.
- GitHub 환경 `castline-preview`, `castline-production` 각각에 `CASTLINE_DATABASE_URL`을 등록합니다. Postgres의 직접 연결 주소가 필요합니다. Neon을 쓰면 주소 호스트 이름에 `-pooler`가 없는 연결입니다. Preview와 Production에는 별도 DB 또는 Neon 브랜치를 연결합니다.
- Vercel Deployment Protection이 켜진 대상에는 해당 GitHub 환경에 Vercel 프로젝트의 `VERCEL_AUTOMATION_BYPASS_SECRET`을 등록합니다.

[스키마](../../apps/castline/deploy/schema.sql)는 배포 전에 적용합니다. 연결 역할에는 최초 스키마와 테이블을 만들 권한이 필요합니다. 방 저장소는 같은 DB를 연결해도 Preview와 Production을 분리합니다. 방 TTL은 기존과 같이 대기 중 약 5분, 경기 기록이 있으면 약 12시간입니다. 만료된 방은 곧바로 조회에서 제외되며, 다음 방 생성 시 삭제됩니다.
