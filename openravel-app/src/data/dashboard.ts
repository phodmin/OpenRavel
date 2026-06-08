export type MetricTone = "steady" | "positive" | "warning" | "critical";

export type Metric = {
  label: string;
  value: string;
  trend: string;
  tone: MetricTone;
};

export type WorkerStatus = "Running" | "Reviewing" | "Blocked" | "Idle";

export type Worker = {
  name: string;
  lane: string;
  status: WorkerStatus;
  task: string;
  progress: number;
  lastEvent: string;
};

export type StateItem = {
  label: string;
  value: string;
  detail: string;
  tone: MetricTone;
};

export type Command = {
  command: string;
  owner: string;
  status: "Queued" | "Running" | "Done";
  eta: string;
};

export type EventItem = {
  time: string;
  title: string;
  detail: string;
  tone: MetricTone;
};

export type RiskItem = {
  label: string;
  value: string;
  detail: string;
  tone: MetricTone;
};

export const mission = {
  title: "Build auth and dashboard",
  objective: "Ship a usable OpenRavel operator surface for scanning current work, worker state, commands, and recent events.",
  conductor: "orchestrator",
  branch: "frontend/dashboard-auth",
  updated: "4 min ago",
  phase: "Implementation",
};

export const metrics: Metric[] = [
  { label: "Active workers", value: "6", trend: "4 running, 1 blocked", tone: "warning" },
  { label: "Command queue", value: "12", trend: "3 awaiting review", tone: "steady" },
  { label: "Context health", value: "91%", trend: "bounded fragments", tone: "positive" },
  { label: "Security checks", value: "2", trend: "pending sidecar", tone: "warning" },
];

export const workers: Worker[] = [
  {
    name: "Visible Frontend",
    lane: "Dashboard",
    status: "Running",
    task: "Composing mission-control UI",
    progress: 74,
    lastEvent: "Edited app shell",
  },
  {
    name: "Auth Worker",
    lane: "Session",
    status: "Running",
    task: "Typed preview/session model",
    progress: 48,
    lastEvent: "Scaffolded auth state",
  },
  {
    name: "Protocol Worker",
    lane: "App server",
    status: "Reviewing",
    task: "Dashboard read payload",
    progress: 81,
    lastEvent: "Schema fixtures pending",
  },
  {
    name: "Test Worker",
    lane: "Verification",
    status: "Idle",
    task: "Awaiting integrated frontend diff",
    progress: 10,
    lastEvent: "Standing by",
  },
  {
    name: "Security Worker",
    lane: "Threat model",
    status: "Blocked",
    task: "Needs auth boundary details",
    progress: 28,
    lastEvent: "Flagged session storage question",
  },
];

export const stateItems: StateItem[] = [
  { label: "Auth mode", value: "Preview", detail: "No persistent token stored in browser", tone: "steady" },
  { label: "Workspace", value: "OpenRavel Ops", detail: "Operator role scoped to dashboard", tone: "positive" },
  { label: "Model context", value: "Bounded", detail: "No injected item over 1k tokens", tone: "positive" },
  { label: "Backend link", value: "Mocked", detail: "Ready for app-server dashboard/read", tone: "warning" },
];

export const commands: Command[] = [
  { command: "pnpm --dir openravel-app build", owner: "frontend", status: "Queued", eta: "next" },
  { command: "just test -p codex-app-server-protocol", owner: "protocol", status: "Running", eta: "8m" },
  { command: "cargo insta pending-snapshots -p codex-tui", owner: "review", status: "Done", eta: "done" },
  { command: "security-review dashboard auth state", owner: "security", status: "Queued", eta: "after build" },
];

export const events: EventItem[] = [
  {
    time: "10:44",
    title: "Frontend slice started",
    detail: "Dashboard lane claimed and scoped to openravel-app.",
    tone: "positive",
  },
  {
    time: "10:38",
    title: "Protocol payload landed locally",
    detail: "Dashboard read types and processor are present in dirty workspace.",
    tone: "steady",
  },
  {
    time: "10:31",
    title: "Review gate opened",
    detail: "Security and test sidecars waiting for integrated UI diff.",
    tone: "warning",
  },
  {
    time: "10:12",
    title: "Conductor updated mission",
    detail: "Build auth and dashboard; delegate implementation, tests, security, review.",
    tone: "steady",
  },
];

export const risks: RiskItem[] = [
  { label: "Token storage", value: "Not used", detail: "Preview session is in-memory only", tone: "positive" },
  { label: "PII exposure", value: "Low", detail: "Seed data uses synthetic worker names", tone: "positive" },
  { label: "Integration drift", value: "Medium", detail: "Backend schema still changing", tone: "warning" },
];
