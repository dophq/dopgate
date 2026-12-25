//! Limits for counts that read a large part of the audit log, so they can't
//! hold the database connections sign-ins need.

use std::{sync::Arc, time::Duration};

use sqlx::PgConnection;
use tokio::{
  sync::{OwnedSemaphorePermit, Semaphore},
  time::Instant,
};

const AT_ONCE: usize = 2;
/// Below the 30 seconds a request gets, with room for the 5 the pool may
/// take to hand out a connection.
const TIME_LIMIT: Duration = Duration::from_secs(20);

#[derive(Clone)]
pub struct Counting {
  /// Shared by every request, because the limit is for the whole server.
  slots: Arc<Semaphore>,
  time_limit: Duration,
}

impl Default for Counting {
  fn default() -> Self {
    Self::new(AT_ONCE, TIME_LIMIT)
  }
}

impl Counting {
  pub fn new(
    at_once: usize,
    time_limit: Duration,
  ) -> Self {
    Self {
      slots: Arc::new(Semaphore::new(at_once)),
      time_limit,
    }
  }

  /// Wait for a slot. `None` when none came free within the time limit,
  /// which the wait counts towards.
  pub async fn start(&self) -> Option<Count> {
    let deadline = Instant::now() + self.time_limit;
    let slot = tokio::time::timeout_at(deadline, Arc::clone(&self.slots).acquire_owned())
      .await
      .ok()?
      .ok()?;
    Some(Count {
      _slot: slot,
      deadline,
    })
  }
}

/// A running count. Its slot is free again once this is dropped.
pub struct Count {
  _slot: OwnedSemaphorePermit,
  deadline: Instant,
}

impl Count {
  /// Give the next statements the time that is left. Postgres limits each
  /// statement on its own, so call this before every slow one. The setting
  /// ends with the transaction and never stays on a pooled connection.
  pub async fn limit_statements(
    &self,
    transaction: &mut PgConnection,
  ) -> Result<(), sqlx::Error> {
    // Zero would turn the limit off.
    let left = (self.deadline - Instant::now()).as_millis().max(1);
    sqlx::query("SELECT set_config('statement_timeout', $1, true)")
      .bind(left.to_string())
      .execute(transaction)
      .await
      .map(|_| ())
  }
}
