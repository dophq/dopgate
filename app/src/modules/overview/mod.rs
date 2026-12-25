use crate::state::AppState;
use axum::{Router, routing::get};
mod attention;
pub mod controller;
pub mod doc;
pub mod error;
pub mod model;
mod repository;
pub mod service;
pub mod sign_ins;
pub fn routes() -> Router<AppState> {
  use crate::constants::api::overview::{ROOT, SIGN_INS};
  Router::new()
    .route(ROOT, get(controller::overview))
    .route(SIGN_INS, get(controller::sign_ins))
}
