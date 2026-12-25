//! The numbers behind the console's dashboard.

use app::{
  modules::overview::{
    model::{Overview, SetupProgress},
    service,
  },
  services::audit_chain,
};
use axum::http::{Method, StatusCode};
use chrono::{DateTime, TimeDelta, Utc};
use serde_json::{Value, json};

use crate::support::{PASSWORD, ROOT_EMAIL, TestApp, use_smtp};

mod attention;
mod sign_ins;

async fn overview(app: &TestApp) -> Overview {
  service::overview(&app.state, Utc::now()).await.unwrap()
}

/// An instant Postgres stores exactly: it keeps microseconds.
fn whole_micros(time: DateTime<Utc>) -> DateTime<Utc> {
  DateTime::from_timestamp_micros(time.timestamp_micros()).unwrap()
}

const MOMENT: TimeDelta = TimeDelta::microseconds(1);

fn days_ago(days: i64) -> DateTime<Utc> {
  Utc::now() - TimeDelta::days(days)
}

async fn insert_user(
  app: &TestApp,
  id: &str,
  created_at: DateTime<Utc>,
  verified: bool,
) {
  sqlx::query(
    "INSERT INTO users(id,email,email_verified_at,created_at,updated_at) \
     VALUES($1,$1 || '@example.com',CASE WHEN $3 THEN $2 END,$2,$2)",
  )
  .bind(id)
  .bind(created_at)
  .bind(verified)
  .execute(app.state.db.pool())
  .await
  .unwrap();
}

async fn insert_session(
  app: &TestApp,
  id: &str,
  user_id: &str,
  last_used_at: DateTime<Utc>,
  ended: bool,
) {
  sqlx::query(
    "INSERT INTO sessions(id,user_id,method,created_at,last_used_at,idle_expires_at,absolute_expires_at,revoked_at) \
     VALUES($1,$2,'password',$3,$3,$3,$3,CASE WHEN $4 THEN $3 END)",
  )
  .bind(id)
  .bind(user_id)
  .bind(last_used_at)
  .bind(ended)
  .execute(app.state.db.pool())
  .await
  .unwrap();
}

async fn insert_agent(
  app: &TestApp,
  name: &str,
  created_at: DateTime<Utc>,
  last_used_at: Option<DateTime<Utc>>,
  status: &str,
) {
  sqlx::query(
    "INSERT INTO agents(id,owner_admin_id,name,token_hash,last_four,status,last_used_at,created_at,updated_at) \
     SELECT 'agt_' || $1, id, $1, convert_to($1, 'UTF8'), 'abcd', $4, $3, $2, $2 FROM admins WHERE role = 'root'",
  )
  .bind(name)
  .bind(created_at)
  .bind(last_used_at)
  .bind(status)
  .execute(app.state.db.pool())
  .await
  .unwrap();
}

#[derive(Default)]
struct Record<'a> {
  action: &'a str,
  actor: (&'a str, &'a str),
  actor_id: Option<&'a str>,
  address: Option<&'a str>,
  resource: (&'a str, &'a str),
  metadata: Value,
  at: DateTime<Utc>,
}

/// Write a record with its own time, which the audit service never allows.
async fn record(
  app: &TestApp,
  record: Record<'_>,
) {
  let mut tx = app.state.db.pool().begin().await.unwrap();
  audit_chain::append(
    &mut tx,
    &audit_chain::AuditEntry {
      id: &format!("aud_{}", ulid::Ulid::new()),
      actor_type: record.actor.0,
      actor_id: record.actor_id,
      actor_label: Some(record.actor.1),
      action: record.action,
      resource_type: Some(record.resource.0),
      resource_id: Some(record.resource.1),
      ip_address: record.address,
      metadata: &record.metadata.to_string(),
      created_at: &audit_chain::timestamp(record.at),
    },
  )
  .await
  .unwrap();
  tx.commit().await.unwrap();
}

#[tokio::test]
async fn user_totals_look_back_seven_days_for_what_is_new() {
  let app = TestApp::new().await;
  let now = whole_micros(Utc::now());
  let limit = now - TimeDelta::days(7);
  insert_user(&app, "old", limit - MOMENT, true).await;
  insert_user(&app, "old_unverified", limit - MOMENT, false).await;
  insert_user(&app, "new", limit, true).await;
  insert_user(&app, "new_unverified", limit, false).await;
  insert_user(&app, "newer_unverified", days_ago(1), false).await;

  let users = service::overview(&app.state, now).await.unwrap().users;
  assert_eq!(
    (
      users.total,
      users.new,
      users.unverified,
      users.unverified_new
    ),
    (5, 3, 3, 2)
  );
}

