# 0026. server 기능끼리 부르는 방향: 한 표로 다시 적고 순환을 없앤다

- 상태: 채택 (2026-12-05)
- 근거: [0023](0023-code-layout.md)
- 대체: 0023의 "의존 방향" 표와 구현 메모의 표 고침

## 상황

0023은 기능 폴더끼리 한 방향으로만 부르고 그 방향을 표에 적기로 했다. 그 뒤 기능 폴더로 옮기며 "표는 이렇게 읽는다"는 고침 메모가 여섯 번 붙어, 실제 의존을 알려면 메모를 모두 읽어야 했다. 코드를 다시 보니 셋이 어긋나 있었다.

- auth와 접속 기록이 서로 불렀다. 접속 기록 화면은 auth의 로그인 확인을 쓰고, auth는 로그인 기록을 남기려고 `access_logs::repository`를 불렀다. 0023은 "층 단위로는 순환이 없다"는 해석으로 넘어갔다.
- 다른 기능의 `handler.rs`를 부르는 곳이 있었다. 칸 이름 짝짓기(`field_name`), 학기 입력 확인(`terms::handler::parse`), 학기 있는지 확인(`require_term`)이다.
- conventions.md는 "기능끼리 service를 부르지 않는다"고 했지만 신청 → 추첨, 추첨·넘기기 → 백업이 이미 service를 부르고 있었다.

## 결정

### 다른 기능의 무엇을 부를 수 있나

- 부를 수 있는 것: `repository`, `service`, `dto`, `error`, 그리고 auth의 `middleware`(로그인한 직원, 기기 확인).
- 부르지 않는 것: `handler`. 요청 처리는 그 기능의 주소만 맡는다. 여러 기능이 쓰는 확인은 `dto`(요청 JSON 칸 이름과 입력 확인)나 `repository`(있는지 읽기)에 둔다.
- 접속 기록 남기기(`AccessEvent`와 기록 함수)는 기능이 아니라 공통층 `infra/access_log.rs`에 둔다. 로그인, 직원, 기기, 백업, 넘기기가 모두 남기는 일이기 때문이다. `features/access_logs/`는 기록 보기 화면만 맡는다.
- 순환은 없어야 한다. 새 방향이 필요하면 이 표를 고친다.

### 의존 방향 표

`auth`의 로그인 확인(`middleware`)은 모든 기능이 쓰므로 표에서 뺐다.

| 부르는 쪽 | 부르는 기능(무엇을) |
|---|---|
| `applications` | `members`(신규 접수의 회원 저장, 칸 이름), `terms`(있는지), `lotteries`(진행 중인 추첨 취소), `selection_results`(추가 신청 결과) |
| `selection_results` | `terms`(있는지), `lotteries`(진행 중인 추첨) |
| `lotteries` | `terms`(있는지), `backups`(추첨 직전·마감 직전 백업) |
| `rosters` | `terms`, `courses`, `members`, `selection_results`(명단에 넣을 값 읽기) |
| `courses` | `terms`(있는지, 새 학기 준비의 학기 입력 확인) |
| `backups` | `courses`(추첨 직전 백업에 붙일 강좌 이름) |
| `handover` | `auth`(PIN 확인, 계정 읽기), `backups`(넘기기 전 백업) |
| `devices` | `auth`(PIN 확인, 계정 읽기) |
| `staff` | `auth`(역할 코드, 계정 읽기) |
| `setup` | `staff`(칸 이름), `organization`(기관 이름 읽기·저장, 칸 이름) |
| 나머지(`members`, `subjects`, `rooms`, `instructors`, `priority_reasons`, `terms`, `access_logs`, `auth`, `organization`) | 없음 |

```text
router → features → http, infra → domain
           │
           └ 기능끼리는 위 표의 방향으로만, repository·service·dto·error·auth middleware만
```

## 이유

- 표 하나만 보면 실제 의존을 안다. 고침 메모를 읽지 않아도 된다.
- 기능 사이 순환이 없어 한 기능을 고칠 때 영향이 한 방향으로만 간다.
- handler를 부르지 않으면 요청 처리 함수가 그 기능의 주소에만 묶인다. 나중에 API 명세 표시를 handler에 달 때 다른 기능이 영향을 받지 않는다.
- service를 부르는 것을 막지 않는 것은, 트랜잭션과 규칙이 service에 있기 때문이다. 다른 기능이 repository를 직접 불러 규칙을 건너뛰는 것보다 낫다.

## 결과

- 0023의 "의존 방향" 표와 구현 메모의 표 고침(#88, #90, #92, #94의 방향 메모)은 이 기록으로 대체한다. 0023의 층 방향(`router → features → http, infra → domain`)과 나머지 결정은 그대로다.
- `features/access_logs/`의 기록 남기기를 `infra/access_log.rs`로 옮기고, 다른 기능이 부르던 `handler` 함수를 `dto`와 `repository` 쪽으로 옮긴다(#160).
- 지금은 사람이 지킨다. 표에 없는 `use crate::features::…`가 생기면 리뷰에서 막는다.
