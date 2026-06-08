use clap::Args;
use clap::Parser;
use clap::Subcommand;
use codex_arg0::Arg0DispatchPaths;
use serde::Serialize;
use std::collections::BTreeSet;
use std::path::Path;
use std::path::PathBuf;
use std::process::Stdio;
use std::time::SystemTime;
use std::time::UNIX_EPOCH;
use tokio::fs;
use tokio::io::AsyncWriteExt;
use tokio::process::Command;

#[cfg(test)]
#[path = "ravel_cmd_tests.rs"]
mod tests;

#[derive(Debug, Parser)]
pub struct RavelCommand {
    #[command(subcommand)]
    command: Option<RavelSubcommand>,
}

#[derive(Debug, Subcommand)]
enum RavelSubcommand {
    /// Start a visual OpenRavel conductor team in tmux.
    Start(RavelStartArgs),
}

#[derive(Debug, Args, Clone)]
pub struct RavelStartArgs {
    /// Worker roles to launch as visible Codex panes.
    #[arg(
        long,
        value_delimiter = ',',
        default_value = "backend,frontend,tester,reviewer"
    )]
    workers: Vec<String>,

    /// Layout backend. Only tmux is supported in the rapid MVP.
    #[arg(long, default_value = "tmux")]
    layout: String,

    /// tmux session name. Defaults to openravel-<run_id>.
    #[arg(long)]
    session: Option<String>,

    /// Run id. Defaults to the current Unix timestamp.
    #[arg(long)]
    run_id: Option<String>,

    /// Initial conductor prompt.
    #[arg(long)]
    prompt: Option<String>,

    /// Create the session but do not attach to it.
    #[arg(long, default_value_t = false)]
    no_attach: bool,
}

#[derive(Debug, Serialize)]
struct RunState<'a> {
    run_id: &'a str,
    session: &'a str,
    layout: &'a str,
    cwd: &'a Path,
    run_dir: &'a Path,
    auth: AuthState,
    started_at_epoch_seconds: u64,
    attach_command: String,
    spawn_worker_command: String,
    workers: Vec<WorkerState>,
}

#[derive(Debug, Serialize, Clone)]
struct AuthState {
    configured: bool,
    status: String,
    sources: Vec<String>,
    auth_file_present: bool,
}

#[derive(Debug, Serialize, Clone)]
struct WorkerState {
    role: String,
    status: String,
    window: String,
    agent_config: String,
}

pub async fn run_ravel(cmd: RavelCommand, arg0_paths: Arg0DispatchPaths) -> anyhow::Result<()> {
    match cmd.command {
        Some(RavelSubcommand::Start(args)) => start(args, arg0_paths).await,
        None => {
            start(
                RavelStartArgs {
                    workers: vec![
                        "backend".to_string(),
                        "frontend".to_string(),
                        "tester".to_string(),
                        "reviewer".to_string(),
                    ],
                    layout: "tmux".to_string(),
                    session: None,
                    run_id: None,
                    prompt: None,
                    no_attach: false,
                },
                arg0_paths,
            )
            .await
        }
    }
}

