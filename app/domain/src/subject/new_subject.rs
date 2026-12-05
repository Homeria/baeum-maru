//! 새 과목 입력과 확인.

use super::{CategoryName, SubjectError, SubjectName};

/// 화면에서 받은 과목 입력. 확인 전이라 글자 그대로다.
#[derive(Debug, Clone, Copy)]
pub struct SubjectInput<'a> {
    /// 과목 이름.
    pub name: &'a str,
    /// 분류. 선택.
    pub category: Option<&'a str>,
}

/// 확인을 통과한 과목. DB에 저장하기 전의 모양이다.
///
/// BR-J1: 이름 겹침은 DB가 [`SubjectName::key`]로 막는다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewSubject {
    name: SubjectName,
    category: Option<CategoryName>,
}

impl NewSubject {
    /// 입력을 모두 확인한다.
    ///
    /// # Errors
    ///
    /// 틀린 항목이 있으면 [`SubjectError`]를 항목 순서(이름, 분류)대로 **모두** 모아 돌려준다.
    pub fn parse(input: SubjectInput<'_>) -> Result<Self, Vec<SubjectError>> {
        let name = SubjectName::parse(input.name);
        let category = input.category.map_or(Ok(None), CategoryName::parse);

        match (name, category) {
            (Ok(name), Ok(category)) => Ok(NewSubject { name, category }),
            (name, category) => Err([name.err(), category.err()].into_iter().flatten().collect()),
        }
    }

    /// 과목 이름.
    pub fn name(&self) -> &SubjectName {
        &self.name
    }

    /// 분류.
    pub fn category(&self) -> Option<&CategoryName> {
        self.category.as_ref()
    }
}

#[cfg(test)]
mod tests;
