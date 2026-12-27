//! `api healthcheck`: Docker's healthcheck. The distroless image has no shell or curl,
//! so the binary asks its own server for /api/health over plain HTTP.

use std::{
    net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr},
    process::ExitCode,
    time::Duration,
};

use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpStream,
    time::timeout,
};

pub async fn run() -> ExitCode {
    match timeout(Duration::from_secs(3), check()).await {
        Ok(Ok(())) => ExitCode::SUCCESS,
        Ok(Err(e)) => {
            eprintln!("unhealthy: {e}");
            ExitCode::FAILURE
        }
        Err(_) => {
            eprintln!("unhealthy: no answer within 3 s");
            ExitCode::FAILURE
        }
    }
}

async fn check() -> Result<(), crate::Error> {
    let mut stream = TcpStream::connect(target(crate::config::bind_addr()?)).await?;
    stream
        .write_all(b"GET /api/health HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n")
        .await?;

    let mut buf = [0u8; 64];
    let n = stream.read(&mut buf).await?;
    let status_line = String::from_utf8_lossy(&buf[..n]);
    match status_line.split_whitespace().nth(1) {
        Some("200") => Ok(()),
        Some(code) => Err(format!("/api/health returned {code}").into()),
        None => Err("no HTTP response".into()),
    }
}

/// A server bound to 0.0.0.0 or [::] is reached through loopback.
fn target(bind: SocketAddr) -> SocketAddr {
    let ip = match bind.ip() {
        IpAddr::V4(ip) if ip.is_unspecified() => IpAddr::V4(Ipv4Addr::LOCALHOST),
        IpAddr::V6(ip) if ip.is_unspecified() => IpAddr::V6(Ipv6Addr::LOCALHOST),
        ip => ip,
    };
    SocketAddr::new(ip, bind.port())
}
