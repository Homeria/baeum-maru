-- [BR-C1]: 확정 받기는 학기마다 정한다. 0 끄기(기본), 1 켜기
ALTER TABLE terms ADD COLUMN confirmation_required INTEGER NOT NULL DEFAULT 0
    CHECK (confirmation_required IN (0, 1));