#[tokio::test]
async fn a_user_is_active_once_however_many_sessions_they_used() {
  let app = TestApp::new().await;
  for user in ["twice", "signed_out", "away"] {
    insert_user(&app, user, days_ago(90), true).await;
  }
  insert_session(&app, "ses_1", "twice", days_ago(1), false).await;
  insert_session(&app, "ses_2", "twice", days_ago(2), false).await;
  let now = whole_micros(Utc::now());
  let limit = now - TimeDelta::days(7);
  insert_session(&app, "ses_3", "signed_out", limit, true).await;
  insert_session(&app, "ses_4", "away", limit - MOMENT, false).await;

  let users = service::overview(&app.state, now).await.unwrap().users;
  assert_eq!(users.active, 2);
}

#[tokio::test]
async fn idle_agents_are_old_active_and_unused_for_thirty_days() {
  let app = TestApp::new().await;
  app.root_token().await;
  let now = whole_micros(Utc::now());
  let month = now - TimeDelta::days(30);
  let week = now - TimeDelta::days(7);
  for (name, created_at, last_used_at, status) in [
    ("idle", days_ago(90), Some(month - MOMENT), "active"),
    ("never", month - MOMENT, None, "active"),
    ("just-made", month, None, "active"),
    ("in-use", days_ago(90), Some(month), "active"),
    ("turned-off", days_ago(90), None, "disabled"),
    ("last-week", days_ago(90), Some(week - MOMENT), "active"),
    ("this-week", days_ago(90), Some(week), "active"),
  ] {
    insert_agent(&app, name, created_at, last_used_at, status).await;
  }

  let agents = service::overview(&app.state, now).await.unwrap().agents;
  let idle: Vec<&str> = agents
    .idle
    .iter()
    .map(|agent| agent.name.as_str())
    .collect();
  assert_eq!(idle, ["never", "idle"]);
  assert_eq!((agents.total, agents.used), (7, 1));
}

#[tokio::test]
async fn only_the_four_agents_idle_the_longest_are_listed() {
  let app = TestApp::new().await;
  app.root_token().await;
  for days in [40, 80, 60, 50, 70] {
    let name = format!("idle-{days}");
    insert_agent(&app, &name, days_ago(100), Some(days_ago(days)), "active").await;
  }

  let agents = overview(&app).await.agents;
  let idle: Vec<&str> = agents
    .idle
    .iter()
    .map(|agent| agent.name.as_str())
    .collect();
  assert_eq!(idle, ["idle-80", "idle-70", "idle-60", "idle-50"]);
}

#[tokio::test]
async fn latest_changes_skip_sign_ins_and_what_the_backend_did_to_users() {
  let app = TestApp::new().await;
  let admin = ("admin", "lee@example.com");
  let service = ("service", "service");
  let user = ("user", "usr_1");
  for (minutes, action, actor, resource) in [
    (9, "settings.updated", service, ("settings", "")),
    (8, "user.updated", service, user),
    (7, "sso_identity.unlinked", service, user),
    (6, "user.updated", admin, user),
    (5, "admin.signed_in", admin, ("admin", "adm_1")),
    (
      4,
      "agent.created",
      ("user", "ana@example.com"),
      ("agent", "agt_1"),
    ),
    (3, "user.signed_in", ("user", "ana@example.com"), user),
    (
      2,
      "key.rotated",
      ("system", "cli"),
      ("signing_key", "key_1"),
    ),
    (1, "audit.pruned", ("system", "retention"), ("audit", "")),
  ] {
    record(
      &app,
      Record {
        action,
        actor,
        resource,
        metadata: json!({}),
        at: Utc::now() - TimeDelta::minutes(minutes),
        ..Record::default()
      },
    )
    .await;
  }

  let changes = overview(&app).await.changes;
  let seen: Vec<(&str, &str)> = changes
    .iter()
    .map(|change| {
      (
        change.action.as_str(),
        change.actor.as_deref().unwrap_or_default(),
      )
    })
    .collect();
  assert_eq!(
    seen,
    [
      ("key.rotated", "cli"),
      ("user.updated", "lee@example.com"),
      ("settings.updated", "service"),
    ]
  );
}

#[tokio::test]
async fn latest_changes_stop_at_the_newest_five() {
  let app = TestApp::new().await;
  for minutes in [6, 2, 4, 1, 3, 5] {
    record(
      &app,
      Record {
        action: "email_template.updated",
        actor: ("root", ROOT_EMAIL),
        resource: ("email_template", &format!("template-{minutes}")),
        metadata: json!({}),
        at: Utc::now() - TimeDelta::minutes(minutes),
        ..Record::default()
      },
    )
    .await;
  }

  let subjects: Vec<Option<String>> = overview(&app)
    .await
    .changes
    .into_iter()
    .map(|change| change.subject)
    .collect();
  let expected = [1, 2, 3, 4, 5].map(|minutes| Some(format!("template-{minutes}")));
  assert_eq!(subjects, expected);
}

