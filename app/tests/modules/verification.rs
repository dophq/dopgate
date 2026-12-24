//! Emailed codes: limits, wrong guesses, and sign-in without a password.

use axum::http::{Method, StatusCode};
use serde_json::{Value, json};

use crate::support::{PASSWORD, TestApp, smtp::FakeSmtp, use_smtp};

async fn app_with_mail() -> (TestApp, FakeSmtp, String) {
  let smtp = FakeSmtp::start().await;
  let app = TestApp::with(|config| use_smtp(config, &smtp)).await;
  let root = app.root_token().await;
  (app, smtp, root)
}

async fn send(
  app: &TestApp,
  email: &str,
  purpose: &str,
) -> (StatusCode, Value) {
  app
    .request(
      Method::POST,
      "/api/v1/auth/verification/send",
      Some(json!({ "email": email, "purpose": purpose })),
    )
    .await
}

async fn confirm(
  app: &TestApp,
  email: &str,
  code: &str,
) -> (StatusCode, Value) {
  app
    .request(
      Method::POST,
      "/api/v1/auth/verification/confirm",
      Some(json!({ "email": email, "purpose": "login", "code": code })),
    )
    .await
}

#[tokio::test]
async fn an_emailed_code_signs_an_existing_user_in() {
  let (app, smtp, root) = app_with_mail().await;
  app.create_user(&root, "ada@example.com").await;
  let (status, _) = send(&app, "Ada@Example.com", "login").await;
  assert_eq!(status, StatusCode::OK);
  let code = smtp.code_for("ada@example.com").await;
  let spaced = format!("{} {}", &code[..3], &code[3..]);
  let (status, body) = confirm(&app, "ada@example.com", &spaced).await;
  assert_eq!(status, StatusCode::OK, "{body}");
  assert!(body["data"]["accessToken"].is_string());
}

#[tokio::test]
async fn unknown_emails_get_the_same_answer_and_no_mail() {
  let (app, smtp, _) = app_with_mail().await;
  let (status, body) = send(&app, "nobody@example.com", "login").await;
  assert_eq!(status, StatusCode::OK);
  assert_eq!(body["message"], "CODE_SENT");
  // The wait before the next code is the one a real account gets.
  assert_eq!(body["data"]["retryAfter"], 60);
  tokio::time::sleep(std::time::Duration::from_millis(300)).await;
  assert!(smtp.messages_to("nobody@example.com").is_empty());
}

#[tokio::test]
async fn passwordless_signup_creates_a_verified_user_when_allowed() {
  let (app, smtp, root) = app_with_mail().await;
  app
    .settings(&root, json!({ "signup": { "enabled": true, "requireEmailVerification": true, "passwordlessSignup": true } }))
    .await;
  send(&app, "new@example.com", "login").await;
  let code = smtp.code_for("new@example.com").await;
  let (status, body) = confirm(&app, "new@example.com", &code).await;
  assert_eq!(status, StatusCode::OK, "{body}");
  assert!(
    body["data"]["user"]["id"]
      .as_str()
      .unwrap()
      .starts_with("usr_")
  );
  assert_eq!(body["data"]["user"]["emailVerified"], true);
  assert_eq!(body["data"]["user"]["hasPassword"], false);
}

