//! What the dashboard says needs attention, and when it stays quiet.

use app::modules::overview::model::{
  AccountsLocked, AddressFailures, AgentTokenRejected, Attention, ProviderOff, RefreshReused,
};

use super::*;
use crate::modules::sso::Sso;

const ADDRESS: &str = "203.0.113.50";

async fn attention(app: &TestApp) -> Vec<Attention> {
  overview(app).await.attention
}

fn hours_ago(hours: i64) -> DateTime<Utc> {
  Utc::now() - TimeDelta::hours(hours)
}

/// Records `count` password tries from `address`, going round `users`.
async fn tries(
  app: &TestApp,
  action: &str,
  address: &str,
  users: &[&str],
  count: usize,
  at: DateTime<Utc>,
) {
  for user in users.iter().cycle().take(count) {
    record(
      app,
      Record {
        action,
        actor: ("user", "someone@example.com"),
        actor_id: Some(user),
        address: Some(address),
        resource: ("user", user),
        metadata: json!({ "method": "password", "reason": "password" }),
        at,
      },
    )
    .await;
  }
}

async fn lock_user(
  app: &TestApp,
  id: &str,
  until: DateTime<Utc>,
) {
  sqlx::query("UPDATE users SET locked_until = $2 WHERE id = $1")
    .bind(id)
    .bind(until)
    .execute(app.state.db.pool())
    .await
    .unwrap();
}

async fn rejected_tokens(
  app: &TestApp,
  last_four: &str,
  count: usize,
) {
  for _ in 0..count {
    record(
      app,
      Record {
        action: "agent.token_rejected",
        actor: ("anonymous", "token"),
        metadata: json!({ "kind": "agent", "lastFour": last_four }),
        at: hours_ago(1),
        ..Record::default()
      },
    )
    .await;
  }
}

async fn refresh_reused(
  app: &TestApp,
  account_id: &str,
  at: DateTime<Utc>,
) {
  record(
    app,
    Record {
      action: "session.refresh_reused",
      actor: ("anonymous", "refresh"),
      resource: ("session", "ses_1"),
      metadata: json!({ "accountId": account_id }),
      at,
      ..Record::default()
    },
  )
  .await;
}

#[tokio::test]
async fn missing_email_matters_once_users_sign_in() {
  let app = TestApp::new().await;
  let root = app.root_token().await;
  app.create_user(&root, "ana@example.com").await;
  assert_eq!(attention(&app).await, []);

  app.login("ana@example.com", PASSWORD).await;
  assert_eq!(attention(&app).await, [Attention::EmailOff]);

  app
    .settings(&root, json!({ "smtp": { "host": "smtp.example.com" } }))
    .await;
  assert_eq!(attention(&app).await, []);
}

#[tokio::test]
async fn twenty_failures_from_one_address_are_a_burst() {
  let app = TestApp::new().await;
  tries(
    &app,
    "user.sign_in_failed",
    ADDRESS,
    &["ana", "ben", "cat"],
    19,
    hours_ago(1),
  )
  .await;
  assert_eq!(attention(&app).await, []);

  tries(
    &app,
    "user.sign_in_failed",
    ADDRESS,
    &["ana"],
    1,
    hours_ago(1),
  )
  .await;
  assert_eq!(
    attention(&app).await,
    [Attention::AddressFailures(AddressFailures {
      address: ADDRESS.into(),
      count: 20,
      accounts: 3,
      locked: 0,
    })]
  );
}

#[tokio::test]
async fn failures_older_than_a_day_are_not_a_burst() {
  let app = TestApp::new().await;
  tries(
    &app,
    "user.sign_in_failed",
    ADDRESS,
    &["ana"],
    20,
    hours_ago(25),
  )
  .await;
  assert_eq!(attention(&app).await, []);
}

/// Behind a proxy that isn't trusted, every visitor has the same address.
#[tokio::test]
async fn an_address_with_as_many_successes_as_failures_stays_quiet() {
  let app = TestApp::new().await;
  let at = hours_ago(1);
  tries(&app, "user.sign_in_failed", ADDRESS, &["ana"], 20, at).await;
  tries(&app, "user.signed_in", ADDRESS, &["ana"], 20, at).await;
  assert_eq!(attention(&app).await, []);
}

