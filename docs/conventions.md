# 코드 규칙

코드를 쓸 때 지키는 규칙이다. 도구가 정해 주는 것은 도구에 맡기고, 여기에는 사람이 지켜야 하는 것만 적는다.

## 도구에 맡기는 것

- 줄바꿈, 들여쓰기, 띄어쓰기: Rust는 rustfmt, 화면은 Prettier
- Rust 이름: 함수·변수 `snake_case`, 타입 `CamelCase`, 상수 `SCREAMING_SNAKE_CASE` (컴파일러가 경고한다)
- TypeScript 이름: 함수·변수 `camelCase`, 부품·타입 `PascalCase`

## 이름

- 코드 식별자는 영어로 쓰고 [용어집](domain/GLOSSARY.md)의 영어 이름을 따른다. 예: 신청 `Application`, 대기 순번 `WaitlistPosition`
- 용어집에 없는 업무 용어가 필요하면 용어집에 먼저 추가한다.

## 주석 언어

- 주석과 문서 주석은 한국어로 쓴다.
- 기술 용어는 억지로 번역하지 않는다. 예: 트랜잭션, `Result`
- 화면 문구, 오류 문구, 로그 메시지도 한국어로 쓴다.

## 문서 주석

Rust는 rustdoc 관례, 화면은 TSDoc 관례를 따른다.

- 무엇인지 한두 문장으로 쓴다. 이름을 다시 말하지 않는다.
- 매개변수와 반환값을 따로 나열하지 않는다. 타입이 선언에 보인다.
- 필요할 때만 절을 쓴다.
  - `# Errors`: 오류를 돌려주는 경우와 그 오류
  - `# Panics`: 멈출 수 있는 경우
  - `# Examples`: 쓰는 예. `cargo test` 때 실제로 실행된다.
- 업무 규칙, ADR, 실험 번호는 문장 끝에 붙이지 않고 따로 한 줄로 쓴다: `BR-A6: 조건`
  - 문서 주석 안에서는 대괄호를 쓰지 않는다. 마크다운이 `[BR-A4]: 한단어`를 링크 정의로 읽어 줄이 사라진다.
- TSDoc의 `@param`은 타입만으로 뜻이 보이지 않을 때만 쓴다.

어디에 다는가:

| 위치 | 규칙 |
|---|---|
| `app/domain`의 공개 항목(`pub`) | 모두 단다. 검사 도구가 강제한다 |
| `app/server`의 `lib.rs`가 앱에 내놓는 것 | 단다 |
| `app/ui/src/components/`, `app/ui/src/api/`, `app/ui/src/lib/`에서 내보내는 것 | 단다 |
| 그 밖의 `app/server`, `app/launcher`, `app/ui/src/features/` | 이해하기 어려운 곳에만 단다 |

```rust
/// 회원이 이 강좌에 신청할 수 있는지 확인한다.
///
/// 학기 설정에서 켠 규칙만 검사하고, 어긴 규칙을 모두 모아 돌려준다.
///
/// BR-A6: 규칙을 어겨도 사유를 적으면 예외로 받을 수 있다.
///
/// # Errors
///
/// 하나라도 어기면 [`RuleViolations`]를 돌려준다.
/// - BR-A1: 수업 시간 겹침
/// - BR-A2: 같은 과목 중복
/// - BR-A3: 최대 신청 개수 초과
pub fn check_rules(/* … */) -> Result<(), RuleViolations> { /* … */ }
```

```rust
/// 버전 문자열에서 호환 번호(앞 두 자리)를 꺼낸다.
///
/// ADR 0010: 앞 두 자리가 같으면 호환된다.
///
/// # Errors
///
/// 숫자 세 개(`0.1.0`)가 아니면 [`VersionError`]를 돌려준다.
///
/// # Examples
///
/// ```
/// use baeum_domain::Compat;
///
/// assert_eq!(Compat::parse("0.3.7").unwrap(), Compat::parse("0.3.0").unwrap());
/// ```
pub fn parse(version: &str) -> Result<Compat, VersionError> { /* … */ }
```

```tsx
/**
 * 회원 목록 한 페이지를 받는다.
 *
 * @param query 이름, 연락처 뒷자리, 회원번호 중 아무거나. 빈 글자면 전체.
 */
