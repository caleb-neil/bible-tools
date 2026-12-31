use axum::{
    Json,
    extract::{Path, State},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use serde::Serialize;
use serde_json::{Value, json};
use sqlx::{FromRow, PgPool};

#[derive(Serialize, FromRow)]
pub struct Source {
    id: i32,
    name: String,
}

/// One person in a tree. The frontend reads these exact field names.
#[derive(Serialize, FromRow)]
pub struct Person {
    id: i32,
    /// `None` for the root.
    parentid: Option<i32>,
    name: String,
    data: Option<Value>,
    sort_order: Option<i32>,
}

/// Logs a failed query and answers 500 without revealing why.
pub struct DbError(sqlx::Error);

impl From<sqlx::Error> for DbError {
    fn from(error: sqlx::Error) -> Self {
        Self(error)
    }
}

impl IntoResponse for DbError {
    fn into_response(self) -> Response {
        tracing::error!("database query failed: {}", self.0);
        let body = Json(json!({ "error": "Database failed" }));
        (StatusCode::INTERNAL_SERVER_ERROR, body).into_response()
    }
}

/// GET /api/sources
pub async fn sources(State(db): State<PgPool>) -> Result<Json<Vec<Source>>, DbError> {
    let sources = sqlx::query_as("SELECT id, name FROM sources ORDER BY id")
        .fetch_all(&db)
        .await?;
    Ok(Json(sources))
}

/// The root (a parent who is never a child in this source), then every child with their parent.
const TREE: &str = "
    SELECT p.id, NULL::int AS parentid, p.name, p.data, -1 AS sort_order
    FROM people p
    WHERE p.id IN (SELECT parent_id FROM lineage_entries WHERE source_id = $1)
      AND p.id NOT IN (SELECT child_id FROM lineage_entries WHERE source_id = $1)
    UNION ALL
    SELECT p.id, le.parent_id, p.name, p.data, le.sort_order
    FROM lineage_entries le
    JOIN people p ON p.id = le.child_id
    WHERE le.source_id = $1
    ORDER BY sort_order
";

/// GET /api/genealogy/{id}
pub async fn tree(
    State(db): State<PgPool>,
    Path(id): Path<i32>,
) -> Result<Json<Vec<Person>>, DbError> {
    let people = sqlx::query_as(TREE).bind(id).fetch_all(&db).await?;
    Ok(Json(people))
}
