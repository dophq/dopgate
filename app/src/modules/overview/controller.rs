use super::{error::OverviewError, model::*, service};
use crate::{
  extractors::AdminIdentity,
  http::{HttpResponse, HttpResponseFormat},
  state::AppState,
};
use axum::extract::State;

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
