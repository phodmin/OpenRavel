export type OperatorRole = "admin" | "planner" | "viewer";

export type SessionHealth = "preview" | "healthy" | "attention" | "expired";

export type Workspace = {
  id: string;
  name: string;
  region: string;
};

export type Operator = {
  id: string;
  name: string;
  email: string;
  role: OperatorRole;
};

export type PreviewSession = {
  mode: "preview";
  workspace: Workspace;
  health: "preview";
};

export type SignedInSession = {
  mode: "signed-in";
  operator: Operator;
  workspace: Workspace;
  health: Exclude<SessionHealth, "preview">;
  lastVerifiedAt: string;
};

export type AuthSession = PreviewSession | SignedInSession;

export type AuthFormState = {
  email: string;
  workspaceId: string;
};

export const workspaces: Workspace[] = [
  {
    id: "northstar",
    name: "Northstar Travel Ops",
    region: "EMEA",
  },
  {
    id: "atlas",
    name: "Atlas Partner Desk",
    region: "AMER",
  },
];

const demoOperator: Operator = {
  id: "op_demo",
  name: "Demo Operator",
  email: "operator@example.test",
  role: "planner",
};

export const defaultAuthForm: AuthFormState = {
  email: demoOperator.email,
  workspaceId: workspaces[0].id,
};

export function getWorkspace(workspaceId: string): Workspace {
  return workspaces.find((workspace) => workspace.id === workspaceId) ?? workspaces[0];
}

export function createPreviewSession(workspaceId = defaultAuthForm.workspaceId): PreviewSession {
  return {
    mode: "preview",
    workspace: getWorkspace(workspaceId),
    health: "preview",
  };
}

export function signInOperator(form: AuthFormState): SignedInSession {
  return {
    mode: "signed-in",
    operator: {
      ...demoOperator,
      email: form.email.trim() || demoOperator.email,
    },
    workspace: getWorkspace(form.workspaceId),
    health: "healthy",
    lastVerifiedAt: new Date().toISOString(),
  };
}

export function signOutOperator(session: AuthSession): PreviewSession {
  return createPreviewSession(session.workspace.id);
}

export function switchWorkspace(session: AuthSession, workspaceId: string): AuthSession {
  const workspace = getWorkspace(workspaceId);

  if (session.mode === "preview") {
    return {
      ...session,
      workspace,
    };
  }

  return {
    ...session,
    workspace,
    health: session.health === "expired" ? "attention" : session.health,
  };
}

export function describeSession(session: AuthSession): string {
  if (session.mode === "preview") {
    return `Previewing ${session.workspace.name}`;
  }

  return `${session.operator.name} - ${roleLabels[session.operator.role]} - ${session.workspace.name}`;
}

export const healthLabels: Record<SessionHealth, string> = {
  preview: "Preview mode",
  healthy: "Demo session",
  attention: "Review demo",
  expired: "Demo expired",
};

export const roleLabels: Record<OperatorRole, string> = {
  admin: "Admin",
  planner: "Planner",
  viewer: "Viewer",
};