async fn start(args: RavelStartArgs, arg0_paths: Arg0DispatchPaths) -> anyhow::Result<()> {
    if args.layout != "tmux" {
        anyhow::bail!("Only `--layout tmux` is supported by `codex ravel start` right now.");
    }

    ensure_tmux_available().await?;

    let cwd = std::env::current_dir()?;
    let run_id = args.run_id.unwrap_or_else(default_run_id);
    let session = args
        .session
        .unwrap_or_else(|| format!("openravel-{run_id}"));
    let run_dir = cwd.join(".codex").join("ravel").join("runs").join(&run_id);
    let agents_dir = cwd.join(".codex").join("agents");
    fs::create_dir_all(&run_dir).await?;
    fs::create_dir_all(&agents_dir).await?;
    set_owner_only_dir(&run_dir).await?;
    set_owner_only_dir(&agents_dir).await?;

    let codex_exe = arg0_paths
        .codex_self_exe
        .or_else(|| std::env::current_exe().ok())
        .unwrap_or_else(|| PathBuf::from("codex"));
    let roles = normalized_roles(args.workers)?;
    let auth = detect_auth_state().await;
    let mission_prompt = args.prompt.as_deref();
    let workers = write_agent_configs_and_state(&cwd, &run_dir, &agents_dir, &roles).await?;
    write_project_config(&cwd, &roles).await?;
    write_dashboard_script(&run_dir, &session, &auth).await?;
    write_spawn_worker_script(
        &cwd,
        &run_dir,
        &agents_dir,
        &session,
        &codex_exe,
        mission_prompt,
    )
    .await?;
    write_run_files(
        &cwd,
        &run_dir,
        &run_id,
        &session,
        &args.layout,
        auth,
        workers.clone(),
    )
    .await?;

    tmux_new_session(
        &session,
        &cwd,
        &role_command(
            &codex_exe,
            &cwd,
            &run_dir,
            &run_id,
            &session,
            "conductor",
            &conductor_prompt(&roles, mission_prompt),
        ),
    )
    .await?;

    for role in &roles {
        tmux_new_window(
            &session,
            role,
            &cwd,
            &role_command(
                &codex_exe,
                &cwd,
                &run_dir,
                &run_id,
                &session,
                role,
                &worker_prompt(role, mission_prompt),
            ),
        )
        .await?;
    }

    tmux_new_window(
        &session,
        "dashboard",
        &cwd,
        &format!(
            "bash {}",
            shell_escape(&run_dir.join("dashboard.sh").display().to_string())
        ),
    )
    .await?;

    append_event(
        &run_dir,
        "system",
        &format!("OpenRavel session `{session}` started"),
    )
    .await?;
    println!("OpenRavel ready.");
    println!("Run: {}", run_dir.display());
    println!("Attach: tmux attach -t {session}");
    println!(
        "Spawn worker: {} <role>",
        run_dir.join("spawn-worker.sh").display()
    );

    if !args.no_attach {
        Command::new("tmux")
            .args(["attach", "-t", &session])
            .stdin(Stdio::inherit())
            .stdout(Stdio::inherit())
            .stderr(Stdio::inherit())
            .status()
            .await?;
    }

    Ok(())
}

fn normalized_roles(workers: Vec<String>) -> anyhow::Result<Vec<String>> {
    let mut seen = BTreeSet::new();
    let mut roles = Vec::new();
    for worker in workers {
        let Some(role) = normalize_role(&worker)? else {
            continue;
        };
        if seen.insert(role.clone()) {
            roles.push(role);
        }
    }
    if roles.is_empty() {
        roles.push("worker".to_string());
    }
    Ok(roles)
}

fn normalize_role(worker: &str) -> anyhow::Result<Option<String>> {
    let role = worker.trim().to_ascii_lowercase().replace('_', "-");
    if role.is_empty() {
        return Ok(None);
    }
    if role
        .bytes()
        .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
    {
        return Ok(Some(role));
    }
    anyhow::bail!("role can only contain lowercase letters, numbers, or dash: {role}");
}

async fn write_agent_configs_and_state(
    cwd: &Path,
    run_dir: &Path,
    agents_dir: &Path,
    roles: &[String],
) -> anyhow::Result<Vec<WorkerState>> {
    let mut workers = Vec::new();
    for role in roles {
        let config_path = agents_dir.join(format!("{role}.toml"));
        if !fs::try_exists(&config_path).await? {
            fs::write(&config_path, agent_config(role)).await?;
        }
        workers.push(WorkerState {
            role: role.clone(),
            status: "ready".to_string(),
            window: role.clone(),
            agent_config: path_display_relative(cwd, &config_path),
        });
    }

    let mut table = String::from("role\tstatus\twindow\tagent_config\n");
    for worker in &workers {
        table.push_str(&format!(
            "{}\t{}\t{}\t{}\n",
            worker.role, worker.status, worker.window, worker.agent_config
        ));
    }
    fs::write(run_dir.join("workers.tsv"), table).await?;
    fs::write(
        run_dir.join("workers.json"),
        serde_json::to_vec_pretty(&workers)?,
    )
    .await?;
    Ok(workers)
}

