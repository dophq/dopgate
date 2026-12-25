use chrono::{DateTime, Utc};
use serde::Serialize;
use utoipa::ToSchema;

/// Everything the dashboard shows apart from sign-ins.
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Overview {
  pub users: UserTotals,
  pub agents: AgentTotals,
  /// The newest changes made by admins, the backend, setup and the CLI.
  /// Sign-ins are left out, and so are changes the service key made to
  /// users.
  pub changes: Vec<Change>,
  pub server: ServerDetails,
  pub setup: SetupProgress,
}

#[derive(Debug, Serialize, sqlx::FromRow, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct UserTotals {
  pub total: i64,
  /// Created in the last 7 days.
  pub new: i64,
  /// Users with a session used in the last 7 days, whether or not it has
  /// ended since.
  pub active: i64,
  /// Users who haven't confirmed their email.
  pub unverified: i64,
  /// Unconfirmed users created in the last 7 days.
  pub unverified_new: i64,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AgentTotals {
  pub total: i64,
  /// Agents that traded their token in the last 7 days.
  pub used: i64,
  /// Up to four active agents that are over 30 days old and went unused
  /// for the last 30. Never used ones come first, then the longest idle.
  pub idle: Vec<IdleAgent>,
}

#[derive(Debug, Serialize, sqlx::FromRow, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct IdleAgent {
  pub id: String,
  pub name: String,
  /// Null for an agent that was never used.
  pub last_used_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Serialize, sqlx::FromRow, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Change {
  /// The ID of the audit record.
  pub id: String,
  pub action: String,
  /// The admin's email, or `service`, `setup` or `cli`.
  pub actor: Option<String>,
  /// The email or name of what changed. Null when nothing names it, such as
  /// an account that was deleted later.
  pub subject: Option<String>,
  /// The sections a `settings.updated` change touched.
  #[sqlx(json(nullable))]
  pub sections: Option<Vec<String>>,
  pub created_at: String,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ServerDetails {
  pub version: &'static str,
  /// The host email goes through. Null while it goes to the server log.
  pub email_server: Option<String>,
  pub signup_open: bool,
  pub signing_key_created_at: Option<DateTime<Utc>>,
  pub admins: i64,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SetupProgress {
  pub root_email: Option<String>,
  pub email_ready: bool,
  /// Whether the app name differs from the one Dopgate starts with.
  pub app_named: bool,
  /// Whether a user has ever signed in.
  pub first_sign_in: bool,
  pub has_agent: bool,
}
