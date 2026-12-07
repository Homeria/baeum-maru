# baeum-server

배움마루의 호스트 서버다. DB(SQLite), HTTP 서버, 백업, 실행 모드 파일, 호스트 넘기기를 맡는다. 호스트 PC의 앱(launcher)이 같은 프로세스에서 이 crate를 띄운다.

Tauri를 모른다. launcher는 `lib.rs`가 다시 내보낸 것(`serve`, `backup`, `handover`, `run_mode` 등)만 부른다. 업무 규칙의 계산은 `baeum-domain`이 하고, 여기서는 읽고 저장하고 HTTP로 주고받는다.

- 층과 기능 폴더: [ADR 0023](../../docs/adr/0023-code-layout.md)
- 기능끼리 부르는 방향: [ADR 0026](../../docs/adr/0026-server-feature-dependencies.md)
- 파일 안 모양(handler, repository, service…)과 테스트 자리: [conventions.md](../../docs/conventions.md) "모듈 파일 배치", "테스트"
- 요청은 HTTP + JSON, 변경 알림은 SSE: [ADR 0008](../../docs/adr/0008-http-json-sse.md)
- API 명세: [ADR 0027](../../docs/adr/0027-api-docs.md). 아래 "API 명세"

## 층

```mermaid
flowchart TB
    serve["serve.rs<br/>포트 열기"] --> router["router.rs<br/>주소 묶기, 버전·기기·로그인 확인 층"]
    router --> features["features/<br/>기능마다 폴더 하나"]
    features --> http["http/<br/>오류 응답, 쪽 나누기, 변경 알림, 버전"]
    features --> infra["infra/<br/>DB, 시계, 암호화, 백업 파일, 접속 기록 남기기"]
    http --> domain["baeum-domain"]
    infra --> domain
    features --> domain
```

화살표 방향으로만 부른다. `http/`와 `infra/`는 기능을 모르고, `infra/`는 HTTP도 모른다.

| 곳 | 맡는 것 |
|---|---|
| `lib.rs` | launcher가 쓰는 것만 다시 내보낸다 |
| `serve.rs` | 포트 47800을 열고, 요청 보낸 PC의 주소를 붙여 라우터로 넘긴다 |
| `router.rs` | 기능마다 `routes()`를 모으고 확인 층을 씌운다. CORS, 캐시 끄기. 개발 빌드의 `/docs` |
| `api_docs.rs` | API 명세 묶음. 모든 주소와 공통 오류 응답, 증표 방식(테스트와 `api-docs` 기능일 때만) |
| `features/` | 기능 하나의 요청 처리, SQL, 요청·응답 모양, 테스트 |
| `http/` | 오류 응답(`ApiError`, `ErrorCode`), 쪽 나누기, 변경 알림 보내기, 버전 확인 |
| `infra/` | DB 열기와 마이그레이션, 시계, 비밀·난수, 데이터 묶음, 백업 파일, 켤 때 DB 상태, 버전, 접속 기록 남기기 |
| `seed.rs`, `seed/` | 화면 확인용 더미 데이터(`dev-seed` 기능을 켤 때만) |
| `test_support/` | 여러 기능의 테스트가 함께 쓰는 도우미(테스트할 때만) |

## 요청이 지나는 길

```mermaid
flowchart LR
    req([요청]) --> version{"버전 확인<br/>/api/version은 바로"}
    version -- "기기 승인 요청" --> approval["devices 승인 요청"]
    version --> device{"승인한 기기?<br/>BR-K14"}
    device -- "처음 설정, 로그인, 실행 모드 허락" --> open["로그인 없이 받는 주소"]
    device --> session{"로그인?<br/>세션 확인"}
    session --> handler["기능의 handler"]
```

확인 층은 `router.rs`에 있고, 세션과 기기를 DB에서 찾는 일은 `features/auth/middleware.rs`가 한다.

## 기능 폴더

