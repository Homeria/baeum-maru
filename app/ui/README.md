# 배움마루 화면 (app/ui)

배움마루의 데스크톱 앱 화면이다. React, TypeScript, Vite, TanStack Query, React Compiler로 만든다. 호스트 서버와는 HTTP+JSON 및 SSE로 통신하고(`src/api/client.ts`), 파일 저장·실행 모드 같은 PC 기능은 런처의 Tauri 앱 명령으로 부른다(`src/api/appCommands.ts`).

요청·응답 타입은 서버의 Rust 타입에서 ts-rs가 `src/api/generated/`에 자동 생성하므로 직접 고치지 않는다.

- 화면 기술과 그리는 기준: [ADR 0009](../../docs/adr/0009-frontend.md)
- 코드 나누기와 폴더 구조: [ADR 0023](../../docs/adr/0023-code-layout.md)
- 층 방향, 기능 공개 표면(`index.ts`), 기능 간 의존 표, ESLint 검사: [ADR 0028](../../docs/adr/0028-ui-feature-boundaries.md)
- 파일 이름·CSS·테스트 규칙: [conventions.md](../../docs/conventions.md) "화면 파일"

## 층

```mermaid
flowchart TB
    app["app/ — 진입점, 로그인 전후 흐름, 변경 알림, 호스트 상태"] --> features["features/ — gate(관문)와 workspace(업무) 기능 폴더"]
    features --> components["components/ — 업무를 모르는 공통 부품과 스타일"]
    features --> api["api/ — HTTP·SSE, 세션, 앱 명령, 폼 오류, generated"]
    features --> lib["lib/ — React·서버를 모르는 순수 도구"]
    components --> lib
    api --> lib
```

화살표 방향으로만 부른다. `lib/`는 다른 층을 부르지 않고, `components/`는 `api/`·`features/`·`app/`을 모른다. `eslint.config.js`가 위반을 막는다.

