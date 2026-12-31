mod genealogy;
#[cfg(test)]
mod tests;

use std::{env, error::Error, time::Duration};

use axum::{Router, extract::State, http::StatusCode, routing::get};
use sqlx::{PgPool, postgres::PgPoolOptions};
use tokio::net::TcpListener;

#[tokio::main]
async fn main() -> Result<(), Box<dyn Error>> {
    tracing_subscriber::fmt::init();
    // Finds the .env in the project folder. In Docker there is none; compose.yaml sets the values.
    match dotenvy::dotenv() {
        Err(error) if !error.not_found() => return Err(error.into()),
        _ => {}
    }

    let database_url = env::var("DATABASE_URL").map_err(|_| "DATABASE_URL is not set")?;
    let host = env::var("HOST").unwrap_or_else(|_| "127.0.0.1".into());
    let port: u16 = match env::var("PORT") {
        Ok(port) => port
            .parse()
            .map_err(|_| "PORT is not a valid port number")?,
        Err(_) => 3000,
    };

    // Connects on first use, so the site can start, and recover, without the database.
    let db = PgPoolOptions::new()
        .acquire_timeout(Duration::from_secs(5))
        .connect_lazy(&database_url)?;

    let listener = TcpListener::bind((host.as_str(), port)).await?;
    tracing::info!("listening on http://{}", listener.local_addr()?);
    axum::serve(listener, app(db))
        .with_graceful_shutdown(shutdown())
        .await?;
    Ok(())
}

fn app(db: PgPool) -> Router {
    Router::new()
        .route("/api/health", get(health))
        .route("/api/sources", get(genealogy::sources))
        .route("/api/genealogy/{id}", get(genealogy::tree))
        .with_state(db)
}

async fn health(State(db): State<PgPool>) -> Result<&'static str, StatusCode> {
    sqlx::query("SELECT 1")
        .execute(&db)
        .await
        .map_err(|error| {
            tracing::error!("health check failed: {error}");
            StatusCode::SERVICE_UNAVAILABLE
        })?;
    Ok("ok")
}

/// Waits for Ctrl+C, or for the signal `docker stop` sends.
async fn shutdown() {
    let ctrl_c = async {
        tokio::signal::ctrl_c()
            .await
            .expect("can listen for Ctrl+C");
    };

    #[cfg(unix)]
    {
        use tokio::signal::unix::{SignalKind, signal};
        let mut terminate = signal(SignalKind::terminate()).expect("can listen for SIGTERM");
        tokio::select! {
            _ = ctrl_c => {}
            _ = terminate.recv() => {}
        }
    }
    #[cfg(not(unix))]
    ctrl_c.await;
}
