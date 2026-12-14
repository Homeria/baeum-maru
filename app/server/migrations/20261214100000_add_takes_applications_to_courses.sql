-- no-transaction
-- 자유 수강 강좌 (BR-T9): 강좌에 신청 받는지 칸을 더하고, 신청 받지 않는 강좌는 정원을 비운다.
--
-- SQLite는 칸의 NOT NULL과 CHECK를 바꾸지 못해 courses 표를 새로 만들어 옮긴다. 공식 문서
-- (https://www.sqlite.org/lang_altertable.html#otheralter)의 순서를 따른다. 외래 키 검사는
-- 트랜잭션 안에서 끌 수 없어서, 이 파일은 sqlx의 트랜잭션 없이 돌리고 직접 BEGIN·COMMIT한다.
-- 옛 표를 지울 때 수업 시간이 연쇄로 지워지지 않게 외래 키 검사를 끄고, 끝나면 다시 켠다.

PRAGMA foreign_keys = OFF;

BEGIN IMMEDIATE;

CREATE TABLE courses_new (
    id INTEGER PRIMARY KEY,
    -- [BR-T5]: 강좌가 있는 학기는 지울 수 없음
    term_id INTEGER NOT NULL REFERENCES terms (id) ON DELETE NO ACTION,
    -- [BR-J2]: 강좌가 쓰는 과목은 지울 수 없음
    subject_id INTEGER NOT NULL REFERENCES subjects (id) ON DELETE NO ACTION,
    -- 선택. 없으면 NULL (빈 글자로 두지 않음)
    level TEXT CHECK (level <> ''),
    section TEXT CHECK (section <> ''),
    -- [BR-T9]: 1이면 신청을 받고, 0이면 자유 수강 강좌
    takes_applications INTEGER NOT NULL DEFAULT 1 CHECK (takes_applications IN (0, 1)),
    -- [BR-T9]: 신청 받는 강좌만 정원이 있음
    capacity INTEGER CHECK (capacity BETWEEN 1 AND 200),
    -- UTC, ISO 8601
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    -- [BR-I2]: 강좌가 쓰는 강사는 지울 수 없음. 선택 (BR-I3)
    instructor_id INTEGER REFERENCES instructors (id),
    -- [BR-T8]: 강좌 번호. 선택
    number INTEGER CHECK (number BETWEEN 1 AND 9999),
    CHECK ((takes_applications = 1) = (capacity IS NOT NULL))
) STRICT;

-- 지금 있는 강좌는 모두 정원이 있어 신청 받는 강좌가 된다. 정원으로 정하므로, 옮긴 뒤 기록을 남기기 전에
-- 앱이 멈춰 이 파일을 다시 돌려도 자유 수강 강좌가 그대로 남는다.
INSERT INTO courses_new (
    id, term_id, subject_id, level, section, takes_applications, capacity,
    created_at, updated_at, instructor_id, number
)
SELECT
    id, term_id, subject_id, level, section, capacity IS NOT NULL, capacity,
    created_at, updated_at, instructor_id, number
FROM courses;

DROP TABLE courses;
ALTER TABLE courses_new RENAME TO courses;

-- 옛 표와 함께 지워진 색인을 다시 만든다
-- [BR-T3]: 같은 학기에 과목, 수준, 반이 같은 강좌는 하나
CREATE UNIQUE INDEX courses_unique_in_term
    ON courses (term_id, subject_id, IFNULL(level, ''), IFNULL(section, ''));
-- [BR-T8]: 같은 학기에 같은 번호는 하나 (번호 없는 강좌는 여럿)
CREATE UNIQUE INDEX courses_number_in_term ON courses (term_id, number);
-- 학기의 강좌 목록, 과목·강사가 쓰이는지 볼 때
CREATE INDEX courses_subject ON courses (subject_id);
CREATE INDEX courses_instructor_id ON courses (instructor_id);

COMMIT;

PRAGMA foreign_keys = ON;
