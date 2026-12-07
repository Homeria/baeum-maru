# baeum-domain

배움마루의 업무 규칙을 코드로 옮긴 crate다. 입력이 형식에 맞는지 확인하고, 신청 규칙, 추첨, 대기, 명단 가림처럼 정해진 계산을 한다.

DB, HTTP, 화면을 모른다(ADR 0006). 받은 값으로 계산해 돌려주기만 하고, 저장과 시각과 난수는 부르는 쪽(server)이 넘긴다. 그래서 테스트는 DB 없이 바로 돈다.

- 왜 이렇게 나눴는지와 지킬 규칙: [ADR 0025](../../docs/adr/0025-domain-concept-folders.md)
- 개념과 이름: [용어집](../../docs/domain/GLOSSARY.md)
- 규칙 번호(BR-…): [업무 규칙](../../docs/domain/BUSINESS_RULES.md)

## 어디에 있나

```mermaid
flowchart LR
    ui["app/ui<br/>화면"] -- HTTP --> server
    launcher["app/launcher<br/>창, 앱 명령"] --> server
    server["app/server<br/>DB, HTTP, 백업"] --> domain["app/domain<br/>업무 규칙"]
```

server와 launcher는 `baeum_domain::Capacity`처럼 `lib.rs`가 내보낸 이름만 쓴다. 안쪽 폴더 구조가 바뀌어도 바깥은 고치지 않는다.

## 개념 폴더

개념 하나가 폴더 하나다. 폴더 이름은 server의 기능 폴더(`app/server/src/features/`)와 같다.

| 폴더 | 맡는 것 | 주요 규칙 |
|---|---|---|
| `organization/` | 기관: 이름 | BR-O1 |
| `member/` | 회원: 회원번호, 이름, 성별, 새 회원 확인 | BR-M4 |
| `subject/` | 과목: 이름, 분류 | BR-J1 |
| `room/` | 강의실: 이름, 건물, 층 | BR-R1 |
| `instructor/` | 강사: 이름, 메모 | BR-I1 |
| `term/` | 학기: 이름, 기간, 신청 규칙 설정 | BR-T2, BR-A1~A3, BR-P13 |
| `course/` | 강좌: 수준·반, 정원, 수업 시간 | BR-T4 |
| `application/` | 신청 규칙 확인, 규칙 예외와 삭제 사유 | BR-A1~A7, BR-D3 |
| `priority/` | 우선 배정 사유와 배정 방식 | BR-S10, BR-S11 |
| `lottery/` | 추첨: 시드, 방식 버전, 섞기, 자리 보장 배정 | BR-S4~S7, BR-L2 |
| `waitlist/` | 대기: 빈자리, 연락할 차례, 포기·바로잡기, 추가 신청 | BR-W1~W8, BR-X2 |
| `roster/` | 결과 명단: 종류, 칸, 설정, 가림 | BR-P1~P13 |
| `staff/` | 직원: 이름, 권한, PIN, 계정·화면 잠금 | BR-K2~K8 |
| `device/` | 기기 승인: 기기 이름, 승인 번호와 시간, 인증서 지문 | BR-K14~K16, BR-K18 |
| `recovery_code/` | 관리자 복구 코드의 모양 | BR-K11, BR-K12 |
| `handover/` | 호스트 넘기기: 데이터 묶음 ID, 호스트 견주기 | BR-H4, BR-H5 |
| `shared/` | 어느 한 개념의 것이 아닌 값: 개인정보 감추기, 전화번호, 글자 칸 확인 도우미, 16진수 글자 | |

## 개념끼리 기대는 방향

화살표는 "가져다 쓴다"이다. 점선은 `shared/`를 쓰는 것이다. 순환은 없어야 한다. 새 화살표를 만들면 ADR 0025의 표도 고친다.

```mermaid
flowchart TB
    subgraph 기초정보["기초 정보"]
        subject
        room
        instructor
    end
    subgraph 학기와강좌["학기와 강좌"]
        term
        course
    end
    subgraph 신청["회원과 신청"]
        member
        application
    end
    subgraph 선발["선발과 대기"]
        priority
        lottery
        waitlist
    end
    subgraph 계정["직원과 기기"]
        staff
        device
        recovery_code
        handover
    end
    organization
    roster

    application -- "수업 시간" --> course
    application -- "신청 규칙 설정" --> term
    lottery -- "정원" --> course
    waitlist -- "정원" --> course

    기초정보 -.-> shared
    학기와강좌 -.-> shared
    신청 -.-> shared
    priority -.-> shared
    organization -.-> shared
    roster -.-> shared
    staff -.-> shared
    device -.-> shared
    handover -.-> shared
```

`recovery_code`, `lottery`, `waitlist`는 `shared/`를 쓰지 않는다.

## 폴더 안의 모양

```text
src/
├── lib.rs                 공개 이름을 모두 내보낸다
├── course.rs              목차: mod 선언과 pub use만
└── course/
    ├── capacity.rs        한 파일에는 같이 바뀌는 것만
    ├── capacity/tests.rs  그 파일의 테스트
    ├── schedule.rs
    ├── schedule/tests.rs
    └── …
```

- `<개념>.rs`는 목차다. 로직을 두지 않는다. `mod.rs`는 쓰지 않는다.
- 안쪽 파일 이름은 하는 일로 짓는다. 폴더와 같은 이름(`course/course.rs`)은 만들지 않고 `new_course.rs`처럼 쓴다.
- 테스트는 파일마다 `<파일>/tests.rs`다. `use super::*;`로 비공개 항목도 시험한다.

## 새 코드를 둘 곳

1. 이미 있는 개념의 새 규칙이면 그 폴더에 새 파일을 만든다. 같이 바뀌는 파일이 있으면 거기에 더한다.
2. 새 개념이면 용어집에 먼저 올리고 `<개념>.rs`와 `<개념>/`를 만든다. `lib.rs`에 `mod`와 `pub use`를 더한다.
3. 다른 개념의 값이 필요하면 `crate::course::Capacity`처럼 개념 경로로 가져온다. 그 값의 규칙을 정하는 개념에 그대로 두고, 어느 개념의 것도 아닐 때만 `shared/`로 옮긴다.

## 검사

```sh
cargo test -p baeum-domain   # 이 crate만
just check                   # 마칠 때 검사
```
