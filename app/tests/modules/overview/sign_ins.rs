//! Counting sign-ins over a range.

use std::time::Duration;

use app::{
  modules::overview::{
    model::{
      BarUnit, HourCount, MethodProvider, Range, SignInBar, SignInTotals, SignIns, SignInsQuery,
    },
    sign_ins,
  },
  services::counting::Counting,
};
use tokio::time::timeout;

use super::*;

/// A Thursday, mid-morning in UTC.
const NOW: &str = "2026-12-24T10:00:00Z";

fn at(time: &str) -> DateTime<Utc> {
  time.parse().unwrap()
}

async fn counted(
  app: &TestApp,
  range: Range,
  tz: Option<&str>,
) -> SignIns {
  counted_at(app, range, tz, NOW).await
}

async fn counted_at(
  app: &TestApp,
  range: Range,
  tz: Option<&str>,
  now: &str,
) -> SignIns {
  let query = SignInsQuery {
    range,
    tz: tz.map(Into::into),
  };
  sign_ins::sign_ins(&app.state, query, at(now))
    .await
    .unwrap()
}

async fn signed_in(
  app: &TestApp,
  time: &str,
  metadata: Value,
) {
  record(
    app,
    Record {
      action: "user.signed_in",
      actor: ("user", "ana@example.com"),
      metadata,
      at: at(time),
      ..Record::default()
    },
  )
  .await;
}

async fn failed(
  app: &TestApp,
  time: &str,
  reason: &str,
) {
  record(
    app,
    Record {
      action: "user.sign_in_failed",
      actor: ("user", "ana@example.com"),
      metadata: json!({ "reason": reason }),
      at: at(time),
      ..Record::default()
    },
  )
  .await;
}

fn password() -> Value {
  json!({ "method": "password" })
}

/// The bars with anything in them, as (day, signed in, failed).
fn busy(counts: &SignIns) -> Vec<(String, i64, i64)> {
  counts
    .bars
    .iter()
    .filter(|bar| bar.signed_in + bar.failed > 0)
    .map(|bar| (bar.start.to_string(), bar.signed_in, bar.failed))
    .collect()
}

#[tokio::test]
async fn a_range_has_a_bar_for_every_day_up_to_today() {
  let app = TestApp::new().await;
  signed_in(&app, "2026-12-23T12:00:00Z", password()).await;
  for (range, count, first) in [
    (Range::Week, 7, "2026-12-18"),
    (Range::Month, 30, "2026-11-25"),
  ] {
    let bars = counted(&app, range, None).await.bars;
    assert_eq!(bars.len(), count);
    assert_eq!(bars[0].start.to_string(), first);
    assert_eq!(
      bars[count - 2..],
      [
        SignInBar {
          start: "2026-12-23".parse().unwrap(),
          signed_in: 1,
          failed: 0,
        },
        SignInBar {
          start: "2026-12-24".parse().unwrap(),
          signed_in: 0,
          failed: 0,
        },
      ]
    );
  }
}

/// December 24, 2026 is a Thursday, so its week starts on the 21st.
#[tokio::test]
async fn long_ranges_count_whole_weeks_or_months_up_to_now() {
  let app = TestApp::new().await;
  for (range, count, unit, first, last) in [
    (
      Range::ThreeMonths,
      13,
      BarUnit::Week,
      "2026-09-28",
      "2026-12-21",
    ),
    (
      Range::SixMonths,
      26,
      BarUnit::Week,
      "2026-06-29",
      "2026-12-21",
    ),
    (Range::Year, 12, BarUnit::Month, "2026-01-01", "2026-12-01"),
  ] {
    let counts = counted(&app, range, None).await;
    let starts: Vec<String> = counts
      .bars
      .iter()
      .map(|bar| bar.start.to_string())
      .collect();
    assert_eq!((counts.unit, starts.len()), (unit, count));
    assert_eq!(
      (starts[0].as_str(), starts[count - 1].as_str()),
      (first, last)
    );
  }
}

#[tokio::test]
async fn a_sign_in_lands_in_the_week_and_month_it_happened_in() {
  let app = TestApp::new().await;
  // The last minute of a Sunday, and the first of the Monday after it.
  signed_in(&app, "2026-11-29T23:59:00Z", password()).await;
  signed_in(&app, "2026-11-30T00:00:00Z", password()).await;
  failed(&app, "2026-12-01T00:00:00Z", "password").await;
  assert_eq!(
    busy(&counted(&app, Range::ThreeMonths, None).await),
    [("2026-11-23".into(), 1, 0), ("2026-11-30".into(), 1, 1)]
  );
  assert_eq!(
    busy(&counted(&app, Range::Year, None).await),
    [("2026-11-01".into(), 2, 0), ("2026-12-01".into(), 0, 1)]
  );
}