| 곳                        | 맡는 것                                                                                                                                                                                                     |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app/`                | 진입점(`main.tsx`, `App.tsx`), 로그인 전후 흐름(`StaffFlow.tsx`, `MainScreen.tsx`), 앱 전체 변경 알림(`changes/`), 호스트 연결 상태(`host/`), 디자인 토큰(`global.css`)                                     |
| `src/features/gate/`      | 로그인 전 관문 기능 6개(`auth`, `run-mode`, `remote`, `broken-db`, `handover`, `setup-basics`)                                                                                                              |
| `src/features/workspace/` | 로그인 뒤 업무 기능 16개(회원, 강좌, 신청, 신규 접수, 추첨, 선발 결과, 기초 정보, 직원 관리 등)                                                                                                             |
| `src/components/`         | 공통 화면 부품. 내부에서는 `shell → overlay, surface, ui` 방향으로만 부른다(`tabs/`는 하위 탭 전환과 레이아웃)                                                                                              |
| `src/api/`                | 호스트 요청(`client.ts`), SSE 파싱(`changes.ts`), 세션(`session.ts`), 앱 명령(`appCommands.ts`, `pickFolder.ts`, `saveFile.ts`, `runMode.ts`), 폼 오류 변환(`formErrors.ts`), ts-rs 생성 타입(`generated/`) |
| `src/lib/`                | 날짜·시각 표시(`dates.ts`), 전화번호 표시(`phone.ts`) 같은 순수 도구                                                                                                                                        |

## 기능 폴더

### 관문 (`src/features/gate/`)

| 폴더           | 맡는 것                                                              |
| -------------- | -------------------------------------------------------------------- |
| `auth`         | 첫 관리자 설정, 로그인·잠금, 복구 코드, 역할·권한(`useCan`, `roles`) |
| `run-mode`     | 처음 켤 때 호스트/접속 고르기, 실행 모드 바꾸기                      |
| `remote`       | 다른 PC에서 호스트 주소 입력과 기기 승인 요청·대기                   |
| `broken-db`    | 켤 때 DB 손상 안내와 백업 복원                                       |
| `handover`     | 호스트 넘기기·넘겨받기·넘기기 취소                                   |
| `setup-basics` | 첫 실행 3단계 기초 정보(강의실, 과목, 우선 배정 사유) 미리 넣기      |

### 업무 (`src/features/workspace/`)

| 폴더                | 맡는 것                                                                 |
| ------------------- | ----------------------------------------------------------------------- |
| `members`           | 회원 검색·목록·등록·수정·삭제                                           |
| `terms`             | 학기 바(`TermBar`), 학기 등록·수정·삭제, 신청 규칙 칸                   |
| `courses`           | 강좌 목록·등록·수정·삭제, 새 학기 준비(`TermSetupDialog`)               |
| `applications`      | 신청 탭, 강좌 선택 표, 신청 규칙 미리 표시, 우선 배정 사유 지정         |
| `intake`            | 신규 접수(새 회원 등록 + 신청 한 번에 저장)                             |
| `selection`         | 추첨 탭, 섞기·추첨·선발 마감                                            |
| `selection-results` | 선발 결과 탭(포기·대기자 연락·확정·바로잡기), 결과 명단·출석부 내보내기 |
| `shared-memos`      | 직원 공용 메모 목록·등록·삭제                                           |
| `reference-data`    | 기초 정보 탭(과목·강의실·강사·우선 배정 사유 하위 탭 묶기)              |
| `subjects`          | 과목 관리                                                               |
| `rooms`             | 강의실 관리                                                             |
| `instructors`       | 강사 목록 관리                                                          |
| `priority-reasons`  | 우선 배정 사유 관리                                                     |
| `staff`             | 직원 관리 탭(직원·접속 기록·백업·기기 하위 탭 묶기)과 직원 계정 관리    |
| `access-logs`       | 접속 기록 보기                                                          |
| `backups`           | 백업 목록, 수동 백업, 두 번째 위치, 복원                                |
| `devices`           | 호스트 접속 주소, 기기 승인 요청 처리, 승인 기기 취소                   |

### 기능 폴더 안 모양

```text
features/workspace/courses/
├── index.ts                 공개 표면 (다른 기능과 app/은 여기로만 import)
├── api.ts                   서버 API 호출
├── CoursesPage.tsx          화면 진입 부품
├── CourseList.tsx           하위 표시 부품
├── CourseForm.tsx           편집 서랍·폼
├── CourseScheduleFields.tsx 큰 폼의 하위 부품
├── use*.ts                  조회·변이·상태 흐름 훅 (복잡할 때 분리)
├── courseFormData.ts        순수 계산·검증·변환
├── *.module.css             화면 전용 스타일
└── *.test.ts(x)             단위·화면 테스트
```

- 다른 기능과 `app/`은 반드시 상대 폴더 목차(예: `../terms`, `../../gate/auth`)로만 가져온다. 남의 기능 안쪽 파일과 `*.module.css`는 직접 가져오지 않는다.
- 여러 기능이 함께 쓰는 순수 도구는 `src/lib/`, 공통 화면 부품과 레이아웃 스타일은 `src/components/`에 둔다. 특정 개념이 규칙을 정하는 부품·함수(`TermBar`, `courseName`, `MemberList` 등)는 그 기능 폴더에 두고 `index.ts`로 내보낸다.

## 기능끼리 부르는 방향

여러 업무 기능이 공통으로 쓰는 `gate/auth`의 권한 확인(`useCan`)은 그림에서 뺐다. 전체 표는 [ADR 0028](../../docs/adr/0028-ui-feature-boundaries.md)과 `eslint.config.js`의 `ALLOWED_FEATURE_DEPS`에 있다.

```mermaid
flowchart LR
    broken_db["gate/broken-db"] --> backups["workspace/backups"]
    backups --> handover["gate/handover"]
    handover --> auth["gate/auth"]
    remote["gate/remote"] --> handover
    remote --> run_mode["gate/run-mode"]
    run_mode --> auth
    run_mode --> handover
    devices["workspace/devices"] --> run_mode
    setup_basics["gate/setup-basics"] --> rooms["workspace/rooms"]
    setup_basics --> subjects["workspace/subjects"]
    setup_basics --> priority_reasons["workspace/priority-reasons"]

    intake["workspace/intake"] --> applications["workspace/applications"]
    intake --> members["workspace/members"]
    intake --> courses["workspace/courses"]
    intake --> terms["workspace/terms"]
    applications --> courses
    applications --> members
    applications --> terms
    applications --> rooms
    applications --> priority_reasons
    applications --> selection_results["workspace/selection-results"]
    selection["workspace/selection"] --> courses
    selection --> terms
    selection_results --> courses
    selection_results --> terms
    courses --> terms
    courses --> subjects
    courses --> rooms
    courses --> instructors["workspace/instructors"]
    reference_data["workspace/reference-data"] --> subjects
    reference_data --> rooms
    reference_data --> instructors
    reference_data --> priority_reasons
    staff["workspace/staff"] --> auth
    staff --> access_logs["workspace/access-logs"]
    staff --> backups
    staff --> devices