async fn write_project_config(cwd: &Path, roles: &[String]) -> anyhow::Result<()> {
    let config_path = cwd.join(".codex").join("config.toml");
    let mut config = if fs::try_exists(&config_path).await? {
        fs::read_to_string(&config_path).await?
    } else {
        String::new()
    };
    if !config.contains("[ravel]") {
        config.push_str(
            "\n[ravel]\nmode = \"conductor-first\"\nlayout = \"tmux\"\nworkspace_mode = \"worktree\"\n",
        );
    }
    for role in roles {
        let header = format!("[agents.{role}]");
        if !config.contains(&header) {
            config.push_str(&format!(
                "\n{header}\ndescription = \"OpenRavel {role} worker\"\nconfig_file = \"./agents/{role}.toml\"\n"
            ));
        }
    }
    fs::create_dir_all(cwd.join(".codex")).await?;
    fs::write(config_path, config).await?;
    Ok(())
}

async fn write_run_files(
    cwd: &Path,
    run_dir: &Path,
    run_id: &str,
    session: &str,
    layout: &str,
    auth: AuthState,
    workers: Vec<WorkerState>,
) -> anyhow::Result<()> {
    let state = RunState {
        run_id,
        session,
        layout,
        cwd,
        run_dir,
        auth,
        started_at_epoch_seconds: now_epoch_seconds(),
        attach_command: format!("tmux attach -t {session}"),
        spawn_worker_command: format!("{} <role>", run_dir.join("spawn-worker.sh").display()),
        workers,
    };
    fs::write(
        run_dir.join("state.json"),
        serde_json::to_vec_pretty(&state)?,
    )
    .await?;
    fs::write(
        run_dir.join("tasks.json"),
        b"{\n  \"tasks\": [],\n  \"note\": \"Use this file as the quick shared task ledger for the OpenRavel run.\"\n}\n",
    )
    .await?;
    fs::write(run_dir.join("events.jsonl"), b"").await?;
    fs::write(run_dir.join("events.log"), b"").await?;
    Ok(())
}

async fn write_dashboard_script(
    run_dir: &Path,
    session: &str,
    auth: &AuthState,
) -> anyhow::Result<()> {
    let auth_sources = if auth.sources.is_empty() {
        "none".to_string()
    } else {
        auth.sources.join(", ")
    };
    let script = format!(
        r#"#!/usr/bin/env bash
set -u
RUN_DIR={}
SESSION={}
AUTH_STATUS={}
AUTH_SOURCES={}
while true; do
  clear
  printf '\033[1;36m'
  printf '╔════════════════════════════════════════════════════════════════════╗\n'
  printf '║               OpenRavel Team - talk in conductor only             ║\n'
  printf '╚════════════════════════════════════════════════════════════════════╝\n'
  printf '\033[0m'
  printf 'session: %s\nrun:     %s\n\n' "$SESSION" "$RUN_DIR"
  printf 'auth:    %s (%s)\n\n' "$AUTH_STATUS" "$AUTH_SOURCES"
  printf '\033[1m%-18s %-12s %-18s %s\033[0m\n' ROLE STATUS WINDOW CONFIG
  tail -n +2 "$RUN_DIR/workers.tsv" 2>/dev/null | while IFS=$'\t' read -r role status window config; do
    printf '  \033[32m%-16s\033[0m %-12s %-18s %s\n' "$role" "$status" "$window" "$config"
  done
  printf '\n\033[1mLive commands\033[0m\n'
  printf '  attach:       tmux attach -t %s\n' "$SESSION"
  printf '  spawn worker: %s/spawn-worker.sh <role>\n' "$RUN_DIR"
  printf '  logs:         tail -f %s/events.log\n' "$RUN_DIR"
  printf '\n\033[1mRecent events\033[0m\n'
  tail -n 12 "$RUN_DIR/events.log" 2>/dev/null || true
  sleep 2
done
"#,
        shell_escape(&run_dir.display().to_string()),
        shell_escape(session),
        shell_escape(&auth.status),
        shell_escape(&auth_sources),
    );
    write_executable(run_dir.join("dashboard.sh"), script).await
}

