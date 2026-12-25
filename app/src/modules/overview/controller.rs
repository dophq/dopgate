use super::{error::OverviewError, model::*, service, sign_ins as counts};
use crate::{
  extractors::AdminIdentity,
  http::{HttpResponse, HttpResponseFormat},
  state::AppState,
};
use axum::extract::{Query, State};

/// Read the overview
///
/// Return the numbers behind the console's dashboard: user and agent
/// totals, what needs attention, the newest changes, server details, and how
/// far setup has come. "New", "active" and "used" look at the last 7 days.
#[utoipa::path(
  get,
  path = crate::constants::api::overview::ROOT,
  tag = "overview",
  security(("bearerAuth" = [])),
  responses(
    (status = 200, description = "Overview fetched", body = inline(HttpResponseFormat<Overview>)),
    (status = 401, description = "Authentication is required", body = crate::http::ErrorBody),
    (status = 403, description = "Only root and admins may read the overview", body = crate::http::ErrorBody),
  ),
)]
pub async fn overview(
  State(state): State<AppState>,
  AdminIdentity(_identity): AdminIdentity,
) -> Result<HttpResponse<Overview>, OverviewError> {
  Ok(HttpResponse::ok(
    service::overview(&state, chrono::Utc::now()).await?,
    "OVERVIEW_FETCHED",
  ))
}

/// Count sign-ins
///
/// Count the sign-ins that worked and the tries that failed over `range`, per
/// bar, method, failure reason and hour of the week. Bars start at midnight
/// in `tz`. The counts come from the audit log, so they go back as far as it
/// does.
#[utoipa::path(
  get,
  path = crate::constants::api::overview::SIGN_INS,
  tag = "overview",
  security(("bearerAuth" = [])),
  params(SignInsQuery),
  responses(
    (status = 200, description = "Sign-ins counted", body = inline(HttpResponseFormat<SignIns>)),
    (status = 400, description = "The range or the time zone is unknown", body = crate::http::ErrorBody),
    (status = 401, description = "Authentication is required", body = crate::http::ErrorBody),
    (status = 403, description = "Only root and admins may read the overview", body = crate::http::ErrorBody),
    (status = 503, description = "Counting took too long", body = crate::http::ErrorBody),
  ),
)]
pub async fn sign_ins(
  State(state): State<AppState>,
  AdminIdentity(_identity): AdminIdentity,
  Query(query): Query<SignInsQuery>,
) -> Result<HttpResponse<SignIns>, OverviewError> {
  Ok(HttpResponse::ok(
    counts::sign_ins(&state, query, chrono::Utc::now()).await?,
    "SIGN_INS_FETCHED",
  ))
}
