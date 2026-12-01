-- [BR-C2, BR-C4]: 확정과 잘못 누른 확정 바로잡기를 선발 결과 변경 기록에 남긴다
-- SQLite는 CHECK를 고칠 수 없어서 같은 모양의 새 테이블로 옮긴다. 기록은 그대로 옮기고 id도 지킨다

DROP TRIGGER selection_changes_no_update;
DROP TRIGGER selection_changes_no_delete;

CREATE TABLE selection_changes_new (
    id INTEGER PRIMARY KEY,
    -- 마감 뒤 신청은 지울 수 없어(BR-D1) 외래 키로 가리킨다
    application_id INTEGER NOT NULL REFERENCES applications (id) ON DELETE NO ACTION,
    -- withdrawn: 포기, accepted/declined/unreachable: 연락 결과, confirmed: 확정,
    -- corrected: 잘못 처리한 포기·확정 바로잡기
    kind TEXT NOT NULL CHECK (
        kind IN ('withdrawn', 'accepted', 'declined', 'unreachable', 'confirmed', 'corrected')
    ),
    -- 바뀌기 전과 뒤의 신청 상태. 연락 안 됨은 대기 그대로라 둘이 같다
    from_status TEXT NOT NULL CHECK (
        from_status IN ('selected', 'waitlisted', 'withdrawn', 'confirmed')
    ),
    to_status TEXT NOT NULL CHECK (
        to_status IN ('selected', 'waitlisted', 'withdrawn', 'confirmed')
    ),
    -- 포기는 선택, 바로잡기는 필수 [BR-W8, BR-C4]
    reason TEXT CHECK (reason IS NULL OR length(reason) > 0),
    changed_by INTEGER NOT NULL REFERENCES staff (id) ON DELETE NO ACTION,
    -- UTC, ISO 8601
    changed_at TEXT NOT NULL,
    CHECK (kind <> 'corrected' OR reason IS NOT NULL),
    -- 종류마다 가능한 상태 바뀜만
    CHECK (
        (kind = 'withdrawn' AND from_status IN ('selected', 'waitlisted') AND to_status = 'withdrawn')
        OR (kind = 'accepted' AND from_status = 'waitlisted' AND to_status = 'selected')
        OR (kind = 'declined' AND from_status = 'waitlisted' AND to_status = 'withdrawn')
        OR (kind = 'unreachable' AND from_status = 'waitlisted' AND to_status = 'waitlisted')
        OR (kind = 'confirmed' AND from_status = 'selected' AND to_status = 'confirmed')
        OR (kind = 'corrected' AND from_status = 'withdrawn' AND to_status IN ('selected', 'waitlisted'))
        OR (kind = 'corrected' AND from_status = 'confirmed' AND to_status = 'selected')
    )
) STRICT;

INSERT INTO selection_changes_new
    (id, application_id, kind, from_status, to_status, reason, changed_by, changed_at)
SELECT id, application_id, kind, from_status, to_status, reason, changed_by, changed_at
FROM selection_changes;

DROP TABLE selection_changes;
ALTER TABLE selection_changes_new RENAME TO selection_changes;

-- 신청마다 마지막 연락 결과, 마지막 포기 전 상태를 찾을 때
CREATE INDEX selection_changes_application ON selection_changes (application_id, id);

-- [BR-W7]: 고치거나 지우지 않음
CREATE TRIGGER selection_changes_no_update BEFORE UPDATE ON selection_changes
BEGIN
    SELECT RAISE(ABORT, 'selection_changes는 고칠 수 없음');
END;

CREATE TRIGGER selection_changes_no_delete BEFORE DELETE ON selection_changes
BEGIN
    SELECT RAISE(ABORT, 'selection_changes는 지울 수 없음');
END;
