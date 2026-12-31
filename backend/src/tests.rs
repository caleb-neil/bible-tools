//! API tests. They need the database: `docker compose up -d db`.

use std::{env, time::Duration};

use axum::{
    body::{Body, to_bytes},
    http::{Request, StatusCode},
};
use serde_json::{Value, json};
use sqlx::{PgPool, postgres::PgPoolOptions};
use tower::ServiceExt;

use crate::app;

fn database() -> PgPool {
    dotenvy::dotenv().ok();
    let url = env::var("DATABASE_URL").expect("DATABASE_URL is set");
    PgPool::connect_lazy(&url).unwrap()
}

/// A pool whose database can't be reached.
fn no_database() -> PgPool {
    PgPoolOptions::new()
        .acquire_timeout(Duration::from_millis(200))
        .connect_lazy("postgres://nobody:none@127.0.0.1:1/none")
        .unwrap()
}

async fn status_of(db: PgPool, url: &str) -> StatusCode {
    let request = Request::get(url).body(Body::empty()).unwrap();
    app(db).oneshot(request).await.unwrap().status()
}

async fn get_json(db: PgPool, url: &str) -> (StatusCode, Value) {
    let request = Request::get(url).body(Body::empty()).unwrap();
    let response = app(db).oneshot(request).await.unwrap();
    let status = response.status();
    let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    (status, serde_json::from_slice(&body).unwrap())
}

#[tokio::test]
async fn health_is_ok() {
    assert_eq!(status_of(database(), "/api/health").await, StatusCode::OK);
}

#[tokio::test]
async fn sources_are_listed_in_id_order() {
    let (status, body) = get_json(database(), "/api/sources").await;
    assert_eq!(status, StatusCode::OK);
    let sources = body.as_array().unwrap();
    assert!(!sources.is_empty());
    assert!(sources.is_sorted_by_key(|s| s["id"].as_i64().unwrap()));
    assert!(sources.iter().all(|s| s["name"].is_string()));
}

/// The viewer can only draw a single tree, listed in order from its root.
#[tokio::test]
async fn every_source_is_one_tree_starting_with_its_root() {
    let db = database();
    let (_, sources) = get_json(db.clone(), "/api/sources").await;
    for source in sources.as_array().unwrap() {
        let url = format!("/api/genealogy/{}", source["id"]);
        let (status, body) = get_json(db.clone(), &url).await;
        assert_eq!(status, StatusCode::OK, "{url}");

        let people = body.as_array().unwrap();
        assert!(people.len() > 1, "{url}");
        assert_eq!(people[0]["parentid"], Value::Null, "{url}");
        for person in &people[1..] {
            let parent = &person["parentid"];
            assert!(people.iter().any(|p| p["id"] == *parent), "{url}: {person}");
        }
        assert!(
            people.is_sorted_by_key(|p| p["sort_order"].as_i64().unwrap()),
            "{url}"
        );
    }
}

/// The details panel shows `data` in this order. Postgres puts shorter keys first.
#[tokio::test]
async fn data_keys_keep_database_order() {
    let (_, body) = get_json(database(), "/api/genealogy/2").await;
    let mut differs_from_alphabetical = false;
    for person in body.as_array().unwrap() {
        let keys: Vec<&String> = person["data"].as_object().unwrap().keys().collect();
        assert!(keys.is_sorted_by_key(|k| (k.len(), *k)), "{keys:?}");
        differs_from_alphabetical |= !keys.is_sorted();
    }
    assert!(
        differs_from_alphabetical,
        "this data can't show a reordering"
    );
}

#[tokio::test]
async fn unknown_id_is_an_empty_list() {
    let answer = get_json(database(), "/api/genealogy/999999").await;
    assert_eq!(answer, (StatusCode::OK, json!([])));
}

#[tokio::test]
async fn invalid_id_is_rejected() {
    let status = status_of(database(), "/api/genealogy/abc").await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn unreachable_database_is_an_error() {
    let failed = (
        StatusCode::INTERNAL_SERVER_ERROR,
        json!({ "error": "Database failed" }),
    );
    assert_eq!(get_json(no_database(), "/api/sources").await, failed);
    assert_eq!(get_json(no_database(), "/api/genealogy/1").await, failed);
    assert_eq!(
        status_of(no_database(), "/api/health").await,
        StatusCode::SERVICE_UNAVAILABLE
    );
}
