//! Counts across tables that other modules own. Everything here only reads.
//!
//! Each query takes a connection, so one overview holds one of the pool's
//! connections however many queries it runs.

use chrono::{DateTime, Utc};
use sqlx::PgConnection;

use super::model::{Change, IdleAgent, UserTotals};

const LATEST_CHANGES: i64 = 5;
const IDLE_AGENTS: i64 = 4;

/// The audit actions that change something. Sign-ins, sign-outs, refused
/// tokens and the log's own upkeep stay out.
const CHANGE_ACTIONS: &[&str] = &[
  "admin.created",
  "admin.deleted",
  "admin.disabled",
  "admin.enabled",
  "admin.password_reset",
  "admin.updated",
  "agent.created",
  "agent.deleted",
  "agent.disabled",
  "agent.enabled",
  "agent.token_regenerated",
  "agent.updated",
  "email_template.reset",
  "email_template.updated",
  "instance.initialized",
  "key.rotated",
  "personal_token.deleted",
  "settings.updated",
  "sso_identity.unlinked",
  "sso_provider.created",
  "sso_provider.deleted",
  "sso_provider.disabled",
  "sso_provider.enabled",
  "sso_provider.updated",
  "user.created",
  "user.deleted",
  "user.disabled",
  "user.enabled",
  "user.password_reset_sent",
  "user.session_revoked",
  "user.sessions_revoked",
  "user.updated",
];

pub async fn user_totals(
  connection: &mut PgConnection,
  since: DateTime<Utc>,
) -> Result<UserTotals, sqlx::Error> {
  sqlx::query_as(
    "SELECT count(*) AS total, \
       count(*) FILTER (WHERE created_at >= $1) AS new, \
       (SELECT count(DISTINCT user_id) FROM sessions WHERE last_used_at >= $1) AS active, \
       count(*) FILTER (WHERE email_verified_at IS NULL) AS unverified, \
       count(*) FILTER (WHERE email_verified_at IS NULL AND created_at >= $1) AS unverified_new \
     FROM users",
  )
  .bind(since)
  .fetch_one(connection)
  .await
}

/// Whether any user has ever signed in.
pub async fn any_sign_in(connection: &mut PgConnection) -> Result<bool, sqlx::Error> {
  sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM users WHERE last_sign_in_at IS NOT NULL)")
    .fetch_one(connection)
    .await
}

/// How many agents there are, and how many were used since `since`.
pub async fn agent_totals(
  connection: &mut PgConnection,
  since: DateTime<Utc>,
) -> Result<(i64, i64), sqlx::Error> {
  sqlx::query_as("SELECT count(*), count(*) FILTER (WHERE last_used_at >= $1) FROM agents")
    .bind(since)
    .fetch_one(connection)
    .await
}

/// Active agents made before `before` and not used after it.
pub async fn idle_agents(
  connection: &mut PgConnection,
  before: DateTime<Utc>,
) -> Result<Vec<IdleAgent>, sqlx::Error> {
  sqlx::query_as(
    "SELECT id, name, last_used_at FROM agents \
     WHERE status = 'active' AND created_at < $1 \
       AND (last_used_at IS NULL OR last_used_at < $1) \
     ORDER BY last_used_at NULLS FIRST, created_at, id LIMIT $2",
  )
  .bind(before)
  .bind(IDLE_AGENTS)
  .fetch_all(connection)
  .await
}

/// The newest changes. An app that updates its users through the service
/// key all day would push out everything its admins did, so those changes
/// are skipped. What an event names itself wins over the row it points to,
/// because the row may be gone or renamed.
pub async fn latest_changes(connection: &mut PgConnection) -> Result<Vec<Change>, sqlx::Error> {
  sqlx::query_as(
    "WITH latest AS ( \
       SELECT id, action, actor_label, resource_type, resource_id, metadata::jsonb AS metadata, created_at \
       FROM audit_events \
       WHERE action = ANY($1) \
         AND actor_type IN ('root', 'admin', 'service', 'system') \
         AND NOT (actor_type = 'service' AND resource_type IS NOT DISTINCT FROM 'user') \
       ORDER BY created_at DESC, id DESC LIMIT $2 \
     ) \
     SELECT latest.id, latest.action, latest.actor_label AS actor, \
       COALESCE( \
         latest.metadata->>'email', latest.metadata->>'name', latest.metadata->>'displayName', \
         CASE latest.resource_type \
           WHEN 'user' THEN (SELECT email FROM users WHERE id = latest.resource_id) \
           WHEN 'admin' THEN (SELECT email FROM admins WHERE id = latest.resource_id) \
           WHEN 'agent' THEN (SELECT name FROM agents WHERE id = latest.resource_id) \
           WHEN 'sso_provider' THEN (SELECT display_name FROM sso_providers WHERE id = latest.resource_id) \
           WHEN 'email_template' THEN latest.resource_id \
         END \
       ) AS subject, \
       latest.metadata->'sections' AS sections, latest.created_at \
     FROM latest ORDER BY latest.created_at DESC, latest.id DESC",
  )
  .bind(CHANGE_ACTIONS)
  .bind(LATEST_CHANGES)
  .fetch_all(connection)
  .await
}

pub async fn signing_key_created_at(
  connection: &mut PgConnection
) -> Result<Option<DateTime<Utc>>, sqlx::Error> {
  sqlx::query_scalar("SELECT created_at FROM signing_keys WHERE status = 'active'")
    .fetch_optional(connection)
    .await
}

pub async fn admin_count(connection: &mut PgConnection) -> Result<i64, sqlx::Error> {
  sqlx::query_scalar("SELECT count(*) FROM admins")
    .fetch_one(connection)
    .await
}
