//! Someone signs up with Ana's address and connects their own provider
//! identity. Once Ana proves she reads the inbox, that identity must not
//! open her account, and neither must a sign-in already on its way.

use axum::http::{Method, StatusCode};
use serde_json::{Value, json};

use super::{
  Browser, CALLBACK, Landed, Sso,
  attacks::to_callback,
  sign_in::{open_signup, squatter_connects},
};
use crate::support::{
  PASSWORD,
  oidc::{Next, Person},
  smtp::FakeSmtp,
  use_smtp,
};

const ANA: &str = "ana@example.com";

fn squatter() -> Next {
  Next::SignIn(Person::verified(
    "squatter-sub",
    "squatter@elsewhere.example",
  ))
}

/// A provider that is on, with the squatter's identity connected to the
/// unconfirmed account under Ana's address.
async fn squatted() -> (Sso, FakeSmtp, String) {
  let smtp = FakeSmtp::start().await;
  let sso = Sso::with(|config| use_smtp(config, &smtp)).await;
  open_signup(&sso).await;
  let id = sso
    .ready(&sso.idp, "keycloak", json!({ "allowSignup": false }))
    .await;
  squatter_connects(&sso, &id, &sso.idp, "squatter-sub").await;
  smtp.wait_for(ANA, 1).await;
  (sso, smtp, id)
}

async fn post(
  sso: &Sso,
  path: &str,
  body: Value,
) {
  let (status, reply) = sso.app.request(Method::POST, path, Some(body)).await;
  assert_eq!(status, StatusCode::OK, "{path}: {reply}");
}

/// Ana's first sign-in by emailed code.
async fn ana_signs_in_by_code(
  sso: &Sso,
  smtp: &FakeSmtp,
) {
  post(
    sso,
    "/api/v1/auth/verification/send",
    json!({ "email": ANA, "purpose": "login" }),
  )
  .await;
  smtp.wait_for(ANA, 2).await;
  let code = smtp.code_for(ANA).await;
  post(
    sso,
    "/api/v1/auth/verification/confirm",
    json!({ "email": ANA, "purpose": "login", "code": code }),
  )
  .await;
}

/// The one-time URL that connects provider `id` to the signed-in user.
async fn connect_url(
  sso: &Sso,
  id: &str,
  user: &str,
) -> String {
  let reply = sso
    .app
    .call(
      Method::POST,
      &format!("/api/v1/auth/sso/{id}/link"),
      Some(json!({ "redirectUrl": CALLBACK })),
      Some(user),
      &[],
    )
    .await;
  assert_eq!(reply.status, StatusCode::OK, "{}", reply.json);
  reply.json["data"]["url"].as_str().unwrap().to_owned()
}

async fn metadata_of(
  sso: &Sso,
  action: &str,
) -> Value {
  let metadata: String = sqlx::query_scalar("SELECT metadata FROM audit_events WHERE action = $1")
    .bind(action)
    .fetch_one(sso.app.state.db.pool())
    .await
    .unwrap();
  serde_json::from_str(&metadata).unwrap()
}

#[tokio::test]
async fn a_first_sign_in_by_code_removes_the_providers_a_stranger_connected() {
  let (sso, smtp, id) = squatted().await;
  ana_signs_in_by_code(&sso, &smtp).await;
  let landed = sso.sign_in(&id, squatter(), &sso.idp).await;
  assert_eq!(landed.error(), Some("account_not_found"), "{landed:?}");
  let metadata = metadata_of(&sso, "user.email_verified").await;
  assert_eq!(metadata["linksRemoved"], 1, "{metadata}");
}

