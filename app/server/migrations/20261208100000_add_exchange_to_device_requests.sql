-- 승인 번호를 호스트 인증서와 묶음 [BR-K15], [BR-K18], [ADR 0029]
-- SQLite는 NOT NULL을 뺄 수 없어서 새 테이블로 옮김
CREATE TABLE device_requests_new (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL CHECK (name <> ''),
    -- 승인 번호 6자리. 요청한 PC가 난수를 밝히기 전이면 NULL이고, 호스트 화면에 뜨지 않음
    code TEXT CHECK (length(code) = 6),
    -- 요청한 PC가 보낸 난수의 봉인(16진수 64자). 예전 방식의 요청이면 NULL
    commitment TEXT CHECK (length(commitment) = 64),
    -- 호스트가 낸 난수(16진수 64자). 예전 방식의 요청이면 NULL
    host_nonce TEXT CHECK (length(host_nonce) = 64),
    -- 요청한 PC가 받은 기기 증표의 해시. 허락하면 그대로 devices로 옮김
    token_hash BLOB NOT NULL UNIQUE CHECK (length(token_hash) = 32),
    -- UTC, ISO 8601
    requested_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    -- 허락했으면 만든 기기
    device_id INTEGER REFERENCES devices (id) ON DELETE NO ACTION
) STRICT;

INSERT INTO device_requests_new (id, name, code, token_hash, requested_at, status, device_id)
SELECT id, name, code, token_hash, requested_at, status, device_id FROM device_requests;

DROP TABLE device_requests;
ALTER TABLE device_requests_new RENAME TO device_requests;

CREATE INDEX device_requests_pending ON device_requests (status, requested_at);