/// Some records carry the name of what changed and some only its ID, so
/// the name has to come from the row while it exists.
#[tokio::test]
async fn a_change_names_what_it_changed_even_after_a_delete() {
  let app = TestApp::new().await;
  let root = app.root_token().await;
  let kept = app.create_user(&root, "kept@example.com").await;
  let gone = app.create_user(&root, "gone@example.com").await;
  for (method, path) in [
    (Method::POST, format!("/api/v1/admin/users/{kept}/disable")),
    (Method::POST, format!("/api/v1/admin/users/{gone}/disable")),
    (Method::DELETE, format!("/api/v1/admin/users/{gone}")),
  ] {
    let (status, body) = app.request_with(method, &path, None, Some(&root)).await;
    assert!(status.is_success(), "{path}: {status} {body}");
  }

  let changes = overview(&app).await.changes;
  let seen: Vec<(&str, Option<&str>)> = changes
    .iter()
    .take(3)
    .map(|change| (change.action.as_str(), change.subject.as_deref()))
    .collect();
  assert_eq!(
    seen,
    [
      ("user.deleted", Some("gone@example.com")),
      ("user.disabled", None),
      ("user.disabled", Some("kept@example.com")),
    ]
  );
}

/// These records hold no name, only the ID of the row.
#[tokio::test]
async fn a_change_takes_the_name_from_the_row_it_points_to() {
  let app = TestApp::new().await;
  let root = app.root_token().await;
  let lee = app.create_admin(&root, "lee@example.com").await;
  insert_agent(&app, "billing-sync", days_ago(1), None, "active").await;
  sqlx::query(
    "INSERT INTO sso_providers(id,preset,display_name,issuer,client_id,client_secret,created_at,updated_at) \
     VALUES('sso_1','google','Google','https://accounts.google.com','id','secret',now(),now())",
  )
  .execute(app.state.db.pool())
  .await
  .unwrap();
  for (seconds, action, resource) in [
    (1, "admin.updated", ("admin", lee.as_str())),
    (2, "agent.updated", ("agent", "agt_billing-sync")),
    (3, "sso_provider.updated", ("sso_provider", "sso_1")),
  ] {
    record(
      &app,
      Record {
        action,
        actor: ("root", ROOT_EMAIL),
        resource,
        metadata: json!({}),
        at: Utc::now() + TimeDelta::seconds(seconds),
        ..Record::default()
      },
    )
    .await;
  }

  let changes = overview(&app).await.changes;
  let subjects: Vec<Option<&str>> = changes
    .iter()
    .take(3)
    .map(|change| change.subject.as_deref())
    .collect();
  assert_eq!(
    subjects,
    [
      Some("Google"),
      Some("billing-sync"),
      Some("lee@example.com")
    ]
  );
}

/// A changed root email or password is what a takeover looks like.
#[tokio::test]
async fn an_admin_changing_their_own_account_is_a_change() {
  let app = TestApp::new().await;
  let actions = [
    "admin.email_changed",
    "admin.password_changed",
    "admin.profile_updated",
  ];
  for action in actions {
    record(
      &app,
      Record {
        action,
        actor: ("root", ROOT_EMAIL),
        resource: ("admin", "adm_1"),
        metadata: json!({}),
        at: Utc::now(),
        ..Record::default()
      },
    )
    .await;
  }
  let mut seen: Vec<String> = overview(&app)
    .await
    .changes
    .into_iter()
    .map(|change| change.action)
    .collect();
  seen.sort();
  assert_eq!(seen, actions);
}

/// `\u0000` is valid JSON that Postgres refuses to read as jsonb, and a
/// record that holds one can't be corrected.
#[tokio::test]
async fn a_record_with_a_nul_character_breaks_no_page() {
  let app = TestApp::new().await;
  let root = app.root_token().await;
  for (action, actor) in [
    ("settings.updated", ("root", ROOT_EMAIL)),
    ("user.sign_in_failed", ("user", "ana@example.com")),
    ("agent.token_rejected", ("anonymous", "token")),
    ("session.refresh_reused", ("anonymous", "refresh")),
  ] {
    record(
      &app,
      Record {
        action,
        actor,
        address: Some("203.0.113.50"),
        metadata: json!({ "reason": "a\u{0}b", "lastFour": "abc\u{0}", "accountId": "\u{0}" }),
        at: Utc::now(),
        ..Record::default()
      },
    )
    .await;
  }
  for path in [
    "/api/v1/admin/overview",
    "/api/v1/admin/overview/sign-ins",
    "/api/v1/admin/audit-events",
    "/api/v1/admin/audit-events/verify",
  ] {
    let (status, body) = app.request_with(Method::GET, path, None, Some(&root)).await;
    assert_eq!(status, StatusCode::OK, "{path}: {body}");
  }
}

