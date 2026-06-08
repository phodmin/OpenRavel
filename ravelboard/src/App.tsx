import { FormEvent, useMemo, useState } from "react";
import { clearSession, createSession, loadSession, saveSession, type Session } from "./auth";
import {
  initialEvents,
  initialTasks,
  initialWorkers,
  type Event,
  type Task,
  type Worker,
} from "./dashboardData";

const attachCommand = "tmux attach -t openravel-1780948608";

function Icon({ name }: { name: string }) {
  const icons: Record<string, string> = {
    grid: "M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z",
    flag: "M5 20V4h11l1 4h-9v6h10l-1-4",
    list: "M8 6h12 M8 12h12 M8 18h12 M4 6h.01 M4 12h.01 M4 18h.01",
    users: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M22 21v-2a4 4 0 0 0-3-3.87 M16 3.13a4 4 0 0 1 0 7.75",
    terminal: "M4 17l6-5-6-5 M12 19h8",
    file: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6",
    plus: "M12 5v14 M5 12h14",
    check: "M20 6L9 17l-5-5",
    copy: "M9 9h11v11H9z M4 4h11v11",
    lock: "M7 11V8a5 5 0 0 1 10 0v3 M6 11h12v10H6z",
    exit: "M10 17l5-5-5-5 M15 12H3 M21 3v18",
    eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6",
  };

  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={icons[name]} />
    </svg>
  );
}

export function App() {
  const [session, setSession] = useState<Session | null>(() => loadSession());

  function handleSignIn(nextSession: Session) {
    saveSession(nextSession);
    setSession(nextSession);
  }

  function handleSignOut() {
    clearSession();
    setSession(null);
  }

  return (
    <div className="app">
      <AuthPanel session={session} onSignIn={handleSignIn} onSignOut={handleSignOut} />
      {session ? <Dashboard session={session} /> : <SignedOutState />}
    </div>
  );
}

function AuthPanel({
  session,
  onSignIn,
  onSignOut,
}: {
  session: Session | null;
  onSignIn: (session: Session) => void;
  onSignOut: () => void;
}) {
  const [name, setName] = useState(session?.name ?? "Alex Conductor");
  const [workspaceKey, setWorkspaceKey] = useState("");
  const [remember, setRemember] = useState(session?.remember ?? true);
  const [loadedLastSession, setLoadedLastSession] = useState(false);
  const [authError, setAuthError] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspaceKey.trim()) {
      setAuthError("Enter the workspace key for this local run.");
      return;
    }

    setAuthError("");
    onSignIn(createSession(name.trim() || "OpenRavel Operator", remember));
  }

  function loadLastSessionFromDisk() {
    const stored = loadSession();
    if (stored) {
      setName(stored.name);
      setWorkspaceKey("");
      setRemember(stored.remember);
      setAuthError("");
      onSignIn(stored);
    }
    setLoadedLastSession(true);
  }

  return (
    <aside className="sidebar" aria-label="OpenRavel session">
      <header className="brand">
        <div className="brandMark" aria-hidden="true">
          OR
        </div>
        <div>
          <h1>OpenRavel</h1>
          <p>local multi-agent orchestration</p>
        </div>
      </header>

      <form className="authForm" onSubmit={submit}>
        <div className="sectionTitle">
          <span>Local Session Sign-In</span>
          <Icon name="lock" />
        </div>
        <label>
          Name
          <input value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <label>
          Workspace Key
          <span className="inputWithIcon">
            <input
              type="password"
              value={workspaceKey}
              onChange={(event) => {
                setWorkspaceKey(event.target.value);
                setAuthError("");
              }}
              placeholder="local-dev-key"
            />
            <Icon name="eye" />
          </span>
        </label>
        {authError ? <p className="formNote">{authError}</p> : null}
        <label className="checkboxRow">
          <input
            type="checkbox"
            checked={remember}
            onChange={(event) => setRemember(event.target.checked)}
          />
          Remember me on this machine
        </label>
        <button className="primaryButton" type="submit">
          Sign In
          <Icon name="exit" />
        </button>
        <div className="divider">
          <span />
          or
          <span />
        </div>
        <button className="secondaryButton" type="button" onClick={loadLastSessionFromDisk}>
          Load Last Session
        </button>
        {loadedLastSession && !session ? (
          <p className="formNote">No saved session was found.</p>
        ) : null}
      </form>

      <nav className="nav" aria-label="Dashboard navigation">
        {[
          ["grid", "Dashboard"],
          ["flag", "Missions"],
          ["list", "Tasks"],
          ["users", "Workers"],
          ["terminal", "Events"],
        ].map(([icon, label], index) => (
          <a className={index === 0 ? "active" : ""} href={`#${label.toLowerCase()}`} key={label}>
            <Icon name={icon} />
            {label}
          </a>
        ))}
      </nav>

      <section className="health">
        <div className="sectionTitle">Session Health</div>
        {[
          ["OpenRavel Core", "v0.4.2"],
          ["Orchestrator", "local"],
          ["LLM Provider", "ollama"],
          ["Filesystem", "read/write"],
        ].map(([label, value]) => (
          <div className="healthRow" key={label}>
            <span>{label}</span>
            <code>{value}</code>
            <span className="dot" />
          </div>
        ))}
      </section>

      {session ? (
        <footer className="profile">
          <div className="avatar">{initials(session.name)}</div>
          <div>
            <strong>{session.name}</strong>
            <span>Conductor</span>
          </div>
          <button aria-label="Sign out" className="iconButton" onClick={onSignOut} type="button">
            <Icon name="exit" />
          </button>
        </footer>
      ) : null}
    </aside>
  );
}

