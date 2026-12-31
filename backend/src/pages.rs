//! Serves the built frontend: `/about` is `about.html`, and `/` is `index.html`.

use std::path::Path;

use axum::{
    Router,
    extract::Request,
    http::{HeaderValue, StatusCode, Uri, header::CACHE_CONTROL},
    middleware::{self, Next},
    response::Response,
};
use tower_http::services::{ServeDir, ServeFile};

pub fn routes(dir: &Path) -> Router {
    let files = ServeDir::new(dir).not_found_service(ServeFile::new(dir.join("404.html")));
    Router::new()
        .fallback_service(files)
        .layer(middleware::from_fn(serve))
}

async fn serve(mut request: Request, next: Next) -> Response {
    // Vite puts a hash of the contents in these names, so a changed file has a new address.
    let hashed = request.uri().path().starts_with("/assets/");
    if let Some(file) = page_file(request.uri().path()) {
        *request.uri_mut() = file;
    }

    let mut response = next.run(request).await;
    let cache = if hashed && response.status() != StatusCode::NOT_FOUND {
        "public, max-age=31536000, immutable"
    } else {
        // Browsers may keep a copy, but must check that it's current.
        "no-cache"
    };
    response
        .headers_mut()
        .insert(CACHE_CONTROL, HeaderValue::from_static(cache));
    response
}

/// The HTML file for a page address, or `None` if the address already names a file.
fn page_file(path: &str) -> Option<Uri> {
    let page = path.trim_matches('/');
    if page.is_empty() {
        return Some(Uri::from_static("/index.html"));
    }
    if page.rsplit('/').next()?.contains('.') {
        return None;
    }
    format!("/{page}.html").parse().ok()
}
