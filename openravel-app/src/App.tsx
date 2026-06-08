import { useMemo, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import {
  createPreviewSession,
  defaultAuthForm,
  describeSession,
  healthLabels,
  signInOperator,
  signOutOperator,
  switchWorkspace,
  workspaces,
} from "./auth";
import type { AuthFormState, AuthSession } from "./auth";
import {
  commands as dashboardCommands,
  events as dashboardEvents,
  metrics,
  mission,
  risks,
  stateItems,
  workers as dashboardWorkers,
} from "./data/dashboard";
import type { Command, EventItem, MetricTone, Worker, WorkerStatus } from "./data/dashboard";

type IconName =
  | "activity"
  | "arrow"
  | "command"
  | "dashboard"
  | "event"
  | "key"
  | "menu"
  | "search"
  | "shield"
  | "state"
  | "worker";

function Icon({ name }: { name: IconName }) {
  const paths: Record<IconName, ReactNode> = {
    activity: (
      <>
        <path d="M4 12h4l2-7 4 14 2-7h4" />
        <path d="M3 4v16h18" />
      </>
    ),
    arrow: <path d="M5 12h14m-5-5 5 5-5 5" />,
    command: (
      <>
        <path d="m5 8 4 4-4 4" />
        <path d="M12 16h7" />
      </>
    ),
    dashboard: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="18" height="7" rx="1.5" />
      </>
    ),
    event: (
      <>
        <path d="M7 3v4" />
        <path d="M17 3v4" />
        <rect x="4" y="5" width="16" height="16" rx="2" />
        <path d="M8 11h8" />
        <path d="M8 15h5" />
      </>
    ),
    key: (
      <>
        <circle cx="8" cy="15" r="4" />
        <path d="m11 12 8-8" />
        <path d="m16 7 2 2" />
        <path d="m14 9 2 2" />
      </>
    ),
    menu: (
      <>
        <path d="M4 7h16" />
        <path d="M4 12h16" />
        <path d="M4 17h16" />
      </>
    ),
    search: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-4-4" />
      </>
    ),
    shield: (
      <>
        <path d="M12 3 20 6v6c0 5-3.4 8-8 9-4.6-1-8-4-8-9V6l8-3Z" />
        <path d="m9 12 2 2 4-5" />
      </>
    ),
    state: (
      <>
        <path d="M4 7h16" />
        <path d="M4 17h16" />
        <circle cx="8" cy="7" r="2" />
        <circle cx="16" cy="17" r="2" />
      </>
    ),
    worker: (
      <>
        <rect x="4" y="6" width="16" height="12" rx="3" />
        <path d="M9 6V4h6v2" />
        <path d="M9 12h.01" />
        <path d="M15 12h.01" />
      </>
    ),
  };

  return (
    <svg aria-hidden="true" className="icon" viewBox="0 0 24 24">
      {paths[name]}
    </svg>
  );
}

function Sidebar() {
  const items: Array<{ label: string; icon: IconName; target: string; active?: boolean }> = [
    { label: "Mission", icon: "dashboard", target: "mission", active: true },
    { label: "Workers", icon: "worker", target: "workers" },
    { label: "State", icon: "state", target: "state" },
    { label: "Commands", icon: "command", target: "commands" },
    { label: "Events", icon: "event", target: "events" },
  ];

  return (
    <aside className="sidebar" aria-label="OpenRavel navigation">
      <div className="brand">
        <div className="brand-mark">OR</div>
        <span>OpenRavel</span>
      </div>
      <nav className="nav-list">
        {items.map((item) => (
          <button
            className={item.active ? "nav-item active" : "nav-item"}
            key={item.label}
            onClick={() => document.getElementById(item.target)?.scrollIntoView({ behavior: "smooth", block: "start" })}
            type="button"
          >
            <Icon name={item.icon} />
            <span>{item.label}</span>
          </button>
        ))}
      </nav>
      <div className="sidebar-status">
        <Icon name="shield" />
        <div>
          <strong>Local control room</strong>
          <span>Workspace policy enabled</span>
        </div>
      </div>
    </aside>
  );
}

