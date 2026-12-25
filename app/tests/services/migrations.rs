use app::services::db::MIGRATOR;

use crate::support;

async fn tables_in(
  pool: &sqlx::PgPool,
  schema: &str,
) -> Vec<String> {
  sqlx::query_scalar(
    "SELECT table_name::TEXT FROM information_schema.tables WHERE table_schema = $1 AND table_name <> '_sqlx_migrations' ORDER BY 1",
  )
  .bind(schema)
  .fetch_all(pool)
  .await
  .unwrap()
}

/// Every down migration reverses its up migration, so the whole set can be
/// rolled back to nothing and applied again.
#[tokio::test]
async fn migrations_apply_roll_back_and_reapply() {
  let (db, guard) = support::database().await;
  assert!(!tables_in(db.pool(), &guard.0).await.is_empty());
  MIGRATOR.undo(db.pool(), 0).await.unwrap();
  assert_eq!(
    tables_in(db.pool(), &guard.0).await,
    Vec::<String>::new(),
    "down migrations left tables behind"
  );
  db.migrate().await.unwrap();
}

/// A database 0.1.0 created, with an account and a session in it, takes
/// the later migrations. Existing sessions keep working and have no
/// provider.
#[tokio::test]
async fn a_0_1_0_database_with_data_upgrades() {
  let (db, _guard) = support::database().await;
  MIGRATOR
    .undo(db.pool(), LAST_SHIPPED_IN_0_1_0)
    .await
    .unwrap();
  let has_column: bool = sqlx::query_scalar(
    "SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'sessions' AND column_name = 'sso_provider_id')",
  )
  .fetch_one(db.pool())
  .await
  .unwrap();
  assert!(!has_column, "the rollback stopped after 0.1.0");
  sqlx::query(
    "INSERT INTO users(id,email,email_verified_at,status,created_at,updated_at) VALUES('usr_old','old@example.com',now(),'active',now(),now())",
  )
  .execute(db.pool())
  .await
  .unwrap();
  sqlx::query(
    "INSERT INTO sessions(id,user_id,method,created_at,last_used_at,idle_expires_at,absolute_expires_at) \
     VALUES('ses_old','usr_old','password',now(),now(),now() + interval '1 day',now() + interval '1 day')",
  )
  .execute(db.pool())
  .await
  .unwrap();

  db.migrate().await.unwrap();

  let provider: Option<String> =
    sqlx::query_scalar("SELECT sso_provider_id FROM sessions WHERE id = 'ses_old'")
      .fetch_one(db.pool())
      .await
      .unwrap();
  assert_eq!(provider, None);
}

/// The last migration 0.1.1 shipped.
const LAST_SHIPPED_IN_0_1_1: i64 = 20261127233615;

/// A provider that new credentials turned off before the upgrade keeps its
/// warning. One of the records holds `\u0000`, which jsonb refuses.
#[tokio::test]
async fn providers_that_are_off_keep_the_reason_when_0_1_1_upgrades() {
  let (db, _guard) = support::database().await;
  MIGRATOR
    .undo(db.pool(), LAST_SHIPPED_IN_0_1_1)
    .await
    .unwrap();
  for (id, enabled, records) in [
    (
      "changed",
      false,
      &[
        ("disabled", "requested"),
        ("disabled", "credentials_changed"),
      ][..],
    ),
    ("requested", false, &[("disabled", "requested")]),
    ("back_on", true, &[("disabled", "credentials_changed")]),
    ("never_on", false, &[]),
  ] {
    sqlx::query(
      "INSERT INTO sso_providers(id,preset,display_name,issuer,client_id,client_secret,enabled,verified_at,created_at,updated_at) \
       VALUES($1,'generic',$1,'https://idp.example.com',$1,'secret',$2,now(),now(),now())",
    )
    .bind(id)
    .bind(enabled)
    .execute(db.pool())
    .await
    .unwrap();
    for (index, (action, reason)) in records.iter().enumerate() {
      sqlx::query(
        "INSERT INTO audit_events(id,actor_type,action,resource_type,resource_id,metadata,created_at) \
         VALUES($1 || $2,'root','sso_provider.' || $3,'sso_provider',$1,$4,'2026-12-0' || $2 || 'T10:00:00.000000Z')",
      )
      .bind(id)
      .bind((index + 1).to_string())
      .bind(action)
      .bind(serde_json::json!({ "reason": reason, "note": "\u{0}" }).to_string())
      .execute(db.pool())
      .await
      .unwrap();
    }
  }

  db.migrate().await.unwrap();

  let reasons: Vec<(String, Option<String>)> =
    sqlx::query_as("SELECT id, off_reason FROM sso_providers ORDER BY id")
      .fetch_all(db.pool())
      .await
      .unwrap();
  assert_eq!(
    reasons,
    [
      ("back_on".into(), None),
      ("changed".into(), Some("credentials_changed".into())),
      ("never_on".into(), None),
      ("requested".into(), Some("requested".into())),
    ]
  );
}