/// A provider that is down fails for everyone, and says nothing about the
/// address people come from.
#[tokio::test]
async fn failed_provider_sign_ins_are_not_a_burst() {
  let app = TestApp::new().await;
  for _ in 0..20 {
    record(
      &app,
      Record {
        action: "user.sign_in_failed",
        actor: ("anonymous", "single sign-on"),
        address: Some(ADDRESS),
        resource: ("sso_provider", "sso_1"),
        metadata: json!({ "method": "sso", "reason": "provider_unavailable" }),
        at: hours_ago(1),
        ..Record::default()
      },
    )
    .await;
  }
  assert_eq!(attention(&app).await, []);
}

#[tokio::test]
async fn only_the_three_worst_addresses_are_listed() {
  let app = TestApp::new().await;
  for (address, count) in [
    ("192.0.2.1", 22),
    ("192.0.2.2", 20),
    ("192.0.2.3", 23),
    ("192.0.2.4", 21),
  ] {
    tries(
      &app,
      "user.sign_in_failed",
      address,
      &["ana"],
      count,
      hours_ago(1),
    )
    .await;
  }
  let addresses: Vec<String> = attention(&app)
    .await
    .into_iter()
    .filter_map(|item| match item {
      Attention::AddressFailures(burst) => Some(burst.address),
      _ => None,
    })
    .collect();
  assert_eq!(addresses, ["192.0.2.3", "192.0.2.1", "192.0.2.4"]);
}

#[tokio::test]
async fn a_locked_account_is_counted_with_the_address_that_tried_it() {
  let app = TestApp::new().await;
  let until = Utc::now() + TimeDelta::minutes(10);
  for user in ["ana", "ben", "cat"] {
    insert_user(&app, user, days_ago(9), true).await;
  }
  lock_user(&app, "ana", until).await;
  lock_user(&app, "cat", until).await;
  tries(
    &app,
    "user.sign_in_failed",
    ADDRESS,
    &["ana", "ben"],
    20,
    hours_ago(1),
  )
  .await;

  let found = attention(&app).await;
  let [
    Attention::AddressFailures(burst),
    Attention::AccountsLocked(locked),
  ] = &found[..]
  else {
    panic!("{found:?}");
  };
  assert_eq!((burst.accounts, burst.locked), (2, 1));
  assert_eq!(locked.emails, ["cat@example.com"]);
}

#[tokio::test]
async fn locked_accounts_name_the_two_that_unlock_last() {
  let app = TestApp::new().await;
  // Postgres keeps microseconds.
  let now = DateTime::from_timestamp_micros(Utc::now().timestamp_micros()).unwrap();
  let last = now + TimeDelta::minutes(14);
  for (user, until) in [
    ("ana", now + TimeDelta::minutes(5)),
    ("ben", last),
    ("cat", now + TimeDelta::minutes(9)),
    ("over", now - TimeDelta::minutes(1)),
  ] {
    insert_user(&app, user, days_ago(9), true).await;
    lock_user(&app, user, until).await;
  }
  assert_eq!(
    attention(&app).await,
    [Attention::AccountsLocked(AccountsLocked {
      count: 3,
      emails: vec!["ben@example.com".into(), "cat@example.com".into()],
      last_unlocks_at: last,
    })]
  );
}

#[tokio::test]
async fn a_locked_admin_is_named_until_the_lock_ends() {
  let app = TestApp::new().await;
  let root = app.root_token().await;
  app.create_admin(&root, "lee@example.com").await;
  app
    .settings(&root, json!({ "limits": { "lockoutAttempts": 3 } }))
    .await;
  for _ in 0..3 {
    let (status, _) = app
      .request(
        Method::POST,
        "/api/v1/console/login",
        Some(json!({ "email": "lee@example.com", "password": "not the password" })),
      )
      .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
  }

  let found = attention(&app).await;
  let [Attention::AdminLocked(locked)] = &found[..] else {
    panic!("{found:?}");
  };
  assert_eq!(
    (locked.email.as_str(), locked.attempts),
    ("lee@example.com", 3)
  );
  let after = service::overview(&app.state, locked.unlocks_at)
    .await
    .unwrap();
  assert_eq!(after.attention, []);
}