```

- 기능 폴더 사이 순환은 금지다.
- 새 의존 방향이 필요하면 순환이 생기지 않는지 확인하고 ADR 0028 표와 `eslint.config.js`의 `ALLOWED_FEATURE_DEPS`를 함께 고친다.

## 새 화면·기능을 더하는 순서

1. 이슈의 서버·화면 스케치(API 주소, 요청·응답 모양, 탭 위치, 규칙)를 확인한다.
2. 서버 커밋으로 `src/api/generated/` 타입이 갱신됐는지 확인한다. 생성 파일은 직접 고치지 않는다.
3. 새 기능이면 `src/features/workspace/<기능>/`(또는 `gate/`) 폴더를 만들고 `api.ts`, 순수 계산(`*Data.ts`), 훅(`use*.ts`), 부품(`*.tsx`), `index.ts`를 둔다.
4. 새 변경 알림 종류가 생겼다면 `src/app/changes/changeKeys.ts`에 다시 받을 Query key를 더한다.
5. 새 역할 권한이 생겼다면 `src/features/gate/auth/roles.ts`의 `Action`과 `can` 표를 서버의 `Action`과 맞춘다.
6. 새 탭이면 `src/app/MainScreen.tsx`에 기능의 `index.ts`로 연결하고, 다른 기능을 부르는 방향이 늘었으면 ADR 0028과 `eslint.config.js`에 추가한다.
7. 순수 계산 단위 테스트와 화면 동작 테스트(`*.test.ts(x)`)를 같은 폴더에 둔다.
8. `npm --prefix app/ui run format && just check-names check-ui && npm --prefix app/ui run build`를 통과시킨다.

## 나중에 붙일 것

- **TLS(HTTPS)**: 호스트 HTTP·SSE 요청은 `src/api/client.ts`·`src/api/changes.ts`, Tauri 앱 명령은 `src/api/appCommands.ts` 한 곳으로 모여 있다. 다른 파일의 `fetch`·`EventSource`·`WebSocket`·`XMLHttpRequest`·`@tauri-apps/*` 직접 호출은 ESLint가 막는다. 접속 모드 통신이 런처를 거치게 바뀌더라도 `src/api/` 층 안에서 바꿀 수 있다(ADR 0003의 7단계, ADR 0028).

## 검사

```sh
npm --prefix app/ui run format     # Prettier 포맷
just check-names check-ui          # 파일명 대소문자·포맷·ESLint·타입·Vitest 전체
npm --prefix app/ui run build      # 프로덕션 빌드 확인
npm --prefix app/ui test           # Vitest만 실행
```