export function fetchMembers(query: string, page: number): Promise<MemberPage> { /* … */ }
```

```rust
// 피할 것:
/// 신청을 확인하는 함수.          (이름을 다시 말할 뿐)
/// # Arguments                    (Rust에서 쓰지 않는 칸)
/// # Returns
/// 시간이 겹치면 거절한다 (BR-A1). (규칙 번호를 문장 끝에)
```

## 인라인 주석

- 단답형으로 쓴다.
- 코드가 무엇을 하는지는 쓰지 않는다.
- 업무 규칙, ADR, 실험 번호는 별도 줄로 쓴다: `// [BR-A4]: 조건` (일반 주석은 마크다운이 아니라 대괄호를 쓴다)
- 줄 끝 주석은 쓰지 않는다.
- 주석 처리한 코드는 남기지 않는다.

```rust
// [실험 01]: 확인부터 쓰기 잠금
let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;

// 앞자리 0 보존
sheet.write_string(row, 0, &member.member_no)?;

// [BR-A4]: 같은 강좌 중복 신청 금지
if existing.iter().any(|a| a.course_id == course.id) {
    return Err(ApplyError::Duplicate);
}
```

```tsx
// [실험 03]: 조합 중 Enter 무시
if (e.nativeEvent.isComposing) return;
```

```rust
// 피할 것:
// 트랜잭션을 시작한다
let mut tx = pool.begin().await?;
let count = members.len(); // 회원 수
```

## TODO

이슈 번호를 반드시 붙인다.

```rust
// TODO(#12): 초성 검색
```

## 테스트

- 업무 규칙 테스트는 이름 앞에 규칙 번호를 붙인다: `br_a1_…`. 실패하면 어느 규칙인지 바로 보이고, `cargo test br_a1`로 그 규칙만 돌릴 수 있다.
- 규칙마다 허용 예와 거부 예를 하나 이상 만든다.
- 데이터는 지어낸 것만 쓴다. 가짜인 게 바로 보이는 값을 쓴다. 예: `회원1`, `010-0000-0001`
- 기능 폴더의 테스트는 그 기능 폴더의 `tests`에 둔다. 요청 처리와 SQL 테스트를 합쳐 300줄을 넘으면 `tests/handler.rs`, `tests/repository.rs`(service가 있으면 `tests/service.rs`)로 나누고, 그보다 작으면 `tests.rs` 하나에 `mod handler { … }`, `mod repository { … }`로 둔다. `repository/`·`service/` 아래 하위 파일의 테스트는 같은 이름으로 둔다(`service/changes.rs`·`repository/changes.rs` → `tests/changes.rs`). 테스트가 같은 준비 도우미를 쓰면 service와 repository 테스트를 한 파일에 둬도 된다.
  - 테스트 파일은 시험할 파일 밖에 있으므로 필요한 `use`를 직접 적는다. 비공개 함수를 시험해야 하면 그 함수만 `pub(super)`로 연다.
- 기능 폴더가 아닌 곳(`infra/`, `http/`, `router.rs`, `serve.rs`, `seed.rs`)과 명단의 Excel 만들기(`features/rosters/xlsx/`)의 테스트는 파일마다 `<파일>/tests.rs`에 둔다(예: `infra/db.rs` → `infra/db/tests.rs`). 그 파일의 자식 모듈이라 `use super::*;`로 비공개 항목도 시험한다. Excel 테스트가 함께 쓰는 도우미는 `xlsx/test_support.rs`에 있다.
- 테스트를 기능 폴더의 `tests/`로 꺼내면 시험할 파일의 자식이 아니게 된다. 비공개 항목을 시험해야 하면 그 항목만 `pub(in crate::features::<기능>)`로 연다(`pub(super)`는 `tests`까지 닿지 않는다).
- domain의 테스트는 개념 폴더 안쪽 파일마다 `<파일>/tests.rs`에 둔다(예: `course/schedule.rs`의 `#[cfg(test)] mod tests;` → `course/schedule/tests.rs`). 그 파일의 자식 모듈이라 `use super::*;`로 비공개 항목도 시험한다. 폴더 구조는 ADR 0025.
- launcher의 테스트도 파일마다 `<파일>/tests.rs`에 둔다(예: `commands/save_file.rs` → `commands/save_file/tests.rs`).
- 요청 주소부터 DB까지 거치는 테스트는 그 기능의 `tests/handler.rs`(또는 `tests.rs`의 `mod handler`)에 둔다. 라우터에 요청을 직접 보내므로(`oneshot`) 요청 처리 함수를 공개하지 않아도 된다.
- 여러 기능의 테스트가 함께 쓰는 도우미는 `#[cfg(test)]`로 묶어 한곳에 둔다. 요청 보내기와 임시 DB 라우터는 `test_support/http.rs`, 더미 데이터 넣기는 `test_support/data.rs`, 임시 DB 열기는 `infra::db::open_temp`. 두 기능에서 같은 도우미가 생기면 옮긴다.
- crate의 `tests/` 폴더는 공개 API만으로 시험할 수 있을 때 쓴다.
- 화면 테스트는 Vitest로, 테스트할 파일 옆에 `이름.test.ts` 또는 `이름.test.tsx`로 둔다. 설명은 한국어 문장으로 쓴다: `test("빈 검색어는 싣지 않는다", …)`
- 화면은 순수 함수(계산, 변환)를 `*.test.ts`로, 공통 부품(`components/`)과 주요 화면 흐름은 DOM 동작 테스트(`*.test.tsx`)로 검증한다. 구현 세부가 아니라 사용자가 보는 역할(`role`), 라벨, 상태 문구와 실제 클릭·키보드 입력 기준으로 검증한다.

