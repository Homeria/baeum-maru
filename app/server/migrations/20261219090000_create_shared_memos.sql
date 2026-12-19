-- 공용 메모. 직원끼리 남기고 함께 보는 짧은 글 (BR-N1~N4).
CREATE TABLE shared_memos (
    -- AUTOINCREMENT: 지운 메모의 번호를 새 메모가 다시 쓰지 않는다. 확인 창을 열어 둔 화면이
    -- 다른 메모를 지우지 않게 한다
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    -- 쓴 직원. 직원 계정은 지우지 않고 사용 중지하므로(BR-K6) 이름이 계속 보인다
    staff_id INTEGER NOT NULL REFERENCES staff (id) ON DELETE NO ACTION,
    -- [BR-N1]: 1~500자. 앞뒤 공백은 앱이 뺀다. 회원 정보가 적힐 수 있어 로그에 찍지 않는다
    content TEXT NOT NULL CHECK (length(content) BETWEEN 1 AND 500),
    -- UTC, ISO 8601. [BR-N3]: 여기서 30일이 지나면 지운다
    created_at TEXT NOT NULL
) STRICT;

CREATE INDEX shared_memos_created ON shared_memos (created_at);