function AuthPanel({
  form,
  session,
  onFormChange,
  onSignIn,
  onSignOut,
  onWorkspaceChange,
}: {
  form: AuthFormState;
  session: AuthSession;
  onFormChange: (form: AuthFormState) => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onWorkspaceChange: (workspaceId: string) => void;
}) {
  const isSignedIn = session.mode === "signed-in";

  return (
    <section className="panel auth-panel" aria-labelledby="auth-title">
      <div className="panel-heading compact">
        <div>
          <p className="section-label">Demo access</p>
          <h2 id="auth-title">Session preview</h2>
        </div>
        <span className={`tone-chip ${session.health}`}>{healthLabels[session.health]}</span>
      </div>
      <div className="session-card">
        <span>{isSignedIn ? "Demo operator" : "Preview workspace"}</span>
        <strong>{describeSession(session)}</strong>
      </div>
      <label className="field">
        <span>Email</span>
        <input
          autoComplete="email"
          value={form.email}
          onChange={(event) => onFormChange({ ...form, email: event.target.value })}
        />
      </label>
      <label className="field">
        <span>Workspace</span>
        <select
          value={session.workspace.id}
          onChange={(event) => {
            onFormChange({ ...form, workspaceId: event.target.value });
            onWorkspaceChange(event.target.value);
          }}
        >
          {workspaces.map((workspace) => (
            <option key={workspace.id} value={workspace.id}>
              {workspace.name}
            </option>
          ))}
        </select>
      </label>
      <div className="auth-actions">
        <button className="primary-action" onClick={onSignIn} type="button">
          {isSignedIn ? "Refresh session" : "Continue"}
          <Icon name="arrow" />
        </button>
        {isSignedIn ? (
          <button className="ghost-button" onClick={onSignOut} type="button">
            Sign out
          </button>
        ) : null}
      </div>
    </section>
  );
}

function TopBar({
  searchQuery,
  session,
  onSearchChange,
}: {
  searchQuery: string;
  session: AuthSession;
  onSearchChange: (query: string) => void;
}) {
  return (
    <header className="topbar">
      <div>
        <h1>Mission Control</h1>
        <p>Scan the active OpenRavel mission, workers, state, commands, and recent events.</p>
      </div>
      <div className="topbar-actions">
        <label className="command-search">
          <span className="sr-only">Search workers, commands, and events</span>
          <Icon name="search" />
          <input
            value={searchQuery}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search workers, commands, events"
          />
        </label>
        <span className="workspace-switcher">
          {session.workspace.region}
        </span>
        <div className="avatar" aria-label="Current operator">
          {session.mode === "signed-in" ? session.operator.name.slice(0, 2).toUpperCase() : "PV"}
        </div>
      </div>
    </header>
  );
}

function MissionPanel() {
  return (
    <section className="mission-panel" id="mission" aria-labelledby="mission-title">
      <div>
        <p className="section-label">Current mission</p>
        <h2 id="mission-title">{mission.title}</h2>
        <p>{mission.objective}</p>
      </div>
      <dl className="mission-facts">
        <div>
          <dt>Phase</dt>
          <dd>{mission.phase}</dd>
        </div>
        <div>
          <dt>Conductor</dt>
          <dd>{mission.conductor}</dd>
        </div>
        <div>
          <dt>Branch</dt>
          <dd>{mission.branch}</dd>
        </div>
        <div>
          <dt>Updated</dt>
          <dd>{mission.updated}</dd>
        </div>
      </dl>
    </section>
  );
}

function Metrics() {
  return (
    <section className="metric-grid" aria-label="Dashboard metrics">
      {metrics.map((metric) => (
        <article className={`metric-card ${metric.tone}`} key={metric.label}>
          <span>{metric.label}</span>
          <strong>{metric.value}</strong>
          <small>{metric.trend}</small>
        </article>
      ))}
    </section>
  );
}

