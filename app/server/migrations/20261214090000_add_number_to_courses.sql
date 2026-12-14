-- 강좌 번호 (BR-T8: 선택). 기관이 정하는 정렬용 번호이고, 없으면 NULL.
ALTER TABLE courses ADD COLUMN number INTEGER CHECK (number BETWEEN 1 AND 9999);

-- [BR-T8]: 같은 학기에 같은 번호는 하나. UNIQUE는 NULL끼리를 다르다고 보므로 번호 없는 강좌는 여럿이어도 된다.
-- 번호가 겹치는지는 앱이 저장 전에 먼저 찾아 알린다. 이 색인은 마지막 안전장치다.
CREATE UNIQUE INDEX courses_number_in_term ON courses (term_id, number);
