export type Session = {
  name: string;
  remember: boolean;
  signedInAt: string;
  expiresAt: string;
};

const SESSION_KEY = "openravel.session";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

function normalizeSession(value: unknown): Session | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as Partial<Record<keyof Session, unknown>>;
  if (
    typeof candidate.name !== "string" ||
    typeof candidate.remember !== "boolean" ||
    typeof candidate.signedInAt !== "string"
  ) {
    return null;
  }

  const signedInAt = Date.parse(candidate.signedInAt);
  const expiresAt =
    typeof candidate.expiresAt === "string"
      ? Date.parse(candidate.expiresAt)
      : signedInAt + SESSION_TTL_MS;

  if (!Number.isFinite(signedInAt) || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
    return null;
  }

  return {
    name: candidate.name,
    remember: candidate.remember,
    signedInAt: new Date(signedInAt).toISOString(),
    expiresAt: new Date(expiresAt).toISOString(),
  };
}

export function loadSession(): Session | null {
  const raw = window.localStorage.getItem(SESSION_KEY);
  if (!raw) {
    return null;
  }

  try {
    const session = normalizeSession(JSON.parse(raw));
    if (!session) {
      window.localStorage.removeItem(SESSION_KEY);
    }
    return session;
  } catch {
    window.localStorage.removeItem(SESSION_KEY);
    return null;
  }
}

export function saveSession(session: Session): void {
  if (session.remember) {
    const normalized = normalizeSession(session);
    if (normalized) {
      window.localStorage.setItem(SESSION_KEY, JSON.stringify(normalized));
    } else {
      window.localStorage.removeItem(SESSION_KEY);
    }
    return;
  }

  window.localStorage.removeItem(SESSION_KEY);
}

export function clearSession(): void {
  window.localStorage.removeItem(SESSION_KEY);
}

export function createSession(name: string, remember: boolean, now = new Date()): Session {
  return {
    name,
    remember,
    signedInAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + SESSION_TTL_MS).toISOString(),
  };
}
