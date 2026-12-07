//! 배움마루 앱.
//!
//! 창(Tauri)을 띄우고, 같은 프로세스에서 HTTP 서버(`baeum-server`)를 돌린다.

mod commands;
mod data_dir;
mod remote;
mod setup;

use tauri::Manager;
use time::OffsetDateTime;
use tracing_subscriber::EnvFilter;

use baeum_server::BackupKind;
use baeum_server::backup::Backups;

/// 앱을 시작한다. 창을 닫으면 돌아온다.
///
/// # Panics
///
/// 창을 띄우지 못하면 멈춘다.
pub fn run() {
    let filter = EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info"));
    tracing_subscriber::fmt().with_env_filter(filter).init();

    tauri::Builder::default()
        // ADR 0018: 저장 창과 폴더 고르기 창은 앱(Rust)에서만 띄운다. 화면에 권한을 열지 않는다
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            commands::save_file::save_file,
            commands::pick::pick_folder,
            commands::pick::pick_backup_file,
            commands::pick::pick_handover_file,
            commands::restart::restart_app,
            commands::broken_db::startup_state,
            commands::broken_db::preview_broken_db_backup,
            commands::broken_db::restore_broken_db,
            commands::run_mode::run_mode_state,
            commands::host_screen::host_address,
            commands::host_screen::open_device_request_count,
            commands::remote::remote_settings,
            commands::remote::save_host_address,
            commands::remote::connect_host,
            commands::remote::request_device_approval,
            commands::remote::save_device_request,
            commands::remote::clear_device_request,
            commands::remote::remember_approved,
            commands::remote::check_host_identity,
            commands::remote::remember_host_identity,
            commands::remote::forget_host,
            commands::run_mode::choose_run_mode,
            commands::run_mode::change_run_mode,
            commands::handover::handover_file,
            commands::handover::save_handover_file,
            commands::handover::abort_handover,
            commands::handover::handed_over_admins,
            commands::handover::cancel_handover,
            commands::take_over::preview_take_over,
            commands::take_over::take_over
        ])
        .setup(setup::run)
        .build(tauri::generate_context!())
        .expect("창을 띄우지 못했습니다")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event
                && let Some(backups) = app.try_state::<Backups>()
            {
                // 창이 다 닫힌 뒤라 기다려도 직원은 기다리지 않는다
                tauri::async_runtime::block_on(
                    backups.make(BackupKind::Exit, OffsetDateTime::now_utc()),
                );
            }
        });
}