#[tokio::test]
async fn wrong_codes_count_down_then_burn_the_code() {
  let (app, smtp, root) = app_with_mail().await;
  app.create_user(&root, "ada@example.com").await;
  send(&app, "ada@example.com", "login").await;
  let code = smtp.code_for("ada@example.com").await;
  let wrong = if code == "000000" { "111111" } else { "000000" };
  for left in (1..=4).rev() {
    let (status, body) = confirm(&app, "ada@example.com", wrong).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    let message = body["error"]["CODE_INVALID"].as_str().unwrap();
    assert!(message.contains(&format!("{left} tr")), "{message}");
  }
  let (_, body) = confirm(&app, "ada@example.com", wrong).await;
  assert!(
    body["error"]["CODE_INVALID"]
      .as_str()
      .unwrap()
      .contains("used up")
  );
  // The right code no longer works either.
  let (status, _) = confirm(&app, "ada@example.com", &code).await;
  assert_eq!(status, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn an_expired_code_is_refused() {
  let (app, smtp, root) = app_with_mail().await;
  app.create_user(&root, "ada@example.com").await;
  send(&app, "ada@example.com", "login").await;
  let code = smtp.code_for("ada@example.com").await;
  sqlx::query("UPDATE verification_tokens SET expires_at = now() - interval '1 second'")
    .execute(app.state.db.pool())
    .await
    .unwrap();
  let (status, body) = confirm(&app, "ada@example.com", &code).await;
  assert_eq!(status, StatusCode::BAD_REQUEST);
  assert!(body["error"]["CODE_EXPIRED"].is_string());
}

#[tokio::test]
async fn asking_again_waits_and_replaces_the_earlier_code() {
  let (app, smtp, root) = app_with_mail().await;
  app.create_user(&root, "ada@example.com").await;
  let (_, body) = send(&app, "ada@example.com", "login").await;
  assert_eq!(body["data"]["retryAfter"], 60, "the default resend wait");
  let first = smtp.code_for("ada@example.com").await;
  let reply = app
    .call(
      Method::POST,
      "/api/v1/auth/verification/send",
      Some(json!({ "email": "ada@example.com", "purpose": "login" })),
      None,
      &[],
    )
    .await;
  assert_eq!(reply.status, StatusCode::TOO_MANY_REQUESTS);
  assert!(reply.headers.contains_key("retry-after"));

  app
    .settings(
      &root,
      json!({ "limits": { "codeMinutes": 10, "codeMaxAttempts": 5, "codeResendSeconds": 0, "codesPerHour": 5,
                          "lockoutAttempts": 5, "lockoutMinutes": 15, "ipRequestsPerMinute": 20 } }),
    )
    .await;
  let (_, body) = send(&app, "ada@example.com", "login").await;
  assert_eq!(body["data"]["retryAfter"], 0, "the wait is turned off");
  smtp.wait_for("ada@example.com", 2).await;
  let second = smtp.code_for("ada@example.com").await;
  if first != second {
    let (status, _) = confirm(&app, "ada@example.com", &first).await;
    assert_eq!(
      status,
      StatusCode::BAD_REQUEST,
      "the replaced code still worked"
    );
  }
  let (status, _) = confirm(&app, "ada@example.com", &second).await;
  assert_eq!(status, StatusCode::OK);
}

#[tokio::test]
async fn the_last_code_of_the_hour_reports_the_rest_of_the_hour() {
  let (app, _smtp, root) = app_with_mail().await;
  app
    .settings(
      &root,
      json!({ "limits": { "codeMinutes": 10, "codeMaxAttempts": 5, "codeResendSeconds": 0, "codesPerHour": 2,
                          "lockoutAttempts": 5, "lockoutMinutes": 15, "ipRequestsPerMinute": 20 } }),
    )
    .await;
  let (_, body) = send(&app, "ada@example.com", "login").await;
  assert_eq!(body["data"]["retryAfter"], 0);
  // The second code uses up the hour, so the wait is what is left of it.
  let (status, body) = send(&app, "ada@example.com", "login").await;
  assert_eq!(status, StatusCode::OK);
  let wait = body["data"]["retryAfter"].as_u64().unwrap();
  assert!((3500..=3600).contains(&wait), "{wait}");
  let (status, _) = send(&app, "ada@example.com", "login").await;
  assert_eq!(status, StatusCode::TOO_MANY_REQUESTS);
}

#[tokio::test]
async fn the_send_endpoint_only_handles_its_own_purposes() {
  let (app, _smtp, _) = app_with_mail().await;
  let (status, _) = send(&app, "ada@example.com", "password_reset").await;
  assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
}

/// Anyone can sign up with someone else's email and pick a password. The
/// owner's first sign-in by code has to shut that password out.
#[tokio::test]
async fn a_first_sign_in_by_code_removes_a_password_set_before() {
  let (app, smtp, root) = app_with_mail().await;
  sign_up(&app, "ada@example.com").await;
  send(&app, "ada@example.com", "login").await;
  smtp.wait_for("ada@example.com", 2).await;
  let code = smtp.code_for("ada@example.com").await;
  let (status, body) = confirm(&app, "ada@example.com", &code).await;
  assert_eq!(status, StatusCode::OK, "{body}");
  assert_eq!(body["data"]["user"]["emailVerified"], true);
  assert_eq!(body["data"]["user"]["hasPassword"], false);

  let (status, _) = app
    .request(
      Method::POST,
      "/api/v1/auth/login",
      Some(json!({ "email": "ada@example.com", "password": PASSWORD })),
    )
    .await;
  assert_eq!(status, StatusCode::UNAUTHORIZED);

  let (_, body) = app
    .request_with(
      Method::GET,
      "/api/v1/admin/audit-events?action=user.email_verified",
      None,
      Some(&root),
    )
    .await;
  assert_eq!(
    body["data"]["items"][0]["metadata"],
    json!({ "passwordRemoved": true, "sessionsEnded": 0, "personalTokensDeleted": 0, "agentsDeleted": 0, "linksRemoved": 0 }),
    "{body}"
  );
}

/// Without the verification rule a stranger is signed in from the start, so
/// they can hold more than the password.
#[tokio::test]
async fn a_first_sign_in_by_code_shuts_out_whoever_signed_up() {
  let (app, smtp, root) = app_with_mail().await;
  allow_unverified(&app, &root).await;
  let stranger = sign_up(&app, "ada@example.com").await["tokens"]["accessToken"]
    .as_str()
    .unwrap()
    .to_owned();
  let tokens = app.make_tokens(&stranger).await;
  let (status, body) = app
    .request_with(
      Method::POST,
      "/api/v1/auth/email/change",
      Some(json!({ "newEmail": "stranger@example.com", "password": PASSWORD })),
      Some(&stranger),
    )
    .await;
  assert_eq!(status, StatusCode::OK, "{body}");
  let move_code = smtp.code_for("stranger@example.com").await;
  assert!(app.opens(&stranger).await);

  send(&app, "ada@example.com", "login").await;
  smtp.wait_for("ada@example.com", 2).await;
  let code = smtp.code_for("ada@example.com").await;
  let (status, body) = confirm(&app, "ada@example.com", &code).await;
  assert_eq!(status, StatusCode::OK, "{body}");
  let owner = body["data"]["accessToken"].as_str().unwrap().to_owned();

  assert!(!app.opens(&stranger).await, "the stranger's session");
  for token in &tokens {
    assert_eq!(app.trade(token).await, StatusCode::UNAUTHORIZED, "{token}");
  }
  let (status, body) = app
    .request(
      Method::POST,
      "/api/v1/auth/verification/confirm",
      Some(
        json!({ "email": "stranger@example.com", "purpose": "email_change", "code": move_code }),
      ),
    )
    .await;
  assert_eq!(status, StatusCode::BAD_REQUEST, "{body}");
  assert!(app.opens(&owner).await, "the owner's new session");
}

/// Only the first proof of the inbox clears anything. After it, a code is
/// just another way to sign in.
#[tokio::test]
async fn a_later_sign_in_by_code_keeps_the_password_and_tokens() {
  let (app, smtp, root) = app_with_mail().await;
  allow_unverified(&app, &root).await;
  app.create_user(&root, "ada@example.com").await;
  let session = app.login("ada@example.com", PASSWORD).await;
  let tokens = app.make_tokens(&session).await;
  send(&app, "ada@example.com", "login").await;
  let code = smtp.code_for("ada@example.com").await;
  let (status, body) = confirm(&app, "ada@example.com", &code).await;
  assert_eq!(status, StatusCode::OK, "{body}");

  app.login("ada@example.com", PASSWORD).await;
  assert!(app.opens(&session).await);
  for token in &tokens {
    assert_eq!(app.trade(token).await, StatusCode::OK, "{token}");
  }
}

/// The stranger's request can be past its password or session check when the
/// owner takes the account back. It must not go through after that.
#[tokio::test]
async fn a_request_let_in_before_the_account_was_taken_back_is_refused() {
  let (app, smtp, root) = app_with_mail().await;
  allow_unverified(&app, &root).await;
  let pool = app.state.db.pool();
  for (path, body) in [
    (
      "/api/v1/auth/login",
      json!({ "email": "ada@example.com", "password": PASSWORD }),
    ),
    (
      "/api/v1/auth/password/change",
      json!({ "currentPassword": PASSWORD, "newPassword": "the stranger's next one" }),
    ),
    (
      "/api/v1/auth/email/change",
      json!({ "newEmail": "stranger@example.com", "password": PASSWORD }),
    ),
    ("/api/v1/auth/personal-tokens", json!({ "name": "script" })),
    ("/api/v1/auth/agents", json!({ "name": "bot" })),
  ] {
    sqlx::query("DELETE FROM users")
      .execute(pool)
      .await
      .unwrap();
    let stranger = sign_up(&app, "ada@example.com").await["tokens"]["accessToken"]
      .as_str()
      .unwrap()
      .to_owned();

    // What the owner's first sign-in by code does, stopped before its commit.
    let (mut owner, pid) = app.hold().await;
    for change in [
      "SELECT 1 FROM users FOR UPDATE",
      "UPDATE users SET password_hash = NULL",
      "UPDATE sessions SET revoked_at = now()",
    ] {
      sqlx::query(change).execute(&mut *owner).await.unwrap();
    }
    let request = app.request_with(Method::POST, path, Some(body), Some(&stranger));
    let owner_commits = async {
      app.blocked_by(pid).await;
      owner.commit().await.unwrap();
    };
    let ((status, reply), ()) = tokio::join!(request, owner_commits);
    assert_eq!(status, StatusCode::UNAUTHORIZED, "{path}: {reply}");
  }
  assert!(smtp.messages_to("stranger@example.com").is_empty());
}

/// Send a request while the account is being taken back: its row is locked
/// when the request starts, and its codes are voided once the request waits.
async fn during_a_take_back(
  app: &TestApp,
  path: &str,
  body: Value,
) -> (StatusCode, Value) {
  let (mut owner, pid) = app.hold().await;
  sqlx::query("SELECT 1 FROM users FOR UPDATE")
    .execute(&mut *owner)
    .await
    .unwrap();
  let request = app.request(Method::POST, path, Some(body));
  let owner_commits = async {
    app.blocked_by(pid).await;
    sqlx::query("UPDATE verification_tokens SET consumed_at = now()")
      .execute(&mut *owner)
      .await
      .unwrap();
    owner.commit().await.unwrap();
  };
  tokio::join!(request, owner_commits).0
}

#[tokio::test]
async fn a_code_confirmed_during_a_take_back_waits_and_is_void() {
  let (app, smtp, root) = app_with_mail().await;
  allow_unverified(&app, &root).await;
  sign_up(&app, "ada@example.com").await;
  smtp.wait_for("ada@example.com", 1).await;
  let code = smtp.code_for("ada@example.com").await;
  let (status, reply) = during_a_take_back(
    &app,
    "/api/v1/auth/verification/confirm",
    json!({ "email": "ada@example.com", "purpose": "email_verify", "code": code }),
  )
  .await;
  assert_eq!(status, StatusCode::BAD_REQUEST, "{reply}");
}

#[tokio::test]
async fn a_code_asked_for_during_a_take_back_waits_and_works() {
  let (app, smtp, root) = app_with_mail().await;
  allow_unverified(&app, &root).await;
  app
    .settings(
      &root,
      json!({ "limits": { "codeMinutes": 10, "codeMaxAttempts": 5, "codeResendSeconds": 0, "codesPerHour": 5,
                          "lockoutAttempts": 5, "lockoutMinutes": 15, "ipRequestsPerMinute": 20 } }),
    )
    .await;
  sign_up(&app, "ada@example.com").await;
  send(&app, "ada@example.com", "login").await;
  smtp.wait_for("ada@example.com", 2).await;
  let (status, reply) = during_a_take_back(
    &app,
    "/api/v1/auth/verification/send",
    json!({ "email": "ada@example.com", "purpose": "login" }),
  )
  .await;
  assert_eq!(status, StatusCode::OK, "{reply}");
  smtp.wait_for("ada@example.com", 3).await;
  let code = smtp.code_for("ada@example.com").await;
  let (status, reply) = confirm(&app, "ada@example.com", &code).await;
  assert_eq!(status, StatusCode::OK, "{reply}");
}

async fn sign_up(
  app: &TestApp,
  email: &str,
) -> Value {
  let (status, body) = app
    .request(
      Method::POST,
      "/api/v1/auth/signup",
      Some(json!({ "email": email, "password": PASSWORD })),
    )
    .await;
  assert_eq!(status, StatusCode::CREATED, "{body}");
  body["data"].clone()
}

/// Sign-up signs in at once, and users can make their own tokens.
async fn allow_unverified(
  app: &TestApp,
  root: &str,
) {
  app
    .settings(
      root,
      json!({
        "signup": { "enabled": true, "requireEmailVerification": false, "passwordlessSignup": false },
        "selfService": { "personalTokens": true, "agents": true }
      }),
    )
    .await;
}
