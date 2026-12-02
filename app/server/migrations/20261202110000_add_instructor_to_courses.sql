-- 강좌의 강사 (BR-I3: 선택). 강좌가 쓰는 강사는 외래 키가 지우기를 막는다 (BR-I2).
ALTER TABLE courses ADD COLUMN instructor_id INTEGER REFERENCES instructors (id);

CREATE INDEX courses_instructor_id ON courses (instructor_id);
