use super::*;

fn waiting(id: i64, last_contact: Option<ContactResult>) -> Waiting {
    Waiting {
        application_id: id,
        last_contact,
    }
}

#[test]
fn br_w1_turns_start_from_front_as_many_as_open_seats() {
    let list = [waiting(11, None), waiting(12, None), waiting(13, None)];

    assert_eq!(contact_turns(&list, 2), [11, 12]);
    assert_eq!(contact_turns(&list, 0), Vec::<i64>::new());
    assert_eq!(contact_turns(&list, 5), [11, 12, 13]);
}

#[test]
fn br_w5_unreachable_is_skipped_but_keeps_place() {
    let list = [
        waiting(11, Some(ContactResult::Unreachable)),
        waiting(12, None),
        waiting(13, None),
    ];

    assert_eq!(contact_turns(&list, 1), [12]);
}

#[test]
fn contact_result_code_round_trips() {
    for result in ContactResult::ALL {
        assert_eq!(ContactResult::from_code(result.code()), Some(result));
    }
    assert_eq!(ContactResult::from_code("maybe"), None);
}
