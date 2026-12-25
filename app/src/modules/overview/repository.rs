//! Counts across tables that other modules own. Everything here only reads.
//!
//! Each query takes a connection, so one overview holds one of the pool's
//! connections however many queries it runs.

use chrono::{DateTime, NaiveDate, Utc};
use sqlx::PgConnection;

use super::model::{
  AccountsLocked, AddressFailures, AgentTokenRejected, Change, IdleAgent, MethodProvider,
  ProviderOff, RefreshReused, SignInTotals, UserTotals,
};
use crate::services::audit_chain::{self, METADATA};

const LATEST_CHANGES: i64 = 5;
const IDLE_AGENTS: i64 = 4;

/// The audit actions that change something. Sign-ins, sign-outs, refused
/// tokens and the log's own upkeep stay out.
const CHANGE_ACTIONS: &[&str] = &[
  "admin.created",
  "admin.deleted",
  "admin.disabled",
  "admin.email_changed",
  "admin.enabled",
  "admin.password_changed",
  "admin.password_reset",
  "admin.profile_updated",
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

/// `since` also goes against when sessions expire, which has an index. A
/// session can't be used after that, so it leaves out no one.
pub async fn user_totals(
  connection: &mut PgConnection,
  since: DateTime<Utc>,
) -> Result<UserTotals, sqlx::Error> {
  sqlx::query_as(
    "SELECT count(*) AS total, \
       count(*) FILTER (WHERE created_at >= $1) AS new, \
       (SELECT count(DISTINCT user_id) FROM sessions \
         WHERE last_used_at >= $1 AND absolute_expires_at >= $1) AS active, \
       count(*) FILTER (WHERE email_verified_at IS NULL) AS unverified, \
       count(*) FILTER (WHERE email_verified_at IS NULL AND created_at >= $1) AS unverified_new \
     FROM users",
  )
  .bind(since)
  .fetch_one(connection)
  .await
}

/// Whether any user has ever signed in. The audit log still knows about one
/// who was deleted, and the users table about one whose record is too old
/// for the log.
pub async fn any_sign_in(connection: &mut PgConnection) -> Result<bool, sqlx::Error> {
  sqlx::query_scalar(
    "SELECT EXISTS (SELECT 1 FROM users WHERE last_sign_in_at IS NOT NULL) \
       OR EXISTS (SELECT 1 FROM audit_events WHERE action = 'user.signed_in')",
  )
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
/// because the row may be gone or renamed. The conditions on the actor are
/// those of the index `audit_events_changes_idx`.
pub async fn latest_changes(connection: &mut PgConnection) -> Result<Vec<Change>, sqlx::Error> {
  sqlx::query_as(&format!(
    "WITH latest AS ( \
       SELECT id, action, actor_label, resource_type, resource_id, {METADATA} AS metadata, created_at \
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
     FROM latest ORDER BY latest.created_at DESC, latest.id DESC"
  ))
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

/// The first rows of a longer list, and how long the whole list is.
pub struct Listed<T> {
  pub first: Vec<T>,
  pub total: i64,
}

#[derive(sqlx::FromRow)]
struct WithTotal<T> {
  #[sqlx(flatten)]
  row: T,
  total: i64,
}

impl<T> From<Vec<WithTotal<T>>> for Listed<T> {
  fn from(rows: Vec<WithTotal<T>>) -> Self {
    Self {
      total: rows.first().map_or(0, |row| row.total),
      first: rows.into_iter().map(|row| row.row).collect(),
    }
  }
}

/// Addresses with at least `at_least` failed password sign-ins since
/// `since`, to the app or the console, the worst first.
///
/// Behind a proxy Dopgate doesn't trust, every visitor shares one address,
/// and most of them sign in. So an address only counts when at least as many
/// accounts failed more often than they signed in as didn't. Comparing
/// accounts and not tries keeps someone from hiding their guesses behind
/// sign-ins to an account of their own.
pub async fn address_failures(
  connection: &mut PgConnection,
  since: &str,
  now: DateTime<Utc>,
  at_least: i64,
  limit: i64,
) -> Result<Listed<AddressFailures>, sqlx::Error> {
  sqlx::query_as::<_, WithTotal<AddressFailures>>(&format!(
    "WITH tries AS ( \
       SELECT ip_address, actor_id, action LIKE 'admin.%' AS admin, \
         action IN ('user.sign_in_failed', 'admin.sign_in_failed') AS failed \
       FROM audit_events \
       WHERE created_at >= $1 AND ip_address IS NOT NULL \
         AND (action IN ('user.signed_in', 'admin.signed_in') \
           OR (action IN ('user.sign_in_failed', 'admin.sign_in_failed') \
             AND {METADATA}->>'reason' IN ('password', 'locked'))) \
     ), accounts AS ( \
       SELECT ip_address, actor_id, admin, count(*) FILTER (WHERE failed) AS failures, \
         count(*) FILTER (WHERE NOT failed) AS successes \
       FROM tries GROUP BY ip_address, actor_id, admin \
     ) \
     SELECT ip_address AS address, sum(failures)::bigint AS count, \
       count(*) FILTER (WHERE failures > 0) AS accounts, \
       count(*) FILTER (WHERE failures > 0 AND admin) AS admins, \
       count(COALESCE(users.id, admins.id)) FILTER (WHERE failures > 0) AS locked, \
       count(*) OVER () AS total \
     FROM accounts \
     LEFT JOIN users ON NOT admin AND users.id = actor_id AND users.locked_until > $2 \
     LEFT JOIN admins ON admin AND admins.id = actor_id AND admins.locked_until > $2 \
     GROUP BY ip_address \
     HAVING sum(failures) >= $3 \
       AND count(*) FILTER (WHERE failures > successes) \
         >= count(*) FILTER (WHERE failures <= successes) \
     ORDER BY count DESC, address LIMIT $4"
  ))
  .bind(since)
  .bind(now)
  .bind(at_least)
  .bind(limit)
  .fetch_all(connection)
  .await
  .map(Listed::from)
}

pub async fn refresh_reused(
  connection: &mut PgConnection,
  since: &str,
) -> Result<Option<RefreshReused>, sqlx::Error> {
  sqlx::query_as(&format!(
    "WITH reused AS ( \
       SELECT created_at, {METADATA}->>'accountId' AS account_id \
       FROM audit_events WHERE action = 'session.refresh_reused' AND created_at >= $1 \
     ) \
     SELECT (SELECT count(*) FROM reused) AS count, \
       COALESCE(users.email, admins.email) AS email, latest.created_at AS last_at \
     FROM (SELECT * FROM reused ORDER BY created_at DESC LIMIT 1) AS latest \
     LEFT JOIN users ON users.id = latest.account_id \
     LEFT JOIN admins ON admins.id = latest.account_id"
  ))
  .bind(since)
  .fetch_optional(connection)
  .await
}

/// The email and unlock time of locked admins, the last to unlock first.
pub async fn locked_admins(
  connection: &mut PgConnection,
  now: DateTime<Utc>,
  limit: i64,
) -> Result<Listed<(String, DateTime<Utc>)>, sqlx::Error> {
  sqlx::query_as::<_, WithTotal<(String, DateTime<Utc>)>>(
    "SELECT email, locked_until, count(*) OVER () AS total FROM admins WHERE locked_until > $1 \
     ORDER BY locked_until DESC, email LIMIT $2",
  )
  .bind(now)
  .bind(limit)
  .fetch_all(connection)
  .await
  .map(Listed::from)
}

/// Locked users, apart from those that `addresses` tried since `since`.
pub async fn accounts_locked(
  connection: &mut PgConnection,
  since: &str,
  now: DateTime<Utc>,
  addresses: &[&str],
) -> Result<Option<AccountsLocked>, sqlx::Error> {
  sqlx::query_as(
    "SELECT count(*) AS count, \
       (array_agg(email ORDER BY locked_until DESC, email))[1:2] AS emails, \
       max(locked_until) AS last_unlocks_at \
     FROM users WHERE locked_until > $1 AND NOT EXISTS ( \
       SELECT 1 FROM audit_events \
       WHERE action = 'user.sign_in_failed' AND created_at >= $2 \
         AND ip_address = ANY($3) AND actor_id = users.id) \
     HAVING count(*) > 0",
  )
  .bind(now)
  .bind(since)
  .bind(addresses)
  .fetch_optional(connection)
  .await
}

pub async fn agent_tokens_rejected(
  connection: &mut PgConnection,
  since: &str,
  at_least: i64,
  limit: i64,
) -> Result<Listed<AgentTokenRejected>, sqlx::Error> {
  sqlx::query_as::<_, WithTotal<AgentTokenRejected>>(&format!(
    "SELECT count(*) AS count, {METADATA}->>'lastFour' AS last_four, count(*) OVER () AS total \
     FROM audit_events \
     WHERE action = 'agent.token_rejected' AND created_at >= $1 \
       AND {METADATA}->>'lastFour' IS NOT NULL \
     GROUP BY last_four HAVING count(*) >= $2 \
     ORDER BY count DESC, last_four LIMIT $3"
  ))
  .bind(since)
  .bind(at_least)
  .bind(limit)
  .fetch_all(connection)
  .await
  .map(Listed::from)
}

/// Providers that are off because their credentials changed.
pub async fn providers_off(
  connection: &mut PgConnection,
  limit: i64,
) -> Result<Listed<ProviderOff>, sqlx::Error> {
  sqlx::query_as::<_, WithTotal<ProviderOff>>(
    "SELECT id, display_name AS name, count(*) OVER () AS total FROM sso_providers \
     WHERE off_reason = 'credentials_changed' ORDER BY created_at, id LIMIT $1",
  )
  .bind(limit)
  .fetch_all(connection)
  .await
  .map(Listed::from)
}

/// Where a range and the one before it start and end.
#[derive(sqlx::FromRow)]
pub struct Bounds {
  /// The day the first bar starts on.
  pub first_bar: NaiveDate,
  pub starts_at: DateTime<Utc>,
  pub previous_starts_at: DateTime<Utc>,
  /// One range before `now`, so a day that isn't over is compared with the
  /// same part of an earlier day.
  pub previous_ends_at: DateTime<Utc>,
}

/// Whether Postgres has a time zone of this name. `AT TIME ZONE` alone also
/// takes offsets such as `+07:00`, and reads them as hours west of UTC.
pub async fn is_time_zone(
  connection: &mut PgConnection,
  name: &str,
) -> Result<bool, sqlx::Error> {
  sqlx::query_scalar(
    "SELECT EXISTS (SELECT 1 FROM pg_timezone_names WHERE lower(name) = lower($1))",
  )
  .bind(name)
  .fetch_one(connection)
  .await
}

/// The bounds of `bars` bars of one `unit` each, the last one holding
/// `now`. Postgres knows the time zones, so it works out where days start.
pub async fn bounds(
  connection: &mut PgConnection,
  now: DateTime<Utc>,
  unit: &str,
  bars: u32,
  time_zone: &str,
) -> Result<Bounds, sqlx::Error> {
  sqlx::query_as(
    "SELECT first_bar::date AS first_bar, \
       first_bar AT TIME ZONE $4 AS starts_at, \
       (first_bar - span) AT TIME ZONE $4 AS previous_starts_at, \
       (local_now - span) AT TIME ZONE $4 AS previous_ends_at \
     FROM (SELECT $1 AT TIME ZONE $4 AS local_now, ('1 ' || $2)::interval AS step) AS given, \
       LATERAL (SELECT date_trunc($2, local_now) - step * ($3 - 1) AS first_bar, \
         step * $3 AS span) AS worked_out",
  )
  .bind(now)
  .bind(unit)
  .bind(f64::from(bars))
  .bind(time_zone)
  .fetch_one(connection)
  .await
}

/// A sign-in or a failure worth counting. Someone who changes their mind at
/// the provider, or takes too long there, didn't fail to sign in.
fn counted() -> String {
  format!(
    "(action = 'user.signed_in' OR (action = 'user.sign_in_failed' \
     AND COALESCE({METADATA}->>'reason', '') NOT IN ('cancelled', 'expired')))"
  )
}

/// What the sign-ins of a [`SignInGroup`] have in common, next to how they
/// ended.
#[derive(Clone, Copy, Debug, PartialEq, Eq, sqlx::Type)]
#[sqlx(type_name = "text", rename_all = "lowercase")]
pub enum GroupedBy {
  Bar,
  Hour,
  Method,
  Reason,
}

/// Sign-ins that share a bar, an hour of the week, a method or a reason.
/// Every sign-in is in one group of each kind, and only the fields of that
/// kind are set.
#[derive(sqlx::FromRow)]
pub struct SignInGroup {
  pub grouped_by: GroupedBy,
  pub failed: bool,
  pub bar: Option<NaiveDate>,
  /// Monday is 1.
  pub weekday: Option<i32>,
  pub hour: Option<i32>,
  pub method: Option<String>,
  pub provider_id: Option<String>,
  /// Null for successful sign-ins.
  pub reason: Option<String>,
  pub count: i64,
}

/// Counts a range by bar, hour, method and reason in one pass, because the
/// audit log can hold millions of records.
pub async fn sign_in_groups(
  connection: &mut PgConnection,
  from: DateTime<Utc>,
  to: DateTime<Utc>,
  unit: &str,
  time_zone: &str,
) -> Result<Vec<SignInGroup>, sqlx::Error> {
  sqlx::query_as(&format!(
    "SELECT CASE WHEN GROUPING(bar) = 0 THEN 'bar' WHEN GROUPING(hour) = 0 THEN 'hour' \
         WHEN GROUPING(method) = 0 THEN 'method' ELSE 'reason' END AS grouped_by, \
       failed, bar, weekday, hour, method, provider_id, reason, count(*) AS count \
     FROM (SELECT failed, date_trunc($3, local)::date AS bar, \
         extract(isodow FROM local)::int AS weekday, extract(hour FROM local)::int AS hour, \
         metadata->>'method' AS method, metadata->>'providerId' AS provider_id, \
         CASE WHEN failed THEN COALESCE(metadata->>'reason', 'failed') END AS reason \
       FROM (SELECT action = 'user.sign_in_failed' AS failed, {METADATA} AS metadata, \
           created_at::timestamptz AT TIME ZONE $4 AS local \
         FROM audit_events \
         WHERE created_at >= $1 AND created_at <= $2 AND {}) AS counted) AS cut \
     GROUP BY GROUPING SETS ((failed, bar), (failed, weekday, hour), \
       (failed, method, provider_id), (failed, reason))",
    counted()
  ))
  .bind(audit_chain::timestamp(from))
  .bind(audit_chain::timestamp(to))
  .bind(unit)
  .bind(time_zone)
  .fetch_all(connection)
  .await
}

pub async fn sign_in_totals(
  connection: &mut PgConnection,
  from: DateTime<Utc>,
  to: DateTime<Utc>,
) -> Result<SignInTotals, sqlx::Error> {
  sqlx::query_as(&format!(
    "SELECT count(*) FILTER (WHERE action = 'user.signed_in') AS signed_in, \
       count(*) FILTER (WHERE action <> 'user.signed_in') AS failed \
     FROM audit_events WHERE created_at >= $1 AND created_at < $2 AND {}",
    counted()
  ))
  .bind(audit_chain::timestamp(from))
  .bind(audit_chain::timestamp(to))
  .fetch_one(connection)
  .await
}

/// When the oldest record still in the audit log is from.
pub async fn oldest_record(connection: &mut PgConnection) -> Result<Option<String>, sqlx::Error> {
  sqlx::query_scalar("SELECT min(created_at) FROM audit_events")
    .fetch_one(connection)
    .await
}

pub async fn providers(connection: &mut PgConnection) -> Result<Vec<MethodProvider>, sqlx::Error> {
  sqlx::query_as("SELECT id, display_name AS name, preset FROM sso_providers")
    .fetch_all(connection)
    .await
}
