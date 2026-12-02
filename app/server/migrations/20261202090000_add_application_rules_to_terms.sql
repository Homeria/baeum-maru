-- [BR-A1~A3]: 신청 규칙을 학기마다 정한다. 기존 학기는 지금까지와 같게(둘 다 켜기, 제한 없음) 시작한다
ALTER TABLE terms ADD COLUMN time_overlap_rule INTEGER NOT NULL DEFAULT 1
    CHECK (time_overlap_rule IN (0, 1));
ALTER TABLE terms ADD COLUMN same_subject_rule INTEGER NOT NULL DEFAULT 1
    CHECK (same_subject_rule IN (0, 1));
-- 없으면 제한 없음
ALTER TABLE terms ADD COLUMN max_applications INTEGER
    CHECK (max_applications BETWEEN 1 AND 50);

-- [BR-A6]: 최대 신청 개수(BR-A3)도 규칙 예외를 줄 수 있다
-- SQLite는 CHECK를 고칠 수 없어서 같은 모양의 새 테이블로 옮긴다. 기록은 그대로 옮기고 id도 지킨다

DROP TRIGGER rule_overrides_no_update;

CREATE TABLE rule_overrides_new (
    id INTEGER PRIMARY KEY,
    -- 신청을 지우면(BR-D1) 함께 지운다. 지운 일은 삭제 기록에 남는다
    application_id INTEGER NOT NULL REFERENCES applications (id) ON DELETE CASCADE,
    -- [BR-A7]: 같은 강좌 두 번 신청(BR-A4)은 예외를 줄 수 없어서 여기 없다
    rule TEXT NOT NULL CHECK (
        rule IN ('no_time_overlap', 'no_same_subject', 'max_applications')
    ),
    reason TEXT NOT NULL CHECK (reason <> ''),
    staff_id INTEGER NOT NULL REFERENCES staff (id) ON DELETE NO ACTION,
    -- UTC, ISO 8601
    created_at TEXT NOT NULL,
    UNIQUE (application_id, rule)
) STRICT;

INSERT INTO rule_overrides_new (id, application_id, rule, reason, staff_id, created_at)
SELECT id, application_id, rule, reason, staff_id, created_at
FROM rule_overrides;

DROP TABLE rule_overrides;
ALTER TABLE rule_overrides_new RENAME TO rule_overrides;

-- 규칙 예외는 고치지 않음
CREATE TRIGGER rule_overrides_no_update BEFORE UPDATE ON rule_overrides
BEGIN
    SELECT RAISE(ABORT, 'rule_overrides는 고칠 수 없음');
END;