#[tokio::test]
async fn days_start_at_midnight_in_the_time_zone_asked_for() {
  let app = TestApp::new().await;
  signed_in(&app, "2026-12-22T23:30:00Z", password()).await;
  assert_eq!(
    busy(&counted(&app, Range::Week, None).await),
    [("2026-12-22".into(), 1, 0)]
  );
  assert_eq!(
    busy(&counted(&app, Range::Week, Some("Asia/Jakarta")).await),
    [("2026-12-23".into(), 1, 0)]
  );
}

/// The first day starts at midnight in the zone, not in UTC.
#[tokio::test]
async fn a_range_starts_at_midnight_in_the_time_zone_asked_for() {
  let app = TestApp::new().await;
  signed_in(&app, "2026-12-17T16:59:00Z", password()).await;
  signed_in(&app, "2026-12-17T17:00:00Z", password()).await;
  assert_eq!(
    busy(&counted(&app, Range::Week, Some("Asia/Jakarta")).await),
    [("2026-12-18".into(), 1, 0)]
  );
}

/// New York set its clocks back on November 1, 2026. Counting 24 hours a
/// day would start the range at 05:00 UTC.
#[tokio::test]
async fn a_range_across_a_clock_change_still_starts_at_midnight() {
  let app = TestApp::new().await;
  signed_in(&app, "2026-10-29T03:59:00Z", password()).await;
  signed_in(&app, "2026-10-29T04:00:00Z", password()).await;
  let counts = counted_at(
    &app,
    Range::Week,
    Some("America/New_York"),
    "2026-11-04T15:00:00Z",
  )
  .await;
  assert_eq!(busy(&counts), [("2026-10-29".into(), 1, 0)]);
}

#[tokio::test]
async fn giving_up_at_the_provider_is_not_a_failure() {
  let app = TestApp::new().await;
  for reason in [
    "password",
    "locked",
    "account_not_found",
    "browser_mismatch",
    "cancelled",
    "expired",
  ] {
    failed(&app, "2026-12-23T12:00:00Z", reason).await;
  }
  let counts = counted(&app, Range::Week, None).await;
  assert_eq!((counts.signed_in, counts.failed), (0, 4));
}

#[tokio::test]
async fn admins_signing_in_to_the_console_are_not_counted() {
  let app = TestApp::new().await;
  for action in ["admin.signed_in", "admin.sign_in_failed"] {
    record(
      &app,
      Record {
        action,
        actor: ("root", ROOT_EMAIL),
        metadata: json!({ "method": "password", "reason": "password" }),
        at: at("2026-12-23T12:00:00Z"),
        ..Record::default()
      },
    )
    .await;
  }
  assert_eq!(busy(&counted(&app, Range::Week, None).await), []);
}

/// Today isn't over, so the week before stops at the same time of day.
#[tokio::test]
async fn the_week_before_stops_at_the_same_time_of_day() {
  let app = TestApp::new().await;
  signed_in(&app, "2026-12-10T23:59:00Z", password()).await;
  signed_in(&app, "2026-12-11T00:00:00Z", password()).await;
  signed_in(&app, "2026-12-17T09:59:00Z", password()).await;
  signed_in(&app, "2026-12-17T10:00:00Z", password()).await;
  failed(&app, "2026-12-17T09:00:00Z", "password").await;
  assert_eq!(
    counted(&app, Range::Week, None).await.previous,
    Some(SignInTotals {
      signed_in: 2,
      failed: 1,
    })
  );
}

/// Midnight in Jakarta is 17:00 UTC the day before.
#[tokio::test]
async fn the_week_before_starts_at_midnight_in_the_time_zone_asked_for() {
  let app = TestApp::new().await;
  signed_in(&app, "2026-12-10T16:59:00Z", password()).await;
  signed_in(&app, "2026-12-10T17:00:00Z", password()).await;
  failed(&app, "2026-12-17T09:59:00Z", "password").await;
  failed(&app, "2026-12-17T10:00:00Z", "password").await;
  assert_eq!(
    counted(&app, Range::Week, Some("Asia/Jakarta"))
      .await
      .previous,
    Some(SignInTotals {
      signed_in: 1,
      failed: 1,
    })
  );
}

