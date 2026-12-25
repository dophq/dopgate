use super::{controller, model::*};
use crate::http::{ErrorBody, HttpResponseFormat};
use utoipa::OpenApi;
#[derive(OpenApi)]
#[openapi(
  paths(controller::overview, controller::sign_ins),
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
    SignIns,
    BarUnit,
    SignInBar,
    SignInTotals,
    MethodCount,
    MethodProvider,
    ReasonCount,
    HourCount,
    ErrorBody,
    HttpResponseFormat<Overview>,
    HttpResponseFormat<SignIns>
  )),
  tags((name = "overview"))
)]
struct OverviewApi;
pub fn build() -> utoipa::openapi::OpenApi {
  OverviewApi::openapi()
}