#[tokio::test]
async fn a_reused_refresh_token_names_the_latest_account() {
  let app = TestApp::new().await;
  let root = app.root_token().await;
  let ana = app.create_user(&root, "ana@example.com").await;
  let lee = app.create_admin(&root, "lee@example.com").await;
  let latest = hours_ago(1);
  refresh_reused(&app, &ana, hours_ago(25)).await;
  refresh_reused(&app, &lee, latest).await;
  refresh_reused(&app, &ana, hours_ago(2)).await;
  assert_eq!(
    attention(&app).await,
    [Attention::RefreshReused(RefreshReused {
      count: 2,
      email: Some("lee@example.com".into()),
      last_at: audit_chain::timestamp(latest),
    })]
  );
}

#[tokio::test]
async fn ten_tries_with_the_same_agent_token_look_like_a_script() {
  let app = TestApp::new().await;
  rejected_tokens(&app, "9F2K", 9).await;
  rejected_tokens(&app, "AAAA", 9).await;
  assert_eq!(attention(&app).await, []);

  rejected_tokens(&app, "9F2K", 1).await;
  assert_eq!(
    attention(&app).await,
    [Attention::AgentTokenRejected(AgentTokenRejected {
      count: 10,
      last_four: "9F2K".into(),
    })]
  );
}

#[tokio::test]
async fn a_provider_that_new_credentials_turned_off_is_listed_until_it_is_back_on() {
  let sso = Sso::new().await;
  let id = sso
    .ready(&sso.idp, "keycloak", json!({ "displayName": "Acme SSO" }))
    .await;
  assert_eq!(attention(&sso.app).await, []);

  sso
    .patch(&id, json!({ "clientSecret": "a new secret" }))
    .await;
  assert_eq!(
    attention(&sso.app).await,
    [Attention::ProviderOff(ProviderOff {
      id: id.clone(),
      name: "Acme SSO".into(),
    })]
  );

  sso
    .patch(
      &id,
      json!({ "clientSecret": crate::support::oidc::CLIENT_SECRET }),
    )
    .await;
  sso.pass_test(&id, &sso.idp).await;
  assert_eq!(attention(&sso.app).await, []);
}

#[tokio::test]
async fn a_provider_an_admin_turned_off_stays_quiet() {
  let sso = Sso::new().await;
  let id = sso.ready(&sso.idp, "keycloak", json!({})).await;
  sso.patch(&id, json!({ "enabled": false })).await;
  assert_eq!(attention(&sso.app).await, []);
}

#[tokio::test]
async fn the_most_urgent_comes_first() {
  let sso = Sso::new().await;
  let app = &sso.app;
  let id = sso.ready(&sso.idp, "keycloak", json!({})).await;
  sso.patch(&id, json!({ "clientSecret": "new" })).await;
  rejected_tokens(app, "9F2K", 10).await;
  refresh_reused(app, "usr_gone", hours_ago(1)).await;
  for user in ["ana", "ben"] {
    insert_user(app, user, days_ago(9), true).await;
  }
  lock_user(app, "ben", Utc::now() + TimeDelta::minutes(5)).await;
  tries(
    app,
    "user.sign_in_failed",
    ADDRESS,
    &["ana"],
    20,
    hours_ago(1),
  )
  .await;
  sqlx::query("UPDATE admins SET locked_until = $1")
    .bind(Utc::now() + TimeDelta::minutes(5))
    .execute(app.state.db.pool())
    .await
    .unwrap();
  sqlx::query("UPDATE users SET last_sign_in_at = now() WHERE id = 'ana'")
    .execute(app.state.db.pool())
    .await
    .unwrap();

  let body = serde_json::to_value(attention(app).await).unwrap();
  let kinds: Vec<&str> = body
    .as_array()
    .unwrap()
    .iter()
    .map(|item| item["kind"].as_str().unwrap())
    .collect();
  assert_eq!(
    kinds,
    [
      "email_off",
      "address_failures",
      "refresh_reused",
      "admin_locked",
      "accounts_locked",
      "agent_token_rejected",
      "provider_off",
    ]
  );
}
