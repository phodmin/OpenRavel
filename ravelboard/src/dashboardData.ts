export type WorkerStatus = "active" | "idle" | "blocked";

export type Worker = {
  id: string;
  name: string;
  role: string;
  status: WorkerStatus;
  task: string;
  progress: number;
  heartbeat: string;
};

export type TaskStatus = "todo" | "in_progress" | "done";

export type Task = {
  id: string;
  title: string;
  assignee: string;
  status: TaskStatus;
  priority: "P1" | "P2" | "P3";
};

export type Event = {
  id: string;
  time: string;
  actor: string;
  text: string;
};

export const initialWorkers: Worker[] = [
  {
    id: "frontend",
    name: "frontend",
    role: "Frontend Engineer",
    status: "active",
    task: "Build auth shell and dashboard",
    progress: 65,
    heartbeat: "2s ago",
  },
  {
    id: "backend",
    name: "backend",
    role: "Backend Engineer",
    status: "active",
    task: "Map API contract for worker runs",
    progress: 80,
    heartbeat: "1s ago",
  },
  {
    id: "tester",
    name: "tester",
    role: "QA Engineer",
    status: "active",
    task: "Verify auth and dashboard flows",
    progress: 40,
    heartbeat: "3s ago",
  },
  {
    id: "reviewer",
    name: "reviewer",
    role: "Code Reviewer",
    status: "idle",
    task: "Waiting for patch review",
    progress: 0,
    heartbeat: "10s ago",
  },
  {
    id: "security",
    name: "security",
    role: "Security Engineer",
    status: "active",
    task: "Review local session handling",
    progress: 30,
    heartbeat: "1s ago",
  },
];

export const initialTasks: Task[] = [
  {
    id: "#12",
    title: "Add local session sign-in",
    assignee: "frontend",
    status: "in_progress",
    priority: "P1",
  },
  {
    id: "#11",
    title: "Implement worker dashboard",
    assignee: "frontend",
    status: "in_progress",
    priority: "P1",
  },
  {
    id: "#10",
    title: "Define worker events model",
    assignee: "backend",
    status: "in_progress",
    priority: "P1",
  },
  {
    id: "#09",
    title: "Add task ledger state",
    assignee: "backend",
    status: "todo",
    priority: "P2",
  },
  {
    id: "#08",
    title: "Test protected dashboard",
    assignee: "tester",
    status: "in_progress",
    priority: "P1",
  },
  {
    id: "#07",
    title: "Review frontend accessibility",
    assignee: "reviewer",
    status: "todo",
    priority: "P2",
  },
  {
    id: "#06",
    title: "Validate stored auth behavior",
    assignee: "security",
    status: "in_progress",
    priority: "P1",
  },
];

export const initialEvents: Event[] = [
  {
    id: "evt-1",
    time: "11:58:32",
    actor: "security",
    text: "started task \"Validate stored auth behavior\"",
  },
  {
    id: "evt-2",
    time: "11:58:18",
    actor: "backend",
    text: "committed API contract notes",
  },
  {
    id: "evt-3",
    time: "11:57:44",
    actor: "tester",
    text: "completed task \"Smoke app shell\"",
  },
  {
    id: "evt-4",
    time: "11:57:02",
    actor: "frontend",
    text: "started auth and dashboard slice",
  },
  {
    id: "evt-5",
    time: "11:56:31",
    actor: "reviewer",
    text: "flagged package isolation checks",
  },
];
