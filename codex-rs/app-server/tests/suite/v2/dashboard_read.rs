use anyhow::Result;
use app_test_support::ChatGptAuthFixture;
use app_test_support::ChatGptIdTokenClaims;
use app_test_support::TestAppServer;
use app_test_support::create_fake_rollout;
use app_test_support::encode_id_token;
use app_test_support::rollout_path;
use app_test_support::to_response;
use app_test_support::write_chatgpt_auth;
use codex_app_server_protocol::Account;
use codex_app_server_protocol::DashboardReadParams;
use codex_app_server_protocol::DashboardReadResponse;
use codex_app_server_protocol::JSONRPCResponse;
use codex_app_server_protocol::LoginAccountResponse;
use codex_app_server_protocol::RequestId;
use codex_config::types::AuthCredentialsStoreMode;
use codex_core::ARCHIVED_SESSIONS_SUBDIR;
use codex_protocol::account::PlanType as AccountPlanType;
use pretty_assertions::assert_eq;
use std::fs;
use std::path::Path;
use tempfile::TempDir;
use tokio::time::timeout;

const DEFAULT_READ_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(10);

async fn init_mcp(codex_home: &Path) -> Result<TestAppServer> {
    let mut mcp = TestAppServer::new_with_env(codex_home, &[("OPENAI_API_KEY", None)]).await?;
    timeout(DEFAULT_READ_TIMEOUT, mcp.initialize()).await??;
    Ok(mcp)
}

async fn read_dashboard(
    mcp: &mut TestAppServer,
    refresh_token: bool,
    thread_limit: Option<u32>,
) -> Result<DashboardReadResponse> {
    let request_id = mcp
        .send_dashboard_read_request(DashboardReadParams {
            refresh_token,
            thread_limit,
        })
        .await?;
    let resp: JSONRPCResponse = timeout(
        DEFAULT_READ_TIMEOUT,
        mcp.read_stream_until_response_message(RequestId::Integer(request_id)),
    )
    .await??;
    to_response::<DashboardReadResponse>(resp)
}

fn create_config_toml(codex_home: &Path, requires_openai_auth: bool) -> std::io::Result<()> {
    let requires_line = if requires_openai_auth {
        "requires_openai_auth = true\n"
    } else {
        ""
    };
    std::fs::write(
        codex_home.join("config.toml"),
        format!(
            r#"
model = "mock-model"
approval_policy = "never"
model_provider = "mock_provider"

[model_providers.mock_provider]
name = "Mock provider for test"
base_url = "http://127.0.0.1:0/v1"
wire_api = "responses"
request_max_retries = 0
stream_max_retries = 0
{requires_line}
"#
        ),
    )
}

fn create_rollout_for_day(codex_home: &Path, day: u32, preview: &str) -> Result<String> {
    create_fake_rollout(
        codex_home,
        &format!("2025-04-{day:02}T10-00-00"),
        &format!("2025-04-{day:02}T10:00:00Z"),
        preview,
        Some("mock_provider"),
        /*git_info*/ None,
    )
}

#[tokio::test]
async fn dashboard_read_returns_account_and_recent_active_threads() -> Result<()> {
    let codex_home = TempDir::new()?;
    create_config_toml(codex_home.path(), /*requires_openai_auth*/ true)?;
    write_chatgpt_auth(
        codex_home.path(),
        ChatGptAuthFixture::new("access-chatgpt")
            .email("user@example.com")
            .plan_type("pro"),
        AuthCredentialsStoreMode::File,
    )?;

    let older_id = create_rollout_for_day(codex_home.path(), /*day*/ 1, "older active")?;
    let middle_id = create_rollout_for_day(codex_home.path(), /*day*/ 2, "middle active")?;
    let newer_id = create_rollout_for_day(codex_home.path(), /*day*/ 3, "newer active")?;
    let archived_id = create_rollout_for_day(codex_home.path(), /*day*/ 4, "archived")?;

    let archived_dir = codex_home.path().join(ARCHIVED_SESSIONS_SUBDIR);
    fs::create_dir_all(&archived_dir)?;
    let archived_source = rollout_path(codex_home.path(), "2025-04-04T10-00-00", &archived_id);
    let archived_dest = archived_dir.join(
        archived_source
            .file_name()
            .expect("archived rollout should have a file name"),
    );
    fs::rename(&archived_source, &archived_dest)?;

    let mut mcp = init_mcp(codex_home.path()).await?;
    let response = read_dashboard(
        &mut mcp,
        /*refresh_token*/ false,
        /*thread_limit*/ Some(2),
    )
    .await?;

    assert_eq!(
        response.account,
        Some(Account::Chatgpt {
            email: "user@example.com".to_string(),
            plan_type: AccountPlanType::Pro,
        })
    );
    assert!(response.requires_openai_auth);
    let recent_ids: Vec<_> = response
        .recent_threads
        .iter()
        .map(|thread| thread.id.as_str())
        .collect();
    assert_eq!(recent_ids, vec![newer_id.as_str(), middle_id.as_str()]);
    assert!(!recent_ids.contains(&older_id.as_str()));
    assert!(!recent_ids.contains(&archived_id.as_str()));

    Ok(())
}