#[tokio::test]
async fn a_first_password_reset_removes_the_providers_a_stranger_connected() {
  let (sso, smtp, id) = squatted().await;
  post(
    &sso,
    "/api/v1/auth/password/forgot",
    json!({ "email": ANA }),
  )
  .await;
  smtp.wait_for(ANA, 2).await;
  let code = smtp.code_for(ANA).await;
  post(
    &sso,
    "/api/v1/auth/password/reset",
    json!({ "email": ANA, "code": code, "newPassword": "a fresh password" }),
  )
  .await;
  let landed = sso.sign_in(&id, squatter(), &sso.idp).await;
  assert_eq!(landed.error(), Some("account_not_found"), "{landed:?}");
  let metadata = metadata_of(&sso, "user.password_reset").await;
  assert_eq!(metadata["linksRemoved"], 1, "{metadata}");
}

#[tokio::test]
async fn a_handoff_code_from_before_the_account_was_taken_back_is_refused() {
  let (sso, smtp, id) = squatted().await;
  let code = sso.sign_in(&id, squatter(), &sso.idp).await.code();
  ana_signs_in_by_code(&sso, &smtp).await;
  let reply = sso.exchange(json!({ "handoffCode": code })).await;
  assert_eq!(reply.status, StatusCode::BAD_REQUEST, "{}", reply.json);
}

/// The exchange has read the code when Ana's sign-in, stopped here before
/// its commit, takes the account back.
#[tokio::test]
async fn an_exchange_let_in_before_the_account_was_taken_back_is_refused() {
  let (sso, _smtp, id) = squatted().await;
  let code = sso.sign_in(&id, squatter(), &sso.idp).await.code();
  let (mut ana, pid) = sso.app.hold().await;
  sqlx::query("SELECT 1 FROM users FOR UPDATE")
    .execute(&mut *ana)
    .await
    .unwrap();
  let take_back = async {
    sso.app.blocked_by(pid).await;
    sqlx::query("DELETE FROM sso_flows")
      .execute(&mut *ana)
      .await
      .unwrap();
    ana.commit().await.unwrap();
  };
  let (reply, ()) = tokio::join!(sso.exchange(json!({ "handoffCode": code })), take_back);
  assert_eq!(reply.status, StatusCode::BAD_REQUEST, "{}", reply.json);
}

/// The callback has found the squatter's link when it goes.
#[tokio::test]
async fn a_callback_let_in_before_the_account_was_taken_back_is_refused() {
  let (sso, _smtp, id) = squatted().await;
  let (mut ana, pid) = sso.app.hold().await;
  for change in [
    "SELECT 1 FROM users FOR UPDATE",
    "DELETE FROM user_identities",
  ] {
    sqlx::query(change).execute(&mut *ana).await.unwrap();
  }
  let take_back = async {
    sso.app.blocked_by(pid).await;
    ana.commit().await.unwrap();
  };
  let (landed, ()) = tokio::join!(sso.sign_in(&id, squatter(), &sso.idp), take_back);
  assert_eq!(landed.error(), Some("failed"), "{landed:?}");
}

/// A sign-in through a provider takes the account back as well. A code the
/// squatter asked for could still move it to their address.
#[tokio::test]
async fn a_first_provider_sign_in_voids_an_email_change_the_stranger_started() {
  let (sso, smtp, id) = squatted().await;
  let stranger = sso.user_token(ANA).await;
  let elsewhere = "squatter@elsewhere.example";
  let reply = sso
    .app
    .call(
      Method::POST,
      "/api/v1/auth/email/change",
      Some(json!({ "newEmail": elsewhere, "password": PASSWORD })),
      Some(&stranger),
      &[],
    )
    .await;
  assert_eq!(reply.status, StatusCode::OK, "{}", reply.json);
  let code = smtp.code_for(elsewhere).await;
  let ana = Next::SignIn(Person::verified("ana-sub", ANA));
  let data = sso.signed_in(&id, ana, &sso.idp).await;
  assert_eq!(data["sso"]["result"], "linked");
  let (status, body) = sso
    .app
    .request(
      Method::POST,
      "/api/v1/auth/verification/confirm",
      Some(json!({ "email": elsewhere, "purpose": "email_change", "code": code })),
    )
    .await;
  assert_eq!(status, StatusCode::BAD_REQUEST, "{body}");
}

