//! 신청 규칙 확인. A1~A3은 학기 설정([`ApplicationRules`])을 따르고, A4는 늘 지킨다.

use super::ApplicationRule;
use crate::course::Schedule;
use crate::term::ApplicationRules;

/// 규칙을 판단하는 데 필요한 강좌 정보.
#[derive(Debug, Clone, Copy)]
pub struct CourseForRules<'a> {
    /// 강좌 DB id.
    pub course_id: i64,
    /// 과목 DB id.
    pub subject_id: i64,
    /// 수업 시간. 주 2회 강좌는 두 줄이다.
    pub schedules: &'a [Schedule],
}

/// 신청하려는 강좌가 어긴 규칙 하나.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RuleViolation {
    /// 신청하려는 강좌.
    pub course_id: i64,
    /// 어긴 규칙.
    pub rule: ApplicationRule,
    /// 부딪힌 강좌. 이미 신청한 강좌이거나 이번에 함께 고른 강좌다.
    /// 최대 신청 개수(BR-A3)는 부딪힌 강좌가 없어서 `None`이다.
    pub other_course_id: Option<i64>,
}

/// 회원이 이미 유효한 신청을 낸 강좌 `applied`에 더해 `chosen` 강좌들을 신청할 때
/// 학기 설정 `rules`로 어기는 규칙을 모두 찾는다. 하나도 없으면 빈 목록이다.
///
/// - 고른 강좌마다 이미 신청한 강좌, 그다음 앞서 고른 강좌와 비교한다. 이번에 고른
///   강좌끼리 부딪히면 뒤에 고른 강좌에 붙인다.
/// - 같은 강좌면 BR-A4만 알린다. 같은 강좌는 시간도 과목도 같아서 다른 규칙은 덧붙이지 않는다.
/// - BR-A3은 고른 순서로 세어 한도를 넘친 강좌에 붙인다. BR-A4를 어긴 강좌는 새 신청이
///   아니라서 세지 않는다.
///
/// # Examples
///
/// ```
/// use baeum_domain::{
///     ApplicationRule, ApplicationRules, ClassTime, CourseForRules, Schedule, check_application,
/// };
/// use time::Weekday;
///
/// let time = |text| ClassTime::parse(text).unwrap();
/// let monday = [Schedule::new(Weekday::Monday, time("10:00"), time("11:00"), None).unwrap()];
/// let yoga = CourseForRules { course_id: 1, subject_id: 10, schedules: &monday };
/// let hangul = CourseForRules { course_id: 2, subject_id: 20, schedules: &monday };
///
/// let violations = check_application(&[yoga], &[hangul], ApplicationRules::default());
///
/// assert_eq!(violations.len(), 1);
/// assert_eq!(violations[0].rule, ApplicationRule::NoTimeOverlap);
/// assert_eq!(violations[0].other_course_id, Some(1));
/// ```
pub fn check_application(
    applied: &[CourseForRules<'_>],
    chosen: &[CourseForRules<'_>],
    rules: ApplicationRules,
) -> Vec<RuleViolation> {
    let mut violations = Vec::new();
    // BR-A3: 유효한 신청 수. 고른 강좌를 하나씩 더해 간다
    let mut count = applied.len();
    for (index, course) in chosen.iter().enumerate() {
        let mut duplicate = false;
        for other in applied.iter().chain(&chosen[..index]) {
            for rule in broken_rules(course, other, rules) {
                duplicate |= rule == ApplicationRule::NoDuplicate;
                violations.push(RuleViolation {
                    course_id: course.course_id,
                    rule,
                    other_course_id: Some(other.course_id),
                });
            }
        }
        if duplicate {
            continue;
        }
        count += 1;
        let over = rules
            .max_applications
            .is_some_and(|max| count > usize::from(max.value()));
        if over {
            violations.push(RuleViolation {
                course_id: course.course_id,
                rule: ApplicationRule::MaxApplications,
                other_course_id: None,
            });
        }
    }
    violations
}

/// 두 강좌를 함께 신청할 때 어기는 규칙. 학기 설정에서 끈 규칙은 보지 않는다.
fn broken_rules(
    course: &CourseForRules<'_>,
    other: &CourseForRules<'_>,
    rules: ApplicationRules,
) -> Vec<ApplicationRule> {
    if course.course_id == other.course_id {
        return vec![ApplicationRule::NoDuplicate];
    }
    let mut broken = Vec::new();
    let overlaps = course
        .schedules
        .iter()
        .any(|schedule| other.schedules.iter().any(|o| schedule.overlaps(*o)));
    if rules.time_overlap && overlaps {
        broken.push(ApplicationRule::NoTimeOverlap);
    }
    if rules.same_subject && course.subject_id == other.subject_id {
        broken.push(ApplicationRule::NoSameSubject);
    }
    broken
}

#[cfg(test)]
mod tests;
