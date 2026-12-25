//! What counts as needing attention, in the order the dashboard lists it.

use chrono::{DateTime, TimeDelta, Utc};
use sqlx::PgConnection;

use super::{
  model::{AdminLocked, Attention, AttentionTotals, EmailOff},
  repository,
};
use crate::{http::HttpError, modules::settings, services::audit_chain};

/// How far back the rules that count events look.
const WINDOW: TimeDelta = TimeDelta::hours(24);
/// Failed sign-ins from one address that make a burst.
const ADDRESS_FAILURES: i64 = 20;
/// Tries with the same wrong agent token that look like a script.
const REJECTED_AGENT_TOKENS: i64 = 10;
/// The most entries a rule adds, so an attack from many addresses can't
/// push everything else off the page. The totals say how many there are.
const PER_RULE: i64 = 3;

pub async fn find(
  connection: &mut PgConnection,
  now: DateTime<Utc>,
  email_off: Option<EmailOff>,
) -> Result<(Vec<Attention>, AttentionTotals), HttpError> {
  let since = audit_chain::timestamp(now - WINDOW);
  let mut found: Vec<Attention> = email_off.map(Attention::EmailOff).into_iter().collect();

  let bursts =
    repository::address_failures(connection, &since, now, ADDRESS_FAILURES, PER_RULE).await?;
  let addresses: Vec<&str> = bursts
    .first
    .iter()
    .map(|burst| burst.address.as_str())
    .collect();
  let locked = repository::accounts_locked(connection, &since, now, &addresses).await?;
  found.extend(bursts.first.into_iter().map(Attention::AddressFailures));

  let reused = repository::refresh_reused(connection, &since).await?;
  found.extend(reused.map(Attention::RefreshReused));

  let attempts = settings::service::limits(&mut *connection)
    .await?
    .lockout_attempts;
  let admins = repository::locked_admins(connection, now, PER_RULE).await?;
  found.extend(admins.first.into_iter().map(|(email, unlocks_at)| {
    Attention::AdminLocked(AdminLocked {
      email,
      attempts,
      unlocks_at,
    })
  }));
  found.extend(locked.map(Attention::AccountsLocked));

  let tokens =
    repository::agent_tokens_rejected(connection, &since, REJECTED_AGENT_TOKENS, PER_RULE).await?;
  found.extend(tokens.first.into_iter().map(Attention::AgentTokenRejected));

  let providers = repository::providers_off(connection, PER_RULE).await?;
  found.extend(providers.first.into_iter().map(Attention::ProviderOff));
  let totals = AttentionTotals {
    address_failures: bursts.total,
    admin_locked: admins.total,
    agent_token_rejected: tokens.total,
    provider_off: providers.total,
  };
  Ok((found, totals))
}
