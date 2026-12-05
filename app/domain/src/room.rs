//! 강의실 항목과 형식 확인 (목차, ADR 0025).

mod building;
mod error;
mod floor;
mod name;
mod new_room;

pub use building::BuildingName;
pub use error::RoomError;
pub use floor::Floor;
pub use name::RoomName;
pub use new_room::{NewRoom, RoomInput};