| 폴더 | 맡는 것 | service |
|---|---|---|
| `organization` | 기관 이름 | |
| `members` | 회원 | |
| `subjects` | 과목 | |
| `rooms` | 강의실 | |
| `instructors` | 강사 | |
| `priority_reasons` | 우선 배정 사유 | |
| `terms` | 학기 | |
| `courses` | 강좌, 새 학기 준비 | |
| `applications` | 신청, 신규 접수, 우선 배정 사유 붙이기 | 있음 |
| `lotteries` | 추첨, 선발 마감 | 있음 |
| `selection_results` | 선발 결과, 포기·연락, 추가 신청 | 있음 |
| `rosters` | 결과 명단, 출석부 Excel | |
| `auth` | 로그인, 세션, PIN 확인, 복구 코드, 로그인·기기 확인 미들웨어 | 있음 |
| `staff` | 직원 계정 | 있음 |
| `setup` | 처음 설정(첫 관리자) | 있음 |
| `devices` | 기기 승인 | |
| `access_logs` | 접속 기록 보기 | |
| `backups` | 백업, 복원, 두 번째 위치, 깨진 DB 복원 | 있음 |
| `handover` | 호스트 넘기기, 넘겨받기, 실행 모드 | 있음 |

폴더 안은 이렇게 둔다. 단순한 기능은 `service.rs`가 없다.

```text
features/members.rs        목차
features/members/
├── handler.rs             요청 주소(routes())와 요청 처리. 권한을 본다. #[utoipa::path]
├── dto.rs                 요청·응답 JSON 모양(ts-rs로 화면에, utoipa로 명세에), 칸 이름
├── repository.rs          SQL
├── service.rs             여러 표를 한 트랜잭션으로 다룰 때만
├── error.rs               기능 오류 enum
└── tests/                 handler.rs, repository.rs …
```

## 기능끼리 부르는 방향

모든 기능이 쓰는 `auth`의 로그인 확인은 뺐다. 표는 [ADR 0026](../../docs/adr/0026-server-feature-dependencies.md)에 있다.

```mermaid
flowchart LR
    applications --> members
    applications --> terms
    applications --> lotteries
    applications --> selection_results
    selection_results --> terms
    selection_results --> lotteries
    lotteries --> terms
    lotteries --> backups
    rosters --> terms
    rosters --> courses
    rosters --> members
    rosters --> selection_results
    courses --> terms
    backups --> courses
    handover --> auth
    handover --> backups
    devices --> auth
    staff --> auth
    setup --> staff
    setup --> organization
```

- 다른 기능의 `repository`, `service`, `dto`, `error`와 auth의 `middleware`만 부른다. `handler`는 부르지 않는다.
- 순환은 없어야 한다. 새 화살표를 만들면 ADR 0026의 표를 고친다.

## 새 기능을 더하는 순서

1. 이슈의 서버 스케치(주소, 요청·응답 모양, 오류, 규칙)를 정한다.
2. 규칙 계산은 `baeum-domain`에 먼저 만든다.
3. 마이그레이션(`migrations/`)으로 표를 만든다.
4. `features/<기능>.rs`와 `features/<기능>/`을 만든다. `dto.rs`에 요청·응답 모양을 `TS`, `ToSchema`와 함께, `repository.rs`에 SQL, `handler.rs`에 `routes()`와 요청 처리를 둔다.
5. `router.rs`의 맞는 층(로그인 필요, 로그인 없이, 기기 승인 전)에 `routes()`를 `merge`한다.
6. 요청 처리 함수에 `#[utoipa::path]`를 달고 `api_docs.rs`의 `paths(...)`와 `tags(...)`에 더한다.
7. 새 오류 코드는 `http/error.rs`의 `ApiError`와 `ErrorCode`에 더한다.
8. 테스트는 `features/<기능>/tests/`(작으면 `tests.rs`)에 둔다.
9. `cargo test`가 다시 쓴 `openapi.json`과 `app/ui/src/api/generated/`를 함께 스테이징한다.

## API 명세

요청 처리 함수의 `#[utoipa::path]`와 dto의 `ToSchema`에서 OpenAPI 명세를 만든다(ADR 0027).

- 파일: [`openapi.json`](openapi.json). 앱을 켜지 않고 읽거나 다른 도구에 넣을 때 쓴다. `just check`가 코드와 같은지 본다.
- 화면: `just dev`로 켜고 호스트를 고른 뒤 `http://localhost:47800/docs`. 배포 빌드에는 없다.
- 표시 다는 규칙: [conventions.md](../../docs/conventions.md) "모듈 파일 배치"

## 나중에 붙일 것

- **TLS(HTTPS)**: 포트를 여는 곳은 `serve.rs` 하나다. TCP 대신 TLS로 받게 바꾸고, 요청 보낸 PC의 주소(호스트 자신인지 확인, BR-L6)는 그대로 붙여 준다(ADR 0003의 7단계).

## 검사

```sh
cargo test -p baeum-server                     # 이 crate만
cargo test -p baeum-server --features dev-seed # 더미 데이터 테스트까지
just check                                     # 마칠 때 검사
```