```rust
// course/schedule.rs
#[cfg(test)]
mod tests;

// course/schedule/tests.rs
use super::*;

#[test]
fn br_a1_rejects_overlapping_schedule() { /* … */ }

#[test]
fn br_a1_allows_back_to_back_schedule() { /* … */ }
```

## unwrap과 expect

- `unwrap()`은 쓰지 않는다. clippy `unwrap_used`가 막는다.
- `expect("무엇이 실패했는지")`는 앱을 처음 켜는 코드에서만 쓴다. 실패하면 어차피 켤 수 없는 곳이다.
- 요청 처리, 업무 규칙, DB 코드에서는 `expect`도 쓰지 않고 `?`로 넘긴다.
- 테스트와 문서 예제에서는 둘 다 쓴다.

## 오류 처리

- 업무 규칙 crate: 오류 종류를 enum으로 정의하고 `thiserror`로 만든다.
- 앱 crate: 요청 처리의 오류는 `ApiError` enum으로 모으고, axum `IntoResponse`로 JSON 응답을 만든다.
- 기능의 오류는 그 기능의 `error.rs`에 둔다. repository도 기능 오류를 바로 돌려줄 수 있다(`?`가 `From<sqlx::Error>`로 바꾼다). 기능 오류를 `ApiError`로 바꾸는 `From`은 handler에 둔다.
- 앱 시작 코드는 `Box<dyn Error>`로 돌려준다. `anyhow`는 쓰지 않는다.
- 내부 오류(DB, 파일)는 로그에만 남기고, 화면에는 일반 문구만 보낸다.

오류 응답 모양:

```json
{ "code": "DUPLICATE_COURSE", "message": "같은 학기에 같은 강좌가 있습니다", "rule": "BR-T3", "fields": [], "violations": [] }
```

- `code`: 영어 대문자. 한 번 정하면 바꾸지 않는다. 바꾸면 버전 둘째 자리를 올린다 (첫 출시 전에는 0.1.0 고정, ADR 0010).
- `message`: 직원에게 그대로 보여 줘도 되는 한국어 문장
- `rule`: 업무 규칙 위반일 때만. 아니면 `null`
- `fields`: 입력 칸이 형식에 맞지 않을 때(`INVALID_INPUT`) 틀린 칸을 모두 담는다. `{ "field": "memberNo", "message": "..." }`. 그 밖에는 빈 배열
- `violations`: 신청 규칙을 어겼을 때(`RULES_BROKEN`) 어긴 규칙을 모두 담는다. `{ "courseId": 3, "rule": "no_time_overlap", "otherCourseId": 1, "canOverride": true }`. 그 밖에는 빈 배열
- 상태 코드: 요청 모양이 틀림 400, 로그인 필요·화면 잠김·PIN이 틀림 401, 역할에 없는 일·계정이 잠겼거나 쓸 수 없음 403, 대상이 없음 404, 입력 칸이 틀림 422, 이미 있음·신청 규칙 위반·버전 다름 409, 내부 오류 500

