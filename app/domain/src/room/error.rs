//! 강의실 항목 오류.

/// 강의실 항목이 형식에 맞지 않는다.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum RoomError {
    /// 강의실 이름이 비었다.
    #[error("강의실 이름을 입력해 주세요")]
    EmptyName,
    /// 강의실 이름이 너무 길다.
    #[error("강의실 이름은 30자까지 씁니다")]
    NameTooLong,
    /// 강의실 이름에 NUL 글자가 들어 있다.
    #[error("강의실 이름에는 쓸 수 없는 글자가 들어 있습니다")]
    NameInvalidChar,
    /// 건물이 비었다. BR-R1: 강의실은 건물을 반드시 가진다.
    #[error("건물을 입력해 주세요")]
    EmptyBuilding,
    /// 건물 이름이 너무 길다.
    #[error("건물 이름은 20자까지 씁니다")]
    BuildingTooLong,
    /// 건물 이름에 NUL 글자가 들어 있다.
    #[error("건물 이름에는 쓸 수 없는 글자가 들어 있습니다")]
    BuildingInvalidChar,
    /// 층이 고를 수 있는 범위 밖이다.
    #[error("층은 지하 2층부터 5층까지 고릅니다")]
    InvalidFloor,
}