async fn write_spawn_worker_script(
    cwd: &Path,
    run_dir: &Path,
    agents_dir: &Path,
    session: &str,
    codex_exe: &Path,
    mission_prompt: Option<&str>,
) -> anyhow::Result<()> {
    let dynamic_worker_prompt_suffix = worker_prompt_suffix(mission_prompt);
    let script = format!(
        r#"#!/usr/bin/env bash
set -euo pipefail
ROLE="${{1:-}}"
if [ -z "$ROLE" ]; then
  echo "usage: $0 <role>" >&2
  exit 2
fi
ROLE="$(echo "$ROLE" | tr '[:upper:]' '[:lower:]' | tr '_' '-')"
CWD={}
RUN_DIR={}
AGENTS_DIR={}
SESSION={}
CODEX={}
q() {{
  printf '%q' "$1"
}}
case "$ROLE" in
  ""|*[!a-z0-9-]*)
    echo "role can only contain lowercase letters, numbers, or dash" >&2
    exit 1
    ;;
esac
mkdir -p "$AGENTS_DIR"
if [ ! -f "$AGENTS_DIR/$ROLE.toml" ]; then
  cat > "$AGENTS_DIR/$ROLE.toml" <<EOF
name = "$ROLE"
description = "OpenRavel dynamic $ROLE worker"
developer_instructions = "You are the OpenRavel $ROLE worker. Stay scoped to your role, coordinate through the conductor, and keep status concise."
EOF
fi
if ! awk -F '\t' -v role="$ROLE" 'NR > 1 && $1 == role {{ found=1 }} END {{ exit found ? 0 : 1 }}' "$RUN_DIR/workers.tsv"; then
  printf '%s\t%s\t%s\t%s\n' "$ROLE" "ready" "$ROLE" ".codex/agents/$ROLE.toml" >> "$RUN_DIR/workers.tsv"
fi
printf '%s [%s] spawned dynamic worker %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "system" "$ROLE" >> "$RUN_DIR/events.log"
printf '{{"ts":%s,"role":"system","event":"spawned dynamic worker %s"}}\n' "$(date +%s)" "$ROLE" >> "$RUN_DIR/events.jsonl"
WORKER_PROMPT_SUFFIX={}
WORKER_PROMPT="You are the OpenRavel $ROLE worker.$WORKER_PROMPT_SUFFIX"
WORKER_COMMAND="CODEX_RAVEL_ROLE=$(q "$ROLE") CODEX_RAVEL_RUN_DIR=$(q "$RUN_DIR") CODEX_RAVEL_SESSION=$(q "$SESSION") $(q "$CODEX") $(printf %q "$WORKER_PROMPT")"
tmux new-window -t "$SESSION" -n "$ROLE" -c "$CWD" "$WORKER_COMMAND"
"#,
        shell_escape(&cwd.display().to_string()),
        shell_escape(&run_dir.display().to_string()),
        shell_escape(&agents_dir.display().to_string()),
        shell_escape(session),
        shell_escape(&codex_exe.display().to_string()),
        shell_escape(&dynamic_worker_prompt_suffix),
    );
    write_executable(run_dir.join("spawn-worker.sh"), script).await
}

