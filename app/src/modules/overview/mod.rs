use crate::state::AppState;
use axum::{Router, routing::get};
mod attention;
pub mod controller;
pub mod doc;
pub mod error;
pub mod model;
mod repository;
pub mod service;
pub fn routes() -> Router<AppState> {
  Router::new().route(
    crate::constants::api::overview::ROOT,
    get(controller::overview),
  )
}
