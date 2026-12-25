//! Sign-ins over a range, counted from the audit log.

use std::collections::{BTreeMap, HashMap};

use chrono::{DateTime, Days, Months, NaiveDate, Utc};

use super::{
  model::{
    BarUnit, HourCount, MethodCount, MethodProvider, Range, ReasonCount, SignInBar, SignIns,
    SignInsQuery,
  },
  repository::{self, GroupedBy, SignInGroup},
};
use crate::{
  constants::errors::TIME_ZONE_INVALID, http::HttpError, services::audit_chain, state::AppState,
};

impl Range {
  /// How many bars a range has, and what each one covers.
  fn bars(self) -> (u32, BarUnit) {
    match self {
      Self::Week => (7, BarUnit::Day),
      Self::Month => (30, BarUnit::Day),
      Self::ThreeMonths => (13, BarUnit::Week),
      Self::SixMonths => (26, BarUnit::Week),
      Self::Year => (12, BarUnit::Month),
    }
  }
}

impl BarUnit {
  /// The name Postgres has for it.
  fn as_str(self) -> &'static str {
    match self {
      Self::Day => "day",
      Self::Week => "week",
      Self::Month => "month",
    }
  }

  /// The day the bar `count` places after `first` starts on.
  fn after(
    self,
    first: NaiveDate,
    count: u32,
  ) -> Option<NaiveDate> {
    match self {
      Self::Day => first.checked_add_days(Days::new(count.into())),
      Self::Week => first.checked_add_days(Days::new(u64::from(count) * 7)),
      Self::Month => first.checked_add_months(Months::new(count)),
    }
  }
}

pub async fn sign_ins(
  state: &AppState,
  query: SignInsQuery,
  now: DateTime<Utc>,
) -> Result<SignIns, HttpError> {
  let time_zone = query.tz.as_deref().unwrap_or("UTC");
  let (count, unit) = query.range.bars();
  let mut connection = state.db.pool().acquire().await?;

  let bounds = repository::bounds(&mut connection, now, unit.as_str(), count, time_zone)
    .await
    .map_err(unknown_time_zone)?;
  let groups = repository::sign_in_groups(
    &mut connection,
    bounds.starts_at,
    now,
    unit.as_str(),
    time_zone,
  )
  .await?;
  let records_from = repository::oldest_record(&mut connection).await?;
  let previous_starts = audit_chain::timestamp(bounds.previous_starts_at);
  let previous = match &records_from {
    Some(oldest) if *oldest <= previous_starts => Some(
      repository::sign_in_totals(
        &mut connection,
        bounds.previous_starts_at,
        bounds.previous_ends_at,
      )
      .await?,
    ),
    _ => None,
  };
  let providers = repository::providers(&mut connection).await?;

  let bars: Vec<SignInBar> = (0..count)
    .filter_map(|index| unit.after(bounds.first_bar, index))
    .map(|start| bar(start, &groups))
    .collect();
  Ok(SignIns {
    unit,
    signed_in: bars.iter().map(|bar| bar.signed_in).sum(),
    failed: bars.iter().map(|bar| bar.failed).sum(),
    bars,
    previous,
    records_from,
    methods: methods(&groups, providers),
    reasons: reasons(&groups),
    hours: hours(&groups),
  })
}

/// The groups of one kind.
fn of(
  groups: &[SignInGroup],
  kind: GroupedBy,
) -> impl Iterator<Item = &SignInGroup> {
  groups.iter().filter(move |group| group.grouped_by == kind)
}

fn bar(
  start: NaiveDate,
  groups: &[SignInGroup],
) -> SignInBar {
  let total = |failed: bool| {
    of(groups, GroupedBy::Bar)
      .filter(|group| group.bar == Some(start) && group.failed == failed)
      .map(|group| group.count)
      .sum()
  };
  SignInBar {
    start,
    signed_in: total(false),
    failed: total(true),
  }
}

fn methods(
  groups: &[SignInGroup],
  providers: Vec<MethodProvider>,
) -> Vec<MethodCount> {
  let providers: HashMap<String, MethodProvider> = providers
    .into_iter()
    .map(|provider| (provider.id.clone(), provider))
    .collect();
  let mut methods: Vec<MethodCount> = Vec::new();
  for group in of(groups, GroupedBy::Method).filter(|group| !group.failed) {
    let Some(method) = &group.method else {
      continue;
    };
    let provider = group.provider_id.as_ref().and_then(|id| providers.get(id));
    match methods
      .iter_mut()
      .find(|counted| counted.method == *method && counted.provider.as_ref() == provider)
    {
      Some(counted) => counted.count += group.count,
      None => methods.push(MethodCount {
        method: method.clone(),
        provider: provider.cloned(),
        count: group.count,
      }),
    }
  }
  let name = |counted: &MethodCount| counted.provider.as_ref().map(|item| item.name.clone());
  methods.sort_by(|a, b| {
    b.count
      .cmp(&a.count)
      .then_with(|| a.method.cmp(&b.method))
      .then_with(|| name(a).cmp(&name(b)))
  });
  methods
}

fn reasons(groups: &[SignInGroup]) -> Vec<ReasonCount> {
  let mut reasons: Vec<ReasonCount> = of(groups, GroupedBy::Reason)
    .filter_map(|group| {
      Some(ReasonCount {
        reason: group.reason.clone()?,
        count: group.count,
      })
    })
    .collect();
  reasons.sort_by(|a, b| b.count.cmp(&a.count).then_with(|| a.reason.cmp(&b.reason)));
  reasons
}

/// Successes and failures come as separate groups; an hour has both.
fn hours(groups: &[SignInGroup]) -> Vec<HourCount> {
  let mut hours: BTreeMap<(i32, i32), (i64, i64)> = BTreeMap::new();
  for group in of(groups, GroupedBy::Hour) {
    let (Some(weekday), Some(hour)) = (group.weekday, group.hour) else {
      continue;
    };
    let (signed_in, failed) = hours.entry((weekday, hour)).or_default();
    if group.failed {
      *failed += group.count;
    } else {
      *signed_in += group.count;
    }
  }
  hours
    .into_iter()
    .map(|((weekday, hour), (signed_in, failed))| HourCount {
      weekday,
      hour,
      signed_in,
      failed,
    })
    .collect()
}

/// The zone is the only value in the bounds query that comes from outside,
/// so a data error (class 22) means Postgres can't use it.
fn unknown_time_zone(error: sqlx::Error) -> HttpError {
  let refused = error
    .as_database_error()
    .and_then(|error| error.code())
    .is_some_and(|code| code.starts_with("22"));
  if refused {
    HttpError::bad_request(
      TIME_ZONE_INVALID,
      "Unknown time zone. Use a name such as Asia/Jakarta.",
    )
  } else {
    error.into()
  }
}
