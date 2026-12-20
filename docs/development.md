# 개발 환경

배움마루를 고치고 빌드하는 사람을 위한 안내다. 쓰는 사람용 안내는 [README](../README.md)에 있다.

## 설치할 것

| 도구 | 버전 | 설치 |
|---|---|---|
| Rust | `app/rust-toolchain.toml`이 정함 | [rustup](https://rustup.rs/). `app/`에서 처음 `cargo`를 실행하면 맞는 버전이 깔린다 |
| Node.js | 22 (`.node-version`) | [nodejs.org](https://nodejs.org/) 또는 버전 관리 도구 |
| just | 1.38 이상 (레시피의 작업 폴더 지정) | `cargo install --locked just` |
| cargo-deny | 최신 | `cargo install --locked cargo-deny` |
| Google Chrome | 시스템 설치 | `just look`과 `just e2e`가 쓴다. 다른 경로에 있으면 `CHROME_PATH` 환경변수로 지정한다 |

Linux에서는 Tauri가 쓰는 시스템 라이브러리도 필요하다. Ubuntu/Debian:

```sh
sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
```

다른 운영체제는 [Tauri 문서](https://v2.tauri.app/start/prerequisites/)를 따른다.

## 폴더

앱 코드는 `app/` 아래에 있다(ADR 0023). `app/launcher`(창, 앱 명령), `app/server`(DB, HTTP 서버, 백업), `app/domain`(업무 규칙), `app/ui`(화면). Rust 작업 공간과 빌드 결과(`app/target/`)도 `app/`에 있다. `tools/`에는 실제 서버·시스템 Chrome으로 화면을 보는 도구(`look/`)와 화면 통합 테스트(`e2e/`)를 독립 `package.json`으로 두어 출시 빌드에 섞이지 않게 한다. 명령은 저장소 맨 위에서 `just`로 친다.

## 명령

```sh
just setup    # 처음 한 번: 화면 패키지 설치
just dev      # 개발 모드: Vite와 앱 창을 함께 띄움. 호스트로 켜면 http://localhost:47800/docs 에 API 명세
just check    # 전부 검사. PR 전에 돌린다
just build    # 실제 앱 빌드 (설치 파일 없이)
just seed     # 화면 확인용 더미 데이터 넣기 (아래 참고)
just seed-clear  # 더미 데이터 지우기
just break-db    # 복원 화면 확인용: 더미 데이터의 DB 망가뜨리기 (아래 참고)
just reset       # 처음 설치한 상태로: 더미 데이터와 앱 데이터 폴더를 모두 지움 (아래 참고)
just tools-setup # 처음 한 번: 화면 확인 도구·통합 테스트 패키지 설치 (시스템 Chrome 사용)
just look members # 실제 서버와 Chrome으로 한 화면의 접근성 트리·넘침·겹침·스크린샷 경로 보기 (--list, --viewport, --full)
just e2e         # 실제 서버와 Chrome으로 화면 통합 테스트 실행 (tools/e2e/)
```

`just`만 치면 전체 목록이 나온다. 웹사이트(`site/`) 명령(`just site-setup`, `site-dev`, `site-preview`, `site-check`)은 [site/README.md](../site/README.md)에 정리되어 있다.

`just check`가 하는 일:

1. 파일 이름: 대소문자와 확장자(`.ts`, `.tsx`)만 다른 파일이 같은 폴더에 있으면 실패 (Windows에서 같은 파일로 보임)
2. Rust: 형식(rustfmt), clippy(경고도 실패), 테스트
3. ts-rs 생성 파일(`app/ui/src/api/generated/`)을 지우고 다시 만들어 레포에 올린 것과 비교
4. API 명세 파일(`app/server/openapi.json`)을 다시 만들어 레포에 올린 것과 비교 (ADR 0027)
5. 화면: 형식(Prettier), ESLint, 타입 검사, 테스트(Vitest)
6. 의존성: cargo-deny (보안 취약점, 라이선스, 출처)

## 더미 데이터

빈 DB에서 화면을 확인하려면 `just seed`로 더미 데이터를 넣는다. 모두 지어낸 데이터다.

- `app/target/debug/data/`에 새 DB를 만든다. 개발 모드 실행 파일 옆 `data` 폴더라서 `just dev`가 포터블판으로 보고 이 폴더를 쓴다.
- 원래 데이터 폴더로 돌아가려면 `just seed-clear`로 지운다.
- 폴더가 비어 있지 않으면 아무것도 넣지 않고 멈춘다. 다시 넣으려면 먼저 지운다.
- 개발용 `dev-seed` 기능을 켜야 빌드되므로 출시 빌드에는 들어가지 않는다.
- DB가 깨졌을 때의 복원 화면을 보려면 앱을 끄고 `just break-db`를 친 뒤 `just dev`로 켠다. 이 폴더의 DB만 망가뜨린다. 앱이 켜져 있거나 되돌릴 백업이 없으면 멈춘다. 백업은 `just dev`로 한 번 켜면 하루 백업이 생긴다.
- 앱 창 없이 서버만 임시 폴더에 띄우려면 `cargo run -p baeum-server --features dev-seed --bin serve-dev -- <빈 폴더>`를 쓴다(화면을 실제 서버와 맞춰 보는 도구가 부른다).
  - 폴더가 없거나 비어 있으면 더미 데이터를 넣고, 파일이 하나라도 있으면 아무것도 열지 않고 종료 코드 1로 끝난다.
  - 포트는 운영체제가 고른 빈 포트이고 이 PC만 접속한다. 앱이 47800을 쓰는 중에도 겹치지 않는다.
  - 준비되면 표준 출력에 `{"ready":true,"url":"http://127.0.0.1:포트","port":포트,"dataDir":"…"}` 한 줄을 쓴다. 로그는 표준 오류에 나오고 `RUST_LOG`로 단계를 고른다.
  - 끝내려면 프로세스를 끈다. 폴더는 지우지 않는다.
- 실행 모드 고르기 화면부터 다시 보려면 앱을 끄고 `just reset`을 친다. 더미 데이터 폴더와 이 PC의 앱 데이터 폴더(리눅스는 `~/.local/share/io.github.homeria.baeummaru`)를 지운다. 지우기 전에 한 번 묻고, 앱이 켜져 있으면 멈춘다. 두 번째 위치의 백업은 건드리지 않는다.

넣는 것:

| 종류 | 내용 |
|---|---|
| 기관 | 이름 `배움 문화센터` |
| 직원 | 관리자(PIN `123456`), 직원, 임시직원, 조회전용(PIN `1234`). 관리자 복구 코드는 `just seed`가 끝날 때 보여 준다 |
| 학기 | 오늘이 들어가는 학기 하나 |
| 강의실·과목 | 본관·별관 강의실 9개(지하, 층 없음 포함), 과목 9개(분류 없는 과목 포함) |
| 강좌 | 12개. 정원 5~30명, 주 2회 강좌, 같은 과목의 여러 수준·반 |
| 회원 | 300명. 동명이인 3쌍, 생년월일·성별을 비운 회원 포함 |
| 신청 | 강좌마다 신청 없음, 정원 미만, 같음, 조금 넘음, 두 배 가까이. 규칙 예외 3건, 삭제 기록 5건 |
| 우선 배정 | 사유 "반장", "국가유공자"(둘 다 자리 보장). 강좌마다 첫 신청자가 반장, 요가 초급 1반은 사유 두 개 붙은 신청 포함. 스마트폰 활용 심화는 자리 보장 6명이 정원 5명보다 많아 추첨할 수 없다 |

추첨은 하지 않은 상태다. 데이터를 바꾸려면 `app/server/src/seed/`를 고친다.

## 지운 글이 파일에 남는지

DB는 연결을 열 때 `secure_delete`를 켠다(`app/server/src/infra/db.rs`). 지운 글은 DB 파일에서도 0으로 덮인다. 글을 처음 쓸 때의 쪽 사본은 WAL(`-wal` 파일)에 남으므로 따로 비운다.

- 켤 때와 10분마다: 공용 메모 정리 루프(`serve::purge_memos_forever`)가 호스트일 때 `db::merge_wal`을 불러 WAL을 본 파일에 합치고 비운다. 읽는 연결과 겹치면 0.25초만 기다리고 다음 차례로 미룬다.
- 앱을 끌 때: launcher의 `RunEvent::Exit`가 `baeum_server::shutdown`을 불러 종료 백업 뒤에 한 번 더 비운다. 이 앱은 끌 때 DB 연결을 닫지 않고 바로 끝나서 SQLite가 알아서 비우지 않는다.
- 테스트(`app/server/src/infra/db/tests.rs`, `app/server/src/serve/tests.rs`)
  - `deleted_text_is_not_left_in_db_or_wal_file`: 더미 글을 쓰고 지운 뒤 DB와 `-wal` 파일 바이트에 글이 남는지
  - `every_pooled_connection_has_secure_delete_on`: 풀의 연결이 모두 켜졌는지
  - `merge_wal_*`: 합치기가 사본을 없애는지, 읽는 연결이 있으면 바쁨으로 짧게 포기하는지
  - `host_empties_wal_of_deleted_text`, `br_h1_does_not_merge_wal_unless_host`: 호스트일 때만 비우는지
  - `purge_loop_empties_wal_when_it_starts`, `shutdown_*`: 정리 루프가 시작할 때, 끌 때 비우는지
- 한계
  - 지운 뒤 다음에 비울 때까지(보통 최대 10분, 바쁨이면 더) 사본이 WAL에 남는다. 정전이나 강제 종료 때도 남고 다시 켤 때 비워진다.
  - 켜기 전에 지워진 조각, 지우기 전에 만든 백업, 두 번째 위치의 백업, 복원 때 남긴 깨진 DB 사본(`baeum-maru.broken.db`), 넘겨받기 때 옮겨 둔 `baeum-maru.before-take-over.db`에는 지운 글이 남아 있다. 파일 시스템이나 SSD 수준의 잔존은 이 설정이 못 다룬다.
  - 실제 앱 창을 닫는 `RunEvent::Exit` 연결은 창이 필요해 테스트하지 못했다.

## 자주 걸리는 것

- **ts-rs 비교 실패**: 응답 구조체를 고치고 생성 파일을 커밋하지 않았다. `just check-bindings`가 다시 만든 파일을 확인하고 함께 스테이징한다.
- **API 명세 비교 실패**: 요청·응답 구조체나 `#[utoipa::path]`를 고치고 `app/server/openapi.json`을 커밋하지 않았다. `just check-openapi`가 다시 만든 파일을 함께 스테이징한다.
- **API 명세 주소 비교 실패**(`spec_lists_every_route`): 새 주소에 `#[utoipa::path]`를 달지 않았거나 `api_docs.rs`의 `paths(...)`에 더하지 않았다.
- **`/docs`가 열리지 않음**: 서버는 호스트로 켰을 때만 뜬다. 처음 실행이면 앱 창에서 호스트를 고르거나 `just seed`로 더미 데이터를 먼저 만든다. `/docs`는 `just dev`에만 있고 `just build`에는 없다.
- **Rust 코드를 고쳐도 다시 빌드되지 않음**: 앱이 스스로 다시 켜진 뒤(실행 모드 고르기, 복원, 호스트 넘기기)에는 `just dev`가 Rust 코드를 지켜보지 않는다. 앱을 닫고 `just dev`를 다시 켠다. 화면 코드는 그대로 바로 반영된다.
- **cargo-deny 라이선스 실패**: 새 의존성의 라이선스가 `deny.toml`의 허용 목록에 없다. 넣어도 되는 라이선스인지 먼저 확인한다.