#[tokio::test]
async fn dashboard_read_applies_default_and_clamped_thread_limits() -> Result<()> {
    let codex_home = TempDir::new()?;
    create_config_toml(codex_home.path(), /*requires_openai_auth*/ false)?;

    let mut ids = Vec::new();
    for day in 1..=25 {
        ids.push(create_rollout_for_day(
            codex_home.path(),
            day,
            &format!("thread {day}"),
        )?);
    }

    let mut mcp = init_mcp(codex_home.path()).await?;

    let default_response = read_dashboard(
        &mut mcp, /*refresh_token*/ false, /*thread_limit*/ None,
    )
    .await?;
    let default_ids: Vec<_> = default_response
        .recent_threads
        .iter()
        .map(|thread| thread.id.as_str())
        .collect();
    assert_eq!(
        default_ids,
        ids[20..25]
            .iter()
            .rev()
            .map(String::as_str)
            .collect::<Vec<_>>()
    );

    let max_response = read_dashboard(
        &mut mcp,
        /*refresh_token*/ false,
        /*thread_limit*/ Some(100),
    )
    .await?;
    assert_eq!(max_response.recent_threads.len(), 20);
    assert_eq!(max_response.recent_threads[0].id, ids[24]);
    assert_eq!(max_response.recent_threads[19].id, ids[5]);

    let min_response = read_dashboard(
        &mut mcp,
        /*refresh_token*/ false,
        /*thread_limit*/ Some(0),
    )
    .await?;
    assert_eq!(min_response.recent_threads.len(), 1);
    assert_eq!(min_response.recent_threads[0].id, ids[24]);

    Ok(())
}

#[tokio::test]
async fn dashboard_read_returns_unauthenticated_account_state() -> Result<()> {
    for requires_openai_auth in [false, true] {
        let codex_home = TempDir::new()?;
        create_config_toml(codex_home.path(), requires_openai_auth)?;

        let mut mcp = init_mcp(codex_home.path()).await?;
        let response = read_dashboard(&mut mcp, /*thread_limit*/ Some(1)).await?;

        assert_eq!(
            response,
            DashboardReadResponse {
                account: None,
                requires_openai_auth,
                recent_threads: Vec::new(),
            }
        );
    }

    Ok(())
}

#[tokio::test]
async fn dashboard_read_refresh_token_is_noop_for_external_chatgpt_auth() -> Result<()> {
    let codex_home = TempDir::new()?;
    create_config_toml(codex_home.path(), /*requires_openai_auth*/ true)?;

    let access_token = encode_id_token(
        &ChatGptIdTokenClaims::new()
            .email("embedded@example.com")
            .plan_type("pro")
            .chatgpt_account_id("123e4567-e89b-42d3-a456-426614174010"),
    )?;

    let mut mcp = init_mcp(codex_home.path()).await?;
    let login_id = mcp
        .send_chatgpt_auth_tokens_login_request(
            access_token,
            "123e4567-e89b-42d3-a456-426614174010".to_string(),
            Some("pro".to_string()),
        )
        .await?;
    let login_resp: JSONRPCResponse = timeout(
        DEFAULT_READ_TIMEOUT,
        mcp.read_stream_until_response_message(RequestId::Integer(login_id)),
    )
    .await??;
    let login: LoginAccountResponse = to_response(login_resp)?;
    assert_eq!(login, LoginAccountResponse::ChatgptAuthTokens {});
    let _account_updated = timeout(
        DEFAULT_READ_TIMEOUT,
        mcp.read_stream_until_notification_message("account/updated"),
    )
    .await??;

    let response = read_dashboard(
        &mut mcp, /*refresh_token*/ true, /*thread_limit*/ None,
    )
    .await?;

    assert_eq!(
        response,
        DashboardReadResponse {
            account: Some(Account::Chatgpt {
                email: "embedded@example.com".to_string(),
                plan_type: AccountPlanType::Pro,
            }),
            requires_openai_auth: true,
            recent_threads: Vec::new(),
        }
    );
    let refresh_request = timeout(
        std::time::Duration::from_millis(250),
        mcp.read_stream_until_request_message(),
    )
    .await;
    assert!(
        refresh_request.is_err(),
        "external dashboard/read refresh must not emit account/chatgptAuthTokens/refresh"
    );

    Ok(())
}
