use chrono::{DateTime, NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use utoipa::{IntoParams, ToSchema};

/// Everything the dashboard shows apart from sign-ins.
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Overview {
  pub users: UserTotals,
  pub agents: AgentTotals,
  /// What needs an admin's attention now, most urgent first. At most three
  /// of each kind.
  pub attention: Vec<Attention>,
  pub attention_totals: AttentionTotals,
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

/// How many there are of the kinds that `attention` lists three of.
#[derive(Debug, Default, PartialEq, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AttentionTotals {
  pub address_failures: i64,
  pub admin_locked: i64,
  pub agent_token_rejected: i64,
  pub provider_off: i64,
}

/// One thing that needs attention, told apart by `kind`.
#[derive(Debug, PartialEq, Serialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Attention {
  /// Users sign in, but email doesn't reach them.
  EmailOff(EmailOff),
  AddressFailures(AddressFailures),
  RefreshReused(RefreshReused),
  AdminLocked(AdminLocked),
  AccountsLocked(AccountsLocked),
  AgentTokenRejected(AgentTokenRejected),
  ProviderOff(ProviderOff),
}

#[derive(Debug, PartialEq, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct EmailOff {
  /// The server whose saved password can't be read, so every send fails.
  /// Null when no server is set and email goes to the server log.
  pub email_server: Option<String>,
}

/// An address with a burst of failed password sign-ins in the last 24
/// hours, to the app or the console.
#[derive(Debug, PartialEq, Serialize, sqlx::FromRow, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AddressFailures {
  pub address: String,
  pub count: i64,
  /// How many accounts it tried, admins included.
  pub accounts: i64,
  /// How many of those accounts are root or admins.
  pub admins: i64,
  /// How many of those accounts are locked now.
  pub locked: i64,
}

/// Refresh tokens used a second time in the last 24 hours. Dopgate ended
/// those sessions.
#[derive(Debug, PartialEq, Serialize, sqlx::FromRow, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct RefreshReused {
  pub count: i64,
  /// Whose session the latest one was. Null when the account is gone.
  pub email: Option<String>,
  pub last_at: String,
}

#[derive(Debug, PartialEq, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AdminLocked {
  pub email: String,
  /// How many wrong passwords in a row lock an account.
  pub attempts: u32,
  pub unlocks_at: DateTime<Utc>,
}

/// Locked users that no `address_failures` entry accounts for.
#[derive(Debug, PartialEq, Serialize, sqlx::FromRow, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AccountsLocked {
  pub count: i64,
  /// Up to two of them, the last to unlock first.
  pub emails: Vec<String>,
  /// When the last of them unlocks.
  pub last_unlocks_at: DateTime<Utc>,
}

/// A wrong agent token presented again and again in the last 24 hours.
#[derive(Debug, PartialEq, Serialize, sqlx::FromRow, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AgentTokenRejected {
  pub count: i64,
  pub last_four: String,
}

/// A sign-in provider that new credentials turned off.
#[derive(Debug, PartialEq, Serialize, sqlx::FromRow, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ProviderOff {
  pub id: String,
  pub name: String,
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
  /// Whether an email server is set and its password can be read.
  pub email_ready: bool,
  /// Whether the app name differs from the one Dopgate starts with.
  pub app_named: bool,
  /// Whether a user has ever signed in.
  pub first_sign_in: bool,
  pub has_agent: bool,
}

#[derive(Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct SignInsQuery {
  /// How far back to count, today included.
  #[serde(default)]
  #[param(inline)]
  pub range: Range,
  /// The time zone days start in, such as `Asia/Jakarta`. `UTC` when left
  /// out.
  pub tz: Option<String>,
}

#[derive(Clone, Copy, Debug, Default, Deserialize, ToSchema)]
pub enum Range {
  #[default]
  #[serde(rename = "7d")]
  Week,
  #[serde(rename = "30d")]
  Month,
  #[serde(rename = "3m")]
  ThreeMonths,
  #[serde(rename = "6m")]
  SixMonths,
  #[serde(rename = "12m")]
  Year,
}

/// What one bar covers. Weeks start on Monday.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum BarUnit {
  Day,
  Week,
  Month,
}

/// Successful and failed sign-ins of users over a range. Admins signing in
/// to the console aren't counted.
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SignIns {
  pub unit: BarUnit,
  /// Oldest first, with zeros where nothing happened.
  pub bars: Vec<SignInBar>,
  pub signed_in: i64,
  /// Failed tries, without the ones someone cancelled at the provider or
  /// that ran out of time there.
  pub failed: i64,
  /// The same stretch of time just before this range. Null when the audit
  /// log doesn't go back that far.
  pub previous: Option<SignInTotals>,
  /// When the oldest audit record is from. Days before it have no records.
  pub records_from: Option<String>,
  /// How people signed in, the most used first.
  pub methods: Vec<MethodCount>,
  /// Why the failed ones failed, the most common first.
  pub reasons: Vec<ReasonCount>,
  /// Sign-ins added up by weekday and hour in the time zone asked for.
  /// Hours in which nothing happened are left out.
  pub hours: Vec<HourCount>,
}

#[derive(Debug, PartialEq, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SignInBar {
  /// The day the bar starts on, in the time zone asked for.
  pub start: NaiveDate,
  pub signed_in: i64,
  pub failed: i64,
}

#[derive(Debug, PartialEq, Serialize, sqlx::FromRow, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SignInTotals {
  pub signed_in: i64,
  pub failed: i64,
}

#[derive(Debug, PartialEq, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct MethodCount {
  /// `password`, `otp` or `sso`.
  pub method: String,
  /// The provider behind an `sso` count. Null for other methods, and for
  /// providers that were removed since, which are counted together.
  pub provider: Option<MethodProvider>,
  pub count: i64,
}

#[derive(Clone, Debug, PartialEq, Serialize, sqlx::FromRow, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct MethodProvider {
  pub id: String,
  pub name: String,
  pub preset: String,
}

#[derive(Debug, PartialEq, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ReasonCount {
  /// `password`, `locked`, or why single sign-on turned someone away, such
  /// as `account_not_found`.
  pub reason: String,
  pub count: i64,
}

#[derive(Debug, PartialEq, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct HourCount {
  /// From 1 for Monday to 7 for Sunday.
  pub weekday: i32,
  /// The hour of the day it starts at, from 0 to 23.
  pub hour: i32,
  pub signed_in: i64,
  pub failed: i64,
}