## 로그와 개인정보

- 도구: `tracing`, 날짜별 파일은 `tracing-appender`
- 위치: 데이터 폴더의 `logs/`. 30일 지나면 지운다. 백업에 넣지 않는다.
- 기본 수준은 `info`, 문제를 찾을 때만 `debug`
- 회원 정보(이름, 연락처, 생년월일, 회원번호)는 로그에 쓰지 않는다. DB 내부 id를 쓴다.
- 요청 로그에는 경로만 남긴다. `?` 뒤의 검색어와 요청 본문은 남기지 않는다.
- 개인정보 필드는 디버그 출력에서 `***`로 찍히는 감싼 타입(`Personal<T>`)에 담는다. 회원이 처음 나오는 기능에서 만든다.
- 접속 기록(ADR 0003)은 로그 파일이 아니라 DB에 남긴다.

```rust
// 피할 것:
tracing::info!("신청 저장: {}", member.name);
// 이렇게:
tracing::info!(application_id = %id, "신청 저장");
```

## JSON

- 요청·응답 구조체에는 `#[serde(rename_all = "camelCase")]`를 붙인다. `member_no` → `memberNo`
- enum 값도 camelCase로 보낸다. `Waitlisted` → `"waitlisted"`
- 오류 `code`만 영어 대문자로 쓴다.

## 요청 주소

자원 중심(REST)으로 쓴다.

| 하는 일 | 모양 |
|---|---|
| 찾기·목록 | `GET /api/members?query=홍&page=2` |
| 하나 보기 | `GET /api/members/12` |
| 만들기 | `POST /api/members` |
| 고치기 | `PATCH /api/members/12` |
| 지우기 | `DELETE /api/members/12` |
| 만들기·고치기로 나타내기 어려운 동작 | 대상 아래 동사: `POST /api/courses/7/lottery` |

- 주소는 영어 복수 명사다. 여러 단어면 하이픈을 쓴다: `/api/priority-reasons`
- 이름은 용어집의 영어 이름을 따른다.
- `?` 뒤 검색 조건은 camelCase로 쓴다: `?pageSize=20`
- 목록 응답은 `{ items, total, page, pageSize }`다. `page`는 1부터, `pageSize`는 기본 20, 최대 100이다.
- 강의실처럼 많아야 수십 개인 목록은 쪽을 나누지 않고 `{ items }`로 전부 돌려준다.
- 숫자는 DB 내부 ID다. 회원번호(`member_no`)를 주소에 쓰지 않는다.
- 요청 로그에는 `?` 앞 경로만 남긴다(로그와 개인정보 참고).

## DB

| 대상 | 규칙 | 예 |
|---|---|---|
| 테이블 | 영어 복수, snake_case | `members`, `priority_reasons` |
| 컬럼 | snake_case | `member_no`, `birth_date` |
| 내부 ID | 모든 테이블에 `id INTEGER PRIMARY KEY` | |
| 다른 테이블 가리키기 | `대상_id` | `member_id`, `course_id` |
| 만든·고친 시각 | `created_at`, `updated_at` | |
| 마이그레이션 파일 | `sqlx migrate add`가 붙이는 시각 번호 | `20261115093000_create_members.sql` |

- 컬럼 이름과 Rust 필드 이름을 같게 둔다. JSON으로 나갈 때만 camelCase가 된다.
- 회원번호처럼 기관이 붙이는 번호는 내부 ID와 따로 둔다.
- ADR 0005: 한 번 배포한 마이그레이션 파일은 고치지 않는다. 바꿀 것이 있으면 새 마이그레이션을 더한다.

## 날짜와 시간

- 라이브러리는 `time`을 쓴다 (ADR 0015). ts-rs는 지원하지 않아서 화면 타입의 날짜 칸에 `#[ts(type = "string")]`(없을 수 있으면 `"string | null"`)을 적는다.
- DB에는 ISO 8601 글자로 저장한다. 글자 순서가 시간 순서와 같다.

| 값 | Rust 타입 | 저장 예 |
|---|---|---|
| 날짜만 (생년월일) | `time::Date` | `1950-03-01` |
| 시각 (접수 시각) | `time::OffsetDateTime` (늘 UTC) | `2026-11-15T00:30:00.123Z` |

