-- 결과 명단 종류에 출석부를 더한다 [BR-P1, BR-P12].
-- SQLite는 CHECK를 고칠 수 없어 표를 새로 만들고 기록을 그대로 옮긴다. 칸, 색인, 트리거는
-- 20261123090000_create_roster_exports.sql과 같고 kind의 CHECK만 다르다.
-- 다른 표가 이 표를 가리키지 않아 지우고 다시 만들어도 외래 키가 깨지지 않는다.
CREATE TABLE roster_exports_new (
    id INTEGER PRIMARY KEY,
    term_id INTEGER NOT NULL REFERENCES terms (id) ON DELETE NO ACTION,
    -- raw: 원본, posted_by_course: 게시용 강좌별, posted_by_member: 게시용 회원별,
    -- attendance: 출석부
    kind TEXT NOT NULL
        CHECK (kind IN ('raw', 'posted_by_course', 'posted_by_member', 'attendance')),
    -- 넣은 칸과 가린 칸. 칸 이름을 쉼표로 이은 글자 (예: course_name,result,name,member_no)
    included_columns TEXT NOT NULL CHECK (length(included_columns) > 0),
    -- 가린 칸이 없으면 빈 글자
    masked_columns TEXT NOT NULL,
    mask_char TEXT NOT NULL CHECK (mask_char IN ('circle', 'asterisk', 'x')),
    -- 명단에 넣은 강좌 수 (선발을 마감한 강좌)
    course_count INTEGER NOT NULL CHECK (course_count > 0),
    exported_by INTEGER NOT NULL REFERENCES staff (id) ON DELETE NO ACTION,
    -- UTC, ISO 8601
    exported_at TEXT NOT NULL
) STRICT;

INSERT INTO roster_exports_new
    (id, term_id, kind, included_columns, masked_columns, mask_char, course_count,
     exported_by, exported_at)
SELECT id, term_id, kind, included_columns, masked_columns, mask_char, course_count,
       exported_by, exported_at
FROM roster_exports;

-- 지우기를 막는 트리거부터 없앤다
DROP TRIGGER roster_exports_no_update;
DROP TRIGGER roster_exports_no_delete;
DROP TABLE roster_exports;
ALTER TABLE roster_exports_new RENAME TO roster_exports;

CREATE INDEX roster_exports_term ON roster_exports (term_id, id);

CREATE TRIGGER roster_exports_no_update BEFORE UPDATE ON roster_exports
BEGIN
    SELECT RAISE(ABORT, 'roster_exports는 고칠 수 없음');
END;

CREATE TRIGGER roster_exports_no_delete BEFORE DELETE ON roster_exports
BEGIN
    SELECT RAISE(ABORT, 'roster_exports는 지울 수 없음');
END;