function SignedOutState() {
  return (
    <main className="signedOut">
      <section>
        <h2>Sign in to open the OpenRavel dashboard.</h2>
        <p>
          The local session unlocks worker lanes, task state, recent events, and run commands for
          the active workspace.
        </p>
      </section>
    </main>
  );
}

function Dashboard({ session }: { session: Session }) {
  const [workers, setWorkers] = useState(initialWorkers);
  const [tasks, setTasks] = useState(initialTasks);
  const [events, setEvents] = useState(initialEvents);
  const [selectedWorker, setSelectedWorker] = useState("security");
  const [selectedTask, setSelectedTask] = useState("#11");
  const [copied, setCopied] = useState(false);
  const [missionOpen, setMissionOpen] = useState(false);

  const completedTasks = useMemo(
    () => tasks.filter((task) => task.status === "done").length,
    [tasks],
  );
  const onlineWorkers = workers.filter((worker) => worker.status !== "blocked").length;

  function addEvent(actor: string, text: string) {
    const now = new Date();
    setEvents((current) => [
      {
        id: `evt-${now.getTime()}`,
        time: now.toLocaleTimeString("en-GB"),
        actor,
        text,
      },
      ...current.slice(0, 6),
    ]);
  }

  function spawnWorker() {
    const nextNumber = workers.length + 1;
    const worker: Worker = {
      id: `worker-${nextNumber}`,
      name: `worker-${nextNumber}`,
      role: "Implementation Agent",
      status: "active",
      task: "Awaiting conductor assignment",
      progress: 5,
      heartbeat: "now",
    };
    setWorkers((current) => [...current, worker]);
    setSelectedWorker(worker.id);
    addEvent("system", `spawned ${worker.name}`);
  }

  async function copyAttachCommand() {
    try {
      await navigator.clipboard?.writeText(attachCommand);
    } catch {
      // Browsers without clipboard permission still get visible feedback.
    }
    setCopied(true);
    addEvent("frontend", "copied attach command");
  }

  function markTaskDone() {
    setTasks((current) =>
      current.map((task) => (task.id === selectedTask ? { ...task, status: "done" } : task)),
    );
    addEvent("tester", `marked ${selectedTask} done`);
  }

  return (
    <main className="dashboard">
      <header className="topbar">
        <div className="missionBlock">
          <span>Mission</span>
          <strong>Build Auth and Dashboard</strong>
        </div>
        <div className="statusPill">In Progress</div>
        <div className="metric">
          <span>Started</span>
          <strong>10:42 AM</strong>
        </div>
        <div className="metric">
          <span>Elapsed</span>
          <strong>01:18:47</strong>
        </div>
        <div className="metric">
          <span>Tasks</span>
          <strong>
            {completedTasks} / {tasks.length}
          </strong>
        </div>
        <button className="secondaryButton" onClick={() => setMissionOpen((open) => !open)}>
          <Icon name="file" />
          View Mission Brief
        </button>
      </header>

      {missionOpen ? (
        <section className="missionBrief" aria-label="Mission brief">
          <strong>Frontend slice:</strong> local auth gate, worker dashboard, task ledger, event
          stream, and core actions for a conductor-controlled OpenRavel run.
        </section>
      ) : null}

      <section className="panel workerPanel" aria-labelledby="worker-lanes">
        <div className="panelHeader">
          <div>
            <h2 id="worker-lanes">Worker Lanes</h2>
            <span className="online">{onlineWorkers} / {workers.length} online</span>
          </div>
          <div className="actions">
            <button className="outlineButton" onClick={spawnWorker}>
              <Icon name="plus" />
              Spawn Worker
            </button>
            <button className="outlineButton" onClick={copyAttachCommand}>
              <Icon name="copy" />
              {copied ? "Copied" : "Copy Attach Command"}
            </button>
          </div>
        </div>
        <div className="table workerTable">
          <div className="tableHead">
            <span>Worker</span>
            <span>Role</span>
            <span>Status</span>
            <span>Current Task</span>
            <span>Progress</span>
            <span>Heartbeat</span>
            <span>Actions</span>
          </div>
          {workers.map((worker) => (
            <button
              className={`workerRow ${worker.id === selectedWorker ? "selected" : ""}`}
              key={worker.id}
              onClick={() => setSelectedWorker(worker.id)}
              type="button"
            >
              <span className="workerName">
                <Icon name={worker.id === "tester" ? "flag" : "terminal"} />
                <strong>{worker.name}</strong>
                <span className="dot" />
              </span>
              <span>{worker.role}</span>
              <StatusBadge status={worker.status} />
              <span>{worker.task}</span>
              <span className="progressCell">
                <span className="progressTrack">
                  <span style={{ width: `${worker.progress}%` }} />
                </span>
                {worker.progress}%
              </span>
              <span>
                <span className="dot" /> {worker.heartbeat}
              </span>
              <span className="rowActions">
                <Icon name="terminal" />
                <Icon name="check" />
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="split">
        <TaskLedger
          selectedTask={selectedTask}
          tasks={tasks}
          onSelectTask={setSelectedTask}
        />
        <RecentEvents events={events} />
      </section>

      <section className="quickActions" aria-label="Quick actions">
        <ActionButton
          icon="plus"
          title="Spawn Worker"
          subtitle="Add a new worker lane"
          onClick={spawnWorker}
        />
        <ActionButton
          icon="copy"
          title="Copy Attach Command"
          subtitle="Connect external worker"
          onClick={copyAttachCommand}
        />
        <ActionButton
          icon="check"
          title="Mark Task Done"
          subtitle="Complete selected task"
          onClick={markTaskDone}
        />
        <ActionButton
          icon="file"
          title="View Mission Brief"
          subtitle="Open full mission doc"
          onClick={() => setMissionOpen(true)}
        />
      </section>

      <footer className="statusBar">
        <span>Workspace ~/openravel/workspaces/auth-dashboard</span>
        <span>Git Branch feature/auth-dashboard</span>
        <span>Agents {onlineWorkers} online</span>
        <span>Signed in as {session.name}</span>
      </footer>
    </main>
  );
}

function TaskLedger({
  selectedTask,
  tasks,
  onSelectTask,
}: {
  selectedTask: string;
  tasks: Task[];
  onSelectTask: (id: string) => void;
}) {
  return (
    <section className="panel">
      <div className="panelHeader">
        <h2>Task Ledger</h2>
      </div>
      <div className="taskTable">
        <div className="taskHead">
          <span>ID</span>
          <span>Title</span>
          <span>Assignee</span>
          <span>Status</span>
          <span>Priority</span>
        </div>
        {tasks.map((task) => (
          <button
            className={`taskRow ${task.id === selectedTask ? "selected" : ""}`}
            key={task.id}
            onClick={() => onSelectTask(task.id)}
            type="button"
          >
            <span>{task.id}</span>
            <strong>{task.title}</strong>
            <span>{task.assignee}</span>
            <TaskBadge status={task.status} />
            <span className="priority">{task.priority}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

function RecentEvents({ events }: { events: Event[] }) {
  return (
    <section className="panel">
      <div className="panelHeader">
        <h2>Recent Events</h2>
        <span className="live">
          <span className="dot" /> Live
        </span>
      </div>
      <div className="eventList">
        {events.map((event) => (
          <div className="eventRow" key={event.id}>
            <time>{event.time}</time>
            <Icon name={event.actor === "tester" ? "check" : "file"} />
            <span>{event.text}</span>
            <strong>{event.actor}</strong>
          </div>
        ))}
      </div>
    </section>
  );
}

function ActionButton({
  icon,
  title,
  subtitle,
  onClick,
}: {
  icon: string;
  title: string;
  subtitle: string;
  onClick: () => void;
}) {
  return (
    <button className="actionCard" onClick={onClick} type="button">
      <Icon name={icon} />
      <span>
        <strong>{title}</strong>
        <small>{subtitle}</small>
      </span>
    </button>
  );
}

function StatusBadge({ status }: { status: Worker["status"] }) {
  return <span className={`badge ${status}`}>{status}</span>;
}

function TaskBadge({ status }: { status: Task["status"] }) {
  return <span className={`taskBadge ${status}`}>{status.replace("_", " ")}</span>;
}

function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}