/// Every table, sqlx's bookkeeping included, lands in dopgate's schema, so
/// an app sharing the database never sees them in `public`.
#[tokio::test]
async fn migrations_stay_inside_the_schema() {
  let (db, guard) = support::database().await;
  let outside: i64 = sqlx::query_scalar(
    "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN ('users','sessions','audit_events')",
  )
  .fetch_one(db.pool())
  .await
  .unwrap();
  assert_eq!(outside, 0);
  let bookkeeping: i64 = sqlx::query_scalar(
    "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = $1 AND table_name = '_sqlx_migrations'",
  )
  .bind(&guard.0)
  .fetch_one(db.pool())
  .await
  .unwrap();
  assert_eq!(bookkeeping, 1);
}

/// Versions are 14-digit UTC timestamps, unique, with a down file for every
/// up file, as migrations/README.md requires.
#[test]
fn migration_files_follow_the_naming_rules() {
  let mut ups = Vec::new();
  let mut downs = Vec::new();
  for entry in std::fs::read_dir(concat!(env!("CARGO_MANIFEST_DIR"), "/migrations")).unwrap() {
    let name = entry.unwrap().file_name().into_string().unwrap();
    if name == "README.md" {
      continue;
    }
    let (version, rest) = name.split_once('_').unwrap();
    assert_eq!(version.len(), 14, "{name}");
    assert!(version.bytes().all(|byte| byte.is_ascii_digit()), "{name}");
    if let Some(stem) = rest.strip_suffix(".up.sql") {
      ups.push((version.to_owned(), stem.to_owned()));
    } else if let Some(stem) = rest.strip_suffix(".down.sql") {
      downs.push((version.to_owned(), stem.to_owned()));
    } else {
      panic!("unexpected file {name}");
    }
  }
  ups.sort();
  downs.sort();
  assert_eq!(ups, downs);
  let mut versions: Vec<_> = ups.iter().map(|(version, _)| version).collect();
  versions.dedup();
  assert_eq!(versions.len(), ups.len(), "duplicate versions");
}

/// The last migration 0.1.0 shipped. Those files never change again, and
/// every one of them only creates. Later migrations change the schema with
/// new pairs, `ALTER TABLE` included.
const LAST_SHIPPED_IN_0_1_0: i64 = 20261109140053;

/// Every table is created once. The migrations 0.1.0 shipped define their
/// tables whole, with no `ALTER TABLE`; later ones may alter them.
#[test]
fn shipped_migrations_only_create_and_no_table_is_created_twice() {
  let mut created = std::collections::BTreeMap::new();
  for entry in std::fs::read_dir(concat!(env!("CARGO_MANIFEST_DIR"), "/migrations")).unwrap() {
    let entry = entry.unwrap();
    let name = entry.file_name().into_string().unwrap();
    if !name.ends_with(".sql") {
      continue;
    }
    let sql = std::fs::read_to_string(entry.path())
      .unwrap()
      .to_lowercase();
    let version: i64 = name.split('_').next().unwrap().parse().unwrap();
    if version <= LAST_SHIPPED_IN_0_1_0 {
      assert!(!sql.contains("alter table"), "{name} alters a table");
    }
    if !name.ends_with(".up.sql") {
      continue;
    }
    for statement in sql.split("create table").skip(1) {
      let table = statement
        .trim_start()
        .trim_start_matches("if not exists")
        .split_whitespace()
        .next()
        .unwrap()
        .trim_end_matches('(')
        .to_owned();
      if let Some(first) = created.insert(table.clone(), name.clone()) {
        panic!("{table} is created in {first} and again in {name}");
      }
    }
  }
  for table in ["users", "admins", "refresh_tokens", "admin_refresh_tokens"] {
    assert!(created.contains_key(table), "no migration creates {table}");
  }
}
