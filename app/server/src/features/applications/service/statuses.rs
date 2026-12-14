//! 강좌 현황: 학기 강좌마다 신청 인원, 선발 단계, 마감한 강좌의 결과 인원을 한 번에 읽는다.

use std::collections::HashMap;

use sqlx::SqlitePool;

use crate::features::applications::repository;
use crate::features::lotteries::repository::{self as lotteries, SelectionStage};
use crate::features::selection_results::repository::ClosedCourse;
use crate::features::selection_results::service as selection_results;
use crate::infra::db::decode_error;

/// 강좌 하나의 현황.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CourseStatus {
    pub course_id: i64,
    /// 유효한 신청 인원.
    pub applications: i64,
    /// 그중 자리 보장 사유가 붙은 인원(BR-S4).
    pub guaranteed: i64,
    pub stage: SelectionStage,
    /// 마감한 강좌만 있다.
    pub closed: Option<ClosedCourse>,
}

/// `term_id` 학기의 신청 받는 강좌의 현황. 자유 수강 강좌(BR-T9)는 신청이 없어 뺀다. 강좌 id 순서.
///
/// 세 가지를 같은 때의 모습으로 읽도록 트랜잭션 하나에서 읽는다.
pub async fn course_statuses(
    pool: &SqlitePool,
    term_id: i64,
) -> Result<Vec<CourseStatus>, sqlx::Error> {
    let mut tx = pool.begin().await?;
    let counts = repository::counts_in_term(&mut tx, term_id).await?;
    let stages: HashMap<i64, SelectionStage> = lotteries::stages_in_term(&mut tx, term_id)
        .await?
        .into_iter()
        .map(|course| (course.course_id, course.stage))
        .collect();
    let closed: HashMap<i64, ClosedCourse> = selection_results::closed_courses(&mut tx, term_id)
        .await?
        .into_iter()
        .map(|course| (course.course_id, course))
        .collect();

    counts
        .into_iter()
        .map(|course| {
            let stage = stages
                .get(&course.course_id)
                .copied()
                .ok_or_else(|| decode_error("강좌의 선발 단계가 없습니다"))?;
            Ok(CourseStatus {
                course_id: course.course_id,
                applications: course.applications,
                guaranteed: course.guaranteed,
                stage,
                closed: closed.get(&course.course_id).copied(),
            })
        })
        .collect()
}
