-- 강사. 학기가 바뀌어도 이어지고, 강좌마다 고른다 (BR-I1~I3).
CREATE TABLE instructors (
    id INTEGER PRIMARY KEY,
    -- [BR-I1]: 이름이 같은 강사도 둘 수 있어 UNIQUE를 두지 않는다
    name TEXT NOT NULL CHECK (name <> ''),
    -- 숫자만. 이름이 같은 강사를 구분한다. 형식은 앱이 확인
    phone TEXT NOT NULL CHECK (phone <> ''),
    -- 선택. 200자까지인지는 앱이 확인
    memo TEXT CHECK (memo <> ''),
    -- UTC, ISO 8601
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
) STRICT;