/// The callback has seen a live session when Ana's sign-in ends it.
#[tokio::test]
async fn a_connect_let_in_before_the_account_was_taken_back_is_refused() {
  let (sso, _smtp, id) = squatted().await;
  sqlx::query("DELETE FROM user_identities")
    .execute(sso.app.state.db.pool())
    .await
    .unwrap();
  let stranger = sso.user_token(ANA).await;
  let url = connect_url(&sso, &id, &stranger).await;
  sso.idp.next(squatter());
  let (mut ana, pid) = sso.app.hold().await;
  for change in [
    "SELECT 1 FROM users FOR UPDATE",
    "UPDATE sessions SET revoked_at = now()",
  ] {
    sqlx::query(change).execute(&mut *ana).await.unwrap();
  }
  let take_back = async {
    sso.app.blocked_by(pid).await;
    ana.commit().await.unwrap();
  };
  let mut browser = Browser::default();
  let (landed, ()) = tokio::join!(browser.open(&sso, &url), take_back);
  assert_eq!(landed.error(), Some("expired"), "{landed:?}");
  assert_eq!(sso.provider(&id).await["linkedAccounts"], 0);
}

/// Open `url` while an admin saves new credentials for the provider. The
/// sign-in has its answer from the old ones when the change commits.
async fn while_credentials_change(
  sso: &Sso,
  browser: &mut Browser,
  url: &str,
) -> Landed {
  let (mut admin, pid) = sso.app.hold().await;
  sqlx::query("SELECT 1 FROM sso_providers FOR UPDATE")
    .execute(&mut *admin)
    .await
    .unwrap();
  let change = async {
    sso.app.blocked_by(pid).await;
    for change in [
      "UPDATE sso_providers SET client_id = 'new', enabled = false, verified_at = NULL",
      "DELETE FROM sso_flows",
    ] {
      sqlx::query(change).execute(&mut *admin).await.unwrap();
    }
    admin.commit().await.unwrap();
  };
  let (landed, ()) = tokio::join!(browser.open(sso, url), change);
  landed
}

#[tokio::test]
async fn a_test_of_old_credentials_does_not_count_for_the_new_ones() {
  let sso = Sso::new().await;
  let id = sso.add(&sso.idp, "keycloak", json!({})).await;
  let reply = sso
    .app
    .call(
      Method::POST,
      &format!("/api/v1/admin/sso/providers/{id}/test"),
      None,
      Some(&sso.root),
      &[],
    )
    .await;
  let url = reply.json["data"]["url"].as_str().unwrap();
  sso.idp.next(Next::SignIn(Person::verified(
    "root-sub",
    "root@example.com",
  )));
  let landed = while_credentials_change(&sso, &mut Browser::default(), url).await;
  assert_eq!(landed.error(), Some("expired"), "{landed:?}");
  assert_eq!(sso.provider(&id).await["testedAt"], json!(null));
}

#[tokio::test]
async fn a_sign_in_through_old_credentials_links_nobody() {
  let sso = Sso::new().await;
  let id = sso.ready(&sso.idp, "keycloak", json!({})).await;
  let mut browser = Browser::default();
  let callback = to_callback(&sso, &mut browser, &id).await;
  let landed = while_credentials_change(&sso, &mut browser, &callback).await;
  assert_eq!(landed.error(), Some("expired"), "{landed:?}");
  assert_eq!(sso.provider(&id).await["linkedAccounts"], 0);
}

#[tokio::test]
async fn a_connect_through_old_credentials_links_nobody() {
  let sso = Sso::new().await;
  let id = sso.ready(&sso.idp, "keycloak", json!({})).await;
  sso.user(ANA).await;
  let ana = sso.user_token(ANA).await;
  let url = connect_url(&sso, &id, &ana).await;
  sso.idp.next(Next::SignIn(Person::verified("ana-sub", ANA)));
  let landed = while_credentials_change(&sso, &mut Browser::default(), &url).await;
  assert_eq!(landed.error(), Some("expired"), "{landed:?}");
  assert_eq!(sso.provider(&id).await["linkedAccounts"], 0);
}