function statusTone(status: WorkerStatus): MetricTone {
  const tones: Record<WorkerStatus, MetricTone> = {
    Running: "positive",
    Reviewing: "steady",
    Blocked: "critical",
    Idle: "warning",
  };

  return tones[status];
}

function WorkerRoster({ visibleWorkers }: { visibleWorkers: Worker[] }) {
  const [selectedWorker, setSelectedWorker] = useState(dashboardWorkers[0].name);
  const nextDelegate = visibleWorkers.find((worker) => worker.status === "Idle") ?? visibleWorkers[0] ?? dashboardWorkers[0];

  return (
    <section className="panel worker-panel" id="workers" aria-labelledby="worker-title">
      <div className="panel-heading">
        <div>
          <p className="section-label">Active workers</p>
          <h2 id="worker-title">Worker roster</h2>
        </div>
        <button className="ghost-button" onClick={() => setSelectedWorker(nextDelegate.name)} type="button">
          Delegate
        </button>
      </div>
      <div className="worker-list">
        {visibleWorkers.map((worker) => (
          <button
            className={selectedWorker === worker.name ? "worker-row selected" : "worker-row"}
            key={worker.name}
            aria-pressed={selectedWorker === worker.name}
            onClick={() => setSelectedWorker(worker.name)}
            type="button"
          >
            <div className="worker-main">
              <div>
                <strong>{worker.name}</strong>
                <span>{worker.task}</span>
              </div>
              <span className={`tone-chip ${statusTone(worker.status)}`}>{worker.status}</span>
            </div>
            <div
              className="progress-track"
              aria-label={`${worker.name} progress`}
              aria-valuemax={100}
              aria-valuemin={0}
              aria-valuenow={worker.progress}
              role="progressbar"
            >
              <span style={{ "--progress": `${worker.progress}%` } as CSSProperties} />
            </div>
            <div className="worker-meta">
              <span>{worker.lane}</span>
              <span>{worker.lastEvent}</span>
            </div>
          </button>
        ))}
        {visibleWorkers.length === 0 ? <div className="empty-state">No workers match this search.</div> : null}
      </div>
    </section>
  );
}

