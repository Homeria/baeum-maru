# 0028. ui의 층 방향, 기능 공개 표면, 기능끼리 부르는 방향

- 상태: 채택 (2026-12-05)
- 근거: [0023](0023-code-layout.md), [0025](0025-domain-concept-folders.md), [0026](0026-server-feature-dependencies.md), `docs/conventions.md` "화면 파일"
- 대체: 0023의 "ui 안" 의존 방향 설명("기능 폴더끼리는 부르지 않는다")

## 상황

0023은 화면(`app/ui`)을 `app/`, `features/`, `components/`, `api/`, `lib/` 다섯 층으로 나누고 "기능 폴더끼리는 부르지 않고 같이 쓰면 공통 폴더로 올린다"고 적었다. #112에서 기능 폴더로 옮긴 뒤 새 기능(신규 접수, 확정 받기, 새 학기 준비, 신청 규칙, 강사, 출석부)이 붙으면서 실제 코드와 규칙 사이에 틈이 생겼다.

- 학기 바(`TermBar`), 강좌 이름(`courseName`), 회원 목록(`MemberList`), 신청 강좌 선택(`CourseChoiceList`)처럼 특정 개념이 주인인 부품·함수를 다른 탭이 빌려 쓰는 일이 자연스럽게 늘었다. 이것을 모두 `components/`나 `lib/`로 올리면 공통 폴더가 업무 개념으로 비대해진다.
- 반대로 기능 폴더에 목차 파일(`index.ts`)이 없어, 다른 기능이 남의 안쪽 파일과 `*.module.css`까지 직접 가져온다(126곳).
- 전화번호 표시(`members/formatPhoneNumber.ts`)나 시각 표시(`accessLogData.ts`, `backupData.ts`)처럼 주인이 없는 도구가 기능 폴더에 있어 억지 의존(`devices → access-logs`, `instructors → members`)이 생겼다.
- `components/form/formErrors.ts`가 `api/client.ts`를 부르고, 탭이 아닌 앱 껍질 기능(`changes`, `host`)이 `workspace/`에 들어 있으며, 5개 파일이 `api/appCommands.ts`를 거치지 않고 `@tauri-apps/api/core`를 직접 부른다.

domain(0025)과 server(0026)에서 쓴 같은 기준(값의 자리, 공개 표면, 단방향 의존 표, 순환 금지)을 ui에도 맞추고, ESLint 규칙으로 바로 검사한다.

## 결정

### 1. 층 방향

```text
app → features → components, api, lib
```

- `lib/`: 화면(React)·서버를 모르는 순수 도구(날짜·시각 표시, 전화번호 표시 등). 다른 층을 부르지 않는다.
- `api/`: 공통 HTTP·SSE 요청(`client.ts`, `changes.ts`), 세션(`session.ts`), 앱 명령(`appCommands.ts`), 폼 오류 변환(`formErrors.ts`), ts-rs 생성 타입(`generated/`). `components/`, `features/`, `app/`을 부르지 않는다.
- `components/`: 업무 개념을 모르는 공통 화면 부품과 스타일(`ui/`, `surface/`, `overlay/`, `shell/`, `tabs/`). `api/`, `features/`, `app/`을 부르지 않는다. 내부에서는 `shell → overlay, surface, ui` 방향으로만 부른다.
- `features/`: 로그인 전 관문(`gate/`)과 로그인 뒤 업무(`workspace/`) 기능 폴더. `app/`을 부르지 않는다.
- `app/`: 진입점, 로그인 전후 흐름 분기(`App`, `StaffFlow`, `MainScreen`), 앱 전체에서 도는 변경 알림(`changes/`)과 호스트 상태(`host/`).

### 2. 기능 공개 표면 (`index.ts`)

- 모든 기능 폴더(`features/gate/*`, `features/workspace/*`)는 `index.ts` 하나를 공개 표면으로 둔다.
- 다른 기능과 `app/`은 상대 폴더 목차(예: `../terms`, `../courses`)로만 가져온다. 남의 기능 안쪽 파일과 `*.module.css`는 직접 가져오지 않는다.
- 여러 기능이 함께 쓰는 레이아웃 스타일은 `components/`로 올린다.
- 여러 기능이 쓰지만 어느 개념의 규칙도 아닌 순수 도구(전화번호 표시, 날짜·시각 표시)는 `lib/`에 둔다. 특정 개념이 규칙을 정하는 부품·함수(`TermBar`, `courseName`, `MemberList` 등)는 그 기능 폴더에 두고 `index.ts`로 내보낸다.

### 3. 기능끼리 부르는 방향 (순환 금지)

`gate/`와 `workspace/`는 층이 아니라 로그인 전후 화면 단계로 나눈 묶음이다. 기능 폴더 단위로 순환이 없어야 하며, 아래 표에 있는 방향으로만 부른다. `gate/auth`의 권한 확인(`useCan`)은 여러 업무 기능이 공통으로 쓰므로 표에서 뺐다.

