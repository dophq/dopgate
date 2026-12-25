use chrono::{DateTime, TimeDelta, Utc};

use super::{attention, model::*, repository};
use crate::{
  http::HttpError,
  modules::{
    admins,
    settings::{self, model::BrandingSettings},
  },
  state::AppState,
};

/// What "new", "active" and "used" look back on.
const RECENT: TimeDelta = TimeDelta::days(7);
/// How long an agent goes unused before it counts as idle.
const IDLE_AFTER: TimeDelta = TimeDelta::days(30);

pub async fn overview(
  state: &AppState,
  now: DateTime<Utc>,
) -> Result<Overview, HttpError> {
  // One connection for every query, one after another: a dashboard left
  // open by several admins must not hold up sign-ins.
  let mut connection = state.db.pool().acquire().await?;
  let recent = now - RECENT;

  let users = repository::user_totals(&mut connection, recent).await?;
  let (total, used) = repository::agent_totals(&mut connection, recent).await?;
  let agents = AgentTotals {
    total,
    used,
    idle: repository::idle_agents(&mut connection, now - IDLE_AFTER).await?,
  };
  let changes = repository::latest_changes(&mut connection).await?;

  let mail = settings::service::mail_server(state, &mut *connection).await?;
  let email_ready = mail.as_ref().is_some_and(|server| server.can_send);
  let email_server = mail.map(|server| server.host);
  let branding = settings::service::branding(&mut *connection).await?;
  let setup = SetupProgress {
    root_email: admins::repository::root_email(&mut *connection).await?,
    email_ready,
    app_named: branding.app_name != BrandingSettings::default().app_name,
    first_sign_in: repository::any_sign_in(&mut connection).await?,
    has_agent: agents.total > 0,
  };
  let email_off = (setup.first_sign_in && !email_ready).then(|| EmailOff {
    email_server: email_server.clone(),
  });
  let (attention, attention_totals) = attention::find(&mut connection, now, email_off).await?;
  let server = ServerDetails {
    version: env!("CARGO_PKG_VERSION"),
    email_server,
    signup_open: settings::service::signup(&mut *connection).await?.enabled,
    signing_key_created_at: repository::signing_key_created_at(&mut connection).await?,
    admins: repository::admin_count(&mut connection).await?,
  };
  Ok(Overview {
    users,
    agents,
    attention,
    attention_totals,
    changes,
    server,
    setup,
  })
}