#[tokio::test]
async fn a_settings_change_lists_its_sections() {
  let app = TestApp::new().await;
  let root = app.root_token().await;
  app
    .settings(
      &root,
      json!({ "signup": { "enabled": false }, "branding": { "appName": "Acme" } }),
    )
    .await;

  let changes = overview(&app).await.changes;
  assert_eq!(changes[0].action, "settings.updated");
  assert_eq!(
    changes[0].sections.as_deref(),
    Some(&["signup".to_owned(), "branding".to_owned()][..])
  );
}

#[tokio::test]
async fn each_setup_step_is_done_on_its_own() {
  fn done(setup: &SetupProgress) -> [bool; 4] {
    [
      setup.email_ready,
      setup.app_named,
      setup.first_sign_in,
      setup.has_agent,
    ]
  }
  let app = TestApp::new().await;
  let root = app.root_token().await;
  app.create_user(&root, "ana@example.com").await;
  let setup = overview(&app).await.setup;
  assert_eq!(setup.root_email.as_deref(), Some(ROOT_EMAIL));
  assert_eq!(done(&setup), [false, false, false, false]);

  app
    .settings(&root, json!({ "smtp": { "host": "smtp.example.com" } }))
    .await;
  assert_eq!(
    done(&overview(&app).await.setup),
    [true, false, false, false]
  );

  app
    .settings(&root, json!({ "branding": { "appName": "Acme" } }))
    .await;
  assert_eq!(
    done(&overview(&app).await.setup),
    [true, true, false, false]
  );

  app.login("ana@example.com", PASSWORD).await;
  assert_eq!(done(&overview(&app).await.setup), [true, true, true, false]);

  insert_agent(&app, "bot", Utc::now(), None, "active").await;
  assert_eq!(done(&overview(&app).await.setup), [true, true, true, true]);
}

#[tokio::test]
async fn the_first_sign_in_stays_done_when_that_user_is_deleted() {
  let app = TestApp::new().await;
  let root = app.root_token().await;
  let ana = app.create_user(&root, "ana@example.com").await;
  app.login("ana@example.com", PASSWORD).await;
  let path = format!("/api/v1/admin/users/{ana}");
  let (status, body) = app
    .request_with(Method::DELETE, &path, None, Some(&root))
    .await;
  assert!(status.is_success(), "{status} {body}");
  assert!(overview(&app).await.setup.first_sign_in);
}

#[tokio::test]
async fn server_details_follow_the_settings() {
  let app = TestApp::new().await;
  let root = app.root_token().await;
  let before = overview(&app).await.server;
  assert_eq!(before.email_server, None);
  assert!(before.signup_open);
  assert_eq!(before.admins, 1);

  app.create_admin(&root, "lee@example.com").await;
  app
    .settings(
      &root,
      json!({ "signup": { "enabled": false }, "smtp": { "host": "smtp.example.com" } }),
    )
    .await;
  let after = overview(&app).await.server;
  assert_eq!(after.email_server.as_deref(), Some("smtp.example.com"));
  assert!(!after.signup_open);
  assert_eq!(after.admins, 2);
}

#[tokio::test]
async fn the_signing_key_date_is_the_one_in_use() {
  let app = TestApp::new().await;
  let root = app.root_token().await;
  let before = overview(&app).await.server.signing_key_created_at.unwrap();
  let (status, body) = app
    .request_with(Method::POST, "/api/v1/admin/keys/rotate", None, Some(&root))
    .await;
  assert_eq!(status, StatusCode::OK, "{body}");
  let after = overview(&app).await.server.signing_key_created_at.unwrap();
  assert!(after > before, "{after} is not newer than {before}");
}

#[tokio::test]
async fn the_email_server_comes_from_the_server_config_when_it_names_one() {
  let smtp = crate::support::smtp::FakeSmtp::start().await;
  let app = TestApp::with(|config| use_smtp(config, &smtp)).await;
  assert_eq!(
    overview(&app).await.server.email_server.as_deref(),
    Some("127.0.0.1")
  );
}

/// Reading the saved password fails after the service key changed, and then
/// every send fails too.
#[tokio::test]
async fn email_is_not_ready_when_the_smtp_password_cannot_be_read() {
  let app = TestApp::new().await;
  sqlx::query("INSERT INTO settings(key,value,updated_at) VALUES('smtp',$1,now())")
    .bind(json!({ "host": "smtp.example.com", "password": "sealed with another key" }))
    .execute(app.state.db.pool())
    .await
    .unwrap();
  let overview = overview(&app).await;
  assert_eq!(
    (
      overview.server.email_server.as_deref(),
      overview.setup.email_ready
    ),
    (Some("smtp.example.com"), false)
  );
}