#[tokio::test]
async fn the_year_before_stops_at_the_same_day_last_year() {
  let app = TestApp::new().await;
  signed_in(&app, "2024-12-31T23:59:00Z", password()).await;
  signed_in(&app, "2025-01-01T00:00:00Z", password()).await;
  signed_in(&app, "2025-12-24T09:59:00Z", password()).await;
  signed_in(&app, "2025-12-24T10:00:00Z", password()).await;
  assert_eq!(
    counted(&app, Range::Year, None).await.previous,
    Some(SignInTotals {
      signed_in: 2,
      failed: 0,
    })
  );
}

#[tokio::test]
async fn there_is_no_week_before_when_the_records_start_during_it() {
  let app = TestApp::new().await;
  signed_in(&app, "2026-12-11T00:01:00Z", password()).await;
  let counts = counted(&app, Range::Week, None).await;
  assert_eq!(counts.previous, None);
  assert_eq!(
    counts.records_from.as_deref(),
    Some("2026-12-11T00:01:00.000000Z")
  );
}

#[tokio::test]
async fn methods_name_their_provider_and_group_the_removed_ones() {
  let app = TestApp::new().await;
  sqlx::query(
    "INSERT INTO sso_providers(id,preset,display_name,issuer,client_id,client_secret,created_at,updated_at) \
     VALUES('sso_google','google','Google','https://accounts.google.com','id','secret',now(),now())",
  )
  .execute(app.state.db.pool())
  .await
  .unwrap();
  let sso = |provider: &str| json!({ "method": "sso", "providerId": provider });
  // Two days, so the same method comes from two bars.
  for day in ["22", "23"] {
    let time = format!("2026-12-{day}T12:00:00Z");
    for metadata in [
      password(),
      password(),
      sso("sso_google"),
      sso("sso_gone"),
      sso("sso_also_gone"),
      sso("sso_long_gone"),
    ] {
      signed_in(&app, &time, metadata).await;
    }
  }
  signed_in(&app, "2026-12-23T12:00:00Z", json!({ "method": "otp" })).await;

  let methods = counted(&app, Range::Week, None).await.methods;
  let seen: Vec<(&str, Option<&MethodProvider>, i64)> = methods
    .iter()
    .map(|item| (item.method.as_str(), item.provider.as_ref(), item.count))
    .collect();
  let google = MethodProvider {
    id: "sso_google".into(),
    name: "Google".into(),
    preset: "google".into(),
  };
  assert_eq!(
    seen,
    [
      ("sso", None, 6),
      ("password", None, 4),
      ("sso", Some(&google), 2),
      ("otp", None, 1),
    ]
  );
}

#[tokio::test]
async fn reasons_add_up_to_the_failures_with_the_most_common_first() {
  let app = TestApp::new().await;
  signed_in(&app, "2026-12-23T12:00:00Z", password()).await;
  for reason in [
    "domain_not_allowed",
    "password",
    "locked",
    "password",
    "cancelled",
  ] {
    failed(&app, "2026-12-23T12:00:00Z", reason).await;
  }
  let counts = counted(&app, Range::Week, None).await;
  let reasons: Vec<(&str, i64)> = counts
    .reasons
    .iter()
    .map(|item| (item.reason.as_str(), item.count))
    .collect();
  assert_eq!(
    reasons,
    [("password", 2), ("domain_not_allowed", 1), ("locked", 1)]
  );
  assert_eq!(counts.failed, 4);
}

/// 20:30 on a Sunday in UTC is 03:30 on the Monday in Jakarta.
#[tokio::test]
async fn hours_add_up_the_weeks_by_weekday_in_the_time_zone_asked_for() {
  let app = TestApp::new().await;
  signed_in(&app, "2026-12-13T20:30:00Z", password()).await;
  signed_in(&app, "2026-12-20T20:59:00Z", json!({ "method": "otp" })).await;
  failed(&app, "2026-12-20T20:00:00Z", "password").await;
  failed(&app, "2026-12-20T21:00:00Z", "locked").await;
  assert_eq!(
    counted(&app, Range::Month, Some("Asia/Jakarta"))
      .await
      .hours,
    [
      HourCount {
        weekday: 1,
        hour: 3,
        signed_in: 2,
        failed: 1,
      },
      HourCount {
        weekday: 1,
        hour: 4,
        signed_in: 0,
        failed: 1,
      },
    ]
  );
}

