-- 기관 정보. 데이터 하나에 기관은 하나라 한 줄뿐 [BR-O1]
-- 이름을 아직 넣지 않은 기관은 줄이 없음
CREATE TABLE organization (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    name TEXT NOT NULL CHECK (name <> ''),
    -- UTC, ISO 8601
    updated_at TEXT NOT NULL
) STRICT;