async fn write_executable(path: PathBuf, contents: String) -> anyhow::Result<()> {
    let mut file = fs::File::create(&path).await?;
    file.write_all(contents.as_bytes()).await?;
    file.flush().await?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mut permissions = file.metadata().await?.permissions();
        permissions.set_mode(0o700);
        fs::set_permissions(path, permissions).await?;
    }
    Ok(())
}

#[cfg(unix)]
async fn set_owner_only_dir(path: &Path) -> anyhow::Result<()> {
    use std::os::unix::fs::PermissionsExt;

    let mut permissions = fs::metadata(path).await?.permissions();
    permissions.set_mode(0o700);
    fs::set_permissions(path, permissions).await?;
    Ok(())
}

#[cfg(not(unix))]
async fn set_owner_only_dir(_path: &Path) -> anyhow::Result<()> {
    Ok(())
}

fn agent_config(role: &str) -> String {
    format!(
        r#"name = "{role}"
description = "OpenRavel {role} worker"
developer_instructions = """
You are the OpenRavel {role} worker.
Stay tightly scoped to the {role} lane.
Coordinate through the conductor pane and keep status updates short.
When you make meaningful progress, append a one-line status to CODEX_RAVEL_RUN_DIR/events.log if that environment variable is set.
"""
"#
    )
}

fn conductor_prompt(roles: &[String], prompt: Option<&str>) -> String {
    let role_list = roles.join(", ");
    let prompt = prompt.unwrap_or(
        "Ask the user for the mission, then delegate work across the visible worker panes.",
    );
    format!(
        "You are the OpenRavel conductor. Visible worker panes are: {role_list}. {prompt}\n\nUse the tmux dashboard to track the team. To dynamically add a worker, run `.codex/ravel/runs/$CODEX_RAVEL_RUN_ID/spawn-worker.sh <role>` from this repo. Keep the team coordinated and ask workers for implementation, testing, and review slices."
    )
}

fn worker_prompt(role: &str, mission_prompt: Option<&str>) -> String {
    format!(
        "You are the OpenRavel {role} worker.{}",
        worker_prompt_suffix(mission_prompt)
    )
}

fn worker_prompt_suffix(mission_prompt: Option<&str>) -> String {
    let mission = mission_prompt
        .map(|prompt| format!(" Original mission: {prompt}"))
        .unwrap_or_default();
    format!(
        "{mission} Start immediately on the slice implied by your role when the mission is actionable; otherwise wait for the conductor or user to give you a focused task. Stay in your lane, execute quickly, and keep concise status in the pane. Important status can be appended to $CODEX_RAVEL_RUN_DIR/events.log."
    )
}

fn role_command(
    codex_exe: &Path,
    cwd: &Path,
    run_dir: &Path,
    run_id: &str,
    session: &str,
    role: &str,
    prompt: &str,
) -> String {
    format!(
        "cd {} && CODEX_RAVEL_ROLE={} CODEX_RAVEL_RUN_ID={} CODEX_RAVEL_RUN_DIR={} CODEX_RAVEL_SESSION={} {} {}",
        shell_escape(&cwd.display().to_string()),
        shell_escape(role),
        shell_escape(run_id),
        shell_escape(&run_dir.display().to_string()),
        shell_escape(session),
        shell_escape(&codex_exe.display().to_string()),
        shell_escape(prompt),
    )
}

async fn ensure_tmux_available() -> anyhow::Result<()> {
    let status = Command::new("tmux")
        .arg("-V")
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .await;
    match status {
        Ok(status) if status.success() => Ok(()),
        _ => anyhow::bail!(
            "`tmux` is required for `codex ravel start --layout tmux`. Install tmux and rerun the command."
        ),
    }
}

async fn tmux_new_session(session: &str, cwd: &Path, command: &str) -> anyhow::Result<()> {
    let status = Command::new("tmux")
        .args(["new-session", "-d", "-s", session, "-n", "conductor", "-c"])
        .arg(cwd)
        .arg(command)
        .status()
        .await?;
    if !status.success() {
        anyhow::bail!("failed to create tmux session `{session}`");
    }
    Ok(())
}