- 시각은 UTC로 저장하고 화면에서 한국 시간으로 바꿔 보여 준다. 바꾸는 곳은 화면의 날짜 표시 함수 한 곳이다.
- 시각은 밀리초까지 저장한다. 같은 밀리초면 내부 ID가 작은 쪽이 먼저다. DB에 쓰는 글자는 `db::timestamp_text` 한 곳에서 만든다.
- 유효기간처럼 기관의 달력 날짜로 판단하는 값은 `clock::local_date`로 이 PC의 날짜를 얻는다.
- 날짜만 있는 값에는 시간대를 붙이지 않는다.

## 모듈 파일 배치

- `server.rs` + `server/` 폴더 방식을 쓴다. `mod.rs`는 쓰지 않는다. clippy `mod_module_files`가 막는다.
- 줄 수가 아니라 하는 일 단위로 나눈다. 같은 파일의 테스트는 길이에 세지 않는다.
- Rust 코드는 crate 셋이다(ADR 0023). 의존은 `launcher → server → domain` 한 방향이다.

| crate | 하는 일 |
|---|---|
| `app/domain` | 업무 규칙과 확인. DB와 HTTP를 모른다 |
| `app/server` | DB, HTTP 서버, 백업, 실행 모드 파일, 호스트 넘기기. Tauri를 모른다. 지도는 `app/server/README.md` |
| `app/launcher` | 창, 대화상자, 다시 켜기, 켤 때 갈라지기(`setup.rs`), 앱 명령(`commands/`), 접속 PC가 기억하는 것(`remote/`). 지도는 `app/launcher/README.md` |

- domain 안은 개념마다 폴더 하나다(ADR 0025). 여러 개념이 쓰는 값은 그 규칙을 정하는 개념에 두고, 어느 개념의 규칙도 아닌 값만 `shared/`에 둔다. 다른 개념의 항목은 `crate::course::Capacity`처럼 개념 경로로 가져오고, 개념 사이 의존은 ADR 0025의 표에 있는 것만 쓴다.
- server 안은 공통층과 기능 폴더로 나눈다. 부르는 방향은 `router → features → http, infra → domain`이다.

| 곳 | 하는 일 |
|---|---|
| `infra/` | DB 열기와 구조 변경, 공통 DB 도구, 시계, 암호화, 데이터 묶음, 백업 파일, 버전, 접속 기록 남기기. HTTP와 기능을 모른다 |
| `http/` | 오류 응답, 쪽 나누기, 변경 알림 보내기, 버전 확인. 기능을 모른다 |
| `features/<기능>/` | 기능 하나의 요청 처리, SQL, 요청·응답 모양, 테스트 |
| `router.rs` | 기능마다 `routes()`를 모으고 인증을 씌운다. 서버를 띄운다 |

- 로그인 확인·기기 확인 미들웨어와 `CurrentStaff` 같은 추출기는 `features/auth/middleware.rs`에 있다. 세션과 기기 증표를 DB에서 찾아야 해서 공통층이 아니라 auth에 둔다. 다른 기능은 로그인한 직원과 PIN 확인을 auth에서 가져온다.

- 기능 폴더 안은 이렇게 둔다.

| 파일 | 하는 일 |
|---|---|
| `handler.rs` | 요청 처리 함수와 요청 주소(`routes()`). 권한을 보고 service나 repository를 부른다. service가 없는 기능은 여기서 확인 → 저장 순서를 엮는다. 요청 처리 함수마다 API 명세 표시 `#[utoipa::path]`를 단다 |
| `repository.rs` | SQL. 한 기능 안의 작은 하위 일(우선 배정 사유 붙이기, 포기·연락 기록)은 `repository/` 아래 파일로 둔다. DB에 적는 상태 글자는 되도록 여기 안에 둔다 |
| `dto.rs` | 요청·응답 JSON 타입과 변환. 화면 타입(`TS`)과 명세(`ToSchema`, `?` 뒤 값은 `IntoParams`)를 함께 단다 |
| `error.rs` | 그 기능의 오류 enum과 DB 오류를 기능 오류로 바꾸는 `From<sqlx::Error>`. 같은 기능의 모든 층이 쓴다. 오류 enum이 없는 기능은 두지 않는다 |
| `service.rs` | 한 요청이 여러 테이블을 한 트랜잭션으로 다룰 때만 둔다. 트랜잭션을 열고 규칙 확인과 repository를 엮는다. 하위 일은 `service/` 아래 파일로 둔다. 단순한 기능은 두지 않는다 |
| `tests.rs` 또는 `tests/` | 아래 "테스트" 참고 |

