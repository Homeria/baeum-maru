-- 호스트 인증서. 다른 PC와 암호화해서 주고받는 데 씀. 한 줄뿐 [BR-K18]
-- DB에 있어 백업과 호스트 넘기기에 함께 들어감 [ADR 0029]
CREATE TABLE host_certificate (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    -- 인증서(DER). 접속하는 PC에 보내는 공개된 값
    certificate BLOB NOT NULL,
    -- 비밀 키(PKCS#8 DER). 호스트 밖으로 내보내지 않음
    private_key BLOB NOT NULL,
    -- UTC, ISO 8601
    created_at TEXT NOT NULL
) STRICT;
