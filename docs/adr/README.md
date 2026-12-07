# 아키텍처 결정 기록 (ADR)

바꾸기 비싼 결정을 왜 그렇게 정했는지 남기는 문서다. 결정은 유지보수자가 하고, 결정한 것만 기록한다.

- 파일 이름: `번호-제목.md` (예: `0001-app-form.md`)
- 한 번 채택한 기록은 고치지 않는다. 결정을 바꾸면 새 기록을 쓰고, 옛 기록의 상태를 "대체됨 (00NN)"으로 바꾼다.
- 내용: 상태, 상황, 선택지, 결정, 이유, 결과

| 번호 | 결정 | 상태 |
|---|---|---|
| [0001](0001-app-form.md) | 모든 직원 PC에 같은 앱, 웹 접속은 예비 | 일부 대체됨 (0007) |
| [0002](0002-data-owner.md) | 호스트 PC 한 대가 DB를 갖고, 호스트는 파일로 넘긴다 | 채택 |
| [0003](0003-login-access.md) | 로그인: 기기 승인(요청형) + 직원 PIN | 채택 |
| [0004](0004-host-discovery.md) | 호스트 찾기: 주소 입력 + 기억, 포트 47800 고정, 자동 찾기는 나중 | 일부 대체됨 (0029) |
| [0005](0005-storage.md) | 저장소: SQLite + sqlx, 구조 변경은 자동 적용 + 사전 백업 | 채택 |
| [0006](0006-crate-layout.md) | 코드 나누기: 업무 규칙 crate(`crates/domain`) + 앱 crate(`src-tauri`) | 일부 대체됨 (0023) |
| [0007](0007-app-only-access.md) | 앱으로만 접속 (0001의 웹 예비 대체) | 채택 |
| [0008](0008-http-json-sse.md) | 화면과 서버의 대화: HTTP + JSON 요청, SSE 변경 알림 | 채택 |
| [0009](0009-frontend.md) | 화면 기술: React + Vite, 한 번에 그리는 줄 수 제한 | 채택 |
| [0010](0010-distribution.md) | 배포와 업데이트: 설치판 + 완전 포터블판, 출시는 서명 필수, 버전 번호로 호환 판단 | 채택 |
| [0011](0011-backup.md) | 백업과 복원: 자동 백업(하루·종료·작업 직전), 두 번째 위치, 통째 복원 | 채택 |
| [0012](0012-skeleton.md) | 뼈대: TypeScript·앱 내장 화면·TanStack Query·React Compiler·ts-rs, just check, GitHub Flow, CI 경로 제한, Dependabot·cargo-deny | 일부 대체됨 (0013, 0020) |
| [0013](0013-defer-dependabot.md) | Dependabot 버전 업데이트는 출시 준비 때 붙인다 (0012의 일부 대체) | 채택 |
| [0014](0014-staff-login.md) | 직원 확인 구현: argon2 PIN 해시, DB 세션, 잠금 값 | 채택 |
| [0015](0015-date-time-crate.md) | 날짜·시각은 time crate로 다룬다 (chrono 관리 중단) | 채택 |
| [0016](0016-lottery-random.md) | 추첨 난수: 멈춤 순간의 OS 난수 시드 + 직접 만든 SplitMix64·피셔-예이츠 섞기 | 채택 (0017에서 대상·자리 수 보완) |
| [0017](0017-priority-allocation.md) | 우선 배정: 기관이 만드는 사유 목록 + 사유마다 배정 방식(지금은 자리 보장), 신청마다 표시 | 채택 |
| [0018](0018-save-dialog.md) | 결과 명단 파일은 받는 PC에서 앱(Rust)이 저장 창을 띄워 저장한다 (tauri-plugin-dialog) | 채택 |
| [0019](0019-website.md) | 웹사이트는 이 저장소의 site/에 두고 GitHub Actions로 Pages에 올린다 (공개 배포는 출시 준비 때) | 채택 |
| [0020](0020-split-ci-jobs.md) | 앱 검사는 작업 셋(화면, 의존성, Rust)으로 나눠 함께 돌리고, 하나가 실패하면 나머지를 멈춘다 (0012의 일부 대체) | 일부 대체됨 (0022, 0024) |
| [0021](0021-run-mode.md) | 실행 모드(호스트/접속)는 처음 한 번 고르고 기억, 관리자 PIN으로 바꾸고, 남은 DB는 두고, 호스트에 닿지 않아도 대신 호스트가 되지 않는다 | 채택 |
| [0022](0022-apt-deb-cache.md) | CI의 Tauri 시스템 패키지는 받은 .deb를 공식 캐시에 보관, 키는 받을 파일 이름(판 포함)의 해시, main에서만 저장 (0020의 일부 대체) | 채택 |
| [0023](0023-code-layout.md) | 코드 나누기: `app/`(launcher·server·domain·ui)와 `site/`, server 안은 기능별 폴더와 handler·service·repository, 의존은 한 방향 (0006의 일부 대체) | 일부 대체됨 (0025, 0026, 0028) |
| [0024](0024-ci-changed-paths.md) | 앱 검사는 PR에서 바뀐 영역(화면, Rust)만 돌리고, Rust 의존성 검사는 main에서만, 작업 이름에 검사 대상을 적는다 (0020의 일부 대체) | 채택 |
| [0025](0025-domain-concept-folders.md) | domain은 개념마다 폴더 하나에 코드와 테스트를 모으고, 폴더 밖 파일은 목차만 둔다 (0023의 일부 대체) | 채택 |
| [0026](0026-server-feature-dependencies.md) | server 기능끼리 부르는 방향을 한 표로, handler는 부르지 않고 접속 기록 남기기는 공통층에 (0023의 일부 대체) | 채택 |
| [0027](0027-api-docs.md) | 서버 API 명세는 utoipa로 코드에서 만들고 openapi.json을 커밋, /docs(Swagger UI)는 개발 빌드에서만, ts-rs는 그대로 | 채택 |
| [0028](0028-ui-feature-boundaries.md) | ui의 층 방향, 기능별 `index.ts` 공개 표면, 기능끼리 부르는 방향 표, 통신·앱 명령 단일 창구를 정하고 ESLint로 막는다 (0023의 일부 대체) | 채택 |
| [0029](0029-tls.md) | PC 사이 통신 암호화: 직접 만든 인증서를 기기 승인 번호로 확인, 접속하는 PC의 앱 안에 암호화 통로, 인증서와 키는 DB에, 다른 PC는 포트 47801 (0004의 일부 대체) | 채택 |