- `routes()`는 상태 타입을 `S`로 받고 `SqlitePool: FromRef<S>`만 요구한다. 기능 폴더는 `router.rs`의 `AppState`를 모른다. 변경 알림처럼 다른 상태도 꺼내야 하면 그 조건을 더한다. 인증 단계가 다른 주소는 함수를 나눈다(예: `devices::handler::approval_routes()`, `auth::handler::login_routes()`).
- 요청 처리 함수는 `routes()`만 부르므로 공개하지 않는다. 요청 주소 표의 순서(찾기, 보기, 만들기, 고치기, 지우기)로 둔다.
- API 명세(ADR 0027): 새 주소를 만들면 그 함수에 `#[utoipa::path(방식, path, tag, params, request_body, responses)]`를 달고, `api_docs.rs`의 `paths(...)`에 더한다. 빠뜨리면 `api_docs`의 주소 비교 테스트가 실패한다.
  - `path`는 `routes()`에 적은 주소 그대로 쓰고, `tag`는 기능 이름(낱말 사이는 `-`)이다.
  - `responses`에는 그 함수가 돌려줄 수 있는 상태를 모두 적는다. 오류는 `body = ErrorResponse`와 짧은 까닭(`description`)을 단다. 모든 주소에 공통인 응답(버전 409, 기기·로그인 401)은 적지 않는다.
  - 로그인 확인 바깥의 주소는 `security(("device" = []))`, 기기 확인도 바깥이면 `security(())`를 적는다. 적지 않으면 기기와 로그인 증표가 모두 필요하다고 나온다.
  - 문서 주석(`///`)이 명세의 요약과 설명이 된다. 명세 파일 `app/server/openapi.json`은 `cargo test`가 다시 쓰므로 함께 스테이징한다.
- 다른 기능의 SQL을 부를 때는 `use crate::features::terms::repository as terms;`처럼 기능 이름으로 들여온다. 기능끼리 부르는 방향은 ADR 0026의 표에 있는 것만 쓴다. 다른 기능의 `repository`, `service`, `dto`, `error`와 auth의 `middleware`는 부를 수 있고, `handler`는 부르지 않는다. 여러 기능이 쓰는 입력 확인과 칸 이름(`field_name`)은 `dto.rs`에 둔다.
- service가 있는 기능은 service만 트랜잭션을 연다(`pool.begin_with("BEGIN IMMEDIATE")`). 트랜잭션 안에서 쓰는 repository 함수는 `conn: &mut SqliteConnection`을 받고, 읽기만 하는 함수는 `&SqlitePool`을 받는다. service 함수는 `pool: &SqlitePool`을 받는다.
- repository의 SQL 도우미는 같은 기능의 service만 쓰도록 `pub(super)`(하위 파일이면 `pub(in crate::features::<기능>)`)로 연다. 다른 기능이 부르는 것(진행 중인 추첨 취소, 선발 결과 읽기, 학기 읽기)만 `pub(crate)`로 둔다.
- 지금 service가 있는 기능은 신청, 추첨, 선발 결과, auth, 직원, 처음 설정, 백업, 넘기기다. 강좌, 기기 승인, 명단은 단순한 기능이라 repository가 연다(ADR 0023 구현 메모).
- 백업과 넘기기의 service(`backups/service.rs`·`service/`, `handover/service/`)는 파일과 데이터 폴더를 많이 다뤄 repository로 나누지 않았다. 앱 명령이 화면에 주는 모양도 그 기능의 `dto.rs`에 두고, launcher가 찾는 이름으로 service 모듈에서 다시 내보낸다.
- 접속 기록 남기기는 기능이 아니라 공통층 `infra/access_log.rs`에 있다. 로그인, 직원, 기기, 백업, 넘기기가 모두 부른다. `features/access_logs/`는 기록 보기 화면만 맡는다(ADR 0026).
- 앱 명령(Tauri 명령)은 `app/launcher/src/commands/`에 둔다. 창, 대화상자, 다시 켜기, 켤 때 맡긴 상태 꺼내기만 하고 나머지는 server의 본체(`handover`, `take_over`, `broken_db`, `run_mode` 등)를 부른다. 이 이름들은 `features/backups/service/`, `features/handover/service/` 안에 있고 `lib.rs`가 같은 이름으로 내보낸다.
- server는 `lib.rs`에서 앱이 부르는 것만 공개한다. DB 함수와 HTTP 요청 처리는 공개하지 않는다. 앱이 새로 필요한 것이 생기면 안쪽 모듈을 열지 말고 함수 하나를 `pub use`로 내보낸다.