function StatePanel() {
  return (
    <section className="panel state-panel" id="state" aria-labelledby="state-title">
      <div className="panel-heading">
        <div>
          <p className="section-label">State</p>
          <h2 id="state-title">Runtime health</h2>
        </div>
      </div>
      <div className="state-grid">
        {stateItems.map((item) => (
          <article className="state-item" key={item.label}>
            <span className={`state-dot ${item.tone}`} />
            <div>
              <span>{item.label}</span>
              <strong>{item.value}</strong>
              <small>{item.detail}</small>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function CommandQueue({ visibleCommands }: { visibleCommands: Command[] }) {
  const queuedCommands = visibleCommands.filter((item) => item.status === "Queued");
  const [selectedCommand, setSelectedCommand] = useState(queuedCommands[0]?.command ?? dashboardCommands[0].command);

  return (
    <section className="panel command-panel" id="commands" aria-labelledby="command-title">
      <div className="panel-heading">
        <div>
          <p className="section-label">Commands</p>
          <h2 id="command-title">Execution queue</h2>
        </div>
        <button
          className="ghost-button"
          onClick={() => setSelectedCommand(queuedCommands[0]?.command ?? visibleCommands[0]?.command ?? dashboardCommands[0].command)}
          type="button"
        >
          Review next
        </button>
      </div>
      <div className="command-list">
        {visibleCommands.map((item) => (
          <article className={selectedCommand === item.command ? "command-row selected" : "command-row"} key={item.command}>
            <code>{item.command}</code>
            <div>
              <span>{item.owner}</span>
              <span className={`tone-chip ${item.status.toLowerCase()}`}>{item.status}</span>
              <span>{item.eta}</span>
            </div>
          </article>
        ))}
        {visibleCommands.length === 0 ? <div className="empty-state dark">No commands match this search.</div> : null}
      </div>
    </section>
  );
}

function EventTimeline({ visibleEvents }: { visibleEvents: EventItem[] }) {
  return (
    <section className="panel activity-panel" id="events" aria-labelledby="activity-title">
      <div className="panel-heading">
        <div>
          <p className="section-label">Events</p>
          <h2 id="activity-title">Recent activity</h2>
        </div>
      </div>
      <ol className="timeline">
        {visibleEvents.map((item) => (
          <li key={`${item.time}-${item.title}`}>
            <time>{item.time}</time>
            <span className={`state-dot ${item.tone}`} />
            <div>
              <strong>{item.title}</strong>
              <span>{item.detail}</span>
            </div>
          </li>
        ))}
        {visibleEvents.length === 0 ? <li className="empty-state">No events match this search.</li> : null}
      </ol>
    </section>
  );
}

function RiskPanel() {
  return (
    <section className="panel risk-panel" aria-labelledby="risk-title">
      <div className="panel-heading compact">
        <div>
          <p className="section-label">Security</p>
          <h2 id="risk-title">Risk scan</h2>
        </div>
        <Icon name="shield" />
      </div>
      <div className="risk-list">
        {risks.map((risk) => (
          <article key={risk.label}>
            <span>{risk.label}</span>
            <strong>{risk.value}</strong>
            <small>{risk.detail}</small>
          </article>
        ))}
      </div>
    </section>
  );
}

export function App() {
  const [authForm, setAuthForm] = useState<AuthFormState>(defaultAuthForm);
  const [searchQuery, setSearchQuery] = useState("");
  const [session, setSession] = useState<AuthSession>(() => createPreviewSession());
  const today = useMemo(
    () =>
      new Intl.DateTimeFormat("en", {
        weekday: "long",
        month: "short",
        day: "numeric",
      }).format(new Date()),
    [],
  );
  const handleSignOut = () => {
    setSession((current) => {
      const preview = signOutOperator(current);
      setAuthForm({ email: "", workspaceId: preview.workspace.id });
      return preview;
    });
  };
  const normalizedSearch = searchQuery.trim().toLowerCase();
  const visibleWorkers = dashboardWorkers.filter((worker) =>
    [worker.name, worker.lane, worker.status, worker.task, worker.lastEvent].some((value) =>
      value.toLowerCase().includes(normalizedSearch),
    ),
  );
  const visibleCommands = dashboardCommands.filter((command) =>
    [command.command, command.owner, command.status, command.eta].some((value) =>
      value.toLowerCase().includes(normalizedSearch),
    ),
  );
  const visibleEvents = dashboardEvents.filter((event) =>
    [event.time, event.title, event.detail, event.tone].some((value) => value.toLowerCase().includes(normalizedSearch)),
  );

  return (
    <div className="app-shell">
      <Sidebar />
      <main className="main-content">
        <TopBar searchQuery={searchQuery} session={session} onSearchChange={setSearchQuery} />
        <div className="date-strip">
          <span>{today}</span>
          <span>Last dashboard refresh {mission.updated}</span>
        </div>
        <div className="dashboard-layout">
          <div className="left-stack">
            <AuthPanel
              form={authForm}
              session={session}
              onFormChange={setAuthForm}
              onSignIn={() => setSession(signInOperator(authForm))}
              onSignOut={handleSignOut}
              onWorkspaceChange={(workspaceId) => setSession((current) => switchWorkspace(current, workspaceId))}
            />
            <RiskPanel />
          </div>
          <div className="dashboard-stack">
            <MissionPanel />
            <Metrics />
            <WorkerRoster visibleWorkers={visibleWorkers} />
          </div>
          <div className="side-stack">
            <StatePanel />
            <CommandQueue visibleCommands={visibleCommands} />
            <EventTimeline visibleEvents={visibleEvents} />
          </div>
        </div>
      </main>
    </div>
  );
}
