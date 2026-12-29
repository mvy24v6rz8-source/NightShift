//! Public, reviewed capture cards. This command takes no client data.
use crate::{Reply, reply};
use anyhow::{Result, ensure};
use reqwest::{blocking::Client, redirect::Policy};
use serde_json::Value;
use std::{io::Read, time::Duration};

const FEED: &str =
    "https://raw.githubusercontent.com/mvy24v6rz8-source/NightShift/main/community/benchmarks.json";
fn fetch() -> Result<Vec<Value>> {
    let resp = Client::builder()
        .timeout(Duration::from_secs(15))
        .redirect(Policy::none())
        .user_agent("NightShift-Benchmarks")
        .build()?
        .get(FEED)
        .send()?
        .error_for_status()?;
    ensure!(resp.status().is_success(), "Unexpected community response");
    let mut bytes = Vec::new();
    resp.take(1048577).read_to_end(&mut bytes)?;
    ensure!(bytes.len() <= 1048576, "Feed too large");
    let cards: Vec<Value> = serde_json::from_slice(&bytes)?;
    ensure!(cards.len() <= 2000, "Too many benchmark cards");
    Ok(cards)
}
#[tauri::command]
pub(crate) async fn community_cards() -> Reply<Vec<Value>> {
    tauri::async_runtime::spawn_blocking(|| reply(fetch()))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
#[test]
#[ignore = "needs published public feed"]
fn live_community_feed() {
    let cards = fetch().unwrap();
    assert!(cards.iter().all(|c| c["schema"] == "nightshift-4"));
}
