# 0027. 서버 API 명세: utoipa로 코드에서 만들고, /docs는 개발 빌드에서만

- 상태: 채택 (2026-12-05)
- 근거: [0008](0008-http-json-sse.md), [0023](0023-code-layout.md), [0026](0026-server-feature-dependencies.md)

## 상황

서버 요청 주소가 55개쯤 된다. 어느 주소가 무엇을 받고 돌려주는지 보려면 기능마다 `handler.rs`와 `dto.rs`를 열어야 한다. 화면 담당과 통합 테스트 담당도 같은 파일을 읽어 계약을 맞춘다. FastAPI의 `/docs`처럼 코드에서 명세(OpenAPI)를 만들어 한곳에서 보고 싶다.

Rust에는 실행 중에 코드를 들여다보는 기능(리플렉션)이 없어, 붙이기만 하면 명세가 나오지는 않는다. 타입과 요청 처리 함수에 표시를 달아야 한다. 0026까지 요청 처리는 `handler.rs`, 요청·응답 모양은 `dto.rs`에 모아 두어 표시를 달 자리는 정해져 있다.

이 서버는 기관 안 Wi-Fi의 모든 주소에서 요청을 받는다(ADR 0001). 배포한 앱에서 `/docs`를 열면 같은 Wi-Fi의 누구나 API 모양을 볼 수 있다.

## 선택지

도구

1. **utoipa**: 타입에 `ToSchema`, 요청 처리 함수에 `#[utoipa::path(...)]`를 단다. 라우터 코드는 그대로다. 가장 널리 쓰인다.
2. aide: 라우터를 등록하는 코드에서 명세를 만든다. 표시는 적지만 주소 등록을 모두 `ApiRouter`로 바꿔야 하고 자료가 적다.

보는 곳

1. **개발 빌드에서만 `/docs`(Swagger UI)를 띄우고, 명세 파일 `openapi.json`도 만들어 커밋한다**
2. 개발 빌드 `/docs`만
3. `openapi.json` 파일만

화면용 타입(ts-rs)

1. **그대로 둔다**: 같은 Rust 타입에 `TS`와 `ToSchema`를 함께 단다.
2. 명세에서 TypeScript 타입을 만든다(openapi-typescript 등): 표시는 하나로 줄지만 화면의 생성 타입이 바뀐다.

## 결정

- utoipa로 명세를 만든다. `dto.rs`의 요청·응답 타입에 `ToSchema`(쿼리는 `IntoParams`), `handler.rs`의 요청 처리 함수에 `#[utoipa::path(...)]`를 단다. 명세 묶음(`#[derive(OpenApi)]`)은 `router.rs`처럼 모든 기능을 아는 crate 맨 위 `api_docs.rs`에 두고, 공통 오류 응답 모양은 `http/error.rs`의 것을 쓴다. `http/`는 기능을 모르는 층이라 명세 묶음을 두지 않는다(0023).
- 명세 파일 `app/server/openapi.json`을 테스트로 만들고 커밋한다. 코드와 어긋나면 `just check`가 실패한다(ts-rs 생성 파일과 같은 방식). 라우터의 주소와 명세의 주소가 모두 같은지도 테스트로 본다.
- `/docs`의 Swagger UI는 cargo 기능 `api-docs`를 켤 때만 붙인다. `just dev`만 이 기능을 켜고, 배포 빌드(`just build`, CI 출시 빌드)는 켜지 않는다. Swagger UI 파일은 crate에 묶인 것(`vendored`)을 써서 빌드 중 내려받지 않는다.
- ts-rs는 그대로 둔다. 화면 코드는 바뀌지 않는다.
- 오류 응답은 공통 모양 하나(`code`, `message`, 칸 오류)로 적고, 주소마다 나올 수 있는 HTTP 상태를 적는다.

## 이유

- utoipa는 지금 라우터를 고치지 않고 표시만 더한다. 유지보수자에게 익숙한 FastAPI·Spring의 표시 방식과 비슷하다.
- 개발 빌드에서만 `/docs`를 열면 배포한 앱이 API 모양을 Wi-Fi에 드러내지 않는다. 저장소가 공개라 명세 파일 자체는 비밀이 아니다.
- 명세 파일을 커밋하면 앱을 켜지 않고도 계약을 읽을 수 있고, 리뷰에서 API가 바뀐 줄이 보인다.
- ts-rs와 utoipa는 같은 Rust 타입에서 나오므로 서로 어긋나지 않는다. 화면 생성 타입을 바꾸는 일은 이득에 비해 범위가 크다.

## 결과

- 새 의존성: `utoipa`(항상), `utoipa-swagger-ui`(`api-docs` 기능일 때만).
- 새 주소를 만들 때 `#[utoipa::path]`와 `ToSchema`를 함께 단다. 빠뜨리면 주소 비교 테스트가 실패한다.
- dto 타입에 표시가 하나 더 붙는다(`TS`, `ToSchema`). 나중에 화면 타입을 명세에서 만들기로 하면 ts-rs를 뺄 수 있다.
