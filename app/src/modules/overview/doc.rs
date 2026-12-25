use super::{controller, model::*};
use crate::http::{ErrorBody, HttpResponseFormat};
use utoipa::OpenApi;
#[derive(OpenApi)]
#[openapi(
  paths(controller::overview),
  components(schemas(
    Overview,
    UserTotals,
    AgentTotals,
    IdleAgent,
    Attention,
    AddressFailures,
    RefreshReused,
    AdminLocked,
    AccountsLocked,
    AgentTokenRejected,
    ProviderOff,
    Change,
    ServerDetails,
    SetupProgress,
    ErrorBody,
    HttpResponseFormat<Overview>
  )),
  tags((name = "overview"))
)]
struct OverviewApi;
pub fn build() -> utoipa::openapi::OpenApi {
  OverviewApi::openapi()
}
