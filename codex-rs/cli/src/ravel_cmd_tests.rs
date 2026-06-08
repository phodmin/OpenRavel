use super::*;

use pretty_assertions::assert_eq;
use std::path::Path;
use tempfile::TempDir;

#[test]
fn normalized_roles_canonicalizes_dedupes_and_defaults() {
    assert_eq!(
        vec!["backend", "front-end", "qa"],
        normalized_roles(vec![
            " Backend ".to_string(),
            "front_end".to_string(),
            "BACKEND".to_string(),
            "".to_string(),
            "qa".to_string(),
        ])
        .unwrap()
    );

    assert_eq!(
        vec!["worker"],
        normalized_roles(vec![" ".to_string(), "\t".to_string()]).unwrap()
    );
}

#[test]
fn normalized_roles_rejects_path_and_config_unsafe_values() {
    let error = normalized_roles(vec!["../bad".to_string()]).unwrap_err();
    assert_eq!(
        "role can only contain lowercase letters, numbers, or dash: ../bad",
        error.to_string()
    );

    let error = normalized_roles(vec!["bad\"role".to_string()]).unwrap_err();
    assert_eq!(
        "role can only contain lowercase letters, numbers, or dash: bad\"role",
        error.to_string()
    );
}

#[test]
fn shell_escape_quotes_values_only_when_needed() {
    assert_eq!("simple-value_1", shell_escape("simple-value_1"));
    assert_eq!("''", shell_escape(""));
    assert_eq!("'two words'", shell_escape("two words"));
    assert_eq!("'it'\\''s-ready'", shell_escape("it's-ready"));
}

#[test]
fn role_command_sets_ravel_environment_and_escapes_prompt() {
    let command = role_command(
        Path::new("/tmp/open ravel"),
        Path::new("/repo/root"),
        Path::new("/repo/root/.codex/ravel/runs/run 1"),
        "run 1",
        "session-1",
        "test_worker",
        "Review Bob's task",
    );

    assert_eq!(
        "cd /repo/root && CODEX_RAVEL_ROLE=test_worker CODEX_RAVEL_RUN_ID='run 1' CODEX_RAVEL_RUN_DIR='/repo/root/.codex/ravel/runs/run 1' CODEX_RAVEL_SESSION=session-1 '/tmp/open ravel' 'Review Bob'\\''s task'",
        command
    );
}

#[test]
fn auth_file_source_detection_reports_only_usable_markers() {
    let mut sources = Vec::new();

    add_auth_file_sources(
        r#"{
            "OPENAI_API_KEY": "sk-test",
            "tokens": { "access_token": "access" },
            "agent_identity": "",
            "personal_access_token": "pat-test"
        }"#,
        &mut sources,
    );

    assert_eq!(
        vec![
            "auth.json:OPENAI_API_KEY".to_string(),
            "auth.json:tokens".to_string(),
            "auth.json:personal_access_token".to_string(),
        ],
        sources
    );

    add_auth_file_sources("{not json", &mut sources);
    assert_eq!(
        vec![
            "auth.json:OPENAI_API_KEY".to_string(),
            "auth.json:tokens".to_string(),
            "auth.json:personal_access_token".to_string(),
        ],
        sources
    );
}

#[tokio::test]
async fn generated_run_files_describe_workspace_without_tmux() -> anyhow::Result<()> {
    let temp_dir = TempDir::new()?;
    let cwd = temp_dir.path();
    let run_dir = cwd.join(".codex").join("ravel").join("runs").join("run-1");
    let agents_dir = cwd.join(".codex").join("agents");
    tokio::fs::create_dir_all(&run_dir).await?;
    tokio::fs::create_dir_all(&agents_dir).await?;

    let roles = normalized_roles(vec![
        "Backend".to_string(),
        "test_worker".to_string(),
        "backend".to_string(),
    ])?;
    let workers = write_agent_configs_and_state(cwd, &run_dir, &agents_dir, &roles).await?;
    write_project_config(cwd, &roles).await?;
    let auth = AuthState {
        configured: true,
        status: "configured".to_string(),
        sources: vec!["auth.json:tokens".to_string()],
        auth_file_present: true,
    };
    write_dashboard_script(&run_dir, "openravel-run-1", &auth).await?;
    write_spawn_worker_script(
        cwd,
        &run_dir,
        &agents_dir,
        "openravel-run-1",
        Path::new("/usr/local/bin/codex"),
        Some("Build auth and dashboard"),
    )
    .await?;
    write_run_files(
        cwd,
        &run_dir,
        "run-1",
        "openravel-run-1",
        "tmux",
        auth,
        workers.clone(),
    )
    .await?;

    assert_eq!(vec!["backend", "test-worker"], roles);
    assert_eq!(
        "role\tstatus\twindow\tagent_config\nbackend\tready\tbackend\t.codex/agents/backend.toml\ntest-worker\tready\ttest-worker\t.codex/agents/test-worker.toml\n",
        tokio::fs::read_to_string(run_dir.join("workers.tsv")).await?
    );
    assert_eq!(
        serde_json::to_string_pretty(&workers)?,
        tokio::fs::read_to_string(run_dir.join("workers.json")).await?
    );

    let config = tokio::fs::read_to_string(cwd.join(".codex").join("config.toml")).await?;
    assert!(config.contains("[ravel]\nmode = \"conductor-first\"\nlayout = \"tmux\""));
    assert!(config.contains("[agents.backend]"));
    assert!(config.contains("config_file = \"./agents/test-worker.toml\""));

    let state: serde_json::Value =
        serde_json::from_str(&tokio::fs::read_to_string(run_dir.join("state.json")).await?)?;
    assert_eq!(Some("run-1"), state["run_id"].as_str());
    assert_eq!(Some("openravel-run-1"), state["session"].as_str());
    assert_eq!(
        Some("tmux attach -t openravel-run-1"),
        state["attach_command"].as_str()
    );
    let expected_spawn_worker_command =
        format!("{} <role>", run_dir.join("spawn-worker.sh").display());
    assert_eq!(
        Some(expected_spawn_worker_command.as_str()),
        state["spawn_worker_command"].as_str()
    );
    assert_eq!(2, state["workers"].as_array().expect("workers array").len());

    let dashboard = tokio::fs::read_to_string(run_dir.join("dashboard.sh")).await?;
    assert!(dashboard.contains("OpenRavel Team"));
    assert!(dashboard.contains("tmux attach -t %s"));
    assert!(dashboard.contains("AUTH_STATUS=configured"));
    assert!(dashboard.contains("AUTH_SOURCES=auth.json:tokens"));

    let spawn_worker = tokio::fs::read_to_string(run_dir.join("spawn-worker.sh")).await?;
    assert!(spawn_worker.contains("usage: $0 <role>"));
    assert!(spawn_worker.contains("role can only contain lowercase letters, numbers, or dash"));
    assert!(spawn_worker.contains("Original mission: Build auth and dashboard"));
    assert!(spawn_worker.contains("WORKER_COMMAND="));
    assert!(spawn_worker.contains("tmux new-window -t \"$SESSION\" -n \"$ROLE\""));

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;

        let dashboard_mode = tokio::fs::metadata(run_dir.join("dashboard.sh"))
            .await?
            .permissions()
            .mode()
            & 0o777;
        let spawn_worker_mode = tokio::fs::metadata(run_dir.join("spawn-worker.sh"))
            .await?
            .permissions()
            .mode()
            & 0o777;
        assert_eq!(0o700, dashboard_mode);
        assert_eq!(0o700, spawn_worker_mode);
    }

    Ok(())
}
