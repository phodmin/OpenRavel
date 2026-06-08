use super::Account;
use super::Thread;
use schemars::JsonSchema;
use serde::Deserialize;
use serde::Serialize;
use ts_rs::TS;

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, JsonSchema, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "v2/")]
pub struct DashboardReadParams {
    /// If true, proactively refresh account credentials before returning
    /// account status.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub refresh_token: bool,
    /// Optional number of recent non-archived threads to include. The server
    /// applies its own default and maximum.
    #[ts(optional = nullable)]
    pub thread_limit: Option<u32>,
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, JsonSchema, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "v2/")]
pub struct DashboardReadResponse {
    /// Current account summary, if the user is authenticated. Tokens are never
    /// included in this response.
    pub account: Option<Account>,
    /// Whether the configured model provider requires OpenAI account auth.
    pub requires_openai_auth: bool,
    /// Recent active threads intended for dashboard previews.
    pub recent_threads: Vec<Thread>,
}
