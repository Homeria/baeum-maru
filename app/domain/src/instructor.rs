//! 강사 항목과 형식 확인 (BR-I1).

/// 강사 항목이 형식에 맞지 않는다.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum InstructorError {
    /// 이름이 비었다.
    #[error("강사 이름을 입력해 주세요")]
    EmptyName,
    /// 이름이 너무 길다.
    #[error("강사 이름은 20자까지 씁니다")]
    NameTooLong,
    /// 생년이 1900년보다 앞서거나 올해보다 뒤다.
    #[error("생년은 1900년부터 올해까지 넣습니다")]
    BirthYearOutOfRange,
}

/// 강사 이름. 1~20자이고 앞뒤 공백은 지운다. 이름이 같은 강사도 둘 수 있다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InstructorName(String);

impl InstructorName {
    /// 가장 긴 글자 수.
    pub const MAX_CHARS: usize = 20;

    /// 입력한 글자에서 강사 이름을 만든다.
    ///
    /// # Errors
    ///
    /// 비었으면 [`InstructorError::EmptyName`], 20자를 넘으면 [`InstructorError::NameTooLong`].
    pub fn parse(input: &str) -> Result<Self, InstructorError> {
        let trimmed = input.trim();
        match trimmed.chars().count() {
            0 => Err(InstructorError::EmptyName),
            n if n > Self::MAX_CHARS => Err(InstructorError::NameTooLong),
            _ => Ok(InstructorName(trimmed.to_owned())),
        }
    }

    /// 이름 글자.
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// 강사의 생년. 1900년부터 올해까지.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct BirthYear(i32);

impl BirthYear {
    /// 가장 이른 생년.
    pub const MIN: i32 = 1900;

    /// `this_year`(올해)를 기준으로 생년을 확인한다.
    ///
    /// # Errors
    ///
    /// 범위 밖이면 [`InstructorError::BirthYearOutOfRange`].
    ///
    /// # Examples
    ///
    /// ```
    /// use baeum_domain::BirthYear;
    ///
    /// assert!(BirthYear::new(1965, 2026).is_ok());
    /// assert!(BirthYear::new(2027, 2026).is_err());
    /// ```
    pub fn new(year: i64, this_year: i32) -> Result<Self, InstructorError> {
        i32::try_from(year)
            .ok()
            .filter(|year| (Self::MIN..=this_year).contains(year))
            .map(BirthYear)
            .ok_or(InstructorError::BirthYearOutOfRange)
    }

    /// 생년 숫자.
    pub fn value(self) -> i32 {
        self.0
    }
}

/// 화면에서 받은 강사 입력. 확인 전이다.
#[derive(Debug, Clone, Copy)]
pub struct InstructorInput<'a> {
    /// 이름.
    pub name: &'a str,
    /// 생년. 선택.
    pub birth_year: Option<i64>,
}

/// 확인을 통과한 강사. DB에 저장하기 전의 모양이다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewInstructor {
    name: InstructorName,
    birth_year: Option<BirthYear>,
}

impl NewInstructor {
    /// 입력을 모두 확인한다. 생년은 `this_year`(올해)까지 받는다.
    ///
    /// # Errors
    ///
    /// 틀린 항목이 있으면 [`InstructorError`]를 항목 순서(이름, 생년)대로 **모두** 모아 돌려준다.
    pub fn parse(input: InstructorInput<'_>, this_year: i32) -> Result<Self, Vec<InstructorError>> {
        let name = InstructorName::parse(input.name);
        let birth_year = input
            .birth_year
            .map(|year| BirthYear::new(year, this_year))
            .transpose();

        match (name, birth_year) {
            (Ok(name), Ok(birth_year)) => Ok(NewInstructor { name, birth_year }),
            (name, birth_year) => Err([name.err(), birth_year.err()]
                .into_iter()
                .flatten()
                .collect()),
        }
    }

    /// 이름.
    pub fn name(&self) -> &InstructorName {
        &self.name
    }

    /// 생년.
    pub fn birth_year(&self) -> Option<BirthYear> {
        self.birth_year
    }
}

#[cfg(test)]
mod tests;
