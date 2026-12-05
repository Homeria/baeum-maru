//! 새 강의실 입력과 확인.

use super::{BuildingName, Floor, RoomError, RoomName};

/// 화면에서 받은 새 강의실 입력. 확인 전이라 글자 그대로다.
#[derive(Debug, Clone, Copy)]
pub struct RoomInput<'a> {
    /// 강의실 이름.
    pub name: &'a str,
    /// 건물.
    pub building: &'a str,
    /// 층 번호. 선택.
    pub floor: Option<i32>,
}

/// 확인을 통과한 강의실. DB에 저장하기 전의 모양이다.
///
/// BR-R1: 건물은 반드시 있다. 같은 건물 안 이름 겹침은 DB가 막는다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewRoom {
    name: RoomName,
    building: BuildingName,
    floor: Option<Floor>,
}

impl NewRoom {
    /// 입력을 모두 확인한다.
    ///
    /// # Errors
    ///
    /// 틀린 항목이 있으면 [`RoomError`]를 항목 순서(이름, 건물, 층)대로 **모두** 모아 돌려준다.
    pub fn parse(input: RoomInput<'_>) -> Result<Self, Vec<RoomError>> {
        let name = RoomName::parse(input.name);
        let building = BuildingName::parse(input.building);
        let floor = input.floor.map(Floor::new).transpose();

        match (name, building, floor) {
            (Ok(name), Ok(building), Ok(floor)) => Ok(NewRoom {
                name,
                building,
                floor,
            }),
            (name, building, floor) => Err([name.err(), building.err(), floor.err()]
                .into_iter()
                .flatten()
                .collect()),
        }
    }

    /// 강의실 이름.
    pub fn name(&self) -> &RoomName {
        &self.name
    }

    /// 건물.
    pub fn building(&self) -> &BuildingName {
        &self.building
    }

    /// 층.
    pub fn floor(&self) -> Option<Floor> {
        self.floor
    }
}

#[cfg(test)]
mod tests;
