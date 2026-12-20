//! 서버만 띄운다. 앱 창(Tauri) 없이 실제 서버와 화면을 맞춰 보는 개발 도구가 쓴다.
//!
//! 사용법: `serve-dev <데이터 폴더>`
//!
//! - 폴더가 없거나 비어 있으면 더미 데이터를 넣는다. 파일이 하나라도 있으면 아무것도 열지 않고
//!   종료 코드 1로 끝난다. 실제 데이터 폴더를 잘못 넘겨도 열리지 않는다.
//! - 포트는 운영체제가 고른 빈 포트에 이 PC만 접속하게 연다. 47800과 47801은 쓰지 않는다.
//! - 준비가 끝나면 표준 출력에 JSON 한 줄을 쓴다. 이 줄이 나오면 포트가 열려 있다.
//!   `{"ready":true,"url":"http://127.0.0.1:51234","port":51234,"dataDir":"..."}`
//! - 로그는 표준 오류에 낸다. `RUST_LOG`로 단계를 고른다(기본 `info`).
//! - 끝내려면 프로세스를 끈다.

use std::io::Write;
use std::net::Ipv4Addr;
use std::path::PathBuf;
use std::process::ExitCode;

use baeum_server::backup::Backups;
use baeum_server::{serve_on, startup, version};
use tokio::net::TcpListener;
use tracing_subscriber::EnvFilter;

#[tokio::main]
async fn main() -> ExitCode {
    let mut args = std::env::args_os().skip(1);
    let (Some(dir), None) = (args.next(), args.next()) else {
        eprintln!("사용법: serve-dev <데이터 폴더>");
        return ExitCode::FAILURE;
    };
    let dir = PathBuf::from(dir);

    let filter = EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info"));
    tracing_subscriber::fmt()
        .with_env_filter(filter)
        .with_writer(std::io::stderr)
        // 하네스가 로그를 파일로 모으므로 색 글자를 쓰지 않는다
        .with_ansi(false)
        .init();

    match run(&dir).await {
        Ok(()) => ExitCode::SUCCESS,
        Err(message) => {
            eprintln!("{message}");
            ExitCode::FAILURE
        }
    }
}

async fn run(dir: &std::path::Path) -> Result<(), String> {
    baeum_server::seed::run(dir)
        .await
        .map_err(|error| error.to_string())?;
    let db = startup::open_checked(dir)
        .await
        .map_err(|problem| format!("DB를 열지 못했습니다: {problem:?}"))?;
    let backups = Backups::new(db.clone(), dir);
    let host: version::Version = version::CURRENT
        .parse()
        .map_err(|error| format!("{error}"))?;

    // 포트 0: 운영체제가 빈 포트를 골라 준다
    let http = TcpListener::bind((Ipv4Addr::LOCALHOST, 0))
        .await
        .map_err(|error| format!("포트를 열지 못했습니다: {error}"))?;
    let port = http
        .local_addr()
        .map_err(|error| format!("포트를 알지 못했습니다: {error}"))?
        .port();

    // 이 줄보다 먼저 표준 출력에 아무것도 쓰지 않는다
    let ready = serde_json::json!({
        "ready": true,
        "url": format!("http://127.0.0.1:{port}"),
        "port": port,
        "dataDir": dir.display().to_string(),
    });
    let mut out = std::io::stdout().lock();
    writeln!(out, "{ready}")
        .and_then(|()| out.flush())
        .map_err(|error| format!("준비 줄을 쓰지 못했습니다: {error}"))?;
    drop(out);

    serve_on(host, db, backups, Some(http), None).await;
    Ok(())
}