async fn tmux_new_window(
    session: &str,
    name: &str,
    cwd: &Path,
    command: &str,
) -> anyhow::Result<()> {
    let status = Command::new("tmux")
        .args(["new-window", "-t", session, "-n", name, "-c"])
        .arg(cwd)
        .arg(command)
        .status()
        .await?;
    if !status.success() {
        anyhow::bail!("failed to create tmux window `{name}` in session `{session}`");
    }
    Ok(())
}

async fn append_event(run_dir: &Path, role: &str, event: &str) -> anyhow::Result<()> {
    let ts = now_epoch_seconds();
    let mut jsonl = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(run_dir.join("events.jsonl"))
        .await?;
    jsonl
        .write_all(format!(r#"{{"ts":{ts},"role":"{role}","event":"{event}"}}"#).as_bytes())
        .await?;
    jsonl.write_all(b"\n").await?;

    let mut log = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(run_dir.join("events.log"))
        .await?;
    log.write_all(format!("{ts} [{role}] {event}\n").as_bytes())
        .await?;
    Ok(())
}

fn default_run_id() -> String {
    now_epoch_seconds().to_string()
}

fn now_epoch_seconds() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

async fn detect_auth_state() -> AuthState {
    let mut sources = Vec::new();
    if env_var_present("CODEX_API_KEY") {
        sources.push("CODEX_API_KEY".to_string());
    }
    if env_var_present("OPENAI_API_KEY") {
        sources.push("OPENAI_API_KEY".to_string());
    }

    let auth_file = codex_home().map(|codex_home| codex_home.join("auth.json"));
    let mut auth_file_present = false;
    if let Some(auth_file) = auth_file
        && let Ok(contents) = fs::read_to_string(&auth_file).await
    {
        auth_file_present = true;
        add_auth_file_sources(&contents, &mut sources);
    }

    let configured = !sources.is_empty();
    let status = if configured {
        "configured".to_string()
    } else if auth_file_present {
        "auth file present, no usable auth marker found".to_string()
    } else {
        "not configured".to_string()
    };

    AuthState {
        configured,
        status,
        sources,
        auth_file_present,
    }
}

fn add_auth_file_sources(contents: &str, sources: &mut Vec<String>) {
    let Ok(value) = serde_json::from_str::<serde_json::Value>(contents) else {
        return;
    };
    if non_empty_json_string(&value, "OPENAI_API_KEY") {
        sources.push("auth.json:OPENAI_API_KEY".to_string());
    }
    if value.get("tokens").is_some_and(|tokens| !tokens.is_null()) {
        sources.push("auth.json:tokens".to_string());
    }
    if non_empty_json_string(&value, "agent_identity") {
        sources.push("auth.json:agent_identity".to_string());
    }
    if non_empty_json_string(&value, "personal_access_token") {
        sources.push("auth.json:personal_access_token".to_string());
    }
}

fn non_empty_json_string(value: &serde_json::Value, key: &str) -> bool {
    value
        .get(key)
        .and_then(serde_json::Value::as_str)
        .is_some_and(|value| !value.is_empty())
}

fn env_var_present(name: &str) -> bool {
    std::env::var_os(name).is_some_and(|value| !value.as_os_str().is_empty())
}

fn codex_home() -> Option<PathBuf> {
    std::env::var_os("CODEX_HOME")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".codex")))
}

fn path_display_relative(cwd: &Path, path: &Path) -> String {
    path.strip_prefix(cwd).unwrap_or(path).display().to_string()
}

fn shell_escape(value: &str) -> String {
    if value.is_empty() {
        return "''".to_string();
    }
    if value.bytes().all(|b| {
        b.is_ascii_alphanumeric() || matches!(b, b'/' | b'.' | b'_' | b'-' | b':' | b'=' | b',')
    }) {
        return value.to_string();
    }
    format!("'{}'", value.replace('\'', r#"'\''"#))
}
