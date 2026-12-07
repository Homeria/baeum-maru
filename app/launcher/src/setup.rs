//! 켤 때 갈라지기(ADR 0021): 실행 모드에 따라 넘기기 준비, 복원, DB 열기, 서버와 백업 켜기.
//!
//! 갈래마다 맡겨 둔 상태(`app.manage`)를 앱 명령이 꺼내 쓴다.

use std::error::Error;

use tauri::{App, Manager};
use time::OffsetDateTime;

use baeum_server::backup::Backups;
use baeum_server::{backup, broken_db, handover, run_mode, startup, version};

use crate::data_dir::DataDir;
use crate::remote::Tunnel;

/// 데이터 폴더와 실행 모드를 정하고, 모드에 맞게 켠다.
///
/// # Errors
///
/// 실행 파일 위치나 앱 데이터 폴더를 찾지 못하면 창을 띄우지 않고 멈춘다.
pub(crate) fn run(app: &mut App) -> Result<(), Box<dyn Error>> {
    let host: version::Version = version::CURRENT.parse()?;
    let exe = std::env::current_exe()?;
    let exe_dir = exe
        .parent()
        .ok_or("실행 파일이 있는 폴더를 찾지 못했습니다")?;
    let data_dir = DataDir::resolve(exe_dir, app.path().app_data_dir()?);
    // ADR 0021: 호스트일 때만 DB를 열고 서버와 백업을 켠다. 아직 고르지 않았으면 화면이 묻는다
    let mode = run_mode::resolve(data_dir.path());
    app.manage(run_mode::RunModeState::new(data_dir.path(), mode));
    // 접속 모드의 화면이 호스트에 붙을 때 연다 (BR-K18)
    app.manage(Tunnel::new(baeum_server::PORT, baeum_server::TLS_PORT));
    // BR-H1: 넘기는 중이면 서버 없이 DB만 열어 넘기기 파일을 만든다. 그 밖에는 None을 맡긴다
    let handing_over = (mode == Some(run_mode::RunMode::HandingOver)).then(|| {
        tauri::async_runtime::block_on(handover::prepare(
            data_dir.path(),
            OffsetDateTime::now_utc(),
        ))
    });
    app.manage(handing_over);
    if mode != Some(run_mode::RunMode::Host) {
        tracing::info!(?mode, "호스트가 아니라서 DB를 열지 않습니다");
        return Ok(());
    }
    // 복원을 준비해 두고 다시 켠 것이면 DB를 열기 전에 바꾼다 (ADR 0011)
    let restored = tauri::async_runtime::block_on(backup::restore::apply_pending(
        data_dir.path(),
        OffsetDateTime::now_utc(),
    ));
    // DB를 연 뒤에 서버와 백업을 시작한다. 쓸 수 없으면 그 까닭을 맡겨 두고 화면이 묻는다
    match tauri::async_runtime::block_on(startup::open_checked(data_dir.path())) {
        Ok(db) => {
            tracing::info!(portable = data_dir.is_portable(), "DB 열림");
            if let Some(outcome) = &restored {
                tauri::async_runtime::block_on(backup::restore::record(
                    &db,
                    outcome,
                    OffsetDateTime::now_utc(),
                ));
            }
            let backups = Backups::new(db.clone(), data_dir.path()).with_restore_outcome(restored);
            tauri::async_runtime::spawn(backups.clone().run_daily());
            // 호스트 화면의 앱 명령이 쓴다 (host_screen)
            app.manage(db.clone());
            tauri::async_runtime::spawn(baeum_server::serve(host, db, backups.clone()));
            // 앱을 끌 때 백업에 쓴다
            app.manage(backups);
        }
        Err(problem) => {
            app.manage(broken_db::BrokenDb::new(data_dir.path(), problem));
        }
    }
    Ok(())
}