```text
app/server/src/
├─ lib.rs
├─ router.rs
├─ infra.rs
├─ infra/
│  ├─ db.rs
│  └─ clock.rs …
├─ http.rs
├─ http/
│  ├─ error.rs
│  └─ changes.rs …
├─ features.rs
└─ features/
   ├─ members.rs
   └─ members/
      ├─ handler.rs
      ├─ repository.rs
      ├─ dto.rs
      ├─ error.rs
      ├─ tests.rs
      └─ tests/
         ├─ handler.rs
         └─ repository.rs
```

## 화면 파일

| 대상 | 규칙 | 예 |
|---|---|---|
| 부품 파일 | `PascalCase`, 부품 이름과 같게 | `MemberTable.tsx`, `MemberTable.module.css` |
| 훅, 그 밖의 파일 | `camelCase` | `useHostVersion.ts`, `client.ts` |
| 폴더 | 소문자 | `components/`, `features/host/` |
| CSS 클래스 | `camelCase` | `.rowSelected` → `styles.rowSelected` |

- 화면 코드(`app/ui/src/`)의 폴더와 경계는 ADR 0023과 ADR 0028을 따른다. 지도는 `app/ui/README.md`에 둔다.

| 폴더 | 하는 일 |
|---|---|
| `app/` | 첫 화면, 화면 흐름, 앱 전체 변경 알림·호스트 상태, 디자인 토큰과 전체 CSS |
| `features/gate/` | 로그인 전 관문 기능(실행 모드, 접속, 처음 설정, 깨진 DB, 넘기기·넘겨받기, 로그인·잠금) |
| `features/workspace/` | 로그인 뒤 업무 화면 기능. 기능 폴더마다 자기 `api.ts`, `index.ts`(공개 표면)와 부품·훅·계산을 함께 둔다 |
| `components/` | 업무 개념을 모르는 공통 화면 부품과 그 CSS (`api/`, `features/`, `app/`을 부르지 않는다) |
| `api/` | 공통 요청 도구(client, session, 앱 명령 부르기, 폼 오류 변환)와 `api/generated/`(ts-rs 자동 생성) |
| `lib/` | 화면도 서버도 모르는 순수 도구(날짜·시각, 전화번호 등). 다른 폴더를 부르지 않는다 |

- `components/` 아래는 역할에 따라 네 층(`ui`, `surface`, `overlay`, `shell`)과 보조 폴더(`tabs`)로 나눈다. 네 층은 상위 층만 하위 층을 부른다(`shell` → `overlay`, `surface`, `ui`).

| 하위 폴더 | 하는 일 | 예 |
|---|---|---|
| `ui/` | 가장 작은 기본 부품(상태와 업무를 모른다) | 버튼, 입력 칸, 날짜 칸, 선택 칸, 검색 칸, 체크박스·라디오, 상태 꼬리표 |
| `surface/` | 정보를 담는 틀과 목록 | 카드, 데이터 표, 빈 상태·오류 배너 |
| `overlay/` | 화면 위에 뜨는 창과 서랍, 알림 | 모달 대화상자, 편집 서랍, 토스트 알림, 공통 대화상자 훅 |
| `shell/` | 화면 전체 뼈대 | 앱 껍데기(왼쪽 메뉴·머리띠), 로그인 좌우 분할 틀, 관문 폼 스타일 |
| `tabs/` | 한 화면 안의 하위 탭 전환 부품과 레이아웃 | `Tabs.tsx` |

