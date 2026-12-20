//! `/api/terms`의 요청·응답 JSON 모양과 DB·업무 규칙 타입 사이의 변환.

use baeum_domain::{MaxApplications, NewTerm, TermError, TermInput};
use serde::{Deserialize, Deserializer, Serialize};
use time::Date;
use ts_rs::TS;
use utoipa::ToSchema;

use super::repository::{TermRecord, TermSettings};

/// `POST /api/terms`, `PATCH /api/terms/{id}` 본문. 확인 전이다.
#[derive(Debug, Deserialize, TS, ToSchema)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct TermRequest {
    pub name: String,
    /// YYYY-MM-DD. 비웠으면 `null`.
    #[ts(type = "string | null")]
    pub starts_on: Option<Date>,
    /// YYYY-MM-DD. 비웠으면 `null`.
    #[ts(type = "string | null")]
    pub ends_on: Option<Date>,
    /// BR-C1: 확정 받기. 빼면 만들 때는 끄기, 고칠 때는 그대로.
    #[ts(optional)]
    pub confirmation_required: Option<bool>,
    /// BR-A1: 시간 겹침 금지. 빼면 만들 때는 켜기, 고칠 때는 그대로.
    #[ts(optional)]
    pub time_overlap_rule: Option<bool>,
    /// BR-A2: 같은 과목 중복 금지. 빼면 만들 때는 켜기, 고칠 때는 그대로.
    #[ts(optional)]
    pub same_subject_rule: Option<bool>,
    /// BR-A3: 최대 신청 개수(1~50). `null`이면 제한 없음. 빼면 만들 때는 제한 없음, 고칠 때는 그대로.
    #[serde(default)]
    #[ts(optional, type = "number | null")]
    #[schema(value_type = Option<i64>, required = false)]
    pub max_applications: Patch<i64>,
}

/// 고칠 때 칸을 뺐는지(그대로 두기), `null`을 보냈는지, 값을 보냈는지.
///
/// serde는 빠진 칸과 `null`을 둘 다 `Option`의 `None`으로 읽어서 따로 둔다.
/// 빠진 칸은 `#[serde(default)]`가 [`Patch::Missing`]을 넣는다.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub enum Patch<T> {
    #[default]
    Missing,
    Null,
    Value(T),
}

impl<'de, T: Deserialize<'de>> Deserialize<'de> for Patch<T> {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        Ok(match Option::<T>::deserialize(deserializer)? {
            Some(value) => Patch::Value(value),
            None => Patch::Null,
        })
    }
}

impl TermRequest {
    pub(crate) fn as_input(&self) -> TermInput<'_> {
        TermInput {
            name: &self.name,
            starts_on: self.starts_on,
            ends_on: self.ends_on,
        }
    }

    /// 학기 설정을 확인한다.
    ///
    /// # Errors
    ///
    /// 최대 신청 개수가 1~50 밖이면 [`TermError::MaxApplicationsOutOfRange`].
    /// 학기 칸과 설정을 함께 확인한다. 틀린 칸은 모두 모아 돌려준다. 새 학기 준비도 쓴다.
    pub(crate) fn parse(&self) -> Result<(NewTerm, TermSettings), Vec<TermError>> {
        match (NewTerm::parse(self.as_input()), self.settings()) {
            (Ok(term), Ok(settings)) => Ok((term, settings)),
            (term, settings) => Err(term
                .err()
                .into_iter()
                .flatten()
                .chain(settings.err())
                .collect()),
        }
    }

    pub(crate) fn settings(&self) -> Result<TermSettings, TermError> {
        let max_applications = match self.max_applications {
            Patch::Value(value) => Some(Some(MaxApplications::new(value)?)),
            Patch::Null => Some(None),
            Patch::Missing => None,
        };
        Ok(TermSettings {
            confirmation_required: self.confirmation_required,
            time_overlap_rule: self.time_overlap_rule,
            same_subject_rule: self.same_subject_rule,
            max_applications,
        })
    }
}

/// `POST /api/terms` 응답.
#[derive(Debug, Serialize, TS, ToSchema)]
#[ts(export)]
pub struct CreateTermResponse {
    /// 새 학기의 DB id.
    #[ts(type = "number")]
    pub id: i64,
}

/// 학기 하나. 목록의 한 줄이자 `GET`·`PATCH /api/terms/{id}` 응답.
#[derive(Debug, Serialize, TS, ToSchema)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct TermResponse {
    #[ts(type = "number")]
    pub id: i64,
    pub name: String,
    /// YYYY-MM-DD
    #[ts(type = "string")]
    pub starts_on: Date,
    /// YYYY-MM-DD
    #[ts(type = "string")]
    pub ends_on: Date,
    /// BR-C1: 확정 받기.
    pub confirmation_required: bool,
    /// BR-A1: 시간 겹침 금지.
    pub time_overlap_rule: bool,
    /// BR-A2: 같은 과목 중복 금지.
    pub same_subject_rule: bool,
    /// BR-A3: 최대 신청 개수. `null`이면 제한 없음.
    pub max_applications: Option<u8>,
    /// 이 학기의 강좌 수. BR-T5: 0이면 지울 수 있다.
    #[ts(type = "number")]
    pub course_count: i64,
}

impl From<TermRecord> for TermResponse {
    fn from(record: TermRecord) -> Self {
        TermResponse {
            id: record.id,
            name: record.name,
            starts_on: record.starts_on,
            ends_on: record.ends_on,
            confirmation_required: record.confirmation_required,
            time_overlap_rule: record.time_overlap_rule,
            same_subject_rule: record.same_subject_rule,
            max_applications: record.max_applications,
            course_count: record.course_count,
        }
    }
}

/// `GET /api/terms` 응답. 시작일이 늦은 학기부터. 학기는 적어서 쪽을 나누지 않는다.
#[derive(Debug, Serialize, TS, ToSchema)]
#[ts(export)]
pub struct TermListResponse {
    pub items: Vec<TermResponse>,
}

/// 오류가 난 칸의 요청 JSON 이름.
pub(crate) fn field_name(error: &TermError) -> &'static str {
    match error {
        TermError::EmptyName | TermError::NameTooLong | TermError::NameInvalidChar => "name",
        TermError::MissingStart => "startsOn",
        TermError::MissingEnd | TermError::EndBeforeStart => "endsOn",
        TermError::MaxApplicationsOutOfRange => "maxApplications",
    }
}
