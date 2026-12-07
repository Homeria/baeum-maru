# baeum-maru (launcher)

배움마루 앱의 실행 파일이다. Tauri로 창을 띄우고, 호스트 PC면 같은 프로세스에서 HTTP 서버(`baeum-server`)를 켠다.

창, 저장·고르기 대화상자, 다시 켜기처럼 Tauri가 있어야 하는 일만 여기서 한다. DB, 백업, 넘기기 같은 본체는 server에 있고 launcher는 부르기만 한다(ADR 0023).

- crate 셋의 나눔과 의존 방향: [ADR 0023](../../docs/adr/0023-code-layout.md), [conventions.md "모듈 파일 배치"](../../docs/conventions.md)
- 실행 모드: [ADR 0021](../../docs/adr/0021-run-mode.md)
- 화면에 파일 권한을 열지 않는 까닭: [ADR 0018](../../docs/adr/0018-save-dialog.md)

## 어디에 있나

```mermaid
flowchart LR
    ui["app/ui<br/>화면"] -- "앱 명령 (이 PC의 창만)" --> launcher
    ui -- "HTTP (모든 PC)" --> server
    launcher["app/launcher<br/>창, 대화상자, 앱 명령"] --> server["app/server<br/>DB, HTTP, 백업, 넘기기"]
    launcher --> domain["app/domain<br/>업무 규칙"]
    server --> domain
```

화면은 두 길로 일을 시킨다. 다른 PC에서도 하는 일은 HTTP 요청으로 server에, 이 PC에서만 하는 일(파일 저장 창, 다시 켜기, 접속 설정)은 앱 명령으로 launcher에 보낸다.

## 켤 때 갈라지기

`setup.rs`가 데이터 폴더와 실행 모드를 정하고 갈래마다 상태를 맡겨 둔다(`app.manage`). 앱 명령은 맡겨 둔 상태를 꺼내 쓴다.

```mermaid
flowchart TB
    start([앱 켜기]) --> dir["데이터 폴더 정하기<br/>exe 옆 data 폴더면 포터블판"]
    dir --> mode{"실행 모드<br/>run-mode.json"}
    mode -- "아직 안 고름" --> choose["화면이 모드를 묻는다"]
    mode -- "접속" --> remote["DB를 열지 않는다<br/>화면이 remote.json으로 호스트에 붙는다"]
    mode -- "넘기는 중" --> handing["서버 없이 DB만 열어<br/>넘기기 파일 준비"]
    mode -- "넘김" --> handed["DB를 열지 않는다<br/>넘기기 취소나 접속으로 바꾸기만"]
    mode -- "호스트" --> restore["준비해 둔 복원이 있으면<br/>DB를 바꾼다"]
    restore --> open{"DB 열기"}
    open -- "열림" --> serve["하루 백업과 HTTP 서버 켜기"]
    open -- "쓸 수 없음" --> broken["까닭을 맡겨 두고<br/>화면이 복원을 묻는다"]
```

앱을 끌 때 호스트였으면 끌 때 백업을 만든다(`lib.rs`).

## 폴더

| 곳 | 맡는 것 |
|---|---|
| `lib.rs` | 로그 켜기, Tauri 빌더, 앱 명령 목록, 끌 때 백업 |
| `setup.rs` | 켤 때 갈라지기(위 그림) |
| `data_dir.rs` | 데이터 폴더 정하기: 포터블판과 설치판(ADR 0012) |
| `remote/` | 접속 PC가 기억하는 것(`remote.json`): 호스트 주소, 기기 증표, 이어진 호스트(BR-H5)와 인증서 지문(BR-K18). 호스트로 가는 암호화 통로와 승인 요청(ADR 0029). Tauri를 모른다 |
| `commands/` | 앱 명령. 화면이 부르는 입구다 |

`commands/` 안은 하는 일마다 파일 하나다.

| 파일 | 앱 명령 | 본체 |
|---|---|---|
| `run_mode.rs` | 지금 모드 보기, 처음 고르기, 바꾸기 | `baeum_server::run_mode` |
| `remote.rs` | 접속 설정 읽기·저장, 호스트에 암호화 통로 잇기, 승인 요청, 호스트 견주기·기억하기·잊기 | `crate::remote` |
| `host_screen.rs` | 이 PC의 접속 주소, 기다리는 승인 요청 수 | `baeum_server` |
| `save_file.rs` | 받은 파일을 저장 창으로 저장 | (Tauri 대화상자) |
| `pick.rs` | 두 번째 위치 폴더, 백업 파일, 넘기기 파일 고르기 | (Tauri 대화상자) |
| `restart.rs` | 앱 다시 켜기 | (Tauri) |
| `broken_db.rs` | 깨진 DB 상태 보기, 백업 미리보기, 복원 | `baeum_server::broken_db` |
| `handover.rs` | 넘기기 파일 만들기·저장, 넘기기 취소 | `baeum_server::handover` |
| `take_over.rs` | 넘겨받기 미리보기와 넘겨받기 | `baeum_server::take_over` |

## 부르는 방향

```mermaid
flowchart LR
    lib["lib.rs"] --> setup["setup.rs"]
    lib --> commands["commands/"]
    setup --> data_dir["data_dir.rs"]
    setup --> server["baeum_server"]
    commands --> remote["remote/"]
    commands --> server
    remote --> domain["baeum_domain"]
```

- `commands/`만 Tauri의 `State`, `AppHandle`, 대화상자를 쓴다. `remote/`와 server는 Tauri를 모르고 `commands/`를 부르지 않는다.
- 앱 명령은 화면이 보여 줄 문장을 `Err(String)`으로 돌려준다.

## 새 코드를 둘 곳

1. 화면이 부를 새 일이면 `commands/`의 맞는 파일에 앱 명령을 더하고 `lib.rs`의 `generate_handler!` 목록에 넣는다. 화면에 주는 모양은 ts-rs로 내보낸다(`#[ts(export)]`).
2. 그 일의 본체가 Tauri 없이 되면 앱 명령에 쓰지 않는다. 호스트 쪽 일(DB, 백업, 넘기기)은 server에, 접속 PC만 하는 일은 `remote/`처럼 launcher 안 Tauri를 모르는 폴더에 둔다.
3. 켤 때 할 일이 늘면 `setup.rs`의 갈래에 더한다.
4. 테스트는 파일마다 `<파일>/tests.rs`에 둔다.

## 검사

```sh
cargo test -p baeum-maru   # 이 crate만
just dev                   # 앱 창 띄우기
just check                 # 마칠 때 검사
```