- 기능 폴더는 파일이 적으면 평평하게 두고, 커지면 역할별로 파일이나 하위 폴더로 나눈다(보여 주기 부품 / 훅·상태 / 순수 계산·API).
- 기능 폴더마다 `index.ts`로 밖에 내놓을 것만 공개한다. 다른 기능과 `app/`은 폴더 목차(`../terms` 등)로만 가져오고, 남의 기능 안쪽 파일과 CSS는 직접 가져오지 않는다(ADR 0028).
- 기능 폴더끼리는 ADR 0028의 표에 있는 방향으로만 부르고 순환을 두지 않는다. 어느 개념의 규칙도 아닌 순수 도구는 `lib/`에, 공통 화면 부품·스타일은 `components/`에 둔다.
- 호스트 요청(`fetch` 등)은 `api/client.ts` 한 곳에서, 앱 명령(`@tauri-apps/api/core`)은 `api/appCommands.ts` 한 곳에서 부른다. ESLint가 우회를 막는다.

- 이름 붙은 export만 쓴다. `export default`는 쓰지 않는다. ESLint가 막는다.
  - 도구가 default를 요구하는 설정 파일(`vite.config.ts`, `eslint.config.js`)만 예외다.
- import할 때 파일 이름의 대소문자가 틀리면 TypeScript가 오류를 낸다. Windows는 대소문자를 가리지 않아 놓치기 쉽다.
- 같은 폴더에 대소문자와 확장자만 다른 파일을 두지 않는다. `MemberForm.tsx` 옆의 계산 파일은 `memberForm.ts`가 아니라 `memberFormData.ts`처럼 이름을 다르게 짓는다. Windows는 둘을 같은 파일로 봐서 Windows 빌드만 깨진다. `just check`가 막는다.
- CSS Modules가 클래스 이름을 파일마다 바꿔 주므로 BEM처럼 긴 이름은 쓰지 않는다.

```tsx
import styles from "./Tabs.module.css";

export function Tabs() {
  return <div className={styles.tabList}>…</div>;
}
```

`*.module.css`의 `import styles`는 default import지만 Vite가 만들어 주는 것이라 괜찮다. 막는 것은 우리 파일의 default export다.

- 알림은 위치만으로 뜻을 알 수 있게 세 모양으로 나눈다: 잘 됐음은 `toast.ok`(아래 가운데 알약, 4초), 읽어야 넘어가는 안내와 실패는 `toast.modal`(가운데 알림 모달, 확인 버튼·Enter·Esc), 지금 상태는 `StatusBandList`(제목줄 아래 한 줄 띠).
  - 완료 알약 문구는 `ToastMessage` 객체(`{ title, detail }`)로 넘겨 굵은 '한 일'(`title`)과 나머지 설명(`detail`)을 분리한다. 문자열에 굵기 표시를 섞지 않는다.
  - 알약 모양은 `한 일 대상 · 구별할 정보`이며 "~했습니다" 서술어는 쓰지 않는다. 정보 구분은 `·`, 수정 전후나 처리 결과는 `→`, 대상에 바로 붙는 정보는 괄호(`홍길동(남)`)로 묶고 빈 값은 구분 기호까지 뺀다.
  - 수정 전후 비교는 `src/lib/toastMessage.ts`의 공통 도우미(`buildEditToast`, `valueDiff`, `toggleDiff`, `opaqueDiff`)를 써서 폼 초깃값과 비교한다(공백·하이픈처럼 값 자체가 같으면 변경 제외, 1~2칸은 전후 표시, 3칸 이상은 칸 이름만 쉼표 나열, 빈 값은 "없음", 변경 없으면 "바뀐 내용 없음", PIN·메모·수업 시간은 값을 넣지 않고 "OO 변경").
  - 가운데 알림 모달은 `NoticeModalItem`의 구조화된 값(`tone`, `title`, `subject`, `items`, `callout`, `note`)으로 넘긴다. 문자열을 잘라 칸을 만들지 않는다. 한 번의 저장에서 나온 안내는 모달 하나에 모은다.
  - 실패 모달은 `src/lib/toastMessage.ts`의 `failureModal(title, reason, { subject, note })`로 만든다. `title`에 하던 일(`신청 실패`, `추첨 실패`, `선발 마감 실패` 등)을, `subject`에 대상을, `callout`에 서버 이유 문장을 그대로 넣는다.
  - 문구와 모달 입력 생성은 화면 부품 안에 흩어 놓지 않고 각 기능의 데이터 파일(`*FormData.ts`, `*Data.ts`)에 순수 함수로 둔다.
