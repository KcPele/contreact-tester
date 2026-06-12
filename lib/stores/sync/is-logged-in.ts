export type AuthState = { loggedIn: boolean; email: string | null };

let loggedIn: boolean | null = null;
let teamEmail: string | null = null;

export async function checkAuth(): Promise<AuthState> {
  try {
    const res = await fetch("/api/auth/me", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      loggedIn = true;
      teamEmail = data.data?.email ?? null;
      return { loggedIn: true, email: teamEmail };
    }
    loggedIn = false;
    teamEmail = null;
    return { loggedIn: false, email: null };
  } catch {
    loggedIn = false;
    teamEmail = null;
    return { loggedIn: false, email: null };
  }
}

export function isLoggedIn(): boolean {
  return loggedIn === true;
}

export function getTeamEmail(): string | null {
  return teamEmail;
}

export function resetAuthState() {
  loggedIn = null;
  teamEmail = null;
}