#[tokio::test]
async fn an_unknown_range_or_time_zone_is_refused() {
  let app = TestApp::new().await;
  let root = app.root_token().await;
  for (query, code) in [
    ("tz=Mars/Olympus", "TIME_ZONE_INVALID"),
    ("tz=%00", "TIME_ZONE_INVALID"),
    ("tz=", "TIME_ZONE_INVALID"),
    // Postgres would take these, as offsets west of UTC.
    ("tz=%2B07:00", "TIME_ZONE_INVALID"),
    ("tz=UTC%2B7", "TIME_ZONE_INVALID"),
    ("tz=Mars/Olympus5", "TIME_ZONE_INVALID"),
    ("range=8d", "REQUEST_INVALID"),
  ] {
    let path = format!("/api/v1/admin/overview/sign-ins?{query}");
    let (status, body) = app
      .request_with(Method::GET, &path, None, Some(&root))
      .await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "{query}: {body}");
    assert!(body["error"][code].is_string(), "{query}: {body}");
  }
}

#[tokio::test]
async fn the_range_is_a_week_unless_asked_otherwise() {
  let app = TestApp::new().await;
  let root = app.root_token().await;
  let (status, body) = app
    .request_with(
      Method::GET,
      "/api/v1/admin/overview/sign-ins",
      None,
      Some(&root),
    )
    .await;
  assert_eq!(status, StatusCode::OK, "{body}");
  assert_eq!(body["data"]["unit"], "day");
  assert_eq!(body["data"]["bars"].as_array().unwrap().len(), 7);
}

/// Locks the audit log, so that counting it can't get anywhere. Returns the
/// lock and the ID of the backend that holds it.
async fn lock_audit_log(app: &TestApp) -> (sqlx::Transaction<'static, sqlx::Postgres>, i32) {
  let mut lock = app.state.db.pool().begin().await.unwrap();
  sqlx::query("LOCK TABLE audit_events IN ACCESS EXCLUSIVE MODE")
    .execute(&mut *lock)
    .await
    .unwrap();
  let backend = sqlx::query_scalar("SELECT pg_backend_pid()")
    .fetch_one(&mut *lock)
    .await
    .unwrap();
  (lock, backend)
}

fn a_week() -> SignInsQuery {
  SignInsQuery {
    range: Range::Week,
    tz: None,
  }
}

#[tokio::test]
async fn a_count_that_takes_too_long_ends_with_an_error() {
  let mut app = TestApp::new().await;
  app.state.counting = Counting::new(1, Duration::from_millis(300));
  let (lock, _) = lock_audit_log(&app).await;
  let counting = sign_ins::sign_ins(&app.state, a_week(), at(NOW));
  let error = timeout(Duration::from_secs(5), counting)
    .await
    .expect("the count outlived its limit")
    .unwrap_err();
  let reply = axum::response::IntoResponse::into_response(error);
  assert_eq!(reply.status(), StatusCode::SERVICE_UNAVAILABLE);
  drop(lock);
}

#[tokio::test]
async fn the_time_limit_of_a_count_does_not_stay_on_its_connection() {
  let app = TestApp::new().await;
  counted(&app, Range::Week, None).await;
  let pool = app.state.db.pool();
  let mut connections = Vec::new();
  for _ in 0..pool.size() {
    let mut connection = pool.acquire().await.unwrap();
    let limit: String = sqlx::query_scalar("SHOW statement_timeout")
      .fetch_one(&mut *connection)
      .await
      .unwrap();
    assert_eq!(limit, "0");
    connections.push(connection);
  }
}

/// Postgres works on after a browser gives up, so a count nobody waits for
/// still takes up a slot.
#[tokio::test]
async fn an_abandoned_count_keeps_its_slot_until_the_query_ends() {
  let mut app = TestApp::new().await;
  app.state.counting = Counting::new(1, Duration::from_secs(10));
  let (mut lock, backend) = lock_audit_log(&app).await;
  for _ in 0..2 {
    let counting = sign_ins::sign_ins(&app.state, a_week(), at(NOW));
    let gave_up = timeout(Duration::from_millis(500), counting).await;
    assert!(gave_up.is_err(), "the count ended while the log was locked");
  }
  let waiting: i64 = sqlx::query_scalar(
    "SELECT count(*) FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))",
  )
  .bind(backend)
  .fetch_one(&mut *lock)
  .await
  .unwrap();
  assert_eq!(waiting, 1);
  drop(lock);
}