| 부르는 쪽 | 부르는 기능(무엇을) |
|---|---|
| `gate/broken-db` | `workspace/backups` (복원 원본 타입, 백업 종류·미리보기 계산) |
| `gate/handover` | `gate/auth` (관리자 PIN 칸) |
| `gate/remote` | `gate/handover` (넘겨받기 화면), `gate/run-mode` (실행 모드 바꾸기) |
| `gate/run-mode` | `gate/auth` (관리자 PIN 칸, 로그인 직원 목록), `gate/handover` (넘겨받기 화면) |
| `gate/setup-basics` | `workspace/rooms`, `workspace/subjects`, `workspace/priority-reasons` (기초 정보 등록·삭제 API와 폼 계산) |
| `workspace/intake` | `workspace/applications` (공통 조회 훅, 강좌 선택·우선 배정·규칙 위반 창), `workspace/members` (회원 입력 칸·계산), `workspace/courses` (강좌 이름), `workspace/terms` (학기 바) |
| `workspace/applications` | `workspace/courses` (강좌·인원·단계), `workspace/members` (회원 목록·조회), `workspace/terms` (학기 바·조회), `workspace/rooms` (강의실·동 표시), `workspace/priority-reasons` (우선 배정 사유 목록), `workspace/selection-results` (마감 강좌 목록) |
| `workspace/selection` | `workspace/courses` (강좌·인원·단계), `workspace/terms` (학기 바·조회) |
| `workspace/selection-results` | `workspace/courses` (강좌 목록·이름), `workspace/terms` (학기 바·조회) |
| `workspace/courses` | `workspace/terms` (학기 바·학기 폼·규칙 칸), `workspace/subjects` (과목 목록), `workspace/rooms` (강의실 목록·동 표시), `workspace/instructors` (강사 목록·이름 표기) |
| `workspace/reference-data` | `gate/auth` (기관 이름 수정 API·권한), `workspace/terms` (최근 학기 조회), `workspace/courses` (최근 학기 강좌 수 집계), `workspace/subjects`, `workspace/rooms`, `workspace/instructors`, `workspace/priority-reasons` (기초 정보 하위 탭 묶기) |
| `workspace/staff` | `gate/auth` (역할 이름, PIN 확인 계산), `workspace/access-logs` (직원 관리 하위 탭 묶기) |
| `workspace/backups` | `gate/handover` (호스트 넘기기 대화상자) |
| `workspace/devices` | `gate/run-mode` (호스트 PC 여부 훅) |
| 나머지(`gate/auth`, `members`, `terms`, `subjects`, `rooms`, `instructors`, `priority-reasons`, `access-logs`) | 없음 |

새 방향이 필요하면 순환이 생기지 않는지 확인하고 이 표를 함께 고친다.

### 4. 통신·앱 명령 단일 창구 (TLS 대비)

- 호스트 HTTP·SSE 요청은 `api/client.ts` 한 곳만 쓴다. 다른 파일에서 `fetch`, `EventSource`, `WebSocket`, `XMLHttpRequest`를 직접 부르지 않는다.
- Tauri 앱 명령 호출(`@tauri-apps/api/core`)은 `api/appCommands.ts` 한 곳만 쓴다.
- 나중에 TLS(HTTPS) 도입으로 다른 PC 요청이 WebView `fetch` 대신 앱 명령을 거치게 되더라도 `api/client.ts`와 `api/changes.ts`, `api/appCommands.ts` 안에서 바꿀 수 있게 한다.

### 5. 자동 검사 (ESLint)

새 npm 의존성을 늘리지 않고 `app/ui/eslint.config.js`의 ESLint 기본 규칙(`no-restricted-imports`, `no-restricted-globals`)으로 아래를 강제한다.

- 층 방향 위반(`lib`, `api`, `components`, `features`)
- 다른 기능 폴더 안쪽 파일(`../<기능>/<내부 파일>`) 직접 import 금지
- `api/client.ts` 밖의 `fetch`·`EventSource`·`WebSocket`·`XMLHttpRequest` 금지
- `api/appCommands.ts` 밖의 `@tauri-apps/*` import 금지

## 이유

- **기능별 `index.ts` 공개 표면**: 내부 부품이나 훅을 나누거나 이름을 바꿔도 `index.ts`만 유지하면 다른 기능이 깨지지 않는다.
- **값의 자리 일관성**: domain(0025)·server(0026)와 같은 기준으로 두어 "이 함수는 왜 `members`에 있지?" 같은 혼란을 없앤다.
- **린트로 규칙 고정**: server에서는 문서 표로 지키는 경계를, 화면에서는 추가 패키지 없이 `just check-ui` 단계에서 자동으로 막을 수 있다.
- **단일 통신 창구**: 추후 TLS 도입이나 오류 처리 변경 시 바꿀 범위를 `api/` 한 층으로 묶어 둔다.

## 결과

- 0023의 "ui 안" 의존 방향 설명("기능 폴더끼리는 부르지 않는다")을 이 기록으로 대체한다. 0023의 폴더 나눔(`app/`, `api/`, `components/`, `lib/`, `features/{gate,workspace}`)은 그대로다.
- `refactor/ui-layout`(#164)에서 공통 도구·스타일·앱 껍질·앱 명령 자리를 옮기고, 기능별 `index.ts`와 ESLint 규칙, `app/ui/README.md`를 차례로 적용한다.
- `docs/conventions.md`의 "화면 파일" 절을 이 규칙에 맞춰 갱신한다.
